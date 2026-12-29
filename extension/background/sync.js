'use strict';

const BL_SYNC = Object.freeze({
  indexUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/data/index.json',
  configUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/data/config.json',
  rolesUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/data/roles.json',
  linksUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/data/links.json',
  unbansUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/data/unbans.json',
  notificationsUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/data/notifications.json',
  usersUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/data/users.json',
  externalUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/feeds/external-sources.json',
  externalTxtUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/feeds/external-merged.txt',
  bedolagaUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/feeds/bedolaga-upstream.json',
  versionUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/extension/version.json',
  manifestUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/extension/manifest.json',
  latestReleaseApiUrl: 'https://api.github.com/repos/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest',
  openIssuesApiUrl: 'https://api.github.com/repos/DonMatteoVPN/DonMatteo-VPN-Blacklist/issues?state=open&per_page=100',
  portalUrl: 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist',
  oauthWorkerUrl: 'https://donmatteo-blacklist-oauth.donmatteogame.workers.dev',
  storageKey: 'dm_vpn_blacklist_db_v3',
  prefsKey: 'dm_vpn_blacklist_prefs_v50',
  authKey: 'dm_vpn_blacklist_verified_auth_v53',
  tgAuthKey: 'dm_vpn_blacklist_tg_auth_v6725',
  tgAuthUrlKey: 'dm_vpn_blacklist_tg_auth_url_v6725',
  portalTgJwtKey: 'dm_vpn_blacklist_tg_jwt_v55',
  deviceFlowKey: 'dm_vpn_blacklist_device_flow_v55',
  snapshotKey: 'dm_vpn_blacklist_seen_v50',
  alertsKey: 'dm_vpn_blacklist_alerts_v50',
  dismissedAlertsKey: 'dm_vpn_blacklist_dismissed_v65',
  readKeysKey: 'dm_ext_read_keys_v6756',
  nativeHost: 'com.donmatteo.vpnblacklist.updater',
  alarmName: 'dm_vpn_blacklist_sync_alarm',
  intervalMinutes: 2,
});

let updateInProgress = false;
let activeSyncPromise = null;
let alertsWindowId = null;
let bgRevalidateInFlight = false;

function extractVersionNumber(rawVer) {
  const m = String(rawVer || '').match(/(\d+(?:\.\d+){1,3})/);
  return m ? m[1] : '';
}

function compareSemver(a, b) {
  const pa = (extractVersionNumber(a) || '0.0.0').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = (extractVersionNumber(b) || '0.0.0').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function sendNative(payload) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendNativeMessage(BL_SYNC.nativeHost, payload, (response) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, notInstalled: true, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(response || { ok: false, error: 'Пустой ответ от службы обновления' });
      });
    } catch (err) {
      resolve({ ok: false, notInstalled: true, error: err?.message || 'NativeMessaging unavailable' });
    }
  });
}

function normalizeDisabledHosts(arr) {
  return Array.from(new Set(
    (Array.isArray(arr) ? arr : [])
      .map((h) => String(h || '').trim().toLowerCase().replace(/^www\./, ''))
      .filter((h) => h && h.length <= 120)
  )).slice(-100);
}

function defaultPrefs() {
  return {
    autoInstall: true,
    desktopEnabled: true,
    pageRadar: true,
    disabledHosts: [],
    highlightLevels: { tier1: true, tier2: true, tier3: true, tier4: true, tier5: true },
    minUnverifiedSources: 1,
    forumAlerts: { forumReply: true, forumMention: true, forumSolution: true, forumModerationReport: true },
    events: { newReport: true, newProof: true, newAppeal: true, banDecided: true, unbanDecided: false, incomingRequest: true, externalSync: true, forumReply: true, forumMention: true, forumSolution: true, forumModerationReport: true },
  };
}

async function getPrefs() {
  const r = await chrome.storage.local.get(BL_SYNC.prefsKey);
  const saved = r[BL_SYNC.prefsKey] || {};
  const base = defaultPrefs();
  return {
    ...base,
    ...saved,
    disabledHosts: normalizeDisabledHosts(saved.disabledHosts),
    highlightLevels: { ...base.highlightLevels, ...(saved.highlightLevels || {}) },
    minUnverifiedSources: Math.max(1, Math.min(5, Number(saved.minUnverifiedSources) || 1)),
    forumAlerts: { ...base.forumAlerts, ...(saved.forumAlerts || {}) },
    events: { ...base.events, ...(saved.events || {}) },
  };
}

function broadcastToTabs(payload) {
  try {
    chrome.tabs.query({}, (tabs) => {
      if (chrome.runtime.lastError || !Array.isArray(tabs)) return;
      for (const t of tabs) {
        if (!t?.id || !/^https?:\/\//i.test(String(t.url || ''))) continue;
        chrome.tabs.sendMessage(t.id, payload, () => { void chrome.runtime.lastError; });
      }
    });
  } catch (_) {}
}

async function getStoredAuth() {
  const r = await chrome.storage.local.get(BL_SYNC.authKey);
  const a = r[BL_SYNC.authKey];
  if (a && a.token && a.user && a.user.login) return a;
  return null;
}

async function verifyAndSaveGitHubToken(rawToken) {
  const token = String(rawToken || '').trim();
  if (!token) return { ok: false, invalidToken: false, error: 'Токен не указан' };
  try {
    const res = await fetch('https://api.github.com/user', {
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
      },
    });
    if (!res.ok) {
      // CRITICAL: Only remove saved session on explicit HTTP 401 (revoked/expired token).
      // Never wipe session on 403 rate-limit, 5xx, proxy or startup network hiccups!
      if (res.status === 401) {
        await chrome.storage.local.remove(BL_SYNC.authKey);
        await refreshBadgeFromStorage();
        return { ok: false, invalidToken: true, error: 'Токен GitHub отозван или истёк (HTTP 401)' };
      }
      return { ok: false, invalidToken: false, error: `Временная ошибка GitHub (HTTP ${res.status})` };
    }
    const u = await res.json();
    if (!u || !u.login) return { ok: false, invalidToken: false, error: 'Не удалось получить логин GitHub' };

    const authRecord = {
      token,
      verifiedAt: Date.now(),
      user: {
        id: u.id,
        login: u.login,
        avatar_url: u.avatar_url || `https://github.com/${encodeURIComponent(u.login)}.png?size=64`,
      },
    };
    await chrome.storage.local.set({ [BL_SYNC.authKey]: authRecord });
    await refreshBadgeFromStorage();
    return { ok: true, invalidToken: false, user: authRecord.user };
  } catch (err) {
    return { ok: false, invalidToken: false, error: err?.message || 'Ошибка сети при проверке GitHub' };
  }
}


let bgDeviceFlowTimer = null;

async function getPendingDeviceFlow() {
  const r = await chrome.storage.local.get(BL_SYNC.deviceFlowKey);
  const flow = r[BL_SYNC.deviceFlowKey] || null;
  if (!flow) return null;
  if (flow.expiresAt && Date.now() > flow.expiresAt) {
    await chrome.storage.local.remove(BL_SYNC.deviceFlowKey);
    return null;
  }
  return flow;
}

async function clearPendingDeviceFlow() {
  clearTimeout(bgDeviceFlowTimer);
  bgDeviceFlowTimer = null;
  await chrome.storage.local.remove(BL_SYNC.deviceFlowKey);
}

async function scheduleBackgroundDevicePoll(delayMs) {
  clearTimeout(bgDeviceFlowTimer);
  bgDeviceFlowTimer = setTimeout(async () => {
    const flow = await getPendingDeviceFlow();
    if (!flow) return;
    const res = await pollGitHubDeviceFlow(flow.clientId, flow.deviceCode);
    if (res && !res.done) {
      const nextMs = ((flow.interval || 5) + (res.slowDown ? 5 : 0)) * 1000 + 400;
      scheduleBackgroundDevicePoll(nextMs);
    }
  }, delayMs);
}

async function linkGithubTokenToActiveTelegram(ghToken, authUrlHint = '') {
  const tgAuth = await getStoredTgAuth();
  if (!tgAuth?.sessionToken) return { ok: false, skipped: true, error: 'Нет активной сессии Telegram' };
  const baseUrl = String(authUrlHint || tgAuth.authServerUrl || await resolveTelegramAuthServerUrl() || '').trim().replace(/\/+$/, '');
  if (!baseUrl) return { ok: false, error: 'URL сервера Telegram Auth не найден' };
  const res = await fetch(`${baseUrl}/auth/link/github`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tgAuth.sessionToken}`,
    },
    body: JSON.stringify({ githubToken: String(ghToken || '').trim() }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || `HTTP ${res.status}` };
  }
  const nextSessionTok = data.sessionToken || tgAuth.sessionToken;
  const nextUser = data.user
    ? { ...tgAuth.user, ...data.user, linkedGithub: data.user.linkedGithub || data.linkedGithub || tgAuth.user.linkedGithub || null }
    : { ...tgAuth.user, linkedGithub: data.linkedGithub || tgAuth.user.linkedGithub || null };
  const rec = await setStoredTgAuth(nextSessionTok, nextUser, baseUrl);
  return { ok: true, linkedGithub: nextUser.linkedGithub, tgAuth: rec };
}

async function startGitHubDeviceFlow(clientId, mode = 'login') {
  const cid = String(clientId || '').trim();
  if (!cid) return { ok: false, error: 'Не задан GitHub Client ID в настройках форума.' };
  await clearPendingDeviceFlow();
  try {
    const res = await fetch('https://github.com/login/device/code', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `client_id=${encodeURIComponent(cid)}&scope=${encodeURIComponent('public_repo read:user')}`,
    });
    const data = await res.json();
    if (!res.ok || !data.device_code) {
      return { ok: false, error: data.error_description || data.error || 'Включите Enable Device Flow в настройках GitHub OAuth App.' };
    }
    const interval = Math.max(5, Number(data.interval || 5));
    const expiresIn = Number(data.expires_in || 900);
    const flow = {
      mode: mode === 'link' ? 'link' : 'login',
      clientId: cid,
      deviceCode: data.device_code,
      userCode: data.user_code,
      verificationUri: data.verification_uri || 'https://github.com/login/device',
      interval,
      expiresAt: Date.now() + expiresIn * 1000,
      createdAt: Date.now(),
    };
    await chrome.storage.local.set({ [BL_SYNC.deviceFlowKey]: flow });
    scheduleBackgroundDevicePoll(interval * 1000 + 500);

    try {
      chrome.notifications.create(`dm_code_${Date.now()}`, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('assets/icons/dm-blacklist-128.png'),
        title: `🔑 Код входа GitHub: ${flow.userCode}`,
        message: 'Введите этот код на странице github.com/login/device для подтверждения.',
        priority: 2,
      });
    } catch (_) {}

    return { ok: true, ...flow };
  } catch (err) {
    return { ok: false, error: err?.message || 'Ошибка подключения к GitHub Device Flow' };
  }
}

async function pollGitHubDeviceFlow(clientId, deviceCode) {
  try {
    const res = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `client_id=${encodeURIComponent(clientId)}&device_code=${encodeURIComponent(deviceCode)}&grant_type=urn:ietf:params:oauth:grant-type:device_code`,
    });
    const data = await res.json();
    if (data.access_token) {
      await clearPendingDeviceFlow();
      const check = await verifyAndSaveGitHubToken(data.access_token);
      if (!check.ok) return { ...check, done: true };
      let linkResult = null;
      try {
        const activeTg = await getStoredTgAuth();
        if (activeTg?.sessionToken) {
          linkResult = await linkGithubTokenToActiveTelegram(data.access_token);
        }
      } catch (_) {}
      const db = await fetchDatabaseAndCheckUpdate();
      try {
        const linkedNow = Boolean(linkResult?.ok);
        chrome.notifications.create(`dm_auth_ok_${Date.now()}`, {
          type: 'basic',
          iconUrl: chrome.runtime.getURL('assets/icons/dm-blacklist-128.png'),
          title: linkedNow ? `✅ Аккаунты объединены: @${check.user.login} ↔ TG` : `✅ Вход выполнен: @${check.user.login}`,
          message: linkedNow
            ? 'Связка GitHub ↔ Telegram сохранена на портале и в расширении.'
            : (db?.roleObj ? `Роль подтверждена: ${db.roleObj.name}` : 'Аккаунт GitHub привязан к расширению и порталу.'),
          priority: 2,
        });
      } catch (_) {}
      return { ok: true, done: true, user: check.user, linked: Boolean(linkResult?.ok), tgAuth: linkResult?.tgAuth || null, db };
    }
    if (data.error === 'authorization_pending' || data.error === 'slow_down') {
      return { ok: true, done: false, slowDown: data.error === 'slow_down' };
    }
    await clearPendingDeviceFlow();
    return { ok: false, done: true, error: data.error_description || data.error || 'Авторизация отменена или истекла' };
  } catch (err) {
    return { ok: false, done: false, error: err?.message || 'Временная ошибка сети' };
  }
}

async function getStoredTgAuth() {
  const r = await chrome.storage.local.get(BL_SYNC.tgAuthKey);
  const tg = r[BL_SYNC.tgAuthKey];
  if (tg && tg.sessionToken && tg.user && tg.user.id) return tg;
  return null;
}

async function setStoredTgAuth(sessionToken, user, authServerUrl) {
  const cleanTok = String(sessionToken || '').trim();
  if (!cleanTok || !user || !user.id) return null;
  const record = {
    sessionToken: cleanTok,
    user,
    authServerUrl: String(authServerUrl || '').trim().replace(/\/+$/, ''),
    verifiedAt: Date.now(),
  };
  await chrome.storage.local.set({ [BL_SYNC.tgAuthKey]: record });
  await refreshBadgeFromStorage();
  return record;
}

async function clearStoredTgAuth() {
  await chrome.storage.local.remove(BL_SYNC.tgAuthKey);
  await refreshBadgeFromStorage();
}

async function resolveTelegramAuthServerUrl() {
  const dbStored = (await chrome.storage.local.get(BL_SYNC.storageKey))[BL_SYNC.storageKey];
  if (dbStored?.telegramAuthUrl) return String(dbStored.telegramAuthUrl).trim().replace(/\/+$/, '');
  try {
    const res = await fetch(`${BL_SYNC.configUrl}?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      const cfg = await res.json();
      if (cfg?.telegramAuthUrl) return String(cfg.telegramAuthUrl).trim().replace(/\/+$/, '');
    }
  } catch (_) {}
  const tgSaved = await getStoredTgAuth();
  if (tgSaved?.authServerUrl) return tgSaved.authServerUrl;
  return '';
}

