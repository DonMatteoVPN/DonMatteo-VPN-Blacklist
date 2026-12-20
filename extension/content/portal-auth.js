/**
 * DonMatteo Eco System — VPN Blacklist — Bulletproof Portal Auth Bridge v7.0.0
 * - Case-insensitive path match (works for /DonMatteo-VPN-Blacklist AND /donmatteo-vpn-blacklist)
 * - Injects BOTH token AND cached user profile so portal never gets stuck in guest mode on reboot/offline
 * - Retries handshake on DOMContentLoaded / load / focus so extension auto-auth ALWAYS triggers
 * - Syncs token invalidation (HTTP 401) back to background worker
 */
(function initDonMatteoPortalAuthBridge() {
  'use strict';

  // Works for any deployment path or custom domain of the portal

  const EXT_AUTH_KEY = 'dm_vpn_blacklist_verified_auth_v53';
  const PORTAL_TOKEN_KEY = 'dm_vpn_blacklist_gh_token_v3';
  const PORTAL_USER_CACHE_KEY = 'dm_vpn_blacklist_gh_user_cache_v65';
  const MANUAL_LOGOUT_KEY = 'dm_manual_logout_v53';
  let lastSyncedToken = '';

  function postAuthToMainWorld(token, user) {
    if (!token) return;
    try {
      window.postMessage(
        { source: 'dm-ext-auth-bridge', type: 'EXT_AUTH_READY', token, user: user || null },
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
      if (extAuth.user && extAuth.user.login) {
        try { localStorage.setItem(PORTAL_USER_CACHE_KEY, JSON.stringify(extAuth.user)); } catch (_) {}
      }
      sessionStorage.removeItem(MANUAL_LOGOUT_KEY);
      if (document.documentElement) {
        document.documentElement.dataset.dmExtAuthed = '1';
      }
      postAuthToMainWorld(extAuth.token, extAuth.user || null);
    } catch (_) {}
  }

  function pullExtAuth(forceApply) {
    try {
      chrome.storage.local.get(EXT_AUTH_KEY, (r) => {
        if (!chrome.runtime.lastError && r && r[EXT_AUTH_KEY]?.token) {
          applyExtAuthToPortal(r[EXT_AUTH_KEY], forceApply);
        } else if (!forceApply) {
          syncPortalTokenToExtension();
        }
      });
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

  // 1. Immediate document_start pull + DOMContentLoaded/load safety push (zero race with app.js!)
  pullExtAuth(false);
  window.addEventListener('DOMContentLoaded', () => {
    if (document.documentElement?.dataset?.dmPortalAuthed !== '1') pullExtAuth(false);
  });
  window.addEventListener('load', () => {
    setTimeout(() => {
      if (document.documentElement?.dataset?.dmPortalAuthed !== '1') pullExtAuth(false);
    }, 350);
  });

  // 2. Real-time push if user finishes Device Flow while portal tab is ALREADY open
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      const nextVal = changes[EXT_AUTH_KEY]?.newValue;
      if (nextVal && nextVal.token) {
        applyExtAuthToPortal(nextVal, true);
      }
    });
  } catch (_) {}

  // 3. Handshake when site/app.js asks for extension session (or reports logout / 401)
  window.addEventListener('message', (ev) => {
    if (ev.origin !== window.location.origin || !ev.data || ev.data.source !== 'dm-portal') return;
    if (ev.data.type === 'REQUEST_EXT_AUTH') {
      pullExtAuth(Boolean(ev.data.force));
    } else if (ev.data.type === 'PORTAL_DATA_CHANGED') {
      try { chrome.runtime.sendMessage({ type: 'BL_FORCE_SYNC' }, () => {}); } catch (_) {}
    } else if (ev.data.type === 'PORTAL_EXT_PREFS_SYNC' && ev.data.prefs) {
      try { chrome.runtime.sendMessage({ type: 'BL_SET_PREFS', prefs: ev.data.prefs }, () => {}); } catch (_) {}
    } else if (ev.data.type === 'PORTAL_TOKEN_INVALID') {
      try { chrome.runtime.sendMessage({ type: 'BL_REVALIDATE_AUTH' }, () => {}); } catch (_) {}
    } else if (ev.data.type === 'PORTAL_TG_SESSION' && ev.data.sessionToken) {
      try { chrome.runtime.sendMessage({ type: 'BL_TG_SET_SESSION', sessionToken: ev.data.sessionToken }, () => {}); } catch (_) {}
    } else if (ev.data.type === 'PORTAL_INBOX_STATE') {
      try {
        chrome.runtime.sendMessage({
          type: 'BL_SYNC_INBOX_STATE',
          readKeys: Array.isArray(ev.data.readKeys) ? ev.data.readKeys : [],
          dismissedKeys: Array.isArray(ev.data.dismissedKeys) ? ev.data.dismissedKeys : [],
          markAllRead: Boolean(ev.data.markAllRead),
        }, () => { void chrome.runtime.lastError; });
      } catch (_) {}
    } else if (ev.data.type === 'PORTAL_LOGOUT') {
      try {
        if (document.documentElement) {
          delete document.documentElement.dataset.dmExtAuthed;
          delete document.documentElement.dataset.dmPortalAuthed;
        }
      } catch (_) {}
    } else if (ev.data.type === 'BL_INBOX_READ_SYNC') {
      try {
        chrome.runtime.sendMessage({
          type: 'BL_SYNC_INBOX_STATE',
          readKeys: Array.isArray(ev.data.readKeys) ? ev.data.readKeys : [],
          dismissedKeys: [],
          markAllRead: false,
        }, () => { void chrome.runtime.lastError; });
      } catch (_) {}
    }
  });

  const EXT_TG_AUTH_KEY = 'dm_vpn_blacklist_tg_auth_v6725';
  const PORTAL_TG_JWT_KEY = 'dm_vpn_blacklist_tg_jwt_v55';
  let lastSyncedTgJwt = '';

  function applyExtTgAuthToPortal(tgAuth, forceApply) {
    try {
      if (!tgAuth || !tgAuth.sessionToken) return;
      if (!forceApply && sessionStorage.getItem(MANUAL_LOGOUT_KEY) === '1') return;
      lastSyncedTgJwt = tgAuth.sessionToken;
      localStorage.setItem(PORTAL_TG_JWT_KEY, tgAuth.sessionToken);
      sessionStorage.removeItem(MANUAL_LOGOUT_KEY);
      window.postMessage(
        { source: 'dm-ext-auth-bridge', type: 'EXT_TG_AUTH_READY', sessionToken: tgAuth.sessionToken, user: tgAuth.user || null },
        window.location.origin
      );
    } catch (_) {}
  }

  function pullExtTgAuth(forceApply) {
    try {
      chrome.storage.local.get(EXT_TG_AUTH_KEY, (r) => {
        if (!chrome.runtime.lastError && r && r[EXT_TG_AUTH_KEY]?.sessionToken) {
          applyExtTgAuthToPortal(r[EXT_TG_AUTH_KEY], forceApply);
        }
      });
    } catch (_) {}
  }

  function syncPortalTgSessionToExtension() {
    try {
      let tgJwt = localStorage.getItem(PORTAL_TG_JWT_KEY) || '';
      const combined = `${window.location.hash || ''}&${window.location.search || ''}`;
      const mTok = combined.match(/tg_token=([^&#]+)/);
      if (mTok) {
        tgJwt = decodeURIComponent(mTok[1]);
        try { localStorage.setItem(PORTAL_TG_JWT_KEY, tgJwt); } catch (_) {}
      }
      if (tgJwt && tgJwt !== lastSyncedTgJwt) {
        lastSyncedTgJwt = tgJwt;
        sessionStorage.removeItem(MANUAL_LOGOUT_KEY);
        chrome.runtime.sendMessage({ type: 'BL_TG_SET_SESSION', sessionToken: tgJwt }, () => {});
      } else if (/tg_linked=/.test(combined)) {
        chrome.runtime.sendMessage({ type: 'BL_FORCE_SYNC' }, () => {});
      } else if (!tgJwt) {
        pullExtTgAuth(false);
      }
    } catch (_) {}
  }

  syncPortalTgSessionToExtension();
  window.addEventListener('DOMContentLoaded', () => { setTimeout(syncPortalTgSessionToExtension, 150); });
  window.addEventListener('load', () => { setTimeout(syncPortalTgSessionToExtension, 400); });
  window.addEventListener('hashchange', () => { setTimeout(syncPortalTokenToExtension, 250); setTimeout(syncPortalTgSessionToExtension, 250); });
  window.addEventListener('focus', () => { syncPortalTokenToExtension(); syncPortalTgSessionToExtension(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      syncPortalTokenToExtension();
      syncPortalTgSessionToExtension();
    }
  });

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      const nextTg = changes[EXT_TG_AUTH_KEY]?.newValue;
      if (nextTg && nextTg.sessionToken && nextTg.sessionToken !== lastSyncedTgJwt) {
        applyExtTgAuthToPortal(nextTg, true);
      }
    });
  } catch (_) {}

  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === 'BL_EXT_INBOX_STATE' && msg.inboxState) {
        try {
          window.postMessage(
            { source: 'dm-ext-auth-bridge', type: 'EXT_INBOX_STATE_SYNC', inboxState: msg.inboxState },
            window.location.origin
          );
        } catch (_) {}
      }
    });
  } catch (_) {}

  window.addEventListener('storage', (e) => {
    if (e.key === PORTAL_TOKEN_KEY) syncPortalTokenToExtension();
    if (e.key === PORTAL_TG_JWT_KEY) syncPortalTgSessionToExtension();
  });
})();
