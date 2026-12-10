(function initExtPopup() {
  'use strict';

  const PORTAL_URL = 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist';
  let db = { cases: [], bedolagaMap: {}, stats: {} };
  let nativeReady = false;

  function openTab(url) {
    if (!url) return;
    if (chrome?.tabs?.create) chrome.tabs.create({ url });
    else window.open(url, '_blank', 'noopener,noreferrer');
  }

  function renderUpdaterStatus(isReady, prefs) {
    nativeReady = Boolean(isReady);
    const dot = document.getElementById('updaterStatusDot');
    const txt = document.getElementById('updaterStatusText');
    const toggleWrap = document.getElementById('autoInstallToggleWrap');
    const cb = document.getElementById('autoInstallCheckbox');

    if (nativeReady) {
      dot.className = 'dm-dot dm-dot-on';
      txt.textContent = '1-клик автообновление активно';
      toggleWrap.classList.remove('dm-hidden');
      cb.checked = prefs?.autoInstall !== false;
    } else {
      dot.className = 'dm-dot dm-dot-off';
      txt.textContent = 'Для 1-клик обновления запустите 1 раз install-autoupdate.bat';
      toggleWrap.classList.add('dm-hidden');
    }
  }

  function renderDb(nextDb, prefs, isReady) {
    if (typeof isReady === 'boolean') renderUpdaterStatus(isReady, prefs);
    if (!nextDb) return;
    db = nextDb;
    if (typeof db.nativeUpdaterReady === 'boolean') renderUpdaterStatus(db.nativeUpdaterReady, prefs);

    document.getElementById('stBanned').textContent = db.stats?.banned ?? 0;
    document.getElementById('stPending').textContent = db.stats?.pending ?? 0;
    document.getElementById('stBedolaga').textContent = db.bedolagaCount ?? 0;
    if (db.localVersion) document.getElementById('verPill').textContent = `v${db.localVersion}`;

    const banner = document.getElementById('updateBanner');
    if (db.hasUpdate) {
      banner.classList.remove('dm-hidden');
      document.getElementById('newVerText').textContent = `v${db.latestVersion}`;
      const notes = (db.updateChangelog || []).slice(0, 2).join(' · ');
      document.getElementById('updChangelog').textContent = notes || 'Новые функции и улучшения.';
    } else {
      banner.classList.add('dm-hidden');
    }

    if (db.syncedAt) {
      const dt = new Date(db.syncedAt);
      const hh = String(dt.getHours()).padStart(2, '0');
      const mm = String(dt.getMinutes()).padStart(2, '0');
      document.getElementById('syncLine').textContent = db.hasUpdate
        ? `Обновлено ${hh}:${mm} · Доступна v${db.latestVersion}`
        : `База актуальна (${hh}:${mm}) · Версия v${db.localVersion || '4.2.0'}`;
    }
  }

  const BRIDGE_FAIL_GUIDE =
    'Автообновление не выполнено. Инструкция:\n' +
    '1. Скопируйте папку extension в постоянную папку (например, C:\\DonMatteo-Extension на ПК или ~/DonMatteo-Extension на Mac — не из ZIP).\n' +
    '2. На ПК дважды кликните install-autoupdate.bat; на Mac в Терминале выполните: cd ~/DonMatteo-Extension && chmod +x install-autoupdate.command native-updater/*.sh && ./install-autoupdate.command\n' +
    '3. Нажмите ↻ на карточке расширения в браузере.\n' +
    'Проверка: внизу окна расширения загорится зелёный индикатор «1-клик автообновление активно».';

  function triggerSelfUpdate() {
    const btn = document.getElementById('installUpdBtn');
    const msg = document.getElementById('updStatusMsg');
    msg.classList.remove('dm-hidden', 'ok');
    msg.style.whiteSpace = 'pre-line';

    if (!nativeReady) {
      msg.textContent = BRIDGE_FAIL_GUIDE;
      return;
    }

    btn.disabled = true;
    btn.textContent = '⏳ Скачивание и установка...';
    msg.textContent = 'Загрузка архива с GitHub и обновление файлов...';

    chrome.runtime.sendMessage(
      { type: 'BL_RUN_SELF_UPDATE', url: db.updateDownloadUrl || '__EXT_DOWNLOAD_URL__' },
      (res) => {
        if (chrome.runtime.lastError || !res || !res.ok) {
          btn.disabled = false;
          btn.textContent = '⚡ Обновить сейчас';
          const detail = res?.error || chrome.runtime.lastError?.message || '';
          msg.textContent = detail && detail.includes('Инструкция:')
            ? `${BRIDGE_FAIL_GUIDE}\nПричина: ${detail}`
            : `${BRIDGE_FAIL_GUIDE}${detail ? `\nПричина: ${detail}` : ''}`;
          return;
        }
        msg.classList.add('ok');
        msg.textContent = `✅ Установлена v${res.version || db.latestVersion}! Перезапуск расширения...`;
        btn.textContent = '✅ Готово';
      }
    );
  }

  function checkQuery() {
    const raw = document.getElementById('checkInput').value.trim().replace(/^@/, '');
    const box = document.getElementById('resultBox');
    if (!raw) { box.classList.add('dm-hidden'); return; }

    const lower = raw.toLowerCase();
    const found = (db.cases || []).find(
      (c) => String(c.telegramId) === raw || (c.usernames || []).some((u) => u.toLowerCase() === lower)
    );
    const bedReason = db.bedolagaMap ? db.bedolagaMap[raw] : null;

    box.classList.remove('dm-hidden');
    while (box.firstChild) box.removeChild(box.firstChild);

    const title = document.createElement('div');
    title.style.fontWeight = '800';
    const desc = document.createElement('div');
    desc.style.color = '#aeb4c6';
    desc.style.marginTop = '3px';
    const link = document.createElement('a');
    link.href = '#';

    if (found) {
      title.textContent = `Статус: ${found.status} (ID ${found.telegramId})`;
      desc.textContent = found.summary || 'Найдена тема на форуме DonMatteo.';
      link.textContent = 'Открыть тему и доказательства ↗';
      link.addEventListener('click', (e) => { e.preventDefault(); openTab(`${PORTAL_URL}/#/case/${found.telegramId}`); });
    } else if (bedReason) {
      title.textContent = `📦 Бан из BEDOLAGA-DEV/VPN-BLACKLIST (ID ${raw})`;
      desc.textContent = `Причина: ${bedReason}`;
      link.textContent = 'Открыть карточку ↗';
      link.addEventListener('click', (e) => { e.preventDefault(); openTab(`${PORTAL_URL}/#/bedolaga/${encodeURIComponent(raw)}`); });
    } else {
      title.textContent = `✅ Не найден в ЧС (${raw})`;
      desc.textContent = 'В DonMatteo и BEDOLAGA-DEV/VPN-BLACKLIST совпадений нет.';
      link.textContent = 'Создать тему / жалобу ↗';
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const isId = /^\d{5,15}$/.test(raw);
        openTab(`${PORTAL_URL}/#/create?${isId ? `id=${raw}` : `user=${encodeURIComponent(raw)}`}`);
      });
    }

    box.appendChild(title);
    box.appendChild(desc);
    box.appendChild(link);
  }

  document.getElementById('installUpdBtn').addEventListener('click', triggerSelfUpdate);
  document.getElementById('manualDownloadBtn').addEventListener('click', () => {
    openTab(db.updateDownloadUrl || 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip');
  });
  document.getElementById('autoInstallCheckbox').addEventListener('change', (e) => {
    chrome.runtime.sendMessage({ type: 'BL_SET_PREFS', prefs: { autoInstall: e.target.checked } });
  });

  document.querySelectorAll('[data-url]').forEach((el) => {
    el.addEventListener('click', (e) => { e.preventDefault(); openTab(el.getAttribute('data-url')); });
  });
  document.getElementById('checkBtn').addEventListener('click', checkQuery);
  document.getElementById('checkInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') checkQuery(); });
  document.getElementById('syncBtn').addEventListener('click', () => {
    document.getElementById('syncLine').textContent = 'Проверка базы и обновлений...';
    chrome.runtime.sendMessage({ type: 'BL_SYNC_NOW' }, (res) => {
      if (!chrome.runtime.lastError && res?.db) renderDb(res.db, res.prefs, res.nativeUpdaterReady);
    });
  });

  chrome.runtime.sendMessage({ type: 'BL_GET_DB' }, (res) => {
    if (!chrome.runtime.lastError && res?.db) {
      renderDb(res.db, res.prefs, res.nativeUpdaterReady);
    } else {
      chrome.runtime.sendMessage({ type: 'BL_SYNC_NOW' }, (r2) => {
        if (!chrome.runtime.lastError && r2?.db) renderDb(r2.db, r2.prefs, r2.nativeUpdaterReady);
      });
    }
  });
})();
