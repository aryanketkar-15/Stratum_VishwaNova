"""Ways the system was broken once: forged clocks, poison text, double billing, guessed passwords, edited history."""
import itertools
import json
import runpy
import sys
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta, timezone
from pathlib import Path

import psycopg
import pytest

from app import ai, auth, db, demo, ledger, logic, main

W = demo.TARGET
OPEN = demo.PO | {"ordered_m3": 1000, "archived": False}
CUBE = {"age": 28, "readings": [35, 35, 35], "photo": demo.PHOTO}


def ago(**k):
    return (db.now() - timedelta(**k)).isoformat()


def codes(s):
    return [f["code"] for f in s["findings"]]


trucks = itertools.count()


class Api:
    def __init__(self, client):
        self.c, self.heads = client, {}
        for name in demo.USERS:
            r = self.login(name)
            assert r.status_code == 200, r.text
            self.heads[name] = {"Authorization": "Bearer " + r.json()["token"]}

    def login(self, name, password="demo1234"):
        return self.c.post("/api/login", json={"username": name, "password": password})

    def post(self, who, path, body=None):
        return self.c.post(path, headers=self.heads[who], json=body)

    def raw(self, who, path, text):
        return self.c.post(path, headers=self.heads[who] | {"Content-Type": "application/json"}, content=text)

    def get(self, who, path):
        return self.c.get(path, headers=self.heads[who])

    def po(self, po_id="PO-A", **x):
        assert self.c.put(f"/api/po/{po_id}", headers=self.heads["builder"], json=OPEN | x).status_code == 200
        return po_id

    def new(self, po="PO-A", **x):
        return self.post("plant", "/api/loads", {"po_id": po, "truck": f"T{next(trucks)}", "volume_m3": 6, "lot": "L", "target": W, "actual": W} | x)

    def load(self, po="PO-A", **x):
        r = self.new(po, **x)
        assert r.status_code == 201, r.text
        return r.json()["id"]

    def event(self, who, load, type_, data=None, **x):
        return self.post(who, f"/api/loads/{load}/events", {"type": type_, "data": data or {}, **x})

    def check(self, load, **x):
        return self.event("site", load, "site_check", {"slump_mm": 130, "water_l": 0, "bay": "A1", "override_reason": "agreed"}, **x)

    def cube(self, load, *readings):
        r = self.event("lab", load, "cube", CUBE | {"readings": readings or (35, 35, 35)})
        assert r.status_code == 201, r.text
        return r.json()["loads"]

    def paid(self, po="PO-A", **x):
        load = self.load(po, **x)
        assert self.check(load).status_code == 201
        self.cube(load)
        return load

    def one(self, load):
        return self.get("builder", f"/api/loads/{load}").json()

    def messages(self, load, who="accounts"):
        return [m["text"] for m in self.get(who, "/api/state").json()["messages"] if m["load_id"] == load]


@pytest.fixture
def api(client):
    getattr(main, "attempts", {}).clear()
    getattr(main, "signed_in", {}).clear()
    a = Api(client)
    assert a.post("builder", "/api/demo/reset").status_code == 200
    a.po()
    return a


def forge(*statements):
    """What someone with direct database access can do."""
    with db.connect() as conn:
        conn.execute("ALTER TABLE events DISABLE TRIGGER events_no_change; ALTER TABLE checkpoints DISABLE TRIGGER ALL")
        for sql in statements:
            conn.execute(sql)
        conn.execute("ALTER TABLE events ENABLE TRIGGER events_no_change; ALTER TABLE checkpoints ENABLE TRIGGER ALL")


# ---------- clocks and money ----------

def test_machine_times_must_be_possible(api):
    load = api.load()
    for when in ("2020-01-01T00:00:00Z", "2031-01-01T00:00:00Z", ago(hours=9)):
        for step in ("plant_exit", "site_arrival"):
            assert api.event("plant", load, step, device_ts=when).status_code == 422, (step, when)
    load = api.load()
    assert api.event("plant", load, "plant_exit", device_ts=ago(minutes=2)).status_code == 201  # an honest, slightly slow clock
    assert api.event("plant", load, "site_arrival", device_ts=ago(minutes=2)).status_code == 201
    load = api.load(batched_at=ago(minutes=60))
    assert api.event("plant", load, "plant_exit", device_ts=ago(minutes=40)).status_code == 201
    assert api.event("plant", load, "site_arrival", device_ts=ago(minutes=50)).status_code == 422
    assert api.event("plant", load, "site_arrival", device_ts=ago(minutes=20)).status_code == 201


