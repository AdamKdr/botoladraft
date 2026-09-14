// auth-ui.js — interface des comptes : pastille compte, modale
// connexion / inscription / mot de passe oublié / profil, et la carte
// « revendique ta saison » de l'écran de résultats.
//
// Le markup est injecté par JS ; les textes sont trilingues (fr/en/ar)
// et suivent la langue du jeu (clé localStorage « 30-0-0.lang »).

import * as auth from './auth.js';
import { isUsernameAvailable, fetchMySessions } from './database.js';
import { showToast } from './toast.js';

// ─── i18n ─────────────────────────────────────────────────
const STR = {
  fr: {
    chip_login: 'Connexion',
    login_title: 'Connexion',
    signup_title: 'Créer un compte',
    account_title: 'Mon compte',
    forgot_title: 'Mot de passe oublié',
    email: 'E-mail',
    password: 'Mot de passe',
    username: 'Pseudo',
    username_hint: '3 à 20 caractères — c\'est le nom affiché dans les classements.',
    login_btn: 'Se connecter',
    signup_btn: 'Créer mon compte',
    send_btn: 'Envoyer le lien',
    logout_btn: 'Se déconnecter',
    to_signup: 'Pas encore de compte ? Crée-en un',
    to_login: 'J\'ai déjà un compte',
    to_forgot: 'Mot de passe oublié ?',
    back: '← Retour',
    err_invalid: 'E-mail ou mot de passe incorrect.',
    err_not_confirmed: 'Confirme d\'abord ton adresse e-mail (vérifie ta boîte mail).',
    err_rate: 'Trop de tentatives — réessaie dans un instant.',
    err_email_taken: 'Un compte existe déjà avec cet e-mail.',
    err_username_taken: 'Ce pseudo est déjà pris — choisis-en un autre.',
    err_validation: 'Vérifie les champs du formulaire.',
    err_network: 'Connexion impossible — réessaie.',
    info_check_email: 'Compte créé ! Vérifie ta boîte mail pour le confirmer, puis connecte-toi.',
    info_reset_sent: 'Si un compte existe avec cet e-mail, un lien de réinitialisation vient d\'être envoyé.',
    toast_welcome: 'Bienvenue, {name} !',
    toast_logged_out: 'Déconnecté — tes saisons ne seront plus enregistrées.',
    logged_as: 'Connecté en tant que',
    go_dashboard: 'Ouvrir mon espace compte',
    claim_title: 'Enregistre ta saison',
    claim_body: 'Crée un compte pour ajouter cette saison au classement et obtenir ton lien de partage.',
    claim_btn: 'Créer mon compte',
    view_leaderboard: 'Voir le classement',
    saved_as: 'Saison enregistrée dans le classement — {name}',
    // « Mes saisons » : historique du compte, dans la modale.
    my_seasons:      'Mes saisons',
    seasons_loading: 'Chargement…',
    seasons_empty:   'Aucune saison enregistrée pour l\'instant.',
    seasons_error:   'Impossible de charger tes saisons.',
    seasons_retry:   'Réessayer',
    seasons_wdl:     '{w}V · {d}N · {l}D',
    seasons_pts:     '{n} pts',
    seasons_pos:     '#{n}',
    seasons_tss:     'TSS {n}',
    seasons_open:    'Revoir cette saison',
  },
  en: {
    chip_login: 'Log in',
    login_title: 'Log in',
    signup_title: 'Create an account',
    account_title: 'My account',
    forgot_title: 'Forgot password',
    email: 'Email',
    password: 'Password',
    username: 'Username',
    username_hint: '3–20 characters — the name shown on the leaderboards.',
    login_btn: 'Log in',
    signup_btn: 'Create my account',
    send_btn: 'Send reset link',
    logout_btn: 'Log out',
    to_signup: 'No account yet? Create one',
    to_login: 'I already have an account',
    to_forgot: 'Forgot your password?',
    back: '← Back',
    err_invalid: 'Wrong email or password.',
    err_not_confirmed: 'Please confirm your email address first (check your inbox).',
    err_rate: 'Too many attempts — try again in a moment.',
    err_email_taken: 'An account already exists with this email.',
    err_username_taken: 'That username is taken — pick another one.',
    err_validation: 'Check the form fields.',
    err_network: 'Connection failed — try again.',
    info_check_email: 'Account created! Check your inbox to confirm it, then log in.',
    info_reset_sent: 'If an account exists with this email, a reset link has just been sent.',
    toast_welcome: 'Welcome back, {name}!',
    toast_logged_out: 'Logged out — your seasons will no longer be saved.',
    logged_as: 'Signed in as',
    go_dashboard: 'Open my account page',
    claim_title: 'Save your season',
    claim_body: 'Create an account to add this season to the leaderboard and get your share link.',
    claim_btn: 'Create my account',
    view_leaderboard: 'View leaderboard',
    saved_as: 'Season saved to the leaderboard — {name}',
    my_seasons:      'My seasons',
    seasons_loading: 'Loading…',
    seasons_empty:   'No saved season yet.',
    seasons_error:   'Could not load your seasons.',
    seasons_retry:   'Retry',
    seasons_wdl:     '{w}W · {d}D · {l}L',
    seasons_pts:     '{n} pts',
    seasons_pos:     '#{n}',
    seasons_tss:     'TSS {n}',
    seasons_open:    'Reopen this season',
  },
  ar: {
    chip_login: 'دخول',
    login_title: 'تسجيل الدخول',
    signup_title: 'إنشاء حساب',
    account_title: 'حسابي',
    forgot_title: 'استعادة كلمة المرور',
    email: 'البريد الإلكتروني',
    password: 'كلمة المرور',
    username: 'اسم اللاعب',
    username_hint: 'من 3 إلى 20 حرفاً — الاسم الذي يظهر في التصنيفات.',
    login_btn: 'دخول',
    signup_btn: 'إنشاء حسابي',
    send_btn: 'أرسل الرابط',
    logout_btn: 'تسجيل الخروج',
    to_signup: 'ليس لديك حساب؟ أنشئ واحداً',
    to_login: 'لدي حساب بالفعل',
    to_forgot: 'نسيت كلمة المرور؟',
    back: '← رجوع',
    err_invalid: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
    err_not_confirmed: 'أكّد بريدك الإلكتروني أولاً (تحقق من بريدك).',
    err_rate: 'محاولات كثيرة — أعد المحاولة بعد قليل.',
    err_email_taken: 'يوجد حساب بهذا البريد الإلكتروني.',
    err_username_taken: 'هذا الاسم محجوز — اختر اسماً آخر.',
    err_validation: 'تحقق من حقول النموذج.',
    err_network: 'تعذّر الاتصال — أعد المحاولة.',
    info_check_email: 'تم إنشاء الحساب! تحقق من بريدك لتأكيده ثم سجّل الدخول.',
    info_reset_sent: 'إذا كان هناك حساب بهذا البريد، فقد أُرسل رابط إعادة التعيين.',
    toast_welcome: 'مرحباً {name}!',
    toast_logged_out: 'تم تسجيل الخروج — لن تُحفظ مواسمك بعد الآن.',
    logged_as: 'مسجّل الدخول باسم',
    go_dashboard: 'افتح صفحة حسابي',
    claim_title: 'احفظ موسمك',
    claim_body: 'أنشئ حساباً لإضافة هذا الموسم إلى التصنيف والحصول على رابط المشاركة.',
    claim_btn: 'أنشئ حسابي',
    view_leaderboard: 'عرض التصنيف',
    saved_as: 'تم حفظ الموسم في التصنيف — {name}',
    my_seasons:      'مواسمي',
    seasons_loading: 'جارٍ التحميل…',
    seasons_empty:   'لا يوجد موسم محفوظ بعد.',
    seasons_error:   'تعذّر تحميل مواسمك.',
    seasons_retry:   'أعد المحاولة',
    seasons_wdl:     'فوز {w} · تعادل {d} · خسارة {l}',
    seasons_pts:     '{n} نقطة',
    seasons_pos:     '#{n}',
    seasons_tss:     'TSS {n}',
    seasons_open:    'إعادة فتح هذا الموسم',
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

// ─── DOM : pastille compte + modale (injectées) ───────────
let chip, modal, card;
let views = {};       // { login, signup, forgot, account }
let msgEl;            // zone message (erreur / info) dans la carte
let adminLink;        // lien « Admin » (visible seulement si le jeton porte le rôle)

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

function buildDOM() {
  // Pastille (coin haut-droit, sous les modales)
  chip = el('button', 'account-chip');
  chip.setAttribute('aria-haspopup', 'dialog');
  chip.addEventListener('click', () => {
    openAuth(auth.isLogged() ? 'account' : 'login');
  });
  document.body.appendChild(chip);

  // Raccourci vers le tableau de bord. Le lien est injecté pour tout
  // le monde mais reste masqué tant que le jeton ne porte pas le rôle
  // admin ; il n'est référencé dans aucun pied de page ni sitemap.
  // (La sécurité réelle est côté serveur : la RPC refuse les autres.)
  adminLink = el('a', 'admin-link hidden', '⚙ Admin');
  // Idem : /admin est servi directement, /admin.html redirigerait en 307.
  adminLink.href = '/admin';
  adminLink.title = 'Administration';
  document.body.appendChild(adminLink);

  // Modale
  modal = el('div', 'auth-modal');
  modal.id = 'auth-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');

  card = el('div', 'auth-card');
  const x = el('button', 'auth-x', '✕');
  x.setAttribute('aria-label', 'Fermer');
  x.addEventListener('click', () => closeAuth());
  card.appendChild(x);

  msgEl = el('div', 'auth-msg hidden');
  card.appendChild(msgEl);

  views.login   = buildLoginView();
  views.signup  = buildSignupView();
  views.forgot  = buildForgotView();
  views.account = buildAccountView();
  for (const v of Object.values(views)) card.appendChild(v);

  modal.appendChild(card);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeAuth(); });
  document.body.appendChild(modal);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('show')) closeAuth();
  });

  renderChip();
}

