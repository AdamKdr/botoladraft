// auth-ui.js — interface des comptes : pastille compte, modale
// connexion / inscription / mot de passe oublié / profil, et la carte
// « revendique ta saison » de l'écran de résultats.
//
// Le markup est injecté par JS ; les textes sont trilingues (fr/en/ar)
// et suivent la langue du jeu (clé localStorage « 30-0-0.lang »).

import * as auth from './auth.js';
import { isUsernameAvailable } from './database.js';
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
    toast_logged_out: 'Déconnecté — tes prochaines saisons seront anonymes.',
    logged_as: 'Connecté en tant que',
    claim_title: 'Ta saison est enregistrée !',
    claim_body: 'Elle apparaît dans le classement en tant que « Anonyme ». Crée un compte pour signer tes prochaines saisons de ton pseudo.',
    claim_btn: 'Créer mon compte',
    view_leaderboard: 'Voir le classement',
    saved_as: 'Saison enregistrée dans le classement — {name}',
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
    toast_logged_out: 'Logged out — your next seasons will be anonymous.',
    logged_as: 'Signed in as',
    claim_title: 'Your season is saved!',
    claim_body: 'It shows on the leaderboard as "Anonymous". Create an account to sign your future seasons with your username.',
    claim_btn: 'Create my account',
    view_leaderboard: 'View leaderboard',
    saved_as: 'Season saved to the leaderboard — {name}',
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
    toast_logged_out: 'تم تسجيل الخروج — مواسمك القادمة ستكون مجهولة.',
    logged_as: 'مسجّل الدخول باسم',
    claim_title: 'تم تسجيل موسمك!',
    claim_body: 'يظهر موسمك في التصنيف باسم «مجهول». أنشئ حساباً لتوقيع مواسمك القادمة باسمك.',
    claim_btn: 'أنشئ حسابي',
    view_leaderboard: 'عرض التصنيف',
    saved_as: 'تم حفظ الموسم في التصنيف — {name}',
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
  adminLink.href = 'admin.html';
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

function buildAccountView() {
  const v = el('div', 'auth-view');
  v.appendChild(el('h3', 'auth-title', t('account_title')));
  const who = el('p', 'auth-who');
  v.appendChild(who);
  const mail = el('p', 'auth-who auth-who-mail');
  v.appendChild(mail);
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
