#!/usr/bin/env node
/**
 * ============================================================================
 *  DonMatteo Eco System — VPN Blacklist — Dynamic-Role Judge, Evidence Organizer & Bedolaga Feed Builder
 *  Supports unlimited custom roles with configurable +voteWeight & permissions!
 * ============================================================================
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const CONFIG_PATH = path.join(ROOT, 'data', 'config.json');
const ROLES_PATH = path.join(ROOT, 'data', 'roles.json');
const CASES_DIR = path.join(ROOT, 'data', 'cases');
const EVIDENCE_ROOT = path.join(ROOT, 'evidence');
const INDEX_PATH = path.join(ROOT, 'data', 'index.json');
const BLACKLIST_TXT_PATH = path.join(ROOT, 'blacklist.txt');
const FEEDS_DIR = path.join(ROOT, 'feeds');
const FEEDS_JSON_PATH = path.join(FEEDS_DIR, 'blacklist.json');
const FEEDS_MERGED_PATH = path.join(FEEDS_DIR, 'blacklist-merged.txt');
const BEDOLAGA_JSON_PATH = path.join(FEEDS_DIR, 'bedolaga-upstream.json');
const BEDOLAGA_TXT_PATH = path.join(FEEDS_DIR, 'bedolaga-upstream.txt');

const GITHUB_TOKEN = process.env.GITHUB_TOKEN || '';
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

function cleanSingleLine(str, maxLen = 160) {
  const s = String(str || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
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
    });
  }
}

// Build unified lowercase assignment map (merging assignments + legacy arrays)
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
  if (!rId) return null;
  return roleDefMap.get(rId) || null;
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
  'sharing', 'reselling', 'fraud', 'scanning', 'spam', 'other', 'appeals',
  ...(Array.isArray(config.categories) ? config.categories.map((c) => String(c.id || '').toLowerCase()) : []),
]);

function loadBedolagaMap() {
  const map = new Map();
  const data = readJson(BEDOLAGA_JSON_PATH, null);
  if (data && typeof data === 'object') {
    if (Array.isArray(data.ids)) {
      for (const id of data.ids) {
        const clean = String(id).replace(/\D/g, '');
        if (/^\d{5,15}$/.test(clean)) map.set(clean, 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST');
      }
    } else {
      for (const [k, v] of Object.entries(data)) {
        const clean = String(k).replace(/\D/g, '');
        if (/^\d{5,15}$/.test(clean)) map.set(clean, cleanSingleLine(v) || 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST');
      }
    }
  }
  return map;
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
    'User-Agent': 'DonMatteo-VPN-Blacklist-Judge/4.0',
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
      if (parsed && parsed.telegramId) {
        return {
          type: parsed.type === 'appeal' ? 'appeal' : 'report',
          telegramId: String(parsed.telegramId).replace(/\D/g, ''),
          username: sanitizeUsername(parsed.username || ''),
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
  const idMatch = body.match(/(?:Telegram\s*ID|TG\s*ID)\s*\n+([0-9]{5,15})/i) || (issue.title || '').match(/\b([0-9]{6,15})\b/);
  const userMatch = body.match(/(?:Username|Юзернейм)\s*\n+@?([A-Za-z0-9_]{3,64})/i);
  const catMatch = body.match(/(?:Категория|Category)\s*\n+([^\n]+)/i);
  const reasonMatch = body.match(/(?:Описание|Причина|Reason|Контрдоказательства)\s*\n+([\s\S]*?)(?:\n### |\n<!--|$)/i);
  const urls = Array.from(new Set((body.match(/https?:\/\/[^\s)>"']+/g) || [])));

  return {
    type: isAppeal ? 'appeal' : 'report',
    telegramId: idMatch ? idMatch[1] : '',
    username: sanitizeUsername(userMatch ? userMatch[1] : ''),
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

  const normalizedUrls = [];
  let idx = fs.readdirSync(folderAbs).filter((f) => f !== 'README.md' && f !== 'case.json').length + 1;

  for (const rawUrl of urls) {
    const mainRawPrefix = `https://raw.githubusercontent.com/${REPOSITORY}/main/`;
    if (rawUrl.startsWith(mainRawPrefix)) {
      const relPath = rawUrl.slice(mainRawPrefix.length);
      if (fs.existsSync(path.join(ROOT, relPath))) { normalizedUrls.push(relPath); continue; }
    }
    if (rawUrl.startsWith('evidence/')) { normalizedUrls.push(rawUrl); continue; }

    const isGitHubHosted = /^https:\/\/(raw\.githubusercontent\.com|github\.com\/user-attachments\/assets|user-images\.githubusercontent\.com)\//i.test(rawUrl);
    if (isGitHubHosted) {
      try {
        const res = await fetch(rawUrl, {
          headers: {
            'User-Agent': 'DonMatteo-VPN-Blacklist-Judge/4.0',
            ...(GITHUB_TOKEN ? { Authorization: `Bearer ${GITHUB_TOKEN}` } : {}),
          },
        });
        if (res.ok) {
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > 0 && buf.length <= 15 * 1024 * 1024) {
            const ct = (res.headers.get('content-type') || '').toLowerCase();
            let ext = '.png';
            if (ct.includes('jpeg') || ct.includes('jpg') || /\.jpe?g(\?|$)/i.test(rawUrl)) ext = '.jpg';
            else if (ct.includes('webp') || /\.webp(\?|$)/i.test(rawUrl)) ext = '.webp';
            else if (ct.includes('gif') || /\.gif(\?|$)/i.test(rawUrl)) ext = '.gif';
            else if (ct.includes('pdf') || /\.pdf(\?|$)/i.test(rawUrl)) ext = '.pdf';
            else if (ct.includes('text') || /\.(txt|log|json)(\?|$)/i.test(rawUrl)) ext = '.txt';

            const fileName = `proof-${String(idx).padStart(2, '0')}${ext}`;
            idx += 1;
            fs.writeFileSync(path.join(folderAbs, fileName), buf);
            normalizedUrls.push(`${folderRel}/${fileName}`);
            continue;
          }
        }
      } catch (err) {
        console.warn(`Could not mirror proof ${rawUrl}:`, err.message);
      }
    }
    normalizedUrls.push(rawUrl);
  }
  return normalizedUrls;
}

function writeFolderDossier(caseObj) {
  const primaryUser = (caseObj.usernames || [])[0] || '';
  const folderRel = caseObj.evidenceFolder || getUserFolderRel(caseObj.category, caseObj.telegramId, primaryUser);
  caseObj.evidenceFolder = folderRel;
  const folderAbs = path.join(ROOT, folderRel);
  fs.mkdirSync(folderAbs, { recursive: true });

  const localFiles = fs.readdirSync(folderAbs).filter((f) => f !== 'README.md' && f !== 'case.json').sort();
  const mdLines = [
    `# Досье нарушителя — Telegram ID \`${caseObj.telegramId}\``,
    '',
    `- **Статус:** \`${caseObj.status}\``,
    `- **Категория:** ${getCategoryLabel(caseObj.category)} (\`${caseObj.category}\`)`,
    `- **Username:** ${(caseObj.usernames || []).length ? caseObj.usernames.map((u) => `@${u}`).join(', ') : 'не указан'}`,
    `- **Тема на форуме:** https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist/#/case/${caseObj.telegramId}`,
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
  fs.writeFileSync(path.join(folderAbs, 'README.md'), mdLines.join('\n'), 'utf8');
  writeJson(path.join(folderAbs, 'case.json'), caseObj);
}

function loadCase(tgId) { return readJson(path.join(CASES_DIR, `${tgId}.json`), null); }
function saveCase(caseObj) { writeJson(path.join(CASES_DIR, `${caseObj.telegramId}.json`), caseObj); writeFolderDossier(caseObj); }
function appendTimeline(caseObj, event) {
  caseObj.timeline = Array.isArray(caseObj.timeline) ? caseObj.timeline : [];
  if (!caseObj.timeline.some((i) => i.eventKey && event.eventKey && i.eventKey === event.eventKey)) caseObj.timeline.push(event);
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

async function detectStaffOverride(issueNumber) {
  const comments = await ghPaginate(`/repos/${REPOSITORY}/issues/${issueNumber}/comments`);
  let override = null;
  for (const c of comments) {
    const login = String(c.user?.login || '');
    const staffRole = getStaffRole(login);
    if (!staffRole || !staffRole.canDecideBans) continue;
    const text = String(c.body || '').trim();
    const m = text.match(/^\/(ban|approve|reject|unban|deny)\b(?:\s+([\s\S]+))?/i);
    if (m) {
      override = {
        command: m[1].toLowerCase(),
        note: (m[2] || '').trim(),
        actor: login,
        actorRole: staffRole.canManageRoles ? 'admin' : 'moderator',
        actorRoleName: staffRole.name,
        at: c.created_at,
        commentId: c.id,
      };
    }
  }
  return { override, commentCount: comments.length };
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

async function processOpenIssues() {
  if (!GITHUB_TOKEN) { console.log('GITHUB_TOKEN not set; skipping remote issue fetch.'); return; }

  const bedolagaMap = loadBedolagaMap();
  const openIssues = await ghPaginate(`/repos/${REPOSITORY}/issues?state=open`);
  const now = Date.now();

  for (const issue of openIssues) {
    if (issue.pull_request) continue;
    const labels = (issue.labels || []).map((l) => String(l.name || '').toLowerCase());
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
    const inBedolaga = bedolagaMap.has(tgId);

    let caseObj = loadCase(tgId);
    if (!caseObj) {
      const initCat = parsed.type === 'appeal' ? 'appeals' : parsed.category;
      caseObj = {
        telegramId: tgId,
        usernames: parsed.username ? [parsed.username] : [],
        status: parsed.type === 'appeal' && inBedolaga ? 'APPEALED' : 'PENDING',
        category: initCat,
        author: reporter,
        authorAvatar: issue.user?.avatar_url || `https://github.com/${reporter}.png?size=64`,
        evidenceFolder: getUserFolderRel(initCat, tgId, parsed.username),
        summary: parsed.reason,
        evidence: [],
        inBedolagaUpstream: inBedolaga,
        bedolagaReason: inBedolaga ? bedolagaMap.get(tgId) : '',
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
    if (inBedolaga) caseObj.bedolagaReason = bedolagaMap.get(tgId);
    caseObj.latestIssueNumber = issue.number;
    if (!caseObj.author) {
      caseObj.author = reporter;
      caseObj.authorAvatar = issue.user?.avatar_url || `https://github.com/${reporter}.png?size=64`;
    }
    if (parsed.username && !caseObj.usernames.includes(parsed.username)) caseObj.usernames.push(parsed.username);
    if (!caseObj.evidenceFolder) caseObj.evidenceFolder = getUserFolderRel(caseObj.category, tgId, (caseObj.usernames || [])[0] || parsed.username);

    const mirroredProofs = await mirrorProofsIntoRepoFolder(caseObj, [...parsed.repoFiles, ...parsed.evidence]);
    for (const ev of mirroredProofs) { if (!caseObj.evidence.includes(ev)) caseObj.evidence.push(ev); }

    if (parsed.type === 'report') {
      if (!caseObj.category || caseObj.category === 'other') caseObj.category = parsed.category;
      if (!caseObj.summary) caseObj.summary = parsed.reason;
      appendTimeline(caseObj, {
        eventKey: `report-open-${issue.number}`, type: 'REPORT_OPENED', at: issue.created_at, actor: reporter,
        issueNumber: issue.number, issueUrl: issue.html_url, category: parsed.category, note: parsed.reason, evidence: mirroredProofs,
      });
      if (caseObj.status !== 'BANNED' && caseObj.status !== 'APPEALED') caseObj.status = 'PENDING';
    } else {
      appendTimeline(caseObj, {
        eventKey: `appeal-open-${issue.number}`, type: 'APPEAL_OPENED', at: issue.created_at, actor: reporter,
        issueNumber: issue.number, issueUrl: issue.html_url, note: parsed.reason, evidence: mirroredProofs,
      });
      if (caseObj.status === 'BANNED' || inBedolaga) caseObj.status = 'APPEALED';
    }

    const tally = await tallyReactions(issue.number);
    const { override, commentCount } = await detectStaffOverride(issue.number);
    caseObj.commentCount = commentCount;

    const windowMs = parsed.type === 'appeal' ? APPEAL_WINDOW_MS : BAN_WINDOW_MS;
    const expiresAt = new Date(createdMs + windowMs).toISOString();

    caseObj.activeIssue = {
      number: issue.number, type: parsed.type, url: issue.html_url, author: reporter,
      authorEligible: reporterAge >= MIN_AGE_DAYS || Boolean(getStaffRole(reporter)),
      createdAt: issue.created_at, expiresAt,
    };
    caseObj.votes = tally;

    const totalScore = tally.scoreFor + tally.scoreAgainst;
    const ratioFor = totalScore > 0 ? tally.scoreFor / totalScore : 0;
    const ratioAgainst = totalScore > 0 ? tally.scoreAgainst / totalScore : 0;
    const expired = now >= createdMs + windowMs;

    let decision = null;
    if (override) {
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
        if (override.command === 'unban' || override.command === 'approve') {
          decision = { nextStatus: 'UNBANNED', label: 'status:unbanned', eventType: `${prefix}_UNBANNED`, actor: override.actor,
            message: `✅ **Решение — ${who}:** апелляция одобрена, \`${tgId}\` **РАЗБАНЕН** и исключён из активных списков.${override.note ? `\n\nКомментарий: ${override.note}` : ''}` };
        } else if (override.command === 'reject' || override.command === 'deny' || override.command === 'ban') {
          decision = { nextStatus: 'BANNED', label: 'status:appeal-denied', eventType: `${prefix}_APPEAL_DENIED`, actor: override.actor,
            message: `🔴 **Решение — ${who}:** апелляция по \`${tgId}\` **ОТКЛОНЕНА**, блокировка остаётся в силе.${override.note ? `\n\nКомментарий: ${override.note}` : ''}` };
        }
      }
    } else if (parsed.type === 'report') {
      if (tally.scoreFor >= BAN_QUORUM && ratioFor >= BAN_RATIO) {
        decision = { nextStatus: 'BANNED', label: 'status:banned', eventType: 'AUTO_BANNED', actor: 'DonMatteo Blacklist Judge',
          message: `🔨 **Автоматическое решение:** кворум достигнут (ЗА: ${tally.scoreFor}, ПРОТИВ: ${tally.scoreAgainst}). Пользователь \`${tgId}\` добавлен в \`blacklist.txt\`.` };
      } else if ((tally.scoreAgainst >= BAN_QUORUM && ratioAgainst >= BAN_RATIO) || expired) {
        decision = { nextStatus: 'REJECTED', label: 'status:rejected', eventType: 'AUTO_REJECTED', actor: 'DonMatteo Blacklist Judge',
          message: `⚪ **Автоматическое решение:** заявка по \`${tgId}\` **отклонена** (ЗА: ${tally.scoreFor}, ПРОТИВ: ${tally.scoreAgainst}).` };
      }
    } else {
      if (tally.scoreFor >= APPEAL_QUORUM && ratioFor >= APPEAL_RATIO) {
        decision = { nextStatus: 'UNBANNED', label: 'status:unbanned', eventType: 'AUTO_UNBANNED', actor: 'DonMatteo Blacklist Judge',
          message: `✅ **Автоматическое решение по апелляции:** \`${tgId}\` исключён из активных списков (ЗА: ${tally.scoreFor}, ПРОТИВ: ${tally.scoreAgainst}).` };
      } else if ((tally.scoreAgainst >= APPEAL_QUORUM && ratioAgainst >= APPEAL_RATIO) || expired) {
        decision = { nextStatus: 'BANNED', label: 'status:appeal-denied', eventType: 'AUTO_APPEAL_DENIED', actor: 'DonMatteo Blacklist Judge',
          message: `🔴 **Автоматическое решение по апелляции:** апелляция по \`${tgId}\` **отклонена** (ЗА: ${tally.scoreFor}, ПРОТИВ: ${tally.scoreAgainst}).` };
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

    caseObj.updatedAt = new Date().toISOString();
    saveCase(caseObj);
  }
}

function rebuildFeedsAndIndex() {
  const bedolagaMap = loadBedolagaMap();
  const bedolagaIds = Array.from(bedolagaMap.keys()).sort((a, b) => Number(a) - Number(b));

  const caseFiles = fs.readdirSync(CASES_DIR).filter((f) => f.endsWith('.json'));
  const allCases = [];

  for (const file of caseFiles) {
    const c = readJson(path.join(CASES_DIR, file), null);
    if (c && c.telegramId) {
      c.inBedolagaUpstream = bedolagaMap.has(String(c.telegramId));
      if (c.inBedolagaUpstream) c.bedolagaReason = bedolagaMap.get(String(c.telegramId));
      if (!c.evidenceFolder) c.evidenceFolder = getUserFolderRel(c.category, c.telegramId, (c.usernames || [])[0] || '');
      const folderAbs = path.join(ROOT, c.evidenceFolder);
      if (fs.existsSync(folderAbs)) {
        const localFiles = fs.readdirSync(folderAbs).filter((f) => f !== 'README.md' && f !== 'case.json').sort();
        for (const lf of localFiles) {
          const rel = `${c.evidenceFolder}/${lf}`;
          if (!c.evidence.includes(rel)) c.evidence.push(rel);
        }
      }
      writeFolderDossier(c);
      allCases.push(c);
    }
  }

  allCases.sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0));

  const activeBanned = allCases.filter((c) => c.status === 'BANNED' || c.status === 'APPEALED');
  const activeBannedMap = new Map(activeBanned.map((c) => [String(c.telegramId), c]));
  const unbannedIds = new Set(allCases.filter((c) => c.status === 'UNBANNED').map((c) => String(c.telegramId)));
  const nowIso = new Date().toISOString();
  const pagesUrl = config.pagesUrl || 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist';

  const verifiedSorted = Array.from(activeBannedMap.keys()).sort((a, b) => Number(a) - Number(b));
  fs.writeFileSync(BLACKLIST_TXT_PATH, [
    '# DonMatteo Eco System — VPN Blacklist — Проверенный чёрный список (с доказательствами)',
    `# Портал и доказательства: ${pagesUrl}`,
    `# Активных банов: ${verifiedSorted.length} | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # <причина бана>',
    ...verifiedSorted.map((id) => `${id} # ${buildCaseReasonLine(activeBannedMap.get(id))}`),
    '',
  ].join('\n'), 'utf8');

  const mergedMap = new Map();
  for (const id of verifiedSorted) mergedMap.set(id, `[DonMatteo] ${buildCaseReasonLine(activeBannedMap.get(id))}`);
  const bedolagaOnlyIds = [];
  for (const id of bedolagaIds) {
    if (unbannedIds.has(id)) continue;
    if (!mergedMap.has(id)) {
      mergedMap.set(id, bedolagaMap.get(id) || 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST');
      bedolagaOnlyIds.push(id);
    }
  }

  const mergedSorted = Array.from(mergedMap.keys()).sort((a, b) => Number(a) - Number(b));
  fs.writeFileSync(FEEDS_MERGED_PATH, [
    '# DonMatteo Eco System — VPN Blacklist — Объединённый чёрный список (DonMatteo + BEDOLAGA-DEV/VPN-BLACKLIST)',
    `# Портал и доказательства: ${pagesUrl}`,
    `# Всего записей: ${mergedSorted.length} (DonMatteo: ${verifiedSorted.length}, BEDOLAGA-DEV/VPN-BLACKLIST: ${bedolagaOnlyIds.length}) | Обновлено (UTC): ${nowIso}`,
    '# Формат: <telegram_id> # <причина бана>',
    ...mergedSorted.map((id) => `${id} # ${mergedMap.get(id)}`),
    '',
  ].join('\n'), 'utf8');

  let bedolagaMtimeForApi = null;
  try { if (fs.existsSync(BEDOLAGA_TXT_PATH)) bedolagaMtimeForApi = fs.statSync(BEDOLAGA_TXT_PATH).mtime.toISOString(); } catch {}

  const richEntries = [];
  let bothSourcesCount = 0;

  for (const id of mergedSorted) {
    const dmCase = activeBannedMap.get(id);
    const inBed = bedolagaMap.has(id);

    if (dmCase) {
      if (inBed) bothSourcesCount += 1;
      const sourceKey = inBed ? 'donmatteo+bedolaga-dev/vpn-blacklist' : 'donmatteo';
      const sourceLabel = inBed
        ? 'DonMatteo Eco System (с доказательствами) + BEDOLAGA-DEV/VPN-BLACKLIST'
        : 'DonMatteo Eco System (с доказательствами)';
      richEntries.push({
        telegramId: id,
        usernames: dmCase.usernames || [],
        status: dmCase.status,
        source: sourceKey,
        sourceLabel,
        inDonMatteo: true,
        inBedolaga: inBed,
        category: dmCase.category || 'other',
        categoryLabel: getCategoryLabel(dmCase.category),
        reason: buildCaseReasonLine(dmCase),
        bedolagaReason: inBed ? (bedolagaMap.get(id) || '') : null,
        evidenceCount: (dmCase.evidence || []).length,
        evidenceFolder: dmCase.evidenceFolder || null,
        caseUrl: `${pagesUrl}/#/case/${id}`,
        updatedAt: dmCase.updatedAt || nowIso,
      });
    } else {
      const origReason = bedolagaMap.get(id) || 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST';
      richEntries.push({
        telegramId: id,
        usernames: [],
        status: 'BEDOLAGA_UPSTREAM',
        source: 'bedolaga-dev/vpn-blacklist',
        sourceLabel: 'Бан из BEDOLAGA-DEV/VPN-BLACKLIST',
        inDonMatteo: false,
        inBedolaga: true,
        category: 'upstream',
        categoryLabel: 'BEDOLAGA-DEV/VPN-BLACKLIST',
        reason: origReason,
        bedolagaReason: origReason,
        evidenceCount: 0,
        evidenceFolder: null,
        caseUrl: `${pagesUrl}/#/bedolaga/${id}`,
        updatedAt: bedolagaMtimeForApi || nowIso,
      });
    }
  }

  writeJson(FEEDS_JSON_PATH, {
    schemaVersion: '4.1',
    service: 'DonMatteo Eco System — VPN Blacklist',
    portalUrl: pagesUrl,
    repository: `https://github.com/${REPOSITORY}`,
    generatedAt: nowIso,
    note: 'Структурированный JSON API с источниками и доказательствами для веб-панелей, CRM и аналитики. Для VPN-ботов используйте blacklist.txt или feeds/blacklist-merged.txt.',
    stats: {
      totalActive: richEntries.length,
      donmatteoVerified: verifiedSorted.length,
      bedolagaUpstreamOnly: bedolagaOnlyIds.length,
      bothSources: bothSourcesCount,
    },
    sources: {
      donmatteo: {
        name: 'DonMatteo Eco System (с доказательствами)',
        feedUrl: `https://github.com/${REPOSITORY}/blob/main/blacklist.txt`,
        portalUrl: pagesUrl,
      },
      bedolaga: {
        name: 'BEDOLAGA-DEV/VPN-BLACKLIST',
        feedUrl: 'https://github.com/BEDOLAGA-DEV/VPN-BLACKLIST/blob/main/blacklist.txt',
        syncedAt: bedolagaMtimeForApi,
      },
    },
    entries: richEntries,
  });

  let bedolagaMtime = null;
  try { if (fs.existsSync(BEDOLAGA_TXT_PATH)) bedolagaMtime = fs.statSync(BEDOLAGA_TXT_PATH).mtime.toISOString(); } catch {}

  const stats = {
    totalCases: allCases.length,
    banned: allCases.filter((c) => c.status === 'BANNED').length,
    pending: allCases.filter((c) => c.status === 'PENDING').length,
    appealed: allCases.filter((c) => c.status === 'APPEALED').length,
    unbanned: allCases.filter((c) => c.status === 'UNBANNED').length,
    rejected: allCases.filter((c) => c.status === 'REJECTED').length,
    bedolagaCount: bedolagaIds.length,
    bedolagaSyncedAt: bedolagaMtime,
  };

  writeJson(INDEX_PATH, {
    generatedAt: nowIso,
    stats,
    cases: allCases.map((c) => {
      const lastVerdict = Array.isArray(c.timeline) && c.timeline.length
        ? (c.timeline.slice().reverse().find((ev) => ev && /^((ADMIN|MOD|AUTO)_(BANNED|REJECTED|UNBANNED|APPEAL_DENIED))$/.test(ev.type || '')) || null)
        : null;
      return {
        telegramId: c.telegramId,
        usernames: c.usernames || [],
        status: c.status,
        inBedolagaUpstream: Boolean(c.inBedolagaUpstream),
        bedolagaReason: c.bedolagaReason || '',
        category: c.category || 'other',
        author: c.author || (c.timeline && c.timeline[0]?.actor) || 'DonMatteoVPN',
        evidenceFolder: c.evidenceFolder,
        summary: (c.summary || '').slice(0, 280),
        lastVerdict: lastVerdict ? {
          type: lastVerdict.type,
          actor: lastVerdict.actor,
          at: lastVerdict.at,
          note: lastVerdict.note || '',
        } : null,
        evidenceCount: (c.evidence || []).length,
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
  });

  console.log(`Rebuilt feeds: ${verifiedSorted.length} DonMatteo verified, ${bedolagaIds.length} BEDOLAGA-DEV, ${mergedSorted.length} merged total.`);
}

(async () => {
  await processOpenIssues();
  rebuildFeedsAndIndex();
})().catch((err) => {
  console.error('Judge execution failed:', err);
  process.exit(1);
});
