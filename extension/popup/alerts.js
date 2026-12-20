(function initAlertsWindowV653() {
  'use strict';
  const PORTAL_URL = 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist';
  const $ = (id) => document.getElementById(id);
  let alerts = [];
  let filterMode = 'all'; // 'all' | 'unread' | 'read'
  let categoryFilter = 'all'; // 'all' | 'forum' | 'blacklist' | 'requests'

  function alertCategory(a) {
    const k = String(a?.kind || '');
    if (k.startsWith('forum')) return 'forum';
    if (k === 'incomingRequest' || k === 'requestChat') return 'requests';
    return 'blacklist';
  }

  function openTab(url) {
    if (!url) return;
    if (chrome?.tabs?.create) chrome.tabs.create({ url });
    else window.open(url, '_blank', 'noopener,noreferrer');
  }

  function formatAlertTime(ts) {
    if (!ts) return '';
    try {
      return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
    } catch { return ''; }
  }

  function makeIconSvg(kind) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'dm-ico dm-ico-xs');
    if (kind === 'check') {
      const p = document.createElementNS(ns, 'polyline');
      p.setAttribute('points', '20 6 9 17 4 12');
      svg.appendChild(p);
    } else {
      const l1 = document.createElementNS(ns, 'line');
      l1.setAttribute('x1', '18'); l1.setAttribute('y1', '6'); l1.setAttribute('x2', '6'); l1.setAttribute('y2', '18');
      const l2 = document.createElementNS(ns, 'line');
      l2.setAttribute('x1', '6'); l2.setAttribute('y1', '6'); l2.setAttribute('x2', '18'); l2.setAttribute('y2', '18');
      svg.appendChild(l1); svg.appendChild(l2);
    }
    return svg;
  }

  function buildAlertCard(a) {
    const card = document.createElement('div');
    card.className = `dm-alert-card ${a.read ? 'read' : 'unread'}${a.specialBadge ? ' dm-alert-special' : ''}`;

    const main = document.createElement('div');
    main.className = 'dm-alert-main';
    const top = document.createElement('div');
    top.className = 'dm-alert-top';
    const title = document.createElement('span');
    title.className = 'dm-alert-title';
    title.textContent = a.title || 'Уведомление';
    if (a.specialBadge) {
      const sp = document.createElement('span');
      sp.className = 'dm-special-tag';
      sp.textContent = a.specialBadge;
      top.appendChild(sp);
    }
    top.appendChild(title);
    if (a.mandatory && !a.specialBadge) {
      const m = document.createElement('span');
      m.className = 'dm-mand-tag';
      m.textContent = 'Обязат.';
      top.appendChild(m);
    }
    const body = document.createElement('div');
    body.className = 'dm-alert-body';
    body.textContent = a.body || '';
    const meta = document.createElement('div');
    meta.className = 'dm-alert-meta';
    meta.textContent = `${formatAlertTime(a.at)}${a.read ? ' · Прочитано' : ' · Новое'}`;

    main.appendChild(top);
    if (a.body) main.appendChild(body);
    main.appendChild(meta);
    main.addEventListener('click', () => {
      if (!a.read) {
        chrome.runtime.sendMessage({ type: 'BL_MARK_ALERT_READ', id: a.id }, (res) => {
          if (!chrome.runtime.lastError && Array.isArray(res?.alerts)) { alerts = res.alerts; render(); }
        });
      }
      openTab(a.url || `${PORTAL_URL}/#/feed`);
    });

    const btns = document.createElement('div');
    btns.className = 'dm-alert-btns';

    if (!a.read) {
      const okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'dm-act-btn mark-ok';
      okBtn.title = 'Отметить прочитанным';
      okBtn.appendChild(makeIconSvg('check'));
      okBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        chrome.runtime.sendMessage({ type: 'BL_MARK_ALERT_READ', id: a.id }, (res) => {
          if (!chrome.runtime.lastError && Array.isArray(res?.alerts)) { alerts = res.alerts; render(); }
        });
      });
      btns.appendChild(okBtn);
    }

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'dm-act-btn dismiss';
    delBtn.title = 'Закрыть навсегда (больше не показывать)';
    delBtn.appendChild(makeIconSvg('x'));
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      chrome.runtime.sendMessage({ type: 'BL_DISMISS_ALERT', id: a.id }, (res) => {
        if (!chrome.runtime.lastError && Array.isArray(res?.alerts)) { alerts = res.alerts; render(); }
      });
    });
    btns.appendChild(delBtn);

    card.appendChild(main);
    card.appendChild(btns);
    return card;
  }

  function render() {
    const byCat = categoryFilter === 'all' ? alerts : alerts.filter((a) => alertCategory(a) === categoryFilter);
    const unread = byCat.filter((a) => !a.read);
    const read = byCat.filter((a) => a.read);

    $('cntAlertsAll').textContent = String(byCat.length);
    $('cntAlertsUnread').textContent = String(unread.length);
    $('cntAlertsRead').textContent = String(read.length);
    $('fltAllBtn').classList.toggle('active', filterMode === 'all');
    $('fltUnreadBtn').classList.toggle('active', filterMode === 'unread');
    $('fltReadBtn').classList.toggle('active', filterMode === 'read');
    document.querySelectorAll('#alertsCatPills [data-acat]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-acat') === categoryFilter);
    });
    $('markReadBtn').disabled = alerts.filter((a) => !a.read).length === 0;
    $('clearReadBtn').disabled = alerts.filter((a) => a.read).length === 0;
    const totalUnread = alerts.filter((a) => !a.read).length;
    document.title = totalUnread ? `(${totalUnread}) Уведомления — DonMatteo` : 'Входящие уведомления — DonMatteo';

    const listEl = $('alertsFeedList');
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);

    if (filterMode === 'unread') {
      if (!unread.length) {
        const emp = document.createElement('div'); emp.className = 'dm-alerts-empty';
        emp.textContent = 'Непрочитанных уведомлений нет.';
        listEl.appendChild(emp); return;
      }
      unread.forEach((a) => listEl.appendChild(buildAlertCard(a)));
      return;
    }

    if (filterMode === 'read') {
      if (!read.length) {
        const emp = document.createElement('div'); emp.className = 'dm-alerts-empty';
        emp.textContent = 'Прочитанных уведомлений нет.';
        listEl.appendChild(emp); return;
      }
      read.forEach((a) => listEl.appendChild(buildAlertCard(a)));
      return;
    }

    if (!byCat.length) {
      const emp = document.createElement('div'); emp.className = 'dm-alerts-empty';
      emp.textContent = categoryFilter === 'all' ? 'Входящих уведомлений пока нет — проверка каждые 2 мин.' : 'В этой категории уведомлений нет.';
      listEl.appendChild(emp); return;
    }

    if (unread.length) {
      const h1 = document.createElement('div');
      h1.className = 'dm-sec-divider unread-sec';
      h1.textContent = `Новые (${unread.length})`;
      listEl.appendChild(h1);
      unread.forEach((a) => listEl.appendChild(buildAlertCard(a)));
    }
    if (read.length) {
      const h2 = document.createElement('div');
      h2.className = 'dm-sec-divider';
      h2.textContent = `Прочитанные (${read.length})`;
      listEl.appendChild(h2);
      read.forEach((a) => listEl.appendChild(buildAlertCard(a)));
    }
  }

  function load() {
    chrome.runtime.sendMessage({ type: 'BL_GET_DB' }, (res) => {
      if (chrome.runtime.lastError || !res) return;
      if (res.db?.localVersion) $('verPill').textContent = `v${res.db.localVersion}`;
      if (res.db?.syncedAt) {
        const dt = new Date(res.db.syncedAt);
        $('syncLine').textContent = `Обновлено ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
      }
      if (res.db?.platformBanned) {
        alerts = [];
        const listEl = $('alertsFeedList');
        if (listEl) {
          listEl.textContent = '';
          const div = document.createElement('div');
          div.className = 'dm-alerts-empty';
          div.style.color = '#fca5a5';
          div.textContent = `⛔ Доступ к сервису заблокирован: ${res.db.banReason || 'ограничение администрации'}`;
          listEl.appendChild(div);
        }
        return;
      }
      alerts = Array.isArray(res.alerts) ? res.alerts : [];
      render();
    });
  }

  $('fltAllBtn').addEventListener('click', () => { filterMode = 'all'; render(); });
  $('fltUnreadBtn').addEventListener('click', () => { filterMode = 'unread'; render(); });
  $('fltReadBtn').addEventListener('click', () => { filterMode = 'read'; render(); });
  document.querySelectorAll('#alertsCatPills [data-acat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      categoryFilter = btn.getAttribute('data-acat') || 'all';
      render();
    });
  });

  $('markReadBtn').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'BL_MARK_ALERTS_READ' }, (res) => {
      if (!chrome.runtime.lastError && Array.isArray(res?.alerts)) { alerts = res.alerts; render(); }
    });
  });

  $('clearReadBtn').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'BL_CLEAR_READ_ALERTS' }, (res) => {
      if (!chrome.runtime.lastError && Array.isArray(res?.alerts)) { alerts = res.alerts; render(); }
    });
  });

  $('syncBtn').addEventListener('click', () => {
    $('syncLine').textContent = 'Синхронизация...';
    chrome.runtime.sendMessage({ type: 'BL_SYNC_NOW' }, (res) => {
      if (!chrome.runtime.lastError && res) {
        alerts = Array.isArray(res.alerts) ? res.alerts : alerts;
        const dt = new Date();
        $('syncLine').textContent = `Обновлено ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        render();
      }
    });
  });

  $('openForumLink').addEventListener('click', (e) => {
    e.preventDefault();
    openTab(`${PORTAL_URL}/#/feed`);
  });

  chrome.storage.onChanged?.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.dm_vpn_blacklist_alerts_v50) {
      alerts = Array.isArray(changes.dm_vpn_blacklist_alerts_v50.newValue) ? changes.dm_vpn_blacklist_alerts_v50.newValue : [];
      render();
    } else if (changes.dm_vpn_blacklist_dismissed_v65 || changes.dm_ext_read_keys_v6756) {
      load();
    }
  });

  load();
})();
