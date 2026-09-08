// ui.js — STEP 7: screen switching, toast, full results screen
import { saveSession } from './database.js';
import { getUser, onChange as onAuthChange } from './auth.js';
import { buildResultsAuthCard, openAuth } from './auth-ui.js';
import { buildDynastyCard, resumePendingDynasty, isCarried } from './dynasty.js';
import { showToast } from './toast.js';

// ─── Screen router ────────────────────────────────────────
export function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  window.scrollTo(0, 0);
}

// ─── i18n (nouveaux textes uniquement) ────────────────────
// L'écran de résultats historique est en français ; les chaînes
// ajoutées avec le partage suivent la langue du jeu pour ne pas
// introduire de régression d'expérience.
function lang() {
  try {
    const l = localStorage.getItem('30-0-0.lang');
    if (l === 'en' || l === 'ar' || l === 'fr') return l;
  } catch { /* mode privé */ }
  return 'fr';
}

const SHARE_STR = {
  fr: {
    share:         'Partager ma saison',
    share_other:   'Partager cette saison',
    share_pending: 'Partage…',
    share_locked:  '🔐 Crée un compte pour partager',
    toast_link:    'Lien copié — colle-le sur WhatsApp ✓',
    toast_text:    'Résultat copié — colle-le sur WhatsApp ✓',
    toast_fail:    'Copie impossible sur ce navigateur',
    shared_tag:    'Saison partagée',
    shared_body:   'Tu regardes une saison jouée par quelqu\'un d\'autre.',
    not_found:     'Cette saison n\'existe plus, ou le lien est incomplet.',
    not_found_cta: 'Lance ta propre saison',
  },
  en: {
    share:         'Share my season',
    share_other:   'Share this season',
    share_pending: 'Sharing…',
    share_locked:  '🔐 Create an account to share',
    toast_link:    'Link copied — paste it on WhatsApp ✓',
    toast_text:    'Result copied — paste it on WhatsApp ✓',
    toast_fail:    'Copying is not supported on this browser',
    shared_tag:    'Shared season',
    shared_body:   'You are looking at a season played by someone else.',
    not_found:     'This season no longer exists, or the link is broken.',
    not_found_cta: 'Start your own season',
  },
  ar: {
    share:         'شارك موسمي',
    share_other:   'شارك هذا الموسم',
    share_pending: 'جارٍ المشاركة…',
    share_locked:  '🔐 أنشئ حساباً للمشاركة',
    toast_link:    'تم نسخ الرابط — الصقه في واتساب ✓',
    toast_text:    'تم نسخ النتيجة — الصقها في واتساب ✓',
    toast_fail:    'لا يمكن النسخ في هذا المتصفح',
    shared_tag:    'موسم مُشارَك',
    shared_body:   'أنت تشاهد موسماً لعبه شخص آخر.',
    not_found:     'هذا الموسم لم يعد موجوداً، أو الرابط غير مكتمل.',
    not_found_cta: 'ابدأ موسمك الخاص',
  },
};

function st(key) {
  const d = SHARE_STR[lang()];
  return (d && d[key]) || SHARE_STR.fr[key] || key;
}

