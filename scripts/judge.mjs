#!/usr/bin/env node
/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Automated Judge, Multi-Reporter Merger & Feed Builder v5.0.0
 *  - Tracks ALL unique complainants in `reporters[]` & `reporterCount`
 *  - Merges duplicate complaints & inline proof comments into ONE canonical folder & branch
 *  - Deduplicates proof files automatically
 *  - Builds blacklist.txt, feeds/blacklist-merged.txt & rich feeds/blacklist.json
 * ============================================================================
 */
import fs from 'node:fs';
import path from 'node:path';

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
const FEEDS_EMAILS_PATH = path.join(FEEDS_DIR, 'emails-blacklist.txt');
const BEDOLAGA_JSON_PATH = path.join(FEEDS_DIR, 'bedolaga-upstream.json');
const BEDOLAGA_TXT_PATH = path.join(FEEDS_DIR, 'bedolaga-upstream.txt');
const EXTERNAL_JSON_PATH = path.join(FEEDS_DIR, 'external-sources.json');
const EXTERNAL_MERGED_TXT_PATH = path.join(FEEDS_DIR, 'external-merged.txt');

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

function getCaseAllTelegramIds(caseObj) {
  if (!caseObj) return [];
  return normalizeTelegramIdsList([caseObj.telegramId, ...(Array.isArray(caseObj.telegramIds) ? caseObj.telegramIds : [])]);
}

function findExistingCaseByAnyId(idList) {
  const wanted = new Set(normalizeTelegramIdsList(idList));
  if (!wanted.size) return null;
  for (const id of wanted) {
    const direct = loadCase(id);
    if (direct) return direct;
  }
  for (const f of fs.readdirSync(CASES_DIR).filter((x) => x.endsWith('.json'))) {
    const c = readJson(path.join(CASES_DIR, f), null);
    if (!c || !c.telegramId) continue;
    const cIds = getCaseAllTelegramIds(c);
    if (cIds.some((id) => wanted.has(id))) return c;
  }
  return null;
}

