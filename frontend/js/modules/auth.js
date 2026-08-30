// auth.js — comptes joueurs via Supabase Auth (GoTrue), en REST pur.
// Pas de SDK : cohérent avec database.js, et facile à simuler pour les tests.
//
// Endpoints utilisés :
//   POST /auth/v1/signup                      — inscription
//   POST /auth/v1/token?grant_type=password   — connexion
//   POST /auth/v1/token?grant_type=refresh_token — renouvellement du jeton
//   GET  /auth/v1/user                        — profil du compte
//   POST /auth/v1/logout                      — déconnexion
//   POST /auth/v1/recover                     — mot de passe oublié

import { SUPABASE_PROJECT_URL, SUPABASE_ANON_KEY } from './config.js';

const AUTH_URL    = SUPABASE_PROJECT_URL + '/auth/v1';
const STORAGE_KEY = '30-0-0.auth.v1';
const REFRESH_MARGIN_MS = 60_000; // rafraîchir 60 s avant l'expiration

// ─── State ────────────────────────────────────────────────
let current   = null; // { user, access_token, refresh_token, expires_at }
const listeners = new Set();

export function getSession()  { return current; }
export function getUser()     { return current ? current.user : null; }
export function isLogged()    { return !!(current && current.access_token); }

export function onChange(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
function notify() {
  for (const cb of listeners) { try { cb(current); } catch { /* listener isolé */ } }
}

// ─── Persistance (localStorage, tolère le mode privé) ─────
function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(current)); } catch { /* privé */ }
}
function restore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const s = JSON.parse(raw);
    if (s && s.access_token && s.refresh_token && s.user) current = s;
  } catch { /* JSON invalide → ignoré */ }
}
function clearSession() {
  current = null;
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* privé */ }
  notify();
}

function adopt(session) {
  // session = réponse GoTrue { user, access_token, refresh_token, expires_in, ... }
  current = {
    user:          session.user,
    access_token:  session.access_token,
    refresh_token: session.refresh_token,
    expires_at:    Date.now() + (session.expires_in || 3600) * 1000,
  };
  persist();
  notify();
}

// ─── Fetch GoTrue ─────────────────────────────────────────
async function authFetch(path, { method = 'POST', body = null, bearer = null } = {}) {
  const headers = {
    'apikey':        SUPABASE_ANON_KEY,
    'Authorization': `Bearer ${bearer || SUPABASE_ANON_KEY}`,
    'Content-Type':  'application/json',
  };
  const res = await fetch(`${AUTH_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : null,
  });
  let data = null;
  try { data = await res.json(); } catch { /* corps vide (logout) */ }
  if (!res.ok) {
    const err    = new Error((data && (data.msg || data.message || data.error_description)) || `Auth ${res.status}`);
    err.code     = data && data.error_code;      // ex. 'invalid_credentials'
    err.status   = res.status;
    err.rawError = data && data.error;           // ex. 'user_already_exists'
    throw err;
  }
  return data;
}

// ─── Jeton d'accès valide (refresh si nécessaire) ─────────
let refreshPromise = null;

export async function getValidAccessToken() {
  if (!current) return null;
  const fresh = current.expires_at - Date.now() > REFRESH_MARGIN_MS;
  if (fresh) return current.access_token;
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const s = await authFetch('/token?grant_type=refresh_token', {
          body: { refresh_token: current.refresh_token },
        });
        adopt(s);
        return s.access_token;
      } catch {
        clearSession(); // session révoquée / expirée
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

// ─── Inscription ──────────────────────────────────────────
// Le pseudo part dans les métadonnées : le trigger SQL
// `on_auth_user_created` crée le profil public associé.
// Retour : { needsConfirmation } — true si un e-mail de
// confirmation doit être validé avant de pouvoir se connecter.
export async function signup({ email, password, username }) {
  // GoTrue renvoie la session directement à la racine (même forme que
  // /token) — pas de clé « session » enveloppante comme dans le SDK.
  // Si l'e-mail doit être confirmé, aucun jeton n'est renvoyé.
  const data = await authFetch('/signup', {
    body: { email, password, data: { username } },
  });
  const hasSession = !!(data && data.access_token);
  if (hasSession) adopt(data);
  return { needsConfirmation: !hasSession };
}

// ─── Connexion ────────────────────────────────────────────
export async function login(email, password) {
  const s = await authFetch('/token?grant_type=password', { body: { email, password } });
  adopt(s);
  return s.user;
}

// ─── Déconnexion ──────────────────────────────────────────
export async function logout() {
  try {
    if (current) await authFetch('/logout', { method: 'POST', bearer: current.access_token });
  } catch { /* le jeton a pu expirer : on déconnecte quand même */ }
  clearSession();
}

// ─── Mot de passe oublié ──────────────────────────────────
export async function requestPasswordReset(email) {
  await authFetch('/recover', { body: { email } });
}

// ─── Rôle administrateur ──────────────────────────────────
// Le rôle vit dans les `app_metadata` du jeton
// (app_metadata.role = 'admin'). Il n'est modifiable que depuis
// l'API d'administration (clé service_role) : un joueur qui tente
// d'écrire app_metadata reçoit 403 not_admin. Aucune
// auto-promotion n'est donc possible côté client.
//
// On décode le jeton plutôt que de faire une requête : c'est
// exactement ce que voit PostgREST, donc le verdict est le même
// côté serveur et côté client.
function decodeJwtPayload(token) {
  const part = String(token).split('.')[1];
  if (!part) return null;
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  // Passage par des octets + TextDecoder : un pseudo en arabe doit
  // survivre à l'aller-retour, ce que atob() seul ne garantit pas.
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}

// Claims du jeton courant, ou null si anonyme / jeton illisible.
export function getClaims() {
  if (!current || !current.access_token) return null;
  try {
    return decodeJwtPayload(current.access_token);
  } catch {
    return null; // jeton corrompu → on ne fait pas confiance
  }
}

export function isAdmin() {
  const claims = getClaims();
  return !!(claims && claims.app_metadata && claims.app_metadata.role === 'admin');
}

// ─── Validation locale ────────────────────────────────────
export function validUsername(u) {
  return typeof u === 'string' && /^[\p{L}\p{N}_.-]{3,20}$/u.test(u.trim());
}
export function validEmail(e) {
  return typeof e === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
}
export function validPassword(p) {
  return typeof p === 'string' && p.length >= 6;
}

// ─── Init ─────────────────────────────────────────────────
restore();
if (current) {
  // Jeton peut-être expiré depuis la dernière visite : on rafraîchit
  // en tâche de fond. Jusqu'à résolution, getValidAccessToken() attend.
  getValidAccessToken();
}
