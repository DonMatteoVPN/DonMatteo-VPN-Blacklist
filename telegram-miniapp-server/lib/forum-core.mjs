/**
 * DonMatteo Eco System — VPN Blacklist v7.0.0
 * Shared pure forum utilities (zero dependencies, Node 20/24).
 */
import crypto from 'node:crypto';

export const ROLE_RANK = {
  guest: 0,
  member: 1,
  trusted: 2,
  moderator: 3,
  admin: 4,
};

export function getCallerRank(caller, perms) {
  if (!caller) return ROLE_RANK.guest;
  if (perms?.canManageRoles || perms?.roleId === 'admin') return ROLE_RANK.admin;
  if (perms?.canModerateForum || perms?.canDecideBans || perms?.roleId === 'moderator') return ROLE_RANK.moderator;
  if (perms?.canAccessPrivateForum || perms?.roleId === 'trusted') return ROLE_RANK.trusted;
  return ROLE_RANK.member;
}

export function requiredRankForRole(roleName) {
  const key = String(roleName || 'guest').toLowerCase();
  if (key in ROLE_RANK) return ROLE_RANK[key];
  return ROLE_RANK.member;
}

export function canReadCategory(cat, caller, perms) {
  if (!cat) return false;
  const need = requiredRankForRole(cat.minReadRole || (cat.encrypted ? 'trusted' : 'guest'));
  const rank = getCallerRank(caller, perms);
  if (cat.encrypted && !perms?.canAccessPrivateForum && rank < ROLE_RANK.trusted) return false;
  return rank >= need;
}

export function canPostCategory(cat, caller, perms) {
  if (!cat || !caller) return false;
  if (cat.locked && !perms?.canModerateForum && !perms?.canManageRoles) return false;
  const need = requiredRankForRole(cat.minPostRole || (cat.encrypted ? 'trusted' : 'member'));
  const rank = getCallerRank(caller, perms);
  if (cat.encrypted && !perms?.canAccessPrivateForum && rank < ROLE_RANK.trusted) return false;
  return rank >= need;
}

export function normalizeForumConfig(rawCfg) {
  const fc = rawCfg?.forumConfig && typeof rawCfg.forumConfig === 'object' ? rawCfg.forumConfig : {};
  const defaults = {
    enabled: true,
    categories: [
      { id: 'announcements', slug: 'announcements', name: 'Новости и релизы', description: 'Официальные обновления платформы, фидов и расширения', icon: '📢', color: '#ef4444', order: 1, minReadRole: 'guest', minPostRole: 'moderator', encrypted: false, allowPolls: true, locked: false },
      { id: 'antifraud', slug: 'antifraud', name: 'Антифрод и схемы абуза', description: 'Разбор новых схем шаринга, абуза триалок, фродов и способов защиты', icon: '🛡', color: '#f97316', order: 2, minReadRole: 'guest', minPostRole: 'member', encrypted: false, allowPolls: true, locked: false },
      { id: 'setup', slug: 'setup', name: 'Помощь и настройка', description: 'Подключение фидов к VPN-ботам, панелям, веб-кабинетам и расширению', icon: '⚙️', color: '#38bdf8', order: 3, minReadRole: 'guest', minPostRole: 'member', encrypted: false, allowPolls: false, locked: false },
      { id: 'blacklists', slug: 'blacklists', name: 'Блоклисты и источники', description: 'Обсуждение внешних баз, спорных записей и качества источников', icon: '🌐', color: '#10b981', order: 4, minReadRole: 'guest', minPostRole: 'member', encrypted: false, allowPolls: true, locked: false },
      { id: 'ideas', slug: 'ideas', name: 'Идеи и баг-репорты', description: 'Предложения по развитию портала, форума и Chrome-расширения', icon: '💡', color: '#eab308', order: 5, minReadRole: 'guest', minPostRole: 'member', encrypted: false, allowPolls: true, locked: false },
      { id: 'lounge', slug: 'lounge', name: 'Курилка админов VPN', description: 'Свободное общение владельцев и администраторов VPN-проектов', icon: '💬', color: '#a855f7', order: 6, minReadRole: 'guest', minPostRole: 'member', encrypted: false, allowPolls: true, locked: false },
      { id: 'verified-club', slug: 'verified-club', name: 'Закрытый клуб админов VPN', description: 'Приватный зашифрованный раздел только для верифицированных админов и команды', icon: '🔒', color: '#ec4899', order: 7, minReadRole: 'trusted', minPostRole: 'trusted', encrypted: true, allowPolls: true, locked: false },
    ],
    limits: {
      maxTitleLength: 140,
      maxBodyLength: 15000,
      maxTagsPerTopic: 5,
      maxAttachmentsPerPost: 6,
      maxAttachmentBytes: 5242880,
      editWindowMinutes: 60,
      postCooldownSeconds: 10,
      maxPostsPerHour: 20,
      uploadMinRole: 'member',
      uploadCooldownSeconds: 15,
      maxUploadsPerHour: 15,
      maxPollOptions: 8,
    },
    reactions: ['👍', '🔥', '👀', '❤️', '🎯'],
    livePulseIntervalMs: 3000,
    typingTtlMs: 6000,
  };
  const cats = Array.isArray(fc.categories) && fc.categories.length ? fc.categories : defaults.categories;
  const lim = fc.limits && typeof fc.limits === 'object' ? { ...defaults.limits, ...fc.limits } : defaults.limits;
  const reactions = Array.isArray(fc.reactions) && fc.reactions.length ? fc.reactions.slice(0, 12) : defaults.reactions;
  return {
    enabled: fc.enabled !== false,
    categories: cats.slice().sort((a, b) => (Number(a.order) || 99) - (Number(b.order) || 99)),
    limits: lim,
    reactions,
    livePulseIntervalMs: Math.max(1000, Number(fc.livePulseIntervalMs) || 3000),
    typingTtlMs: Math.max(2000, Number(fc.typingTtlMs) || 6000),
  };
}

