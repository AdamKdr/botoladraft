import { initFormationScreen } from './modules/formation.js';
import { initWheelScreen, normName } from './modules/wheel.js';
import { initXIScreen }        from './modules/squad.js';
import { runSimulation, computeTSS } from './modules/simulation.js';
import { showResults, showScreen }   from './modules/ui.js';
import { initAuthUI }                  from './modules/auth-ui.js';
import { initLeaderboard, openLeaderboard } from './modules/leaderboard.js';
import { initDynastyBanner }           from './modules/dynasty.js';
import { bootSharedSeason, getSharedIdFromUrl, openSeasonById } from './modules/share.js';

// ─── Global game state ───────────────────────────────
export const state = {
  formation:     null,   // { id, name, slots: { GK:1, CB:2, ... } }
  xi:            [],     // [{ player, position, season_id, team_name }]
  usedPlayerIds: new Set(),
  usedPlayerNames: new Set(),  // verrou global par PERSONNE (multi-saisons)
  expert:        false,  // notes cachées pendant le draft
  simulationResult: null,
  // Dynastie (migration 004) : joueurs gardés de la saison précédente,
  // pré-placés dans le XI au démarrage du draft. [] = draft from scratch.
  carried:       [],     // [{ player, position, season_id, team_name }]
};

// ─── Onboarding modal (FR · EN · AR) ─────────────────
const ONBOARD_KEY  = '30-0-0.onboarded';
const LANG_KEY     = '30-0-0.lang';
const MODE_KEY     = '30-0-0.mode';
const SUPPORTED_LANGS = ['fr', 'en', 'ar'];

const rulesModal = document.getElementById('rules-modal');
const closeBtn   = document.getElementById('btn-rules-close');

function openRules() {
  rulesModal.classList.add('show');
}
function closeRules() {
  rulesModal.classList.remove('show');
  try { localStorage.setItem(ONBOARD_KEY, '1'); } catch { /* mode privé */ }
}

// Langue : mémorisée, sinon détection navigateur (ar → ar, fr → fr, reste → en)
function detectLang() {
  let stored = null;
  try { stored = localStorage.getItem(LANG_KEY); } catch { /* mode privé */ }
  if (stored && SUPPORTED_LANGS.includes(stored)) return stored;
  const nav = (navigator.language || 'fr').slice(0, 2).toLowerCase();
  return SUPPORTED_LANGS.includes(nav) ? nav : 'fr';
}

function setLang(lang) {
  if (!SUPPORTED_LANGS.includes(lang)) lang = 'fr';
  document.querySelectorAll('#rules-lang-switch .lang-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.lang === lang));
  document.querySelectorAll('#rules-modal .rules-lang').forEach(s =>
    s.classList.toggle('hidden', s.dataset.lang !== lang));
  // Bloc éditorial de la page d'accueil (sous le jeu). On ne touche pas à
  // documentElement.dir : l'interface du jeu reste en français, seul le bloc
  // éditorial bascule, et le RTL est porté par le conteneur (dir="rtl").
  document.querySelectorAll('#seo-lang-switch .lang-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.lang === lang));
  document.querySelectorAll('.seo-lang').forEach(s =>
    s.classList.toggle('hidden', s.dataset.lang !== lang));
  if (closeBtn) closeBtn.textContent = closeBtn.dataset['label' + lang[0].toUpperCase() + lang.slice(1)] || closeBtn.dataset.labelFr;
  try { localStorage.setItem(LANG_KEY, lang); } catch { /* mode privé */ }
}

document.getElementById('rules-lang-switch').addEventListener('click', (e) => {
  const btn = e.target.closest('.lang-btn');
  if (btn) setLang(btn.dataset.lang);
});

const seoLangSwitch = document.getElementById('seo-lang-switch');
if (seoLangSwitch) {
  seoLangSwitch.addEventListener('click', (e) => {
    const btn = e.target.closest('.lang-btn');
    if (btn) setLang(btn.dataset.lang);
  });
}

closeBtn.addEventListener('click', closeRules);
document.getElementById('btn-rules-close-x').addEventListener('click', closeRules);
// Clic sur le fond = fermer
rulesModal.addEventListener('click', (e) => { if (e.target === rulesModal) closeRules(); });
// Échap = fermer
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && rulesModal.classList.contains('show')) closeRules();
});
document.getElementById('btn-howto').addEventListener('click', openRules);

// ─── Comptes + classement + dynastie ──────────────────────
initAuthUI();
initLeaderboard();
initDynastyBanner();
document.getElementById('btn-leaderboard').addEventListener('click', openLeaderboard);

