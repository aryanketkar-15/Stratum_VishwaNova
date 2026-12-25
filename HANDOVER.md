# Stratum: project handover

This is the full context for whoever continues the project, person or AI assistant. It covers what the product is, why it was built this way, how every part works, how the parts talk to each other, how to run it, and what is still open.

State described: branch `feature/lifecycle`, 25 December 2026.

---

## 0. Read this first (rules for whoever continues)

1. **Work on `feature/lifecycle`.** `main` is older: it has neither the Live process, the bug fixes nor this file.
2. **Commits carry only the human author.** Do not add `Co-Authored-By` lines, "Generated with ..." lines or any AI tool as author or contributor, in commits or pull requests. This is a strict requirement of the repo owner.
3. **Never commit secrets.** API keys go in `.env`, which git ignores. Do not put a key in `.env.example`.
4. **Do not commit or push unless the owner of the work asks.**
5. **Ask before assuming** on product decisions. Open questions are in section 17.
6. **All data in the app is fictional.** Never present it as real results or real companies.
7. **Never claim "first", "only" or "AI-proven".** The product shows *evidence* and a *suspected* cause; a person decides.
8. Keep changes small and in the style of the surrounding code: plain SQL, standard library where possible, one-line comments that say *why*.

---

## A. The project in plain words (for anyone)

**What is it?** Stratum is a shared diary for every concrete truck that comes to a building site. It notes when the concrete was mixed, when the truck arrived, what happened at the gate, which part of the floor it was poured into, and how strong it turned out four weeks later.

**The problem it solves.** Concrete is only proven good 28 days after it is poured, when it is already part of the building. If it fails, everyone blames everyone, and the builder often stops paying the whole bill while people argue.

**What Stratum does about it.**
- It warns the site engineer before a truck that is too old is poured.
- It remembers exactly which truck went into which part of the floor.
- When a test fails, it shows what was different about that truck.
- It holds back the money for that one truck only. All the others are paid.

**Who uses it.**

| Person | What they do in the app |
| --- | --- |
| Builder | Orders concrete, sees what is safe to pay, decides on held payments |
| Concrete plant | Sends batch details, answers disputes, plans its materials and trucks |
| Site engineer | Checks each truck at the gate on a phone, even without signal |
| Lab technician | Enters the strength test results on a phone |
| Quality engineer | Confirms or releases a held payment |
| Accounts | Sees what to pay and exports it to the accounting software |

**One truck's story.** Truck 4 waits at the gate too long. The engineer is warned, pours it anyway and writes why. Four weeks later its test cube is weak. The app compares it with the other trucks, which passed, and points to delay or added water as the *likely* cause. The quality engineer confirms. Payment for truck 4 is held and the other four are paid. The plant can reply with its own side.

**What you can show a judge.** The real working record described above, and a "Live process" that acts out the whole life of one floor, from choosing a supplier to the final bill, with 3D views of the plant, the truck route and the pumping.

**What is honest to say.** The idea has been checked against published standards and desk research. No builder or plant has tried it yet. All names, prices and results in the app are made up.

---

## B. What we did, from start to finish

| Step | What we did | Why |
| --- | --- | --- |
| 1. Understanding | Studied the blueprint about the concrete payment problem | To fix the actual problem before building |
| 2. Planning | Planned the screens and interviewed the team about buyer, goals and rules | So decisions were made by the team, not guessed |
| 3. Spec | Wrote `.plans/pour-to-payment-spec.md` | One agreed list of rules and scope |
| 4. First build | Record of every truck, rules for money and faults, dashboard, phone screens, offline saving, three languages, Telegram alerts | The core product |
| 5. Design | Tried a blueprint theme (rejected), then a clean construction look with a building drawing in phases; redesigned the other pages and polished them | It had to look like a real tool, not a template |
| 6. Name | Renamed from "Pour-to-Payment" to **Stratum** | The old name was long and generic |
| 7. Whole lifecycle | Added Live process: 12 stages from supplier choice to billing, and a plant desk | To show a judge the whole journey, interactively |
| 8. Separate views | Builder sees only the builder's part; plant sees everything | A builder should not see the plant's suppliers, stock or customers |
| 9. 3D | 3D plant, city route with gate, and pumping onto the floor | To make the process visible |
| 10. AI advice | Local AI (Ollama), then Gemini as an option | Real reasoning on top of fixed rules, with a person always deciding |
| 11. Videos | Recorded narrated demo videos (kept on the original laptop, not in git) | For presenting |
| 12. Bug hunt | Deliberately attacked the app, fixed what broke, attacked again | So it survives judges and misuse |
| 13. Handover | README and this document | So others can continue without the original author |

---

## C. Technical details

The rest of this document (sections 1 to 21; section 20 is the in-depth "how and why", section 21 describes every screen) is the technical side.

---

## 1. The problem and the idea

Ready-mix concrete (RMC) strength is confirmed **28 days after pouring**, when the concrete is already part of the building. When a cube test fails, the plant, the driver and the site team blame each other, and the builder often freezes the plant's **whole** invoice. Nobody can show which truck went into which part of the floor, or what happened to it on the way.

**Stratum** (first called "Pour-to-Payment Trust Engine") keeps one shared record for every truck, from batching to the 28-day result, and:

- warns **before** a late or out-of-limit load is poured,
- shows the evidence and a suspected cause when a cube fails,
- holds payment for **that truck only**, so the rest is paid on time.

- **Buyer:** the builder (developer/contractor). They can require plants to join, which solves the "no plant wants to share data first" problem.
- **Goal of this build:** win an expo/hackathon (date and name still not fixed). Judged on technical depth, business viability, real-world proof, demo and design.
- **Team:** three developers.
- **Positioning:** "Stop bad concrete before it is poured, and pay truck by truck for what was good." Other products already record GPS and cube results, so the difference claimed is a **builder-side record across suppliers, tied to payment**.

