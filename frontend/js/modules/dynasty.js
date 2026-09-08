// dynasty.js — garder jusqu'à 3 joueurs d'une saison à l'autre
//
// Règle produit (décidée avec l'owner, 2026-08-30) :
//   • À la fin d'une saison, le joueur choisit jusqu'à 3 joueurs de
//     SON XI et redémarre un draft avec eux déjà en place.
//   • Jamais d'accumulation : chaque nouvelle sélection REMPLACE
//     l'ancienne (côté serveur, save_dynasty() vide puis réécrit).
//   • Compte requis : la dynastie est un état serveur. Un anonyme
//     qui veut garder ses joueurs est invité à s'inscrire depuis
//     l'écran résultats — même mécanique différée que la sauvegarde
//     de saison (pendingAuthSave dans ui.js).
//   • Pas de publicité pour l'instant (AdSense en attente) ; le
//     verrou pub sera ajouté quand le compte sera validé.
//
// La validation anti-triche vit côté serveur (004-dynasty.sql) :
// chaque pick doit figurer dans le selected_xi de la session jouée.

import {
  fetchDynastyRows,
  fetchPlayersByIds,
  fetchDynastySlotLimit,
  saveDynasty,
  DYNASTY_MISSING,
} from './database.js';
import { getUser, onChange as onAuthChange } from './auth.js';
import { openAuth } from './auth-ui.js';
import { showToast } from './toast.js';
import { state, beginDraftFlow } from '../main.js';

