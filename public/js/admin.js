/* مركز قيادة لوحة التحكم v4.0 — أغراب بس أحباب | برمجة وتطوير معاذ مبارك */
(function () {
  'use strict';

  const PERIOD_LABELS = {
    today: 'اليوم',
    '7d': 'آخر 7 أيام',
    '30d': 'آخر 30 يوماً',
    all: 'كامل الفترة'
  };

  const INCIDENT_LABELS = {
    video_violation: '🔞 انتهاك فيديو (حظر فوري)',
    report: '🚩 بلاغ مستخدم',
    profanity_blocked: '🛡️ كلمة مسيئة',
    link_blocked: '🔗 رابط خارجي',
    pii_redacted: '🔒 إخفاء بيانات',
    clone_blocked: '🚫 محاولة تقليد',
    admin_login_failed: '🔐 محاولة دخول خاطئة'
  };

  const GAME_LABELS = {
    latsh: '♠️ لطش / حكم (شدّة)',
    pinakol: '♦️ بناكل / هاند (شدّة)',
    basra: '🃏 باصرة (شدّة)',
    chess: '♟️ شطرنج',
    ttt: '❌ إكس أو',
    c4: '🔴 أربعة في صف',
    rps: '✊ حجر ورقة مقص',
    wyr: '🎲 لو خيروك',
    icebreaker: '💡 سؤال كسر جليد'
  };

  const state = {
    period: 'today',
    activeTab: 'overview',
    incidentFilter: 'all',
    incidentSearch: '',
    csrfToken: null,
    settings: null,
    lastIncidents: [],
    countriesMap: new Map(),
    pollTimer: null
  };

  const dom = {
    loginGate: document.getElementById('loginGate'),
    loginForm: document.getElementById('loginForm'),
    adminPassword: document.getElementById('adminPassword'),
    totpGroup: document.getElementById('totpGroup'),
    adminTotp: document.getElementById('adminTotp'),
    loginError: document.getElementById('loginError'),
    dashboardApp: document.getElementById('dashboardApp'),
    defaultPwdBanner: document.getElementById('defaultPwdBanner'),
    uptimeLabel: document.getElementById('uptimeLabel'),
    periodSwitcher: document.getElementById('periodSwitcher'),
    activePeriodLabel: document.getElementById('activePeriodLabel'),
    refreshBtn: document.getElementById('refreshBtn'),
    exportCsvBtn: document.getElementById('exportCsvBtn'),
    exportJsonBtn: document.getElementById('exportJsonBtn'),
    logoutBtn: document.getElementById('logoutBtn'),
    dashTabs: document.getElementById('dashTabs'),

    liveOnline: document.getElementById('liveOnline'),
    liveOnlineBreakdown: document.getElementById('liveOnlineBreakdown'),
    apkOnlineBadge: document.getElementById('apkOnlineBadge'),
    liveRooms: document.getElementById('liveRooms'),
    liveVideoRoomsSub: document.getElementById('liveVideoRoomsSub'),
    livePublicUsers: document.getElementById('livePublicUsers'),
    liveCardTables: document.getElementById('liveCardTables'),
    liveQueueSub: document.getElementById('liveQueueSub'),
    liveBans: document.getElementById('liveBans'),
    liveMemory: document.getElementById('liveMemory'),
    activeRoomsList: document.getElementById('activeRoomsList'),
    activeVideoRoomsList: document.getElementById('activeVideoRoomsList'),
    activeCardTablesList: document.getElementById('activeCardTablesList'),

    statVisits: document.getElementById('statVisits'),
    statUnique: document.getElementById('statUnique'),
    statReferrals: document.getElementById('statReferrals'),
    statAllTimeVisits: document.getElementById('statAllTimeVisits'),
    dailyHistoryBody: document.getElementById('dailyHistoryBody'),
    dailyHistoryHint: document.getElementById('dailyHistoryHint'),
    statMatches: document.getElementById('statMatches'),
    statAccountsDetail: document.getElementById('statAccountsDetail'),
    statMessages: document.getElementById('statMessages'),
    statGames: document.getElementById('statGames'),
    statBlocked: document.getElementById('statBlocked'),
    statBlockedDetail: document.getElementById('statBlockedDetail'),
    statCloners: document.getElementById('statCloners'),
    statReports: document.getElementById('statReports'),

    timelineChart: document.getElementById('timelineChart'),
    countriesList: document.getElementById('countriesList'),
    gamesList: document.getElementById('gamesList'),

    toggleProfanity: document.getElementById('toggleProfanity'),
    toggleLinks: document.getElementById('toggleLinks'),
    togglePii: document.getElementById('togglePii'),
    toggleAntiClone: document.getElementById('toggleAntiClone'),
    togglePublicRoom: document.getElementById('togglePublicRoom'),
    toggleMediaSharing: document.getElementById('toggleMediaSharing'),
    toggleShaddaArena: document.getElementById('toggleShaddaArena'),
    toggleMutualFriends: document.getElementById('toggleMutualFriends'),
    toggleVideoChat: document.getElementById('toggleVideoChat'),
    toggleMaintenance: document.getElementById('toggleMaintenance'),
    maintenanceMsgInput: document.getElementById('maintenanceMsgInput'),
    saveMaintMsgBtn: document.getElementById('saveMaintMsgBtn'),
    baseVisitsOffsetInput: document.getElementById('baseVisitsOffsetInput'),
    saveBaseVisitsBtn: document.getElementById('saveBaseVisitsBtn'),

    appUpdateForm: document.getElementById('appUpdateForm'),
    appLatestVersionInput: document.getElementById('appLatestVersionInput'),
    appLatestVersionCodeInput: document.getElementById('appLatestVersionCodeInput'),
    appMinVersionCodeInput: document.getElementById('appMinVersionCodeInput'),
    toggleAppForceUpdate: document.getElementById('toggleAppForceUpdate'),
    appUpdateMsgInput: document.getElementById('appUpdateMsgInput'),
    appDownloadUrlInput: document.getElementById('appDownloadUrlInput'),

    addWordForm: document.getElementById('addWordForm'),
    newBadWordInput: document.getElementById('newBadWordInput'),
    customWordsChips: document.getElementById('customWordsChips'),

    broadcastForm: document.getElementById('broadcastForm'),
    broadcastInput: document.getElementById('broadcastInput'),
    lastBroadcastBox: document.getElementById('lastBroadcastBox'),

    diwaniyaSummaryText: document.getElementById('diwaniyaSummaryText'),
    activeDiwaniyasList: document.getElementById('activeDiwaniyasList'),
    clearAllDiwaniyasBtn: document.getElementById('clearAllDiwaniyasBtn'),
    downloadBackupBtn: document.getElementById('downloadBackupBtn'),
    restoreBackupBtn: document.getElementById('restoreBackupBtn'),
    restoreBackupInput: document.getElementById('restoreBackupInput'),
    healthUrlInput: document.getElementById('healthUrlInput'),
    copyHealthUrlBtn: document.getElementById('copyHealthUrlBtn'),
    pingHealthBtn: document.getElementById('pingHealthBtn'),
    healthTestResult: document.getElementById('healthTestResult'),

    securityPostureGrid: document.getElementById('securityPostureGrid'),
    genTotpBtn: document.getElementById('genTotpBtn'),
    totpSecretOutput: document.getElementById('totpSecretOutput'),
    bansList: document.getElementById('bansList'),
    clearAllBansBtn: document.getElementById('clearAllBansBtn'),

    incidentSearchInput: document.getElementById('incidentSearchInput'),
    clearIncidentsBtn: document.getElementById('clearIncidentsBtn'),
    incidentFilters: document.getElementById('incidentFilters'),
    incidentsBody: document.getElementById('incidentsBody'),
    evidenceModal: document.getElementById('evidenceModal'),
    closeEvidenceBtn: document.getElementById('closeEvidenceBtn'),
    evidenceMetaText: document.getElementById('evidenceMetaText'),
    evidenceImg: document.getElementById('evidenceImg'),
    toggleEvidenceBlurBtn: document.getElementById('toggleEvidenceBlurBtn'),
    evidenceBan7dBtn: document.getElementById('evidenceBan7dBtn'),
    evidenceUnbanBtn: document.getElementById('evidenceUnbanBtn'),
    toastHost: document.getElementById('toastHost')
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function showToast(text) {
    const t = el('div', 'toast', text);
    dom.toastHost.appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }

  function formatUptime(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return `مدة عمل الخادم: ${h} س ${m} د ${s} ث`;
  }

  async function api(url, opts = {}) {
    const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    if (state.csrfToken && opts.method && opts.method.toUpperCase() !== 'GET') {
      headers['X-Admin-CSRF'] = state.csrfToken;
    }
    const res = await fetch(url, {
      credentials: 'same-origin',
      ...opts,
      headers
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, ok: res.ok, data };
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    dom.dashTabs.querySelectorAll('.dash-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-pane').forEach((pane) => {
      pane.classList.toggle('hidden', pane.dataset.pane !== tabName);
    });
  }

  function showLogin() {
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
    dom.dashboardApp.classList.add('hidden');
    dom.loginGate.classList.remove('hidden');
    dom.adminPassword.focus();
  }

  function showDashboard() {
    dom.loginGate.classList.add('hidden');
    dom.dashboardApp.classList.remove('hidden');
    loadOverview();
    if (!state.pollTimer) {
      state.pollTimer = setInterval(loadOverview, 5000);
    }
  }

  async function loadOverview() {
    const res = await api(`/api/admin/overview?period=${encodeURIComponent(state.period)}`);
    if (res.status === 401) {
      showLogin();
      return;
    }
    if (!res.ok || !res.data.ok) return;

    const { live, report, settings, bans, countriesMeta, usingDefaultPassword, securityPosture, lastBroadcast, accountsStats } = res.data;

    if (Array.isArray(countriesMeta)) {
      state.countriesMap = new Map(countriesMeta.map((c) => [c.code, c]));
    }

    dom.healthUrlInput.value = `${window.location.origin}/health`;
    dom.defaultPwdBanner.classList.toggle('hidden', !usingDefaultPassword);

    dom.uptimeLabel.textContent = formatUptime(live.uptimeSec || 0);
    dom.activePeriodLabel.textContent = PERIOD_LABELS[state.period] || state.period;

    // 6 مؤشرات حية
    dom.liveOnline.textContent = String(live.online);
    if (dom.liveOnlineBreakdown) {
      dom.liveOnlineBreakdown.textContent = `📲 تطبيق: ${live.apkUsers || 0} • 🌐 ويب: ${live.webUsers || 0}`;
    }
    if (dom.apkOnlineBadge) {
      dom.apkOnlineBadge.textContent = `متصلون من التطبيق: ${live.apkUsers || 0}`;
    }
    dom.liveRooms.textContent = String(live.activeRooms);
    if (dom.liveVideoRoomsSub) {
      dom.liveVideoRoomsSub.textContent = `📹 متصلو الفيديو: ${live.videoUsersCount || 0} (مكالمات: ${live.activeVideoRooms || 0} • انتظار: ${live.videoWaitingQueue || 0})`;
    }
    dom.livePublicUsers.textContent = String(live.publicRoomUsers || 0);
    if (dom.liveCardTables) dom.liveCardTables.textContent = String(live.activeCardTables || 0);
    if (dom.liveQueueSub) {
      dom.liveQueueSub.textContent = `انتظار ثنائي: ${live.waitingQueue || 0} • انتظار شدّة: ${live.cardWaitingQueue || 0}`;
    }
    dom.liveBans.textContent = String(live.activeBans);
    dom.liveMemory.textContent = `${live.memoryMb || 0} MB`;

    // إحصائيات الفترة
    const t = report.totals;
    dom.statVisits.textContent = String(t.visits);
    dom.statUnique.textContent = String(t.uniqueVisitors);
    if (dom.statReferrals) {
      dom.statReferrals.textContent = String(t.referralVisits || 0);
    }
    if (dom.statAllTimeVisits) {
      const allTimeVal = Number(report.totalVisitsAllTime ?? t.visits) || 0;
      dom.statAllTimeVisits.textContent = allTimeVal.toLocaleString();
    }
    dom.statMatches.textContent = String(t.matches);
    if (dom.statAccountsDetail && accountsStats) {
      dom.statAccountsDetail.textContent = `حسابات: ${accountsStats.totalAccounts || 0} • صداقات: ${accountsStats.totalFriendships || 0} • غرف شدّة محفوظة: ${accountsStats.totalSavedCardRooms || 0}`;
    }
    dom.statMessages.textContent = String(t.messages);
    dom.statGames.textContent = String(t.games);
    const totalShield = t.blockedProfanity + t.blockedLinks + t.redactedPii;
    dom.statBlocked.textContent = String(totalShield);
    dom.statBlockedDetail.textContent = `كلمات: ${t.blockedProfanity} • روابط: ${t.blockedLinks} • بيانات: ${t.redactedPii}`;
    dom.statCloners.textContent = String(t.blockedCloners);
    dom.statReports.textContent = String(t.reports);

    renderTimeline(report.timeline || []);
    renderDailyHistory(report.dailyHistory || []);
    renderCountries(report.countries || {});
    renderGames(report.gameBreakdown || {});
    renderActiveRooms(live.activeRoomsList || []);
    renderActiveVideoRooms(live.activeVideoRoomsList || []);
    renderActiveCardTables(live.activeCardTablesList || []);
    renderActiveDiwaniyas(live.diwaniyaCounts || {}, live.diwaniyaStoredMsgs || 0);

    if (securityPosture) renderSecurityPosture(securityPosture);
    if (lastBroadcast) renderLastBroadcast(lastBroadcast);

    state.settings = settings;
    syncSettingsUI(settings);
    renderBans(bans || []);

    state.lastIncidents = report.incidents || [];
    renderIncidents();
  }

  function renderLastBroadcast(info) {
    const timeStr = new Date(info.sentAt).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    dom.lastBroadcastBox.textContent = `آخر إعلان (${timeStr} — وصل إلى ${info.sentTo} متصل): «${info.text}»`;
    dom.lastBroadcastBox.classList.remove('hidden');
  }

  function renderActiveRooms(rooms) {
    if (!dom.activeRoomsList) return;
    dom.activeRoomsList.replaceChildren();
    if (!rooms.length) {
      dom.activeRoomsList.appendChild(el('p', 'empty-note', 'لا توجد غرف دردشة ثنائية نشطة في هذه اللحظة.'));
      return;
    }

    rooms.forEach((r) => {
      const row = el('div', 'ban-row');
      const mins = Math.floor((r.durationSec || 0) / 60);
      const secs = (r.durationSec || 0) % 60;
      const gameTag = r.activeGame ? ` • 🎮 ${GAME_LABELS[r.activeGame] || r.activeGame}` : '';
      const info = `${r.countryA.flag} ${r.countryA.name} ↔ ${r.countryB.flag} ${r.countryB.name} • المدة: ${mins}د ${secs}ث${gameTag}`;
      row.appendChild(el('span', '', info));

      const closeBtn = el('button', 'btn-ban-xs', '🛑 إنهاء الغرفة');
      closeBtn.type = 'button';
      closeBtn.addEventListener('click', async () => {
        const res = await api('/api/admin/rooms/close', {
          method: 'POST',
          body: JSON.stringify({ roomId: r.roomId })
        });
        if (res.ok) {
          showToast('تم إنهاء الغرفة الثنائية بنجاح 🛑');
          loadOverview();
        }
      });
      row.appendChild(closeBtn);
      dom.activeRoomsList.appendChild(row);
    });
  }

  function renderActiveVideoRooms(vRooms) {
    if (!dom.activeVideoRoomsList) return;
    dom.activeVideoRoomsList.replaceChildren();
    if (!vRooms.length) {
      dom.activeVideoRoomsList.appendChild(el('p', 'empty-note', 'لا توجد مكالمات فيديو نشطة في هذه اللحظة.'));
      return;
    }
    vRooms.forEach((vr) => {
      const row = el('div', 'ban-row');
      const mins = Math.floor((vr.durationSec || 0) / 60);
      const secs = (vr.durationSec || 0) % 60;
      const nameA = (vr.countryA && (vr.countryA.nameAr || vr.countryA.name)) || 'العالم';
      const nameB = (vr.countryB && (vr.countryB.nameAr || vr.countryB.name)) || 'العالم';
      const flagA = (vr.countryA && vr.countryA.flag) || '🌍';
      const flagB = (vr.countryB && vr.countryB.flag) || '🌍';
      row.appendChild(el('span', '', `📹 ${flagA} ${nameA} ↔ ${flagB} ${nameB} • المدة: ${mins}د ${secs}ث`));

      const closeBtn = el('button', 'btn-ban-xs', '🛑 إنهاء المكالمة');
      closeBtn.type = 'button';
      closeBtn.addEventListener('click', async () => {
        const res = await api('/api/admin/video-rooms/close', {
          method: 'POST',
          body: JSON.stringify({ roomId: vr.roomId })
        });
        if (res.ok) {
          showToast('تم إنهاء مكالمة الفيديو بنجاح 🛑');
          loadOverview();
        }
      });
      row.appendChild(closeBtn);
      dom.activeVideoRoomsList.appendChild(row);
    });
  }

  function renderActiveCardTables(tables) {
    if (!dom.activeCardTablesList) return;
    dom.activeCardTablesList.replaceChildren();
    if (!tables.length) {
      dom.activeCardTablesList.appendChild(el('p', 'empty-note', 'لا توجد طاولات شدّة نشطة في هذه اللحظة.'));
      return;
    }
    tables.forEach((t) => {
      const row = el('div', 'ban-row');
      const mins = Math.floor((t.durationSec || 0) / 60);
      const secs = (t.durationSec || 0) % 60;
      const gLabel = GAME_LABELS[t.gameType] || t.gameType;
      const statusTag = t.status === 'waiting' ? `⏳ بانتظار لاعبين (${t.playersCount}/${t.maxPlayers})` : `🟢 قيد اللعب (${t.playersCount}/${t.maxPlayers})`;
      const codeTag = t.inviteCode ? ` • 🔗 ${t.inviteCode}` : '';
      row.appendChild(
        el('span', '', `${gLabel} • ${statusTag}${codeTag} • ${t.playersSummary} • المدة: ${mins}د ${secs}ث`)
      );
      const closeBtn = el('button', 'btn-ban-xs', '🛑 إنهاء الطاولة');
      closeBtn.type = 'button';
      closeBtn.addEventListener('click', async () => {
        const res = await api('/api/admin/card-tables/close', {
          method: 'POST',
          body: JSON.stringify({ tableId: t.tableId })
        });
        if (res.ok) {
          showToast('تم إنهاء طاولة الشدّة بنجاح 🛑');
          loadOverview();
        }
      });
      row.appendChild(closeBtn);
      dom.activeCardTablesList.appendChild(row);
    });
  }

  function renderActiveDiwaniyas(countsObj, storedMsgs) {
    dom.diwaniyaSummaryText.textContent = `الرسائل المؤقتة في الذاكرة عبر جميع الديوانيات الآن: ${storedMsgs} رسالة (تُمسح تلقائياً ولا تُخزّن على القرص).`;
    dom.activeDiwaniyasList.replaceChildren();
    const entries = Object.entries(countsObj).sort((a, b) => b[1] - a[1]);

    if (!entries.length) {
      dom.activeDiwaniyasList.appendChild(el('p', 'empty-note', 'لا يوجد متواجدون في أي ديوانية حالياً.'));
      return;
    }

    entries.forEach(([code, cnt]) => {
      const meta = state.countriesMap.get(code) || { flag: '🌍', name: code };
      const label = code === 'ALL' ? 'الديوانية العربية العامة' : `ديوانية ${meta.name}`;
      const row = el('div', 'ban-row');
      row.appendChild(el('span', '', `${meta.flag} ${label} — المتواجدون: ${cnt}`));
      const clearBtn = el('button', 'btn-ghost-xs', '🧹 مسح رسائلها');
      clearBtn.type = 'button';
      clearBtn.addEventListener('click', async () => {
        const res = await api('/api/admin/public-room/clear', {
          method: 'POST',
          body: JSON.stringify({ roomKey: code })
        });
        if (res.ok) {
          showToast(`تم مسح رسائل ${label} 🧹`);
          loadOverview();
        }
      });
      row.appendChild(clearBtn);
      dom.activeDiwaniyasList.appendChild(row);
    });
  }

  function renderSecurityPosture(p) {
    dom.securityPostureGrid.replaceChildren();
    const items = [
      { label: 'حماية CSRF + ربط IP/المتصفح', ok: true, status: 'نشط ✅' },
      { label: 'قفل CORS على النطاق', ok: p.strictCorsLocked, status: p.strictCorsLocked ? 'مقفول ✅' : 'مفتوح ⚠️' },
      { label: 'المصادقة الثنائية (2FA)', ok: p.twoFactorEnabled, status: p.twoFactorEnabled ? 'مفعّلة ✅' : 'اختياري ⚙️' },
      { label: 'مسار سري للوحة التحكم', ok: p.customAdminPath, status: p.customAdminPath ? 'مخفي ✅' : 'افتراضي /admin' },
      { label: 'الحفظ السحابي الدائم (Upstash Redis)', ok: Boolean(p.cloudSyncEnabled), status: p.cloudSyncEnabled ? 'مربوط ونشط ☁️✅' : 'قرص محلي (أضف مفاتيح Upstash)' }
    ];
    items.forEach((it) => {
      const row = el('div', 'posture-item');
      row.appendChild(el('span', '', it.label));
      row.appendChild(el('span', it.ok ? 'posture-ok' : 'posture-opt', it.status));
      dom.securityPostureGrid.appendChild(row);
    });
  }

  function renderDailyHistory(rows) {
    if (!dom.dailyHistoryBody) return;
    dom.dailyHistoryBody.replaceChildren();
    if (dom.dailyHistoryHint) {
      dom.dailyHistoryHint.textContent = `إجمالي الأيام المسجّلة: ${rows.length} يوم`;
    }
    if (!rows.length) {
      const tr = el('tr');
      const td = el('td', 'empty-note', 'لا توجد أيام مسجّلة بعد.');
      td.colSpan = 7;
      tr.appendChild(td);
      dom.dailyHistoryBody.appendChild(tr);
      return;
    }
    rows.forEach((r) => {
      const tr = el('tr');
      tr.appendChild(el('td', '', r.date));
      tr.appendChild(el('td', '', String(r.visits)));
      tr.appendChild(el('td', '', String(r.uniqueVisitors)));
      tr.appendChild(el('td', '', String(r.matches)));
      tr.appendChild(el('td', '', String(r.messages)));
      tr.appendChild(el('td', '', String(r.games)));
      tr.appendChild(el('td', '', `${r.blocked} / ${r.reports}`));
      dom.dailyHistoryBody.appendChild(tr);
    });
  }

  function renderTimeline(timeline) {
    dom.timelineChart.replaceChildren();
    if (!timeline.length) {
      dom.timelineChart.appendChild(el('p', 'empty-note', 'لا توجد بيانات لهذه الفترة بعد.'));
      return;
    }

    const maxVal = Math.max(1, ...timeline.map((d) => Math.max(d.visits || 0, d.matches || 0)));
    timeline.forEach((day) => {
      const col = el('div', 'bar-col');
      const pair = el('div', 'bar-pair');

      const vBar = el('div', 'bar-item bar-visits');
      vBar.style.height = `${Math.max(4, Math.round(((day.visits || 0) / maxVal) * 100))}%`;
      vBar.title = `${day.date} — الزيارات: ${day.visits}`;

      const mBar = el('div', 'bar-item bar-matches');
      mBar.style.height = `${Math.max(4, Math.round(((day.matches || 0) / maxVal) * 100))}%`;
      mBar.title = `${day.date} — المطابقات: ${day.matches}`;

      pair.appendChild(vBar);
      pair.appendChild(mBar);
      col.appendChild(pair);
      col.appendChild(el('span', 'bar-date', String(day.date).slice(5)));
      dom.timelineChart.appendChild(col);
    });
  }

  function renderCountries(countriesObj) {
    dom.countriesList.replaceChildren();
    const entries = Object.entries(countriesObj).sort((a, b) => b[1] - a[1]).slice(0, 10);
    if (!entries.length) {
      dom.countriesList.appendChild(el('p', 'empty-note', 'لا توجد زيارات مسجلة في هذه الفترة.'));
      return;
    }

    const total = entries.reduce((sum, [, c]) => sum + c, 0) || 1;
    entries.forEach(([code, count]) => {
      const meta = state.countriesMap.get(code) || { flag: '🌍', name: code };
      const pct = Math.round((count / total) * 100);

      const row = el('div', 'prog-row');
      const metaRow = el('div', 'prog-meta');
      metaRow.appendChild(el('span', '', `${meta.flag} ${meta.name}`));
      metaRow.appendChild(el('span', '', `${count} (${pct}%)`));

      const track = el('div', 'prog-track');
      const fill = el('div', 'prog-fill');
      fill.style.width = `${Math.max(4, pct)}%`;
      track.appendChild(fill);

      row.appendChild(metaRow);
      row.appendChild(track);
      dom.countriesList.appendChild(row);
    });
  }

  function renderGames(gameObj) {
    dom.gamesList.replaceChildren();
    const entries = Object.entries(gameObj).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((s, [, c]) => s + c, 0);

    if (!total) {
      dom.gamesList.appendChild(el('p', 'empty-note', 'لم تُلعب ألعاب في هذه الفترة بعد.'));
      return;
    }

    entries.forEach(([key, count]) => {
      const pct = Math.round((count / total) * 100);
      const row = el('div', 'prog-row');
      const metaRow = el('div', 'prog-meta');
      metaRow.appendChild(el('span', '', GAME_LABELS[key] || key));
      metaRow.appendChild(el('span', '', `${count} (${pct}%)`));

      const track = el('div', 'prog-track');
      const fill = el('div', 'prog-fill');
      fill.style.width = `${Math.max(count > 0 ? 6 : 0, pct)}%`;
      track.appendChild(fill);

      row.appendChild(metaRow);
      row.appendChild(track);
      dom.gamesList.appendChild(row);
    });
  }

  function syncSettingsUI(s) {
    dom.toggleProfanity.checked = Boolean(s.profanityFilterEnabled);
    dom.toggleLinks.checked = Boolean(s.linkBlockerEnabled);
    dom.togglePii.checked = Boolean(s.piiShieldDefaultEnabled);
    dom.toggleAntiClone.checked = Boolean(s.antiCloneEnabled);
    dom.togglePublicRoom.checked = s.publicRoomEnabled !== false;
    dom.toggleMediaSharing.checked = s.mediaSharingEnabled !== false;
    if (dom.toggleShaddaArena) dom.toggleShaddaArena.checked = s.shaddaArenaEnabled !== false;
    if (dom.toggleMutualFriends) dom.toggleMutualFriends.checked = s.mutualFriendsEnabled !== false;
    if (dom.toggleVideoChat) dom.toggleVideoChat.checked = s.videoChatEnabled !== false;
    dom.toggleMaintenance.checked = Boolean(s.maintenanceMode);
    if (document.activeElement !== dom.maintenanceMsgInput) {
      dom.maintenanceMsgInput.value = s.maintenanceMessage || '';
    }
    if (dom.baseVisitsOffsetInput && document.activeElement !== dom.baseVisitsOffsetInput) {
      dom.baseVisitsOffsetInput.value = String(s.baseVisitsOffset ?? 180000);
    }
    if (dom.appLatestVersionInput && document.activeElement !== dom.appLatestVersionInput) {
      dom.appLatestVersionInput.value = s.appLatestVersion || '4.4';
    }
    if (dom.appLatestVersionCodeInput && document.activeElement !== dom.appLatestVersionCodeInput) {
      dom.appLatestVersionCodeInput.value = String(s.appLatestVersionCode || 6);
    }
    if (dom.appMinVersionCodeInput && document.activeElement !== dom.appMinVersionCodeInput) {
      dom.appMinVersionCodeInput.value = String(s.appMinVersionCode || 1);
    }
    if (dom.toggleAppForceUpdate) {
      dom.toggleAppForceUpdate.checked = Boolean(s.appForceUpdate);
    }
    if (dom.appUpdateMsgInput && document.activeElement !== dom.appUpdateMsgInput) {
      dom.appUpdateMsgInput.value = s.appUpdateMessage || '';
    }
    if (dom.appDownloadUrlInput && document.activeElement !== dom.appDownloadUrlInput) {
      dom.appDownloadUrlInput.value = s.appDownloadUrl || `${window.location.origin}/downloads/aghrab-bas-ahbab.apk`;
    }

    dom.customWordsChips.replaceChildren();
    const words = s.customBannedWords || [];
    if (!words.length) {
      dom.customWordsChips.appendChild(el('span', 'panel-hint', 'لا توجد كلمات مخصصة إضافية بعد (القائمة الأساسية مفعّلة تلقائياً).'));
      return;
    }

    words.forEach((word) => {
      const chip = el('span', 'word-chip');
      chip.appendChild(el('span', '', word));
      const del = el('button', '', '✕');
      del.type = 'button';
      del.addEventListener('click', () => {
        const next = words.filter((w) => w !== word);
        saveSettingsPatch({ customBannedWords: next }, `تمت إزالة «${word}».`);
      });
      chip.appendChild(del);
      dom.customWordsChips.appendChild(chip);
    });
  }

  function renderBans(bans) {
    dom.bansList.replaceChildren();
    if (!bans.length) {
      dom.bansList.appendChild(el('p', 'empty-note', 'لا يوجد أي مستخدم محظور مؤقتاً حالياً ✅'));
      return;
    }

    bans.forEach((b) => {
      const row = el('div', 'ban-row');
      const mins = Math.ceil((b.remainingSec || 0) / 60);
      const timeStr = mins >= 1440 ? `${Math.ceil(mins / 1440)} يوم` : mins >= 60 ? `${Math.ceil(mins / 60)} ساعة` : `${mins} دقيقة`;
      const reasonPart = b.reason ? ` • ${b.reason}` : '';
      row.appendChild(el('span', '', `${b.severe ? '🚫' : '🔒'} ${b.maskedHash} — متبقي ${timeStr}${reasonPart}`));
      const btn = el('button', 'btn-ghost-xs', 'فك الحظر');
      btn.type = 'button';
      btn.addEventListener('click', async () => {
        const res = await api('/api/admin/bans/unban', {
          method: 'POST',
          body: JSON.stringify({ ipHash: b.ipHash })
        });
        if (res.ok) {
          showToast('تم فك الحظر المؤقت.');
          loadOverview();
        }
      });
      row.appendChild(btn);
      dom.bansList.appendChild(row);
    });
  }

  function renderIncidents() {
    dom.incidentsBody.replaceChildren();
    const q = state.incidentSearch.trim().toLowerCase();
    const filtered = state.lastIncidents.filter((item) => {
      if (state.incidentFilter !== 'all' && item.type !== state.incidentFilter) return false;
      if (!q) return true;
      return (
        String(item.note || '').toLowerCase().includes(q) ||
        String(item.actorRef || '').toLowerCase().includes(q) ||
        String(item.country || '').toLowerCase().includes(q)
      );
    });

    if (!filtered.length) {
      const tr = el('tr');
      const td = el('td', 'empty-note', 'لا توجد أحداث أو بلاغات مطابقة لهذا الفلتر.');
      td.colSpan = 6;
      tr.appendChild(td);
      dom.incidentsBody.appendChild(tr);
      return;
    }

    filtered.forEach((item) => {
      const tr = el('tr');
      const timeStr = new Date(item.timestamp).toLocaleString('ar-EG', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });

      tr.appendChild(el('td', '', timeStr));

      const typeTd = el('td');
      typeTd.appendChild(
        el('span', `type-pill type-${item.type}`, INCIDENT_LABELS[item.type] || item.type)
      );
      tr.appendChild(typeTd);

      const cMeta = state.countriesMap.get(item.country);
      tr.appendChild(el('td', '', cMeta ? `${cMeta.flag} ${cMeta.name}` : item.country));
      tr.appendChild(el('td', '', item.actorRef || 'مجهول'));
      tr.appendChild(el('td', '', item.note || '-'));

      const actionTd = el('td');
      const actionsWrap = el('div', 'row-actions-inline');
      if (item.evidenceId) {
        const evBtn = el('button', 'btn-ev-xs', '📸 لقطة البلاغ');
        evBtn.type = 'button';
        evBtn.addEventListener('click', () => openEvidenceModal(item.evidenceId, item));
        actionsWrap.appendChild(evBtn);
      }
      if (item.actorHash) {
        const banBtn = el('button', 'btn-ban-xs', '🚫 حظر 30 د');
        banBtn.type = 'button';
        banBtn.addEventListener('click', async () => {
          const res = await api('/api/admin/bans/ban', {
            method: 'POST',
            body: JSON.stringify({ ipHash: item.actorHash, minutes: 30 })
          });
          if (res.ok) {
            showToast(`تم حظر البصمة ${item.actorRef} لمدة 30 دقيقة وطرد ${res.data.kicked || 0} اتصال 🚫`);
            loadOverview();
          }
        });
        actionsWrap.appendChild(banBtn);
      }
      if (actionsWrap.childNodes.length) {
        actionTd.appendChild(actionsWrap);
      } else {
        actionTd.textContent = '—';
      }
      tr.appendChild(actionTd);

      dom.incidentsBody.appendChild(tr);
    });
  }

  let currentEvidenceActorHash = null;
  let evidenceBlurred = true;

  function setEvidenceBlur(blurred) {
    evidenceBlurred = Boolean(blurred);
    if (dom.evidenceImg) dom.evidenceImg.classList.toggle('is-blurred', evidenceBlurred);
    if (dom.toggleEvidenceBlurBtn) {
      dom.toggleEvidenceBlurBtn.textContent = evidenceBlurred ? '👁️ إظهار اللقطة' : '🙈 تمويه اللقطة';
    }
  }

  async function openEvidenceModal(evidenceId, item) {
    const res = await api(`/api/admin/evidence/${encodeURIComponent(evidenceId)}`);
    if (!res.ok || !res.data.ok || !res.data.evidence) {
      showToast((res.data && res.data.error) || 'اللقطة غير متوفرة أو انتهت صلاحيتها المؤقتة.');
      return;
    }
    const ev = res.data.evidence;
    currentEvidenceActorHash = ev.ipHash || (item && item.actorHash) || null;
    if (dom.evidenceMetaText) {
      dom.evidenceMetaText.textContent = `${ev.reasonLabel || ''} • البصمة: ${(currentEvidenceActorHash || '').slice(0, 8)}...`;
    }
    if (dom.evidenceImg) {
      dom.evidenceImg.src = ev.dataUrl;
    }
    setEvidenceBlur(true);
    if (dom.evidenceModal) dom.evidenceModal.classList.remove('hidden');
  }

  if (dom.closeEvidenceBtn) {
    dom.closeEvidenceBtn.addEventListener('click', () => {
      if (dom.evidenceModal) dom.evidenceModal.classList.add('hidden');
      if (dom.evidenceImg) dom.evidenceImg.removeAttribute('src');
    });
  }
  if (dom.evidenceModal) {
    dom.evidenceModal.addEventListener('click', (e) => {
      if (e.target === dom.evidenceModal) {
        dom.evidenceModal.classList.add('hidden');
        if (dom.evidenceImg) dom.evidenceImg.removeAttribute('src');
      }
    });
  }
  if (dom.toggleEvidenceBlurBtn) {
    dom.toggleEvidenceBlurBtn.addEventListener('click', () => setEvidenceBlur(!evidenceBlurred));
  }
  if (dom.evidenceBan7dBtn) {
    dom.evidenceBan7dBtn.addEventListener('click', async () => {
      if (!currentEvidenceActorHash) return;
      const res = await api('/api/admin/bans/ban', {
        method: 'POST',
        body: JSON.stringify({ ipHash: currentEvidenceActorHash, minutes: 10080 })
      });
      if (res.ok) {
        showToast('🚫 تم تأكيد المخالفة وتمديد حظر المستخدم لمدة 7 أيام كاملة!');
        if (dom.evidenceModal) dom.evidenceModal.classList.add('hidden');
        loadOverview();
      }
    });
  }
  if (dom.evidenceUnbanBtn) {
    dom.evidenceUnbanBtn.addEventListener('click', async () => {
      if (!currentEvidenceActorHash) return;
      const res = await api('/api/admin/bans/unban', {
        method: 'POST',
        body: JSON.stringify({ ipHash: currentEvidenceActorHash })
      });
      if (res.ok) {
        showToast('✅ تم فك الحظر عن المستخدم بنجاح.');
        if (dom.evidenceModal) dom.evidenceModal.classList.add('hidden');
        loadOverview();
      }
    });
  }

  async function saveSettingsPatch(patch, successMsg) {
    const res = await api('/api/admin/settings', {
      method: 'POST',
      body: JSON.stringify(patch)
    });
    if (res.ok && res.data.ok) {
      state.settings = res.data.settings;
      syncSettingsUI(res.data.settings);
      showToast(successMsg || 'تم تحديث الإعدادات بنجاح ✅');
    } else {
      showToast('تعذر حفظ الإعدادات.');
    }
  }

  // --- ربط الأحداث ---
  dom.dashTabs.querySelectorAll('.dash-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab || 'overview'));
  });

  dom.loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    dom.loginError.classList.add('hidden');
    const res = await api('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({
        password: dom.adminPassword.value,
        totpCode: dom.adminTotp ? dom.adminTotp.value.trim() : ''
      })
    });
    if (res.ok && res.data.ok) {
      state.csrfToken = res.data.csrfToken || null;
      dom.adminPassword.value = '';
      if (dom.adminTotp) dom.adminTotp.value = '';
      showDashboard();
    } else {
      if (res.data && res.data.requires2FA) dom.totpGroup.classList.remove('hidden');
      dom.loginError.textContent = (res.data && res.data.error) || 'فشل تسجيل الدخول.';
      dom.loginError.classList.remove('hidden');
    }
  });

  dom.logoutBtn.addEventListener('click', async () => {
    await api('/api/admin/logout', { method: 'POST' });
    showLogin();
  });

  dom.refreshBtn.addEventListener('click', () => {
    loadOverview();
    showToast('تم تحديث جميع البيانات 🔄');
  });

  dom.periodSwitcher.querySelectorAll('.period-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      dom.periodSwitcher.querySelectorAll('.period-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.period = btn.dataset.period || 'today';
      loadOverview();
    });
  });

  dom.exportCsvBtn.addEventListener('click', () => {
    window.location.href = `/api/admin/export?period=${encodeURIComponent(state.period)}&format=csv`;
  });
  dom.exportJsonBtn.addEventListener('click', () => {
    window.location.href = `/api/admin/export?period=${encodeURIComponent(state.period)}&format=json`;
  });

  // مفاتيح التحكم السبعة
  dom.toggleProfanity.addEventListener('change', () => {
    saveSettingsPatch({ profanityFilterEnabled: dom.toggleProfanity.checked }, dom.toggleProfanity.checked ? 'تم تفعيل فلتر الكلمات 🛡️' : 'تم إيقاف فلتر الكلمات');
  });
  dom.toggleLinks.addEventListener('change', () => {
    saveSettingsPatch({ linkBlockerEnabled: dom.toggleLinks.checked }, dom.toggleLinks.checked ? 'تم تفعيل حظر الروابط 🔗' : 'تم إيقاف حظر الروابط');
  });
  dom.togglePii.addEventListener('change', () => {
    saveSettingsPatch({ piiShieldDefaultEnabled: dom.togglePii.checked }, dom.togglePii.checked ? 'تم تفعيل درع البيانات 🔒' : 'تم إيقاف درع البيانات');
  });
  dom.toggleAntiClone.addEventListener('change', () => {
    saveSettingsPatch({ antiCloneEnabled: dom.toggleAntiClone.checked }, dom.toggleAntiClone.checked ? 'تم تفعيل حماية التقليد 🚫' : 'تم إيقاف حماية التقليد');
  });
  dom.togglePublicRoom.addEventListener('change', () => {
    saveSettingsPatch({ publicRoomEnabled: dom.togglePublicRoom.checked }, dom.togglePublicRoom.checked ? 'تم تفعيل الديوانيات 🌐' : 'تم إيقاف الديوانيات مؤقتاً');
  });
  dom.toggleMediaSharing.addEventListener('change', () => {
    saveSettingsPatch({ mediaSharingEnabled: dom.toggleMediaSharing.checked }, dom.toggleMediaSharing.checked ? 'تم تفعيل الصور والصوتيات 📷' : 'تم إيقاف الصور والصوتيات');
  });
  if (dom.toggleShaddaArena) {
    dom.toggleShaddaArena.addEventListener('change', () => {
      saveSettingsPatch({ shaddaArenaEnabled: dom.toggleShaddaArena.checked }, dom.toggleShaddaArena.checked ? 'تم تفعيل قسم الشدّة 🃏' : 'تم إيقاف قسم الشدّة مؤقتاً');
    });
  }
  if (dom.toggleMutualFriends) {
    dom.toggleMutualFriends.addEventListener('change', () => {
      saveSettingsPatch({ mutualFriendsEnabled: dom.toggleMutualFriends.checked }, dom.toggleMutualFriends.checked ? 'تم تفعيل التوافق والأصدقاء 🤝' : 'تم إيقاف ميزة التوافق مؤقتاً');
    });
  }
  if (dom.toggleVideoChat) {
    dom.toggleVideoChat.addEventListener('change', () => {
      saveSettingsPatch({ videoChatEnabled: dom.toggleVideoChat.checked }, dom.toggleVideoChat.checked ? 'تم تفعيل دردشة الفيديو العشوائية 📹' : 'تم إيقاف دردشة الفيديو مؤقتاً');
    });
  }
  dom.toggleMaintenance.addEventListener('change', () => {
    saveSettingsPatch({ maintenanceMode: dom.toggleMaintenance.checked }, dom.toggleMaintenance.checked ? 'تم تفعيل وضع الصيانة 🚧' : 'تم إعادة فتح المنصة ✅');
  });
  dom.saveMaintMsgBtn.addEventListener('click', () => {
    saveSettingsPatch({ maintenanceMessage: dom.maintenanceMsgInput.value }, 'تم حفظ رسالة الصيانة ✅');
  });
  if (dom.saveBaseVisitsBtn && dom.baseVisitsOffsetInput) {
    dom.saveBaseVisitsBtn.addEventListener('click', () => {
      const val = Math.max(0, Math.floor(Number(dom.baseVisitsOffsetInput.value) || 0));
      saveSettingsPatch({ baseVisitsOffset: val }, `تم تحديث نقطة بداية عدّاد الزوار إلى ${val.toLocaleString()} 👁️✅`);
    });
  }

  if (dom.toggleAppForceUpdate) {
    dom.toggleAppForceUpdate.addEventListener('change', () => {
      saveSettingsPatch(
        { appForceUpdate: dom.toggleAppForceUpdate.checked },
        dom.toggleAppForceUpdate.checked
          ? 'تم تفعيل التحديث الإجباري لجميع التطبيقات الأقدم ⚡'
          : 'تم إيقاف التحديث الإجباري (أصبح التحديث اختيارياً) ✅'
      );
    });
  }

  if (dom.appUpdateForm) {
    dom.appUpdateForm.addEventListener('submit', (e) => {
      e.preventDefault();
      saveSettingsPatch(
        {
          appLatestVersion: dom.appLatestVersionInput.value.trim(),
          appLatestVersionCode: Number(dom.appLatestVersionCodeInput.value) || 6,
          appMinVersionCode: Number(dom.appMinVersionCodeInput.value) || 1,
          appForceUpdate: Boolean(dom.toggleAppForceUpdate.checked),
          appUpdateMessage: dom.appUpdateMsgInput.value.trim(),
          appDownloadUrl: dom.appDownloadUrlInput.value.trim()
        },
        'تم حفظ وبث إعدادات التحديث لجميع تطبيقات الأندرويد بنجاح 📲✅'
      );
    });
  }

  // إضافة كلمات متعددة مفصولة بفاصلة
  dom.addWordForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const parts = dom.newBadWordInput.value
      .split(/[,،\n]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);
    if (!parts.length) return;
    const current = (state.settings && state.settings.customBannedWords) || [];
    const merged = Array.from(new Set([...current, ...parts]));
    dom.newBadWordInput.value = '';
    saveSettingsPatch({ customBannedWords: merged }, `تمت إضافة ${parts.length} كلمة إلى قائمة الحجب.`);
  });

  dom.broadcastForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const message = dom.broadcastInput.value.trim();
    if (!message) return;
    const res = await api('/api/admin/broadcast', {
      method: 'POST',
      body: JSON.stringify({ message })
    });
    if (res.ok && res.data.ok) {
      dom.broadcastInput.value = '';
      if (res.data.lastBroadcast) renderLastBroadcast(res.data.lastBroadcast);
      showToast(`تم بث الإعلان إلى ${res.data.sentTo} متصل الآن 📢`);
    }
  });

  // إدارة الديوانيات والنسخ الاحتياطي وفحص الصحة
  dom.clearAllDiwaniyasBtn.addEventListener('click', async () => {
    const res = await api('/api/admin/public-room/clear', {
      method: 'POST',
      body: JSON.stringify({ roomKey: 'ALL_ROOMS' })
    });
    if (res.ok) {
      showToast('تم مسح رسائل جميع الديوانيات 🧹');
      loadOverview();
    }
  });

  dom.downloadBackupBtn.addEventListener('click', () => {
    window.location.href = '/api/admin/backup';
  });

  dom.restoreBackupBtn.addEventListener('click', () => {
    dom.restoreBackupInput.value = '';
    dom.restoreBackupInput.click();
  });

  dom.restoreBackupInput.addEventListener('change', async () => {
    const file = dom.restoreBackupInput.files && dom.restoreBackupInput.files[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const res = await api('/api/admin/backup/restore', {
        method: 'POST',
        body: JSON.stringify(parsed)
      });
      if (res.ok && res.data.ok) {
        showToast('تمت استعادة النسخة الاحتياطية بنجاح ✅');
        loadOverview();
      } else {
        showToast((res.data && res.data.error) || 'ملف النسخة الاحتياطية غير صالح.');
      }
    } catch {
      showToast('تعذر قراءة ملف JSON.');
    }
  });

  dom.copyHealthUrlBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(dom.healthUrlInput.value);
      showToast('تم نسخ رابط /health بنجاح 📋');
    } catch {
      dom.healthUrlInput.select();
    }
  });

  dom.pingHealthBtn.addEventListener('click', async () => {
    const t0 = performance.now();
    try {
      const res = await fetch('/health', { cache: 'no-store' });
      const ms = Math.round(performance.now() - t0);
      const data = await res.json();
      dom.healthTestResult.textContent = `⚡ استجابة الخادم: ${ms}ms • الحالة: ${data.status} ✅ • مدة العمل: ${formatUptime(data.uptimeSec || 0)}`;
      dom.healthTestResult.classList.remove('hidden');
    } catch {
      dom.healthTestResult.textContent = '⚠️ تعذر الوصول إلى نقطة فحص الصحة.';
      dom.healthTestResult.classList.remove('hidden');
    }
  });

  dom.genTotpBtn.addEventListener('click', async () => {
    const res = await api('/api/admin/totp/generate', { method: 'POST' });
    if (res.ok && res.data.ok) {
      dom.totpSecretOutput.textContent = `المفتاح السري (أضفه في Google Authenticator ثم في Render كمتغير ADMIN_TOTP_SECRET): ${res.data.secret}`;
      dom.totpSecretOutput.classList.remove('hidden');
      showToast('تم توليد مفتاح 2FA بنجاح 🔑');
    }
  });

  dom.clearAllBansBtn.addEventListener('click', async () => {
    const res = await api('/api/admin/bans/unban', {
      method: 'POST',
      body: JSON.stringify({ ipHash: 'ALL' })
    });
    if (res.ok) {
      showToast('تم فك الحظر المؤقت عن الجميع.');
      loadOverview();
    }
  });

  dom.clearIncidentsBtn.addEventListener('click', async () => {
    const res = await api('/api/admin/incidents/clear', { method: 'POST' });
    if (res.ok) {
      showToast(`تم مسح ${res.data.cleared || 0} سجل من البلاغات 🧹`);
      loadOverview();
    }
  });

  dom.incidentSearchInput.addEventListener('input', () => {
    state.incidentSearch = dom.incidentSearchInput.value;
    renderIncidents();
  });

  dom.incidentFilters.querySelectorAll('.filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      dom.incidentFilters.querySelectorAll('.filter-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      state.incidentFilter = chip.dataset.filter || 'all';
      renderIncidents();
    });
  });

  (async function init() {
    const res = await api('/api/admin/session');
    if (res.ok && res.data.twoFactorEnabled) dom.totpGroup.classList.remove('hidden');
    if (res.ok && res.data.authenticated) {
      state.csrfToken = res.data.csrfToken || null;
      showDashboard();
    } else {
      showLogin();
    }
  })();
})();