def test_waiting_starts_when_the_arrival_was_reported(api):
    api.po(wait_free_min=30)
    for when in (ago(days=30), ago(minutes=119)):
        load = api.load(batched_at=when)
        assert api.event("plant", load, "site_arrival", device_ts=when).status_code == 201
        api.check(load)
        s = api.one(load)
        assert s["amount"]["waiting"] == 0 and s["wait_min"] == 15 and "wait" in codes(s)
    prompt = api.load(batched_at=ago(minutes=60))
    api.event("plant", prompt, "site_arrival", device_ts=ago(minutes=10))
    api.check(prompt)
    s = api.one(prompt)
    assert s["wait_min"] == 10 and "wait" not in codes(s)


def test_seeded_history_keeps_its_figures(api):
    assert api.post("builder", "/api/demo/reset").status_code == 200
    s = api.get("builder", "/api/state").json()
    assert s["totals"] == {"payable": 13_080_000, "held": 0, "pending": 3_120_000}
    assert {x["id"]: x["wait_min"] for x in s["loads"]} == {"L-101": 10, "L-102": 10, "L-103": 10, "L-105": 10, "L-104": 0}
    assert [(p["plant"], p["avg_wait_min"], p["late"], p["held"]) for p in s["scorecard"]] == [(demo.OTHER_PLANT, 55, 0, 0), (demo.PLANT, 17, 1, 0)]
    assert api.one("H1-01")["wait_min"] == 20 and api.one("H2-01")["wait_min"] == 55
    assert not {"clock", "wait", "ledger", "offline"} & {c for x in s["loads"] for c in codes(x)}


def test_offline_time_is_kept_but_limited(api):
    load = api.load(batched_at=ago(hours=5))
    assert api.check(load, offline=True, device_ts="2020-01-01T00:00:00Z").status_code == 201  # never lost
    s = api.one(load)
    assert {"clock", "late"} <= set(codes(s)) and "offline" not in codes(s)
    assert s["timeline"][-1]["device_ts"].startswith("2020-01-01")

    load = api.load()
    api.event("plant", load, "site_arrival")
    assert api.check(load, offline=True, device_ts="2031-01-01T00:00:00Z").status_code == 201
    s = api.one(load)
    assert s["amount"]["waiting"] == 0 and s["age_min"] == 0 and "clock" in codes(s)

    honest = api.load(batched_at=ago(hours=5))
    assert api.check(honest, offline=True, device_ts=ago(hours=4)).status_code == 201
    s = api.one(honest)
    assert s["age_min"] == 60 and "clock" not in codes(s) and "offline" in codes(s)
    assert api.check(api.load(), offline=True).status_code == 422  # no phone time


def test_cube_age_counts_from_the_server_clock(api, monkeypatch):
    load = api.load(batched_at=ago(days=40))
    assert api.check(load, offline=True, device_ts=ago(days=39)).status_code == 201
    monkeypatch.setattr(auth, "DEMO_MODE", False)
    assert api.event("lab", load, "cube", CUBE).status_code == 409


def test_over_order(api):
    api.po("PO-O", ordered_m3=12)
    first = api.paid("PO-O", batched_at=ago(minutes=60))
    second = api.paid("PO-O", batched_at=ago(minutes=50))
    third = api.paid("PO-O", batched_at=ago(minutes=90))  # backdated: must not take a cleared truck's place
    assert [api.one(x)["over_po"] for x in (first, second, third)] == [False, False, True]
    assert api.messages(second) and not api.messages(third)  # nobody is told an unpayable truck is cleared
    assert api.event("qa", third, "resolve", {"release": True, "note": "agreed"}).status_code == 201
    assert "cleared" in api.messages(third)[0]


