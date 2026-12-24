"""End to end against a real PostgreSQL: the expo demo, then the ways it can be misused."""
import psycopg
import pytest

from app import db, demo


def login(client, name):
    r = client.post("/api/login", json={"username": name, "password": "demo1234"})
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}


@pytest.fixture(scope="module")
def who(client):
    heads = {n: login(client, n) for n in demo.USERS}
    assert client.post("/api/demo/reset", headers=heads["builder"]).status_code == 200
    return heads


def send(client, headers, load, type_, data, **extra):
    return client.post(f"/api/loads/{load}/events", headers=headers, json={"type": type_, "data": data, **extra})


def state(client, headers):
    return client.get("/api/state", headers=headers).json()


def one(client, headers, load):
    return client.get(f"/api/loads/{load}", headers=headers).json()


CHECK = {"slump_mm": 140, "water_l": 35, "bay": "B2", "pump_hours": 0}
CUBE = {"age": 28, "readings": [21.6, 21.0, 21.6], "photo": demo.PHOTO, "lat": 18.5, "lng": 73.8}


def test_demo_story(client, who):
    s = state(client, who["builder"])
    assert s["totals"] == {"payable": 13_080_000, "held": 0, "pending": 3_120_000}
    truck4 = next(x for x in s["loads"] if x["id"] == "L-104")
    assert not any(f["code"] == "offline" for x in s["loads"] for f in x["findings"])  # seeded history is clean
    assert any(m["load_id"] == "L-104" and m["role"] == "site" for m in state(client, who["site"])["messages"])
    assert truck4["risk"] == "over" and truck4["status"] == "arrived"
    assert client.post("/api/checkpoint", headers=who["builder"]).json()["loads"] == 21

    # a late truck needs a reason
    assert send(client, who["site"], "L-104", "site_check", CHECK).status_code == 409
    ok = CHECK | {"override_reason": "Pump already primed"}
    assert send(client, who["site"], "L-104", "site_check", ok, client_id="phone-0001").status_code == 201
    assert send(client, who["site"], "L-104", "site_check", ok, client_id="phone-0001").json()["duplicate"]
    assert send(client, who["site"], "L-104", "site_check", ok).status_code == 409

    assert send(client, who["lab"], "L-104", "cube", CUBE).status_code == 201
    load = one(client, who["qa"], "L-104")
    assert load["status"] == "review"
    assert load["forensics"]["cause"] == "transit_site"
    assert {"late", "water", "override"} <= {f["code"] for f in load["findings"]}
    assert load["ledger"]["ok"]

    assert send(client, who["qa"], "L-104", "confirm_hold", {"note": "Core test ordered"}).status_code == 201
    assert send(client, who["plant"], "L-104", "plant_reply", {"note": "Batch log attached"}).status_code == 201
    totals = state(client, who["accounts"])["totals"]
    assert totals == {"payable": 13_080_000, "held": 3_120_000, "pending": 0}

    xml = client.get("/api/tally.xml", headers=who["accounts"]).text
    assert xml.count("<VOUCHER ") == 4 and "L-104" not in xml

    assert send(client, who["qa"], "L-104", "resolve", {"release": True, "note": "Core passed"}).status_code == 201
    assert state(client, who["accounts"])["totals"]["held"] == 0


def test_tamper_and_append_only(client, who):
    r = client.post("/api/loads/L-104/tamper-test", headers=who["builder"]).json()
    assert r["original"]["ok"] and not r["tampered"]["ok"]
    for sql in ("UPDATE events SET payload='{}'", "DELETE FROM events"):
        with pytest.raises(psycopg.errors.RaiseException), db.connect() as conn:
            conn.execute(sql)


def test_access_control(client, who):
    assert client.get("/api/state").status_code == 401
    assert client.get("/api/state", headers={"Authorization": "Bearer abc.déf".encode()}).status_code == 401
    assert client.get("/api/state", headers={"Authorization": "Bearer !!!.x"}).status_code == 401
    assert send(client, who["plant"], "L-101", "site_check", CHECK).status_code == 403
    assert send(client, who["site"], "L-101", "cube", CUBE).status_code == 403
    assert client.post("/api/demo/reset", headers=who["site"]).status_code == 403
    assert client.get("/api/tally.xml", headers=who["lab"]).status_code == 403
    site = state(client, who["site"])
    assert "totals" not in site and "amount" not in site["loads"][0] and "rate_paise" not in site["loads"][0]["po"]
    assert "paise" not in str(one(client, who["site"], "L-101"))
    plant = state(client, who["plant"])
    assert {x["plant"] for x in plant["loads"]} == {demo.PLANT}
    assert one(client, who["plant"], "H2-01")["detail"] == "Load not found"


