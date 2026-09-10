// Sonde de diagnostic TEMPORAIRE : /ping  (copie placée sous frontend/)
//
// Teste l'hypothèse « le projet Pages a son *Root directory* réglé sur
// frontend/ ». Dans ce cas, c'est frontend/ qui est la racine du projet :
// le dossier /functions du dépôt (hors de cette racine) est ignoré, et
// c'est frontend/functions qui est compilé.
//
//   - /ping renvoie « pong-fe » -> hypothèse confirmée, les Functions
//     doivent vivre dans frontend/functions/.
//   - /ping renvoie 404         -> hypothèse infirmée.
//
// À supprimer une fois la question tranchée.

export function onRequest() {
  return new Response('pong-fe', {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'x-30-0-0-function': 'fe',
      'cache-control': 'no-store',
    },
  });
}
