/**
 * DonMatteo Eco System — VPN Blacklist — Hover-Only Real-Time Radar & Device Autofill v7.0.0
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
  const SVG_CLOSE = (sz = 13) => createSvgEl([
    { tag: 'line', attrs: { x1: 18, y1: 6, x2: 6, y2: 18 } },
    { tag: 'line', attrs: { x1: 6, y1: 6, x2: 18, y2: 18 } },
  ], sz);
  const SVG_EYE_OFF = () => createSvgEl([
    { tag: 'path', attrs: { d: 'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94' } },
    { tag: 'path', attrs: { d: 'M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19' } },
    { tag: 'path', attrs: { d: 'M14.12 14.12a3 3 0 1 1-4.24-4.24' } },
    { tag: 'line', attrs: { x1: 1, y1: 1, x2: 23, y2: 23 } },
  ], 12);
  const SVG_EYE = () => createSvgEl([
    { tag: 'path', attrs: { d: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z' } },
    { tag: 'circle', attrs: { cx: 12, cy: 12, r: 3 } },
  ], 12);
  const SVG_BAN_HOST = () => createSvgEl([
    { tag: 'circle', attrs: { cx: 12, cy: 12, r: 9 } },
    { tag: 'line', attrs: { x1: 5.7, y1: 5.7, x2: 18.3, y2: 18.3 } },
  ], 12);
  const SVG_CHEV = (up = false) => createSvgEl([
    { tag: 'polyline', attrs: { points: up ? '18 15 12 9 6 15' : '6 9 12 15 18 9' } },
  ], 11);
  const SVG_THUMB_UP = () => createSvgEl([
    { tag: 'path', attrs: { d: 'M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3H14z' } },
    { tag: 'path', attrs: { d: 'M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3' } },
  ], 11);
  const SVG_THUMB_DOWN = () => createSvgEl([
    { tag: 'path', attrs: { d: 'M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3H10z' } },
    { tag: 'path', attrs: { d: 'M17 2h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17' } },
  ], 11);
  const SVG_CLIP = () => createSvgEl([
    { tag: 'path', attrs: { d: 'M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48' } },
  ], 11);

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
  let unbannedVerifiedOnlySet = new Set();
  let extIdMap = new Map();
  let extUserMap = new Map();
  let extEmailMap = new Map();
  let scanTimer = null;

  const CURRENT_HOST = String(window.location.hostname || '').replace(/^www\./i, '').toLowerCase();
  let disabledHosts = [];
  let currentPrefs = null;
  let popoversPaused = false;
  let suppressedAnchor = null;
  let isPointerDown = false;
  let pausePillEl = null;
  let toastPillEl = null;
  let toastPillTimer = null;

  let hostEl = null;
  let shadow = null;
  let popoverEl = null;
  let hideTimer = null;
  let activeAnchorEl = null;

  function normalizeHost(raw) {
    return String(raw || '').trim().toLowerCase().replace(/^www\./, '');
  }
  function isHostMuted(hostsArr = disabledHosts) {
    if (!CURRENT_HOST || !Array.isArray(hostsArr)) return false;
    return hostsArr.some((h) => normalizeHost(h) === CURRENT_HOST);
  }
  function isRadarActive() {
    return Boolean(pageRadarEnabled && !cachedDb?.platformBanned && !isHostMuted(disabledHosts));
  }
  function hasActiveTextSelection() {
    try {
      const sel = window.getSelection();
      return Boolean(sel && String(sel.toString() || '').trim().length > 0);
    } catch { return false; }
  }
  function unwrapInlineMarks() {
    if (!document.body) return;
    isApplyingDecorations = true;
    try {
      const parents = new Set();
      document.querySelectorAll('mark[data-dm-bl-mark="1"]').forEach((mk) => {
        const p = mk.parentNode;
        if (!p) return;
        const orig = mk.getAttribute('data-dm-orig-text') || mk.textContent || '';
        p.replaceChild(document.createTextNode(orig), mk);
        parents.add(p);
      });
      parents.forEach((p) => { try { p.normalize(); } catch (_) {} });
      document.querySelectorAll('[data-dm-tg-badge="1"]').forEach((el) => el.remove());
      document.querySelectorAll('.dm-tg-row-hit').forEach((el) => {
        el.classList.remove('dm-tg-row-hit', 'dm-tg-row-red', 'dm-tg-row-amber', 'dm-tg-row-purple', 'dm-tg-row-blue', 'dm-tg-row-green');
      });
    } finally {
      isApplyingDecorations = false;
    }
  }

  const SKIP_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION',
    'IFRAME', 'SVG', 'CANVAS', 'HEAD', 'TITLE', 'META', 'LINK', 'MARK',
  ]);

  let systemWhitelistSet = new Set();

  function getHighlightPrefs() {
    const hl = currentPrefs?.highlightLevels && typeof currentPrefs.highlightLevels === 'object'
      ? currentPrefs.highlightLevels
      : {};
    return {
      tier1: hl.tier1 !== false,
      tier2: hl.tier2 !== false,
      tier3: hl.tier3 !== false,
      tier4: hl.tier4 !== false,
      tier5: hl.tier5 !== false,
      minUnverifiedSources: Math.max(1, Math.min(5, Number(currentPrefs?.minUnverifiedSources) || 1)),
    };
  }

  function rebuildIndexes(db) {
    emailMap = new Map();
    userMap = new Map();
    idCaseMap = new Map();
    unbannedIdSet = new Set();
    unbannedVerifiedOnlySet = new Set();
    extIdMap = new Map();
    extUserMap = new Map();
    extEmailMap = new Map();
    systemWhitelistSet = new Set();
    for (const wl of (Array.isArray(db?.systemWhitelist) ? db.systemWhitelist : [])) {
      const cleanW = String(typeof wl === 'object' ? wl?.id : wl || '').replace(/\D/g, '');
      if (/^\d{4,15}$/.test(cleanW)) systemWhitelistSet.add(cleanW);
    }

    const cases = Array.isArray(db?.cases) ? db.cases : [];
    for (const c of cases) {
      if (!c || !c.telegramId) continue;
      const allIds = Array.from(new Set([
        String(c.telegramId),
        ...(Array.isArray(c.telegramIds) ? c.telegramIds.map((x) => String(x || '').replace(/\D/g, '')) : []),
      ].filter((x) => /^\d{5,15}$/.test(x) && !systemWhitelistSet.has(x))));

      if (!allIds.length) continue;
      if (c.status === 'UNBANNED') {
        for (const oneId of allIds) unbannedIdSet.add(oneId);
        if (!c.hadPastBan) continue;
      }
      if (!['BANNED', 'TIER3', 'PENDING', 'APPEALED', 'UNBANNED'].includes(c.status)) continue;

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

    // Include scope:"all" unbans from data/unbans.json (always suppressed)
    // and track scope:"verified_only" separately (suppresses Tier 2 only, keeps Tier 3!)
    for (const rawUid of (Array.isArray(db?.unbannedIds) ? db.unbannedIds : [])) {
      const cleanUid = String(rawUid || '').replace(/\D/g, '');
      if (/^\d{5,15}$/.test(cleanUid)) unbannedIdSet.add(cleanUid);
    }
    for (const rawUid of (Array.isArray(db?.unbannedVerifiedOnlyIds) ? db.unbannedVerifiedOnlyIds : [])) {
      const cleanUid = String(rawUid || '').replace(/\D/g, '');
      if (/^\d{5,15}$/.test(cleanUid) && !unbannedIdSet.has(cleanUid)) unbannedVerifiedOnlySet.add(cleanUid);
    }

    // Index ALL connected external blacklist sources honoring systemWhitelist & split unbans (v7.0.0)
    const addExtEntry = (rawId, entryObj) => {
      const cleanId = String(rawId || '').replace(/\D/g, '');
      if (!/^\d{5,15}$/.test(cleanId)) return;
      if (systemWhitelistSet.has(cleanId)) return;
      if (unbannedIdSet.has(cleanId)) return;
      if (unbannedVerifiedOnlySet.has(cleanId) && String(entryObj?.trustTier || '').toLowerCase() === 'verified') return;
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
        ? { reason: info, trustTier: 'unverified', sourceCount: 1, consensus: false, sources: [{ name: 'Внешняя база' }] }
        : {
            reason: String(info.reason || 'Внешний чёрный список'),
            trustTier: String(info.trustTier || '').toLowerCase() === 'verified' ? 'verified' : 'unverified',
            sourceCount: Math.max(1, Number(info.sourceCount || (Array.isArray(info.sources) ? info.sources.length : 1))),
            consensus: Boolean(info.consensus),
            sources: Array.isArray(info.sources) && info.sources.length ? info.sources : [{ name: 'Внешняя база' }],
          };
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
    const hl = getHighlightPrefs();
    const repCnt = c.reporterCount || (c.reporters || []).length || 1;
    const isBanned = c.status === 'BANNED';
    const isTier3Forum = c.status === 'TIER3';
    const isAppealed = c.status === 'APPEALED';
    const isVoting = c.status === 'PENDING' || isAppealed;
    const isAcquitted = !isBanned && !isTier3Forum && !isVoting && String(c.unbanReasonType || c.lastVerdict?.unbanReasonType || '').toLowerCase() === 'acquitted';
    const isRecidivist = Boolean(c.isRecidivist || Number(c.banCount) > 1);
    const recidivistCount = Math.max(2, Number(c.banCount) || 2);
    const expiresLabel = (isBanned && c.expiresAt) ? formatDateShort(c.expiresAt) : '';
    const t3ExpLabel = (isTier3Forum && c.tier3ExpiresAt) ? formatDateShort(c.tier3ExpiresAt) : '';
    if (isBanned && !hl.tier1) return null;
    if (isTier3Forum && !hl.tier3) return null;
    if (isVoting && !hl.tier4) return null;
    if (!isBanned && !isTier3Forum && !isVoting && !hl.tier5) return null;
    const theme = isBanned ? 'red' : (isTier3Forum ? 'orange' : (isAppealed ? 'purple' : (isVoting ? 'purple' : 'green')));
    const markClass = isBanned
      ? 'dm-bl-hit dm-bl-t1'
      : (isTier3Forum
        ? 'dm-bl-hit dm-bl-t3'
        : (isVoting ? 'dm-bl-hit dm-bl-t4 dm-bl-purple' : (isAcquitted ? 'dm-bl-hit dm-bl-t5 dm-bl-t5-ok' : 'dm-bl-hit dm-bl-t5 dm-bl-past')));
    const badgePrefix = isBanned ? 'ЧС (пруфы):' : (isTier3Forum ? 'Tier 3 (мало пруфов):' : (isAppealed ? 'Апелляция:' : (isVoting ? 'На проверке:' : (isAcquitted ? '✓ Оправдан:' : '📜 Помилован:'))));
    const shortTag = isBanned ? 'ЧС' : (isTier3Forum ? 'TIER 3' : (isAppealed ? 'АПЕЛЛ.' : (isVoting ? 'ПРОВЕРКА' : (isAcquitted ? 'ОПРАВДАН' : 'ПОМИЛОВАН'))));
    const headerTag = isBanned
      ? `Tier 1 · В ЧС${isRecidivist ? ` · Рецидив ×${recidivistCount}` : ''}`
      : (isTier3Forum
        ? 'Tier 3 · Слабые пруфы (форум)'
        : (isAppealed ? 'Tier 4 · Апелляция' : (isVoting ? 'Tier 4 · На проверке' : (isAcquitted ? '✓ Оправдан (апелляция)' : 'Tier 5 · Помилован'))));
    const statusLabel = isBanned
      ? `Подтверждённый ЧС DonMatteo (с пруфами)${expiresLabel ? ` · до ${expiresLabel}` : ''}${isRecidivist ? ` · Рецидив ×${recidivistCount}` : ''}`
      : (isTier3Forum
        ? `Форум Tier 3 (мало пруфов · только в Max)${t3ExpLabel ? ` · до ${t3ExpLabel}` : ''}`
        : (isAppealed ? 'На апелляции' : (c.status === 'PENDING' ? 'На голосовании' : (isAcquitted ? 'Оправдан — невиновность доказана' : 'Помилован (ранее был в ЧС)'))));

    return {
      tier: isBanned ? 'tier1' : (isTier3Forum ? 'tier3' : (isVoting ? 'tier4' : 'tier5')),
      unbanReasonType: !isBanned && !isTier3Forum && !isVoting ? (isAcquitted ? 'acquitted' : 'pardoned') : null,
      isRecidivist,
      banCount: Number(c.banCount) || 0,
      expiresAt: c.expiresAt || null,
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
    if (systemWhitelistSet.has(String(tgId))) return null;
    const hl = getHighlightPrefs();
    const isVerified = String(extEntry?.trustTier || '').toLowerCase() === 'verified';
    const srcCount = Math.max(1, Number(extEntry?.sourceCount || (extEntry?.sources || []).length || 1));
    if (isVerified && !hl.tier2) return null;
    if (!isVerified && (!hl.tier3 || srcCount < hl.minUnverifiedSources)) return null;

    const srcNames = (extEntry.sources || []).map((s) => s.name).join(' + ') || 'Внешняя база';
    const consTag = !isVerified && srcCount >= 2 ? ` · 🔥 В ${srcCount} базах` : '';
    return {
      tier: isVerified ? 'tier2' : 'tier3',
      theme: isVerified ? 'blue' : 'amber',
      markClass: isVerified ? 'dm-bl-hit dm-bl-t2 dm-bl-ext' : 'dm-bl-hit dm-bl-t3 dm-bl-warn',
      badgePrefix: isVerified ? 'Внешн. ЧС (пруфы):' : `⚠ Без пруфов${srcCount >= 2 ? ` ×${srcCount}` : ''}:`,
      shortTag: isVerified ? 'TIER 2' : (srcCount >= 2 ? `×${srcCount} БАЗ` : 'БЕЗ ПРУФОВ'),
      headerTag: isVerified ? 'Tier 2 · Внешний ЧС (пруфы)' : `Tier 3 · Без строгих пруфов${consTag}`,
      statusLabel: isVerified ? 'Проверенная внешняя база (с пруфами)' : `Внешняя база без строгих пруфов${consTag}`,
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
        padding: 1px 7px 1px 6px;
        border-radius: 5px;
        font-family: inherit;
        font-weight: 600;
        cursor: pointer;
        text-decoration: none;
        line-height: 1.38;
        background: rgba(239, 68, 68, 0.13);
        color: #fca5a5 !important;
        border: 1px solid rgba(239, 68, 68, 0.36);
        border-left: 2.5px solid #ef4444;
        transition: background 0.14s ease, border-color 0.14s ease;
        vertical-align: baseline;
      }
      mark.dm-bl-hit[data-dm-prefix]::before, span.dm-bl-hit[data-dm-prefix]::before {
        content: attr(data-dm-prefix);
        font-size: 0.78em;
        font-weight: 800;
        letter-spacing: 0.02em;
        opacity: 0.85;
        padding-right: 4px;
        border-right: 1px solid rgba(255, 255, 255, 0.18);
        line-height: 1.1;
      }
      mark.dm-bl-hit:hover, span.dm-bl-hit:hover {
        background: rgba(239, 68, 68, 0.24);
        border-color: rgba(239, 68, 68, 0.62);
        border-left-color: #f87171;
      }
      mark.dm-bl-hit.dm-bl-warn, span.dm-bl-hit.dm-bl-warn {
        background: rgba(245, 158, 11, 0.13);
        color: #fcd34d !important;
        border-color: rgba(245, 158, 11, 0.36);
        border-left-color: #f59e0b;
      }
      mark.dm-bl-hit.dm-bl-purple, span.dm-bl-hit.dm-bl-purple {
        background: rgba(167, 139, 250, 0.13);
        color: #ddd6fe !important;
        border-color: rgba(167, 139, 250, 0.36);
        border-left-color: #a78bfa;
      }
      mark.dm-bl-hit.dm-bl-ext, span.dm-bl-hit.dm-bl-ext {
        background: rgba(56, 189, 248, 0.13);
        color: #7dd3fc !important;
        border-color: rgba(56, 189, 248, 0.36);
        border-left-color: #38bdf8;
      }
      mark.dm-bl-hit.dm-bl-past, span.dm-bl-hit.dm-bl-past, mark.dm-bl-hit.dm-bl-t5, span.dm-bl-hit.dm-bl-t5 {
        background: rgba(148, 163, 184, 0.14);
        color: #cbd5e1 !important;
        border: 1px solid rgba(148, 163, 184, 0.35);
        border-left: 2.5px solid #94a3b8;
      }
      mark.dm-bl-hit.dm-bl-t5-ok, span.dm-bl-hit.dm-bl-t5-ok {
        background: rgba(16, 185, 129, 0.13);
        color: #6ee7b7 !important;
        border: 1px solid rgba(16, 185, 129, 0.38);
        border-left: 2.5px solid #10b981;
      }
      mark.dm-bl-hit.dm-bl-t1, span.dm-bl-hit.dm-bl-t1 { background: rgba(239, 68, 68, 0.14); color: #fca5a5 !important; border-color: rgba(239, 68, 68, 0.42); border-left-color: #ef4444; }
      mark.dm-bl-hit.dm-bl-t2, span.dm-bl-hit.dm-bl-t2 { background: rgba(56, 189, 248, 0.14); color: #7dd3fc !important; border-color: rgba(56, 189, 248, 0.42); border-left-color: #38bdf8; }
      mark.dm-bl-hit.dm-bl-t3, span.dm-bl-hit.dm-bl-t3 { background: rgba(245, 158, 11, 0.16); color: #fcd34d !important; border-color: rgba(245, 158, 11, 0.46); border-left-color: #f59e0b; }
      mark.dm-bl-hit.dm-bl-t4, span.dm-bl-hit.dm-bl-t4 { background: rgba(167, 139, 250, 0.15); color: #ddd6fe !important; border-color: rgba(167, 139, 250, 0.44); border-left-color: #a78bfa; }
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
        width: 404px;
        max-width: calc(100vw - 24px);
        max-height: calc(100vh - 24px);
        border-radius: 15px;
        background: linear-gradient(180deg, #13161f 0%, #0e1016 100%);
        color: #f4f5f7;
        border: 1px solid rgba(255, 255, 255, 0.11);
        box-shadow: 0 26px 68px rgba(0, 0, 0, 0.8), 0 0 0 1px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.06);
        overflow: hidden;
        opacity: 0;
        transform: translateY(6px) scale(0.985);
        pointer-events: none;
        transition: opacity 0.15s ease, transform 0.15s cubic-bezier(0.22, 1, 0.36, 1);
        display: flex;
        flex-direction: column;
      }
      .dm-pop::before {
        content: '';
        display: block;
        height: 2.5px;
        width: 100%;
        flex-shrink: 0;
        background: linear-gradient(90deg, #ef4444 0%, #f97316 55%, rgba(239, 68, 68, 0.15) 100%);
      }
      .dm-pop.amber::before { background: linear-gradient(90deg, #f59e0b 0%, #fbbf24 55%, rgba(245, 158, 11, 0.15) 100%); }
      .dm-pop.orange::before { background: linear-gradient(90deg, #f97316 0%, #fb923c 55%, rgba(249, 115, 22, 0.15) 100%); }
      .dm-pop.purple::before { background: linear-gradient(90deg, #8b5cf6 0%, #c4b5fd 55%, rgba(167, 139, 250, 0.15) 100%); }
      .dm-pop.blue::before { background: linear-gradient(90deg, #0ea5e9 0%, #7dd3fc 55%, rgba(56, 189, 248, 0.15) 100%); }
      .dm-pop.green::before { background: linear-gradient(90deg, #10b981 0%, #6ee7b7 55%, rgba(16, 185, 129, 0.15) 100%); }
      .dm-pop.visible {
        opacity: 1;
        transform: translateY(0) scale(1);
        pointer-events: auto;
      }

      /* Header Bar with Close Button */
      .dm-pop-head {
        display: flex;
        flex-direction: column;
        gap: 7px;
        padding: 10px 12px 10px 14px;
        background: rgba(10, 12, 17, 0.85);
        border-bottom: 1px solid rgba(255, 255, 255, 0.07);
        flex-shrink: 0;
      }
      .dm-pop-head-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        width: 100%;
        min-width: 0;
      }
      .dm-pop-status-row {
        display: flex;
        align-items: center;
        width: 100%;
        min-width: 0;
      }
      .dm-pop-brand {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 9.8px;
        font-weight: 800;
        letter-spacing: 0.09em;
        color: #8b93a8;
        text-transform: uppercase;
        white-space: nowrap;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .dm-pop-brand svg { flex-shrink: 0; color: #f97316; }
      .dm-pop-status {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        max-width: 100%;
        font-size: 10.8px;
        font-weight: 700;
        line-height: 1.3;
        padding: 3.5px 9px;
        border-radius: 999px;
        background: rgba(239, 68, 68, 0.13);
        color: #fca5a5;
        border: 1px solid rgba(239, 68, 68, 0.36);
        white-space: normal;
        word-break: break-word;
      }
      .dm-sdot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #ef4444;
        box-shadow: 0 0 6px #ef4444;
        flex-shrink: 0;
      }
      .dm-pop.amber .dm-pop-status { background: rgba(245, 158, 11, 0.13); color: #fcd34d; border-color: rgba(245, 158, 11, 0.36); }
      .dm-pop.amber .dm-sdot { background: #f59e0b; box-shadow: 0 0 6px #f59e0b; }
      .dm-pop.orange .dm-pop-status { background: rgba(249, 115, 22, 0.14); color: #fdba74; border-color: rgba(249, 115, 22, 0.38); }
      .dm-pop.orange .dm-sdot { background: #f97316; box-shadow: 0 0 6px #f97316; }
      .dm-pop.purple .dm-pop-status { background: rgba(167, 139, 250, 0.13); color: #ddd6fe; border-color: rgba(167, 139, 250, 0.36); }
      .dm-pop.purple .dm-sdot { background: #a78bfa; box-shadow: 0 0 6px #a78bfa; }
      .dm-pop.blue .dm-pop-status { background: rgba(56, 189, 248, 0.13); color: #7dd3fc; border-color: rgba(56, 189, 248, 0.36); }
      .dm-pop.blue .dm-sdot { background: #38bdf8; box-shadow: 0 0 6px #38bdf8; }
      .dm-pop.green .dm-pop-status { background: rgba(16, 185, 129, 0.13); color: #6ee7b7; border-color: rgba(16, 185, 129, 0.36); }
      .dm-pop.green .dm-sdot { background: #10b981; box-shadow: 0 0 6px #10b981; }

      .dm-pop-x {
        width: 24px;
        height: 24px;
        border-radius: 6px;
        border: 1px solid transparent;
        background: transparent;
        color: #7b8396;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
      }
      .dm-pop-x:hover {
        background: rgba(255, 255, 255, 0.08);
        border-color: rgba(255, 255, 255, 0.12);
        color: #fff;
      }

      .dm-pop-inner {
        padding: 12px 14px 11px;
        display: flex;
        flex-direction: column;
        gap: 9px;
        overflow-y: auto;
        min-height: 0;
      }
      .dm-pop-inner::-webkit-scrollbar,
      .dm-id-grid::-webkit-scrollbar,
      .dm-pop-desc::-webkit-scrollbar { width: 5px; height: 5px; }
      .dm-pop-inner::-webkit-scrollbar-track,
      .dm-id-grid::-webkit-scrollbar-track,
      .dm-pop-desc::-webkit-scrollbar-track { background: transparent; }
      .dm-pop-inner::-webkit-scrollbar-thumb,
      .dm-id-grid::-webkit-scrollbar-thumb,
      .dm-pop-desc::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.14); border-radius: 999px; }

      /* Structured Metadata Card */
      .dm-pop-grid {
        display: flex;
        flex-direction: column;
        gap: 7px;
        padding: 10px 11px;
        border-radius: 10px;
        background: rgba(10, 12, 17, 0.7);
        border: 1px solid rgba(255, 255, 255, 0.075);
        font-size: 12px;
      }
      .dm-pop-kv {
        display: flex;
        justify-content: space-between;
        gap: 10px;
        align-items: center;
      }
      .dm-pop-kv.top { align-items: flex-start; }
      .dm-pop-k { color: #7e879c; font-weight: 500; flex-shrink: 0; font-size: 11px; }
      .dm-pop-v {
        color: #f4f5f7;
        font-weight: 600;
        text-align: right;
        word-break: break-word;
        font-size: 12px;
        display: inline-flex;
        align-items: center;
        justify-content: flex-end;
        flex-wrap: wrap;
        gap: 5px;
        user-select: text;
        min-width: 0;
      }
      .dm-pop-mono {
        font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
        color: #fdba74;
        font-size: 12.5px;
        letter-spacing: -0.01em;
      }
      .dm-id-more-btn {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        padding: 2px 6.5px;
        border-radius: 6px;
        border: 1px solid rgba(249, 115, 22, 0.38);
        background: rgba(249, 115, 22, 0.14);
        color: #fdba74;
        font-family: 'JetBrains Mono', ui-monospace, monospace;
        font-size: 10.2px;
        font-weight: 700;
        cursor: pointer;
        transition: background 0.12s ease, border-color 0.12s ease;
      }
      .dm-id-more-btn:hover { background: rgba(249, 115, 22, 0.25); border-color: rgba(249, 115, 22, 0.65); color: #fff; }
      .dm-id-drawer {
        display: none;
        flex-direction: column;
        gap: 6px;
        padding: 8px;
        margin-top: 2px;
        border-radius: 8px;
        background: rgba(0, 0, 0, 0.34);
        border: 1px solid rgba(255, 255, 255, 0.08);
      }
      .dm-id-drawer.open { display: flex; }
      .dm-id-drawer-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 10px;
        color: #8b93a8;
      }
      .dm-id-copy-all {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 7px;
        border-radius: 5px;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(255, 255, 255, 0.05);
        color: #e2e8f0;
        font-family: inherit;
        font-size: 10px;
        font-weight: 600;
        cursor: pointer;
      }
      .dm-id-copy-all:hover { background: rgba(255, 255, 255, 0.12); color: #fff; }
      .dm-id-grid {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        max-height: 112px;
        overflow-y: auto;
        padding-right: 2px;
      }
      .dm-id-chip {
        padding: 2px 6px;
        border-radius: 5px;
        border: 1px solid rgba(255, 255, 255, 0.08);
        background: rgba(255, 255, 255, 0.035);
        color: #fcd39c;
        font-family: 'JetBrains Mono', ui-monospace, monospace;
        font-size: 10.5px;
        cursor: pointer;
        user-select: text;
        transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
      }
      .dm-id-chip:hover { background: rgba(249, 115, 22, 0.18); border-color: rgba(249, 115, 22, 0.45); color: #fff; }
      .dm-id-chip.copied { background: rgba(16, 185, 129, 0.2); border-color: rgba(16, 185, 129, 0.5); color: #6ee7b7; }
      .dm-user-pill {
        display: inline-flex;
        align-items: center;
        padding: 1.5px 6.5px;
        border-radius: 5px;
        background: rgba(56, 189, 248, 0.1);
        border: 1px solid rgba(56, 189, 248, 0.26);
        color: #7dd3fc;
        text-decoration: none;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        transition: background 0.12s ease, border-color 0.12s ease;
      }
      .dm-user-pill:hover { background: rgba(56, 189, 248, 0.2); border-color: rgba(56, 189, 248, 0.5); color: #e0f2fe; }
      .dm-cat-pill {
        display: inline-flex;
        align-items: center;
        padding: 2px 7.5px;
        border-radius: 6px;
        background: rgba(255, 255, 255, 0.055);
        border: 1px solid rgba(255, 255, 255, 0.1);
        color: #e5e7eb;
        font-size: 11px;
        font-weight: 600;
      }
      .dm-pop-email { color: #ddd6fe; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px; }

      /* Description Panel */
      .dm-pop-desc-box {
        padding: 9px 11px;
        border-radius: 10px;
        background: rgba(8, 10, 14, 0.72);
        border: 1px solid rgba(255, 255, 255, 0.068);
        user-select: text;
      }
      .dm-pop-desc-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 5px;
      }
      .dm-pop-desc-lbl {
        font-size: 9.8px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        color: #7b8396;
      }
      .dm-desc-toggle {
        background: none;
        border: none;
        color: #7dd3fc;
        font-size: 10.2px;
        font-weight: 600;
        font-family: inherit;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 2px;
        padding: 0;
      }
      .dm-desc-toggle:hover { color: #bae6fd; }
      .dm-pop-desc {
        font-size: 12px;
        color: #c5cbd8;
        line-height: 1.48;
        display: -webkit-box;
        -webkit-line-clamp: 4;
        -webkit-box-orient: vertical;
        overflow: hidden;
        white-space: pre-wrap;
        word-break: break-word;
        cursor: text;
        user-select: text;
      }
      .dm-pop-desc.expanded {
        display: block;
        max-height: 160px;
        overflow-y: auto;
        -webkit-line-clamp: unset;
        padding-right: 3px;
      }
      .dm-pop-link { color: #7dd3fc; text-decoration: underline; word-break: break-all; font-weight: 600; cursor: pointer; }
      .dm-pop-link:hover { color: #bae6fd; }
      .dm-pop-verdict {
        margin-top: 8px;
        padding: 6px 8.5px;
        border-radius: 6px;
        border-left: 2.5px solid #10b981;
        background: rgba(16, 185, 129, 0.075);
        font-size: 11.2px;
        line-height: 1.4;
        color: #a7f3d0;
        user-select: text;
      }

      /* Stats Badges Strip */
      .dm-pop-stats {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        flex-wrap: wrap;
      }
      .dm-stat-group {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        flex-wrap: wrap;
      }
      .dm-stat-chip {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2.5px 7px;
        border-radius: 6px;
        background: rgba(255, 255, 255, 0.04);
        border: 1px solid rgba(255, 255, 255, 0.08);
        color: #9ca3b5;
        font-family: 'JetBrains Mono', ui-monospace, monospace;
        font-size: 10.5px;
        font-weight: 600;
      }
      .dm-stat-chip.for { color: #6ee7b7; border-color: rgba(16, 185, 129, 0.25); background: rgba(16, 185, 129, 0.07); }
      .dm-stat-chip.against { color: #fca5a5; border-color: rgba(239, 68, 68, 0.25); background: rgba(239, 68, 68, 0.07); }
      .dm-pop-rep-pill {
        font-family: 'Inter', -apple-system, sans-serif;
        padding: 2.5px 8px;
        border-radius: 6px;
        font-weight: 700;
        font-size: 10.8px;
        background: rgba(232, 108, 28, 0.14);
        color: #fdba74;
        border: 1px solid rgba(232, 108, 28, 0.36);
      }

      /* Enterprise Action Buttons */
      .dm-pop-actions { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
      .dm-pop-tg {
        width: 34px;
        min-width: 34px;
        height: 34px;
        padding: 0;
        flex-shrink: 0;
        border-radius: 8px;
        text-decoration: none;
        color: #fff;
        background: linear-gradient(180deg, #2aabee, #1f8fc5);
        border: 1px solid rgba(255, 255, 255, 0.14);
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition: filter 0.14s ease;
      }
      .dm-pop-tg:hover { filter: brightness(1.1); color: #fff; }
      .dm-pop-btn {
        flex: 1;
        height: 34px;
        padding: 0 10px;
        border-radius: 8px;
        font-size: 11.8px;
        font-weight: 700;
        font-family: inherit;
        text-decoration: none;
        white-space: nowrap;
        color: #fff;
        background: linear-gradient(180deg, #f07624, #d95d11);
        border: 1px solid rgba(255, 255, 255, 0.14);
        box-shadow: 0 4px 12px rgba(232, 108, 28, 0.28);
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        transition: filter 0.14s ease;
      }
      .dm-pop-btn:hover { filter: brightness(1.08); }
      .dm-pop-copy {
        height: 34px;
        padding: 0 9px;
        border-radius: 8px;
        font-size: 11.3px;
        font-weight: 600;
        font-family: inherit;
        text-decoration: none;
        background: rgba(255, 255, 255, 0.05);
        border: 1px solid rgba(255, 255, 255, 0.13);
        color: #e5e7eb;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        white-space: nowrap;
        flex-shrink: 0;
        transition: background 0.14s ease, border-color 0.14s ease;
      }
      .dm-pop-copy:hover { background: rgba(255, 255, 255, 0.1); border-color: rgba(255, 255, 255, 0.22); color: #fff; }

      /* Subtle Utility Strip (Hide for copying / Pause / Mute site) */
      .dm-pop-util {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 7px 12px;
        background: rgba(7, 8, 12, 0.88);
        border-top: 1px solid rgba(255, 255, 255, 0.06);
        flex-shrink: 0;
      }
      .dm-util-btn {
        background: transparent;
        border: none;
        color: #7e879c;
        font-family: inherit;
        font-size: 10.5px;
        font-weight: 600;
        padding: 2px 5px;
        border-radius: 5px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        max-width: 195px;
        transition: background 0.12s ease, color 0.12s ease;
      }
      .dm-util-btn span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .dm-util-btn:hover { background: rgba(255, 255, 255, 0.07); color: #e2e8f0; }
      .dm-util-btn.warn:hover { background: rgba(239, 68, 68, 0.14); color: #fca5a5; }
      .dm-kbd {
        font-family: 'JetBrains Mono', ui-monospace, monospace;
        font-size: 9px;
        padding: 0.5px 4px;
        border-radius: 3.5px;
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.1);
        color: #9ca3b5;
      }

      /* Discreet Floating Pause / Toast Pill */
      .dm-float-pill {
        position: fixed;
        right: 14px;
        bottom: 14px;
        z-index: 2147483647;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 7px 10px 7px 11px;
        border-radius: 999px;
        background: rgba(15, 17, 24, 0.94);
        border: 1px solid rgba(255, 255, 255, 0.14);
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.65);
        color: #e2e8f0;
        font-size: 11.5px;
        font-weight: 600;
        backdrop-filter: blur(8px);
        pointer-events: auto;
      }
      .dm-float-pill svg { color: #f59e0b; flex-shrink: 0; }
      .dm-float-act {
        background: rgba(249, 115, 22, 0.18);
        border: 1px solid rgba(249, 115, 22, 0.45);
        color: #fdba74;
        font-family: inherit;
        font-size: 11px;
        font-weight: 700;
        padding: 2.5px 8px;
        border-radius: 999px;
        cursor: pointer;
      }
      .dm-float-act:hover { background: rgba(249, 115, 22, 0.3); color: #fff; }
      .dm-float-x {
        background: transparent;
        border: none;
        color: #7b8396;
        cursor: pointer;
        padding: 2px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .dm-float-x:hover { color: #fff; }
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

  function hidePopoverNow(suppressCurrent = false) {
    clearTimeout(hideTimer);
    if (suppressCurrent && activeAnchorEl) suppressedAnchor = activeAnchorEl;
    if (popoverEl) popoverEl.classList.remove('visible');
    activeAnchorEl = null;
  }

  function scheduleHidePopover() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (popoverEl) popoverEl.classList.remove('visible');
      activeAnchorEl = null;
    }, 220);
  }

  function showCornerNotice(text, durationMs = 3200) {
    ensurePopoverHost();
    if (toastPillEl) { toastPillEl.remove(); toastPillEl = null; }
    clearTimeout(toastPillTimer);
    const pill = document.createElement('div');
    pill.className = 'dm-float-pill';
    pill.style.bottom = pausePillEl ? '54px' : '14px';
    pill.appendChild(SVG_CHECK());
    const sp = document.createElement('span');
    sp.textContent = text;
    pill.appendChild(sp);
    pill.addEventListener('mousedown', (e) => e.stopPropagation());
    pill.addEventListener('click', (e) => e.stopPropagation());
    shadow.appendChild(pill);
    toastPillEl = pill;
    toastPillTimer = setTimeout(() => {
      if (toastPillEl === pill) { pill.remove(); toastPillEl = null; }
    }, durationMs);
  }

  function hidePausePill() {
    if (pausePillEl) { pausePillEl.remove(); pausePillEl = null; }
  }

  function ensurePausePill() {
    ensurePopoverHost();
    hidePausePill();
    const pill = document.createElement('div');
    pill.className = 'dm-float-pill';
    pill.appendChild(SVG_EYE_OFF());
    const sp = document.createElement('span');
    sp.textContent = 'Окна скрыты (Alt+H)';
    pill.appendChild(sp);
    const resumeBtn = document.createElement('button');
    resumeBtn.type = 'button';
    resumeBtn.className = 'dm-float-act';
    resumeBtn.textContent = 'Вернуть';
    resumeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      setSessionPause(false);
    });
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'dm-float-x';
    closeBtn.title = 'Убрать плашку (вернуть окна: Alt+H)';
    closeBtn.appendChild(SVG_CLOSE(12));
    closeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      hidePausePill();
    });
    pill.appendChild(resumeBtn);
    pill.appendChild(closeBtn);
    pill.addEventListener('mousedown', (e) => e.stopPropagation());
    pill.addEventListener('click', (e) => e.stopPropagation());
    shadow.appendChild(pill);
    pausePillEl = pill;
  }

  function setSessionPause(nextPaused) {
    popoversPaused = Boolean(nextPaused);
    if (popoversPaused) {
      hidePopoverNow(true);
      ensurePausePill();
    } else {
      suppressedAnchor = null;
      hidePausePill();
      showCornerNotice('Всплывающие окна снова включены', 2000);
    }
  }

  function persistDisabledHost(hostToAdd) {
    const clean = normalizeHost(hostToAdd);
    if (!clean) return;
    const prevList = Array.isArray(disabledHosts) ? disabledHosts.map(normalizeHost).filter(Boolean) : [];
    const nextHosts = Array.from(new Set([...prevList, clean])).slice(-100);
    disabledHosts = nextHosts;
    const basePrefs = (currentPrefs && typeof currentPrefs === 'object') ? currentPrefs : { autoInstall: true, desktopEnabled: true, pageRadar: true, events: {} };
    const nextPrefs = { ...basePrefs, disabledHosts: nextHosts };
    currentPrefs = nextPrefs;
    hidePopoverNow(true);
    hidePausePill();
    unwrapInlineMarks();
    showCornerNotice(`Выключено на ${clean} · вернуть можно в расширении`, 4000);
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ type: 'BL_SET_PREFS', prefs: { disabledHosts: nextHosts } }, () => { void chrome.runtime.lastError; });
        return;
      }
    } catch (_) {}
    try { chrome.storage.local.set({ [PREFS_KEY]: nextPrefs }); } catch (_) {}
  }

  function positionPopoverNear(anchorEl) {
    if (!popoverEl || !anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popW = Math.min(372, vw - 24);
    const popH = Math.min(popoverEl.offsetHeight || 260, vh - 24);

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
    if (!isRadarActive() || popoversPaused || isPointerDown || hasActiveTextSelection()) return;
    if (anchorEl === suppressedAnchor) return;

    clearTimeout(hideTimer);
    ensurePopoverHost();
    activeAnchorEl = anchorEl;

    popoverEl.className = `dm-pop ${payload.theme || 'red'}`;
    while (popoverEl.firstChild) popoverEl.removeChild(popoverEl.firstChild);

    // Header Bar with Close button (two-row layout prevents status pill from overlapping brand)
    const head = document.createElement('div');
    head.className = 'dm-pop-head';
    const headTop = document.createElement('div');
    headTop.className = 'dm-pop-head-top';
    const brand = document.createElement('span');
    brand.className = 'dm-pop-brand';
    brand.appendChild(SVG_SHIELD());
    const brandTxt = document.createElement('span');
    brandTxt.textContent = 'DONMATTEO BLACKLIST';
    brand.appendChild(brandTxt);

    const statusRow = document.createElement('div');
    statusRow.className = 'dm-pop-status-row';
    const st = document.createElement('span');
    st.className = 'dm-pop-status';
    const dot = document.createElement('span');
    dot.className = 'dm-sdot';
    const stTxt = document.createElement('span');
    stTxt.textContent = payload.statusLabel;
    st.appendChild(dot);
    st.appendChild(stTxt);
    statusRow.appendChild(st);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'dm-pop-x';
    closeBtn.title = 'Закрыть окно (Esc)';
    closeBtn.setAttribute('aria-label', 'Закрыть окно');
    closeBtn.appendChild(SVG_CLOSE(13));
    closeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      hidePopoverNow(true);
    });

    headTop.appendChild(brand);
    headTop.appendChild(closeBtn);
    head.appendChild(headTop);
    head.appendChild(statusRow);
    popoverEl.appendChild(head);

    const inner = document.createElement('div');
    inner.className = 'dm-pop-inner';

    // Structured Metadata Card (compact IDs with expandable chip drawer!)
    const grid = document.createElement('div');
    grid.className = 'dm-pop-grid';

    const allIds = Array.isArray(payload.telegramIds) && payload.telegramIds.length
      ? Array.from(new Set(payload.telegramIds.map(String).filter(Boolean)))
      : [String(payload.telegramId || '')].filter(Boolean);
    const primaryId = allIds[0] || String(payload.telegramId || '');

    const idRow = document.createElement('div');
    idRow.className = 'dm-pop-kv';
    const idK = document.createElement('span');
    idK.className = 'dm-pop-k';
    idK.textContent = allIds.length > 1 ? `Telegram IDs (${allIds.length})` : 'Telegram ID';
    const idV = document.createElement('span');
    idV.className = 'dm-pop-v';
    const mainIdSpan = document.createElement('span');
    mainIdSpan.className = 'dm-pop-mono';
    mainIdSpan.textContent = primaryId;
    idV.appendChild(mainIdSpan);

    let idDrawer = null;
    if (allIds.length > 1) {
      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'dm-id-more-btn';
      moreBtn.setAttribute('aria-expanded', 'false');
      const setMoreLabel = (open) => {
        while (moreBtn.firstChild) moreBtn.removeChild(moreBtn.firstChild);
        const t = document.createElement('span');
        t.textContent = open ? 'Скрыть' : `+${allIds.length - 1} ID`;
        moreBtn.appendChild(t);
        moreBtn.appendChild(SVG_CHEV(open));
      };
      setMoreLabel(false);

      idDrawer = document.createElement('div');
      idDrawer.className = 'dm-id-drawer';
      const drHead = document.createElement('div');
      drHead.className = 'dm-id-drawer-head';
      const drCnt = document.createElement('span');
      drCnt.textContent = `Все ID (${allIds.length}) — клик копирует`;
      const copyAllBtn = document.createElement('button');
      copyAllBtn.type = 'button';
      copyAllBtn.className = 'dm-id-copy-all';
      copyAllBtn.appendChild(SVG_COPY());
      const caSp = document.createElement('span');
      caSp.textContent = 'Копировать все';
      copyAllBtn.appendChild(caSp);
      copyAllBtn.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        navigator.clipboard?.writeText(allIds.join(', ')).then(() => {
          caSp.textContent = 'Скопировано!';
          setTimeout(() => { caSp.textContent = 'Копировать все'; }, 1400);
        }).catch(() => {});
      });
      drHead.appendChild(drCnt);
      drHead.appendChild(copyAllBtn);
      idDrawer.appendChild(drHead);

      const chipGrid = document.createElement('div');
      chipGrid.className = 'dm-id-grid';
      allIds.forEach((oneId) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'dm-id-chip';
        chip.textContent = oneId;
        chip.title = `Копировать ID ${oneId}`;
        chip.addEventListener('click', (e) => {
          e.preventDefault(); e.stopPropagation();
          navigator.clipboard?.writeText(oneId).then(() => {
            chip.classList.add('copied');
            chip.textContent = `${oneId} ✓`;
            setTimeout(() => { chip.classList.remove('copied'); chip.textContent = oneId; }, 1100);
          }).catch(() => {});
        });
        chipGrid.appendChild(chip);
      });
      idDrawer.appendChild(chipGrid);

      moreBtn.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        const willOpen = !idDrawer.classList.contains('open');
        idDrawer.classList.toggle('open', willOpen);
        moreBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        setMoreLabel(willOpen);
        requestAnimationFrame(() => positionPopoverNear(anchorEl));
      });
      idV.appendChild(moreBtn);
    }

    idRow.appendChild(idK);
    idRow.appendChild(idV);
    grid.appendChild(idRow);
    if (idDrawer) grid.appendChild(idDrawer);

    if (payload.usernames.length) {
      const cleanUsersList = payload.usernames.map((u) => String(u || '').replace(/^@+/, '').trim()).filter(Boolean);
      const uRow = document.createElement('div');
      uRow.className = 'dm-pop-kv top';
      const uK = document.createElement('span');
      uK.className = 'dm-pop-k';
      uK.textContent = cleanUsersList.length > 1 ? `Username (${cleanUsersList.length})` : 'Username';
      const uV = document.createElement('span');
      uV.className = 'dm-pop-v';
      const renderUsers = (showAll) => {
        while (uV.firstChild) uV.removeChild(uV.firstChild);
        const visible = showAll ? cleanUsersList : cleanUsersList.slice(0, 3);
        visible.forEach((cleanU) => {
          const a = document.createElement('a');
          a.className = 'dm-user-pill';
          a.href = `https://t.me/${encodeURIComponent(cleanU)}`;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = `@${cleanU}`;
          a.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openUrlSafely(a.href); });
          uV.appendChild(a);
        });
        if (cleanUsersList.length > 3) {
          const ub = document.createElement('button');
          ub.type = 'button';
          ub.className = 'dm-id-more-btn';
          ub.textContent = showAll ? 'Скрыть' : `+${cleanUsersList.length - 3}`;
          ub.addEventListener('click', (e) => {
            e.preventDefault(); e.stopPropagation();
            renderUsers(!showAll);
            requestAnimationFrame(() => positionPopoverNear(anchorEl));
          });
          uV.appendChild(ub);
        }
      };
      renderUsers(false);
      uRow.appendChild(uK);
      uRow.appendChild(uV);
      grid.appendChild(uRow);
    }

    if (payload.emails.length) {
      const eRow = document.createElement('div');
      eRow.className = 'dm-pop-kv';
      const eK = document.createElement('span'); eK.className = 'dm-pop-k'; eK.textContent = 'Email';
      const eV = document.createElement('span'); eV.className = 'dm-pop-v dm-pop-email';
      eV.textContent = payload.emails.length > 2 ? `${payload.emails.slice(0, 2).join(', ')} +${payload.emails.length - 2}` : payload.emails.join(', ');
      eRow.appendChild(eK); eRow.appendChild(eV); grid.appendChild(eRow);
    }

    const cRow = document.createElement('div');
    cRow.className = 'dm-pop-kv';
    const cK = document.createElement('span'); cK.className = 'dm-pop-k'; cK.textContent = 'Категория / База';
    const cV = document.createElement('span'); cV.className = 'dm-pop-v';
    const cPill = document.createElement('span'); cPill.className = 'dm-cat-pill'; cPill.textContent = payload.categoryLabel || '—';
    cV.appendChild(cPill);
    cRow.appendChild(cK); cRow.appendChild(cV); grid.appendChild(cRow);

    inner.appendChild(grid);

    // Description & Verdict Box
    const descBox = document.createElement('div');
    descBox.className = 'dm-pop-desc-box';
    const descHead = document.createElement('div');
    descHead.className = 'dm-pop-desc-head';
    const descLbl = document.createElement('div');
    descLbl.className = 'dm-pop-desc-lbl';
    descLbl.textContent = 'Описание / причина';
    descHead.appendChild(descLbl);

    const desc = document.createElement('div');
    desc.className = 'dm-pop-desc';
    appendLinkifiedText(desc, payload.description);
    if (String(payload.description || '').length > 155) {
      const dToggle = document.createElement('button');
      dToggle.type = 'button';
      dToggle.className = 'dm-desc-toggle';
      const setDT = (exp) => {
        while (dToggle.firstChild) dToggle.removeChild(dToggle.firstChild);
        const s = document.createElement('span'); s.textContent = exp ? 'Свернуть' : 'Полностью';
        dToggle.appendChild(s); dToggle.appendChild(SVG_CHEV(exp));
      };
      setDT(false);
      dToggle.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        const willExp = !desc.classList.contains('expanded');
        desc.classList.toggle('expanded', willExp);
        setDT(willExp);
        requestAnimationFrame(() => positionPopoverNear(anchorEl));
      });
      descHead.appendChild(dToggle);
    }
    descBox.appendChild(descHead);
    descBox.appendChild(desc);

    if (payload.isRecidivist || payload.expiresAt) {
      const extraMeta = document.createElement('div');
      extraMeta.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;font-size:11px;font-weight:700;';
      if (payload.isRecidivist) {
        const rb = document.createElement('span');
        rb.style.cssText = 'padding:2px 6px;border-radius:5px;background:rgba(239,68,68,0.2);color:#fca5a5;border:1px solid rgba(239,68,68,0.45);';
        rb.textContent = `🔥 Рецидив ×${Math.max(2, Number(payload.banCount) || 2)}`;
        extraMeta.appendChild(rb);
      }
      if (payload.expiresAt && payload.tier === 'tier1') {
        const eb = document.createElement('span');
        eb.style.cssText = 'padding:2px 6px;border-radius:5px;background:rgba(245,158,11,0.18);color:#fcd34d;border:1px solid rgba(245,158,11,0.45);';
        eb.textContent = `⏳ До ${formatDateShort(payload.expiresAt)}`;
        extraMeta.appendChild(eb);
      }
      descBox.appendChild(extraMeta);
    }
    if (payload.verdictNote) {
      const vn = document.createElement('div');
      vn.className = 'dm-pop-verdict';
      appendLinkifiedText(vn, `Решение: ${payload.verdictNote}`);
      descBox.appendChild(vn);
    }
    inner.appendChild(descBox);

    // Stats Pills Strip
    if (payload.reporterCount > 0 || payload.evidenceCount > 0) {
      const stats = document.createElement('div');
      stats.className = 'dm-pop-stats';
      const grp = document.createElement('div');
      grp.className = 'dm-stat-group';

      const mkChip = (iconFn, val, cls = '', tip = '') => {
        const ch = document.createElement('span');
        ch.className = `dm-stat-chip ${cls}`;
        if (tip) ch.title = tip;
        ch.appendChild(iconFn());
        const sp = document.createElement('span');
        sp.textContent = String(val);
        ch.appendChild(sp);
        return ch;
      };
      grp.appendChild(mkChip(SVG_THUMB_UP, payload.votesFor || 0, 'for', 'Голоса ЗА'));
      grp.appendChild(mkChip(SVG_THUMB_DOWN, payload.votesAgainst || 0, 'against', 'Голоса ПРОТИВ'));
      grp.appendChild(mkChip(SVG_CLIP, payload.evidenceCount || 0, '', 'Файлов доказательств'));
      stats.appendChild(grp);

      if (payload.reporterCount > 0) {
        const rep = document.createElement('span');
        rep.className = 'dm-pop-rep-pill';
        rep.textContent = `Жалоб: ${payload.reporterCount}`;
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
    copyBtn.title = allIds.length > 1 ? `Копировать основной ID ${primaryId} (все ID — в списке выше)` : `Копировать ID ${primaryId}`;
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
      navigator.clipboard?.writeText(primaryId).then(() => {
        setCopyLabel(SVG_CHECK, 'Скопировано');
        setTimeout(() => setCopyLabel(SVG_COPY, 'Копировать ID'), 1400);
      }).catch(() => {});
    });

    const cleanUsers = (Array.isArray(payload.usernames) ? payload.usernames : [])
      .map((u) => String(u || '').replace(/^@+/, '').trim())
      .filter((u) => /^[A-Za-z0-9_]{3,64}$/.test(u));
    const cleanTgId = String(primaryId || '').replace(/\D/g, '');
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
    const reportQuickLink = document.createElement('a');
    reportQuickLink.className = 'dm-pop-copy';
    reportQuickLink.href = `${PORTAL_URL}/#/create?mode=report&id=${encodeURIComponent(primaryId)}`;
    reportQuickLink.target = '_blank';
    reportQuickLink.rel = 'noopener noreferrer';
    reportQuickLink.title = 'Пожаловаться или дополнить доказательства';
    reportQuickLink.textContent = '⚠ Жалоба';
    reportQuickLink.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openUrlSafely(reportQuickLink.href);
    });
    actions.appendChild(copyBtn);
    actions.appendChild(reportQuickLink);
    inner.appendChild(actions);
    popoverEl.appendChild(inner);

    // Subtle Utility Strip for dismissing / pausing / muting site
    const util = document.createElement('div');
    util.className = 'dm-pop-util';

    const pauseBtn = document.createElement('button');
    pauseBtn.type = 'button';
    pauseBtn.className = 'dm-util-btn';
    pauseBtn.title = 'Скрыть всплывающие окна на этой странице, чтобы удобно копировать текст (Alt+H)';
    pauseBtn.appendChild(SVG_EYE_OFF());
    const pSp = document.createElement('span');
    pSp.textContent = 'Пауза окон';
    pauseBtn.appendChild(pSp);
    const pKbd = document.createElement('span');
    pKbd.className = 'dm-kbd';
    pKbd.textContent = 'Alt+H';
    pauseBtn.appendChild(pKbd);
    pauseBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      setSessionPause(true);
    });
    util.appendChild(pauseBtn);

    if (CURRENT_HOST) {
      const muteBtn = document.createElement('button');
      muteBtn.type = 'button';
      muteBtn.className = 'dm-util-btn warn';
      muteBtn.title = `Полностью отключить подсветку и окна на сайте ${CURRENT_HOST} (вернуть можно в настройках расширения)`;
      muteBtn.appendChild(SVG_BAN_HOST());
      const mSp = document.createElement('span');
      mSp.textContent = `Выкл. на ${CURRENT_HOST}`;
      muteBtn.appendChild(mSp);
      muteBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        persistDisabledHost(CURRENT_HOST);
      });
      util.appendChild(muteBtn);
    }
    popoverEl.appendChild(util);

    positionPopoverNear(anchorEl);
    requestAnimationFrame(() => {
      positionPopoverNear(anchorEl);
      popoverEl.classList.add('visible');
    });
  }

  function attachHoverHandlers(el, payload) {
    el.addEventListener('mouseenter', (e) => {
      if (e && (e.altKey || e.shiftKey)) return;
      showHoverPopover(el, payload);
    });
    el.addEventListener('mouseleave', () => {
      if (suppressedAnchor === el) suppressedAnchor = null;
      scheduleHidePopover();
    });
    el.addEventListener('click', (e) => {
      // Do NOT hijack click if user is selecting/copying text or holding modifier keys
      if (hasActiveTextSelection() || e.altKey || e.shiftKey || e.ctrlKey || e.metaKey) return;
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
    if (!isRadarActive() || !document.body) return;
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
        mark.setAttribute('data-dm-prefix', String(payload.badgePrefix || '').replace(/:\s*$/, ''));
        mark.setAttribute('data-dm-orig-text', tok);
        mark.textContent = tok;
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
    if (!IS_TELEGRAM_WEB || !isRadarActive()) return;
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
    if (!IS_TELEGRAM_WEB || !isRadarActive()) return;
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
    if (!IS_TELEGRAM_WEB || !isRadarActive() || isApplyingDecorations) return;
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
    if (!IS_TELEGRAM_WEB || !isRadarActive() || tgScrollRaf) return;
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
      hidePopoverNow(false);
      hidePausePill();
      unwrapInlineMarks();
      rebuildIndexes(cachedDb);
      return;
    }
    if (prefs && typeof prefs === 'object') {
      currentPrefs = prefs;
      if (typeof prefs.pageRadar === 'boolean') pageRadarEnabled = prefs.pageRadar;
      if (Array.isArray(prefs.disabledHosts)) disabledHosts = prefs.disabledHosts.map(normalizeHost).filter(Boolean);
    }
    if (db) {
      cachedDb = db;
      rebuildIndexes(db);
    }
    if (!isRadarActive()) {
      hidePopoverNow(false);
      unwrapInlineMarks();
      return;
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
        unwrapInlineMarks();
        hydrate(changes[STORAGE_KEY]?.newValue || cachedDb, changes[PREFS_KEY]?.newValue);
      }
    });
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && (msg.type === 'BL_DB_UPDATED' || msg.type === 'BL_PREFS_UPDATED')) {
        chrome.storage.local.get([STORAGE_KEY, PREFS_KEY], (r) => {
          if (!chrome.runtime.lastError && r) {
            unwrapInlineMarks();
            hydrate(r[STORAGE_KEY], r[PREFS_KEY]);
          }
        });
      }
    });
  } catch (_) {}

  window.addEventListener('hashchange', scheduleScan);
  window.addEventListener('scroll', () => {
    if (activeAnchorEl && popoverEl?.classList.contains('visible')) positionPopoverNear(activeAnchorEl);
    if (IS_TELEGRAM_WEB) scheduleSmoothTelegramScrollUpdate();
  }, { capture: true, passive: true });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && popoverEl?.classList.contains('visible')) {
      hidePopoverNow(true);
    } else if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyH' || String(e.key || '').toLowerCase() === 'h' || String(e.key || '').toLowerCase() === 'р')) {
      e.preventDefault();
      if (!isRadarActive()) return;
      setSessionPause(!popoversPaused);
    }
  }, true);
  window.addEventListener('mousedown', (e) => {
    isPointerDown = true;
    const insideOwn = Boolean(hostEl && (e.target === hostEl || (e.composedPath && e.composedPath().includes(hostEl))));
    if (!insideOwn && popoverEl?.classList.contains('visible')) {
      hidePopoverNow(true);
    }
  }, true);
  window.addEventListener('mouseup', () => { isPointerDown = false; }, true);
  document.addEventListener('selectionchange', () => {
    if (popoverEl?.classList.contains('visible') && hasActiveTextSelection()) {
      hidePopoverNow(true);
    }
  });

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
