# Stratum

**Pay for concrete truck by truck.**

A shared record for every ready-mix truck, from batching to the 28-day cube test. It warns before a late pour, shows the evidence when a cube fails, and holds payment for that truck only.

## The problem

Concrete strength is confirmed 28 days after pouring, when it is already part of the building. When a cube fails, the plant, driver and site team blame each other, and the builder freezes the plant's whole invoice. Nobody can show which truck went where, or what happened to it.

## How it works

1. **Plant** sends each batch's target and actual weights (API or CSV).
2. **Transit** records when the truck left the plant and reached the gate.
3. **Site engineer** scans the QR label and logs slump, added water and the floor bay.
4. **Lab** enters three cube readings with a photo.
5. **Builder** sees each truck as cleared, waiting or held.

When a load fails, it is compared with other trucks from the same plant, day and material lot. The app names a **suspected** cause with a confidence level. A person confirms it; the system never claims proof. If QA does not act within 48 hours, payment is held automatically.

## Features

- Pour map: a building view in six phases, with each bay coloured by status
- Trucks, payments, disputes, supplier scorecard, order terms, QR labels and alerts
- Warnings near the delivery time limit, and on weak 7-day results
- Tamper-evident history: each entry is SHA-256 chained to the one before
- Phone screens in English, Hindi and Marathi that queue entries without signal
- Telegram alerts (optional) and Tally XML export

## Live process (simulation)

The **Live process** tab walks one M30 slab pour through 12 stages, from choosing a supplier to billing. The RMC plant login (`plant`) also has an **RMC desk** tab. It runs in the browser on made-up data and does not write to the server ledger. Press **Drive itself** to watch it run, or act at each stage.

**Ask AI:** the supplier, order, buying, dispatch, quality and lab screens can ask a local model through [Ollama](https://ollama.com) for a second opinion. The other figures on those screens are fixed rules. The model only suggests; nothing happens until a person presses the button. Install Ollama, then `ollama pull qwen3.5:9b`. Without it, the screens work and say that AI is unavailable. Hosted deploys (the Dockerfile and `render.yaml`) have no Ollama, so **Ask AI** does not work there.

Check the simulation: `cd web && node src/life/store.test.mjs`.

## Quick start

You need [Docker](https://www.docker.com/) (running), Python 3.12+ and Node.js 22.12+.

```powershell
python -m venv api/.venv
```

```powershell
api/.venv/Scripts/pip install -r api/requirements.txt
```

```powershell
python run_demo.py
```

On macOS or Linux, use `api/.venv/bin/` in place of `api/.venv/Scripts/`.

Open http://127.0.0.1:8000. The first run builds the web app. After changing anything in `web/`, rebuild it:

```powershell
npm run build --prefix web
```

### Demo accounts

The password for all of them is `demo1234`. It works in demo mode only.

| User | What they do |
| --- | --- |
| `builder` | Sees everything, sets order terms, resets demo data |
| `qa` | Confirms or releases payment holds |
| `site` | Checks trucks at the gate (phone) |
| `lab` | Enters cube results (phone) |
| `plant` | Sees its own trucks, imports batches, replies to disputes |
| `accounts` | Views payments and exports to Tally |

All plant names, trucks, rates and results are made up.

## 90-second demo

Reset the data just before you start (**Settings → Reset demo data** as `builder`), because truck 4's timer counts from the reset.

1. **Builder, Pour map:** four bays are cleared and ₹1,30,800 is safe to pay.
2. **Site phone:** truck 4 is over its time limit. Switch on airplane mode, enter the slump, 35 L of water, bay B2 and a reason, then **Accept and pour**. Reconnect.
3. **Lab phone:** truck 4, 28 days, readings 21.6, 21.0 and 21.6, add a photo, **Send result**.
4. **QA:** open bay B2, read the evidence, write a note, **Confirm hold**.
5. **Payments:** only ₹31,200 is held. In the truck record, run **Test tamper protection**.

A simulator can play the plant and GPS. Run it with the Python in `api/.venv`:

```powershell
api/.venv/Scripts/python sim/sim.py truck
```

Other commands: `reset` reloads the demo data, and `late` sends a truck near its time limit.

## Phones

Camera scanning, location and offline start need HTTPS, so they need a deployed copy. On a local network you can still sign in, pick a truck from the list and queue entries:

```powershell
python run_demo.py --lan
```

Use `--lan` only on a network you trust, since the demo password is public.

## Configuration

Set these as environment variables. [.env.example](.env.example) lists them; the app does not read a `.env` file itself.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection; defaults to the local Docker database |
| `DEMO_MODE` | `1` allows demo data, the demo password and early cube results |
| `SECRET_KEY` | Signs logins; 32+ characters, required outside demo mode |
| `SEED_PASSWORD` | Password for the first users, required outside demo mode |
| `TELEGRAM_BOT_TOKEN` | Turns on Telegram alerts |
| `OLLAMA_URL` | Ollama server for **Ask AI**; default `http://127.0.0.1:11434` |
| `OLLAMA_MODEL` | Model for **Ask AI**; default `qwen3.5:9b` |

**Telegram:** create a bot with [@BotFather](https://t.me/BotFather), set the token and restart. Each user gets a `/start` line from **Settings → Link Telegram**, or **Link Telegram alerts** on the phone screen, and sends it to the bot.

## Deploy

The [Dockerfile](Dockerfile) serves the app and API from one container, and [render.yaml](render.yaml) describes it for Render. Check hosting costs before creating anything.

`render.yaml` turns demo mode **on**. Before real use:

1. Remove `DEMO_MODE` and start with an empty database.
2. Set `SECRET_KEY` and `SEED_PASSWORD`.
3. Give each person their own password, from the `api` folder: `python -m app.manage <user> <role> [plant]`
4. Set up PostgreSQL backups.

Changing `SECRET_KEY` signs everyone out.

## Tests

With the database running (`docker compose up -d`):

```powershell
cd api; .venv/Scripts/python -m pytest -q
```

The tests use a separate `pour_test` database, which they drop and recreate. They cover the backend only.

## Project layout

| Path | Contents |
| --- | --- |
| `api/app/logic.py` | Rules, fault evidence and money |
| `api/app/ledger.py` | Hash chain |
| `api/app/db.py` | Storage and alerts |
| `api/app/main.py` | HTTP API and static files |
| `web/src/` | React dashboard and phone screens |
| `sim/` | Plant and GPS simulator, sample CSV |
| `docs/` | Original blueprint |
| `.plans/` | Product spec and build notes |

**Stack:** FastAPI, PostgreSQL, React, Vite.

## Limits

- No direct link to batching software or GPS; data arrives by API or CSV.
- The Tally XML has not been imported into a real TallyPrime.
- The IS 456 and IS 4926 thresholds need a civil engineer's check.
- Hindi and Marathi wording needs a native speaker; server error messages are in English.
- Each floor has six fixed bays, A1 to C2.
- If someone rewrites the whole hash chain, only a checkpoint kept outside the system reveals it.
- One server process: built for a few sites, not thousands of trucks a day.
