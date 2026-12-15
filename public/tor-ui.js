/* DownLL — bouton global ON/OFF Tor + Nouvelle IP dans la barre supérieure. */
'use strict';

(function () {
  var btn = document.getElementById('torBtn');
  var newIpBtn = document.getElementById('torNewIpBtn');
  if (!btn) return;

  var state = { available: false, reachable: false, enabled: false, canNewIp: false };
  var exitIp = '';
  var busy = false;
  var toastTimer = null;

  var toastEl = document.getElementById('torToast');
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.id = 'torToast';
    toastEl.className = 'yt-toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastEl);
  }

  function showToast(msg, isErr) {
    toastEl.textContent = msg || '';
    toastEl.classList.toggle('is-err', !!isErr);
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('show');
    }, isErr ? 4500 : 2500);
  }

  function render() {
    var dot = btn.querySelector('.yt-tor-dot');
    var lbl = btn.querySelector('.yt-tor-label');
    btn.classList.toggle('is-on', !!state.enabled);
    btn.classList.toggle('is-unavail', !state.reachable);
    btn.setAttribute('aria-pressed', String(!!state.enabled));
    if (lbl) lbl.textContent = state.enabled ? 'Tor : ON' : 'Tor : OFF';
    if (!state.reachable) {
      btn.title = 'Tor non détecté (démarre Tor ou Docker)';
    } else if (state.enabled) {
      btn.title = 'Tor activé' + (exitIp ? ' — IP : ' + exitIp : '') + ' — cliquer pour désactiver';
    } else {
      btn.title = 'Tor prêt — cliquer pour activer';
    }
    if (dot) dot.setAttribute('aria-hidden', 'true');
    if (newIpBtn) {
      newIpBtn.classList.toggle('hidden', !(state.enabled && state.canNewIp));
    }
  }

  function applyState(next) {
    state = {
      available: !!(next && next.available),
      reachable: !!(next && next.reachable),
      enabled: !!(next && next.enabled),
      canNewIp: !!(next && next.canNewIp),
    };
    if (!state.enabled) exitIp = '';
    render();
    document.dispatchEvent(new CustomEvent('downll:tor', { detail: Object.assign({}, state) }));
  }

  async function checkExitIp() {
    if (!state.enabled) return '';
    try {
      var r = await fetch('/api/tor/ip');
      if (!r.ok) return '';
      var d = await r.json();
      if (d && d.ip) {
        exitIp = d.ip;
        render();
        return exitIp;
      }
    } catch (e) {}
    return '';
  }

  async function refresh() {
    try {
      var r = await fetch('/api/tor');
      if (r.status === 401) return state;
      if (!r.ok) return state;
      var d = await r.json();
      applyState(d);
      if (state.enabled) checkExitIp();
    } catch (e) {}
    return state;
  }

  async function setEnabled(want, opts) {
    if (busy) return state;
    busy = true;
    btn.disabled = true;
    try {
      var r = await fetch('/api/tor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !!want }),
      });
      if (r.status === 401) {
        location.reload();
        return state;
      }
      var d = await r.json().catch(function () { return {}; });
      applyState(d);
      if (!r.ok) {
        showToast(d.error || 'Tor indisponible.', true);
      } else if (!opts || !opts.silent) {
        if (state.enabled) {
          showToast('Tor activé…', false);
          var ip = await checkExitIp();
          if (state.enabled) {
            showToast(ip ? 'Tor activé (IP : ' + ip + ')' : 'Tor activé', false);
          }
        } else {
          showToast('Tor désactivé', false);
        }
      } else if (state.enabled) {
        checkExitIp();
      }
    } catch (e) {
      showToast('Erreur réseau lors du basculement Tor.', true);
    } finally {
      busy = false;
      btn.disabled = false;
    }
    return state;
  }

  btn.addEventListener('click', function () {
    setEnabled(!state.enabled);
  });

  if (newIpBtn) {
    newIpBtn.addEventListener('click', async function () {
      if (newIpBtn.disabled) return;
      newIpBtn.disabled = true;
      try {
        var r = await fetch('/api/tor/newip', { method: 'POST' });
        if (r.status === 401) {
          location.reload();
          return;
        }
        var d = await r.json().catch(function () { return {}; });
        if (!r.ok) showToast(d.error || 'Échec du changement d’IP Tor.', true);
        else {
          showToast('Nouvelle IP Tor demandée…', false);
          setTimeout(async function () {
            var ip = await checkExitIp();
            if (ip) showToast('Nouvelle IP Tor : ' + ip, false);
          }, 1200);
        }
      } catch (e) {
        showToast('Erreur réseau.', true);
      } finally {
        setTimeout(function () {
          newIpBtn.disabled = false;
        }, 1500);
      }
    });
  }

  window.DownLLTor = {
    getState: function () { return Object.assign({}, state); },
    setEnabled: setEnabled,
    refresh: refresh,
  };

  render();
  refresh();
})();
