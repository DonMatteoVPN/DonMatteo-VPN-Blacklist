'use strict';

const BL_SYNC = Object.freeze({
  indexUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/data/index.json',
  configUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/data/config.json',
  rolesUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/data/roles.json',
  linksUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/data/links.json',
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
  deviceFlowKey: 'dm_vpn_blacklist_device_flow_v55',
  snapshotKey: 'dm_vpn_blacklist_seen_v50',
  alertsKey: 'dm_vpn_blacklist_alerts_v50',
  nativeHost: 'com.donmatteo.vpnblacklist.updater',
  alarmName: 'dm_vpn_blacklist_sync_alarm',
  intervalMinutes: 2,
});

let updateInProgress = false;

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

function defaultPrefs() {
  return {
    autoInstall: true,
    desktopEnabled: true,
    pageRadar: true,
    events: { newReport: true, newProof: true, newAppeal: true, banDecided: true, unbanDecided: false, incomingRequest: true },
  };
}

async function getPrefs() {
  const r = await chrome.storage.local.get(BL_SYNC.prefsKey);
  const saved = r[BL_SYNC.prefsKey] || {};
  const base = defaultPrefs();
  return { ...base, ...saved, events: { ...base.events, ...(saved.events || {}) } };
}

async function getStoredAuth() {
  const r = await chrome.storage.local.get(BL_SYNC.authKey);
  const a = r[BL_SYNC.authKey];
  if (a && a.token && a.user && a.user.login) return a;
  return null;
}

