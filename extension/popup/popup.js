(function initExtPopup() {
  'use strict';

  const PORTAL_URL = 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist';
  let db = { cases: [], bedolagaIds: [], stats: {} };

  function openTab(url) {
    if (!url) return;
    if (chrome?.tabs?.create) chrome.tabs.create({ url });
    else window.open(url, '_blank', 'noopener,noreferrer');
  }

  function renderDb(nextDb) {
    if (!nextDb) return;
    db = nextDb;
    document.getElementById('stBanned').textContent = db.stats?.banned ?? 0;
    document.getElementById('stPending').textContent = db.stats?.pending ?? 0;
    document.getElementById('stBedolaga').textContent = db.bedolagaCount ?? 0;

    if (db.localVersion) {
      document.getElementById('verPill').textContent = `v${db.localVersion}`;
    }

    const banner = document.getElementById('updateBanner');
    if (db.hasUpdate) {
      banner.classList.remove('dm-hidden');
      document.getElementById('newVerText').textContent = `v${db.latestVersion}`;
      const notes = (db.updateChangelog || []).slice(0, 2).join(' · ');
      document.getElementById('updChangelog').textContent = notes || 'Новые функции и улучшения безопасности.';
      document.getElementById('downloadUpdBtn').onclick = () => openTab(db.updateDownloadUrl || 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip');
    } else {
      banner.classList.add('dm-hidden');
    }

    if (db.syncedAt) {
      const dt = new Date(db.syncedAt);
      const hh = String(dt.getHours()).padStart(2, '0');
      const mm = String(dt.getMinutes()).padStart(2, '0');
      document.getElementById('syncLine').textContent = db.hasUpdate
        ? `Обновлено ${hh}:${mm} · Доступна новая версия v${db.latestVersion}`
        : `База актуальна (${hh}:${mm}) · Версия v${db.localVersion || '3.0.0'}`;
    }
  }

  function checkQuery() {
    const raw = document.getElementById('checkInput').value.trim().replace(/^@/, '');
    const box = document.getElementById('resultBox');
    if (!raw) { box.classList.add('dm-hidden'); return; }

    const lower = raw.toLowerCase();
    const found = (db.cases || []).find(
      (c) => String(c.telegramId) === raw || (c.usernames || []).some((u) => u.toLowerCase() === lower)
    );
    const inBedolaga = (db.bedolagaIds || []).includes(raw);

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
    } else if (inBedolaga) {
      title.textContent = `📦 Бан из BEDOLAGA-DEV/VPN-BLACKLIST (ID ${raw})`;
      desc.textContent = 'Присутствует в синхронизированной базе BEDOLAGA-DEV/VPN-BLACKLIST.';
      link.textContent = 'Открыть карточку ↗';
      link.addEventListener('click', (e) => { e.preventDefault(); openTab(`${PORTAL_URL}/#/bedolaga/${encodeURIComponent(raw)}`); });
    } else {
      title.textContent = `✅ Не найден в ЧС (${raw})`;
      desc.textContent = 'В DonMatteo и BEDOLAGA-DEV/VPN-BLACKLIST совпадений нет.';
      link.textContent = 'Создать тему / жалобу ↗';
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const isId = /^\d{5,15}$/.test(raw);
        const param = isId ? `id=${raw}` : `user=${encodeURIComponent(raw)}`;
        openTab(`${PORTAL_URL}/#/create?${param}`);
      });
    }

    box.appendChild(title);
    box.appendChild(desc);
    box.appendChild(link);
  }

  document.querySelectorAll('[data-url]').forEach((el) => {
    el.addEventListener('click', (e) => { e.preventDefault(); openTab(el.getAttribute('data-url')); });
  });
  document.getElementById('checkBtn').addEventListener('click', checkQuery);
  document.getElementById('checkInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') checkQuery(); });
  document.getElementById('syncBtn').addEventListener('click', () => {
    document.getElementById('syncLine').textContent = 'Проверка базы и обновлений...';
    chrome.runtime.sendMessage({ type: 'BL_SYNC_NOW' }, (res) => {
      if (!chrome.runtime.lastError && res?.db) renderDb(res.db);
    });
  });

  chrome.runtime.sendMessage({ type: 'BL_GET_DB' }, (res) => {
    if (!chrome.runtime.lastError && res?.db) renderDb(res.db);
    else {
      chrome.runtime.sendMessage({ type: 'BL_SYNC_NOW' }, (r2) => {
        if (!chrome.runtime.lastError && r2?.db) renderDb(r2.db);
      });
    }
  });
})();
