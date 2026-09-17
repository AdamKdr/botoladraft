// dashboard.js — espace compte (/dashboard).
//
// Quatre blocs, indépendants les uns des autres : si l'un échoue,
// les autres s'affichent quand même.
//
//   1. Roue quotidienne   — le tirage a lieu CÔTÉ SERVEUR
//                           (RPC spin_daily). Le client n'affiche
//                           que le résultat : impossible de se
//                           fabriquer des jetons depuis la console.
//   2. Statistiques       — agrégats calculés sur les saisons du
//                           compte.
//   3. Légendes           — les joueurs à 90+, cochés quand ils ont
//                           été draftés au moins une fois.
//   4. Mes saisons        — historique, lien /s/<id>.
//
// La migration 005 n'est peut-être pas encore appliquée : dans ce
// cas les blocs 2-4 fonctionnent normalement et la roue affiche un
// bandeau explicatif au lieu d'une erreur.

import { getUser, isLogged, logout, onChange } from './auth.js';
import {
  fetchMyWallet, fetchMySessionsWithXI, fetchLegends, fetchFormations,
  spinDaily, claimStreak, WALLET_MISSING,
} from './database.js';

// ══════════════════════════════════════════════════════════
// Langue
// ══════════════════════════════════════════════════════════
// pages.js bascule le DOM statique (data-lang). Ici on traduit ce
// que produit le JS : on lit la même clé, et on se réabonne aux
// clics du sélecteur pour re-rendre.
const LANGS = ['fr', 'en', 'ar'];
const DATE_LOCALE = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' };

let LANG = 'fr';

// Défaut : français, pas la langue du navigateur — pour rester cohérent avec
// l'accueil et les pages statiques (voir main.js#detectLang). Le choix
// mémorisé de l'utilisateur reste prioritaire.
function detectLang() {
  try {
    const l = localStorage.getItem('30-0-0.lang');
    if (LANGS.indexOf(l) !== -1) return l;
  } catch { /* mode privé */ }
  return 'fr';
}