def test_times_with_other_offsets_sort_by_instant(api):
    ist = (db.now() - timedelta(minutes=60)).astimezone(timezone(timedelta(hours=5, minutes=30))).isoformat()
    api.po("PO-T")
    early, late = api.load("PO-T", batched_at=ist), api.load("PO-T", batched_at=ago(minutes=10))
    ids = [s["id"] for s in api.get("builder", "/api/state").json()["loads"]]
    assert ids.index(early) < ids.index(late)


def test_same_truck_and_time_bills_once(api):
    when = ago(minutes=1)
    with ThreadPoolExecutor(5) as pool:
        got = sorted(r.status_code for r in pool.map(lambda _: api.new(truck="DBL", batched_at=when), range(5)))
    assert got == [201, 409, 409, 409, 409]
    head = "truck,volume_m3,lot,batched_at," + ",".join(f"{a}_{m}" for a in ("target", "actual") for m in W)
    row = lambda truck, at="": f"{truck},6,L,{at}," + ",".join(str(v) for _ in (1, 2) for v in W.values())
    send = lambda *rows: api.post("plant", "/api/import-csv", {"po_id": "PO-A", "csv": "\n".join([head, *rows])})
    r = send(row("A"), row("A"))
    assert r.status_code == 422 and "Line 3" in r.json()["detail"] and "line 2" in r.json()["detail"]
    assert send(row("B", when), row("C", when)).status_code == 201
    assert send(row("B", when), row("C", when)).status_code == 409
    r = send("", "", row("D"), row("D").replace("6,L", "x,L"))
    assert "Line 5" in r.json()["detail"]
    for text in (head + "\r" + row("E"), head + "\n" + row("A" * 140_000)):
        assert api.post("plant", "/api/import-csv", {"po_id": "PO-A", "csv": text}).status_code == 422


def test_repeated_batch_without_a_time(api):
    with ThreadPoolExecutor(5) as pool:
        got = sorted(r.status_code for r in pool.map(lambda _: api.new(truck="NB-1"), range(5)))
    assert got == [201, 409, 409, 409, 409]
    for name in ("nb-1", "NB 1", "NB\u20111"):
        assert api.new(truck=name).status_code == 409, name
    assert api.new(truck="NB-1", actual=W | {"water": 961}).status_code == 201
    sample = (Path(__file__).parents[2] / "sim" / "sample-batches.csv").read_text()
    send = lambda: api.post("plant", "/api/import-csv", {"po_id": "PO-A", "csv": sample}).status_code
    assert [send(), send()] == [201, 409]


def test_sample_does_not_cross_grade_or_rule(api):
    strict = api.load()
    api.check(strict)
    api.po(sampling="standard", fck=20, grade="M20")
    weak = api.load()
    api.check(weak)
    api.po(sampling="standard")
    m30 = api.load()
    api.check(m30)
    assert api.cube(weak, 32, 32, 32) == [weak]
    assert api.one(strict)["status"] == api.one(m30)["status"] == "poured"
    api.po(sampling="standard", plant=demo.OTHER_PLANT)
    r = api.post("builder", "/api/loads", {"po_id": "PO-A", "truck": "OTHER", "volume_m3": 6, "lot": "L", "target": W, "actual": W})
    api.check(r.json()["id"])
    assert api.cube(r.json()["id"]) == [r.json()["id"]]


def test_client_id_belongs_to_one_entry(api):
    a, b = api.load(), api.load()
    assert api.check(a, client_id="same-id-1").status_code == 201
    assert api.check(a, client_id="same-id-1").json()["duplicate"]
    assert api.check(b, client_id="same-id-1").status_code == 409
    assert api.event("site", a, "rejected", {"reason": "wrong"}, client_id="same-id-1").status_code == 409


def test_every_disagreeing_retest_alerts(api):
    load = api.load()
    api.check(load)
    api.cube(load, 20, 34, 36)
    api.cube(load, 20, 35, 37)
    assert len(api.messages(load, "qa")) == 2


def test_limits_agree_at_the_boundary():
    assert logic.cube_result([18.7, 22.0, 25.3], 20)["outcome"] == "pass"  # exactly 15%
    assert logic.cube_result([28.1, 30.0, 31.9], 30)["outcome"] == "pass"
    assert logic.cube_result([30.0, 30.0, 29.9], 30) == {"avg": 29.97, "outcome": "fail"}
    assert logic.cube_result([30.0, 30.0, 29.99], 30)["avg"] < 30
    assert logic.cube_result([34.4, 33.5, 34.1], 30)["avg"] == 34.0