// ─── i18n ─────────────────────────────────────────────────
const STR = {
  fr: {
    title:        '🛡 Ta dynastie',
    body:         'Garde jusqu’à {max} joueurs de cette saison : ton prochain draft démarre avec eux déjà sur le terrain.',
    counter:      '{n}/{max} choisis',
    pick_first:   'Choisis au moins un joueur',
    start:        'Nouvelle saison avec ces joueurs',
    saving:       'Enregistrement…',
    need_account: 'Crée un compte pour garder tes joueurs',
    toast_saved:  'Dynastie enregistrée — nouveau draft !',
    toast_missing:'La dynastie arrive bientôt (mise à jour du serveur en cours).',
    toast_error:  'Impossible d’enregistrer la dynastie. Réessaie.',
    toast_nosave: 'Ta saison n’a pas pu être enregistrée — réessaie dans un instant.',
    banner_title: '🛡 Ta dynastie t’attend',
    banner_body:  '{n} joueur(s) gardé(s) de ta dernière saison.',
    banner_cta:   'Continuer avec eux',
    banner_load:  'Chargement…',
    toast_badge:  'Hérité de ta saison précédente',
  },
  en: {
    title:        '🛡 Your dynasty',
    body:         'Keep up to {max} players from this season — your next draft starts with them already on the pitch.',
    counter:      '{n}/{max} picked',
    pick_first:   'Pick at least one player',
    start:        'New season with these players',
    saving:       'Saving…',
    need_account: 'Create an account to keep your players',
    toast_saved:  'Dynasty saved — new draft!',
    toast_missing:'Dynasty is coming soon (server update in progress).',
    toast_error:  'Could not save your dynasty. Try again.',
    toast_nosave: 'Your season could not be saved — try again in a moment.',
    banner_title: '🛡 Your dynasty awaits',
    banner_body:  '{n} player(s) kept from your last season.',
    banner_cta:   'Continue with them',
    banner_load:  'Loading…',
    toast_badge:  'Carried over from your previous season',
  },
  ar: {
    title:        '🛡 سلالتك',
    body:         'احتفظ بما يصل إلى {max} لاعبين من هذا الموسم — يبدأ مشروعك القادم وهم بالفعل على أرض الملعب.',
    counter:      '{n}/{max} مختار',
    pick_first:   'اختر لاعباً واحداً على الأقل',
    start:        'موسم جديد مع هؤلاء اللاعبين',
    saving:       'جارٍ الحفظ…',
    need_account: 'أنشئ حساباً للاحتفاظ بلاعبيك',
    toast_saved:  'تم حفظ السلالة — مشروع جديد!',
    toast_missing:'ميزة السلالة قادمة قريباً (تحديث الخادم جارٍ).',
    toast_error:  'تعذر حفظ السلالة. حاول مرة أخرى.',
    toast_nosave: 'تعذر حفظ موسمك — حاول بعد قليل.',
    banner_title: '🛡 سلالتك في انتظارك',
    banner_body:  'احتفظت بـ {n} لاعب/لاعبين من موسمك الأخير.',
    banner_cta:   'أكمل معهم',
    banner_load:  'جارٍ التحميل…',
    toast_badge:  'منتقل من موسمك السابق',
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

// ─── Helpers DOM ──────────────────────────────────────────
function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

function pickPayload(pick) {
  return {
    player_id: pick.player.id,
    position:  pick.position,
    season_id: pick.season_id,
    team_name: pick.team_name || '',
  };
}

// ─── Carte dynastie (écran résultats) ────────────────────
// ctx.savedSessionId() → Promise<string|null> : l'id de la session
// telle que sauvegardée par ui.js (directe, ou différée jusqu'à
// l'inscription — dans ce cas la promesse n'existe qu'après coup,
// c'est resumePendingDynasty() qui s'en charge).
export function buildDynastyCard(result, ctx) {
  const card = el('div', 'dynasty-card');
  const isAr = currentLang() === 'ar';
  card.setAttribute('dir', isAr ? 'rtl' : 'ltr');

  card.appendChild(el('h4', 'dyn-title', t('title')));
  // Le plafond est lu côté serveur : 3, ou 4 tant que le bonus
  // « 4ᵉ slot 24 h » gagné à la roue est actif (005).
  const bodyNode = el('p', 'dyn-body', t('body'));
  card.appendChild(bodyNode);

  const selected = new Set(); // index dans result.xi
  let MAX = 3;

  const chips = el('div', 'dyn-chips');
  const counter = el('p', 'dyn-counter');
  const cta = el('button', 'btn-primary dyn-cta');
  cta.type = 'button';

  function refresh() {
    counter.textContent = t('counter')
      .replace('{n}', String(selected.size))
      .replace('{max}', String(MAX));
    bodyNode.textContent = t('body').replace('{max}', String(MAX));
    chips.querySelectorAll('.dyn-chip').forEach((c, i) => {
      c.classList.toggle('dyn-chip-selected', selected.has(i));
      c.setAttribute('aria-pressed', String(selected.has(i)));
    });
    if (selected.size === 0) {
      cta.disabled = true;
      cta.textContent = t('pick_first');
    } else {
      cta.disabled = false;
      cta.textContent = getUser() ? t('start') : t('need_account');
    }
  }

  // Plafond réel (3 ou 4). En cas d'échec on garde 3 : mieux vaut
  // une limite trop basse qu'une sauvegarde refusée par le serveur.
  fetchDynastySlotLimit()
    .then((n) => { if (n > MAX) { MAX = n; refresh(); } })
    .catch(() => { /* on reste à 3 */ });

  result.xi.forEach((pick, i) => {
    const chip = el('button', 'dyn-chip');
    chip.type = 'button';
    chip.setAttribute('aria-pressed', 'false');
    const rating = pick.player.overall_rating;
    chip.innerHTML = `
      <span class="dyn-chip-pos">${pick.position}</span>
      <span class="dyn-chip-name">${pick.player.name}</span>
      ${rating ? `<span class="dyn-chip-rating">${rating}</span>` : ''}
    `;
    chip.addEventListener('click', () => {
      if (selected.has(i)) selected.delete(i);
      else if (selected.size < MAX) selected.add(i);
      // Le 4e clic ne fait rien : le compteur affiche déjà la limite.
      refresh();
    });
    chips.appendChild(chip);
  });

  cta.addEventListener('click', async () => {
    if (selected.size === 0) return;
    const picks = result.xi.filter((_, i) => selected.has(i));

    // Anonyme : même mécanique différée que la sauvegarde de saison.
    // La dynastie partira dès l'inscription (voir ui.js → hook auth).
    if (!getUser()) {
      pendingDynasty = { picks };
      openAuth('signup');
      return;
    }

    cta.disabled = true;
    cta.textContent = t('saving');
    try {
      const sid = ctx && ctx.savedSessionId ? await ctx.savedSessionId() : null;
      if (!sid) { showToast(t('toast_nosave')); refresh(); return; }
      await saveDynasty(sid, picks.map(pickPayload));
      showToast(t('toast_saved'));
      startDynastyDraft(picks);
    } catch (e) {
      if (DYNASTY_MISSING.test(e.message)) showToast(t('toast_missing'));
      else showToast(t('toast_error'));
      refresh();
    }
  });

  card.append(chips, counter, cta);
  refresh();
  return card;
}

// Dynastie choisie par un anonyme, en attente de compte. ui.js,
// après avoir sauvé la saison différée, appelle resumePendingDynasty(id).
let pendingDynasty = null;

export async function resumePendingDynasty(sessionId) {
  if (!pendingDynasty) return;
  const { picks } = pendingDynasty;
  pendingDynasty = null;
  try {
    await saveDynasty(sessionId, picks.map(pickPayload));
    showToast(t('toast_saved'));
    startDynastyDraft(picks);
  } catch (e) {
    if (DYNASTY_MISSING.test(e.message)) showToast(t('toast_missing'));
    else showToast(t('toast_error'));
  }
}

// ─── Relancer un draft avec la dynastie ──────────────────
export function startDynastyDraft(picks) {
  state.carried = picks.map((p) => ({
    player:    { ...p.player },
    position:  p.position,
    season_id: p.season_id,
    team_name: p.team_name || '',
  }));
  state.formation          = null;
  state.xi                 = [];
  state.usedPlayerIds      = new Set();
  state.usedPlayerNames    = new Set();
  state.simulationResult   = null;
  pendingDynasty           = null;
  beginDraftFlow();
}

// ─── Bannière d'accueil « ta dynastie t'attend » ──────────
// Visible si le joueur connecté a des joueurs gardés en base.
export function initDynastyBanner() {
  const mount = document.getElementById('dynasty-banner');
  if (!mount) return;

  async function refresh() {
    mount.replaceChildren();
    mount.classList.add('hidden');
    const u = getUser();
    if (!u) return;
    let rows;
    try {
      rows = await fetchDynastyRows();
    } catch {
      return; // 004 non appliqué ou réseau : bannière masquée
    }
    if (!Array.isArray(rows) || rows.length === 0) return;

    const isAr = currentLang() === 'ar';
    mount.setAttribute('dir', isAr ? 'rtl' : 'ltr');
    mount.appendChild(el('h4', 'dyn-banner-title', t('banner_title')));
    mount.appendChild(el('p', 'dyn-banner-body',
      t('banner_body').replace('{n}', String(rows.length))));

    const btn = el('button', 'btn-secondary dyn-banner-cta', t('banner_cta'));
    btn.type = 'button';
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = t('banner_load');
      try {
        const players = await fetchPlayersByIds(rows.map((r) => r.player_id));
        const byId = new Map((Array.isArray(players) ? players : [])
          .map((p) => [p.id, p]));
        const picks = rows
          .filter((r) => byId.has(r.player_id))
          .map((r) => ({
            player:    byId.get(r.player_id),
            position:  r.position,
            season_id: r.season_id,
            team_name: r.team_name || '',
          }));
        if (picks.length === 0) { btn.disabled = false; btn.textContent = t('banner_cta'); return; }
        startDynastyDraft(picks);
      } catch {
        btn.disabled = false;
        btn.textContent = t('banner_cta');
      }
    });
    mount.appendChild(btn);
    mount.classList.remove('hidden');
  }

  onAuthChange(refresh);
  refresh();
}

// Badge « hérité » pour le récap du XI (écran résultats) :
// le joueur était déjà là au coup d'envoi.
export function isCarried(playerId) {
  return !!(state.carried && state.carried.some((c) => c.player.id === playerId));
}
