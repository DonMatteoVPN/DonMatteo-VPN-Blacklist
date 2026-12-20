#!/usr/bin/env node
/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Multi-Source External Blacklist Aggregator v7.0.0
 *  Fetches BEDOLAGA-DEV/VPN-BLACKLIST + ANY third-party TXT/CSV/JSON sources
 *  configured in data/config.json -> externalSources[]
 *
 *  v7.0.0:
 *   - Trust Tiers per source (`verified` | `unverified`)
 *   - Per-source quality metrics (justifiedPct, proofUrlPct)
 *   - System Whitelist exclusion (777000, 1087968824, 136817688, 42777, admin-editable)
 *   - Consensus calculation (sourceCount >= externalPolicy.consensusMinSources)
 *   - Split Unban scopes (`all` vs `verified_only`)
 *   - Outputs feeds/external-sources.json, feeds/external-merged.txt (verified),
 *     and feeds/external-unverified.txt (unverified active)
 * ============================================================================
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const CONFIG_PATH = path.join(ROOT, 'data', 'config.json');
const CASES_DIR = path.join(ROOT, 'data', 'cases');
const UNBANS_PATH = path.join(ROOT, 'data', 'unbans.json');
const FEEDS_DIR = path.join(ROOT, 'feeds');
const BEDOLAGA_TXT_PATH = path.join(FEEDS_DIR, 'bedolaga-upstream.txt');
const BEDOLAGA_JSON_PATH = path.join(FEEDS_DIR, 'bedolaga-upstream.json');
const EXTERNAL_JSON_PATH = path.join(FEEDS_DIR, 'external-sources.json');
const EXTERNAL_TXT_PATH = path.join(FEEDS_DIR, 'external-merged.txt');
const EXTERNAL_UNVERIFIED_TXT_PATH = path.join(FEEDS_DIR, 'external-unverified.txt');