def test_exactly_at_the_time_limit_is_late(api):
    load = api.load(batched_at=ago(minutes=120))
    assert api.one(load)["risk"] == "over"
    api.check(load)
    assert "late" in codes(api.one(load))


# ---------- input ----------

def test_control_characters(api):
    for bad in ("T\0X", "T\x01X", "T\nX"):
        assert api.new(truck=bad).status_code == 422, repr(bad)
    load = api.load()
    assert api.event("site", load, "rejected", {"reason": "too\0wet"}).status_code == 422
    assert api.event("site", load, "rejected", {"reason": "too wet\n\tsent back"}).status_code == 201


def test_old_bad_rows_do_not_stop_others(api):
    """A row stored before control characters were refused."""
    with db.connect() as conn:
        for load_id, truck in (("L-NUL", "T\0X"), ("L-CTRL", "T\x01X")):
            conn.execute("INSERT INTO loads VALUES (%s,'PO-A')", (load_id,))
            db.append(conn, load_id, "batched", {"po_id": "PO-A", "po": OPEN, "truck": truck, "volume_m3": 6, "lot": "L",
                                                 "critical": False, "batch_date": "2026-01-01", "target": W, "actual": W}, "plant")
            db.append(conn, load_id, "site_check", {"slump_mm": 130, "water_l": 0, "bay": "A1", "pump_hours": 0}, "site")
            db.append(conn, load_id, "cube", CUBE | {"sample_of": load_id}, "lab")
        conn.execute("INSERT INTO loads VALUES ('L-JUNK','PO-A')")
        db.append(conn, "L-JUNK", "batched", {"nothing": "useful"}, "plant")
    api.load()
    assert api.messages("L-NUL") == ["L-NUL (truck TX) is cleared for payment."]
    assert "L-JUNK" in api.get("qa", "/api/state").json()["missing_loads"]
    xml = api.get("accounts", "/api/tally.xml").content
    ET.fromstring(xml)
    assert b"L-CTRL" in xml


def test_bad_input_is_never_a_server_error(client, api, monkeypatch, tmp_path):
    good = json.dumps({"po_id": "PO-A", "truck": "T", "volume_m3": 6, "lot": "L", "target": W, "actual": W})
    for value in ("NaN", "Infinity", "1e999"):
        r = api.raw("plant", "/api/loads", good.replace('"volume_m3": 6', f'"volume_m3": {value}'))
        assert r.status_code == 422 and "volume_m3" in r.json()["detail"]
    for body in ('{"username":"\\ud800","password":"x"}', '{"username":NaN,"password":"x"}',
                 '{"username":"a\\u0000b","password":"x"}', '{"username":"a","password":"x","\\ud800":1}'):
        assert api.raw("plant", "/api/login", body).status_code == 422, body
    assert api.raw("site", "/api/loads/L-104/events", '{"type":"site_check","data":{"\\ud800":1}}').status_code == 422
    assert api.post("builder", "/api/loads/%00/tamper-test").status_code == 404
    assert api.get("builder", "/api/loads/%00").status_code == 404
    assert client.get("/%00").status_code == 404
    for when in ("0001-01-01T00:00:00+14:00", "0001-01-01T00:00:00+00:00"):
        assert api.new(batched_at=when).status_code == 422
    assert client.post("/api/login", content=b"{}", headers={"Transfer-Encoding": "Chunked"}).status_code == 411

    (tmp_path / "index.html").write_text("home")
    monkeypatch.setattr(main, "DIST", tmp_path)
    real = type(tmp_path).is_file

    def too_long(path):
        if len(path.name) > 255:
            raise OSError(36, "File name too long")  # what Linux does
        return real(path)
    monkeypatch.setattr(type(tmp_path), "is_file", too_long)
    assert client.get("/" + "a" * 300).text == "home"