const T = {
  fr: {
    hello:            'Salut {name}',
    sub_none:         'Aucune saison jouée pour l’instant.',
    sub_one:          '1 saison jouée.',
    sub_many:         '{n} saisons jouées.',

    spin:             'Tourner la roue',
    spinning:         'La roue tourne…',
    spun:             'Vous avez déjà tourné aujourd’hui',
    spunHint:         'Un seul tour par jour. Revenez demain.',
    hintIdle:         'Un tour par jour. Le lot est tiré côté serveur — impossible de tricher.',
    hintMissing:      'La roue quotidienne n’est pas encore disponible.',

    prize_reroll:     '+1 relance',
    prize_peek:       '+1 coup d’œil',
    prize_icon:       '+1 saison icône garantie',
    prize_carry:      '4ᵉ slot de dynastie pendant 24 h',
    prize_jackpot:    'Légende du jour garantie',
    prize_flair:      'Badge cosmétique',

    // Libellés courts, affichés directement sur la roue (segments ≥ 6 %).
    // Un segment à 1,5 % est trop étroit pour un libellé : il n'apparaît
    // que dans la légende du dessous.
    seg_reroll:       'Relance',
    seg_peek:         'Coup d’œil',
    seg_icon:         'Icône',
    seg_carry:        '4ᵉ slot',
    seg_jackpot:      'Jackpot',
    legendTitle:      'Ce que vous pouvez gagner',

    desc_reroll:      'Une relance de plus, utilisable dans n’importe quel draft.',
    desc_peek:        'Voir à l’avance ce que la roue vous réserve.',
    desc_icon:        'Force une saison icône sur le poste de votre choix.',
    desc_carry:       'Gardez 4 joueurs au lieu de 3 pour la prochaine saison.',
    desc_jackpot:     '{name} ({rating}) sera dans votre prochain draft.',
    desc_flair:       'Une étoile à côté de votre nom dans les classements.',

    converted:        'Votre réserve de « {from} » était pleine — le tour a été converti en « {to} » plutôt que perdu.',
    streak_one:       'jour',
    streak_many:      'jours',
    chip_reroll:      'Relances',
    chip_icon:        'Jetons icône',
    chip_peek:        'Coups d’œil',
    chip_carry:       '4ᵉ slot',
    chip_jackpot:     'Légende garantie',
    today:            'Légende du jour : {name}',

    stat_matches:     'Matchs simulés',
    stat_winrate:     'Victoires',
    stat_formation:   'Formation favorite',
    stat_seasons:     'Saisons jouées',
    stat_tss:         'Meilleur TSS',
    stat_pos:         'Meilleur classement',
    stat_perfect:     '30-0-0 réussis',
    stat_carry:       'Joueurs gardés',

    legendsWord:      'légendes',
    legendsHint:      'Un joueur à 90 et plus est une légende. Drafter l’une de ses cartes la coche ici.',
    noLegends:        'Impossible de charger les légendes.',

    seasonsEmpty:     'Aucune saison enregistrée. Jouez une saison entière — elle apparaîtra ici.',
    seasonsError:     'Impossible de charger vos saisons.',
    seasonsHint:      'Seules les saisons jouées avec un compte sont comptabilisées.',
    wdl:              '{w}V · {d}N · {l}D',
    pts:              '{n} pts',
    tss:              'TSS {n}',

    err_generic:      'Une erreur est survenue.',
    err_wallet:       'La roue quotidienne, la série et le portefeuille nécessitent une mise à jour de la base de données. Vos statistiques et votre collection fonctionnent normalement.',
    err_spin:         'Le tirage a échoué. Réessayez.',
    retry:            '↻ Réessayer',
  },

  en: {
    hello:            'Hi {name}',
    sub_none:         'No season played yet.',
    sub_one:          '1 season played.',
    sub_many:         '{n} seasons played.',

    spin:             'Spin the wheel',
    spinning:         'Spinning…',
    spun:             'You already spun today',
    spunHint:         'One spin per day. Come back tomorrow.',
    hintIdle:         'One spin per day. The prize is drawn server-side — no way to cheat it.',
    hintMissing:      'The daily wheel is not available yet.',

    prize_reroll:     '+1 reroll',
    prize_peek:       '+1 peek token',
    prize_icon:       '+1 guaranteed icon season',
    prize_carry:      '4th dynasty slot for 24 h',
    prize_jackpot:    'Guaranteed legend of the day',
    prize_flair:      'Cosmetic badge',

    // Short labels for in-wheel rendering. The 1.5 % segment is too narrow
    // to host one — it only appears in the legend beneath the wheel.
    seg_reroll:       'Reroll',
    seg_peek:         'Peek',
    seg_icon:         'Icon',
    seg_carry:        '4th slot',
    seg_jackpot:      'Jackpot',
    legendTitle:      'What you can win',

    desc_reroll:      'One more reroll, usable in any draft.',
    desc_peek:        'See what the wheel has in store before you commit.',
    desc_icon:        'Forces an icon season on the slot of your choice.',
    desc_carry:       'Keep 4 players instead of 3 for the next season.',
    desc_jackpot:     '{name} ({rating}) will be in your next draft.',
    desc_flair:       'A star next to your name on the leaderboards.',

    converted:        'Your “{from}” reserve was full — the spin was converted into “{to}” rather than wasted.',
    streak_one:       'day',
    streak_many:      'days',
    chip_reroll:      'Rerolls',
    chip_icon:        'Icon tokens',
    chip_peek:        'Peek tokens',
    chip_carry:       '4th slot',
    chip_jackpot:     'Guaranteed legend',
    today:            'Legend of the day: {name}',

    stat_matches:     'Matches simulated',
    stat_winrate:     'Win rate',
    stat_formation:   'Favourite formation',
    stat_seasons:     'Seasons played',
    stat_tss:         'Best TSS',
    stat_pos:         'Best finish',
    stat_perfect:     '30-0-0 achieved',
    stat_carry:       'Players carried over',

    legendsWord:      'legends',
    legendsHint:      'A player rated 90 or above is a legend. Drafting one of his cards ticks it here.',
    noLegends:        'Could not load the legends.',

    seasonsEmpty:     'No season saved yet. Play a full season — it will show up here.',
    seasonsError:     'Could not load your seasons.',
    seasonsHint:      'Only seasons played while signed in are counted.',
    wdl:              '{w}W · {d}D · {l}L',
    pts:              '{n} pts',
    tss:              'TSS {n}',

    err_generic:      'Something went wrong.',
    err_wallet:       'The daily wheel, the streak and the wallet need a database update. Your statistics and your collection work normally.',
    err_spin:         'The spin failed. Please try again.',
    retry:            '↻ Try again',
  },

  ar: {
    hello:            'مرحباً {name}',
    sub_none:         'لم تلعب أي موسم بعد.',
    sub_one:          'موسم واحد ملعوب.',
    sub_many:         '{n} مواسم ملعوبة.',

    spin:             'أدر العجلة',
    spinning:         'العجلة تدور…',
    spun:             'لقد أدرت العجلة اليوم',
    spunHint:         'دورة واحدة في اليوم. عد غداً.',
    hintIdle:         'دورة واحدة في اليوم. السحب يجري على الخادم — لا يمكن الغش.',
    hintMissing:      'العجلة اليومية غير متاحة بعد.',

    prize_reroll:     '+١ محاولة إضافية',
    prize_peek:       '+١ نظرة استباقية',
    prize_icon:       '+١ موسم أسطوري مضمون',
    prize_carry:      'الخانة الرابعة لـ ٢٤ ساعة',
    prize_jackpot:    'أسطورة اليوم مضمونة',
    prize_flair:      'شارة تجميلية',

    // تسميات قصيرة تُعرض مباشرة على العجلة (القطع ≥ ٦٪). القطعة البالغة
    // ١٫٥٪ ضيّقة جداً، فتبقى في الأسطورة أسفل العجلة فقط.
    seg_reroll:       'محاولة',
    seg_peek:         'نظرة',
    seg_icon:         'أسطوري',
    seg_carry:        'خانة ٤',
    seg_jackpot:      'Jackpot',
    legendTitle:      'ما يمكنك ربحه',

    desc_reroll:      'محاولة إضافية، تستعملها في أي درافت.',
    desc_peek:        'اطّلع مسبقاً على ما تُخبئه لك العجلة.',
    desc_icon:        'يفرض موسماً أسطورياً في المركز الذي تختاره.',
    desc_carry:       'احتفظ بـ ٤ لاعبين عوض ٣ في الموسم القادم.',
    desc_jackpot:     '{name} ({rating}) سيكون في درافتك القادم.',
    desc_flair:       'نجمة بجانب اسمك في التصنيفات.',

    converted:        'مخزون «{from}» كان ممتلئاً — تحولت الدورة إلى «{to}» عوض أن تضيع.',
    streak_one:       'يوم',
    streak_many:      'يوم',
    chip_reroll:      'محاولات',
    chip_icon:        'رموز أسطورية',
    chip_peek:        'نظرات',
    chip_carry:       'الخانة الرابعة',
    chip_jackpot:     'أسطورة مضمونة',
    today:            'أسطورة اليوم: {name}',

    stat_matches:     'مباريات مُحاكاة',
    stat_winrate:     'نسبة الفوز',
    stat_formation:   'التشكيلة المفضلة',
    stat_seasons:     'مواسم ملعوبة',
    stat_tss:         'أفضل TSS',
    stat_pos:         'أفضل ترتيب',
    stat_perfect:     '٣٠-٠-٠ المحققة',
    stat_carry:       'لاعبون محتفظ بهم',

    legendsWord:      'أسطورة',
    legendsHint:      'كل لاعب تقييمه ٩٠ فما فوق أسطورة. اختيار إحدى بطاقاته يؤشر عليها هنا.',
    noLegends:        'تعذّر تحميل الأساطير.',

    seasonsEmpty:     'لا موسم محفوظ بعد. العب موسماً كاملاً — سيظهر هنا.',
    seasonsError:     'تعذّر تحميل مواسمك.',
    seasonsHint:      'المواسم الملعوبة بحساب مسجَّل فقط هي المحسوبة.',
    wdl:              '{w} ف · {d} ت · {l} خ',
    pts:              '{n} نقطة',
    tss:              'TSS {n}',

    err_generic:      'حدث خطأ ما.',
    err_wallet:       'العجلة اليومية والسلسلة والمحفظة تحتاج تحديث قاعدة البيانات. إحصائياتك ومجموعتك تعملان بشكل طبيعي.',
    err_spin:         'فشل السحب. أعد المحاولة.',
    retry:            '↻ أعد المحاولة',
  },
};

