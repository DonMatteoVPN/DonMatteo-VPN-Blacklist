(function initExtPopupV5() {
  'use strict';
  const PORTAL_URL = 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist';
  let db = { cases: [], externalMap: {}, bedolagaMap: {}, stats: {} };
  let alerts = [];
  let prefs = { autoInstall: true, githubLogin: '', desktopEnabled: true, pageRadar: true, events: {} };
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
    $('extGhLogin').value = prefs.githubLogin || '';
    const roleObj = db?.roleObj || null;
    const mandatory = Array.isArray(db?.mandatoryEvents) ? db.mandatoryEvents : [];
    $('extRoleLine').textContent = roleObj
      ? `${roleObj.icon || '🏷'} Роль: ${roleObj.name}${mandatory.length ? ` · Обязательных: ${mandatory.length}` : ''}`
      : (prefs.githubLogin ? `Логин @${prefs.githubLogin} · Участник` : 'Привяжите GitHub логин для роли модератора');
    $('extDesktopEnabled').checked = mandatory.length > 0 ? true : (prefs.desktopEnabled !== false);
    $('extDesktopEnabled').disabled = mandatory.length > 0;
    if ($('extPageRadar')) $('extPageRadar').checked = prefs.pageRadar !== false;

    for (const [evKey, cbId] of [['newReport', 'extEvReport'], ['newProof', 'extEvProof'], ['newAppeal', 'extEvAppeal'], ['banDecided', 'extEvBan'], ['unbanDecided', 'extEvUnban']]) {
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
      const strong = document.createElement('strong'); strong.textContent = `${a.icon || '🔔'} ${a.title}${a.mandatory ? ' 🔒' : ''}`;
      const desc = document.createElement('div'); desc.style.color = '#9ca5bc'; desc.textContent = a.body || '';
      row.appendChild(strong); row.appendChild(desc);
      row.addEventListener('click', () => openTab(a.url));
      listEl.appendChild(row);
    }
  }

  function renderDb(nextDb, nextAlerts, nextPrefs, isReady) {
    if (nextPrefs) prefs = nextPrefs;
    if (Array.isArray(nextAlerts)) alerts = nextAlerts;
    if (typeof isReady === 'boolean') renderUpdaterStatus(isReady, prefs);
    if (nextDb) {
      db = nextDb;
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
          : `База актуальна (${hh}:${mm}) · v${db.localVersion || '5.0.0'}`;
      }
    }
    renderNotificationControls();
  }

  function saveNotifToggles() {
    const nextPrefs = {
      githubLogin: $('extGhLogin').value.replace(/^@+/, '').trim(),
      desktopEnabled: $('extDesktopEnabled').checked,
      pageRadar: $('extPageRadar') ? $('extPageRadar').checked : true,
      events: {
        newReport: $('extEvReport').checked, newProof: $('extEvProof').checked,
        newAppeal: $('extEvAppeal').checked, banDecided: $('extEvBan').checked, unbanDecided: $('extEvUnban').checked,
      },
    };
    chrome.runtime.sendMessage({ type: 'BL_SET_PREFS', prefs: nextPrefs }, (res) => {
      if (!chrome.runtime.lastError && res?.ok) renderDb(res.db || db, alerts, res.prefs, nativeReady);
    });
  }

  const BRIDGE_FAIL_GUIDE =
    'Автообновление не выполнено. Инструкция:\n' +
    '1. Скопируйте папку extension в постоянную папку (C:\\DonMatteo-Extension или ~/DonMatteo-Extension — не из ZIP).\n' +
    '2. На ПК запустите install-autoupdate.bat; на Mac: cd ~/DonMatteo-Extension && chmod +x install-autoupdate.command native-updater/*.sh && ./install-autoupdate.command\n' +
    '3. Нажмите ↻ на карточке расширения в браузере.';

  function triggerSelfUpdate() {
    const btn = $('installUpdBtn');
    const msg = $('updStatusMsg');
    msg.classList.remove('dm-hidden', 'ok');
    msg.style.whiteSpace = 'pre-line';
    if (!nativeReady) { msg.textContent = BRIDGE_FAIL_GUIDE; return; }
    btn.disabled = true; btn.textContent = '⏳ Установка...';
    msg.textContent = 'Загрузка архива с GitHub и обновление файлов...';
    chrome.runtime.sendMessage({ type: 'BL_RUN_SELF_UPDATE', url: db.updateDownloadUrl || 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip' }, (res) => {
      if (chrome.runtime.lastError || !res || !res.ok) {
        btn.disabled = false; btn.textContent = '⚡ Обновить сейчас';
        msg.textContent = `${BRIDGE_FAIL_GUIDE}${res?.error ? `\nПричина: ${res.error}` : ''}`;
        return;
      }
      msg.classList.add('ok');
      msg.textContent = `✅ Установлена v${res.version || db.latestVersion}! Перезапуск...`;
      btn.textContent = '✅ Готово';
    });
  }

  function checkQuery() {
    const raw = $('checkInput').value.trim().replace(/^@/, '');
    const box = $('resultBox');
    if (!raw) { box.classList.add('dm-hidden'); return; }
    const lower = raw.toLowerCase();
    const found = (db.cases || []).find((c) => String(c.telegramId) === raw || (c.usernames || []).some((u) => u.toLowerCase() === lower) || (c.emails || []).some((em) => em.toLowerCase() === lower));
    const extEntry = db.externalMap?.[raw] || (db.bedolagaMap?.[raw] ? { reason: db.bedolagaMap[raw], sources: [{ name: 'BEDOLAGA-DEV/VPN-BLACKLIST' }] } : null);

    box.classList.remove('dm-hidden');
    while (box.firstChild) box.removeChild(box.firstChild);
    const title = document.createElement('div'); title.style.fontWeight = '800';
    const desc = document.createElement('div'); desc.style.color = '#aeb4c6'; desc.style.marginTop = '3px';
    const link = document.createElement('a'); link.href = '#';

    if (found) {
      const repCnt = found.reporterCount || (found.reporters || []).length || 1;
      title.textContent = `Статус: ${found.status}${found.status === 'UNBANNED' && found.hadPastBan ? ' (ранее в ЧС)' : ''} · ID ${found.telegramId}${repCnt > 1 ? ` · Жалоб: ${repCnt}` : ''}`;
      desc.textContent = [(found.emails || []).length ? `📧 ${found.emails.join(', ')}` : '', found.summary || 'Найдена карточка на форуме DonMatteo.'].filter(Boolean).join(' · ');
      link.textContent = 'Открыть карточку и историю ↗';
      link.addEventListener('click', (e) => { e.preventDefault(); openTab(`${PORTAL_URL}/#/case/${found.telegramId}`); });
    } else if (extEntry) {
      const srcLabel = (extEntry.sources || []).map((s) => s.name).join(' + ') || 'BEDOLAGA-DEV/VPN-BLACKLIST';
      title.textContent = `📦 Внешний ЧС: ${srcLabel} (ID ${raw})`;
      desc.textContent = `Причина: ${extEntry.reason}`;
      link.textContent = 'Открыть карточку ↗';
      link.addEventListener('click', (e) => { e.preventDefault(); openTab(`${PORTAL_URL}/#/bedolaga/${encodeURIComponent(raw)}`); });
    } else {
      title.textContent = `✅ Не найден в ЧС (${raw})`;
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
  $('saveGhLoginBtn').addEventListener('click', saveNotifToggles);
  $('extGhLogin').addEventListener('keydown', (e) => { if (e.key === 'Enter') saveNotifToggles(); });
  for (const id of ['extDesktopEnabled', 'extPageRadar', 'extEvReport', 'extEvProof', 'extEvAppeal', 'extEvBan', 'extEvUnban']) $(id).addEventListener('change', saveNotifToggles);
  $('testDesktopBtn').addEventListener('click', () => chrome.runtime.sendMessage({ type: 'BL_TEST_DESKTOP_NOTIF' }));
  $('markReadBtn').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'BL_MARK_ALERTS_READ' }, (res) => { if (!chrome.runtime.lastError && res?.alerts) { alerts = res.alerts; renderNotificationControls(); } });
  });
  document.querySelectorAll('[data-url]').forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); openTab(el.getAttribute('data-url')); }));
  $('checkBtn').addEventListener('click', checkQuery);
  $('checkInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') checkQuery(); });
  $('syncBtn').addEventListener('click', () => {
    $('syncLine').textContent = 'Проверка базы, уведомлений и обновлений...';
    chrome.runtime.sendMessage({ type: 'BL_SYNC_NOW' }, (res) => { if (!chrome.runtime.lastError && res?.db) renderDb(res.db, res.alerts, res.prefs, res.nativeUpdaterReady); });
  });

  chrome.runtime.sendMessage({ type: 'BL_GET_DB' }, (res) => {
    if (!chrome.runtime.lastError && res?.db) renderDb(res.db, res.alerts, res.prefs, res.nativeUpdaterReady);
    else chrome.runtime.sendMessage({ type: 'BL_SYNC_NOW' }, (r2) => { if (!chrome.runtime.lastError && r2?.db) renderDb(r2.db, r2.alerts, r2.prefs, r2.nativeUpdaterReady); });
  });
})();
