// admin.js — tableau de bord d'administration (admin.html).
//
// Trois états possibles :
//   1. anonyme            → formulaire de connexion
//   2. connecté non-admin → « accès refusé »
//   3. admin              → tableau de bord
//
// Les données viennent de la RPC `admin_overview()` (003-admin.sql),
// qui vérifie elle-même le rôle côté serveur. Si la migration n'a
// pas encore été appliquée, on rebascule sur un calcul local à
// partir de la lecture publique de `game_sessions` — le tableau de
// bord reste utilisable, avec une bandeau « mode dégradé ».

import { login, logout, getUser, isLogged, isAdmin, onChange } from './auth.js';
import {
  callRpc,
  fetchSessionsForStats,
  ADMIN_RPC_MISSING,
} from './database.js';

// ─── Langue ────────────────────────────────────────────────
// Le tableau de bord est un outil interne : FR / EN suffisent.
// (pages.js gère le basculement du DOM statique ; ici on ne
// traduit que le texte produit par JS.)
let LANG = 'fr';

// Défaut : français, pas la langue du navigateur — cohérent avec le reste du
// site (voir main.js#detectLang). Le choix mémorisé reste prioritaire.
function detectLang() {
  try {
    const l = localStorage.getItem('30-0-0.lang');
    if (l === 'en') return 'en';
    if (l === 'fr' || l === 'ar') return 'fr';
  } catch { /* mode privé */ }
  return 'fr';
}

const t = (fr, en) => (LANG === 'en' ? en : fr);

// ─── Utilitaires DOM ───────────────────────────────────────
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function $(id) { return document.getElementById(id); }

function show(id, visible) {
  const node = $(id);
  if (node) node.classList.toggle('hidden', !visible);
}

function num(v, digits = 0) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  const n = Number(v);
  if (digits === 0) return String(Math.round(n));
  return n.toFixed(digits);
}

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ─── État ──────────────────────────────────────────────────
let overview = null;   // réponse de la RPC
let degraded = false;  // repli local actif
let loading = false;

// ─── Chargement ────────────────────────────────────────────
async function loadOverview() {
  if (loading) return;
  loading = true;
  show('admin-loading', true);
  show('admin-error', false);

  try {
    try {
      overview = await callRpc('admin_overview', {});
      degraded = false;
    } catch (e) {
      if (!ADMIN_RPC_MISSING.test(e.message)) throw e;
      // Migration 003 non appliquée → agrégation locale.
      overview = await computeLocally();
      degraded = true;
    }
    render();
  } catch (e) {
    console.error('[admin]', e);
    const msg = /42501|Accès refusé|not authorized/i.test(e.message)
      ? t('Accès refusé par le serveur.', 'Server refused access.')
      : e.message;
    $('admin-error-text').textContent = msg;
    show('admin-error', true);
  } finally {
    loading = false;
    show('admin-loading', false);
    show('admin-refresh', true);
  }
}

