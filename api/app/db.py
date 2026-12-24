"""PostgreSQL storage. Events are append-only; load state is computed from them."""
import json
import os
from datetime import datetime, timezone

import psycopg
from psycopg.rows import dict_row

from . import ledger, logic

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
  BEGIN RAISE EXCEPTION 'events are append-only'; END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS events_no_change ON events;
CREATE TRIGGER events_no_change BEFORE UPDATE OR DELETE ON events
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


def all_loads(conn):
    # shortcut: rebuilds every load per call; cache or snapshot beyond a few thousand loads
    grouped = {}
    for e in conn.execute("SELECT * FROM events ORDER BY seq"):
        grouped.setdefault(e["load_id"], []).append(e)
    at = now()
    loads = [logic.build_load(i, ev, at) for i, ev in grouped.items()]
    logic.mark_over_order(loads)
    return sorted(loads, key=lambda s: (s["batched_at"], s["id"]))


def checkpoint_heads(conn, load_id):
    rows = conn.execute("SELECT heads FROM checkpoints").fetchall()
    return [h for r in rows if (h := json.loads(r["heads"]).get(load_id))]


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
        yield "retest", "qa", f"{name}: cube results disagree. Order a retest."
    if st == "held":
        yield "held", "plant", f"Payment for {name} is on hold. You may reply with evidence."
        yield "held", "accounts", f"Payment for {name} is on hold."
    if st in ("safe", "released") and not s["po"].get("archived"):
        yield "safe", "accounts", f"{name} is cleared for payment."


def sweep(conn):
    """Record new alerts once each; returns the ones just created."""
    fresh = []
    for s in all_loads(conn):
        for key, role, text in alerts_for(s):
            plant = s["plant"] if role == "plant" else None
            row = conn.execute(
                "INSERT INTO messages (key, ts, role, plant, load_id, text) VALUES (%s,%s,%s,%s,%s,%s) "
                "ON CONFLICT (key) DO NOTHING RETURNING role, plant, text",
                (f"{s['id']}:{key}:{role}", now().isoformat(), role, plant, s["id"], text),
            ).fetchone()
            if row:
                fresh.append(row)
    return fresh
