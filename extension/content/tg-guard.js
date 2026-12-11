/**
 * DonMatteo Eco System — VPN Blacklist — Universal Real-Time Browser Radar v5.1.0
 * - Real-time inline highlighting of banned Emails & @usernames across ALL sites (mail, panels, web)
 * - Live chat radar in Telegram Web (ID, @username & Email)
 * - Floating Shadow DOM alert card with ban status, reason, reporter count & 1-click dossier link
 */
(function initDonMatteoUniversalRadar() {
  'use strict';

  const STORAGE_KEY = 'dm_vpn_blacklist_db_v3';
  const PREFS_KEY = 'dm_vpn_blacklist_prefs_v50';
  const PORTAL_URL = 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist';
  const IS_TELEGRAM_WEB = /(^|\.)web\.telegram\.org$/i.test(window.location.hostname || '');
  const IS_OUR_PORTAL = (window.location.href || '').startsWith(PORTAL_URL);

  if (IS_OUR_PORTAL) return; // Don't highlight inside our own blacklist portal!

  let cachedDb = { cases: [], externalMap: {}, bedolagaMap: {} };
  let pageRadarEnabled = true;
  let emailMap = new Map();     // email -> caseObj
  let userMap = new Map();      // username -> caseObj
  let idCaseMap = new Map();    // tgId -> caseObj
  let lastTgKey = '';
  let dismissedForPage = false;
  let scanTimer = null;

  let hostEl = null;
  let shadow = null;
  let badgeEl = null;

  const SKIP_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION',
    'IFRAME', 'SVG', 'CANVAS', 'HEAD', 'TITLE', 'META', 'LINK', 'MARK',
  ]);

  function rebuildIndexes(db) {
    emailMap = new Map();
    userMap = new Map();
    idCaseMap = new Map();
    const cases = Array.isArray(db?.cases) ? db.cases : [];
    for (const c of cases) {
      if (!c || !c.telegramId) continue;
      // Only alert/highlight BANNED, PENDING, APPEALED, or UNBANNED with past ban
      if (!['BANNED', 'PENDING', 'APPEALED', 'UNBANNED'].includes(c.status)) continue;
      if (c.status === 'UNBANNED' && !c.hadPastBan) continue;

      idCaseMap.set(String(c.telegramId), c);
      for (const u of (c.usernames || [])) {
        const cleanU = String(u || '').replace(/^@+/, '').trim().toLowerCase();
        if (cleanU.length >= 3) userMap.set(cleanU, c);
      }
      for (const em of (c.emails || [])) {
        const cleanE = String(em || '').trim().toLowerCase();
        if (cleanE.includes('@')) emailMap.set(cleanE, c);
      }
    }
  }

  function injectMarkStylesOnce() {
    if (document.getElementById('dm-bl-inline-style')) return;
    const style = document.createElement('style');
    style.id = 'dm-bl-inline-style';
    style.textContent = `
      mark.dm-bl-hit {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 1px 6px;
        border-radius: 6px;
        font-weight: 700;
        cursor: pointer;
        text-decoration: none;
        line-height: 1.35;
        background: rgba(239, 68, 68, 0.22);
        color: #fecaca;
        border: 1px solid rgba(239, 68, 68, 0.65);
        box-shadow: 0 0 0 1px rgba(239, 68, 68, 0.15);
      }
      mark.dm-bl-hit.dm-bl-warn {
        background: rgba(245, 158, 11, 0.22);
        color: #fde68a;
        border-color: rgba(245, 158, 11, 0.65);
      }
      mark.dm-bl-hit.dm-bl-past {
        background: rgba(16, 185, 129, 0.2);
        color: #a7f3d0;
        border-color: rgba(16, 185, 129, 0.6);
      }
      mark.dm-bl-hit:hover { filter: brightness(1.18); }
    `;
    (document.head || document.documentElement).appendChild(style);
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
        display: flex; align-items: flex-start; gap: 10px; padding: 13px 15px; border-radius: 14px;
        background: rgba(15, 17, 26, 0.96); color: #f3f4f8; backdrop-filter: blur(12px);
        border: 1.5px solid rgba(239, 68, 68, 0.78);
        box-shadow: 0 16px 40px rgba(0,0,0,0.68); max-width: 380px;
      }
      .card.warn { border-color: rgba(245, 158, 11, 0.8); }
      .card.info { border-color: rgba(56, 189, 248, 0.8); }
      .card.ok   { border-color: rgba(16, 185, 129, 0.78); }
      .card.hidden { display: none; }
      .title { font-size: 13px; font-weight: 800; margin-bottom: 4px; color: #fff; }
      .meta  { font-size: 11px; font-weight: 700; color: #ffba7a; margin-bottom: 4px; word-break: break-word; }
      .desc  { font-size: 11.5px; color: #b5bccf; line-height: 1.38; }
      .actions { display: flex; gap: 6px; margin-top: 9px; flex-wrap: wrap; }
      .btn { font-size: 11.5px; font-weight: 700; padding: 5px 11px; border-radius: 8px; text-decoration: none; color: #fff; background: linear-gradient(135deg, #ff7a18, #ff9938); border: none; cursor: pointer; }
      .btn-close { background: rgba(255,255,255,0.08); color: #ccc; border: 1px solid rgba(255,255,255,0.14); width: 25px; height: 25px; border-radius: 7px; cursor: pointer; flex-shrink: 0; }
      .btn-close:hover { background: rgba(255,255,255,0.18); color: #fff; }
    `;
    shadow.appendChild(style);
    badgeEl = document.createElement('div');
    badgeEl.className = 'card hidden';
    shadow.appendChild(badgeEl);
    (document.body || document.documentElement).appendChild(hostEl);
  }

  function showBanner({ level, title, meta, desc, url, btnText }) {
    if (dismissedForPage) return;
    ensureWidget();
    badgeEl.className = `card ${level || ''}`;
    while (badgeEl.firstChild) badgeEl.removeChild(badgeEl.firstChild);

    const body = document.createElement('div');
    body.style.flex = '1';
    const t = document.createElement('div'); t.className = 'title'; t.textContent = title;
    body.appendChild(t);
    if (meta) {
      const m = document.createElement('div'); m.className = 'meta'; m.textContent = meta;
      body.appendChild(m);
    }
    const d = document.createElement('div'); d.className = 'desc'; d.textContent = desc;
    body.appendChild(d);

    const actions = document.createElement('div'); actions.className = 'actions';
    const link = document.createElement('a');
    link.className = 'btn'; link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    link.textContent = btnText || 'Открыть досье ↗';
    actions.appendChild(link);
    body.appendChild(actions);

    const close = document.createElement('button');
    close.className = 'btn-close'; close.type = 'button'; close.textContent = '✕';
    close.title = 'Скрыть на этой странице';
    close.addEventListener('click', () => { dismissedForPage = true; badgeEl.classList.add('hidden'); });

    badgeEl.appendChild(body); badgeEl.appendChild(close);
  }

  function hideBanner() { if (badgeEl) badgeEl.classList.add('hidden'); }

  function buildCaseAlertProps(c, matchedLabel) {
    const repCnt = c.reporterCount || (c.reporters || []).length || 1;
    const repInfo = repCnt > 1 ? ` · Жалоб: ${repCnt}` : '';
    const emailPart = (c.emails || []).length ? `📧 ${c.emails.join(', ')}` : '';
    const meta = [matchedLabel ? `Совпадение: ${matchedLabel}` : '', emailPart].filter(Boolean).join(' · ');

    if (c.status === 'BANNED') {
      return {
        level: '',
        markClass: 'dm-bl-hit',
        badgePrefix: '🔴 В ЧС:',
        title: `🔴 Нарушитель в чёрном списке (ID ${c.telegramId}${repInfo})`,
        meta,
        desc: c.summary || 'Подтверждённое нарушение с доказательствами.',
        url: `${PORTAL_URL}/#/case/${c.telegramId}`,
      };
    }
    if (c.status === 'PENDING' || c.status === 'APPEALED') {
      return {
        level: 'warn',
        markClass: 'dm-bl-hit dm-bl-warn',
        badgePrefix: '🟡 В ЧС (голос.):',
        title: `🟡 ${c.status === 'APPEALED' ? 'На апелляции' : 'На голосовании'} (ID ${c.telegramId}${repInfo})`,
        meta,
        desc: c.summary || 'Открытая жалоба на рассмотрении.',
        url: `${PORTAL_URL}/#/case/${c.telegramId}`,
      };
    }
    return {
      level: 'ok',
      markClass: 'dm-bl-hit dm-bl-past',
      badgePrefix: '🟢 Ранее в ЧС:',
      title: `🟢 Разбанен · Ранее был в ЧС (ID ${c.telegramId})`,
      meta,
      desc: c.lastVerdict?.note || c.summary || 'Откройте карточку для истории банов.',
      url: `${PORTAL_URL}/#/case/${c.telegramId}`,
      btnText: 'История кейса ↗',
    };
  }

  // ---------------------------------------------------------------------------
  // 1. Real-time inline scanner across page DOM (Emails + @usernames + mailto)
  // ---------------------------------------------------------------------------
  function isEditableOrIgnored(el) {
    if (!el) return true;
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.isContentEditable) return true;
    if (el.closest && (el.closest('[contenteditable="true"]') || el.closest('[data-dm-vpn-blacklist]') || el.closest('mark.dm-bl-hit'))) {
      return true;
    }
    return false;
  }

  const TOKEN_REGEX = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}|@[a-zA-Z][a-zA-Z0-9_]{2,31})/g;

  function scanPageForBannedEntities() {
    if (!pageRadarEnabled) return;
    if (!emailMap.size && !userMap.size) return;
    if (!document.body) return;

    let firstMatch = null;
    const nodesToProcess = [];

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const val = node.nodeValue;
        if (!val || val.length < 4 || (!val.includes('@'))) return NodeFilter.FILTER_REJECT;
        if (isEditableOrIgnored(node.parentElement)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    let cur;
    let guard = 0;
    while ((cur = walker.nextNode()) && guard < 2500) {
      guard += 1;
      const val = cur.nodeValue;
      TOKEN_REGEX.lastIndex = 0;
      let m;
      let hasHit = false;
      while ((m = TOKEN_REGEX.exec(val)) !== null) {
        const tok = m[0];
        const lower = tok.toLowerCase();
        if (tok.startsWith('@')) {
          if (userMap.has(lower.slice(1))) { hasHit = true; break; }
        } else if (emailMap.has(lower)) {
          hasHit = true; break;
        }
      }
      if (hasHit) nodesToProcess.push(cur);
    }

    if (nodesToProcess.length) injectMarkStylesOnce();

    for (const textNode of nodesToProcess) {
      if (!textNode.parentNode || isEditableOrIgnored(textNode.parentElement)) continue;
      const val = textNode.nodeValue || '';
      const frag = document.createDocumentFragment();
      let lastIdx = 0;
      let replaced = false;

      TOKEN_REGEX.lastIndex = 0;
      let m;
      while ((m = TOKEN_REGEX.exec(val)) !== null) {
        const tok = m[0];
        const lower = tok.toLowerCase();
        const hitCase = tok.startsWith('@') ? userMap.get(lower.slice(1)) : emailMap.get(lower);
        if (!hitCase) continue;

        if (m.index > lastIdx) frag.appendChild(document.createTextNode(val.slice(lastIdx, m.index)));

        const props = buildCaseAlertProps(hitCase, tok);
        const mark = document.createElement('mark');
        mark.className = props.markClass;
        mark.setAttribute('data-dm-bl-mark', '1');
        mark.title = `${props.title}\n${props.desc}\nНажмите, чтобы открыть досье`;
        mark.textContent = `${props.badgePrefix} ${tok}`;
        mark.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          window.open(props.url, '_blank', 'noopener,noreferrer');
        });
        frag.appendChild(mark);

        if (!firstMatch) firstMatch = props;
        lastIdx = m.index + tok.length;
        replaced = true;
      }

      if (replaced) {
        if (lastIdx < val.length) frag.appendChild(document.createTextNode(val.slice(lastIdx)));
        textNode.parentNode.replaceChild(frag, textNode);
      }
    }

    // Also inspect mailto: links & input values (without modifying editable fields!)
    if (!firstMatch) {
      const mailLinks = document.querySelectorAll('a[href^="mailto:"]');
      for (const a of mailLinks) {
        const em = decodeURIComponent(String(a.getAttribute('href') || '').replace(/^mailto:/i, '').split('?')[0]).trim().toLowerCase();
        if (emailMap.has(em)) { firstMatch = buildCaseAlertProps(emailMap.get(em), em); break; }
      }
    }
    if (!firstMatch) {
      const inputs = document.querySelectorAll('input[type="email"], input[type="text"], input[type="search"]');
      for (const inp of inputs) {
        const v = String(inp.value || '').trim().toLowerCase();
        if (!v) continue;
        if (emailMap.has(v)) { firstMatch = buildCaseAlertProps(emailMap.get(v), v); break; }
        if (v.startsWith('@') && userMap.has(v.slice(1))) { firstMatch = buildCaseAlertProps(userMap.get(v.slice(1)), v); break; }
      }
    }

    if (firstMatch) showBanner(firstMatch);
  }

  // ---------------------------------------------------------------------------
  // 2. Telegram Web Live Peer Radar (ID + @username + Email)
  // ---------------------------------------------------------------------------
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

  function scanTelegramChat() {
    if (!IS_TELEGRAM_WEB) return;
    const { tgId, username } = extractTargetFromTelegramWeb();
    const key = `${tgId}|${username}`;
    if (!tgId && !username) { lastTgKey = ''; hideBanner(); return; }
    if (key === lastTgKey) return;
    lastTgKey = key;
    dismissedForPage = false;

    const found = (tgId && idCaseMap.get(tgId)) || (username && userMap.get(username)) || null;
    if (found) {
      showBanner(buildCaseAlertProps(found, tgId ? `ID ${tgId}` : `@${username}`));
      return;
    }

    const extEntry = tgId ? (cachedDb.externalMap?.[tgId] || (cachedDb.bedolagaMap?.[tgId] ? { reason: cachedDb.bedolagaMap[tgId], sources: [{ name: 'BEDOLAGA-DEV/VPN-BLACKLIST' }] } : null)) : null;
    if (extEntry) {
      const srcNames = (extEntry.sources || []).map((s) => s.name).join(' + ') || 'BEDOLAGA-DEV/VPN-BLACKLIST';
      showBanner({
        level: 'info',
        title: `🌐 Внешний ЧС: ${srcNames} (ID ${tgId})`,
        desc: `Причина: ${extEntry.reason}`,
        url: `${PORTAL_URL}/#/bedolaga/${tgId}`,
      });
      return;
    }
    hideBanner();
  }

  function scheduleScan() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(() => {
      if (IS_TELEGRAM_WEB) scanTelegramChat();
      scanPageForBannedEntities();
    }, 400);
  }

  function hydrate(db, prefs) {
    if (prefs && typeof prefs.pageRadar === 'boolean') pageRadarEnabled = prefs.pageRadar;
    if (db) {
      cachedDb = db;
      rebuildIndexes(db);
    }
    scheduleScan();
  }

  try {
    chrome.storage.local.get([STORAGE_KEY, PREFS_KEY], (r) => {
      if (!chrome.runtime.lastError && r) hydrate(r[STORAGE_KEY], r[PREFS_KEY]);
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes[STORAGE_KEY]?.newValue || changes[PREFS_KEY]?.newValue) {
        hydrate(changes[STORAGE_KEY]?.newValue || cachedDb, changes[PREFS_KEY]?.newValue);
      }
    });
  } catch (_) {}

  window.addEventListener('hashchange', () => { dismissedForPage = false; scheduleScan(); });
  document.addEventListener('input', (e) => {
    if (e.target && (e.target.tagName === 'INPUT')) scheduleScan();
  }, true);

  if (document.body) {
    const obs = new MutationObserver(() => scheduleScan());
    obs.observe(document.body, { childList: true, subtree: true });
  }
  if (IS_TELEGRAM_WEB) setInterval(scanTelegramChat, 1600);
})();