// Agrégation de secours, à partir de la lecture publique de la
// table. Volontairement moins riche que la RPC (pas de TSS, qui
// vit dans simulation_result, ni de répartition par formation).
async function computeLocally() {
  const rows = await fetchSessionsForStats();
  const list = Array.isArray(rows) ? rows : [];

  const points = (r) =>
    r.points !== undefined && r.points !== null
      ? Number(r.points)
      : 3 * (r.final_wins || 0) + (r.final_draws || 0);

  const total = list.length;
  const now = Date.now();
  const day = 86400000;
  const since = (ms) => list.filter((r) => now - new Date(r.created_at).getTime() <= ms).length;

  const sum = (key) => list.reduce((a, r) => a + (Number(r[key]) || 0), 0);
  const avg = (key, digits) => (total ? Number((sum(key) / total).toFixed(digits)) : null);

  // Les points sont recalculés depuis V-N-D : la colonne `points`
  // n'existe qu'après la migration 002, alors que les colonnes de
  // résultats existent depuis l'origine. (Un avg('points') renverrait
  // 0 et non null, ce qui masquerait le problème.)
  const allPoints = list.map(points);

  // Borne haute explicite (91) : une saison parfaite fait 90 points et
  // doit entrer dans la dernière tranche — un « lo + 10 » l'exclurait.
  const buckets = [
    [0, '0-9', 10], [10, '10-19', 20], [20, '20-29', 30],
    [30, '30-39', 40], [40, '40-49', 50], [50, '50-59', 60],
    [60, '60-69', 70], [70, '70-79', 80], [80, '80-90', 91],
  ];

  // Activité des 14 derniers jours
  const daily = [];
  for (let i = 13; i >= 0; i -= 1) {
    const d = new Date(now - i * day);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    daily.push({
      day: key,
      count: list.filter((r) => String(r.created_at).slice(0, 10) === key).length,
    });
  }

  const sorted = [...list].sort((a, b) => points(b) - points(a));

  return {
    generated_at: new Date().toISOString(),
    totals: {
      seasons: total,
      seasons_today: since(day),
      seasons_7d: since(7 * day),
      perfect: list.filter((r) => r.achieved_30_0_0).length,
      attributed: list.filter((r) => r.user_id).length,
      anonymous: list.filter((r) => !r.user_id).length,
      players: null,          // nécessite `profiles`
      distinct_names: new Set(list.map((r) => r.player_name).filter(Boolean)).size,
    },
    averages: {
      points: total ? Number((allPoints.reduce((a, b) => a + b, 0) / total).toFixed(1)) : null,
      tss: null,
      wins: avg('final_wins', 2),
      draws: avg('final_draws', 2),
      losses: avg('final_losses', 2),
    },
    best: {
      points: total ? Math.max(...allPoints) : null,
      tss: null,
      wins: total ? Math.max(...list.map((r) => r.final_wins || 0)) : null,
    },
    outcomes: {
      wins: sum('final_wins'),
      draws: sum('final_draws'),
      losses: sum('final_losses'),
    },
    formations: [],
    points_buckets: buckets.map(([lo, label, hi]) => ({
      bucket: label,
      count: list.filter((r) => points(r) >= lo && points(r) < hi).length,
    })),
    daily,
    top: sorted.slice(0, 10).map((r) => ({
      name: r.player_name || t('Anonyme', 'Anonymous'),
      points: points(r),
      tss: null,
      final_wins: r.final_wins,
      final_draws: r.final_draws,
      final_losses: r.final_losses,
      achieved_30_0_0: r.achieved_30_0_0,
      created_at: r.created_at,
    })),
    recent: [...list]
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .slice(0, 25)
      .map((r) => ({
        id: r.id,
        name: r.player_name || t('Anonyme', 'Anonymous'),
        points: points(r),
        tss: null,
        final_wins: r.final_wins,
        final_draws: r.final_draws,
        final_losses: r.final_losses,
        final_position: r.final_position,
        achieved_30_0_0: r.achieved_30_0_0,
        created_at: r.created_at,
        formation: '—',
        registered: !!r.user_id,
      })),
  };
}

// ─── Rendu : cartes ────────────────────────────────────────
function card(value, label) {
  const wrap = el('div', 'admin-card');
  wrap.appendChild(el('div', 'admin-card-value', value));
  wrap.appendChild(el('div', 'admin-card-label', label));
  return wrap;
}

function renderCards() {
  const host = $('admin-cards');
  host.replaceChildren();
  const to = overview.totals || {};
  const av = overview.averages || {};
  const best = overview.best || {};

  host.appendChild(card(num(to.seasons), t('Saisons jouées', 'Seasons played')));
  host.appendChild(card(num(to.seasons_7d), t('7 derniers jours', 'Last 7 days')));
  host.appendChild(card(num(to.seasons_today), t("Aujourd'hui", 'Today')));
  host.appendChild(card(num(to.perfect), t('Saisons 30-0-0', 'Perfect 30-0-0')));
  host.appendChild(card(num(to.players), t('Comptes créés', 'Accounts')));
  host.appendChild(card(num(to.distinct_names), t('Noms distincts', 'Distinct names')));
  host.appendChild(card(num(av.points, 1), t('Points moyens', 'Average points')));
  host.appendChild(card(num(av.tss, 2), t('TSS moyen', 'Average TSS')));
  host.appendChild(card(num(best.points), t('Record de points', 'Points record')));
  host.appendChild(card(num(best.tss, 2), t('TSS record', 'Best TSS')));
}

// ─── Rendu : barres ────────────────────────────────────────
function renderBars(hostId, items, { color = 'var(--green-light)' } = {}) {
  const host = $(hostId);
  if (!host) return;
  host.replaceChildren();

  const max = Math.max(1, ...items.map((i) => Number(i.count) || 0));

  for (const item of items) {
    const count = Number(item.count) || 0;
    const row = el('div', 'admin-bar-row');

    row.appendChild(el('div', 'admin-bar-label', item.label ?? item.bucket ?? item.day ?? ''));

    const track = el('div', 'admin-bar-track');
    const fill = el('div', 'admin-bar-fill');
    fill.style.width = `${(count / max) * 100}%`;
    fill.style.background = color;
    track.appendChild(fill);
    row.appendChild(track);

    row.appendChild(el('div', 'admin-bar-value', num(count)));
    host.appendChild(row);
  }
}

