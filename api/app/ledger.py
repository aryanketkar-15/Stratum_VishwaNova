"""Append-only SHA-256 hash chain, one chain per load."""
import hashlib
import json

FIELDS = ("load_id", "type", "payload", "source", "actor", "device_ts", "ts", "client_id", "prev_hash")
UNMATCHED = "history does not match a saved checkpoint"


def event_hash(e):
    blob = json.dumps({k: e[k] for k in FIELDS}, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(blob.encode()).hexdigest()


def verify(events, checkpoint_heads=()):
    """Check one load's events (oldest first). Heads saved earlier catch a fully recomputed chain."""
    prev = ""
    for i, e in enumerate(events):
        intact = e["intact"] if "intact" in e else event_hash(e) == e["hash"]  # db.light_events checks as it reads
        if e["prev_hash"] != prev or not intact:
            return {"ok": False, "broken_at": i, "reason": "event was changed after it was recorded"}
        prev = e["hash"]
    hashes = {e["hash"] for e in events}
    if any(h not in hashes for h in checkpoint_heads):
        return {"ok": False, "broken_at": None, "reason": UNMATCHED}
    return {"ok": True, "broken_at": None, "reason": None}
