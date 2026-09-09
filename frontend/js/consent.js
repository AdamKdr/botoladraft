/* ============================================================
   consent.js — consentement cookies + chargement des annonces
   ------------------------------------------------------------
   Politique de consentement des utilisateurs de l'UE (Google) :
   aucune annonce personnalisée ne doit être diffusée avant
   l'accord de l'utilisateur lorsque celui-ci se trouve dans
   l'EEE ou au Royaume-Uni.

   Le code AdSense reste présent dans le HTML (balise <script> +
   <ins class="adsbygoogle">) pour que Google puisse le vérifier
   lors de l'examen du site. La requête publicitaire, elle,
   n'est déclenchée que par adsbygoogle.push({}) — que ce
   fichier n'appelle qu'après un accord explicite.

   ─── À FAIRE PAR LE PROPRIÉTAIRE DU SITE ─────────────────────
   1. Remplacer ca-pub-XXXXXXXXXXXXXXXX par votre identifiant
      éditeur AdSense (16 chiffres). Un seul find & replace
      dans tout le dossier frontend/ suffit : l'identifiant est
      lu depuis la balise <script> du <head>.
   2. Remplacer data-ad-slot="0000000000" par l'identifiant de
      chaque bloc d'annonces créé dans AdSense.
   3. Pour l'EEE / le Royaume-Uni, cette bannière couvre
      l'essentiel, mais Google recommande une CMP certifiée
      (CookieYes, Cookiebot, Quantcast Choice…).
   ============================================================ */
