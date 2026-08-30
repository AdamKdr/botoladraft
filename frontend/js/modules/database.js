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
      // Colonnes user_id/tss/points absentes → payload legacy
      try {
        const legacy = { ...payload };
        delete legacy.user_id;
        delete legacy.tss;
        delete legacy.points;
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

const LB_SELECT = 'final_wins,final_draws,final_losses,final_position,achieved_30_0_0,created_at,profiles(username)';

function lbUrl(order, extra = '') {
  return `game_sessions?select=${LB_SELECT},tss,points${extra}&order=${order}&limit=100`;
}

// Onglet « Saisons parfaites » : les 30-0-0, les plus dominatrices d'abord.
export function fetchPerfectSeasons() {
  return supabaseFetch(lbUrl('tss.desc.nullslast', '&achieved_30_0_0=eq.true'));
}

// Onglet « Meilleures saisons » : au classement par points.
export function fetchBestSeasons() {
  return supabaseFetch(lbUrl('points.desc.nullslast,tss.desc.nullslast'));
}

// Onglet « XI les plus forts » : par TSS.
export function fetchTopTSS() {
  return supabaseFetch(lbUrl('tss.desc.nullslast'));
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