// ─── Vues ─────────────────────────────────────────────────
function field(labelText, inputAttrs) {
  const wrap = el('label', 'auth-field');
  wrap.appendChild(el('span', 'auth-label', labelText));
  const input = el('input', 'auth-input');
  for (const [k, v] of Object.entries(inputAttrs)) input.setAttribute(k, v);
  wrap.appendChild(input);
  return { wrap, input };
}

function linkBtn(text, onClick) {
  const b = el('button', 'auth-link', text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

function buildLoginView() {
  const v = el('div', 'auth-view');
  v.appendChild(el('h3', 'auth-title', t('login_title')));
  const email = field(t('email'), { type: 'email', autocomplete: 'email', required: '' });
  const pass  = field(t('password'), { type: 'password', autocomplete: 'current-password', required: '' });
  const form  = el('form');
  form.appendChild(email.wrap);
  form.appendChild(pass.wrap);
  const submit = el('button', 'btn-primary auth-submit', t('login_btn'));
  submit.type = 'submit';
  form.appendChild(submit);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    setMsg();
    submit.disabled = true;
    try {
      const user = await auth.login(email.input.value.trim(), pass.input.value);
      // Ordre volontaire : « logged-in » AVANT closeAuth(). Sur un
      // succès, closeAuth() émet « auth-closed », dont le rôle est
      // d'annuler un enchaînement abandonné — émis en premier il
      // annulerait celui qu'on est justement en train de réussir.
      document.dispatchEvent(new CustomEvent('30-0-0:logged-in'));
      closeAuth();
      showToast(t('toast_welcome').replace('{name}', user.user_metadata?.username || user.email));
    } catch (err) {
      setMsg(mapError(err), 'error');
    } finally {
      submit.disabled = false;
    }
  });
  v.appendChild(form);
  const links = el('div', 'auth-links');
  links.appendChild(linkBtn(t('to_signup'), () => showView('signup')));
  links.appendChild(linkBtn(t('to_forgot'), () => showView('forgot')));
  v.appendChild(links);
  return v;
}