Source documents in the repo:
- `docs/The Pour to Payment Trust.md`: the original blueprint (idea, market, failure causes).
- `.plans/pour-to-payment-spec.md`: the agreed product spec after a team interview and desk research. Items marked **(default)** were never confirmed by the team.

---

## 2. What the project contains: two halves

This is the most important thing to understand.

| | **A. The real record** | **B. Live process** |
| --- | --- | --- |
| Where | Dashboard tabs and the site/lab phone screens | "Live process" tab and "RMC desk" tab |
| Data | PostgreSQL, hash-chained events, real API | A simulation in the browser (`localStorage`) |
| Purpose | The actual product | A visual, interactive story of the whole lifecycle for judges and demos |
| Server writes | Yes | No (only the optional "Ask AI" call) |

The two halves **do not share data**. Truck 4 in the real record and truck 4 in the simulation are unrelated.

---

## 3. Stack and why

| Choice | Why |
| --- | --- |
| FastAPI (Python) | Small team, quick to write and validate with pydantic |
| PostgreSQL 17 in Docker | Real database, triggers for append-only tables |
| psycopg with plain SQL, no ORM | Few tables, the queries are simple and readable |
| Append-only event log + SHA-256 chain per load | Trust is the product: history cannot be edited quietly. State is computed from events, so there is one source of truth |
| Money as integer **paise** | No floating point rounding errors in bills |
| React 19 + Vite 8, plain CSS | Fast build, no UI framework or CSS framework |
| No router library | The URL hash is enough (`#payments`, `#process/lab`) |
| One web app for dashboard and phone | One codebase; phone screens are chosen by role |
| Service worker + `localStorage` queue | Sites lose signal |
| Telegram, not WhatsApp | Free, simple bot API, no business approval |
| three.js | The 3D plant, city route and pumping slab |
| Remotion (`@remotion/player`) | The interactive "Whole journey" animation that can be paused, scrubbed and stepped |
| Ollama or Gemini for "Ask AI" | Local and private by default; Gemini when an online model is wanted |
| Self-hosted DM Sans font | Strict CSP (`default-src 'self'`): no external fonts, tiles or CDNs |

---

## 4. Repository map

```
api/
  app/
    main.py     HTTP API, validation, permissions, login limits, WebSocket, static files
    logic.py    Pure business rules: load state, findings, money, forensics, sampling. No database
    db.py       Schema, event appending, reading and verifying all loads, alerts
    ledger.py   SHA-256 hash chain
    auth.py     scrypt passwords, signed tokens
    ai.py       "Ask AI": prompts, Gemini and Ollama calls, answer checks
    notify.py   Telegram sending and account linking
    demo.py     Demo users and seeded demo data
    manage.py   Command to create a user or change a password
  tests/        test_logic.py, test_api.py, test_ai.py, test_abuse.py (attack cases)
  requirements.txt
web/
  src/
    main.jsx        Sign-in, role routing, service worker registration
    api.js          fetch wrapper, session, live state hook, formatting, STATUS table
    Dashboard.jsx   Tabs, Pour map, truck record drawer
    Journey.jsx     The isometric building drawing on the Pour map and sign-in
    Pages.jsx       Trucks, Payments, Disputes, Suppliers, Orders, QR labels, Alerts, Settings
    Phone.jsx       Site engineer and lab phone screens
    offline.js      Offline queue (+ offline.test.mjs)
    i18n.js         English, Hindi, Marathi for phone screens
    ui.jsx          Shared pieces (badge, error boundary, money totals ...)
    Dialog.jsx      Native <dialog> modal and confirm button
    styles.css      The whole visual design
    life/           Live process (section 9)
  public/           sw.js, manifest.json, icon.svg, og.png
sim/            sim.py (plays plant and GPS against the API), sample-batches.csv
docs/           Original blueprint
.plans/         Product spec
docker-compose.yml   PostgreSQL only
Dockerfile           Web build + API in one image
render.yaml          Render hosting description (nothing has been deployed)
run_demo.py          One command to start everything locally
README.md            Short user guide
HANDOVER.md          This file
```

Not in git (they stay on the original laptop): `.env`, `demo/` (narrated demo videos), the local database, `web/dist`, virtual environments, `node_modules`.

---

## 5. How to set up and run

### 5.1 Requirements
Docker Desktop (running), Python 3.12+, Node.js 22.12+, git. Windows is what it was built on; on macOS/Linux use `api/.venv/bin/` instead of `api/.venv/Scripts/`.

### 5.2 First time

```powershell
git clone https://github.com/aryanketkar-15/Stratum_VishwaNova.git
```
```powershell
cd Stratum_VishwaNova
```
```powershell
git switch feature/lifecycle
```
```powershell
python -m venv api/.venv
```
```powershell
api/.venv/Scripts/pip install -r api/requirements.txt
```
```powershell
python run_demo.py
```

Open http://127.0.0.1:8000.

`run_demo.py` does three things: starts the database with `docker compose up -d --wait`, builds the web app **only if `web/dist` does not exist**, and starts uvicorn with `DEMO_MODE=1`, reading `.env` if present.

### 5.3 After changing code
- Changed `web/`: rebuild with `npm run build --prefix web`, then refresh the browser.
- Changed `api/`: stop the server (Ctrl+C) and start it again.
- Pulled a new version: stop, `pip install -r api/requirements.txt`, `npm ci --prefix web`, build, start, then **Settings → Reset demo data**.

### 5.4 Frontend hot reload (for development)
Run the API with `run_demo.py`, then in a second terminal:

```powershell
npm run dev --prefix web
```
Vite proxies `/api` and `/ws` to port 8000.

### 5.5 Demo accounts
Password for all: `demo1234` (demo mode only).

