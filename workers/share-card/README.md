# 30-0-0 · Share-card Worker

Variante *autonome* de `functions/s/[id].js`. À déployer uniquement si
les Pages Functions ne tournent pas sur le projet (Workers apparemment
non activés sur le compte Cloudflare). Les deux font exactement le même
travail : intercepter `/s/<uuid>`, lire la saison depuis Supabase, servir
`index.html` avec les balises Open Graph propres à la saison.

**Avantage du Worker standalone** : il n'a aucune dépendance au système
de Functions/Pages ; il suffit que le compte ait des Workers (qu'il a
forcément si le projet Pages a déjà été créé via le tableau de bord).

## Déployer

Pré-requis : `node` ≥ 18, un compte Cloudflare autorisé sur la zone
`30-0-0.site`, et un token API avec `Workers Scripts:Edit` (ou
`wrangler login` en local).

```bash
cd workers/share-card
npm install --save-dev wrangler      # ou npx wrangler ...
npx wrangler login                  # ouvre le navigateur
npx wrangler deploy
```

`wrangler deploy` lit `wrangler.toml`, pousse le script et attache la
route `www.30-0-0.site/s/*` à la zone `30-0-0.site`. C'est tout. Aucun
secret à configurer : la clé anon Supabase est embarquée dans `index.js`
(elle est déjà publique dans le bundle front).

## Vérifier

```bash
curl -s https://www.30-0-0.site/s/5abe6781-bf7e-44fb-8f79-44cfde598735 \
  | grep og:title
# attendu : 28V-0N-2D · 84 pts · 1er — 30-0-0
```

Si WhatsApp/Facebook n'actualisent pas l'aperçu, c'est qu'ils cachent
la carte ~30 jours. Tester d'abord sur `developers.facebook.com/tools/debug/`
ou `cards-dev.twitter.com/validator`.

## Alternative sans `wrangler`

Dans le tableau de bord Cloudflare → **Workers & Pages** → **Create** →
**Create Worker** → coller le contenu de `index.js` → **Deploy** → onglet
**Triggers** → **Add route** → `www.30-0-0.site/s/*` → zone
`30-0-0.site`.

## Si la route Workers entre en conflit avec le projet Pages

Le Worker ne sert que `/s/*`. Tout le reste (homepage, assets, etc.)
reste servi par le projet Pages. Les deux peuvent coexister sans
interférence ; la route Worker a la priorité sur la Pages-router pour
les chemins qu'elle couvre.

## Rotation de la clé anon

Si la clé Supabase tourne (recommandé de temps en temps, et impératif
depuis la fuite du service_role en août 2026) :

```bash
npx wrangler secret put SUPABASE_ANON_KEY   # colle la nouvelle clé
npx wrangler deploy
```

`index.js` lit `env.SUPABASE_ANON_KEY` en priorité, tombe sur
`ANON_FALLBACK` si absent. Penser à mettre à jour
`functions/s/[id].js` (même fallback) **et** `frontend/js/modules/config.js`
en même temps pour garder les trois en accord.
