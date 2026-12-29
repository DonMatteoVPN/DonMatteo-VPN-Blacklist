#!/usr/bin/env node
/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Automated Judge, Multi-Reporter Merger & Feed Builder v7.0.0
 *  - Tracks ALL unique complainants in `reporters[]` & `reporterCount`
 *  - Merges duplicate complaints & inline proof comments into ONE canonical folder & branch
 *  - Deduplicates proof files automatically
 *  - Builds Tier 1..3 bot-compatible feeds: blacklist.txt, blacklist-verified.txt, blacklist-merged.txt,
 *    blacklist-consensus.txt, blacklist-max.txt, external-merged.txt, external-unverified.txt & rich blacklist.json
 *  - Enforces System Whitelist & split unban scopes (`all` vs `verified_only`)
 * ============================================================================
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const CONFIG_PATH = path.join(ROOT, 'data', 'config.json');
const ROLES_PATH = path.join(ROOT, 'data', 'roles.json');
const UNBANS_PATH = path.join(ROOT, 'data', 'unbans.json');
const CASES_DIR = path.join(ROOT, 'data', 'cases');
const EVIDENCE_ROOT = path.join(ROOT, 'evidence');
const INDEX_PATH = path.join(ROOT, 'data', 'index.json');
const BLACKLIST_TXT_PATH = path.join(ROOT, 'blacklist.txt');
const FEEDS_DIR = path.join(ROOT, 'feeds');
const FEEDS_JSON_PATH = path.join(FEEDS_DIR, 'blacklist.json');
const FEEDS_MERGED_PATH = path.join(FEEDS_DIR, 'blacklist-merged.txt');
const FEEDS_VERIFIED_PATH = path.join(FEEDS_DIR, 'blacklist-verified.txt');
const FEEDS_CONSENSUS_PATH = path.join(FEEDS_DIR, 'blacklist-consensus.txt');
const FEEDS_MAX_PATH = path.join(FEEDS_DIR, 'blacklist-max.txt');
const FEEDS_EMAILS_PATH = path.join(FEEDS_DIR, 'emails-blacklist.txt');
const BEDOLAGA_JSON_PATH = path.join(FEEDS_DIR, 'bedolaga-upstream.json');
const BEDOLAGA_TXT_PATH = path.join(FEEDS_DIR, 'bedolaga-upstream.txt');
const EXTERNAL_JSON_PATH = path.join(FEEDS_DIR, 'external-sources.json');
const EXTERNAL_MERGED_TXT_PATH = path.join(FEEDS_DIR, 'external-merged.txt');
const EXTERNAL_UNVERIFIED_TXT_PATH = path.join(FEEDS_DIR, 'external-unverified.txt');
const REBUILD_ONLY = process.argv.includes('--rebuild-only');

const GITHUB_TOKEN = process.env.GITHUB_TOKEN || '';
const EVENT_ISSUE_NUMBER = Number(process.env.EVENT_ISSUE_NUMBER || 0);
const REPOSITORY = process.env.GITHUB_REPOSITORY || 'DonMatteoVPN/DonMatteo-VPN-Blacklist';
const [REPO_OWNER, REPO_NAME] = REPOSITORY.split('/');

fs.mkdirSync(CASES_DIR, { recursive: true });
fs.mkdirSync(FEEDS_DIR, { recursive: true });
fs.mkdirSync(EVIDENCE_ROOT, { recursive: true });

function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function stripDynamicTimestampsTxt(str) {
  return String(str || '').replace(/\|\s*Обновлено \(UTC\):\s*[^\n]+/g, '| Обновлено (UTC): <TS>');
}

function writeTextIfChanged(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  try {
    const prev = fs.readFileSync(filePath, 'utf8');
    if (stripDynamicTimestampsTxt(prev) === stripDynamicTimestampsTxt(content)) return false;
  } catch {}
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

const FORCE_SYNC = /^(1|true|yes)$/i.test(String(process.env.FORCE_SYNC || '').trim());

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


function cleanSingleLine(str, maxLen = 160) {
  const s = String(str || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
}

function addReporter(caseObj, login) {
  const raw = String(login || '').trim();
  const isTg = /^tg:/i.test(raw);
  const clean = isTg ? raw.replace(/^tg:/i, 'tg:').trim() : raw.replace(/^@+/, '').trim();
  if (!clean || /^(unknown|system)$/i.test(clean)) return;
  const removedSet = new Set((Array.isArray(caseObj?.reportersRemoved) ? caseObj.reportersRemoved : []).map((x) => String(x).toLowerCase()));
  if (removedSet.has(clean.toLowerCase())) return;
  caseObj.reporters = Array.isArray(caseObj.reporters) ? caseObj.reporters : [];
  if (caseObj.author && !removedSet.has(String(caseObj.author).toLowerCase()) && !caseObj.reporters.some((u) => String(u).toLowerCase() === String(caseObj.author).toLowerCase())) {
    caseObj.reporters.unshift(caseObj.author);
  }
  if (!caseObj.reporters.some((u) => String(u).toLowerCase() === clean.toLowerCase())) {
    caseObj.reporters.push(clean);
  }
}



function normalizeTelegramIdsList(raw) {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[\s,;]+/);
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    const clean = String(item || '').replace(/\D/g, '');
    if (/^\d{5,15}$/.test(clean) && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function normalizeUsernamesList(raw) {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[\s,;]+/);
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    const clean = sanitizeUsername(item);
    const low = clean.toLowerCase();
    if (clean.length >= 3 && !seen.has(low)) {
      seen.add(low);
      out.push(clean);
    }
  }
  return out;
}

function isSyntheticCaseKey(raw) {
  return /^(?:email|tg)-[a-z0-9._-]{2,64}$/i.test(String(raw || '').trim());
}

function isValidCaseKey(raw) {
  const clean = String(raw || '').trim();
  return /^\d{5,15}$/.test(clean) || isSyntheticCaseKey(clean);
}

function fnv1aHex(str) {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const s = String(str || '');
  for (let i = 0; i < s.length; i += 1) {
    const ch = s.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (ch + i) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0').slice(0, 4);
}

function computeSyntheticCaseKey({ emails = [], usernames = [] } = {}) {
  const cleanEmails = normalizeEmailList(emails);
  if (cleanEmails.length) {
    const primary = cleanEmails[0];
    const localSlug = primary.split('@')[0].replace(/[^a-z0-9_-]/g, '').slice(0, 18) || 'user';
    return `email-${localSlug}-${fnv1aHex(primary)}`;
  }
  const cleanUsers = normalizeUsernamesList(usernames);
  if (cleanUsers.length) {
    return `tg-${cleanUsers[0].toLowerCase().slice(0, 40)}`;
  }
  return '';
}

function getCaseAllTelegramIds(caseObj) {
  if (!caseObj) return [];
  return normalizeTelegramIdsList([caseObj.telegramId, ...(Array.isArray(caseObj.telegramIds) ? caseObj.telegramIds : [])]);
}

function findExistingCaseByAnyId(idList, { emails = [], usernames = [] } = {}) {
  const rawArr = Array.isArray(idList) ? idList : String(idList || '').split(/[\s,;]+/);
  const directKeys = rawArr.map((x) => String(x || '').trim()).filter((x) => isValidCaseKey(x));
  for (const dk of directKeys) {
    const direct = loadCase(dk);
    if (direct) return direct;
  }
  const wanted = new Set(normalizeTelegramIdsList(idList));
  const wantEmails = new Set(normalizeEmailList(emails));
  const wantUsers = new Set(normalizeUsernamesList(usernames).map((u) => u.toLowerCase()));
  if (!wanted.size && !wantEmails.size && !wantUsers.size) return null;

  for (const f of fs.readdirSync(CASES_DIR).filter((x) => x.endsWith('.json'))) {
    const c = readJson(path.join(CASES_DIR, f), null);
    if (!c || !c.telegramId) continue;
    const cIds = getCaseAllTelegramIds(c);
    if (wanted.size && cIds.some((id) => wanted.has(id))) return c;
    if (wantEmails.size && normalizeEmailList(c.emails || []).some((e) => wantEmails.has(e))) return c;
    if (!wanted.size && !wantEmails.size && wantUsers.size && normalizeUsernamesList(c.usernames || []).some((u) => wantUsers.has(u.toLowerCase()))) return c;
  }
  return null;
}

function eraseCaseCompletelyFromDisk(tgId, caseObj) {
  const rawPrimary = String(caseObj?.telegramId || tgId || '').trim();
  const primaryId = /^\d{5,15}$/.test(rawPrimary) ? rawPrimary : (isSyntheticCaseKey(rawPrimary) ? rawPrimary : rawPrimary.replace(/\D/g, ''));
  if (primaryId) {
    const p = path.join(CASES_DIR, `${primaryId}.json`);
    if (fs.existsSync(p)) fs.rmSync(p, { force: true });
  }
  const folderRel = String(caseObj?.evidenceFolder || '').trim();
  if (folderRel && folderRel.startsWith('evidence/') && !folderRel.includes('..')) {
    const abs = path.join(ROOT, folderRel);
    if (fs.existsSync(abs)) fs.rmSync(abs, { recursive: true, force: true });
  }
}

function normalizeEmailList(raw) {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[\s,;]+/);
  const out = new Set();
  for (const item of arr) {
    const clean = String(item || '').trim().toLowerCase();
    if (/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(clean) && clean.length <= 120) {
      out.add(clean);
    }
  }
  return Array.from(out);
}

const DEFAULT_ROLE_DEFS = [
  { id: 'admin', name: 'Главный управляющий', icon: '👑', color: '#ef4444', voteWeight: 3, canDecideBans: true, canManageRoles: true, system: true },
  { id: 'moderator', name: 'Модератор / Судья', icon: '🛡', color: '#f97316', voteWeight: 2, canDecideBans: true, canManageRoles: false, system: true },
  { id: 'trusted', name: 'Верифицированный админ VPN', icon: '⭐', color: '#a855f7', voteWeight: 3, canDecideBans: false, canManageRoles: false, system: true },
];

const config = readJson(CONFIG_PATH, {});
const rawRoles = readJson(ROLES_PATH, { owner: REPO_OWNER, roleDefinitions: DEFAULT_ROLE_DEFS, assignments: { [REPO_OWNER]: 'admin' } });
const gov = config.governance || {};

const OWNER_LOWER = String(rawRoles.owner || REPO_OWNER).toLowerCase();
const roleDefMap = new Map();
for (const def of (Array.isArray(rawRoles.roleDefinitions) && rawRoles.roleDefinitions.length ? rawRoles.roleDefinitions : DEFAULT_ROLE_DEFS)) {
  if (def && def.id) {
    roleDefMap.set(String(def.id).toLowerCase(), {
      id: String(def.id).toLowerCase(),
      name: String(def.name || def.id),
      icon: String(def.icon || '🏷'),
      color: String(def.color || '#38bdf8'),
      voteWeight: Math.max(0, Number(def.voteWeight ?? 1)),
      canDecideBans: Boolean(def.canDecideBans),
      canManageRoles: Boolean(def.canManageRoles),
      canDirectUnban: Boolean(def.canDirectUnban || def.canManageRoles),
      canBulkUnban: Boolean(def.canBulkUnban || def.canManageRoles),
      canEditVerdictComment: Boolean(def.canEditVerdictComment || def.canManageRoles),
    });
  }
}

const userRoleMap = new Map();
for (const u of (rawRoles.trusted || [])) userRoleMap.set(String(u).toLowerCase(), 'trusted');
for (const u of (rawRoles.moderators || [])) userRoleMap.set(String(u).toLowerCase(), 'moderator');
for (const u of (rawRoles.admins || [])) userRoleMap.set(String(u).toLowerCase(), 'admin');
for (const [u, rId] of Object.entries(rawRoles.assignments || {})) {
  const cleanRole = String(rId || '').toLowerCase();
  if (roleDefMap.has(cleanRole)) userRoleMap.set(String(u).toLowerCase(), cleanRole);
}
userRoleMap.set(OWNER_LOWER, 'admin');

function getStaffRole(login) {
  const lower = String(login || '').toLowerCase();
  if (!lower) return null;
  const rId = userRoleMap.get(lower);
  return rId ? (roleDefMap.get(rId) || null) : null;
}

const MIN_AGE_DAYS = Number(gov.minAccountAgeDays ?? 30);
const MEMBER_WEIGHT = Number(gov.memberVoteWeight ?? 1);
const BAN_RATIO = Number(gov.banMinApprovalRatio ?? 0.75);
const BAN_WINDOW_MS = Number(gov.banVotingWindowHours ?? 24) * 3600 * 1000;
const APPEAL_RATIO = Number(gov.appealMinApprovalRatio ?? 0.75);
const APPEAL_WINDOW_MS = Number(gov.appealVotingWindowHours ?? 48) * 3600 * 1000;
const AUTO_TIER3_PARTIAL = gov.autoTier3OnPartialQuorum !== false;
const PARTIAL_MIN_SCORE = Math.max(1, Number(gov.partialQuorumMinScore ?? 2));
const PARTIAL_MIN_RATIO = Math.min(1, Math.max(0.5, Number(gov.partialQuorumMinRatio ?? 0.70)));
const REVOTE_ENABLED = gov.revoteEnabled !== false;
const REVOTE_DELAY_MS = Math.max(1, Number(gov.revoteDelayHours ?? 72)) * 3600 * 1000;
const MAX_REVOTE_ROUNDS = Math.max(0, Number(gov.maxRevoteRounds ?? 2));
const REVOTE_ON_NEW_EVIDENCE = gov.revoteOnNewEvidence !== false;
const TIER3_TTL_DAYS = Math.max(0, Number(gov.tier3TtlDays ?? 90));

const USERS_PATH = path.join(ROOT, 'data', 'users.json');

function computeEffectiveQuorums(cfg, audienceMetrics = {}) {
  const g = cfg?.governance || {};
  if (g.quorumMode !== 'dynamic') {
    return {
      mode: 'fixed',
      banQuorum: Number(g.banQuorumScore ?? 12),
      appealQuorum: Number(g.appealQuorumScore ?? 12),
      basis: 'fixed',
      basisValue: Number(audienceMetrics.activeUsersWindow || 0),
      windowDays: Number(g.dynamicQuorum?.windowDays ?? 7),
    };
  }
  const dq = g.dynamicQuorum || {};
  const windowDays = Math.max(1, Math.min(90, Number(dq.windowDays ?? 7)));
  const basis = String(dq.basis || 'active_users');
  const banPct = Math.max(1, Math.min(200, Number(dq.banPercent ?? 35)));
  const appPct = Math.max(1, Math.min(200, Number(dq.appealPercent ?? 45)));
  const minBan = Math.max(1, Number(dq.minBanQuorum ?? 3));
  const maxBan = Math.max(minBan, Number(dq.maxBanQuorum ?? 60));
  const minApp = Math.max(1, Number(dq.minAppealQuorum ?? 4));
  const maxApp = Math.max(minApp, Number(dq.maxAppealQuorum ?? 80));
  const metric = basis === 'active_weight'
    ? Number(audienceMetrics.activeWeightWindow || 0)
    : (basis === 'online_plus_active'
      ? Math.max(Number(audienceMetrics.onlineAuthed || 0), Number(audienceMetrics.activeUsersWindow || 0))
      : Number(audienceMetrics.activeUsersWindow || 0));
  return {
    mode: 'dynamic',
    banQuorum: Math.max(minBan, Math.min(maxBan, Math.ceil((metric * banPct) / 100) || minBan)),
    appealQuorum: Math.max(minApp, Math.min(maxApp, Math.ceil((metric * appPct) / 100) || minApp)),
    basis,
    basisValue: metric,
    windowDays,
    banPercent: banPct,
    appealPercent: appPct,
    minBanQuorum: minBan,
    maxBanQuorum: maxBan,
    minAppealQuorum: minApp,
    maxAppealQuorum: maxApp,
  };
}

function loadAudienceFromUsersJson(cfg) {
  const usersStore = readJson(USERS_PATH, { users: {}, bans: {} });
  const winDays = Math.max(1, Math.min(90, Number(cfg?.governance?.dynamicQuorum?.windowDays ?? 7)));
  const cutoff = Date.now() - winDays * 86400_000;
  let activeUsersWindow = 0;
  let activeWeightWindow = 0;
  const bansObj = usersStore?.bans || {};
  for (const [key, u] of Object.entries(usersStore?.users || {})) {
    if (!u || bansObj[key]?.active) continue;
    const seenMs = Date.parse(u.lastSeenAt || '') || 0;
    const recentDay = Array.isArray(u.activeDays30) && u.activeDays30.some((d) => (Date.parse(d) || 0) >= cutoff);
    if (seenMs >= cutoff || recentDay) {
      activeUsersWindow += 1;
      const rDef = getStaffRole(u.githubLogin || key);
      activeWeightWindow += Number(rDef?.voteWeight ?? MEMBER_WEIGHT);
    }
  }
  return { activeUsersWindow, activeWeightWindow, onlineAuthed: 0 };
}

async function dispatchWebhooks(cfg, eventName, data) {
  const list = Array.isArray(cfg?.webhooks) ? cfg.webhooks : [];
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

const AUDIENCE_METRICS = loadAudienceFromUsersJson(config);
const EFFECTIVE_QUORUMS = computeEffectiveQuorums(config, AUDIENCE_METRICS);
const BAN_QUORUM = EFFECTIVE_QUORUMS.banQuorum;
const APPEAL_QUORUM = EFFECTIVE_QUORUMS.appealQuorum;

const ALLOWED_CATEGORIES = new Set([
  'sharing', 'trial_abuse', 'multiacc', 'reselling', 'fraud', 'scanning', 'torrents', 'bugabuse', 'spam', 'other', 'appeals',
  ...(Array.isArray(config.categories) ? config.categories.map((c) => String(c.id || '').toLowerCase()) : []),
]);

function loadExternalRegistry() {
  const extData = readJson(EXTERNAL_JSON_PATH, null);
  const entriesMap = new Map();
  let sourcesList = [];
  let generatedAt = null;

  const getCfgWhitelistSet = () => {
    const out = new Set();
    for (const it of (Array.isArray(config?.systemWhitelist) ? config.systemWhitelist : [])) {
      const clean = String(typeof it === 'object' ? it?.id : it || '').replace(/\D/g, '');
      if (/^\d{4,15}$/.test(clean)) out.add(clean);
    }
    return out;
  };
  const whitelistSet = getCfgWhitelistSet();
  const consensusMin = Math.max(2, Number(config?.externalPolicy?.consensusMinSources) || 2);
  const cfgSrcTierById = new Map();
  for (const cs of (Array.isArray(config?.externalSources) ? config.externalSources : [])) {
    const cid = String(cs?.id || '').toLowerCase();
    if (cid) cfgSrcTierById.set(cid, String(cs?.trustTier || '').toLowerCase() === 'verified' ? 'verified' : 'unverified');
  }

  if (extData && extData.entries && typeof extData.entries === 'object' && Object.keys(extData.entries).length > 0) {
    generatedAt = extData.generatedAt || null;
    sourcesList = (Array.isArray(extData.sources) ? extData.sources : []).map((s) => {
      const sid = String(s?.id || '').toLowerCase();
      const trustTier = cfgSrcTierById.has(sid) ? cfgSrcTierById.get(sid) : (String(s?.trustTier || '').toLowerCase() === 'verified' ? 'verified' : 'unverified');
      return { ...s, trustTier };
    });
    const enabledIds = new Set(sourcesList.filter((s) => s.enabled !== false).map((s) => String(s.id || '').toLowerCase()));
    for (const [id, info] of Object.entries(extData.entries)) {
      const clean = String(id).replace(/\D/g, '');
      if (!/^\d{5,15}$/.test(clean) || whitelistSet.has(clean)) continue;
      const rawSrcs = Array.isArray(info.sources) ? info.sources : [{ id: 'external', name: 'External', reason: info.reason || '' }];
      const srcs = rawSrcs
        .filter((s) => !enabledIds.size || enabledIds.has(String(s?.id || '').toLowerCase()))
        .map((s) => {
          const sid = String(s?.id || '').toLowerCase();
          const tier = cfgSrcTierById.has(sid) ? cfgSrcTierById.get(sid) : (String(s?.trustTier || '').toLowerCase() === 'verified' ? 'verified' : 'unverified');
          return { ...s, trustTier: tier };
        });
      if (!srcs.length) continue;
      const verifiedSources = srcs.filter((s) => s.trustTier === 'verified').map((s) => s.name);
      const unverifiedSources = srcs.filter((s) => s.trustTier !== 'verified').map((s) => s.name);
      const sourceCount = new Set(srcs.map((s) => String(s.id || s.name).toLowerCase())).size;
      const trustTier = verifiedSources.length > 0 ? 'verified' : 'unverified';
      const consensus = sourceCount >= consensusMin;
      entriesMap.set(clean, {
        reason: cleanSingleLine(info.reason || '') || `Бан из ${srcs[0]?.name || 'внешнего списка'}`,
        sources: srcs,
        verifiedSources,
        unverifiedSources,
        allSources: srcs.map((s) => s.name),
        sourceCount,
        trustTier,
        consensus,
      });
    }
    return { entriesMap, sourcesList, generatedAt };
  }

  const bedData = readJson(BEDOLAGA_JSON_PATH, null);
  if (bedData && typeof bedData === 'object') {
    if (Array.isArray(bedData.ids)) {
      for (const id of bedData.ids) {
        const clean = String(id).replace(/\D/g, '');
        if (/^\d{5,15}$/.test(clean)) {
          entriesMap.set(clean, { reason: 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST', sources: [{ id: 'bedolaga', name: 'BEDOLAGA-DEV/VPN-BLACKLIST', reason: 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST' }] });
        }
      }
    } else {
      for (const [k, v] of Object.entries(bedData)) {
        const clean = String(k).replace(/\D/g, '');
        if (/^\d{5,15}$/.test(clean)) {
          const r = cleanSingleLine(v) || 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST';
          entriesMap.set(clean, { reason: r, sources: [{ id: 'bedolaga', name: 'BEDOLAGA-DEV/VPN-BLACKLIST', reason: r }] });
        }
      }
    }
  }
  let mtime = null;
  try { if (fs.existsSync(BEDOLAGA_TXT_PATH)) mtime = fs.statSync(BEDOLAGA_TXT_PATH).mtime.toISOString(); } catch {}
  sourcesList = [{
    id: 'bedolaga', name: 'BEDOLAGA-DEV/VPN-BLACKLIST',
    url: config.upstreamBlacklistUrl || 'https://raw.githubusercontent.com/BEDOLAGA-DEV/VPN-BLACKLIST/main/blacklist.txt',
    repoUrl: 'https://github.com/BEDOLAGA-DEV/VPN-BLACKLIST',
    enabled: true, status: 'ok', count: entriesMap.size, syncedAt: mtime,
  }];
  return { entriesMap, sourcesList, generatedAt: mtime };
}

