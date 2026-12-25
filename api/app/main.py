"""HTTP API, live updates and static files."""
import asyncio
import csv
import html
import io
import json
import logging
import re
import secrets
import threading
import time
import xml.etree.ElementTree as ET
from contextlib import asynccontextmanager
from datetime import timedelta, timezone
from pathlib import Path
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationError, field_validator, model_validator

from . import ai, auth, db, demo, ledger, logic, notify

log = logging.getLogger("pour")
version = 0  # bumped on every change; websocket clients watch it (single process)


def changed(conn):
    """Commit, then tell clients and Telegram."""
    global version
    fresh = db.sweep(conn)
    conn.commit()
    version += 1
    notify.send(fresh)


def _background(stop):
    """Time-based changes: trucks running late, holds that start after 48 hours of silence."""
    while not stop.wait(30):
        try:
            with db.connect() as conn:
                db.lock(conn)
                changed(conn)
        except Exception:
            log.exception("background sweep failed")


@asynccontextmanager
async def lifespan(_app):
    if not auth.SECRET or (not auth.DEMO_MODE and len(auth.SECRET) < 32):
        raise RuntimeError("Set SECRET_KEY (32+ characters), or DEMO_MODE=1 for local demos.")
    with db.connect() as conn:
        db.lock(conn)
        conn.execute(db.SCHEMA)
        demo.seed_users(conn)
    stop = threading.Event()
    for target in (_background, notify.poll_links):
        threading.Thread(target=target, args=(stop,), daemon=True).start()
    yield
    stop.set()


app = FastAPI(title="Stratum", lifespan=lifespan,
              docs_url="/docs" if auth.DEMO_MODE else None, redoc_url=None,
              openapi_url="/openapi.json" if auth.DEMO_MODE else None)

MAX_BODY = 2_000_000


@app.middleware("http")
async def guard(request: Request, call_next):
    if "transfer-encoding" in request.headers:
        return JSONResponse({"detail": "Content-Length required"}, status_code=411)
    if int(request.headers.get("content-length") or 0) > MAX_BODY:
        return JSONResponse({"detail": "Upload too large"}, status_code=413)
    if logic.CONTROL.search(request.scope["path"]):  # no such record or file, and PostgreSQL refuses NUL
        return JSONResponse({"detail": "Not found"}, status_code=404)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    if not request.url.path.startswith(("/docs", "/openapi")):
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; "
            "media-src 'self' blob:; connect-src 'self' ws: wss:; worker-src 'self' blob:; frame-ancestors 'none'")
    if request.url.path.startswith("/api"):
        response.headers["Cache-Control"] = "no-store"
    return response


def problem(errors):
    """First validation error as one line. It may quote the client's own keys, which UTF-8 cannot always encode."""
    where = ".".join(str(p) for p in errors[0]["loc"] if p != "body")
    return f"{where or 'value'}: {errors[0]['msg'].removeprefix('Value error, ')}"[:300].encode("utf-8", "backslashreplace").decode()


@app.exception_handler(RequestValidationError)
async def invalid(_request, e):
    return JSONResponse({"detail": problem(e.errors())}, status_code=422)


def current_user(request: Request):
    header = request.headers.get("authorization", "")
    try:
        token = auth.read_token(header.removeprefix("Bearer "))
    except ValueError:
        token = None
    if token:
        with db.connect() as conn:
            user = conn.execute("SELECT username, password, role, plant, chat_id FROM users WHERE username=%s", (token[0],)).fetchone()
        if user and secrets.compare_digest(auth.password_tag(user.pop("password")).encode(), token[1].encode()):
            return user
    raise HTTPException(401, "Please sign in")


def require(*roles):
    def check(user=Depends(current_user)):
        if user["role"] not in roles:
            raise HTTPException(403, "Your role cannot do this")
        return user
    return check


# ---------- models ----------

MULTILINE = {"note", "reason", "override_reason", "csv"}


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, allow_inf_nan=False)

    @field_validator("*")
    @classmethod
    def no_control_characters(cls, value, info):
        if isinstance(value, str) and info.field_name != "password" and (
                logic.CONTROL.search(value) or (info.field_name not in MULTILINE and re.search(r"[\t\n\r]", value))):
            raise ValueError("contains characters that cannot be stored")
        return value


Text = Field(min_length=1, max_length=80)
Note = Field(min_length=3, max_length=500)
PHOTO = Field(max_length=800_000, pattern=r"^data:image/(jpeg|png);base64,[A-Za-z0-9+/=]+$")