// ─── Results screen ───────────────────────────────────────
// opts :
//   save      — enregistrer la saison en base (défaut true).
//               false quand on affiche une saison déjà partagée :
//               la re-sauvegarder la dupliquerait au classement.
//   shareUrl  — URL de partage connue d'avance (mode saison partagée).
//   urlForId  — (id) => URL, appelé dès que la sauvegarde a rendu un id.
//   shared    — true = saison d'un autre joueur (bandeau + pas de carte compte).
//   past      — true = SA propre ancienne saison, rouverte depuis le
//               tableau de bord. Comme `shared` (rien à enregistrer) mais
//               sans le bandeau : pas de carte compte ni de carte
//               dynastie non plus, la saison est déjà jouée.
//
// Règle produit : le classement et le lien de partage sont réservés
// aux comptes. Un joueur anonyme voit ses résultats mais sa saison
// n'est PAS enregistrée — elle le sera s'il crée son compte depuis
// cet écran (pendingAuthSave ci-dessous), ce qui est toute
// l'incitation à s'inscrire.
export function showResults(result, state, opts = {}) {
  const options = { save: true, shareUrl: null, urlForId: null, shared: false, past: false, ...opts };
  const container = document.getElementById('results-container');
  container.innerHTML = '';
  pendingAuthSave = null;
  savedSessionIdPromise = null;

  // 1 — Headline
  container.appendChild(buildHeadline(result));

  // 2 — W/D/L blocks
  container.appendChild(buildWDL(result));

  // 3 — League position + points
  container.appendChild(buildPositionBadge(result));

  // 4 — Season stats
  container.appendChild(buildSectionTitle('Statistiques de la saison'));
  container.appendChild(buildStatGrid(result));

  // 5 — Top scorer
  container.appendChild(buildSectionTitle('Meilleur Buteur'));
  container.appendChild(buildPlayerCard(result.topScorer.player, topScorerLabel(result), 'goal'));

  // 6 — Best player
  container.appendChild(buildSectionTitle('Meilleur Joueur'));
  container.appendChild(buildPlayerCard(result.bestPlayer.player, 'Joueur de la saison', 'star'));

  // 7 — XI recap
  container.appendChild(buildSectionTitle(`XI · ${result.formation}`));
  container.appendChild(buildXIRecap(result.xi));

  // 8 — Share button wiring.
  //     Sans compte (et hors saison partagée) : le bouton devient
  //     une invitation à s'inscrire au lieu de partager.
  const me = options.save ? getUser() : null;
  const gateShare = options.save && !me;
  wireShare(result, options.shareUrl, options.urlForId, options.shared, gateShare);

  // 8bis — Saison d'un autre joueur : bandeau explicatif.
  //        Sinon : carte compte « revendique ta saison ».
  if (options.shared) {
    container.appendChild(buildSharedBanner(result));
  } else if (!options.past) {
    // Saison déjà jouée et déjà enregistrée : rien à revendiquer, et
    // surtout pas de carte dynastie (on ne garde des joueurs que sur
    // une saison qui vient d'être simulée).
    const slot = document.createElement('div');
    slot.id = 'results-auth-slot';
    slot.appendChild(buildResultsAuthCard());
    container.appendChild(slot);
  }

  // 9 — Save session to Supabase (best-effort).
  //     Compte requis : sans lui, on garde la saison sous le coude
  //     (pendingAuthSave) et on l'enregistre si le joueur s'inscrit
  //     depuis cet écran. S'il repart jouer, elle est perdue — c'est
  //     voulu : le classement ne se remplit que de saisons signées.
  if (options.save && me) {
    const payload = buildSessionPayload(result, state);
    savedSessionIdPromise = saveSession(payload, me.id).then((id) => {
      // L'id permet de fabriquer le lien partageable ; sans lui on
      // garde un partage texte-only plutôt que de bloquer le bouton.
      if (id && options.urlForId) setShareUrl(options.urlForId(id));
      else enableShare();
      return id;
    });
  } else if (options.save) {
    pendingAuthSave = {
      payload: buildSessionPayload(result, state),
      urlForId: options.urlForId,
    };
    savedSessionIdPromise = null; // n'existera qu'après l'inscription
  }

  // 9bis — Carte dynastie : garder jusqu'à 3 joueurs pour la saison
  //        suivante (compte requis, même mécanique différée ci-dessus).
  //        Pas sur la saison d'un autre joueur : on ne garde que SES
  //        propres joueurs.
  if (options.save) {
    const dynSlot = document.createElement('div');
    dynSlot.id = 'results-dynasty-slot';
    dynSlot.appendChild(buildDynastyCard(result, {
      savedSessionId: () => savedSessionIdPromise,
    }));
    container.appendChild(dynSlot);
  }

  // 10 — Celebration if 30-0-0
  if (result.achieved) triggerCelebration();
}

function buildSessionPayload(result, state) {
  return {
    formation_id:     state.formation.id,
    selected_xi:      result.xi.map(p => ({
      player_id:  p.player.id,
      position:   p.position,
      season_id:  p.season_id,
    })),
    simulation_result: {
      tss:          result.tss,
      goalsFor:     result.goalsFor,
      goalsAgainst: result.goalsAgainst,
      topScorer:    result.topScorer.player.name,
      bestPlayer:   result.bestPlayer.player.name,
    },
    final_wins:     result.wins,
    final_draws:    result.draws,
    final_losses:   result.losses,
    final_position: result.position,
    achieved_30_0_0: result.achieved,
    // Colonnes « classement » (migration 002) — saveSession retombe
    // sur l'ancien format si elles n'existent pas encore côté base.
    tss:    Math.round(result.tss * 100) / 100,
    points: result.points,
    // Joueurs hérités d'une dynastie (migration 004) — alimente le
    // badge « 🛡 » du classement. 0 pour un draft from scratch.
    carry_count: (state.carried && state.carried.length) || 0,
  };
}

// Saison terminée en mode anonyme, en attente d'un compte.
// Enregistrée dès que le joueur s'inscrit/se connecte — tant qu'il
// est encore sur l'écran des résultats.
let pendingAuthSave = null;