| User | Screens | Can do |
| --- | --- | --- |
| `builder` | Dashboard | Everything on the buyer side: orders, holds, releases, demo reset. In Live process sees only developer stages |
| `qa` | Dashboard | Confirm or release holds |
| `site` | Phone | Accept or refuse trucks at the gate |
| `lab` | Phone | Enter cube results |
| `plant` | Dashboard + RMC desk | Sees only its own trucks ("Sahyadri RMC"), imports batches, replies to disputes, all 12 Live stages |
| `accounts` | Dashboard | View payments, export Tally |

### 5.6 Phones
```powershell
python run_demo.py --lan
```
Camera scanning, location and offline start need HTTPS, so they need a deployed copy. Use `--lan` only on a trusted network.

### 5.7 Tests
Both passed at the last run. Section 19 says what they cover.

```powershell
cd api; .venv/Scripts/python -m pytest -q
```
```powershell
cd web; Get-ChildItem src -Recurse -Filter *.test.mjs | ForEach-Object { node $_.FullName }
```

### 5.8 Simulator
```powershell
api/.venv/Scripts/python sim/sim.py truck
```
`truck` sends a new truck (batched, leaves plant, reaches gate), `late` sends one near its time limit, `reset` reloads demo data.

---

## 6. Environment variables

`.env.example` lists them. `run_demo.py` reads `.env` from the project root; a hosted copy needs them in the host's settings.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | Default is the local Docker database `postgresql://pour:pour-local-only@127.0.0.1:5433/pour` |
| `DEMO_MODE` | `1` allows demo data, reset, the demo password and early cube results |
| `SECRET_KEY` | Signs logins; 32+ characters, required outside demo mode |
| `SEED_PASSWORD` | First users' password outside demo mode (8+ characters, not the demo one) |
| `TELEGRAM_BOT_TOKEN` | Enables Telegram alerts |
| `GEMINI_API_KEY` | If set, "Ask AI" uses Gemini only |
| `GEMINI_MODEL` | Default `gemini-helium` |
| `OLLAMA_URL` / `OLLAMA_MODEL` | Used when no Gemini key; default `http://127.0.0.1:11434`, `qwen3.5:9b` |
| `FORWARDED_ALLOW_IPS` | Trusted proxy addresses (set in the Dockerfile) |

---

## 7. How the parts communicate

```mermaid
flowchart LR
  subgraph Browser
    UI[Dashboard / Phone screens]
    Q[(Offline queue<br/>localStorage)]
    SIM[Live process store<br/>localStorage]
    SW[Service worker]
  end
  subgraph Server[FastAPI, one process]
    API[main.py] --> RULES[logic.py]
    API --> DB[db.py + ledger.py]
    API --> AI[ai.py]
    API --> TG[notify.py]
  end
  PG[(PostgreSQL)]
  PLANT[Plant system / sim.py / CSV]
  UI -- REST + Bearer token --> API
  UI -. offline .-> Q -- resend later --> API
  API -- "WebSocket: changed" --> UI
  PLANT -- REST --> API
  DB --> PG
  TG --> Telegram
  AI --> Ollama[Ollama local] 
  AI --> Gemini[Gemini API]
  SIM -- "Ask AI only" --> API
```

1. **Sign in:** `POST /api/login` returns a signed token (7 days). The browser stores it in `localStorage` and sends `Authorization: Bearer ...`.
2. **Read:** `GET /api/state` returns everything the role may see: loads, totals, alerts, orders, scorecard.
3. **Write:** every action is an event: `POST /api/loads/{id}/events` with `{type, data, client_id, device_ts, offline}`.
4. **After a write:** the server records alerts (`db.sweep`), commits, bumps a version number and sends Telegram messages.
5. **Live update:** `/ws` sends only the word `changed` (no data). The browser then calls `/api/state`. It also polls every 15 s.
6. **Background thread:** every 30 s it re-evaluates time-based things (late trucks, the 48 hour auto-hold).
7. **Offline:** the phone stores the entry with its own time and a random `client_id`, and resends every 10 s and when back online. The server ignores a repeat of the same `client_id`.

---

## 8. The real record (backend and dashboard)

### 8.1 Database tables
`users`, `purchase_orders` (JSON terms), `loads` (id, po), `events` (append-only, the history), `checkpoints` (saved latest hashes, append-only), `messages` (alerts). Triggers refuse `UPDATE` and `DELETE` on `events` and `checkpoints`. A PostgreSQL advisory lock serialises all writers so two events cannot chain onto the same head.

### 8.2 Events and who may send them

| Event | Sent by | Meaning |
| --- | --- | --- |
| `batched` | created by `POST /api/loads` or CSV (`plant`, `builder`) | Target and actual weights, truck, lot, volume. A copy of the order terms is stored inside, so later edits do not change old bills |
| `plant_exit`, `site_arrival` | `plant`, `builder` (machine feeds) | Times |
| `site_check` | `site` | Slump, water added, bay, pump hours, optional photo, reason if warned |
| `rejected` | `site` | Refused with reason |
| `cube` | `lab` | 7 or 28 days, three readings, photo, location |
| `confirm_hold`, `resolve` | `qa`, `builder` | Decide payment, with a note |
| `plant_reply` | `plant` | Plant's side of a dispute |

Other endpoints: `GET /api/loads/{id}` (history, forensics, chain check), `PUT /api/po/{id}` (`builder`), `POST /api/import-csv`, `POST /api/checkpoint` (`builder`,`qa`,`plant`), `POST /api/loads/{id}/tamper-test` (`builder`,`qa`; works on a copy), `GET /api/tally.xml` (`builder`,`accounts`), `POST /api/telegram/link-code`, `POST /api/demo/reset`, `POST /api/advise`, `GET /api/health`. API docs are at `/docs` in demo mode only.

### 8.3 Status of a load (`logic.status`)
`batched → transit → arrived → poured → (warning) → safe | review → held → released`, plus `retest` (cubes disagree) and `rejected`. A tampered record is forced to `held`.