def test_validation(client, who):
    bad = [CHECK | {"water_l": -1}, CHECK | {"bay": "Z9"}, CHECK | {"extra": 1}, CHECK | {"photo": "data:text/html;base64,AA"}]
    for data in bad:
        assert send(client, who["site"], "L-104", "site_check", data).status_code == 422
    assert send(client, who["lab"], "L-101", "cube", CUBE | {"readings": [30, 30]}).status_code == 422
    assert send(client, who["lab"], "L-101", "cube", CUBE).status_code == 409  # already recorded
    assert send(client, who["lab"], "NOPE", "cube", CUBE).status_code == 404
    assert client.post("/api/login", json={"username": "builder", "password": "x"}).status_code == 401


def test_po_csv_group_sampling_offline(client, who):
    po = demo.PO | {"sampling": "standard", "advance_pct": 20}
    assert client.put("/api/po/PO-9", headers=who["builder"], json=po).status_code == 200
    head = "truck,volume_m3,lot,target_cement,target_sand,target_aggregate,target_water,target_admixture," \
           "actual_cement,actual_sand,actual_aggregate,actual_water,actual_admixture\n"
    row = "T{n},6,LOT-Z,360,730,1120,160,3.6,360,730,1120,{water},3.6\n"
    bad = head + row.format(n=1, water=160) + row.format(n=2, water="abc")
    before = len(state(client, who["builder"])["loads"])
    r = client.post("/api/import-csv", headers=who["plant"], json={"po_id": "PO-9", "csv": bad})
    assert r.status_code == 422 and "Line 3" in r.json()["detail"]
    assert len(state(client, who["builder"])["loads"]) == before  # nothing half-imported
    good = head + row.format(n=1, water=160) + row.format(n=2, water=180)
    a, b = client.post("/api/import-csv", headers=who["plant"], json={"po_id": "PO-9", "csv": good}).json()["ids"]
    for load in (a, b):
        r = send(client, who["site"], load, "site_check", CHECK | {"water_l": 0}, offline=True,
                 device_ts=db.now().isoformat(), client_id=f"offline-{load}")
        assert r.status_code == 201, r.text
    assert any(f["code"] == "drift" for f in one(client, who["qa"], b)["findings"])
    assert one(client, who["qa"], a)["split"]["payable"] == 624_000  # 20% advance
    seven = CUBE | {"age": 7, "readings": [15, 15, 15]}
    assert set(send(client, who["lab"], a, "cube", seven).json()["loads"]) == {a, b}
    assert one(client, who["qa"], b)["status"] == "warning"
    assert any("7-day" in m["text"] for m in state(client, who["builder"])["messages"])
    spread = CUBE | {"readings": [20, 34, 36]}
    assert send(client, who["lab"], a, "cube", spread).status_code == 201
    assert [one(client, who["qa"], x)["status"] for x in (a, b)] == ["retest", "retest"]
    assert send(client, who["lab"], a, "cube", CUBE | {"readings": [34, 34, 34]}).status_code == 201
    assert [one(client, who["qa"], x)["status"] for x in (a, b)] == ["safe", "safe"]


def test_login_rate_limit(client):
    codes = [client.post("/api/login", json={"username": "lab", "password": "no"}).status_code for _ in range(7)]
    assert codes[-1] == 429


def test_telegram_delivery(client, who, monkeypatch):
    from app import notify
    sent = []
    monkeypatch.setattr(notify, "_api", lambda method, **p: sent.append(p))
    with db.connect() as conn:
        conn.execute("UPDATE users SET chat_id=111 WHERE username='site'")
        conn.execute("UPDATE users SET chat_id=222 WHERE username='plant'")
    notify._deliver([{"role": "site", "plant": None, "text": "late"}, {"role": "plant", "plant": "Other", "text": "x"}])
    assert sent == [{"chat_id": 111, "text": "late"}]  # another plant's alert is not delivered

    def boom(*a, **k):
        raise RuntimeError("network")
    monkeypatch.setattr(notify, "_api", boom)
    notify._deliver([{"role": "site", "plant": None, "text": "late"}])  # must not raise


def test_outside_demo_mode(client, who, monkeypatch):
    from app import auth
    monkeypatch.setattr(auth, "DEMO_MODE", False)
    assert client.post("/api/demo/reset", headers=who["builder"]).status_code == 403
    client.post("/api/demo/reset", headers=who["builder"])
    with monkeypatch.context() as m:
        m.setattr(auth, "DEMO_MODE", True)
        client.post("/api/demo/reset", headers=who["builder"])
    ok = CHECK | {"override_reason": "Pump already primed"}
    assert send(client, who["site"], "L-104", "site_check", ok).status_code == 201
    r = send(client, who["lab"], "L-104", "cube", CUBE)
    assert r.status_code == 409 and "28 days old" in r.json()["detail"]
