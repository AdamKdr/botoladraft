// leaderboard.js — écran Classement : saisons parfaites, meilleures
// saisons, XI les plus forts. Lit game_sessions via PostgREST
// (jointure profiles pour les pseudos), dégrade proprement si la
// migration 002 n'est pas encore appliquée.

import { showScreen } from './ui.js';
import { showToast }  from './toast.js';
import {
  fetchPerfectSeasons,
  fetchBestSeasons,
  fetchTopTSS,
} from './database.js';
import { getUser } from './auth.js';

// ─── i18n ─────────────────────────────────────────────────
const STR = {
  fr: {
    title: 'Classement',
    tab_perfect: 'Saisons parfaites',
    tab_best: 'Meilleures saisons',
    tab_tss: 'XI les plus forts',
    period_all: 'Depuis le début',
    period_week: 'Cette semaine',
    empty_week: 'Personne n’a joué cette semaine — ouvre le bal !',
    col_player: 'Joueur',
    col_result: 'Saison',
    col_tss: 'TSS',
    col_when: 'Date',
    anonymous: 'Anonyme',
    empty_perfect: 'Aucune saison 30-0-0 pour l\'instant. Sois le premier !',
    empty: 'Pas encore de saisons ici — lance une partie !',
    unavailable: 'Classement indisponible pour le moment.',
    loading: 'Chargement…',
    back: '← Accueil',
    perfect_summary: '{n} saison(s) parfaite(s) · {p} joueur(s)',
    pts: 'pts',
    you: 'Toi',
    carry_title: 'Joueurs gardés d’une saison précédente (dynastie)',
  },
  en: {
    title: 'Leaderboard',
    tab_perfect: 'Perfect seasons',
    tab_best: 'Best seasons',
    tab_tss: 'Strongest XIs',
    period_all: 'All time',
    period_week: 'This week',
    empty_week: 'No one has played this week — be the first!',
    col_player: 'Player',
    col_result: 'Season',
    col_tss: 'TSS',
    col_when: 'Date',
    anonymous: 'Anonymous',
    empty_perfect: 'No perfect 30-0-0 season yet. Be the first!',
    empty: 'No seasons here yet — start a run!',
    unavailable: 'Leaderboard unavailable right now.',
    loading: 'Loading…',
    back: '← Home',
    perfect_summary: '{n} perfect season(s) · {p} player(s)',
    pts: 'pts',
    you: 'You',
    carry_title: 'Players kept from a previous season (dynasty)',
  },
  ar: {
    title: 'التصنيف',
    tab_perfect: 'المواسم الكاملة',
    tab_best: 'أفضل المواسم',
    tab_tss: 'أقوى التشكيلات',
    period_all: 'منذ البداية',
    period_week: 'هذا الأسبوع',
    empty_week: 'لم يلعب أحد هذا الأسبوع — كن الأول!',
    col_player: 'اللاعب',
    col_result: 'الموسم',
    col_tss: 'القوة',
    col_when: 'التاريخ',
    anonymous: 'مجهول',
    empty_perfect: 'لا يوجد موسم 30-0-0 كامل بعد. كن الأول!',
    empty: 'لا مواسم هنا بعد — ابدأ لعبة!',
    unavailable: 'التصنيف غير متاح حالياً.',
    loading: 'جارٍ التحميل…',
    back: '← الرئيسية',
    perfect_summary: '{n} موسم كامل · {p} لاعبين',
    pts: 'نقطة',
    you: 'أنت',
    carry_title: 'لاعبون محفوظون من موسم سابق (سلالة)',
  },
};

function currentLang() {
  try {
    const l = localStorage.getItem('30-0-0.lang');
    if (l === 'en' || l === 'ar' || l === 'fr') return l;
  } catch { /* mode privé */ }
  return 'fr';
}
function t(key) {
  const d = STR[currentLang()];
  return (d && d[key]) || STR.fr[key] || key;
}

function isRTL() { return currentLang() === 'ar'; }

