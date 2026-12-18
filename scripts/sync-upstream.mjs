#!/usr/bin/env node
/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Multi-Source External Blacklist Aggregator v6.7.43
 *  Fetches BEDOLAGA-DEV/VPN-BLACKLIST + ANY third-party TXT/CSV/JSON sources
 *  configured in data/config.json -> externalSources[]
 *  Supports targeted single-source sync (SYNC_SOURCE_ID) & forced timestamp refresh (FORCE_SYNC=1).
 * ============================================================================
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const CONFIG_PATH = path.join(ROOT, 'data', 'config.json');
const CASES_DIR = path.join(ROOT, 'data', 'cases');
const UNBANS_PATH = path.join(ROOT, 'data', 'unbans.json');
const FEEDS_DIR = path.join(ROOT, 'feeds');
const BEDOLAGA_TXT_PATH = path.join(FEEDS_DIR, 'bedolaga-upstream.txt');
const BEDOLAGA_JSON_PATH = path.join(FEEDS_DIR, 'bedolaga-upstream.json');
const EXTERNAL_JSON_PATH = path.join(FEEDS_DIR, 'external-sources.json');
const EXTERNAL_TXT_PATH = path.join(FEEDS_DIR, 'external-merged.txt');

const TARGET_SOURCE_ID = String(process.env.SYNC_SOURCE_ID || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
const FORCE_SYNC = /^(1|true|yes)$/i.test(String(process.env.FORCE_SYNC || '').trim());

fs.mkdirSync(FEEDS_DIR, { recursive: true });

function loadUnbannedIdSet() {
  const out = new Set();
  if (fs.existsSync(CASES_DIR)) {
    for (const fn of fs.readdirSync(CASES_DIR)) {
      if (!fn.endsWith('.json') || fn.startsWith('.')) continue;
      const c = readJson(path.join(CASES_DIR, fn), null);
      if (!c || c.status !== 'UNBANNED') continue;
      const ids = [c.telegramId, ...(Array.isArray(c.telegramIds) ? c.telegramIds : [])];
      for (const rawId of ids) {
        const clean = String(rawId || '').replace(/\D/g, '');
        if (/^\d{5,15}$/.test(clean)) out.add(clean);
      }
    }
  }
  const unbans = readJson(UNBANS_PATH, { entries: {} });
  for (const rawId of Object.keys(unbans?.entries || {})) {
    const clean = String(rawId || '').replace(/\D/g, '');
    if (/^\d{5,15}$/.test(clean)) out.add(clean);
  }
  return out;
}

function readJson(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return fallback;
  }
}

function stripDynamicTimestampsTxt(str) {
  return String(str || '').replace(/\|\s*Обновлено \(UTC\):\s*[^\n]+/g, '| Обновлено (UTC): <TS>');
}

function writeTextIfChanged(filePath, content, force = false) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (!force) {
    try {
      const prev = fs.readFileSync(filePath, 'utf8');
      if (stripDynamicTimestampsTxt(prev) === stripDynamicTimestampsTxt(content)) return false;
    } catch {}
  }
  fs.writeFileSync(filePath, content, 'utf8');
  return true;
}

function stripDynamicTimestampsJson(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(stripDynamicTimestampsJson);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'generatedAt' || k === 'syncedAt' || k === 'bedolagaSyncedAt') continue;
    out[k] = stripDynamicTimestampsJson(v);
  }
  return out;
}

function writeJsonIfChanged(filePath, data, force = false) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (!force) {
    try {
      const prev = JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
      if (JSON.stringify(stripDynamicTimestampsJson(prev)) === JSON.stringify(stripDynamicTimestampsJson(data))) {
        return false;
      }
    } catch {}
  }
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  return true;
}

function cleanSingleLine(str, maxLen = 180) {
  const s = String(str || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
}

function normalizeFetchUrl(rawUrl) {
  const u = String(rawUrl || '').trim();
  const ghBlob = u.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i);
  if (ghBlob) return `https://raw.githubusercontent.com/${ghBlob[1]}/${ghBlob[2]}/${ghBlob[3]}`;
  return u;
}