### 8.4 Rules and why
- **Warn, do not block.** The site engineer may pour a late or out-of-slump truck but must give a reason, which is recorded. An offline entry is never refused, because the pour has already happened.
- **Time limit** is an order setting, default 120 min (IS 4926 gives 2 h). "Late" starts at exactly the limit; "soon" at 75%.
- **Cube result:** average of 3 readings against target (`fck`). If any reading differs more than 15% from the average: `suspect`, retest.
- **7-day early warning:** average below `early_frac` (0.65) of target.
- **Auto-hold:** a failed 28-day result left unconfirmed for 48 h is held.
- **Sampling** per order: `every` truck, `critical` pours only, or `standard` (one sample covers up to 50 m³ of the same order, day, plant, grade and rule).
- **Money:** concrete = volume × rate; pump = hours × rate; waiting = minutes beyond free time. An optional advance % applies only to a poured load with nothing against it. Safe to pay at 28 days.
- **Over order:** trucks beyond the ordered volume are not auto-payable (counted in the order the server recorded them).
- **Forensics:** compares with other loads of the same plant, day, lot and grade that have their own results (needs 3). Outputs: plant/lot, plant batching, transit/site, unclear, sample, or not enough data, each with a confidence and a next step (NDT, core test).
- **Scorecard:** pass rate, average wait, late and held counts per plant.

### 8.5 Protection against cheating (added after attack testing)
- Device times that are impossible are limited to what the server knows and flagged (`clock` finding). Cube age counts from when the server received the pour.
- Waiting is counted from no earlier than 15 minutes before the arrival was reported (`wait` finding).
- The same batch (truck + time, or truck + day + volume + lot + all weights) is refused with 409.
- Every read re-checks hashes and checkpoints; a changed load is held and left out of Tally; missing or damaged records are reported, not crashed on.
- Control characters are refused; bad input returns 4xx, not 500; body limit 2 MB.
- Login limits: 5 tries a minute per address + username, 20 per username (skipped for an address that signed in during the last day). Changing a password ends all sessions. Outside demo mode the server refuses to start while any user has the demo password.
- Role rules are enforced on the server, not only hidden in the UI.

### 8.6 Frontend of the real record
- **Pour map:** an "attention" banner (the one thing needing a person), money totals, the isometric building showing six journey phases and six bays coloured by status, and trucks not yet poured. **The owner likes this screen: do not redesign it without asking.**
- **Truck record drawer:** amounts, suspected cause with chart, findings, decision buttons, full history with hashes, tamper test.
- **Trucks, Payments, Disputes, Suppliers, Orders** (with CSV import), **QR labels, Alerts, Settings** (checkpoint, Telegram link, demo reset).
- **Phone:** scan QR or pick a truck; site form; lab form; language switch; queue and failed-entry banners.

### 8.7 Demo data
Plants "Sahyadri RMC" and "Mula Concrete"; order `PO-1` "Tower A, 5th floor", M30, 36 m³, ₹5,200/m³, pump ₹1,500/h, time limit 120 min, slump 100 to 160; archived history orders for the scorecard. Trucks L-101, 102, 103, 105 have passed; **L-104 is waiting at the gate** and is used for the live story. All fictional. Reset just before a demo, because truck 4's timer starts at the reset.

### 8.8 Expo demo, 90 seconds
1. Builder: four bays green, ₹1,30,800 safe to pay.
2. Site phone: truck 4 is late; airplane mode, slump, 35 L water, bay B2, reason, accept; reconnect.
3. Lab phone: 28 days, readings 21.6, 21.0, 21.6 with a photo.
4. QA: read the evidence, confirm hold.
5. Payments: only ₹31,200 held. Run the tamper test.

---

## 9. Live process (the simulation)

### 9.1 Why it exists
The owner wanted a judge to *see* the whole concrete lifecycle, interactively and step by step, not as a video: choosing a supplier, ordering, material planning, buying, dispatch, batching, quality, transport, gate, pumping, lab and billing, with 3D views, a live log, and a separate builder and plant point of view.

### 9.2 Files
```
life/
  Life.jsx       Shell: stage rail, clock controls, activity log, lazy loading of pages
  store.js       ALL simulation state and rules (the heart of Live process)
  pages/<id>.jsx One screen per stage, plus overview.jsx and rmc.jsx
  parts/         3D scenes, AI box, billing and lab maths, overview drawings
  README.md      Contract every page follows
```

### 9.3 State and clock
- One state object, saved in `localStorage` key `life`, shared by all tabs. A damaged value is replaced by a fresh one.
- Screens never change state directly: they call `act(type, data)`; `reduce` in `store.js` handles `reset, set, tick, pickSupplier, sendOrder, answerOrder, withdrawOrder, buy, receive, startPour, siteReady, traffic, verify, addWater, labTest, decide`.
- The clock ticks one simulated minute at 1, 2 or 6 per second. Only one tab drives it (`navigator.locks`).
- **Drive itself:** an autopilot makes each human decision with default choices. It adds 60 L of water to truck 4 so that there is a failure to investigate.
- **Fill in up to here:** runs the simulation until the chosen stage has something to show, or leaves it unchanged and says why.
- Stages have addresses (`#process/lab`).

### 9.4 Model numbers
Six trucks of 6 m³ (36 m³), bays A1 to C2, pumps P1 (A, B) and P2 (C). Batching 8 min, pumping 14 min, travel = distance × 1.8 / 2.5 / 4.2 minutes per km for light / normal / jam traffic. Limit 120 min. Mix per m³: cement 360, water 160, sand 730, aggregate 1120, admixture 3.6 kg. Cube target 30 MPa (7-day 21). **Estimated** strength = 38 − (water litres per m³ × 0.15) − (minutes past 90 × 0.08) + a small fixed per-truck variation, never below 0. Water capped at 200 L per truck. Starting stock is deliberately short of cement, so buying is needed. Gate code is derived from the truck number.