async function verifyAndSaveGitHubToken(rawToken) {
  const token = String(rawToken || '').trim();
  if (!token) return { ok: false, error: 'Токен не указан' };
  try {
    const res = await fetch('https://api.github.com/user', {
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
      },
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        await chrome.storage.local.remove(BL_SYNC.authKey);
      }
      return { ok: false, error: `GitHub отклонил токен (HTTP ${res.status})` };
    }
    const u = await res.json();
    if (!u || !u.login) return { ok: false, error: 'Не удалось получить логин GitHub' };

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
    return { ok: true, user: authRecord.user };
  } catch (err) {
    return { ok: false, error: err?.message || 'Ошибка сети при проверке GitHub' };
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

async function startGitHubDeviceFlow(clientId) {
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
      const db = await fetchDatabaseAndCheckUpdate();
      try {
        chrome.notifications.create(`dm_auth_ok_${Date.now()}`, {
          type: 'basic',
          iconUrl: chrome.runtime.getURL('assets/icons/dm-blacklist-128.png'),
          title: `✅ Вход выполнен: @${check.user.login}`,
          message: db?.roleObj ? `Роль подтверждена: ${db.roleObj.name}` : 'Аккаунт GitHub привязан к расширению и порталу.',
          priority: 2,
        });
      } catch (_) {}
      return { ok: true, done: true, user: check.user, db };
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

async function getVerifiedUser() {
  const auth = await getStoredAuth();
  if (!auth) return null;
  // Re-validate token every 6 hours so revoked tokens cannot stay active
  if (Date.now() - (auth.verifiedAt || 0) > 6 * 3600 * 1000) {
    const check = await verifyAndSaveGitHubToken(auth.token);
    return check.ok ? check.user : null;
  }
  return auth.user;
}

function resolveUserRole(rolesJson, login) {
  const clean = String(login || '').replace(/^@+/, '').trim().toLowerCase();
  if (!clean || !rolesJson) return null;
  const defs = Array.isArray(rolesJson.roleDefinitions) ? rolesJson.roleDefinitions : [];
  const defMap = new Map(defs.map((d) => [String(d.id).toLowerCase(), d]));

  if (clean === String(rolesJson.owner || 'DonMatteoVPN').toLowerCase()) {
    return defMap.get('admin') || { id: 'admin', name: 'Главный управляющий', icon: '👑' };
  }
  for (const [u, rId] of Object.entries(rolesJson.assignments || {})) {
    if (u.toLowerCase() === clean) return defMap.get(String(rId).toLowerCase()) || null;
  }
  if ((rolesJson.admins || []).some((u) => u.toLowerCase() === clean)) return defMap.get('admin') || null;
  if ((rolesJson.moderators || []).some((u) => u.toLowerCase() === clean)) return defMap.get('moderator') || null;
  if ((rolesJson.trusted || []).some((u) => u.toLowerCase() === clean)) return defMap.get('trusted') || null;
  return null;
}

function getMandatoryEventsForRole(config, roleObj) {
  if (!roleObj || !roleObj.id) return [];
  const list = config?.mandatoryNotifications?.[String(roleObj.id).toLowerCase()];
  return Array.isArray(list) ? list : [];
}

async function updateBadge(hasUpdate, unreadCount) {
  try {
    if (hasUpdate) {
      await chrome.action.setBadgeText({ text: 'UPD' });
      await chrome.action.setBadgeBackgroundColor({ color: '#ff7a18' });
    } else if (unreadCount > 0) {
      await chrome.action.setBadgeText({ text: unreadCount > 99 ? '99+' : String(unreadCount) });
      await chrome.action.setBadgeBackgroundColor({ color: '#ef4444' });
    } else {
      await chrome.action.setBadgeText({ text: '' });
    }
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

async function processExtensionNotifications(cases, config, rolesJson, prefs, verifiedUser) {
  const roleObj = verifiedUser ? resolveUserRole(rolesJson, verifiedUser.login) : null;
  const canApproveRoleRequests = Boolean(roleObj && (roleObj.canManageRoles || roleObj.canApproveRoleRequests || roleObj.id === 'admin'));
  const canApproveSourceRequests = Boolean(roleObj && (roleObj.canManageRoles || roleObj.canApproveSourceRequests || roleObj.id === 'admin'));
  const mandatoryEvents = getMandatoryEventsForRole(config, roleObj);
  const snapStore = await chrome.storage.local.get([BL_SYNC.snapshotKey, BL_SYNC.alertsKey]);
  const prevSnap = snapStore[BL_SYNC.snapshotKey] || null;
  let alerts = Array.isArray(snapStore[BL_SYNC.alertsKey]) ? snapStore[BL_SYNC.alertsKey] : [];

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
    await chrome.storage.local.set({ [BL_SYNC.snapshotKey]: nextSnap });
    return { alerts, unreadCount: alerts.filter((a) => !a.read).length, roleObj, mandatoryEvents, canApproveRoleRequests, canApproveSourceRequests };
  }

  const triggered = [];
  for (const c of cases) {
    const id = String(c.telegramId);
    const old = prevSnap[id];
    const userTag = (c.usernames || []).length ? ` (@${c.usernames[0]})` : '';
    const url = `${BL_SYNC.portalUrl}/#/case/${id}`;
    const repCnt = c.reporterCount || (c.reporters || []).length || 1;

    if (!old) {
      if (c.status === 'PENDING') {
        triggered.push({ kind: 'newReport', icon: '🟡', title: `Новая жалоба: ID ${id}${userTag}`, body: c.summary || 'Откройте для проверки и голосования', url, telegramId: id });
      } else if (c.status === 'APPEALED') {
        triggered.push({ kind: 'newAppeal', icon: '🟣', title: `Новая апелляция: ID ${id}${userTag}`, body: c.summary || 'Запрос на пересмотр блокировки', url, telegramId: id });
      } else if (c.status === 'BANNED') {
        triggered.push({ kind: 'banDecided', icon: '🔴', title: `Вынесен бан: ID ${id}${userTag}`, body: c.summary || 'Пользователь добавлен в ЧС', url, telegramId: id });
      }
    } else {
      if (old.status !== c.status) {
        if (c.status === 'APPEALED') triggered.push({ kind: 'newAppeal', icon: '🟣', title: `Подана апелляция: ID ${id}${userTag}`, body: c.summary || 'Откройте для рассмотрения', url, telegramId: id });
        else if (c.status === 'BANNED') triggered.push({ kind: 'banDecided', icon: '🔴', title: `Вынесен бан: ID ${id}${userTag}`, body: c.lastVerdict?.note || c.summary || 'Добавлен в чёрный список', url, telegramId: id });
        else if (c.status === 'UNBANNED') triggered.push({ kind: 'unbanDecided', icon: '🟢', title: `Бан снят: ID ${id}${userTag}`, body: c.lastVerdict?.note || 'Пользователь разбанен', url, telegramId: id });
      }
      if ((c.evidenceCount || 0) > (old.evidenceCount || 0) || repCnt > (old.reporterCount || 1) || (c.lastProofAt && c.lastProofAt !== old.lastProofAt)) {
        triggered.push({ kind: 'newProof', icon: '📎', title: `Новые пруфы/жалоба: ID ${id}${userTag}`, body: `Заявителей: ${repCnt} · Файлов в папке: ${c.evidenceCount || 0}`, url, telegramId: id });
      }
    }
  }


  const prevSeenApps = Array.isArray(prevSnap?.__seenApps) ? prevSnap.__seenApps : [];
  const nextSeenApps = new Set(prevSeenApps);
  if (canApproveRoleRequests || canApproveSourceRequests) {
    const authRec = await getStoredAuth();
    const ghHeaders = { Accept: 'application/vnd.github+json', ...(authRec?.token ? { Authorization: `Bearer ${authRec.token}` } : {}) };
    const allowedLabels = [];
    if (canApproveRoleRequests) allowedLabels.push('role-request');
    if (canApproveSourceRequests) allowedLabels.push('source-request');

    for (const lbl of allowedLabels) {
      try {
        const res = await fetch(`https://api.github.com/repos/DonMatteoVPN/DonMatteo-VPN-Blacklist/issues?state=open&labels=${lbl}&per_page=20`, { cache: 'no-store', headers: ghHeaders });
        if (!res.ok) continue;
        const issues = await res.json();
        for (const iss of (Array.isArray(issues) ? issues : [])) {
          if (!iss || iss.pull_request) continue;
          const aKey = `${lbl}:${iss.number}`;
          if (!nextSeenApps.has(aKey)) {
            nextSeenApps.add(aKey);
            if (prevSnap) {
              const isRoleReq = lbl === 'role-request';
              triggered.push({
                kind: 'incomingRequest',
                icon: '',
                title: isRoleReq ? `Заявка на роль #${iss.number}` : `Заявка на внешний список #${iss.number}`,
                body: `От @${iss.user?.login || 'user'}: ${iss.title || ''}`,
                url: `${BL_SYNC.portalUrl}/#/roles`,
              });
            }
          }
        }
      } catch (_) {}
    }
  }
  nextSnap.__seenApps = Array.from(nextSeenApps).slice(-200);

  for (const ev of triggered) {
    const isMandatory = mandatoryEvents.includes(ev.kind);
    const wants = isMandatory || (prefs.desktopEnabled !== false && prefs.events?.[ev.kind] !== false);
    if (!wants) continue;

    const alertId = `dm_alert_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const record = {
      id: alertId, kind: ev.kind, icon: ev.icon, title: ev.title,
      body: String(ev.body || '').slice(0, 140), url: ev.url, mandatory: isMandatory, at: Date.now(), read: false,
    };
    alerts.unshift(record);

    try {
      chrome.notifications.create(alertId, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('assets/icons/dm-blacklist-128.png'),
        title: `${ev.icon} ${ev.title}${isMandatory ? ' [Обязательно]' : ''}`,
        message: record.body || 'Нажмите, чтобы открыть карточку на форуме',
        priority: isMandatory ? 2 : 1,
      });
    } catch (_) {}
  }

  alerts = alerts.slice(0, 25);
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
        telegramIds = Array.from(new Set(rawIds.map((x) => String(x || '').replace(/\D/g, '')).filter((x) => /^\d{5,15}$/.test(x))));
        tgId = telegramIds[0] || '';
        const rawUsers = [p.username, ...(Array.isArray(p.usernames) ? p.usernames : [])];
        usernames = Array.from(new Set(rawUsers.map((u) => String(u || '').replace(/^@+/, '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 64)).filter((u) => u.length >= 3)));
        emails = Array.isArray(p.emails) ? p.emails.map((e) => String(e).trim().toLowerCase()).filter((e) => e.includes('@')) : [];
        if (p.category) category = String(p.category);
        reason = String(p.reason || '').trim();
      } catch {}
    }
    if (!tgId) {
      const mId = (iss.title || '').match(/\b([0-9]{5,15})\b/) || body.match(/\b([0-9]{5,15})\b/);
      tgId = mId ? mId[1] : '';
    }
    if (!tgId) continue;

    const isAppeal = labels.includes('appeal') || /^\[APPEAL\]/i.test(iss.title || '');
    const reporter = iss.user?.login || 'DonMatteoVPN';
    const cur = byId.get(tgId);
    if (!cur) {
      byId.set(tgId, {
        telegramId: tgId,
        telegramIds: telegramIds.length ? telegramIds : [tgId],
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
  const ts = Date.now();
  const localVersion = chrome.runtime.getManifest().version;

  try {
    const authRec = await getStoredAuth();
    const ghHeaders = { Accept: 'application/vnd.github+json', ...(authRec?.token ? { Authorization: `Bearer ${authRec.token}` } : {}) };

    const ghTok = authRec?.token || '';
    const [indexData, liveIssRes, configData, rolesData, linksData, extRes, bedRes, verInfo, pingRes, prefs, verifiedUser] = await Promise.all([
      fetchRepoJsonFresh('data/index.json', BL_SYNC.indexUrl, ts, ghTok),
      fetch(BL_SYNC.openIssuesApiUrl, { cache: 'no-store', headers: ghHeaders }).catch(() => ({ ok: false })),
      fetchRepoJsonFresh('data/config.json', BL_SYNC.configUrl, ts, ghTok),
      fetchRepoJsonFresh('data/roles.json', BL_SYNC.rolesUrl, ts, ghTok),
      fetchRepoJsonFresh('data/links.json', BL_SYNC.linksUrl, ts, ghTok),
      fetchRepoJsonFresh('feeds/external-sources.json', BL_SYNC.externalUrl, ts, ghTok),
      fetchRepoJsonFresh('feeds/bedolaga-upstream.json', BL_SYNC.bedolagaUrl, ts, ghTok),
      fetchLatestRemoteVersion(ts, localVersion),
      sendNative({ action: 'ping' }),
      getPrefs(),
      getVerifiedUser(),
    ]);

    const index = indexData || { stats: {}, cases: [] };
    const liveIssues = liveIssRes.ok ? await liveIssRes.json().catch(() => []) : [];
    const config = configData || {};
    const rolesJson = rolesData || {};
    const linksJson = linksData || { byGithub: {}, byTelegram: {} };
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
    index.stats = {
      ...(index.stats || {}),
      totalCases: cases.length,
      banned: cases.filter((c) => c.status === 'BANNED').length,
      pending: cases.filter((c) => c.status === 'PENDING').length,
      appealed: cases.filter((c) => c.status === 'APPEALED').length,
      unbanned: cases.filter((c) => c.status === 'UNBANNED').length,
      rejected: cases.filter((c) => c.status === 'REJECTED').length,
    };
    const notifState = await processExtensionNotifications(cases, config, rolesJson, prefs, verifiedUser);

    await updateBadge(verInfo.hasUpdate, notifState.unreadCount);

    const db = {
      syncedAt: ts, status: 'ok', localVersion, latestVersion: verInfo.latestVersion,
      hasUpdate: verInfo.hasUpdate, nativeUpdaterReady,
      updateDownloadUrl: verInfo.downloadUrl, updateChangelog: verInfo.changelog,
      oauthWorkerUrl: String(config?.oauthWorkerUrl ?? '').trim(),
      githubClientId: String(config?.githubClientId ?? '').trim(),
      categories: Array.isArray(config?.categories) ? config.categories : [],
      stats: index.stats || {}, cases, externalMap, externalSources,
      externalCount: Object.keys(externalMap).length, bedolagaMap, bedolagaCount: Object.keys(externalMap).length,
      verifiedUser,
      linkedTelegram: verifiedUser ? (Object.entries(linksJson?.byGithub || {}).find(([gh]) => gh.toLowerCase() === verifiedUser.login.toLowerCase())?.[1] || null) : null,
      roleObj: notifState.roleObj, mandatoryEvents: notifState.mandatoryEvents,
      canApproveRoleRequests: Boolean(notifState.canApproveRoleRequests),
      canApproveSourceRequests: Boolean(notifState.canApproveSourceRequests),
      unreadCount: notifState.unreadCount, notificationBotUrl: config?.notificationBotUrl || '',
    };

    await chrome.storage.local.set({ [BL_SYNC.storageKey]: db });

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

chrome.notifications.onClicked.addListener(async (notifId) => {
  const store = await chrome.storage.local.get(BL_SYNC.alertsKey);
  const alerts = Array.isArray(store[BL_SYNC.alertsKey]) ? store[BL_SYNC.alertsKey] : [];
  const hit = alerts.find((a) => a.id === notifId);
  if (hit) {
    hit.read = true;
    await chrome.storage.local.set({ [BL_SYNC.alertsKey]: alerts });
    chrome.tabs.create({ url: hit.url || `${BL_SYNC.portalUrl}/#/feed` });
    const db = (await chrome.storage.local.get(BL_SYNC.storageKey))[BL_SYNC.storageKey];
    await updateBadge(Boolean(db?.hasUpdate), alerts.filter((a) => !a.read).length);
  }
  try { chrome.notifications.clear(notifId); } catch (_) {}
});

chrome.runtime.onInstalled.addListener(() => { scheduleSync(); fetchDatabaseAndCheckUpdate(); });
chrome.runtime.onStartup.addListener(() => { scheduleSync(); fetchDatabaseAndCheckUpdate(); });
chrome.alarms.onAlarm.addListener((alarm) => { if (alarm?.name === BL_SYNC.alarmName) fetchDatabaseAndCheckUpdate(); });

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;

  if (msg.type === 'BL_GET_DB') {
    Promise.all([
      chrome.storage.local.get([BL_SYNC.storageKey, BL_SYNC.alertsKey]),
      getPrefs(),
      sendNative({ action: 'ping' }),
      getVerifiedUser(),
      getPendingDeviceFlow(),
    ]).then(([r, prefs, pingRes, verifiedUser, pendingDeviceFlow]) => {
      const db = r[BL_SYNC.storageKey] || null;
      const alerts = Array.isArray(r[BL_SYNC.alertsKey]) ? r[BL_SYNC.alertsKey] : [];
      if (db) {
        db.nativeUpdaterReady = Boolean(pingRes && pingRes.ok && pingRes.ready);
        db.verifiedUser = verifiedUser;
      }
      if (pendingDeviceFlow && !bgDeviceFlowTimer) {
        scheduleBackgroundDevicePoll(2000);
      }
      sendResponse({ ok: true, db, alerts, prefs, verifiedUser, pendingDeviceFlow, nativeUpdaterReady: Boolean(pingRes && pingRes.ok && pingRes.ready) });
    });
    return true;
  }

  if (msg.type === 'BL_SYNC_NOW') {
    fetchDatabaseAndCheckUpdate().then(async (db) => {
      const [prefs, al] = await Promise.all([getPrefs(), chrome.storage.local.get(BL_SYNC.alertsKey)]);
      sendResponse({
        ok: db.status === 'ok', db,
        alerts: Array.isArray(al[BL_SYNC.alertsKey]) ? al[BL_SYNC.alertsKey] : [],
        prefs, verifiedUser: db.verifiedUser || null,
        nativeUpdaterReady: Boolean(db.nativeUpdaterReady),
      });
    });
    return true;
  }

  if (msg.type === 'BL_DEVICE_FLOW_START') {
    startGitHubDeviceFlow(msg.clientId).then((res) => sendResponse(res));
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

  if (msg.type === 'BL_LOGOUT_GITHUB') {
    chrome.storage.local.remove(BL_SYNC.authKey).then(async () => {
      const db = await fetchDatabaseAndCheckUpdate();
      sendResponse({ ok: true, db });
    });
    return true;
  }

  if (msg.type === 'BL_RUN_SELF_UPDATE') {
    runSelfUpdate(msg.url).then((res) => sendResponse(res));
    return true;
  }

  if (msg.type === 'BL_SET_PREFS') {
    getPrefs().then(async (prev) => {
      const next = { ...prev, ...(msg.prefs || {}), events: { ...prev.events, ...(msg.prefs?.events || {}) } };
      await chrome.storage.local.set({ [BL_SYNC.prefsKey]: next });
      const db = await fetchDatabaseAndCheckUpdate();
      sendResponse({ ok: true, prefs: next, db });
    });
    return true;
  }

  if (msg.type === 'BL_MARK_ALERTS_READ') {
    chrome.storage.local.get([BL_SYNC.alertsKey, BL_SYNC.storageKey]).then(async (r) => {
      const alerts = (Array.isArray(r[BL_SYNC.alertsKey]) ? r[BL_SYNC.alertsKey] : []).map((a) => ({ ...a, read: true }));
      await chrome.storage.local.set({ [BL_SYNC.alertsKey]: alerts });
      await updateBadge(Boolean(r[BL_SYNC.storageKey]?.hasUpdate), 0);
      sendResponse({ ok: true, alerts });
    });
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