async function verifyAndSaveTelegramSession(sessionToken, authServerUrl) {
  const tok = String(sessionToken || '').trim();
  if (!tok) return { ok: false, error: 'Токен сессии Telegram не указан' };
  const baseUrl = String(authServerUrl || await resolveTelegramAuthServerUrl() || '').trim().replace(/\/+$/, '');
  if (baseUrl) {
    try {
      const res = await fetch(`${baseUrl}/auth/me`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (res.status === 401) {
        await clearStoredTgAuth();
        return { ok: false, error: 'Сессия Telegram истекла или недействительна' };
      }
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data?.ok && data?.user) {
          const rec = await setStoredTgAuth(tok, data.user, baseUrl);
          return { ok: true, tgAuth: rec, user: data.user };
        }
      }
    } catch (_) {}
  }

  try {
    const parts = tok.split('.');
    if (parts.length === 3) {
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
      const raw = atob(b64 + pad);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
      const payload = JSON.parse(new TextDecoder('utf-8').decode(bytes));
      if (payload && (payload.id || payload.sub || payload.login)) {
        const uid = String(payload.id || payload.sub || payload.login);
        const u = {
          id: uid,
          login: payload.login || `tg:${uid}`,
          username: payload.username || payload.preferred_username || '',
          firstName: payload.firstName || payload.first_name || '',
          lastName: payload.lastName || payload.last_name || '',
          displayName: payload.displayName || payload.name || payload.firstName || payload.username || `TG ${uid}`,
          photoUrl: payload.photoUrl || payload.photo_url || payload.avatar_url || payload.picture || '',
          linkedGithub: payload.linkedGithub || null,
        };
        const rec = await setStoredTgAuth(tok, u, baseUrl);
        return { ok: true, tgAuth: rec, user: u };
      }
    }
  } catch (_) {}
  return { ok: false, error: 'Некорректный токен сессии Telegram' };
}

async function getVerifiedUser() {
  const auth = await getStoredAuth();
  if (auth) {
    if (!bgRevalidateInFlight && Date.now() - (auth.verifiedAt || 0) > 24 * 3600 * 1000) {
      bgRevalidateInFlight = true;
      verifyAndSaveGitHubToken(auth.token)
        .catch(() => {})
        .finally(() => { bgRevalidateInFlight = false; });
    }
    return auth.user;
  }

  const tgAuth = await getStoredTgAuth();
  if (tgAuth?.user?.linkedGithub) {
    const ghLogin = String(tgAuth.user.linkedGithub).replace(/^@+/, '').trim();
    if (ghLogin) {
      return {
        login: ghLogin,
        name: tgAuth.user.displayName || ghLogin,
        avatar_url: tgAuth.user.photoUrl || `https://github.com/${encodeURIComponent(ghLogin)}.png?size=64`,
        viaTelegram: true,
        telegramId: String(tgAuth.user.id),
      };
    }
  }
  return null;
}

function resolveUserRole(rolesJson, login, linksJson = null, extraIdentities = []) {
  if (!rolesJson) return null;
  const candSet = new Set();
  const queue = [];
  const addC = (v) => {
    const clean = String(v || '').replace(/^@+/, '').trim().toLowerCase();
    if (!clean || candSet.has(clean)) return;
    candSet.add(clean);
    queue.push(clean);
  };
  addC(login);
  for (const ex of (Array.isArray(extraIdentities) ? extraIdentities : [])) addC(ex);
  while (queue.length) {
    const cur = queue.shift();
    const m = cur.match(/^(?:tg:)?(\d{5,15})$/);
    if (m) {
      addC(m[1]);
      addC(`tg:${m[1]}`);
      const gh = linksJson?.byTelegram?.[m[1]];
      if (gh) addC(gh);
    } else if (linksJson?.byGithub) {
      for (const [gh, rec] of Object.entries(linksJson.byGithub)) {
        if (gh.toLowerCase() === cur && rec?.telegramId) {
          const tid = String(rec.telegramId).replace(/\D/g, '');
          if (tid) { addC(tid); addC(`tg:${tid}`); }
        }
      }
    }
  }
  if (!candSet.size) return null;

  const defs = Array.isArray(rolesJson.roleDefinitions) ? rolesJson.roleDefinitions : [];
  const defMap = new Map(defs.map((d) => [String(d.id).toLowerCase(), d]));
  const ownerLower = String(rolesJson.owner || 'DonMatteoVPN').toLowerCase();
  if (candSet.has(ownerLower)) {
    return defMap.get('admin') || { id: 'admin', name: 'Главный управляющий', icon: '👑' };
  }
  let bestDef = null;
  for (const [u, rId] of Object.entries(rolesJson.assignments || {})) {
    const uLow = String(u || '').replace(/^@+/, '').trim().toLowerCase();
    const uNorm = /^\d{5,15}$/.test(uLow) ? `tg:${uLow}` : uLow;
    if (candSet.has(uLow) || candSet.has(uNorm)) {
      const def = defMap.get(String(rId).toLowerCase());
      if (!def) continue;
      if (!bestDef || (def.canManageRoles && !bestDef.canManageRoles) || Number(def.voteWeight || 0) > Number(bestDef.voteWeight || 0)) {
        bestDef = def;
      }
    }
  }
  if (bestDef) return bestDef;
  if ((rolesJson.admins || []).some((u) => candSet.has(u.toLowerCase()))) return defMap.get('admin') || null;
  if ((rolesJson.moderators || []).some((u) => candSet.has(u.toLowerCase()))) return defMap.get('moderator') || null;
  if ((rolesJson.trusted || []).some((u) => candSet.has(u.toLowerCase()))) return defMap.get('trusted') || null;
  return null;
}

function getMandatoryEventsForRole(config, roleObj) {
  if (!roleObj || !roleObj.id) return [];
  const list = config?.mandatoryNotifications?.[String(roleObj.id).toLowerCase()];
  return Array.isArray(list) ? list : [];
}

async function updateBadge(hasUpdate, unreadCount, isAuthorized, isPlatformBanned) {
  try {
    const dbBan = typeof isAuthorized === 'boolean' && typeof isPlatformBanned === 'boolean'
      ? isPlatformBanned
      : Boolean((await chrome.storage.local.get(BL_SYNC.storageKey))[BL_SYNC.storageKey]?.platformBanned);
    const authed = typeof isAuthorized === 'boolean' ? isAuthorized : Boolean((await getStoredAuth()) || (await getStoredTgAuth()));
    if (dbBan) {
      await chrome.action.setBadgeText({ text: 'BAN' });
      await chrome.action.setBadgeBackgroundColor({ color: '#dc2626' });
      if (chrome.action.setBadgeTextColor) await chrome.action.setBadgeTextColor({ color: '#ffffff' });
      await chrome.action.setTitle({ title: 'DonMatteo VPN Blacklist — Доступ к аккаунту заблокирован' });
      return;
    }
    if (hasUpdate) {
      await chrome.action.setBadgeText({ text: 'UPD' });
      await chrome.action.setBadgeBackgroundColor({ color: '#ff7a18' });
      if (chrome.action.setBadgeTextColor) await chrome.action.setBadgeTextColor({ color: '#ffffff' });
      await chrome.action.setTitle({
        title: authed
          ? 'DonMatteo VPN Blacklist — Доступно обновление'
          : 'DonMatteo VPN Blacklist — Доступно обновление · Требуется вход',
      });
    } else if (!authed) {
      await chrome.action.setBadgeText({ text: 'AUTH' });
      await chrome.action.setBadgeBackgroundColor({ color: '#f59e0b' });
      if (chrome.action.setBadgeTextColor) await chrome.action.setBadgeTextColor({ color: '#09090b' });
      await chrome.action.setTitle({
        title: 'DonMatteo VPN Blacklist — Не авторизован (нажмите, чтобы войти через Telegram или GitHub)',
      });
    } else if (unreadCount > 0) {
      await chrome.action.setBadgeText({ text: unreadCount > 99 ? '99+' : String(unreadCount) });
      await chrome.action.setBadgeBackgroundColor({ color: '#ef4444' });
      if (chrome.action.setBadgeTextColor) await chrome.action.setBadgeTextColor({ color: '#ffffff' });
      await chrome.action.setTitle({
        title: `DonMatteo VPN Blacklist — Новых уведомлений: ${unreadCount}`,
      });
    } else {
      await chrome.action.setBadgeText({ text: '' });
      await chrome.action.setTitle({ title: 'DonMatteo Eco System — VPN Blacklist' });
    }
  } catch (_) {}
}

async function refreshBadgeFromStorage() {
  try {
    const [r, auth, tgAuth] = await Promise.all([
      chrome.storage.local.get([BL_SYNC.storageKey, BL_SYNC.alertsKey]),
      getStoredAuth(),
      getStoredTgAuth(),
    ]);
    const hasUpdate = Boolean(r[BL_SYNC.storageKey]?.hasUpdate);
    const alerts = Array.isArray(r[BL_SYNC.alertsKey]) ? r[BL_SYNC.alertsKey] : [];
    const unreadCount = alerts.filter((a) => !a.read).length;
    await updateBadge(hasUpdate, unreadCount, Boolean(auth || tgAuth));
  } catch (_) {}
}