### 9.5 The 12 stages

| Stage (id) | Who | What it does |
| --- | --- | --- |
| overview | both | Remotion animation of all stages, stepped and scrubbed, with live figures |
| supplier | developer (plant sees read-only) | Rule-based score with adjustable weights and evidence; AI opinion |
| order | both | Developer sends; plant sees the customer's payment history and risk, sets advance/credit, accepts or declines |
| materials | plant | Required vs stock per material, silo drawings, hand-estimate what-if |
| procurement | plant | Quotes vs last price and quality, one-step negotiation, order, weighbridge receipt (GRN) |
| dispatch | plant | Truck timeline vs limit, gap slider, traffic, site ready, start pour |
| batching | plant | 3D plant (silos, bins, mixer, truck), target vs actual |
| quality | both | Risk per truck, what-if curve |
| transit | both | 3D city, trucks follow progress, camera views, ETAs |
| arrival | developer side | Gate code and QR, barrier opens |
| pumping | developer side | 3D slab, pumps, add water with confirm |
| lab | developer side | 7/28-day tests, floor plan, evidence chain, likely cause, report |
| billing | both | Ordered vs delivered vs billed, release/hold (builder, qa only), CSV export |
| rmc (tab) | plant | Daily desk: decisions, stock, production, fleet, flags, receivables |

The developer side sees 8 stages; the plant sees all 12. The builder must not see the plant's sourcing, silo capacity, fleet or customer records.

**Limit:** this hiding happens in the browser only. All simulation data is on the device.

### 9.6 3D scenes
Plain three.js, procedural geometry (no model files), pixel ratio capped, render only while visible and something moves, disposed on leaving the page. `parts/city3d.js` + `city-world.js`, `city-vehicles.js`, `city-path.js` (route), `city-kit.js`; `parts/batching-scene.jsx`; `parts/pumping-scene.js`.

---

## 10. "Ask AI"

Used on supplier, order, procurement, dispatch, quality and lab screens.

1. The page sends `{topic, facts, options}` to `POST /api/advise` (login required; order, procurement and dispatch are plant only; facts at most 8,000 characters).
2. `ai.py` adds a fixed instruction per topic and asks for JSON matching a schema, where `choice` must be one of `options`.
3. With `GEMINI_API_KEY`: Gemini Interactions API, `store: false`, low thinking. Otherwise Ollama `/api/chat`.
4. The answer is validated. Evidence or risks that quote a figure of 1,000 or more that was not sent are dropped; an invalid answer gives a 503. **No invented fallback.**
5. The person presses any "apply" button; the AI never acts by itself.

Why: the owner wanted real model reasoning, not only hardcoded rules. Rules still drive the scores, the autopilot and all money. Ollama keeps data local; `qwen3.5:9b` reasoned better than `llama3.1:8b` in tests. Models can still be wrong.

Local setup: install Ollama, `ollama pull qwen3.5:9b`. Gemini: key from https://aistudio.google.com/apikey into `.env`. On Gemini's free tier Google may use the content to improve its products.

---

## 11. Design decisions

- Light "construction software" look: white sheet, thin rules, one cobalt accent, dark band for money, DM Sans, only five text sizes, two weights, colours always paired with a text label.
- A floor-plan/blueprint theme was tried and **rejected** by the owner.
- The building "journey" drawing was inspired by the idea of phased construction drawings (seen on up.codes); it is original.
- The other pages were redesigned to each show their own view (timelines, bill strip, case files, ticket labels).
- Accessibility: real buttons and labels, keyboard focus, reduced-motion support, 360 px width without page overflow.
- Name "Stratum" was chosen by the owner. Availability was **not** checked (a crypto-mining protocol has the same name).

---

## 12. Project history (what happened and why)

| Commit | What |
| --- | --- |
| Checkpoint | Blueprint, spec and setup |
| Build Pour-to-Payment | Ledger, rules, settlement, dashboard, phone app, alerts |
| Stratum redesign | New theme, page redesigns, polish, rename, README |
| Live process | 12-stage simulation and RMC desk |
| Roles, 3D, AI | Separate builder/plant views, 3D city and gate, Ollama |
| Privacy fix | Plant details removed from builder screens |
| Bug hunt | Attack testing over two rounds: dozens of proven bugs fixed (server: money, sign-in, tamper checks; screens: offline queue, simulation stuck states, role mix-ups) |
| Ask AI with Gemini | Second provider |
| Handover | This file |

Method: decisions came from an interview (spec), then build. Later work used several helper agents, one per screen or task, followed by an attack round, fixes, and a second attack round.

---

## 13. Deployment (not done yet)

`Dockerfile` builds the web app and serves it with the API on one port; **one worker only**, because live updates and login limits are kept in memory. `render.yaml` describes a Render web service and database, with `DEMO_MODE=1` on. Check current plan limits and prices before creating anything.

Before real use: remove `DEMO_MODE`, start with an empty database, set `SECRET_KEY` and `SEED_PASSWORD`, give each person a password with `python -m app.manage <user> <role> [plant]` (run from `api/`), set up backups. A hosted copy has no Ollama, so set `GEMINI_API_KEY` for "Ask AI"; in demo mode anyone knowing the public password could use up its quota.

---

## 14. Known limits

- No direct link to batching software or real GPS: data arrives by API or CSV.
- Tally XML has never been imported into real TallyPrime.
- IS 456 / IS 4926 thresholds need a civil engineer's check.
- Hindi and Marathi wording needs a native speaker; server messages are English only.
- Six fixed bays per floor.
- Someone with database access who rewrites a chain, deletes newest entries, or removes the protection triggers can only be caught by a checkpoint file kept **outside** the system.
- A record flagged as tampered cannot be released in the app.
- A believable but false device time is not detected; a repeated batch with changed weights and time is not detected.
- One server process: a few sites, not thousands of trucks a day.
- **Live process** is made-up data in one browser: two devices cannot share a pour, and strength and travel times are estimates.
- In **Live process**, a truck released early stays payable even if its 28-day test then fails (open decision, section 17).
- "Ask AI" can be wrong. Its checks catch invented large figures, not wrong wording.
- The screens have no automated tests.
- Demo mode has a public password, so never put real data in a demo copy.
- The **Whole journey** animation uses Remotion, which needs a paid licence above a very small team size.
- `/api/state` rebuilds all loads each call: fine up to a few thousand loads (marked `shortcut:` in code). One database connection per request.