const TARGET_SOURCE_ID = String(process.env.SYNC_SOURCE_ID || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
const BYPASS_QUARANTINE_SOURCE = String(process.env.BYPASS_QUARANTINE_SOURCE || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
const FORCE_SYNC = /^(1|true|yes)$/i.test(String(process.env.FORCE_SYNC || '').trim());
const OFFLINE_REBUILD = /^(1|true|yes)$/i.test(String(process.env.OFFLINE_REBUILD || '').trim());
const INDEX_PATH = path.join(ROOT, 'data', 'index.json');

async function dispatchWebhooks(config, eventName, data) {
  const list = Array.isArray(config?.webhooks) ? config.webhooks : [];
  for (const wh of list) {
    if (!wh || wh.enabled === false || !/^https?:\/\//i.test(String(wh.url || ''))) continue;
    if (Array.isArray(wh.events) && wh.events.length && !wh.events.includes(eventName) && !wh.events.includes('*')) continue;
    try {
      const bodyStr = JSON.stringify({ event: eventName, at: new Date().toISOString(), data });
      const headers = { 'Content-Type': 'application/json', 'X-DM-Event': eventName };
      if (wh.secret) {
        headers['X-DM-Signature-256'] = `sha256=${crypto.createHmac('sha256', String(wh.secret)).update(bodyStr).digest('hex')}`;
      }
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 5000);
      await fetch(String(wh.url), { method: 'POST', headers, body: bodyStr, signal: ctrl.signal });
      clearTimeout(t);
    } catch {}
  }
}

fs.mkdirSync(FEEDS_DIR, { recursive: true });

function readJson(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return fallback;
  }
}

function getSystemWhitelistSet(config) {
  const out = new Set();
  const list = Array.isArray(config?.systemWhitelist) ? config.systemWhitelist : [];
  for (const item of list) {
    const clean = String(typeof item === 'object' ? item?.id : item || '').replace(/\D/g, '');
    if (/^\d{4,15}$/.test(clean)) out.add(clean);
  }
  return out;
}

function getConsensusMinSources(config) {
  const n = Number(config?.externalPolicy?.consensusMinSources);
  return Number.isFinite(n) && n >= 2 ? Math.floor(n) : 2;
}

function normalizeTrustTier(raw) {
  return String(raw || '').toLowerCase() === 'verified' ? 'verified' : 'unverified';
}

function classifyUnbanScope(rec, whitelistSet, id) {
  if (whitelistSet.has(String(id))) return 'all';
  if (rec?.scope === 'verified_only' || rec?.scope === 'all') return rec.scope;
  const r = String(rec?.reason || '');
  if (/без доказательств|доказательств нет|ссылка не выдает доказательств|необоснован/i.test(r)) return 'verified_only';
  return 'all';
}

function loadUnbanScopes(config) {
  const whitelistSet = getSystemWhitelistSet(config);
  const allUnbanned = new Set();
  const verifiedOnlyUnbanned = new Set();

  if (fs.existsSync(CASES_DIR)) {
    for (const fn of fs.readdirSync(CASES_DIR)) {
      if (!fn.endsWith('.json') || fn.startsWith('.')) continue;
      const c = readJson(path.join(CASES_DIR, fn), null);
      if (!c || c.status !== 'UNBANNED') continue;
      const ids = [c.telegramId, ...(Array.isArray(c.telegramIds) ? c.telegramIds : [])];
      for (const rawId of ids) {
        const clean = String(rawId || '').replace(/\D/g, '');
        if (/^\d{5,15}$/.test(clean)) allUnbanned.add(clean);
      }
    }
  }
  const unbans = readJson(UNBANS_PATH, { entries: {} });
  for (const [rawId, rec] of Object.entries(unbans?.entries || {})) {
    const clean = String(rawId || '').replace(/\D/g, '');
    if (!/^\d{5,15}$/.test(clean)) continue;
    const scope = classifyUnbanScope(rec, whitelistSet, clean);
    if (scope === 'all') allUnbanned.add(clean);
    else verifiedOnlyUnbanned.add(clean);
  }
  return { whitelistSet, allUnbanned, verifiedOnlyUnbanned };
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

function isWeakReason(reason) {
  const s = String(reason || '').replace(/https?:\/\/\S+/gi, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return true;
  if (s.length < 4) return true;
  if (/^(бан из |внешний чёрный список|внешний черный список|занесен в черный список|без причины|n\/a|-|—)/i.test(s)) return true;
  return false;
}

function computeQualityStats(map) {
  const total = map.size;
  let justifiedCount = 0;
  let withProofUrlCount = 0;
  for (const reason of map.values()) {
    if (!isWeakReason(reason)) justifiedCount += 1;
    if (/https?:\/\/\S+/i.test(String(reason || ''))) withProofUrlCount += 1;
  }
  return {
    total,
    justifiedCount,
    justifiedPct: total ? Math.round((justifiedCount / total) * 100) : 0,
    withProofUrlCount,
    proofUrlPct: total ? Math.round((withProofUrlCount / total) * 100) : 0,
  };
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
    trustTier: 'unverified',
    enabled: true,
    system: true,
  }];
}

function restoreSourceFromCache(prevExternal, srcId, srcName, trustTier, combinedEntries, whitelistSet) {
  const srcMap = new Map();
  for (const [id, entry] of Object.entries(prevExternal?.entries || {})) {
    const cleanId = String(id || '').replace(/\D/g, '');
    if (!/^\d{5,15}$/.test(cleanId) || whitelistSet.has(cleanId)) continue;
    const matchSrc = (entry.sources || []).find((s) => String(s.id || '').toLowerCase() === srcId);
    if (matchSrc) {
      const reason = matchSrc.reason || entry.reason || `Бан из ${srcName}`;
      srcMap.set(cleanId, reason);
      const item = { id: srcId, name: srcName, reason, trustTier };
      if (!combinedEntries.has(cleanId)) {
        combinedEntries.set(cleanId, { reason, sources: [item] });
      } else {
        const cur = combinedEntries.get(cleanId);
        if (!cur.sources.some((s) => s.id === srcId)) cur.sources.push(item);
        if ((!cur.reason || cur.reason.startsWith('Бан из ')) && reason && !reason.startsWith('Бан из ')) cur.reason = reason;
      }
    }
  }
  return srcMap;
}

async function run() {
  const config = readJson(CONFIG_PATH, {});
  const sources = getConfiguredSources(config);
  const { whitelistSet, allUnbanned, verifiedOnlyUnbanned } = loadUnbanScopes(config);
  const consensusMin = getConsensusMinSources(config);
  const prevExternal = readJson(EXTERNAL_JSON_PATH, { sources: [], entries: {} });
  const prevReportsById = new Map((Array.isArray(prevExternal?.sources) ? prevExternal.sources : []).map((s) => [String(s.id || '').toLowerCase(), s]));
  const nowIso = new Date().toISOString();

  const sourceReports = [];
  const combinedEntries = new Map();
  let bedolagaMap = null;

  for (const src of sources) {
    const srcId = String(src.id || 'ext').toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const srcName = String(src.name || srcId);
    const trustTier = normalizeTrustTier(src.trustTier);
    const fetchUrl = normalizeFetchUrl(src.url);
    const prevRep = prevReportsById.get(srcId);

    if (src.enabled === false) {
      sourceReports.push({
        id: srcId, name: srcName, url: src.url, repoUrl: src.repoUrl || '',
        author: String(src.author || '').trim(), contact: String(src.contact || '').trim(),
        trustTier, enabled: false, status: 'disabled', count: 0,
        quality: { total: 0, justifiedCount: 0, justifiedPct: 0, withProofUrlCount: 0, proofUrlPct: 0 },
        syncedAt: prevRep?.syncedAt || null,
      });
      continue;
    }

    if (OFFLINE_REBUILD || (TARGET_SOURCE_ID && srcId !== TARGET_SOURCE_ID && prevRep)) {
      const restoredMap = restoreSourceFromCache(prevExternal, srcId, srcName, trustTier, combinedEntries, whitelistSet);
      const q = computeQualityStats(restoredMap);
      sourceReports.push({
        id: srcId, name: srcName, url: src.url, repoUrl: src.repoUrl || '',
        author: String(src.author || '').trim(), contact: String(src.contact || '').trim(),
        trustTier, enabled: true, status: prevRep?.status || 'ok',
        ...(prevRep?.error ? { error: prevRep.error } : {}),
        count: restoredMap.size, quality: q, syncedAt: prevRep?.syncedAt || nowIso,
      });
      if (!OFFLINE_REBUILD) {
        console.log(`Kept cached source [${srcId}] (${restoredMap.size} entries, tier=${trustTier}) while refreshing only [${TARGET_SOURCE_ID}].`);
      }
      continue;
    }

    if (!/^https?:\/\//i.test(fetchUrl)) {
      sourceReports.push({
        id: srcId, name: srcName, url: src.url, repoUrl: src.repoUrl || '',
        author: String(src.author || '').trim(), contact: String(src.contact || '').trim(),
        trustTier, enabled: true, status: 'error', error: 'Invalid URL', count: 0,
        quality: { total: 0, justifiedCount: 0, justifiedPct: 0, withProofUrlCount: 0, proofUrlPct: 0 },
        syncedAt: null,
      });
      continue;
    }

    console.log(`Fetching external source [${srcId}] ${srcName} (${trustTier}) from ${fetchUrl}...`);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      const res = await fetch(fetchUrl, { signal: controller.signal, headers: { 'User-Agent': 'DonMatteo-VPN-Blacklist-Sync/7.0.0', 'Cache-Control': 'no-cache' } });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const rawMap = parseAnyBlacklistPayload(await res.text(), srcName);
      const map = new Map();
      for (const [id, reason] of rawMap.entries()) {
        if (whitelistSet.has(id)) continue;
        map.set(id, reason);
      }

      // Anti-Poisoning Quarantine check
      const pol = config?.externalPolicy || {};
      const antiPoisonOn = pol.antiPoisonEnabled !== false && pol.quarantineOnSpike !== false;
      const maxDeltaAbs = Math.max(10, Number(pol.maxDeltaAbs ?? 250));
      const maxDeltaPct = Math.max(5, Number(pol.maxDeltaPct ?? 50));
      const prevCount = Number(prevRep?.count || 0);
      const delta = map.size - prevCount;
      const deltaPct = prevCount > 0 ? Math.round((delta / prevCount) * 100) : 0;

      if (antiPoisonOn && prevCount >= 20 && BYPASS_QUARANTINE_SOURCE !== srcId && delta > maxDeltaAbs && deltaPct > maxDeltaPct) {
        const quarantine = {
          reason: `Резкий скачок записей (+${delta} / +${deltaPct}%)`,
          prevCount,
          incomingCount: map.size,
          delta,
          deltaPct,
          detectedAt: nowIso,
        };
        console.warn(`  -> QUARANTINED [${srcId}]: ${quarantine.reason}. Keeping safe cache (${prevCount}).`);
        const restoredMap = restoreSourceFromCache(prevExternal, srcId, srcName, trustTier, combinedEntries, whitelistSet);
        const q = computeQualityStats(restoredMap);
        sourceReports.push({
          id: srcId, name: srcName, url: src.url, repoUrl: src.repoUrl || '',
          author: String(src.author || '').trim(), contact: String(src.contact || '').trim(),
          trustTier, enabled: true, status: 'quarantined', quarantine,
          count: restoredMap.size, quality: q, syncedAt: prevRep?.syncedAt || nowIso,
        });
        await dispatchWebhooks(config, 'sourceQuarantined', { sourceId: srcId, sourceName: srcName, quarantine });
        continue;
      }

      if (srcId === 'bedolaga') bedolagaMap = map;

      for (const [id, reason] of map.entries()) {
        const item = { id: srcId, name: srcName, reason, trustTier };
        if (!combinedEntries.has(id)) {
          combinedEntries.set(id, { reason, sources: [item] });
        } else {
          const cur = combinedEntries.get(id);
          if (!cur.sources.some((s) => s.id === srcId)) cur.sources.push(item);
          if ((!cur.reason || cur.reason.startsWith('Бан из ')) && reason && !reason.startsWith('Бан из ')) cur.reason = reason;
        }
      }

      const q = computeQualityStats(map);
      sourceReports.push({
        id: srcId, name: srcName, url: src.url, repoUrl: src.repoUrl || '',
        author: String(src.author || '').trim(), contact: String(src.contact || '').trim(),
        trustTier, enabled: true, status: 'ok', count: map.size, quality: q, syncedAt: nowIso,
      });
      console.log(`  -> OK [${srcId}] (${trustTier}): ${map.size} entries (justified=${q.justifiedPct}%, proofUrl=${q.proofUrlPct}%).`);
    } catch (err) {
      console.warn(`  -> WARN [${srcId}] failed: ${err.message}. Keeping previous cache.`);
      const restoredMap = restoreSourceFromCache(prevExternal, srcId, srcName, trustTier, combinedEntries, whitelistSet);
      const q = computeQualityStats(restoredMap);
      sourceReports.push({
        id: srcId, name: srcName, url: src.url, repoUrl: src.repoUrl || '',
        author: String(src.author || '').trim(), contact: String(src.contact || '').trim(),
        trustTier, enabled: true, status: 'error', error: err.message, count: restoredMap.size,
        quality: q, syncedAt: prevRep?.syncedAt || null,
      });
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
  let verifiedUnique = 0;
  let unverifiedUnique = 0;
  let consensusUnique = 0;
  for (const id of sortedCombined) {
    const cur = combinedEntries.get(id);
    const verifiedSources = cur.sources.filter((s) => s.trustTier === 'verified').map((s) => s.name);
    const unverifiedSources = cur.sources.filter((s) => s.trustTier !== 'verified').map((s) => s.name);
    const allSources = cur.sources.map((s) => s.name);
    const sourceCount = new Set(cur.sources.map((s) => s.id)).size;
    const trustTier = verifiedSources.length > 0 ? 'verified' : 'unverified';
    const consensus = sourceCount >= consensusMin;
    if (trustTier === 'verified') verifiedUnique += 1; else unverifiedUnique += 1;
    if (consensus) consensusUnique += 1;
    entriesObj[id] = {
      reason: cur.reason,
      sources: cur.sources,
      verifiedSources,
      unverifiedSources,
      allSources,
      sourceCount,
      trustTier,
      consensus,
    };
  }

  // Per-source Health / Reputation Score
  const idxData = readJson(INDEX_PATH, { cases: [] });
  const unbansFull = readJson(UNBANS_PATH, { entries: {} });
  const dmBannedSet = new Set();
  const dmAcquittedSet = new Set();
  const dmPardonedSet = new Set();
  for (const c of (Array.isArray(idxData?.cases) ? idxData.cases : [])) {
    const cIds = [String(c.telegramId || ''), ...(Array.isArray(c.telegramIds) ? c.telegramIds.map(String) : [])].filter(Boolean);
    if (c.status === 'BANNED' || c.status === 'APPEALED') cIds.forEach((x) => dmBannedSet.add(x));
    else if (c.status === 'UNBANNED') {
      if (c.unbanReasonType === 'acquitted') cIds.forEach((x) => dmAcquittedSet.add(x));
      else cIds.forEach((x) => dmPardonedSet.add(x));
    }
  }
  for (const [uid, rec] of Object.entries(unbansFull?.entries || {})) {
    if (rec?.unbanType === 'acquitted') dmAcquittedSet.add(String(uid));
    else if (rec?.unbanType === 'pardoned') dmPardonedSet.add(String(uid));
  }
  for (const rep of sourceReports) {
    const sid = String(rep.id || '').toLowerCase();
    let confirmedByDonMatteo = 0;
    let acquittedCount = 0;
    let pardonedCount = 0;
    let overlapCount = 0;
    let srcTotal = 0;
    for (const [id, ent] of Object.entries(entriesObj)) {
      if (!(ent.sources || []).some((s) => String(s.id || '').toLowerCase() === sid)) continue;
      srcTotal += 1;
      if (dmBannedSet.has(id)) confirmedByDonMatteo += 1;
      if (dmAcquittedSet.has(id)) acquittedCount += 1;
      if (dmPardonedSet.has(id)) pardonedCount += 1;
      if (ent.sourceCount >= 2) overlapCount += 1;
    }
    const q = rep.quality || { justifiedPct: 0, proofUrlPct: 0 };
    const overlapPct = srcTotal > 0 ? Math.round((overlapCount / srcTotal) * 100) : 0;
    const acquittedPct = srcTotal > 0 ? Math.round((acquittedCount / srcTotal) * 100) : 0;
    const rawScore = Math.round(q.justifiedPct * 0.4 + q.proofUrlPct * 0.4 + Math.min(20, (confirmedByDonMatteo * 5) + (overlapPct * 0.2))) - Math.min(40, Math.round(acquittedPct * 2));
    const score = Math.max(0, Math.min(100, rawScore));
    const grade = score >= 85 ? 'A' : (score >= 65 ? 'B' : (score >= 45 ? 'C' : 'D'));
    rep.health = {
      score,
      grade,
      confirmedByDonMatteo,
      acquittedCount,
      pardonedCount,
      overlapCount,
      overlapPct,
      acquittedPct,
    };
  }

  writeJsonIfChanged(EXTERNAL_JSON_PATH, {
    generatedAt: nowIso,
    totalUnique: sortedCombined.length,
    verifiedUnique,
    unverifiedUnique,
    consensusUnique,
    consensusMinSources: consensusMin,
    systemWhitelistExcluded: whitelistSet.size,
    sources: sourceReports,
    entries: entriesObj,
  }, FORCE_SYNC);

  // external-merged.txt = active VERIFIED external IDs (minus all & verified_only unbans & whitelist)
  const activeVerified = sortedCombined.filter((id) =>
    entriesObj[id].trustTier === 'verified' && !allUnbanned.has(id) && !verifiedOnlyUnbanned.has(id)
  );
  // external-unverified.txt = active UNVERIFIED external IDs (minus ONLY all unbans & whitelist)
  const activeUnverified = sortedCombined.filter((id) =>
    entriesObj[id].trustTier === 'unverified' && !allUnbanned.has(id)
  );

  writeTextIfChanged(EXTERNAL_TXT_PATH, [
    '# DonMatteo Eco System — VPN Blacklist — Проверенные внешние источники (Tier 2, за вычетом разбанов)',
    `# Подключено проверенных источников: ${sourceReports.filter((s) => s.enabled && s.trustTier === 'verified').length} | Активных ID: ${activeVerified.length} | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # [Источник] <причина бана>',
    ...activeVerified.map((id) => {
      const entry = entriesObj[id];
      const srcTag = entry.verifiedSources.join(' + ');
      return `${id} # [${srcTag}] ${entry.reason}`;
    }),
    '',
  ].join('\n'), FORCE_SYNC);

  writeTextIfChanged(EXTERNAL_UNVERIFIED_TXT_PATH, [
    '# DonMatteo Eco System — VPN Blacklist — Внешние источники без строгих пруфов (Tier 3, за вычетом подтверждённых апелляций и Whitelist)',
    `# Подключено Tier 3 источников: ${sourceReports.filter((s) => s.enabled && s.trustTier === 'unverified').length} | Активных ID: ${activeUnverified.length} | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # [Unverified: Источник] <причина бана>',
    ...activeUnverified.map((id) => {
      const entry = entriesObj[id];
      const srcTag = entry.unverifiedSources.join(' + ');
      const cTag = entry.consensus ? ` [x${entry.sourceCount}]` : '';
      return `${id} # [Unverified${cTag}: ${srcTag}] ${entry.reason}`;
    }),
    '',
  ].join('\n'), FORCE_SYNC);

  console.log(`Synced ${sourceReports.filter((s) => s.enabled).length} external source(s): ${sortedCombined.length} unique (verified=${verifiedUnique}, unverified=${unverifiedUnique}, consensus=${consensusUnique}, whitelist=${whitelistSet.size}).`);
}

run().catch((err) => {
  console.error('External sync failed:', err.message);
  process.exit(1);
});