// Id de la session en cours de sauvegarde (Promise<string|null>).
// La carte dynastie l'attend pour valider ses picks côté serveur.
let savedSessionIdPromise = null;

onAuthChange(async (session) => {
  if (!session || !pendingAuthSave) return;
  const { payload, urlForId } = pendingAuthSave;
  pendingAuthSave = null;

  // Il a quitté l'écran des résultats : on ne sauvegarde pas
  // une saison derrière son dos.
  const stillOnResults = document.getElementById('screen-results')
    ?.classList.contains('active');
  if (!stillOnResults) return;

  const id = await saveSession(payload, session.user.id);
  if (id && urlForId) setShareUrl(urlForId(id));
  else enableShare();

  // Dynastie choisie avant l'inscription : maintenant que la saison
  // existe (avec son id), on peut la sauvegarder — puis relancer le
  // draft avec les joueurs gardés. resumePendingDynasty peut changer
  // d'écran (startDynastyDraft) : c'est voulu, le joueur a cliqué.
  if (id) {
    savedSessionIdPromise = Promise.resolve(id);
    await resumePendingDynasty(id);
  }

  // La carte « crée un compte » devient « saison enregistrée ».
  // (Peut être un no-op si la dynastie a déjà changé d'écran.)
  const slot = document.getElementById('results-auth-slot');
  if (slot) slot.replaceChildren(buildResultsAuthCard());
});

// Le nombre de buts n'est pas stocké dans simulation_result : une
// saison partagée affiche donc le nom du buteur sans le total.
function topScorerLabel(result) {
  const g = result.topScorer && result.topScorer.goals;
  return Number.isFinite(g) ? `${g} buts` : '';
}

// Bandeau « tu regardes la saison de quelqu'un d'autre ».
function buildSharedBanner(result) {
  const el = document.createElement('div');
  el.className = 'shared-banner';
  const isAr = lang() === 'ar';
  el.setAttribute('dir', isAr ? 'rtl' : 'ltr');

  const tag = document.createElement('span');
  tag.className = 'shared-tag';
  tag.textContent = '🔗 ' + st('shared_tag');

  const body = document.createElement('p');
  body.className = 'shared-body';
  body.textContent = st('shared_body');

  el.appendChild(tag);
  el.appendChild(body);
  if (result.createdAt) {
    const when = document.createElement('p');
    when.className = 'shared-date';
    when.textContent = new Date(result.createdAt).toLocaleDateString(
      lang() === 'ar' ? 'ar-MA' : lang() === 'en' ? 'en-GB' : 'fr-FR',
      { day: 'numeric', month: 'long', year: 'numeric' },
    );
    el.appendChild(when);
  }
  return el;
}

// ─── Headline block ───────────────────────────────────────
function buildHeadline(result) {
  const el = document.createElement('div');
  el.className = 'results-headline';

  if (result.achieved) {
    el.innerHTML = `
      <div class="perfect-badge">٣٠-٠-٠</div>
      <div class="results-perfect">DÉFI ACCOMPLI !</div>
      <p class="results-sub">Saison parfaite. 30 victoires. Aucune défaite.</p>
    `;
  } else {
    const emoji = result.wins >= 24 ? '🏆' : result.wins >= 18 ? '⚽' : '😤';
    el.innerHTML = `
      <div class="results-emoji">${emoji}</div>
      <div class="results-title">${result.wins >= 24 ? 'Belle saison !' : result.wins >= 18 ? 'Saison correcte' : 'Saison difficile'}</div>
      <p class="results-sub">TSS de l'équipe : <strong>${result.tss.toFixed(1)}</strong></p>
    `;
  }

  return el;
}

// ─── W / D / L blocks ────────────────────────────────────
function buildWDL(result) {
  const el = document.createElement('div');
  el.className = 'wdl-display';
  el.innerHTML = `
    <div class="wdl-block wins">
      <div class="wdl-val">${result.wins}</div>
      <div class="wdl-label">Victoires</div>
    </div>
    <div class="wdl-block draws">
      <div class="wdl-val">${result.draws}</div>
      <div class="wdl-label">Nuls</div>
    </div>
    <div class="wdl-block losses">
      <div class="wdl-val">${result.losses}</div>
      <div class="wdl-label">Défaites</div>
    </div>
  `;
  return el;
}