---

## 15. Not verified by anyone

A real Gemini answer (no key was available); camera QR scanning on a real phone; real Telegram delivery; printing; a Docker image build and Render deployment; Firefox and Safari; screen readers.

---

## 16. Business status (not proven)

Desk research only. No builder or plant has been interviewed; there is no data on how often cube failures cause payment disputes. Proposed (unvalidated) model: first site free, then a fee per m³ (₹10 to 15). Market figures in the blueprint have no source. Legal angle to check: RERA section 14(3) defect liability. On stage say: "validated against standards and law; a pilot is the next step." Cheap ways to add proof: three 30-minute talks with a builder or site engineer; time five people doing the phone check; ask for a non-binding pilot letter.

---

## 17. Open items and next ideas

**Decision waiting:** in Live process, if the builder releases a truck early and its 28-day test then fails, it still counts as safe to pay. Should the failure put it back on hold? (Suggested: yes, because the product promises payment only for concrete that proves good. Code: `money()` in `life/store.js`.)

**Open:** expo date and scoring sheet; who on the team owns what; confirm the **(default)** choices in the spec; licence check for Remotion (free only for very small teams); name availability.

**Possible next work:** move the simulation to the server (real privacy and two devices sharing one pour); deploy with HTTPS and test on phones; real Tally import; frontend tests; strength prediction from real data, maturity sensors, batch-slip photo reading, RERA per-bay report (roadmap ideas only).

---

## 18. Quick orientation for an AI assistant

- Read section 20 before changing anything.
- Start with this file, then `README.md`, then `api/app/logic.py`, `api/app/main.py`, `web/src/api.js`, `web/src/life/store.js`, `web/src/life/README.md`.
- Business rule change: `logic.py` + a test in `api/tests/`.
- New event type: add to `EVENTS` and `apply_rules` in `main.py`, fold it in `build_load`, show it in `Dashboard.jsx` (`EVENT_NAMES`).
- New simulation behaviour: `store.js` (`reduce`) + an assert in `store.test.mjs`; screens only call `act`.
- New screen in Live process: add `pages/<id>.jsx` and the id to `STAGES` in `store.js`.
- Do not add external network assets: the CSP blocks them.
- After any change: run both test sets and look at the screen in a browser.

---

## 19. What we tested and what we found

### 19.1 Kinds of testing done

| Kind | What was done | Where it lives |
| --- | --- | --- |
| Server tests | 60 automated tests against a real database, all passing at the last run | `api/tests/` |
| Simulation and offline checks | 8 small automated check files, all passing | `web/src/**/*.test.mjs` |
| Browser checks | Every login and screen clicked through, on desktop and at phone width | Done by hand and with temporary scripts |
| Attack testing | Two rounds of deliberately trying to break it, with fixes and retests | Server cases kept in `test_abuse.py`, screen cases in `store.test.mjs` and `offline.test.mjs` |
| Speed spot checks | 3D screens about 165 frames per second on the build laptop (RTX 4060); the main data call about 0.4 s with 2,000 trucks | Measured once |

### 19.2 What the automated tests cover
- **Rules:** cube pass, fail and retest; late-truck warnings; money and payment split; over-order; cause of failure; shared cube samples; 48 hour auto-hold; tamper-proof history.
- **Whole product:** the full demo story, each role's access, input checks, CSV import, offline entries, login limits, Telegram (faked), behaviour outside demo mode.
- **AI advice:** who may ask, unreachable or nonsense answers, invented figures rejected.
- **Past attacks:** they stay fixed.
- **Screens' logic:** the simulation, billing figures, 3D truck positions, offline queue.

### 19.3 The bugs the attacks found, and how each was closed

| What could go wrong (plain words) | Technical fix |
| --- | --- |
| The plant could fake times and charge lakhs of waiting | Impossible times refused or limited; waiting counted only from about when the arrival was reported |
| A wrong phone clock could clear payment before 28 days | Cube age counted from when the server received the pour |
| The same truck could be billed twice | Repeated batches refused |
| One odd truck name could stop everyone saving | Control characters refused; one bad record no longer blocks the rest |
| Someone could keep guessing passwords | Limits per address and per username, counted before checking |
| The demo password could survive into real use | Server refuses to start while any user has it |
| An edited database record could still be paid | Every read checks history; changed loads are held and left out of the Tally file |
| A site entry could be stuck or lost on a phone | Author kept with the entry; damaged or full storage handled and shown |
| The simulation could get stuck (for example short of material) | Autopilot buys during the pour; impossible jumps say why |
| Users could see or do things meant for another role | Decisions limited to builder and quality engineer; sessions kept separate |
| Screens could break on damaged saved data, slow networks or old files | Safe reading of saved data and an error screen with a reload button |

The second round showed some first fixes could be got around (backdating the mixing time too, submitting twice without a time, one plant's test clearing another's truck). Those were fixed and tested as well.

### 19.4 What was not tested
A real Gemini answer, a real phone camera, real Telegram delivery, printing, importing into real TallyPrime, a Docker image and hosted deployment, Firefox and Safari, screen readers. The screens themselves have no automated tests.

---

## 20. In depth: how everything is coupled, how it works, and why

### 20.1 The one idea behind the design
Nothing stores "the current status" of a truck. The server stores **what happened** (events), and works out the status every time someone asks.

`events in PostgreSQL → logic.build_load() → status, findings, money → screens`