function renderOutcomes() {
  const o = overview.outcomes || {};
  const total = (Number(o.wins) || 0) + (Number(o.draws) || 0) + (Number(o.losses) || 0);
  renderBars('admin-outcomes', [
    { label: t('Victoires', 'Wins'), count: o.wins },
    { label: t('Nuls', 'Draws'), count: o.draws },
    { label: t('Défaites', 'Losses'), count: o.losses },
  ]);
  const host = $('admin-outcomes');
  // Couleurs distinctes par résultat
  const colors = ['var(--green-light)', 'var(--text-muted)', 'var(--red)'];
  [...host.querySelectorAll('.admin-bar-fill')].forEach((f, i) => {
    f.style.background = colors[i] || 'var(--green-light)';
  });
  const share = $('admin-outcomes-total');
  if (share) {
    share.textContent = total
      ? `${num(o.wins)} · ${num(o.draws)} · ${num(o.losses)}  —  ${t('total', 'total')} ${num(total)}`
      : '';
  }
}

// ─── Rendu : tables ────────────────────────────────────────
function renderTop() {
  const host = $('admin-top-body');
  host.replaceChildren();
  const rows = overview.top || [];

  if (!rows.length) {
    const tr = el('tr');
    const td = el('td', 'admin-empty', t('Aucune saison enregistrée.', 'No season recorded yet.'));
    td.colSpan = 6;
    tr.appendChild(td);
    host.appendChild(tr);
    return;
  }

  rows.forEach((r, i) => {
    const tr = el('tr');
    tr.appendChild(el('td', `admin-rank${i < 3 ? ' admin-rank-medal' : ''}`, `#${i + 1}`));
    tr.appendChild(el('td', 'admin-name', r.name || t('Anonyme', 'Anonymous')));
    tr.appendChild(el('td', null, `${num(r.final_wins)}-${num(r.final_draws)}-${num(r.final_losses)}`));
    tr.appendChild(el('td', 'admin-strong', num(r.points)));
    tr.appendChild(el('td', null, num(r.tss, 2)));
    const badge = el('td');
    if (r.achieved_30_0_0) badge.appendChild(el('span', 'admin-badge', '30-0-0'));
    tr.appendChild(badge);
    host.appendChild(tr);
  });
}

function renderRecent() {
  const host = $('admin-recent-body');
  host.replaceChildren();
  const rows = overview.recent || [];

  if (!rows.length) {
    const tr = el('tr');
    const td = el('td', 'admin-empty', t('Aucune saison enregistrée.', 'No season recorded yet.'));
    td.colSpan = 7;
    tr.appendChild(td);
    host.appendChild(tr);
    return;
  }

  for (const r of rows) {
    const tr = el('tr');
    tr.dataset.id = r.id;

    tr.appendChild(el('td', 'admin-date', fmtDate(r.created_at)));

    const nameTd = el('td', 'admin-name');
    nameTd.appendChild(document.createTextNode(r.name || t('Anonyme', 'Anonymous')));
    if (r.registered) {
      nameTd.appendChild(el('span', 'admin-tag', t('compte', 'account')));
    }
    tr.appendChild(nameTd);

    tr.appendChild(el('td', null, r.formation || '—'));
    tr.appendChild(el('td', null, `${num(r.final_wins)}-${num(r.final_draws)}-${num(r.final_losses)}`));
    tr.appendChild(el('td', 'admin-strong', num(r.points)));
    tr.appendChild(el('td', null, num(r.tss, 2)));

    const actions = el('td', 'admin-actions');
    const btn = el('button', 'admin-delete');
    btn.type = 'button';
    btn.textContent = t('Supprimer', 'Delete');
    btn.dataset.id = r.id;
    btn.addEventListener('click', () => onDeleteClick(btn));
    actions.appendChild(btn);
    tr.appendChild(actions);

    host.appendChild(tr);
  }
}

// ─── Suppression (confirmation en deux temps) ───────────────
let armedButton = null;
let armTimer = null;

