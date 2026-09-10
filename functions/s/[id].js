// Route : /s/<uuid> — saison partagée.
//
// Pourquoi une Function ? Le site est 100 % statique : un robot de
// WhatsApp ou de Facebook n'exécute pas JavaScript, il ne verrait
// donc que les balises OG génériques de index.html. Cette Function
// sert la même page, mais avec des balises OG propres à la saison.
//
// Sécurité : on n'utilise que la clé ANON (publique par design) et
// on n'interroge que game_sessions/players, lisibles par tous.
// Aucune donnée privée n'entre en jeu.
//
// Résilience : si quoi que ce soit échoue, on renvoie index.html
// tel quel. Le lien reste fonctionnel, il perd seulement sa carte
// de prévisualisation.

const SUPABASE_URL = 'https://cicgcszmfpanlbwcxfwo.supabase.co';
const ANON_FALLBACK =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNpY2djc3ptZnBhbmxid2N4ZndvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIxNTMwODIsImV4cCI6MjA5NzcyOTA4Mn0.G2P0R6tmbrRlBUxP0g2Ph-YvJis0R1jmK5tE6hUpFsA';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function onRequestGet(context) {
  const { request, env, params } = context;
  const id = String(params.id || '');

  // index.html tel qu'il est déployé : c'est notre réponse par défaut.
  const fallback = () => serveIndex(request, env);

  if (!UUID_RE.test(id)) return fallback();

  try {
    const season = await loadSeason(id, env);
    if (!season) return fallback();
    return serveIndex(request, env, season, id);
  } catch (e) {
    console.error('share function failed:', e && e.message);
    return fallback();
  }
}

// Certains robots d'aperçu (Slack, LinkedIn) sondent d'abord en HEAD.
// Sans ce handler, la Function répondrait 405/404 et le robot abandonnerait.
export function onRequestHead(context) {
  return onRequestGet(context);
}

// ─── Page ─────────────────────────────────────────────────
async function serveIndex(request, env, season, id) {
  const url = new URL('/index.html', request.url);
  let res;
  try {
    // env.ASSETS évite un aller-retour réseau vers l'origine.
    res = await env.ASSETS.fetch(new Request(url, { headers: request.headers }));
  } catch {
    res = await fetch(new Request(url, { headers: request.headers }));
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
      // Une même saison a une seule URL canonique : la forme courte.
      // La forme longue /?s=<id> reste utilisable mais non indexée.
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

  // Le club/ère (Raja 99/00, Wydad 97/98…) n'est PAS stocké sur
  // game_sessions, donc on ne peut pas l'afficher ici sans migration.
  // À la place, on sature l'aperçu avec ce qu'on a : score, position,
  // formation, TSS, XI, meilleur buteur.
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
    // Partagé = saison terminée d'un joueur : c'est du contenu fin,
    // mais c'est aussi la même app rendue N fois (duplicate sans valeur
    // propre). noindex évite l'indexation, follow garde les liens
    // sortants, canonical ramène tout à la home.
    `<meta name="robots" content="noindex, follow" />`,
    `<link rel="canonical" href="${esc(homeUrl)}" />`,
  ].join('\n  ');

  // On retire D'ABORD toutes les balises sociales existantes, puis on
  // insère le bloc complet avant </head>. L'ordre importe : insérer en
  // premier ferait supprimer nos propres balises par la passe suivante.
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
    'id,selected_xi,simulation_result,' +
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
      // On respecte l'ordre du XI, pas celui renvoyé par PostgREST.
      players = picks.map((p) => byId.get(p.player_id)).filter(Boolean);
    }
  }

  // Formation (ex. « 4-3-3 ») : utile pour la carte, et tolérant si la
  // table n'est pas lisible anon (on retombe alors sur un XI sans schéma).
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
  const position = row.final_position || 16;

  return {
    perfect: !!row.achieved_30_0_0,
    wins,
    draws,
    losses: row.final_losses || 0,
    position,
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
