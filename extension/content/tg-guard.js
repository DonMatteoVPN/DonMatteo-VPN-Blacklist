/**
 * DonMatteo Eco System — VPN Blacklist — Hover-Only Real-Time Radar & Portal Auth Bridge v5.5.3
 * - Zero intrusive popups: rich card appears ONLY when hovering a highlighted violator!
 * - Highlights banned Emails, @usernames, mailto: links & Telegram Web chat headers
 * - Automatically syncs verified GitHub OAuth session from our portal into the extension
 */
(function initDonMatteoHoverRadarV53() {
  'use strict';

  const STORAGE_KEY = 'dm_vpn_blacklist_db_v3';
  const PREFS_KEY = 'dm_vpn_blacklist_prefs_v50';
  const PORTAL_TOKEN_KEY = 'dm_vpn_blacklist_gh_token_v3';
  const PORTAL_URL = 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist';
  const IS_OUR_PORTAL = (window.location.href || '').startsWith(PORTAL_URL);
  const IS_TELEGRAM_WEB = /(^|\.)web\.telegram\.org$/i.test(window.location.hostname || '');

  // ==========================================================================
  // A) Portal -> Extension Verified GitHub OAuth Token Bridge
  // ==========================================================================
  if (IS_OUR_PORTAL) {
    const EXT_AUTH_KEY = 'dm_vpn_blacklist_verified_auth_v53';
    const MANUAL_LOGOUT_KEY = 'dm_manual_logout_v53';
    let lastSyncedToken = '';

    function syncPortalTokenToExtension() {
      try {
        let tok = localStorage.getItem(PORTAL_TOKEN_KEY) || '';
        if (!tok) {
          const m = (window.location.hash || '').match(/oauth_token=([^&]+)/);
          if (m) tok = decodeURIComponent(m[1]);
        }
        if (tok && tok !== lastSyncedToken) {
          lastSyncedToken = tok;
          sessionStorage.removeItem(MANUAL_LOGOUT_KEY);
          chrome.runtime.sendMessage({ type: 'BL_VERIFY_TOKEN', token: tok }, () => {});
        }
      } catch (_) {}
    }

    function applyExtensionTokenToPortal(extAuth, forceReload) {
      try {
        if (!extAuth || !extAuth.token) return;
        if (!forceReload && sessionStorage.getItem(MANUAL_LOGOUT_KEY) === '1') return;
        const currentPortalTok = localStorage.getItem(PORTAL_TOKEN_KEY) || '';
        if (currentPortalTok !== extAuth.token) {
          lastSyncedToken = extAuth.token;
          localStorage.setItem(PORTAL_TOKEN_KEY, extAuth.token);
          sessionStorage.removeItem(MANUAL_LOGOUT_KEY);
          window.dispatchEvent(new CustomEvent('dm-ext-auth-ready', { detail: { token: extAuth.token } }));
        }
      } catch (_) {}
    }

    // 1. Sync Portal -> Extension if portal already signed in, or Extension -> Portal if extension signed in via Device Flow!
    syncPortalTokenToExtension();
    try {
      chrome.storage.local.get(EXT_AUTH_KEY, (r) => {
        if (!chrome.runtime.lastError && r && r[EXT_AUTH_KEY]) {
          applyExtensionTokenToPortal(r[EXT_AUTH_KEY], false);
        }
      });
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes[EXT_AUTH_KEY]?.newValue?.token) {
          applyExtensionTokenToPortal(changes[EXT_AUTH_KEY].newValue, true);
        }
      });
    } catch (_) {}

    window.addEventListener('hashchange', () => setTimeout(syncPortalTokenToExtension, 250));
    window.addEventListener('storage', (e) => { if (e.key === PORTAL_TOKEN_KEY) syncPortalTokenToExtension(); });
    setInterval(syncPortalTokenToExtension, 2500);
    return; // Never run page highlighting inside our own portal!
  }


  // ==========================================================================
  // A2) Helper Banner on github.com/login/device (displays active code + 1-click autofill!)
  // ==========================================================================
  if (/^https:\/\/github\.com\/login\/device/i.test(window.location.href || '')) {
    const DF_KEY = 'dm_vpn_blacklist_device_flow_v55';
    let helperBox = null;

    function renderDeviceHelper(flow) {
      if (helperBox) { helperBox.remove(); helperBox = null; }
      if (!flow || !flow.userCode || (flow.expiresAt && Date.now() > flow.expiresAt)) return;

      helperBox = document.createElement('div');
      helperBox.setAttribute('data-dm-device-helper', '1');
      Object.assign(helperBox.style, {
        position: 'fixed', top: '16px', right: '16px', zIndex: '2147483647',
        padding: '14px 16px', borderRadius: '14px', maxWidth: '330px',
        background: 'rgba(13, 15, 24, 0.96)', color: '#f3f5fa',
        border: '1.5px solid rgba(56, 189, 248, 0.65)',
        boxShadow: '0 18px 44px rgba(0,0,0,0.65)',
        fontFamily: 'Inter, -apple-system, Segoe UI, sans-serif',
      });

      const title = document.createElement('div');
      title.style.cssText = 'font-size:10px;font-weight:800;letter-spacing:1.1px;color:#ff8a2b;text-transform:uppercase;margin-bottom:4px;';
      title.textContent = 'DonMatteo VPN Blacklist · Вход';

      const codeRow = document.createElement('div');
      codeRow.style.cssText = 'font-family:ui-monospace,monospace;font-size:22px;font-weight:900;letter-spacing:3px;color:#7dd3fc;margin:4px 0 8px;user-select:all;';
      codeRow.textContent = flow.userCode;

      const btnRow = document.createElement('div');
      btnRow.style.cssText = 'display:flex;gap:8px;';

      const fillBtn = document.createElement('button');
      fillBtn.type = 'button';
      fillBtn.textContent = '⚡ Вставить код';
      fillBtn.style.cssText = 'flex:1;padding:7px 10px;border-radius:8px;border:none;background:linear-gradient(135deg,#ff7a18,#ff9938);color:#fff;font-size:12px;font-weight:800;cursor:pointer;';
      fillBtn.addEventListener('click', () => {
        const clean = String(flow.userCode).replace(/[^A-Za-z0-9]/g, '');
        const charInputs = Array.from(document.querySelectorAll('input[id^="user-code-"], input[name="user_code[]"], input[maxlength="1"]'));
        if (charInputs.length >= clean.length) {
          clean.split('').forEach((ch, idx) => {
            const el = charInputs[idx];
            el.focus();
            const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
            if (setter) setter.call(el, ch); else el.value = ch;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          });
          fillBtn.textContent = '✓ Вставлено! Жмите Continue';
        } else {
          const single = document.querySelector('input[name="user_code"], input#user_code');
          if (single) {
            single.focus();
            single.value = flow.userCode;
            single.dispatchEvent(new Event('input', { bubbles: true }));
            fillBtn.textContent = '✓ Вставлено!';
          } else {
            navigator.clipboard?.writeText(flow.userCode).catch(() => {});
            fillBtn.textContent = '✓ Скопировано (Ctrl+V)';
          }
        }
      });

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.textContent = '📋';
      copyBtn.title = 'Копировать код';
      copyBtn.style.cssText = 'padding:7px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.08);color:#fff;font-size:12px;cursor:pointer;';
      copyBtn.addEventListener('click', () => {
        navigator.clipboard?.writeText(flow.userCode).then(() => { copyBtn.textContent = '✓'; }).catch(() => {});
      });

      btnRow.appendChild(fillBtn);
      btnRow.appendChild(copyBtn);
      helperBox.appendChild(title);
      helperBox.appendChild(codeRow);
      helperBox.appendChild(btnRow);
      (document.body || document.documentElement).appendChild(helperBox);
    }

    try {
      chrome.storage.local.get(DF_KEY, (r) => { if (!chrome.runtime.lastError && r) renderDeviceHelper(r[DF_KEY]); });
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes[DF_KEY]) renderDeviceHelper(changes[DF_KEY].newValue);
      });
    } catch (_) {}
    return;
  }

  // ==========================================================================
  // B) Universal Hover-Only Violator Highlighter & Rich Glassmorphic Popover
  // ==========================================================================
  let cachedDb = { cases: [], categories: [], externalMap: {}, bedolagaMap: {} };
  let pageRadarEnabled = true;
  let emailMap = new Map();
  let userMap = new Map();
  let idCaseMap = new Map();
  let scanTimer = null;

  let hostEl = null;
  let shadow = null;
  let popoverEl = null;
  let hideTimer = null;
  let activeAnchorEl = null;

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

  function getCategoryText(catId) {
    const cats = Array.isArray(cachedDb?.categories) ? cachedDb.categories : [];
    const hit = cats.find((c) => c.id === catId);
    if (hit) return `${hit.icon || '📎'} ${hit.label}`;
    return catId ? `📎 ${catId}` : '📎 Нарушение';
  }

  function formatDateShort(iso) {
    if (!iso) return '';
    try {
      return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(iso));
    } catch { return ''; }
  }

  function buildPayloadFromCase(c, matchedToken) {
    const repCnt = c.reporterCount || (c.reporters || []).length || 1;
    const isBanned = c.status === 'BANNED';
    const isVoting = c.status === 'PENDING' || c.status === 'APPEALED';
    const theme = isBanned ? 'red' : (isVoting ? 'amber' : 'green');
    const markClass = isBanned ? 'dm-bl-hit' : (isVoting ? 'dm-bl-hit dm-bl-warn' : 'dm-bl-hit dm-bl-past');
    const badgePrefix = isBanned ? '🔴 В ЧС:' : (c.status === 'APPEALED' ? '🟣 Апелляция:' : (isVoting ? '🟡 Жалоба:' : '🟢 Ранее в ЧС:'));
    const statusLabel = isBanned
      ? '🔴 В чёрном списке'
      : (c.status === 'APPEALED' ? '🟣 На апелляции' : (c.status === 'PENDING' ? '🟡 На голосовании' : '🟢 Разбанен · ранее в ЧС'));

    return {
      theme,
      markClass,
      badgePrefix,
      statusLabel,
      telegramId: String(c.telegramId),
      usernames: Array.isArray(c.usernames) ? c.usernames : [],
      emails: Array.isArray(c.emails) ? c.emails : [],
      categoryLabel: getCategoryText(c.category),
      reporterCount: repCnt,
      votesFor: c.votes?.scoreFor || 0,
      votesAgainst: c.votes?.scoreAgainst || 0,
      evidenceCount: c.evidenceCount || 0,
      description: c.summary || 'Описание не указано — откройте досье для просмотра доказательств.',
      verdictNote: c.lastVerdict?.note ? `${c.lastVerdict.note} (${formatDateShort(c.lastVerdict.at)})` : '',
      updatedAt: formatDateShort(c.updatedAt),
      matchedToken,
      url: `${PORTAL_URL}/#/case/${c.telegramId}`,
      btnText: isBanned ? 'Открыть досье и пруфы ↗' : 'Открыть карточку ↗',
    };
  }

  function buildPayloadFromExternal(tgId, extEntry) {
    const srcNames = (extEntry.sources || []).map((s) => s.name).join(' + ') || 'Внешняя база';
    return {
      theme: 'blue',
      markClass: 'dm-bl-hit dm-bl-ext',
      badgePrefix: '🌐 Внешний ЧС:',
      statusLabel: '🌐 Внешний чёрный список',
      telegramId: String(tgId),
      usernames: [],
      emails: [],
      categoryLabel: `📦 ${srcNames}`,
      reporterCount: 0,
      votesFor: 0,
      votesAgainst: 0,
      evidenceCount: 0,
      description: extEntry.reason || 'Пользователь найден в подключённом внешнем чёрном списке.',
      verdictNote: '',
      updatedAt: '',
      matchedToken: `ID ${tgId}`,
      url: `${PORTAL_URL}/#/bedolaga/${tgId}`,
      btnText: 'Открыть карточку ↗',
    };
  }

  function injectInlineMarkStyles() {
    if (document.getElementById('dm-bl-inline-style')) return;
    const style = document.createElement('style');
    style.id = 'dm-bl-inline-style';
    style.textContent = `
      mark.dm-bl-hit, span.dm-bl-hit {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 1px 7px;
        border-radius: 6px;
        font-weight: 700;
        cursor: pointer;
        text-decoration: none;
        line-height: 1.35;
        background: rgba(239, 68, 68, 0.2);
        color: #fecaca !important;
        border: 1px solid rgba(239, 68, 68, 0.65);
        box-shadow: 0 0 0 1px rgba(239, 68, 68, 0.14);
        transition: filter 0.14s ease, transform 0.14s ease;
        vertical-align: baseline;
      }
      mark.dm-bl-hit.dm-bl-warn, span.dm-bl-hit.dm-bl-warn {
        background: rgba(245, 158, 11, 0.22);
        color: #fde68a !important;
        border-color: rgba(245, 158, 11, 0.65);
      }
      mark.dm-bl-hit.dm-bl-ext, span.dm-bl-hit.dm-bl-ext {
        background: rgba(56, 189, 248, 0.2);
        color: #bae6fd !important;
        border-color: rgba(56, 189, 248, 0.65);
      }
      mark.dm-bl-hit.dm-bl-past, span.dm-bl-hit.dm-bl-past {
        background: rgba(16, 185, 129, 0.18);
        color: #a7f3d0 !important;
        border-color: rgba(16, 185, 129, 0.6);
      }
      mark.dm-bl-hit:hover, span.dm-bl-hit:hover {
        filter: brightness(1.18);
      }
      span.dm-bl-tg-pill {
        margin-left: 8px;
        font-size: 11.5px;
        padding: 2px 8px;
        border-radius: 999px;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function ensurePopoverHost() {
    if (hostEl && hostEl.isConnected) return;
    hostEl = document.createElement('div');
    hostEl.setAttribute('data-dm-vpn-blacklist', '1');
    shadow = hostEl.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      :host {
        all: initial;
        position: fixed;
        top: 0;
        left: 0;
        width: 0;
        height: 0;
        z-index: 2147483647;
        font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      }
      .dm-pop {
        position: fixed;
        width: 356px;
        max-width: calc(100vw - 24px);
        border-radius: 16px;
        background: rgba(13, 15, 24, 0.97);
        backdrop-filter: blur(18px);
        -webkit-backdrop-filter: blur(18px);
        color: #f3f5fa;
        border: 1px solid rgba(255, 255, 255, 0.12);
        box-shadow: 0 22px 54px rgba(0, 0, 0, 0.78), 0 0 0 1px rgba(255, 255, 255, 0.04) inset;
        overflow: hidden;
        opacity: 0;
        transform: translateY(6px) scale(0.98);
        pointer-events: none;
        transition: opacity 0.16s ease, transform 0.16s ease;
      }
      .dm-pop.visible {
        opacity: 1;
        transform: translateY(0) scale(1);
        pointer-events: auto;
      }
      .dm-pop-accent { height: 3.5px; width: 100%; background: linear-gradient(90deg, #ef4444, #ff7a18); }
      .dm-pop.amber .dm-pop-accent { background: linear-gradient(90deg, #f59e0b, #fbbf24); }
      .dm-pop.blue  .dm-pop-accent { background: linear-gradient(90deg, #38bdf8, #818cf8); }
      .dm-pop.green .dm-pop-accent { background: linear-gradient(90deg, #10b981, #34d399); }

      .dm-pop-inner { padding: 14px 15px; display: flex; flex-direction: column; gap: 10px; }
      .dm-pop-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      .dm-pop-brand { font-size: 9.5px; font-weight: 800; letter-spacing: 1.2px; color: #ff8a2b; text-transform: uppercase; }
      .dm-pop-status {
        display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 800;
        padding: 3px 9px; border-radius: 999px;
        background: rgba(239, 68, 68, 0.18); color: #fecaca; border: 1px solid rgba(239, 68, 68, 0.42);
      }
      .dm-pop.amber .dm-pop-status { background: rgba(245, 158, 11, 0.18); color: #fde68a; border-color: rgba(245, 158, 11, 0.42); }
      .dm-pop.blue  .dm-pop-status { background: rgba(56, 189, 248, 0.18); color: #bae6fd; border-color: rgba(56, 189, 248, 0.42); }
      .dm-pop.green .dm-pop-status { background: rgba(16, 185, 129, 0.18); color: #a7f3d0; border-color: rgba(16, 185, 129, 0.42); }

      .dm-pop-grid {
        display: grid; grid-template-columns: 1fr; gap: 5px; padding: 9px 11px;
        border-radius: 10px; background: rgba(255, 255, 255, 0.035); border: 1px solid rgba(255, 255, 255, 0.06);
        font-size: 11.5px;
      }
      .dm-pop-kv { display: flex; justify-content: space-between; gap: 10px; align-items: baseline; }
      .dm-pop-k { color: #8c96ae; font-weight: 600; flex-shrink: 0; }
      .dm-pop-v { color: #f1f5f9; font-weight: 700; text-align: right; word-break: break-word; }
      .dm-pop-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: #ffba7a; }
      .dm-pop-email { color: #d8b4fe; }

      .dm-pop-desc-box {
        padding: 10px 11px; border-radius: 10px;
        background: rgba(8, 10, 16, 0.72); border: 1px solid rgba(255, 255, 255, 0.07);
      }
      .dm-pop-desc-lbl { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.7px; color: #7e88a3; margin-bottom: 4px; }
      .dm-pop-desc {
        font-size: 12px; color: #dce1ef; line-height: 1.45;
        display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden;
        white-space: pre-wrap; word-break: break-word;
      }
      .dm-pop-verdict { margin-top: 6px; padding-top: 6px; border-top: 1px solid rgba(255,255,255,0.07); font-size: 11px; color: #a7f3d0; }

      .dm-pop-stats {
        display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
        font-size: 11px; color: #96a0b8;
      }
      .dm-pop-rep-pill {
        padding: 2px 7px; border-radius: 999px; font-weight: 800; font-size: 10.5px;
        background: rgba(255, 122, 24, 0.16); color: #ffc591; border: 1px solid rgba(255, 122, 24, 0.35);
      }

      .dm-pop-actions { display: flex; gap: 7px; align-items: center; }
      .dm-pop-btn {
        flex: 1; display: inline-flex; align-items: center; justify-content: center;
        padding: 8px 12px; border-radius: 9px; font-size: 12px; font-weight: 800;
        text-decoration: none; color: #fff; cursor: pointer; border: none;
        background: linear-gradient(135deg, #ff7a18 0%, #ff9938 100%);
        box-shadow: 0 4px 14px rgba(255, 122, 24, 0.28);
      }
      .dm-pop-btn:hover { filter: brightness(1.08); }
      .dm-pop-copy {
        padding: 8px 10px; border-radius: 9px; font-size: 11.5px; font-weight: 700;
        background: rgba(255, 255, 255, 0.07); border: 1px solid rgba(255, 255, 255, 0.14);
        color: #e2e8f0; cursor: pointer;
      }
      .dm-pop-copy:hover { border-color: #ff7a18; color: #fff; }
    `;
    shadow.appendChild(style);

    popoverEl = document.createElement('div');
    popoverEl.className = 'dm-pop';
    popoverEl.addEventListener('mouseenter', () => clearTimeout(hideTimer));
    popoverEl.addEventListener('mouseleave', () => scheduleHidePopover());
    shadow.appendChild(popoverEl);

    (document.body || document.documentElement).appendChild(hostEl);
  }

  function scheduleHidePopover() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (popoverEl) popoverEl.classList.remove('visible');
      activeAnchorEl = null;
    }, 220);
  }

  function positionPopoverNear(anchorEl) {
    if (!popoverEl || !anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popW = Math.min(356, vw - 24);
    const popH = popoverEl.offsetHeight || 260;

    let left = rect.left;
    if (left + popW > vw - 12) left = vw - popW - 12;
    if (left < 12) left = 12;

    let top = rect.bottom + 8;
    if (top + popH > vh - 12 && rect.top - popH - 8 >= 12) {
      top = rect.top - popH - 8;
    } else if (top + popH > vh - 12) {
      top = Math.max(12, vh - popH - 12);
    }

    popoverEl.style.left = `${Math.round(left)}px`;
    popoverEl.style.top = `${Math.round(top)}px`;
  }

  function showHoverPopover(anchorEl, payload) {
    clearTimeout(hideTimer);
    ensurePopoverHost();
    activeAnchorEl = anchorEl;

    popoverEl.className = `dm-pop ${payload.theme || 'red'}`;
    while (popoverEl.firstChild) popoverEl.removeChild(popoverEl.firstChild);

    const accent = document.createElement('div');
    accent.className = 'dm-pop-accent';
    popoverEl.appendChild(accent);

    const inner = document.createElement('div');
    inner.className = 'dm-pop-inner';

    // Header
    const head = document.createElement('div');
    head.className = 'dm-pop-head';
    const brand = document.createElement('span');
    brand.className = 'dm-pop-brand';
    brand.textContent = 'DONMATTEO BLACKLIST';
    const st = document.createElement('span');
    st.className = 'dm-pop-status';
    st.textContent = payload.statusLabel;
    head.appendChild(brand);
    head.appendChild(st);
    inner.appendChild(head);

    // Structured Metadata Grid
    const grid = document.createElement('div');
    grid.className = 'dm-pop-grid';
    const addRow = (k, v, cls = '') => {
      if (!v) return;
      const row = document.createElement('div'); row.className = 'dm-pop-kv';
      const kEl = document.createElement('span'); kEl.className = 'dm-pop-k'; kEl.textContent = k;
      const vEl = document.createElement('span'); vEl.className = `dm-pop-v ${cls}`; vEl.textContent = v;
      row.appendChild(kEl); row.appendChild(vEl); grid.appendChild(row);
    };
    addRow('Telegram ID', payload.telegramId, 'dm-pop-mono');
    if (payload.usernames.length) addRow('Username', payload.usernames.map((u) => `@${u}`).join(', '));
    if (payload.emails.length) addRow('Email', payload.emails.join(', '), 'dm-pop-email');
    addRow('Категория / База', payload.categoryLabel);
    inner.appendChild(grid);

    // Description Box
    const descBox = document.createElement('div');
    descBox.className = 'dm-pop-desc-box';
    const descLbl = document.createElement('div');
    descLbl.className = 'dm-pop-desc-lbl';
    descLbl.textContent = 'Описание / причина';
    const desc = document.createElement('div');
    desc.className = 'dm-pop-desc';
    desc.textContent = payload.description;
    descBox.appendChild(descLbl);
    descBox.appendChild(desc);
    if (payload.verdictNote) {
      const vn = document.createElement('div');
      vn.className = 'dm-pop-verdict';
      vn.textContent = `⚖️ Решение: ${payload.verdictNote}`;
      descBox.appendChild(vn);
    }
    inner.appendChild(descBox);

    // Stats Row (for DonMatteo cases)
    if (payload.reporterCount > 0 || payload.evidenceCount > 0) {
      const stats = document.createElement('div');
      stats.className = 'dm-pop-stats';
      const leftSt = document.createElement('span');
      leftSt.textContent = `👍 ${payload.votesFor} · 👎 ${payload.votesAgainst} · 📎 Пруфов: ${payload.evidenceCount}`;
      stats.appendChild(leftSt);
      if (payload.reporterCount > 0) {
        const rep = document.createElement('span');
        rep.className = 'dm-pop-rep-pill';
        rep.textContent = `👥 Жалоб: ${payload.reporterCount}`;
        stats.appendChild(rep);
      }
      inner.appendChild(stats);
    }

    // Action Buttons
    const actions = document.createElement('div');
    actions.className = 'dm-pop-actions';
    const openLink = document.createElement('a');
    openLink.className = 'dm-pop-btn';
    openLink.href = payload.url;
    openLink.target = '_blank';
    openLink.rel = 'noopener noreferrer';
    openLink.textContent = payload.btnText;
    const copyBtn = document.createElement('button');
    copyBtn.className = 'dm-pop-copy';
    copyBtn.type = 'button';
    copyBtn.textContent = 'Копировать ID';
    copyBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      navigator.clipboard?.writeText(payload.telegramId).then(() => {
        copyBtn.textContent = '✓ Скопировано';
        setTimeout(() => { copyBtn.textContent = 'Копировать ID'; }, 1400);
      }).catch(() => {});
    });
    actions.appendChild(openLink);
    actions.appendChild(copyBtn);
    inner.appendChild(actions);

    popoverEl.appendChild(inner);
    positionPopoverNear(anchorEl);
    requestAnimationFrame(() => {
      positionPopoverNear(anchorEl);
      popoverEl.classList.add('visible');
    });
  }

  function attachHoverHandlers(el, payload) {
    el.addEventListener('mouseenter', () => showHoverPopover(el, payload));
    el.addEventListener('mouseleave', () => scheduleHidePopover());
    el.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      window.open(payload.url, '_blank', 'noopener,noreferrer');
    });
  }

  function isEditableOrIgnored(el) {
    if (!el) return true;
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.isContentEditable) return true;
    if (el.closest && (el.closest('[contenteditable="true"]') || el.closest('[data-dm-vpn-blacklist]') || el.closest('.dm-bl-hit'))) {
      return true;
    }
    return false;
  }

  const TOKEN_REGEX = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}|@[a-zA-Z][a-zA-Z0-9_]{2,31})/g;

  function scanPageForBannedEntities() {
    if (!pageRadarEnabled || !document.body) return;
    if (!emailMap.size && !userMap.size) return;

    const nodesToProcess = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const val = node.nodeValue;
        if (!val || val.length < 4 || !val.includes('@')) return NodeFilter.FILTER_REJECT;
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
        if (tok.startsWith('@') ? userMap.has(lower.slice(1)) : emailMap.has(lower)) {
          hasHit = true; break;
        }
      }
      if (hasHit) nodesToProcess.push(cur);
    }

    if (nodesToProcess.length) injectInlineMarkStyles();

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

        const payload = buildPayloadFromCase(hitCase, tok);
        const mark = document.createElement('mark');
        mark.className = payload.markClass;
        mark.setAttribute('data-dm-bl-mark', '1');
        mark.textContent = `${payload.badgePrefix} ${tok}`;
        attachHoverHandlers(mark, payload);
        frag.appendChild(mark);

        lastIdx = m.index + tok.length;
        replaced = true;
      }

      if (replaced) {
        if (lastIdx < val.length) frag.appendChild(document.createTextNode(val.slice(lastIdx)));
        textNode.parentNode.replaceChild(frag, textNode);
      }
    }
  }

  // Telegram Web: inject a clean hoverable pill badge into the chat header (NO auto-popup!)
  function extractTelegramPeer() {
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

  function decorateTelegramChatHeader() {
    if (!IS_TELEGRAM_WEB || !pageRadarEnabled) return;
    const { tgId, username } = extractTelegramPeer();
    const existingPill = document.getElementById('dm-tg-header-pill');
    const key = `${tgId}|${username}`;

    let payload = null;
    const foundCase = (tgId && idCaseMap.get(tgId)) || (username && userMap.get(username)) || null;
    if (foundCase) {
      payload = buildPayloadFromCase(foundCase, tgId ? `ID ${tgId}` : `@${username}`);
    } else if (tgId) {
      const extEntry = cachedDb.externalMap?.[tgId] || (cachedDb.bedolagaMap?.[tgId] ? { reason: cachedDb.bedolagaMap[tgId], sources: [{ name: 'Внешняя база' }] } : null);
      if (extEntry) payload = buildPayloadFromExternal(tgId, extEntry);
    }

    if (!payload) {
      if (existingPill) existingPill.remove();
      return;
    }

    if (existingPill && existingPill.getAttribute('data-dm-key') === key) return;
    if (existingPill) existingPill.remove();

    const headerTitle = document.querySelector('.ChatInfo .title, .chat-info .user-title, .top .peer-title, .MiddleHeader .fullName');
    if (!headerTitle) return;

    injectInlineMarkStyles();
    const pill = document.createElement('span');
    pill.id = 'dm-tg-header-pill';
    pill.setAttribute('data-dm-key', key);
    pill.className = `${payload.markClass} dm-bl-tg-pill`;
    pill.textContent = payload.statusLabel;
    attachHoverHandlers(pill, payload);
    headerTitle.appendChild(pill);
  }

  function scheduleScan() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(() => {
      scanPageForBannedEntities();
      if (IS_TELEGRAM_WEB) decorateTelegramChatHeader();
    }, 350);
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

  window.addEventListener('hashchange', scheduleScan);
  window.addEventListener('scroll', () => { if (activeAnchorEl && popoverEl?.classList.contains('visible')) positionPopoverNear(activeAnchorEl); }, true);

  if (document.body) {
    const obs = new MutationObserver(() => scheduleScan());
    obs.observe(document.body, { childList: true, subtree: true });
  }
  if (IS_TELEGRAM_WEB) setInterval(decorateTelegramChatHeader, 1400);
})();