async function fetchLatestRemoteVersion(ts, localVersion) {
  let latestVersion = '';
  let downloadUrl = 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip';
  let changelog = [];

  try {
    const verRes = await fetch(`${BL_SYNC.versionUrl}?t=${ts}`, { cache: 'no-store' });
    if (verRes.ok) {
      const verJson = await verRes.json();
      const v = extractVersionNumber(verJson?.version);
      if (v) latestVersion = v;
      if (verJson?.downloadUrl) downloadUrl = verJson.downloadUrl;
      if (Array.isArray(verJson?.changelog)) changelog = verJson.changelog;
    }
  } catch (_) {}

  try {
    const manRes = await fetch(`${BL_SYNC.manifestUrl}?t=${ts}`, { cache: 'no-store' });
    if (manRes.ok) {
      const manJson = await manRes.json();
      const mv = extractVersionNumber(manJson?.version);
      if (mv && compareSemver(mv, latestVersion || localVersion) > 0) latestVersion = mv;
    }
  } catch (_) {}

  try {
    const relRes = await fetch(`${BL_SYNC.latestReleaseApiUrl}?t=${ts}`, {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (relRes.ok) {
      const relJson = await relRes.json();
      const rv = extractVersionNumber(relJson?.tag_name || relJson?.name || '');
      if (rv && compareSemver(rv, latestVersion || localVersion) > 0) latestVersion = rv;
      const asset = Array.isArray(relJson?.assets)
        ? relJson.assets.find((a) => String(a.name || '').toLowerCase().endsWith('.zip'))
        : null;
      if (asset?.browser_download_url) downloadUrl = asset.browser_download_url;
    }
  } catch (_) {}

  const finalVer = latestVersion || localVersion;
  const hasUpdate = Boolean(latestVersion && compareSemver(finalVer, localVersion) > 0);
  return { latestVersion: finalVer, hasUpdate, downloadUrl, changelog };
}

function normalizeExternalData(extJson, bedRaw) {
  const map = {};
  let sources = [];
  if (extJson && extJson.entries && typeof extJson.entries === 'object' && Object.keys(extJson.entries).length > 0) {
    sources = Array.isArray(extJson.sources) ? extJson.sources : [];
    for (const [id, info] of Object.entries(extJson.entries)) {
      const clean = String(id).replace(/\D/g, '');
      if (!/^\d{5,15}$/.test(clean)) continue;
      map[clean] = {
        reason: String(info.reason || 'Внешний чёрный список'),
        trustTier: String(info.trustTier || '').toLowerCase() === 'verified' ? 'verified' : 'unverified',
        sourceCount: Math.max(1, Number(info.sourceCount || (Array.isArray(info.sources) ? info.sources.length : 1))),
        consensus: Boolean(info.consensus),
        verifiedSources: Array.isArray(info.verifiedSources) ? info.verifiedSources : [],
        unverifiedSources: Array.isArray(info.unverifiedSources) ? info.unverifiedSources : [],
        sources: Array.isArray(info.sources) ? info.sources : [{ id: 'external', name: 'Внешняя база', reason: info.reason || '' }],
      };
    }
    return { externalMap: map, externalSources: sources };
  }

  if (bedRaw && typeof bedRaw === 'object') {
    if (Array.isArray(bedRaw.ids)) {
      for (const id of bedRaw.ids) {
        const clean = String(id).replace(/\D/g, '');
        if (clean) map[clean] = { reason: 'Внешний чёрный список', sources: [{ id: 'external', name: 'Внешняя база', reason: 'Внешний чёрный список' }] };
      }
    } else {
      for (const [k, v] of Object.entries(bedRaw)) {
        const clean = String(k).replace(/\D/g, '');
        if (/^\d{5,15}$/.test(clean)) {
          const r = String(v || 'Внешний чёрный список');
          map[clean] = { reason: r, sources: [{ id: 'external', name: 'Внешняя база', reason: r }] };
        }
      }
    }
  }
  return {
    externalMap: map,
    externalSources: [{ id: 'external', name: 'Внешняя база', enabled: true, count: Object.keys(map).length }],
  };
}

async function getDismissedAlertKeys() {
  const r = await chrome.storage.local.get(BL_SYNC.dismissedAlertsKey);
  const arr = Array.isArray(r[BL_SYNC.dismissedAlertsKey]) ? r[BL_SYNC.dismissedAlertsKey] : [];
  return new Set(arr.map(String));
}

async function addDismissedAlertKeys(keys) {
  const cur = await getDismissedAlertKeys();
  for (const k of (Array.isArray(keys) ? keys : [keys])) {
    if (k) cur.add(String(k));
  }
  const trimmed = Array.from(cur).slice(-600);
  await chrome.storage.local.set({ [BL_SYNC.dismissedAlertsKey]: trimmed });
  return new Set(trimmed);
}

function normalizeUnifiedAlertKey(rawKey) {
  const s = String(rawKey || '').trim().toLowerCase();
  if (!s) return '';
  let m = s.match(/^(?:portal_chat|requestchat):(\d+):(.+)$/);
  if (m) return `chat:${m[1]}:${m[2]}`;
  m = s.match(/^(?:portal_req|incomingrequest):(?:role-request|source-request):(\d+)(?::(resubmitted|needs_revision|clarification|open))?/);
  if (m) return `req:${m[1]}:${m[2] || 'open'}`;
  m = s.match(/^(?:portal_appeal|newappeal):(\d+):(.+)$/);
  if (m) return `appeal:${m[1]}:${m[2]}`;
  return s;
}

function formatExtCaseIds(c) {
  const ids = Array.from(new Set([
    String(c?.telegramId || ''),
    ...(Array.isArray(c?.telegramIds) ? c.telegramIds.map(String) : []),
  ].filter((x) => /^\d{5,15}$/.test(x))));
  if (ids.length > 5) return `${ids[0]} +${ids.length - 1} ID`;
  if (ids.length > 1) return `${ids.join(', ')} (${ids.length})`;
  return ids[0] || String(c?.telegramId || '');
}

function formatExtUserTag(c) {
  const users = Array.from(new Set((Array.isArray(c?.usernames) ? c.usernames : []).map((u) => String(u || '').replace(/^@+/, '').trim()).filter(Boolean)));
  if (!users.length) return '';
  return ` (${users.slice(0, 3).map((u) => `@${u}`).join(', ')}${users.length > 3 ? ` +${users.length - 3}` : ''})`;
}

function deduplicateAlertsList(rawAlerts, dismissedSet) {
  const out = [];
  const seenKeys = new Set();
  const normDismissed = new Set(Array.from(dismissedSet || []).map(normalizeUnifiedAlertKey).filter(Boolean));
  for (const a of (Array.isArray(rawAlerts) ? rawAlerts : [])) {
    if (!a || !a.id) continue;
    const key = String(a.eventKey || `${a.kind || ''}|${a.title || ''}|${a.body || ''}`);
    const nk = normalizeUnifiedAlertKey(key);
    if (dismissedSet.has(a.id) || dismissedSet.has(key) || (nk && normDismissed.has(nk))) continue;
    const dedupToken = nk || key;
    if (seenKeys.has(dedupToken)) continue;
    seenKeys.add(dedupToken);
    out.push({ ...a, eventKey: key });
  }
  return out;
}

function getExtAppealStakeholder(login, caseObj, config, externalMap) {
  const low = String(login || '').replace(/^@+/, '').trim().toLowerCase();
  if (!low || !caseObj) return null;
  const parseList = (raw) => (Array.isArray(raw) ? raw : String(raw || '').split(/[\s,;]+/))
    .map((x) => String(x || '').replace(/^@+/, '').trim().toLowerCase()).filter(Boolean);

  const compSet = new Set(parseList([caseObj.author, ...(Array.isArray(caseObj.reporters) ? caseObj.reporters : [])]));
  const isComplaintAuthor = compSet.has(low);

  const caseSources = Array.isArray(caseObj.externalSources) && caseObj.externalSources.length
    ? caseObj.externalSources
    : (externalMap?.[String(caseObj.telegramId)]?.sources || []);
  const srcIds = new Set(caseSources.map((s) => String(typeof s === 'object' ? (s.id || s.name) : s).toLowerCase()));
  const srcNames = new Set(caseSources.map((s) => String(typeof s === 'object' ? (s.name || s.id) : s).toLowerCase()));

  const ownedSources = [];
  for (const cfgSrc of (Array.isArray(config?.externalSources) ? config.externalSources : [])) {
    const cid = String(cfgSrc?.id || '').toLowerCase();
    const cname = String(cfgSrc?.name || '').toLowerCase();
    const hit = (cid && srcIds.has(cid)) || (cname && srcNames.has(cname)) || (cid === 'bedolaga' && caseObj.inBedolagaUpstream);
    if (!hit) continue;
    if (parseList([cfgSrc.author, ...(Array.isArray(cfgSrc.authors) ? cfgSrc.authors : [])]).includes(low)) {
      ownedSources.push(String(cfgSrc.name || cfgSrc.id));
    }
  }

  if (!isComplaintAuthor && !ownedSources.length) return null;
  if (isComplaintAuthor && ownedSources.length) {
    return { type: 'both', badge: 'ЖАЛОБА + БАЗА', prefix: '🚨 [ЖАЛОБА + БАЗА]', sourceNames: ownedSources };
  }
  if (isComplaintAuthor) {
    return { type: 'complaint_author', badge: 'ВАША ЖАЛОБА', prefix: '🚨 [ВАША ЖАЛОБА]', sourceNames: [] };
  }
  return { type: 'source_author', badge: 'ВАША БАЗА', prefix: '🚨 [ВАША БАЗА]', sourceNames: ownedSources };
}

async function processExtensionNotifications(cases, config, rolesJson, prefs, verifiedUser, externalMap = {}, linksJson = null, tgAuth = null, statsObj = null, isPlatformBanned = false) {
  const extraIds = [verifiedUser?.telegramId, tgAuth?.user?.id, tgAuth?.user?.login, tgAuth?.user?.linkedGithub].filter(Boolean);
  const primaryId = verifiedUser?.login || tgAuth?.user?.linkedGithub || tgAuth?.user?.login || (tgAuth?.user?.id ? `tg:${tgAuth.user.id}` : '');
  const roleObj = primaryId ? resolveUserRole(rolesJson, primaryId, linksJson, extraIds) : null;
  const canApproveRoleRequests = Boolean(roleObj && (roleObj.canManageRoles || roleObj.canApproveRoleRequests || roleObj.id === 'admin'));
  const canApproveSourceRequests = Boolean(roleObj && (roleObj.canManageRoles || roleObj.canApproveSourceRequests || roleObj.id === 'admin'));
  const mandatoryEvents = getMandatoryEventsForRole(config, roleObj);
  if (isPlatformBanned) {
    await chrome.storage.local.set({ [BL_SYNC.alertsKey]: [] });
    return { alerts: [], unreadCount: 0, roleObj, mandatoryEvents, canApproveRoleRequests: false, canApproveSourceRequests: false };
  }
  const snapStore = await chrome.storage.local.get([BL_SYNC.snapshotKey, BL_SYNC.alertsKey, BL_SYNC.dismissedAlertsKey, BL_SYNC.readKeysKey]);
  const prevSnap = snapStore[BL_SYNC.snapshotKey] || null;
  const dismissedSet = new Set(Array.isArray(snapStore[BL_SYNC.dismissedAlertsKey]) ? snapStore[BL_SYNC.dismissedAlertsKey].map(String) : []);
  const readSet = new Set(Array.isArray(snapStore[BL_SYNC.readKeysKey]) ? snapStore[BL_SYNC.readKeysKey].map(String) : []);
  const normReadSet = new Set(Array.from(readSet).map(normalizeUnifiedAlertKey).filter(Boolean));
  const normDismissedSet = new Set(Array.from(dismissedSet).map(normalizeUnifiedAlertKey).filter(Boolean));
  let alerts = deduplicateAlertsList(snapStore[BL_SYNC.alertsKey], dismissedSet).map((a) => {
    const nk = normalizeUnifiedAlertKey(a.eventKey || a.id);
    return { ...a, read: Boolean(a.read || readSet.has(a.id) || readSet.has(a.eventKey) || (nk && normReadSet.has(nk))) };
  });

  const nextSnap = {};
  for (const c of cases) {
    nextSnap[String(c.telegramId)] = {
      status: c.status,
      evidenceCount: c.evidenceCount || 0,
      reporterCount: c.reporterCount || (c.reporters || []).length || 1,
      lastProofAt: c.lastProofAt || '',
      updatedAt: c.updatedAt || '',
    };
  }

  if (!prevSnap) {
    await chrome.storage.local.set({ [BL_SYNC.snapshotKey]: nextSnap, [BL_SYNC.alertsKey]: alerts });
    return { alerts, unreadCount: alerts.filter((a) => !a.read).length, roleObj, mandatoryEvents, canApproveRoleRequests, canApproveSourceRequests };
  }

  const triggered = [];
  for (const c of cases) {
    const id = String(c.telegramId);
    const old = prevSnap[id];
    const idLabel = formatExtCaseIds(c);
    const userTag = formatExtUserTag(c);
    const url = `${BL_SYNC.portalUrl}/#/case/${id}`;
    const repCnt = c.reporterCount || (c.reporters || []).length || 1;
    const verdStamp = c.lastVerdict?.at || c.updatedAt || '';

    if (!old) {
      if (c.status === 'PENDING') {
        triggered.push({ eventKey: `newReport:${id}`, kind: 'newReport', icon: '', title: `Новая жалоба: ID ${idLabel}${userTag}`, body: c.summary || 'Откройте для проверки и голосования', url, telegramId: id });
      } else if (c.status === 'APPEALED') {
        const st = getExtAppealStakeholder(verifiedUser?.login, c, config, externalMap);
        triggered.push({
          eventKey: `newAppeal:${id}:${c.activeIssue?.number || c.latestIssueNumber || c.updatedAt || ''}`,
          kind: 'newAppeal',
          alwaysDeliver: Boolean(st),
          specialType: st ? st.type : '',
          specialBadge: st ? st.badge : '',
          icon: '',
          title: st ? `${st.prefix} Апелляция: ID ${idLabel}${userTag}` : `Новая апелляция: ID ${idLabel}${userTag}`,
          body: st
            ? `${st.sourceNames.length ? `База: ${st.sourceNames.join(', ')} · ` : ''}${c.summary || 'Подана апелляция — проверьте контрдоказательства!'}`
            : (c.summary || 'Запрос на пересмотр блокировки'),
          url,
          telegramId: id,
        });
      } else if (c.status === 'BANNED') {
        triggered.push({ eventKey: `banDecided:${id}:${verdStamp}`, kind: 'banDecided', icon: '', title: `Вынесен бан: ID ${idLabel}${userTag}`, body: c.lastVerdict?.note || c.summary || 'Пользователь добавлен в ЧС', url, telegramId: id });
      }
    } else {
      if (old.status !== c.status) {
        if (c.status === 'APPEALED') {
          const st = getExtAppealStakeholder(verifiedUser?.login, c, config, externalMap);
          triggered.push({
            eventKey: `newAppeal:${id}:${c.activeIssue?.number || c.latestIssueNumber || c.updatedAt || ''}`,
            kind: 'newAppeal',
            alwaysDeliver: Boolean(st),
            specialType: st ? st.type : '',
            specialBadge: st ? st.badge : '',
            icon: '',
            title: st ? `${st.prefix} Апелляция: ID ${idLabel}${userTag}` : `Подана апелляция: ID ${idLabel}${userTag}`,
            body: st
              ? `${st.sourceNames.length ? `База: ${st.sourceNames.join(', ')} · ` : ''}${c.summary || 'Подана апелляция — проверьте контрдоказательства!'}`
              : (c.summary || 'Откройте для рассмотрения'),
            url,
            telegramId: id,
          });
        }
        else if (c.status === 'BANNED') triggered.push({ eventKey: `banDecided:${id}:${verdStamp}`, kind: 'banDecided', icon: '', title: `Вынесен бан: ID ${idLabel}${userTag}`, body: c.lastVerdict?.note || c.summary || 'Добавлен в чёрный список', url, telegramId: id });
        else if (c.status === 'TIER3') triggered.push({ eventKey: `tier3:${id}:${verdStamp}`, kind: 'newReport', icon: '', title: `Tier 3 (мало пруфов): ID ${idLabel}${userTag}`, body: c.nextRevoteAt ? 'Перенесён в Tier 3 (Max) до повторного голосования' : (c.lastVerdict?.note || 'Добавлен в Tier 3 (только Max)'), url, telegramId: id });
        else if (c.status === 'PENDING' && old.status === 'TIER3') triggered.push({ eventKey: `revote:${id}:${c.revoteRound || 1}`, kind: 'newReport', icon: '', title: `Повторное голосование: ID ${idLabel}${userTag}`, body: `Раунд ${(Number(c.revoteRound) || 1) + 1} — прежние голоса сохранены`, url, telegramId: id });
        else if (c.status === 'UNBANNED') triggered.push({ eventKey: `unbanDecided:${id}:${verdStamp}`, kind: 'unbanDecided', icon: '', title: `Бан снят: ID ${idLabel}${userTag}`, body: c.lastVerdict?.note || 'Пользователь разбанен', url, telegramId: id });
      }
      if ((c.evidenceCount || 0) > (old.evidenceCount || 0) || repCnt > (old.reporterCount || 1) || (c.lastProofAt && c.lastProofAt !== old.lastProofAt)) {
        triggered.push({ eventKey: `newProof:${id}:${c.evidenceCount || 0}:${repCnt}`, kind: 'newProof', icon: '', title: `Новые пруфы/жалоба: ID ${idLabel}${userTag}`, body: `Заявителей: ${repCnt} · Файлов в папке: ${c.evidenceCount || 0}`, url, telegramId: id });
      }
    }
  }

  if (statsObj?.bedolagaSyncedAt && statsObj?.externalTotal > 0) {
    const extKey = `ext:${statsObj.externalTotal}:${String(statsObj.bedolagaSyncedAt).slice(0, 10)}`;
    nextSnap.__extKey = extKey;
    if (prevSnap.__extKey && prevSnap.__extKey !== extKey) {
      const activeNames = (statsObj.externalSources || []).filter((s) => s.enabled !== false).map((s) => `${s.name} (${s.count})`).join(', ');
      triggered.push({
        eventKey: extKey,
        kind: 'externalSync',
        icon: '',
        title: `Обновлены внешние базы (${statsObj.externalTotal})`,
        body: activeNames || 'Синхронизированы сторонние чёрные списки',
        url: `${BL_SYNC.portalUrl}/#/bedolaga`,
      });
    }
  }

  const prevSeenApps = Array.isArray(prevSnap?.__seenApps) ? prevSnap.__seenApps : [];
  const nextSeenApps = new Set(prevSeenApps);
  const authRec = await getStoredAuth();
  const currentLoginLower = String(verifiedUser?.login || tgAuth?.user?.linkedGithub || tgAuth?.user?.login || authRec?.user?.login || '').toLowerCase();
  const myIdentities = new Set();
  const addMyId = (v) => {
    const clean = String(v || '').replace(/^@+/, '').trim().toLowerCase();
    if (!clean) return;
    myIdentities.add(clean);
    const m = clean.match(/^(?:tg:)?(\d{5,20})$/);
    if (m) { myIdentities.add(m[1]); myIdentities.add(`tg:${m[1]}`); }
  };
  addMyId(verifiedUser?.login);
  addMyId(verifiedUser?.telegramId);
  addMyId(authRec?.user?.login);
  addMyId(tgAuth?.user?.login);
  addMyId(tgAuth?.user?.linkedGithub);
  addMyId(tgAuth?.user?.id);

  if (canApproveRoleRequests || canApproveSourceRequests || myIdentities.size > 0) {
    const ghHeaders = { Accept: 'application/vnd.github+json', ...(authRec?.token ? { Authorization: `Bearer ${authRec.token}` } : {}) };
    const tgBase = String(config?.telegramAuthUrl || tgAuth?.authServerUrl || '').trim().replace(/\/+$/, '');
    const privateBearer = tgAuth?.sessionToken || authRec?.token || '';

    const fetchPrivateRequestsAll = async () => {
      if (!tgBase || !privateBearer) return null;
      try {
        const pr = await fetch(`${tgBase}/api/private-requests?kind=all&state=all`, {
          cache: 'no-store',
          headers: { Authorization: `Bearer ${privateBearer}` },
        });
        if (pr.ok) {
          const d = await pr.json().catch(() => null);
          if (Array.isArray(d?.requests)) return d.requests;
        }
      } catch (_) {}
      return null;
    };

    const fetchLegacyIssuesFallback = async (lbl) => {
      try {
        const res = await fetch(`https://api.github.com/repos/DonMatteoVPN/DonMatteo-VPN-Blacklist/issues?state=all&labels=${lbl}&per_page=50`, { cache: 'no-store', headers: ghHeaders });
        if (res.ok) {
          const d = await res.json().catch(() => null);
          if (Array.isArray(d)) return d;
        }
      } catch (_) {}
      return [];
    };

    const fetchLegacyCommentsFallback = async (issNum) => {
      try {
        const cr = await fetch(`https://api.github.com/repos/DonMatteoVPN/DonMatteo-VPN-Blacklist/issues/${issNum}/comments?per_page=60`, { cache: 'no-store', headers: ghHeaders });
        if (cr.ok) {
          const d = await cr.json().catch(() => null);
          if (Array.isArray(d)) return d;
        }
      } catch (_) {}
      return [];
    };

    const privateList = await fetchPrivateRequestsAll();
    const groups = privateList !== null
      ? [
          ['role-request', privateList.filter((x) => x && x.kind === 'role-request'), true],
          ['source-request', privateList.filter((x) => x && x.kind === 'source-request'), true],
        ]
      : [
          ['role-request', await fetchLegacyIssuesFallback('role-request'), false],
          ['source-request', await fetchLegacyIssuesFallback('source-request'), false],
        ];

    for (const [lbl, issues, isPrivateMode] of groups) {
      const isRoleReq = lbl === 'role-request';
      const isApproverForKind = isRoleReq ? canApproveRoleRequests : canApproveSourceRequests;
      try {
        for (const iss of (Array.isArray(issues) ? issues : [])) {
          if (!iss || iss.pull_request) continue;
          const issLabels = (iss.labels || []).map((l) => String(l?.name || '').toLowerCase());
          if (issLabels.includes('status:deleted')) continue;
          const isArchived = issLabels.includes('status:archived');
          const isResubmitted = issLabels.includes('status:resubmitted');

          let applicantName = String(iss.payload?.applicant || iss.user?.login || 'user').replace(/^@+/, '').trim();
          if (!isPrivateMode) {
            const markerRx = isRoleReq ? /<!--\s*DM_ROLE_REQUEST\s*([\s\S]*?)\s*-->/ : /<!--\s*DM_SOURCE_REQUEST\s*([\s\S]*?)\s*-->/;
            const pm = String(iss.body || '').match(markerRx);
            if (pm) { try { const parsed = JSON.parse(pm[1]); if (parsed?.applicant) applicantName = String(parsed.applicant).replace(/^@+/, '').trim(); } catch {} }
          }
          const appLow = applicantName.toLowerCase();
          const appTg = String(iss.payload?.applicantTelegramId || '').replace(/\D/g, '');
          const isMyApplication = Boolean(myIdentities.has(appLow) || (appTg && (myIdentities.has(appTg) || myIdentities.has(`tg:${appTg}`))));

          if (!isApproverForKind && !isMyApplication) continue;

          const targetRoute = isRoleReq ? '#/rules' : '#/bedolaga';
          const aKey = isResubmitted ? `${lbl}:${iss.number}:resubmitted:${iss.updated_at || ''}` : `${lbl}:${iss.number}`;
          if (!nextSeenApps.has(aKey)) {
            nextSeenApps.add(aKey);
            if (iss.state === 'open' && !isArchived && isApproverForKind) {
              triggered.push({
                eventKey: `incomingRequest:${aKey}`,
                kind: 'incomingRequest',
                alwaysDeliver: true,
                icon: '',
                title: isResubmitted
                  ? (isRoleReq ? `Повторная заявка на роль #${iss.number}` : `Повторная заявка на базу #${iss.number}`)
                  : (isRoleReq ? `Заявка на роль #${iss.number}` : `Заявка на внешний список #${iss.number}`),
                body: `От @${applicantName}: ${iss.title || ''}`,
                url: `${BL_SYNC.portalUrl}/#/roles`,
              });
            }
          }

          let chatList = [];
          if (isPrivateMode && Array.isArray(iss.payload?.chat)) {
            chatList = iss.payload.chat;
          } else if (!isPrivateMode) {
            const comments = await fetchLegacyCommentsFallback(iss.number);
            for (const cm of (Array.isArray(comments) ? comments : [])) {
              const cmMatch = String(cm?.body || '').match(/<!--\s*DM_APP_CHAT\s*([\s\S]*?)\s*-->/);
              if (!cmMatch) continue;
              try {
                const parsed = JSON.parse(cmMatch[1]);
                chatList.push({ id: cm.id, actor: parsed.actor || cm.user?.login || 'user', action: parsed.action || 'message', message: parsed.message || '' });
              } catch {}
            }
          }

          for (const cm of chatList) {
            const cKey = `appchat:${iss.number}:${cm.id}`;
            if (!nextSeenApps.has(cKey)) {
              nextSeenApps.add(cKey);
              const senderRaw = String(cm.actor || '').replace(/^@+/, '').trim().toLowerCase();
              const isSelfMsg = Boolean(senderRaw && (myIdentities.has(senderRaw) || (currentLoginLower && senderRaw === currentLoginLower)));
              if (!isSelfMsg) {
                const actionTitles = {
                  approve: `Заявка #${iss.number} одобрена`,
                  reject: `Заявка #${iss.number} отклонена`,
                  resubmit: `Заявка #${iss.number}: повторная подача`,
                  needs_revision: `Заявка #${iss.number}: нужна доработка`,
                  clarification: `Заявка #${iss.number}: запрос пояснений`,
                  message: `Чат по заявке #${iss.number}`,
                };
                triggered.push({
                  eventKey: `requestChat:${iss.number}:${cm.id}`,
                  kind: 'requestChat',
                  alwaysDeliver: true,
                  icon: '',
                  title: actionTitles[cm.action] || `Сообщение по заявке #${iss.number}`,
                  body: `@${cm.actor || 'user'}: ${String(cm.message || iss.title || '').slice(0, 140)}`,
                  url: `${BL_SYNC.portalUrl}/${isMyApplication && !isApproverForKind ? targetRoute : '#/roles'}`,
                });
              }
            }
          }
        }
      } catch (_) {}
    }
  }
  nextSnap.__seenApps = Array.from(nextSeenApps).slice(-400);

  const existingKeys = new Set(alerts.map((a) => normalizeUnifiedAlertKey(a.eventKey || a.id) || String(a.eventKey || '')));

  // Unified Server Inbox merge (forum replies, @mentions, solutions, moderation reports)
  const tgBaseInbox = String(config?.telegramAuthUrl || tgAuth?.authServerUrl || '').trim().replace(/\/+$/, '');
  const inboxBearer = tgAuth?.sessionToken || authRec?.token || '';
  if (tgBaseInbox && inboxBearer) {
    try {
      const ir = await fetch(`${tgBaseInbox}/api/notifications/inbox`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${inboxBearer}` },
      });
      if (ir.ok) {
        const idata = await ir.json().catch(() => null);
        for (const ev of (Array.isArray(idata?.items) ? idata.items : [])) {
          if (!ev || !ev.key) continue;
          const evKey = String(ev.key);
          const evKind = String(ev.kind || 'forumReply');
          const relRoute = String(ev.route || '/forum').replace(/^#?\/?/, '');
          const fullUrl = /^https?:\/\//i.test(String(ev.route || '')) ? String(ev.route) : `${BL_SYNC.portalUrl}/#/${relRoute}`;
          if (ev.read) readSet.add(evKey);
          triggered.push({
            eventKey: evKey,
            kind: evKind,
            alwaysDeliver: evKind === 'forumModerationReport' || mandatoryEvents.includes(evKind),
            icon: '',
            title: String(ev.title || 'Уведомление форума'),
            body: String(ev.body || ''),
            url: fullUrl,
            at: ev.at ? Date.parse(ev.at) || Date.now() : Date.now(),
          });
        }
      }
    } catch (_) {}
  }

  for (const ev of triggered) {
    const evKey = String(ev.eventKey || `${ev.kind}|${ev.title}`);
    const nk = normalizeUnifiedAlertKey(evKey);
    if (dismissedSet.has(evKey) || (nk && normDismissedSet.has(nk)) || existingKeys.has(nk || evKey)) continue;

    const isMandatory = Boolean(ev.alwaysDeliver || ev.kind === 'requestChat' || mandatoryEvents.includes(ev.kind));
    const isForumEv = ev.kind.startsWith('forum');
    const forumPrefOk = !isForumEv || (prefs.forumAlerts?.[ev.kind] !== false && prefs.events?.[ev.kind] !== false);
    const wants = isMandatory || (prefs.desktopEnabled !== false && forumPrefOk && prefs.events?.[ev.kind] !== false);
    if (!wants) continue;

    const alreadyRead = Boolean(readSet.has(evKey) || (nk && normReadSet.has(nk)));
    existingKeys.add(nk || evKey);
    const alertId = `dm_alert_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const record = {
      id: alertId,
      eventKey: evKey,
      kind: ev.kind,
      icon: ev.icon || '',
      title: ev.title,
      body: String(ev.body || '').slice(0, 160),
      url: ev.url,
      mandatory: isMandatory,
      specialType: ev.specialType || '',
      specialBadge: ev.specialBadge || '',
      at: ev.at || Date.now(),
      read: alreadyRead,
    };
    alerts.unshift(record);

    if (!alreadyRead) try {
      chrome.notifications.create(alertId, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('assets/icons/dm-blacklist-128.png'),
        title: `${ev.title}${isMandatory && !ev.specialBadge ? ' [Обязательно]' : ''}`,
        message: record.body || 'Нажмите, чтобы открыть карточку на форуме',
        priority: (isMandatory || ev.specialBadge) ? 2 : 1,
        requireInteraction: Boolean(ev.specialBadge),
      });
    } catch (_) {}
  }

  alerts = deduplicateAlertsList(alerts, dismissedSet).slice(0, 50);
  await chrome.storage.local.set({ [BL_SYNC.snapshotKey]: nextSnap, [BL_SYNC.alertsKey]: alerts });
  return { alerts, unreadCount: alerts.filter((a) => !a.read).length, roleObj, mandatoryEvents, canApproveRoleRequests, canApproveSourceRequests };
}

async function runSelfUpdate(explicitUrl) {
  if (updateInProgress) return { ok: false, error: 'Обновление уже выполняется...' };
  updateInProgress = true;
  try {
    const stored = (await chrome.storage.local.get(BL_SYNC.storageKey))[BL_SYNC.storageKey] || {};
    const url = explicitUrl || stored.updateDownloadUrl || 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip';
    const res = await sendNative({ action: 'update', url });
    if (res && res.ok) {
      await updateBadge(false, 0);
      setTimeout(() => { try { chrome.runtime.reload(); } catch (_) {} }, 450);
      return { ok: true, version: res.version || stored.latestVersion || '' };
    }
    return res || { ok: false, error: 'Ошибка службы обновления' };
  } finally {
    updateInProgress = false;
  }
}


function mergeLiveIssuesIntoExtCases(baseCases, liveIssues) {
  const byId = new Map((Array.isArray(baseCases) ? baseCases : []).map((c) => [String(c.telegramId), { ...c }]));
  for (const iss of (Array.isArray(liveIssues) ? liveIssues : [])) {
    if (!iss || iss.pull_request) continue;
    const labels = (iss.labels || []).map((l) => String(l.name || '').toLowerCase());
    if (labels.includes('status:deleted')) continue;
    if (!labels.includes('report') && !labels.includes('appeal')) continue;

    const body = String(iss.body || '');
    let tgId = ''; let telegramIds = []; let usernames = []; let emails = []; let category = labels.includes('appeal') ? 'appeals' : 'other'; let reason = '';
    const mData = body.match(/<!--\s*DM_BLACKLIST_DATA\s*([\s\S]*?)\s*-->/);
    if (mData) {
      try {
        const p = JSON.parse(mData[1]);
        const rawIds = [p.telegramId, ...(Array.isArray(p.telegramIds) ? p.telegramIds : [])];
        telegramIds = Array.from(new Set(rawIds.map((x) => String(x || '').trim()).filter((x) => /^\d{5,15}$/.test(x))));
        const rawUsers = [p.username, ...(Array.isArray(p.usernames) ? p.usernames : [])];
        usernames = Array.from(new Set(rawUsers.map((u) => String(u || '').replace(/^@+/, '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 64)).filter((u) => u.length >= 3)));
        emails = Array.isArray(p.emails) ? p.emails.map((e) => String(e).trim().toLowerCase()).filter((e) => e.includes('@')) : [];
        const explicitKey = String(p.caseKey || p.telegramId || '').trim();
        tgId = telegramIds[0] || (/^(?:email|tg)-[a-z0-9._-]{2,64}$/i.test(explicitKey) ? explicitKey.toLowerCase() : (emails[0] ? `email-${emails[0].split('@')[0].replace(/[^a-z0-9_-]/g, '').slice(0, 18) || 'user'}` : (usernames[0] ? `tg-${usernames[0].toLowerCase()}` : '')));
        if (p.category) category = String(p.category);
        reason = String(p.reason || '').trim();
      } catch {}
    }
    if (!tgId) {
      const sanitizedBody = body.replace(/^Telegram\s*\([^\n]*tg:[0-9]{4,15}[^\n]*$/gim, '').replace(/https?:\/\/\S+/gi, ' ');
      const mId = (iss.title || '').match(/\b([0-9]{5,15})\b/) || sanitizedBody.match(/(?:Telegram\s*ID|TG\s*ID)\s*[:\n]+\s*`?([0-9]{5,15})`?/i);
      tgId = mId ? mId[1] : '';
      if (mId && !telegramIds.length) telegramIds = [mId[1]];
    }
    if (!tgId) continue;

    const isAppeal = labels.includes('appeal') || /^\[APPEAL\]/i.test(iss.title || '');
    const reporter = iss.user?.login || 'DonMatteoVPN';
    const cur = byId.get(tgId);
    if (!cur) {
      byId.set(tgId, {
        telegramId: tgId,
        telegramIds,
        usernames,
        emails,
        status: isAppeal ? 'APPEALED' : 'PENDING',
        category,
        author: reporter,
        reporters: [reporter],
        reporterCount: 1,
        summary: reason || (iss.title || '').replace(/^\[(REPORT|APPEAL)\]\s*/i, '').slice(0, 260),
        evidenceCount: (body.match(/https?:\/\/[^\s)>\"']+/g) || []).length,
        votes: { scoreFor: 0, scoreAgainst: 0, voterCount: 0 },
        createdAt: iss.created_at,
        updatedAt: iss.updated_at || iss.created_at,
      });
    } else if (!isAppeal && !((cur.reporters || []).some((r) => r.toLowerCase() === reporter.toLowerCase()))) {
      cur.reporters = Array.from(new Set([...(cur.reporters || [cur.author].filter(Boolean)), reporter]));
      cur.reporterCount = cur.reporters.length;
    }
  }
  return Array.from(byId.values()).sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0));
}


async function fetchRepoJsonFresh(repoRelPath, rawUrl, ts, ghToken) {
  if (ghToken) {
    try {
      const apiRes = await fetch(
        `https://api.github.com/repos/DonMatteoVPN/DonMatteo-VPN-Blacklist/contents/${repoRelPath}?ref=main&_=${ts}`,
        {
          cache: 'no-store',
          headers: {
            Accept: 'application/vnd.github.raw+json',
            Authorization: `Bearer ${ghToken}`,
          },
        }
      );
      if (apiRes.ok) return await apiRes.json();
    } catch (_) {}
  }
  try {
    const rawRes = await fetch(`${rawUrl}?t=${ts}`, { cache: 'no-store' });
    if (rawRes.ok) return await rawRes.json();
  } catch (_) {}
  return null;
}

