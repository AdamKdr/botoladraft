// toast.js — notification éphémère, partagé par le jeu et les comptes.
// (Extrait de ui.js pour éviter les dépendances circulaires.)

export function showToast(msg, duration = 2800) {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();
  const el = document.createElement('div');
  el.className   = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), duration);
}