function parseTextLines(rawText, defaultReason) {
  const map = new Map();
  for (const rawLine of String(rawText || '').split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) continue;
    const m = trimmed.match(/^["']?(\d{5,15})["']?(?:\s*(?:#|[-—|:;,]|\s)\s*(.*))?$/);
    if (!m) continue;
    const id = m[1];
    const reason = cleanSingleLine((m[2] || '').replace(/^#+\s*/, '').replace(/^["']|["']$/g, ''));
    if (!map.has(id) || (!map.get(id) && reason)) map.set(id, reason || defaultReason);
  }
  return map;
}

function parseAnyBlacklistPayload(rawText, sourceName) {
  const defaultReason = `Бан из ${sourceName}`;
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return new Map();

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed.replace(/^\uFEFF/, ''));
      const map = new Map();
      const add = (idRaw, rRaw) => {
        const id = String(idRaw || '').replace(/\D/g, '');
        if (!/^\d{5,15}$/.test(id)) return;
        const reason = cleanSingleLine(rRaw || '') || defaultReason;
        if (!map.has(id) || (map.get(id) === defaultReason && reason !== defaultReason)) map.set(id, reason);
      };

      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === 'string' || typeof item === 'number') add(item, '');
          else if (item && typeof item === 'object') add(item.telegramId || item.telegram_id || item.tg_id || item.user_id || item.id, item.reason || item.note || item.description || '');
        }
        return map;
      }

      if (parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed.entries)) {
          for (const e of parsed.entries) { if (e && typeof e === 'object') add(e.telegramId || e.telegram_id || e.id, e.reason || e.summary || ''); }
          return map;
        }
        if (Array.isArray(parsed.ids)) {
          for (const id of parsed.ids) add(id, '');
          return map;
        }
        if (Array.isArray(parsed.users)) {
          for (const u of parsed.users) {
            if (typeof u === 'string' || typeof u === 'number') add(u, '');
            else if (u && typeof u === 'object') add(u.telegramId || u.telegram_id || u.id, u.reason || '');
          }
          return map;
        }
        for (const [k, v] of Object.entries(parsed)) {
          if (/^\d{5,15}$/.test(String(k).trim())) add(k, typeof v === 'string' ? v : (v?.reason || ''));
        }
        return map;
      }
    } catch {}
  }

  return parseTextLines(rawText, defaultReason);
}

function getConfiguredSources(config) {
  if (Array.isArray(config?.externalSources)) {
    return config.externalSources.slice();
  }
  return [{
    id: 'bedolaga',
    name: config.upstreamRepo || 'BEDOLAGA-DEV/VPN-BLACKLIST',
    url: config.upstreamBlacklistUrl || 'https://raw.githubusercontent.com/BEDOLAGA-DEV/VPN-BLACKLIST/main/blacklist.txt',
    repoUrl: `https://github.com/${config.upstreamRepo || 'BEDOLAGA-DEV/VPN-BLACKLIST'}`,
    format: 'auto',
    enabled: true,
    system: true,
  }];
}

function restoreSourceFromCache(prevExternal, srcId, srcName, combinedEntries) {
  let restored = 0;
  for (const [id, entry] of Object.entries(prevExternal?.entries || {})) {
    const matchSrc = (entry.sources || []).find((s) => String(s.id || '').toLowerCase() === srcId);
    if (matchSrc) {
      restored += 1;
      const item = { id: srcId, name: srcName, reason: matchSrc.reason || entry.reason || `Бан из ${srcName}` };
      if (!combinedEntries.has(id)) combinedEntries.set(id, { reason: item.reason, sources: [item] });
      else {
        const cur = combinedEntries.get(id);
        if (!cur.sources.some((s) => s.id === srcId)) cur.sources.push(item);
        if ((!cur.reason || cur.reason.startsWith('Бан из ')) && item.reason && !item.reason.startsWith('Бан из ')) cur.reason = item.reason;
      }
    }
  }
  return restored;
}

