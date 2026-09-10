// 30-0-0 · Worker de carte de partage
// ─────────────────────────────────
// Route : www.30-0-0.site/s/<uuid>
//
// Variante *autonome* (pas une Pages Function) de functions/s/[id].js.
// Utile parce que ce projet Pages ne compile apparemment pas /functions
// (vérifié : /ping en Functions → 404, et GET /functions/ping.js → 200
// avec le source, donc publié comme asset statique).
//
// Deux montages possibles, le code gère les deux :
//   1. Worker autonome + route www.30-0-0.site/s/* (voir wrangler.toml) ;
//   2. deux lignes dans un Worker EXISTANT (voir README).
//
// On récupère la saison depuis Supabase (clé anon, publique) et on sert
// l'app (index.html) avec les balises Open Graph propres à la saison
// réinjectées dans le <head>. Pour les chemins qui ne matchent pas, on
// renvoie un 404 propre : c'est la route Worker qui décide, pas l'origine.
//
// ⚠ Garder en synchro avec functions/s/[id].js (le code des helpers
// loadSeason / injectTags / esc est dupliqué volontairement pour rester
// « no build » ; toute modif doit être reportée dans les deux fichiers).

const SUPABASE_URL = 'https://cicgcszmfpanlbwcxfwo.supabase.co';
const ANON_FALLBACK =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNpY2djc3ptZnBhbmxid2N4ZndvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIxNTMwODIsImV4cCI6MjA5NzcyOTA4Mn0.G2P0R6tmbrRlBUxP0g2Ph-YvJis0R1jmK5tE6hUpFsA';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Point d'entrée réutilisable.
//
// Renvoie :
//   - une Response si l'URL est une saison partagée (/s/<uuid>) ;
//   - null sinon, pour que l'appelant continue son propre routage.
//
// C'est ce qui permet d'intégrer la carte dans un Worker EXISTANT en
// deux lignes (voir README) au lieu de déployer un Worker de plus :
//
//   const card = await handleShareCard(request, env);
//   if (card) return card;
export async function handleShareCard(request, env) {
  const url = new URL(request.url);
  const m = url.pathname.match(/^\/s\/([0-9a-f-]{36})\/?$/i);
  if (!m) return null;
  const id = m[1].toLowerCase();
  if (!UUID_RE.test(id)) return null;

  let season = null;
  try {
    season = await loadSeason(id, env);
  } catch (e) {
    console.error('share-card worker failed:', e && e.message);
    // On continue : l'URL reste fonctionnelle, sans riche aperçu.
  }
  return serveIndex(request, season, id, env);
}

export default {
  async fetch(request, env) {
    const card = await handleShareCard(request, env);
    if (card) return card;
    // Déploiement autonome : ce Worker ne possède que /s/*, donc tout le
    // reste est un 404 chez lui. En Worker embarqué, on n'atteint jamais
    // cette ligne puisque l'appelant ne nous appelle que pour /s/* (ou
    // récupère null et continue).
    return new Response('Not found', { status: 404 });
  },
};

// ─── Page ─────────────────────────────────────────────────
async function serveIndex(request, season, id, env) {
  let res;
  try {
    // On récupère l'app telle quelle : c'est elle qui sert les
    // <base href="/"> et le bundle JS intacts. On n'injecte que le head.
    //
    // Deux façons d'atteindre l'origine selon le montage :
    //   - env.ASSETS  → Worker *devant* un projet Pages (binding) ;
    //   - fetch()     → Worker autonome avec une route /s/*, l'origine
    //                   Pages répond en amont (les sous-requêtes d'un
    //                   Worker ne re-déclenchent pas sa propre route).
    const originUrl = new URL('/index.html', request.url);
    const originReq = new Request(originUrl, { headers: request.headers });
    res = env && env.ASSETS
      ? await env.ASSETS.fetch(originReq)
      : await fetch(originReq);
  } catch (e) {
    return new Response('Origin unreachable', { status: 502 });
  }
  if (!res.ok) return res;

  const html = await res.text();
  // Saison introuvable (lien mort, session supprimée) : on garde la carte
  // générique du site — c'est toujours un aperçu présentable — mais
  // /s/<uuid> ne doit JAMAIS être indexé, résolu ou non.
  const body = season
    ? injectTags(html, season, id, request)
    : injectFallbackTags(html, request);

  return new Response(body, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      // S-maxage 1 h : la saison est figée une fois créée, et le
      // navigateur de l'aperçu refetch à chaque share.
      'cache-control': 'public, max-age=0, s-maxage=3600',
    },
  });
}

