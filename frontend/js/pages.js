/* ============================================================
   pages.js — bascule de langue des pages statiques.

   Les trois versions (FR · EN · AR) sont présentes dans le HTML.
   Ce script se contente de masquer celles qui ne sont pas
   actives : sans JavaScript, le visiteur — et le robot
   d'indexation — voit donc l'intégralité du contenu.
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

  function detect() {
    var stored = read();
    if (LANGS.indexOf(stored) !== -1) return stored;
    var nav = (navigator.language || 'fr').slice(0, 2).toLowerCase();
    return LANGS.indexOf(nav) !== -1 ? nav : 'fr';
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
