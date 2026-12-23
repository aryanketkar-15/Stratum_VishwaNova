# Pour-to-Payment

A record for every concrete truck: warns before a late pour, shows evidence when a cube fails, and holds payment for that truck only.

## Run the demo
Needs Docker (running), Python 3.12+, Node 20+.

```powershell
python -m venv api/.venv
```
```powershell
api/.venv/Scripts/pip install -r api/requirements.txt
```
```powershell
python run_demo.py
```
Open http://127.0.0.1:8000, sign in, then use **Settings → Reset demo data** (builder) or `python sim/sim.py reset`.

| User | Sees |
| --- | --- |
| builder | Everything, order terms, reset |
| qa | Confirms or releases holds |
| site | Phone: truck check |
| lab | Phone: cube results |
| plant | Own trucks, CSV import, replies |
| accounts | Payments and Tally export |

Demo password for all: `demo1234` (demo mode only). All names and figures are made up.

## 90-second script
1. Builder, **Pour map**: four green bays, ₹1,30,800 safe to pay.
2. Site phone: truck 4 is over its limit. Airplane mode, enter 35 L water, bay B2, a reason, **Accept**. Reconnect.
3. Lab phone: truck 4, 28 days, 21.6 / 21.0 / 21.6, photo, **Send**.
4. QA: open bay B2, read the evidence, write a note, **Confirm hold**.
5. **Payments**: only ₹31,200 held. **Test tamper protection** in the truck record.

Simulator: `python sim/sim.py truck` sends a new truck; `late` sends one near its limit.

## Phones
Camera scanning, offline start and location need HTTPS, so deploy first. Over plain LAN (`python run_demo.py --lan`) you can still sign in, pick the truck from the list and queue entries. Use `--lan` only on a network you trust.

## Telegram (optional)
Create a bot with @BotFather, set `TELEGRAM_BOT_TOKEN`, restart. Each user: **Settings → Link Telegram**, then send the shown `/start` line to the bot. Site and lab users use **Link Telegram alerts** on the phone screen. Alerts go to the site engineer, QA, plant, builder and accounts.

## Deploy
`Dockerfile` serves app and API from one container; `render.yaml` describes it for Render. Set `SEED_PASSWORD` before first start. For real use, remove `DEMO_MODE`, set a 32+ character `SECRET_KEY`, and give each person a password: `python -m app.manage <user> <role> [plant]` (run inside `api/`). Changing `SECRET_KEY` signs everyone out. Back up PostgreSQL.

## Tests
```powershell
cd api; .venv/Scripts/python -m pytest -q
```
Needs the database running; uses a separate `pour_test` database.

## Layout
`api/app`: `logic.py` rules, evidence, money · `ledger.py` hash chain · `db.py` storage and alerts · `main.py` API. `web/src`: React app. `sim/`: plant and GPS simulator. `.plans/`: product spec.

## Limits
- Not connected to real batching software or GPS; both arrive by API or CSV.
- Tally XML is untested against a real TallyPrime.
- IS 456 / IS 4926 thresholds need a civil engineer's check.
- Hindi and Marathi wording needs a native speaker; server error messages stay in English.
- Bays are fixed at A1 to C2.
- Hashes show tampering only against a checkpoint kept outside the system if the whole chain is rewritten.
- One server process; built for a few sites, not thousands of trucks a day.