function buildSignupView() {
  const v = el('div', 'auth-view');
  v.appendChild(el('h3', 'auth-title', t('signup_title')));
  const user  = field(t('username'), { type: 'text', maxlength: '20', autocomplete: 'username', required: '' });
  const email = field(t('email'), { type: 'email', autocomplete: 'email', required: '' });
  const pass  = field(t('password'), { type: 'password', autocomplete: 'new-password', minlength: '6', required: '' });
  const form  = el('form');
  form.appendChild(user.wrap);
  form.appendChild(email.wrap);
  form.appendChild(pass.wrap);
  v.appendChild(el('p', 'auth-hint', t('username_hint')));
  const submit = el('button', 'btn-primary auth-submit', t('signup_btn'));
  submit.type = 'submit';
  form.appendChild(submit);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    setMsg();
    const username = user.input.value.trim();
    if (!auth.validUsername(username) || !auth.validEmail(email.input.value) || !auth.validPassword(pass.input.value)) {
      return setMsg(t('err_validation'), 'error');
    }
    submit.disabled = true;
    try {
      // Pré-vérification du pseudo (le trigger SQL reste le garde-fou)
      const available = await isUsernameAvailable(username).catch(() => true);
      if (!available) return setMsg(t('err_username_taken'), 'error');
      const { needsConfirmation } = await auth.signup({
        email:    email.input.value.trim(),
        password: pass.input.value,
        username,
      });
      if (needsConfirmation) {
        setMsg(t('info_check_email'), 'info');
        form.reset();
      } else {
        // Session obtenue directement (confirmation e-mail désactivée) :
        // on enchaîne sur la roue. Même ordre que pour la connexion —
        // « logged-in » avant closeAuth().
        document.dispatchEvent(new CustomEvent('30-0-0:logged-in'));
        closeAuth();
        showToast(t('toast_welcome').replace('{name}', username));
      }
    } catch (err) {
      setMsg(mapError(err), 'error');
    } finally {
      submit.disabled = false;
    }
  });
  v.appendChild(form);
  const links = el('div', 'auth-links');
  links.appendChild(linkBtn(t('to_login'), () => showView('login')));
  v.appendChild(links);
  return v;
}

