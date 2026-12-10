'use strict';

const BL_SYNC = Object.freeze({
  indexUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/data/index.json',
  bedolagaUrl: 'https://raw.githubusercontent.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/main/feeds/bedolaga-upstream.json',
  storageKey: 'dm_vpn_blacklist_db_v1',
  alarmName: 'dm_vpn_blacklist_sync_alarm',
  intervalMinutes: 30,
});

async function fetchDatabase() {
  const ts = Date.now();
  try {
    const [idxRes, bedRes] = await Promise.all([
      fetch(`${BL_SYNC.indexUrl}?t=${ts}`, { cache: 'no-store' }),
      fetch(`${BL_SYNC.bedolagaUrl}?t=${ts}`, { cache: 'no-store' }),
    ]);

    const index = idxRes.ok ? await idxRes.json() : { stats: {}, cases: [] };
    const bedolaga = bedRes.ok ? await bedRes.json() : { count: 0, ids: [] };

    const db = {
      syncedAt: ts,
      status: 'ok',
      stats: index.stats || {},
      cases: Array.isArray(index.cases) ? index.cases : [],
      bedolagaIds: Array.isArray(bedolaga.ids) ? bedolaga.ids : [],
      bedolagaCount: bedolaga.count || 0,
    };

    await chrome.storage.local.set({ [BL_SYNC.storageKey]: db });
    return db;
  } catch (err) {
    const prev = (await chrome.storage.local.get(BL_SYNC.storageKey))[BL_SYNC.storageKey] || {};
    return { ...prev, status: 'error', error: err?.message || 'Sync error' };
  }
}

async function scheduleSync() {
  try {
    const existing = await chrome.alarms.get(BL_SYNC.alarmName);
    if (!existing) {
      chrome.alarms.create(BL_SYNC.alarmName, {
        delayInMinutes: 1,
        periodInMinutes: BL_SYNC.intervalMinutes,
      });
    }
  } catch (_) {}
}

chrome.runtime.onInstalled.addListener(() => {
  scheduleSync();
  fetchDatabase();
});

chrome.runtime.onStartup.addListener(() => {
  scheduleSync();
  fetchDatabase();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm && alarm.name === BL_SYNC.alarmName) {
    fetchDatabase();
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;
  if (msg.type === 'BL_GET_DB') {
    chrome.storage.local.get(BL_SYNC.storageKey).then((r) => {
      sendResponse({ ok: true, db: r[BL_SYNC.storageKey] || null });
    });
    return true;
  }
  if (msg.type === 'BL_SYNC_NOW') {
    fetchDatabase().then((db) => sendResponse({ ok: db.status === 'ok', db }));
    return true;
  }
  return false;
});