function fmtDate(iso) {
  try {
    return new Intl.DateTimeFormat(currentLang() === 'ar' ? 'ar-MA' : currentLang(),
      { day: 'numeric', month: 'short' }).format(new Date(iso));
  } catch { return (iso || '').slice(0, 10); }
}

// ─── État ─────────────────────────────────────────────────
let activeTab = 'perfect';
// 'all' = depuis le début, 'week' = semaine en cours. Le classement
// hebdomadaire existe pour qu'un nouveau joueur puisse réellement
// gagner : sur un classement cumulé, il arrive 7ᵉ et repart.
let activePeriod = 'all';
let lastRows  = null;

// Lundi 00:00, heure du Maroc (UTC+1 toute l'année depuis 2018).
// On décale l'horodatage d'une heure pour lire les composants de date
// « locaux » en UTC, puis on retranslate en epoch réel.
function weekStartISO() {
  const now = new Date();
  const shifted = new Date(now.getTime() + 3600e3);
  const dow = (shifted.getUTCDay() + 6) % 7; // 0 = lundi
  shifted.setUTCHours(0, 0, 0, 0);
  shifted.setUTCDate(shifted.getUTCDate() - dow);
  return new Date(shifted.getTime() - 3600e3).toISOString();
}

function currentSince() {
  return activePeriod === 'week' ? weekStartISO() : null;
}

const FETCHERS = {
  perfect: fetchPerfectSeasons,
  best:    fetchBestSeasons,
  tss:     fetchTopTSS,
};

// ─── Rendu ────────────────────────────────────────────────
function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

function playerName(row) {
  const name = row.profiles && row.profiles.username;
  return name || t('anonymous');
}

function renderRows(rows) {
  const box = document.getElementById('lb-rows');
  const summary = document.getElementById('lb-summary');
  box.replaceChildren();
  box.setAttribute('dir', isRTL() ? 'rtl' : 'ltr');
  box.classList.toggle('lb-rows-best', activeTab === 'best');

  // Ligne de résumé (onglet parfait uniquement)
  if (activeTab === 'perfect' && summary) {
    if (rows.length) {
      const players = new Set(rows.filter(r => r.profiles).map(r => r.profiles.username)).size;
      summary.textContent = t('perfect_summary')
        .replace('{n}', String(rows.length))
        .replace('{p}', String(players));
      summary.classList.remove('hidden');
    } else {
      summary.classList.add('hidden');
    }
  } else if (summary) {
    summary.classList.add('hidden');
  }

  if (!rows.length) {
    let msg = t('empty');
    if (activePeriod === 'week') msg = t('empty_week');
    else if (activeTab === 'perfect') msg = t('empty_perfect');
    box.appendChild(el('p', 'lb-empty', msg));
    return;
  }

  const me = getUser();
  rows.forEach((row, i) => {
    const line = el('div', 'lb-row');
    if (me && row.user_id === me.id) line.classList.add('lb-me');

    const rank = el('span', 'lb-rank', String(i + 1));
    const name = el('span', 'lb-name');
    const nameText = el('span', 'lb-name-text', playerName(row));
    if (me && row.user_id === me.id) nameText.textContent += ` · ${t('you')}`;
    name.appendChild(nameText);

    // Badge dynastie (🛡+N) : saison jouée avec des joueurs gardés.
    // carry_count vaut 0 pour les saisons « from scratch ». Le badge
    // vit DANS la cellule du pseudo pour ne pas décaler la grille.
    const cc = Number(row.carry_count) || 0;
    if (cc > 0 && cc <= 3) {
      const carry = el('span', 'lb-carry', `🛡+${cc}`);
      carry.title = t('carry_title');
      name.appendChild(carry);
    }

    const cells = [rank, name];

    if (activeTab === 'tss' || activeTab === 'perfect') {
      cells.push(
        el('span', 'lb-tss', row.tss != null ? Number(row.tss).toFixed(1) : '—'),
        el('span', 'lb-when', fmtDate(row.created_at)),
      );
    } else {
      // Onglet « meilleures saisons » : W-D-L + points
      cells.push(
        el('span', 'lb-result',
          `${row.final_wins}-${row.final_draws}-${row.final_losses} · ${row.points != null ? row.points : '—'} ${t('pts')}`),
        el('span', 'lb-tss', row.tss != null ? Number(row.tss).toFixed(1) : '—'),
        el('span', 'lb-when', fmtDate(row.created_at)),
      );
    }
    line.append(...cells);
    box.appendChild(line);
  });
}

