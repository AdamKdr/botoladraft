// Sonde de diagnostic TEMPORAIRE : /s/<a>/<b> (deux segments)
//
// Pourquoi deux segments ? La règle _redirects "/s/:id  /?s=:id  200" ne
// capture qu'UN seul segment. Un chemin à deux segments (/s/a/b) échappe
// donc aux redirections : il ne peut être servi QUE par une Function.
//
//   - /s/a/b renvoie « pong2 » -> les Functions SONT déployées. Le
//     problème de /s/<uuid> vient donc de la règle _redirects, qui prend
//     la main avant la Function.
//   - /s/a/b renvoie 404       -> Pages ne déploie PAS /functions.
//
// Aucun risque pour /s/<uuid> : [id].js (un segment) reste prioritaire sur
// ce fourre-tout, qui ne sert qu'aux chemins à 2 segments et plus.
//
// À supprimer une fois la question tranchée.

export function onRequest() {
  return new Response('pong2', {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'x-30-0-0-function': 'catchall',
      'cache-control': 'no-store',
    },
  });
}
