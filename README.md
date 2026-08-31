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

## Accounts & leaderboards

Every completed season is already recorded in `game_sessions`. Playing stays
100% anonymous by default — but a player can optionally create an account so
their runs carry a username instead of "Anonyme".

- **Accounts** — Supabase Auth (email + password), called straight over REST in
  `js/modules/auth.js` (no SDK, consistent with the rest of the codebase).
  Sign-up passes the chosen username as user metadata; a SQL trigger
  (`on_auth_user_created`) creates the matching `profiles` row, so every account
  always has a public profile. Usernames are unique (3–20 chars).
- **Leaderboard** (`🏆 Classement`, also at `index.html#classement`) — three
  tabs: perfect 30-0-0 seasons, best seasons by points, and strongest XIs by
  TSS. Anonymous runs show as "Anonyme", so the board is alive from day one;
  your own rows are highlighted.
- **Claim your season** — after a run, signed-out players get a card offering
  to create an account so their *future* seasons appear under their name.
- **Auth-aware data access** — `database.js` sends the player's own JWT instead
  of the anon key when signed in, which is what lets RLS attribute a session to
  its owner (`user_id = auth.uid()`).

### ⚠️ One-time database migration (owner action)

The schema changes live in `seed/002-auth-leaderboard.sql` and **cannot be
applied through the REST API** — open Supabase → SQL Editor and run the file.
It is idempotent (safe to re-run) and adds: the `profiles` table, the
`user_id` / `tss` / `points` columns on `game_sessions` (backfilled from
existing rows), the auto-profile trigger, leaderboard indexes, and RLS policies.

Until it is run, the game behaves exactly as before: sessions still save
(the client falls back to the legacy payload if the new columns are missing)
and the leaderboard shows a clean "unavailable" state instead of errors.

Also check **Authentication → Providers → Email → "Confirm email"** in
Supabase: it is on by default, so new players must click a confirmation link
before signing in. Supabase's built-in sender is rate-limited to a few emails
per hour on the free plan — for instant sign-ups you can turn it off.

## Dynasty — keep up to 3 players 🛡

Finish a season and the results screen offers to **carry up to 3 players from
your XI into your next draft**: they are already on the pitch when the new
draft starts, so you only draft the remaining 8.

- **Hard cap of 3, never accumulating.** Each new selection *replaces* the
  previous one server-side (`save_dynasty()` deletes then re-inserts). There is
  no way to bank players across seasons.
- **Account required.** A dynasty is server state, so it needs an account. A
  signed-out player who picks players is asked to sign up, and both the season
  and the dynasty are saved the moment the account exists (same deferred-save
  mechanism as the season itself).
- **Formation compatibility.** Carried positions must fit the formation's slots,
  so incompatible formations are greyed out with an explanation. For example
  3-5-2 has no CAM/LB/RB and 4-2-3-1 has no CM.
- **🛡 badge on the leaderboard.** A season played with carried players shows
  `🛡+N` — it is not comparable to a from-scratch draft. The carried players
  also get a 🛡 in the XI recap.
- **No cheating.** `save_dynasty()` is `SECURITY DEFINER` and checks that every
  pick really appears in the `selected_xi` of a session owned by the caller —
  you cannot claim a player you never drafted. The table has a read-only RLS
  policy: all writes go through the RPC.

### ⚠️ One-time migration 004 (owner action)

Run `seed/004-dynasty.sql` in Supabase → SQL Editor (like 002 and 003, it
cannot be applied over the REST API). It is idempotent and adds the
`dynasty_players` table, the `game_sessions.carry_count` column, and the
`save_dynasty()` RPC. It requires 002 (`game_sessions.user_id`) and raises a
message pointing at it otherwise.

Until it is run, everything else keeps working: the dynasty card shows a
"coming soon" toast, the home banner stays hidden, and the leaderboard falls
back to its pre-004 query instead of erroring.

## Admin dashboard

`admin.html` is a private statistics and moderation console. It is **not**
linked from the public footer, is excluded from `sitemap.xml`, and carries
`meta robots noindex, nofollow` plus a `Disallow: /admin.html` line in
`robots.txt`. The only entry point is a `⚙ Admin` chip that appears next to
the account chip **only** for accounts holding the admin role.