class Login(Strict):
    username: str = Field(max_length=40)
    password: Annotated[str, StringConstraints(strip_whitespace=False, max_length=200)]


class Weights(Strict):
    cement: float = Field(gt=0, le=1e5)
    sand: float = Field(gt=0, le=1e5)
    aggregate: float = Field(gt=0, le=1e5)
    water: float = Field(gt=0, le=1e5)
    admixture: float = Field(ge=0, le=1e4)


class NewLoad(Strict):
    po_id: str = Text
    truck: str = Text
    volume_m3: float = Field(gt=0, le=15)
    lot: str = Text
    critical: bool = False
    target: Weights
    actual: Weights
    batched_at: str | None = None


class CsvImport(Strict):
    po_id: str = Text
    csv: str = Field(min_length=1, max_length=500_000)


class PurchaseOrder(Strict):
    plant: str = Text
    project: str = Text
    grade: str = Text
    fck: float = Field(gt=0, le=150)
    rate_paise: int = Field(gt=0, le=10**9)
    pump_rate_paise: int = Field(ge=0, le=10**9)
    wait_free_min: int = Field(ge=0, le=1440)
    wait_rate_paise_per_hr: int = Field(ge=0, le=10**9)
    time_limit_min: int = Field(ge=15, le=600)
    slump_min: int = Field(ge=0, le=300)
    slump_max: int = Field(ge=0, le=300)
    sampling: Literal["every", "critical", "standard"]
    advance_pct: int = Field(ge=0, le=100)
    early_frac: float = Field(gt=0, le=1)
    ordered_m3: float = Field(gt=0, le=1e6)
    archived: bool = False

    @model_validator(mode="after")
    def slump_order(self):
        if self.slump_min > self.slump_max:
            raise ValueError("slump_min must not exceed slump_max")
        return self


class Empty(Strict):
    pass


class SiteCheck(Strict):
    slump_mm: float = Field(ge=0, le=300)
    water_l: float = Field(ge=0, le=2000)
    bay: Literal["A1", "A2", "B1", "B2", "C1", "C2"]
    pump_hours: float = Field(default=0, ge=0, le=24)
    photo: str | None = Field(default=None, max_length=800_000, pattern=r"^data:image/(jpeg|png);base64,[A-Za-z0-9+/=]+$")
    override_reason: str | None = Field(default=None, max_length=500)


class Rejected(Strict):
    reason: str = Note


class Cube(Strict):
    age: Literal[7, 28]
    readings: list[float] = Field(min_length=3, max_length=3)
    photo: str = PHOTO
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)

    @model_validator(mode="after")
    def positive(self):
        if not all(0 < r <= 200 for r in self.readings):
            raise ValueError("each reading must be between 0 and 200 MPa")
        return self


class NoteOnly(Strict):
    note: str = Note


class Resolve(Strict):
    release: bool
    note: str = Note


# event type -> (roles, payload model, source)
EVENTS = {
    "plant_exit": (("plant", "builder"), Empty, "machine"),
    "site_arrival": (("plant", "builder"), Empty, "machine"),
    "site_check": (("site",), SiteCheck, "human"),
    "rejected": (("site",), Rejected, "human"),
    "cube": (("lab",), Cube, "human"),
    "confirm_hold": (("qa", "builder"), NoteOnly, "human"),
    "plant_reply": (("plant",), NoteOnly, "human"),
    "resolve": (("qa", "builder"), Resolve, "human"),
}


class NewEvent(Strict):
    type: str
    data: dict = {}
    client_id: str | None = Field(default=None, min_length=8, max_length=64, pattern=r"^[\w-]+$")
    device_ts: str | None = Field(default=None, max_length=40)
    offline: bool = False


def parse(model, data):
    try:
        return model.model_validate(data).model_dump()
    except ValidationError as e:
        raise HTTPException(422, problem(e.errors())) from None


def valid_time(value):
    if value is None:
        return None
    try:
        t = logic.parse_ts(value)
        if t.tzinfo is None:
            raise HTTPException(422, "Time must include a timezone")
        return t.astimezone(timezone.utc).isoformat()
    except (ValueError, OverflowError):
        raise HTTPException(422, "Time must be ISO 8601") from None


def not_future(value):
    if logic.parse_ts(value) > db.now() + timedelta(minutes=5):
        raise HTTPException(422, "That time is in the future")


