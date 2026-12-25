# Stratum

**Pay for concrete truck by truck.**

Continuing this project? Start with [HANDOVER.md](HANDOVER.md).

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
- Tamper-evident history: each entry is SHA-256 chained to the one before. Every read checks it, and a truck whose record was changed is held and left out of the Tally file
- Guards against billing tricks: impossible device times, backdated arrivals, repeated batches and trucks beyond the ordered volume
- Phone screens in English, Hindi and Marathi that queue entries without signal, also when a sign-in expires
- Telegram alerts (optional) and Tally XML export

## Live process (simulation)

The **Live process** tab follows one M30 slab of 36 m³, six trucks, from choosing a supplier to billing. It runs in the browser on made-up data and does not write to the verified record above.

| # | Stage | What you can do | Builder | Plant |
| --- | --- | --- | --- | --- |
| 1 | Choose supplier | Weigh price, delivery and quality; see the evidence | Yes | Yes |
| 2 | Order and acceptance | Send the order; check customer payment history and accept | Own side | Both sides |
| 3 | Material plan | Compare the mix design with silos and stockyard | | Yes |
| 4 | Buy and receive | Compare quotes, negotiate, weigh and receipt | | Yes |
| 5 | Dispatch plan | Set the truck gap, traffic and site readiness | | Yes |
| 6 | Batching | 3D plant, target against actual weights | | Yes |
| 7 | Quality risk | Per truck risk and a what-if for delay and water | Yes | Yes |
| 8 | Live transport | 3D route from plant to site | Yes | Yes |
| 9 | Arrival check | Gate code and barrier | Yes | Yes |
| 10 | Pump to slab | 3D slab, pumps and added water | Yes | Yes |
| 11 | Lab and investigation | Cube tests, floor plan, likely cause | Yes | Yes |
| 12 | Billing | See each truck's bill, export CSV; `builder` and `qa` release or hold | Yes | View only |

The plant also has an **RMC desk** tab: decisions waiting, stock, fleet, quality flags and money due.

`qa` and `accounts` see the builder's stages. Each stage has its own address, such as `#process/lab`, so Back and Reload work.

Press **Drive itself** to watch the pour run, act at each stage yourself, or use **Fill in up to here** to jump ahead. The builder and plant logins share the pour only in the same browser: sign out and sign in as the other.

**Ask AI:** the supplier, order, buying, dispatch, quality and lab screens can ask an AI model for a suggestion with its evidence and risks. The other figures and **Drive itself** follow fixed rules. Nothing happens until a person presses the button, and the model can be wrong. Choose one:

- **Gemini (online):** create a key in [Google AI Studio](https://aistudio.google.com/apikey), copy [.env.example](.env.example) to `.env` in the project folder, fill in `GEMINI_API_KEY`, and restart `python run_demo.py`. The figures on that screen are sent to Google. The app asks Google not to store the request; on the free tier Google may still use the content to improve its products.
- **[Ollama](https://ollama.com) (on your computer):** leave `GEMINI_API_KEY` empty and pull the model. Nothing leaves your computer. The first answer takes longer while the model loads.

```powershell
ollama pull qwen3.5:9b
```

When a Gemini key is set, only Gemini is used. Each answer shows the model that gave it. Without either, the screens work and say that AI is unavailable.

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

After pulling a new version, stop the server, install any new packages, rebuild, start again, and reset the demo data. Everyone may need to sign in again.

```powershell
api/.venv/Scripts/pip install -r api/requirements.txt
```

```powershell
npm ci --prefix web
```

```powershell
npm run build --prefix web
```

### Demo accounts

The password for all of them is `demo1234`. It works in demo mode only: without `DEMO_MODE=1` the server refuses to start while any user still has it.

| User | What they do |
| --- | --- |
| `builder` | Sets order terms, resets demo data; sees only the developer side of **Live process** |
| `qa` | Confirms or releases payment holds |
| `site` | Checks trucks at the gate (phone) |
| `lab` | Enters cube results (phone) |
| `plant` | Sees its own trucks, imports batches, replies to disputes; has all 12 stages and the **RMC desk** |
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

Set these as environment variables. [.env.example](.env.example) lists them. `python run_demo.py` also reads a `.env` file in the project folder; git ignores that file, so keep keys there and nowhere else. A hosted copy needs them in the host's settings.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection; defaults to the local Docker database |
| `DEMO_MODE` | `1` allows demo data, the demo password and early cube results |
| `SECRET_KEY` | Signs logins; 32+ characters, required outside demo mode |
| `SEED_PASSWORD` | Password for the first users, required outside demo mode |
| `TELEGRAM_BOT_TOKEN` | Turns on Telegram alerts |
| `GEMINI_API_KEY` | Turns on Gemini for **Ask AI**; without it Ollama is used |
| `GEMINI_MODEL` | Gemini model; default `gemini-helium` |
| `OLLAMA_URL` | Ollama server for **Ask AI**; default `http://127.0.0.1:11434` |
| `OLLAMA_MODEL` | Model for **Ask AI**; default `qwen3.5:9b` |

**Telegram:** create a bot with [@BotFather](https://t.me/BotFather), set the token and restart. Each user gets a `/start` line from **Settings → Link Telegram**, or **Link Telegram alerts** on the phone screen, and sends it to the bot.

## Deploy

The [Dockerfile](Dockerfile) serves the app and API from one container, and [render.yaml](render.yaml) describes it for Render. Check hosting costs before creating anything.

A hosted copy has no Ollama, so **Ask AI** needs `GEMINI_API_KEY` there. In demo mode anyone who knows the public password can use up that key's quota.

`render.yaml` turns demo mode **on**. Before real use:

1. Remove `DEMO_MODE` and start with an empty database. If you reuse the demo database, change every `demo1234` password first with the command in step 3; the server names the users and does not start until you do.
2. Set `SECRET_KEY` and `SEED_PASSWORD`.
3. Give each person their own password, from the `api` folder: `python -m app.manage <user> <role> [plant]`
4. Set up PostgreSQL backups.

Changing `SECRET_KEY` signs everyone out. Changing a person's password signs that person out everywhere.

Sign-in allows 5 tries a minute per address and 20 per username. An address that signed in as that user in the last day skips the second limit, until the server restarts; from a new address, someone else's guessing can delay a sign-in. If your proxy reaches the app from a public address, set `FORWARDED_ALLOW_IPS` to it, or all visitors count as one address.

## Tests

With the database running (`docker compose up -d`):

```powershell
cd api; .venv/Scripts/python -m pytest -q
```

The tests use a separate `pour_test` database, which they drop and recreate. They cover the backend, including the attacks in `test_abuse.py`: false times, repeated bills, guessed passwords, edited records and bad input.

The simulation, 3D helpers and offline queue have their own checks:

```powershell
cd web; Get-ChildItem src -Recurse -Filter *.test.mjs | ForEach-Object { node $_.FullName }
```

The screens themselves have no automated tests.

## Project layout

| Path | Contents |
| --- | --- |
| `api/app/logic.py` | Rules, fault evidence and money |
| `api/app/ledger.py` | Hash chain |
| `api/app/db.py` | Storage and alerts |
| `api/app/main.py` | HTTP API and static files |
| `api/app/ai.py` | **Ask AI**: prompts, Gemini and Ollama calls, answer checks |
| `web/src/` | React dashboard and phone screens |
| `web/src/life/` | **Live process** and **RMC desk**; `store.js` is the simulation |
| `sim/` | Plant and GPS simulator, sample CSV |
| `docs/` | Original blueprint |
| `.plans/` | Product spec and build notes |

**Stack:** FastAPI, PostgreSQL, React, Vite, three.js, Remotion, Gemini or Ollama.

The **Whole journey** animation uses [Remotion](https://www.remotion.dev/docs/license), which needs a paid licence for companies above a small team size. Check its terms before commercial use.

## Limits

- **Live process** is a simulation. Suppliers, vendors, customers, prices, locations and GPS readings are invented, and strength and travel times are estimates.
- Hiding the plant's screens from the builder happens in the browser only. The simulation data is still on the device.
- No direct link to batching software or GPS; data arrives by API or CSV.
- The Tally XML has not been imported into a real TallyPrime.
- The IS 456 and IS 4926 thresholds need a civil engineer's check.
- Hindi and Marathi wording needs a native speaker; server error messages are in English.
- Each floor has six fixed bays, A1 to C2.
- If someone with database access rewrites a whole hash chain, or deletes a load's newest entries, only a checkpoint saved after those entries reveals it. Only the copy you keep outside the system is reliable: the stored checkpoints refuse ordinary edits, but the same person can remove that protection and change them.
- A load whose history was changed is held and left out of the Tally file. The app has no way to release it.
- An impossible device time is limited to what the server knows and shown on the truck record. A believable but false one is not caught.
- The 7 and 28 day cube rules count from when the server received the pour, so an entry that synced late waits longer.
- A batch counts as a repeat, and is refused, when the truck and batch time match an earlier one on the order, or the truck, volume, lot and all actual weights match one from the same day. A repeat with changed weights and time is not caught.
- Waiting is counted from at most 15 minutes before the arrival was reported, so the plant's system must report arrivals as they happen.
- One server process: built for a few sites, not thousands of trucks a day.
