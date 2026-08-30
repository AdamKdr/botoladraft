# 30-0-0 | Le Défi Botola 🇲🇦

**Build the greatest XI in Moroccan football history — then survive a 30-match Botola Pro season with zero draws and zero losses.**

🌍 **Play it: [30-0-0.site](https://www.30-0-0.site/)** — deployed on Cloudflare Pages, auto-published from `main`.

![Draft screen](docs/screenshot-draft.png)

## The game

The Botola Pro has 16 clubs — 30 matches, no mercy. A perfect season is exactly **30 wins, 0 draws, 0 losses**.

1. **Pick your formation** — 4-3-3, 4-4-2, 3-5-2 or 4-2-3-1.
2. **Click a position on the pitch.** The wheel spins *for that position* and lands on a real, historical club season: Raja 1996/97, Wydad 1992/93, AS FAR 1985/86, RS Berkane 2024/25…
3. **Draft one player** for that position from that squad's actual roster. Repeat for all 11 positions — every slot gets its own spin.
4. The wheel is random, and every player you take is **locked for the whole run** — take Naybet from the Wydad of 92/93 and he's gone from every other era he appears in.
5. After 11 picks, **simulate a full season** — 30 matches, match by match — and see if you can do what no Botola team has ever done.

## Game modes

| Mode | Ratings during the draft |
|---|---|
| **Normal** | Visible — you draft with the numbers on screen. |
| **Expert** | Hidden until the draft is over. Judge by names, seasons and trophies. |

In Expert mode the squad list is also shuffled, so the usual rating-sorted order gives nothing away.

## The wheel

The draft screen is split in two: **the pitch on the left, the wheel and the player
list on the right** (it stacks back to a single column under 820px on mobile). The
pitch stays sticky while you scroll the squad list, so the positions you still
need are always in view.

Spins are weighted by `pool_weight` in `wheel_entries`, with a client-side boost
for the historical *icon* seasons:

| `ICON_WEIGHT_MULTIPLIER` | First spin | Over a full XI | Icon teams per XI |
|---|---|---|---|
| ×1 (raw DB weights) | 26% | 23% | 2.5 / 11 |
| ×3 (**default**) | 51% | 41% | 4.5 / 11 |

The multiplier is a single constant at the top of `js/modules/wheel.js` — change
one line to rebalance. A club can appear at most twice per draft, and there are
only ~5 icon clubs (WAC, Raja, AS FAR, MAS, RSB) against 16 current ones, so the
icon rate naturally tapers over the course of a draft even at ×3.

## Languages

An onboarding popup explains the rules in **French**, **English** and **Arabic** on the first visit, with language tabs and RTL layout for Arabic. The chosen language and game mode are remembered in `localStorage`; the "Comment jouer ?" link on the landing screen reopens the popup.

## What makes it hard

- **The wheel decides** — you can't choose which era shows up. Maybe you get Bouderbala's Wydad of 1978/79, maybe you get CODM Meknès.
- **Scarcity** — legends are locked globally by person across all their seasons. Tagnaouti appears in five squads; you only get one of them.
- **Calibrated rarity** — the simulation is tuned by Monte Carlo (40,000 seasons per data point):

| Team strength | Odds of a perfect 30-0-0 season |
|---|---|
| 80 (good draft) | ~0% |
| 85 (very good) | ~0.6% |
| 90 (dream XI) | ~11% |

## The database

29 real squads spanning **1978/79 to 2025/26**, backed by [Supabase](https://supabase.com):

- **WAC 1978/79** — Badou Ezzaki, Abdelaziz Bouderbala
- **Raja 1996/97 → 1999/00** — the golden generation: Chadli, Jrindou, Amaddah, Moustawdae, Safri
- **WAC 1991/92 & 1992/93** — Noureddine Naybet, Youssef Fertout, Boujemaa Kassab
- **AS FAR 1985/86** — Mohamed Timoumi (African Ballon d'Or 1985), Abderrazak Khairi
- **Raja 2013/14** — FIFA Club World Cup finalists vs Bayern
- **WAC 2016/17, 2021/22** — Bencharki; the CAF Champions League winners of Regragui's era
- **RS Berkane 2024/25** — the historic league + Confederation Cup double
- …plus all 16 current Botola Pro squads for 2025/26.

## Run it locally

Requires Node.js. The frontend is a static site that talks directly to Supabase — no build step, no backend server needed in production.

```bash
# Dev (tiny static server on http://localhost:3000)
node server.js
```

Or serve `frontend/` with any static server (`npx serve frontend`).

## Project structure

```
frontend/            Static game — vanilla JS ES modules, no framework
├── index.html
├── favicon.svg
├── css/main.css     Mobile-first, dark theme
└── js/
    ├── main.js           Game state + screen flow
    └── modules/
        ├── database.js   Supabase REST client (anon key — public by design)
        ├── formation.js  Formation picker with SVG mini-pitches
        ├── wheel.js      Weighted wheel, drum animation, live pitch with
        │                 clickable positions driving the draft
        ├── squad.js      XI preview + TSS bar
        ├── simulation.js Season engine: TSS, 30 matches, scorers
        └── ui.js         Results screen, sharing, celebration
seed/                 Data pipeline
├── seed-data.json        Original template
├── generate-curations.js Generates seed-complete.sql from the curated squads
├── seed-complete.sql     13 icon squads — idempotent (fixed UUIDs)
├── apply-seed.js         Applies the seed via REST (needs service key in .env)
└── test-parser.js        Validates the seed parser
server.js             Minimal dev static server (binds 127.0.0.1)
```

## Data pipeline

The wheel reads straight from Supabase (`teams → seasons → players`, plus `wheel_entries` for spin weights). To seed the historical squads into your own Supabase project:

```bash
# Option A — SQL editor: paste seed/seed-complete.sql into Supabase → SQL Editor → Run
# Option B — REST:
cp .env.example .env   # fill in SUPABASE_URL + SUPABASE_SERVICE_KEY
node seed/apply-seed.js
```

The seed is idempotent (fixed UUIDs + `ON CONFLICT DO NOTHING`) and safe to re-run.

## Security model

- The **anon key** ships in the frontend — that's the Supabase design. Row Level Security is verified (real-row probes): anonymous users can **read** game data and **insert** game sessions, nothing else. No updates, no deletes, no tampering.
- The **service key** lives only in `.env`, which is gitignored.
- All DB-rendered strings are HTML-escaped as defense-in-depth.

## Deployment

Hosted on **Cloudflare Pages**, connected to this repo: every push to `main`
triggers a build, and it goes live in roughly 40 seconds. It is a pure static
site (no build command, output directory `frontend/`), and it talks to Supabase
straight from the browser, so there is nothing to run server-side.

Supabase returns `Access-Control-Allow-Origin` for the site's own origin, so
the REST calls work without any extra configuration.

## Roadmap

- [x] Deploy (Cloudflare Pages, static)
- [ ] More icon eras: Raja 1997/98, WAC 2017/18, MAS 1984/85…
- [ ] Leaderboard from `game_sessions`
- [ ] Shareable season links

---

*Built for everyone who knows who Mourad Amaddah is.* ⚽