# ---------- auth ----------

attempts: dict[tuple, list[float]] = {}
attempts_lock = threading.Lock()
signed_in: dict[tuple, float] = {}  # (username, address) -> last success; forgotten on restart


def limit_attempts(*limits):
    """Count this attempt before the password is checked, so parallel guesses cannot slip past the limit."""
    since = time.time() - 60
    with attempts_lock:
        if len(attempts) > 10_000:
            for key in [k for k, times in attempts.items() if times[-1] < since]:
                del attempts[key]
        recent = {key: [t for t in attempts.get(key, []) if t > since] for key, _ in limits}
        if any(len(recent[key]) >= most for key, most in limits):
            raise HTTPException(429, "Too many attempts. Wait a minute.")
        for key, times in recent.items():
            attempts[key] = [*times, time.time()]


@app.post("/api/login")
def login(body: Login, request: Request):
    here = (body.username, request.client.host if request.client else "")
    anywhere = (body.username,)  # the address can be forged or changed, so it is not the only limit
    # guessing from elsewhere must not lock out a person at an address they used in the last day
    known = signed_in.get(here, 0) > time.time() - 86400
    limit_attempts((here, 5), *([] if known else [(anywhere, 20)]))
    with db.connect() as conn:
        user = conn.execute("SELECT * FROM users WHERE username=%s", (body.username,)).fetchone()
    if not auth.check_password(body.password, user["password"] if user else auth.DUMMY) or not user:
        raise HTTPException(401, "Wrong username or password")
    with attempts_lock:
        attempts.pop(here, None)
        if not known:
            attempts.pop(anywhere, None)
        signed_in[here] = time.time()
    return {"token": auth.make_token(user["username"], user["password"]), "username": user["username"], "role": user["role"]}


@app.get("/api/health")
def health():
    with db.connect() as conn:
        conn.execute("SELECT 1")
    return {"ok": True}


# ---------- reading ----------

MONEY = {"builder", "qa", "accounts", "plant"}


def visible(user, loads):
    return [s for s in loads if user["role"] != "plant" or s["plant"] == user["plant"]]


def public(user, s):
    """Strip rates and amounts for site and lab."""
    out = {**s}
    if user["role"] not in MONEY:
        out.pop("amount")
        out["po"] = {k: v for k, v in out["po"].items() if "paise" not in k and k != "advance_pct"}
    else:
        out["split"] = dict(zip(("payable", "held", "pending"), logic.split_amount(s)))
    return out


@app.get("/api/state")
def state(user=Depends(current_user)):
    with db.connect() as conn:
        loads, lost = db.snapshot(conn)
        loads = visible(user, loads)
        pos = [{"id": r["id"], **po} for r in conn.execute("SELECT * FROM purchase_orders ORDER BY id") if (po := db.read_po(r["data"]))]
        damaged = db.damaged(conn)
        messages = conn.execute(
            "SELECT ts, role, text, load_id FROM messages WHERE (%s IN ('builder','qa') OR role=%s) "
            "AND (%s::text IS NULL OR plant=%s) ORDER BY seq DESC LIMIT 30",
            (user["role"], user["role"], user["plant"], user["plant"])).fetchall()
    open_loads = [s for s in loads if not s["po"]["archived"]]
    out = {
        "me": {"username": user["username"], "role": user["role"], "telegram": bool(user["chat_id"])},
        "demo": auth.DEMO_MODE, "bays": logic.BAYS, "messages": messages, "server_time": db.now().isoformat(),
        "loads": [public(user, s) for s in open_loads],
    }
    if user["role"] in ("builder", "qa", "accounts"):
        out |= {"missing_loads": lost, "damaged_records": damaged}
    if user["role"] in MONEY:
        out["totals"] = logic.settlement(open_loads)
        out["scorecard"] = logic.scorecard(loads)
        out["purchase_orders"] = [p for p in pos if user["role"] != "plant" or p["plant"] == user["plant"]]
    else:
        out["purchase_orders"] = [{"id": p["id"], "project": p["project"], "grade": p["grade"]} for p in pos if not p["archived"]]
    return out


def find(loads, user, load_id):
    for s in visible(user, loads):
        if s["id"] == load_id:
            return s
    raise HTTPException(404, "Load not found")