// ─── League position badge ────────────────────────────────
function buildPositionBadge(result) {
  const el  = document.createElement('div');
  el.className = 'position-badge-wrap';

  const pos     = result.position;
  const suffix  = pos === 1 ? 'er' : 'ème';
  const pts     = result.points;
  const color   = pos === 1 ? 'var(--gold)' : pos <= 4 ? 'var(--green-light)' : pos >= 15 ? 'var(--red)' : 'var(--text-muted)';

  el.innerHTML = `
    <div class="position-badge" style="border-color:${color}">
      <span class="pos-num" style="color:${color}">${pos}<sup>${suffix}</sup></span>
      <span class="pos-pts">${pts} pts</span>
    </div>
    <p class="pos-label">${positionLabel(pos)}</p>
  `;
  return el;
}

function positionLabel(pos) {
  if (pos === 1)  return 'Champion du Botola Pro 🏆';
  if (pos <= 4)   return 'Qualification continentale';
  if (pos <= 10)  return 'Milieu de tableau';
  if (pos <= 14)  return 'Lutte pour le maintien';
  return 'Relégué ⬇';
}

// ─── Season stats grid ────────────────────────────────────
function buildStatGrid(result) {
  const el = document.createElement('div');
  el.className = 'stat-grid';

  const rows = [
    ['Points',         `${result.points} pts`],
    ['Buts marqués',   result.goalsFor],
    ['Buts encaissés', result.goalsAgainst],
    ['Différence',     `${result.goalsFor - result.goalsAgainst >= 0 ? '+' : ''}${result.goalsFor - result.goalsAgainst}`],
    ['Force équipe (TSS)', result.tss.toFixed(1)],
  ];

  for (const [label, value] of rows) {
    const row = document.createElement('div');
    row.className = 'stat-card';
    row.innerHTML = `<span class="sc-label">${label}</span><span class="sc-value">${value}</span>`;
    el.appendChild(row);
  }

  return el;
}

// ─── Player highlight card ────────────────────────────────
function buildPlayerCard(player, subtitle, type) {
  const el = document.createElement('div');
  el.className = 'player-highlight-card';

  const icon = type === 'goal' ? '⚽' : '⭐';
  const rating = player.overall_rating;
  const ratingColor = rating >= 85
    ? 'var(--gold-light)' : rating >= 78
    ? 'var(--text)' : 'var(--text-muted)';

  // Une saison partagée peut référencer un joueur disparu du
  // référentiel : la note est alors absente, on n'affiche pas NaN.
  const sub = [player.position, subtitle].filter(Boolean).join(' · ');

  el.innerHTML = `
    <div class="phc-icon">${icon}</div>
    <div class="phc-info">
      <div class="phc-name">${player.name}</div>
      <div class="phc-sub">${sub}</div>
    </div>
    ${rating ? `<div class="phc-rating" style="color:${ratingColor}">${rating}</div>` : ''}
  `;
  return el;
}

// ─── XI recap list ────────────────────────────────────────
function buildXIRecap(xi) {
  const el = document.createElement('div');
  el.className = 'xi-recap';

  const order = ['GK','CB','RB','LB','CDM','CM','CAM','RW','LW','ST'];
  const sorted = [...xi].sort((a, b) =>
    order.indexOf(a.position) - order.indexOf(b.position)
  );

  for (const pick of sorted) {
    const { player } = pick;
    const rating = player.overall_rating;
    const rColor = rating >= 85
      ? 'var(--gold-light)' : rating >= 78
      ? 'var(--text)' : 'var(--text-muted)';

    // Joueur hérité de la dynastie : petit bouclier pour distinguer
    // le noyau conservé des nouveaux drafts.
    const shield = isCarried(player.id)
      ? '<span class="recap-carry" title="Hérité de la saison précédente">🛡</span>'
      : '';

    const row = document.createElement('div');
    row.className = 'recap-row';
    row.innerHTML = `
      <span class="recap-pos">${player.position}</span>
      <span class="recap-name">${player.name}${shield}</span>
      <span class="recap-team">${pick.team_name || ''}</span>
      ${rating ? `<span class="recap-rating" style="color:${rColor}">${rating}</span>` : ''}
    `;
    el.appendChild(row);
  }

  return el;
}

// ─── Section title helper ─────────────────────────────────
function buildSectionTitle(text) {
  const el = document.createElement('div');
  el.className   = 'results-section-title';
  el.textContent = text;
  return el;
}

// ─── Share button ─────────────────────────────────────────
// Le bouton partage désormais un LIEN vers la saison (/s/<id>),
// pas seulement un résumé texte : celui qui reçoit le lien voit
// le XI complet, club par club.
//
// Tant que la sauvegarde n'a pas rendu son id, le bouton reste
// désactivé — quelques centaines de millisecondes au pire. Si la
// sauvegarde échoue, on réactive un partage texte sans lien.
let shareState = { result: null, url: null, shared: false };