function buildForgotView() {
  const v = el('div', 'auth-view');
  v.appendChild(el('h3', 'auth-title', t('forgot_title')));
  const email = field(t('email'), { type: 'email', autocomplete: 'email', required: '' });
  const form  = el('form');
  form.appendChild(email.wrap);
  const submit = el('button', 'btn-primary auth-submit', t('send_btn'));
  submit.type = 'submit';
  form.appendChild(submit);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    setMsg();
    if (!auth.validEmail(email.input.value)) return setMsg(t('err_validation'), 'error');
    submit.disabled = true;
    try {
      await auth.requestPasswordReset(email.input.value.trim());
      setMsg(t('info_reset_sent'), 'info');
    } catch (err) {
      setMsg(mapError(err), 'error');
    } finally {
      submit.disabled = false;
    }
  });
  v.appendChild(form);
  const links = el('div', 'auth-links');
  links.appendChild(linkBtn(t('back'), () => showView('login')));
  v.appendChild(links);
  return v;
}

// ─── « Mes saisons » ─────────────────────────────────────
// Historique des saisons du compte. Chaque ligne rouvre l'écran de
// résultats complet (XI, stats, lien de partage) — c'est le même
// chemin de réhydratation qu'un lien /s/<id>, donc zéro code en
// double et un rendu identique.
//
// auth-ui n'importe PAS share.js : ui.js → auth-ui.js → share.js →
// ui.js serait un cycle d'imports. On passe par un événement, comme
// le fait déjà le bouton « Voir le classement » ; main.js écoute et
// appelle openSeasonById().
const DATE_LOCALE = { fr: 'fr-FR', en: 'en-GB', ar: 'ar-MA' };

// Rechargement borné : la modale s'ouvre souvent juste pour vérifier
// son pseudo, inutile de rejouer la requête à chaque fois.
let seasonsCache = { userId: null, at: 0 };

function fmtDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleDateString(DATE_LOCALE[currentLang()] || 'fr-FR', {
      day: '2-digit', month: 'short', year: 'numeric',
    });
  } catch { /* navigateur sans ICU complet */ }
  return String(iso).slice(0, 10);
}

function buildMySeasonsSection() {
  const box  = el('section', 'my-seasons');
  const list = el('div', 'my-seasons-list');
  box.appendChild(el('h4', 'my-seasons-title', t('my_seasons')));
  box.appendChild(list);
  box._load = () => loadMySeasons(list);
  return box;
}