(function () {
  'use strict';

  var STORE_KEY = '30-0-0.consent.v1';
  var LANGS     = ['fr', 'en', 'ar'];
  var LANG_KEY  = '30-0-0.lang';

  var COPY = {
    fr: {
      text:   'Nous utilisons des cookies pour afficher des publicités et mesurer l’audience. Vous pouvez accepter ou refuser les cookies publicitaires.',
      accept: 'Accepter',
      reject: 'Refuser',
      link:   'Politique de confidentialité'
    },
    en: {
      text:   'We use cookies to display ads and measure traffic. You can accept or refuse advertising cookies.',
      accept: 'Accept',
      reject: 'Refuse',
      link:   'Privacy Policy'
    },
    ar: {
      text:   'نستخدم ملفات تعريف الارتباط لعرض الإعلانات وقياس عدد الزيارات. يمكنك قبول أو رفض ملفات تعريف الارتباط الإعلانية.',
      accept: 'قبول',
      reject: 'رفض',
      link:   'سياسة الخصوصية'
    }
  };

  // ─── Identifiant éditeur, lu depuis la balise <script> du <head> ───
  function publisherId() {
    var tag = document.querySelector('script[src*="adsbygoogle.js"]');
    if (!tag) return null;
    try {
      return new URL(tag.src, window.location.href).searchParams.get('client');
    } catch (e) {
      return null;
    }
  }

  function isRealId(id) {
    return !!id && /^ca-pub-\d{16}$/.test(id);
  }

  function isRealSlot(slot) {
    return !!slot && /^\d{8,}$/.test(slot);
  }

  function currentLang() {
    var stored = null;
    try { stored = window.localStorage.getItem(LANG_KEY); } catch (e) { /* mode privé */ }
    if (LANGS.indexOf(stored) !== -1) return stored;
    var doc = (document.documentElement.lang || 'fr').slice(0, 2).toLowerCase();
    return LANGS.indexOf(doc) !== -1 ? doc : 'fr';
  }

  function readChoice() {
    try { return JSON.parse(window.localStorage.getItem(STORE_KEY)); } catch (e) { return null; }
  }

  function writeChoice(value) {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(value)); } catch (e) { /* mode privé */ }
  }

  // ─── Annonces ────────────────────────────────────────────────
  function setSlotsVisible(visible) {
    var slots = document.querySelectorAll('.ad-slot');
    for (var i = 0; i < slots.length; i++) {
      slots[i].style.display = visible ? '' : 'none';
    }
  }

  // Le CSS masque .ad-slot par défaut et ne le révèle que via
  // :has(ins[data-ad-status="filled"]). Ce observateur est le filet
  // de sécurité pour les navigateurs sans :has() : dès qu'AdSense
  // marque un emplacement comme rempli, on pose .ad-filled.
  function watchAdFill() {
    if (typeof MutationObserver === 'undefined') return;
    var units = document.querySelectorAll('.ad-slot ins.adsbygoogle');
    if (!units.length) return;
    var obs = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var ins = muts[i].target;
        if (ins.getAttribute('data-ad-status') !== 'filled') continue;
        var slot = ins.closest ? ins.closest('.ad-slot') : null;
        if (slot) slot.classList.add('ad-filled');
      }
    });
    for (var j = 0; j < units.length; j++) {
      obs.observe(units[j], { attributes: true, attributeFilter: ['data-ad-status'] });
    }
  }

  var adsPushed     = false;
  var loadAttempts  = 0;

  // Déclenche la requête publicitaire. Ne fait rien si l'identifiant
  // éditeur ou les blocs d'annonces sont encore des placeholders : dans ce
  // cas les emplacements restent masqués pour ne pas afficher de boîte vide.
  function requestAds() {
    var id = publisherId();
    if (!isRealId(id)) { setSlotsVisible(false); return; }

    // La balise <script async> d'AdSense peut ne pas être chargée encore.
    if (typeof window.adsbygoogle === 'undefined') {
      if (loadAttempts++ < 40) { window.setTimeout(requestAds, 250); }
      else { setSlotsVisible(adsPushed); }
      return;
    }

    var units = document.querySelectorAll('ins.adsbygoogle');
    for (var i = 0; i < units.length; i++) {
      var unit = units[i];
      if (unit.getAttribute('data-ad-pushed') === '1') continue;
      if (!isRealSlot(unit.getAttribute('data-ad-slot'))) continue;
      unit.setAttribute('data-ad-client', id);
      unit.setAttribute('data-ad-pushed', '1');
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
        adsPushed = true;
      } catch (e) { /* silencieux : ne rien casser côté jeu */ }
    }

    setSlotsVisible(adsPushed);
  }

  // ─── Bannière ────────────────────────────────────────────────
  var banner = null;

  function buildBanner() {
    var lang = currentLang();
    var copy = COPY[lang];
    var rtl  = lang === 'ar';

    var el = document.createElement('div');
    el.className = 'consent-banner';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', rtl ? 'ملفات تعريف الارتباط' : 'Cookies');
    if (rtl) el.setAttribute('dir', 'rtl');

    var msg = document.createElement('p');
    msg.className = 'consent-text';
    msg.textContent = copy.text;

    var link = document.createElement('a');
    link.className = 'consent-link';
    // URL racine absolue et sans extension : Cloudflare sert /privacy
    // directement, alors que /privacy.html prendrait une redirection 307.
    link.href = '/privacy';
    link.textContent = copy.link;
    msg.appendChild(document.createTextNode(' '));
    msg.appendChild(link);

    var actions = document.createElement('div');
    actions.className = 'consent-actions';

    var reject = document.createElement('button');
    reject.type = 'button';
    reject.className = 'consent-btn consent-btn-ghost';
    reject.textContent = copy.reject;
    reject.addEventListener('click', function () { decide(false); });

    var accept = document.createElement('button');
    accept.type = 'button';
    accept.className = 'consent-btn consent-btn-primary';
    accept.textContent = copy.accept;
    accept.addEventListener('click', function () { decide(true); });

    actions.appendChild(reject);
    actions.appendChild(accept);

    var inner = document.createElement('div');
    inner.className = 'consent-inner';
    inner.appendChild(msg);
    inner.appendChild(actions);
    el.appendChild(inner);

    return el;
  }

  function showBanner() {
    if (banner) { banner.remove(); }
    banner = buildBanner();
    document.body.appendChild(banner);
    // Laisser le navigateur peindre avant la transition d'entrée.
    window.requestAnimationFrame(function () {
      if (banner) banner.classList.add('show');
    });
  }

  function hideBanner() {
    if (!banner) return;
    var el = banner;
    banner = null;
    el.classList.remove('show');
    window.setTimeout(function () { el.remove(); }, 220);
  }

  function decide(granted) {
    writeChoice({ ads: granted, at: Date.now() });
    hideBanner();
    if (granted) {
      requestAds();
    } else {
      setSlotsVisible(false);
    }
  }

  // ─── Init ────────────────────────────────────────────────────
  function init() {
    var choice = readChoice();

    // Posé avant toute demande d'annonce : l'attribut data-ad-status
    // peut être écrit par AdSense à tout moment après le push.
    watchAdFill();

    if (choice && choice.ads === true) {
      requestAds();
      return;
    }

    if (choice && choice.ads === false) {
      setSlotsVisible(false);
      return;
    }

    // Pas encore de choix : on n'affiche rien, on demande.
    setSlotsVisible(false);
    showBanner();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Permet au pied de page de rouvrir le panneau de choix.
  window.consent = {
    open: function () {
      var current = readChoice();
      if (current && current.ads === false) setSlotsVisible(false);
      showBanner();
    },
    status: function () { return readChoice(); }
  };
})();