@app.get("/api/loads/{load_id}")
def load_detail(load_id: str, user=Depends(current_user)):
    with db.connect() as conn:
        loads = db.all_loads(conn)
        s = find(loads, user, load_id)
        events = db.events_of(conn, load_id)
        check = ledger.verify(events, db.checkpoint_heads(conn, load_id))
    timeline = []
    for e in events:
        data = json.loads(e["payload"])
        if user["role"] not in MONEY:
            data.pop("po", None)
        timeline.append({k: e[k] for k in ("type", "source", "actor", "ts", "device_ts", "hash")} | {"data": data})
    return {**public(user, s), "timeline": timeline, "ledger": check,
            "forensics": logic.forensics(s, loads) if user["role"] in MONEY else None}


# ---------- advice ----------

MAX_FACTS = 8_000  # characters of JSON; keeps the whole prompt inside the model's context


class Ask(Strict):
    topic: str = Field(max_length=20)
    facts: dict
    options: list[Annotated[str, Field(min_length=1, max_length=80)]] = Field(min_length=2, max_length=10)


@app.post("/api/advise")
def advise(body: Ask, user=Depends(current_user)):
    if body.topic not in ai.PROMPTS:
        raise HTTPException(422, "Unknown topic")
    if body.topic in ai.PLANT_ONLY and user["role"] != "plant":
        raise HTTPException(403, "Your role cannot do this")
    try:
        facts = json.dumps(body.facts, allow_nan=False)
    except (ValueError, RecursionError):
        raise HTTPException(422, "facts: numbers must be finite and nesting shallow") from None
    if len(facts) > MAX_FACTS:
        raise HTTPException(413, "Too many facts")
    try:
        return ai.advise(body.topic, facts, body.options)
    except ai.Unavailable as e:
        raise HTTPException(503, str(e)) from None


# ---------- writing ----------

def same_batch(conn, data, batched_at):
    """Id of a load that already records this batch: the same truck at the same time, or the same truck, volume, lot
    and weights on the same day. Real batches never repeat every weight exactly."""
    weights = f'"actual": {json.dumps(data["actual"], sort_keys=True)}'  # as db.append stores it
    for r in conn.execute("SELECT load_id, device_ts, payload FROM events JOIN loads ON loads.id=load_id WHERE po_id=%s "
                          "AND type='batched' AND (device_ts=%s OR strpos(payload, %s) > 0)", (data["po_id"], batched_at, weights)):
        try:
            old = json.loads(r["payload"])
            same_truck = logic.truck_key(old["truck"]) == logic.truck_key(data["truck"])
            if same_truck and (r["device_ts"] == batched_at or all(old[k] == data[k] for k in ("batch_date", "volume_m3", "lot", "actual"))):
                return r["load_id"]
        except (KeyError, TypeError, ValueError, RecursionError):  # damaged in the database: reported elsewhere
            continue


def create_load(conn, user, body: NewLoad):
    row = conn.execute("SELECT data FROM purchase_orders WHERE id=%s", (body.po_id,)).fetchone()
    if not row:
        raise HTTPException(404, f"Purchase order {body.po_id} not found")
    po = db.read_po(row["data"])
    if not po:
        raise HTTPException(409, f"Purchase order {body.po_id} is damaged. Save its terms again.")
    if user["role"] == "plant" and po["plant"] != user["plant"]:
        raise HTTPException(403, "That purchase order belongs to another plant")
    if po["archived"]:
        raise HTTPException(409, "Purchase order is closed")
    batched_at = valid_time(body.batched_at) or db.now().isoformat()
    not_future(batched_at)
    if logic.parse_ts(batched_at).year < 2000:
        raise HTTPException(422, "Batch time is too old")
    data = body.model_dump(exclude={"batched_at"})
    data |= {"po": po, "batch_date": str(logic.parse_ts(batched_at).astimezone(logic.IST).date())}
    if twin := same_batch(conn, data, batched_at):
        raise HTTPException(409, f"This batch for truck {body.truck} is already recorded as {twin}")
    load_id = f"L-{secrets.token_hex(4).upper()}"
    conn.execute("INSERT INTO loads VALUES (%s,%s)", (load_id, body.po_id))
    db.append(conn, load_id, "batched", data, user["username"], "machine", batched_at)
    return load_id


@app.post("/api/loads", status_code=201)
def new_load(body: NewLoad, user=Depends(require("plant", "builder"))):
    with db.connect() as conn:
        db.lock(conn)
        load_id = create_load(conn, user, body)
        changed(conn)
    return {"id": load_id}


