// database.js — Supabase client + data fetchers
// Replace SUPABASE_URL and SUPABASE_ANON_KEY with your project values.

import { SUPABASE_PROJECT_URL, SUPABASE_ANON_KEY } from './config.js';
import { getValidAccessToken } from './auth.js';

const SUPABASE_URL = SUPABASE_PROJECT_URL + '/rest/v1/';

// ─── Internal fetch wrapper ───────────────────────────────
// Auth-aware : quand un joueur est connecté, ses requêtes partent
// avec SON jeton (rôle « authenticated ») au lieu de la clé anon.
// C'est ce qui permet l'attribution des sessions (user_id = auth.uid()).
async function supabaseFetch(path, options = {}) {
  const accessToken = await getValidAccessToken();
  const headers = {
    'apikey':        SUPABASE_ANON_KEY,
    'Authorization': `Bearer ${accessToken || SUPABASE_ANON_KEY}`,
    'Content-Type':  'application/json',
    'Accept':        'application/json',
    ...options.headers,
  };
  const res = await fetch(`${SUPABASE_URL}${path}`, { ...options, headers });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Supabase ${res.status}: ${body}`);
  }
  return res.json();
}

// ─── Wheel entries ────────────────────────────────────────
// Returns array of wheel entries, each with nested season + team data
// Shape: [{ id, pool_weight, is_active, seasons: { id, label, year_start, year_end, achievements, teams: { name, short_name, primary_color } } }]
export async function fetchWheelEntries() {
  return supabaseFetch(
    'wheel_entries' +
    '?select=id,pool_weight,seasons(id,label,year_start,year_end,achievements,teams(id,name,short_name,primary_color))' +
    '&is_active=eq.true'
  );
}

// ─── Players by season ────────────────────────────────────
// Returns all players for a given season_id, sorted by rating desc
// Shape: [{ id, name, position, overall_rating, notes, season_id }]
export async function fetchPlayersBySeason(seasonId) {
  return supabaseFetch(
    `players?season_id=eq.${seasonId}&select=id,name,position,overall_rating,notes&order=overall_rating.desc`
  );
}

// ─── Formations ───────────────────────────────────────────
// Returns active formations with their slot maps
// Shape: [{ id, name, label, slots: { GK:1, CB:2, ... } }]
export async function fetchFormations() {
  return supabaseFetch('formations?select=id,name,label,slots&is_active=eq.true&order=name.asc');
}

// ─── Save session (best-effort) ───────────────────────────
// Envoie les colonnes « classement » (user_id, tss, points). Si la
// migration 002-auth-leaderboard.sql n'a pas encore été appliquée,
// PostgREST rejette les colonnes inconnues (PGRST204) : on retombe
// alors sur le payload historique pour ne jamais casser la sauvegarde.
//
// Retourne l'id UUID de la ligne créée (nécessaire pour fabriquer le
// lien partageable), ou null si la sauvegarde a échoué. On demande
// `return=representation` : PostgREST renvoie alors la ligne insérée.
// Vérifié côté production — l'INSERT anonyme relit bien sa ligne
// (la politique SELECT de game_sessions le permet).
export async function saveSession(payload, userId = null) {
  const full = {
    ...payload,
    ...(userId ? { user_id: userId } : {}),
  };
  const post = (body) => supabaseFetch('game_sessions', {
    method: 'POST',
    headers: { 'Prefer': 'return=representation' },
    body: JSON.stringify(body),
  });
  try {
    return pickId(await post(full));
  } catch (e) {
    if (/PGRST204|42703/.test(e.message)) {
      // Colonnes user_id/tss/points/carry_count absentes → payload legacy
      try {
        const legacy = { ...payload };
        delete legacy.user_id;
        delete legacy.tss;
        delete legacy.points;
        delete legacy.carry_count;
        return pickId(await post(legacy));
      } catch (e2) {
        console.warn('Session save failed (non-critical):', e2.message);
      }
    } else {
      console.warn('Session save failed (non-critical):', e.message);
    }
    return null;
  }
}

// L'INSERT renvoie un tableau d'une ligne ; on tolère aussi un objet nu.
function pickId(rows) {
  const row = Array.isArray(rows) ? rows[0] : rows;
  return row && row.id ? row.id : null;
}

// ─── Leaderboard queries ──────────────────────────────────
// Les requêtes fonctionnent même sans la migration : elles lisent
// des colonnes qui existent déjà (final_*, achieved_30_0_0, created_at).
// Les colonnes tss/points arrivent avec la migration ; tant qu'elle
// n'est pas appliquée, PostgREST renvoie PGRST204 → l'appelant affiche
// un état dégradé propre.

// NB : on ne peut pas embarquer `profiles(username)` dans le select.
// PostgREST ne résout une jointure que s'il existe une clé étrangère
// DIRECTE entre les deux tables ; or game_sessions.user_id référence
// auth.users(id), pas profiles.id (les deux pointent vers auth.users,
// mais PostgREST a besoin du lien direct). Sans lui : erreur PGRST200.
// On résout donc les pseudos en deux temps — voir attachUsernames().
//
// Règle produit : le classement est réservé aux comptes. On ne
// renvoie QUE les saisons attribuées (user_id non nul) — une saison
// anonyme n'y figure plus. carry_count (migration 004) alimente le
// badge « dynastie » : une saison jouée avec des joueurs gardés
// n'est pas comparable à un draft from scratch.
const LB_SELECT = 'user_id,final_wins,final_draws,final_losses,final_position,achieved_30_0_0,created_at,tss,points,carry_count';

// Avant 004, la colonne carry_count n'existe pas : on recharge sans
// le badge plutôt que de casser les trois onglets (même logique que
// le repli de saveSession).
const LB_SELECT_LEGACY = LB_SELECT.replace(',carry_count', '');

function lbUrl(order, extra = '', select = LB_SELECT) {
  return `game_sessions?select=${select}&user_id=not.is.null${extra}&order=${order}&limit=100`;
}

// PGRST204 / 42703 = colonne absente → second essai sans carry_count.
// ⚠️ `return await` est indispensable : sans await, la promesse est
// renvoyée AVANT d'être rejetée, le catch ne voit rien et le repli ne
// se déclenche jamais (bug réel, trouvé par le test e2e).
async function fetchLb(order, extra = '') {
  try {
    return await supabaseFetch(lbUrl(order, extra));
  } catch (e) {
    if (/PGRST204|42703/.test(e.message)) {
      return await supabaseFetch(lbUrl(order, extra, LB_SELECT_LEGACY));
    }
    throw e;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Résout les pseudos après coup et les attache sous la même forme
// (`row.profiles.username`) que l'ancienne jointure, pour ne pas
// toucher aux écrans. Dégrade proprement : si profiles est
// inaccessible (migration non appliquée, RLS…), on renvoie les lignes
// sans pseudo plutôt que de faire échouer tout le classement.
async function attachUsernames(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return rows;

  const ids = [...new Set(
    rows.map((r) => r.user_id).filter((id) => typeof id === 'string' && UUID_RE.test(id))
  )];
  if (ids.length === 0) return rows;

  let byId = new Map();
  try {
    const list = await supabaseFetch(
      `profiles?select=id,username&id=in.(${ids.join(',')})`
    );
    byId = new Map((Array.isArray(list) ? list : []).map((p) => [p.id, p.username]));
  } catch (e) {
    console.warn('Leaderboard: pseudos indisponibles :', e.message);
  }

  return rows.map((r) => ({
    ...r,
    profiles: byId.has(r.user_id) ? { username: byId.get(r.user_id) } : null,
  }));
}

// Onglet « Saisons parfaites » : les 30-0-0, les plus dominatrices d'abord.
export async function fetchPerfectSeasons() {
  return attachUsernames(
    await fetchLb('tss.desc.nullslast', '&achieved_30_0_0=eq.true')
  );
}

// Onglet « Meilleures saisons » : au classement par points.
export async function fetchBestSeasons() {
  return attachUsernames(
    await fetchLb('points.desc.nullslast,tss.desc.nullslast')
  );
}

// Onglet « XI les plus forts » : par TSS.
export async function fetchTopTSS() {
  return attachUsernames(await fetchLb('tss.desc.nullslast'));
}

// ─── Admin (tableau de bord) ───────────────────────────────
// Fonctions SQL définies par 003-admin.sql. Elles vérifient
// elles-mêmes le rôle admin côté serveur (SECURITY DEFINER), donc
// même si quelqu'un appelait l'URL à la main, il se ferait
// refuser.
//
// PGRST202 / 42883 = fonction absente : la migration n'est pas
// encore appliquée. L'appelant bascule alors sur un repli.
export const ADMIN_RPC_MISSING = /PGRST202|42883/;

export async function callRpc(name, params = {}) {
  return supabaseFetch(`rpc/${name}`, {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

// ─── Dynastie (migration 004-dynasty.sql) ────────────────
// Jusqu'à 3 joueurs gardés d'une saison à l'autre. La table et la
// fonction RPC n'existent que si 004 est appliqué : les appelants
// testent DYNASTY_MISSING sur l'erreur pour masquer la carte
// dynastie proprement (même logique de dégradation que pour 002/003).
export const DYNASTY_MISSING = /PGRST205|PGRST202|42883/;

// Les lignes de la dynastie du joueur connecté (RLS : les siennes
// seulement). Shape: [{ player_id, position, season_id, team_name }]
export async function fetchDynastyRows() {
  return supabaseFetch(
    'dynasty_players?select=player_id,position,season_id,team_name&order=created_at.asc'
  );
}

// Remplace la dynastie du compte par les picks donnés. Le serveur
// vérifie que chaque pick figure dans le selected_xi de la session —
// pas de triche possible côté client.
export async function saveDynasty(sessionId, picks) {
  return callRpc('save_dynasty', {
    p_session: sessionId,
    p_picks:   picks,
  });
}

// Repli : lit directement la table (déjà lisible par tous pour le
// classement) et laisse le client agréger. Volontairement limité
// aux colonnes d'avant la migration, avec repli sur un jeu de
// colonnes encore plus ancien si `user_id` n'existe pas.
export async function fetchSessionsForStats(limit = 1000) {
  const base = 'id,player_name,formation_id,final_wins,final_draws,final_losses,final_position,achieved_30_0_0,created_at';
  const url = (sel) =>
    `game_sessions?select=${sel}&order=created_at.desc&limit=${limit}`;
  try {
    return await supabaseFetch(url(`user_id,${base}`));
  } catch (e) {
    if (/PGRST204|42703/.test(e.message)) {
      return supabaseFetch(url(base));
    }
    throw e;
  }
}

// ─── Mes saisons (tableau de bord du compte) ─────────────
// Les saisons d'un compte, de la plus récente à la plus ancienne.
//
// `game_sessions` est lisible par tous (politique SELECT publique,
// c'est ce qui alimente le classement) : on filtre donc sur
// user_id = son propre id pour n'obtenir QUE son historique. Aucune
// migration supplémentaire n'est nécessaire.
//
// Même échelle de repli que partout ailleurs : carry_count vient de
// 004, tss/points de 002. Si `user_id` lui-même est absent (002 non
// appliqué), les trois essais échouent et on propage la dernière
// erreur — l'appelant affiche alors un état « indisponible » plutôt
// qu'un historique vide qui ressemblerait à « tu n'as jamais joué ».
const MY_SEASONS_SELECTS = [
  'id,formation_id,final_wins,final_draws,final_losses,final_position,achieved_30_0_0,created_at,tss,points,carry_count',
  'id,formation_id,final_wins,final_draws,final_losses,final_position,achieved_30_0_0,created_at,tss,points',
  'id,formation_id,final_wins,final_draws,final_losses,final_position,achieved_30_0_0,created_at',
];

export async function fetchMySessions(userId, limit = 50) {
  if (!userId) return [];
  const url = (sel) =>
    `game_sessions?select=${sel}&user_id=eq.${encodeURIComponent(userId)}` +
    `&order=created_at.desc&limit=${limit}`;

  let lastErr = null;
  for (const sel of MY_SEASONS_SELECTS) {
    try {
      // ⚠️ `return await` indispensable : sans await la promesse est
      // renvoyée avant son rejet, le catch ne voit rien et le repli
      // ne se déclenche jamais (bug déjà rencontré sur fetchLb).
      return await supabaseFetch(url(sel));
    } catch (e) {
      lastErr = e;
      // Colonne absente → on retente avec moins de colonnes. Toute
      // autre erreur (réseau, RLS) ne sera pas résolue en réessayant.
      if (!/PGRST204|42703/.test(e.message)) break;
    }
  }
  throw lastErr || new Error('fetchMySessions: échec inconnu');
}

// Disponibilité d'un pseudo (pré-vérification avant inscription).
export async function isUsernameAvailable(username) {
  const rows = await supabaseFetch(
    `profiles?select=id&username=eq.${encodeURIComponent(username)}`
  );
  return rows.length === 0;
}

// ─── Saison partageable ───────────────────────────────────
// Une saison est publique : game_sessions est lisible par tous
// (c'est ce qui alimente le classement), donc un visiteur non
// connecté peut ouvrir un lien /s/<id> sans compte.
//
// On ne lit QUE des colonnes d'avant la migration 002 — le lien
// doit fonctionner même si les migrations ne sont pas appliquées.

const SHARED_SELECT =
  'id,formation_id,selected_xi,simulation_result,' +
  'final_wins,final_draws,final_losses,final_position,achieved_30_0_0,created_at';

export async function fetchSharedSession(id) {
  const rows = await supabaseFetch(
    `game_sessions?select=${SHARED_SELECT}&id=eq.${encodeURIComponent(id)}&limit=1`
  );
  return rows.length ? rows[0] : null;
}

// Les 11 joueurs d'un XI, en une seule requête.
export async function fetchPlayersByIds(ids) {
  if (!ids.length) return [];
  return supabaseFetch(
    `players?select=id,name,overall_rating,position&id=in.(${ids.join(',')})`
  );
}

// Club + libellé de saison, pour afficher « Raja 96/97 » sous chaque
// joueur du XI partagé — c'est la moitié de l'intérêt du lien.
export async function fetchSeasonsByIds(ids) {
  if (!ids.length) return [];
  return supabaseFetch(
    `seasons?select=id,label,year_start,teams(name,short_name)&id=in.(${ids.join(',')})`
  );
}

export async function fetchFormationById(id) {
  if (!id) return null;
  const rows = await supabaseFetch(
    `formations?select=id,name,label,slots&id=eq.${encodeURIComponent(id)}&limit=1`
  );
  return rows.length ? rows[0] : null;
}