async function loadMySeasons(list) {
  const u = auth.getUser();
  list.className = 'my-seasons-list';
  list.innerHTML = '';
  if (!u) return;

  list.appendChild(el('p', 'my-seasons-note', t('seasons_loading')));

  let rows;
  try {
    rows = await fetchMySessions(u.id);
  } catch (e) {
    console.warn('Mes saisons :', e && e.message);
    list.innerHTML = '';
    list.appendChild(el('p', 'my-seasons-note my-seasons-error', t('seasons_error')));
    const retry = el('button', 'auth-link', t('seasons_retry'));
    retry.type = 'button';
    retry.addEventListener('click', () => loadMySeasons(list));
    list.appendChild(retry);
    return;
  }

  list.innerHTML = '';
  if (!Array.isArray(rows) || rows.length === 0) {
    list.appendChild(el('p', 'my-seasons-note', t('seasons_empty')));
    return;
  }
  for (const row of rows) list.appendChild(seasonRow(row));
}

function seasonRow(row) {
  const w   = row.final_wins  || 0;
  const d   = row.final_draws || 0;
  const l   = row.final_losses || 0;
  // `points` n'existe qu'après 002 : recalcul de sécurité, comme share.js.
  const pts = Number.isFinite(row.points) ? row.points : (w * 3 + d);
  const tss = Number(row.tss);

  const item = el('div', 'my-season');
  item.setAttribute('role', 'button');
  item.tabIndex = 0;
  item.title = t('seasons_open');

  const top = el('div', 'my-season-top');
  top.appendChild(el('span', 'my-season-date', fmtDate(row.created_at)));
  const badges = el('span', 'my-season-badges');
  if (row.achieved_30_0_0) badges.appendChild(el('span', 'my-season-badge gold', '🏆 30-0-0'));
  if (row.carry_count)     badges.appendChild(el('span', 'my-season-badge', `🛡 +${row.carry_count}`));
  top.appendChild(badges);
  item.appendChild(top);

  const line = el('div', 'my-season-line');
  const seg = (text, cls) => line.appendChild(el('span', cls, text));
  seg(t('seasons_wdl').replace('{w}', w).replace('{d}', d).replace('{l}', l), 'my-season-wdl');
  seg('·', 'my-season-dot');
  seg(t('seasons_pts').replace('{n}', pts), 'my-season-pts');
  if (row.final_position) {
    seg('·', 'my-season-dot');
    seg(t('seasons_pos').replace('{n}', row.final_position), 'my-season-pos');
  }
  if (tss > 0) {
    seg('·', 'my-season-dot');
    seg(t('seasons_tss').replace('{n}', tss.toFixed(1)), 'my-season-tss');
  }
  item.appendChild(line);

  const open = () => {
    closeAuth();
    document.dispatchEvent(
      new CustomEvent('30-0-0:open-season', { detail: { id: row.id } })
    );
  };
  item.addEventListener('click', open);
  item.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
  });
  return item;
}

function buildAccountView() {
  const v = el('div', 'auth-view');
  v.appendChild(el('h3', 'auth-title', t('account_title')));
  const who = el('p', 'auth-who');
  v.appendChild(who);
  const mail = el('p', 'auth-who auth-who-mail');
  v.appendChild(mail);

  // L'espace compte (roue, stats, collection) est une page à part :
  // cette modale ne garde que l'essentiel, le reste vit sur /dashboard.
  const dash = el('a', 'btn-secondary auth-submit auth-dash-link', t('go_dashboard'));
  dash.href = '/dashboard';
  v.appendChild(dash);

  const seasons = buildMySeasonsSection();
  v.appendChild(seasons);
  const out = el('button', 'btn-secondary auth-submit', t('logout_btn'));
  out.type = 'button';
  out.addEventListener('click', async () => {
    await auth.logout();
    closeAuth();
    showToast(t('toast_logged_out'));
  });
  v.appendChild(out);
  v._sync = () => {
    const u = auth.getUser();
    who.textContent  = u ? `${t('logged_as')} ${u.user_metadata?.username || ''}` : '';
    mail.textContent = u ? u.email : '';
    // Au maximum une requête toutes les 30 s (ou à chaque changement
    // de compte) : la modale s'ouvre souvent juste pour le pseudo.
    const now = Date.now();
    if (u && (seasonsCache.userId !== u.id || now - seasonsCache.at > 30000)) {
      seasonsCache = { userId: u.id, at: now };
      seasons._load();
    }
  };
  return v;
}