@app.post("/api/import-csv", status_code=201)
def import_csv(body: CsvImport, user=Depends(require("plant", "builder"))):
    reader = csv.DictReader(io.StringIO(body.csv.lstrip("\ufeff")))
    try:
        rows = [(reader.line_num, row) for row in reader]
    except csv.Error as e:
        raise HTTPException(422, f"Line {reader.line_num + 1}: not a valid CSV file ({e})") from None
    if not rows or len(rows) > 500:
        raise HTTPException(422, "Send 1 to 500 rows with a header line")
    ids, seen = [], {}
    with db.connect() as conn:  # all rows or none
        db.lock(conn)
        for n, row in rows:
            try:
                load = NewLoad.model_validate({
                    "po_id": body.po_id, "truck": row.get("truck"), "volume_m3": row.get("volume_m3"),
                    "lot": row.get("lot"), "critical": row.get("critical") or False,
                    "batched_at": row.get("batched_at") or None,
                    "target": {m: row.get(f"target_{m}") for m in logic.MATERIALS},
                    "actual": {m: row.get(f"actual_{m}") for m in logic.MATERIALS},
                })
                if (same := seen.setdefault(load.model_dump_json(), n)) != n:
                    raise HTTPException(422, f"the same as line {same}")
                ids.append(create_load(conn, user, load))
            except ValidationError as e:
                raise HTTPException(422, f"Line {n}: {problem(e.errors())}") from None
            except HTTPException as e:
                raise HTTPException(e.status_code, f"Line {n}: {e.detail}") from None
        changed(conn)
    return {"ids": ids}


@app.post("/api/loads/{load_id}/events", status_code=201)
def add_event(load_id: str, body: NewEvent, user=Depends(current_user)):
    if body.type not in EVENTS:
        raise HTTPException(422, "Unknown event type")
    roles, model, source = EVENTS[body.type]
    if user["role"] not in roles:
        raise HTTPException(403, "Your role cannot do this")
    data = parse(model, body.data)
    # a client clock is only trusted for machine feeds, or kept beside server time for offline entries
    device_ts = valid_time(body.device_ts) if source == "machine" or body.offline else None
    if body.offline and not device_ts:
        raise HTTPException(422, "An offline entry needs device_ts, the phone's time")
    with db.connect() as conn:
        db.lock(conn)
        used = body.client_id and conn.execute("SELECT load_id, type, actor FROM events WHERE client_id=%s", (body.client_id,)).fetchone()
        if used:
            if used != {"load_id": load_id, "type": body.type, "actor": user["username"]}:
                raise HTTPException(409, "This entry ID was already used for another entry")
            return {"ok": True, "duplicate": True}
        loads = db.all_loads(conn)
        s = find(loads, user, load_id)
        if source == "machine" and device_ts:  # these times set the waiting charge
            not_future(device_ts)
            earlier = max(s["batched_at"], (body.type == "site_arrival" and s["exit_at"]) or "")
            if logic.minutes(device_ts, earlier) > 5:  # an honest clock can be a little behind; build_load evens that out
                raise HTTPException(422, "That time is before an earlier step of this load")
        targets = apply_rules(body, data, s, loads)
        for target, payload in targets:
            client_id = body.client_id and (body.client_id if target == load_id else f"{body.client_id}:{target}")
            db.append(conn, target, body.type, payload, user["username"], source, device_ts, client_id)
        changed(conn)
    return {"ok": True, "loads": [t for t, _ in targets]}


