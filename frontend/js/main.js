import { initFormationScreen } from './modules/formation.js';
import { initWheelScreen, normName } from './modules/wheel.js';
import { initXIScreen }        from './modules/squad.js';
import { runSimulation, computeTSS } from './modules/simulation.js';
import { showResults, showScreen }   from './modules/ui.js';
import { initAuthUI, openAuth }        from './modules/auth-ui.js';
import { initLeaderboard, openLeaderboard } from './modules/leaderboard.js';
import { initDynastyBanner }           from './modules/dynasty.js';
import { bootSharedSeason, getSharedIdFromUrl, openSeasonById } from './modules/share.js';
import { isLogged }                    from './modules/auth.js';
import { showToast }                   from './modules/toast.js';
import {
  spendJackpot, fetchPlayerWithSeason, WALLET_MISSING,
} from './modules/database.js';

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

// Langue : mémorisée, sinon FRANÇAIS par défaut.
//
// On ne détecte PLUS la langue du navigateur (avant le 17/09/2026 :
// ar → ar, fr → fr, reste → en). Une même URL ne doit pas servir trois
// contenus différents selon la locale du client : la langue rendue ne
// correspondrait alors ni au canonical, ni au sitemap, ni au hreflang
// (auto-référent). Googlebot se déclare en-US, donc l'accueil lui était
// servi en anglais.
// Coût réel quasi nul ici : l'interface du jeu reste en français de toute
// façon, seul le bloc éditorial bascule. Le sélecteur manuel reste, et le
// choix de l'utilisateur est mémorisé.
function detectLang() {
  let stored = null;
  try { stored = localStorage.getItem(LANG_KEY); } catch { /* mode privé */ }
  if (stored && SUPPORTED_LANGS.includes(stored)) return stored;
  return 'fr';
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
// ─── Jackpot : la légende du jour, posée d'office ────────
// Gagné à la roue quotidienne (005). Le jeton est consommé CÔTÉ
// SERVEUR au moment où le draft démarre, puis le joueur rejoint
// `state.carried` : il sera donc placé sur le terrain comme un
// joueur hérité d'une dynastie, sans coûter de tirage.
async function claimJackpot() {
  if (!isLogged()) return;
  try {
    const r = await spendJackpot();
    if (!r || r.ok === false || !r.player_id) return;
    const p = await fetchPlayerWithSeason(r.player_id);
    if (!p) return;
    const season = p.seasons;
    const team   = season && season.teams;
    state.carried = Array.isArray(state.carried) ? state.carried : [];
    state.carried.push({
      player:    p,
      position:  p.position,
      season_id: p.season_id,
      team_name: team ? (team.short_name || team.name) : (season ? season.label : ''),
    });
    showToast(`⭐ ${p.name} rejoint ton draft !`);
  } catch (e) {
    if (!WALLET_MISSING.test(e.message)) console.error(e);
  }
}

export async function beginDraftFlow() {
  showScreen('screen-formation');

  // Avant de composer l'équipe : la légende garantie doit être sur
  // le terrain dès l'écran de formation.
  await claimJackpot();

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

// ─── CTA « Tourne la roue » (sous Classement) ─────────────
// Ouvre l'inscription, puis enchaîne sur le draft dès qu'une session
// existe. La confirmation e-mail est désactivée sur le projet
// (`mailer_autoconfirm: true` dans /auth/v1/settings, vérifié le
// 14/09) : signup() renvoie donc un jeton tout de suite et
// l'enchaînement a bien lieu. Si elle était réactivée, signup() ne
// renverrait aucun jeton, la modale afficherait « vérifie ta boîte
// mail » et le draft ne démarrerait pas — comportement voulu, on ne
// lance pas un draft pour un joueur non connecté.
let pendingSpin = false;

document.getElementById('btn-signup-spin').addEventListener('click', () => {
  if (isLogged()) { state.carried = []; beginDraftFlow(); return; }
  pendingSpin = true;
  openAuth('signup');
});

document.addEventListener('30-0-0:logged-in', () => {
  if (!pendingSpin) return;
  pendingSpin = false;
  state.carried = [];
  beginDraftFlow();
});

// Abandon : la modale se ferme sans session -> on annule l'enchaînement,
// sinon un login ultérieur via la pastille lancerait un draft non demandé.
// Le garde `isLogged()` est une ceinture en plus des bretelles : sur un
// succès, auth-ui.js émet « logged-in » AVANT closeAuth(), donc
// l'enchaînement est déjà consommé quand cet événement arrive. Sans ce
// garde, un ordre inversé côté auth-ui suffirait à casser le CTA.
document.addEventListener('30-0-0:auth-closed', () => {
  if (!isLogged()) pendingSpin = false;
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