async function fetchDatabaseAndCheckUpdate() {
  if (activeSyncPromise) return activeSyncPromise;
  activeSyncPromise = fetchDatabaseAndCheckUpdateInner().finally(() => { activeSyncPromise = null; });
  return activeSyncPromise;
}

async function fetchDatabaseAndCheckUpdateInner() {
  const ts = Date.now();
  const localVersion = chrome.runtime.getManifest().version;

  try {
    const authRec = await getStoredAuth();
    const ghHeaders = { Accept: 'application/vnd.github+json', ...(authRec?.token ? { Authorization: `Bearer ${authRec.token}` } : {}) };

    const ghTok = authRec?.token || '';
    const [indexData, liveIssRes, configData, rolesData, linksData, unbansData, notifStoreData, usersData, extRes, bedRes, verInfo, pingRes, prefs, verifiedUser, tgAuth] = await Promise.all([
      fetchRepoJsonFresh('data/index.json', BL_SYNC.indexUrl, ts, ghTok),
      fetch(BL_SYNC.openIssuesApiUrl, { cache: 'no-store', headers: ghHeaders }).catch(() => ({ ok: false })),
      fetchRepoJsonFresh('data/config.json', BL_SYNC.configUrl, ts, ghTok),
      fetchRepoJsonFresh('data/roles.json', BL_SYNC.rolesUrl, ts, ghTok),
      fetchRepoJsonFresh('data/links.json', BL_SYNC.linksUrl, ts, ghTok),
      fetchRepoJsonFresh('data/unbans.json', BL_SYNC.unbansUrl, ts, ghTok),
      fetchRepoJsonFresh('data/notifications.json', BL_SYNC.notificationsUrl, ts, ghTok),
      fetchRepoJsonFresh('data/users.json', BL_SYNC.usersUrl, ts, ghTok),
      fetchRepoJsonFresh('feeds/external-sources.json', BL_SYNC.externalUrl, ts, ghTok),
      fetchRepoJsonFresh('feeds/bedolaga-upstream.json', BL_SYNC.bedolagaUrl, ts, ghTok),
      fetchLatestRemoteVersion(ts, localVersion),
      sendNative({ action: 'ping' }),
      getPrefs(),
      getVerifiedUser(),
      getStoredTgAuth(),
    ]);

    const index = indexData || { stats: {}, cases: [] };
    const liveIssues = liveIssRes.ok ? await liveIssRes.json().catch(() => []) : [];
    const config = configData || {};
    const rolesJson = rolesData || {};
    const linksJson = linksData || { byGithub: {}, byTelegram: {} };
    const notifSubs = notifStoreData?.subscribers || {};
    const tgAuthId = String(tgAuth?.user?.id || verifiedUser?.telegramId || '').replace(/\D/g, '');
    const idCandidates = new Set();
    const addIdCand = (raw) => {
      const c = String(raw || '').replace(/^@+/, '').trim().toLowerCase();
      if (!c) return;
      idCandidates.add(c);
      const m = c.match(/^(?:tg:)?(\d{5,15})$/);
      if (m) { idCandidates.add(m[1]); idCandidates.add(`tg:${m[1]}`); }
    };
    addIdCand(verifiedUser?.login);
    addIdCand(tgAuth?.user?.linkedGithub);
    addIdCand(tgAuth?.user?.login);
    if (tgAuthId) {
      addIdCand(tgAuthId);
      addIdCand(`tg:${tgAuthId}`);
      if (linksJson?.byTelegram?.[tgAuthId]) addIdCand(linksJson.byTelegram[tgAuthId]);
    }
    for (const [gh, rec] of Object.entries(linksJson?.byGithub || {})) {
      if (idCandidates.has(gh.toLowerCase()) && rec?.telegramId) {
        addIdCand(rec.telegramId);
      }
    }
    const userSubEntry = Object.entries(notifSubs).find(([k, v]) => {
      const kl = String(k || '').replace(/^@+/, '').trim().toLowerCase();
      if (idCandidates.has(kl)) return true;
      if (tgAuthId && String(v?.chatId || '').trim() === tgAuthId) return true;
      return false;
    })?.[1] || null;
    const isLinkedAccount = Boolean(
      (tgAuthId && linksJson?.byTelegram?.[tgAuthId]) ||
      Object.keys(linksJson?.byGithub || {}).some((k) => idCandidates.has(k.toLowerCase()))
    );
    const hasActiveSub = Boolean(userSubEntry && userSubEntry.enabled !== false && /^-?\d{5,20}$/.test(String(userSubEntry.chatId || '')));
    const explicitlyDisabled = Boolean(userSubEntry && userSubEntry.enabled === false);
    const telegramConfigured = !explicitlyDisabled && (hasActiveSub || isLinkedAccount || Boolean(tgAuthId));
    const whitelistSet = new Set();
    for (const wl of (Array.isArray(config?.systemWhitelist) ? config.systemWhitelist : [])) {
      const cleanW = String(typeof wl === 'object' ? wl?.id : wl || '').replace(/\D/g, '');
      if (/^\d{4,15}$/.test(cleanW)) whitelistSet.add(cleanW);
    }
    const unbannedAllSet = new Set(whitelistSet);
    const unbannedVerifiedOnlySet = new Set();
    for (const [rawId, rec] of Object.entries(unbansData?.entries || {})) {
      const clean = String(rawId || '').replace(/\D/g, '');
      if (!/^\d{5,15}$/.test(clean)) continue;
      if (String(rec?.scope || '').toLowerCase() === 'verified_only') {
        unbannedVerifiedOnlySet.add(clean);
      } else {
        unbannedAllSet.add(clean);
      }
    }
    for (const id of unbannedAllSet) unbannedVerifiedOnlySet.delete(id);
    const unbannedIds = Array.from(unbannedAllSet);
    const unbannedVerifiedOnlyIds = Array.from(unbannedVerifiedOnlySet);
    let extJson = extRes || null;
    const bedRaw = bedRes || {};
    if (!extJson || !extJson.entries || !Object.keys(extJson.entries).length) {
      try {
        const txtRes = await fetch(`${BL_SYNC.externalTxtUrl}?t=${ts}`, { cache: 'no-store' });
        if (txtRes.ok) {
          const parsedEntries = {};
          for (const line of (await txtRes.text()).split(/\r?\n/)) {
            const tr = line.trim();
            if (!tr || tr.startsWith('#')) continue;
            const m = tr.match(/^(\d{5,15})(?:\s*#\s*(.*))?$/);
            if (!m) continue;
            const id = m[1];
            const rest = String(m[2] || '').trim();
            const sm = rest.match(/^\[([^\]]+)\]\s*(.*)$/);
            const srcName = sm ? sm[1].trim() : 'Внешняя база';
            const reason = (sm ? sm[2] : rest).trim() || `Бан из ${srcName}`;
            parsedEntries[id] = { reason, sources: [{ id: 'external', name: srcName, reason }] };
          }
          if (Object.keys(parsedEntries).length) {
            extJson = { totalUnique: Object.keys(parsedEntries).length, sources: [{ id: 'external', name: 'Внешние базы', enabled: true, count: Object.keys(parsedEntries).length }], entries: parsedEntries };
          }
        }
      } catch (_) {}
    }

    const { externalMap, externalSources } = normalizeExternalData(extJson, bedRaw);
    const bedolagaMap = {};
    for (const [id, info] of Object.entries(externalMap)) bedolagaMap[id] = info.reason;

    const nativeUpdaterReady = Boolean(pingRes && pingRes.ok && pingRes.ready);
    const cases = mergeLiveIssuesIntoExtCases(Array.isArray(index.cases) ? index.cases : [], liveIssues);

    // Exact deduplicated active bans & unbanned counts honoring split unban scopes & system whitelist
    const dmActiveSet = new Set();
    const allUnbannedSet = new Set(unbannedAllSet);
    for (const c of cases) {
      const cIds = [String(c.telegramId), ...(Array.isArray(c.telegramIds) ? c.telegramIds.map(String) : [])].filter((x) => /^\d{5,15}$/.test(x) && !whitelistSet.has(x));
      if (c.status === 'BANNED' || (c.status === 'APPEALED' && c.appealFromStatus !== 'TIER3')) {
        for (const id of cIds) { dmActiveSet.add(id); allUnbannedSet.delete(id); }
      } else if (c.status === 'TIER3' || (c.status === 'APPEALED' && c.appealFromStatus === 'TIER3')) {
        for (const id of cIds) { totalActiveSet.add(id); allUnbannedSet.delete(id); }
      } else if (c.status === 'UNBANNED') {
        for (const id of cIds) allUnbannedSet.add(id);
      }
    }
    let activeExternalCount = 0;
    const totalActiveSet = new Set(dmActiveSet);
    for (const [extId, info] of Object.entries(externalMap)) {
      if (whitelistSet.has(extId) || allUnbannedSet.has(extId)) continue;
      if (unbannedVerifiedOnlySet.has(extId) && String(info?.trustTier || '').toLowerCase() === 'verified') continue;
      activeExternalCount += 1;
      totalActiveSet.add(extId);
    }

    index.stats = {
      ...(index.stats || {}),
      totalCases: cases.length,
      banned: cases.filter((c) => c.status === 'BANNED').length,
      tier3: cases.filter((c) => c.status === 'TIER3').length,
      pending: cases.filter((c) => c.status === 'PENDING').length,
      appealed: cases.filter((c) => c.status === 'APPEALED').length,
      unbanned: cases.filter((c) => c.status === 'UNBANNED').length,
      rejected: cases.filter((c) => c.status === 'REJECTED').length,
      totalActiveBanned: totalActiveSet.size,
      totalUnbanned: allUnbannedSet.size,
      activeExternalCount,
      rawExternalCount: Object.keys(externalMap).length,
    };
    let platformBanned = false;
    let banReason = '';
    const bansMap = usersData?.bans || {};
    for (const [bk, rec] of Object.entries(bansMap)) {
      if (!rec || rec.active === false) continue;
      const kl = String(bk || '').replace(/^@+/, '').trim().toLowerCase();
      const recGh = String(rec.githubLogin || '').replace(/^@+/, '').trim().toLowerCase();
      const recTid = String(rec.telegramId || '').replace(/\D/g, '');
      if (idCandidates.has(kl) || (recGh && idCandidates.has(recGh)) || (recTid && (idCandidates.has(recTid) || idCandidates.has(`tg:${recTid}`)))) {
        platformBanned = true;
        banReason = String(rec.reason || 'Доступ к платформе ограничен администрацией');
        break;
      }
    }

    const notifState = await processExtensionNotifications(cases, config, rolesJson, prefs, verifiedUser, externalMap, linksJson, tgAuth, index.stats, platformBanned);

    await updateBadge(verInfo.hasUpdate, notifState.unreadCount, Boolean(verifiedUser || tgAuth), platformBanned);

    const db = {
      syncedAt: ts, status: 'ok', localVersion, latestVersion: verInfo.latestVersion,
      hasUpdate: verInfo.hasUpdate, nativeUpdaterReady,
      updateDownloadUrl: verInfo.downloadUrl, updateChangelog: verInfo.changelog,
      oauthWorkerUrl: String(config?.oauthWorkerUrl ?? '').trim(),
      githubClientId: String(config?.githubClientId ?? '').trim(),
      telegramAuthUrl: String(config?.telegramAuthUrl ?? '').trim().replace(/\/+$/, ''),
      categories: Array.isArray(config?.categories) ? config.categories : [],
      systemWhitelist: Array.isArray(config?.systemWhitelist) ? config.systemWhitelist : [],
      stats: index.stats || {}, cases, unbannedIds, unbannedVerifiedOnlyIds, externalMap, externalSources,
      externalCount: activeExternalCount, rawExternalCount: Object.keys(externalMap).length, bedolagaMap, bedolagaCount: activeExternalCount,
      verifiedUser,
      tgAuth,
      platformBanned,
      banReason,
      linkedTelegram: verifiedUser ? (Object.entries(linksJson?.byGithub || {}).find(([gh]) => gh.toLowerCase() === verifiedUser.login.toLowerCase())?.[1] || null) : null,
      roleObj: notifState.roleObj, mandatoryEvents: notifState.mandatoryEvents,
      canApproveRoleRequests: Boolean(notifState.canApproveRoleRequests),
      canApproveSourceRequests: Boolean(notifState.canApproveSourceRequests),
      unreadCount: notifState.unreadCount, notificationBotUrl: config?.notificationBotUrl || '', telegramConfigured,
    };

    await chrome.storage.local.set({ [BL_SYNC.storageKey]: db });
    broadcastToTabs({ type: 'BL_DB_UPDATED', syncedAt: ts });

    if (verInfo.hasUpdate && nativeUpdaterReady && prefs.autoInstall) {
      await runSelfUpdate(verInfo.downloadUrl);
    }
    return db;
  } catch (err) {
    const prev = (await chrome.storage.local.get(BL_SYNC.storageKey))[BL_SYNC.storageKey] || {};
    return { ...prev, localVersion, status: 'error', error: err?.message || 'Sync error' };
  }
}

async function scheduleSync() {
  try {
    const existing = await chrome.alarms.get(BL_SYNC.alarmName);
    if (!existing) chrome.alarms.create(BL_SYNC.alarmName, { delayInMinutes: 1, periodInMinutes: BL_SYNC.intervalMinutes });
  } catch (_) {}
}

async function syncExtInboxToServer(endpoint, payload) {
  try {
    const [tgAuth, authRec] = await Promise.all([getStoredTgAuth(), getStoredAuth()]);
    const baseUrl = String(tgAuth?.authServerUrl || await resolveTelegramAuthServerUrl() || '').trim().replace(/\/+$/, '');
    const bearer = tgAuth?.sessionToken || authRec?.token || '';
    if (!baseUrl || !bearer) return;
    await fetch(`${baseUrl}/api/notifications/inbox/${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
      body: JSON.stringify(payload || {}),
    });
  } catch (_) {}
}

chrome.notifications.onClicked.addListener(async (notifId) => {
  const store = await chrome.storage.local.get(BL_SYNC.alertsKey);
  const alerts = Array.isArray(store[BL_SYNC.alertsKey]) ? store[BL_SYNC.alertsKey] : [];
  const hit = alerts.find((a) => a.id === notifId);
  if (hit) {
    hit.read = true;
    await chrome.storage.local.set({ [BL_SYNC.alertsKey]: alerts });
    if (hit.eventKey) syncExtInboxToServer('read', { keys: [String(hit.eventKey)] });
    chrome.tabs.create({ url: hit.url || `${BL_SYNC.portalUrl}/#/feed` });
    const db = (await chrome.storage.local.get(BL_SYNC.storageKey))[BL_SYNC.storageKey];
    await updateBadge(Boolean(db?.hasUpdate), alerts.filter((a) => !a.read).length);
  }
  try { chrome.notifications.clear(notifId); } catch (_) {}
});

chrome.runtime.onInstalled.addListener(() => { scheduleSync(); refreshBadgeFromStorage(); fetchDatabaseAndCheckUpdate(); });
chrome.runtime.onStartup.addListener(() => { scheduleSync(); refreshBadgeFromStorage(); setTimeout(() => fetchDatabaseAndCheckUpdate(), 4500); });
refreshBadgeFromStorage();
chrome.alarms.onAlarm.addListener((alarm) => { if (alarm?.name === BL_SYNC.alarmName) fetchDatabaseAndCheckUpdate(); });

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;

  if (msg.type === 'BL_OPEN_TAB' && msg.url) {
    const targetUrl = String(msg.url).trim();
    if (/^https?:\/\//i.test(targetUrl)) {
      chrome.tabs.create({ url: targetUrl }, () => {
        sendResponse({ ok: !chrome.runtime.lastError });
      });
      return true;
    }
    sendResponse({ ok: false });
    return false;
  }

  if (msg.type === 'BL_GET_DB') {
    Promise.all([
      chrome.storage.local.get([BL_SYNC.storageKey, BL_SYNC.alertsKey]),
      getPrefs(),
      sendNative({ action: 'ping' }),
      getVerifiedUser(),
      getPendingDeviceFlow(),
      getStoredTgAuth(),
    ]).then(async ([r, prefs, pingRes, verifiedUser, pendingDeviceFlow, tgAuth]) => {
      const db = r[BL_SYNC.storageKey] || null;
      const dismissedSet = await getDismissedAlertKeys();
      const alerts = deduplicateAlertsList(r[BL_SYNC.alertsKey], dismissedSet);
      if (db) {
        db.nativeUpdaterReady = Boolean(pingRes && pingRes.ok && pingRes.ready);
        db.verifiedUser = verifiedUser;
        db.tgAuth = tgAuth;
      }
      if (pendingDeviceFlow && !bgDeviceFlowTimer) {
        scheduleBackgroundDevicePoll(2000);
      }
      sendResponse({ ok: true, db, tgAuth, alerts, prefs, verifiedUser, pendingDeviceFlow, nativeUpdaterReady: Boolean(pingRes && pingRes.ok && pingRes.ready) });
    });
    return true;
  }

  if (msg.type === 'BL_SYNC_NOW') {
    fetchDatabaseAndCheckUpdate().then(async (db) => {
      const [prefs, al, tgAuth] = await Promise.all([getPrefs(), chrome.storage.local.get(BL_SYNC.alertsKey), getStoredTgAuth()]);
      sendResponse({
        ok: db.status === 'ok', db, tgAuth,
        alerts: deduplicateAlertsList(al[BL_SYNC.alertsKey], await getDismissedAlertKeys()),
        prefs, verifiedUser: db.verifiedUser || null,
        nativeUpdaterReady: Boolean(db.nativeUpdaterReady),
      });
    });
    return true;
  }

  if (msg.type === 'BL_DEVICE_FLOW_START') {
    startGitHubDeviceFlow(msg.clientId, msg.mode || 'login').then((res) => sendResponse(res));
    return true;
  }

  if (msg.type === 'BL_DEVICE_FLOW_CANCEL') {
    clearPendingDeviceFlow().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === 'BL_DEVICE_FLOW_POLL') {
    pollGitHubDeviceFlow(msg.clientId, msg.deviceCode).then((res) => sendResponse(res));
    return true;
  }

  if (msg.type === 'BL_VERIFY_TOKEN') {
    verifyAndSaveGitHubToken(msg.token).then(async (res) => {
      if (!res.ok) { sendResponse(res); return; }
      const db = await fetchDatabaseAndCheckUpdate();
      sendResponse({ ok: true, user: res.user, db });
    });
    return true;
  }

  if (msg.type === 'BL_REVALIDATE_AUTH') {
    getStoredAuth().then(async (auth) => {
      if (!auth || !auth.token) { sendResponse({ ok: false, user: null }); return; }
      const check = await verifyAndSaveGitHubToken(auth.token);
      const db = await fetchDatabaseAndCheckUpdate();
      sendResponse({ ok: check.ok, invalidToken: Boolean(check.invalidToken), user: check.user || null, db });
    });
    return true;
  }

  if (msg.type === 'BL_LOGOUT_GITHUB') {
    chrome.storage.local.remove([BL_SYNC.authKey, BL_SYNC.tgAuthKey]).then(async () => {
      await refreshBadgeFromStorage();
      const db = await fetchDatabaseAndCheckUpdate();
      sendResponse({ ok: true, db });
    });
    return true;
  }

  if (msg.type === 'BL_TG_LOGIN_START') {
    resolveTelegramAuthServerUrl().then((baseUrl) => {
      const cleanBase = String(msg.authUrl || baseUrl || '').trim().replace(/\/+$/, '');
      if (!cleanBase) {
        sendResponse({ ok: false, error: 'URL сервера Telegram Auth не настроен в настройках портала' });
        return;
      }
      const startUrl = `${cleanBase}/auth/telegram/start`;
      chrome.tabs.create({ url: startUrl }, (tab) => {
        if (chrome.runtime.lastError || !tab) {
          sendResponse({ ok: false, error: chrome.runtime.lastError?.message || 'Не удалось открыть окно Telegram OIDC' });
          return;
        }
        sendResponse({ ok: true, startUrl, tabId: tab.id });
      });
    });
    return true;
  }

  if (msg.type === 'BL_TG_SET_SESSION') {
    verifyAndSaveTelegramSession(msg.sessionToken, msg.authUrl).then(async (res) => {
      if (!res.ok) { sendResponse(res); return; }
      const db = await fetchDatabaseAndCheckUpdate();
      sendResponse({ ok: true, tgAuth: res.tgAuth, user: res.user, db });
    });
    return true;
  }

  if (msg.type === 'BL_TG_LOGOUT') {
    clearStoredTgAuth().then(async () => {
      const db = await fetchDatabaseAndCheckUpdate();
      sendResponse({ ok: true, db });
    });
    return true;
  }

  if (msg.type === 'BL_LINK_GITHUB_FROM_TG') {
    (async () => {
      try {
        const ghTok = String(msg.githubToken || '').trim();
        if (!ghTok) {
          sendResponse({ ok: false, error: 'Введите GitHub Token (PAT)' });
          return;
        }
        const linked = await linkGithubTokenToActiveTelegram(ghTok, msg.authUrl || '');
        if (!linked.ok) {
          sendResponse({ ok: false, error: linked.error || 'Ошибка привязки GitHub' });
          return;
        }
        await verifyAndSaveGitHubToken(ghTok).catch(() => {});
        const db = await fetchDatabaseAndCheckUpdate();
        sendResponse({ ok: true, linkedGithub: linked.linkedGithub, tgAuth: linked.tgAuth, db });
      } catch (err) {
        sendResponse({ ok: false, error: err?.message || 'Ошибка привязки GitHub' });
      }
    })();
    return true;
  }

  if (msg.type === 'BL_LINK_TG_FROM_GITHUB') {
    (async () => {
      try {
        const ghAuth = await getStoredAuth();
        const ghTok = String(msg.githubToken || ghAuth?.token || '').trim();
        if (!ghTok) {
          sendResponse({ ok: false, error: 'Сначала войдите в аккаунт GitHub в расширении' });
          return;
        }
        const baseUrl = String(msg.authUrl || await resolveTelegramAuthServerUrl() || '').trim().replace(/\/+$/, '');
        if (!baseUrl) {
          sendResponse({ ok: false, error: 'URL сервера Telegram Auth не настроен в настройках портала' });
          return;
        }
        const res = await fetch(`${baseUrl}/auth/link/start-from-github`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ githubToken: ghTok }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok || !data.authorizeUrl) {
          sendResponse({ ok: false, error: data.error || `HTTP ${res.status}` });
          return;
        }
        chrome.tabs.create({ url: data.authorizeUrl }, () => {});
        sendResponse({ ok: true, authorizeUrl: data.authorizeUrl });
      } catch (err) {
        sendResponse({ ok: false, error: err?.message || 'Ошибка запуска привязки Telegram' });
      }
    })();
    return true;
  }

  if (msg.type === 'BL_UNLINK_ACCOUNT') {
    (async () => {
      try {
        const tgAuth = await getStoredTgAuth();
        const ghAuth = await getStoredAuth();
        const baseUrl = String(msg.authUrl || tgAuth?.authServerUrl || await resolveTelegramAuthServerUrl() || '').trim().replace(/\/+$/, '');
        if (!baseUrl) {
          sendResponse({ ok: false, error: 'URL сервера Telegram Auth не настроен' });
          return;
        }
        if (tgAuth?.sessionToken) {
          const res = await fetch(`${baseUrl}/auth/link/unlink`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${tgAuth.sessionToken}`,
            },
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.ok) {
            sendResponse({ ok: false, error: data.error || `HTTP ${res.status}` });
            return;
          }
          const updatedUser = { ...tgAuth.user, linkedGithub: null };
          await setStoredTgAuth(tgAuth.sessionToken, updatedUser, baseUrl);
        } else if (ghAuth?.token) {
          const res = await fetch(`${baseUrl}/auth/link/unlink-github`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ githubToken: ghAuth.token }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.ok) {
            sendResponse({ ok: false, error: data.error || `HTTP ${res.status}` });
            return;
          }
        }
        const db = await fetchDatabaseAndCheckUpdate();
        sendResponse({ ok: true, db });
      } catch (err) {
        sendResponse({ ok: false, error: err?.message || 'Ошибка отвязки аккаунта' });
      }
    })();
    return true;
  }

  if (msg.type === 'BL_RUN_SELF_UPDATE') {
    runSelfUpdate(msg.url).then((res) => sendResponse(res));
    return true;
  }

  if (msg.type === 'BL_SET_PREFS') {
    getPrefs().then(async (prev) => {
      const nextHosts = msg.prefs && Array.isArray(msg.prefs.disabledHosts)
        ? normalizeDisabledHosts(msg.prefs.disabledHosts)
        : normalizeDisabledHosts(prev.disabledHosts);
      const next = {
        ...prev,
        ...(msg.prefs || {}),
        disabledHosts: nextHosts,
        highlightLevels: { ...(prev.highlightLevels || {}), ...(msg.prefs?.highlightLevels || {}) },
        minUnverifiedSources: Math.max(1, Math.min(5, Number(msg.prefs?.minUnverifiedSources ?? prev.minUnverifiedSources ?? 1))),
        forumAlerts: { ...(prev.forumAlerts || {}), ...(msg.prefs?.forumAlerts || {}) },
        events: { ...prev.events, ...(msg.prefs?.events || {}) },
      };
      await chrome.storage.local.set({ [BL_SYNC.prefsKey]: next });
      broadcastToTabs({ type: 'BL_PREFS_UPDATED', prefs: next });
      const db = await fetchDatabaseAndCheckUpdate();
      sendResponse({ ok: true, prefs: next, db });
    });
    return true;
  }

              const broadcastInboxStateToTabs = (stateObj) => {
                try {
                  chrome.tabs.query({}, (tabs) => {
                    if (chrome.runtime.lastError || !Array.isArray(tabs)) return;
                    for (const t of tabs) {
                      if (!t?.id || !/^https?:\/\//i.test(String(t.url || ''))) continue;
                      chrome.tabs.sendMessage(t.id, { type: 'BL_EXT_INBOX_STATE', inboxState: stateObj }, () => { void chrome.runtime.lastError; });
                    }
                  });
                } catch (_) {}
              };
              if (msg.type === 'BL_SYNC_INBOX_STATE') {
                const incomingRead = Array.isArray(msg.readKeys) ? msg.readKeys.map(String) : [];
                const incomingDismissed = Array.isArray(msg.dismissedKeys) ? msg.dismissedKeys.map(String) : [];
                const markAllReadFlag = Boolean(msg.markAllRead);
                chrome.storage.local.get([BL_SYNC.alertsKey, BL_SYNC.storageKey, BL_SYNC.dismissedAlertsKey, 'dm_ext_read_keys_v6756'], (r) => {
                  const curAlerts = Array.isArray(r[BL_SYNC.alertsKey]) ? r[BL_SYNC.alertsKey] : [];
                  const curDismissed = new Set((Array.isArray(r[BL_SYNC.dismissedAlertsKey]) ? r[BL_SYNC.dismissedAlertsKey] : []).map(String));
                  const curRead = new Set((Array.isArray(r['dm_ext_read_keys_v6756']) ? r['dm_ext_read_keys_v6756'] : []).map(String));
                  for (const k of incomingDismissed) { curDismissed.add(k); curRead.add(k); }
                  for (const k of incomingRead) { curRead.add(k); }
                  const normDismissed = new Set(Array.from(curDismissed).map(normalizeUnifiedAlertKey).filter(Boolean));
                  const normRead = new Set(Array.from(curRead).map(normalizeUnifiedAlertKey).filter(Boolean));
                  const nextAlerts = curAlerts
                    .filter((a) => {
                      if (!a) return false;
                      const nk = normalizeUnifiedAlertKey(a.eventKey || a.id);
                      return !curDismissed.has(a.id) && !curDismissed.has(a.eventKey) && (!nk || !normDismissed.has(nk));
                    })
                    .map((a) => {
                      const nk = normalizeUnifiedAlertKey(a.eventKey || a.id);
                      const isRead = markAllReadFlag || a.read || curRead.has(a.id) || curRead.has(a.eventKey) || (nk && normRead.has(nk));
                      return { ...a, read: Boolean(isRead) };
                    });
                  const trimmedDismissed = Array.from(curDismissed).slice(-600);
                  const trimmedRead = Array.from(curRead).slice(-600);
                  const unreadCount = nextAlerts.filter((a) => !a.read).length;
                  chrome.storage.local.set({
                    [BL_SYNC.alertsKey]: nextAlerts,
                    [BL_SYNC.dismissedAlertsKey]: trimmedDismissed,
                    dm_ext_read_keys_v6756: trimmedRead,
                  }, () => {
                    updateBadge(Boolean(r[BL_SYNC.storageKey]?.hasUpdate), unreadCount).then(() => {
                      broadcastInboxStateToTabs({ readKeys: trimmedRead, dismissedKeys: trimmedDismissed, markAllRead: markAllReadFlag });
                      sendResponse({ ok: true, alerts: nextAlerts, unreadCount });
                    });
                  });
                });
                return true;
              }
              if (msg.type === 'BL_MARK_ALERTS_READ') {
                chrome.storage.local.get([BL_SYNC.alertsKey, BL_SYNC.storageKey, 'dm_ext_read_keys_v6756'], (r) => {
                  const cur = Array.isArray(r[BL_SYNC.alertsKey]) ? r[BL_SYNC.alertsKey] : [];
                  const readSet = new Set((Array.isArray(r['dm_ext_read_keys_v6756']) ? r['dm_ext_read_keys_v6756'] : []).map(String));
                  const srvKeys = [];
                  const alerts = cur.map((a) => {
                    if (a?.eventKey) { readSet.add(String(a.eventKey)); srvKeys.push(String(a.eventKey)); }
                    if (a?.id) readSet.add(String(a.id));
                    return { ...a, read: true };
                  });
                  const trimmedRead = Array.from(readSet).slice(-600);
                  chrome.storage.local.set({ [BL_SYNC.alertsKey]: alerts, dm_ext_read_keys_v6756: trimmedRead }, () => {
                    broadcastInboxStateToTabs({ readKeys: trimmedRead, dismissedKeys: [], markAllRead: true });
                    syncExtInboxToServer('read', { markAll: true, keys: srvKeys });
                    updateBadge(Boolean(r[BL_SYNC.storageKey]?.hasUpdate), 0).then(() => sendResponse({ ok: true, alerts }));
                  });
                });
                return true;
              }
              if (msg.type === 'BL_MARK_ALERT_READ') {
                chrome.storage.local.get([BL_SYNC.alertsKey, BL_SYNC.storageKey, 'dm_ext_read_keys_v6756'], (r) => {
                  const cur = Array.isArray(r[BL_SYNC.alertsKey]) ? r[BL_SYNC.alertsKey] : [];
                  const readSet = new Set((Array.isArray(r['dm_ext_read_keys_v6756']) ? r['dm_ext_read_keys_v6756'] : []).map(String));
                  const added = [];
                  const srvKeys = [];
                  const alerts = cur.map((a) => {
                    if (a.id === msg.id) {
                      if (a.eventKey) { readSet.add(String(a.eventKey)); added.push(String(a.eventKey)); srvKeys.push(String(a.eventKey)); }
                      if (a.id) { readSet.add(String(a.id)); added.push(String(a.id)); }
                      return { ...a, read: true };
                    }
                    return a;
                  });
                  const trimmedRead = Array.from(readSet).slice(-600);
                  const unreadCount = alerts.filter((a) => !a.read).length;
                  chrome.storage.local.set({ [BL_SYNC.alertsKey]: alerts, dm_ext_read_keys_v6756: trimmedRead }, () => {
                    broadcastInboxStateToTabs({ readKeys: added.length ? added : trimmedRead, dismissedKeys: [] });
                    if (srvKeys.length) syncExtInboxToServer('read', { keys: srvKeys });
                    updateBadge(Boolean(r[BL_SYNC.storageKey]?.hasUpdate), unreadCount).then(() => sendResponse({ ok: true, alerts, unreadCount }));
                  });
                });
                return true;
              }
              if (msg.type === 'BL_DISMISS_ALERT') {
                chrome.storage.local.get([BL_SYNC.alertsKey, BL_SYNC.storageKey], (r) => {
                  const cur = Array.isArray(r[BL_SYNC.alertsKey]) ? r[BL_SYNC.alertsKey] : [];
                  const target = cur.find((a) => a.id === msg.id);
                  const alerts = cur.filter((a) => a.id !== msg.id);
                  const keys = [msg.id, target?.eventKey].filter(Boolean);
                  addDismissedAlertKeys(keys).then(() => {
                    chrome.storage.local.set({ [BL_SYNC.alertsKey]: alerts }, () => {
                      const unreadCount = alerts.filter((a) => !a.read).length;
                      broadcastInboxStateToTabs({ readKeys: [], dismissedKeys: keys });
                      if (target?.eventKey) syncExtInboxToServer('dismiss', { keys: [String(target.eventKey)] });
                      updateBadge(Boolean(r[BL_SYNC.storageKey]?.hasUpdate), unreadCount).then(() => sendResponse({ ok: true, alerts, unreadCount }));
                    });
                  });
                });
                return true;
              }
              if (msg.type === 'BL_CLEAR_READ_ALERTS') {
                chrome.storage.local.get([BL_SYNC.alertsKey, BL_SYNC.storageKey], (r) => {
                  const cur = Array.isArray(r[BL_SYNC.alertsKey]) ? r[BL_SYNC.alertsKey] : [];
                  const removedItems = cur.filter((a) => a.read);
                  const removedKeys = removedItems.flatMap((a) => [a.id, a.eventKey]).filter(Boolean);
                  const srvKeys = removedItems.map((a) => a.eventKey).filter(Boolean).map(String);
                  const alerts = cur.filter((a) => !a.read);
                  addDismissedAlertKeys(removedKeys).then(() => {
                    chrome.storage.local.set({ [BL_SYNC.alertsKey]: alerts }, () => {
                      const unreadCount = alerts.filter((a) => !a.read).length;
                      broadcastInboxStateToTabs({ readKeys: [], dismissedKeys: removedKeys });
                      if (srvKeys.length) syncExtInboxToServer('dismiss', { keys: srvKeys });
                      updateBadge(Boolean(r[BL_SYNC.storageKey]?.hasUpdate), unreadCount).then(() => sendResponse({ ok: true, alerts, unreadCount }));
                    });
                  });
                });
                return true;
              }

  if (msg.type === 'BL_OPEN_ALERTS_WINDOW') {
    (async () => {
      const targetUrl = chrome.runtime.getURL('popup/alerts.html');
      try {
        if (alertsWindowId !== null) {
          const existing = await chrome.windows.get(alertsWindowId).catch(() => null);
          if (existing) {
            await chrome.windows.update(alertsWindowId, { focused: true });
            sendResponse({ ok: true, windowId: alertsWindowId });
            return;
          }
          alertsWindowId = null;
        }
        const win = await chrome.windows.create({
          url: targetUrl,
          type: 'popup',
          width: 430,
          height: 640,
          focused: true,
        });
        alertsWindowId = win?.id ?? null;
        sendResponse({ ok: true, windowId: alertsWindowId });
      } catch (err) {
        chrome.tabs.create({ url: targetUrl });
        sendResponse({ ok: true, fallbackTab: true });
      }
    })();
    return true;
  }

  if (msg.type === 'BL_TEST_DESKTOP_NOTIF') {
    chrome.notifications.create(`dm_test_${Date.now()}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('assets/icons/dm-blacklist-128.png'),
      title: '🔔 Тест уведомлений — DonMatteo VPN Blacklist',
      message: 'Push-уведомления расширения работают! Нажмите, чтобы открыть портал.',
      priority: 2,
    });
    sendResponse({ ok: true });
    return true;
  }

  return false;
});