function sanitizeCategory(rawCat) {
  const clean = String(rawCat || 'other').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
  if (ALLOWED_CATEGORIES.has(clean)) return clean;
  return /^[a-z0-9][a-z0-9_-]{1,31}$/.test(clean) ? clean : 'other';
}

function sanitizeUsername(rawUser) {
  return String(rawUser || '').replace(/^@+/, '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 64);
}

function getUserFolderRel(category, tgId, username) {
  const cat = sanitizeCategory(category);
  const cleanUser = sanitizeUsername(username);
  return `evidence/${cat}/${cleanUser ? `${tgId}_${cleanUser}` : tgId}`;
}

function getCategoryLabel(catId) {
  const cats = config.categories || [];
  const found = cats.find((c) => c.id === catId);
  return found ? found.label : catId || 'Другое';
}

function isImagePath(p) {
  return /\.(png|jpe?g|webp|gif|bmp)(\?.*)?$/i.test(String(p || ''));
}

function buildCaseReasonLine(c) {
  const catLabel = getCategoryLabel(c.category);
  const summary = cleanSingleLine(c.summary || '', 110);
  return summary ? `${catLabel} — ${summary}` : catLabel;
}

async function ghApi(endpoint, options = {}) {
  const url = endpoint.startsWith('https://') ? endpoint : `https://api.github.com${endpoint}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'DonMatteo-VPN-Blacklist-Judge/5.0.0',
    ...(GITHUB_TOKEN ? { Authorization: `Bearer ${GITHUB_TOKEN}` } : {}),
    ...(options.headers || {}),
  };
  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`GitHub API ${res.status} on ${endpoint}: ${body.slice(0, 200)}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

async function ghPaginate(endpoint) {
  const results = [];
  let page = 1;
  while (page <= 10) {
    const sep = endpoint.includes('?') ? '&' : '?';
    const chunk = await ghApi(`${endpoint}${sep}per_page=100&page=${page}`);
    if (!Array.isArray(chunk) || chunk.length === 0) break;
    results.push(...chunk);
    if (chunk.length < 100) break;
    page += 1;
  }
  return results;
}

const userCache = new Map();
async function getUserAccountAgeDays(login) {
  const key = String(login || '').toLowerCase();
  if (!key) return 0;
  if (getStaffRole(key)) return 9999;
  if (userCache.has(key)) return userCache.get(key);
  try {
    const user = await ghApi(`/users/${encodeURIComponent(login)}`);
    const createdAt = Date.parse(user.created_at || '');
    const days = Number.isFinite(createdAt) ? Math.floor((Date.now() - createdAt) / 86400000) : 0;
    userCache.set(key, days);
    return days;
  } catch {
    userCache.set(key, 0);
    return 0;
  }
}

function parseIssuePayload(issue) {
  const body = String(issue.body || '');
  const markerMatch = body.match(/<!--\s*DM_BLACKLIST_DATA\s*([\s\S]*?)\s*-->/);
  if (markerMatch) {
    try {
      const parsed = JSON.parse(markerMatch[1]);
      const allIds = normalizeTelegramIdsList([parsed?.telegramId, ...(Array.isArray(parsed?.telegramIds) ? parsed.telegramIds : [])]);
      const allUsers = normalizeUsernamesList([parsed?.username, ...(Array.isArray(parsed?.usernames) ? parsed.usernames : [])]);
      const allEmails = normalizeEmailList(parsed?.emails || parsed?.email || []);
      const explicitKey = String(parsed?.caseKey || parsed?.telegramId || '').trim();
      const caseKey = allIds[0] || (isSyntheticCaseKey(explicitKey) ? explicitKey.toLowerCase() : computeSyntheticCaseKey({ emails: allEmails, usernames: allUsers }));
      if (parsed && (allIds.length || allEmails.length || allUsers.length)) {
        return {
          type: parsed.type === 'appeal' ? 'appeal' : 'report',
          telegramId: caseKey,
          telegramIds: allIds,
          username: allUsers[0] || '',
          usernames: allUsers,
          emails: allEmails,
          category: sanitizeCategory(parsed.category || 'other'),
          reason: String(parsed.reason || '').trim(),
          evidence: Array.isArray(parsed.evidence) ? parsed.evidence.map((e) => String(e).trim()).filter(Boolean) : [],
          repoFiles: Array.isArray(parsed.repoFiles) ? parsed.repoFiles.map((f) => String(f).trim()).filter(Boolean) : [],
        };
      }
    } catch {}
  }

  const labels = (issue.labels || []).map((l) => String(l.name || '').toLowerCase());
  const isAppeal = labels.includes('appeal') || /апелляц|appeal/i.test(issue.title || '');
  const idMatch = body.match(/(?:Telegram\s*ID|TG\s*ID)\s*\n+([0-9]{5,15})/i) || (issue.title || '').match(/\b([0-9]{5,15})\b/);
  const userMatch = body.match(/(?:Username|Юзернейм)\s*\n+@?([A-Za-z0-9_]{3,64})/i);
  const catMatch = body.match(/(?:Категория|Category)\s*\n+([^\n]+)/i);
  const reasonMatch = body.match(/(?:Описание|Причина|Reason|Контрдоказательства)\s*\n+([\s\S]*?)(?:\n### |\n<!--|$)/i);
  const urls = Array.from(new Set((body.match(/https?:\/\/[^\s)>"']+/g) || [])));
  const fbUser = sanitizeUsername(userMatch ? userMatch[1] : '');
  const fbEmails = normalizeEmailList((body.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []));
  const fbKey = idMatch ? idMatch[1] : computeSyntheticCaseKey({ emails: fbEmails, usernames: fbUser ? [fbUser] : [] });

  return {
    type: isAppeal ? 'appeal' : 'report',
    telegramId: fbKey,
    telegramIds: idMatch ? [idMatch[1]] : [],
    username: fbUser,
    usernames: fbUser ? [fbUser] : [],
    emails: fbEmails,
    category: sanitizeCategory(catMatch ? catMatch[1].trim() : 'other'),
    reason: reasonMatch ? reasonMatch[1].trim() : body.slice(0, 600).trim(),
    evidence: urls,
    repoFiles: [],
  };
}

async function mirrorProofsIntoRepoFolder(caseObj, urls) {
  const primaryUser = (caseObj.usernames || [])[0] || '';
  const folderRel = caseObj.evidenceFolder || getUserFolderRel(caseObj.category, caseObj.telegramId, primaryUser);
  caseObj.evidenceFolder = folderRel;
  const folderAbs = path.join(ROOT, folderRel);
  fs.mkdirSync(folderAbs, { recursive: true });

  const normalizedSet = new Set();
  const mainRawPrefix = `https://raw.githubusercontent.com/${REPOSITORY}/main/`;
  let idx = fs.readdirSync(folderAbs).filter((f) => f !== 'README.md' && f !== 'case.json').length + 1;

  for (const rawUrl of urls) {
    const clean = String(rawUrl || '').trim();
    if (!clean) continue;

    if (clean.startsWith(mainRawPrefix)) {
      const relPath = clean.slice(mainRawPrefix.length);
      if (fs.existsSync(path.join(ROOT, relPath))) { normalizedSet.add(relPath); continue; }
    }
    const refsHeadsPrefix = `https://raw.githubusercontent.com/${REPOSITORY}/refs/heads/main/`;
    if (clean.startsWith(refsHeadsPrefix)) {
      const relPath = clean.slice(refsHeadsPrefix.length);
      if (fs.existsSync(path.join(ROOT, relPath))) { normalizedSet.add(relPath); continue; }
    }
    if (clean.startsWith('evidence/')) { normalizedSet.add(clean); continue; }

    const isGitHubHosted = /^https:\/\/(raw\.githubusercontent\.com|github\.com\/user-attachments\/assets|user-images\.githubusercontent\.com)\//i.test(clean);
    if (isGitHubHosted) {
      try {
        const res = await fetch(clean, {
          headers: {
            'User-Agent': 'DonMatteo-VPN-Blacklist-Judge/5.0.0',
            ...(GITHUB_TOKEN ? { Authorization: `Bearer ${GITHUB_TOKEN}` } : {}),
          },
        });
        if (res.ok) {
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > 0 && buf.length <= 15 * 1024 * 1024) {
            const ct = (res.headers.get('content-type') || '').toLowerCase();
            let ext = '.png';
            if (ct.includes('jpeg') || ct.includes('jpg') || /\.jpe?g(\?|$)/i.test(clean)) ext = '.jpg';
            else if (ct.includes('webp') || /\.webp(\?|$)/i.test(clean)) ext = '.webp';
            else if (ct.includes('gif') || /\.gif(\?|$)/i.test(clean)) ext = '.gif';
            else if (ct.includes('pdf') || /\.pdf(\?|$)/i.test(clean)) ext = '.pdf';
            else if (ct.includes('text') || /\.(txt|log|json)(\?|$)/i.test(clean)) ext = '.txt';

            const fileName = `proof-${String(idx).padStart(2, '0')}${ext}`;
            idx += 1;
            fs.writeFileSync(path.join(folderAbs, fileName), buf);
            normalizedSet.add(`${folderRel}/${fileName}`);
            continue;
          }
        }
      } catch (err) {
        console.warn(`Could not mirror proof ${clean}:`, err.message);
      }
    }
    normalizedSet.add(clean);
  }
  return Array.from(normalizedSet);
}

function writeFolderDossier(caseObj) {
  const primaryUser = (caseObj.usernames || [])[0] || '';
  const folderRel = caseObj.evidenceFolder || getUserFolderRel(caseObj.category, caseObj.telegramId, primaryUser);
  caseObj.evidenceFolder = folderRel;
  const folderAbs = path.join(ROOT, folderRel);
  fs.mkdirSync(folderAbs, { recursive: true });

  const reporters = Array.isArray(caseObj.reporters) && caseObj.reporters.length
    ? caseObj.reporters
    : (caseObj.author ? [caseObj.author] : []);

  const localFiles = fs.readdirSync(folderAbs).filter((f) => f !== 'README.md' && f !== 'case.json').sort();
  const mdLines = [
    `# Досье нарушителя — ${isSyntheticCaseKey(caseObj.telegramId) && (caseObj.emails || []).length ? `Email \`${caseObj.emails[0]}\`` : `Telegram ID \`${caseObj.telegramId}\``}`,
    '',
    `- **Статус:** \`${caseObj.status}\``,
    `- **Категория:** ${getCategoryLabel(caseObj.category)} (\`${caseObj.category}\`)`,
    `- **Username:** ${(caseObj.usernames || []).length ? caseObj.usernames.map((u) => `@${u}`).join(', ') : 'не указан'}`,
    `- **Email:** ${(caseObj.emails || []).length ? caseObj.emails.join(', ') : 'не указан'}`,
    `- **Пожаловались (${reporters.length}):** ${reporters.length ? reporters.map((u) => `@${u}`).join(', ') : '—'}`,
    `- **Карточка на форуме:** https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist/#/case/${caseObj.telegramId}`,
    `- **Обновлено:** ${caseObj.updatedAt}`,
    '',
    '## Описание',
    caseObj.summary || '—',
    '',
    '## Файлы доказательств в этой папке',
    ...(localFiles.length ? localFiles.map((f) => (isImagePath(f) ? `### ${f}\n![${f}](./${f})` : `- [${f}](./${f})`)) : ['_Локальные файлы ещё не загружены._']),
    '',
    '## Хронология',
    ...(caseObj.timeline || []).map((ev) => `- **${ev.at}** — \`${ev.type}\` (@${ev.actor || 'system'})${ev.note ? `: ${ev.note}` : ''}`),
    '',
  ];
  writeTextIfChanged(path.join(folderAbs, 'README.md'), mdLines.join('\n'));
  writeJsonIfChanged(path.join(folderAbs, 'case.json'), caseObj);
}

function loadCase(tgId) { return readJson(path.join(CASES_DIR, `${tgId}.json`), null); }
function saveCase(caseObj) { writeJson(path.join(CASES_DIR, `${caseObj.telegramId}.json`), caseObj); writeFolderDossier(caseObj); }
function appendTimeline(caseObj, event) {
  caseObj.timeline = Array.isArray(caseObj.timeline) ? caseObj.timeline : [];
  if (!caseObj.timeline.some((i) => i.eventKey && event.eventKey && i.eventKey === event.eventKey)) {
    caseObj.timeline.push(event);
    return true;
  }
  return false;
}

async function tallyReactions(issueNumber) {
  const reactions = await ghPaginate(`/repos/${REPOSITORY}/issues/${issueNumber}/reactions`);
  const byUser = new Map();
  for (const r of reactions) {
    if (r.content !== '+1' && r.content !== '-1') continue;
    const login = r.user?.login;
    if (!login) continue;
    const lower = login.toLowerCase();
    if (byUser.has(lower) && byUser.get(lower).content !== r.content) {
      byUser.set(lower, { conflict: true, login });
      continue;
    }
    byUser.set(lower, { content: r.content, login, avatar: r.user?.avatar_url || '' });
  }

  let scoreFor = 0;
  let scoreAgainst = 0;
  const voters = [];

  for (const [lower, vote] of byUser.entries()) {
    if (vote.conflict) continue;
    const staffRole = getStaffRole(lower);
    let weight = 0;
    let roleId = 'newbie';
    let roleName = 'Новичок';

    if (staffRole) {
      weight = staffRole.voteWeight;
      roleId = staffRole.id;
      roleName = staffRole.name;
    } else {
      const ageDays = await getUserAccountAgeDays(vote.login);
      if (ageDays >= MIN_AGE_DAYS) {
        weight = MEMBER_WEIGHT;
        roleId = 'member';
        roleName = 'Участник';
      }
    }

    if (vote.content === '+1') scoreFor += weight;
    if (vote.content === '-1') scoreAgainst += weight;

    voters.push({
      login: vote.login,
      avatar: vote.avatar,
      vote: vote.content === '+1' ? 'for' : 'against',
      role: roleId,
      roleName,
      weight,
      eligible: weight > 0,
    });
  }
  return { scoreFor, scoreAgainst, voters };
}

async function inspectIssueComments(issueNumber) {
  const comments = await ghPaginate(`/repos/${REPOSITORY}/issues/${issueNumber}/comments`);
  let override = null;
  const proofAdditions = [];

  for (const c of comments) {
    const login = String(c.user?.login || '');
    const text = String(c.body || '').trim();

    const staffRole = getStaffRole(login);
    if (staffRole && staffRole.canDecideBans) {
      const m = text.match(/(?:^|\n)\s*\/(ban|ban3|tier3|approve|reject|unban|deny|delete|reopen)\b(?:\s+([^\n]+))?/i);
      if (m && (m[1].toLowerCase() !== 'delete' || staffRole.canManageRoles)) {
        const rawCmd = m[1].toLowerCase();
        const cmdLow = rawCmd === 'ban3' ? 'tier3' : rawCmd;
        if (cmdLow === 'reopen') {
          // A /reopen clears any earlier decision commands on this thread!
          override = {
            command: 'reopen',
            note: (m[2] || '').trim(),
            actor: login,
            actorRole: staffRole.canManageRoles ? 'admin' : 'moderator',
            actorRoleName: staffRole.name,
            at: c.created_at,
            commentId: c.id,
          };
        } else {
          override = {
            command: cmdLow,
            note: (m[2] || '').trim(),
            actor: login,
            actorRole: staffRole.canManageRoles ? 'admin' : 'moderator',
            actorRoleName: staffRole.name,
            at: c.created_at,
            commentId: c.id,
          };
        }
      }
    }

    const pm = text.match(/<!--\s*DM_PROOF_ADDITION\s*([\s\S]*?)\s*-->/);
    if (pm) {
      try {
        const parsed = JSON.parse(pm[1]);
        const urls = Array.from(new Set([
          ...(Array.isArray(parsed.repoFiles) ? parsed.repoFiles : []),
          ...(Array.isArray(parsed.evidence) ? parsed.evidence : []),
        ].filter(Boolean)));
        proofAdditions.push({
          commentId: c.id,
          actor: login || parsed.actor || 'member',
          at: c.created_at,
          note: String(parsed.note || '').trim(),
          isComplaint: parsed.isComplaint !== false,
          emails: normalizeEmailList(parsed.emails || parsed.email || []),
          telegramIds: normalizeTelegramIdsList(parsed.telegramIds || []),
          usernames: normalizeUsernamesList(parsed.usernames || []),
          urls,
        });
      } catch {}
    } else if (/(github\.com\/user-attachments\/assets|user-images\.githubusercontent\.com)/i.test(text)) {
      const urls = Array.from(new Set((text.match(/https?:\/\/[^\s)>"']+/g) || [])));
      if (urls.length) {
        proofAdditions.push({
          commentId: c.id,
          actor: login || 'member',
          at: c.created_at,
          note: text.replace(/!\[[^\]]*\]\([^)]+\)/g, '').trim().slice(0, 220),
          isComplaint: true,
          urls,
        });
      }
    }
  }
  const isSystemComment = (raw) => {
    const t = String(raw || '').trim();
    if (!t) return true;
    if (/<!--\s*(?:DM_PROOF_ADDITION|DM_APP_CHAT)\s*[\s\S]*?-->/i.test(t)) return true;
    const stripped = t.replace(/^Telegram\s*\([^)]*\)\s*·\s*привязан к GitHub\s*\*\*@?[^*]+\*\*\s*\n*/i, '').replace(/^Telegram:\s*[^\n]*\n*/i, '').trim();
    if (/^\/(ban|ban3|tier3|unban|reject|deny|approve|reopen|delete)\b/i.test(stripped)) return true;
    if (/^(?:📎|🔨|✅|🚫|⚖️|🟠|🔄)\s*\*\*(?:Жалоба и доказательства|Решение|Апелляция|Повторное голосование|Автоматическое решение)/i.test(stripped)) return true;
    return false;
  };
  const visibleCommentCount = comments.filter((c) => !isSystemComment(c?.body)).length;
  return { override, proofAdditions, commentCount: visibleCommentCount };
}

async function finalizeIssue(issueNumber, verdictLabel, commentText) {
  if (!GITHUB_TOKEN) return;
  try {
    await ghApi(`/repos/${REPOSITORY}/issues/${issueNumber}/comments`, { method: 'POST', body: JSON.stringify({ body: commentText }) });
    await ghApi(`/repos/${REPOSITORY}/issues/${issueNumber}/labels`, { method: 'POST', body: JSON.stringify({ labels: [verdictLabel] }) });
    await ghApi(`/repos/${REPOSITORY}/issues/${issueNumber}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed' }) });
  } catch (err) {
    console.warn(`Could not finalize issue #${issueNumber}:`, err.message);
  }
}


async function handleClosedIssueReopenIfRequested() {
  if (!GITHUB_TOKEN || !EVENT_ISSUE_NUMBER) return;
  try {
    const iss = await ghApi(`/repos/${REPOSITORY}/issues/${EVENT_ISSUE_NUMBER}`);
    if (!iss || iss.pull_request || iss.state === 'open') return;
    const { override } = await inspectIssueComments(EVENT_ISSUE_NUMBER);
    if (!override || override.command !== 'reopen') return;

    const parsed = parseIssuePayload(iss);
    const tgId = parsed.telegramId;
    if (!isValidCaseKey(tgId)) return;

    // Reopen the GitHub issue so processOpenIssues() tracks it live
    await ghApi(`/repos/${REPOSITORY}/issues/${EVENT_ISSUE_NUMBER}`, {
      method: 'PATCH',
      body: JSON.stringify({ state: 'open' }),
    });
    const caseObj = findExistingCaseByAnyId(parsed.telegramIds && parsed.telegramIds.length ? parsed.telegramIds : [tgId]);
    if (caseObj) {
      const wasBanned = caseObj.status === 'BANNED';
      const nextStatus = wasBanned ? 'APPEALED' : 'PENDING';
      const prefix = override.actorRole === 'admin' ? 'ADMIN' : 'MOD';
      const winMs = wasBanned ? APPEAL_WINDOW_MS : BAN_WINDOW_MS;
      caseObj.status = nextStatus;
      caseObj.activeIssue = {
        number: iss.number,
        type: wasBanned ? 'appeal' : 'report',
        url: iss.html_url,
        author: iss.user?.login || caseObj.author,
        createdAt: override.at || new Date().toISOString(),
        expiresAt: new Date(Date.now() + winMs).toISOString(),
      };
      appendTimeline(caseObj, {
        eventKey: `reopen-comment-${override.commentId}`,
        type: `${prefix}_REOPENED`,
        at: override.at || new Date().toISOString(),
        actor: override.actor,
        issueNumber: iss.number,
        issueUrl: iss.html_url,
        note: override.note || 'Обращение переоткрыто для повторного рассмотрения',
      });
      caseObj.updatedAt = new Date().toISOString();
      saveCase(caseObj);
    }
    console.log(`Reopened Issue #${EVENT_ISSUE_NUMBER} by @${override.actor}`);
  } catch (err) {
    console.warn(`Reopen handler warning on #${EVENT_ISSUE_NUMBER}:`, err.message);
  }
}

async function handleClosedIssueProofAdditionsIfAny() {
  if (!GITHUB_TOKEN || !EVENT_ISSUE_NUMBER) return;
  try {
    const iss = await ghApi(`/repos/${REPOSITORY}/issues/${EVENT_ISSUE_NUMBER}`);
    if (!iss || iss.pull_request || iss.state === 'open') return;
    const labels = (iss.labels || []).map((l) => String(l.name || '').toLowerCase());
    if (labels.includes('status:deleted')) return;
    if (!labels.includes('report') && !labels.includes('appeal')) return;
    const parsed = parseIssuePayload(iss);
    const tgId = parsed.telegramId;
    if (!isValidCaseKey(tgId)) return;
    const caseObj = findExistingCaseByAnyId(parsed.telegramIds && parsed.telegramIds.length ? parsed.telegramIds : [tgId], { emails: parsed.emails, usernames: parsed.usernames });
    if (!caseObj) return;
    const { proofAdditions, commentCount } = await inspectIssueComments(EVENT_ISSUE_NUMBER);
    let changed = caseObj.commentCount !== commentCount;
    caseObj.commentCount = commentCount;
    for (const pa of proofAdditions) {
      if (pa.isComplaint) addReporter(caseObj, pa.actor);
      if (pa.emails && pa.emails.length) {
        const nextEm = normalizeEmailList([...(caseObj.emails || []), ...pa.emails]);
        if (nextEm.length !== (caseObj.emails || []).length) changed = true;
        caseObj.emails = nextEm;
      }
      if (pa.telegramIds && pa.telegramIds.length) {
        const nextIds = normalizeTelegramIdsList([...getCaseAllTelegramIds(caseObj), ...pa.telegramIds]);
        if (nextIds.length !== getCaseAllTelegramIds(caseObj).length) changed = true;
        caseObj.telegramIds = nextIds;
      }
      if (pa.usernames && pa.usernames.length) {
        const nextU = normalizeUsernamesList([...(caseObj.usernames || []), ...pa.usernames]);
        if (nextU.length !== (caseObj.usernames || []).length) changed = true;
        caseObj.usernames = nextU;
      }
      const mirroredCommentProofs = pa.urls.length ? await mirrorProofsIntoRepoFolder(caseObj, pa.urls) : [];
      for (const ev of mirroredCommentProofs) {
        if (!caseObj.evidence.includes(ev)) { caseObj.evidence.push(ev); changed = true; }
      }
      const added = appendTimeline(caseObj, {
        eventKey: `proof-comment-${pa.commentId}`,
        type: pa.isComplaint ? 'REPORT_MERGED' : 'PROOF_ADDED',
        at: pa.at,
        actor: pa.actor,
        issueNumber: iss.number,
        issueUrl: iss.html_url,
        note: pa.note || 'Добавлены новые доказательства в закрытую ветку',
        evidence: mirroredCommentProofs,
      });
      if (added) { caseObj.lastProofAt = pa.at; changed = true; }
    }
    if (changed) {
      if (caseObj.status === 'TIER3' && REVOTE_ON_NEW_EVIDENCE && proofAdditions.some((pa) => (pa.urls || []).length > 0)) {
        const nowIsoRv = new Date().toISOString();
        const nextRound = (Number(caseObj.revoteRound) || 0) + 1;
        await ghApi(`/repos/${REPOSITORY}/issues/${EVENT_ISSUE_NUMBER}`, { method: 'PATCH', body: JSON.stringify({ state: 'open' }) }).catch(() => {});
        caseObj.status = 'PENDING';
        caseObj.nextRevoteAt = null;
        caseObj.tier3ExpiresAt = null;
        caseObj.revoteRound = nextRound;
        caseObj.activeIssue = {
          number: iss.number,
          type: 'report',
          url: iss.html_url,
          author: iss.user?.login || caseObj.author,
          createdAt: iss.created_at,
          expiresAt: new Date(Date.now() + BAN_WINDOW_MS).toISOString(),
          revoteRound: nextRound,
        };
        appendTimeline(caseObj, {
          eventKey: `revote-proof-${iss.number}-${nextRound}-${Date.now()}`,
          type: 'AUTO_REVOTE_STARTED',
          at: nowIsoRv,
          actor: 'DonMatteo Blacklist Judge',
          issueNumber: iss.number,
          issueUrl: iss.html_url,
          note: `Новые доказательства добавлены — повторное голосование (раунд ${nextRound}/${1 + MAX_REVOTE_ROUNDS}), прежние голоса сохранены`,
        });
      }
      caseObj.updatedAt = new Date().toISOString();
      saveCase(caseObj);
      console.log(`Merged proof/ID additions on closed Issue #${EVENT_ISSUE_NUMBER} for ID ${caseObj.telegramId}`);
    }
  } catch (err) {
    console.warn(`Closed proof addition handler warning on #${EVENT_ISSUE_NUMBER}:`, err.message);
  }
}

async function processOpenIssues() {
  await handleClosedIssueReopenIfRequested();
  await handleClosedIssueProofAdditionsIfAny();
  if (!GITHUB_TOKEN) { console.log('GITHUB_TOKEN not set; skipping remote issue fetch.'); return; }

  const { entriesMap: externalMap } = loadExternalRegistry();
  const openIssues = await ghPaginate(`/repos/${REPOSITORY}/issues?state=open`);
  openIssues.sort((a, b) => a.number - b.number);
  const now = Date.now();

  for (const issue of openIssues) {
    if (issue.pull_request) continue;
    const labels = (issue.labels || []).map((l) => String(l.name || '').toLowerCase());
    if (labels.includes('status:deleted')) continue;
    if (!labels.includes('report') && !labels.includes('appeal')) continue;

    const parsed = parseIssuePayload(issue);
    if (!isValidCaseKey(parsed.telegramId)) {
      await finalizeIssue(issue.number, 'status:invalid', '⚠️ **Автоматический отказ:** не указан Telegram ID (5–15 цифр), Email или @username нарушителя.');
      continue;
    }

    const tgId = parsed.telegramId;
    const createdMs = Date.parse(issue.created_at || '') || now;
    const reporter = issue.user?.login || 'unknown';
    const reporterAge = await getUserAccountAgeDays(reporter);
    const extInfo = /^\d{5,15}$/.test(tgId) ? (externalMap.get(tgId) || null) : null;
    const inBedolaga = Boolean(extInfo && extInfo.sources.some((s) => s.id === 'bedolaga'));

    let caseObj = findExistingCaseByAnyId(parsed.telegramIds && parsed.telegramIds.length ? parsed.telegramIds : [tgId], { emails: parsed.emails, usernames: parsed.usernames });
    const beforeCaseSnapshot = caseObj ? JSON.stringify({ ...caseObj, updatedAt: '' }) : '';
    if (!caseObj) {
      const initCat = parsed.type === 'appeal' ? 'appeals' : parsed.category;
      caseObj = {
        telegramId: tgId,
        telegramIds: normalizeTelegramIdsList([...(isSyntheticCaseKey(tgId) ? [] : [tgId]), ...(parsed.telegramIds || [])]),
        usernames: normalizeUsernamesList([parsed.username, ...(parsed.usernames || [])]),
        emails: normalizeEmailList(parsed.emails || []),
        status: parsed.type === 'appeal' && extInfo ? 'APPEALED' : 'PENDING',
        category: initCat,
        author: reporter,
        reporters: [reporter],
        authorAvatar: issue.user?.avatar_url || `https://github.com/${reporter}.png?size=64`,
        evidenceFolder: getUserFolderRel(initCat, tgId, parsed.username),
        summary: parsed.reason,
        evidence: [],
        inBedolagaUpstream: inBedolaga,
        bedolagaReason: extInfo ? extInfo.reason : '',
        externalSources: extInfo ? extInfo.sources : [],
        latestIssueNumber: issue.number,
        activeIssue: null,
        commentCount: issue.comments || 0,
        votes: { scoreFor: 0, scoreAgainst: 0, voters: [] },
        createdAt: issue.created_at,
        updatedAt: new Date().toISOString(),
        timeline: [],
      };
    }

    caseObj.inBedolagaUpstream = inBedolaga;
    caseObj.externalSources = extInfo ? extInfo.sources : [];
    if (extInfo) caseObj.bedolagaReason = extInfo.reason;
    caseObj.telegramIds = normalizeTelegramIdsList([...(isSyntheticCaseKey(caseObj.telegramId) ? [] : [caseObj.telegramId]), ...(caseObj.telegramIds || []), ...(parsed.telegramIds || [])]);
    caseObj.usernames = normalizeUsernamesList([...(caseObj.usernames || []), parsed.username, ...(parsed.usernames || [])]);
    caseObj.emails = normalizeEmailList([...(caseObj.emails || []), ...(parsed.emails || [])]);
    if (!caseObj.evidenceFolder) {
      caseObj.evidenceFolder = getUserFolderRel(caseObj.category, tgId, (caseObj.usernames || [])[0] || parsed.username);
    }

    // Track every unique user who submits a complaint on this Telegram ID
    if (parsed.type === 'report') addReporter(caseObj, reporter);

    const isDuplicateReport = parsed.type === 'report' &&
      caseObj.activeIssue &&
      caseObj.activeIssue.type === 'report' &&
      caseObj.activeIssue.number !== issue.number;

    const mirroredProofs = await mirrorProofsIntoRepoFolder(caseObj, [...parsed.repoFiles, ...parsed.evidence]);
    for (const ev of mirroredProofs) {
      if (!caseObj.evidence.includes(ev)) caseObj.evidence.push(ev);
    }

    if (isDuplicateReport) {
      appendTimeline(caseObj, {
        eventKey: `report-merged-${issue.number}`,
        type: 'REPORT_MERGED',
        at: issue.created_at,
        actor: reporter,
        issueNumber: caseObj.activeIssue.number,
        issueUrl: caseObj.activeIssue.url,
        note: parsed.reason || `Дополнительная жалоба и пруфы объединены из Issue #${issue.number}`,
        evidence: mirroredProofs,
      });
      caseObj.lastProofAt = new Date().toISOString();
      caseObj.updatedAt = new Date().toISOString();
      saveCase(caseObj);
      await finalizeIssue(
        issue.number,
        'status:merged',
        `📎 **Жалоба и доказательства от @${reporter} объединены с основной веткой #${caseObj.activeIssue.number}** и сохранены в единую папку \`${caseObj.evidenceFolder}/\`. Всего пожаловавшихся: **${(caseObj.reporters || []).length}**. Дубликат закрыт автоматически.`
      );
      continue;
    }

    caseObj.latestIssueNumber = issue.number;
    if (!caseObj.author) {
      caseObj.author = reporter;
      caseObj.authorAvatar = issue.user?.avatar_url || `https://github.com/${reporter}.png?size=64`;
    }

    if (parsed.type === 'report') {
      if (!caseObj.category || caseObj.category === 'other') caseObj.category = parsed.category;
      if (!caseObj.summary) caseObj.summary = parsed.reason;
      appendTimeline(caseObj, {
        eventKey: `report-open-${issue.number}`, type: 'REPORT_OPENED', at: issue.created_at, actor: reporter,
        issueNumber: issue.number, issueUrl: issue.html_url, category: parsed.category, note: parsed.reason, evidence: mirroredProofs,
      });
      const latestVerdictMs = Math.max(0, ...(caseObj.timeline || [])
        .filter((ev) => ev && /^((ADMIN|MOD)_(BANNED|REJECTED|UNBANNED|APPEAL_DENIED))$/.test(ev.type || ''))
        .map((ev) => Date.parse(ev.at || '') || 0));
      const latestReopenMs = Math.max(0, ...(caseObj.timeline || [])
        .filter((ev) => ev && /^((ADMIN|MOD)_REOPENED)$/.test(ev.type || ''))
        .map((ev) => Date.parse(ev.at || '') || 0));
      const hasNewerDirectVerdict = latestVerdictMs >= createdMs && latestVerdictMs > latestReopenMs;
      if (hasNewerDirectVerdict && ['BANNED', 'REJECTED', 'UNBANNED'].includes(caseObj.status)) {
        const earlyInsp = await inspectIssueComments(issue.number);
        caseObj.commentCount = earlyInsp.commentCount;
        for (const pa of earlyInsp.proofAdditions) {
          if (pa.isComplaint) addReporter(caseObj, pa.actor);
          if (pa.emails && pa.emails.length) caseObj.emails = normalizeEmailList([...(caseObj.emails || []), ...pa.emails]);
          if (pa.telegramIds && pa.telegramIds.length) caseObj.telegramIds = normalizeTelegramIdsList([...getCaseAllTelegramIds(caseObj), ...pa.telegramIds]);
          if (pa.usernames && pa.usernames.length) caseObj.usernames = normalizeUsernamesList([...(caseObj.usernames || []), ...pa.usernames]);
          const mirroredCommentProofs = pa.urls.length ? await mirrorProofsIntoRepoFolder(caseObj, pa.urls) : [];
          for (const ev of mirroredCommentProofs) {
            if (!caseObj.evidence.includes(ev)) caseObj.evidence.push(ev);
          }
          const added = appendTimeline(caseObj, {
            eventKey: `proof-comment-${pa.commentId}`,
            type: pa.isComplaint ? 'REPORT_MERGED' : 'PROOF_ADDED',
            at: pa.at,
            actor: pa.actor,
            issueNumber: issue.number,
            issueUrl: issue.html_url,
            note: pa.note || 'Добавлены новые доказательства в ветку',
            evidence: mirroredCommentProofs,
          });
          if (added) caseObj.lastProofAt = pa.at;
        }
        const lblMap = { BANNED: 'status:banned', TIER3: 'status:tier3', REJECTED: 'status:rejected', UNBANNED: 'status:unbanned' };
        caseObj.activeIssue = null;
        await finalizeIssue(issue.number, lblMap[caseObj.status] || 'status:rejected', `✅ Решение по \`${tgId}\` уже зафиксировано (**${caseObj.status}**). Ветка закрыта автоматически.`);
        saveCase(caseObj);
        continue;
      }
      if (caseObj.status !== 'BANNED' && caseObj.status !== 'APPEALED' && caseObj.status !== 'TIER3') caseObj.status = 'PENDING';
    } else {
      appendTimeline(caseObj, {
        eventKey: `appeal-open-${issue.number}`, type: 'APPEAL_OPENED', at: issue.created_at, actor: reporter,
        issueNumber: issue.number, issueUrl: issue.html_url, note: parsed.reason, evidence: mirroredProofs,
      });
      if (caseObj.status === 'BANNED' || caseObj.status === 'TIER3' || extInfo) {
        if (!caseObj.appealFromStatus) caseObj.appealFromStatus = caseObj.status === 'TIER3' ? 'TIER3' : (caseObj.status === 'BANNED' ? 'BANNED' : null);
        caseObj.status = 'APPEALED';
      }
    }

    const tally = await tallyReactions(issue.number);
    const { override, proofAdditions, commentCount } = await inspectIssueComments(issue.number);
    caseObj.commentCount = commentCount;

    // Merge all inline proof/complaint additions from comments into the SAME folder & add actor to reporters[]!
    let newProofAddedThisRun = false;
    for (const pa of proofAdditions) {
      if (pa.isComplaint) addReporter(caseObj, pa.actor);
      if (pa.emails && pa.emails.length) caseObj.emails = normalizeEmailList([...(caseObj.emails || []), ...pa.emails]);
      if (pa.telegramIds && pa.telegramIds.length) caseObj.telegramIds = normalizeTelegramIdsList([...getCaseAllTelegramIds(caseObj), ...pa.telegramIds]);
      if (pa.usernames && pa.usernames.length) caseObj.usernames = normalizeUsernamesList([...(caseObj.usernames || []), ...pa.usernames]);
      const mirroredCommentProofs = pa.urls.length ? await mirrorProofsIntoRepoFolder(caseObj, pa.urls) : [];
      for (const ev of mirroredCommentProofs) {
        if (!caseObj.evidence.includes(ev)) caseObj.evidence.push(ev);
      }
      const added = appendTimeline(caseObj, {
        eventKey: `proof-comment-${pa.commentId}`,
        type: pa.isComplaint ? 'REPORT_MERGED' : 'PROOF_ADDED',
        at: pa.at,
        actor: pa.actor,
        issueNumber: issue.number,
        issueUrl: issue.html_url,
        note: pa.note || 'Добавлены новые доказательства в ветку',
        evidence: mirroredCommentProofs,
      });
      if (added) {
        caseObj.lastProofAt = pa.at;
        newProofAddedThisRun = true;
      }
    }

    const wasPausedForRevote = Boolean(caseObj.status === 'TIER3' && caseObj.activeIssue?.pausedForRevote);
    const windowMs = parsed.type === 'appeal' ? APPEAL_WINDOW_MS : BAN_WINDOW_MS;
    const latestReopenAtMs = Math.max(0, ...(caseObj.timeline || []).filter((e) => e && (/_REOPENED$/.test(e.type || '') || e.type === 'AUTO_REVOTE_STARTED')).map((e) => Date.parse(e.at || '') || 0));
    const effectiveStartMs = Math.max(createdMs, latestReopenAtMs);
    const expiresAt = new Date(effectiveStartMs + windowMs).toISOString();

    if (wasPausedForRevote && !override) {
      const revoteDue = Boolean(caseObj.nextRevoteAt && now >= (Date.parse(caseObj.nextRevoteAt) || Infinity));
      if ((newProofAddedThisRun && REVOTE_ON_NEW_EVIDENCE) || revoteDue) {
        const nextRound = Number(caseObj.revoteRound || 1) + 1;
        caseObj.status = 'PENDING';
        caseObj.nextRevoteAt = null;
        caseObj.tier3ExpiresAt = null;
        caseObj.revoteRound = nextRound;
        caseObj.activeIssue = {
          number: issue.number, type: 'report', url: issue.html_url, author: reporter,
          authorEligible: reporterAge >= MIN_AGE_DAYS || Boolean(getStaffRole(reporter)),
          createdAt: issue.created_at,
          expiresAt: new Date(now + BAN_WINDOW_MS).toISOString(),
          pausedForRevote: false,
          revoteRound: nextRound,
        };
        caseObj.votes = tally;
        appendTimeline(caseObj, {
          eventKey: `revote-start-${issue.number}-r${nextRound}`,
          type: 'AUTO_REVOTE_STARTED',
          at: new Date(now).toISOString(),
          actor: 'DonMatteo Blacklist Judge',
          issueNumber: issue.number,
          issueUrl: issue.html_url,
          scoreFor: tally.scoreFor,
          scoreAgainst: tally.scoreAgainst,
          note: newProofAddedThisRun
            ? `Повторное голосование (раунд ${nextRound}/${1 + MAX_REVOTE_ROUNDS}): добавлены новые доказательства, прежние голоса сохранены`
            : `Повторное голосование (раунд ${nextRound}/${1 + MAX_REVOTE_ROUNDS}): истекла пауза, прежние голоса сохранены`,
        });
        if (GITHUB_TOKEN) {
          await ghApi(`/repos/${REPOSITORY}/issues/${issue.number}/comments`, {
            method: 'POST',
            body: JSON.stringify({ body: `🔄 **Повторное голосование (раунд ${nextRound}/${1 + MAX_REVOTE_ROUNDS}):** отданные ранее голоса сохранены — добираем кворум! (ЗА: ${tally.scoreFor}, ПРОТИВ: ${tally.scoreAgainst}, кворум: ${BAN_QUORUM})` }),
          }).catch(() => {});
        }
        caseObj.updatedAt = new Date().toISOString();
        saveCase(caseObj);
        continue;
      }
      caseObj.votes = tally;
      caseObj.updatedAt = new Date().toISOString();
      if (JSON.stringify({ ...caseObj, updatedAt: '' }) !== beforeCaseSnapshot) saveCase(caseObj);
      continue;
    }

    caseObj.activeIssue = {
      number: issue.number, type: parsed.type, url: issue.html_url, author: reporter,
      authorEligible: reporterAge >= MIN_AGE_DAYS || Boolean(getStaffRole(reporter)),
      createdAt: issue.created_at, expiresAt,
      ...(caseObj.revoteRound ? { revoteRound: caseObj.revoteRound } : {}),
    };
    caseObj.votes = tally;

    const totalScore = tally.scoreFor + tally.scoreAgainst;
    const ratioFor = totalScore > 0 ? tally.scoreFor / totalScore : 0;
    const ratioAgainst = totalScore > 0 ? tally.scoreAgainst / totalScore : 0;
    const expired = now >= effectiveStartMs + windowMs;

    let decision = null;
    let pauseForRevoteDecision = null;
    if (override && override.command === 'delete') {
      eraseCaseCompletelyFromDisk(caseObj.telegramId || tgId, caseObj);
      await finalizeIssue(issue.number, 'status:deleted', `🗑 **Обращение полностью удалено главным администратором (@${override.actor}).**${override.note ? `\n\nПричина: ${override.note}` : ''}`);
      continue;
    }

    if (override && override.command === 'reopen') {
      const prefix = override.actorRole === 'admin' ? 'ADMIN' : 'MOD';
      appendTimeline(caseObj, {
        eventKey: `reopen-comment-${override.commentId}`,
        type: `${prefix}_REOPENED`,
        at: override.at || new Date().toISOString(),
        actor: override.actor,
        issueNumber: issue.number,
        issueUrl: issue.html_url,
        note: override.note || 'Обращение переоткрыто для повторного рассмотрения',
      });
      const reopenMs = Date.parse(override.at || '') || now;
      if (caseObj.status === 'TIER3') {
        caseObj.status = 'PENDING';
        caseObj.nextRevoteAt = null;
        caseObj.tier3ExpiresAt = null;
        caseObj.activeIssue.pausedForRevote = false;
      }
      caseObj.activeIssue.createdAt = override.at || new Date().toISOString();
      caseObj.activeIssue.expiresAt = new Date(reopenMs + windowMs).toISOString();
    } else if (override) {
      const prefix = override.actorRole === 'admin' ? 'ADMIN' : 'MOD';
      const who = `${override.actorRoleName} (@${override.actor})`;
      if (override.command === 'unban') {
        const isAcq = /--acquitted|невиновн|оправдан/i.test(String(override.note || ''));
        decision = { nextStatus: 'UNBANNED', label: 'status:unbanned', eventType: `${prefix}_UNBANNED`, actor: override.actor, unbanReasonType: isAcq ? 'acquitted' : 'pardoned',
          message: `✅ **Решение — ${who}:** бан с \`${tgId}\` **СНЯТ** (${isAcq ? 'Оправдан — невиновность доказана' : 'Помилован'}).${override.note ? `\n\nКомментарий: ${override.note}` : ''}` };
      } else if (parsed.type === 'report') {
        if (override.command === 'tier3') {
          const dmMatch = String(override.note || '').match(/^\s*(\d+)\s*d\b/i);
          const tier3Days = dmMatch ? Math.max(0, Number(dmMatch[1])) : TIER3_TTL_DAYS;
          decision = { nextStatus: 'TIER3', label: 'status:tier3', eventType: `${prefix}_TIER3`, actor: override.actor, tier3Days, tier3Reason: 'manual',
            message: `🟠 **Решение — ${who}:** недостаточно доказательств для 100% ЧС — пользователь \`${tgId}\` внесён в **Tier 3 (только \`blacklist-max.txt\`)**${tier3Days > 0 ? ` на ${tier3Days} дн.` : ' бессрочно'}.${override.note ? `\n\nКомментарий: ${override.note}` : ''}` };
        } else if (override.command === 'ban' || override.command === 'approve') {
          const dmMatch = String(override.note || '').match(/^\s*(\d+)\s*d\b/i);
          const durationDays = dmMatch ? Math.max(0, Number(dmMatch[1])) : 0;
          decision = { nextStatus: 'BANNED', label: 'status:banned', eventType: `${prefix}_BANNED`, actor: override.actor, durationDays,
            message: `🔨 **Решение — ${who}:** пользователь \`${tgId}\` **ЗАБЛОКИРОВАН**${durationDays > 0 ? ` (на ${durationDays} дн.)` : ''} и добавлен в \`blacklist.txt\`.${override.note ? `\n\nКомментарий: ${override.note}` : ''}` };
        } else if (override.command === 'reject' || override.command === 'deny') {
          decision = { nextStatus: 'REJECTED', label: 'status:rejected', eventType: `${prefix}_REJECTED`, actor: override.actor,
            message: `⚪ **Решение — ${who}:** заявка по \`${tgId}\` **ОТКЛОНЕНА** и сохранена в архиве.${override.note ? `\n\nКомментарий: ${override.note}` : ''}` };
        }
      } else {
        if (override.command === 'approve') {
          decision = { nextStatus: 'UNBANNED', label: 'status:unbanned', eventType: `${prefix}_UNBANNED`, actor: override.actor, unbanReasonType: 'acquitted',
            message: `✅ **Решение — ${who}:** апелляция одобрена, \`${tgId}\` **ОПРАВДАН (невиновность доказана)** и исключён из всех активных списков.${override.note ? `\n\nКомментарий: ${override.note}` : ''}` };
        } else if (override.command === 'reject' || override.command === 'deny' || override.command === 'ban') {
          const backStatus = caseObj.appealFromStatus === 'TIER3' ? 'TIER3' : 'BANNED';
          decision = { nextStatus: backStatus, label: backStatus === 'TIER3' ? 'status:tier3' : 'status:appeal-denied', eventType: `${prefix}_APPEAL_DENIED`, actor: override.actor,
            message: `🔴 **Решение — ${who}:** апелляция по \`${tgId}\` **ОТКЛОНЕНА**, статус ${backStatus === 'TIER3' ? '**Tier 3 (только Max)**' : 'блокировки'} остаётся в силе.${override.note ? `\n\nКомментарий: ${override.note}` : ''}` };
        }
      }
    } else if (parsed.type === 'report') {
      const pctFor = Math.round(ratioFor * 100);
      const pctAgainst = Math.round(ratioAgainst * 100);
      if (totalScore >= BAN_QUORUM && ratioFor >= BAN_RATIO) {
        decision = { nextStatus: 'BANNED', label: 'status:banned', eventType: 'AUTO_BANNED', actor: 'DonMatteo Blacklist Judge',
          message: `🔨 **Автоматическое решение:** кворум набран (${totalScore} / ${BAN_QUORUM}), ЗА: ${tally.scoreFor} (${pctFor}%), ПРОТИВ: ${tally.scoreAgainst} (${pctAgainst}%). Пользователь \`${tgId}\` добавлен в \`blacklist.txt\`.` };
      } else if (totalScore >= BAN_QUORUM && ratioAgainst >= BAN_RATIO) {
        decision = { nextStatus: 'REJECTED', label: 'status:rejected', eventType: 'AUTO_REJECTED', actor: 'DonMatteo Blacklist Judge',
          message: `⚪ **Автоматическое решение:** заявка по \`${tgId}\` **отклонена** (голосов: ${totalScore} / ${BAN_QUORUM} · ЗА: ${tally.scoreFor} [${pctFor}%], ПРОТИВ: ${tally.scoreAgainst} [${pctAgainst}%]).` };
      } else if (expired) {
        if (AUTO_TIER3_PARTIAL && tally.scoreFor >= PARTIAL_MIN_SCORE && ratioFor >= PARTIAL_MIN_RATIO) {
          const completedRound = Number(caseObj.revoteRound || 0) + 1;
          if (REVOTE_ENABLED && completedRound <= MAX_REVOTE_ROUNDS) {
            pauseForRevoteDecision = { completedRound, nextRevoteAt: new Date(now + REVOTE_DELAY_MS).toISOString(), pctFor, pctAgainst };
          } else {
            decision = { nextStatus: 'TIER3', label: 'status:tier3', eventType: 'AUTO_TIER3', actor: 'DonMatteo Blacklist Judge', tier3Days: TIER3_TTL_DAYS, tier3Reason: 'partial_quorum', revoteRound: completedRound,
              message: `🟠 **Автоматическое решение:** после финального раунда кворум не набран (${totalScore} / ${BAN_QUORUM}, ЗА: ${tally.scoreFor} [${pctFor}%]). Пользователь \`${tgId}\` оставлен в **Tier 3 (только \`blacklist-max.txt\`)**${TIER3_TTL_DAYS > 0 ? ` на ${TIER3_TTL_DAYS} дн.` : ' бессрочно'}.` };
          }
        } else {
          decision = { nextStatus: 'REJECTED', label: 'status:rejected', eventType: 'AUTO_REJECTED', actor: 'DonMatteo Blacklist Judge',
            message: `⚪ **Автоматическое решение:** заявка по \`${tgId}\` **отклонена** (голосов: ${totalScore} / ${BAN_QUORUM} · ЗА: ${tally.scoreFor} [${pctFor}%], ПРОТИВ: ${tally.scoreAgainst} [${pctAgainst}%]).` };
        }
      }
    } else {
      const pctFor = Math.round(ratioFor * 100);
      const pctAgainst = Math.round(ratioAgainst * 100);
      if (totalScore >= APPEAL_QUORUM && ratioFor >= APPEAL_RATIO) {
        decision = { nextStatus: 'UNBANNED', label: 'status:unbanned', eventType: 'AUTO_UNBANNED', actor: 'DonMatteo Blacklist Judge', unbanReasonType: 'acquitted',
          message: `✅ **Автоматическое решение по апелляции:** кворум набран (${totalScore} / ${APPEAL_QUORUM}), ЗА: ${tally.scoreFor} (${pctFor}%), ПРОТИВ: ${tally.scoreAgainst} (${pctAgainst}%). Пользователь \`${tgId}\` **оправдан (невиновность доказана)** и исключён из активных списков.` };
      } else if ((totalScore >= APPEAL_QUORUM && ratioAgainst >= APPEAL_RATIO) || expired) {
        const backStatus = caseObj.appealFromStatus === 'TIER3' ? 'TIER3' : 'BANNED';
        decision = { nextStatus: backStatus, label: backStatus === 'TIER3' ? 'status:tier3' : 'status:appeal-denied', eventType: 'AUTO_APPEAL_DENIED', actor: 'DonMatteo Blacklist Judge',
          message: `🔴 **Автоматическое решение по апелляции:** апелляция по \`${tgId}\` **отклонена** (голосов: ${totalScore} / ${APPEAL_QUORUM} · ЗА: ${tally.scoreFor} [${pctFor}%], ПРОТИВ: ${tally.scoreAgainst} [${pctAgainst}%]).` };
      }
    }

    if (pauseForRevoteDecision) {
      caseObj.status = 'TIER3';
      caseObj.tier3Reason = 'partial_quorum';
      caseObj.revoteRound = pauseForRevoteDecision.completedRound;
      caseObj.nextRevoteAt = pauseForRevoteDecision.nextRevoteAt;
      caseObj.tier3ExpiresAt = null;
      caseObj.activeIssue = {
        ...caseObj.activeIssue,
        pausedForRevote: true,
        revoteRound: pauseForRevoteDecision.completedRound,
        nextRevoteAt: pauseForRevoteDecision.nextRevoteAt,
      };
      appendTimeline(caseObj, {
        eventKey: `auto-tier3-${issue.number}-r${pauseForRevoteDecision.completedRound}`,
        type: 'AUTO_TIER3',
        at: new Date().toISOString(),
        actor: 'DonMatteo Blacklist Judge',
        issueNumber: issue.number,
        issueUrl: issue.html_url,
        scoreFor: tally.scoreFor,
        scoreAgainst: tally.scoreAgainst,
        note: `Недобор кворума (${totalScore}/${BAN_QUORUM}, ЗА ${pauseForRevoteDecision.pctFor}%) — перенесён в Tier 3 (Max), повторное голосование через ${Math.round(REVOTE_DELAY_MS / 3600_000)} ч (раунд ${pauseForRevoteDecision.completedRound + 1}/${1 + MAX_REVOTE_ROUNDS})`,
      });
      if (GITHUB_TOKEN) {
        await ghApi(`/repos/${REPOSITORY}/issues/${issue.number}/labels`, { method: 'POST', body: JSON.stringify({ labels: ['status:tier3'] }) }).catch(() => {});
        await ghApi(`/repos/${REPOSITORY}/issues/${issue.number}/comments`, {
          method: 'POST',
          body: JSON.stringify({ body: `🟠 **Автоматическое решение:** кворум не набран (${totalScore} / ${BAN_QUORUM}, ЗА: ${tally.scoreFor} [${pauseForRevoteDecision.pctFor}%]). Кейс перенесён в **Tier 3 (только \`blacklist-max.txt\`)**. Повторное голосование (раунд ${pauseForRevoteDecision.completedRound + 1}/${1 + MAX_REVOTE_ROUNDS}) стартует автоматически через ${Math.round(REVOTE_DELAY_MS / 3600_000)} ч — или сразу при добавлении новых доказательств. Все отданные голоса сохранены.` }),
        }).catch(() => {});
      }
      caseObj.updatedAt = new Date().toISOString();
      saveCase(caseObj);
      continue;
    }

    if (decision) {
      caseObj.status = decision.nextStatus;
      caseObj.activeIssue = null;
      if (decision.nextStatus === 'BANNED' && !/_APPEAL_DENIED$/.test(decision.eventType)) {
        caseObj.banCount = (Number(caseObj.banCount) || 0) + 1;
        caseObj.hadPastBan = true;
        caseObj.unbanReasonType = null;
        caseObj.nextRevoteAt = null;
        caseObj.tier3ExpiresAt = null;
        caseObj.tier3Reason = null;
        caseObj.appealFromStatus = null;
        const isRecid = caseObj.banCount >= 2 || (Boolean(caseObj.hadPastBan) && caseObj.banCount > 1);
        caseObj.isRecidivist = isRecid;
        if (isRecid && gov.autoPermanentOnRecidivism !== false) {
          caseObj.expiresAt = null;
        } else if (Number(decision.durationDays || 0) > 0) {
          caseObj.expiresAt = new Date(Date.now() + Number(decision.durationDays) * 86400_000).toISOString();
        }
      } else if (decision.nextStatus === 'TIER3') {
        caseObj.tier3Reason = decision.tier3Reason || caseObj.tier3Reason || 'manual';
        caseObj.nextRevoteAt = null;
        caseObj.expiresAt = null;
        caseObj.appealFromStatus = null;
        if (decision.revoteRound !== undefined) caseObj.revoteRound = decision.revoteRound;
        const t3Days = decision.tier3Days !== undefined ? Number(decision.tier3Days) : TIER3_TTL_DAYS;
        caseObj.tier3ExpiresAt = t3Days > 0 ? new Date(Date.now() + t3Days * 86400_000).toISOString() : null;
      } else if (decision.nextStatus === 'UNBANNED') {
        caseObj.unbanReasonType = decision.unbanReasonType || (parsed.type === 'appeal' ? 'acquitted' : 'pardoned');
        caseObj.expiresAt = null;
        caseObj.nextRevoteAt = null;
        caseObj.tier3ExpiresAt = null;
        caseObj.appealFromStatus = null;
      } else {
        caseObj.nextRevoteAt = null;
        caseObj.tier3ExpiresAt = null;
        caseObj.appealFromStatus = null;
      }
      appendTimeline(caseObj, {
        eventKey: `verdict-${issue.number}-${decision.eventType}`, type: decision.eventType,
        at: new Date().toISOString(), actor: decision.actor, issueNumber: issue.number,
        issueUrl: issue.html_url, scoreFor: tally.scoreFor, scoreAgainst: tally.scoreAgainst, note: override?.note || '',
      });
      await finalizeIssue(issue.number, decision.label, decision.message);
      await dispatchWebhooks(config, decision.nextStatus === 'BANNED' ? 'banDecided' : 'unbanDecided', { telegramId: tgId, status: decision.nextStatus, unbanReasonType: caseObj.unbanReasonType || null, isRecidivist: Boolean(caseObj.isRecidivist), expiresAt: caseObj.expiresAt || null, tier3ExpiresAt: caseObj.tier3ExpiresAt || null });
    }

    const afterCaseSnapshot = JSON.stringify({ ...caseObj, updatedAt: '' });
    if (afterCaseSnapshot !== beforeCaseSnapshot) {
      caseObj.updatedAt = new Date().toISOString();
      saveCase(caseObj);
    }
  }

  // Reconcile any PENDING/APPEALED case whose active GitHub Issue is already closed
  // (protects against manual Issue closures or restored case files!)
  const openNumSet = new Set(openIssues.filter((i) => i && !i.pull_request).map((i) => Number(i.number)));
  const caseFilesOnDisk = fs.readdirSync(CASES_DIR).filter((f) => f.endsWith('.json'));
  for (const cf of caseFilesOnDisk) {
    const c = readJson(path.join(CASES_DIR, cf), null);
    if (!c || !c.telegramId) continue;
    if (c.status !== 'PENDING' && c.status !== 'APPEALED') continue;
    const issNum = Number(c.activeIssue?.number || c.latestIssueNumber || 0);
    if (!issNum || openNumSet.has(issNum)) continue;

    try {
      const closedIss = await ghApi(`/repos/${REPOSITORY}/issues/${issNum}`);
      if (!closedIss || closedIss.state !== 'closed') continue;
      const issLabels = (closedIss.labels || []).map((l) => String(l.name || '').toLowerCase());
      const { override, commentCount } = await inspectIssueComments(issNum);
      const isAppeal = c.status === 'APPEALED' || c.activeIssue?.type === 'appeal' || issLabels.includes('appeal');

      let nextStatus = isAppeal ? 'BANNED' : 'REJECTED';
      let evType = isAppeal ? 'ADMIN_APPEAL_DENIED' : 'ADMIN_REJECTED';
      let actor = override?.actor || closedIss.closed_by?.login || 'DonMatteo Blacklist Judge';
      let note = override?.note || 'Issue закрыт';

      if (issLabels.includes('status:deleted') || (override && override.command === 'delete')) {
        eraseCaseCompletelyFromDisk(c.telegramId, c);
        console.log(`Erased deleted Issue #${issNum} for ID ${c.telegramId}`);
        continue;
      }
      if (override) {
        const prefix = override.actorRole === 'admin' ? 'ADMIN' : 'MOD';
        if (override.command === 'unban' || (override.command === 'approve' && isAppeal)) {
          nextStatus = 'UNBANNED'; evType = `${prefix}_UNBANNED`;
        } else if (override.command === 'tier3' && !isAppeal) {
          nextStatus = 'TIER3'; evType = `${prefix}_TIER3`;
        } else if (override.command === 'ban' || (override.command === 'approve' && !isAppeal)) {
          nextStatus = 'BANNED'; evType = `${prefix}_BANNED`;
        } else if (override.command === 'deny' && isAppeal) {
          nextStatus = c.appealFromStatus === 'TIER3' ? 'TIER3' : 'BANNED'; evType = `${prefix}_APPEAL_DENIED`;
        } else {
          nextStatus = 'REJECTED'; evType = `${prefix}_REJECTED`;
        }
      } else if (issLabels.includes('status:tier3')) {
        nextStatus = 'TIER3'; evType = 'ADMIN_TIER3';
      } else if (issLabels.includes('status:banned')) {
        nextStatus = 'BANNED'; evType = 'ADMIN_BANNED';
      } else if (issLabels.includes('status:unbanned')) {
        nextStatus = 'UNBANNED'; evType = 'ADMIN_UNBANNED';
      } else if (issLabels.includes('status:rejected')) {
        nextStatus = 'REJECTED'; evType = 'ADMIN_REJECTED';
      } else if (issLabels.includes('status:appeal-denied')) {
        nextStatus = 'BANNED'; evType = 'ADMIN_APPEAL_DENIED';
      }

      c.status = nextStatus;
      c.activeIssue = null;
      c.commentCount = Math.max(c.commentCount || 0, commentCount || 0);
      appendTimeline(c, {
        eventKey: `reconciled-${issNum}-${evType}`,
        type: evType,
        at: override?.at || closedIss.closed_at || new Date().toISOString(),
        actor,
        issueNumber: issNum,
        issueUrl: closedIss.html_url,
        note,
      });
      c.updatedAt = new Date().toISOString();
      saveCase(c);
      console.log(`Reconciled closed Issue #${issNum} for ID ${c.telegramId} -> ${nextStatus}`);
    } catch (err) {
      console.warn(`Could not reconcile closed issue #${issNum}:`, err.message);
    }
  }
}

function rebuildFeedsAndIndex() {
  const { entriesMap: externalMap, sourcesList, generatedAt: externalSyncedAt } = loadExternalRegistry();
  const externalIds = Array.from(externalMap.keys()).sort((a, b) => Number(a) - Number(b));

  const caseFiles = fs.readdirSync(CASES_DIR).filter((f) => f.endsWith('.json'));
  const allCases = [];

  for (const file of caseFiles) {
    const c = readJson(path.join(CASES_DIR, file), null);
    if (c && c.telegramId) {
      const extInfo = externalMap.get(String(c.telegramId)) || null;
      c.inBedolagaUpstream = Boolean(extInfo && extInfo.sources.some((s) => s.id === 'bedolaga'));
      c.externalSources = extInfo ? extInfo.sources : [];
      if (extInfo) c.bedolagaReason = extInfo.reason;
      if (!c.evidenceFolder) c.evidenceFolder = getUserFolderRel(c.category, c.telegramId, (c.usernames || [])[0] || '');

      // Rebuild deduplicated reporters[] from author + timeline REPORT_OPENED/REPORT_MERGED/PROOF_ADDED/REPORTER_ADDED events (respecting reportersRemoved)
      const rmSet = new Set((Array.isArray(c.reportersRemoved) ? c.reportersRemoved : []).map((x) => String(x).toLowerCase()));
      if (Array.isArray(c.reporters)) {
        c.reporters = c.reporters.filter((r) => r && !rmSet.has(String(r).toLowerCase()));
      }
      if (c.author) addReporter(c, c.author);
      for (const ev of (c.timeline || [])) {
        if (ev && ev.actor && ['REPORT_OPENED', 'REPORT_MERGED', 'PROOF_ADDED'].includes(ev.type)) {
          addReporter(c, ev.actor);
        }
        if (ev && ev.type === 'REPORTER_ADDED' && ev.targetReporter) {
          addReporter(c, ev.targetReporter);
        }
        if (ev && Array.isArray(ev.evidence)) {
          ev.evidence = Array.from(new Set(ev.evidence));
        }
      }

      c.evidence = Array.from(new Set(Array.isArray(c.evidence) ? c.evidence : []));
      const folderAbs = path.join(ROOT, c.evidenceFolder);
      if (fs.existsSync(folderAbs)) {
        const localFiles = fs.readdirSync(folderAbs).filter((f) => f !== 'README.md' && f !== 'case.json').sort();
        for (const lf of localFiles) {
          const rel = `${c.evidenceFolder}/${lf}`;
          if (!c.evidence.includes(rel)) c.evidence.push(rel);
        }
      }
      // Migrate external-only direct unbans out of community cases into `data/unbans.json`
      const tlArr = Array.isArray(c.timeline) ? c.timeline : [];
      const hasCommunityLifecycle = tlArr.some((ev) =>
        ev && ['REPORT_OPENED', 'REPORT_MERGED', 'APPEAL_OPENED', 'AUTO_BANNED', 'ADMIN_BANNED', 'MOD_BANNED', 'AUTO_REJECTED', 'ADMIN_REJECTED', 'MOD_REJECTED'].includes(ev.type || '')
      );
      const isExternalOnlyUnban = Boolean(
        c.externalOnlyUnban ||
        (c.status === 'UNBANNED' && c.category === 'appeals' && !(c.evidence && c.evidence.length) && !hasCommunityLifecycle)
      );
      if (isExternalOnlyUnban) {
        const uStore = readJson(UNBANS_PATH, { version: 1, updatedAt: null, entries: {} });
        uStore.entries = uStore.entries && typeof uStore.entries === 'object' ? uStore.entries : {};
        const lastEv = tlArr[tlArr.length - 1] || {};
        for (const oneId of getCaseAllTelegramIds(c)) {
          if (!uStore.entries[oneId]) {
            uStore.entries[oneId] = {
              telegramId: oneId,
              at: lastEv.at || c.updatedAt || new Date().toISOString(),
              actor: lastEv.actor || c.author || 'DonMatteoVPN',
              reason: lastEv.note || 'Бан из сторонних баз снят администратором',
              originalReason: String(c.bedolagaReason || c.summary || '').slice(0, 260),
              sources: Array.isArray(c.externalSources) ? c.externalSources.map((s) => s.name || s.id) : [],
            };
          }
        }
        uStore.updatedAt = new Date().toISOString();
        writeJson(UNBANS_PATH, uStore);
        try { fs.rmSync(path.join(CASES_DIR, file), { force: true }); } catch {}
        console.log(`Migrated external-only unban ${c.telegramId} from data/cases/ to data/unbans.json`);
        continue;
      }

      writeFolderDossier(c);
      allCases.push(c);
    }
  }

  allCases.sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0));

  // Auto-expire temporary bans & infer unbanReasonType/banCount/isRecidivist
  const expireNowMs = Date.now();
  const autoPermRecid = config?.governance?.autoPermanentOnRecidivism !== false;
  for (const c of allCases) {
    const tl = Array.isArray(c.timeline) ? c.timeline : [];
    const banEvents = tl.filter((ev) => /_BANNED$/.test(ev?.type || '')).length;
    if (!c.banCount && (banEvents > 0 || c.status === 'BANNED')) c.banCount = Math.max(banEvents, c.status === 'BANNED' ? 1 : 0);
    if (c.isRecidivist === undefined) c.isRecidivist = (Number(c.banCount) || 0) >= 2;
    if (c.isRecidivist && autoPermRecid && c.status === 'BANNED') c.expiresAt = null;
    if (c.status === 'BANNED' && c.expiresAt && (Date.parse(c.expiresAt) || Infinity) <= expireNowMs) {
      c.status = 'UNBANNED';
      c.hadPastBan = true;
      c.unbanReasonType = 'pardoned';
      const oldExp = c.expiresAt;
      c.expiresAt = null;
      appendTimeline(c, {
        eventKey: `temp-ban-expired-${oldExp}`,
        type: 'TEMP_BAN_EXPIRED',
        at: new Date(expireNowMs).toISOString(),
        actor: 'DonMatteo Blacklist Judge',
        note: 'Срок временного бана истёк — автоматическое снятие (помилован)',
      });
      c.updatedAt = new Date(expireNowMs).toISOString();
      saveCase(c);
      writeFolderDossier(c);
      dispatchWebhooks(config, 'unbanDecided', { telegramId: c.telegramId, status: 'UNBANNED', unbanReasonType: 'pardoned', reason: 'TEMP_BAN_EXPIRED' }).catch(() => {});
    }
    if (c.status === 'TIER3' && c.tier3ExpiresAt && (Date.parse(c.tier3ExpiresAt) || Infinity) <= expireNowMs) {
      const oldT3Exp = c.tier3ExpiresAt;
      c.status = 'REJECTED';
      c.tier3ExpiresAt = null;
      c.nextRevoteAt = null;
      appendTimeline(c, {
        eventKey: `tier3-expired-${oldT3Exp}`,
        type: 'AUTO_TIER3_EXPIRED',
        at: new Date(expireNowMs).toISOString(),
        actor: 'DonMatteo Blacklist Judge',
        note: 'Истёк срок наблюдения в Tier 3 без новых доказательств — снят из Max и перенесён в архив',
      });
      c.updatedAt = new Date(expireNowMs).toISOString();
      saveCase(c);
      writeFolderDossier(c);
    }
    if (c.status === 'UNBANNED' && !c.unbanReasonType) {
      const hasAutoUnban = tl.some((ev) => ev?.type === 'AUTO_UNBANNED' || ev?.type === 'APPEAL_OPENED');
      c.unbanReasonType = hasAutoUnban ? 'acquitted' : 'pardoned';
    }
  }

  const whitelistSet = new Set();
  for (const it of (Array.isArray(config?.systemWhitelist) ? config.systemWhitelist : [])) {
    const clean = String(typeof it === 'object' ? it?.id : it || '').replace(/\D/g, '');
    if (/^\d{4,15}$/.test(clean)) whitelistSet.add(clean);
  }
  const consensusMin = Math.max(2, Number(config?.externalPolicy?.consensusMinSources) || 2);
  const classifyUnbanScope = (rec, id) => {
    if (whitelistSet.has(String(id))) return 'all';
    if (rec?.scope === 'verified_only' || rec?.scope === 'all') return rec.scope;
    const r = String(rec?.reason || '');
    if (/без доказательств|доказательств нет|ссылка не выдает доказательств|необоснован/i.test(r)) return 'verified_only';
    return 'all';
  };

  // Load atomic mass-unban registry (`data/unbans.json`) & apply to local BANNED/APPEALED cases only if scope === 'all' and newer!
  const unbansStore = readJson(UNBANS_PATH, { version: 2, entries: {} });
  const unbanEntriesMap = unbansStore && typeof unbansStore.entries === 'object' ? unbansStore.entries : {};
  for (const c of allCases) {
    if (c.status !== 'BANNED' && c.status !== 'APPEALED') continue;
    const caseIds = getCaseAllTelegramIds(c);
    const hitPair = caseIds.map((id) => [id, unbanEntriesMap[id]]).find(([, rec]) => Boolean(rec));
    if (!hitPair) continue;
    const [hitId, hitEntry] = hitPair;
    if (classifyUnbanScope(hitEntry, hitId) !== 'all') continue;
    const unbanMs = Date.parse(hitEntry.at || '') || 0;
    const caseUpdatedMs = Date.parse(c.updatedAt || '') || 0;
    if (unbanMs >= caseUpdatedMs - 5000) {
      c.status = 'UNBANNED';
      c.hadPastBan = true;
      c.activeIssue = null;
      appendTimeline(c, {
        eventKey: `bulk-unban-${hitEntry.at || c.telegramId}`,
        type: 'ADMIN_UNBANNED',
        at: hitEntry.at || new Date().toISOString(),
        actor: hitEntry.actor || 'DonMatteoVPN',
        note: hitEntry.reason || 'Массовый разбан администратором',
      });
      c.updatedAt = hitEntry.at || new Date().toISOString();
      saveCase(c);
      writeFolderDossier(c);
    }
  }

  const activeBanned = allCases.filter((c) => c.status === 'BANNED' || (c.status === 'APPEALED' && c.appealFromStatus !== 'TIER3'));
  const activeBannedMap = new Map();
  for (const c of activeBanned) {
    for (const oneId of getCaseAllTelegramIds(c)) {
      if (whitelistSet.has(oneId)) continue;
      if (!activeBannedMap.has(oneId)) activeBannedMap.set(oneId, c);
    }
  }
  const activeTier3Forum = allCases.filter((c) => c.status === 'TIER3' || (c.status === 'APPEALED' && c.appealFromStatus === 'TIER3'));
  const tier3ForumMap = new Map();
  for (const c of activeTier3Forum) {
    for (const oneId of getCaseAllTelegramIds(c)) {
      if (whitelistSet.has(oneId) || activeBannedMap.has(oneId)) continue;
      if (!tier3ForumMap.has(oneId)) tier3ForumMap.set(oneId, c);
    }
  }
  const allUnbannedIds = new Set();
  const verifiedOnlyUnbannedIds = new Set();
  for (const c of allCases.filter((x) => x.status === 'UNBANNED')) {
    for (const oneId of getCaseAllTelegramIds(c)) allUnbannedIds.add(oneId);
  }
  for (const [rawId, rec] of Object.entries(unbanEntriesMap)) {
    const clean = String(rawId || '').replace(/\D/g, '');
    if (!/^\d{5,15}$/.test(clean) || activeBannedMap.has(clean)) continue;
    if (classifyUnbanScope(rec, clean) === 'all') allUnbannedIds.add(clean);
    else verifiedOnlyUnbannedIds.add(clean);
  }
  const nowIso = new Date().toISOString();
  const pagesUrl = config.pagesUrl || 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist';
  const cleanPagesUrl = pagesUrl.replace(/\/+$/, '');

  // Tier 1: Strict verified DonMatteo cases only (NO "ЧС: " prefix!)
  const verifiedSorted = Array.from(activeBannedMap.keys()).sort((a, b) => Number(a) - Number(b));
  writeTextIfChanged(BLACKLIST_TXT_PATH, [
    '# DonMatteo Eco System — VPN Blacklist — Tier 1: Проверенный чёрный список (с доказательствами)',
    `# Портал и доказательства: ${pagesUrl}`,
    `# Активных банов: ${verifiedSorted.length} | Whitelist исключено: ${whitelistSet.size} | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # <причина бана>',
    ...verifiedSorted.map((id) => {
      const c = activeBannedMap.get(id);
      const caseUrl = `${cleanPagesUrl}/#/case/${id}`;
      const altNote = String(c.telegramId) !== String(id) ? ` (доп. аккаунт ID ЧС: ${c.telegramId})` : '';
      return `${id} # [DonMatteo] ${c.category || 'нарушение'} — ${caseUrl}${altNote}`;
    }),
    '',
  ].join('\n'));

  const bannedEmailLines = [];
  const seenBannedEmails = new Set();
  const nonTgBannedCases = [];
  for (const id of verifiedSorted) {
    const c = activeBannedMap.get(id);
    const reason = buildCaseReasonLine(c);
    for (const em of normalizeEmailList(c.emails || [])) {
      if (seenBannedEmails.has(em)) continue;
      seenBannedEmails.add(em);
      bannedEmailLines.push(`${em} # ID ${id} — ${reason}`);
    }
  }
  for (const c of activeBanned) {
    const cIds = getCaseAllTelegramIds(c);
    if (cIds.length > 0) continue;
    nonTgBannedCases.push(c);
    const reason = buildCaseReasonLine(c);
    for (const em of normalizeEmailList(c.emails || [])) {
      if (seenBannedEmails.has(em)) continue;
      seenBannedEmails.add(em);
      bannedEmailLines.push(`${em} # ${reason}`);
    }
  }
  bannedEmailLines.sort();
  writeTextIfChanged(FEEDS_EMAILS_PATH, [
    '# DonMatteo Eco System — VPN Blacklist — Заблокированные Email-адреса',
    `# Портал и доказательства: ${pagesUrl}`,
    `# Активных email в ЧС: ${bannedEmailLines.length} | Обновлено (UTC): ${nowIso}`,
    '# Формат: <email> # ID <telegram_id> — <причина бана>',
    ...bannedEmailLines,
    '',
  ].join('\n'));

  // Build Tier 1+2 (Verified Merged), Consensus, and Tier 3 (Max) maps
  const verifiedMergedMap = new Map();
  const consensusMap = new Map();
  const maxMap = new Map();
  for (const id of verifiedSorted) {
    const c = activeBannedMap.get(id);
    const caseUrl = `${cleanPagesUrl}/#/case/${id}`;
    const altNote = String(c.telegramId) !== String(id) ? ` (доп. аккаунт ID ЧС: ${c.telegramId})` : '';
    const lineReason = `[DonMatteo] ${c.category || 'нарушение'} — ${caseUrl}${altNote}`;
    verifiedMergedMap.set(id, lineReason);
    consensusMap.set(id, lineReason);
    maxMap.set(id, lineReason);
  }

  const tier2OnlyIds = [];
  const tier3ActiveIds = [];
  const consensusExtOnlyIds = [];

  for (const id of externalIds) {
    if (whitelistSet.has(id) || allUnbannedIds.has(id)) continue;
    const extInfo = externalMap.get(id);
    if (!extInfo) continue;
    const srcTag = (extInfo.sources || []).map((s) => s.name).join(' + ') || 'External';
    const r = extInfo.reason || `Бан из ${srcTag}`;

    if (extInfo.trustTier === 'verified') {
      if (!verifiedOnlyUnbannedIds.has(id)) {
        if (!verifiedMergedMap.has(id)) {
          verifiedMergedMap.set(id, `[${srcTag}] ${r}`);
          tier2OnlyIds.push(id);
        }
        if (!consensusMap.has(id)) {
          consensusMap.set(id, `[${srcTag}] ${r}`);
          consensusExtOnlyIds.push(id);
        }
        if (!maxMap.has(id)) maxMap.set(id, `[${srcTag}] ${r}`);
      }
    } else {
      // Tier 3 (unverified): stays in maxMap (even if verified_only unbanned!), enters consensusMap if >= consensusMin
      tier3ActiveIds.push(id);
      const cTag = extInfo.consensus ? ` x${extInfo.sourceCount}` : '';
      const unvLine = `[Unverified${cTag}: ${srcTag}] ${r}`;
      if (extInfo.consensus && !consensusMap.has(id)) {
        consensusMap.set(id, unvLine);
        consensusExtOnlyIds.push(id);
      }
      if (!maxMap.has(id)) {
        maxMap.set(id, unvLine);
      }
    }
  }

  const activeExternalVerifiedIds = externalIds.filter((id) => {
    const e = externalMap.get(id);
    return e && e.trustTier === 'verified' && !whitelistSet.has(id) && !allUnbannedIds.has(id) && !verifiedOnlyUnbannedIds.has(id);
  });
  const activeExternalUnverifiedIds = externalIds.filter((id) => {
    const e = externalMap.get(id);
    return e && e.trustTier !== 'verified' && !whitelistSet.has(id) && !allUnbannedIds.has(id);
  });

  writeTextIfChanged(EXTERNAL_MERGED_TXT_PATH, [
    '# DonMatteo Eco System — VPN Blacklist — Tier 2: Проверенные внешние источники (за вычетом разбанов и Whitelist)',
    `# Подключено Tier 2 источников: ${sourcesList.filter((s) => s.enabled !== false && s.trustTier === 'verified').length} | Активных ID: ${activeExternalVerifiedIds.length} | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # [Источник] <причина бана>',
    ...activeExternalVerifiedIds.map((id) => {
      const extInfo = externalMap.get(id);
      const srcTag = (extInfo?.verifiedSources || extInfo?.allSources || []).join(' + ') || 'External';
      return `${id} # [${srcTag}] ${extInfo?.reason || 'Внешний чёрный список'}`;
    }),
    '',
  ].join('\n'));

  writeTextIfChanged(EXTERNAL_UNVERIFIED_TXT_PATH, [
    '# DonMatteo Eco System — VPN Blacklist — Tier 3: Внешние источники без строгих пруфов (за вычетом подтверждённых апелляций и Whitelist)',
    `# Подключено Tier 3 источников: ${sourcesList.filter((s) => s.enabled !== false && s.trustTier !== 'verified').length} | Активных ID: ${activeExternalUnverifiedIds.length} | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # [Unverified: Источник] <причина бана>',
    ...activeExternalUnverifiedIds.map((id) => {
      const extInfo = externalMap.get(id);
      const srcTag = (extInfo?.unverifiedSources || extInfo?.allSources || []).join(' + ') || 'External';
      const cTag = extInfo?.consensus ? ` x${extInfo.sourceCount}` : '';
      return `${id} # [Unverified${cTag}: ${srcTag}] ${extInfo?.reason || 'Внешний чёрный список'}`;
    }),
    '',
  ].join('\n'));

  for (const id of Array.from(tier3ForumMap.keys()).sort((a, b) => Number(a) - Number(b))) {
    if (allUnbannedIds.has(id)) continue;
    const c = tier3ForumMap.get(id);
    const caseUrl = `${cleanPagesUrl}/#/case/${c.telegramId}`;
    const extInfo = externalMap.get(id) || null;
    const lineT3 = `[Tier3/Forum: мало пруфов] ${c.category || 'нарушение'} — ${caseUrl}`;
    if (!maxMap.has(id)) maxMap.set(id, lineT3);
    if (extInfo && (1 + (extInfo.sourceCount || 0)) >= consensusMin && !consensusMap.has(id)) {
      const extTag = (extInfo.sources || []).map((s) => s.name).join(' + ') || 'External';
      consensusMap.set(id, `[Consensus/Tier3: DonMatteo + ${extTag}] ${c.category || 'нарушение'} — ${caseUrl}`);
    }
  }

  const verifiedMergedSorted = Array.from(verifiedMergedMap.keys()).sort((a, b) => Number(a) - Number(b));
  const verifiedMergedContent = [
    '# DonMatteo Eco System — VPN Blacklist — Tier 1+2: Проверенный объединённый список (DonMatteo + проверенные внешние базы)',
    `# Портал и доказательства: ${pagesUrl}`,
    `# Всего записей: ${verifiedMergedSorted.length} (DonMatteo: ${verifiedSorted.length}, Tier 2: ${tier2OnlyIds.length}) | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # <причина бана>',
    ...verifiedMergedSorted.map((id) => `${id} # ${verifiedMergedMap.get(id)}`),
    '',
  ].join('\n');
  writeTextIfChanged(FEEDS_MERGED_PATH, verifiedMergedContent);
  writeTextIfChanged(FEEDS_VERIFIED_PATH, verifiedMergedContent);

  const consensusSorted = Array.from(consensusMap.keys()).sort((a, b) => Number(a) - Number(b));
  writeTextIfChanged(FEEDS_CONSENSUS_PATH, [
    `# DonMatteo Eco System — VPN Blacklist — Консенсусный фид (DonMatteo + Tier 2 + совпадения в >= ${consensusMin} независимых базах)`,
    `# Портал и доказательства: ${pagesUrl}`,
    `# Всего записей: ${consensusSorted.length} (DonMatteo: ${verifiedSorted.length}, Внешних: ${consensusExtOnlyIds.length}) | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # <причина бана>',
    ...consensusSorted.map((id) => `${id} # ${consensusMap.get(id)}`),
    '',
  ].join('\n'));

  const maxSorted = Array.from(maxMap.keys()).sort((a, b) => Number(a) - Number(b));
  const maxExtOnly = maxSorted.length - verifiedSorted.length;
  writeTextIfChanged(FEEDS_MAX_PATH, [
    '# DonMatteo Eco System — VPN Blacklist — Tier 3 Max (DonMatteo + все подключённые внешние базы вкл. без строгих пруфов; без Whitelist и подтверждённых апелляций)',
    `# Портал и доказательства: ${pagesUrl}`,
    `# Всего записей: ${maxSorted.length} (DonMatteo: ${verifiedSorted.length}, Внешние всего: ${maxExtOnly}) | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # <причина бана>',
    ...maxSorted.map((id) => `${id} # ${maxMap.get(id)}`),
    '',
  ].join('\n'));

  const richEntries = [];
  let bothSourcesCount = 0;

  for (const id of maxSorted) {
    const dmCase = activeBannedMap.get(id);
    const dmT3Case = !dmCase ? tier3ForumMap.get(id) : null;
    const extInfo = externalMap.get(id) || null;
    const extSourceNames = extInfo ? extInfo.sources.map((s) => s.name) : [];
    const inBed = Boolean(extInfo && extInfo.sources.some((s) => s.id === 'bedolaga'));

    if (dmCase) {
      if (extInfo) bothSourcesCount += 1;
      const srcIds = ['donmatteo', ...(extInfo ? extInfo.sources.map((s) => s.id) : [])];
      richEntries.push({
        telegramId: id,
        usernames: dmCase.usernames || [],
        emails: normalizeEmailList(dmCase.emails || []),
        status: dmCase.status,
        trustTier: 'verified',
        sourceCount: 1 + (extInfo?.sourceCount || 0),
        consensus: Boolean((extInfo?.sourceCount || 0) >= 1),
        reporters: dmCase.reporters || [dmCase.author || 'DonMatteoVPN'],
        reporterCount: (dmCase.reporters || [dmCase.author || 'DonMatteoVPN']).length,
        source: srcIds.join('+'),
        sources: ['DonMatteo Eco System', ...extSourceNames],
        inDonMatteo: true,
        inBedolaga: inBed,
        category: dmCase.category || 'other',
        categoryLabel: getCategoryLabel(dmCase.category),
        reason: buildCaseReasonLine(dmCase),
        externalReason: extInfo ? extInfo.reason : null,
        evidenceCount: (dmCase.evidence || []).length,
        evidenceFolder: dmCase.evidenceFolder || null,
        caseUrl: `${cleanPagesUrl}/#/case/${dmCase.telegramId}`,
        updatedAt: dmCase.updatedAt || nowIso,
      });
    } else if (dmT3Case) {
      const srcIds = ['donmatteo-tier3', ...(extInfo ? extInfo.sources.map((s) => s.id) : [])];
      richEntries.push({
        telegramId: id,
        usernames: dmT3Case.usernames || [],
        emails: normalizeEmailList(dmT3Case.emails || []),
        status: 'TIER3',
        trustTier: 'unverified',
        forumTier3: true,
        sourceCount: 1 + (extInfo?.sourceCount || 0),
        consensus: Boolean(extInfo && (1 + (extInfo.sourceCount || 0)) >= consensusMin),
        reporters: dmT3Case.reporters || [dmT3Case.author || 'DonMatteoVPN'],
        reporterCount: (dmT3Case.reporters || [dmT3Case.author || 'DonMatteoVPN']).length,
        source: srcIds.join('+'),
        sources: ['DonMatteo Tier 3 (мало пруфов)', ...extSourceNames],
        inDonMatteo: true,
        inBedolaga: inBed,
        category: dmT3Case.category || 'other',
        categoryLabel: getCategoryLabel(dmT3Case.category),
        reason: buildCaseReasonLine(dmT3Case),
        externalReason: extInfo ? extInfo.reason : null,
        evidenceCount: (dmT3Case.evidence || []).length,
        evidenceFolder: dmT3Case.evidenceFolder || null,
        revoteRound: Number(dmT3Case.revoteRound || 0),
        nextRevoteAt: dmT3Case.nextRevoteAt || null,
        tier3ExpiresAt: dmT3Case.tier3ExpiresAt || null,
        caseUrl: `${cleanPagesUrl}/#/case/${dmT3Case.telegramId}`,
        updatedAt: dmT3Case.updatedAt || nowIso,
      });
    } else {
      const isTier2 = extInfo?.trustTier === 'verified' && !verifiedOnlyUnbannedIds.has(id);
      richEntries.push({
        telegramId: id,
        usernames: [],
        emails: [],
        status: 'EXTERNAL_UPSTREAM',
        trustTier: isTier2 ? 'verified' : 'unverified',
        sourceCount: extInfo?.sourceCount || extSourceNames.length || 1,
        consensus: Boolean(extInfo?.consensus),
        verifiedSources: extInfo?.verifiedSources || [],
        unverifiedSources: extInfo?.unverifiedSources || [],
        verifiedOnlyUnbanned: verifiedOnlyUnbannedIds.has(id),
        source: (extInfo?.sources || []).map((s) => s.id).join('+') || 'external',
        sources: extSourceNames,
        inDonMatteo: false,
        inBedolaga: inBed,
        category: 'upstream',
        categoryLabel: extSourceNames.join(' + ') || 'Внешний список',
        reason: extInfo?.reason || 'Внешний чёрный список',
        externalReason: extInfo?.reason || null,
        evidenceCount: 0,
        evidenceFolder: null,
        caseUrl: `${cleanPagesUrl}/#/bedolaga/${id}`,
        updatedAt: externalSyncedAt || nowIso,
      });
    }
  }

  for (const c of nonTgBannedCases) {
    const cEmails = normalizeEmailList(c.emails || []);
    if (!cEmails.length && !(c.usernames || []).length) continue;
    richEntries.push({
      telegramId: null,
      caseKey: c.telegramId,
      usernames: c.usernames || [],
      emails: cEmails,
      status: c.status,
      trustTier: 'verified',
      sourceCount: 1,
      consensus: false,
      reporters: c.reporters || [c.author || 'DonMatteoVPN'],
      reporterCount: (c.reporters || [c.author || 'DonMatteoVPN']).length,
      source: 'donmatteo',
      sources: ['DonMatteo Eco System'],
      inDonMatteo: true,
      inBedolaga: false,
      category: c.category || 'other',
      categoryLabel: getCategoryLabel(c.category),
      reason: buildCaseReasonLine(c),
      externalReason: null,
      evidenceCount: (c.evidence || []).length,
      evidenceFolder: c.evidenceFolder || null,
      caseUrl: `${cleanPagesUrl}/#/case/${c.telegramId}`,
      updatedAt: c.updatedAt || nowIso,
    });
  }

  const rawBase = `https://raw.githubusercontent.com/${REPOSITORY}/refs/heads/main`;
  writeJsonIfChanged(FEEDS_JSON_PATH, {
    schemaVersion: '7.0',
    service: config.serviceName || 'DonMatteo Eco System — VPN Blacklist',
    portalUrl: pagesUrl,
    repository: `https://github.com/${REPOSITORY}`,
    generatedAt: nowIso,
    note: 'Структурированный JSON API с уровнями доверия (Tier 1..3, консенсус, Whitelist). Для VPN-ботов выберите подходящий .txt фид в поле feeds.',
    feeds: {
      tier1Strict: `${rawBase}/blacklist.txt`,
      tier2VerifiedMerged: `${rawBase}/feeds/blacklist-verified.txt`,
      mergedCompat: `${rawBase}/feeds/blacklist-merged.txt`,
      consensus: `${rawBase}/feeds/blacklist-consensus.txt`,
      tier3Max: `${rawBase}/feeds/blacklist-max.txt`,
      externalVerified: `${rawBase}/feeds/external-merged.txt`,
      externalUnverified: `${rawBase}/feeds/external-unverified.txt`,
      emails: `${rawBase}/feeds/emails-blacklist.txt`,
    },
    stats: {
      totalActive: richEntries.length,
      donmatteoVerified: verifiedSorted.length,
      verifiedMerged: verifiedMergedSorted.length,
      tier2ExternalVerified: activeExternalVerifiedIds.length,
      tier3ExternalUnverified: activeExternalUnverifiedIds.length,
      consensusCount: consensusSorted.length,
      consensusMinSources: consensusMin,
      maxCount: maxSorted.length,
      externalUpstreamOnly: maxExtOnly,
      bothSources: bothSourcesCount,
      systemWhitelistCount: whitelistSet.size,
      unbannedAllCount: allUnbannedIds.size,
      unbannedVerifiedOnlyCount: verifiedOnlyUnbannedIds.size,
      connectedSources: sourcesList.filter((s) => s.enabled !== false).length,
    },
    sources: {
      donmatteo: {
        name: 'DonMatteo Eco System (с доказательствами)',
        feedUrl: `${rawBase}/blacklist.txt`,
        portalUrl: pagesUrl,
      },
      external: sourcesList,
    },
    entries: richEntries,
  });

  const bedSource = sourcesList.find((s) => s.id === 'bedolaga');
  const stats = {
    totalCases: allCases.length,
    banned: allCases.filter((c) => c.status === 'BANNED').length,
    pending: allCases.filter((c) => c.status === 'PENDING').length,
    appealed: allCases.filter((c) => c.status === 'APPEALED').length,
    unbanned: allCases.filter((c) => c.status === 'UNBANNED').length,
    rejected: allCases.filter((c) => c.status === 'REJECTED').length,
    bedolagaCount: bedSource ? bedSource.count : externalIds.length,
    externalTotal: externalIds.length,
    tier1Count: verifiedSorted.length,
    tier2Count: activeExternalVerifiedIds.length,
    tier3ActiveCount: activeExternalUnverifiedIds.length,
    tier3ForumCount: tier3ForumMap.size,
    tier3ForumCases: allCases.filter((c) => c.status === 'TIER3').length,
    verifiedMergedCount: verifiedMergedSorted.length,
    consensusCount: consensusSorted.length,
    maxCount: maxSorted.length,
    systemWhitelistCount: whitelistSet.size,
    unbannedAllCount: allUnbannedIds.size,
    unbannedVerifiedOnlyCount: verifiedOnlyUnbannedIds.size,
    acquittedCount: allCases.filter((c) => c.status === 'UNBANNED' && c.unbanReasonType === 'acquitted').length,
    pardonedCount: allCases.filter((c) => c.status === 'UNBANNED' && c.unbanReasonType !== 'acquitted').length,
    tempBanCount: allCases.filter((c) => c.status === 'BANNED' && c.expiresAt && Date.parse(c.expiresAt) > Date.now()).length,
    recidivistCount: allCases.filter((c) => Boolean(c.isRecidivist) || Number(c.banCount || 0) > 1).length,
    quarantinedSourcesCount: sourcesList.filter((s) => s.status === 'quarantined').length,
    emailsCount: bannedEmailLines.length,
    quorumMode: EFFECTIVE_QUORUMS.mode,
    effectiveBanQuorum: EFFECTIVE_QUORUMS.banQuorum,
    effectiveAppealQuorum: EFFECTIVE_QUORUMS.appealQuorum,
    activeUsersWindow: AUDIENCE_METRICS.activeUsersWindow,
    quorumWindowDays: EFFECTIVE_QUORUMS.windowDays,
    externalSources: sourcesList,
    bedolagaSyncedAt: externalSyncedAt,
  };

  writeJsonIfChanged(INDEX_PATH, {
    generatedAt: nowIso,
    stats,
    cases: allCases.map((c) => {
      const lastVerdict = Array.isArray(c.timeline) && c.timeline.length
        ? (c.timeline.slice().reverse().find((ev) => ev && /^((ADMIN|MOD|AUTO)_(BANNED|REJECTED|UNBANNED|APPEAL_DENIED))$/.test(ev.type || '')) || null)
        : null;
      const hadPastBan = Boolean(
        c.hadPastBan ||
        c.status === 'BANNED' ||
        (c.status === 'UNBANNED' && (c.inBedolagaUpstream || (Array.isArray(c.externalSources) && c.externalSources.length > 0))) ||
        (Array.isArray(c.timeline) && c.timeline.some((ev) => /_BANNED$/.test(ev?.type || '')))
      );
      const reps = Array.isArray(c.reporters)
        ? c.reporters
        : [c.author || (c.timeline && c.timeline[0]?.actor) || 'DonMatteoVPN'];
      return {
        telegramId: c.telegramId,
        telegramIds: getCaseAllTelegramIds(c),
        usernames: c.usernames || [],
        emails: normalizeEmailList(c.emails || []),
        status: c.status,
        hadPastBan,
        unbanReasonType: c.status === 'UNBANNED' ? (c.unbanReasonType || 'pardoned') : null,
        expiresAt: c.status === 'BANNED' ? (c.expiresAt || null) : null,
        revoteRound: Number(c.revoteRound || 0),
        nextRevoteAt: c.status === 'TIER3' ? (c.nextRevoteAt || null) : null,
        tier3ExpiresAt: c.status === 'TIER3' ? (c.tier3ExpiresAt || null) : null,
        tier3Reason: c.status === 'TIER3' ? (c.tier3Reason || null) : null,
        appealFromStatus: c.status === 'APPEALED' ? (c.appealFromStatus || null) : null,
        banCount: Number(c.banCount || 0),
        isRecidivist: Boolean(c.isRecidivist),
        inBedolagaUpstream: Boolean(c.inBedolagaUpstream),
        externalSources: c.externalSources || [],
        bedolagaReason: c.bedolagaReason || '',
        category: c.category || 'other',
        author: c.author || reps[0],
        reporters: reps,
        reporterCount: reps.length,
        evidenceFolder: c.evidenceFolder,
        summary: (c.summary || '').slice(0, 280),
        lastVerdict: lastVerdict ? {
          type: lastVerdict.type,
          actor: lastVerdict.actor,
          at: lastVerdict.at,
          note: lastVerdict.note || '',
        } : null,
        evidenceCount: (c.evidence || []).length,
        lastProofAt: c.lastProofAt || null,
        previewImages: (c.evidence || []).filter(isImagePath).slice(0, 3),
        commentCount: c.commentCount || 0,
        latestIssueNumber: c.latestIssueNumber || c.activeIssue?.number || null,
        timelineCount: (c.timeline || []).length,
        activeIssue: c.activeIssue || null,
        votes: {
          scoreFor: c.votes?.scoreFor || 0,
          scoreAgainst: c.votes?.scoreAgainst || 0,
          voterCount: (c.votes?.voters || []).length,
        },
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      };
    }),
  }, FORCE_SYNC);

  console.log(`Rebuilt feeds: tier1=${verifiedSorted.length}, tier2=${activeExternalVerifiedIds.length}, verifiedMerged=${verifiedMergedSorted.length}, consensus=${consensusSorted.length}, tier3Active=${activeExternalUnverifiedIds.length}, max=${maxSorted.length}, whitelist=${whitelistSet.size}.`);
}

(async () => {
  if (!REBUILD_ONLY) await processOpenIssues();
  rebuildFeedsAndIndex();
})().catch((err) => {
  console.error('Judge execution failed:', err);
  process.exit(1);
});