def test_ollama_reply_that_is_not_http(api, monkeypatch):
    import http.client

    def garbage(*_a, **_k):
        raise http.client.BadStatusLine("garbage")
    monkeypatch.setattr(ai.opener, "open", garbage)
    assert api.post("plant", "/api/advise", {"topic": "lab", "facts": {"a": 1}, "options": ["a", "b"]}).status_code == 503


def test_saving_an_order_waits_for_other_writers(api):
    with db.connect() as conn, ThreadPoolExecutor(1) as pool:
        db.lock(conn)
        save = pool.submit(api.po, "PO-B")
        with pytest.raises(TimeoutError):
            save.result(0.7)
        # the waiting save must not hold a table lock that demo reset needs
        conn.execute("SET LOCAL lock_timeout='1s'")
        conn.execute("LOCK TABLE purchase_orders IN ACCESS EXCLUSIVE MODE")
        conn.commit()
        assert save.result(5) == "PO-B"


# ---------- signing in ----------

def test_guessing_is_limited(client, api, monkeypatch):
    with ThreadPoolExecutor(20) as pool:
        got = [r.status_code for r in pool.map(lambda _: api.login("site", "no"), range(20))]
    assert got.count(401) == 5
    address = iter(range(1000))

    class Moving:
        host = property(lambda _: f"10.0.0.{next(address)}")
    monkeypatch.setattr("starlette.requests.Request.client", Moving())
    got = [api.login("qa", "no").status_code for _ in range(30)]
    assert got.count(401) == 20 and got[-1] == 429


def test_guessing_elsewhere_does_not_lock_out_a_known_address(api, monkeypatch):
    class At:
        host = "10.9.9.9"
    monkeypatch.setattr("starlette.requests.Request.client", At)
    assert api.login("qa").status_code == 200
    for n in range(25):
        At.host = f"10.0.0.{n}"
        api.login("qa", "no")
    assert api.login("qa").status_code == 429  # a new address
    At.host = "10.9.9.9"
    assert api.login("qa").status_code == 200
    assert [api.login("qa", "no").status_code for _ in range(6)] == [401] * 5 + [429]


def test_password_change_ends_sessions(api):
    with db.connect() as conn:
        old = conn.execute("SELECT password FROM users WHERE username='qa'").fetchone()["password"]
        conn.execute("UPDATE users SET password=%s WHERE username='qa'", (auth.hash_password("another-one"),))
    assert api.get("qa", "/api/state").status_code == 401
    with db.connect() as conn:
        conn.execute("UPDATE users SET password=%s WHERE username='qa'", (old,))
    assert api.get("qa", "/api/state").status_code == 200


def test_demo_password_stops_a_real_start(api, monkeypatch):
    monkeypatch.setattr(auth, "DEMO_MODE", False)
    with db.connect() as conn, pytest.raises(RuntimeError, match="builder.*site"):
        demo.seed_users(conn)


def test_unknown_user_costs_a_password_check(api, monkeypatch):
    calls, real = [], auth.check_password
    monkeypatch.setattr(auth, "check_password", lambda *a: calls.append(1) or real(*a))
    assert api.login("nobody", "x").status_code == 401 and calls


def test_manage(api, monkeypatch):
    def manage(name, password):
        monkeypatch.setattr(sys, "argv", ["manage", name, "qa"])
        monkeypatch.setattr("getpass.getpass", lambda _: password)
        sys.modules.pop("app.manage", None)
        runpy.run_module("app.manage", run_name="__main__")
    try:
        manage("spacey", "ends in a space ")
        assert api.login("spacey", "ends in a space ").status_code == 200
        with pytest.raises(SystemExit):
            manage("u" * 41, "password123")
    finally:
        with db.connect() as conn:
            conn.execute("DELETE FROM users WHERE username='spacey' OR length(username) > 40")


def test_sockets(client, monkeypatch):
    with client.websocket_connect("/ws") as ws:
        ws.send_bytes(b"\0")  # ignored, not an error
        monkeypatch.setattr(main, "MAX_SOCKETS", 1)
        with client.websocket_connect("/ws") as extra:
            assert extra.receive() == {"type": "websocket.close", "code": 1013, "reason": ""}
    assert main.sockets == 0


# ---------- edited history ----------

