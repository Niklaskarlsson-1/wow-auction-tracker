<div align="center">

# Auction Ledger

**World of Warcraft auction house tracker, built full stack in TypeScript.**
Fetches the entire EU commodity market several times a day, stores the price history, and turns it into charts, alerts and crafting profits.

[![Try it live](https://img.shields.io/badge/%E2%96%B6%20Try%20it%20live-auction--ledger.onrender.com-e5b84c?style=for-the-badge)](https://auction-ledger.onrender.com)

<sub>The first visit can take up to a minute while the free server wakes up. Sign in with Battle.net or continue as a guest.</sub>

[![CI](https://github.com/Niklaskarlsson-1/wow-auction-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/Niklaskarlsson-1/wow-auction-tracker/actions/workflows/ci.yml)
[![Fetch auction house](https://github.com/Niklaskarlsson-1/wow-auction-tracker/actions/workflows/ingest.yml/badge.svg)](https://github.com/Niklaskarlsson-1/wow-auction-tracker/actions/workflows/ingest.yml)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma&logoColor=white)
![Battle.net OAuth](https://img.shields.io/badge/Battle.net-OAuth-148EFF?logo=battledotnet&logoColor=white)
![Tests](https://img.shields.io/badge/Tests-92-6E9F18?logo=vitest&logoColor=white)

</div>

---

## Screenshots

| Market overview | Item page |
|---|---|
| ![Biggest movers and all items with 7-day trends](docs/market.jpg) | ![Price history chart with lowest and market price](docs/item.jpg) |
| **Dark mode** | **Crafting calculator** |
| ![Market overview in dark mode](docs/dark.jpg) | ![Recipe with reagent costs and profit after the auction house cut](docs/recipes.jpg) |

## Features

- **Market overview:** every commodity with its lowest price, volume, 24-hour change and a 7-day sparkline, plus the biggest gainers and losers. Search, sort and paging live in the URL. On phones each row becomes two lines, so nothing needs sideways scrolling.
- **Item pages:** an interactive price chart (24h, 7d, 30d, 90d) with a crosshair tooltip, keyboard navigation and a table view, along with key stats.
- **Best time to buy:** compares the typical price between times of day and weekdays, in your own time zone. It says how many price checks it builds on, and waits until there are enough.
- **Price alerts:** get notified when an item drops below or rises above a price. Each alert fires once, when the price crosses the line.
- **Crafting calculator:** build your own recipes and see the cost, revenue after the 5% auction house cut, and profit at today's prices.
- **Light and dark mode**, following your system setting.
- **Sign in with Battle.net**, or continue as a guest without a Blizzard account.

## How it works

```
GitHub Actions (scheduled) ──► Blizzard API ──► aggregate ──► PostgreSQL ◄── Express API ◄── React
```

- **Data pipeline.** A scheduled job downloads every commodity listing in the region (hundreds of thousands of rows), reduces them to one row per item (lowest price, market price, volume) and stores a snapshot. Running it twice for the same data does nothing.
- **Prices that resist manipulation.** Players park stacks at absurd prices that nobody buys, which wrecks a plain median. The market price is the average of the cheapest 25% of units within 10× the lowest price, and items are ranked only by gold in realistic listings, with at least three listings required.
- **Changes you can trust.** A 24-hour change is only shown for items that were well traded both yesterday and today, so one overpriced listing that comes or goes is not mistaken for a crash. Items without that history rank after the rest.
- **Honest charts.** The price line breaks where prices are missing, and always ends at the current price.
- **Storage that stays small.** Only the ~1,000 most traded items, plus anything a user follows, get a price point per fetch. These rows are kept for 14 days and rolled up into one row per day for the long run, so the database fits a free tier.
- **Alerts on edges, not levels.** Each alert remembers whether its condition held at the previous fetch, so it fires once when the price crosses the line instead of every time while it stays there.
- **Scheduling without a paid server.** The free Render tier sleeps when idle, so the fetch runs as a scheduled GitHub Action that writes straight to the database. It asks for one run an hour, but GitHub skips many scheduled runs on free plans, so in practice prices update a few times a day. The app always shows how old they are.
- **OAuth done properly.** Battle.net sign-in uses the authorization code flow with a `state` value checked against a cookie (CSRF), and the app only ever sees the BattleTag. Sessions are httpOnly cookies, and only a hash of the token is stored.
- **Works without keys.** With no Blizzard credentials the app runs on a generated demo market with realistic daily and weekly patterns, so it can be developed and tested offline.

## Tech

| Part | Tech |
|---|---|
| **Frontend** | React, TypeScript, React Router, TanStack Query, hand-built SVG charts, Vite |
| **Backend** | Node.js, Express, Zod |
| **Data** | PostgreSQL with Prisma ORM, Blizzard Game Data API |
| **Tests** | Vitest, Supertest, React Testing Library |
| **Ops** | GitHub Actions (CI and the scheduled fetch), Docker, Render, Neon |

```
wow-auction-tracker/
├── client/   React app
├── server/   API, ingest pipeline, database schema and migrations
└── shared/   Types, validation and gold formatting used by both sides
```

## Getting started

Requires Node.js 20 or later. No database to install: a local PostgreSQL starts automatically.

```bash
npm run setup   # installs packages, creates the database and fills it with 30 days of demo history
npm run dev     # starts the database, server and client
```

Open http://localhost:5173.

**Real prices:** create a client at [develop.battle.net](https://develop.battle.net/access/clients), add `BLIZZARD_CLIENT_ID` and `BLIZZARD_CLIENT_SECRET` to `server/.env`, then run `npm run ingest`. For Battle.net sign-in, register `http://localhost:5173/api/auth/callback` as a redirect URL.

**With Docker:** `docker compose up`, then open http://localhost:3001.

## Tests

```bash
npm test
```

92 tests: aggregation and gold formatting, the Blizzard client against faked responses, the ingest pipeline and alerts against a real PostgreSQL, the full API including the OAuth flow, and the charts and pages in the browser environment.

---

<sub>Auction Ledger is a portfolio project and is not affiliated with Blizzard Entertainment. World of Warcraft and Battle.net are trademarks of Blizzard Entertainment, Inc.</sub>
