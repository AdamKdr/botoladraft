/* ============================================================
   pages.js — bascule de langue des pages statiques.

   Les trois versions (FR · EN · AR) sont présentes dans le HTML.
   Les blocs EN et AR portent DÉJÀ class="hidden" dans le source :
   sans JavaScript on voit donc le français seul — et non les trois
   langues à la fois, contrairement à ce qu'annonçait ce commentaire
   avant le 17/09/2026. Ce script ne fait que basculer le bloc visible.

   Depuis le 17/09/2026 la langue par défaut est le français et non
   plus celle du navigateur : voir detect() ci-dessous.
   ============================================================ */
(function () {
  'use strict';

  var LANGS = ['fr', 'en', 'ar'];
  var KEY   = '30-0-0.lang';

  function read() {
    try { return window.localStorage.getItem(KEY); } catch (e) { return null; }
  }

  function write(value) {
    try { window.localStorage.setItem(KEY, value); } catch (e) { /* mode privé */ }
  }

  // Défaut : FRANÇAIS, et non plus la langue du navigateur.
  //
  // Une même URL ne doit pas servir trois contenus différents selon la locale
  // du client : la langue réellement rendue ne correspondrait alors ni au
  // canonical, ni au sitemap, ni au hreflang (qui est auto-référent, donc
  // n'annonce aucune des deux autres langues). Googlebot se déclare en-US.
  // Le sélecteur manuel reste, et le choix de l'utilisateur est mémorisé.
  function detect() {
    var stored = read();
    if (LANGS.indexOf(stored) !== -1) return stored;
    return 'fr';
  }

  function apply(lang) {
    if (LANGS.indexOf(lang) === -1) lang = 'fr';

    var nodes = document.querySelectorAll('[data-lang]');
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.classList.contains('doc-lang')) continue;      // conteneur, pas une traduction
      if (node.tagName === 'BUTTON' || node.tagName === 'A') continue;
      node.classList.toggle('hidden', node.getAttribute('data-lang') !== lang);
    }

    var buttons = document.querySelectorAll('.doc-lang button');
    for (var j = 0; j < buttons.length; j++) {
      buttons[j].classList.toggle('active', buttons[j].getAttribute('data-lang') === lang);
    }

    document.documentElement.lang = lang;
    document.documentElement.dir  = lang === 'ar' ? 'rtl' : 'ltr';
  }

  function init() {
    var switcher = document.querySelector('.doc-lang');
    var lang = detect();

    if (switcher) {
      switcher.addEventListener('click', function (e) {
        var btn = e.target.closest('button[data-lang]');
        if (!btn) return;
        lang = btn.getAttribute('data-lang');
        write(lang);
        apply(lang);
      });
    }

    apply(lang);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
