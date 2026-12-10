/**
 * DonMatteo Eco System — VPN Blacklist — Telegram Web Live Radar (Shadow DOM, Trusted-Types Safe)
 */
(function initTelegramWebGuard() {
  'use strict';

  const STORAGE_KEY = 'dm_vpn_blacklist_db_v1';
  const PORTAL_URL = 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist';

  let cachedDb = { cases: [], bedolagaIds: [] };
  let bedolagaSet = new Set();
  let lastCheckedKey = '';
  let hostEl = null;
  let shadow = null;
  let badgeEl = null;

  function hydrate(db) {
    if (!db) return;
    cachedDb = db;
    bedolagaSet = new Set((db.bedolagaIds || []).map(String));
    scanCurrentChat();
  }

  function loadInitialDb() {
    try {
      chrome.storage.local.get(STORAGE_KEY, (r) => {
        if (!chrome.runtime.lastError && r && r[STORAGE_KEY]) {
          hydrate(r[STORAGE_KEY]);
        }
      });
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes[STORAGE_KEY]?.newValue) {
          hydrate(changes[STORAGE_KEY].newValue);
        }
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
      :host { all: initial; position: fixed; right: 18px; bottom: 18px; z-index: 2147483647; font-family: 'Segoe UI', system-ui, sans-serif; }
      .card {
        display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 14px;
        background: rgba(11, 9, 26, 0.94); color: #f5f2ff;
        border: 1.5px solid rgba(255, 77, 109, 0.72);
        box-shadow: 0 12px 32px rgba(0,0,0,0.6), 0 0 20px rgba(255, 77, 109, 0.25);
        max-width: 350px;
      }
      .card.warn { border-color: rgba(255, 184, 77, 0.72); }
      .card.info { border-color: rgba(56, 189, 248, 0.72); }
      .card.hidden { display: none; }
      .title { font-size: 12.5px; font-weight: 800; margin-bottom: 2px; }
      .desc { font-size: 11px; color: #c7bfe3; line-height: 1.35; }
      .actions { display: flex; gap: 6px; margin-top: 7px; }
      .btn {
        font-size: 11px; font-weight: 700; padding: 4px 9px; border-radius: 8px;
        text-decoration: none; color: #0a0816; background: linear-gradient(90deg, #ff8a2b, #2ee59d);
        border: none; cursor: pointer;
      }
      .btn-close {
        background: rgba(255,255,255,0.08); color: #ccc; border: 1px solid rgba(255,255,255,0.16);
        width: 24px; height: 24px; border-radius: 7px; cursor: pointer; flex-shrink: 0;
      }
    `;
    shadow.appendChild(style);
    badgeEl = document.createElement('div');
    badgeEl.className = 'card hidden';
    shadow.appendChild(badgeEl);
    document.body.appendChild(hostEl);
  }

  function renderAlert(kind, titleText, descText, linkUrl, linkLabel) {
    ensureWidget();
    while (badgeEl.firstChild) badgeEl.removeChild(badgeEl.firstChild);
    badgeEl.className = `card ${kind}`;

    const body = document.createElement('div');
    body.style.flex = '1';
    const title = document.createElement('div');
    title.className = 'title';
    title.textContent = titleText;
    const desc = document.createElement('div');
    desc.className = 'desc';
    desc.textContent = descText;

    const actions = document.createElement('div');
    actions.className = 'actions';
    const link = document.createElement('a');
    link.className = 'btn';
    link.href = linkUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = linkLabel;
    actions.appendChild(link);

    body.appendChild(title);
    body.appendChild(desc);
    body.appendChild(actions);

    const closeBtn = document.createElement('button');
    closeBtn.className = 'btn-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => badgeEl.classList.add('hidden'));

    badgeEl.appendChild(body);
    badgeEl.appendChild(closeBtn);
  }

  function hideAlert() {
    if (badgeEl) badgeEl.classList.add('hidden');
  }

  function extractTargetFromTelegram() {
    const hash = (window.location.hash || '').replace(/^#/, '');
    const idMatch = hash.match(/^(\d{5,15})$/);
    const userHashMatch = hash.match(/^@([A-Za-z0-9_]{4,64})$/);

    let tgId = idMatch ? idMatch[1] : '';
    let username = userHashMatch ? userHashMatch[1] : '';

    if (!username) {
      const profileLinks = document.querySelectorAll('.chat-info .subtitle, .profile-info a, [class*="Username"]');
      for (const node of profileLinks) {
        const m = (node.textContent || '').match(/@([A-Za-z0-9_]{4,64})/);
        if (m) {
          username = m[1];
          break;
        }
      }
    }

    return { tgId, username };
  }

  function scanCurrentChat() {
    const { tgId, username } = extractTargetFromTelegram();
    const key = `${tgId}|${username.toLowerCase()}`;
    if (key === lastCheckedKey) return;
    lastCheckedKey = key;

    if (!tgId && !username) {
      hideAlert();
      return;
    }

    const lowerUser = username.toLowerCase();
    const matched = (cachedDb.cases || []).find(
      (c) =>
        (tgId && String(c.telegramId) === tgId) ||
        (lowerUser && (c.usernames || []).some((u) => u.toLowerCase() === lowerUser))
    );

    if (matched) {
      const url = `${PORTAL_URL}/#case/${matched.telegramId}`;
      if (matched.status === 'BANNED' || matched.status === 'APPEALED') {
        renderAlert(
          '',
          `🔴 DonMatteo Blacklist: пользователь в ЧС!`,
          `ID ${matched.telegramId} — ${matched.summary || 'Подтверждённое нарушение'}`,
          url,
          'Открыть доказательства ↗'
        );
        return;
      }
      if (matched.status === 'PENDING') {
        renderAlert(
          'warn',
          `🟡 Идёт голосование за бан`,
          `По ID ${matched.telegramId} открыта заявка (ЗА: ${matched.votes?.scoreFor || 0})`,
          url,
          'Посмотреть и проголосовать ↗'
        );
        return;
      }
    }

    if (tgId && bedolagaSet.has(tgId)) {
      renderAlert(
        'info',
        `📦 Бан из BEDOLAGA-DEV/VPN-BLACKLIST`,
        `Telegram ID ${tgId} числится в синхронизированной базе BEDOLAGA-DEV/VPN-BLACKLIST.`,
        `${PORTAL_URL}/#bedolaga/${tgId}`,
        'Открыть в DonMatteo Blacklist ↗'
      );
      return;
    }

    hideAlert();
  }

  loadInitialDb();
  window.addEventListener('hashchange', scanCurrentChat);
  setInterval(scanCurrentChat, 2500);
})();
