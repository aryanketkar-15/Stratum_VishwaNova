"""Plays the plant's batching system and truck GPS against the API.

python sim/sim.py reset          wipe and reload the demo data
python sim/sim.py truck [--fast] send one new truck: batched, leaves plant, reaches gate
python sim/sim.py late           send a truck that is already near its time limit
Settings: POUR_URL (default http://127.0.0.1:8000), POUR_PASSWORD (default demo1234)
"""
import os
import random
import sys
import time
from datetime import datetime, timedelta, timezone

import httpx

URL = os.getenv("POUR_URL", "http://127.0.0.1:8000")
TARGET = {"cement": 2160, "sand": 4380, "aggregate": 6720, "water": 960, "admixture": 21.6}


def client(user):
    c = httpx.Client(base_url=URL, timeout=20)
    r = c.post("/api/login", json={"username": user, "password": os.getenv("POUR_PASSWORD", "demo1234")})
    r.raise_for_status()
    c.headers["Authorization"] = "Bearer " + r.json()["token"]
    return c


def truck(minutes_ago=0, pause=3):
    plant = client("plant")
    at = datetime.now(timezone.utc) - timedelta(minutes=minutes_ago)
    actual = {k: round(v * random.uniform(0.995, 1.005), 1) for k, v in TARGET.items()}
    r = plant.post("/api/loads", json={"po_id": "PO-1", "truck": f"MH12-SIM-{random.randint(1000, 9999)}", "volume_m3": 6,
                                       "lot": "LOT-C17", "target": TARGET, "actual": actual, "batched_at": at.isoformat()})
    r.raise_for_status()
    load = r.json()["id"]
    print(load, "batched")
    for event, label in (("plant_exit", "left the plant"), ("site_arrival", "is at the site gate")):
        time.sleep(pause)
        plant.post(f"/api/loads/{load}/events", json={"type": event, "data": {}}).raise_for_status()
        print(load, label)


if __name__ == "__main__":
    command = sys.argv[1] if len(sys.argv) > 1 else ""
    if command == "reset":
        client("builder").post("/api/demo/reset").raise_for_status()
        print("Demo data loaded")
    elif command == "truck":
        truck(pause=0 if "--fast" in sys.argv else 3)
    elif command == "late":
        truck(minutes_ago=100, pause=0)
    else:
        print(__doc__)
