// share.js — saisons partageables.
//
// Deux formes d'URL sont reconnues :
//   /s/<uuid>   — la forme courte, celle qu'on partage. Servie par une
//                 Cloudflare Pages Function qui injecte les balises OG
//                 (voir functions/s/[id].js). Si la fonction n'est pas
//                 déployée, 404.html redirige vers la forme longue.
//   /?s=<uuid>  — la forme de repli : index.html est un fichier statique,
//                 donc ce lien fonctionne quoi qu'il arrive.
//
// game_sessions est lisible par tous (c'est ce qui alimente le
// classement), donc un visiteur sans compte peut ouvrir un lien.

import {
  fetchSharedSession,
  fetchPlayersByIds,
  fetchSeasonsByIds,
  fetchFormationById,
} from './database.js';
import { showResults, showScreen } from './ui.js';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ─── URL ──────────────────────────────────────────────────
// L'origine est celle de la page : correct en production comme sur
// les déploiements de prévisualisation *.pages.dev.
export function shareUrl(id) {
  return `${location.origin}/s/${id}`;
}

export function getSharedIdFromUrl() {
  const q = new URLSearchParams(location.search).get('s');
  if (q && UUID_RE.test(q)) return q.toLowerCase();

  const m = location.pathname.match(/\/s\/([0-9a-f-]{36})\/?$/i);
  if (m && UUID_RE.test(m[1])) return m[1].toLowerCase();

  return null;
}

// ─── Boot ─────────────────────────────────────────────────
// Appelé au démarrage. Retourne true si une saison partagée a été
// affichée (l'appelant doit alors renoncer à l'écran d'accueil).
export async function bootSharedSeason() {
  const id = getSharedIdFromUrl();
  if (!id) return false;
  return openSeason(id, { shared: true });
}

// Rouvre une saison DÉJÀ jouée depuis le tableau de bord du compte.
// Même rendu que le lien partagé (le joueur retrouve son XI, ses
// stats et son lien), mais :
//   • pas de bandeau « saison d'un autre joueur » — c'est la sienne ;
//   • `past: true` supprime la carte « enregistre ta saison » et la
//     carte dynastie, qui n'ont aucun sens sur une saison passée ;
//   • `save: false` (porté par renderShared) : la re-sauvegarder
//     la dupliquerait au classement.
export async function openSeasonById(id) {
  return openSeason(id, { shared: false, past: true });
}

async function openSeason(id, opts) {
  showScreen('screen-results');
  const container = document.getElementById('results-container');
  container.innerHTML = '<p class="shared-loading">⏳</p>';

  try {
    const row = await fetchSharedSession(id);
    if (!row) return renderNotFound(container);
    await renderShared(container, row, id, opts);
    return true;
  } catch (e) {
    console.warn('Season load failed:', e && e.message);
    return renderNotFound(container);
  }
}

async function renderShared(container, row, id, opts = {}) {
  const picks = Array.isArray(row.selected_xi) ? row.selected_xi : [];
  // Filtrage défensif : une ligne ancienne ou corrompue ne doit pas
  // produire une requête `in.()` invalide qui casserait toute la page.
  const playerIds = uniq(picks.map((p) => p.player_id).filter(isUuid));
  const seasonIds = uniq(picks.map((p) => p.season_id).filter(isUuid));

  const [players, seasons, formation] = await Promise.all([
    fetchPlayersByIds(playerIds).catch(() => []),
    fetchSeasonsByIds(seasonIds).catch(() => []),
    fetchFormationById(row.formation_id).catch(() => null),
  ]);

  const result = toResult(row, players, seasons, formation);

  // Titre du document : c'est ce que voient les onglets et les
  // applications qui relisent la page après ouverture du lien.
  document.title = titleFor(result);

  showResults(result, null, {
    save:     false, // surtout pas : cela dupliquerait la saison au classement
    shareUrl: shareUrl(id),
    shared:   !!opts.shared,
    past:     !!opts.past,
  });
}

