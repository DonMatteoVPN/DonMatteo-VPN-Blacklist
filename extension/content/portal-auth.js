/**
 * DonMatteo Eco System — VPN Blacklist — Zero-Flash Portal Auth Bridge v6.7.11
 * Runs at document_start on the portal to inject verified GitHub session BEFORE
 * the login gate renders, and immediately closes #authGate / #authModal when
 * auth completes in the extension.
 */
(function initDonMatteoPortalAuthBridge() {
  'use strict';

  const EXT_AUTH_KEY = 'dm_vpn_blacklist_verified_auth_v53';
  const PORTAL_TOKEN_KEY = 'dm_vpn_blacklist_gh_token_v3';
  const MANUAL_LOGOUT_KEY = 'dm_manual_logout_v53';
  let lastSyncedToken = '';

  function postTokenToMainWorld(token) {
    if (!token) return;
    try {
      window.postMessage(
        { source: 'dm-ext-auth-bridge', type: 'EXT_AUTH_READY', token },
        window.location.origin
      );
    } catch (_) {}
  }

  function applyExtAuthToPortal(extAuth, forceApply) {
    try {
      if (!extAuth || !extAuth.token) return;
      if (!forceApply && sessionStorage.getItem(MANUAL_LOGOUT_KEY) === '1') return;

      lastSyncedToken = extAuth.token;
      localStorage.setItem(PORTAL_TOKEN_KEY, extAuth.token);
      sessionStorage.removeItem(MANUAL_LOGOUT_KEY);
      if (document.documentElement) {
        document.documentElement.dataset.dmExtAuthed = '1';
      }
      postTokenToMainWorld(extAuth.token);
    } catch (_) {}
  }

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

  // 1. Immediate document_start pull from chrome.storage.local
  try {
    chrome.storage.local.get(EXT_AUTH_KEY, (r) => {
      if (!chrome.runtime.lastError && r && r[EXT_AUTH_KEY]?.token) {
        applyExtAuthToPortal(r[EXT_AUTH_KEY], false);
      } else {
        syncPortalTokenToExtension();
      }
    });

    // 2. Real-time push if user finishes Device Flow while portal tab is ALREADY open
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      const nextVal = changes[EXT_AUTH_KEY]?.newValue;
      if (nextVal && nextVal.token) {
        applyExtAuthToPortal(nextVal, true);
      }
    });
  } catch (_) {}

  // 3. Handshake when site/app.js finishes loading and asks for extension session
  window.addEventListener('message', (ev) => {
    if (ev.origin !== window.location.origin || !ev.data || ev.data.source !== 'dm-portal') return;
    if (ev.data.type === 'REQUEST_EXT_AUTH') {
      try {
        chrome.storage.local.get(EXT_AUTH_KEY, (r) => {
          if (!chrome.runtime.lastError && r && r[EXT_AUTH_KEY]?.token) {
            applyExtAuthToPortal(r[EXT_AUTH_KEY], false);
          }
        });
      } catch (_) {}
    } else if (ev.data.type === 'PORTAL_DATA_CHANGED') {
      try { chrome.runtime.sendMessage({ type: 'BL_FORCE_SYNC' }, () => {}); } catch (_) {}
    } else if (ev.data.type === 'PORTAL_EXT_PREFS_SYNC' && ev.data.prefs) {
      try { chrome.runtime.sendMessage({ type: 'BL_SET_PREFS', prefs: ev.data.prefs }, () => {}); } catch (_) {}
    } else if (ev.data.type === 'PORTAL_LOGOUT') {
      try {
        if (document.documentElement) delete document.documentElement.dataset.dmExtAuthed;
      } catch (_) {}
    }
  });

  window.addEventListener('hashchange', () => setTimeout(syncPortalTokenToExtension, 250));
  window.addEventListener('storage', (e) => {
    if (e.key === PORTAL_TOKEN_KEY) syncPortalTokenToExtension();
  });
})();