**How the role works.** The role lives in the JWT's `app_metadata`
(`app_metadata.role = 'admin'`), not in a table column. Two reasons:

- `app_metadata` is writable only through the admin API (service key). A user
  calling `PUT /auth/v1/user` with `app_metadata` gets
  `403 not_admin — Updating app_metadata requires admin privileges`, so
  **self-promotion is impossible**.
- The client can read the role by decoding the session token, with no extra
  request, and it is exactly what Postgres/RLS sees.

The client-side check is convenience only. The real gate is server-side:
`admin_overview()` and `admin_delete_season()` are `SECURITY DEFINER` and
raise `42501` unless `is_admin()` passes, so calling the RPC URL by hand gets
the same refusal.

**What it shows** — volume (seasons, 7 days, today, perfect 30-0-0, accounts,
distinct names), averages and records, cumulative W/D/L, points distribution,
14-day activity, most-played formations, a top 10, and the 25 latest seasons
with **delete** (two-click confirm) for moderation.

### ⚠️ Two migrations, in this order

```bash
# 1. Supabase → SQL Editor → run seed/002-auth-leaderboard.sql
# 2. then run seed/003-admin.sql
```

`003-admin.sql` is idempotent. It adds `is_admin()`, `admin_overview()`,
`admin_delete_season()`, an admin-only DELETE policy, and a backfill that
creates missing `profiles` rows — which is what gives a profile to any account
created *before* 002 was applied (the seed admin account, for instance).

**Until 003 is applied the dashboard still works in a labelled degraded mode:**
it computes the figures in the browser from the public `game_sessions` read,
shows a banner, hides TSS and the formation breakdown, and disables moderation
with an explicit "migration 003 required" message rather than failing silently.

### Promoting another administrator

```sql
update auth.users
   set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}'::jsonb
 where email = 'someone@example.com';
```

The user must sign in again for their token to carry the new role.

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
├── admin.html       Private stats + moderation console (noindex, no ads)
├── 404.html robots.txt sitemap.xml ads.txt
├── favicon.svg
├── og-season.png    1200×630 card shown when a shared-season link is previewed
├── css/
│   ├── main.css           Mobile-first, dark theme (game)
│   ├── pages.css          Footer, ad slots, consent banner, static pages
│   ├── leaderboard.css    Account chip, auth modal, leaderboard screen
│   └── admin.css          Admin dashboard (cards, bars, tables)
└── js/
    ├── main.js           Game state + screen flow
    ├── consent.js        Cookie consent gate — the only thing that loads ads
    ├── pages.js          Language switcher for static pages
    └── modules/
        ├── config.js     Supabase URL + anon key (shared, no circular imports)
        ├── auth.js       Accounts: signup / login / refresh / logout (REST),
        │                 plus JWT decoding for the admin role
        ├── auth-ui.js    Account chip, auth modal, "claim your season" card
        ├── admin.js      Admin dashboard: gating, stats, moderation
        ├── leaderboard.js Leaderboard screen: perfect / best / strongest XIs
        ├── toast.js      Shared toast (extracted from ui.js)
        ├── database.js   Supabase REST client (auth-aware)
        ├── formation.js  Formation picker with SVG mini-pitches
        ├── wheel.js      Weighted wheel, drum animation, live pitch with
        │                 clickable positions driving the draft
        ├── squad.js      XI preview + TSS bar
        ├── simulation.js Season engine: TSS, 30 matches, scorers
        ├── share.js      /s/<uuid> & /?s=<uuid> — read-only season view
        └── ui.js         Results screen, sharing, celebration
seed/                 Data pipeline
├── seed-data.json        Original template
├── generate-curations.js Generates seed-complete.sql from the curated squads
├── seed-complete.sql     13 icon squads — idempotent (fixed UUIDs)
├── 002-auth-leaderboard.sql  profiles, user_id/tss/points, leaderboard RLS
├── 003-admin.sql         is_admin(), admin_overview(), moderation RPC
├── 004-dynasty.sql       dynasty_players, carry_count, save_dynasty() RPC
├── apply-seed.js         Applies the seed via REST (needs service key in .env)
└── test-parser.js        Validates the seed parser
functions/            Cloudflare Pages Functions (server-side)
├── package.json
└── s/[id].js         /s/<uuid> — season page with dynamic OG tags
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