// ─── Traduction session → objet « result » ────────────────
// showResults() attend la forme produite par simulation.js ; on la
// reconstruit ici pour réutiliser exactement le même rendu.
function toResult(row, players, seasons, formation) {
  const sim = row.simulation_result || {};
  const byId = new Map(players.map((p) => [p.id, p]));
  const seasonById = new Map(seasons.map((s) => [s.id, s]));

  const xi = (Array.isArray(row.selected_xi) ? row.selected_xi : []).map((pick) => {
    const player = byId.get(pick.player_id) || {
      id:             pick.player_id,
      name:           'Joueur introuvable',
      position:       pick.position,
      overall_rating: null,
    };
    const season = seasonById.get(pick.season_id);
    const team   = season && season.teams;
    return {
      player,
      position:  pick.position,
      season_id: pick.season_id,
      // « Raja 96/97 » : c'est la moitié de l'intérêt du lien partagé.
      team_name: team
        ? (team.short_name || team.name)
        : (season ? season.label : ''),
    };
  });

  const wins  = row.final_wins  || 0;
  const draws = row.final_draws || 0;

  return {
    achieved:     !!row.achieved_30_0_0,
    wins,
    draws,
    losses:       row.final_losses || 0,
    position:     row.final_position || 16,
    // La colonne `points` n'existe qu'après la migration 002 : on
    // recalcule toujours, le lien marche donc avant comme après.
    points:       wins * 3 + draws,
    tss:          Number(sim.tss) || 0,
    goalsFor:     Number(sim.goalsFor) || 0,
    goalsAgainst: Number(sim.goalsAgainst) || 0,
    // simulation_result ne stocke que des noms, pas les buts.
    topScorer:  { player: { name: sim.topScorer  || '—', position: '' }, goals: null },
    bestPlayer: { player: { name: sim.bestPlayer || '—', position: '' } },
    formation:  formation ? formation.name : 'XI',
    xi,
    createdAt:  row.created_at,
  };
}

function titleFor(result) {
  if (result.achieved) return '🏆 30-0-0 — Saison parfaite !';
  return `${result.wins}V-${result.draws}N-${result.losses}D · ${result.points} pts — 30-0-0`;
}

// ─── Lien cassé ───────────────────────────────────────────
const NF = {
  fr: { msg: 'Cette saison n\'existe plus, ou le lien est incomplet.', cta: 'Lancer ma saison' },
  en: { msg: 'This season no longer exists, or the link is broken.',    cta: 'Start my season' },
  ar: { msg: 'هذا الموسم لم يعد موجوداً، أو الرابط غير مكتمل.',          cta: 'ابدأ موسمي' },
};

function renderNotFound(container) {
  let l = 'fr';
  try {
    const s = localStorage.getItem('30-0-0.lang');
    if (s === 'en' || s === 'ar' || s === 'fr') l = s;
  } catch { /* mode privé */ }

  const copy = NF[l] || NF.fr;
  container.innerHTML = '';

  const box = document.createElement('div');
  box.className = 'shared-notfound';
  box.setAttribute('dir', l === 'ar' ? 'rtl' : 'ltr');

  const icon = document.createElement('p');
  icon.className = 'shared-nf-icon';
  icon.textContent = '⚽';

  const msg = document.createElement('p');
  msg.className = 'shared-nf-msg';
  msg.textContent = copy.msg;

  const cta = document.createElement('button');
  cta.type = 'button';
  cta.className = 'btn-primary';
  cta.textContent = copy.cta;
  cta.addEventListener('click', () => {
    document.getElementById('btn-restart').click();
  });

  box.appendChild(icon);
  box.appendChild(msg);
  box.appendChild(cta);
  container.appendChild(box);

  // Le bouton « Rejouer » devient l'appel à l'action principal.
  const restart = document.getElementById('btn-restart');
  if (restart) restart.textContent = copy.cta;

  return true;
}

// ─── Utilitaires ──────────────────────────────────────────
function isUuid(v) {
  return typeof v === 'string' && UUID_RE.test(v);
}
function uniq(list) {
  return [...new Set(list)];
}
