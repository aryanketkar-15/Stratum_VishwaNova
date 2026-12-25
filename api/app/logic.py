"""Pure business rules: load state, checks, fault evidence, money. No database access."""
import json
import math
import re
from datetime import datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))
BAYS = ["A1", "A2", "B1", "B2", "C1", "C2"]
MATERIALS = ["cement", "sand", "aggregate", "water", "admixture"]
DRIFT_LIMIT = 0.02
CUBE_SPREAD_LIMIT = 0.15  # IS 456 15.4: confirm with a civil engineer
AUTO_HOLD = timedelta(hours=48)
MIN_PEERS = 3
ARRIVAL_SLACK = timedelta(minutes=15)  # how late an arrival may be reported and still count from its own time
CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\ud800-\udfff\ufffe\uffff]")  # breaks PostgreSQL text or XML


def parse_ts(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def minutes(a, b):
    return (parse_ts(b) - parse_ts(a)).total_seconds() / 60


def cube_result(readings, fck):
    avg = sum(readings) / len(readings)
    passed = avg >= fck - 1e-9  # the tolerance absorbs float error at an exact limit
    # one decimal, or more when rounding would show a failed average as the target strength
    shown = next((a for d in (1, 2, 3, 4) if ((a := round(avg, d)) >= fck) == passed), avg)
    if any(abs(r - avg) > CUBE_SPREAD_LIMIT * avg + 1e-9 for r in readings):
        return {"avg": shown, "outcome": "suspect"}
    return {"avg": shown, "outcome": "pass" if passed else "fail"}


def risk_level(age_min, limit_min):
    if age_min >= limit_min:
        return "over"
    return "soon" if age_min >= 0.75 * limit_min else "ok"


def event_time(e):
    """When it happened: the phone's time for offline entries, else the recorded time. In UTC, so times sort as text."""
    return parse_ts(e["device_ts"] or e["ts"]).astimezone(timezone.utc).isoformat()


def truck_key(name):
    """nb-1, NB 1 and NB1 are one truck."""
    return re.sub(r"[\W_]+", "", name).casefold() or name


def check_po(po):
    """Raise if stored order terms were damaged in the database."""
    for key in ("plant", "project", "grade", "sampling"):
        if not isinstance(po[key], str):
            raise ValueError(key)
    for key in ("fck", "rate_paise", "pump_rate_paise", "wait_free_min", "wait_rate_paise_per_hr", "time_limit_min",
                "slump_min", "slump_max", "advance_pct", "early_frac", "ordered_m3"):
        if isinstance(po[key], bool) or not math.isfinite(po[key]):
            raise ValueError(key)
    if not isinstance(po["archived"], bool):
        raise ValueError("archived")
    json.dumps(po, ensure_ascii=False, allow_nan=False).encode()  # it must be possible to send it to a client
    return po


def build_load(load_id, events, now):
    """Fold one load's events into its current state."""
    data = [(e, json.loads(e["payload"])) for e in events]
    first, batched = data[0]
    po = check_po(batched["po"])
    if not all(isinstance(p, dict) for _, p in data) or not all(isinstance(batched[k], str) for k in ("po_id", "truck", "lot", "batch_date")):
        raise ValueError("damaged event")
    s = {
        "id": load_id, "po_id": batched["po_id"], "po": po, "plant": po["plant"], "grade": po["grade"],
        "truck": batched["truck"], "volume_m3": batched["volume_m3"], "lot": batched["lot"],
        "critical": batched["critical"], "batch_date": batched["batch_date"], "batched_at": event_time(first),
        "target": batched["target"], "actual": batched["actual"], "exit_at": None, "arrival_at": None,
        "check": None, "checked_at": None, "bay": None, "rejected": None, "cube7": None, "cube28": None,
        "fail_at": None, "confirmed": False, "resolution": None, "replies": [], "wait_min": 0,
        "compromised": None, "clock": [], "wait_claimed_min": 0,
    }

    def at(e, *earlier):
        """A device clock can be wrong or forged: keep its time between the earlier steps and the server's time."""
        claimed = event_time(e)
        used = max(min(claimed, event_time({**e, "device_ts": None})), *filter(None, earlier))
        if e["device_ts"] and abs(minutes(claimed, used)) > 1:
            s["clock"].append(f"{e['type'].replace('_', ' ')}: the device said {claimed[:16]}, which is not possible; {used[:16]} UTC is used")
        return used

    wait_from = None
    for e, p in data[1:]:
        t = e["type"]
        if t == "plant_exit":
            s["exit_at"] = at(e, s["batched_at"])
        elif t == "site_arrival":
            s["arrival_at"] = at(e, s["batched_at"], s["exit_at"])
            # the plant bills waiting, so an arrival it reports long afterwards cannot start the clock on its word alone
            wait_from = max(s["arrival_at"], (parse_ts(e["ts"]).astimezone(timezone.utc) - ARRIVAL_SLACK).isoformat())
        elif t == "site_check":
            s["check"] = {**p, "recorded_at": e["ts"], "offline": bool(e["device_ts"]), "clock_skew_min": round(minutes(e["device_ts"], e["ts"])) if e["device_ts"] else 0}
            s["checked_at"], s["bay"] = at(e, s["batched_at"], s["exit_at"], s["arrival_at"]), p["bay"]
        elif t == "rejected":
            s["rejected"] = p["reason"]
        elif t == "cube":
            result = {**p, **cube_result(p["readings"], po["fck"]), "at": e["ts"]}
            s["cube7" if p["age"] == 7 else "cube28"] = result
            if p["age"] == 28:
                s["fail_at"] = e["ts"] if result["outcome"] == "fail" else None
        elif t == "confirm_hold":
            s["confirmed"] = True
        elif t == "plant_reply":
            s["replies"].append(p["note"])
        elif t == "resolve":
            s["resolution"] = p
    if wait_from and s["checked_at"]:
        s["wait_min"], s["wait_claimed_min"] = (max(0, round(minutes(t, s["checked_at"]))) for t in (wait_from, s["arrival_at"]))
    age_end = s["checked_at"] or now.isoformat()
    s["age_min"] = max(0, round(minutes(s["batched_at"], age_end)))
    s["risk"] = None if s["checked_at"] or s["rejected"] else risk_level(s["age_min"], po["time_limit_min"])
    s["status"] = status(s, now)
    s["findings"] = findings(s)
    s["amount"] = amount(s)
    return s


def status(s, now):
    if s["rejected"]:
        return "rejected"
    if s["resolution"]:
        return "released" if s["resolution"]["release"] else "held"
    c28 = s["cube28"]
    if c28:
        if c28["outcome"] == "pass":
            return "safe"
        if c28["outcome"] == "suspect":
            return "retest"
        return "held" if s["confirmed"] or now - parse_ts(s["fail_at"]) >= AUTO_HOLD else "review"
    if s["cube7"] and s["cube7"]["avg"] < s["po"]["early_frac"] * s["po"]["fck"]:
        return "warning"
    if s["check"]:
        return "poured"
    if s["arrival_at"]:
        return "arrived"
    return "transit" if s["exit_at"] else "batched"


def findings(s):
    out = []

    def add(code, text, source):
        out.append({"code": code, "text": text, "source": source})

    limit = s["po"]["time_limit_min"]
    c = s["check"]
    if risk_level(s["age_min"], limit) == "over" and not s["rejected"]:
        add("late", f"{s['age_min']} min from batching to discharge (limit {limit})", "machine")
    elif c and s["clock"] and risk_level(up_to := round(minutes(s["batched_at"], c["recorded_at"])), limit) == "over":
        add("late", f"up to {up_to} min from batching to discharge by the server's time (limit {limit})", "machine")
    if s["wait_claimed_min"] != s["wait_min"]:
        add("wait", f"arrival was reported late: {s['wait_min']} min of waiting counted, not the {s['wait_claimed_min']} min claimed", "machine")
    for text in s["clock"]:
        add("clock", text, "machine")
    for m in MATERIALS:
        target, actual = s["target"].get(m), s["actual"].get(m)
        if target and actual is not None and abs(actual - target) / target > DRIFT_LIMIT:
            add("drift", f"{m} batched {actual:g} against target {target:g} ({(actual - target) / target:+.1%})", "machine")
    if c:
        if c["water_l"] > 0:
            add("water", f"{c['water_l']:g} L water added at site", "human")
        if not s["po"]["slump_min"] <= c["slump_mm"] <= s["po"]["slump_max"]:
            add("slump", f"slump {c['slump_mm']:g} mm outside {s['po']['slump_min']}-{s['po']['slump_max']} mm", "human")
        if c.get("override_reason"):
            add("override", f"accepted despite a warning: {c['override_reason']}", "human")
        if abs(c["clock_skew_min"]) > 10 and not s["clock"]:
            add("offline", f"saved offline; synced {c['clock_skew_min']} min after the phone's time", "machine")
    return out


def amount(s):
    """Payable value in paise, against the PO terms captured at batching."""
    if s["rejected"]:
        return {"concrete": 0, "pump": 0, "waiting": 0, "total": 0}
    po = s["po"]
    concrete = round(s["volume_m3"] * po["rate_paise"])
    pump = round((s["check"] or {}).get("pump_hours", 0) * po["pump_rate_paise"])
    waiting = round(max(0, s["wait_min"] - po["wait_free_min"]) * po["wait_rate_paise_per_hr"] / 60)
    return {"concrete": concrete, "pump": pump, "waiting": waiting, "total": concrete + pump + waiting}


def mark_over_order(loads):
    """Flag loads delivered beyond the ordered volume; they are not auto-payable.
    Loads come in the order the server recorded them: a backdated truck must not displace a cleared one."""
    used = {}
    for s in loads:
        if not s["rejected"]:
            used[s["po_id"]] = used.get(s["po_id"], 0) + s["volume_m3"]
        s["over_po"] = not s["rejected"] and used[s["po_id"]] > s["po"]["ordered_m3"] + 1e-9


def split_amount(s):
    """(payable now, held, pending) in paise."""
    total, st = s["amount"]["total"], s["status"]
    if st == "held":
        return 0, total, 0
    if st == "released" or (st == "safe" and not s.get("over_po")):
        return total, 0, 0
    # an advance only applies to a delivered load with nothing against it
    advance = round(total * s["po"]["advance_pct"] / 100) if st == "poured" and not s.get("over_po") else 0
    return advance, 0, total - advance


def settlement(loads):
    totals = {"payable": 0, "held": 0, "pending": 0}
    for s in loads:
        for key, value in zip(totals, split_amount(s)):
            totals[key] += value
    return totals


def forensics(load, loads):
    """Evidence and a suspected cause for a failed load. Never a proven verdict."""
    c28 = load["cube28"]
    if not c28 or c28["outcome"] == "pass":
        return None
    peers = [
        p for p in loads
        if p["id"] != load["id"] and p["plant"] == load["plant"] and p["batch_date"] == load["batch_date"]
        and p["lot"] == load["lot"] and p["grade"] == load["grade"] and p["cube28"]
        and p["cube28"]["sample_of"] == p["id"] and p["cube28"]["outcome"] != "suspect"
        and p["cube28"]["sample_of"] != c28["sample_of"]
    ]
    passed = [p for p in peers if p["cube28"]["outcome"] == "pass"]
    codes = {f["code"] for f in load["findings"]}
    if c28["outcome"] == "suspect":
        cause, confidence, text = "sample", "medium", "The cubes disagree too much to judge the concrete. Retest before deciding."
    elif len(peers) < MIN_PEERS:
        cause, confidence, text = "not_enough_data", "low", f"Only {len(peers)} comparable results; {MIN_PEERS} are needed to compare."
    elif not passed:
        cause, confidence, text = "plant_lot", "high", "Every comparable load also failed. Suspected plant or material lot problem."
    elif len(passed) < len(peers):
        cause, confidence, text = "unclear", "low", "Comparable loads are mixed. No single cause stands out."
    elif "drift" in codes:
        cause, confidence, text = "plant_batch", "medium", "Other loads passed and this batch was off target. Suspected batching problem."
    elif codes & {"late", "water", "slump"}:
        cause, confidence, text = "transit_site", "medium", "Other loads from the same plant and lot passed. Suspected transit or site handling."
    else:
        cause, confidence, text = "unclear", "low", "Other loads passed and nothing unusual was recorded. Check cube casting and curing."
    where = f"bay {load['bay']}" if load["bay"] else "the poured area"
    return {
        "cause": cause, "confidence": confidence, "text": text,
        "next_step": f"Check the lab sample, then rebound hammer and UPV tests on {where}; cut a core if those are weak (IS 456).",
        "cohort": [{"id": p["id"], "truck": p["truck"], "avg": p["cube28"]["avg"]} for p in peers]
        + [{"id": load["id"], "truck": load["truck"], "avg": c28["avg"]}],
        "fck": load["po"]["fck"],
    }


def scorecard(loads):
    out = []
    for plant in sorted({s["plant"] for s in loads}):
        mine = [s for s in loads if s["plant"] == plant]
        tested = [s for s in mine if s["cube28"] and s["cube28"]["sample_of"] == s["id"] and s["cube28"]["outcome"] != "suspect"]
        waits = [s["wait_min"] for s in mine if s["checked_at"] and s["arrival_at"]]
        out.append({
            "plant": plant, "loads": len(mine), "tested": len(tested),
            "pass_rate": round(100 * sum(s["cube28"]["outcome"] == "pass" for s in tested) / len(tested)) if tested else None,
            "avg_wait_min": round(sum(waits) / len(waits)) if waits else None,
            "late": sum(any(f["code"] == "late" for f in s["findings"]) for s in mine),
            "held": sum(s["status"] == "held" for s in mine),
        })
    return out


def sample_coverage(load, loads):
    """Which loads one cube sample speaks for, per the PO's sampling rule."""
    rule = load["po"]["sampling"]
    if rule == "every" or (rule == "critical" and load["critical"]):
        return [load["id"]]
    covers, volume = [load["id"]], load["volume_m3"]
    rest = sorted(loads, key=lambda x: (x["batched_at"], x["id"]))
    for p in rest:
        if (p["id"] != load["id"] and p["po_id"] == load["po_id"] and p["batch_date"] == load["batch_date"]
                and p["plant"] == load["plant"] and p["grade"] == load["grade"] and p["po"]["sampling"] == rule  # the order may have been edited since
                and p["check"] and not p["cube28"] and not (rule == "critical" and p["critical"])
                and volume + p["volume_m3"] <= 50):  # IS 4926: one sample per 50 m3
            covers.append(p["id"])
            volume += p["volume_m3"]
    return covers