function renderError() {
  const box = document.getElementById('lb-rows');
  const summary = document.getElementById('lb-summary');
  if (summary) summary.classList.add('hidden');
  box.replaceChildren();
  box.appendChild(el('p', 'lb-empty lb-error', t('unavailable')));
}

function renderLoading() {
  const box = document.getElementById('lb-rows');
  box.replaceChildren();
  box.appendChild(el('p', 'lb-empty', t('loading')));
}

// ─── Chargement ───────────────────────────────────────────
async function loadTab(tab, period = activePeriod) {
  activeTab = tab;
  activePeriod = period;
  renderTabs();
  renderPeriod();
  renderLoading();
  try {
    const rows = await FETCHERS[tab](currentSince());
    lastRows = rows;
    renderRows(rows);
  } catch (e) {
    console.warn('Leaderboard load failed:', e.message);
    lastRows = null;
    renderError();
  }
}

function renderTabs() {
  document.querySelectorAll('#lb-tabs .lb-tab').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === activeTab);
    b.setAttribute('aria-pressed', String(b.dataset.tab === activeTab));
  });
}

function renderPeriod() {
  document.querySelectorAll('#lb-period .lb-period-btn').forEach(b => {
    const on = b.dataset.period === activePeriod;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });
}

// ─── Ouverture de l'écran ─────────────────────────────────
export function openLeaderboard() {
  showScreen('screen-leaderboard');
  applyLabels();
  // Recharge si premier affichage ou erreur précédente
  const box = document.getElementById('lb-rows');
  if (!lastRows || !box.children.length || box.querySelector('.lb-error')) {
    loadTab(activeTab);
  }
}

// Libellés trilingues (le HTML statique est en français par défaut)
function applyLabels() {
  const setTitle = (id, key) => {
    const n = document.getElementById(id);
    if (n) n.textContent = t(key);
  };
  setTitle('lb-title', 'title');
  setTitle('lb-tab-perfect', 'tab_perfect');
  setTitle('lb-tab-best', 'tab_best');
  setTitle('lb-tab-tss', 'tab_tss');
  setTitle('lb-period-all', 'period_all');
  setTitle('lb-period-week', 'period_week');
  setTitle('btn-lb-back', 'back');
}

// ─── Init ─────────────────────────────────────────────────
export function initLeaderboard() {
  const tabs = document.getElementById('lb-tabs');
  if (tabs) {
    tabs.addEventListener('click', (e) => {
      const b = e.target.closest('.lb-tab');
      if (b && b.dataset.tab !== activeTab) loadTab(b.dataset.tab);
    });
  }
  // Période : « Depuis le début » / « Cette semaine ». Change la
  // fenêtre temporelle sans toucher à l'onglet actif.
  const period = document.getElementById('lb-period');
  if (period) {
    period.addEventListener('click', (e) => {
      const b = e.target.closest('.lb-period-btn');
      if (b && b.dataset.period !== activePeriod) loadTab(activeTab, b.dataset.period);
    });
  }

  const back = document.getElementById('btn-lb-back');
  if (back) back.addEventListener('click', () => showScreen('screen-landing'));

  // Bouton « Voir le classement » de l'écran résultats
  document.addEventListener('30-0-0:open-leaderboard', openLeaderboard);

  // Lien d'ancrage : index.html#classement
  if (location.hash === '#classement') openLeaderboard();
}