// ─── Messages d'erreur ────────────────────────────────────
function mapError(err) {
  const code = err && (err.code || err.rawError || '');
  const msg  = String(err && err.message || '');
  if (/invalid_credentials|Invalid username or password/i.test(msg + code)) return t('err_invalid');
  if (/email_not_confirmed/i.test(msg + code))                               return t('err_not_confirmed');
  if (/rate|too many|over_request/i.test(msg + code))                        return t('err_rate');
  if (/user_already_exists|already registered|duplicate key/i.test(msg + code)) return t('err_email_taken');
  if (/Database error saving/i.test(msg))                                    return t('err_username_taken');
  if (/failed to fetch|networkerror|load failed/i.test(msg))                 return t('err_network');
  return msg || t('err_network');
}

function setMsg(text, kind) {
  if (!text) { msgEl.classList.add('hidden'); msgEl.textContent = ''; return; }
  msgEl.textContent = text;
  msgEl.className = 'auth-msg ' + (kind === 'info' ? 'auth-msg-info' : 'auth-msg-error');
}

// ─── Ouverture / fermeture / rendu ────────────────────────
function showView(name) {
  setMsg();
  for (const [k, v] of Object.entries(views)) v.classList.toggle('hidden', k !== name);
  if (views[name] && views[name]._sync) views[name]._sync();
  // Arabe : la carte passe en RTL
  const isAr = currentLang() === 'ar';
  card.setAttribute('dir', isAr ? 'rtl' : 'ltr');
  card.setAttribute('lang', currentLang());
}

export function openAuth(view = 'login') {
  if (!modal) return;
  modal.classList.add('show');
  showView(view);
}

export function closeAuth() {
  if (modal) modal.classList.remove('show');
  // Fermeture sans session : main.js annule l'enchaînement « Tourne la
  // roue », sinon un login ultérieur (via la pastille) lancerait un
  // draft que le joueur n'a pas demandé.
  document.dispatchEvent(new CustomEvent('30-0-0:auth-closed'));
}

function renderChip() {
  const u = auth.getUser();
  if (adminLink) adminLink.classList.toggle('hidden', !auth.isAdmin());
  if (u) {
    const name = u.user_metadata?.username || '👤';
    chip.textContent = '👤 ' + name;
    chip.classList.add('logged');
    chip.title = t('account_title');
  } else {
    chip.textContent = '👤 ' + t('chip_login');
    chip.classList.remove('logged');
    chip.title = t('login_title');
  }
}

// ─── Cartes de l'écran résultats ──────────────────────────
// Après une saison : inciter à créer un compte (si anonyme),
// ou confirmer l'enregistrement au pseudo du joueur connecté.
export function buildResultsAuthCard() {
  const u = auth.getUser();
  if (u) {
    const line = el('p', 'saved-as-line');
    line.textContent = t('saved_as').replace('{name}', u.user_metadata?.username || u.email);
    return line;
  }
  const card = el('div', 'claim-card');
  const isAr = currentLang() === 'ar';
  card.setAttribute('dir', isAr ? 'rtl' : 'ltr');
  card.appendChild(el('h4', 'claim-title', t('claim_title')));
  card.appendChild(el('p', 'claim-body', t('claim_body')));
  const actions = el('div', 'claim-actions');
  const signup  = el('button', 'btn-primary', t('claim_btn'));
  signup.type = 'button';
  signup.addEventListener('click', () => openAuth('signup'));
  const lb = el('button', 'btn-secondary', t('view_leaderboard'));
  lb.type = 'button';
  lb.addEventListener('click', () => {
    document.dispatchEvent(new CustomEvent('30-0-0:open-leaderboard'));
  });
  actions.appendChild(signup);
  actions.appendChild(lb);
  card.appendChild(actions);
  return card;
}

// ─── Init ─────────────────────────────────────────────────
export function initAuthUI() {
  buildDOM();
  auth.onChange(renderChip);
}