function eraseCaseCompletelyFromDisk(tgId, caseObj) {
  const primaryId = String(caseObj?.telegramId || tgId || '').replace(/\D/g, '');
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
const BAN_QUORUM = Number(gov.banQuorumScore ?? 6);
const BAN_RATIO = Number(gov.banMinApprovalRatio ?? 0.75);
const BAN_WINDOW_MS = Number(gov.banVotingWindowHours ?? 24) * 3600 * 1000;
const APPEAL_QUORUM = Number(gov.appealQuorumScore ?? 8);
const APPEAL_RATIO = Number(gov.appealMinApprovalRatio ?? 0.75);
const APPEAL_WINDOW_MS = Number(gov.appealVotingWindowHours ?? 48) * 3600 * 1000;

const ALLOWED_CATEGORIES = new Set([
  'sharing', 'trial_abuse', 'multiacc', 'reselling', 'fraud', 'scanning', 'torrents', 'bugabuse', 'spam', 'other', 'appeals',
  ...(Array.isArray(config.categories) ? config.categories.map((c) => String(c.id || '').toLowerCase()) : []),
]);

function loadExternalRegistry() {
  const extData = readJson(EXTERNAL_JSON_PATH, null);
  const entriesMap = new Map();
  let sourcesList = [];
  let generatedAt = null;

  if (extData && extData.entries && typeof extData.entries === 'object' && Object.keys(extData.entries).length > 0) {
    generatedAt = extData.generatedAt || null;
    sourcesList = Array.isArray(extData.sources) ? extData.sources : [];
    for (const [id, info] of Object.entries(extData.entries)) {
      const clean = String(id).replace(/\D/g, '');
      if (!/^\d{5,15}$/.test(clean)) continue;
      const srcs = Array.isArray(info.sources) ? info.sources : [{ id: 'external', name: 'External', reason: info.reason || '' }];
      entriesMap.set(clean, {
        reason: cleanSingleLine(info.reason || '') || `Бан из ${srcs[0]?.name || 'внешнего списка'}`,
        sources: srcs,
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
      if (parsed && allIds.length) {
        return {
          type: parsed.type === 'appeal' ? 'appeal' : 'report',
          telegramId: allIds[0],
          telegramIds: allIds,
          username: allUsers[0] || '',
          usernames: allUsers,
          emails: normalizeEmailList(parsed.emails || parsed.email || []),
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

  return {
    type: isAppeal ? 'appeal' : 'report',
    telegramId: idMatch ? idMatch[1] : '',
    username: sanitizeUsername(userMatch ? userMatch[1] : ''),
    emails: normalizeEmailList((body.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || [])),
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
    `# Досье нарушителя — Telegram ID \`${caseObj.telegramId}\``,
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
      const m = text.match(/(?:^|\n)\s*\/(ban|approve|reject|unban|deny|delete|reopen)\b(?:\s+([^\n]+))?/i);
      if (m && (m[1].toLowerCase() !== 'delete' || staffRole.canManageRoles)) {
        const cmdLow = m[1].toLowerCase();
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
  return { override, proofAdditions, commentCount: comments.length };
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
    if (!/^\d{5,15}$/.test(tgId)) return;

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
    if (!/^\d{5,15}$/.test(tgId)) return;
    const caseObj = findExistingCaseByAnyId(parsed.telegramIds && parsed.telegramIds.length ? parsed.telegramIds : [tgId]);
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
    if (!/^\d{5,15}$/.test(parsed.telegramId)) {
      await finalizeIssue(issue.number, 'status:invalid', '⚠️ **Автоматический отказ:** не указан корректный числовой Telegram ID (5–15 цифр).');
      continue;
    }

    const tgId = parsed.telegramId;
    const createdMs = Date.parse(issue.created_at || '') || now;
    const reporter = issue.user?.login || 'unknown';
    const reporterAge = await getUserAccountAgeDays(reporter);
    const extInfo = externalMap.get(tgId) || null;
    const inBedolaga = Boolean(extInfo && extInfo.sources.some((s) => s.id === 'bedolaga'));

    let caseObj = findExistingCaseByAnyId(parsed.telegramIds && parsed.telegramIds.length ? parsed.telegramIds : [tgId]);
    const beforeCaseSnapshot = caseObj ? JSON.stringify({ ...caseObj, updatedAt: '' }) : '';
    if (!caseObj) {
      const initCat = parsed.type === 'appeal' ? 'appeals' : parsed.category;
      caseObj = {
        telegramId: tgId,
        telegramIds: normalizeTelegramIdsList([tgId, ...(parsed.telegramIds || [])]),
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
    caseObj.telegramIds = normalizeTelegramIdsList([caseObj.telegramId, ...(caseObj.telegramIds || []), ...(parsed.telegramIds || [])]);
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
        const lblMap = { BANNED: 'status:banned', REJECTED: 'status:rejected', UNBANNED: 'status:unbanned' };
        caseObj.activeIssue = null;
        await finalizeIssue(issue.number, lblMap[caseObj.status] || 'status:rejected', `✅ Решение по \`${tgId}\` уже зафиксировано (**${caseObj.status}**). Ветка закрыта автоматически.`);
        saveCase(caseObj);
        continue;
      }
      if (caseObj.status !== 'BANNED' && caseObj.status !== 'APPEALED') caseObj.status = 'PENDING';
    } else {
      appendTimeline(caseObj, {
        eventKey: `appeal-open-${issue.number}`, type: 'APPEAL_OPENED', at: issue.created_at, actor: reporter,
        issueNumber: issue.number, issueUrl: issue.html_url, note: parsed.reason, evidence: mirroredProofs,
      });
      if (caseObj.status === 'BANNED' || extInfo) caseObj.status = 'APPEALED';
    }

    const tally = await tallyReactions(issue.number);
    const { override, proofAdditions, commentCount } = await inspectIssueComments(issue.number);
    caseObj.commentCount = commentCount;

    // Merge all inline proof/complaint additions from comments into the SAME folder & add actor to reporters[]!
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
      if (added) caseObj.lastProofAt = pa.at;
    }

    const windowMs = parsed.type === 'appeal' ? APPEAL_WINDOW_MS : BAN_WINDOW_MS;
    const latestReopenAtMs = Math.max(0, ...(caseObj.timeline || []).filter((e) => e && /_REOPENED$/.test(e.type || '')).map((e) => Date.parse(e.at || '') || 0));
    const effectiveStartMs = Math.max(createdMs, latestReopenAtMs);
    const expiresAt = new Date(effectiveStartMs + windowMs).toISOString();

    caseObj.activeIssue = {
      number: issue.number, type: parsed.type, url: issue.html_url, author: reporter,
      authorEligible: reporterAge >= MIN_AGE_DAYS || Boolean(getStaffRole(reporter)),
      createdAt: issue.created_at, expiresAt,
    };
    caseObj.votes = tally;

    const totalScore = tally.scoreFor + tally.scoreAgainst;
    const ratioFor = totalScore > 0 ? tally.scoreFor / totalScore : 0;
    const ratioAgainst = totalScore > 0 ? tally.scoreAgainst / totalScore : 0;
    const expired = now >= effectiveStartMs + windowMs;

    let decision = null;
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
      caseObj.activeIssue.createdAt = override.at || new Date().toISOString();
      caseObj.activeIssue.expiresAt = new Date(reopenMs + windowMs).toISOString();
    } else if (override) {
      const prefix = override.actorRole === 'admin' ? 'ADMIN' : 'MOD';
      const who = `${override.actorRoleName} (@${override.actor})`;
      if (override.command === 'unban') {
        decision = { nextStatus: 'UNBANNED', label: 'status:unbanned', eventType: `${prefix}_UNBANNED`, actor: override.actor,
          message: `✅ **Решение — ${who}:** бан с \`${tgId}\` **СНЯТ** (ID исключён из активных списков, история сохранена).${override.note ? `\n\nКомментарий: ${override.note}` : ''}` };
      } else if (parsed.type === 'report') {
        if (override.command === 'ban' || override.command === 'approve') {
          decision = { nextStatus: 'BANNED', label: 'status:banned', eventType: `${prefix}_BANNED`, actor: override.actor,
            message: `🔨 **Решение — ${who}:** пользователь \`${tgId}\` **ЗАБЛОКИРОВАН** и добавлен в \`blacklist.txt\`.${override.note ? `\n\nКомментарий: ${override.note}` : ''}` };
        } else if (override.command === 'reject' || override.command === 'deny') {
          decision = { nextStatus: 'REJECTED', label: 'status:rejected', eventType: `${prefix}_REJECTED`, actor: override.actor,
            message: `⚪ **Решение — ${who}:** заявка по \`${tgId}\` **ОТКЛОНЕНА** и сохранена в архиве.${override.note ? `\n\nКомментарий: ${override.note}` : ''}` };
        }
      } else {
        if (override.command === 'approve') {
          decision = { nextStatus: 'UNBANNED', label: 'status:unbanned', eventType: `${prefix}_UNBANNED`, actor: override.actor,
            message: `✅ **Решение — ${who}:** апелляция одобрена, \`${tgId}\` **РАЗБАНЕН** и исключён из активных списков.${override.note ? `\n\nКомментарий: ${override.note}` : ''}` };
        } else if (override.command === 'reject' || override.command === 'deny' || override.command === 'ban') {
          decision = { nextStatus: 'BANNED', label: 'status:appeal-denied', eventType: `${prefix}_APPEAL_DENIED`, actor: override.actor,
            message: `🔴 **Решение — ${who}:** апелляция по \`${tgId}\` **ОТКЛОНЕНА**, блокировка остаётся в силе.${override.note ? `\n\nКомментарий: ${override.note}` : ''}` };
        }
      }
    } else if (parsed.type === 'report') {
      const pctFor = Math.round(ratioFor * 100);
      const pctAgainst = Math.round(ratioAgainst * 100);
      if (totalScore >= BAN_QUORUM && ratioFor >= BAN_RATIO) {
        decision = { nextStatus: 'BANNED', label: 'status:banned', eventType: 'AUTO_BANNED', actor: 'DonMatteo Blacklist Judge',
          message: `🔨 **Автоматическое решение:** кворум набран (${totalScore} / ${BAN_QUORUM}), ЗА: ${tally.scoreFor} (${pctFor}%), ПРОТИВ: ${tally.scoreAgainst} (${pctAgainst}%). Пользователь \`${tgId}\` добавлен в \`blacklist.txt\`.` };
      } else if ((totalScore >= BAN_QUORUM && ratioAgainst >= BAN_RATIO) || expired) {
        decision = { nextStatus: 'REJECTED', label: 'status:rejected', eventType: 'AUTO_REJECTED', actor: 'DonMatteo Blacklist Judge',
          message: `⚪ **Автоматическое решение:** заявка по \`${tgId}\` **отклонена** (голосов: ${totalScore} / ${BAN_QUORUM} · ЗА: ${tally.scoreFor} [${pctFor}%], ПРОТИВ: ${tally.scoreAgainst} [${pctAgainst}%]).` };
      }
    } else {
      const pctFor = Math.round(ratioFor * 100);
      const pctAgainst = Math.round(ratioAgainst * 100);
      if (totalScore >= APPEAL_QUORUM && ratioFor >= APPEAL_RATIO) {
        decision = { nextStatus: 'UNBANNED', label: 'status:unbanned', eventType: 'AUTO_UNBANNED', actor: 'DonMatteo Blacklist Judge',
          message: `✅ **Автоматическое решение по апелляции:** кворум набран (${totalScore} / ${APPEAL_QUORUM}), ЗА: ${tally.scoreFor} (${pctFor}%), ПРОТИВ: ${tally.scoreAgainst} (${pctAgainst}%). Пользователь \`${tgId}\` исключён из активных списков.` };
      } else if ((totalScore >= APPEAL_QUORUM && ratioAgainst >= APPEAL_RATIO) || expired) {
        decision = { nextStatus: 'BANNED', label: 'status:appeal-denied', eventType: 'AUTO_APPEAL_DENIED', actor: 'DonMatteo Blacklist Judge',
          message: `🔴 **Автоматическое решение по апелляции:** апелляция по \`${tgId}\` **отклонена** (голосов: ${totalScore} / ${APPEAL_QUORUM} · ЗА: ${tally.scoreFor} [${pctFor}%], ПРОТИВ: ${tally.scoreAgainst} [${pctAgainst}%]).` };
      }
    }

    if (decision) {
      caseObj.status = decision.nextStatus;
      caseObj.activeIssue = null;
      appendTimeline(caseObj, {
        eventKey: `verdict-${issue.number}-${decision.eventType}`, type: decision.eventType,
        at: new Date().toISOString(), actor: decision.actor, issueNumber: issue.number,
        issueUrl: issue.html_url, scoreFor: tally.scoreFor, scoreAgainst: tally.scoreAgainst, note: override?.note || '',
      });
      await finalizeIssue(issue.number, decision.label, decision.message);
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
        } else if (override.command === 'ban' || (override.command === 'approve' && !isAppeal)) {
          nextStatus = 'BANNED'; evType = `${prefix}_BANNED`;
        } else if (override.command === 'deny' && isAppeal) {
          nextStatus = 'BANNED'; evType = `${prefix}_APPEAL_DENIED`;
        } else {
          nextStatus = 'REJECTED'; evType = `${prefix}_REJECTED`;
        }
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

  // Load atomic mass-unban registry (`data/unbans.json`) & apply to local BANNED/APPEALED cases if newer!
  const unbansStore = readJson(UNBANS_PATH, { version: 1, entries: {} });
  const unbanEntriesMap = unbansStore && typeof unbansStore.entries === 'object' ? unbansStore.entries : {};
  for (const c of allCases) {
    if (c.status !== 'BANNED' && c.status !== 'APPEALED') continue;
    const caseIds = getCaseAllTelegramIds(c);
    const hitEntry = caseIds.map((id) => unbanEntriesMap[id]).find(Boolean);
    if (!hitEntry) continue;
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

  const activeBanned = allCases.filter((c) => c.status === 'BANNED' || c.status === 'APPEALED');
  const activeBannedMap = new Map();
  for (const c of activeBanned) {
    for (const oneId of getCaseAllTelegramIds(c)) {
      if (!activeBannedMap.has(oneId)) activeBannedMap.set(oneId, c);
    }
  }
  const unbannedIds = new Set();
  for (const c of allCases.filter((x) => x.status === 'UNBANNED')) {
    for (const oneId of getCaseAllTelegramIds(c)) unbannedIds.add(oneId);
  }
  for (const [rawId, rec] of Object.entries(unbanEntriesMap)) {
    const clean = String(rawId || '').replace(/\D/g, '');
    if (/^\d{5,15}$/.test(clean) && !activeBannedMap.has(clean)) {
      unbannedIds.add(clean);
    }
  }
  const nowIso = new Date().toISOString();
  const pagesUrl = config.pagesUrl || 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist';

  const verifiedSorted = Array.from(activeBannedMap.keys()).sort((a, b) => Number(a) - Number(b));
  writeTextIfChanged(BLACKLIST_TXT_PATH, [
    '# DonMatteo Eco System — VPN Blacklist — Проверенный чёрный список (с доказательствами)',
    `# Портал и доказательства: ${pagesUrl}`,
    `# Активных банов: ${verifiedSorted.length} | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # <причина бана>',
    ...verifiedSorted.map((id) => {
      const c = activeBannedMap.get(id);
      const caseUrl = `${pagesUrl.replace(/\/+$/, '')}/#/case/${id}`;
      const altNote = String(c.telegramId) !== String(id) ? ` (доп. аккаунт ID ЧС: ${c.telegramId})` : '';
      return `ЧС: ${id} # [DonMatteo] ${c.category || 'нарушение'} — ${caseUrl}${altNote}`;
    }),
    '',
  ].join('\n'), 'utf8');


  const bannedEmailLines = [];
  const seenBannedEmails = new Set();
  for (const id of verifiedSorted) {
    const c = activeBannedMap.get(id);
    const reason = buildCaseReasonLine(c);
    for (const em of normalizeEmailList(c.emails || [])) {
      if (seenBannedEmails.has(em)) continue;
      seenBannedEmails.add(em);
      bannedEmailLines.push(`${em} # ID ${id} — ${reason}`);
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
  ].join('\n'), 'utf8');

  const mergedMap = new Map();
  for (const id of verifiedSorted) {
    const c = activeBannedMap.get(id);
    const caseUrl = `${pagesUrl.replace(/\/+$/, '')}/#/case/${id}`;
    const altNote = String(c.telegramId) !== String(id) ? ` (доп. аккаунт ID ЧС: ${c.telegramId})` : '';
    mergedMap.set(id, `[DonMatteo] ${c.category || 'нарушение'} — ${caseUrl}${altNote}`);
  }

  const externalOnlyIds = [];
  for (const id of externalIds) {
    if (unbannedIds.has(id)) continue;
    if (!mergedMap.has(id)) {
      const extInfo = externalMap.get(id);
      const srcTag = (extInfo.sources || []).map((s) => s.name).join(' + ');
      const r = extInfo.reason || `Бан из ${srcTag}`;
      mergedMap.set(id, extInfo.sources.length === 1 && extInfo.sources[0].id === 'bedolaga' ? r : `[${srcTag}] ${r}`);
      externalOnlyIds.push(id);
    }
  }


  const activeExternalIds = externalIds.filter((id) => !unbannedIds.has(id));
  const excludedExternalCount = externalIds.length - activeExternalIds.length;
  writeTextIfChanged(EXTERNAL_MERGED_TXT_PATH, [
    '# DonMatteo Eco System — VPN Blacklist — Объединённый реестр всех внешних источников (за вычетом разбаненных)',
    `# Подключено источников: ${sourcesList.filter((s) => s.enabled !== false).length} | Активных ID: ${activeExternalIds.length}${excludedExternalCount > 0 ? ` (исключено разбанами: ${excludedExternalCount})` : ''} | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # [Источник] <причина бана>',
    ...activeExternalIds.map((id) => {
      const extInfo = externalMap.get(id);
      const srcTag = (extInfo?.sources || []).map((s) => s.name).join(' + ') || 'External';
      return `${id} # [${srcTag}] ${extInfo?.reason || 'Внешний чёрный список'}`;
    }),
    '',
  ].join('\n'));

  const mergedSorted = Array.from(mergedMap.keys()).sort((a, b) => Number(a) - Number(b));
  writeTextIfChanged(FEEDS_MERGED_PATH, [
    '# DonMatteo Eco System — VPN Blacklist — Объединённый чёрный список (DonMatteo + все подключённые внешние списки)',
    `# Портал и доказательства: ${pagesUrl}`,
    `# Всего записей: ${mergedSorted.length} (DonMatteo: ${verifiedSorted.length}, Внешние базы: ${externalOnlyIds.length}) | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # <причина бана>',
    ...mergedSorted.map((id) => `${id} # ${mergedMap.get(id)}`),
    '',
  ].join('\n'), 'utf8');

  const richEntries = [];
  let bothSourcesCount = 0;

  for (const id of mergedSorted) {
    const dmCase = activeBannedMap.get(id);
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
        caseUrl: `${pagesUrl}/#/case/${dmCase.telegramId}`,
        updatedAt: dmCase.updatedAt || nowIso,
      });
    } else {
      richEntries.push({
        telegramId: id,
        usernames: [],
        emails: [],
        status: 'EXTERNAL_UPSTREAM',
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
        caseUrl: `${pagesUrl}/#/bedolaga/${id}`,
        updatedAt: externalSyncedAt || nowIso,
      });
    }
  }

  writeJsonIfChanged(FEEDS_JSON_PATH, {
    schemaVersion: '5.0',
    service: 'DonMatteo Eco System — VPN Blacklist',
    portalUrl: pagesUrl,
    repository: `https://github.com/${REPOSITORY}`,
    generatedAt: nowIso,
    note: 'Структурированный JSON API со всеми источниками и доказательствами. Для VPN-ботов используйте blacklist.txt или feeds/blacklist-merged.txt.',
    stats: {
      totalActive: richEntries.length,
      donmatteoVerified: verifiedSorted.length,
      externalUpstreamOnly: externalOnlyIds.length,
      bothSources: bothSourcesCount,
      connectedSources: sourcesList.filter((s) => s.enabled !== false).length,
    },
    sources: {
      donmatteo: {
        name: 'DonMatteo Eco System (с доказательствами)',
        feedUrl: `https://raw.githubusercontent.com/${REPOSITORY}/refs/heads/main/blacklist.txt`,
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

  console.log(`Rebuilt feeds: ${verifiedSorted.length} DonMatteo verified, ${externalIds.length} external, ${mergedSorted.length} merged total.`);
}

(async () => {
  await processOpenIssues();
  rebuildFeedsAndIndex();
})().catch((err) => {
  console.error('Judge execution failed:', err);
  process.exit(1);
});