async function run() {
  const config = readJson(CONFIG_PATH, {});
  const sources = getConfiguredSources(config);
  const prevExternal = readJson(EXTERNAL_JSON_PATH, { sources: [], entries: {} });
  const prevReportsById = new Map((Array.isArray(prevExternal?.sources) ? prevExternal.sources : []).map((s) => [String(s.id || '').toLowerCase(), s]));
  const nowIso = new Date().toISOString();

  const sourceReports = [];
  const combinedEntries = new Map();
  let bedolagaMap = null;

  for (const src of sources) {
    const srcId = String(src.id || 'ext').toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const srcName = String(src.name || srcId);
    const fetchUrl = normalizeFetchUrl(src.url);
    const prevRep = prevReportsById.get(srcId);

    if (src.enabled === false) {
      sourceReports.push({ id: srcId, name: srcName, url: src.url, repoUrl: src.repoUrl || '', author: String(src.author || '').trim(), contact: String(src.contact || '').trim(), enabled: false, status: 'disabled', count: 0, syncedAt: prevRep?.syncedAt || null });
      continue;
    }

    // Targeted single-source sync: preserve untouched sources from cache cleanly!
    if (TARGET_SOURCE_ID && srcId !== TARGET_SOURCE_ID && prevRep) {
      const cachedCount = restoreSourceFromCache(prevExternal, srcId, srcName, combinedEntries);
      sourceReports.push({
        id: srcId,
        name: srcName,
        url: src.url,
        repoUrl: src.repoUrl || '',
        author: String(src.author || '').trim(),
        contact: String(src.contact || '').trim(),
        enabled: true,
        status: prevRep.status || 'ok',
        ...(prevRep.error ? { error: prevRep.error } : {}),
        count: cachedCount,
        syncedAt: prevRep.syncedAt || null,
      });
      console.log(`Kept cached source [${srcId}] (${cachedCount} entries) while refreshing only [${TARGET_SOURCE_ID}].`);
      continue;
    }

    if (!/^https?:\/\//i.test(fetchUrl)) {
      sourceReports.push({ id: srcId, name: srcName, url: src.url, repoUrl: src.repoUrl || '', author: String(src.author || '').trim(), contact: String(src.contact || '').trim(), enabled: true, status: 'error', error: 'Invalid URL', count: 0, syncedAt: null });
      continue;
    }

    console.log(`Fetching external source [${srcId}] ${srcName} from ${fetchUrl}...`);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      const res = await fetch(fetchUrl, { signal: controller.signal, headers: { 'User-Agent': 'DonMatteo-VPN-Blacklist-Sync/6.7.43', 'Cache-Control': 'no-cache' } });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const map = parseAnyBlacklistPayload(await res.text(), srcName);
      if (srcId === 'bedolaga') bedolagaMap = map;

      for (const [id, reason] of map.entries()) {
        if (!combinedEntries.has(id)) {
          combinedEntries.set(id, { reason, sources: [{ id: srcId, name: srcName, reason }] });
        } else {
          const cur = combinedEntries.get(id);
          if (!cur.sources.some((s) => s.id === srcId)) cur.sources.push({ id: srcId, name: srcName, reason });
          if ((!cur.reason || cur.reason.startsWith('Бан из ')) && reason && !reason.startsWith('Бан из ')) cur.reason = reason;
        }
      }

      sourceReports.push({ id: srcId, name: srcName, url: src.url, repoUrl: src.repoUrl || '', author: String(src.author || '').trim(), contact: String(src.contact || '').trim(), enabled: true, status: 'ok', count: map.size, syncedAt: nowIso });
      console.log(`  -> OK [${srcId}]: ${map.size} entries.`);
    } catch (err) {
      console.warn(`  -> WARN [${srcId}] failed: ${err.message}. Keeping previous cache.`);
      const restored = restoreSourceFromCache(prevExternal, srcId, srcName, combinedEntries);
      sourceReports.push({ id: srcId, name: srcName, url: src.url, repoUrl: src.repoUrl || '', author: String(src.author || '').trim(), contact: String(src.contact || '').trim(), enabled: true, status: 'error', error: err.message, count: restored, syncedAt: prevRep?.syncedAt || null });
    }
  }

  if (bedolagaMap && bedolagaMap.size > 0) {
    const bedSorted = Array.from(bedolagaMap.keys()).sort((a, b) => Number(a) - Number(b));
    writeTextIfChanged(BEDOLAGA_TXT_PATH, [
      '# DonMatteo Eco System — VPN Blacklist — Зеркало BEDOLAGA-DEV/VPN-BLACKLIST',
      '# Источник: https://github.com/BEDOLAGA-DEV/VPN-BLACKLIST/blob/main/blacklist.txt',
      `# Записей: ${bedSorted.length} | Обновлено (UTC): ${nowIso}`,
      '# Формат: <telegram_id> # <причина бана>',
      ...bedSorted.map((id) => `${id} # ${bedolagaMap.get(id) || 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST'}`),
      '',
    ].join('\n'), FORCE_SYNC);

    const flatBed = {};
    for (const id of bedSorted) flatBed[id] = bedolagaMap.get(id) || 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST';
    writeJsonIfChanged(BEDOLAGA_JSON_PATH, flatBed, FORCE_SYNC);
  }

  const sortedCombined = Array.from(combinedEntries.keys()).sort((a, b) => Number(a) - Number(b));
  const entriesObj = {};
  for (const id of sortedCombined) entriesObj[id] = combinedEntries.get(id);

  writeJsonIfChanged(EXTERNAL_JSON_PATH, {
    generatedAt: nowIso,
    totalUnique: sortedCombined.length,
    sources: sourceReports,
    entries: entriesObj,
  }, FORCE_SYNC);

  const unbannedSet = loadUnbannedIdSet();
  const activeCombined = sortedCombined.filter((id) => !unbannedSet.has(id));
  const excludedCnt = sortedCombined.length - activeCombined.length;
  writeTextIfChanged(EXTERNAL_TXT_PATH, [
    '# DonMatteo Eco System — VPN Blacklist — Объединённый реестр всех внешних источников (за вычетом разбаненных)',
    `# Подключено источников: ${sourceReports.filter((s) => s.enabled).length} | Активных ID: ${activeCombined.length}${excludedCnt > 0 ? ` (исключено разбанами: ${excludedCnt})` : ''} | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # [Источник] <причина бана>',
    ...activeCombined.map((id) => {
      const entry = combinedEntries.get(id);
      const srcTag = (entry.sources || []).map((s) => s.name).join(' + ');
      return `${id} # [${srcTag}] ${entry.reason}`;
    }),
    '',
  ].join('\n'), FORCE_SYNC);

  console.log(`Synced ${sourceReports.filter((s) => s.enabled).length} external source(s): ${sortedCombined.length} unique entries total (force=${FORCE_SYNC}, target=${TARGET_SOURCE_ID || 'all'}).`);
}

run().catch((err) => {
  console.error('External sync failed:', err.message);
  process.exit(1);
});