## Shared seasons

After a run the share button hands out a `/s/<uuid>` link that opens the same results screen for a third party — including a "tu regardes la saison de quelqu'un d'autre" banner and a "Lance ta propre saison" CTA. The form `/?s=<uuid>` is also supported for clients that strip the path.

The links come alive via `functions/s/[id].js`, a Cloudflare Pages Function that serves the same `index.html` with per-season `og:title`, `og:description` and `og:image` (the `og-season.png` card) so WhatsApp / Facebook previews show the W/D/L, the points and the XI's headline players. If the function is missing or the id is unknown, the request falls back to plain `index.html` — the link still works, it just loses its rich preview. `404.html` carries a JS safety net that redirects `/s/<uuid>` → `/?s=<uuid>` for any static host that didn't deploy the function.

The function is read-only — anon-key only, no `app_metadata` writes, no inserts — and the share endpoint itself never writes to the database (`showResults` re-entry explicitly passes `save: false`).

Two files in the published directory back the routing up:

- `frontend/_redirects` proxies `/s/<uuid>` → `/?s=<uuid>` with a **200** rewrite, so the short URL resolves even on a deployment where Pages Functions are inactive (the browser keeps `/s/<uuid>`, the app reads the id from the path).
- `frontend/_routes.json` restricts Function invocation to `/s/*`, so the rest of the site stays on free static requests.

`404.html` carries a JS safety net that redirects `/s/<uuid>` → `/?s=<uuid>` for any static host that deployed neither.

Note the precedence: `_redirects` rules are **not** applied to routes served by a Pages Function. When `functions/s/[id].js` is live it wins on `/s/<uuid>` and injects the rich preview; the rewrite is only the fallback.

**Current status (verified 2026-08-30):** this Pages project does **not** build the `functions/` directory. A probe function at `/s/ping` returned the rewritten `index.html` instead of its own response, so no Function is running in production. `/s/<uuid>` is therefore served by the `_redirects` rewrite, which means the link works but previews fall back to the generic `og-season.png` card. If Functions are ever enabled for the project (Cloudflare dashboard → Workers & Pages → the project → Settings → Functions), the per-season tags start working with no further code change. Note that Direct Upload projects do not support Functions at all.

## Security model

- The **anon key** ships in the frontend — that's the Supabase design. Row Level Security is verified (real-row probes): anonymous users can **read** game data and **insert** game sessions, nothing else. No updates, no deletes, no tampering.
- **With an account**, sessions are attributed: the insert policy requires `user_id = auth.uid()`, so a signed-in player can only write runs under their own id. Anonymous inserts must have `user_id = null`.
- `profiles` is world-readable (leaderboards need the usernames) but only its owner may write a row.
- **Administration** is gated on `app_metadata.role = 'admin'`, which only the service key can write. The dashboard's client-side check is cosmetic: the `SECURITY DEFINER` functions re-check the role server-side and raise `42501` otherwise, and an admin-only DELETE policy backs them up.
- Leaderboard scores are **soft by design** — the simulation runs in the browser, so a determined player can forge a result. The CHECK constraints (W/D/L 0–30, TSS 0–100, points 0–90) bound the damage; re-simulating server-side in an Edge Function is the upgrade path if cheating ever matters.
- The **service key** lives only in `.env`, which is gitignored.
- All DB-rendered strings are HTML-escaped as defense-in-depth.
- **Leaderboard integrity is soft by design:** the simulation runs client-side, so a determined cheater could POST a fabricated result directly to the REST endpoint. Sanity CHECKs (0–30 for each result, TSS 0–100, points 0–90) block garbage, but this is a fan game, not an e-sport. Server-side re-simulation via an Edge Function is the upgrade path if it ever matters.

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
- [x] Leaderboard from `game_sessions` (with optional accounts)
- [x] Admin dashboard: statistics + moderation
- [x] Shareable season links (`/s/<uuid>` + `/s/[id].js` Cloudflare Function for OG tags)
- [ ] More icon eras: Raja 1997/98, WAC 2017/18, MAS 1984/85…
- [ ] "My seasons" filter on the leaderboard
- [ ] Change-password screen in the account modal (currently reset-by-email only)

---

*Built for everyone who knows who Mourad Amaddah is.* ⚽
