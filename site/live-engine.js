/**
 * DonMatteo Eco System — VPN Blacklist v7.0.0
 * Unified Real-Time Engine (`window.DM_LIVE`)
 *  - VPS mode: native EventSource SSE (< 50 ms push + exponential backoff)
 *  - Vercel / GitHub Pages mode: adaptive Delta Pulse (`/api/live/pulse`, ETag/304, 3s active / 15s background)
 *  - Cross-tab sync via BroadcastChannel + Chrome extension read-sync bridge
 */
(function initDmLive() {
  let sse = null;
  let pulseTimer = null;
  let etag = '';
  let cursor = 0;
  let lastForumUpdatedAt = '';
  let lastTopicUpdatedAt = '';
  let lastReadSyncVersion = 0;
  let activeTopicId = 0;
  let activeCaseId = '';
  let lastTypingSent = 0;
  let getCtxFn = () => ({ apiBase: '', token: '', isVps: false, intervalMs: 3000 });
  let bc = null;

  try {
    if (typeof BroadcastChannel === 'function') {
      bc = new BroadcastChannel('dm_live_v7');
      bc.onmessage = (e) => {
        const msg = e.data;
        if (!msg || !msg.type) return;
        emit(msg.type, msg.detail || {});
      };
    }
  } catch {}

  function emit(eventName, detail = {}) {
    window.dispatchEvent(new CustomEvent(`dm:live:${eventName}`, { detail }));
  }

  function broadcastLocal(eventName, detail = {}) {
    emit(eventName, detail);
    try { bc?.postMessage({ type: eventName, detail }); } catch {}
  }

  function setActiveScope({ topicId = 0, caseId = '' } = {}) {
    activeTopicId = Number(topicId || 0);
    activeCaseId = String(caseId || '').replace(/\D/g, '');
    lastTopicUpdatedAt = '';
    etag = '';
  }

  function startSse(apiBase) {
    if (sse) { try { sse.close(); } catch {} sse = null; }
    try {
      const url = `${apiBase || ''}/api/vps/events`;
      sse = new EventSource(url);
      sse.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (!msg || !msg.type) return;
          if (msg.type === 'forum_topic_created' || msg.type === 'forum_topic_updated') emit('forum', msg);
          else if (msg.type === 'forum_post_created' || msg.type === 'forum_post_updated' || msg.type === 'forum_reaction_updated' || msg.type === 'forum_poll_updated') emit('topic', msg);
          else if (msg.type === 'inbox_event') emit('inbox', msg);
          else if (msg.type === 'inbox_read_sync') {
            emit('read_sync', msg);
            try { window.postMessage({ source: 'dm-portal', type: 'BL_INBOX_READ_SYNC', readKeys: msg.readKeys || [], version: msg.version }, window.location.origin); } catch {}
          } else if (msg.type === 'typing') emit('typing', msg);
          else if (msg.type === 'feed_updated' || msg.type === 'case_updated' || msg.type === 'comment_added') emit('case', msg);
          else if (msg.type === 'config_updated') emit('config', msg);
          else if (msg.type === 'connected') emit('connected', msg);
        } catch {}
      };
      sse.onerror = () => {
        try { sse.close(); } catch {}
        sse = null;
        setTimeout(() => {
          const ctx = getCtxFn();
          if (ctx.isVps) startSse(ctx.apiBase);
        }, 3500);
      };
    } catch {}
  }

  async function runPulseTick() {
    const ctx = getCtxFn();
    if (!ctx.apiBase && !ctx.isVps) return;
    const qs = new URLSearchParams();
    if (cursor) qs.set('since', String(cursor));
    if (activeTopicId) qs.set('topicId', String(activeTopicId));
    if (activeCaseId) qs.set('caseId', activeCaseId);
    const url = `${ctx.apiBase || ''}/api/live/pulse?${qs.toString()}`;
    const headers = {};
    if (ctx.token) headers.Authorization = `Bearer ${ctx.token}`;
    if (etag) headers['If-None-Match'] = etag;
    try {
      const res = await fetch(url, { headers, cache: 'no-store' });
      if (res.status === 304) return;
      if (!res.ok) return;
      const nextEtag = res.headers.get('ETag');
      if (nextEtag) etag = nextEtag;
      const data = await res.json();
      if (!data || !data.ok) return;
      cursor = Number(data.cursor || cursor);
      if (data.forumUpdatedAt && data.forumUpdatedAt !== lastForumUpdatedAt) {
        const hadPrev = Boolean(lastForumUpdatedAt);
        lastForumUpdatedAt = data.forumUpdatedAt;
        if (hadPrev) emit('forum', data);
      }
      if (activeTopicId && data.topicUpdatedAt && data.topicUpdatedAt !== lastTopicUpdatedAt) {
        const hadPrevT = Boolean(lastTopicUpdatedAt);
        lastTopicUpdatedAt = data.topicUpdatedAt;
        if (hadPrevT) emit('topic', { topicId: activeTopicId, updatedAt: data.topicUpdatedAt });
      }
      if (Array.isArray(data.typingUsers)) {
        emit('typing', { scopeType: activeTopicId ? 'topic' : 'case', scopeId: activeTopicId || activeCaseId, users: data.typingUsers });
      }
      emit('presence', { onlineCount: data.onlineCount || 0, onlineUsers: data.onlineUsers || [] });
      if (data.readSyncVersion && data.readSyncVersion !== lastReadSyncVersion) {
        lastReadSyncVersion = data.readSyncVersion;
        emit('read_sync', { version: data.readSyncVersion, unreadCount: data.inboxUnreadCount || 0 });
      }
      if (Array.isArray(data.inboxDelta) && data.inboxDelta.length) {
        emit('inbox', { items: data.inboxDelta, unreadCount: data.inboxUnreadCount || 0 });
      }
    } catch {}
  }

  function schedulePulse() {
    if (pulseTimer) clearTimeout(pulseTimer);
    const ctx = getCtxFn();
    const isMiniApp = document.body?.classList?.contains('tg-miniapp') || Boolean(window.Telegram?.WebApp?.initData);
    const baseMs = Math.max(1500, Number(ctx.intervalMs) || 3000);
    const delay = (document.visibilityState === 'visible' || isMiniApp) ? baseMs : 15000;
    pulseTimer = setTimeout(async () => {
      await runPulseTick();
      schedulePulse();
    }, delay);
  }

  async function sendTyping(scopeType, scopeId) {
    const now = Date.now();
    if (now - lastTypingSent < 3000) return;
    lastTypingSent = now;
    const ctx = getCtxFn();
    if (!ctx.token || (!ctx.apiBase && !ctx.isVps)) return;
    try {
      await fetch(`${ctx.apiBase || ''}/api/live/typing`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ctx.token}` },
        body: JSON.stringify({ scopeType, scopeId }),
      });
    } catch {}
  }

  function start(contextProvider) {
    if (typeof contextProvider === 'function') getCtxFn = contextProvider;
    const ctx = getCtxFn();
    if (ctx.isVps) startSse(ctx.apiBase);
    schedulePulse();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') runPulseTick();
    });
  }

  function stop() {
    if (sse) { try { sse.close(); } catch {} sse = null; }
    if (pulseTimer) { clearTimeout(pulseTimer); pulseTimer = null; }
  }

  window.DM_LIVE = {
    start,
    stop,
    setActiveScope,
    sendTyping,
    pulseNow: runPulseTick,
    broadcastLocal,
  };
})();
