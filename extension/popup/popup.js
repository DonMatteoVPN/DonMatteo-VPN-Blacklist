(function initExtPopupV653() {
  'use strict';
  const PORTAL_URL = 'https://donmatteovpn.github.io/DonMatteo-VPN-Blacklist';
  let db = { cases: [], externalMap: {}, bedolagaMap: {}, stats: {} };
  let alerts = [];
  let verifiedUser = null;
  let tgSessionAuth = null;
  let pendingFlow = null;
  let prefs = { autoInstall: true, desktopEnabled: true, pageRadar: true, disabledHosts: [], events: {} };
  let nativeReady = false;
  let alertFilter = 'all'; // 'all' | 'unread' | 'read'
  const $ = (id) => document.getElementById(id);

  function openTab(url) {
    if (!url) return;
    if (chrome?.tabs?.create) chrome.tabs.create({ url });
    else window.open(url, '_blank', 'noopener,noreferrer');
  }

  function switchTab(tab) {
    $('tabSearchBtn').classList.toggle('active', tab === 'search');
    $('tabAlertsBtn').classList.toggle('active', tab === 'alerts');
    $('tabSettingsBtn').classList.toggle('active', tab === 'settings');
    $('panelSearch').classList.toggle('dm-hidden', tab !== 'search');
    $('panelAlerts').classList.toggle('dm-hidden', tab !== 'alerts');
    $('panelSettings').classList.toggle('dm-hidden', tab !== 'settings');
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

  function makeTelegramIconSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'dm-ico dm-ico-xs');
    const l = document.createElementNS(ns, 'line');
    l.setAttribute('x1', '22'); l.setAttribute('y1', '2'); l.setAttribute('x2', '11'); l.setAttribute('y2', '13');
    const p = document.createElementNS(ns, 'polygon');
    p.setAttribute('points', '22 2 15 22 11 13 2 9 22 2');
    svg.appendChild(l);
    svg.appendChild(p);
    return svg;
  }

  function renderUpdaterStatus(isReady, curPrefs) {
    nativeReady = Boolean(isReady);
    const dotCls = nativeReady ? 'dm-dot dm-dot-on' : 'dm-dot dm-dot-off';
    $('updaterStatusDot').className = dotCls;
    $('updaterSummaryDot').className = dotCls;
    $('footUpdaterDot').className = dotCls;
    $('updaterSummaryPill').textContent = nativeReady ? 'Активно' : 'Ручное';
    $('updaterStatusText').textContent = nativeReady
      ? '1-клик автообновление активно'
      : 'Запустите 1 раз install-autoupdate.bat (ПК) или .command (Mac)';
    $('autoInstallToggleWrap').classList.toggle('dm-hidden', !nativeReady);
    if (nativeReady) $('autoInstallCheckbox').checked = curPrefs?.autoInstall !== false;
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
          if (!chrome.runtime.lastError && Array.isArray(res?.alerts)) { alerts = res.alerts; renderAlertsInbox(); }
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
          if (!chrome.runtime.lastError && Array.isArray(res?.alerts)) { alerts = res.alerts; renderAlertsInbox(); }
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
        if (!chrome.runtime.lastError && Array.isArray(res?.alerts)) { alerts = res.alerts; renderAlertsInbox(); }
      });
    });
    btns.appendChild(delBtn);

    card.appendChild(main);
    card.appendChild(btns);
    return card;
  }

  function renderAlertsInbox() {
    const unread = alerts.filter((a) => !a.read);
    const read = alerts.filter((a) => a.read);

    const pill = $('unreadBadge');
    pill.textContent = unread.length > 99 ? '99+' : String(unread.length);
    pill.classList.toggle('dm-hidden', unread.length === 0);
    $('headUnreadDot').classList.toggle('dm-hidden', unread.length === 0);

    $('cntAlertsAll').textContent = String(alerts.length);
    $('cntAlertsUnread').textContent = String(unread.length);
    $('cntAlertsRead').textContent = String(read.length);
    $('fltAllBtn').classList.toggle('active', alertFilter === 'all');
    $('fltUnreadBtn').classList.toggle('active', alertFilter === 'unread');
    $('fltReadBtn').classList.toggle('active', alertFilter === 'read');
    $('markReadBtn').disabled = unread.length === 0;
    $('clearReadBtn').disabled = read.length === 0;

    const listEl = $('alertsFeedList');
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);

    if (alertFilter === 'unread') {
      if (!unread.length) {
        const emp = document.createElement('div'); emp.className = 'dm-alerts-empty';
        emp.textContent = 'Непрочитанных уведомлений нет.';
        listEl.appendChild(emp); return;
      }
      unread.forEach((a) => listEl.appendChild(buildAlertCard(a)));
      return;
    }

    if (alertFilter === 'read') {
      if (!read.length) {
        const emp = document.createElement('div'); emp.className = 'dm-alerts-empty';
        emp.textContent = 'Прочитанных уведомлений нет.';
        listEl.appendChild(emp); return;
      }
      read.forEach((a) => listEl.appendChild(buildAlertCard(a)));
      return;
    }

    if (!alerts.length) {
      const emp = document.createElement('div'); emp.className = 'dm-alerts-empty';
      emp.textContent = 'Входящих уведомлений пока нет — проверка каждые 2 мин.';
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

  function renderNotificationControls() {
    const tgUser = tgSessionAuth?.user || null;
    const activeAccount = verifiedUser || tgUser || null;
    const roleObj = db?.roleObj || null;
    const mandatory = Array.isArray(db?.mandatoryEvents) ? db.mandatoryEvents : [];

    $('extAuthLoggedOut').classList.toggle('dm-hidden', Boolean(activeAccount));
    const hasTgAuth = Boolean(db?.telegramAuthUrl);
    $('authNeededBanner')?.classList.toggle('dm-hidden', Boolean(activeAccount));
    $('bannerTgLoginBtn')?.classList.toggle('dm-hidden', !hasTgAuth);
    $('extTgLoginBtn')?.classList.toggle('dm-hidden', !hasTgAuth);
    if ($('authNeededBannerText')) {
      $('authNeededBannerText').innerHTML = hasTgAuth
        ? '<strong>Вход не выполнен</strong> · выберите способ'
        : '<strong>Вход не выполнен</strong> · войдите в GitHub';
    }
    $('settingsAuthDot')?.classList.toggle('dm-hidden', Boolean(activeAccount));
    $('extTgBotSetupBanner')?.classList.toggle('dm-hidden', !activeAccount || Boolean(db?.telegramConfigured) || Boolean(tgUser?.id));
    $('extAuthLoggedIn').classList.toggle('dm-hidden', !activeAccount);
    if (!activeAccount && pendingFlow && pendingFlow.userCode) {
      $('extDeviceCodeVal').textContent = pendingFlow.userCode;
      $('extDeviceCodeBox').classList.remove('dm-hidden');
    } else {
      $('extDeviceCodeBox').classList.add('dm-hidden');
    }

    if (activeAccount) {
      const linkedGh = tgUser?.linkedGithub || (verifiedUser && !verifiedUser.viaTelegram ? verifiedUser.login : null);
      const linkedTgId = db?.linkedTelegram?.telegramId || (tgUser?.id ? String(tgUser.id) : '');

      if (verifiedUser && !verifiedUser.viaTelegram) {
        $('extAuthAvatar').src = verifiedUser.avatar_url || `https://github.com/${encodeURIComponent(verifiedUser.login)}.png?size=64`;
        $('extAuthLogin').textContent = `@${verifiedUser.login} ✓`;
        const tgPart = linkedTgId ? ` · TG ${linkedTgId}` : '';
        $('extRoleLine').textContent = roleObj
          ? `${roleObj.name}${mandatory.length ? ` · Обяз: ${mandatory.length}` : ''}${tgPart}`
          : `GitHub · Подтверждённый участник${tgPart}`;
      } else if (tgUser) {
        const tgLabel = tgUser.username ? `@${tgUser.username}` : (tgUser.displayName || `TG ${tgUser.id}`);
        $('extAuthAvatar').src = tgUser.avatar_url || tgUser.photoUrl || '../assets/icons/dm-blacklist-128.png';
        $('extAuthLogin').textContent = `${tgLabel} (TG) ✓`;
        const ghPart = linkedGh ? ` · GitHub @${linkedGh}` : ' · GitHub не привязан';
        $('extRoleLine').textContent = roleObj
          ? `${roleObj.name}${ghPart}`
          : `Telegram вход${ghPart}`;
      }

      const hasLink = Boolean(linkedGh && linkedTgId);
      if ($('extLinkStatusRow')) {
        if (hasLink) {
          $('extLinkStatusRow').innerHTML = `
            <div class="dm-link-active-head">
              <span class="dm-link-active-badge"><span class="dm-dot dm-dot-on"></span>Связка активна</span>
              <span class="dm-link-perm-note" title="Сохранено в GitHub (data/links.json) — не сбрасывается при выходе">Постоянная</span>
            </div>
            <div class="dm-link-pair">
              <span class="dm-link-pill dm-link-pill-gh" title="GitHub @${linkedGh.replace(/"/g, '&quot;')}">GH @${linkedGh.replace(/</g, '&lt;')}</span>
              <span class="dm-link-arrow">↔</span>
              <span class="dm-link-pill dm-link-pill-tg" title="Telegram ID ${linkedTgId}">TG ${linkedTgId}</span>
            </div>
          `;
        } else {
          $('extLinkStatusRow').textContent = tgUser
            ? 'Вход через Telegram · можно объединить с GitHub'
            : 'Вход через GitHub · можно объединить с Telegram';
        }
      }
      const canLinkGhFromTg = Boolean(tgUser && !linkedGh);
      $('extLinkTgBtn')?.classList.toggle('dm-hidden', !(verifiedUser && !verifiedUser.viaTelegram && !linkedTgId));
      $('extLinkGhToggleBtn')?.classList.toggle('dm-hidden', !canLinkGhFromTg);
      $('extLinkGhPatToggleBtn')?.classList.toggle('dm-hidden', !(canLinkGhFromTg && Boolean(db?.githubClientId)));
      if ($('extLinkGhToggleBtn')) {
        $('extLinkGhToggleBtn').textContent = db?.githubClientId ? 'Связать с GitHub (код)' : 'Связать с GitHub';
      }
      if (canLinkGhFromTg && pendingFlow && pendingFlow.userCode) {
        $('extLinkDeviceCodeVal').textContent = pendingFlow.userCode;
        $('extLinkDeviceBox')?.classList.remove('dm-hidden');
      } else {
        $('extLinkDeviceBox')?.classList.add('dm-hidden');
      }
      if (!canLinkGhFromTg) $('extLinkGhForm')?.classList.add('dm-hidden');
      $('extUnlinkBtn')?.classList.toggle('dm-hidden', !hasLink);
    }

    const pushOn = mandatory.length > 0 ? true : (prefs.desktopEnabled !== false);
    $('extDesktopEnabled').checked = pushOn;
    $('extDesktopEnabled').disabled = mandatory.length > 0;
    if ($('extPageRadar')) $('extPageRadar').checked = prefs.pageRadar !== false;
    renderMutedHostsUi();

    const canSeeExtIncoming = Boolean(db?.canApproveRoleRequests || db?.canApproveSourceRequests);
    $('extEvIncomingWrap')?.classList.toggle('dm-hidden', !canSeeExtIncoming);

    const evList = [
      ['newReport', 'extEvReport'],
      ['newProof', 'extEvProof'],
      ['newAppeal', 'extEvAppeal'],
      ['banDecided', 'extEvBan'],
      ['unbanDecided', 'extEvUnban'],
      ...(canSeeExtIncoming ? [['incomingRequest', 'extEvIncoming']] : []),
    ];
    let enabledCount = 0;
    for (const [evKey, cbId] of evList) {
      const cb = $(cbId);
      const isMand = mandatory.includes(evKey);
      cb.checked = isMand ? true : (prefs.events?.[evKey] !== false && (evKey !== 'unbanDecided' || Boolean(prefs.events?.unbanDecided)));
      cb.disabled = isMand;
      if (cb.checked) enabledCount += 1;
      const lock = document.querySelector(`[data-lock="${evKey}"]`);
      if (lock) lock.classList.toggle('dm-hidden', !isMand);
    }
    $('notifSummaryPill').textContent = pushOn ? `Вкл · ${enabledCount}/${evList.length}` : 'Выкл';

    renderAlertsInbox();
  }

  function renderDb(nextDb, nextAlerts, nextPrefs, isReady, nextVerified, nextTgAuth) {
    if (nextPrefs) prefs = nextPrefs;
    if (Array.isArray(nextAlerts)) alerts = nextAlerts;
    if (nextVerified !== undefined) verifiedUser = nextVerified;
    if (nextTgAuth !== undefined) tgSessionAuth = nextTgAuth;
    if (typeof isReady === 'boolean') renderUpdaterStatus(isReady, prefs);
    if (nextDb) {
      db = nextDb;
      let banLockEl = document.getElementById('extPlatformBanLock');
      if (db.platformBanned) {
        if (!banLockEl) {
          banLockEl = document.createElement('div');
          banLockEl.id = 'extPlatformBanLock';
          banLockEl.style.cssText = 'margin:12px;padding:16px;border-radius:12px;background:rgba(239,68,68,0.14);border:1px solid rgba(239,68,68,0.45);color:#fecaca;text-align:center;font-size:12.5px;line-height:1.45;';
          const shell = document.querySelector('.dm-shell');
          if (shell) shell.appendChild(banLockEl);
        }
        banLockEl.textContent = `⛔ Ваш аккаунт заблокирован на платформе (${db.banReason || 'доступ ограничен'}). Работа расширения приостановлена.`;
        banLockEl.classList.remove('dm-hidden');
        document.getElementById('panelSearch')?.classList.add('dm-hidden');
        document.getElementById('panelAlerts')?.classList.add('dm-hidden');
        document.getElementById('panelSettings')?.classList.add('dm-hidden');
        document.querySelector('.dm-tabs')?.classList.add('dm-hidden');
        if (db.localVersion) $('verPill').textContent = `v${db.localVersion}`;
        return;
      } else if (banLockEl && !banLockEl.classList.contains('dm-hidden')) {
        banLockEl.classList.add('dm-hidden');
        document.querySelector('.dm-tabs')?.classList.remove('dm-hidden');
        document.getElementById('panelSearch')?.classList.remove('dm-hidden');
      }
      if (nextVerified === undefined && db.verifiedUser) verifiedUser = db.verifiedUser;
      if (nextTgAuth === undefined && db.tgAuth !== undefined) tgSessionAuth = db.tgAuth || null;
      if (typeof db.nativeUpdaterReady === 'boolean') renderUpdaterStatus(db.nativeUpdaterReady, prefs);
      const totalActiveBanned = db.stats?.totalActiveBanned ?? ((db.stats?.banned ?? 0) + (db.externalCount ?? 0));
      const totalUnbanned = db.stats?.totalUnbanned ?? (db.stats?.unbanned ?? 0);
      const extActive = db.stats?.activeExternalCount ?? db.externalCount ?? db.bedolagaCount ?? 0;
      $('stBanned').textContent = totalActiveBanned;
      if ($('stUnbanned')) $('stUnbanned').textContent = totalUnbanned;
      $('stPending').textContent = db.stats?.pending ?? 0;
      $('stBedolaga').textContent = extActive;
      $('chipTotalBanned')?.setAttribute('title', `Реально в бане: ${totalActiveBanned} (форум: ${db.stats?.banned ?? 0} · внешние: ${extActive})`);
      $('chipExtActive')?.setAttribute('title', `Активных во внешних базах: ${extActive}${db.rawExternalCount ? ` из ${db.rawExternalCount}` : ''}`);
      if (db.localVersion) $('verPill').textContent = `v${db.localVersion}`;
      const banner = $('updateBanner');
      if (db.hasUpdate) {
        banner.classList.remove('dm-hidden');
        $('newVerText').textContent = `v${db.latestVersion}`;
        $('updChangelog').textContent = (db.updateChangelog || []).slice(0, 2).join(' · ') || 'Новые функции и улучшения.';
      } else { banner.classList.add('dm-hidden'); }
      if (db.syncedAt) {
        const dt = new Date(db.syncedAt);
        const hh = String(dt.getHours()).padStart(2, '0');
        const mm = String(dt.getMinutes()).padStart(2, '0');
        $('syncLine').textContent = db.hasUpdate
          ? `Доступна v${db.latestVersion} (${hh}:${mm})`
          : `База ${hh}:${mm}`;
      }
    }
    renderNotificationControls();
  }

  function renderMutedHostsUi() {
    const wrap = $('extMutedHostsWrap');
    const listEl = $('extMutedHostsList');
    if (!wrap || !listEl) return;
    const hosts = Array.isArray(prefs.disabledHosts) ? prefs.disabledHosts.filter(Boolean) : [];
    wrap.classList.toggle('dm-hidden', hosts.length === 0);
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
    hosts.forEach((host) => {
      const chip = document.createElement('span');
      chip.className = 'dm-muted-chip';
      const lbl = document.createElement('span');
      lbl.textContent = host;
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'dm-muted-rm';
      rm.textContent = '✕';
      rm.title = `Включить подсветку на ${host}`;
      rm.addEventListener('click', () => {
        const nextHosts = hosts.filter((h) => h !== host);
        chrome.runtime.sendMessage({ type: 'BL_SET_PREFS', prefs: { disabledHosts: nextHosts } }, (res) => {
          if (!chrome.runtime.lastError && res?.ok && res.prefs) {
            prefs = res.prefs;
            renderMutedHostsUi();
          }
        });
      });
      chip.appendChild(lbl);
      chip.appendChild(rm);
      listEl.appendChild(chip);
    });
  }

  $('extUnmuteAllHostsBtn')?.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'BL_SET_PREFS', prefs: { disabledHosts: [] } }, (res) => {
      if (!chrome.runtime.lastError && res?.ok && res.prefs) {
        prefs = res.prefs;
        renderMutedHostsUi();
      }
    });
  });

  function saveNotifToggles() {
    const nextPrefs = {
      desktopEnabled: $('extDesktopEnabled').checked,
      pageRadar: $('extPageRadar') ? $('extPageRadar').checked : true,
      disabledHosts: Array.isArray(prefs.disabledHosts) ? prefs.disabledHosts : [],
      events: {
        newReport: $('extEvReport').checked, newProof: $('extEvProof').checked,
        newAppeal: $('extEvAppeal').checked, banDecided: $('extEvBan').checked,
        unbanDecided: $('extEvUnban').checked,
        incomingRequest: $('extEvIncoming') ? $('extEvIncoming').checked : true,
      },
    };
    chrome.runtime.sendMessage({ type: 'BL_SET_PREFS', prefs: nextPrefs }, (res) => {
      if (!chrome.runtime.lastError && res?.ok) renderDb(res.db || db, alerts, res.prefs, nativeReady, verifiedUser);
    });
  }

  const BRIDGE_FAIL_GUIDE =
    'Автообновление не выполнено. Запустите 1 раз install-autoupdate.bat (Windows) или install-autoupdate.command (Mac) внутри папки расширения.';

  function triggerSelfUpdate() {
    const btn = $('installUpdBtn');
    const msg = $('updStatusMsg');
    msg.classList.remove('dm-hidden', 'ok');
    msg.style.whiteSpace = 'pre-line';

    btn.disabled = true;
    btn.textContent = 'Установка...';
    msg.textContent = 'Подключение к локальному мосту и загрузка обновления...';

    chrome.runtime.sendMessage({ type: 'BL_RUN_SELF_UPDATE', url: db.updateDownloadUrl || 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip' }, (res) => {
      if (chrome.runtime.lastError || !res || !res.ok) {
        btn.disabled = false;
        btn.textContent = 'Обновить сейчас';
        const reason = res?.error || chrome.runtime.lastError?.message || 'Мост не отвечает';
        msg.textContent = `${BRIDGE_FAIL_GUIDE}\nПричина: ${reason}`;
        return;
      }
      renderUpdaterStatus(true, prefs);
      msg.classList.add('ok');
      msg.textContent = `Установлена v${res.version || db.latestVersion}! Перезапуск...`;
      btn.textContent = 'Готово';
    });
  }

  function checkQuery() {
    if (db?.platformBanned) return;
    const raw = $('checkInput').value.trim().replace(/^@/, '');
    const box = $('resultBox');
    if (!raw) { box.classList.add('dm-hidden'); return; }
    const lower = raw.toLowerCase();
    const found = (db.cases || []).find((c) => String(c.telegramId) === raw || (c.telegramIds || []).some((id) => String(id) === raw) || (c.usernames || []).some((u) => u.toLowerCase() === lower) || (c.emails || []).some((em) => em.toLowerCase() === lower));
    const extEntry = db.externalMap?.[raw] || (db.bedolagaMap?.[raw] ? { reason: db.bedolagaMap[raw], sources: [{ name: 'Внешняя база' }] } : null);

    box.classList.remove('dm-hidden');
    while (box.firstChild) box.removeChild(box.firstChild);
    const title = document.createElement('div'); title.style.fontWeight = '700';
    const desc = document.createElement('div'); desc.style.color = '#aeb4c6'; desc.style.marginTop = '3px';
    const actionsRow = document.createElement('div'); actionsRow.className = 'dm-result-actions';
    const link = document.createElement('a'); link.href = '#'; link.className = 'dm-result-link';

    const buildTgUrl = (tgId, usernames = []) => {
      const id = String(tgId || '').replace(/\D/g, '');
      const u = (Array.isArray(usernames) ? usernames : [])
        .map((x) => String(x || '').replace(/^@+/, '').trim())
        .find((x) => /^[A-Za-z0-9_]{3,64}$/.test(x));
      if (/^\d{5,15}$/.test(id)) {
        return {
          url: `tg://openmessage?user_id=${id}`,
          isDeepLink: true,
          title: `Открыть в Telegram по ID ${id}`,
        };
      }
      if (u) {
        return {
          url: `https://t.me/${encodeURIComponent(u)}`,
          isDeepLink: false,
          title: `Открыть @${u} в Telegram`,
        };
      }
      return null;
    };

    let tgTarget = null;
    if (found) {
      const repCnt = found.reporterCount || (found.reporters || []).length || 1;
      title.textContent = `Статус: ${found.status}${found.status === 'UNBANNED' && found.hadPastBan ? ' (ранее в ЧС)' : ''} · ID ${found.telegramId}${repCnt > 1 ? ` · Жалоб: ${repCnt}` : ''}`;
      const cleanUsers = (found.usernames || []).map((u) => String(u || '').replace(/^@+/, '').trim()).filter(Boolean);
      if (cleanUsers.length) {
        desc.appendChild(document.createTextNode('Username: '));
        cleanUsers.forEach((u, idx) => {
          if (idx > 0) desc.appendChild(document.createTextNode(', '));
          const ua = document.createElement('a');
          ua.href = `https://t.me/${encodeURIComponent(u)}`;
          ua.textContent = `@${u}`;
          ua.style.marginTop = '0';
          ua.addEventListener('click', (e) => { e.preventDefault(); openTab(ua.href); });
          desc.appendChild(ua);
        });
        const rest = [(found.emails || []).length ? `Email: ${found.emails.join(', ')}` : '', found.summary || ''].filter(Boolean).join(' · ');
        if (rest) desc.appendChild(document.createTextNode(` · ${rest}`));
      } else {
        desc.textContent = [(found.emails || []).length ? `Email: ${found.emails.join(', ')}` : '', found.summary || 'Найдена карточка на форуме DonMatteo.'].filter(Boolean).join(' · ');
      }
      link.textContent = 'Открыть карточку ↗';
      link.addEventListener('click', (e) => { e.preventDefault(); openTab(`${PORTAL_URL}/#/case/${found.telegramId}`); });
      tgTarget = buildTgUrl(found.telegramId, found.usernames);
    } else if (extEntry) {
      const srcLabel = (extEntry.sources || []).map((s) => s.name).join(' + ') || 'Внешняя база';
      title.textContent = `Внешний ЧС: ${srcLabel} (ID ${raw})`;
      desc.textContent = `Причина: ${extEntry.reason}`;
      link.textContent = 'Открыть карточку ↗';
      link.addEventListener('click', (e) => { e.preventDefault(); openTab(`${PORTAL_URL}/#/bedolaga/${encodeURIComponent(raw)}`); });
      tgTarget = buildTgUrl(raw, []);
    } else {
      title.textContent = `Не найден в ЧС (${raw})`;
      desc.textContent = 'Совпадений в DonMatteo и подключённых внешних базах нет.';
      link.textContent = '+ Подать жалобу ↗';
      link.addEventListener('click', (e) => {
        e.preventDefault();
        openTab(`${PORTAL_URL}/#/create?${/^\d{5,15}$/.test(raw) ? `id=${raw}` : `user=${encodeURIComponent(raw)}`}`);
      });
      if (/^\d{5,15}$/.test(raw)) tgTarget = buildTgUrl(raw, []);
      else if (/^[A-Za-z0-9_]{3,64}$/.test(raw) && !raw.includes('@')) tgTarget = buildTgUrl('', [raw]);
    }

    actionsRow.appendChild(link);
    if (tgTarget) {
      const tgLink = document.createElement('a');
      tgLink.href = tgTarget.url;
      tgLink.className = 'dm-result-tg';
      tgLink.title = tgTarget.title;
      tgLink.setAttribute('aria-label', tgTarget.title);
      tgLink.appendChild(makeTelegramIconSvg());
      if (tgTarget.isDeepLink) {
        // Trigger tg:// protocol directly from user gesture (chrome.tabs.create drops custom protocols!)
        tgLink.addEventListener('click', (e) => {
          e.preventDefault();
          try {
            window.location.href = tgTarget.url;
          } catch (_) {
            openTab(tgTarget.url);
          }
        });
      } else {
        tgLink.addEventListener('click', (e) => {
          e.preventDefault();
          openTab(tgTarget.url);
        });
      }
      actionsRow.appendChild(tgLink);
    }
    box.appendChild(title); box.appendChild(desc); box.appendChild(actionsRow);
  }

  $('tabSearchBtn').addEventListener('click', () => switchTab('search'));
  $('tabAlertsBtn').addEventListener('click', () => switchTab('alerts'));
  $('tabSettingsBtn').addEventListener('click', () => switchTab('settings'));
  function startTelegramLogin(btnEl) {
    const err = $('extAuthErr');
    const directBase = String(db?.telegramAuthUrl || '').trim().replace(/\/+$/, '');
    if (directBase) {
      openTab(`${directBase}/auth/telegram/start`);
      return;
    }
    const lbl = btnEl?.querySelector('span');
    const prevTxt = lbl ? lbl.textContent : '';
    if (btnEl) btnEl.disabled = true;
    if (lbl) lbl.textContent = 'Открытие...';
    chrome.runtime.sendMessage({ type: 'BL_TG_LOGIN_START', authUrl: '' }, (res) => {
      if (btnEl) btnEl.disabled = false;
      if (lbl && prevTxt) lbl.textContent = prevTxt;
      if (!res?.ok) {
        switchTab('settings');
        if (err) {
          err.textContent = res?.error || 'Не удалось запустить вход через Telegram';
          err.classList.remove('dm-hidden');
        }
      }
    });
  }

  $('bannerTgLoginBtn')?.addEventListener('click', () => startTelegramLogin($('bannerTgLoginBtn')));
  $('goLoginTabBtn')?.addEventListener('click', () => {
    switchTab('settings');
    $('extOauthLoginBtn')?.click();
  });

  const openStandaloneAlerts = () => chrome.runtime.sendMessage({ type: 'BL_OPEN_ALERTS_WINDOW' });
  $('openAlertsWinBtn').addEventListener('click', openStandaloneAlerts);
  $('openAlertsWinHeadBtn').addEventListener('click', openStandaloneAlerts);

  $('fltAllBtn').addEventListener('click', () => { alertFilter = 'all'; renderAlertsInbox(); });
  $('fltUnreadBtn').addEventListener('click', () => { alertFilter = 'unread'; renderAlertsInbox(); });
  $('fltReadBtn').addEventListener('click', () => { alertFilter = 'read'; renderAlertsInbox(); });

  $('markReadBtn').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'BL_MARK_ALERTS_READ' }, (res) => {
      if (!chrome.runtime.lastError && Array.isArray(res?.alerts)) { alerts = res.alerts; renderAlertsInbox(); }
    });
  });
  $('clearReadBtn').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'BL_CLEAR_READ_ALERTS' }, (res) => {
      if (!chrome.runtime.lastError && Array.isArray(res?.alerts)) { alerts = res.alerts; renderAlertsInbox(); }
    });
  });

  $('installUpdBtn').addEventListener('click', triggerSelfUpdate);
  $('manualDownloadBtn').addEventListener('click', () => openTab(db.updateDownloadUrl || 'https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip'));
  $('autoInstallCheckbox').addEventListener('change', (e) => chrome.runtime.sendMessage({ type: 'BL_SET_PREFS', prefs: { autoInstall: e.target.checked } }));

  $('extOauthLoginBtn').addEventListener('click', () => {
    const cid = String(db?.githubClientId || '').trim();
    const worker = String(db?.oauthWorkerUrl || '').trim().replace(/\/$/, '');
    const err = $('extAuthErr');

    if (cid) {
      $('extOauthLoginBtn').disabled = true;
      const ghLbl = $('extOauthLoginBtn').querySelector('span'); if (ghLbl) ghLbl.textContent = 'Получение кода GitHub...';
      err.classList.add('dm-hidden');
      chrome.runtime.sendMessage({ type: 'BL_DEVICE_FLOW_START', clientId: cid }, (res) => {
        $('extOauthLoginBtn').disabled = false;
        const ghLbl2 = $('extOauthLoginBtn').querySelector('span'); if (ghLbl2) ghLbl2.textContent = 'Войти через GitHub';
        if (chrome.runtime.lastError || !res || !res.ok) {
          if (worker) { openTab(`${worker}/login`); return; }
          $('extPatBox').classList.remove('dm-hidden');
          err.textContent = res?.error || 'Не удалось получить код Device Flow';
          err.classList.remove('dm-hidden');
          return;
        }
        pendingFlow = res;
        $('extDeviceCodeVal').textContent = res.userCode;
        $('extDeviceStatus').textContent = 'Код готов! Нажмите кнопку ниже и подтвердите вход.';
        $('extDeviceCodeBox').classList.remove('dm-hidden');
        navigator.clipboard?.writeText(res.userCode).catch(() => {});
      });
      return;
    }

    if (worker) { openTab(`${worker}/login`); return; }
    $('extPatBox').classList.remove('dm-hidden');
    openTab('https://github.com/settings/tokens/new?scopes=public_repo&description=DonMatteo%20VPN%20Blacklist');
  });

  $('extDeviceOpenBtn').addEventListener('click', async () => {
    if (!pendingFlow || !pendingFlow.userCode) return;
    try { await navigator.clipboard.writeText(pendingFlow.userCode); } catch (_) {}
    openTab(pendingFlow.verificationUri || 'https://github.com/login/device');
  });

  $('extDeviceCancelBtn').addEventListener('click', () => {
    pendingFlow = null;
    $('extDeviceCodeBox').classList.add('dm-hidden');
    chrome.runtime.sendMessage({ type: 'BL_DEVICE_FLOW_CANCEL' });
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.dm_vpn_blacklist_verified_auth_v53) {
      pendingFlow = null;
      verifiedUser = changes.dm_vpn_blacklist_verified_auth_v53.newValue?.user || null;
      renderNotificationControls();
    }
    if (changes.dm_vpn_blacklist_tg_auth_v6725) {
      tgSessionAuth = changes.dm_vpn_blacklist_tg_auth_v6725.newValue || null;
      renderNotificationControls();
    }
    if (changes.dm_vpn_blacklist_device_flow_v55) {
      pendingFlow = changes.dm_vpn_blacklist_device_flow_v55.newValue || null;
      renderNotificationControls();
    }
    if (changes.dm_vpn_blacklist_alerts_v50) {
      alerts = Array.isArray(changes.dm_vpn_blacklist_alerts_v50.newValue) ? changes.dm_vpn_blacklist_alerts_v50.newValue : [];
      renderAlertsInbox();
    }
    if (changes.dm_vpn_blacklist_prefs_v50?.newValue) {
      prefs = changes.dm_vpn_blacklist_prefs_v50.newValue;
      renderMutedHostsUi();
    }
  });

  $('extPatToggleBtn').addEventListener('click', () => $('extPatBox').classList.toggle('dm-hidden'));
  $('extPatVerifyBtn').addEventListener('click', () => {
    const tok = $('extPatInput').value.trim();
    const err = $('extAuthErr');
    if (!tok) { err.textContent = 'Вставьте GitHub токен (ghp_...)'; err.classList.remove('dm-hidden'); return; }
    err.classList.add('dm-hidden');
    $('extPatVerifyBtn').disabled = true;
    $('extPatVerifyBtn').textContent = '...';
    chrome.runtime.sendMessage({ type: 'BL_VERIFY_TOKEN', token: tok }, (res) => {
      $('extPatVerifyBtn').disabled = false;
      $('extPatVerifyBtn').textContent = 'Войти';
      if (chrome.runtime.lastError || !res || !res.ok) {
        err.textContent = res?.error || 'Не удалось проверить токен';
        err.classList.remove('dm-hidden');
        return;
      }
      $('extPatInput').value = '';
      $('extPatBox').classList.add('dm-hidden');
      renderDb(res.db || db, alerts, prefs, nativeReady, res.user);
    });
  });

  $('extTgLoginBtn')?.addEventListener('click', () => startTelegramLogin($('extTgLoginBtn')));

  $('extLinkTgBtn')?.addEventListener('click', () => {
    const lMsg = $('extLinkMsg');
    chrome.runtime.sendMessage({ type: 'BL_LINK_TG_FROM_GITHUB', authUrl: db?.telegramAuthUrl || '' }, (res) => {
      if (!lMsg) return;
      lMsg.textContent = res?.ok ? 'Подтвердите вход в открывшейся вкладке Telegram...' : (res?.error || 'Не удалось открыть привязку Telegram');
      lMsg.classList.remove('dm-hidden');
    });
  });

  $('extLinkGhToggleBtn')?.addEventListener('click', () => {
    const cid = String(db?.githubClientId || '').trim();
    const lMsg = $('extLinkMsg');
    if (cid) {
      const btn = $('extLinkGhToggleBtn');
      btn.disabled = true;
      btn.textContent = 'Получение кода...';
      if (lMsg) lMsg.classList.add('dm-hidden');
      chrome.runtime.sendMessage({ type: 'BL_DEVICE_FLOW_START', clientId: cid, mode: 'link' }, (res) => {
        btn.disabled = false;
        btn.textContent = 'Связать с GitHub (код)';
        if (chrome.runtime.lastError || !res || !res.ok) {
          $('extLinkGhForm')?.classList.remove('dm-hidden');
          if (lMsg) {
            lMsg.textContent = res?.error || 'Не удалось получить код — можно привязать по токену ниже';
            lMsg.classList.remove('dm-hidden');
          }
          return;
        }
        pendingFlow = res;
        $('extLinkDeviceCodeVal').textContent = res.userCode;
        $('extLinkDeviceStatus').textContent = 'Код скопирован! Подтвердите на GitHub — связка сохранится автоматически.';
        $('extLinkDeviceBox')?.classList.remove('dm-hidden');
        $('extLinkGhForm')?.classList.add('dm-hidden');
        navigator.clipboard?.writeText(res.userCode).catch(() => {});
      });
      return;
    }
    $('extLinkGhForm')?.classList.toggle('dm-hidden');
    $('extLinkGhPatInput')?.focus();
  });

  $('extLinkGhPatToggleBtn')?.addEventListener('click', () => {
    $('extLinkGhForm')?.classList.toggle('dm-hidden');
    $('extLinkGhPatInput')?.focus();
  });

  $('extLinkDeviceOpenBtn')?.addEventListener('click', async () => {
    if (!pendingFlow || !pendingFlow.userCode) return;
    try { await navigator.clipboard.writeText(pendingFlow.userCode); } catch (_) {}
    openTab(pendingFlow.verificationUri || 'https://github.com/login/device');
  });

  $('extLinkDeviceCancelBtn')?.addEventListener('click', () => {
    pendingFlow = null;
    $('extLinkDeviceBox')?.classList.add('dm-hidden');
    chrome.runtime.sendMessage({ type: 'BL_DEVICE_FLOW_CANCEL' });
  });

  $('extLinkGhSubmitBtn')?.addEventListener('click', () => {
    const pat = ($('extLinkGhPatInput')?.value || '').trim();
    const lMsg = $('extLinkMsg');
    const subBtn = $('extLinkGhSubmitBtn');
    if (!pat) {
      if (lMsg) { lMsg.textContent = 'Введите GitHub Token (PAT)'; lMsg.classList.remove('dm-hidden'); }
      return;
    }
    subBtn.disabled = true;
    subBtn.textContent = '...';
    if (lMsg) lMsg.classList.add('dm-hidden');
    chrome.runtime.sendMessage({ type: 'BL_LINK_GITHUB_FROM_TG', githubToken: pat, authUrl: db?.telegramAuthUrl || '' }, (res) => {
      subBtn.disabled = false;
      subBtn.textContent = 'Связать';
      if (!res?.ok) {
        if (lMsg) { lMsg.textContent = res?.error || 'Ошибка связки с GitHub'; lMsg.classList.remove('dm-hidden'); }
        return;
      }
      if (res.tgAuth) tgSessionAuth = res.tgAuth;
      if (res.db) db = res.db;
      $('extLinkGhPatInput').value = '';
      $('extLinkGhForm')?.classList.add('dm-hidden');
      renderNotificationControls();
    });
  });

  $('extUnlinkBtn')?.addEventListener('click', () => {
    const lMsg = $('extLinkMsg');
    chrome.runtime.sendMessage({ type: 'BL_UNLINK_ACCOUNT', authUrl: db?.telegramAuthUrl || '' }, (res) => {
      if (!res?.ok) {
        if (lMsg) { lMsg.textContent = res?.error || 'Ошибка отвязки'; lMsg.classList.remove('dm-hidden'); }
        return;
      }
      if (tgSessionAuth?.user) tgSessionAuth = { ...tgSessionAuth, user: { ...tgSessionAuth.user, linkedGithub: null } };
      if (res.db) db = res.db;
      renderNotificationControls();
    });
  });

  $('extLogoutBtn').addEventListener('click', () => {
    const finishLogout = (res) => {
      verifiedUser = null;
      tgSessionAuth = null;
      if (!chrome.runtime.lastError && res?.ok) renderDb(res.db || db, alerts, prefs, nativeReady, null, null);
    };
    if (tgSessionAuth && !verifiedUser) {
      chrome.runtime.sendMessage({ type: 'BL_TG_LOGOUT' }, finishLogout);
    } else {
      chrome.runtime.sendMessage({ type: 'BL_LOGOUT_GITHUB' }, finishLogout);
    }
  });

  for (const id of ['extDesktopEnabled', 'extPageRadar', 'extEvReport', 'extEvProof', 'extEvAppeal', 'extEvBan', 'extEvUnban', 'extEvIncoming']) {
    $(id).addEventListener('change', saveNotifToggles);
  }
  $('testDesktopBtn').addEventListener('click', () => chrome.runtime.sendMessage({ type: 'BL_TEST_DESKTOP_NOTIF' }));
  $('extStartTgBotBtn')?.addEventListener('click', () => {
    const botUrl = String(db?.notificationBotUrl || '').trim();
    openTab(/^https?:\/\//i.test(botUrl) ? botUrl : `${PORTAL_URL}/#/feed`);
  });
  $('extOpenPortalNotifBtn')?.addEventListener('click', () => openTab(`${PORTAL_URL}/#/feed`));
  document.querySelectorAll('[data-url]').forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); openTab(el.getAttribute('data-url')); }));
  $('checkBtn').addEventListener('click', checkQuery);
  $('checkInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') checkQuery(); });
  $('syncBtn').addEventListener('click', () => {
    $('syncLine').textContent = 'Синхронизация...';
    chrome.runtime.sendMessage({ type: 'BL_SYNC_NOW' }, (res) => {
      if (!chrome.runtime.lastError && res?.db) {
        pendingFlow = res.pendingDeviceFlow || null;
        renderDb(res.db, res.alerts, res.prefs, res.nativeUpdaterReady, res.verifiedUser, res.tgAuth ?? res.db?.tgAuth ?? null);
      }
    });
  });

  chrome.storage.local.get('dm_vpn_blacklist_tg_auth_v6725', (sr) => {
    if (!chrome.runtime.lastError && sr?.dm_vpn_blacklist_tg_auth_v6725?.sessionToken) {
      tgSessionAuth = sr.dm_vpn_blacklist_tg_auth_v6725;
      renderNotificationControls();
    }
  });

  chrome.runtime.sendMessage({ type: 'BL_GET_DB' }, (res) => {
    if (!chrome.runtime.lastError && res?.db) {
      pendingFlow = res.pendingDeviceFlow || null;
      renderDb(res.db, res.alerts, res.prefs, res.nativeUpdaterReady, res.verifiedUser, res.tgAuth ?? res.db?.tgAuth ?? null);
    } else {
      chrome.runtime.sendMessage({ type: 'BL_SYNC_NOW' }, (r2) => {
        if (!chrome.runtime.lastError && r2?.db) renderDb(r2.db, r2.alerts, r2.prefs, r2.nativeUpdaterReady, r2.verifiedUser, r2.tgAuth ?? r2.db?.tgAuth ?? null);
      });
    }
  });
})();