// ─── Balises OG ───────────────────────────────────────────
function injectTags(html, s, id, request) {
  const origin = new URL(request.url).origin;
  const pageUrl = `${origin}/s/${id}`;
  const homeUrl = `${origin}/`;
  const image = `${origin}/og-season.png`;

  const pos = s.position;
  const posStr = pos === 1 ? '1er' : pos === 2 ? '2e' : pos === 3 ? '3e' : '';

  const title = s.perfect
    ? '🏆 30-0-0 — Saison parfaite !'
    : `${s.wins}V-${s.draws}N-${s.losses}D · ${s.points} pts${posStr ? ` · ${posStr}` : ''} — 30-0-0`;

  const parts = [
    `TSS ${s.tss.toFixed(1)}`,
    posStr,
    s.formation ? `XI en ${s.formation}` : 'XI',
    s.players.length ? s.players.slice(0, 4).join(', ') : '',
    s.topScorer ? `Meilleur buteur : ${s.topScorer}` : '',
  ].filter(Boolean);

  const description = parts.join(' · ') +
    ' — Et toi, tu survivrais à une saison de Botola ?';

  const tags = [
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:url" content="${esc(pageUrl)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${esc(title)}" />`,
    `<meta property="og:site_name" content="30-0-0 | Le Défi Botola" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(title)}" />`,
    `<meta name="twitter:description" content="${esc(description)}" />`,
    `<meta name="twitter:image" content="${esc(image)}" />`,
    `<meta name="robots" content="noindex, follow" />`,
    `<link rel="canonical" href="${esc(homeUrl)}" />`,
  ].join('\n  ');

  return html
    .replace(/<meta\s+(?:property|name)="(?:og:[^"]*|twitter:[^"]*|robots)"[^>]*>/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>/gi, '')
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(title)}</title>`)
    .replace('</head>', `  ${tags}\n  </head>`);
}

// Aucune saison trouvée : on laisse les balises og:* / twitter:* du site
// (l'aperçu reste présentable) et on se contente de neutraliser
// l'indexation, en remplaçant le robots d'origine et le canonical.
function injectFallbackTags(html, request) {
  const origin = new URL(request.url).origin;
  const tags = [
    `<meta name="robots" content="noindex, follow" />`,
    `<link rel="canonical" href="${esc(`${origin}/`)}" />`,
  ].join('\n  ');

  return html
    .replace(/<meta\s+(?:property|name)="robots"[^>]*>/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>/gi, '')
    .replace('</head>', `  ${tags}\n  </head>`);
}

// ─── Données ──────────────────────────────────────────────
async function loadSeason(id, env) {
  const key = (env && env.SUPABASE_ANON_KEY) || ANON_FALLBACK;
  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    Accept: 'application/json',
  };

  const sel =
    'id,formation_id,selected_xi,simulation_result,' +
    'final_wins,final_draws,final_losses,final_position,achieved_30_0_0';

  const sessionRes = await fetch(
    `${SUPABASE_URL}/rest/v1/game_sessions?select=${sel}&id=eq.${id}&limit=1`,
    { headers },
  );
  if (!sessionRes.ok) return null;
  const rows = await sessionRes.json();
  const row = rows && rows[0];
  if (!row) return null;

  const picks = Array.isArray(row.selected_xi) ? row.selected_xi : [];
  const playerIds = [...new Set(picks.map((p) => p.player_id).filter((v) => typeof v === 'string'))];

  let players = [];
  if (playerIds.length) {
    const pr = await fetch(
      `${SUPABASE_URL}/rest/v1/players?select=id,name&id=in.(${playerIds.join(',')})`,
      { headers },
    );
    if (pr.ok) {
      const list = await pr.json();
      const byId = new Map(list.map((p) => [p.id, p.name]));
      players = picks.map((p) => byId.get(p.player_id)).filter(Boolean);
    }
  }

  let formationName = '';
  if (row.formation_id) {
    const fr = await fetch(
      `${SUPABASE_URL}/rest/v1/formations?select=name&id=eq.${encodeURIComponent(row.formation_id)}&limit=1`,
      { headers },
    );
    if (fr.ok) {
      const frows = await fr.json();
      formationName = (frows && frows[0] && frows[0].name) || '';
    }
  }

  const sim = row.simulation_result || {};
  const wins = row.final_wins || 0;
  const draws = row.final_draws || 0;

  return {
    perfect: !!row.achieved_30_0_0,
    wins,
    draws,
    losses: row.final_losses || 0,
    position: row.final_position || 16,
    points: wins * 3 + draws,
    tss: Number(sim.tss) || 0,
    topScorer: sim.topScorer || '',
    formation: formationName,
    players,
  };
}

// ─── Utilitaire ───────────────────────────────────────────
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
