"""PostgreSQL storage. Events are append-only; load state is computed from them."""
import json
import logging
import os
from datetime import datetime, timezone
from functools import lru_cache

import psycopg
from psycopg.rows import dict_row

from . import ledger, logic

log = logging.getLogger("db")
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://pour:pour-local-only@127.0.0.1:5433/pour")

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  username text PRIMARY KEY, password text NOT NULL, role text NOT NULL, plant text,
  chat_id bigint, link_code text);
CREATE TABLE IF NOT EXISTS purchase_orders (id text PRIMARY KEY, data text NOT NULL);
CREATE TABLE IF NOT EXISTS loads (id text PRIMARY KEY, po_id text NOT NULL);
CREATE TABLE IF NOT EXISTS events (
  seq bigserial PRIMARY KEY, load_id text NOT NULL REFERENCES loads(id), type text NOT NULL,
  payload text NOT NULL, source text NOT NULL, actor text NOT NULL, device_ts text, ts text NOT NULL,
  client_id text UNIQUE, prev_hash text NOT NULL, hash text NOT NULL);
CREATE INDEX IF NOT EXISTS events_load ON events(load_id, seq);
CREATE TABLE IF NOT EXISTS checkpoints (seq bigserial PRIMARY KEY, ts text, by_user text, heads text);
CREATE TABLE IF NOT EXISTS messages (
  seq bigserial PRIMARY KEY, key text UNIQUE, ts text, role text, plant text, load_id text, text text);
CREATE OR REPLACE FUNCTION events_append_only() RETURNS trigger AS $$
  BEGIN RAISE EXCEPTION '% are append-only', TG_TABLE_NAME; END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS events_no_change ON events;
CREATE TRIGGER events_no_change BEFORE UPDATE OR DELETE ON events
  FOR EACH ROW EXECUTE FUNCTION events_append_only();
DROP TRIGGER IF EXISTS checkpoints_no_change ON checkpoints;
CREATE TRIGGER checkpoints_no_change BEFORE UPDATE OR DELETE ON checkpoints
  FOR EACH ROW EXECUTE FUNCTION events_append_only();
