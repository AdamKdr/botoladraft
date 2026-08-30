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

When the wheel lands on a season you see **its entire roster**, not just the
players for the position you are drafting. The players who fit the targeted
position come first and are clickable; everyone else stays visible underneath an
"Autres postes" divider, greyed out at 42% opacity and genuinely unselectable
(no click handler is attached, and CSS disables the pointer). You get to see the
squad you pulled, not just one filtered slot.

Spins are weighted by `pool_weight` in `wheel_entries`, with a client-side
multiplier for the historical *icon* seasons:

| `ICON_WEIGHT_MULTIPLIER` | Mean icon teams per XI | Most common | Reaches 5–6 |
|---|---|---|---|
| ×1 (raw DB weights) | 2.2 | 2 (33% of drafts) | 3% |
| **×1.2 (default)** | **2.5** | **2 (30%)** | **4.7%** |
| ×3 | 4.5 | 4–5 | ~38% |

Measured over 30,000 simulated drafts. The multiplier is a single constant at the
top of `js/modules/wheel.js` — change one line to rebalance. A club can appear at
most twice per draft, and there are only ~5 icon clubs (WAC, Raja, AS FAR, MAS,
RSB) against 16 current ones, so the icon rate tapers over a draft and 7 is
structurally the ceiling.

## Languages

An onboarding popup explains the rules in **French**, **English** and **Arabic** on the first visit, with language tabs and RTL layout for Arabic. The chosen language and game mode are remembered in `localStorage`; the "Comment jouer ?" link on the landing screen reopens the popup.

The static pages (privacy, about, contact, how-to-play, seasons) are also trilingual — every translation lives in the HTML (JS only toggles `.hidden`), so crawlers and no-JS visitors see the full text.

## What makes it hard

- **The wheel decides** — you can't choose which era shows up. Maybe you get Bouderbala's Wydad of 1978/79, maybe you get CODM Meknès.
- **Scarcity** — legends are locked globally by person across all their seasons. Tagnaouti appears in five squads; you only get one of them.
- **Calibrated rarity** — the simulation is tuned by Monte Carlo (60,000 seasons
  per data point) against the team strengths a real draft actually produces.
  Measured over 6,000 simulated drafts, the median XI is **TSS ~80**, p90 ~82,
  and even flawless drafting tops out near **86**:

| Team strength | Odds of a perfect 30-0-0 season |
|---|---|
| 78 (weak draft) | ~3% |
| 80 (median draft) | ~10% |
| 82 (good draft) | **~20% — one win in five** |
| 84 (excellent) | ~29% |
| 86 (elite) | ~36% |

Two ceilings had to be lifted to make this reachable: the per-match win cap was
0.96 (0.96³⁰ caps any XI at 29%) and the draw floor was 0.03 (0.97³⁰ caps
everyone at 40%). They are now 0.99 and 0.02. All six knobs live at the top of
`js/modules/simulation.js`.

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
├── index.html       The game + two policy-compliant ad slots
├── how-to-play.html Full rules, TSS weights, odds tables, FAQ (FR/EN/AR)
├── seasons.html     The 13 icon seasons, documented (FR/EN)
├── about.html       What the game is, who publishes it, disclaimers (FR/EN)
├── contact.html     Contact + rights/removal requests (FR/EN)
├── privacy.html     Privacy & cookie policy — Google-required wording (FR/EN/AR)
├── 404.html robots.txt sitemap.xml ads.txt
├── favicon.svg
├── css/
│   ├── main.css     Mobile-first, dark theme (game)
│   └── pages.css    Footer, ad slots, consent banner, static pages
└── js/
    ├── main.js           Game state + screen flow
    ├── consent.js        Cookie consent gate — the only thing that loads ads
    ├── pages.js          Language switcher for static pages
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

## Monetisation (Google AdSense)

The site is prepared for a **Google AdSense** review (policies audited as of
August 2026). What is in place:

- **Required pages** — privacy policy (with the exact Google-mandated
  third-party-cookies disclosure, trilingual), about, contact, how-to-play,
  icon-seasons documentation, 404, `robots.txt`, `sitemap.xml`, `ads.txt`.
- **Site-wide footer** on every page linking to all of them, plus the
  independent-fan-project disclaimer (no FRMF/LNFP/club affiliation, no club
  crests or photos used).
- **Two ad slots** on `index.html` (after the hero, after the results actions),
  each labelled "Publicité", with ≥150px clearance from game controls, never
  inside a modal or pop-up.
- **Cookie consent gate** (`js/consent.js`) — required by Google's EU user
  consent policy. The AdSense `<script>` tag and `<ins>` markup are static in
  the HTML (so the AdSense crawler can verify them), but the actual ad request
  (`adsbygoogle.push({})`) only fires after the visitor accepts. Refusal hides
  the slots entirely. Consent state lives in `localStorage`
  (`30-0-0.consent.v1`), and the footer's "Cookies" link reopens the banner.

### 🔑 Owner setup — required before ads can serve

The repo ships with **placeholder IDs** so nothing accidental is requested.
Once your AdSense account is approved, run one find-and-replace across
`frontend/` (three strings):

| Placeholder | Replace with | Where |
|---|---|---|
| `ca-pub-XXXXXXXXXXXXXXXX` | your publisher ID (`ca-pub-` + 16 digits) | `index.html` head script + ad slots, `ads.txt` |
| `data-ad-slot="0000000000"` | each ad unit's slot ID (10 digits) | `index.html` (2 slots), then create the units in AdSense → Ads → By ad unit |

The publisher ID is read at runtime from the head `<script>` tag (single
source of truth) and validated with `/^ca-pub-\d{16}$/`; slot IDs with
`/^\d{8,}$/`. **While the placeholders remain, no ad request is ever made and
the containers stay hidden** — you can deploy this safely today.

Also: put a real, monitored address on `contact.html` (currently
`contact@30-0-0.site` with a TODO comment), and optionally add your name to
`about.html`. For full EEA/UK compliance you may later swap the hand-rolled
banner for a Google-certified CMP (CookieYes, Cookiebot, Quantcast Choice) —
the gate interface (`window.consent`) is already isolated for that.

## Roadmap

- [x] Deploy (Cloudflare Pages, static)
- [ ] More icon eras: Raja 1997/98, WAC 2017/18, MAS 1984/85…
- [ ] Leaderboard from `game_sessions`
- [ ] Shareable season links

---

*Built for everyone who knows who Mourad Amaddah is.* ⚽