function disarm() {
  if (armTimer) { clearTimeout(armTimer); armTimer = null; }
  if (armedButton && armedButton.isConnected) {
    armedButton.textContent = t('Supprimer', 'Delete');
    armedButton.classList.remove('armed');
  }
  armedButton = null;
}

function onDeleteClick(btn) {
  if (armedButton === btn) {
    disarm();
    removeSeason(btn.dataset.id);
    return;
  }
  disarm();
  armedButton = btn;
  btn.classList.add('armed');
  btn.textContent = t('Confirmer ?', 'Confirm?');
  armTimer = setTimeout(disarm, 4000);
}

async function removeSeason(id) {
  if (!id) return;
  try {
    await callRpc('admin_delete_season', { p_id: id });
    await loadOverview();
  } catch (e) {
    console.error('[admin] delete', e);
    $('admin-error-text').textContent = ADMIN_RPC_MISSING.test(e.message)
      ? t('La migration 003 est requise pour la modération.', 'Migration 003 is required for moderation.')
      : e.message;
    show('admin-error', true);
  }
}

// ─── Rendu principal ───────────────────────────────────────
function render() {
  if (!overview) return;

  renderCards();
  renderOutcomes();
  renderBars('admin-buckets', overview.points_buckets || []);
  renderBars('admin-daily', overview.daily || []);
  renderBars('admin-formations', overview.formations || []);
  renderTop();
  renderRecent();

  // Le repli local ne connaît ni les formations ni le TSS.
  show('admin-block-formations', (overview.formations || []).length > 0);

  const banner = $('admin-migration-banner');
  banner.classList.toggle('hidden', !degraded);

  const stamp = $('admin-updated');
  if (stamp) {
    stamp.textContent = `${t('Mis à jour', 'Updated')} ${fmtDate(overview.generated_at)}`;
  }
}

// ─── état d'accès ─────────────────────────────────────────
function renderAccess() {
  const admin = isLogged() && isAdmin();
  show('admin-gate', !isLogged());
  show('admin-denied', isLogged() && !admin);
  show('admin-panel', admin);

  const who = $('admin-who');
  if (who) {
    const u = getUser();
    who.textContent = u ? u.email || '' : '';
  }

  if (admin && !overview) loadOverview();
  if (admin) show('admin-refresh', true);
}

// ─── Connexion ────────────────────────────────────────────
function initLoginForm() {
  const form = $('admin-login-form');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('admin-email').value.trim();
    const password = $('admin-password').value;
    const err = $('admin-login-error');
    err.textContent = '';

    if (!email || !password) {
      err.textContent = t('Renseignez l’adresse e-mail et le mot de passe.', 'Enter both email and password.');
      return;
    }

    const btn = $('admin-login-submit');
    btn.disabled = true;
    btn.textContent = t('Connexion…', 'Signing in…');
    try {
      await login(email, password);
      overview = null; // force un rechargement pour le nouvel utilisateur
      renderAccess();
    } catch (e2) {
      err.textContent =
        e2 && /invalid_credentials|Invalid login/i.test(e2.message || '')
          ? t('Identifiants incorrects.', 'Incorrect credentials.')
          : (e2 && e2.message) || t('Connexion impossible.', 'Unable to sign in.');
    } finally {
      btn.disabled = false;
      btn.textContent = t('Se connecter', 'Sign in');
    }
  });

  // Deux boutons portent cette classe : un sur l'écran « accès refusé »,
  // un dans la barre d'outils du tableau de bord.
  document.querySelectorAll('.admin-logout').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await logout();
      overview = null;
      renderAccess();
    });
  });
}

// ─── Rafraîchissement ─────────────────────────────────────
function initRefresh() {
  const btn = $('admin-refresh');
  if (btn) btn.addEventListener('click', () => { disarm(); loadOverview(); });
}

// ─── Bascule de langue ────────────────────────────────────
function initLangSwitch() {
  const switcher = document.querySelector('.doc-lang');
  if (!switcher) return;
  switcher.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-lang]');
    if (!btn) return;
    const raw = btn.getAttribute('data-lang');
    LANG = raw === 'en' ? 'en' : 'fr';
    if (overview) render();
  });
}

// ─── Init ─────────────────────────────────────────────────
export function initAdmin() {
  LANG = detectLang();
  initLoginForm();
  initRefresh();
  initLangSwitch();
  onChange(() => { overview = null; renderAccess(); });
  renderAccess();
}

// Démarrage automatique : cette page n'a pas d'autre point d'entrée.
if (document.getElementById('admin-panel')) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAdmin);
  } else {
    initAdmin();
  }
}
