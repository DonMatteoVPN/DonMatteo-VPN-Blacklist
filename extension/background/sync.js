'use strict';

const BL_SYNC = Object.freeze({
  indexUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/data/index.json',
  bedolagaUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/feeds/bedolaga-upstream.json',
  versionUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/extension/version.json',
  storageKey: 'dm_vpn_blacklist_db_v3',
  prefsKey: 'dm_vpn_blacklist_prefs_v42',
  nativeHost: 'com.donmatteo.vpnblacklist.updater',
  alarmName: 'dm_vpn_blacklist_sync_alarm',
  intervalMinutes: 15,
});

let updateInProgress = false;

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

function normalizeBedolaga(raw) {
  const map = {};
  if (!raw || typeof raw !== 'object') return map;
  if (Array.isArray(raw.ids)) {
    for (const id of raw.ids) {
      const clean = String(id).replace(/\D/g, '');
      if (clean) map[clean] = 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST';
    }
  } else {
    for (const [k, v] of Object.entries(raw)) {
      const clean = String(k).replace(/\D/g, '');
      if (/^\d{5,15}$/.test(clean)) map[clean] = String(v || 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST');
    }
  }
  return map;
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

async function getPrefs() {
  const r = await chrome.storage.local.get(BL_SYNC.prefsKey);
  return { autoInstall: true, ...(r[BL_SYNC.prefsKey] || {}) };
}

async function updateBadge(hasUpdate) {
  try {
    await chrome.action.setBadgeText({ text: hasUpdate ? 'UPD' : '' });
    if (hasUpdate) await chrome.action.setBadgeBackgroundColor({ color: '#ff7a18' });
  } catch (_) {}
}

async function runSelfUpdate(explicitUrl) {
  if (updateInProgress) return { ok: false, error: 'Обновление уже выполняется...' };
  updateInProgress = true;

  try {
    const stored = (await chrome.storage.local.get(BL_SYNC.storageKey))[BL_SYNC.storageKey] || {};
    const url = explicitUrl || stored.updateDownloadUrl || 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip';
    const res = await sendNative({ action: 'update', url });

    if (res && res.ok) {
      await updateBadge(false);
      // Schedule clean self-reload so popup receives success confirmation first
      setTimeout(() => {
        try { chrome.runtime.reload(); } catch (_) {}
      }, 450);
      return { ok: true, version: res.version || stored.latestVersion || '' };
    }
    return res || { ok: false, error: 'Ошибка службы обновления' };
  } finally {
    updateInProgress = false;
  }
}

async function fetchDatabaseAndCheckUpdate() {
  const ts = Date.now();
  const localVersion = chrome.runtime.getManifest().version;

  try {
    const [idxRes, bedRes, verRes, pingRes] = await Promise.all([
      fetch(`${BL_SYNC.indexUrl}?t=${ts}`, { cache: 'no-store' }),
      fetch(`${BL_SYNC.bedolagaUrl}?t=${ts}`, { cache: 'no-store' }),
      fetch(`${BL_SYNC.versionUrl}?t=${ts}`, { cache: 'no-store' }),
      sendNative({ action: 'ping' }),
    ]);

    const index = idxRes.ok ? await idxRes.json() : { stats: {}, cases: [] };
    const bedRaw = bedRes.ok ? await bedRes.json() : {};
    const remoteVer = verRes.ok ? await verRes.json() : null;

    const bedolagaMap = normalizeBedolaga(bedRaw);
    const latestVersion = remoteVer?.version || localVersion;
    const hasUpdate = Boolean(remoteVer?.version && compareSemver(latestVersion, localVersion) > 0);
    const nativeUpdaterReady = Boolean(pingRes && pingRes.ok && pingRes.ready);

    await updateBadge(hasUpdate);

    const db = {
      syncedAt: ts,
      status: 'ok',
      localVersion,
      latestVersion,
      hasUpdate,
      nativeUpdaterReady,
      updateDownloadUrl: remoteVer?.downloadUrl || 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip',
      updateChangelog: Array.isArray(remoteVer?.changelog) ? remoteVer.changelog : [],
      stats: index.stats || {},
      cases: Array.isArray(index.cases) ? index.cases : [],
      bedolagaMap,
      bedolagaCount: Object.keys(bedolagaMap).length,
    };

    await chrome.storage.local.set({ [BL_SYNC.storageKey]: db });

    // If Native Updater is connected AND user enabled silent background updates -> install automatically!
    if (hasUpdate && nativeUpdaterReady) {
      const prefs = await getPrefs();
      if (prefs.autoInstall) {
        await runSelfUpdate(db.updateDownloadUrl);
      }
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
    if (!existing) {
      chrome.alarms.create(BL_SYNC.alarmName, { delayInMinutes: 1, periodInMinutes: BL_SYNC.intervalMinutes });
    }
  } catch (_) {}
}

chrome.runtime.onInstalled.addListener(() => { scheduleSync(); fetchDatabaseAndCheckUpdate(); });
chrome.runtime.onStartup.addListener(() => { scheduleSync(); fetchDatabaseAndCheckUpdate(); });
chrome.alarms.onAlarm.addListener((alarm) => { if (alarm?.name === BL_SYNC.alarmName) fetchDatabaseAndCheckUpdate(); });

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;

  if (msg.type === 'BL_GET_DB') {
    Promise.all([
      chrome.storage.local.get(BL_SYNC.storageKey),
      getPrefs(),
      sendNative({ action: 'ping' }),
    ]).then(([r, prefs, pingRes]) => {
      const db = r[BL_SYNC.storageKey] || null;
      if (db) db.nativeUpdaterReady = Boolean(pingRes && pingRes.ok && pingRes.ready);
      sendResponse({ ok: true, db, prefs, nativeUpdaterReady: Boolean(pingRes && pingRes.ok && pingRes.ready) });
    });
    return true;
  }

  if (msg.type === 'BL_SYNC_NOW') {
    fetchDatabaseAndCheckUpdate().then(async (db) => {
      const prefs = await getPrefs();
      sendResponse({ ok: db.status === 'ok', db, prefs, nativeUpdaterReady: Boolean(db.nativeUpdaterReady) });
    });
    return true;
  }

  if (msg.type === 'BL_RUN_SELF_UPDATE') {
    runSelfUpdate(msg.url).then((res) => sendResponse(res));
    return true;
  }

  if (msg.type === 'BL_SET_PREFS') {
    getPrefs().then(async (prev) => {
      const next = { ...prev, ...(msg.prefs || {}) };
      await chrome.storage.local.set({ [BL_SYNC.prefsKey]: next });
      sendResponse({ ok: true, prefs: next });
    });
    return true;
  }

  return false;
});
