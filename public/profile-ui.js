/* DownLL — Sélecteur, gestion et partage multi-profils dans la barre supérieure. */
'use strict';

(function () {
  var COLORS = ['#ff0000', '#3ea6ff', '#2ba640', '#f59e0b', '#a855f7', '#ec4899', '#14b8a6', '#f97316'];
  var state = {
    activeId: null,
    activeProfile: null,
    locked: false,
    colors: COLORS,
    profiles: [],
  };

  var btn = document.getElementById('profileBtn');
  var modalBg = null;
  var modalEl = null;
  var mode = 'list'; // 'list' | 'create' | 'manage' | 'unlock' | 'share'
  var unlockTarget = null;
  var shareCtx = null;

  function toast(msg, isErr) {
    var existing = document.querySelector('.yt-toast');
    if (existing) existing.remove();
    var t = document.createElement('div');
    t.className = 'yt-toast' + (isErr ? ' is-err' : '');
    t.textContent = msg;
    document.body.appendChild(t);
    requestAnimationFrame(function () { t.classList.add('show'); });
    setTimeout(function () {
      t.classList.remove('show');
      setTimeout(function () { t.remove(); }, 250);
    }, 2800);
  }

  function emitChange() {
    document.dispatchEvent(new CustomEvent('downll:profile', { detail: state }));
  }

  function renderButton() {
    if (!btn) return;
    btn.innerHTML = '';
    var av = document.createElement('span');
    av.className = 'yt-profile-avatar';
    var nameSpan = document.createElement('span');
    nameSpan.className = 'yt-profile-name';
    if (state.activeProfile) {
      av.style.background = state.activeProfile.color || '#ff0000';
      av.textContent = (state.activeProfile.name || '?').trim().charAt(0).toUpperCase();
      nameSpan.textContent = state.activeProfile.name;
      btn.title = 'Profil actif : ' + state.activeProfile.name;
    } else {
      av.style.background = '#555';
      av.innerHTML = window.DownLLUI.icon('lock');
      nameSpan.textContent = 'Profil';
      btn.title = 'Choisir un profil';
    }
    btn.append(av, nameSpan);
  }

  function ensureModal() {
    if (modalBg) return;
    modalBg = document.createElement('div');
    modalBg.className = 'yt-modal-bg hidden';
    modalEl = document.createElement('div');
    modalEl.className = 'yt-modal';
    modalEl.setAttribute('role', 'dialog');
    modalEl.setAttribute('aria-modal', 'true');
    modalBg.appendChild(modalEl);
    document.body.appendChild(modalBg);

    modalBg.addEventListener('click', function (e) {
      if (e.target === modalBg && !state.locked) closeModal();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modalBg && !modalBg.classList.contains('hidden') && !state.locked) {
        closeModal();
      }
    });
  }

  function closeModal() {
    if (!modalBg) return;
    modalBg.classList.add('hidden');
    shareCtx = null;
    unlockTarget = null;
  }

  function buildHeader(titleText, showBack) {
    var head = document.createElement('div');
    head.className = 'yt-modal-head';
    if (showBack) {
      var back = document.createElement('button');
      back.type = 'button';
      back.className = 'yt-icon-btn';
      back.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg>';
      back.addEventListener('click', function () {
        mode = 'list';
        renderModal();
      });
      head.appendChild(back);
    }
    var h = document.createElement('h3');
    h.className = 'yt-modal-title';
    h.textContent = titleText;
    head.appendChild(h);
    if (!state.locked) {
      var x = document.createElement('button');
      x.type = 'button';
      x.className = 'yt-icon-btn';
      x.innerHTML = window.DownLLUI.icon('close');
      x.setAttribute('aria-label', 'Fermer');
      x.addEventListener('click', closeModal);
      head.appendChild(x);
    }
    return head;
  }

  function makeColorPicker(initialColor, onPick) {
    var wrap = document.createElement('div');
    wrap.className = 'yt-color-row';
    var chosen = initialColor || state.colors[0] || '#ff0000';
    (state.colors || COLORS).forEach(function (c) {
      var sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'yt-color-swatch' + (c === chosen ? ' active' : '');
      sw.style.background = c;
      sw.setAttribute('aria-label', 'Couleur ' + c);
      sw.addEventListener('click', function () {
        chosen = c;
        Array.from(wrap.children).forEach(function (el) { el.classList.remove('active'); });
        sw.classList.add('active');
        onPick(c);
      });
      wrap.appendChild(sw);
    });
    return wrap;
  }

  async function refresh(silent) {
    try {
      var r = await fetch('/api/profiles');
      if (r.status === 401) {
        location.reload();
        return state;
      }
      if (!r.ok) return state;
      var d = await r.json();
      state.activeId = d.activeId || null;
      state.activeProfile = d.activeProfile || null;
      state.locked = !!d.locked;
      if (Array.isArray(d.colors) && d.colors.length) state.colors = d.colors;
      state.profiles = Array.isArray(d.profiles) ? d.profiles : [];
      renderButton();
      if (!silent) emitChange();
      if (state.locked) {
        mode = 'list';
        openModal();
      }
    } catch {}
    return state;
  }

  async function selectProfile(p, password) {
    var r = await fetch('/api/profiles/select', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: p.id, password: password || '' }),
    });
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok) {
      return { ok: false, error: d.error || 'Échec de la sélection.', needsPassword: !!d.needsPassword };
    }
    await refresh(true);
    emitChange();
    closeModal();
    toast('Profil : ' + p.name);
    return { ok: true };
  }

  function renderModal() {
    ensureModal();
    modalEl.innerHTML = '';

    if (mode === 'share' && shareCtx) {
      modalEl.appendChild(buildHeader('Partager avec d’autres profils', false));
      var others = state.profiles.filter(function (p) { return p.id !== state.activeId; });
      if (!others.length) {
        var empty = document.createElement('p');
        empty.className = 'yt-modal-note';
        empty.textContent = 'Crée d’abord un autre profil pour pouvoir partager tes vidéos.';
        modalEl.appendChild(empty);
        var createShortcut = document.createElement('button');
        createShortcut.type = 'button';
        createShortcut.className = 'yt-btn yt-btn-primary';
        createShortcut.textContent = '+ Créer un profil';
        createShortcut.addEventListener('click', function () {
          shareCtx = null;
          mode = 'create';
          renderModal();
        });
        modalEl.appendChild(createShortcut);
        return;
      }
      var selected = new Set(shareCtx.currentSharedIds || []);
      var list = document.createElement('div');
      list.className = 'yt-modal-list';
      others.forEach(function (p) {
        var row = document.createElement('label');
        row.className = 'yt-profile-card yt-share-row';
        var av = document.createElement('span');
        av.className = 'yt-profile-avatar';
        av.style.background = p.color;
        av.textContent = p.name.charAt(0).toUpperCase();
        var info = document.createElement('div');
        info.className = 'yt-profile-info';
        var nm = document.createElement('div');
        nm.className = 'yt-profile-card-name';
        nm.textContent = p.name;
        info.appendChild(nm);
        var chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = selected.has(p.id);
        chk.addEventListener('change', function () {
          if (chk.checked) selected.add(p.id);
          else selected.delete(p.id);
        });
        row.append(av, info, chk);
        list.appendChild(row);
      });
      modalEl.appendChild(list);

      var foot = document.createElement('div');
      foot.className = 'yt-modal-actions';
      var cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'yt-btn';
      cancel.textContent = 'Annuler';
      cancel.addEventListener('click', closeModal);
      var save = document.createElement('button');
      save.type = 'button';
      save.className = 'yt-btn yt-btn-primary';
      save.textContent = 'Enregistrer';
      save.addEventListener('click', async function () {
        save.disabled = true;
        var profileIds = Array.from(selected);
        var url = shareCtx.videoIds.length === 1
          ? '/api/tube/' + encodeURIComponent(shareCtx.videoIds[0]) + '/share'
          : '/api/tube/bulk';
        var payload = shareCtx.videoIds.length === 1
          ? { profileIds: profileIds }
          : { action: 'share', ids: shareCtx.videoIds, profileIds: profileIds };
        try {
          var r = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          var d = await r.json().catch(function () { return {}; });
          if (!r.ok) throw new Error(d.error || 'Échec du partage.');
          var cb = shareCtx.onSaved;
          closeModal();
          toast('Partage mis à jour');
          if (typeof cb === 'function') cb(d);
        } catch (err) {
          toast(err.message || 'Erreur partage', true);
          save.disabled = false;
        }
      });
      foot.append(cancel, save);
      modalEl.appendChild(foot);
      return;
    }

    if (mode === 'unlock' && unlockTarget) {
      modalEl.appendChild(buildHeader('Déverrouiller « ' + unlockTarget.name + ' »', true));
      var form = document.createElement('form');
      form.className = 'yt-modal-form';
      var inp = document.createElement('input');
      inp.type = 'password';
      inp.className = 'yt-modal-input';
      inp.placeholder = 'Mot de passe du profil';
      inp.required = true;
      var err = document.createElement('p');
      err.className = 'yt-modal-err hidden';
      var sub = document.createElement('button');
      sub.type = 'submit';
      sub.className = 'yt-btn yt-btn-primary';
      sub.textContent = 'Ouvrir ce profil';
      form.append(inp, err, sub);
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        sub.disabled = true;
        err.classList.add('hidden');
        var res = await selectProfile(unlockTarget, inp.value);
        if (!res.ok) {
          err.textContent = res.error;
          err.classList.remove('hidden');
          sub.disabled = false;
          inp.select();
        }
      });
      modalEl.appendChild(form);
      setTimeout(function () { inp.focus(); }, 20);
      return;
    }

    if (mode === 'create') {
      modalEl.appendChild(buildHeader('Nouveau profil', true));
      var cForm = document.createElement('form');
      cForm.className = 'yt-modal-form';
      var cName = document.createElement('input');
      cName.type = 'text';
      cName.maxLength = 32;
      cName.className = 'yt-modal-input';
      cName.placeholder = 'Nom du profil (ex. Alex, Salon…)';
      cName.required = true;
      var pickedColor = state.colors[state.profiles.length % state.colors.length] || '#3ea6ff';
      var cColors = makeColorPicker(pickedColor, function (c) { pickedColor = c; });
      var cPw = document.createElement('input');
      cPw.type = 'password';
      cPw.className = 'yt-modal-input';
      cPw.placeholder = 'Mot de passe (optionnel)';
      var cEncLabel = document.createElement('label');
      cEncLabel.className = 'yt-pl-modal-row';
      var cEncChk = document.createElement('input');
      cEncChk.type = 'checkbox';
      var cEncTxt = document.createElement('span');
      cEncTxt.textContent = 'Activer le coffre chiffré (chiffrement auto)';
      cEncLabel.append(cEncChk, cEncTxt);
      var cErr = document.createElement('p');
      cErr.className = 'yt-modal-err hidden';
      var cSub = document.createElement('button');
      cSub.type = 'submit';
      cSub.className = 'yt-btn yt-btn-primary';
      cSub.textContent = 'Créer et utiliser';
      cForm.append(cName, cColors, cPw, cEncLabel, cErr, cSub);
      cForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        if (cEncChk.checked && cPw.value.length < 4) {
          cErr.textContent = 'Un mot de passe (min. 4 caractères) est requis pour le coffre chiffré.';
          cErr.classList.remove('hidden');
          return;
        }
        cSub.disabled = true;
        cErr.classList.add('hidden');
        try {
          var r = await fetch('/api/profiles', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: cName.value.trim(), color: pickedColor, password: cPw.value }),
          });
          var d = await r.json().catch(function () { return {}; });
          if (!r.ok) throw new Error(d.error || 'Création impossible.');
          await selectProfile(d.profile, cPw.value);
          if (cEncChk.checked) {
            await fetch('/api/vault/setup', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ password: cPw.value, autoEncrypt: true }),
            }).catch(function () {});
            emitChange();
          }
        } catch (ex) {
          cErr.textContent = ex.message;
          cErr.classList.remove('hidden');
          cSub.disabled = false;
        }
      });
      modalEl.appendChild(cForm);
      setTimeout(function () { cName.focus(); }, 20);
      return;
    }

    if (mode === 'manage' && state.activeProfile) {
      var ap = state.activeProfile;
      modalEl.appendChild(buildHeader('Gérer « ' + ap.name + ' »', true));
      var mForm = document.createElement('form');
      mForm.className = 'yt-modal-form';
      var mName = document.createElement('input');
      mName.type = 'text';
      mName.maxLength = 32;
      mName.className = 'yt-modal-input';
      mName.value = ap.name;
      mName.required = true;
      var mColor = ap.color || '#ff0000';
      var mColors = makeColorPicker(mColor, function (c) { mColor = c; });

      var mCurPw = document.createElement('input');
      mCurPw.type = 'password';
      mCurPw.className = 'yt-modal-input' + (ap.hasPassword ? '' : ' hidden');
      mCurPw.placeholder = 'Mot de passe actuel (requis pour modifier le mot de passe)';

      var mNewPw = document.createElement('input');
      mNewPw.type = 'password';
      mNewPw.className = 'yt-modal-input';
      mNewPw.placeholder = ap.hasPassword ? 'Nouveau mot de passe (laisser vide = inchangé)' : 'Définir un mot de passe (optionnel)';

      var removePwChkWrap = document.createElement('label');
      removePwChkWrap.className = 'yt-menu-row' + (ap.hasPassword ? '' : ' hidden');
      var removePwChk = document.createElement('input');
      removePwChk.type = 'checkbox';
      var removePwLbl = document.createElement('span');
      removePwLbl.textContent = 'Retirer le mot de passe';
      removePwChkWrap.append(removePwLbl, removePwChk);

      var mErr = document.createElement('p');
      mErr.className = 'yt-modal-err hidden';

      var mSave = document.createElement('button');
      mSave.type = 'submit';
      mSave.className = 'yt-btn yt-btn-primary';
      mSave.textContent = 'Enregistrer';

      mForm.append(mName, mColors, mCurPw, mNewPw, removePwChkWrap, mErr, mSave);
      mForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        mSave.disabled = true;
        mErr.classList.add('hidden');
        var payload = { name: mName.value.trim(), color: mColor };
        if (removePwChk.checked) {
          payload.password = '';
          payload.currentPassword = mCurPw.value;
        } else if (mNewPw.value) {
          payload.password = mNewPw.value;
          if (ap.hasPassword) payload.currentPassword = mCurPw.value;
        }
        try {
          var r = await fetch('/api/profiles/' + encodeURIComponent(ap.id), {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          var d = await r.json().catch(function () { return {}; });
          if (!r.ok) throw new Error(d.error || 'Modification impossible.');
          await refresh(true);
          emitChange();
          mode = 'list';
          renderModal();
          toast('Profil mis à jour');
        } catch (ex) {
          mErr.textContent = ex.message;
          mErr.classList.remove('hidden');
          mSave.disabled = false;
        }
      });
      modalEl.appendChild(mForm);

      if (!ap.isDefault) {
        var delWrap = document.createElement('div');
        delWrap.className = 'yt-modal-danger-zone';
        var delVideosChkWrap = document.createElement('label');
        delVideosChkWrap.className = 'yt-menu-row';
        var delVideosChk = document.createElement('input');
        delVideosChk.type = 'checkbox';
        var delVideosLbl = document.createElement('span');
        delVideosLbl.textContent = 'Supprimer aussi ses vidéos (sinon déplacées vers Principal)';
        delVideosChkWrap.append(delVideosLbl, delVideosChk);

        var delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'yt-btn yt-btn-danger';
        delBtn.textContent = 'Supprimer ce profil';
        delBtn.addEventListener('click', async function () {
          if (!confirm('Supprimer le profil « ' + ap.name + ' » ?')) return;
          delBtn.disabled = true;
          try {
            var r = await fetch(
              '/api/profiles/' + encodeURIComponent(ap.id) + (delVideosChk.checked ? '?deleteVideos=1' : ''),
              {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password: mCurPw.value }),
              }
            );
            var d = await r.json().catch(function () { return {}; });
            if (!r.ok) throw new Error(d.error || 'Suppression refusée.');
            mode = 'list';
            await refresh(true);
            emitChange();
            if (!state.locked) closeModal();
            else renderModal();
            toast('Profil supprimé');
          } catch (ex) {
            mErr.textContent = ex.message;
            mErr.classList.remove('hidden');
            delBtn.disabled = false;
          }
        });
        delWrap.append(delVideosChkWrap, delBtn);
        modalEl.appendChild(delWrap);
      }
      return;
    }

    // Vue liste des profils
    modalEl.appendChild(buildHeader(state.locked ? 'Choisir un profil' : 'Profils Tube', false));
    var plist = document.createElement('div');
    plist.className = 'yt-modal-list';
    state.profiles.forEach(function (p) {
      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'yt-profile-card' + (p.id === state.activeId ? ' active' : '');
      var av = document.createElement('span');
      av.className = 'yt-profile-avatar';
      av.style.background = p.color;
      av.textContent = p.name.charAt(0).toUpperCase();
      var info = document.createElement('div');
      info.className = 'yt-profile-info';
      var nm = document.createElement('div');
      nm.className = 'yt-profile-card-name';
      nm.textContent = p.name;
      if (p.hasPassword) nm.insertAdjacentHTML('beforeend', ' ' + window.DownLLUI.icon('lock'));
      var meta = document.createElement('div');
      meta.className = 'yt-profile-card-meta';
      var parts = [p.videoCount + ' vidéo' + (p.videoCount > 1 ? 's' : '')];
      if (p.sharedCount > 0) parts.push(p.sharedCount + ' partagée' + (p.sharedCount > 1 ? 's' : ''));
      meta.textContent = parts.join(' · ');
      info.append(nm, meta);
      var badge = document.createElement('span');
      badge.className = 'yt-profile-badge';
      badge.textContent = p.id === state.activeId ? 'Actif' : (p.hasPassword ? 'Verrouillé' : 'Ouvrir');
      card.append(av, info, badge);
      card.addEventListener('click', async function () {
        if (p.id === state.activeId && !state.locked) {
          closeModal();
          return;
        }
        if (p.hasPassword) {
          unlockTarget = p;
          mode = 'unlock';
          renderModal();
          return;
        }
        var res = await selectProfile(p, '');
        if (!res.ok) toast(res.error, true);
      });
      plist.appendChild(card);
    });
    modalEl.appendChild(plist);

    var footer = document.createElement('div');
    footer.className = 'yt-modal-actions';
    var addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'yt-btn yt-btn-primary';
    addBtn.textContent = '+ Nouveau profil';
    addBtn.addEventListener('click', function () {
      mode = 'create';
      renderModal();
    });
    footer.appendChild(addBtn);
    if (state.activeProfile) {
      var manageBtn = document.createElement('button');
      manageBtn.type = 'button';
      manageBtn.className = 'yt-btn';
      window.DownLLUI.label(manageBtn, 'settings', 'Gérer');
      manageBtn.addEventListener('click', function () {
        mode = 'manage';
        renderModal();
      });
      footer.appendChild(manageBtn);
    }
    // Sur téléphone, la déconnexion quitte la barre du haut pour ce panneau.
    var topLogout = document.getElementById('ytLogout') || document.getElementById('logout');
    if (topLogout && !topLogout.classList.contains('hidden')) {
      var outBtn = document.createElement('button');
      outBtn.type = 'button';
      outBtn.className = 'yt-btn yt-sheet-logout';
      window.DownLLUI.label(outBtn, 'logout', 'Se déconnecter');
      outBtn.addEventListener('click', function () { topLogout.click(); });
      footer.appendChild(outBtn);
    }
    modalEl.appendChild(footer);
  }

  function openModal() {
    mode = 'list';
    ensureModal();
    renderModal();
    modalBg.classList.remove('hidden');
  }

  function openShareModal(videoIds, currentSharedIds, onSaved) {
    shareCtx = {
      videoIds: Array.isArray(videoIds) ? videoIds : [],
      currentSharedIds: Array.isArray(currentSharedIds) ? currentSharedIds : [],
      onSaved: onSaved,
    };
    mode = 'share';
    ensureModal();
    renderModal();
    modalBg.classList.remove('hidden');
  }

  if (btn) {
    btn.addEventListener('click', function () {
      refresh(true).then(openModal);
    });
  }

  window.DownLLProfiles = {
    getState: function () { return state; },
    refresh: refresh,
    openModal: openModal,
    openShareModal: openShareModal,
  };

  refresh(false);
})();
