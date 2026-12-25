"""Users and fictional demo data. All names, rates and results are made up."""
import base64
import json
import os
import struct
import zlib
from datetime import timedelta

from . import auth, db, logic

PLANT, OTHER_PLANT = "Sahyadri RMC", "Mula Concrete"
USERS = {"builder": None, "qa": None, "site": None, "lab": None, "accounts": None, "plant": PLANT}
PASSWORD = "demo1234"  # public: accepted in demo mode only
TARGET = {"cement": 2160, "sand": 4380, "aggregate": 6720, "water": 960, "admixture": 21.6}


def _png():
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))
    raw = chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 0, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(b"\x00\x80")) + chunk(b"IEND", b"")
    return "data:image/png;base64," + base64.b64encode(b"\x89PNG\r\n\x1a\n" + raw).decode()


PHOTO = _png()

PO = {
    "plant": PLANT, "project": "Tower A, 5th floor", "grade": "M30", "fck": 30, "rate_paise": 520000,
    "pump_rate_paise": 150000, "wait_free_min": 120, "wait_rate_paise_per_hr": 60000, "time_limit_min": 120,
    "slump_min": 100, "slump_max": 160, "sampling": "every", "advance_pct": 0, "early_frac": 0.65,
    "ordered_m3": 36, "archived": False,
}


def seed_users(conn):
    password = os.getenv("SEED_PASSWORD") or (PASSWORD if auth.DEMO_MODE else "")
    users = conn.execute("SELECT username, password FROM users ORDER BY username").fetchall()
    public = [u["username"] for u in users if not auth.DEMO_MODE and auth.check_password(PASSWORD, u["password"])]
    if public:
        raise RuntimeError(f"These users still have the public demo password: {', '.join(public)}. Change each one from "
                           "the api folder with: python -m app.manage <user> <role> [plant]")
    if users:
        return
    if password == PASSWORD and not auth.DEMO_MODE:
        raise RuntimeError("SEED_PASSWORD is the public demo password. Choose another one.")
    if len(password) < 8:
        raise RuntimeError("Set SEED_PASSWORD (8+ characters) to create the first users.")
    for name, plant in USERS.items():
        conn.execute("INSERT INTO users (username, password, role, plant) VALUES (%s,%s,%s,%s)",
                     (name, auth.hash_password(password), name, plant))


def put_po(conn, po_id, po):
    conn.execute("INSERT INTO purchase_orders VALUES (%s,%s) ON CONFLICT (id) DO UPDATE SET data=EXCLUDED.data",
                 (po_id, json.dumps(po)))


def reset(conn):
    """Wipe all records (users stay) and load the demo: trucks 1,2,3,5 passed; truck 4 waits at the gate."""
    conn.execute("TRUNCATE events, loads, checkpoints, messages, purchase_orders RESTART IDENTITY")
    now = db.now()
    today = now.astimezone(logic.IST).date()
    ago = lambda m: (now - timedelta(minutes=m)).isoformat()

    def load(load_id, po_id, po, truck, batched_min_ago, day, actual=None, lot="LOT-C17"):
        conn.execute("INSERT INTO loads VALUES (%s,%s)", (load_id, po_id))
        db.append(conn, load_id, "batched", {
            "po_id": po_id, "po": po, "truck": truck, "volume_m3": 6, "lot": lot, "critical": False,
            "batch_date": str(day), "target": TARGET, "actual": actual or {**TARGET, "water": 964},
        }, "plant", "machine", ago(batched_min_ago))

    def deliver(load_id, base, wait, bay, pump=1, water=0, slump=130):
        db.append(conn, load_id, "plant_exit", {}, "plant", "machine", ago(base - 5), at=ago(base - 5))
        db.append(conn, load_id, "site_arrival", {}, "plant", "machine", ago(base - 30), at=ago(base - 30))
        db.append(conn, load_id, "site_check", {"slump_mm": slump, "water_l": water, "bay": bay, "pump_hours": pump,
                                                  "photo": None, "override_reason": None}, "site", at=ago(base - 30 - wait))

    def cubes(load_id, age, avg):
        db.append(conn, load_id, "cube", {"age": age, "readings": [round(avg + d, 1) for d in (0.4, -0.5, 0.1)],
                                            "photo": PHOTO, "lat": 18.52, "lng": 73.86, "sample_of": load_id}, "lab")

    # history: closed orders that feed the supplier scorecard
    for n, (plant, results) in enumerate([(PLANT, [35, 34, 33, 36, 32, 35, 34, 33]), (OTHER_PLANT, [31, 27, 33, 32, 29, 34, 31, 33])]):
        po = {**PO, "plant": plant, "project": "Tower A, lower floors", "ordered_m3": 48, "archived": True}
        put_po(conn, f"PO-H{n + 1}", po)
        for i, avg in enumerate(results):
            load_id = f"H{n + 1}-{i + 1:02d}"
            base = 3000 + i * 40
            load(load_id, f"PO-H{n + 1}", po, f"MH12-H{n}{i:02d}", base, today - timedelta(days=30), lot=f"LOT-H{n}")
            deliver(load_id, base, 20 if n == 0 else 55, logic.BAYS[i % 6])
            cubes(load_id, 28, avg)

    put_po(conn, "PO-1", PO)
    for num, truck, base, bay, avg in [(1, "MH12-AB-4101", 330, "A1", 34.8), (2, "MH12-AB-4102", 300, "A2", 33.6),
                                       (3, "MH12-AB-4103", 270, "B1", 36.0), (5, "MH12-AB-4105", 240, "C1", 33.1)]:
        load(f"L-10{num}", "PO-1", PO, truck, base, today)
        deliver(f"L-10{num}", base, 10, bay)
        cubes(f"L-10{num}", 7, round(avg * 0.72, 1))
        cubes(f"L-10{num}", 28, avg)
    load("L-104", "PO-1", PO, "MH12-AB-4104", 125, today)
    db.append(conn, "L-104", "plant_exit", {}, "plant", "machine", ago(120), at=ago(120))
    db.append(conn, "L-104", "site_arrival", {}, "plant", "machine", ago(105), at=ago(105))
    db.sweep(conn)  # record history's alerts without sending them
    conn.execute("DELETE FROM messages WHERE load_id='L-104'")  # the next sweep sends truck 4's live alert
