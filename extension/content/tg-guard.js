/**
 * DonMatteo Eco System — VPN Blacklist — Hover-Only Real-Time Radar & Device Autofill v6.7.64
 * - Exact Obsidian/Zinc Enterprise Security Console design matching the main portal
 * - Zero intrusive popups: structured dossier card appears ONLY on hover over highlighted hits
 * - Accurate GitHub Device Flow autofill (filters hidden/readonly/hyphen separator inputs + self-verifies)
 */
(function initDonMatteoHoverRadarV651() {
  'use strict';

  const STORAGE_KEY = 'dm_vpn_blacklist_db_v3';
  const PREFS_KEY = 'dm_vpn_blacklist_prefs_v50';
  const PORTAL_URL = 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist';
  const IS_OUR_PORTAL = (window.location.href || '').startsWith(PORTAL_URL);
  const IS_TELEGRAM_WEB = /(^|\.)web\.telegram\.org$/i.test(window.location.hostname || '');

  if (IS_OUR_PORTAL) return; // Handled at document_start by content/portal-auth.js

  function createSvgEl(paths, size = 14) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0;display:inline-block;';
    for (const def of paths) {
      const el = document.createElementNS(ns, def.tag);
      for (const [k, v] of Object.entries(def.attrs)) el.setAttribute(k, String(v));
      svg.appendChild(el);
    }
    return svg;
  }

  const SVG_SHIELD = () => createSvgEl([
    { tag: 'path', attrs: { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' } },
  ], 13);
  const SVG_EXT = () => createSvgEl([
    { tag: 'path', attrs: { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' } },
    { tag: 'polyline', attrs: { points: '15 3 21 3 21 9' } },
    { tag: 'line', attrs: { x1: 10, y1: 14, x2: 21, y2: 3 } },
  ], 13);
  const SVG_COPY = () => createSvgEl([
    { tag: 'rect', attrs: { x: 9, y: 9, width: 13, height: 13, rx: 2, ry: 2 } },
    { tag: 'path', attrs: { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' } },
  ], 13);
  const SVG_CHECK = () => createSvgEl([
    { tag: 'polyline', attrs: { points: '20 6 9 17 4 12' } },
  ], 13);
  const SVG_KEY = () => createSvgEl([
    { tag: 'path', attrs: { d: 'M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4' } },
  ], 13);
  const SVG_TG = () => createSvgEl([
    { tag: 'line', attrs: { x1: '22', y1: '2', x2: '11', y2: '13' } },
    { tag: 'polygon', attrs: { points: '22 2 15 22 11 13 2 9 22 2' } },
  ], 13);

  // ==========================================================================
  // A2) Helper Card on github.com/login/device (Enterprise Style + Exact 8-Box Autofill)
  // ==========================================================================
  if (/^https:\/\/github\.com\/login\/device/i.test(window.location.href || '')) {
    const DF_KEY = 'dm_vpn_blacklist_device_flow_v55';
    let helperBox = null;

    function isVisibleEditableCharInput(el) {
      if (!el || el.tagName !== 'INPUT') return false;
      const t = String(el.type || 'text').toLowerCase();
      if (['hidden', 'submit', 'button', 'checkbox', 'radio', 'reset', 'file'].includes(t)) return false;
      if (el.disabled || el.readOnly) return false;
      if (el.getAttribute('aria-hidden') === 'true') return false;
      const dv = String(el.defaultValue || '').trim();
      const ph = String(el.placeholder || '').trim();
      const val = String(el.value || '').trim();
      if (dv === '-' || ph === '-' || val === '-') return false;
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      return true;
    }

    function findGitHubDeviceCharInputs() {
      // Prefer inputs strictly inside GitHub's device code form first
      const primary = Array.from(document.querySelectorAll('form input[id^="user-code-"], form input[name="user_code[]"]'))
        .filter(isVisibleEditableCharInput);
      if (primary.length >= 8) return primary;

      const fallback = Array.from(new Set([
        ...document.querySelectorAll('input[id^="user-code-"]'),
        ...document.querySelectorAll('input[name="user_code[]"]'),
        ...document.querySelectorAll('form input[maxlength="1"]'),
      ])).filter(isVisibleEditableCharInput);
      return fallback;
    }

    function setNativeInputValue(el, val) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      if (setter) setter.call(el, val);
      else el.value = val;
    }

    function fillDeviceCodeAccurately(rawUserCode) {
      const fullCode = String(rawUserCode || '').trim().toUpperCase();
      const clean = fullCode.replace(/[^A-Z0-9]/g, '');
      const charInputs = findGitHubDeviceCharInputs();

      if (charInputs.length >= clean.length) {
        // Choose exact target boxes & characters (8 boxes -> 8 alphanumeric chars; 9 boxes -> include hyphen)
        let targetInputs = charInputs;
        let charsToWrite = clean;
        if (charInputs.length === fullCode.length && fullCode.includes('-')) {
          charsToWrite = fullCode;
        } else {
          targetInputs = charInputs.slice(0, clean.length);
          charsToWrite = clean;
        }

        // Step 1: Clear all boxes silently first so no stale chars remain
        for (const el of targetInputs) setNativeInputValue(el, '');

        // Step 2: Set every character directly without triggering mid-loop focus jumps first
        for (let i = 0; i < charsToWrite.length; i += 1) {
          setNativeInputValue(targetInputs[i], charsToWrite[i]);
        }

        // Step 3: Notify GitHub's JS framework cleanly on each box
        for (let i = 0; i < charsToWrite.length; i += 1) {
          const el = targetInputs[i];
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
        targetInputs[targetInputs.length - 1]?.focus();

        // Step 4: Verify read-back; if GitHub's input listener shifted a box, re-apply value-only cleanly
        const readBack = () => targetInputs.map((el) => String(el.value || '')).join('').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        if (readBack() !== clean) {
          for (let i = 0; i < charsToWrite.length; i += 1) {
            setNativeInputValue(targetInputs[i], charsToWrite[i]);
          }
          targetInputs[targetInputs.length - 1]?.dispatchEvent(new Event('input', { bubbles: true }));
          targetInputs[targetInputs.length - 1]?.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return { ok: readBack() === clean, read: readBack(), expected: clean, mode: 'boxes' };
      }

      const single = document.querySelector('input[name="user_code"], input#user_code');
      if (single && isVisibleEditableCharInput(single)) {
        single.focus();
        setNativeInputValue(single, fullCode);
        single.dispatchEvent(new Event('input', { bubbles: true }));
        single.dispatchEvent(new Event('change', { bubbles: true }));
        return { ok: true, read: clean, expected: clean, mode: 'single' };
      }

      return { ok: false, read: '', expected: clean, mode: 'none' };
    }

    function renderDeviceHelper(flow) {
      if (helperBox) { helperBox.remove(); helperBox = null; }
      if (!flow || !flow.userCode || (flow.expiresAt && Date.now() > flow.expiresAt)) return;

      helperBox = document.createElement('div');
      helperBox.setAttribute('data-dm-device-helper', '1');
      Object.assign(helperBox.style, {
        position: 'fixed', top: '16px', right: '16px', zIndex: '2147483647',
        width: '320px', maxWidth: 'calc(100vw - 24px)',
        borderRadius: '14px', overflow: 'hidden',
        background: '#111318', color: '#f4f5f7',
        border: '1px solid #323747',
        boxShadow: '0 24px 64px rgba(0, 0, 0, 0.72)',
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif',
      });

      const head = document.createElement('div');
      head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;background:#0e1015;border-bottom:1px solid #232733;';
      const brandWrap = document.createElement('div');
      brandWrap.style.cssText = 'display:inline-flex;align-items:center;gap:6px;font-size:10px;font-weight:700;letter-spacing:0.1em;color:#7b8396;text-transform:uppercase;';
      brandWrap.appendChild(SVG_SHIELD());
      const bTxt = document.createElement('span'); bTxt.textContent = 'DonMatteo Blacklist';
      brandWrap.appendChild(bTxt);
      const tag = document.createElement('span');
      tag.style.cssText = 'font-size:10px;font-weight:600;padding:2px 7px;border-radius:5px;background:rgba(56,189,248,0.12);border:1px solid rgba(56,189,248,0.34);color:#7dd3fc;';
      tag.textContent = 'Device Flow';
      head.appendChild(brandWrap);
      head.appendChild(tag);

      const body = document.createElement('div');
      body.style.cssText = 'padding:14px;';

      const lbl = document.createElement('div');
      lbl.style.cssText = 'font-size:11.5px;color:#7b8396;margin-bottom:6px;';
      lbl.textContent = 'Код подтверждения авторизации:';

      const codeRow = document.createElement('div');
      codeRow.style.cssText = 'font-family:JetBrains Mono,ui-monospace,SFMono-Regular,Menlo,monospace;font-size:21px;font-weight:700;letter-spacing:3px;text-align:center;color:#f4f5f7;padding:9px 12px;border-radius:8px;background:#0c0d11;border:1px solid #232733;margin-bottom:10px;user-select:all;';
      codeRow.textContent = flow.userCode;

      const btnRow = document.createElement('div');
      btnRow.style.cssText = 'display:flex;gap:7px;';

      const fillBtn = document.createElement('button');
      fillBtn.type = 'button';
      fillBtn.style.cssText = 'flex:1;height:34px;padding:0 12px;border-radius:7px;border:1px solid rgba(255,255,255,0.1);background:#e86c1c;color:#fff;font-size:12.5px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;font-family:inherit;';
      const setFillBtnContent = (iconFn, label) => {
        while (fillBtn.firstChild) fillBtn.removeChild(fillBtn.firstChild);
        fillBtn.appendChild(iconFn());
        const sp = document.createElement('span'); sp.textContent = label;
        fillBtn.appendChild(sp);
      };
      setFillBtnContent(SVG_KEY, 'Вставить код');

      const statusNote = document.createElement('div');
      statusNote.style.cssText = 'display:none;margin-top:8px;font-size:11.5px;line-height:1.4;padding:7px 9px;border-radius:7px;background:#0e1015;border:1px solid #232733;color:#b4bac8;';

      fillBtn.addEventListener('click', () => {
        navigator.clipboard?.writeText(flow.userCode).catch(() => {});
        const res = fillDeviceCodeAccurately(flow.userCode);
        setTimeout(() => {
          const checkInputs = findGitHubDeviceCharInputs();
          const finalVal = checkInputs.length >= res.expected.length
            ? checkInputs.slice(0, res.expected.length).map((e) => String(e.value || '')).join('').replace(/[^A-Za-z0-9]/g, '').toUpperCase()
            : res.read;
          if (res.ok && finalVal === res.expected) {
            fillBtn.style.background = 'rgba(16,185,129,0.18)';
            fillBtn.style.borderColor = 'rgba(16,185,129,0.42)';
            fillBtn.style.color = '#a7f3d0';
            setFillBtnContent(SVG_CHECK, 'Вставлено · жмите Continue');
            statusNote.style.display = 'none';
          } else {
            setFillBtnContent(SVG_COPY, 'Скопировано — нажмите Ctrl+V');
            statusNote.style.display = 'block';
            statusNote.textContent = `Код ${flow.userCode} скопирован в буфер. Кликните в первую ячейку и нажмите Ctrl+V.`;
          }
        }, 70);
      });

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.title = 'Копировать код';
      copyBtn.style.cssText = 'height:34px;padding:0 11px;border-radius:7px;border:1px solid #323747;background:#171a21;color:#f4f5f7;font-size:12px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px;font-family:inherit;';
      const setCopyBtn = (iconFn, label) => {
        while (copyBtn.firstChild) copyBtn.removeChild(copyBtn.firstChild);
        copyBtn.appendChild(iconFn());
        const sp = document.createElement('span'); sp.textContent = label;
        copyBtn.appendChild(sp);
      };
      setCopyBtn(SVG_COPY, 'Копир.');
      copyBtn.addEventListener('click', () => {
        navigator.clipboard?.writeText(flow.userCode).then(() => {
          setCopyBtn(SVG_CHECK, 'Ок');
          setTimeout(() => setCopyBtn(SVG_COPY, 'Копир.'), 1400);
        }).catch(() => {});
      });

      btnRow.appendChild(fillBtn);
      btnRow.appendChild(copyBtn);
      body.appendChild(lbl);
      body.appendChild(codeRow);
      body.appendChild(btnRow);
      body.appendChild(statusNote);
      helperBox.appendChild(head);
      helperBox.appendChild(body);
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
  // B) Universal Hover-Only Violator Highlighter & Enterprise Obsidian/Zinc Popover
  // ==========================================================================
  let cachedDb = { cases: [], categories: [], externalMap: {}, bedolagaMap: {} };
  let pageRadarEnabled = true;
  let emailMap = new Map();
  let userMap = new Map();
  let idCaseMap = new Map();
  let unbannedIdSet = new Set();
  let extIdMap = new Map();
  let extUserMap = new Map();
  let extEmailMap = new Map();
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
    unbannedIdSet = new Set();
    extIdMap = new Map();
    extUserMap = new Map();
    extEmailMap = new Map();

    const cases = Array.isArray(db?.cases) ? db.cases : [];
    for (const c of cases) {
      if (!c || !c.telegramId) continue;
      const allIds = Array.from(new Set([
        String(c.telegramId),
        ...(Array.isArray(c.telegramIds) ? c.telegramIds.map((x) => String(x || '').replace(/\D/g, '')) : []),
      ].filter((x) => /^\d{5,15}$/.test(x))));

      if (c.status === 'UNBANNED') {
        for (const oneId of allIds) unbannedIdSet.add(oneId);
        if (!c.hadPastBan) continue;
      }
      if (!['BANNED', 'PENDING', 'APPEALED', 'UNBANNED'].includes(c.status)) continue;

      for (const oneId of allIds) idCaseMap.set(oneId, c);
      for (const u of (c.usernames || [])) {
        const cleanU = String(u || '').replace(/^@+/, '').trim().toLowerCase();
        if (cleanU.length >= 3) userMap.set(cleanU, c);
      }
      for (const em of (c.emails || [])) {
        const cleanE = String(em || '').trim().toLowerCase();
        if (cleanE.includes('@')) emailMap.set(cleanE, c);
      }
    }

    // Include mass-unbanned IDs from data/unbans.json so they never trigger active external badges!
    for (const rawUid of (Array.isArray(db?.unbannedIds) ? db.unbannedIds : [])) {
      const cleanUid = String(rawUid || '').replace(/\D/g, '');
      if (/^\d{5,15}$/.test(cleanUid)) unbannedIdSet.add(cleanUid);
    }

    // Index ALL connected external blacklist sources (externalMap + bedolagaMap fallback)
    const addExtEntry = (rawId, entryObj) => {
      const cleanId = String(rawId || '').replace(/\D/g, '');
      if (!/^\d{5,15}$/.test(cleanId)) return;
      if (unbannedIdSet.has(cleanId)) return; // Respect appeal unbans!
      if (!extIdMap.has(cleanId)) {
        extIdMap.set(cleanId, entryObj);
      }
      const reasonStr = String(entryObj?.reason || '');
      if (reasonStr.includes('@')) {
        const emHits = reasonStr.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
        for (const em of emHits) {
          const low = em.toLowerCase();
          if (!extEmailMap.has(low)) extEmailMap.set(low, { tgId: cleanId, entry: entryObj });
        }
        const uHits = reasonStr.match(/(?<![A-Za-z0-9_])@([a-zA-Z][a-zA-Z0-9_]{2,31})(?![A-Za-z0-9_])/g) || [];
        for (const u of uHits) {
          const low = u.slice(1).toLowerCase();
          if (!extUserMap.has(low)) extUserMap.set(low, { tgId: cleanId, entry: entryObj });
        }
      }
    };

    for (const [k, info] of Object.entries(db?.externalMap || {})) {
      if (!info) continue;
      const entry = typeof info === 'string'
        ? { reason: info, sources: [{ name: 'Внешняя база' }] }
        : { reason: String(info.reason || 'Внешний чёрный список'), sources: Array.isArray(info.sources) && info.sources.length ? info.sources : [{ name: 'Внешняя база' }] };
      addExtEntry(k, entry);
    }
    for (const [k, reason] of Object.entries(db?.bedolagaMap || {})) {
      addExtEntry(k, { reason: String(reason || 'Внешний чёрный список'), sources: [{ name: 'BEDOLAGA-DEV/VPN-BLACKLIST' }] });
    }
  }

  function getCategoryText(catId) {
    const cats = Array.isArray(cachedDb?.categories) ? cachedDb.categories : [];
    const hit = cats.find((c) => c.id === catId);
    if (hit) return String(hit.label || catId);
    return catId ? String(catId) : 'Нарушение';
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
    const isAppealed = c.status === 'APPEALED';
    const isVoting = c.status === 'PENDING' || isAppealed;
    const theme = isBanned ? 'red' : (isAppealed ? 'purple' : (isVoting ? 'amber' : 'green'));
    const markClass = isBanned ? 'dm-bl-hit' : (isAppealed ? 'dm-bl-hit dm-bl-purple' : (isVoting ? 'dm-bl-hit dm-bl-warn' : 'dm-bl-hit dm-bl-past'));
    const badgePrefix = isBanned ? 'ЧС:' : (isAppealed ? 'Апелляция:' : (isVoting ? 'Жалоба:' : 'Ранее в ЧС:'));
    const shortTag = isBanned ? 'ЧС' : (isAppealed ? 'АПЕЛЛ.' : (isVoting ? 'ЖАЛОБА' : 'РАНЕЕ ЧС'));
    const headerTag = isBanned ? 'В ЧС' : (isAppealed ? 'Апелляция' : (isVoting ? 'На голосовании' : 'Ранее в ЧС'));
    const statusLabel = isBanned
      ? 'В чёрном списке'
      : (isAppealed ? 'На апелляции' : (c.status === 'PENDING' ? 'На голосовании' : 'Разбанен · ранее в ЧС'));

    return {
      theme,
      markClass,
      badgePrefix,
      shortTag,
      headerTag,
      statusLabel,
      telegramId: String(c.telegramId),
      telegramIds: Array.from(new Set([String(c.telegramId), ...(Array.isArray(c.telegramIds) ? c.telegramIds.map((x) => String(x || '').replace(/\D/g, '')) : [])].filter((x) => /^\d{5,15}$/.test(x)))),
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
      btnText: isBanned ? 'Открыть досье' : 'Открыть карточку',
    };
  }

  function buildPayloadFromExternal(tgId, extEntry) {
    const srcNames = (extEntry.sources || []).map((s) => s.name).join(' + ') || 'Внешняя база';
    return {
      theme: 'blue',
      markClass: 'dm-bl-hit dm-bl-ext',
      badgePrefix: 'Внешний ЧС:',
      shortTag: 'ВНЕШН. ЧС',
      headerTag: 'Внешний ЧС',
      statusLabel: 'Внешний чёрный список',
      telegramId: String(tgId),
      telegramIds: [String(tgId)],
      usernames: [],
      emails: [],
      categoryLabel: srcNames,
      reporterCount: 0,
      votesFor: 0,
      votesAgainst: 0,
      evidenceCount: 0,
      description: extEntry.reason || 'Пользователь найден в подключённом внешнем чёрном списке.',
      verdictNote: '',
      updatedAt: '',
      matchedToken: `ID ${tgId}`,
      url: `${PORTAL_URL}/#/bedolaga/${tgId}`,
      btnText: 'Открыть карточку',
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
        gap: 5px;
        padding: 1px 7px;
        border-radius: 5px;
        font-family: inherit;
        font-weight: 600;
        cursor: pointer;
        text-decoration: none;
        line-height: 1.38;
        background: rgba(239, 68, 68, 0.14);
        color: #fca5a5 !important;
        border: 1px solid rgba(239, 68, 68, 0.38);
        transition: background 0.14s ease, border-color 0.14s ease;
        vertical-align: baseline;
      }
      mark.dm-bl-hit::before, span.dm-bl-hit::before {
        content: '';
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #ef4444;
        flex-shrink: 0;
      }
      mark.dm-bl-hit:hover, span.dm-bl-hit:hover {
        background: rgba(239, 68, 68, 0.24);
        border-color: rgba(239, 68, 68, 0.62);
      }
      mark.dm-bl-hit.dm-bl-warn, span.dm-bl-hit.dm-bl-warn {
        background: rgba(245, 158, 11, 0.14);
        color: #fcd34d !important;
        border-color: rgba(245, 158, 11, 0.38);
      }
      mark.dm-bl-hit.dm-bl-warn::before, span.dm-bl-hit.dm-bl-warn::before { background: #f59e0b; }
      mark.dm-bl-hit.dm-bl-purple, span.dm-bl-hit.dm-bl-purple {
        background: rgba(167, 139, 250, 0.14);
        color: #ddd6fe !important;
        border-color: rgba(167, 139, 250, 0.38);
      }
      mark.dm-bl-hit.dm-bl-purple::before, span.dm-bl-hit.dm-bl-purple::before { background: #a78bfa; }
      mark.dm-bl-hit.dm-bl-ext, span.dm-bl-hit.dm-bl-ext {
        background: rgba(56, 189, 248, 0.14);
        color: #7dd3fc !important;
        border-color: rgba(56, 189, 248, 0.38);
      }
      mark.dm-bl-hit.dm-bl-ext::before, span.dm-bl-hit.dm-bl-ext::before { background: #38bdf8; }
      mark.dm-bl-hit.dm-bl-past, span.dm-bl-hit.dm-bl-past {
        background: rgba(16, 185, 129, 0.14);
        color: #6ee7b7 !important;
        border-color: rgba(16, 185, 129, 0.38);
      }
      mark.dm-bl-hit.dm-bl-past::before, span.dm-bl-hit.dm-bl-past::before { background: #10b981; }
      /* Sleek Native-Look Telegram Web Badges (Chat List, Group Members, Messages & Header) */
      span.dm-tg-badge {
        display: inline-flex !important;
        align-items: center !important;
        gap: 4px !important;
        flex-shrink: 0 !important;
        vertical-align: middle !important;
        font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important;
        font-weight: 700 !important;
        letter-spacing: 0.03em !important;
        line-height: 1 !important;
        white-space: nowrap !important;
        cursor: pointer !important;
        user-select: none !important;
        box-sizing: border-box !important;
        transition: background 0.14s ease, border-color 0.14s ease, transform 0.12s ease !important;
      }
      span.dm-tg-badge:hover {
        filter: brightness(1.12);
      }
      span.dm-tg-badge-compact {
        height: 18px !important;
        padding: 0 5.5px !important;
        margin-left: 6px !important;
        border-radius: 4px !important;
        font-size: 9.5px !important;
      }
      span.dm-tg-badge-header {
        height: 22px !important;
        padding: 0 8px !important;
        margin-left: 8px !important;
        border-radius: 6px !important;
        font-size: 11px !important;
      }
      span.dm-tg-badge.dm-t-red {
        background: rgba(239, 68, 68, 0.16) !important;
        color: #fca5a5 !important;
        border: 1px solid rgba(239, 68, 68, 0.48) !important;
      }
      span.dm-tg-badge.dm-t-red:hover { background: rgba(239, 68, 68, 0.28) !important; }
      span.dm-tg-badge.dm-t-amber {
        background: rgba(245, 158, 11, 0.16) !important;
        color: #fcd34d !important;
        border: 1px solid rgba(245, 158, 11, 0.48) !important;
      }
      span.dm-tg-badge.dm-t-amber:hover { background: rgba(245, 158, 11, 0.28) !important; }
      span.dm-tg-badge.dm-t-purple {
        background: rgba(167, 139, 250, 0.16) !important;
        color: #ddd6fe !important;
        border: 1px solid rgba(167, 139, 250, 0.48) !important;
      }
      span.dm-tg-badge.dm-t-purple:hover { background: rgba(167, 139, 250, 0.28) !important; }
      span.dm-tg-badge.dm-t-blue {
        background: rgba(56, 189, 248, 0.16) !important;
        color: #7dd3fc !important;
        border: 1px solid rgba(56, 189, 248, 0.48) !important;
      }
      span.dm-tg-badge.dm-t-blue:hover { background: rgba(56, 189, 248, 0.28) !important; }
      span.dm-tg-badge.dm-t-green {
        background: rgba(16, 185, 129, 0.16) !important;
        color: #6ee7b7 !important;
        border: 1px solid rgba(16, 185, 129, 0.48) !important;
      }
      span.dm-tg-badge.dm-t-green:hover { background: rgba(16, 185, 129, 0.28) !important; }

      /* Subtle 3px Left Accent on Chat List & Group Member Rows
         CRITICAL: NEVER set position/top/transform/height here — Telegram Web uses
         position:absolute virtualized scrollers; overriding position breaks the list! */
      .dm-tg-row-hit {
        box-sizing: border-box;
      }
      .dm-tg-row-red {
        box-shadow: inset 3px 0 0 #ef4444 !important;
        background-color: rgba(239, 68, 68, 0.065) !important;
      }
      .dm-tg-row-amber {
        box-shadow: inset 3px 0 0 #f59e0b !important;
        background-color: rgba(245, 158, 11, 0.06) !important;
      }
      .dm-tg-row-purple {
        box-shadow: inset 3px 0 0 #a78bfa !important;
        background-color: rgba(167, 139, 250, 0.06) !important;
      }
      .dm-tg-row-blue {
        box-shadow: inset 3px 0 0 #38bdf8 !important;
        background-color: rgba(56, 189, 248, 0.055) !important;
      }
      .dm-tg-row-green {
        box-shadow: inset 3px 0 0 #10b981 !important;
        background-color: rgba(16, 185, 129, 0.05) !important;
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
      * { box-sizing: border-box; margin: 0; padding: 0; }
      .dm-pop {
        position: fixed;
        width: 364px;
        max-width: calc(100vw - 24px);
        border-radius: 14px;
        background: #111318;
        color: #f4f5f7;
        border: 1px solid #323747;
        box-shadow: 0 24px 64px rgba(0, 0, 0, 0.76);
        overflow: hidden;
        opacity: 0;
        transform: translateY(5px);
        pointer-events: none;
        transition: opacity 0.14s ease, transform 0.14s ease;
      }
      .dm-pop.visible {
        opacity: 1;
        transform: translateY(0);
        pointer-events: auto;
      }

      /* Enterprise Console Header Bar (Matches Main Portal Modal Head) */
      .dm-pop-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 11px 14px;
        background: #0e1015;
        border-bottom: 1px solid #232733;
      }
      .dm-pop-brand {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.1em;
        color: #7b8396;
        text-transform: uppercase;
      }
      .dm-pop-status {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 11px;
        font-weight: 600;
        padding: 2px 8px;
        border-radius: 5px;
        background: rgba(239, 68, 68, 0.12);
        color: #fca5a5;
        border: 1px solid rgba(239, 68, 68, 0.34);
        white-space: nowrap;
      }
      .dm-sdot {
        width: 6.5px;
        height: 6.5px;
        border-radius: 50%;
        background: #ef4444;
        flex-shrink: 0;
      }
      .dm-pop.amber .dm-pop-status { background: rgba(245, 158, 11, 0.12); color: #fcd34d; border-color: rgba(245, 158, 11, 0.34); }
      .dm-pop.amber .dm-sdot { background: #f59e0b; }
      .dm-pop.purple .dm-pop-status { background: rgba(167, 139, 250, 0.12); color: #ddd6fe; border-color: rgba(167, 139, 250, 0.34); }
      .dm-pop.purple .dm-sdot { background: #a78bfa; }
      .dm-pop.blue .dm-pop-status { background: rgba(56, 189, 248, 0.12); color: #7dd3fc; border-color: rgba(56, 189, 248, 0.34); }
      .dm-pop.blue .dm-sdot { background: #38bdf8; }
      .dm-pop.green .dm-pop-status { background: rgba(16, 185, 129, 0.12); color: #6ee7b7; border-color: rgba(16, 185, 129, 0.34); }
      .dm-pop.green .dm-sdot { background: #10b981; }

      .dm-pop-inner {
        padding: 13px 14px 14px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      /* Structured Metadata Card */
      .dm-pop-grid {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 10px 11px;
        border-radius: 9px;
        background: #0e1015;
        border: 1px solid #232733;
        font-size: 12px;
      }
      .dm-pop-kv {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        align-items: baseline;
      }
      .dm-pop-k { color: #7b8396; font-weight: 500; flex-shrink: 0; font-size: 11.5px; }
      .dm-pop-v { color: #f4f5f7; font-weight: 600; text-align: right; word-break: break-word; font-size: 12px; }
      .dm-pop-mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; color: #fdba74; }
      .dm-pop-email { color: #ddd6fe; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11.5px; }

      /* Description Panel */
      .dm-pop-desc-box {
        padding: 10px 11px;
        border-radius: 9px;
        background: #0c0d11;
        border: 1px solid #232733;
      }
      .dm-pop-desc-lbl {
        font-size: 10px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        color: #7b8396;
        margin-bottom: 5px;
      }
      .dm-pop-desc {
        font-size: 12.5px;
        color: #b4bac8;
        line-height: 1.48;
        display: -webkit-box;
        -webkit-line-clamp: 4;
        -webkit-box-orient: vertical;
        overflow: hidden;
        white-space: pre-wrap;
        word-break: break-word;
      }
      .dm-pop-link { color: #7dd3fc; text-decoration: underline; word-break: break-all; font-weight: 600; cursor: pointer; }
      .dm-pop-link:hover { color: #bae6fd; }
      .dm-pop-verdict {
        margin-top: 7px;
        padding-top: 7px;
        border-top: 1px solid #1b1e28;
        font-size: 11.5px;
        color: #a7f3d0;
      }

      /* Footer Stats Strip */
      .dm-pop-stats {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
        padding-top: 2px;
        font-size: 11.5px;
        color: #7b8396;
        font-family: 'JetBrains Mono', ui-monospace, monospace;
      }
      .dm-pop-rep-pill {
        font-family: 'Inter', -apple-system, sans-serif;
        padding: 2px 8px;
        border-radius: 5px;
        font-weight: 600;
        font-size: 11px;
        background: rgba(232, 108, 28, 0.14);
        color: #fdba74;
        border: 1px solid rgba(232, 108, 28, 0.36);
      }

      /* Enterprise Action Buttons (Matches .btn-primary & .btn-secondary in site/styles.css) */
      .dm-pop-actions { display: flex; gap: 6px; align-items: center; flex-wrap: nowrap; }
      .dm-pop-tg {
        width: 34px;
        min-width: 34px;
        height: 34px;
        padding: 0;
        flex-shrink: 0;
        border-radius: 7px;
        text-decoration: none;
        color: #fff;
        background: #229ed9;
        border: 1px solid rgba(255, 255, 255, 0.14);
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: background 0.14s ease;
      }
      .dm-pop-tg:hover { background: #2aabee; color: #fff; }
      .dm-pop-btn {
        flex: 1;
        height: 34px;
        padding: 0 12px;
        border-radius: 7px;
        font-size: 12.5px;
        font-weight: 600;
        font-family: inherit;
        text-decoration: none;
        color: #fff;
        background: #e86c1c;
        border: 1px solid rgba(255, 255, 255, 0.1);
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        transition: background 0.14s ease;
      }
      .dm-pop-btn:hover { background: #f27b2f; }
      .dm-pop-copy {
        height: 34px;
        padding: 0 11px;
        border-radius: 7px;
        font-size: 12px;
        font-weight: 600;
        font-family: inherit;
        background: #171a21;
        border: 1px solid #323747;
        color: #f4f5f7;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        transition: background 0.14s ease, border-color 0.14s ease;
      }
      .dm-pop-copy:hover { background: #1c2029; border-color: #41485c; }
    `;
    shadow.appendChild(style);

    popoverEl = document.createElement('div');
    popoverEl.className = 'dm-pop';
    popoverEl.addEventListener('mouseenter', () => clearTimeout(hideTimer));
    popoverEl.addEventListener('mouseleave', () => scheduleHidePopover());
    popoverEl.addEventListener('mousedown', (e) => e.stopPropagation());
    popoverEl.addEventListener('click', (e) => e.stopPropagation());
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
    const popW = Math.min(364, vw - 24);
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


  function appendLinkifiedText(parentEl, rawText) {
    const str = String(rawText || '');
    const urlRx = /(https?:\/\/[^\s<>"']+)/gi;
    let lastIdx = 0;
    let m;
    while ((m = urlRx.exec(str)) !== null) {
      if (m.index > lastIdx) parentEl.appendChild(document.createTextNode(str.slice(lastIdx, m.index)));
      let href = m[1];
      let trail = '';
      while (/[.,;:!?)]$/.test(href)) { trail = href.slice(-1) + trail; href = href.slice(0, -1); }
      const a = document.createElement('a');
      a.className = 'dm-pop-link';
      a.href = href;
      a.textContent = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.addEventListener('click', (e) => { e.stopPropagation(); });
      parentEl.appendChild(a);
      if (trail) parentEl.appendChild(document.createTextNode(trail));
      lastIdx = m.index + m[1].length;
    }
    if (lastIdx < str.length) parentEl.appendChild(document.createTextNode(str.slice(lastIdx)));
  }

  function openUrlSafely(url) {
    if (!url) return;
    if (/^https?:\/\//i.test(url) && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      try {
        chrome.runtime.sendMessage({ type: 'BL_OPEN_TAB', url }, (res) => {
          if (chrome.runtime.lastError || !res?.ok) {
            try { window.open(url, '_blank', 'noopener,noreferrer'); } catch (_) {}
          }
        });
        return;
      } catch (_) {}
    }
    try { window.open(url, '_blank', 'noopener,noreferrer'); } catch (_) {}
  }

  function showHoverPopover(anchorEl, payload) {
    clearTimeout(hideTimer);
    ensurePopoverHost();
    activeAnchorEl = anchorEl;

    popoverEl.className = `dm-pop ${payload.theme || 'red'}`;
    while (popoverEl.firstChild) popoverEl.removeChild(popoverEl.firstChild);

    // Enterprise Header Bar
    const head = document.createElement('div');
    head.className = 'dm-pop-head';
    const brand = document.createElement('span');
    brand.className = 'dm-pop-brand';
    brand.appendChild(SVG_SHIELD());
    const brandTxt = document.createElement('span');
    brandTxt.textContent = 'DONMATTEO BLACKLIST';
    brand.appendChild(brandTxt);

    const st = document.createElement('span');
    st.className = 'dm-pop-status';
    const dot = document.createElement('span');
    dot.className = 'dm-sdot';
    const stTxt = document.createElement('span');
    stTxt.textContent = payload.statusLabel;
    st.appendChild(dot);
    st.appendChild(stTxt);

    head.appendChild(brand);
    head.appendChild(st);
    popoverEl.appendChild(head);

    const inner = document.createElement('div');
    inner.className = 'dm-pop-inner';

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
    const idsText = (Array.isArray(payload.telegramIds) && payload.telegramIds.length > 1) ? payload.telegramIds.join(', ') : payload.telegramId;
    addRow(Array.isArray(payload.telegramIds) && payload.telegramIds.length > 1 ? 'Telegram IDs' : 'Telegram ID', idsText, 'dm-pop-mono');
    if (payload.usernames.length) {
      const row = document.createElement('div'); row.className = 'dm-pop-kv';
      const kEl = document.createElement('span'); kEl.className = 'dm-pop-k'; kEl.textContent = 'Username';
      const vEl = document.createElement('span'); vEl.className = 'dm-pop-v';
      payload.usernames.forEach((rawU, idx) => {
        const cleanU = String(rawU || '').replace(/^@+/, '').trim();
        if (!cleanU) return;
        if (idx > 0) vEl.appendChild(document.createTextNode(', '));
        const a = document.createElement('a');
        a.className = 'dm-pop-link';
        a.href = `https://t.me/${encodeURIComponent(cleanU)}`;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = `@${cleanU}`;
        a.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openUrlSafely(a.href); });
        vEl.appendChild(a);
      });
      row.appendChild(kEl); row.appendChild(vEl); grid.appendChild(row);
    }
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
    appendLinkifiedText(desc, payload.description);
    descBox.appendChild(descLbl);
    descBox.appendChild(desc);
    if (payload.verdictNote) {
      const vn = document.createElement('div');
      vn.className = 'dm-pop-verdict';
      appendLinkifiedText(vn, `Решение: ${payload.verdictNote}`);
      descBox.appendChild(vn);
    }
    inner.appendChild(descBox);

    // Stats Row
    if (payload.reporterCount > 0 || payload.evidenceCount > 0) {
      const stats = document.createElement('div');
      stats.className = 'dm-pop-stats';
      const leftSt = document.createElement('span');
      leftSt.textContent = `За: ${payload.votesFor} · Против: ${payload.votesAgainst} · Пруфов: ${payload.evidenceCount}`;
      stats.appendChild(leftSt);
      if (payload.reporterCount > 0) {
        const rep = document.createElement('span');
        rep.className = 'dm-pop-rep-pill';
        rep.textContent = `Жалоб: ${payload.reporterCount}`;
        stats.appendChild(rep);
      }
      inner.appendChild(stats);
    }

    // Action Buttons with Monochrome SVG Icons
    const actions = document.createElement('div');
    actions.className = 'dm-pop-actions';

    const openLink = document.createElement('a');
    openLink.className = 'dm-pop-btn';
    openLink.href = payload.url;
    openLink.target = '_blank';
    openLink.rel = 'noopener noreferrer';
    openLink.appendChild(SVG_EXT());
    const openSp = document.createElement('span');
    openSp.textContent = payload.btnText;
    openLink.appendChild(openSp);
    openLink.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openUrlSafely(payload.url);
    });

    const copyBtn = document.createElement('button');
    copyBtn.className = 'dm-pop-copy';
    copyBtn.type = 'button';
    const setCopyLabel = (iconFn, text) => {
      while (copyBtn.firstChild) copyBtn.removeChild(copyBtn.firstChild);
      copyBtn.appendChild(iconFn());
      const sp = document.createElement('span'); sp.textContent = text;
      copyBtn.appendChild(sp);
    };
    setCopyLabel(SVG_COPY, 'Копировать ID');
    copyBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      navigator.clipboard?.writeText(payload.telegramId).then(() => {
        setCopyLabel(SVG_CHECK, 'Скопировано');
        setTimeout(() => setCopyLabel(SVG_COPY, 'Копировать ID'), 1400);
      }).catch(() => {});
    });

    const cleanUsers = (Array.isArray(payload.usernames) ? payload.usernames : [])
      .map((u) => String(u || '').replace(/^@+/, '').trim())
      .filter((u) => /^[A-Za-z0-9_]{3,64}$/.test(u));
    const cleanTgId = String(payload.telegramId || '').replace(/\D/g, '');
    const isIosUa = /iPad|iPhone|iPod/i.test(navigator.userAgent || '');
    const tgProfileUrl = /^\d{5,15}$/.test(cleanTgId)
      ? (isIosUa ? `tg://user?id=${cleanTgId}` : `tg://openmessage?user_id=${cleanTgId}`)
      : (cleanUsers.length ? `https://t.me/${encodeURIComponent(cleanUsers[0])}` : '');

    actions.appendChild(openLink);
    if (tgProfileUrl) {
      const tgBtn = document.createElement('a');
      tgBtn.className = 'dm-pop-tg';
      tgBtn.href = tgProfileUrl;
      if (tgProfileUrl.startsWith('https://')) {
        tgBtn.target = '_blank';
        tgBtn.rel = 'noopener noreferrer';
      }
      const tgTip = /^\d{5,15}$/.test(cleanTgId)
        ? `Открыть в Telegram по ID ${cleanTgId}`
        : `Открыть @${cleanUsers[0]} в Telegram`;
      tgBtn.title = tgTip;
      tgBtn.setAttribute('aria-label', tgTip);
      tgBtn.appendChild(SVG_TG());
      tgBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (tgProfileUrl.startsWith('https://')) {
          openUrlSafely(tgProfileUrl);
          return;
        }
        // Trigger tg:// protocol from a temporary light-DOM link so Shadow DOM / SPA handlers never swallow it!
        try {
          const tmpA = document.createElement('a');
          tmpA.href = tgProfileUrl;
          tmpA.style.display = 'none';
          (document.body || document.documentElement).appendChild(tmpA);
          tmpA.click();
          setTimeout(() => tmpA.remove(), 120);
        } catch (_) {
          try { window.location.href = tgProfileUrl; } catch (__) {}
        }
      });
      actions.appendChild(tgBtn);
    }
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
      openUrlSafely(payload.url);
    });
  }

  const TG_PROTECTED_LIST_SELECTOR = [
    '.chatlist', '.ChatList', '.chat-list', '.ListItem', '.chatlist-chat',
    '.profile-members-list', '.search-super-content-members',
    '.LeftColumn', '#column-left', '.MiddleHeader', '.chat-info', '.ChatInfo',
    '.dialog-title', '.user-title', '.peer-title', '.row-title', '.fullName',
    '.MessageMeta', '.message-time', '.time', '.Reactions', '.reactions-container',
    '[data-dm-tg-badge="1"]'
  ].join(', ');

  function isEditableOrIgnored(el) {
    if (!el) return true;
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.isContentEditable) return true;
    if (el.closest && (
      el.closest('[contenteditable="true"]') ||
      el.closest('[data-dm-vpn-blacklist]') ||
      el.closest('.dm-bl-hit') ||
      (IS_TELEGRAM_WEB && el.closest(TG_PROTECTED_LIST_SELECTOR))
    )) {
      return true;
    }
    return false;
  }

  // Exact-match scanner: Emails, @usernames, and standalone numeric Telegram IDs (5-15 digits)
  // Strict lookaround ensures we NEVER match inside UUIDs, usernames, dates, or longer numbers!
  const TOKEN_REGEX = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}|(?<![A-Za-z0-9_])@[a-zA-Z][a-zA-Z0-9_]{2,31}(?![A-Za-z0-9_])|(?<![0-9A-Za-z_.-])\d{5,15}(?![0-9A-Za-z_.-]))/g;
  const HAS_CANDIDATE_REGEX = /@|\d{5}/;

  function resolveExactTextTokenPayload(tok) {
    if (!tok) return null;
    if (tok.startsWith('@')) {
      const low = tok.slice(1).toLowerCase();
      const hit = userMap.get(low);
      if (hit) return buildPayloadFromCase(hit, tok);
      const extHit = extUserMap.get(low);
      if (extHit) return buildPayloadFromExternal(extHit.tgId, extHit.entry);
      return null;
    }
    if (tok.includes('@')) {
      const low = tok.toLowerCase();
      const hit = emailMap.get(low);
      if (hit) return buildPayloadFromCase(hit, tok);
      const extHit = extEmailMap.get(low);
      if (extHit) return buildPayloadFromExternal(extHit.tgId, extHit.entry);
      return null;
    }
    if (/^\d{5,15}$/.test(tok)) {
      const hit = idCaseMap.get(tok);
      if (hit) return buildPayloadFromCase(hit, tok);
      const extEntry = extIdMap.get(tok);
      if (extEntry) return buildPayloadFromExternal(tok, extEntry);
    }
    return null;
  }

  function scanPageForBannedEntities() {
    if (!pageRadarEnabled || !document.body) return;
    const hasExt = Boolean(
      (cachedDb.externalMap && Object.keys(cachedDb.externalMap).length) ||
      (cachedDb.bedolagaMap && Object.keys(cachedDb.bedolagaMap).length)
    );
    if (!emailMap.size && !userMap.size && !idCaseMap.size && !extIdMap.size && !extUserMap.size && !extEmailMap.size && !hasExt) return;

    const nodesToProcess = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const val = node.nodeValue;
        if (!val || val.length < 4 || !HAS_CANDIDATE_REGEX.test(val)) return NodeFilter.FILTER_REJECT;
        if (isEditableOrIgnored(node.parentElement)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    let cur;
    let guard = 0;
    while ((cur = walker.nextNode()) && guard < 4000) {
      guard += 1;
      const val = cur.nodeValue;
      TOKEN_REGEX.lastIndex = 0;
      let m;
      let hasHit = false;
      while ((m = TOKEN_REGEX.exec(val)) !== null) {
        if (resolveExactTextTokenPayload(m[0])) {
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
        const payload = resolveExactTextTokenPayload(tok);
        if (!payload) continue;

        if (m.index > lastIdx) frag.appendChild(document.createTextNode(val.slice(lastIdx, m.index)));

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

  function lookupTelegramPeerPayload(tgId, username) {
    const cleanId = String(tgId || '').replace(/\D/g, '');
    const cleanUser = String(username || '').replace(/^@+/, '').trim().toLowerCase();

    const foundCase = (cleanId && idCaseMap.get(cleanId)) || (cleanUser && userMap.get(cleanUser)) || null;
    if (foundCase) {
      return buildPayloadFromCase(foundCase, cleanId ? `ID ${cleanId}` : `@${cleanUser}`);
    }
    if (cleanId && !unbannedIdSet.has(cleanId)) {
      const extEntry = extIdMap.get(cleanId);
      if (extEntry) return buildPayloadFromExternal(cleanId, extEntry);
    }
    if (cleanUser) {
      const extHit = extUserMap.get(cleanUser);
      if (extHit && !unbannedIdSet.has(extHit.tgId)) return buildPayloadFromExternal(extHit.tgId, extHit.entry);
    }
    return null;
  }

  function createTelegramShieldBadge(payload, isHeader) {
    const badge = document.createElement('span');
    badge.className = `dm-tg-badge ${isHeader ? 'dm-tg-badge-header' : 'dm-tg-badge-compact'} dm-t-${payload.theme || 'red'}`;
    badge.setAttribute('data-dm-tg-badge', '1');
    badge.setAttribute('data-dm-tg-peer', `${payload.telegramId}|${payload.statusLabel}`);
    badge.appendChild(createSvgEl([
      { tag: 'path', attrs: { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' } },
    ], isHeader ? 12 : 10));
    const txt = document.createElement('span');
    txt.textContent = isHeader ? (payload.headerTag || payload.statusLabel) : (payload.shortTag || 'ЧС');
    badge.appendChild(txt);
    attachHoverHandlers(badge, payload);
    return badge;
  }

  function clearRowHighlight(rowEl) {
    if (!rowEl) return;
    rowEl.classList.remove('dm-tg-row-hit', 'dm-tg-row-red', 'dm-tg-row-amber', 'dm-tg-row-purple', 'dm-tg-row-blue', 'dm-tg-row-green');
    delete rowEl.dataset.dmTgRowPeer;
    const stale = rowEl.querySelector(':scope [data-dm-tg-badge="1"]');
    if (stale && !stale.closest('.ChatInfo, .chat-info, .MiddleHeader, .top')) {
      stale.remove();
    }
  }

  function extractPeerIdFromElement(el) {
    if (!el) return '';
    // Positive numeric IDs = Telegram users (negative IDs = groups/channels)
    const rawPeer = el.getAttribute('data-peer-id') || el.getAttribute('data-sender-id') || '';
    if (/^\d{5,15}$/.test(rawPeer.trim())) return rawPeer.trim();

    const href = el.getAttribute('href') || '';
    const hm = href.match(/^#(\d{5,15})$/);
    if (hm) return hm[1];

    const avatarWithId = el.querySelector('[data-peer-id]');
    if (avatarWithId) {
      const aid = (avatarWithId.getAttribute('data-peer-id') || '').trim();
      if (/^\d{5,15}$/.test(aid)) return aid;
    }
    const linkWithId = el.querySelector('a[href^="#"]');
    if (linkWithId) {
      const lm = (linkWithId.getAttribute('href') || '').match(/^#(\d{5,15})$/);
      if (lm) return lm[1];
    }
    return '';
  }

  function extractUsernameFromRow(rowEl) {
    if (!rowEl || (!userMap.size && !extUserMap.size)) return '';
    const sub = rowEl.querySelector('.subtitle, .status, .user-handle, .last-message, .row-subtitle');
    const txt = (sub ? sub.textContent : rowEl.textContent) || '';
    const m = txt.match(/@([A-Za-z][A-Za-z0-9_]{2,31})\b/);
    return m ? m[1].toLowerCase() : '';
  }

  let isApplyingDecorations = false;
  let tgScrollRaf = 0;
  let lastTgScrollRun = 0;

  function findRowVisualTarget(rowEl) {
    if (!rowEl) return rowEl;
    // On Telegram Web A, apply highlight tint/border to inner button/link so outer virtual wrapper stays untouched
    const innerBtn = rowEl.querySelector(':scope > .ListItem-button, :scope > .chat-item-clickable, :scope > a.ListItem-button');
    return innerBtn || rowEl;
  }

  function clearRowHighlightSafe(rowEl) {
    if (!rowEl) return;
    const visTarget = findRowVisualTarget(rowEl);
    for (const el of [rowEl, visTarget]) {
      el.classList.remove('dm-tg-row-hit', 'dm-tg-row-red', 'dm-tg-row-amber', 'dm-tg-row-purple', 'dm-tg-row-blue', 'dm-tg-row-green');
    }
    delete rowEl.dataset.dmTgRowPeer;
    rowEl.querySelectorAll('[data-dm-tg-badge="1"]').forEach((b) => {
      if (!b.closest('.ChatInfo, .chat-info, .MiddleHeader, .top')) b.remove();
    });
  }

  function decorateTelegramListRow(rowEl, tgId, username) {
    const payload = lookupTelegramPeerPayload(tgId, username);
    const key = payload ? `${payload.telegramId}|${payload.statusLabel}` : '';

    if (!payload) {
      if (rowEl.dataset.dmTgRowPeer || rowEl.classList.contains('dm-tg-row-hit') || findRowVisualTarget(rowEl).classList.contains('dm-tg-row-hit')) {
        clearRowHighlightSafe(rowEl);
      }
      return;
    }

    // Already decorated with exact same payload on this row? Zero DOM writes!
    const existingBadge = rowEl.querySelector('[data-dm-tg-badge="1"]');
    if (rowEl.dataset.dmTgRowPeer === key && existingBadge && existingBadge.getAttribute('data-dm-tg-peer') === key) {
      return;
    }

    // Clean any old badge if Telegram Web recycled this DOM row for another user during scroll
    clearRowHighlightSafe(rowEl);
    injectInlineMarkStyles();

    const titleSlot = rowEl.querySelector(
      '.info .title .fullName, .title .fullName, .user-title .peer-title, .dialog-title .peer-title, .row-title .peer-title, .user-title, .dialog-title, .row-title, .info .title, .peer-title, .fullName'
    );
    if (!titleSlot) return;

    const visTarget = findRowVisualTarget(rowEl);
    visTarget.classList.add('dm-tg-row-hit', `dm-tg-row-${payload.theme || 'red'}`);
    rowEl.dataset.dmTgRowPeer = key;

    const badge = createTelegramShieldBadge(payload, false);
    if ((titleSlot.matches('.fullName') || titleSlot.matches('.peer-title')) && titleSlot.parentElement) {
      titleSlot.insertAdjacentElement('afterend', badge);
    } else {
      titleSlot.appendChild(badge);
    }
  }

  function decorateTelegramListsAndGroups() {
    if (!IS_TELEGRAM_WEB || !pageRadarEnabled) return;
    if (!idCaseMap.size && !userMap.size && !extIdMap.size && !extUserMap.size) return;

    const rowCandidates = new Set();
    // Web K chatlist & group member rows
    document.querySelectorAll('.chatlist-chat[data-peer-id], .chatlist .row[data-peer-id], .profile-members-list [data-peer-id], .search-super-content-members [data-peer-id], .sidebar-right .row[data-peer-id]').forEach((el) => {
      const row = el.closest('.chatlist-chat, .row, li') || el;
      rowCandidates.add(row);
    });
    // Web A chat list & group member rows
    document.querySelectorAll('.ListItem.Chat, .ListItem.chat-item-clickable, .Profile .ListItem, .RightColumn .ListItem, .ChatList .ListItem, .chat-list .ListItem').forEach((row) => {
      rowCandidates.add(row);
    });

    for (const row of rowCandidates) {
      if (!row || !row.isConnected) continue;
      if (row.closest('.MiddleHeader, .sidebar-header, .chat-info-container .top')) continue;
      const tgId = extractPeerIdFromElement(row);
      const username = tgId ? '' : extractUsernameFromRow(row);
      if (tgId || username) {
        decorateTelegramListRow(row, tgId, username);
      } else if (row.dataset.dmTgRowPeer) {
        clearRowHighlightSafe(row);
      }
    }

    // Group Chat Message Senders
    const msgEls = document.querySelectorAll('.Message[data-sender-id], .bubble[data-peer-id], .bubbles-group[data-peer-id]');
    for (const msg of msgEls) {
      if (!msg || !msg.isConnected) continue;
      const tgId = extractPeerIdFromElement(msg);
      if (!tgId) continue;
      const payload = lookupTelegramPeerPayload(tgId, '');
      const key = payload ? `${payload.telegramId}|${payload.statusLabel}` : '';
      const nameEl = msg.querySelector('.message-title-name, .sender-title, .name .peer-title, .bubble-name .peer-title, .name');
      if (!nameEl) continue;

      const existing = nameEl.querySelector('[data-dm-tg-badge="1"]') || (nameEl.nextElementSibling?.matches?.('[data-dm-tg-badge="1"]') ? nameEl.nextElementSibling : null);
      if (!payload) {
        if (existing) existing.remove();
        continue;
      }
      if (existing && existing.getAttribute('data-dm-tg-peer') === key) continue;
      if (existing) existing.remove();
      injectInlineMarkStyles();
      nameEl.insertAdjacentElement('afterend', createTelegramShieldBadge(payload, false));
    }
  }

  function extractTelegramPeer() {
    const hash = window.location.hash || '';
    const idMatch = hash.match(/#(\d{5,15})\b/);
    const userMatch = hash.match(/#@?([A-Za-z][A-Za-z0-9_]{3,63})\b/);
    let tgId = idMatch ? idMatch[1] : '';
    let username = userMatch ? userMatch[1].toLowerCase() : '';
    if (!tgId) {
      const pid = document.querySelector('.MiddleHeader [data-peer-id], .chat-info [data-peer-id], .top [data-peer-id], [data-peer-id].active')?.getAttribute('data-peer-id') || '';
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
    const payload = lookupTelegramPeerPayload(tgId, username);
    const key = payload ? `${payload.telegramId}|${payload.statusLabel}` : '';

    if (!payload) {
      if (existingPill) existingPill.remove();
      return;
    }

    if (existingPill && existingPill.getAttribute('data-dm-key') === key && existingPill.isConnected) return;
    if (existingPill) existingPill.remove();

    const headerTitle = document.querySelector('.MiddleHeader .ChatInfo .fullName, .MiddleHeader .fullName, .ChatInfo .title, .chat-info .user-title, .chat-info .peer-title, .top .peer-title');
    if (!headerTitle) return;

    injectInlineMarkStyles();
    const pill = createTelegramShieldBadge(payload, true);
    pill.id = 'dm-tg-header-pill';
    pill.setAttribute('data-dm-key', key);
    if (headerTitle.matches('.fullName') && headerTitle.parentElement) {
      headerTitle.insertAdjacentElement('afterend', pill);
    } else {
      headerTitle.appendChild(pill);
    }
  }

  function runTelegramWebDecorators() {
    if (!IS_TELEGRAM_WEB || !pageRadarEnabled || isApplyingDecorations) return;
    isApplyingDecorations = true;
    try {
      decorateTelegramChatHeader();
      decorateTelegramListsAndGroups();
    } finally {
      isApplyingDecorations = false;
    }
  }

  function scheduleScan() {
    if (isApplyingDecorations) return;
    clearTimeout(scanTimer);
    scanTimer = setTimeout(() => {
      if (isApplyingDecorations) return;
      isApplyingDecorations = true;
      try {
        if (IS_TELEGRAM_WEB) {
          decorateTelegramChatHeader();
          decorateTelegramListsAndGroups();
        }
        scanPageForBannedEntities();
      } finally {
        isApplyingDecorations = false;
      }
    }, 220);
  }

  function scheduleSmoothTelegramScrollUpdate() {
    if (!IS_TELEGRAM_WEB || !pageRadarEnabled || tgScrollRaf) return;
    const now = performance.now();
    if (now - lastTgScrollRun < 80) return;
    tgScrollRaf = requestAnimationFrame(() => {
      tgScrollRaf = 0;
      lastTgScrollRun = performance.now();
      runTelegramWebDecorators();
    });
  }

  function hydrate(db, prefs) {
    if (db?.platformBanned) {
      cachedDb = { cases: [], externalMap: {}, bedolagaMap: {}, unbannedIds: [], platformBanned: true };
      pageRadarEnabled = false;
      rebuildIndexes(cachedDb);
      return;
    }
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
  window.addEventListener('scroll', () => {
    if (activeAnchorEl && popoverEl?.classList.contains('visible')) positionPopoverNear(activeAnchorEl);
    if (IS_TELEGRAM_WEB) scheduleSmoothTelegramScrollUpdate();
  }, { capture: true, passive: true });

  if (document.body) {
    const isOwnNode = (n) => n && n.nodeType === 1 && (
      n.hasAttribute('data-dm-tg-badge') ||
      n.hasAttribute('data-dm-vpn-blacklist') ||
      n.hasAttribute('data-dm-bl-mark') ||
      n.id === 'dm-bl-inline-style'
    );
    const obs = new MutationObserver((mutations) => {
      if (isApplyingDecorations) return;
      let hasExternalChange = false;
      for (const m of mutations) {
        if (isOwnNode(m.target)) continue;
        const addedOwn = m.addedNodes.length > 0 && Array.from(m.addedNodes).every(isOwnNode);
        const removedOwn = m.removedNodes.length > 0 && Array.from(m.removedNodes).every(isOwnNode);
        if (addedOwn && m.removedNodes.length === 0) continue;
        if (removedOwn && m.addedNodes.length === 0) continue;
        hasExternalChange = true;
        break;
      }
      if (hasExternalChange) scheduleScan();
    });
    obs.observe(document.body, { childList: true, subtree: true });
  }
  if (IS_TELEGRAM_WEB) setInterval(runTelegramWebDecorators, 2500);
})();