export function sanitizeTags(rawTags, maxTags = 5) {
  const arr = Array.isArray(rawTags) ? rawTags : String(rawTags || '').split(/[,;]/);
  const out = [];
  const seen = new Set();
  for (const t of arr) {
    const clean = String(t || '').trim().toLowerCase().replace(/^#+/, '').replace(/[^\p{L}\p{N}_\- ]/gu, '').replace(/\s+/g, '-').slice(0, 28);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= maxTags) break;
  }
  return out;
}

export function extractMentions(text) {
  const out = new Set();
  const s = String(text || '').replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ');
  for (const m of s.matchAll(/(?<![A-Za-z0-9_.])@([A-Za-z0-9][A-Za-z0-9_:-]{1,38})/g)) {
    const tok = m[1].trim();
    if (tok && !/^\d{1,3}$/.test(tok)) out.add(tok.toLowerCase());
  }
  return Array.from(out);
}

export function detectAllowedImage(buf) {
  if (!buf || !Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  const ascii6 = buf.subarray(0, 6).toString('ascii');
  if (ascii6 === 'GIF87a' || ascii6 === 'GIF89a') {
    return { ext: 'gif', mime: 'image/gif' };
  }
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

export function sanitizeAttachments(rawList, maxCount = 6) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  for (const it of rawList) {
    if (!it || typeof it !== 'object') continue;
    const url = String(it.url || '').trim();
    if (!url || !(/^(https?:\/\/|\/api\/|evidence\/|data:image\/(png|jpeg|webp|gif);base64,)/i.test(url))) continue;
    out.push({
      id: String(it.id || `att_${crypto.randomBytes(4).toString('hex')}`),
      name: String(it.name || 'image.png').replace(/[\r\n"<>]/g, '').slice(0, 80),
      url: url.slice(0, 2 * 1024 * 1024),
      size: Number(it.size || 0) || 0,
      mime: String(it.mime || 'image/png').slice(0, 64),
    });
    if (out.length >= maxCount) break;
  }
  return out;
}

export function buildPollObject(rawPoll, maxOptions = 8) {
  if (!rawPoll || typeof rawPoll !== 'object') return null;
  const question = String(rawPoll.question || '').trim().slice(0, 220);
  const rawOpts = Array.isArray(rawPoll.options) ? rawPoll.options : [];
  const options = [];
  for (const o of rawOpts) {
    const label = String(typeof o === 'string' ? o : o?.label || '').trim().slice(0, 120);
    if (!label) continue;
    options.push({ id: options.length, label });
    if (options.length >= maxOptions) break;
  }
  if (!question || options.length < 2) return null;
  const durHours = Math.max(0, Math.min(720, Number(rawPoll.durationHours || 0)));
  return {
    question,
    options,
    multiple: Boolean(rawPoll.multiple),
    expiresAt: durHours > 0 ? new Date(Date.now() + durHours * 3600_000).toISOString() : null,
    votes: {}, // { userKey: [optionIdx, ...] }
  };
}

export function formatPollForClient(poll, viewerKey = '') {
  if (!poll || !poll.question || !Array.isArray(poll.options)) return null;
  const votesObj = poll.votes && typeof poll.votes === 'object' ? poll.votes : {};
  const counts = new Array(poll.options.length).fill(0);
  let totalVoters = 0;
  let totalVotes = 0;
  const myVotes = viewerKey && Array.isArray(votesObj[viewerKey]) ? votesObj[viewerKey] : [];
  for (const arr of Object.values(votesObj)) {
    if (!Array.isArray(arr) || !arr.length) continue;
    totalVoters += 1;
    for (const idx of arr) {
      const i = Number(idx);
      if (Number.isInteger(i) && i >= 0 && i < counts.length) {
        counts[i] += 1;
        totalVotes += 1;
      }
    }
  }
  const expired = Boolean(poll.expiresAt && Date.parse(poll.expiresAt) <= Date.now());
  return {
    question: poll.question,
    multiple: Boolean(poll.multiple),
    expiresAt: poll.expiresAt || null,
    expired,
    totalVoters,
    totalVotes,
    myVotes,
    options: poll.options.map((o, idx) => ({
      id: idx,
      label: o.label,
      count: counts[idx] || 0,
      pct: totalVoters > 0 ? Math.round(((counts[idx] || 0) / totalVoters) * 100) : 0,
    })),
  };
}

export function formatReactionsForClient(reactionsMap, viewerKey = '') {
  const out = {};
  const src = reactionsMap && typeof reactionsMap === 'object' ? reactionsMap : {};
  for (const [emoji, users] of Object.entries(src)) {
    const list = Array.isArray(users) ? users : [];
    if (!list.length) continue;
    out[emoji] = {
      count: list.length,
      mine: Boolean(viewerKey && list.includes(viewerKey)),
    };
  }
  return out;
}

export function toggleReactionInMap(reactionsMap, emoji, userKey) {
  const map = reactionsMap && typeof reactionsMap === 'object' ? { ...reactionsMap } : {};
  const cur = Array.isArray(map[emoji]) ? [...map[emoji]] : [];
  const idx = cur.indexOf(userKey);
  if (idx >= 0) cur.splice(idx, 1);
  else cur.push(userKey);
  if (cur.length) map[emoji] = cur;
  else delete map[emoji];
  return map;
}

export function makeCanonicalUserKey(caller) {
  if (!caller) return '';
  return String(caller.linkedGithub || caller.login || (caller.telegramId ? `tg:${caller.telegramId}` : '')).replace(/^@+/, '').trim().toLowerCase();
}

export function sanitizeQuoteSnippet(raw) {
  const s = String(raw || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s.length > 220 ? `${s.slice(0, 219)}…` : s;
}

export function escapeHtmlBasic(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function sealAesJson(obj, keyBuf) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyBuf, iv);
  const plain = Buffer.from(JSON.stringify(obj), 'utf8');
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    version: 1,
    alg: 'aes-256-gcm',
    updatedAt: new Date().toISOString(),
    encrypted: `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${ct.toString('base64url')}`,
  };
}

export function openAesJson(raw, keyBuf, fallback) {
  if (!raw || typeof raw !== 'object') return fallback;
  if (!raw.encrypted) return raw;
  const parts = String(raw.encrypted).split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return fallback;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuf, Buffer.from(parts[1], 'base64url'));
    decipher.setAuthTag(Buffer.from(parts[2], 'base64url'));
    const plain = Buffer.concat([decipher.update(Buffer.from(parts[3], 'base64url')), decipher.final()]).toString('utf8');
    return JSON.parse(plain);
  } catch {
    return fallback;
  }
}

export function computeTopicSummary(t, viewerKey = '') {
  const posts = Array.isArray(t.posts) ? t.posts : [];
  const lastPost = posts.length ? posts[posts.length - 1] : null;
  const reactCount = Object.values(t.reactions || {}).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0), 0);
  const bookmarks = Array.isArray(t.bookmarks) ? t.bookmarks : [];
  const watches = Array.isArray(t.watches) ? t.watches : [];
  return {
    id: Number(t.id),
    categoryId: t.categoryId,
    encrypted: Boolean(t.encrypted),
    title: t.title,
    excerpt: String(t.body || '').replace(/```[\s\S]*?```/g, '[код]').replace(/[#*_`>|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 180),
    tags: Array.isArray(t.tags) ? t.tags : [],
    author: t.author,
    authorDisplay: t.authorDisplay || t.author,
    authorAvatar: t.authorAvatar || '',
    authorRoleId: t.authorRoleId || null,
    pinned: Boolean(t.pinned),
    locked: Boolean(t.locked),
    solvedPostId: t.solvedPostId || null,
    hasPoll: Boolean(t.poll && t.poll.question),
    replyCount: posts.length,
    viewCount: Number(t.viewCount || 0),
    reactionCount: reactCount,
    bookmarked: Boolean(viewerKey && bookmarks.includes(viewerKey)),
    watching: Boolean(viewerKey && watches.includes(viewerKey)),
    lastPostAt: lastPost?.createdAt || t.updatedAt || t.createdAt,
    lastPostAuthor: lastPost?.authorDisplay || lastPost?.author || t.authorDisplay || t.author,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt || t.createdAt,
  };
}
