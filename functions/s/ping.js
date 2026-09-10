// Sonde de diagnostic TEMPORAIRE : /s/ping
//
// Sert uniquement à trancher la question « est-ce que Cloudflare Pages
// déploie bien ce dossier /functions ? ». Placée sous /s/ car le
// _routes.json du projet restreint l'invocation des Functions à /s/*.
//
// Lecture du résultat (3 cas, tous distinguables) :
//   - « pong »                      -> les Functions SONT déployées.
//   - 404                           -> Pages n'a PAS déployé /functions.
//   - 200 + HTML (la page d'accueil) -> la règle _redirects "/s/:id"
//                                      a pris la main AVANT la Function.
//
// À supprire une fois la question tranchée.

export function onRequest() {
  return new Response('pong', {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'x-30-0-0-function': '1',
      'cache-control': 'no-store',
    },
  });
}
