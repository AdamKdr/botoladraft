# 30-0-0 · Share-card Worker

Intercepte `/s/<uuid>`, lit la saison depuis Supabase, et sert
`index.html` avec les balises Open Graph **propres à la saison** réinjectées
dans le `<head>`. Les crawlers sociaux (WhatsApp, Facebook, X, LinkedIn,
Slack) n'exécutent pas le JS : sans ça ils voient la carte générique de la
homepage au lieu du score.

C'est la variante *autonome* de `functions/s/[id].js`. Pourquoi elle existe :
ce projet Pages **ne compile pas `/functions`** — vérifié sur 4 déploiements,
`/ping` en Functions renvoie 404 et `GET /functions/ping.js` renvoie 200 avec
le source JS (donc publié comme asset statique, pas exécuté).

## Option A — l'intégrer dans un Worker existant (recommandé)

Tu as déjà un Worker sur `30-0-0.site`. Deux lignes suffisent, pas de
déploiement supplémentaire ni de route à créer.

1. Copier `handleShareCard` + les helpers (`loadSeason`, `serveIndex`,
   `injectTags`, `esc`) et les constantes du haut dans ton Worker.
   *Ou* copier tout `index.js` et ne garder que l'export nommé :

   ```js
   import { handleShareCard } from './share-card.js';
   ```

2. Au début de ton `fetch`, avant ton propre routage :

   ```js
   export default {
     async fetch(request, env, ctx) {
       const card = await handleShareCard(request, env);
       if (card) return card;
       // ... ton routage habituel
     },
   };
   ```

`handleShareCard` renvoie une `Response` **uniquement** pour `/s/<uuid>`,
et `null` pour tout le reste — donc ton Worker continue normalement sur
toutes les autres URL. Aucun risque de casser l'existant.

**Si ton Worker est monté devant Pages** (tu as un binding `env.ASSETS`) :
rien à faire, `serveIndex` l'utilise automatiquement pour récupérer
`index.html`. Sinon il fait un `fetch()` vers l'origine, ce qui marche
aussi (les sous-requêtes d'un Worker ne re-déclenchent pas sa route).

## Option B — déployer ce Worker en autonome

Pré-requis : `node` ≥ 18, un compte Cloudflare autorisé sur la zone
`30-0-0.site`, et un token API avec `Workers Scripts:Edit` (ou
`wrangler login` en local).

```bash
cd workers/share-card
npx wrangler login
npx wrangler deploy
```

`wrangler deploy` lit `wrangler.toml`, pousse le script et attache la route
`www.30-0-0.site/s/*` à la zone `30-0-0.site`. Aucun secret à configurer :
la clé anon Supabase est embarquée dans `index.js` (elle est déjà publique
dans le bundle front).

Alternative sans `wrangler` : tableau de bord → **Workers & Pages** →
**Create** → **Create Worker** → coller `index.js` → **Deploy** → onglet
**Triggers** → **Add route** → `www.30-0-0.site/s/*` → zone `30-0-0.site`.

## Vérifier

```bash
curl -s https://www.30-0-0.site/s/5abe6781-bf7e-44fb-8f79-44cfde598735 \
  | grep og:title
# attendu : 28V-0N-2D · 84 pts · 1er — 30-0-0
```

Ce qui doit sortir sur une vraie saison :

| balise | valeur |
|---|---|
| `og:title` | `28V-0N-2D · 84 pts · 1er — 30-0-0` |
| `og:description` | `TSS 83.9 · 1er · XI en 4-3-3 · … · Meilleur buteur : … — Et toi, tu survivrais à une saison de Botola ?` |
| `og:image` | `https://www.30-0-0.site/og-season.png` (1200×630) |
| `canonical` | `https://www.30-0-0.site/` ← **la homepage**, pas `/s/<id>` |
| `robots` | `noindex, follow` |

Les deux derniers sont volontaires : `/s/<id>` est un *alias de partage*,
pas une page à indexer. Le SEO reste sur la homepage.

Si WhatsApp/Facebook n'actualisent pas l'aperçu, c'est leur cache (~30 j).
Tester d'abord sur `developers.facebook.com/tools/debug/` ou
`cards-dev.twitter.com/validator`.

## Après la mise en ligne

Supprimer les deux lignes `/s/:id` de `frontend/_redirects` : elles
renvoient `/index.html` sans les balises OG et **court-circuiteraient le
Worker**. C'est sans risque — l'app lit l'identifiant depuis
`location.pathname` (`share.js:32-40`), pas depuis un query param.

## Synchro obligatoire

`loadSeason` / `injectTags` / `esc` sont **dupliqués** avec
`functions/s/[id].js` (contrainte « no build »). Toute modif doit être
reportée dans les deux fichiers.

## Rotation de la clé anon

```bash
npx wrangler secret put SUPABASE_ANON_KEY   # colle la nouvelle clé
npx wrangler deploy
```

`index.js` lit `env.SUPABASE_ANON_KEY` en priorité, tombe sur
`ANON_FALLBACK` si absent. Penser à mettre à jour `functions/s/[id].js`
(même fallback) **et** `frontend/js/modules/config.js` pour garder les
trois en accord.
