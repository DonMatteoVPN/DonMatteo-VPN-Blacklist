(function initExtPopupV53() {
  'use strict';
  const PORTAL_URL = 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist';
  const OAUTH_WORKER = 'https://donmatteo-blacklist-oauth.donmatteogame.workers.dev';
  let db = { cases: [], externalMap: {}, bedolagaMap: {}, stats: {} };
  let alerts = [];
  let verifiedUser = null;
  let pendingFlow = null;
  let prefs = { autoInstall: true, desktopEnabled: true, pageRadar: true, events: {} };
  let nativeReady = false;
  const $ = (id) => document.getElementById(id);

  function openTab(url) {
    if (!url) return;
    if (chrome?.tabs?.create) chrome.tabs.create({ url });
    else window.open(url, '_blank', 'noopener,noreferrer');
  }

  function switchTab(tab) {
    const isAlerts = tab === 'alerts';
    $('tabSearchBtn').classList.toggle('active', !isAlerts);
    $('tabAlertsBtn').classList.toggle('active', isAlerts);
    $('panelSearch').classList.toggle('dm-hidden', isAlerts);
    $('panelAlerts').classList.toggle('dm-hidden', !isAlerts);
  }

  function renderUpdaterStatus(isReady, curPrefs) {
    nativeReady = Boolean(isReady);
    $('updaterStatusDot').className = nativeReady ? 'dm-dot dm-dot-on' : 'dm-dot dm-dot-off';
    $('updaterStatusText').textContent = nativeReady
      ? '1-клик автообновление активно'
      : 'Для 1-клик обновления запустите 1 раз install-autoupdate.bat (ПК) / .command (Mac)';
    $('autoInstallToggleWrap').classList.toggle('dm-hidden', !nativeReady);
    if (nativeReady) $('autoInstallCheckbox').checked = curPrefs?.autoInstall !== false;
  }

  function renderNotificationControls() {
    const user = verifiedUser || db?.verifiedUser || null;
    const roleObj = db?.roleObj || null;
    const mandatory = Array.isArray(db?.mandatoryEvents) ? db.mandatoryEvents : [];

    $('extAuthLoggedOut').classList.toggle('dm-hidden', Boolean(user));
    $('extAuthLoggedIn').classList.toggle('dm-hidden', !user);
    if (!user && pendingFlow && pendingFlow.userCode) {
      $('extDeviceCodeVal').textContent = pendingFlow.userCode;
      $('extDeviceCodeBox').classList.remove('dm-hidden');
    } else {
      $('extDeviceCodeBox').classList.add('dm-hidden');
    }
    if (user) {
      $('extAuthAvatar').src = user.avatar_url || `https://github.com/${encodeURIComponent(user.login)}.png?size=64`;
      $('extAuthLogin').textContent = `@${user.login} ✓`;
      const tgPart = db?.linkedTelegram?.telegramId ? ` · TG ${db.linkedTelegram.telegramId}` : '';
      $('extRoleLine').textContent = roleObj
        ? `${roleObj.name}${mandatory.length ? ` · Обяз: ${mandatory.length}` : ''}${tgPart}`
        : `Подтверждённый участник${tgPart}`;
    }

    $('extDesktopEnabled').checked = mandatory.length > 0 ? true : (prefs.desktopEnabled !== false);
    $('extDesktopEnabled').disabled = mandatory.length > 0;
    if ($('extPageRadar')) $('extPageRadar').checked = prefs.pageRadar !== false;

    const canSeeExtIncoming = Boolean(db?.canApproveRoleRequests || db?.canApproveSourceRequests);
    $('extEvIncomingWrap')?.classList.toggle('dm-hidden', !canSeeExtIncoming);

    for (const [evKey, cbId] of [['newReport', 'extEvReport'], ['newProof', 'extEvProof'], ['newAppeal', 'extEvAppeal'], ['banDecided', 'extEvBan'], ['unbanDecided', 'extEvUnban'], ['incomingRequest', 'extEvIncoming']]) {
      const cb = $(cbId);
      const isMand = mandatory.includes(evKey);
      cb.checked = isMand ? true : (prefs.events?.[evKey] !== false && (evKey !== 'unbanDecided' || Boolean(prefs.events?.unbanDecided)));
      cb.disabled = isMand;
      const lock = document.querySelector(`[data-lock="${evKey}"]`);
      if (lock) lock.classList.toggle('dm-hidden', !isMand);
    }

    const unread = alerts.filter((a) => !a.read).length;
    const pill = $('unreadBadge');
    pill.textContent = unread > 99 ? '99+' : String(unread);
    pill.classList.toggle('dm-hidden', unread === 0);

    const listEl = $('alertsFeedList');
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
    if (!alerts.length) {
      const emp = document.createElement('div'); emp.className = 'dm-alerts-empty';
      emp.textContent = 'Новых уведомлений пока нет — проверка каждые 5 мин.';
      listEl.appendChild(emp); return;
    }
    for (const a of alerts) {
      const row = document.createElement('div');
      row.className = `dm-alert-row${a.read ? '' : ' unread'}`;
      const strong = document.createElement('strong'); strong.textContent = `${a.title}${a.mandatory ? ' [Обяз.]' : ''}`;
      const desc = document.createElement('div'); desc.style.color = '#9ca5bc'; desc.textContent = a.body || '';
      row.appendChild(strong); row.appendChild(desc);
      row.addEventListener('click', () => openTab(a.url));
      listEl.appendChild(row);
    }
  }

  function renderDb(nextDb, nextAlerts, nextPrefs, isReady, nextVerified) {
    if (nextPrefs) prefs = nextPrefs;
    if (Array.isArray(nextAlerts)) alerts = nextAlerts;
    if (nextVerified !== undefined) verifiedUser = nextVerified;
    if (typeof isReady === 'boolean') renderUpdaterStatus(isReady, prefs);
    if (nextDb) {
      db = nextDb;
      if (db.verifiedUser !== undefined) verifiedUser = db.verifiedUser;
      if (typeof db.nativeUpdaterReady === 'boolean') renderUpdaterStatus(db.nativeUpdaterReady, prefs);
      $('stBanned').textContent = db.stats?.banned ?? 0;
      $('stPending').textContent = db.stats?.pending ?? 0;
      $('stBedolaga').textContent = db.externalCount ?? db.bedolagaCount ?? 0;
      if (db.localVersion) $('verPill').textContent = `v${db.localVersion}`;
      const banner = $('updateBanner');
      if (db.hasUpdate) {
        banner.classList.remove('dm-hidden');
        $('newVerText').textContent = `v${db.latestVersion}`;
        $('updChangelog').textContent = (db.updateChangelog || []).slice(0, 2).join(' · ') || 'Новые функции и улучшения.';
      } else { banner.classList.add('dm-hidden'); }
      if (db.syncedAt) {
        const dt = new Date(db.syncedAt);
        const hh = String(dt.getHours()).padStart(2, '0');
        const mm = String(dt.getMinutes()).padStart(2, '0');
        $('syncLine').textContent = db.hasUpdate
          ? `Обновлено ${hh}:${mm} · Доступна v${db.latestVersion}`
          : `База актуальна (${hh}:${mm}) · v${db.localVersion || '5.3.0'}`;
      }
    }
    renderNotificationControls();
  }

  function saveNotifToggles() {
    const nextPrefs = {
      desktopEnabled: $('extDesktopEnabled').checked,
      pageRadar: $('extPageRadar') ? $('extPageRadar').checked : true,
      events: {
        newReport: $('extEvReport').checked, newProof: $('extEvProof').checked,
        newAppeal: $('extEvAppeal').checked, banDecided: $('extEvBan').checked, unbanDecided: $('extEvUnban').checked, incomingRequest: $('extEvIncoming') ? $('extEvIncoming').checked : true,
      },
    };
    chrome.runtime.sendMessage({ type: 'BL_SET_PREFS', prefs: nextPrefs }, (res) => {
      if (!chrome.runtime.lastError && res?.ok) renderDb(res.db || db, alerts, res.prefs, nativeReady);
    });
  }

  const BRIDGE_FAIL_GUIDE =
    'Автообновление не выполнено. Запустите 1 раз install-autoupdate.bat (Windows) или install-autoupdate.command (Mac) внутри папки расширения — работает из любой папки.';

  function triggerSelfUpdate() {
    const btn = $('installUpdBtn');
    const msg = $('updStatusMsg');
    msg.classList.remove('dm-hidden', 'ok');
    msg.style.whiteSpace = 'pre-line';

    btn.disabled = true;
    btn.textContent = '⏳ Установка...';
    msg.textContent = 'Подключение к локальному мосту и загрузка обновления...';

    chrome.runtime.sendMessage({ type: 'BL_RUN_SELF_UPDATE', url: db.updateDownloadUrl || 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip' }, (res) => {
      if (chrome.runtime.lastError || !res || !res.ok) {
        btn.disabled = false;
        btn.textContent = 'Обновить сейчас';
        const reason = res?.error || chrome.runtime.lastError?.message || 'Мост не отвечает';
        msg.textContent = `${BRIDGE_FAIL_GUIDE}\nПричина: ${reason}`;
        return;
      }
      renderUpdaterStatus(true, prefs);
      msg.classList.add('ok');
      msg.textContent = `✅ Установлена v${res.version || db.latestVersion}! Перезапуск расширения...`;
      btn.textContent = '✅ Готово';
    });
  }

  function checkQuery() {
    const raw = $('checkInput').value.trim().replace(/^@/, '');
    const box = $('resultBox');
    if (!raw) { box.classList.add('dm-hidden'); return; }
    const lower = raw.toLowerCase();
    const found = (db.cases || []).find((c) => String(c.telegramId) === raw || (c.telegramIds || []).some((id) => String(id) === raw) || (c.usernames || []).some((u) => u.toLowerCase() === lower) || (c.emails || []).some((em) => em.toLowerCase() === lower));
    const extEntry = db.externalMap?.[raw] || (db.bedolagaMap?.[raw] ? { reason: db.bedolagaMap[raw], sources: [{ name: 'Внешняя база' }] } : null);

    box.classList.remove('dm-hidden');
    while (box.firstChild) box.removeChild(box.firstChild);
    const title = document.createElement('div'); title.style.fontWeight = '800';
    const desc = document.createElement('div'); desc.style.color = '#aeb4c6'; desc.style.marginTop = '3px';
    const link = document.createElement('a'); link.href = '#';

    if (found) {
      const repCnt = found.reporterCount || (found.reporters || []).length || 1;
      title.textContent = `Статус: ${found.status}${found.status === 'UNBANNED' && found.hadPastBan ? ' (ранее в ЧС)' : ''} · ID ${found.telegramId}${repCnt > 1 ? ` · Жалоб: ${repCnt}` : ''}`;
      desc.textContent = [(found.emails || []).length ? `Email: ${found.emails.join(', ')}` : '', found.summary || 'Найдена карточка на форуме DonMatteo.'].filter(Boolean).join(' · ');
      link.textContent = 'Открыть карточку и историю ↗';
      link.addEventListener('click', (e) => { e.preventDefault(); openTab(`${PORTAL_URL}/#/case/${found.telegramId}`); });
    } else if (extEntry) {
      const srcLabel = (extEntry.sources || []).map((s) => s.name).join(' + ') || 'Внешняя база';
      title.textContent = `Внешний ЧС: ${srcLabel} (ID ${raw})`;
      desc.textContent = `Причина: ${extEntry.reason}`;
      link.textContent = 'Открыть карточку ↗';
      link.addEventListener('click', (e) => { e.preventDefault(); openTab(`${PORTAL_URL}/#/bedolaga/${encodeURIComponent(raw)}`); });
    } else {
      title.textContent = `Не найден в ЧС (${raw})`;
      desc.textContent = 'Совпадений в DonMatteo и подключённых внешних базах нет.';
      link.textContent = '+ Подать жалобу ↗';
      link.addEventListener('click', (e) => {
        e.preventDefault();
        openTab(`${PORTAL_URL}/#/create?${/^\d{5,15}$/.test(raw) ? `id=${raw}` : `user=${encodeURIComponent(raw)}`}`);
      });
    }
    box.appendChild(title); box.appendChild(desc); box.appendChild(link);
  }

  $('tabSearchBtn').addEventListener('click', () => switchTab('search'));
  $('tabAlertsBtn').addEventListener('click', () => switchTab('alerts'));
  $('installUpdBtn').addEventListener('click', triggerSelfUpdate);
  $('manualDownloadBtn').addEventListener('click', () => openTab(db.updateDownloadUrl || 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip'));
  $('autoInstallCheckbox').addEventListener('change', (e) => chrome.runtime.sendMessage({ type: 'BL_SET_PREFS', prefs: { autoInstall: e.target.checked } }));

  // Verified GitHub Auth buttons (no free-text spoofing!)
  $('extOauthLoginBtn').addEventListener('click', () => {
    const cid = String(db?.githubClientId || '').trim();
    const worker = String(db?.oauthWorkerUrl || '').trim().replace(/\/$/, '');
    const err = $('extAuthErr');

    if (cid) {
      $('extOauthLoginBtn').disabled = true;
      $('extOauthLoginBtn').textContent = 'Получение кода GitHub...';
      err.classList.add('dm-hidden');
      chrome.runtime.sendMessage({ type: 'BL_DEVICE_FLOW_START', clientId: cid }, (res) => {
        $('extOauthLoginBtn').disabled = false;
        $('extOauthLoginBtn').textContent = 'Войти через GitHub ↗';
        if (chrome.runtime.lastError || !res || !res.ok) {
          if (worker) { openTab(`${worker}/login`); return; }
          $('extPatBox').classList.remove('dm-hidden');
          err.textContent = res?.error || 'Не удалось получить код Device Flow';
          err.classList.remove('dm-hidden');
          return;
        }
        pendingFlow = res;
        $('extDeviceCodeVal').textContent = res.userCode;
        $('extDeviceStatus').textContent = 'Код готов! Нажмите кнопку ниже — он скопируется и откроется GitHub.';
        $('extDeviceCodeBox').classList.remove('dm-hidden');
        navigator.clipboard?.writeText(res.userCode).catch(() => {});
      });
      return;
    }

    if (worker) { openTab(`${worker}/login`); return; }
    $('extPatBox').classList.remove('dm-hidden');
    openTab('https://github.com/settings/tokens/new?scopes=public_repo&description=DonMatteo%20VPN%20Blacklist');
  });

  $('extDeviceOpenBtn').addEventListener('click', async () => {
    if (!pendingFlow || !pendingFlow.userCode) return;
    try { await navigator.clipboard.writeText(pendingFlow.userCode); } catch (_) {}
    openTab(pendingFlow.verificationUri || 'https://github.com/login/device');
  });

  $('extDeviceCancelBtn').addEventListener('click', () => {
    pendingFlow = null;
    $('extDeviceCodeBox').classList.add('dm-hidden');
    chrome.runtime.sendMessage({ type: 'BL_DEVICE_FLOW_CANCEL' });
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.dm_vpn_blacklist_verified_auth_v53?.newValue?.user) {
      pendingFlow = null;
      verifiedUser = changes.dm_vpn_blacklist_verified_auth_v53.newValue.user;
      renderNotificationControls();
    }
    if (changes.dm_vpn_blacklist_device_flow_v55) {
      pendingFlow = changes.dm_vpn_blacklist_device_flow_v55.newValue || null;
      renderNotificationControls();
    }
  });
  $('extPatToggleBtn').addEventListener('click', () => $('extPatBox').classList.toggle('dm-hidden'));
  $('extPatVerifyBtn').addEventListener('click', () => {
    const tok = $('extPatInput').value.trim();
    const err = $('extAuthErr');
    if (!tok) { err.textContent = 'Вставьте GitHub токен (ghp_...)'; err.classList.remove('dm-hidden'); return; }
    err.classList.add('dm-hidden');
    $('extPatVerifyBtn').disabled = true;
    $('extPatVerifyBtn').textContent = '...';
    chrome.runtime.sendMessage({ type: 'BL_VERIFY_TOKEN', token: tok }, (res) => {
      $('extPatVerifyBtn').disabled = false;
      $('extPatVerifyBtn').textContent = 'Войти';
      if (chrome.runtime.lastError || !res || !res.ok) {
        err.textContent = res?.error || 'Не удалось проверить токен';
        err.classList.remove('dm-hidden');
        return;
      }
      $('extPatInput').value = '';
      $('extPatBox').classList.add('dm-hidden');
      renderDb(res.db || db, alerts, prefs, nativeReady, res.user);
    });
  });
  $('extLogoutBtn').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'BL_LOGOUT_GITHUB' }, (res) => {
      if (!chrome.runtime.lastError && res?.ok) renderDb(res.db || db, alerts, prefs, nativeReady, null);
    });
  });

  for (const id of ['extDesktopEnabled', 'extPageRadar', 'extEvReport', 'extEvProof', 'extEvAppeal', 'extEvBan', 'extEvUnban', 'extEvIncoming']) {
    $(id).addEventListener('change', saveNotifToggles);
  }
  $('testDesktopBtn').addEventListener('click', () => chrome.runtime.sendMessage({ type: 'BL_TEST_DESKTOP_NOTIF' }));
  $('markReadBtn').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'BL_MARK_ALERTS_READ' }, (res) => { if (!chrome.runtime.lastError && res?.alerts) { alerts = res.alerts; renderNotificationControls(); } });
  });
  document.querySelectorAll('[data-url]').forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); openTab(el.getAttribute('data-url')); }));
  $('checkBtn').addEventListener('click', checkQuery);
  $('checkInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') checkQuery(); });
  $('syncBtn').addEventListener('click', () => {
    $('syncLine').textContent = 'Проверка базы, уведомлений и обновлений...';
    chrome.runtime.sendMessage({ type: 'BL_SYNC_NOW' }, (res) => { if (!chrome.runtime.lastError && res?.db) { pendingFlow = res.pendingDeviceFlow || null; renderDb(res.db, res.alerts, res.prefs, res.nativeUpdaterReady, res.verifiedUser); } });
  });

  chrome.runtime.sendMessage({ type: 'BL_GET_DB' }, (res) => {
    if (!chrome.runtime.lastError && res?.db) { pendingFlow = res.pendingDeviceFlow || null; renderDb(res.db, res.alerts, res.prefs, res.nativeUpdaterReady, res.verifiedUser); }
    else chrome.runtime.sendMessage({ type: 'BL_SYNC_NOW' }, (r2) => { if (!chrome.runtime.lastError && r2?.db) renderDb(r2.db, r2.alerts, r2.prefs, r2.nativeUpdaterReady, r2.verifiedUser); });
  });
})();
