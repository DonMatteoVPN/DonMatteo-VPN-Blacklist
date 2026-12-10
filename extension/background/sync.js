'use strict';

const BL_SYNC = Object.freeze({
  indexUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/data/index.json',
  bedolagaUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/feeds/bedolaga-upstream.json',
  versionUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/extension/version.json',
  storageKey: 'dm_vpn_blacklist_db_v3',
  alarmName: 'dm_vpn_blacklist_sync_alarm',
  intervalMinutes: 15,
});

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

async function updateBadge(hasUpdate) {
  try {
    await chrome.action.setBadgeText({ text: hasUpdate ? 'UPD' : '' });
    if (hasUpdate) await chrome.action.setBadgeBackgroundColor({ color: '#ff7a18' });
  } catch (_) {}
}

async function fetchDatabaseAndCheckUpdate() {
  const ts = Date.now();
  const localVersion = chrome.runtime.getManifest().version;

  try {
    const [idxRes, bedRes, verRes] = await Promise.all([
      fetch(`${BL_SYNC.indexUrl}?t=${ts}`, { cache: 'no-store' }),
      fetch(`${BL_SYNC.bedolagaUrl}?t=${ts}`, { cache: 'no-store' }),
      fetch(`${BL_SYNC.versionUrl}?t=${ts}`, { cache: 'no-store' }),
    ]);

    const index = idxRes.ok ? await idxRes.json() : { stats: {}, cases: [] };
    const bedRaw = bedRes.ok ? await bedRes.json() : {};
    const remoteVer = verRes.ok ? await verRes.json() : null;

    const bedolagaMap = normalizeBedolaga(bedRaw);
    const latestVersion = remoteVer?.version || localVersion;
    const hasUpdate = Boolean(remoteVer?.version && compareSemver(latestVersion, localVersion) > 0);

    await updateBadge(hasUpdate);

    const db = {
      syncedAt: ts,
      status: 'ok',
      localVersion,
      latestVersion,
      hasUpdate,
      updateDownloadUrl: remoteVer?.downloadUrl || 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip',
      updateChangelog: Array.isArray(remoteVer?.changelog) ? remoteVer.changelog : [],
      stats: index.stats || {},
      cases: Array.isArray(index.cases) ? index.cases : [],
      bedolagaMap,
      bedolagaCount: Object.keys(bedolagaMap).length,
    };

    await chrome.storage.local.set({ [BL_SYNC.storageKey]: db });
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
    chrome.storage.local.get(BL_SYNC.storageKey).then((r) => sendResponse({ ok: true, db: r[BL_SYNC.storageKey] || null }));
    return true;
  }
  if (msg.type === 'BL_SYNC_NOW') {
    fetchDatabaseAndCheckUpdate().then((db) => sendResponse({ ok: db.status === 'ok', db }));
    return true;
  }
  return false;
});