Why: a stored status can be edited, or can drift from the history. A computed one cannot. The cost is that every read rebuilds every load, which is why `db.light_events` caches events and why this suits thousands of loads, not millions.

The Live process follows the same pattern in the browser: one state object, changed only by `reduce()`, and every screen computes what it shows from it.

### 20.2 What depends on what

**Server** (an arrow means "uses"):

```mermaid
flowchart TD
  main[main.py] --> auth[auth.py] & db[db.py] & demo[demo.py] & logic[logic.py] & ledger[ledger.py] & ai[ai.py] & notify[notify.py]
  db --> logic
  db --> ledger
  demo --> auth & db & logic
  notify --> db
  manage[manage.py] --> auth & db & demo & logic
```

- `logic.py`, `ledger.py`, `auth.py` and `ai.py` use no other project file. They can be changed and tested alone.
- `main.py` is the only file that knows about HTTP and roles.
- `db.py` is the only place loads are assembled.

**Web app:**

```mermaid
flowchart TD
  main[main.jsx] --> Dashboard & Phone & api[api.js]
  Dashboard --> Pages & Journey & Life[life/Life.jsx] & api
  Phone --> offline[offline.js] --> api
  Phone --> i18n[i18n.js]
  Life --> store[life/store.js]
  Life -. loads one at a time .-> pages[life/pages]
  pages --> store
  pages --> parts[life/parts]
  parts --> store
  parts -- advisor only --> api
```

- `store.js` imports nothing, which is why node can test it directly.
- The real record and the Live process meet in only three places: the two tabs in `Dashboard.jsx`, the sign-in, and `POST /api/advise`.

### 20.3 What is tightly coupled: change one, change the other

| If you change | You must also change | Because |
| --- | --- | --- |
| An event type or its fields | `EVENTS` and `apply_rules` (`main.py`), `build_load` (`logic.py`), `EVENT_NAMES` and `detail` (`Dashboard.jsx`), the sender (`Phone.jsx`) | Each handles events by name |
| A load status | `status()` (`logic.py`), `STATUS` (`web/src/api.js`), `split_amount`, `alerts_for` (`db.py`) | Colour, label, money and alerts all key off it (an unknown status shows amber instead of crashing) |
| How payload JSON is written (`db.append`) | `same_batch` (`main.py`) | Repeat detection searches the stored text |
| Event fields in the hash (`ledger.FIELDS`) | Nothing can fix old data | Every existing record would look tampered |
| The "late at the limit" rule | `risk_level` (`logic.py`), `Phone.jsx`, `Pages.jsx` | The phone asks for a reason before the server does |
| Roles allowed to decide | `main.py`, and `decider` in `Life.jsx` | Server enforces, screens hide |
| The six bays | `BAYS` in `logic.py`, `SiteCheck.bay` in `main.py`, `Phone.jsx`, `store.js`, the 3D scenes | Fixed in several places |
| Shape of the saved simulation | `fresh()` and `parseLife` (`store.js`) | A saved state that fails the check is thrown away |
| Demo order or trucks | `demo.py`, `sim/sim.py` (`PO-1`, weights), README demo numbers | All assume the same data |

### 20.4 What happens inside each important action

**Signing in**
1. `main.py` counts the attempt first (so parallel guesses cannot slip through), then checks the scrypt hash. An unknown user is checked against a dummy hash so timing reveals nothing.
2. The token is `username | expiry | password tag`, signed with `SECRET_KEY`. No session table is needed, and changing a password makes every old token fail.

**A truck is batched** (`POST /api/loads` or a CSV line)
1. Take the database write lock.
2. Check the order exists, is open and belongs to this plant; check the time; refuse a repeat.
3. Store a `batched` event **with a copy of the order terms inside**, so editing an order never changes old bills.

**The site engineer accepts a truck**
1. `Phone.jsx` → `offline.submit` → `POST /api/loads/{id}/events`.
2. No signal: the entry is queued with the author's name, phone time and a random ID, and resent later. The server ignores a second copy of the same ID.
3. `apply_rules` checks the role and that this step is allowed now.
4. `db.append` adds the event, hashed together with the previous event's hash.
5. `changed()` runs `db.sweep` (new alerts, once each), commits, bumps `version`, sends Telegram.
6. Open dashboards get `changed` on the WebSocket and fetch `/api/state` again.

**A lab result**
One sample can speak for several trucks, so the server writes a `cube` event on each covered load, marked `sample_of`. A retest replaces the result on the same group.

**Reading the dashboard** (`GET /api/state`)
`db.snapshot`: read events (payloads only if new or changed) → check every hash → compare with checkpoints → `build_load` each → mark over-order → filter by role → remove rates for site and lab → add totals and scorecard.

**Simulation: one tick**
`store.js` timer → `act('tick')` → `reduce` → `advance` moves trucks (batching → transit → gate → pumping → done) and maybe mixes the next one → state saved to `localStorage` → every screen and tab redraws.

### 20.5 Why it was done this way

| Decision | Why | What we gave up |
| --- | --- | --- |
| Event log with computed status | History is the product; disputes need proof | Slower reads at large scale |
| Hash chain plus checkpoints, not a blockchain | One operator; simple to explain and verify | Someone with database access is caught only by an outside copy |
| Rules in one pure file | Money and fault logic testable without a database | Everything is loaded before computing |
| Warn, do not block | Stopping a pour mid-slab can harm the structure; the engineer is responsible | A bad truck can still be poured, but it is recorded |
| Fault shown as "suspected" | A cube failure has many causes; a false accusation is worse | Less dramatic claim |
| Hold one truck, not the invoice | The main benefit to both sides | Needs every truck tracked |
| Phone time kept but limited | Offline work is real, but clocks can be wrong or faked | A believable false time still passes |
| One server process | Live updates and login limits in memory, no extra services | Cannot scale sideways without changes |
| WebSocket sends only "changed" | No data to leak and no second permission system | One extra request per change |
| Simulation in the browser, apart from the real record | Build the full lifecycle fast without risking the tested ledger | No real privacy between roles there, and no sharing across devices |
| AI only suggests | A model can invent figures; money must follow fixed rules | Less automation |
| No external assets | Works offline and allows a strict security policy | 3D and maps are drawn by hand |