function t(key, vars) {
  let s = (T[LANG] && T[LANG][key]) || T.fr[key] || key;
  if (vars) {
    for (const k in vars) s = s.split('{' + k + '}').join(vars[k]);
  }
  return s;
}

// ══════════════════════════════════════════════════════════
// DOM
// ══════════════════════════════════════════════════════════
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

const MATCHES_PER_SEASON = 30;

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return d.toLocaleDateString(DATE_LOCALE[LANG] || 'fr-FR', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

function n2(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return String(Math.round(n));
}

// « 3ᵉ » / « 3rd » / « 3 ». Un classement mérite un vrai ordinal :
// « 3th » ferait amateur.
function ordinal(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  if (LANG === 'ar') return String(n);          // le libellé porte déjà le mot « المركز »
  if (LANG !== 'en') return n + 'ᵉ';
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return n + 'th';
  const d = n % 10;
  return n + (d === 1 ? 'st' : d === 2 ? 'nd' : d === 3 ? 'rd' : 'th');
}

// ══════════════════════════════════════════════════════════
// État
// ══════════════════════════════════════════════════════════
let wallet        = null;
let walletMissing = false;
let sessions      = [];
let legends       = [];
let formations    = [];
let streak        = 0;
let spinning      = false;
let rotation      = 0;      // rotation cumulée de la roue, en degrés
// Date « aujourd'hui » SELON LE SERVEUR. Indispensable : Postgres
// horodate last_spin_date en UTC, alors que le navigateur raisonne
// en heure locale. Comparer la date locale à une date UTC ouvre une
// fenêtre (00 h–01 h en UTC+1) où un joueur peut tourner deux fois
// dans la même journée. claim_streak() et spin_daily() renvoient
// donc `today`.
let serverToday   = null;

// ══════════════════════════════════════════════════════════
// Roue
// ══════════════════════════════════════════════════════════
// Segments proportionnels aux probabilités réelles de spin_daily().
// L'ordre et les poids doivent rester synchrones avec la migration.
const SEGMENTS = [
  { key: 'reroll',  pct: 40,  color: '#0A8A48' },
  { key: 'peek',    pct: 22,  color: '#2E6F95' },
  { key: 'icon',    pct: 18,  color: '#D4A017' },
  { key: 'carry',   pct: 12,  color: '#6B4FA0' },
  { key: 'jackpot', pct: 6.5, color: '#C1272D' },
  { key: 'flair',   pct: 1.5, color: '#3A4348' },
];

const SEG_ANGLE = {};
(function computeAngles() {
  let acc = 0;
  for (const s of SEGMENTS) {
    SEG_ANGLE[s.key] = (acc + s.pct / 2) * 3.6;   // centre du segment, en degrés depuis le haut
    acc += s.pct;
  }
})();

function wheelGradient() {
  let acc = 0;
  const stops = SEGMENTS.map((s) => {
    const from = acc;
    acc += s.pct;
    return `${s.color} ${from}% ${acc}%`;
  });
  return `conic-gradient(from 0deg, ${stops.join(', ')})`;
}

function todayISO() {
  const d = new Date();
  const pad = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Repli local : tant que le serveur n'a pas répondu, on fait
// confiance à l'horloge du navigateur.
function today() { return serverToday || todayISO(); }

// Format d'un pourcentage dans la langue courante : 6,5 % (fr), 6.5 % (en),
// ٦٫٥ ٪ (ar). La légende de la roue appelle ceci pour chaque segment.
function fmtPct(n) {
  if (LANG === 'ar') {
    return Number(n).toLocaleString('ar-EG', { maximumFractionDigits: 1 }) + ' ٪';
  }
  if (LANG === 'fr') return String(n).replace('.', ',') + ' %';
  return String(n) + ' %';
}

function canSpin() {
  return !walletMissing && wallet && wallet.last_spin_date !== today();
}

function renderWheel() {
  const host = $('dash-wheel');
  host.innerHTML = '';

  if (walletMissing) {
    host.appendChild(el('p', 'wheel-hint', t('hintMissing')));
    return;
  }

  const spun = wallet && wallet.last_spin_date === today();

  // Série de connexion
  if (streak > 0) {
    const s = el('p', 'wallet-streak');
    s.appendChild(el('span', null, '🔥'));
    s.appendChild(el('b', null, String(streak)));
    s.appendChild(el('span', null, streak > 1 ? t('streak_many') : t('streak_one')));
    host.appendChild(s);
  }

  // La roue
  const stage = el('div', 'wheel-stage');
  const wheel = el('div', 'wheel');
  wheel.style.background = wheelGradient();
  wheel.style.transform  = `rotate(${rotation}deg)`;

  // Libellés directement sur la roue, au centre de chaque segment.
  // Le segment de 1,5 % est trop étroit pour qu'un libellé tienne :
  // on l'omet et il apparaîtra seulement dans la légende en dessous.
  // R = distance radiale du libellé au centre de la roue (px). Doit rester
  // bien à l'intérieur du cercle coloré (rayon = moitié du wheel-stage) :
  // sinon le texte déborde sur les éléments voisins.
  const isMobile = window.matchMedia('(max-width: 560px)').matches;
  const R = isMobile ? 76 : 88;
  for (const s of SEGMENTS) {
    if (s.pct < 6) continue;            // « flair » 1,5 %
    const deg = SEG_ANGLE[s.key];
    const wrap = el('div', 'wheel-label');
    // Position : centré sur (sin·−R, −cos·R) à partir du milieu de la roue,
    // puis rotation locale pour rester horizontal dans le référentiel de
    // la roue (la roue tourne au spin).
    wrap.style.transform =
      `translate(-50%, -50%) rotate(${deg}deg) translate(0, -${R}px)`;
    const inner = el('div', 'wheel-label-inner', t('seg_' + s.key));
    inner.style.transform = `rotate(${-deg}deg)`;
    wrap.appendChild(inner);
    wheel.appendChild(wrap);
  }

  const center = el('div', 'wheel-center', '🎡');
  stage.appendChild(el('div', 'wheel-pointer'));
  stage.appendChild(wheel);
  stage.appendChild(center);
  host.appendChild(stage);

  // Bouton
  const actions = el('div', 'wheel-actions');
  const btn = el('button', 'dash-btn dash-btn-primary', spun ? t('spun') : t('spin'));
  btn.type = 'button';
  btn.disabled = spun || spinning;
  btn.addEventListener('click', onSpin);
  actions.appendChild(btn);
  host.appendChild(actions);

  host.appendChild(el('p', 'wheel-hint', spun ? t('spunHint') : t('hintIdle')));

  // Légende : indique en clair la signification de chaque segment coloré
  // (y compris les 1,5 % qui n'ont pas de libellé sur la roue). Sinon un
  // utilisateur qui découvre la page ne sait pas ce qu'il peut gagner.
  const legend = el('div', 'wheel-legend');
  legend.appendChild(el('p', 'wheel-legend-title', t('legendTitle')));
  const list = el('ul', 'wheel-legend-list');
  for (const s of SEGMENTS) {
    const li = el('li', 'wheel-legend-item');
    const dot = el('span', 'wheel-legend-dot');
    dot.style.background = s.color;
    li.appendChild(dot);
    li.appendChild(el('span', 'wheel-legend-name', t('prize_' + s.key)));
    li.appendChild(el('span', 'wheel-legend-pct', fmtPct(s.pct)));
    list.appendChild(li);
  }
  legend.appendChild(list);
  host.appendChild(legend);

  // Résultat (rempli après un tour)
  host.appendChild(el('div', 'wheel-result'));

  // Portefeuille
  host.appendChild(renderWalletChips());
}

function chip(label, value, hot) {
  const c = el('span', 'wallet-chip' + (Number(value) > 0 && hot ? ' is-hot' : '')
                                     + (Number(value) > 0 ? '' : ' is-empty'));
  c.appendChild(el('span', null, label));
  c.appendChild(el('b', null, String(value)));
  return c;
}

function renderWalletChips() {
  const w = wallet || {};
  const box = el('div', 'dash-wallet');

  box.appendChild(chip(t('chip_reroll'), w.reroll_bank || 0, true));
  box.appendChild(chip(t('chip_icon'), w.icon_pull_tokens || 0, true));
  box.appendChild(chip(t('chip_peek'), w.peek_tokens || 0, false));

  // 4ᵉ slot : on affiche le temps restant plutôt qu'un booléen.
  const until = w.carry_bonus_until ? new Date(w.carry_bonus_until) : null;
  const active = until && until.getTime() > Date.now();
  if (active) {
    const h = Math.ceil((until.getTime() - Date.now()) / 3600000);
    box.appendChild(chip(t('chip_carry'), `${h} h`, true));
  }

  if (w.jackpot_player_id) {
    const name = jackpotName(w.jackpot_player_id);
    box.appendChild(chip(t('chip_jackpot'), name || '★', true));
  }

  if (w.flair) box.appendChild(chip('★', w.flair, true));

  return box;
}

function jackpotName(id) {
  const l = legends.find((x) => x.id === id);
  return l ? l.name : null;
}

async function onSpin() {
  if (spinning || !canSpin()) return;
  spinning = true;

  const host  = $('dash-wheel');
  const btn   = host.querySelector('.wheel-actions button');
  const hint  = host.querySelector('.wheel-hint');
  const wheel = host.querySelector('.wheel');
  if (btn)  { btn.disabled = true; btn.textContent = t('spinning'); }
  if (hint) hint.textContent = t('spinning');

  let res;
  try {
    res = await spinDaily();
  } catch (e) {
    console.error(e);
    spinning = false;
    if (hint) hint.textContent = WALLET_MISSING.test(e.message) ? t('hintMissing') : t('err_spin');
    renderWheel();
    return;
  }

  if (res && res.today) serverToday = res.today;

  if (!res || res.status === 'already_spun') {
    // Le serveur refuse : on aligne le portefeuille affiché sur sa
    // date à lui, sinon le bouton resterait actif à tort (décalage
    // de fuseau) et le joueur cliquerait dans le vide.
    wallet = { ...(wallet || {}), last_spin_date: today() };
    spinning = false;
    renderWheel();
    return;
  }

  // Le serveur a déjà décidé : on anime jusqu'au lot annoncé.
  const prize = res.prize;
  rotateTo(wheel, prize);

  await new Promise((r) => setTimeout(r, 4400));

  if (res.wallet) wallet = { ...(wallet || {}), ...res.wallet };
  if (res.streak) streak = res.streak;
  spinning = false;

  renderWheel();
  showSpinResult(res);
}

function rotateTo(wheel, prizeKey) {
  const center = SEG_ANGLE[prizeKey];
  if (center === undefined || !wheel) return;
  const current = ((rotation % 360) + 360) % 360;
  const target  = ((360 - (center % 360)) % 360);
  let delta = target - current;
  if (delta < 0) delta += 360;
  rotation += 360 * 5 + delta;
  wheel.style.transform = `rotate(${rotation}deg)`;
}

function showSpinResult(res) {
  const host = $('dash-wheel');
  const box  = host.querySelector('.wheel-result');
  if (!box) return;
  box.innerHTML = '';

  box.appendChild(el('p', 'wheel-result-title', t('prize_' + res.prize)));

  let desc = t('desc_' + res.prize);
  if (res.prize === 'jackpot' && res.legend) {
    desc = t('desc_jackpot', { name: res.legend.name, rating: res.legend.overall_rating });
  }
  box.appendChild(el('p', 'wheel-result-body', desc));

  // Cap atteint : le lot d'origine a été converti — jamais perdu.
  if (res.convertedFrom) {
    const p = el('p', 'wheel-result-body');
    p.style.marginTop = '8px';
    p.textContent = t('converted', {
      from: t('prize_' + res.convertedFrom),
      to:   t('prize_' + res.prize),
    });
    box.appendChild(p);
  }

  const lotd = res.legendOfTheDay;
  if (lotd && lotd.name) {
    const p = el('p', 'wheel-result-body');
    p.style.marginTop = '8px';
    p.textContent = t('today', { name: `${lotd.name} · ${lotd.overall_rating}` });
    box.appendChild(p);
  }
}

// ══════════════════════════════════════════════════════════
// Statistiques
// ══════════════════════════════════════════════════════════
function computeStats() {
  const s = {
    seasons: sessions.length,
    matches: sessions.length * MATCHES_PER_SEASON,
    wins: 0, draws: 0, losses: 0,
    formationId: null, formationCount: 0,
    bestTss: null, bestPos: null, perfect: 0, carry: 0,
  };
  const byFormation = new Map();

  for (const row of sessions) {
    s.wins   += Number(row.final_wins)   || 0;
    s.draws  += Number(row.final_draws)  || 0;
    s.losses += Number(row.final_losses) || 0;
    if (row.achieved_30_0_0) s.perfect += 1;
    if (Number(row.carry_count) > 0) s.carry += Number(row.carry_count);

    if (row.formation_id) {
      const n = (byFormation.get(row.formation_id) || 0) + 1;
      byFormation.set(row.formation_id, n);
      if (n > s.formationCount) { s.formationCount = n; s.formationId = row.formation_id; }
    }
    if (Number.isFinite(Number(row.tss))) {
      s.bestTss = s.bestTss === null ? Number(row.tss) : Math.max(s.bestTss, Number(row.tss));
    }
    if (Number.isFinite(Number(row.final_position))) {
      const p = Number(row.final_position);
      s.bestPos = s.bestPos === null ? p : Math.min(s.bestPos, p);
    }
  }

  const played = s.wins + s.draws + s.losses;
  s.winRate = played ? (s.wins / played) * 100 : null;

  const f = formations.find((x) => x.id === s.formationId);
  s.formationName = f ? f.name : null;

  return s;
}

function statCard(value, label, gold, unit) {
  const card = el('div', 'stat-card' + (gold ? ' is-gold' : ''));
  const v = el('div', 'stat-value', value);
  if (unit) v.appendChild(el('small', null, unit));
  card.appendChild(v);
  card.appendChild(el('div', 'stat-label', label));
  return card;
}

function renderStats() {
  const host = $('dash-stats');
  host.innerHTML = '';

  if (!sessions.length) {
    host.appendChild(el('p', 'dash-empty', t('seasonsEmpty')));
    return;
  }

  const s = computeStats();

  host.appendChild(statCard(n2(s.matches), t('stat_matches'), false));
  host.appendChild(statCard(
    s.winRate === null ? '—' : s.winRate.toFixed(1),
    t('stat_winrate'), false, s.winRate === null ? '' : '%'
  ));
  host.appendChild(statCard(s.formationName || '—', t('stat_formation'), false));
  host.appendChild(statCard(n2(s.seasons), t('stat_seasons'), false));
  if (s.bestTss !== null) {
    host.appendChild(statCard(s.bestTss.toFixed(1), t('stat_tss'), true));
  }
  if (s.bestPos !== null) {
    host.appendChild(statCard(ordinal(s.bestPos), t('stat_pos'), false));
  }
  if (s.perfect > 0) {
    host.appendChild(statCard(n2(s.perfect), t('stat_perfect'), true));
  }
}

// ══════════════════════════════════════════════════════════
// Collection de légendes
// ══════════════════════════════════════════════════════════
function renderLegends() {
  const host = $('dash-legends');
  host.innerHTML = '';

  if (!legends.length) {
    host.appendChild(el('p', 'dash-error', t('noLegends')));
    return;
  }

  // Un même joueur existe dans plusieurs saisons (donc plusieurs
  // lignes) : on ne montre qu'une carte, la mieux notée.
  const groups = new Map();
  for (const l of legends) {
    const g = groups.get(l.name);
    if (!g) groups.set(l.name, [l]);
    else g.push(l);
  }

  // Joueurs effectivement draftés, tous drafts confondus.
  const drafted = new Set();
  for (const row of sessions) {
    const xi = Array.isArray(row.selected_xi) ? row.selected_xi : [];
    for (const pick of xi) {
      if (pick && pick.player_id) drafted.add(pick.player_id);
    }
  }

  let got = 0;
  const cards = [];

  for (const [, group] of groups) {
    const best = group.reduce((a, b) =>
      (Number(b.overall_rating) || 0) > (Number(a.overall_rating) || 0) ? b : a);
    const owned = group.some((l) => drafted.has(l.id));
    if (owned) got += 1;

    const season = best.seasons && (best.seasons.label || best.seasons.year_start);
    const team   = best.seasons && best.seasons.teams;

    const card = el('li', 'collect-card' + (owned ? ' got' : ''));
    card.appendChild(el('div', 'collect-rating', String(best.overall_rating)));
    card.appendChild(el('div', 'collect-name', best.name));
    card.appendChild(el('div', 'collect-meta',
      `${best.position || ''}${team ? ' · ' + (team.short_name || team.name) : ''}`));
    if (owned) card.appendChild(el('div', 'collect-check', '✓'));
    card.title = season ? `${best.name} — ${season}` : best.name;
    cards.push({ card, rating: Number(best.overall_rating) || 0, name: best.name, owned });
  }

  cards.sort((a, b) => (b.rating - a.rating) || a.name.localeCompare(b.name));

  // Barre de progression
  const bar = el('div', 'collect-bar');
  const track = el('div', 'collect-track');
  const fill = el('div', 'collect-fill');
  track.appendChild(fill);

  const count = el('span', 'collect-count');
  count.appendChild(el('b', null, String(got)));
  count.appendChild(document.createTextNode(` / ${cards.length} ${t('legendsWord')}`));
  bar.appendChild(track);
  bar.appendChild(count);
  host.appendChild(bar);

  const list = el('ul', 'collect-grid');
  for (const c of cards) list.appendChild(c.card);
  host.appendChild(list);

  requestAnimationFrame(() => {
    fill.style.width = (cards.length ? (got / cards.length) * 100 : 0) + '%';
  });

  host.appendChild(el('p', 'dash-empty', t('legendsHint')));
}

// ══════════════════════════════════════════════════════════
// Mes saisons
// ══════════════════════════════════════════════════════════
function renderSeasons() {
  const host = $('dash-seasons');
  host.innerHTML = '';

  if (!sessions.length) {
    const p = el('p', 'dash-empty', t('seasonsEmpty'));
    host.appendChild(p);
    host.appendChild(el('p', 'dash-empty', t('seasonsHint')));
    return;
  }

  const list = el('ul', 'dash-seasons-list');

  for (const row of sessions) {
    const li = el('li');
    const b = el('button', 'dash-season');
    b.type = 'button';

    const top = el('div', 'dash-season-top');
    top.appendChild(el('span', 'dash-season-date', fmtDate(row.created_at)));

    const badges = el('span', 'dash-season-badges');
    if (row.achieved_30_0_0) {
      badges.appendChild(el('span', 'dash-season-badge gold', '30-0-0'));
    }
    if (Number(row.carry_count) > 0) {
      badges.appendChild(el('span', 'dash-season-badge', `🛡 +${row.carry_count}`));
    }
    if (badges.childNodes.length) top.appendChild(badges);
    b.appendChild(top);

    const line = el('div', 'dash-season-line');
    const w = el('b', null, t('wdl', {
      w: n2(row.final_wins), d: n2(row.final_draws), l: n2(row.final_losses),
    }));
    line.appendChild(w);
    if (Number.isFinite(Number(row.points))) {
      line.appendChild(document.createTextNode(' · ' + t('pts', { n: n2(row.points) })));
    }
    if (Number.isFinite(Number(row.final_position))) {
      line.appendChild(document.createTextNode(' · ' + ordinal(row.final_position)));
    }
    if (Number.isFinite(Number(row.tss))) {
      line.appendChild(document.createTextNode(' · ' + t('tss', { n: Number(row.tss).toFixed(1) })));
    }
    b.appendChild(line);

    b.addEventListener('click', () => {
      window.location.href = '/s/' + encodeURIComponent(row.id);
    });

    li.appendChild(b);
    list.appendChild(li);
  }

  host.appendChild(list);
}

// ══════════════════════════════════════════════════════════
// Bandeau d'erreur
// ══════════════════════════════════════════════════════════
function setNotice(text) {
  const box = $('dash-notice');
  if (!box) return;
  box.innerHTML = '';
  if (!text) { box.classList.add('hidden'); return; }
  box.textContent = text;
  box.classList.remove('hidden');
}

// ══════════════════════════════════════════════════════════
// Rendu complet
// ══════════════════════════════════════════════════════════
function renderAll() {
  renderWheel();
  renderStats();
  renderLegends();
  renderSeasons();
  setNotice(walletMissing ? t('err_wallet') : '');
}

function renderHeader() {
  const u = getUser();
  const name = (u && (u.user_metadata && u.user_metadata.username)) || (u && u.email) || '—';
  $('dash-hello').textContent = t('hello', { name });

  const sub = sessions.length === 0 ? t('sub_none')
            : sessions.length === 1 ? t('sub_one')
            : t('sub_many', { n: String(sessions.length) });
  $('dash-sub').textContent = sub;
}

// ══════════════════════════════════════════════════════════
// Chargement
// ══════════════════════════════════════════════════════════
async function load() {
  const uid = getUser() && getUser().id;
  if (!uid) return;

  // 1. Série du jour. Crée la ligne de portefeuille au passage et
  //    révèle si 005 n'est pas appliquée.
  try {
    const r = await claimStreak();
    if (r && Number.isFinite(Number(r.streak_count))) streak = Number(r.streak_count);
    if (r && r.today) serverToday = r.today;
  } catch (e) {
    if (WALLET_MISSING.test(e.message)) walletMissing = true;
    else console.error(e);
  }

  // 2. Le reste, en parallèle : un bloc cassé n'empêche pas les autres.
  const [wRes, sRes, lRes, fRes] = await Promise.allSettled([
    walletMissing ? Promise.resolve(null) : fetchMyWallet(uid),
    fetchMySessionsWithXI(uid),
    fetchLegends(),
    fetchFormations(),
  ]);

  if (wRes.status === 'fulfilled') wallet = wRes.value;
  else if (WALLET_MISSING.test(String(wRes.reason && wRes.reason.message))) walletMissing = true;
  else console.error(wRes.reason);

  if (sRes.status === 'fulfilled') sessions = sRes.value || [];
  else console.error(sRes.reason);

  if (lRes.status === 'fulfilled') legends = lRes.value || [];
  else console.error(lRes.reason);

  if (fRes.status === 'fulfilled') formations = fRes.value || [];
  else console.error(fRes.reason);

  renderHeader();
  renderAll();

  if (sRes.status === 'rejected') {
    $('dash-seasons').innerHTML = '';
    $('dash-seasons').appendChild(el('p', 'dash-error', t('seasonsError')));
  }
}

// ══════════════════════════════════════════════════════════
// Démarrage
// ══════════════════════════════════════════════════════════
function gate() {
  if (isLogged()) {
    show('dash-loading', false);
    show('dash-gate', false);
    show('dash-app', true);
    load().catch((e) => {
      console.error(e);
      setNotice(t('err_generic'));
    });
  } else {
    show('dash-loading', false);
    show('dash-app', false);
    show('dash-gate', true);
  }
}

function boot() {
  LANG = detectLang();

  // pages.js applique la langue sur son propre écouteur (sur
  // l'élément .doc-lang) ; le nôtre, sur document, part donc
  // après lui → on relit la langue et on re-rend.
  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest && e.target.closest('.doc-lang button[data-lang]');
    if (!btn) return;
    setTimeout(() => {
      LANG = detectLang();
      if (!isLogged()) return;
      renderHeader();
      renderAll();
    }, 0);
  });

  const out = $('dash-logout');
  if (out) {
    out.addEventListener('click', async () => {
      try { await logout(); } catch { /* on redirige quand même */ }
      window.location.href = '/';
    });
  }

  // Le sélecteur de langue des pages statiques n'existe que si
  // pages.js est chargé ; on garde aussi documentElement.dir à jour.
  const syncDir = () => {
    document.documentElement.dir = LANG === 'ar' ? 'rtl' : 'ltr';
  };
  syncDir();

  gate();
  onChange(gate);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