def test_edited_history_is_never_paid(api):
    good, edited, trimmed, gone, broken = (api.paid(truck=f"T{n}") for n in range(5))
    before = api.get("accounts", "/api/state").json()["totals"]["payable"]
    api.post("builder", "/api/checkpoint")
    forge(f"UPDATE events SET payload=replace(payload, '35.0', '45.0') WHERE load_id='{edited}' AND type='cube'",
          f"DELETE FROM events WHERE load_id='{trimmed}' AND type='cube'",
          f"DELETE FROM events WHERE load_id='{gone}'", f"DELETE FROM loads WHERE id='{gone}'",
          f"UPDATE events SET payload='not json' WHERE load_id='{broken}' AND type='batched'")
    s = api.get("accounts", "/api/state").json()
    rows = {x["id"]: x for x in s["loads"]}
    for load in (edited, trimmed):
        assert rows[load]["status"] == "held" and rows[load]["split"]["payable"] == 0 and "ledger" in codes(rows[load])
    assert rows[good]["status"] == "safe" and s["totals"]["payable"] == before - 4 * rows[good]["amount"]["total"]
    assert set(s["missing_loads"]) == {gone, broken}
    xml = api.get("accounts", "/api/tally.xml").text
    assert good in xml and not any(x in xml for x in (edited, trimmed, gone, broken))
    assert api.event("qa", edited, "resolve", {"release": True, "note": "please"}).status_code == 409
    api.load()  # any write, or the 30 s sweep, tells QA
    assert api.messages(gone, "qa") and any("not genuine" in m for m in api.messages(edited, "qa"))


def test_payloads_are_read_once_and_lists_carry_no_photo(api, monkeypatch):
    api.paid()
    assert "data:image" not in api.get("builder", "/api/state").text
    hashed, real = [], ledger.event_hash
    monkeypatch.setattr(ledger, "event_hash", lambda e: hashed.append(1) or real(e))
    api.get("builder", "/api/state")
    assert not hashed


BATCHED = "UPDATE events SET payload=replace(payload, {}) WHERE load_id='L-101' AND type='batched'"


@pytest.mark.parametrize("sql", [
    BATCHED.format("""'"ordered_m3": 36','"ordered_m3": "36"'"""), BATCHED.format("""'"archived"','"arch"'"""),
    BATCHED.format("""'"Sahyadri RMC"','null'"""), BATCHED.format("""'"volume_m3": 6','"volume_m3": NaN'"""),
    BATCHED.format("""'MH12-AB-4101','\\ud800'"""), "UPDATE events SET payload='[]' WHERE load_id='L-101' AND type='plant_exit'",
    "UPDATE checkpoints SET heads='junk'", "UPDATE checkpoints SET heads='[]'", "UPDATE checkpoints SET heads=NULL",
    """UPDATE checkpoints SET heads='{"a": 1}'""", "UPDATE purchase_orders SET data='junk' WHERE id='PO-1'"])
def test_a_damaged_row_is_reported_not_fatal(api, sql):
    assert api.post("builder", "/api/demo/reset").status_code == 200
    api.post("builder", "/api/checkpoint")
    forge(sql)
    api.po()  # a write still works, and alerts QA
    for who in demo.USERS:
        assert api.get(who, "/api/state").status_code == 200, who
    assert api.get("accounts", "/api/tally.xml").status_code == 200
    s = api.get("qa", "/api/state").json()
    if "events" in sql:
        assert s["missing_loads"] == ["L-101"] and api.messages("L-101", "qa")
        assert api.post("builder", "/api/loads/L-101/tamper-test").status_code == api.get("qa", "/api/loads/L-101").status_code == 404
    else:
        name = "Checkpoint 1" if "checkpoints" in sql else "Order PO-1"
        assert s["damaged_records"] == [name] and any(name in m["text"] for m in s["messages"])
        assert api.new("PO-1").status_code == (201 if "checkpoints" in sql else 409)


def test_checkpoints_are_append_only(api):
    api.post("builder", "/api/checkpoint")
    for sql in ("UPDATE checkpoints SET heads='{}'", "DELETE FROM checkpoints"):
        with pytest.raises(psycopg.errors.RaiseException), db.connect() as conn:
            conn.execute(sql)
    assert api.post("builder", "/api/demo/reset").status_code == 200