def apply_rules(body, data, s, loads):
    """Check the event is allowed now; return [(load_id, payload)] to record."""
    def no(message):
        raise HTTPException(409, message)

    delivered_or_refused = s["check"] or s["rejected"]
    kind = body.type
    if kind == "plant_exit" and (s["exit_at"] or delivered_or_refused):
        no("Exit is already recorded")
    if kind == "site_arrival" and (s["arrival_at"] or delivered_or_refused):
        no("Arrival is already recorded")
    if kind in ("site_check", "rejected") and delivered_or_refused:
        no("This truck was already accepted or refused")
    if kind == "site_check":
        warn = s["risk"] == "over" or not s["po"]["slump_min"] <= data["slump_mm"] <= s["po"]["slump_max"]
        # offline entries are never refused for this: the pour has happened and must stay on record
        if warn and not body.offline and len(data["override_reason"] or "") < 3:
            no("This load has a warning. Give a reason to accept it.")
    if kind in ("confirm_hold", "resolve") and s["compromised"]:
        no(f"This record cannot be trusted ({s['compromised']}). Its payment stays on hold.")
    if kind == "confirm_hold" and not (s["status"] in ("review", "held") and not s["confirmed"] and not s["resolution"]):
        no("There is no failed result waiting for confirmation")
    if kind == "plant_reply" and s["status"] not in ("review", "held"):
        no("There is nothing to reply to")
    if kind == "resolve" and not (s["status"] in ("review", "held") or (s["over_po"] and s["status"] == "safe")):
        no("This load has no open hold")
    if kind != "cube":
        return [(s["id"], data)]

    if not s["check"]:
        no("Cubes can only be recorded for a delivered load")
    key = "cube7" if data["age"] == 7 else "cube28"
    if s[key] and not (data["age"] == 28 and s[key]["outcome"] == "suspect"):
        no(f"The {data['age']}-day result is already recorded")
    if not auth.DEMO_MODE and db.now() - logic.parse_ts(s["check"]["recorded_at"]) < timedelta(days=data["age"]):
        no(f"This concrete is not {data['age']} days old yet")
    if s[key]:  # retest: replaces the suspect result on every load the old sample spoke for
        covers = [x["id"] for x in loads if x[key] and x[key]["sample_of"] == s[key]["sample_of"]]
    elif data["age"] == 28 and s["cube7"] and s["cube7"]["sample_of"] == s["id"]:  # same group as at 7 days
        covers = [x["id"] for x in loads if x["cube7"] and x["cube7"]["sample_of"] == s["id"] and not x[key]]
    else:
        covers = logic.sample_coverage(s, loads)
        done = {x["id"] for x in loads if x[key]}  # never overwrite another load's own result
        covers = [c for c in covers if c not in done]
    covers = [s["id"], *(c for c in covers if c != s["id"])]
    return [(load_id, data | {"sample_of": s["id"]}) for load_id in covers]


@app.put("/api/po/{po_id}")
def save_po(po_id: str, body: PurchaseOrder, user=Depends(require("builder"))):
    if not po_id.replace("-", "").isalnum() or len(po_id) > 40:
        raise HTTPException(422, "Order number: letters, digits and dashes only")
    with db.connect() as conn:
        db.lock(conn)
        demo.put_po(conn, po_id, body.model_dump())
        changed(conn)
    return {"ok": True}


@app.post("/api/checkpoint")
def checkpoint(user=Depends(require("builder", "qa", "plant"))):
    """Save the latest hash of every load. Keep the returned code somewhere outside this system."""
    with db.connect() as conn:
        db.lock(conn)
        rows = conn.execute("SELECT DISTINCT ON (load_id) load_id, hash FROM events ORDER BY load_id, seq DESC").fetchall()
        allowed = {s["id"] for s in visible(user, db.all_loads(conn))}
        heads = {r["load_id"]: r["hash"] for r in rows if r["load_id"] in allowed}
        stamp = db.now().isoformat()
        conn.execute("INSERT INTO checkpoints (ts, by_user, heads) VALUES (%s,%s,%s)", (stamp, user["username"], json.dumps(heads)))
    return {"ts": stamp, "loads": len(heads), "heads": heads}


@app.post("/api/loads/{load_id}/tamper-test")
def tamper_test(load_id: str, user=Depends(require("builder", "qa"))):
    """Alter a copy in memory and show that verification catches it. Nothing is written."""
    with db.connect() as conn:
        find(db.all_loads(conn), user, load_id)
        events = db.events_of(conn, load_id)
        heads = db.checkpoint_heads(conn, load_id)
    copy = [dict(e) for e in events]
    target = next((e for e in copy if e["type"] == "site_check"), copy[0])
    data = json.loads(target["payload"])
    field = "water_l" if target["type"] == "site_check" else "volume_m3"
    before = data[field]
    data[field] = 0 if before else 35
    target["payload"] = json.dumps(data, sort_keys=True)
    return {"field": field, "from": before, "to": data[field],
            "original": ledger.verify(events, heads), "tampered": ledger.verify(copy, heads)}