function wireShare(result, shareUrl = null, urlForId = null, shared = false, gated = false) {
  const btn = document.getElementById('btn-share');
  if (!btn) return;

  shareState = { result, url: shareUrl, urlForId, shared };

  // cloneNode + replaceChild : annule les handlers d'une partie précédente
  const fresh = btn.cloneNode(true);
  btn.parentNode.replaceChild(fresh, btn);

  // Pas de compte : le bouton n'embarque aucun lien (la saison n'est
  // pas enregistrée). Il ouvre l'inscription — c'est la seule façon
  // d'obtenir un lien de partage.
  if (gated) {
    fresh.textContent = st('share_locked');
    fresh.addEventListener('click', () => openAuth('signup'));
    return;
  }

  if (shareUrl) {
    setShareUrl(shareUrl);
  } else {
    fresh.disabled = true;
    fresh.textContent = st('share_pending');
  }
  fresh.addEventListener('click', onShareClick);
}

// Injecte l'URL dans l'état et réactive le bouton.
function setShareUrl(url) {
  shareState.url = url;
  enableShare();
}

function enableShare() {
  const btn = document.getElementById('btn-share');
  if (!btn) return;
  btn.disabled = false;
  btn.textContent = st(shareState.shared ? 'share_other' : 'share');
}

async function onShareClick() {
  const { result, url } = shareState;
  if (!result) return;
  const text = buildShareText(result);

  // Partage natif (mobile) : le lien part dans le champ url, pour
  // que WhatsApp en fasse une vraie carte cliquable.
  if (navigator.share) {
    try {
      await navigator.share({
        title: '30-0-0 | Le Défi Botola',
        text,
        ...(url ? { url } : {}),
      });
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return; // utilisateur a annulé
      // sinon : fallback presse-papier
    }
  }
  try {
    await navigator.clipboard.writeText(url ? `${text}\n${url}` : text);
    showToast(url ? st('toast_link') : st('toast_text'));
  } catch {
    showToast(st('toast_fail'));
  }
}

function buildShareText(result) {
  const xi = result.xi
    .map(p => `${p.player.name}${p.player.overall_rating ? ` (${p.player.overall_rating})` : ''}`)
    .join(', ');

  const headline = result.achieved
    ? '🏆 SAISON PARFAITE 30-0-0 !!'
    : `📊 ${result.wins}V – ${result.draws}N – ${result.losses}D · ${result.points} pts (${result.position}${result.position === 1 ? 'er' : 'ème'})`;

  const scorer = result.topScorer && result.topScorer.player
    ? `🎯 Buteur : ${result.topScorer.player.name}` +
      (Number.isFinite(result.topScorer.goals) ? ` (${result.topScorer.goals} buts)` : '')
    : '';

  return `🇲🇦 30-0-0 | Le Défi Botola
${headline}
💪 Force d'équipe : ${result.tss.toFixed(1)}
⚽ Mon XI : ${xi}${scorer ? '\n' + scorer : ''}
Et toi, tu survivrais à une saison de Botola ?`;
}

// ─── 30-0-0 celebration animation ─────────────────────────
function triggerCelebration() {
  // Zellige tile burst — pure CSS/DOM, no library needed
  const overlay = document.createElement('div');
  overlay.className = 'celebration-overlay';
  document.body.appendChild(overlay);

  // Spawn particles
  const PARTICLES = 48;
  for (let i = 0; i < PARTICLES; i++) {
    const p = document.createElement('div');
    p.className = 'cel-particle';

    const x    = rand(-50, 150);  // % across screen
    const size = rand(8, 22);
    const dur  = rand(900, 1800);
    const del  = rand(0, 600);
    const col  = PARTICLE_COLORS[Math.floor(Math.random() * PARTICLE_COLORS.length)];

    p.style.cssText = `
      left: ${x}vw;
      width: ${size}px;
      height: ${size}px;
      background: ${col};
      animation-duration: ${dur}ms;
      animation-delay: ${del}ms;
    `;

    overlay.appendChild(p);
  }

  // Gold flash on results container
  const rc = document.getElementById('results-container');
  rc.classList.add('celebration-flash');

  // Remove overlay after animation
  setTimeout(() => {
    overlay.remove();
    rc.classList.remove('celebration-flash');
  }, 3000);
}

const PARTICLE_COLORS = [
  'var(--gold)', 'var(--gold-light)', 'var(--red)',
  'var(--green-light)', '#fff', 'var(--green)',
];

function rand(min = 0, max = 1) {
  return Math.random() * (max - min) + min;
}