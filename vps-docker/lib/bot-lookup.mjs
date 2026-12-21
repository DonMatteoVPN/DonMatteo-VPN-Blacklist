/**
 * Shared Telegram Bot multi-entity & forwarded-message lookup module.
 * Zero external dependencies and zero cross-directory imports (isolated copy
 * in both telegram-miniapp-server/lib/ and vps-docker/lib/).
 */

const MAX_MENTIONS = 15;
const MAX_MESSAGE_LEN = 3900;

const RESERVED_TME_PATHS = new Set([
  'c', 's', 'addstickers', 'addemoji', 'addlist', 'addtheme', 'joinchat',
  'share', 'proxy', 'socks', 'setlanguage', 'bg', 'iv', 'login', 'confirm',
  'boost', 'giftcode', 'invoice', 'm', 'a', 'b', 'k', 'z', 'nft', 'star',
]);

const CASE_STATUS_PRIORITY = {
  BANNED: 6,
  TIER3: 5,
  APPEALED: 4,
  PENDING: 3,
  UNBANNED: 2,
  REJECTED: 1,
};

export function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(s) {
  return escapeHtml(s).replace(/"/g, '&quot;');
}

function stripHtmlToPlain(html) {
  return String(html || '')
    .replace(/<a\s+href="([^"]+)"[^>]*>([^<]+)<\/a>/gi, '$2 ($1)')
    .replace(/<\/?blockquote[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function buildActionButton(text, url, { isPrivate = false, miniAppEnabled = true } = {}) {
  if (isPrivate && miniAppEnabled && /^https:\/\//i.test(String(url || ''))) {
    return { text, web_app: { url } };
  }
  return { text, url };
}

function toMiniAppUrl(url, portalUrl) {
  const u = String(url || '');
  const p = trimPortal(portalUrl);
  if (!u || !/^https:\/\//i.test(u)) return u;
  if (p && u.startsWith(`${p}/#`)) return u.replace(`${p}/#`, `${p}/?v=7.0.0#`);
  return u;
}

function cleanUser(raw) {
  return String(raw || '').trim().replace(/^@+/, '').replace(/[^A-Za-z0-9_]/g, '');
}

function cleanId(raw) {
  return String(raw || '').replace(/\D/g, '');
}

function trimPortal(portalUrl) {
  return String(portalUrl || '').replace(/\/+$/, '');
}

function formatUserName(u) {
  if (!u || typeof u !== 'object') return '';
  return [u.first_name, u.last_name].filter(Boolean).join(' ').trim();
}

function isReservedTme(handle) {
  return !handle || RESERVED_TME_PATHS.has(handle.toLowerCase());
}

export function isForwardedMessage(msg) {
  return Boolean(
    msg && (
      msg.forward_origin ||
      msg.forward_from ||
      msg.forward_sender_name ||
      msg.forward_from_chat ||
      msg.forward_date
    )
  );
}

function extractUrlTargets(rawUrl, ownBotLow, pushTarget) {
  const u = String(rawUrl || '').trim();
  if (!u) return;
  const tgUserMatch = u.match(/tg:\/\/user\?id=(\d{4,15})(?![0-9])/i);
  if (tgUserMatch) {
    pushTarget({ id: tgUserMatch[1] });
    return;
  }
  const tmeMatch = u.match(/^(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/([A-Za-z][A-Za-z0-9_]{3,31})(?=[^A-Za-z0-9_]|$)/i);
  if (tmeMatch) {
    const h = tmeMatch[1];
    if (!isReservedTme(h) && (!ownBotLow || h.toLowerCase() !== ownBotLow)) {
      pushTarget({ username: h });
    }
  }
}

function extractAuthor(sourceMsg, { allowFromFallback = false } = {}) {
  if (!sourceMsg || typeof sourceMsg !== 'object') return null;
  const fo = sourceMsg.forward_origin && typeof sourceMsg.forward_origin === 'object'
    ? sourceMsg.forward_origin
    : null;

  if (fo?.type === 'user' || sourceMsg.forward_from) {
    const u = fo?.type === 'user' ? fo.sender_user : sourceMsg.forward_from;
    if (u?.id) {
      const username = cleanUser(u.username);
      return {
        kind: 'user',
        id: cleanId(u.id),
        username,
        displayName: formatUserName(u) || (username ? `@${username}` : `ID ${u.id}`),
      };
    }
  }

  if (fo?.type === 'hidden_user' || sourceMsg.forward_sender_name) {
    const name = String(fo?.type === 'hidden_user' ? fo.sender_user_name : sourceMsg.forward_sender_name || '').trim();
    const usernameHint = /^@[A-Za-z][A-Za-z0-9_]{2,31}$/.test(name) ? cleanUser(name) : '';
    return {
      kind: 'hidden_user',
      displayName: name || 'Скрытый пользователь',
      usernameHint,
    };
  }

  if (fo?.type === 'channel' || fo?.type === 'chat' || sourceMsg.forward_from_chat) {
    const ch = (fo?.type === 'channel' ? fo.chat : fo?.type === 'chat' ? fo.sender_chat : null) || sourceMsg.forward_from_chat;
    if (ch) {
      const rawId = String(ch.id || '').trim();
      const posId = rawId.replace(/^-100/, '').replace(/^-/, '').replace(/\D/g, '');
      const username = cleanUser(ch.username);
      const kind = (fo?.type === 'channel' || ch.type === 'channel') ? 'channel' : 'chat';
      const signature = String(fo?.author_signature || sourceMsg.forward_signature || '').trim();
      return {
        kind,
        id: posId,
        rawId,
        username,
        displayName: String(ch.title || (username ? `@${username}` : rawId) || (kind === 'channel' ? 'Канал' : 'Чат')).trim(),
        signature,
      };
    }
  }

  if (allowFromFallback && sourceMsg.from?.id) {
    const u = sourceMsg.from;
    const username = cleanUser(u.username);
    return {
      kind: 'user',
      id: cleanId(u.id),
      username,
      displayName: formatUserName(u) || (username ? `@${username}` : `ID ${u.id}`),
    };
  }

  if (allowFromFallback && sourceMsg.sender_chat?.id) {
    const ch = sourceMsg.sender_chat;
    const rawId = String(ch.id || '').trim();
    const posId = rawId.replace(/^-100/, '').replace(/^-/, '').replace(/\D/g, '');
    const username = cleanUser(ch.username);
    return {
      kind: ch.type === 'channel' ? 'channel' : 'chat',
      id: posId,
      rawId,
      username,
      displayName: String(ch.title || (username ? `@${username}` : rawId)).trim(),
      signature: String(sourceMsg.author_signature || '').trim(),
    };
  }

  return null;
}

function mergeTargetIntoList(list, candidate) {
  const id = candidate.id ? cleanId(candidate.id) : '';
  const username = candidate.username ? cleanUser(candidate.username) : '';
  const email = candidate.email ? String(candidate.email).trim().toLowerCase() : '';
  const displayName = String(candidate.displayName || '').trim();

  if (!id && !username && !email) return;

  const existing = list.find((item) =>
    (id && item.id && item.id === id) ||
    (username && item.username && item.username.toLowerCase() === username.toLowerCase()) ||
    (email && item.email && item.email === email)
  );

  if (existing) {
    if (!existing.id && id) existing.id = id;
    if (!existing.username && username) existing.username = username;
    if (!existing.email && email) existing.email = email;
    if (!existing.displayName && displayName) existing.displayName = displayName;
    return;
  }

  list.push({ id, username, email, displayName });
}

function scanTextBlock(textRaw, entities, { ownBotLow, stripCheckCmd = false, pushTarget }) {
  const text = String(textRaw || '');
  if (!text) return;

  // 1. Structured Telegram entities (offsets are UTF-16 code units matching JS string slices)
  if (Array.isArray(entities)) {
    for (const ent of entities) {
      if (!ent || typeof ent !== 'object') continue;
      const offset = Number(ent.offset || 0);
      const length = Number(ent.length || 0);
      const slice = (offset >= 0 && length > 0 && offset + length <= text.length)
        ? text.slice(offset, offset + length)
        : '';
      if (ent.type === 'text_mention' && ent.user?.id) {
        pushTarget({
          id: cleanId(ent.user.id),
          username: cleanUser(ent.user.username),
          displayName: formatUserName(ent.user),
        });
      } else if (ent.type === 'text_link' && ent.url) {
        extractUrlTargets(ent.url, ownBotLow, pushTarget);
      } else if (ent.type === 'url' && slice) {
        extractUrlTargets(slice, ownBotLow, pushTarget);
      } else if (ent.type === 'mention' && slice) {
        const u = cleanUser(slice);
        if (u && (!ownBotLow || u.toLowerCase() !== ownBotLow)) {
          pushTarget({ username: u });
        }
      } else if (ent.type === 'email' && slice) {
        const em = slice.trim().toLowerCase();
        if (/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(em)) {
          pushTarget({ email: em });
        }
      }
    }
  }

  // 2. Regex scan (replace leading /check(@bot)? command with spaces if requested)
  let scan = text;
  if (stripCheckCmd) {
    scan = scan.replace(/^(\s*\/check(?:@[A-Za-z0-9_]+)?(?:\s+|$))/i, (m) => ' '.repeat(m.length));
  }

  for (const m of scan.matchAll(/tg:\/\/user\?id=(\d{4,15})(?![0-9])/gi)) {
    pushTarget({ id: m[1] });
  }
  for (const m of scan.matchAll(/(?<![A-Za-z0-9.-])(?:https?:\/\/)?(?:t\.me|telegram\.me|telegram\.dog)\/([A-Za-z][A-Za-z0-9_]{3,31})(?=[^A-Za-z0-9_]|$)/gi)) {
    const h = m[1];
    if (!isReservedTme(h) && (!ownBotLow || h.toLowerCase() !== ownBotLow)) {
      pushTarget({ username: h });
    }
  }
  for (const m of scan.matchAll(/\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g)) {
    pushTarget({ email: m[1].toLowerCase() });
  }
  for (const m of scan.matchAll(/(?<![A-Za-z0-9._%+-])@([A-Za-z][A-Za-z0-9_]{2,31})\b/g)) {
    const u = cleanUser(m[1]);
    if (u && (!ownBotLow || u.toLowerCase() !== ownBotLow)) {
      pushTarget({ username: u });
    }
  }

  // Mask all URLs and emails BEFORE scanning bare numeric Telegram IDs so numbers inside
  // https://t.me/c/2941121338/98424/367252 or user123456@mail.ru are NEVER treated as IDs.
  const masked = scan
    .replace(/https?:\/\/\S+/gi, (m) => ' '.repeat(m.length))
    .replace(/tg:\/\/\S+/gi, (m) => ' '.repeat(m.length))
    .replace(/(?<![A-Za-z0-9.-])(?:t\.me|telegram\.me|telegram\.dog)\/\S+/gi, (m) => ' '.repeat(m.length))
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, (m) => ' '.repeat(m.length));

  const trimmedMasked = masked.trim();
  if (/^\d{4,15}$/.test(trimmedMasked)) {
    pushTarget({ id: trimmedMasked });
    return;
  }

  for (const m of masked.matchAll(/(?<![A-Za-z0-9_+.\-/])\d{5,15}(?![A-Za-z0-9_.\-/])/g)) {
    pushTarget({ id: m[0] });
  }
}

function collectContactTargets(sourceMsg, pushTarget) {
  if (!sourceMsg || typeof sourceMsg !== 'object') return;
  if (sourceMsg.contact?.user_id) {
    pushTarget({
      id: cleanId(sourceMsg.contact.user_id),
      displayName: formatUserName(sourceMsg.contact),
    });
  }
  if (Array.isArray(sourceMsg.users_shared?.users)) {
    for (const su of sourceMsg.users_shared.users) {
      if (su?.user_id) {
        pushTarget({
          id: cleanId(su.user_id),
          username: cleanUser(su.username),
          displayName: formatUserName(su),
        });
      }
    }
  }
}

export function extractLookupPlan(msg, { botUsername = '' } = {}) {
  if (!msg || typeof msg !== 'object') {
    return { shouldReply: false, forwarded: false, isCheckCmd: false, author: null, mentions: [], overflowCount: 0 };
  }
  const chatType = String(msg?.chat?.type || 'private').toLowerCase();
  const forwarded = isForwardedMessage(msg);
  const rawText = String(msg.text || msg.caption || '');
  const trimmed = rawText.trim();
  const checkMatch = trimmed.match(/^\/check(?:@[A-Za-z0-9_]+)?(?:\s+([\s\S]*))?$/i);
  const isCheckCmd = Boolean(checkMatch);
  const rawCheckArgs = checkMatch ? String(checkMatch[1] || '').trim() : '';

  // In group/supergroup chats only answer explicit /check commands to avoid spam
  if ((chatType === 'group' || chatType === 'supergroup') && !isCheckCmd) {
    return { shouldReply: false, forwarded, isCheckCmd, author: null, mentions: [], overflowCount: 0 };
  }

  // Ignore other slash commands when message is not forwarded
  if (!forwarded && !isCheckCmd && /^\/[a-z0-9_]+/i.test(trimmed)) {
    return { shouldReply: false, forwarded, isCheckCmd, author: null, mentions: [], overflowCount: 0 };
  }

  const ownBotLow = cleanUser(botUsername).toLowerCase();
  const inspectReply = isCheckCmd && !rawCheckArgs && msg.reply_to_message && typeof msg.reply_to_message === 'object';
  const replyMsg = inspectReply ? msg.reply_to_message : null;

  let author = extractAuthor(msg, { allowFromFallback: false });
  if (!author && replyMsg) {
    author = extractAuthor(replyMsg, { allowFromFallback: true });
  }

  const rawTargets = [];
  const pushTarget = (t) => mergeTargetIntoList(rawTargets, t);

  collectContactTargets(msg, pushTarget);
  scanTextBlock(msg.text, msg.entities, { ownBotLow, stripCheckCmd: isCheckCmd, pushTarget });
  scanTextBlock(msg.caption, msg.caption_entities, { ownBotLow, stripCheckCmd: isCheckCmd && !msg.text, pushTarget });
  if (msg.quote?.text) {
    scanTextBlock(msg.quote.text, msg.quote.entities, { ownBotLow, stripCheckCmd: false, pushTarget });
  }

  if (replyMsg) {
    collectContactTargets(replyMsg, pushTarget);
    scanTextBlock(replyMsg.text, replyMsg.entities, { ownBotLow, stripCheckCmd: false, pushTarget });
    scanTextBlock(replyMsg.caption, replyMsg.caption_entities, { ownBotLow, stripCheckCmd: false, pushTarget });
    if (replyMsg.quote?.text) {
      scanTextBlock(replyMsg.quote.text, replyMsg.quote.entities, { ownBotLow, stripCheckCmd: false, pushTarget });
    }
  }

  // Deduplicate mentions against author so author isn't repeated inside "Упомянутые"
  const filteredMentions = rawTargets.filter((item) => {
    if (!author) return true;
    if (author.kind === 'hidden_user') {
      if (author.usernameHint && item.username && !item.id && item.username.toLowerCase() === author.usernameHint.toLowerCase()) {
        return false;
      }
      return true;
    }
    if (author.id && item.id && item.id === author.id) return false;
    if (author.username && item.username && item.username.toLowerCase() === author.username.toLowerCase()) return false;
    return true;
  });

  const overflowCount = Math.max(0, filteredMentions.length - MAX_MENTIONS);
  const mentions = filteredMentions.slice(0, MAX_MENTIONS);
  const shouldReply = forwarded || isCheckCmd || mentions.length > 0 || Boolean(replyMsg && author);

  return {
    shouldReply,
    forwarded: forwarded || Boolean(replyMsg && isForwardedMessage(replyMsg)),
    isCheckCmd,
    author,
    mentions,
    overflowCount,
  };
}

function shouldReplaceCase(existing, candidate) {
  if (!existing) return true;
  const pOld = CASE_STATUS_PRIORITY[existing.status] || 0;
  const pNew = CASE_STATUS_PRIORITY[candidate.status] || 0;
  return pNew > pOld;
}

function extScore(entry, unbanEntries) {
  const unb = entry?._id ? unbanEntries[entry._id] : null;
  const isVer = String(entry?.trustTier || '').toLowerCase() === 'verified' && !(unb && unb.scope === 'verified_only');
  const cnt = Number(entry?.sourceCount || (entry?.sources || []).length || 1);
  return (isVer ? 1000 : 0) + cnt;
}

export function buildBotLookupIndexes({ cfg = {}, cases = [], ext = {}, unbans = {} } = {}) {
  const whitelistIds = new Set();
  const wlList = Array.isArray(cfg?.systemWhitelist) ? cfg.systemWhitelist : [];
  for (const w of wlList) {
    const id = cleanId(typeof w === 'object' ? w?.id : w);
    if (id) whitelistIds.add(id);
  }

  const caseById = new Map();
  const caseByUser = new Map();
  const caseByEmail = new Map();

  for (const c of (Array.isArray(cases) ? cases : [])) {
    if (!c || typeof c !== 'object') continue;
    const ids = new Set();
    if (c.telegramId) ids.add(cleanId(c.telegramId));
    if (Array.isArray(c.telegramIds)) {
      for (const tid of c.telegramIds) {
        const s = cleanId(tid);
        if (s) ids.add(s);
      }
    }
    for (const id of ids) {
      if (id && shouldReplaceCase(caseById.get(id), c)) caseById.set(id, c);
    }
    for (const u of (Array.isArray(c.usernames) ? c.usernames : [])) {
      const low = cleanUser(u).toLowerCase();
      if (low && shouldReplaceCase(caseByUser.get(low), c)) caseByUser.set(low, c);
    }
    for (const em of (Array.isArray(c.emails) ? c.emails : [])) {
      const low = String(em || '').trim().toLowerCase();
      if (low && shouldReplaceCase(caseByEmail.get(low), c)) caseByEmail.set(low, c);
    }
  }

  const unbanEntries = (unbans && typeof unbans === 'object' && unbans.entries && typeof unbans.entries === 'object')
    ? unbans.entries
    : {};
  const extEntries = (ext && typeof ext === 'object' && ext.entries && typeof ext.entries === 'object')
    ? ext.entries
    : {};

  const extByUser = new Map();
  const extByEmail = new Map();

  for (const [rawId, entry] of Object.entries(extEntries)) {
    const id = cleanId(rawId);
    if (!id || !entry || typeof entry !== 'object') continue;
    if (whitelistIds.has(id)) continue;
    if (unbanEntries[id]?.scope === 'all') continue;

    const reasonParts = [String(entry.reason || '')];
    if (Array.isArray(entry.sources)) {
      for (const src of entry.sources) {
        if (src?.reason) reasonParts.push(String(src.reason));
      }
    }
    const stripped = reasonParts.join(' ')
      .replace(/https?:\/\/\S+/gi, ' ')
      .replace(/tg:\/\/\S+/gi, ' ')
      .replace(/(?<![A-Za-z0-9.-])(?:t\.me|telegram\.me|telegram\.dog)\/\S+/gi, ' ');
    const candidate = { id, entry };
    const candScore = extScore({ ...entry, _id: id }, unbanEntries);

    for (const m of stripped.matchAll(/(?<![A-Za-z0-9._%+-])@([A-Za-z][A-Za-z0-9_]{2,31})\b/g)) {
      const low = m[1].toLowerCase();
      const prev = extByUser.get(low);
      if (!prev || candScore > extScore({ ...prev.entry, _id: prev.id }, unbanEntries)) {
        extByUser.set(low, candidate);
      }
    }
    for (const m of stripped.matchAll(/\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g)) {
      const low = m[1].toLowerCase();
      const prev = extByEmail.get(low);
      if (!prev || candScore > extScore({ ...prev.entry, _id: prev.id }, unbanEntries)) {
        extByEmail.set(low, candidate);
      }
    }
  }

  return {
    whitelistIds,
    caseById,
    caseByUser,
    caseByEmail,
    unbanEntries,
    extEntries,
    extByUser,
    extByEmail,
  };
}

function targetDisplayLabel(target) {
  if (target.displayName && target.id && target.username) {
    return `${escapeHtml(target.displayName)} (@${escapeHtml(target.username)}, <code>${escapeHtml(target.id)}</code>)`;
  }
  if (target.id && target.username) {
    return `@${escapeHtml(target.username)} (<code>${escapeHtml(target.id)}</code>)`;
  }
  if (target.displayName && target.id) {
    return `${escapeHtml(target.displayName)} (<code>${escapeHtml(target.id)}</code>)`;
  }
  if (target.id) return `<code>${escapeHtml(target.id)}</code>`;
  if (target.username) return `@${escapeHtml(target.username)}`;
  if (target.email) return `<code>${escapeHtml(target.email)}</code>`;
  return escapeHtml(target.displayName || '—');
}

function targetQueryToken(target) {
  if (target.id) return { isId: true, val: target.id };
  if (target.username) return { isId: false, val: `@${target.username}` };
  if (target.email) return { isId: false, val: target.email };
  return { isId: false, val: String(target.displayName || '') };
}

export function lookupSingleTarget(target, indexes, portalUrl, categoryLabelFn) {
  const portal = trimPortal(portalUrl);
  const id = target.id ? cleanId(target.id) : '';
  const lowUser = target.username ? cleanUser(target.username).toLowerCase() : '';
  const lowEmail = target.email ? String(target.email).trim().toLowerCase() : '';

  // 1. System Whitelist
  if (id && indexes.whitelistIds.has(id)) {
    return {
      target,
      level: 'whitelist',
      risk: 'safe',
      badge: '🛡 Системный аккаунт (Белый список)',
      shortBadge: '🛡 Белый список',
      matchedId: id,
      reason: 'Защищён от попадания во все фиды.',
      sources: '',
      categoryLabel: '',
      expiresAt: '',
      url: `${portal}/#/bedolaga`,
      btnText: 'Открыть реестр ↗',
    };
  }

  // 2. Local forum cases
  const found = (id && indexes.caseById.get(id))
    || (lowUser && indexes.caseByUser.get(lowUser))
    || (lowEmail && indexes.caseByEmail.get(lowEmail))
    || null;

  if (found) {
    let badge = '⚪ В архиве';
    let shortBadge = '⚪ В архиве';
    let risk = 'neutral';
    if (found.status === 'BANNED') {
      const rec = found.isRecidivist ? ` · 🔥 Рецидив ×${found.banCount || 2}` : '';
      badge = `🔴 Tier 1 — В ЧС (DonMatteo, с пруфами)${rec}`;
      shortBadge = `🔴 Tier 1 (ЧС)${rec}`;
      risk = 'danger';
    } else if (found.status === 'TIER3') {
      badge = '🟠 Tier 3 — Мало пруфов / под наблюдением (только Max)';
      shortBadge = '🟠 Tier 3 (мало пруфов)';
      risk = 'warn';
    } else if (found.status === 'APPEALED') {
      badge = '🟣 Tier 4 — На апелляции';
      shortBadge = '🟣 Tier 4 (апелляция)';
      risk = 'review';
    } else if (found.status === 'PENDING') {
      badge = '🟣 Tier 4 — На проверке';
      shortBadge = '🟣 Tier 4 (на проверке)';
      risk = 'review';
    } else if (found.status === 'UNBANNED') {
      const isAcq = (found.unbanReasonType || found.unbanType) === 'acquitted';
      badge = isAcq ? '✅ Оправдан (невиновность доказана)' : '📜 Ранее в ЧС · Помилован';
      shortBadge = isAcq ? '✅ Оправдан' : '📜 Помилован';
      risk = 'safe';
    }
    const catLbl = (typeof categoryLabelFn === 'function' && found.category)
      ? String(categoryLabelFn(found.category) || '')
      : '';
    return {
      target,
      level: `case_${String(found.status || 'other').toLowerCase()}`,
      risk,
      badge,
      shortBadge,
      matchedId: cleanId(found.telegramId) || id,
      reason: String(found.summary || '').trim(),
      sources: 'DonMatteo',
      categoryLabel: catLbl,
      expiresAt: (found.status === 'BANNED' && found.expiresAt) ? String(found.expiresAt).slice(0, 10) : '',
      url: `${portal}/#/case/${encodeURIComponent(String(found.telegramId))}`,
      btnText: 'Открыть карточку ↗',
    };
  }

  // 3. Global unbans (scope === 'all')
  const directUnb = id ? indexes.unbanEntries[id] : null;
  if (directUnb && directUnb.scope === 'all') {
    const isAcq = (directUnb.unbanReasonType || directUnb.unbanType) === 'acquitted';
    return {
      target,
      level: 'unbanned_all',
      risk: 'safe',
      badge: isAcq ? '✅ Оправдан (невиновность доказана)' : '📜 Помилован (снят из всех баз)',
      shortBadge: isAcq ? '✅ Оправдан' : '📜 Помилован',
      matchedId: id,
      reason: String(directUnb.reason || '').trim(),
      sources: '',
      categoryLabel: '',
      expiresAt: '',
      url: `${portal}/#/bedolaga/${encodeURIComponent(id)}`,
      btnText: 'Открыть карточку ↗',
    };
  }

  // 4. External sources (by numeric ID OR reverse-indexed @username / email)
  let extHit = null;
  let extId = '';
  if (id && indexes.extEntries[id]) {
    extHit = indexes.extEntries[id];
    extId = id;
  } else if (lowUser && indexes.extByUser.has(lowUser)) {
    const hit = indexes.extByUser.get(lowUser);
    extHit = hit.entry;
    extId = hit.id;
  } else if (lowEmail && indexes.extByEmail.has(lowEmail)) {
    const hit = indexes.extByEmail.get(lowEmail);
    extHit = hit.entry;
    extId = hit.id;
  }

  if (extHit && extId) {
    if (indexes.whitelistIds.has(extId)) {
      return {
        target,
        level: 'whitelist',
        risk: 'safe',
        badge: '🛡 Системный аккаунт (Белый список)',
        shortBadge: '🛡 Белый список',
        matchedId: extId,
        reason: 'Защищён от попадания во все фиды.',
        sources: '',
        categoryLabel: '',
        expiresAt: '',
        url: `${portal}/#/bedolaga`,
        btnText: 'Открыть реестр ↗',
      };
    }
    const unbRec = indexes.unbanEntries[extId];
    const isVer = String(extHit.trustTier || '').toLowerCase() === 'verified' && !(unbRec && unbRec.scope === 'verified_only');
    const srcs = (extHit.sources || []).map((s) => s.name || s.id).filter(Boolean).join(', ') || 'внешняя база';
    const cnt = Number(extHit.sourceCount || (extHit.sources || []).length || 1);
    const badge = isVer
      ? '🔵 Tier 2 — Внешний ЧС (с пруфами)'
      : `🟠 Tier 3 — Без строгих пруфов${cnt >= 2 ? ` (🔥 ×${cnt} баз)` : ''}`;
    const shortBadge = isVer
      ? '🔵 Tier 2 (внешний ЧС)'
      : `🟠 Tier 3 (без строгих пруфов${cnt >= 2 ? ` ×${cnt}` : ''})`;
    return {
      target,
      level: isVer ? 'external_verified' : 'external_unverified',
      risk: isVer ? 'danger' : 'warn',
      badge,
      shortBadge,
      matchedId: extId,
      reason: String(extHit.reason || '').trim(),
      sources: srcs,
      categoryLabel: '',
      expiresAt: '',
      url: `${portal}/#/bedolaga/${encodeURIComponent(extId)}`,
      btnText: 'Открыть карточку ↗',
    };
  }

  // 5. Clean
  const qt = targetQueryToken(target);
  const createUrl = `${portal}/#/create?${qt.isId ? `id=${encodeURIComponent(qt.val)}` : `user=${encodeURIComponent(qt.val.replace(/^@/, ''))}`}`;
  return {
    target,
    level: 'clean',
    risk: 'clean',
    badge: '🟢 Не найден в ЧС',
    shortBadge: '🟢 Чист',
    matchedId: id,
    reason: '',
    sources: '',
    categoryLabel: '',
    expiresAt: '',
    url: createUrl,
    btnText: '⚠ Подать жалобу',
  };
}

function formatSingleCard(res, ctx = {}) {
  const { isPrivate = false, miniAppEnabled = true, portalUrl = '' } = ctx;
  const meta = [];
  if (res.level === 'whitelist') {
    meta.push(`<b>ID:</b> <code>${escapeHtml(res.matchedId)}</code>`);
    meta.push(`Защищён от попадания во все фиды и базы ЧС.`);
  } else if (res.level === 'clean') {
    const qt = targetQueryToken(res.target);
    meta.push(`<b>Запрос:</b> <code>${escapeHtml(qt.val.replace(/^@/, ''))}</code>`);
    meta.push(`Совпадений в DonMatteo и подключённых внешних базах нет.`);
  } else if (res.level.startsWith('case_')) {
    meta.push(`<b>ID:</b> <code>${escapeHtml(res.matchedId)}</code>`);
    if (res.categoryLabel) meta.push(`<b>Категория:</b> ${escapeHtml(res.categoryLabel)}`);
    if (res.expiresAt) meta.push(`⏳ <b>Срок до:</b> <code>${escapeHtml(res.expiresAt)}</code>`);
    if (res.reason) meta.push(`<b>Причина:</b> <i>${escapeHtml(res.reason.slice(0, 220))}</i>`);
  } else if (res.level === 'unbanned_all') {
    meta.push(`<b>ID:</b> <code>${escapeHtml(res.matchedId)}</code>`);
    if (res.reason) meta.push(`<b>Причина:</b> <i>${escapeHtml(res.reason.slice(0, 200))}</i>`);
  } else {
    meta.push(`<b>ID:</b> <code>${escapeHtml(res.matchedId)}</code>`);
    if (res.sources) meta.push(`<b>Источники:</b> ${escapeHtml(res.sources)}`);
    if (res.reason) meta.push(`<b>Причина:</b> <i>${escapeHtml(res.reason.slice(0, 200))}</i>`);
  }
  const text = `<b>${res.badge}</b>\n<blockquote>${meta.join('\n')}</blockquote>`;
  const row = (isPrivate && miniAppEnabled && /^https:\/\//i.test(res.url))
    ? [
        buildActionButton(res.level === 'clean' ? '⚠️ Подать жалобу' : '📱 Открыть в Mini App', toMiniAppUrl(res.url, portalUrl), { isPrivate, miniAppEnabled }),
        { text: '🌐 Браузер ↗', url: res.url },
      ]
    : [{ text: res.btnText, url: res.url }];
  return {
    text,
    plainText: stripHtmlToPlain(text),
    replyMarkup: { inline_keyboard: [row] },
  };
}

function buildCompactButtons(allResults, portalUrl, ctx = {}) {
  const { isPrivate = false, miniAppEnabled = true } = ctx;
  const portal = trimPortal(portalUrl);
  const seen = new Set();
  const hitBtns = [];
  const sorted = [...allResults].sort((a, b) => {
    const rank = { danger: 0, warn: 1, review: 2, safe: 3, neutral: 4, clean: 5 };
    return (rank[a.risk] ?? 9) - (rank[b.risk] ?? 9);
  });

  for (const r of sorted) {
    if (r.level === 'clean') continue;
    if (seen.has(r.url)) continue;
    seen.add(r.url);
    const shortLbl = r.target.username
      ? `@${r.target.username}`
      : (r.matchedId ? `ID ${r.matchedId}` : (r.target.email || 'Карточка'));
    hitBtns.push(buildActionButton(`↗ ${shortLbl.slice(0, 20)}`, toMiniAppUrl(r.url, portal), { isPrivate, miniAppEnabled }));
    if (hitBtns.length >= 3) break;
  }

  const rows = [];
  for (let i = 0; i < hitBtns.length; i += 2) {
    rows.push(hitBtns.slice(i, i + 2));
  }
  if (allResults.length === 1 && allResults[0].level === 'clean') {
    rows.push([buildActionButton('⚠️ Подать жалобу', toMiniAppUrl(allResults[0].url, portal), { isPrivate, miniAppEnabled })]);
  } else {
    rows.push([
      buildActionButton(isPrivate && miniAppEnabled ? '🚀 Открыть портал' : '🌐 Открыть портал ↗', toMiniAppUrl(`${portal}/#/feed`, portal), { isPrivate, miniAppEnabled }),
    ]);
  }
  return { inline_keyboard: rows };
}

function formatMentionBullet(res) {
  const who = targetDisplayLabel(res.target);
  const parts = [`• ${res.shortBadge} — ${who}`];
  if (res.level !== 'clean') {
    const details = [];
    if (res.sources && res.level.startsWith('external_')) details.push(escapeHtml(res.sources.slice(0, 50)));
    if (res.reason) details.push(escapeHtml(res.reason.slice(0, 100)));
    if (details.length) parts.push(`\n   <i>${details.join(' · ')}</i>`);
    parts.push(` · <a href="${escapeAttr(res.url)}">карточка ↗</a>`);
  }
  return parts.join('');
}

function formatAuthorHeader(author) {
  const roleLabel = author.kind === 'channel'
    ? 'Канал'
    : (author.kind === 'chat' ? 'Чат' : 'Пользователь');
  const pieces = [];
  if (author.displayName && author.displayName !== `@${author.username}`) {
    pieces.push(escapeHtml(author.displayName));
  }
  if (author.username) pieces.push(`@${escapeHtml(author.username)}`);
  if (author.id) pieces.push(`ID <code>${escapeHtml(author.id)}</code>`);
  const sig = author.signature ? ` (подпись: ${escapeHtml(author.signature)})` : '';
  return `${roleLabel}: ${pieces.join(' · ')}${sig}`;
}

export function evaluateBotLookupMessage(msg, {
  cfg = {},
  cases = [],
  ext = {},
  unbans = {},
  indexes = null,
  portalUrl = '',
  categoryLabelFn = null,
  botUsername = '',
} = {}) {
  if (cfg?.botLookupEnabled === false) return null;

  const effectiveBotUser = botUsername || cfg?.telegramBotUsername || '';
  const plan = extractLookupPlan(msg, { botUsername: effectiveBotUser });
  if (!plan.shouldReply) return null;

  const portal = trimPortal(portalUrl);
  const idx = indexes || buildBotLookupIndexes({ cfg, cases, ext, unbans });
  const isPrivate = /^\d+$/.test(String(msg?.chat?.id || '')) && String(msg?.chat?.type || 'private').toLowerCase() === 'private';
  const miniAppEnabled = cfg?.telegramMiniAppEnabled !== false;
  const ctx = { isPrivate, miniAppEnabled, portalUrl: portal };

  // /check without arguments and not forwarded
  if (plan.isCheckCmd && !plan.forwarded && !plan.author && plan.mentions.length === 0) {
    const help = [
      '🔍 <b>Проверка по базам DonMatteo VPN Blacklist</b>',
      '<blockquote>• <b>Перешлите сообщение</b> — проверю автора и всех упомянутых\n• Отправьте <code>ID</code>, <code>@username</code>, <code>t.me/...</code> или <code>email</code>\n• Команда: <code>/check 123456789</code> или <code>/check @user</code>\n• Массово (до 1 000 записей) — в портале или Mini App</blockquote>',
    ].join('\n');
    return {
      text: help,
      plainText: stripHtmlToPlain(help),
      replyMarkup: {
        inline_keyboard: [[
          buildActionButton(isPrivate && miniAppEnabled ? '🚀 Открыть портал' : '🌐 Открыть портал ↗', toMiniAppUrl(`${portal}/#/feed`, portal), ctx),
        ]],
      },
      plan,
      results: [],
    };
  }

  // Single non-forwarded lookup -> rich single card
  if (!plan.forwarded && !plan.author && plan.mentions.length === 1) {
    const res = lookupSingleTarget(plan.mentions[0], idx, portal, categoryLabelFn);
    const card = formatSingleCard(res, ctx);
    return { ...card, plan, results: [res] };
  }

  // Multi-target OR forwarded message report
  let authorRes = null;
  if (plan.author) {
    if (plan.author.kind === 'hidden_user') {
      if (plan.author.usernameHint) {
        authorRes = lookupSingleTarget(
          { username: plan.author.usernameHint, displayName: plan.author.displayName },
          idx, portal, categoryLabelFn
        );
      }
    } else if (plan.author.id || plan.author.username) {
      authorRes = lookupSingleTarget(
        { id: plan.author.id, username: plan.author.username, displayName: plan.author.displayName },
        idx, portal, categoryLabelFn
      );
    }
  }

  const mentionRank = { danger: 0, warn: 1, review: 2, safe: 3, neutral: 4, clean: 5 };
  const mentionResults = plan.mentions
    .map((t) => lookupSingleTarget(t, idx, portal, categoryLabelFn))
    .sort((a, b) => (mentionRank[a.risk] ?? 9) - (mentionRank[b.risk] ?? 9));
  const allResults = [
    ...(authorRes ? [authorRes] : []),
    ...mentionResults,
  ];

  const flaggedCount = allResults.filter((r) => r.risk === 'danger' || r.risk === 'warn' || r.risk === 'review').length;
  const cleanCount = allResults.filter((r) => r.risk === 'clean').length;
  const safeCount = allResults.filter((r) => r.risk === 'safe').length;

  const lines = [];
  if (plan.forwarded) {
    lines.push('🔍 <b>Проверка пересланного сообщения</b>');
  } else {
    lines.push(`🔍 <b>Проверка сообщения (${allResults.length})</b>`);
  }

  if (allResults.length > 0) {
    if (flaggedCount > 0) {
      const extra = [];
      if (cleanCount > 0) extra.push(`🟢 Чистых: ${cleanCount}`);
      if (safeCount > 0) extra.push(`🛡 Снято/БС: ${safeCount}`);
      lines.push(`🚨 <b>Совпадений в ЧС / под наблюдением: ${flaggedCount}</b>${extra.length ? ` · ${extra.join(' · ')}` : ''}`);
    } else {
      const extra = safeCount > 0 ? ` · 🛡 Снято/БС: ${safeCount}` : '';
      lines.push(`🟢 <b>Совпадений в ЧС не найдено</b> · проверено: ${allResults.length}${extra}`);
    }
  }

  if (plan.author) {
    const aLines = [];
    if (plan.author.kind === 'hidden_user') {
      aLines.push(`<b>Имя:</b> ${escapeHtml(plan.author.displayName)}`);
      aLines.push('⚠️ Профиль скрыт настройками приватности Telegram (ID недоступен). Чтобы проверить автора, отправьте его <code>@username</code> или <code>ID</code> отдельно.');
      if (authorRes) {
        aLines.push(`<b>Проверка по нику:</b> <b>${authorRes.badge}</b>${authorRes.level !== 'clean' ? ` · <a href="${escapeAttr(authorRes.url)}">карточка ↗</a>` : ''}`);
        if (authorRes.level !== 'clean' && authorRes.reason) {
          aLines.push(`<i>${escapeHtml(authorRes.reason.slice(0, 140))}</i>`);
        }
      }
    } else {
      aLines.push(formatAuthorHeader(plan.author));
      if (authorRes) {
        const cardLink = authorRes.level !== 'clean' ? ` · <a href="${escapeAttr(authorRes.url)}">карточка ↗</a>` : '';
        aLines.push(`<b>Вердикт:</b> <b>${authorRes.badge}</b>${cardLink}`);
        if (authorRes.level.startsWith('external_') && authorRes.sources) {
          aLines.push(`<b>Источники:</b> ${escapeHtml(authorRes.sources.slice(0, 100))}`);
        }
        if (authorRes.level !== 'clean' && authorRes.reason) {
          aLines.push(`<i>${escapeHtml(authorRes.reason.slice(0, 160))}</i>`);
        }
      }
    }
    lines.push('');
    lines.push('<b>👤 Автор сообщения</b>');
    lines.push(`<blockquote>${aLines.join('\n')}</blockquote>`);
  }

  if (mentionResults.length > 0) {
    lines.push('');
    lines.push(`<b>🔎 Упомянутые в сообщении (${mentionResults.length}${plan.overflowCount > 0 ? ` из ${mentionResults.length + plan.overflowCount}` : ''})</b>`);
    const bulletLines = mentionResults.map(formatMentionBullet);
    const openTag = mentionResults.length >= 5 ? '<blockquote expandable>' : '<blockquote>';
    const closeTag = '</blockquote>';
    const kept = [];
    let currentLen = lines.join('\n').length + openTag.length + closeTag.length + 2;
    let omitted = 0;
    for (let i = 0; i < bulletLines.length; i += 1) {
      const b = bulletLines[i];
      if (currentLen + b.length + 1 > MAX_MESSAGE_LEN - 200) {
        omitted = bulletLines.length - i;
        break;
      }
      kept.push(b);
      currentLen += b.length + 1;
    }
    lines.push(`${openTag}${kept.join('\n')}${closeTag}`);
    const totalOverflow = omitted + plan.overflowCount;
    if (totalOverflow > 0) {
      lines.push(`… и ещё ${totalOverflow} — проверьте целиком через <a href="${escapeAttr(`${portal}/#/bulk`)}">массовую проверку ↗</a>`);
    }
  } else if (plan.forwarded && plan.author?.kind === 'hidden_user') {
    lines.push('');
    lines.push('<blockquote>ℹ️ В тексте сообщения не найдено Telegram ID, @username, ссылок t.me или email для дополнительной проверки.</blockquote>');
  }

  const text = lines.join('\n');
  return {
    text,
    plainText: stripHtmlToPlain(text),
    replyMarkup: buildCompactButtons(allResults, portal, ctx),
    plan,
    results: allResults,
  };
}