// Rouvrir une de ses anciennes saisons depuis le tableau de bord.
// auth-ui émet l'événement (il ne peut pas importer share.js : cycle).
document.addEventListener('30-0-0:open-season', (e) => {
  const id = e.detail && e.detail.id;
  if (id) openSeasonById(id);
});

setLang(detectLang());
// Première visite uniquement — sauf si l'on arrive par un lien de
// saison partagée : le visiteur veut voir CETTE saison, pas les règles.
let alreadyOnboarded = true;
try { alreadyOnboarded = localStorage.getItem(ONBOARD_KEY) === '1'; } catch { /* mode privé */ }
if (!alreadyOnboarded && !getSharedIdFromUrl()) openRules();

// ─── Game mode: Normal / Expert ──────────────────────
const modeGrid = document.getElementById('mode-grid');

function setMode(mode) {
  state.expert = mode === 'expert';
  modeGrid.querySelectorAll('.mode-card').forEach(c => {
    const on = c.dataset.mode === mode;
    c.classList.toggle('selected', on);
    c.setAttribute('aria-pressed', String(on));
  });
  document.getElementById('expert-badge').classList.toggle('hidden', !state.expert);
  try { localStorage.setItem(MODE_KEY, mode); } catch { /* mode privé */ }
}

modeGrid.addEventListener('click', (e) => {
  const card = e.target.closest('.mode-card');
  if (card) setMode(card.dataset.mode);
});

// Mode mémorisé (défaut : normal)
let savedMode = 'normal';
try { savedMode = localStorage.getItem(MODE_KEY) || 'normal'; } catch { /* mode privé */ }
if (savedMode !== 'normal' && savedMode !== 'expert') savedMode = 'normal';
setMode(savedMode);

// ─── Screen routing ──────────────────────────────────
// Un draft, avec ou sans dynastie : les joueurs gardés sont posés
// dans le XI dès la formation choisie (seedCarriedPlayers), la roue
// ne propose que les postes restants, et le verrou global par
// personne empêche de re-drafter un joueur déjà hérité.
export function beginDraftFlow() {
  showScreen('screen-formation');

  initFormationScreen(() => {
    seedCarriedPlayers();

    showScreen('screen-wheel');

    initWheelScreen(() => {
      showScreen('screen-xi');

      initXIScreen(() => {
        showScreen('screen-simulation');

        // Show TSS label before simulation starts
        const tssLabel = document.getElementById('sim-tss-label');
        if (tssLabel) {
          const tss = computeTSS(state.xi, state.formation);
          tssLabel.textContent = `Force équipe : ${tss.toFixed(1)} · 30 matchs`;
        }

        runSimulation(state, (result) => {
          state.simulationResult = result;
          showScreen('screen-results');
          showResults(result, state);
        });
      });
    });
  });
}

// Pose les joueurs de la dynastie dans le XI. Leurs clubs ne
// comptent pas dans le plafond d'apparitions (clubAppearances démarre
// vide dans initWheelScreen) : un joueur hérité n'a pas été « tiré ».
function seedCarriedPlayers() {
  if (!state.carried || state.carried.length === 0) return;
  for (const pick of state.carried) {
    state.xi.push(pick);
    state.usedPlayerIds.add(pick.player.id);
    state.usedPlayerNames.add(normName(pick.player.name));
  }
}

// « Lancer le Défi » = draft from scratch : on repart sans dynastie.
// (La dynastie sauvegardée en base reste offerte via la bannière.)
document.getElementById('btn-start').addEventListener('click', () => {
  state.carried = [];
  beginDraftFlow();
});

document.getElementById('btn-restart').addEventListener('click', () => {
  state.formation     = null;
  state.xi            = [];
  state.usedPlayerIds = new Set();
  state.usedPlayerNames = new Set();
  state.simulationResult = null;
  state.carried       = [];
  // En sortant d'une saison partagée, on nettoie aussi l'URL : sans
  // cela, un rechargement ramènerait la saison de l'autre joueur.
  if (getSharedIdFromUrl()) history.replaceState(null, '', location.pathname.replace(/\/s\/[0-9a-f-]{36}\/?$/i, '/'));
  showScreen('screen-landing');
});

// ─── Lien de saison partagée ──────────────────────────────
// Si l'URL porte /?s=<uuid> ou /s/<uuid>, on affiche cette saison
// au lieu de l'accueil. Sans id, la fonction rend false aussitôt.
bootSharedSeason();