"""


def now():
    return datetime.now(timezone.utc)


def connect():
    # shortcut: one connection per request; add psycopg_pool if traffic grows past a few sites
    url = DATABASE_URL.replace("postgresql+psycopg://", "postgresql://")
    return psycopg.connect(url, row_factory=dict_row)


def lock(conn):
    """Serialise writers so two events cannot chain onto the same head."""
    conn.execute("SELECT pg_advisory_xact_lock(7001)")


def events_of(conn, load_id):
    return conn.execute("SELECT * FROM events WHERE load_id=%s ORDER BY seq", (load_id,)).fetchall()


def append(conn, load_id, type_, payload, actor, source="human", device_ts=None, client_id=None, at=None):
    last = conn.execute("SELECT hash FROM events WHERE load_id=%s ORDER BY seq DESC LIMIT 1", (load_id,)).fetchone()
    e = {
        "load_id": load_id, "type": type_, "payload": json.dumps(payload, sort_keys=True),
        "source": source, "actor": actor, "device_ts": device_ts, "ts": at or now().isoformat(),  # `at` is for seeded demo history only
        "client_id": client_id, "prev_hash": last["hash"] if last else "",
    }
    e["hash"] = ledger.event_hash(e)
    cols = list(e)
    conn.execute(f"INSERT INTO events ({','.join(cols)}) VALUES ({','.join(['%s'] * len(cols))})", list(e.values()))


_seen = {}  # seq -> (row, event without its photo); replaced on every read


def light_events(conn):
    """Every event, oldest first, without photos and with its hash checked. PostgreSQL fingerprints each stored
    payload on every read, so an edit is noticed, but only new or changed payloads are fetched."""
    global _seen
    rows = conn.execute("SELECT seq, load_id, type, source, actor, device_ts, ts, client_id, prev_hash, hash, "
                        "sha256(convert_to(payload, 'UTF8')) AS print FROM events ORDER BY seq").fetchall()
    known = {r["seq"]: _seen[r["seq"]] for r in rows if _seen.get(r["seq"], (None,))[0] == r}
    new = {r["seq"]: r for r in rows if r["seq"] not in known}
    for p in conn.execute("SELECT seq, payload FROM events WHERE seq = ANY(%s)", (list(new),)) if new else ():
        row = new[p["seq"]]
        e = row | p
        e["intact"] = ledger.event_hash(e) == e["hash"]
        try:
            data = json.loads(p["payload"])
            if isinstance(data, dict) and data.pop("photo", None):
                e["payload"] = json.dumps(data)
        except (ValueError, RecursionError):  # damaged in the database; build_load will report it
            pass
        known[p["seq"]] = (row, e)
    _seen = known
    return [known[r["seq"]][1] for r in rows if r["seq"] in known]


def snapshot(conn):
    """(loads, ids of loads whose record is gone or unreadable). A load whose history was changed is never payable."""
    # shortcut: rebuilds every load and compares every checkpoint per call; snapshot beyond a few thousand loads
    grouped = {}
    for e in light_events(conn):  # events first: demo reset locks the tables in this order
        grouped.setdefault(e["load_id"], []).append(e)
    unmatched = {r["id"] for r in conn.execute("SELECT id FROM loads WHERE NOT EXISTS (SELECT 1 FROM events WHERE load_id=id)")}
    hashes = {(i, e["hash"]) for i, ev in grouped.items() for e in ev}
    absent = {head for _, heads in checkpoints(conn) for head in (heads or {}).items()} - hashes
    if absent:  # look again: another request may have written since the events were read
        absent -= {(r["load_id"], r["hash"]) for r in conn.execute(
            "SELECT load_id, hash FROM events WHERE hash = ANY(%s)", ([h for _, h in absent],))}
    unmatched |= {i for i, _ in absent}
    at, loads, lost = now(), [], unmatched - grouped.keys()
    for i, ev in grouped.items():
        try:
            s = logic.build_load(i, ev, at)
            json.dumps(s, ensure_ascii=False, allow_nan=False).encode()  # NaN or broken text would fail the whole reply
        except Exception:  # one damaged record must not take down every page
            log.warning("load %s cannot be read", i)
            lost.add(i)
            continue
        s["compromised"] = ledger.verify(ev)["reason"] or (ledger.UNMATCHED if i in unmatched else None)
        if s["compromised"]:
            s["status"] = "held"
            s["findings"].append({"code": "ledger", "text": f"COMPROMISED: {s['compromised']}", "source": "machine"})
        loads.append(s)
    logic.mark_over_order(loads)
    return sorted(loads, key=lambda s: (s["batched_at"], s["id"])), sorted(lost)


def all_loads(conn):
    return snapshot(conn)[0]


@lru_cache(maxsize=1000)
def read_heads(text):
    """{load id: hash} of one checkpoint, or None if it was damaged in the database."""
    try:
        heads = json.loads(text)
        good = all(isinstance(h, str) and not logic.CONTROL.search(i + h) for i, h in heads.items())
    except (TypeError, ValueError, AttributeError, RecursionError):
        return None
    return heads if good else None


def checkpoints(conn):
    return [(r["seq"], read_heads(r["heads"])) for r in conn.execute("SELECT seq, heads FROM checkpoints ORDER BY seq").fetchall()]


def checkpoint_heads(conn, load_id):
    return [heads[load_id] for _, heads in checkpoints(conn) if heads and load_id in heads]


def read_po(text):
    """Order terms, or None if they were damaged in the database."""
    try:
        return logic.check_po(json.loads(text))
    except (KeyError, TypeError, ValueError, OverflowError, RecursionError):
        return None


def damaged(conn):
    """Names of stored checkpoints and orders that cannot be read; they are skipped everywhere else."""
    return ([f"Checkpoint {seq}" for seq, heads in checkpoints(conn) if heads is None]
            + [f"Order {r['id']}" for r in conn.execute("SELECT id, data FROM purchase_orders ORDER BY id") if read_po(r["data"]) is None])


def alerts_for(s):
    """(key, role, text) for everything about a load that someone should know."""
    name = f"{s['id']} (truck {s['truck']})"
    if s["risk"] in ("soon", "over"):
        word = "is past" if s["risk"] == "over" else "is nearing"
        yield f"risk-{s['risk']}", "site", f"{name} {word} its {s['po']['time_limit_min']} min time limit. Check before pouring."
    st = s["status"]
    if st == "warning":
        for role in ("builder", "plant"):
            yield "warning", role, f"{name}: 7-day strength is low. The 28-day result may fail."
    if st == "review":
        yield "review", "qa", f"{name} failed its 28-day test. Confirm or release within 48 hours."
        yield "review", "plant", f"{name} failed its 28-day test. You may reply with evidence."
    if st == "retest":
        yield f"retest-{s['cube28']['at']}", "qa", f"{name}: cube results disagree. Order a retest."
    if st == "held":
        yield "held", "plant", f"Payment for {name} is on hold. You may reply with evidence."
        yield "held", "accounts", f"Payment for {name} is on hold."
    if s["compromised"]:
        yield "compromised", "qa", f"{name}: its history is not genuine ({s['compromised']}). Payment is on hold."
    if (st == "released" or (st == "safe" and not s["over_po"])) and not s["po"].get("archived"):
        yield "safe", "accounts", f"{name} is cleared for payment."


def sweep(conn):
    """Record new alerts once each; returns the ones just created."""
    fresh = []
    loads, lost = snapshot(conn)
    sent = {r["key"] for r in conn.execute("SELECT key FROM messages")}
    alerts = [(s["id"], s["plant"], *a) for s in loads for a in alerts_for(s)]
    alerts += [(i, None, "lost", "qa", f"{i}: the record of this load was deleted or damaged in the database.") for i in lost]
    alerts += [(None, None, name, "qa", f"{name} was damaged in the database and is being ignored.") for name in damaged(conn)]
    for load_id, plant, key, role, text in alerts:
        key = f"{load_id}:{key}:{role}"
        if key in sent:
            continue
        try:
            with conn.transaction():  # one alert that cannot be stored must not block everyone's writes
                row = conn.execute(
                    "INSERT INTO messages (key, ts, role, plant, load_id, text) VALUES (%s,%s,%s,%s,%s,%s) "
                    "ON CONFLICT (key) DO NOTHING RETURNING role, plant, text",
                    (key, now().isoformat(), role, plant if role == "plant" else None, load_id, logic.CONTROL.sub("", text)),
                ).fetchone()
        except psycopg.Error:
            log.exception("alert %s could not be stored", key)
            continue
        if row:
            fresh.append(row)
    return fresh
