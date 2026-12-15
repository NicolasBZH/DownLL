/* DownLL Tube — lecteur vidéo personnalisé épuré, compatible mobile (iOS/Android/Desktop). */
'use strict';

(function () {
  var SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

  var ICONS = {
    play: '<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>',
    prev: '<svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/></svg>',
    next: '<svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/></svg>',
    replay: '<svg viewBox="0 0 24 24" width="24" height="24"><path fill="currentColor" d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/></svg>',
    volHigh: '<svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>',
    volLow: '<svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M18.5 12A4.5 4.5 0 0 0 16 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM5 9v6h4l5 5V4L9 9H5z"/></svg>',
    volMute: '<svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/></svg>',
    pip: '<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M19 11h-8v6h8v-6zm4 8V4.98C23 3.88 22.1 3 21 3H3c-1.1 0-2 .88-2 1.98V19c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2zm-2 .02H3V4.97h18v14.05z"/></svg>',
    cc: '<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M19 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm-8 7H9.5v-.5h-2v3h2V13H11v1a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1zm7 0h-1.5v-.5h-2v3h2V13H18v1a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1z"/></svg>',
    lock: '<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z"/></svg>',
    unlock: '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 17c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm6-9h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6h1.9c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm0 12H6V10h12v10z"/></svg>',
    fsEnter: '<svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg>',
    fsExit: '<svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z"/></svg>',
  };

  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    var total = Math.floor(sec);
    var s = total % 60;
    var m = Math.floor((total / 60) % 60);
    var h = Math.floor(total / 3600);
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return h > 0 ? h + ':' + pad(m) + ':' + pad(s) : m + ':' + pad(s);
  }

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function readStorage(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function writeStorage(key, val) {
    try { localStorage.setItem(key, String(val)); } catch (e) {}
  }

  function removeStorage(key) {
    try { localStorage.removeItem(key); } catch (e) {}
  }

  function el(tag, cls, html) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (html != null) node.innerHTML = html;
    return node;
  }

  function buildOverlay() {
    var gestures = el('div', 'vp-gestures');
    var rippleL = el('div', 'vp-seek-ripple left');
    var rippleR = el('div', 'vp-seek-ripple right');
    var speedPill = el('div', 'vp-speed-pill', '2× ⏩');
    gestures.append(rippleL, rippleR, speedPill);

    var fsTop = el('div', 'vp-fs-top');
    var fsTitle = el('div', 'vp-fs-title');
    fsTop.append(fsTitle);

    var spinner = el('div', 'vp-spinner');

    var bottom = el('div', 'vp-bottom');
    var progressWrap = el('div', 'vp-progress-wrap');
    progressWrap.setAttribute('role', 'slider');
    progressWrap.setAttribute('aria-label', 'Position');
    progressWrap.setAttribute('aria-valuemin', '0');
    progressWrap.setAttribute('aria-valuemax', '100');
    progressWrap.setAttribute('aria-valuenow', '0');

    var tooltip = el('div', 'vp-tooltip');
    var tooltipThumb = el('div', 'vp-tooltip-thumb hidden');
    var tooltipTime = el('span', 'vp-tooltip-time', '0:00');
    tooltip.append(tooltipThumb, tooltipTime);
    var track = el('div', 'vp-progress-track');
    var buffered = el('div', 'vp-buffered');
    var played = el('div', 'vp-played');
    var scrubber = el('div', 'vp-scrubber');
    track.append(buffered, played, scrubber);
    progressWrap.append(tooltip, track);

    var bar = el('div', 'vp-bar');
    var left = el('div', 'vp-left');
    var prevBtn = el('button', 'vp-btn vp-prev hidden', ICONS.prev);
    prevBtn.type = 'button';
    prevBtn.title = 'Vidéo précédente';
    prevBtn.setAttribute('aria-label', 'Vidéo précédente');

    var playBtn = el('button', 'vp-btn vp-play', ICONS.play);
    playBtn.type = 'button';
    playBtn.setAttribute('aria-label', 'Lecture / Pause');

    var nextBtn = el('button', 'vp-btn vp-next hidden', ICONS.next);
    nextBtn.type = 'button';
    nextBtn.title = 'Vidéo suivante';
    nextBtn.setAttribute('aria-label', 'Vidéo suivante');

    var volWrap = el('div', 'vp-vol-wrap');
    var muteBtn = el('button', 'vp-btn vp-mute', ICONS.volHigh);
    muteBtn.type = 'button';
    muteBtn.setAttribute('aria-label', 'Muet');
    var volSlider = document.createElement('input');
    volSlider.type = 'range';
    volSlider.className = 'vp-vol-slider';
    volSlider.min = '0';
    volSlider.max = '1';
    volSlider.step = '0.05';
    volSlider.setAttribute('aria-label', 'Volume');
    volWrap.append(muteBtn, volSlider);

    var timeEl = el('span', 'vp-time', '0:00 / 0:00');
    left.append(prevBtn, playBtn, nextBtn, volWrap, timeEl);

    var right = el('div', 'vp-right');
    var ccBtn = el('button', 'vp-btn vp-cc-btn hidden', ICONS.cc);
    ccBtn.type = 'button';
    ccBtn.title = 'Sous-titres';
    ccBtn.setAttribute('aria-label', 'Sous-titres');

    var speedBtn = el('button', 'vp-btn vp-speed-btn', '1×');
    speedBtn.type = 'button';
    speedBtn.title = 'Vitesse et options';
    speedBtn.setAttribute('aria-label', 'Vitesse et options');

    var lockBtn = el('button', 'vp-btn vp-lock-btn', ICONS.lock);
    lockBtn.type = 'button';
    lockBtn.title = 'Verrouiller l’écran';
    lockBtn.setAttribute('aria-label', 'Verrouiller l’écran');

    var pipBtn = el('button', 'vp-btn vp-pip', ICONS.pip);
    pipBtn.type = 'button';
    pipBtn.title = 'Picture-in-Picture';
    pipBtn.setAttribute('aria-label', 'Picture-in-Picture');

    var fsBtn = el('button', 'vp-btn vp-fs-btn', ICONS.fsEnter);
    fsBtn.type = 'button';
    fsBtn.title = 'Plein écran';
    fsBtn.setAttribute('aria-label', 'Plein écran');
    right.append(ccBtn, speedBtn, lockBtn, pipBtn, fsBtn);

    var unlockBtn = el('button', 'vp-unlock-btn hidden', ICONS.unlock + '<span>Déverrouiller</span>');
    unlockBtn.type = 'button';
    unlockBtn.setAttribute('aria-label', 'Déverrouiller l’écran');

    bar.append(left, right);
    bottom.append(progressWrap, bar);

    var menu = el('div', 'vp-menu hidden');
    var speedTitle = el('div', 'vp-menu-title', 'Vitesse de lecture');
    var speedGrid = el('div', 'vp-speed-grid');
    var speedPills = SPEEDS.map(function (spd) {
      var b = el('button', 'vp-speed-opt' + (spd === 1 ? ' active' : ''), spd + '×');
      b.type = 'button';
      b.dataset.speed = String(spd);
      speedGrid.appendChild(b);
      return b;
    });
    var speedSec = el('div', 'vp-menu-section');
    speedSec.append(speedTitle, speedGrid);

    function makeToggleRow(label) {
      var row = el('label', 'vp-menu-row');
      var txt = el('span', '', label);
      var chk = document.createElement('input');
      chk.type = 'checkbox';
      row.append(txt, chk);
      return { row: row, chk: chk };
    }
    var loopRow = makeToggleRow('Lecture en boucle');
    var fillRow = makeToggleRow("Remplir l'écran");

    var sleepRow = el('div', 'vp-menu-row');
    var sleepLbl = el('span', '', 'Minuteur');
    var sleepSel = document.createElement('select');
    sleepSel.className = 'vp-sleep-select';
    sleepSel.setAttribute('aria-label', 'Minuteur de veille');
    [
      { v: '0', l: 'Off' },
      { v: '15', l: '15 min' },
      { v: '30', l: '30 min' },
      { v: '45', l: '45 min' },
      { v: '60', l: '60 min' },
      { v: 'end', l: 'Fin de vidéo' },
    ].forEach(function (opt) {
      var o = document.createElement('option');
      o.value = opt.v;
      o.textContent = opt.l;
      sleepSel.appendChild(o);
    });
    sleepRow.append(sleepLbl, sleepSel);

    var subsRow = el('div', 'vp-menu-row vp-subs-row hidden');
    var subsLbl = el('span', '', 'Sous-titres');
    var subsSel = document.createElement('select');
    subsSel.className = 'vp-subs-select';
    subsSel.setAttribute('aria-label', 'Piste de sous-titres');
    subsRow.append(subsLbl, subsSel);

    menu.append(speedSec, loopRow.row, fillRow.row, subsRow, sleepRow);

    return {
      gestures: gestures,
      rippleL: rippleL,
      rippleR: rippleR,
      speedPill: speedPill,
      fsTop: fsTop,
      fsTitle: fsTitle,
      spinner: spinner,
      bottom: bottom,
      progressWrap: progressWrap,
      tooltip: tooltip,
      tooltipThumb: tooltipThumb,
      tooltipTime: tooltipTime,
      buffered: buffered,
      played: played,
      scrubber: scrubber,
      playBtn: playBtn,
      prevBtn: prevBtn,
      nextBtn: nextBtn,
      muteBtn: muteBtn,
      volSlider: volSlider,
      timeEl: timeEl,
      ccBtn: ccBtn,
      speedBtn: speedBtn,
      lockBtn: lockBtn,
      unlockBtn: unlockBtn,
      pipBtn: pipBtn,
      fsBtn: fsBtn,
      menu: menu,
      speedPills: speedPills,
      loopChk: loopRow.chk,
      fillChk: fillRow.chk,
      subsRow: subsRow,
      subsSel: subsSel,
      sleepSel: sleepSel,
    };
  }

  function attach(wrap, video, opts) {
    if (!wrap || !video) return null;
    opts = opts || {};

    video.controls = false;
    video.removeAttribute('controls');
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');

    wrap.classList.add('vp-root', 'vp-paused', 'vp-active');
    if (!wrap.hasAttribute('tabindex')) wrap.setAttribute('tabindex', '0');

    var ui = buildOverlay();
    wrap.append(ui.gestures, ui.fsTop, ui.spinner, ui.bottom, ui.menu, ui.unlockBtn);

    var posKey = opts.videoId ? 'downll_pos_' + opts.videoId : null;
    var restoredPos = false;
    var lastPosSaved = 0;
    var hideTimer = null;
    var unlockTimer = null;
    var scrubbing = false;
    var menuOpen = false;
    var locked = false;
    var iosFs = false;
    var currentSubs = [];
    var navHandlers = {
      onPrev: typeof opts.onPrev === 'function' ? opts.onPrev : null,
      onNext: typeof opts.onNext === 'function' ? opts.onNext : null,
    };

    function syncNavButtons() {
      ui.prevBtn.classList.toggle('hidden', !navHandlers.onPrev);
      ui.nextBtn.classList.toggle('hidden', !navHandlers.onNext);
    }
    syncNavButtons();

    ui.prevBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (navHandlers.onPrev) navHandlers.onPrev();
    });
    ui.nextBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (navHandlers.onNext) navHandlers.onNext();
    });

    // Volume persisté
    var savedVol = parseFloat(readStorage('downll_vol'));
    if (Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 1) video.volume = savedVol;
    if (readStorage('downll_muted') === '1') video.muted = true;

    // PiP disponible ?
    var pipSupported =
      (document.pictureInPictureEnabled && !video.disablePictureInPicture) ||
      (typeof video.webkitSupportsPresentationMode === 'function' &&
        video.webkitSupportsPresentationMode('picture-in-picture'));
    if (!pipSupported) ui.pipBtn.classList.add('hidden');

    function isFs() {
      return !!(document.fullscreenElement || document.webkitFullscreenElement || iosFs);
    }

    function showControls(autoHide) {
      wrap.classList.add('vp-active');
      clearTimeout(hideTimer);
      if (autoHide !== false && !video.paused && !video.ended && !scrubbing && !menuOpen) {
        hideTimer = setTimeout(function () {
          wrap.classList.remove('vp-active');
        }, 2500);
      }
    }

    function hideControls() {
      clearTimeout(hideTimer);
      if (!video.paused && !video.ended && !scrubbing && !menuOpen) {
        wrap.classList.remove('vp-active');
      }
    }

    function syncPlayState() {
      var paused = video.paused || video.ended;
      wrap.classList.toggle('vp-paused', paused);
      var icon = video.ended ? ICONS.replay : paused ? ICONS.play : ICONS.pause;
      ui.playBtn.innerHTML = icon;
      if (paused) showControls(false);
      else showControls(true);
    }

    function syncProgress(overrideFrac) {
      var dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      var cur = overrideFrac != null ? overrideFrac * dur : video.currentTime || 0;
      var pct = dur > 0 ? clamp((cur / dur) * 100, 0, 100) : 0;
      ui.played.style.width = pct + '%';
      ui.scrubber.style.left = pct + '%';
      ui.progressWrap.setAttribute('aria-valuenow', String(Math.round(pct)));
      ui.timeEl.textContent = fmtTime(cur) + ' / ' + fmtTime(dur);

      if (dur > 0 && video.buffered && video.buffered.length) {
        var bufEnd = 0;
        for (var i = 0; i < video.buffered.length; i++) {
          if (video.buffered.start(i) <= cur + 1 && video.buffered.end(i) > bufEnd) {
            bufEnd = video.buffered.end(i);
          }
        }
        if (!bufEnd) bufEnd = video.buffered.end(video.buffered.length - 1);
        ui.buffered.style.width = clamp((bufEnd / dur) * 100, 0, 100) + '%';
      } else {
        ui.buffered.style.width = '0%';
      }
    }

    function syncVolume() {
      var v = video.muted ? 0 : video.volume;
      ui.volSlider.value = String(v);
      ui.muteBtn.innerHTML = v === 0 ? ICONS.volMute : v < 0.5 ? ICONS.volLow : ICONS.volHigh;
    }

    function syncFs() {
      var active = isFs();
      wrap.classList.toggle('vp-fs', active);
      ui.fsBtn.innerHTML = active ? ICONS.fsExit : ICONS.fsEnter;
    }

    function togglePlay() {
      if (video.paused || video.ended) {
        var p = video.play();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      } else {
        video.pause();
      }
    }

    function seekBy(delta) {
      var dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
      video.currentTime = clamp((video.currentTime || 0) + delta, 0, dur);
      syncProgress();
      showControls(true);
    }

    function setSpeed(spd) {
      video.playbackRate = spd;
      ui.speedBtn.textContent = spd + '×';
      ui.speedPills.forEach(function (b) {
        b.classList.toggle('active', Number(b.dataset.speed) === spd);
      });
    }

    function toggleMenu(force) {
      menuOpen = force != null ? !!force : !menuOpen;
      ui.menu.classList.toggle('hidden', !menuOpen);
      wrap.classList.toggle('vp-menu-open', menuOpen);
      if (menuOpen) showControls(false);
      else showControls(true);
    }

    // --- Ripple double-tap / raccourci clavier ---
    var rippleTimer = null;
    var rippleDir = null;
    var rippleAcc = 0;

    function triggerSeekRipple(dir, deltaSec) {
      if (rippleDir !== dir) rippleAcc = 0;
      rippleDir = dir;
      rippleAcc += Math.abs(deltaSec);
      var target = dir === 'left' ? ui.rippleL : ui.rippleR;
      var other = dir === 'left' ? ui.rippleR : ui.rippleL;
      other.classList.remove('show');
      target.textContent = dir === 'left' ? '« ' + rippleAcc + ' s' : rippleAcc + ' s »';
      target.classList.add('show');
      clearTimeout(rippleTimer);
      rippleTimer = setTimeout(function () {
        target.classList.remove('show');
        rippleDir = null;
        rippleAcc = 0;
      }, 650);
    }

    // --- Événements vidéo ---
    video.addEventListener('play', function () {
      delete video.dataset.sleepStop;
      syncPlayState();
    });
    video.addEventListener('pause', syncPlayState);
    video.addEventListener('ended', function () {
      if (sleepMode === 'end') {
        video.dataset.sleepStop = '1';
        sleepMode = '0';
        ui.sleepSel.value = '0';
      }
      syncPlayState();
      if (posKey) removeStorage(posKey);
    });
    video.addEventListener('waiting', function () { wrap.classList.add('vp-loading'); });
    video.addEventListener('seeking', function () { wrap.classList.add('vp-loading'); });
    video.addEventListener('loadstart', function () { wrap.classList.add('vp-loading'); });
    ['playing', 'canplay', 'seeked', 'error', 'pause'].forEach(function (ev) {
      video.addEventListener(ev, function () { wrap.classList.remove('vp-loading'); });
    });

    video.addEventListener('loadedmetadata', function () {
      if (posKey && !restoredPos && Number.isFinite(video.duration) && video.duration > 20) {
        restoredPos = true;
        var savedPos = parseFloat(readStorage(posKey));
        if (Number.isFinite(savedPos) && savedPos > 5 && savedPos < video.duration - 10) {
          video.currentTime = savedPos;
        }
      }
      syncProgress();
    });
    video.addEventListener('durationchange', function () { syncProgress(); });
    video.addEventListener('progress', function () { syncProgress(); });
    video.addEventListener('timeupdate', function () {
      if (!scrubbing) syncProgress();
      if (posKey && Number.isFinite(video.duration) && video.duration > 20) {
        var now = Date.now();
        if (now - lastPosSaved > 5000) {
          lastPosSaved = now;
          if (video.currentTime > 5 && video.currentTime < video.duration - 10) {
            writeStorage(posKey, Math.floor(video.currentTime));
          } else if (video.currentTime >= video.duration - 10) {
            removeStorage(posKey);
          }
        }
      }
    });
    video.addEventListener('volumechange', function () {
      syncVolume();
      writeStorage('downll_vol', video.volume);
      writeStorage('downll_muted', video.muted ? '1' : '0');
    });

    video.addEventListener('webkitbeginfullscreen', function () { iosFs = true; syncFs(); });
    video.addEventListener('webkitendfullscreen', function () { iosFs = false; syncFs(); });
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);

    // --- Boutons ---
    ui.playBtn.addEventListener('click', function (e) { e.stopPropagation(); togglePlay(); });
    ui.muteBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      video.muted = !video.muted;
      if (!video.muted && video.volume === 0) video.volume = 1;
      showControls(true);
    });
    ui.volSlider.addEventListener('input', function () {
      var val = parseFloat(ui.volSlider.value);
      video.volume = val;
      video.muted = val === 0;
      showControls(true);
    });
    ui.speedBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleMenu();
    });

    function peekUnlock() {
      wrap.classList.add('vp-unlock-peek');
      clearTimeout(unlockTimer);
      unlockTimer = setTimeout(function () {
        wrap.classList.remove('vp-unlock-peek');
      }, 2500);
    }

    ui.lockBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      locked = true;
      toggleMenu(false);
      wrap.classList.add('vp-locked');
      ui.unlockBtn.classList.remove('hidden');
      peekUnlock();
    });

    ui.unlockBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      locked = false;
      clearTimeout(unlockTimer);
      wrap.classList.remove('vp-locked', 'vp-unlock-peek');
      ui.unlockBtn.classList.add('hidden');
      showControls(true);
    });

    function applySubLang(lang) {
      var tracks = video.textTracks;
      var activeLang = '';
      for (var i = 0; i < tracks.length; i++) {
        var match = lang && tracks[i].language === lang;
        tracks[i].mode = match ? 'showing' : 'disabled';
        if (match) activeLang = lang;
      }
      ui.subsSel.value = activeLang;
      ui.ccBtn.classList.toggle('is-on', !!activeLang);
      writeStorage('downll_sub_lang', activeLang);
    }

    ui.ccBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (!currentSubs.length) return;
      var isOn = ui.ccBtn.classList.contains('is-on');
      if (isOn) applySubLang('');
      else {
        var pref = readStorage('downll_sub_lang');
        var found = currentSubs.find(function (s) { return s.lang === pref; }) || currentSubs[0];
        applySubLang(found ? found.lang : '');
      }
      showControls(true);
    });

    ui.subsSel.addEventListener('change', function () {
      applySubLang(ui.subsSel.value || '');
    });
    ui.speedPills.forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        setSpeed(Number(b.dataset.speed));
        toggleMenu(false);
      });
    });
    ui.loopChk.addEventListener('change', function () {
      video.loop = ui.loopChk.checked;
    });
    ui.fillChk.addEventListener('change', function () {
      wrap.classList.toggle('vp-cover', ui.fillChk.checked);
    });

    var sleepTimer = null;
    var sleepMode = '0';
    ui.sleepSel.addEventListener('change', function () {
      clearTimeout(sleepTimer);
      sleepTimer = null;
      sleepMode = ui.sleepSel.value || '0';
      var mins = parseInt(sleepMode, 10);
      if (Number.isFinite(mins) && mins > 0) {
        sleepTimer = setTimeout(function () {
          video.pause();
          sleepMode = '0';
          ui.sleepSel.value = '0';
        }, mins * 60000);
      }
    });

    ui.pipBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (document.pictureInPictureElement) {
        document.exitPictureInPicture().catch(function () {});
      } else if (typeof video.requestPictureInPicture === 'function') {
        video.requestPictureInPicture().catch(function () {});
      } else if (typeof video.webkitSetPresentationMode === 'function') {
        var next = video.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture';
        try { video.webkitSetPresentationMode(next); } catch (err) {}
      }
      showControls(true);
    });

    function toggleFullscreen() {
      if (isFs()) {
        if (document.exitFullscreen) document.exitFullscreen().catch(function () {});
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
        else if (typeof video.webkitExitFullscreen === 'function') video.webkitExitFullscreen();
        try {
          if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
        } catch (err) {}
        return;
      }
      var req = wrap.requestFullscreen || wrap.webkitRequestFullscreen;
      if (typeof req === 'function') {
        var res = req.call(wrap);
        if (res && typeof res.catch === 'function') res.catch(function () {});
        if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
          try {
            if (screen.orientation && screen.orientation.lock) {
              screen.orientation.lock('landscape').catch(function () {});
            }
          } catch (err) {}
        }
      } else if (typeof video.webkitEnterFullscreen === 'function') {
        try { video.webkitEnterFullscreen(); } catch (err) {}
      }
    }

    ui.fsBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleFullscreen();
    });

    // --- Barre de progression (souris + tactile via Pointer Events) ---
    function pointerFraction(clientX) {
      var rect = ui.progressWrap.getBoundingClientRect();
      if (!rect.width) return 0;
      return clamp((clientX - rect.left) / rect.width, 0, 1);
    }

    var storyboard = null;

    function updateTooltip(frac) {
      var dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      var t = frac * dur;
      ui.tooltipTime.textContent = fmtTime(t);
      ui.tooltip.style.left = clamp(frac * 100, 8, 92) + '%';
      if (storyboard && dur > 0) {
        var idx = Math.min(storyboard.count - 1, Math.max(0, Math.floor(t / storyboard.interval)));
        var col = idx % storyboard.cols;
        var row = Math.floor(idx / storyboard.cols);
        ui.tooltipThumb.style.backgroundPosition = (-col * storyboard.width) + 'px ' + (-row * storyboard.height) + 'px';
        ui.tooltipThumb.classList.remove('hidden');
      } else {
        ui.tooltipThumb.classList.add('hidden');
      }
    }

    ui.progressWrap.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      e.stopPropagation();
      scrubbing = true;
      wrap.classList.add('vp-scrubbing');
      showControls(false);
      try { ui.progressWrap.setPointerCapture(e.pointerId); } catch (err) {}
      var f = pointerFraction(e.clientX);
      syncProgress(f);
      updateTooltip(f);
      if (Number.isFinite(video.duration) && video.duration > 0) {
        video.currentTime = f * video.duration;
      }
    });

    ui.progressWrap.addEventListener('pointermove', function (e) {
      var f = pointerFraction(e.clientX);
      updateTooltip(f);
      if (!scrubbing) return;
      syncProgress(f);
      if (Number.isFinite(video.duration) && video.duration > 0) {
        video.currentTime = f * video.duration;
      }
    });

    function endScrub(e) {
      if (!scrubbing) return;
      var f = pointerFraction(e.clientX);
      if (Number.isFinite(video.duration) && video.duration > 0) {
        video.currentTime = f * video.duration;
      }
      scrubbing = false;
      wrap.classList.remove('vp-scrubbing');
      try { ui.progressWrap.releasePointerCapture(e.pointerId); } catch (err) {}
      showControls(true);
    }
    ui.progressWrap.addEventListener('pointerup', endScrub);
    ui.progressWrap.addEventListener('pointercancel', endScrub);

    // --- Gestes tactiles (tap play/pause ou barre, double-tap ±10s, appui long 2x) & souris ---
    var touchStart = null;
    var longTimer = null;
    var boosted = false;
    var prevSpeed = 1;
    var singleTapTimer = null;
    var lastTapTime = 0;
    var lastTapZone = null;
    var burstUntil = 0;

    function clearLongPress() {
      clearTimeout(longTimer);
      longTimer = null;
      if (boosted) {
        boosted = false;
        video.playbackRate = prevSpeed;
        ui.speedPill.classList.remove('show');
      }
    }

    ui.gestures.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'touch' || locked) return;
      touchStart = { x: e.clientX, y: e.clientY, time: Date.now() };
      clearTimeout(longTimer);
      if (!video.paused && !video.ended) {
        longTimer = setTimeout(function () {
          if (!touchStart) return;
          boosted = true;
          prevSpeed = video.playbackRate;
          video.playbackRate = 2;
          ui.speedPill.classList.add('show');
        }, 450);
      }
    });

    ui.gestures.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'touch' || !touchStart) return;
      if (Math.hypot(e.clientX - touchStart.x, e.clientY - touchStart.y) > 10) {
        clearTimeout(longTimer);
        touchStart.moved = true;
      }
    });

    ui.gestures.addEventListener('pointercancel', function (e) {
      if (e.pointerType !== 'touch') return;
      clearLongPress();
      touchStart = null;
    });

    ui.gestures.addEventListener('pointerup', function (e) {
      if (e.pointerType !== 'touch') return;
      if (locked) {
        peekUnlock();
        return;
      }
      var wasBoosted = boosted;
      var start = touchStart;
      clearLongPress();
      touchStart = null;
      if (wasBoosted || !start || start.moved) return;

      if (menuOpen) {
        toggleMenu(false);
        return;
      }

      var rect = ui.gestures.getBoundingClientRect();
      var fracX = rect.width ? (e.clientX - rect.left) / rect.width : 0.5;
      var zone = fracX < 0.35 ? 'left' : fracX > 0.65 ? 'right' : 'center';
      var now = Date.now();

      if (zone !== 'center' && ((now - lastTapTime < 280 && lastTapZone === zone) || (now < burstUntil && lastTapZone === zone))) {
        clearTimeout(singleTapTimer);
        singleTapTimer = null;
        lastTapTime = now;
        burstUntil = now + 700;
        var delta = zone === 'left' ? -10 : 10;
        seekBy(delta);
        triggerSeekRipple(zone, 10);
        return;
      }

      lastTapTime = now;
      lastTapZone = zone;
      clearTimeout(singleTapTimer);
      singleTapTimer = setTimeout(function () {
        singleTapTimer = null;
        if (video.paused || video.ended) {
          togglePlay();
          return;
        }
        if (wrap.classList.contains('vp-active')) hideControls();
        else showControls(true);
      }, 240);
    });

    ui.gestures.addEventListener('click', function (e) {
      if (e.pointerType === 'touch') return;
      if (Date.now() - lastTapTime < 400) return;
      if (locked) {
        peekUnlock();
        return;
      }
      if (menuOpen) {
        toggleMenu(false);
        return;
      }
      togglePlay();
    });

    ui.gestures.addEventListener('dblclick', function () {
      if (Date.now() - lastTapTime < 400 || locked) return;
      toggleFullscreen();
    });

    wrap.addEventListener('mousemove', function () {
      if (locked) peekUnlock();
      else showControls(true);
    });

    document.addEventListener('click', function (e) {
      if (menuOpen && !ui.menu.contains(e.target) && !ui.speedBtn.contains(e.target)) {
        toggleMenu(false);
      }
    });

    // --- Raccourcis clavier ---
    document.addEventListener('keydown', function (e) {
      if (locked) return;
      var tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      switch (e.key) {
        case ' ':
        case 'k':
        case 'K':
          e.preventDefault();
          togglePlay();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          seekBy(-5);
          triggerSeekRipple('left', 5);
          break;
        case 'j':
        case 'J':
          seekBy(-10);
          triggerSeekRipple('left', 10);
          break;
        case 'ArrowRight':
          e.preventDefault();
          seekBy(5);
          triggerSeekRipple('right', 5);
          break;
        case 'l':
        case 'L':
          seekBy(10);
          triggerSeekRipple('right', 10);
          break;
        case 'ArrowUp':
          e.preventDefault();
          video.muted = false;
          video.volume = clamp(video.volume + 0.1, 0, 1);
          showControls(true);
          break;
        case 'ArrowDown':
          e.preventDefault();
          video.volume = clamp(video.volume - 0.1, 0, 1);
          showControls(true);
          break;
        case 'm':
        case 'M':
          video.muted = !video.muted;
          showControls(true);
          break;
        case 'f':
        case 'F':
          toggleFullscreen();
          break;
        case 'N':
          if (e.shiftKey && navHandlers.onNext) navHandlers.onNext();
          break;
        case 'P':
          if (e.shiftKey && navHandlers.onPrev) navHandlers.onPrev();
          break;
        case '<': {
          var idxDown = SPEEDS.indexOf(video.playbackRate);
          if (idxDown > 0) setSpeed(SPEEDS[idxDown - 1]);
          showControls(true);
          break;
        }
        case '>': {
          var idxUp = SPEEDS.indexOf(video.playbackRate);
          if (idxUp >= 0 && idxUp < SPEEDS.length - 1) setSpeed(SPEEDS[idxUp + 1]);
          showControls(true);
          break;
        }
        default:
          if (e.key >= '0' && e.key <= '9' && Number.isFinite(video.duration) && video.duration > 0) {
            video.currentTime = (Number(e.key) / 10) * video.duration;
            syncProgress();
            showControls(true);
          }
      }
    });

    function setMetadata(meta) {
      if (!meta) return;
      if (meta.title) ui.fsTitle.textContent = meta.title;
      if (!('mediaSession' in navigator)) return;
      try {
        var art = [];
        if (meta.thumb) {
          art.push({ src: new URL(meta.thumb, location.origin).href });
        }
        navigator.mediaSession.metadata = new MediaMetadata({
          title: meta.title || 'DownLL Tube',
          artist: 'DownLL Tube',
          artwork: art,
        });
        navigator.mediaSession.setActionHandler('play', function () { video.play().catch(function () {}); });
        navigator.mediaSession.setActionHandler('pause', function () { video.pause(); });
        navigator.mediaSession.setActionHandler('seekbackward', function (d) { seekBy(-(d && d.seekOffset ? d.seekOffset : 10)); });
        navigator.mediaSession.setActionHandler('seekforward', function (d) { seekBy(d && d.seekOffset ? d.seekOffset : 10); });
        navigator.mediaSession.setActionHandler('seekto', function (d) {
          if (d && Number.isFinite(d.seekTime)) {
            video.currentTime = d.seekTime;
            syncProgress();
          }
        });
        navigator.mediaSession.setActionHandler('previoustrack', navHandlers.onPrev || null);
        navigator.mediaSession.setActionHandler('nexttrack', navHandlers.onNext || null);
      } catch (err) {}
    }

    function setNav(nextNav) {
      navHandlers.onPrev = nextNav && typeof nextNav.onPrev === 'function' ? nextNav.onPrev : null;
      navHandlers.onNext = nextNav && typeof nextNav.onNext === 'function' ? nextNav.onNext : null;
      syncNavButtons();
      if ('mediaSession' in navigator) {
        try {
          navigator.mediaSession.setActionHandler('previoustrack', navHandlers.onPrev || null);
          navigator.mediaSession.setActionHandler('nexttrack', navHandlers.onNext || null);
        } catch (err) {}
      }
    }

    function setSubtitles(subs) {
      currentSubs = Array.isArray(subs) ? subs : [];
      Array.from(video.querySelectorAll('track')).forEach(function (t) { t.remove(); });
      ui.subsSel.innerHTML = '';
      var offOpt = document.createElement('option');
      offOpt.value = '';
      offOpt.textContent = 'Désactivés';
      ui.subsSel.appendChild(offOpt);

      if (!currentSubs.length) {
        ui.ccBtn.classList.add('hidden');
        ui.subsRow.classList.add('hidden');
        return;
      }

      currentSubs.forEach(function (s) {
        var tr = document.createElement('track');
        tr.kind = 'subtitles';
        tr.srclang = s.lang;
        tr.label = s.label || s.lang.toUpperCase();
        tr.src = s.url;
        video.appendChild(tr);

        var opt = document.createElement('option');
        opt.value = s.lang;
        opt.textContent = s.label || s.lang.toUpperCase();
        ui.subsSel.appendChild(opt);
      });

      ui.ccBtn.classList.remove('hidden');
      ui.subsRow.classList.remove('hidden');
      var pref = readStorage('downll_sub_lang');
      if (pref && currentSubs.some(function (s) { return s.lang === pref; })) {
        applySubLang(pref);
      } else {
        applySubLang('');
      }
    }

    function setStoryboard(info) {
      if (!info || !info.url || !info.count) {
        storyboard = null;
        ui.tooltipThumb.classList.add('hidden');
        return;
      }
      storyboard = info;
      ui.tooltipThumb.style.width = info.width + 'px';
      ui.tooltipThumb.style.height = info.height + 'px';
      ui.tooltipThumb.style.backgroundImage = 'url("' + info.url + '")';
      ui.tooltipThumb.style.backgroundSize = (info.cols * info.width) + 'px ' + (info.rows * info.height) + 'px';
    }

    syncVolume();
    syncPlayState();
    syncProgress();
    syncFs();

    return { setMetadata: setMetadata, setNav: setNav, setSubtitles: setSubtitles, setStoryboard: setStoryboard };
  }

  window.DownLLPlayer = { attach: attach };
})();
