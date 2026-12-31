/* DownLL — petits utilitaires d'interface communs aux trois pages :
   icônes (sprite /icons.svg) et panneaux « Plus » (en ligne sur ordinateur,
   panneau du bas sur téléphone). */
'use strict';

(function () {
  function icon(name) {
    return '<svg class="yt-ico" aria-hidden="true"><use href="/icons.svg#' + name + '"></use></svg>';
  }

  // Remplace le contenu d'un bouton par une icône suivie d'un texte (jamais interprété en HTML).
  function label(el, name, text) {
    if (!el) return;
    el.innerHTML = icon(name);
    if (text) {
      var s = document.createElement('span');
      s.textContent = text;
      el.appendChild(s);
    }
  }

  function closeSheets() {
    document.querySelectorAll('.yt-more.open').forEach(function (s) { s.classList.remove('open'); });
    document.querySelectorAll('[data-sheet][aria-expanded="true"]').forEach(function (b) {
      b.setAttribute('aria-expanded', 'false');
    });
  }

  document.addEventListener('click', function (e) {
    var opener = e.target.closest('[data-sheet]');
    if (opener) {
      var sheet = document.getElementById(opener.dataset.sheet);
      var willOpen = sheet && !sheet.classList.contains('open');
      closeSheets();
      if (willOpen) {
        sheet.classList.add('open');
        opener.setAttribute('aria-expanded', 'true');
      }
      return;
    }
    var inside = e.target.closest('.yt-more.open');
    // Un réglage (liste, case) garde le panneau ouvert ; une action le ferme.
    if (!inside || e.target.closest('button, a')) closeSheets();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeSheets();
  });

  // Affiche les liens « Navigateur » quand le serveur le propose.
  function showBrowserLinks(available) {
    document.querySelectorAll('[data-nav-browser]').forEach(function (a) {
      a.classList.toggle('hidden', !available);
    });
  }

  window.DownLLUI = { icon: icon, label: label, closeSheets: closeSheets, showBrowserLinks: showBrowserLinks };
})();
