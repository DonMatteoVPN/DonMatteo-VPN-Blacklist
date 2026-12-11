/**
 * DonMatteo Eco System — VPN Blacklist — Telegram Web Live Radar v5.0.0 (Multi-Source + Unban History + Reporters)
 */
(function initTelegramWebGuard() {
  'use strict';

  const STORAGE_KEY = 'dm_vpn_blacklist_db_v3';
  const PORTAL_URL = 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist';

  let cachedDb = { cases: [], externalMap: {}, bedolagaMap: {} };
  let lastCheckedKey = '';
  let hostEl = null;
  let shadow = null;
  let badgeEl = null;

  function hydrate(db) {
    if (!db) return;
    cachedDb = db;
    scanCurrentChat();
  }

  function loadInitialDb() {
    try {
      chrome.storage.local.get(STORAGE_KEY, (r) => {
        if (!chrome.runtime.lastError && r && r[STORAGE_KEY]) hydrate(r[STORAGE_KEY]);
      });
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes[STORAGE_KEY]?.newValue) hydrate(changes[STORAGE_KEY].newValue);
      });
    } catch (_) {}
  }

  function ensureWidget() {
    if (hostEl && hostEl.isConnected) return;
    hostEl = document.createElement('div');
    hostEl.setAttribute('data-dm-vpn-blacklist', '1');
    shadow = hostEl.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; position: fixed; right: 18px; bottom: 18px; z-index: 2147483647; font-family: 'Inter', 'Segoe UI', system-ui, sans-serif; }
      .card {
        display: flex; align-items: flex-start; gap: 10px; padding: 12px 14px; border-radius: 14px;
        background: #11131b; color: #f3f4f8; border: 1.5px solid rgba(239, 68, 68, 0.72);
        box-shadow: 0 14px 36px rgba(0,0,0,0.62); max-width: 365px;
      }
      .card.warn { border-color: rgba(245, 158, 11, 0.75); }
      .card.info { border-color: rgba(56, 189, 248, 0.75); }
      .card.ok   { border-color: rgba(16, 185, 129, 0.75); }
      .card.hidden { display: none; }
      .title { font-size: 13px; font-weight: 800; margin-bottom: 3px; }
      .desc { font-size: 11.5px; color: #aeb4c6; line-height: 1.38; }
      .actions { display: flex; gap: 6px; margin-top: 8px; }
      .btn { font-size: 11.5px; font-weight: 700; padding: 5px 10px; border-radius: 8px; text-decoration: none; color: #fff; background: #ff7a18; border: none; cursor: pointer; }
      .btn-close { background: rgba(255,255,255,0.08); color: #ccc; border: 1px solid rgba(255,255,255,0.14); width: 24px; height: 24px; border-radius: 7px; cursor: pointer; flex-shrink: 0; }
    `;
    shadow.appendChild(style);
    badgeEl = document.createElement('div');
    badgeEl.className = 'card hidden';
    shadow.appendChild(badgeEl);
    (document.body || document.documentElement).appendChild(hostEl);
  }

  function showBanner({ level, title, desc, url, btnText }) {
    ensureWidget();
    badgeEl.className = `card ${level || ''}`;
    while (badgeEl.firstChild) badgeEl.removeChild(badgeEl.firstChild);

    const body = document.createElement('div');
    body.style.flex = '1';
    const t = document.createElement('div'); t.className = 'title'; t.textContent = title;
    const d = document.createElement('div'); d.className = 'desc'; d.textContent = desc;
    const actions = document.createElement('div'); actions.className = 'actions';
    const link = document.createElement('a');
    link.className = 'btn'; link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    link.textContent = btnText || 'Открыть досье ↗';
    actions.appendChild(link);
    body.appendChild(t); body.appendChild(d); body.appendChild(actions);

    const close = document.createElement('button');
    close.className = 'btn-close'; close.type = 'button'; close.textContent = '✕';
    close.addEventListener('click', () => badgeEl.classList.add('hidden'));

    badgeEl.appendChild(body); badgeEl.appendChild(close);
  }

  function hideBanner() { if (badgeEl) badgeEl.classList.add('hidden'); }

  function extractTargetFromTelegramWeb() {
    const hash = window.location.hash || '';
    const idMatch = hash.match(/#(\d{5,15})\b/);
    const userMatch = hash.match(/#@?([A-Za-z][A-Za-z0-9_]{3,63})\b/);
    let tgId = idMatch ? idMatch[1] : '';
    let username = userMatch ? userMatch[1].toLowerCase() : '';
    if (!tgId) {
      const pid = document.querySelector('[data-peer-id].active, .chat-info [data-peer-id]')?.getAttribute('data-peer-id') || '';
      if (/^\d{5,15}$/.test(pid)) tgId = pid;
    }
    if (!username) {
      const u2 = (document.querySelector('.Profile, .RightColumn, .chat-info')?.textContent || '').slice(0, 600).match(/@([A-Za-z][A-Za-z0-9_]{3,63})/);
      if (u2) username = u2[1].toLowerCase();
    }
    return { tgId, username };
  }

  function scanCurrentChat() {
    const { tgId, username } = extractTargetFromTelegramWeb();
    const key = `${tgId}|${username}`;
    if (!tgId && !username) { lastCheckedKey = ''; hideBanner(); return; }
    if (key === lastCheckedKey) return;
    lastCheckedKey = key;

    const cases = Array.isArray(cachedDb.cases) ? cachedDb.cases : [];
    const found = cases.find((c) => (tgId && String(c.telegramId) === tgId) || (username && (c.usernames || []).some((u) => u.toLowerCase() === username)));

    if (found) {
      const repCnt = found.reporterCount || (found.reporters || []).length || 1;
      const repInfo = repCnt > 1 ? ` · Жалоб: ${repCnt}` : '';
      if (found.status === 'BANNED') {
        showBanner({ level: '', title: `🔴 В чёрном списке (ID ${found.telegramId}${repInfo})`, desc: found.summary || 'Подтверждённое нарушение с доказательствами.', url: `${PORTAL_URL}/#/case/${found.telegramId}` });
        return;
      }
      if (found.status === 'PENDING' || found.status === 'APPEALED') {
        showBanner({ level: 'warn', title: `🟡 ${found.status === 'APPEALED' ? 'На апелляции' : 'На голосовании'} (ID ${found.telegramId}${repInfo})`, desc: found.summary || 'Идёт рассмотрение жалобы.', url: `${PORTAL_URL}/#/case/${found.telegramId}` });
        return;
      }
      if (found.status === 'UNBANNED' && found.hadPastBan) {
        showBanner({ level: 'ok', title: `🟢 Разбанен · Ранее в ЧС (ID ${found.telegramId})`, desc: found.lastVerdict?.note || found.summary || 'Откройте карточку для истории.', url: `${PORTAL_URL}/#/case/${found.telegramId}`, btnText: 'История кейса ↗' });
        return;
      }
    }

    const extEntry = tgId ? (cachedDb.externalMap?.[tgId] || (cachedDb.bedolagaMap?.[tgId] ? { reason: cachedDb.bedolagaMap[tgId], sources: [{ name: 'BEDOLAGA-DEV/VPN-BLACKLIST' }] } : null)) : null;
    if (extEntry) {
      const srcNames = (extEntry.sources || []).map((s) => s.name).join(' + ') || 'BEDOLAGA-DEV/VPN-BLACKLIST';
      showBanner({ level: 'info', title: `📦 Внешний ЧС: ${srcNames} (ID ${tgId})`, desc: `Причина: ${extEntry.reason}`, url: `${PORTAL_URL}/#/bedolaga/${tgId}` });
      return;
    }
    hideBanner();
  }

  loadInitialDb();
  window.addEventListener('hashchange', () => setTimeout(scanCurrentChat, 250));
  setInterval(scanCurrentChat, 1600);
})();
