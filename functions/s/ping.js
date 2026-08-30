// Sonde de diagnostic temporaire : /s/ping
//
// Sert uniquement à vérifier si Cloudflare Pages déploie bien ce dossier
// /functions. Elle est placée sous /s/ parce que le _routes.json du projet
// limite l'invocation des Functions à ce préfixe.
//
// - /s/ping renvoie « pong » -> les Functions sont déployées.
// - /s/ping renvoie 404     -> Pages n'a pas déployé le dossier /functions.
//
// À supprimer une fois la question tranchée.

export function onRequest() {
  return new Response('pong', {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}
