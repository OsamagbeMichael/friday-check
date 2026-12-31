# The Friday Check (demo)

A heating company finishes 40 jobs in a week. This compares four records for each one (calendar, technician's note, supplier's bill, customer's invoice) and finds work that was done but never billed. A person approves every bill. **The company, customers and suppliers are invented, and nothing is really sent.**

No AI: every result comes from rules you can read in `src/lib/rules.ts`. The four tools are practice versions.

Next.js 16, TypeScript, Tailwind 4, Postgres 17. Python makes the test weeks.

## Run it
| Command | What it does |
|---|---|
| `docker compose up -d` | Starts this project's own database on port 5448. Safe to repeat. |
| `cp -n .env.example .env` | Makes your settings file. `-n` means it never overwrites one you have. |
| `npm install` | Downloads the packages into `node_modules`. |
| `npm run dev` | Opens the site on http://localhost:3096. Ctrl+C stops it. |
| `npm test` | 27 checks on the rules, the recovery and double billing. The database checks are skipped if the database is off. |
| `npm run test:mine` | Checks `firstTimeOnly`, the practice function. It fails until that function is written. |
| `npm run score` | Makes 50 random weeks and scores the rules on them. Rewrites `src/data/score.json`. |
| `node tools/walk.mjs` | Clicks through the running site in a real browser, at desktop and phone size. |

## What it survives
| What goes wrong | What happens |
|---|---|
| A tool goes offline during a check | It stops, keeps its place and carries on. Each job is counted once. |
| The page is closed or reloaded | The place is in the database, so nothing is lost. |
| A bill is saved but the answer is lost | It asks again with the same key. The invoicing tool already knows that key, so there is still one bill. |
| The button is pressed ten times at once | One bill. |
| Two tabs run the same check | They take turns. Each job is counted once. |
| A record changes after a check | The old results can't be acted on until the check runs again. |

## Measured on 2026-12-31
The same person wrote the rules and the test weeks, so real records will be harder.

| Set | Jobs | Planted | Found | Missed | Wrongly flagged |
|---|---|---|---|---|---|
| The demo week | 40 | 12 | 11 | 1 | 0 |
| 50 random weeks | 2,000 | 800 | 700 | 100 | 98 |

- **Missed:** all were parts or hours nobody wrote down. No record holds them.
- **Wrongly flagged:** discounts given by phone (50) and spare parts put on the van (48). Another 15 flags were a second mark on a mistake already found.

## Limits
- One made-up week. Real calendars, notes and invoicing tools are not connected.
- It needs a job number on each record. It asks when one is missing.
- No login. Each visitor gets a private copy that is deleted after three days, when the next new visitor arrives.
- Not a bookkeeping or tax tool. Amounts are before tax.
