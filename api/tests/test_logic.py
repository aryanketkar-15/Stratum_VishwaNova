from datetime import datetime, timedelta, timezone

from app import ledger, logic

NOW = datetime(2026, 12, 23, 12, tzinfo=timezone.utc)
PO = {"fck": 30, "early_frac": 0.65, "time_limit_min": 120, "rate_paise": 520000, "pump_rate_paise": 150000,
      "wait_free_min": 30, "wait_rate_paise_per_hr": 60000, "advance_pct": 20, "ordered_m3": 12, "sampling": "standard"}


def load(i="A", status="safe", avg=34.0, **extra):
    s = {"id": i, "plant": "P", "po_id": "PO", "po": PO, "batch_date": "d", "lot": "L", "grade": "M30", "truck": i,
         "volume_m3": 6, "batched_at": NOW.isoformat(), "critical": False, "check": {"pump_hours": 1}, "checked_at": NOW.isoformat(),
         "wait_min": 90, "rejected": None, "status": status, "over_po": False, "findings": [], "bay": "B2",
         "cube28": {"avg": avg, "outcome": "pass" if avg >= 30 else "fail", "sample_of": i}}
    s.update(extra)
    s["amount"] = logic.amount(s)
    return s


def test_cubes():
    assert logic.cube_result([34, 35, 33], 30)["outcome"] == "pass"
    assert logic.cube_result([21.6, 21.0, 21.6], 30) == {"avg": 21.4, "outcome": "fail"}
    assert logic.cube_result([20, 34, 36], 30)["outcome"] == "suspect"


def test_risk():
    assert [logic.risk_level(m, 120) for m in (89, 90, 120)] == ["ok", "soon", "over"]


def test_amount_and_split():
    s = load()
    assert s["amount"] == {"concrete": 3120000, "pump": 150000, "waiting": 60000, "total": 3330000}
    assert logic.split_amount(s) == (3330000, 0, 0)
    assert logic.split_amount({**s, "status": "held"}) == (0, 3330000, 0)
    assert logic.split_amount({**s, "status": "poured"}) == (666000, 0, 2664000)
    assert logic.split_amount({**s, "status": "review"}) == (0, 0, 3330000)
    assert logic.split_amount({**s, "over_po": True}) == (0, 0, 3330000)
    assert load(rejected="bad")["amount"]["total"] == 0


def test_over_order():
    loads = [load("A"), load("B"), load("C")]
    logic.mark_over_order(loads)
    assert [s["over_po"] for s in loads] == [False, False, True]


def forensic(fail, peers):
    out = logic.forensics(fail, [fail, *peers])
    return out["cause"], out["confidence"]


def test_forensics():
    bad = load("X", avg=21.4, findings=[{"code": "water"}])
    good = [load(c) for c in "ABCD"]
    assert forensic(bad, good) == ("transit_site", "medium")
    assert forensic(bad, good[:2])[0] == "not_enough_data"
    assert forensic(bad, [load(c, avg=22) for c in "ABC"]) == ("plant_lot", "high")
    assert forensic(bad, [*good[:3], load("E", avg=22)])[0] == "unclear"
    assert forensic({**bad, "findings": [{"code": "drift"}]}, good)[0] == "plant_batch"
    assert forensic({**bad, "findings": []}, good)[0] == "unclear"
    assert forensic({**bad, "cube28": {"avg": 30, "outcome": "suspect", "sample_of": "X"}}, good)[0] == "sample"
    assert logic.forensics(good[0], good) is None
    # copies of another truck's sample are not independent evidence
    copies = [load(c, cube28={"avg": 34, "outcome": "pass", "sample_of": "A"}) for c in "BCD"]
    assert forensic(bad, [good[0], *copies])[0] == "not_enough_data"


def test_sampling():
    loads = [load(c, cube28=None) for c in "ABCDEFGHIJ"]
    assert logic.sample_coverage(loads[0], loads) == list("ABCDEFGH")  # 8 x 6 m3 = 48 of 50
    every = {**loads[0], "po": {**PO, "sampling": "every"}}
    assert logic.sample_coverage(every, loads) == ["A"]


def test_auto_hold_after_48h():
    s = {"rejected": None, "resolution": None, "confirmed": False, "fail_at": (NOW - timedelta(hours=47)).isoformat(),
         "cube28": {"outcome": "fail"}}
    assert logic.status(s, NOW) == "review"
    assert logic.status(s, NOW + timedelta(hours=1)) == "held"


def test_ledger():
    chain, prev = [], ""
    for i in range(3):
        e = {k: "x" for k in ledger.FIELDS} | {"payload": str(i), "prev_hash": prev}
        prev = e["hash"] = ledger.event_hash(e)
        chain.append(e)
    assert ledger.verify(chain)["ok"]
    head = chain[-1]["hash"]
    edited = [dict(e) for e in chain]
    edited[1]["payload"] = "forged"
    assert ledger.verify(edited)["broken_at"] == 1
    # recomputing the whole chain hides the edit, until a saved checkpoint is compared
    prev = ""
    for e in edited:
        e["prev_hash"] = prev
        prev = e["hash"] = ledger.event_hash(e)
    assert ledger.verify(edited)["ok"]
    assert not ledger.verify(edited, [head])["ok"]