---

## 21. Every screen: what it shows

Which tabs a login gets: `builder` and `plant` see all of them (the plant also has **RMC desk**); `qa` and `accounts` see all except **Orders**; `site` and `lab` get only their phone screen. A plant sees only its own trucks.

### 21.1 Sign in
An isometric drawing of a floor being poured beside a username and password form.

### 21.2 Real record: dashboard tabs

| Screen | What is shown | What you can do |
| --- | --- | --- |
| **Pour map** | One banner for the most urgent thing; money: safe to pay, held, waiting for test; a building drawing in six phases (mixed, on the road, gate check, pour, cube test, payment) with a short finding for each; six bays A1 to C2 coloured and labelled by status; trucks not yet poured with their age | Choose a floor, step or play the phases, open a truck from a bay or the list |
| **Truck record** (side drawer) | Truck, plant, grade, volume, lot, bay; amount split into concrete, pump, waiting; suspected cause, confidence, strength chart against similar trucks, next step; recorded findings (machine or declared); full history with time, person, photo and hash; whether the record is verified | Confirm a hold, release, keep held (builder, qa); reply (plant); run the tamper test (builder, qa) |
| **Trucks** | Every truck as a timeline on the same scale: at plant, on road, at gate, with the time limit marked; status and amount | Filter: all, not poured, needs action, cleared; open a truck |
| **Payments** | Money totals; the bill as blocks, one per truck, sized by value; table of safe, held and waiting per truck | Open a truck; export safe payments to Tally (builder, accounts) |
| **Disputes** | A case card per problem truck: result against target, small bay map, plant's reply, amount at stake | Open the truck |
| **Suppliers** | Per plant: pass rate, samples tested, average gate wait, late and held trucks | Compare only |
| **Orders** (builder, plant) | CSV import of batches and an example file; the order terms form with a live price check | Import CSV; save order terms (builder) |
| **QR labels** | One label per truck still waiting for a result, used for the truck and its cubes | Print |
| **Alerts** | Messages by day, newest first, with who each is for | Filter by role; open the truck |
| **Settings** | Tamper checkpoint, Telegram link, demo data reset | Save checkpoint (builder, qa, plant); get Telegram code; reset (builder) |

### 21.3 Phone screens

| Screen | What is shown | What you can do |
| --- | --- | --- |
| **Site check** (`site`) | Language choice (English, Hindi, Marathi), trucks waiting, unsent and refused entries, a minutes-since-mixing timer with green, amber or red | Scan the QR or pick a truck; enter slump, water added, bay, pump hours, photo; give a reason if warned; accept or refuse |
| **Lab result** (`lab`) | Delivered trucks still needing a test | Pick 7 or 28 days, enter three readings and a photo; location is added if allowed |

### 21.4 Live process (simulation)
Around every stage: a clock with run, pause, speed, **Drive itself** and **Start over**; the stage list with a live figure under each name; an activity log that can be filtered by who did it; previous, next and **Fill in up to here**.

| Screen | What is shown | What you can do |
| --- | --- | --- |
| **Whole journey** | The stages as an animation with the current figures and whether each is done | Play, pause, step, scrub, open a stage |
| **Choose supplier** | Three suppliers ranked by score; quote, estimated cost including late and failed trucks, evidence table behind each score (plant also sees cement source and fleet) | Change weights, ask AI, select (developer) |
| **Order and acceptance** | Developer: order summary, mix design, bays and pumps, status. Plant: the order, customer payment history, risk points and why | Send or withdraw; plant sets advance and credit days, accepts or declines |
| **Material plan** (plant) | Silos, tank and stockpiles drawn with stock and need; table of required, on hand, on order, balance; a hand-estimate check | Try volume and wastage; go to buying |
| **Buy and receive** (plant) | Quotes against last price, quality, rejected lots, delivery days; cost after risk; deliveries and goods receipt notes | Negotiate once, order, weigh and check moisture, view receipt |
| **Dispatch plan** (plant) | Planned and actual timeline of six trucks against the 120 minute limit; recommended gap with its evidence | Set gap, traffic, site ready; start the pour; hold the next batch |
| **Batching** (plant) | 3D plant with silos, bins, mixer and truck; target against actual weight per material per truck; totals used and left | Turn the view, pick camera and parts, choose a truck |
| **Quality risk** | Each truck's risk level, reasons and action; estimated strength curve (plant also sees the go-ahead for the next batch) | Set air temperature, filter, try delay and water, hold payment (builder, qa) |
| **Live transport** | 3D city with trucks on the route; ETA, age, simulated speed and drum speed | Follow a truck, view route or gate, zoom, set traffic |
| **Arrival check** | 3D gate with barrier; driver's phone with QR and code; engineer's phone; delivery ticket; trucks arriving next | Enter the code, mark the site ready or not |
| **Pump to slab** | 3D floor with six bays and two pumps; fill level per bay; which truck and pump fed it; water added | Pick a bay; add water after seeing the estimated loss and confirming |
| **Lab and investigation** | Floor plan of results; 7 and 28 day values; for a weak truck the chain of evidence and likely cause | Record tests, choose a truck, hold payment (builder, qa), print report |
| **Billing** | Ordered, batched, delivered, poured and billed quantity and money; safe, held, pending; one line per truck (plant also sees material cost and margin) | Release or hold with a note (builder, qa); export CSV |
| **RMC desk** (plant tab) | Decisions waiting, stock, production against target, fleet, quality flags, customers and money due | Act on a decision or open its stage |
