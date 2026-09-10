// Sonde de diagnostic TEMPORAIRE : /ping
//
// Chemin choisi parce qu'il n'est capturé par AUCUNE règle _redirects :
// si cette Function répond, alors Pages déploie bien /functions, et le
// problème de /s/<uuid> vient de la règle _redirects "/s/:id" qui prend
// la main avant la Function.
//
//   - /ping renvoie « pong » -> les Functions SONT déployées.
//   - /ping renvoie 404      -> Pages ne déploie PAS /functions.
//
// À supprimer une fois la question tranchée.

export function onRequest() {
  return new Response('pong', {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'x-30-0-0-function': 'root',
      'cache-control': 'no-store',
    },
  });
}
