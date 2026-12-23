# Pour-to-Payment: product and build spec

Written 2026-12-23 from a team interview and desk research. Replaces the earlier build plan where they differ.
**(default)** marks a choice made by Claude that the team has not confirmed.

## 1. Goal and constraints
- Win an expo/hackathon in 2-4 weeks. Exact date and name: **open**.
- Judged on technical depth, business viability, real-world proof, demo and design.
- Three developers. The team can reach a builder or site engineer but chose desk research only.
- Buyer: builder. Reasons to pay: structural risk and billing overcharges.

## 2. Positioning
"Stop bad concrete before it is poured, and pay truck by truck for what was good."

Lead with pre-pour warnings and per-truck settlement. Traceability supports both and is not the headline: [SyvaSoft](https://www.syvasoft.com/industries/ready-mix-concrete), an Indian RMC ERP, already advertises cube records by pour location and truck GPS. Our difference is a builder-side record across suppliers, tied to payment. No competitor comparison beyond vendor marketing has been done, so do not claim "first" or "only".

## 3. Product rules
| Topic | Decision |
| --- | --- |
| Site effort per truck | One QR scan plus 3 taps (slump, water, bay). Photo optional **(default)** |
| Pre-pour check | Warn; engineer decides; override needs a reason, which is recorded |
| Delivery time limit | PO setting, default 120 min. IS 4926:2003 gives 2 h; the blueprint's 90 min is a stricter contract choice |
| Sampling | Builder chooses per PO: every truck, critical pours only, or standard sampling with the whole covered group held |
| Fault | Show evidence and a suspected cause with confidence. Never "proven" |
| Confirming a failure | Builder's QA engineer confirms the hold. Silent for 48 h: held automatically. Plant is notified and may attach a reply **(default)** |
| Safe to pay | At 28 days. PO may set an advance at delivery, default 0% **(default)** |
| Plant data | CSV upload from batching PC; batch-slip photo is a stretch goal and first to be cut |
| Alerts | Telegram, to site engineer, builder QA, plant and accounts |
| Offline | Phone queues entries and syncs later; flagged as offline, keeping device time and server time |
| Languages | English, Hindi, Marathi on phone screens; a native speaker checks wording |
| Look | "Site-office simple": very large text and buttons, plain words, five map colors with a text label on each |

Plant benefits to pitch: only the failed part is held instead of the whole invoice; volume and charges are agreed the same day; proof when the fault is not theirs; a scorecard that can win orders.

## 4. System
FastAPI + PostgreSQL, React + Vite (dashboard and phone PWA in one app), a Python simulator for plant and GPS. Append-only events with a SHA-256 chain per load, saved checkpoints, database trigger against update and delete.

Modules: `ledger`, `rules`, `risk`, `forensics`, `settlement`, `early_warning`, `notify` (Telegram), `sync` (offline queue).

- Money in integer paise. Load status is computed from events.
- Sampling: a `sample` covers one or more loads; a result applies to all of them.
- Forensics needs at least 3 comparable results, else "not enough data". Cubes that disagree too much: "retest".
- Offline: each entry has a phone-made unique ID so a resend is not counted twice. The time warning is computed on the phone.
- Telegram: a bot; each user links their chat once. A failed send never blocks a site or payment action. Messages carry no rates or personal details beyond what the recipient needs.
- LLM text is optional wording only, with a template fallback. It never decides fault or money.

**Screens:** login, pour map, loads with countdowns, truck passport, forensics drawer, QA confirm and disputes, settlement with Tally XML, supplier scorecard, PO setup, QR labels, phone site check, phone lab entry.

## 5. Advancements
**In the build:** pre-pour warnings, 7-day early warning, tamper protection, scorecard, Telegram alerts, offline sync, three languages.
**Stretch:** batch-slip photo reading.
**Roadmap slide only:**
- Predict 28-day strength from batch and weather data. Needs real data first.
- Concrete maturity sensors in critical elements.
- Voice logging.
- Slump estimate from video. Hard to validate.
- RERA pack: per-bay concrete history a builder can produce if a defect is claimed.

## 6. Feasible, viable, proven

### Feasible
Software only for the demo. Risks: offline sync (about 2-3 days), camera needs HTTPS, real batching software export formats are unknown.

### Viable
- Model: first site free, then SaaS.
- Price to test **(proposal, not validated)**: a fee per m³, for example ₹10-15, about 0.2-0.3% of concrete value at roughly ₹5,000-6,000/m³.
- Market figures (Pune, about 300 plants, 9 lakh m³/month, ₹5,400 crore a year) come from the blueprint and have no source yet. Find one or drop them.
- Legal hook: [RERA section 14(3)](https://housing.com/news/what-is-builder-warranty-under-rera) makes the promoter fix structural and quality defects reported within 5 years of possession. A per-bay record helps a builder trace them. Check the statute text.
- Cost side: cubing every truck adds lab cost. Get a lab's price per cube set.
- Adoption risk: plants may resist, labs may not scan, builders may like holding money.

### Market proven: not yet
Desk research cannot prove demand. On stage say: "validated against standards and law; pilot is the next step." I found no data on how often cube failures lead to payment disputes, or on their cost.

Cheapest ways to add proof, if the team changes its mind:
1. Three 30-minute chats with the reachable engineer or builder (half a day).
2. Time five people doing the phone check (one hour).
3. Ask for a non-binding pilot letter.

Questions for any interview: How many cube failures last year? What was held, and for how long? Who decided fault? Would you pay, and how much?

Pilot success measures **(proposal)**: share of loads with a complete record, site time per truck under 30 s, days from 28-day result to payment, overbilling found.

## 7. Expo demo (90 seconds)
1. Four bays green and safe to pay.
2. Truck 4 reaches the gate: countdown is red, Telegram message arrives.
3. Phone in airplane mode: scan, override with reason, 35 L water; reconnect and the bay turns blue.
4. Lab result 21.4 MPa (simulated 28 days). QA confirms. Bay B2 red.
5. Evidence and suspected cause; only ₹31,200 held, ₹1,30,800 clear.
6. Tamper test breaks the chain on a demo copy.

Fallbacks: recorded video, local server, manual load picker if the camera fails.
The 4 comparison trucks need their own samples, so the demo PO uses "every truck".

## 8. Work split for three

| | Person A: core | Person B: dashboard | Person C: site and field |
| --- | --- | --- | --- |
| Owns | Database, ledger, rules, forensics, settlement, API, deploy | Map, loads, passport, forensics drawer, disputes, settlement, scorecard, PO setup | Phone screens, QR, offline sync, languages, Telegram, simulator |
| Week 1 | Schema, ledger, load events, login, tests | Layout, map and loads on mock data | Site and lab screens, simulator |
| Week 2 | Rules, settlement, forensics, Tally XML | Connect live data, drawer, disputes | Offline queue, Telegram |
| Week 3 | Checkpoints, deploy | Scorecard, polish | Hindi and Marathi, phone testing |
| Pitch | Technical slide | Demo script | Business and research slide, backup video |

- **Day 1, together:** agree the API shapes and event types, so B and C can work on mock data.
- **If the expo is at 2 weeks:** cut photo reading, then scorecard, then Tally export **(default order after photo)**.
- **Integrate** at the end of each week by running the demo.

## 9. Open items
- Expo date, name and scoring sheet.
- Who is A, B and C, and their strongest skills.
- Confirm the **(default)** choices above.
- A civil engineer to check IS 456 acceptance and cube variation limits, and IS 4926 sampling (one sample per 50 m³ or 50 batches).
- Hosting account for deployment (ask before anything paid or public).

## Sources
- [IS 4926:2003](https://law.resource.org/pub/in/bis/S03/is.4926.2003.pdf): delivery time and sampling (check for later amendments)
- [SyvaSoft RMC ERP](https://www.syvasoft.com/industries/ready-mix-concrete)
- [RERA defect liability explainer](https://housing.com/news/what-is-builder-warranty-under-rera)
- Internal: `docs/The Pour to Payment Trust.md`

## 10. Build status (2026-12-23)
Built and tested; see `README.md`. Choices that differ from the sections above:
- psycopg with plain SQL instead of an ORM. Cube results, disputes and samples are events, not separate tables.
- No LLM wording: the fixed evidence text cannot invent a fault and needs no API key.
- Batch-slip photo reading (stretch) not built. CSV import and API only.