@app.get("/api/tally.xml")
def tally(user=Depends(require("builder", "accounts"))):
    with db.connect() as conn:
        loads = [s for s in db.all_loads(conn) if not s["po"]["archived"]]
    envelope = ET.Element("ENVELOPE")
    ET.SubElement(ET.SubElement(envelope, "HEADER"), "TALLYREQUEST").text = "Import Data"
    request = ET.SubElement(ET.SubElement(envelope, "BODY"), "IMPORTDATA")
    ET.SubElement(ET.SubElement(request, "REQUESTDESC"), "REPORTNAME").text = "Vouchers"
    data = ET.SubElement(request, "REQUESTDATA")
    for s in loads:
        payable = logic.split_amount(s)[0]
        if not payable or s["status"] not in ("safe", "released"):
            continue
        v = ET.SubElement(ET.SubElement(data, "TALLYMESSAGE"), "VOUCHER", VCHTYPE="Purchase", ACTION="Create")
        day = logic.parse_ts(s["batched_at"]).astimezone(logic.IST).strftime("%Y%m%d")
        for tag, text in (("DATE", day), ("VOUCHERTYPENAME", "Purchase"), ("REFERENCE", s["id"]),
                          ("PARTYLEDGERNAME", s["plant"]),
                          ("NARRATION", f"{s['volume_m3']:g} m3 {s['grade']}, truck {s['truck']}, {s['po_id']}")):
            ET.SubElement(v, tag).text = logic.CONTROL.sub("", text)
        value = f"{payable / 100:.2f}"
        # Tally convention: credit is positive with ISDEEMEDPOSITIVE=No, debit is negative with Yes
        for name, positive, amount in ((s["plant"], "No", value), ("Ready Mix Concrete Purchases", "Yes", "-" + value)):
            entry = ET.SubElement(v, "ALLLEDGERENTRIES.LIST")
            for tag, text in (("LEDGERNAME", name), ("ISDEEMEDPOSITIVE", positive), ("AMOUNT", amount)):
                ET.SubElement(entry, tag).text = logic.CONTROL.sub("", text)
    return Response(ET.tostring(envelope, encoding="utf-8"), media_type="application/xml",
                    headers={"Content-Disposition": "attachment; filename=stratum-tally.xml"})


@app.post("/api/telegram/link-code")
def link_code(user=Depends(current_user)):
    if not notify.TOKEN:
        raise HTTPException(409, "Telegram is not set up on this server")
    code = secrets.token_urlsafe(9)
    with db.connect() as conn:
        conn.execute("UPDATE users SET link_code=%s WHERE username=%s", (code, user["username"]))
    return {"command": f"/start {code}"}


@app.post("/api/demo/reset")
def demo_reset(user=Depends(require("builder"))):
    if not auth.DEMO_MODE:
        raise HTTPException(403, "Only available in demo mode")
    with db.connect() as conn:
        db.lock(conn)
        demo.reset(conn)
        changed(conn)
    return {"ok": True}


MAX_SOCKETS = 200
sockets = 0


@app.websocket("/ws")
async def live(ws: WebSocket):
    """Sends a bare 'changed' ping; data is fetched over the authenticated API."""
    global sockets
    await ws.accept()
    if sockets >= MAX_SOCKETS:  # clients still refresh every 15 s without it
        return await ws.close(1013)
    sockets += 1
    seen = version
    try:
        while True:
            try:
                if (await asyncio.wait_for(ws.receive(), timeout=1))["type"] == "websocket.disconnect":
                    break
            except asyncio.TimeoutError:
                pass
            if version != seen:
                seen = version
                await ws.send_text("changed")
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        sockets -= 1


DIST = (Path(__file__).resolve().parents[2] / "web" / "dist").resolve()


@app.get("/{path:path}", include_in_schema=False)
def web(path: str, request: Request):
    if path.startswith("api/") or not DIST.is_dir():
        raise HTTPException(404, "Not found")
    try:
        file = (DIST / path).resolve()
        found = file.is_relative_to(DIST) and file.is_file()
    except (OSError, ValueError):  # for example a name longer than the file system allows
        found = False
    if not found:
        file = DIST / "index.html"
    # hashed assets never change; everything else must be revalidated or updates stay invisible
    cache = "public, max-age=31536000, immutable" if file.parent.name == "assets" else "no-cache"
    if file.name == "index.html":  # link previews need absolute URLs; the address is only known here
        origin = html.escape(str(request.base_url).rstrip("/"), quote=True)
        return HTMLResponse(file.read_text(encoding="utf-8").replace("__ORIGIN__", origin), headers={"Cache-Control": cache})
    return FileResponse(file, headers={"Cache-Control": cache})
