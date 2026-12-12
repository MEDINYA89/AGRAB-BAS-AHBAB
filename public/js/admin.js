/* وحدة تحكم لوحة الإدارة — أغراب بس أحباب | برمجة وتطوير معاذ مبارك */
(function () {
  'use strict';

  const PERIOD_LABELS = {
    today: 'اليوم',
    '7d': 'آخر 7 أيام',
    '30d': 'آخر 30 يوماً',
    all: 'كامل الفترة'
  };

  const INCIDENT_LABELS = {
    report: '🚩 بلاغ مستخدم',
    profanity_blocked: '🛡️ كلمة مسيئة',
    link_blocked: '🔗 رابط خارجي',
    pii_redacted: '🔒 إخفاء بيانات',
    clone_blocked: '🚫 محاولة تقليد',
    admin_login_failed: '🔐 محاولة دخول خاطئة'
  };

  const GAME_LABELS = {
    icebreaker: '💡 سؤال كسر جليد',
    wyr: '🎲 لو خيروك',
    rps: '✊ حجر ورقة مقص',
    ttt: '❌ إكس أو',
    c4: '🔴 أربعة في صف',
    chess: '♟️ شطرنج',
    basra: '🃏 شدّة (باصرة)'
  };

  const state = {
    period: 'today',
    incidentFilter: 'all',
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

    securityPostureGrid: document.getElementById('securityPostureGrid'),
    genTotpBtn: document.getElementById('genTotpBtn'),
    totpSecretOutput: document.getElementById('totpSecretOutput'),
    healthUrlInput: document.getElementById('healthUrlInput'),
    copyHealthUrlBtn: document.getElementById('copyHealthUrlBtn'),

    liveOnline: document.getElementById('liveOnline'),
    liveRooms: document.getElementById('liveRooms'),
    liveQueue: document.getElementById('liveQueue'),
    liveBans: document.getElementById('liveBans'),

    statVisits: document.getElementById('statVisits'),
    statUnique: document.getElementById('statUnique'),
    statMatches: document.getElementById('statMatches'),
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
    toggleMaintenance: document.getElementById('toggleMaintenance'),
    maintenanceMsgInput: document.getElementById('maintenanceMsgInput'),
    saveMaintMsgBtn: document.getElementById('saveMaintMsgBtn'),
    clearPublicRoomBtn: document.getElementById('clearPublicRoomBtn'),

    addWordForm: document.getElementById('addWordForm'),
    newBadWordInput: document.getElementById('newBadWordInput'),
    customWordsChips: document.getElementById('customWordsChips'),

    broadcastForm: document.getElementById('broadcastForm'),
    broadcastInput: document.getElementById('broadcastInput'),

    bansList: document.getElementById('bansList'),
    clearAllBansBtn: document.getElementById('clearAllBansBtn'),

    incidentFilters: document.getElementById('incidentFilters'),
    incidentsBody: document.getElementById('incidentsBody'),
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
    setTimeout(() => t.remove(), 3000);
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
      state.pollTimer = setInterval(loadOverview, 10000);
    }
  }

  async function loadOverview() {
    const res = await api(`/api/admin/overview?period=${encodeURIComponent(state.period)}`);
    if (res.status === 401) {
      showLogin();
      return;
    }
    if (!res.ok || !res.data.ok) return;

    const { live, report, settings, bans, countriesMeta, usingDefaultPassword, securityPosture } = res.data;

    if (dom.healthUrlInput) {
      dom.healthUrlInput.value = `${window.location.origin}/health`;
    }
    if (securityPosture && dom.securityPostureGrid) {
      renderSecurityPosture(securityPosture);
    }

    if (Array.isArray(countriesMeta)) {
      state.countriesMap = new Map(countriesMeta.map((c) => [c.code, c]));
    }

    if (usingDefaultPassword) {
      dom.defaultPwdBanner.classList.remove('hidden');
    } else {
      dom.defaultPwdBanner.classList.add('hidden');
    }

    dom.uptimeLabel.textContent = formatUptime(live.uptimeSec || 0);
    dom.activePeriodLabel.textContent = PERIOD_LABELS[state.period] || state.period;

    // مؤشرات حية
    dom.liveOnline.textContent = String(live.online);
    dom.liveRooms.textContent = String(live.activeRooms);
    dom.liveQueue.textContent = String(live.waitingQueue);
    dom.liveBans.textContent = String(live.activeBans);

    // مؤشرات الفترة
    const t = report.totals;
    dom.statVisits.textContent = String(t.visits);
    dom.statUnique.textContent = String(t.uniqueVisitors);
    dom.statMatches.textContent = String(t.matches);
    dom.statMessages.textContent = String(t.messages);
    dom.statGames.textContent = String(t.games);
    const totalShield = t.blockedProfanity + t.blockedLinks + t.redactedPii;
    dom.statBlocked.textContent = String(totalShield);
    dom.statBlockedDetail.textContent = `كلمات: ${t.blockedProfanity} • روابط: ${t.blockedLinks} • بيانات: ${t.redactedPii}`;
    dom.statCloners.textContent = String(t.blockedCloners);
    dom.statReports.textContent = String(t.reports);

    renderTimeline(report.timeline || []);
    renderCountries(report.countries || {});
    renderGames(report.gameBreakdown || {});

    state.settings = settings;
    syncSettingsUI(settings);
    renderBans(bans || []);

    state.lastIncidents = report.incidents || [];
    renderIncidents();
  }

  function renderSecurityPosture(p) {
    dom.securityPostureGrid.replaceChildren();
    const items = [
      { label: 'حماية CSRF + ربط IP/المتصفح', ok: true, status: 'نشط ✅' },
      { label: 'قفل CORS على النطاق', ok: p.strictCorsLocked, status: p.strictCorsLocked ? 'مقفول ✅' : 'مفتوح ⚠️' },
      { label: 'المصادقة الثنائية (2FA)', ok: p.twoFactorEnabled, status: p.twoFactorEnabled ? 'مفعّلة ✅' : 'اختياري ⚙️' },
      { label: 'مسار سري للوحة التحكم', ok: p.customAdminPath, status: p.customAdminPath ? 'مخفي ✅' : 'افتراضي /admin' }
    ];
    items.forEach((it) => {
      const row = el('div', 'posture-item');
      row.appendChild(el('span', '', it.label));
      row.appendChild(el('span', it.ok ? 'posture-ok' : 'posture-opt', it.status));
      dom.securityPostureGrid.appendChild(row);
    });
  }

  function renderTimeline(timeline) {
    dom.timelineChart.replaceChildren();
    if (!timeline.length) {
      dom.timelineChart.appendChild(el('p', 'empty-note', 'لا توجد بيانات لهذه الفترة بعد.'));
      return;
    }

    const maxVal = Math.max(
      1,
      ...timeline.map((d) => Math.max(d.visits || 0, d.matches || 0))
    );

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
    const entries = Object.entries(countriesObj).sort((a, b) => b[1] - a[1]).slice(0, 6);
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
    if (dom.togglePublicRoom) {
      dom.togglePublicRoom.checked = s.publicRoomEnabled !== false;
    }
    if (dom.toggleMediaSharing) {
      dom.toggleMediaSharing.checked = s.mediaSharingEnabled !== false;
    }
    dom.toggleMaintenance.checked = Boolean(s.maintenanceMode);
    if (document.activeElement !== dom.maintenanceMsgInput) {
      dom.maintenanceMsgInput.value = s.maintenanceMessage || '';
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
        saveSettingsPatch({ customBannedWords: next }, `تمت إزالة «${word}» من القائمة.`);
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
      const info = el('span', '', `🔒 ${b.maskedHash} — متبقي ${Math.ceil(b.remainingSec / 60)} د`);
      const btn = el('button', 'btn-ghost-xs', 'فك الحظر');
      btn.type = 'button';
      btn.addEventListener('click', async () => {
        const res = await api('/api/admin/bans/unban', {
          method: 'POST',
          body: JSON.stringify({ ipHash: b.ipHash })
        });
        if (res.ok) {
          showToast('تم فك الحظر المؤقت.');
          renderBans(res.data.bans || []);
          loadOverview();
        }
      });
      row.appendChild(info);
      row.appendChild(btn);
      dom.bansList.appendChild(row);
    });
  }

  function renderIncidents() {
    dom.incidentsBody.replaceChildren();
    const filtered = state.lastIncidents.filter((item) =>
      state.incidentFilter === 'all' ? true : item.type === state.incidentFilter
    );

    if (!filtered.length) {
      const tr = el('tr');
      const td = el('td', 'empty-note', 'لا توجد أحداث أو بلاغات مطابقة لهذا الفلتر.');
      td.colSpan = 5;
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
      dom.incidentsBody.appendChild(tr);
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

  // --- الأحداث ---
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
      if (res.data && res.data.requires2FA && dom.totpGroup) {
        dom.totpGroup.classList.remove('hidden');
      }
      dom.loginError.textContent = (res.data && res.data.error) || 'فشل تسجيل الدخول.';
      dom.loginError.classList.remove('hidden');
    }
  });

  if (dom.genTotpBtn) {
    dom.genTotpBtn.addEventListener('click', async () => {
      const res = await api('/api/admin/totp/generate', { method: 'POST' });
      if (res.ok && res.data.ok) {
        dom.totpSecretOutput.textContent =
          `المفتاح السري (أضفه في تطبيق Google Authenticator ثم في Render كمتغير ADMIN_TOTP_SECRET): ${res.data.secret}`;
        dom.totpSecretOutput.classList.remove('hidden');
        showToast('تم توليد مفتاح المصادقة الثنائية 🔑');
      }
    });
  }

  if (dom.copyHealthUrlBtn) {
    dom.copyHealthUrlBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(dom.healthUrlInput.value);
        showToast('تم نسخ رابط /health بنجاح 📋');
      } catch {
        dom.healthUrlInput.select();
        showToast('حدد الرابط وانسخه يدوياً.');
      }
    });
  }

  dom.logoutBtn.addEventListener('click', async () => {
    await api('/api/admin/logout', { method: 'POST' });
    showLogin();
  });

  dom.refreshBtn.addEventListener('click', () => {
    loadOverview();
    showToast('تم تحديث التقارير 🔄');
  });

  // زر الفترة الزمنية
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

  // أزرار الفلترة والتحكم المباشر
  dom.toggleProfanity.addEventListener('change', () => {
    saveSettingsPatch(
      { profanityFilterEnabled: dom.toggleProfanity.checked },
      dom.toggleProfanity.checked ? 'تم تفعيل فلتر الكلمات المسيئة 🛡️' : 'تم إيقاف فلتر الكلمات المسيئة'
    );
  });
  dom.toggleLinks.addEventListener('change', () => {
    saveSettingsPatch(
      { linkBlockerEnabled: dom.toggleLinks.checked },
      dom.toggleLinks.checked ? 'تم تفعيل حظر الروابط 🔗' : 'تم إيقاف حظر الروابط'
    );
  });
  dom.togglePii.addEventListener('change', () => {
    saveSettingsPatch(
      { piiShieldDefaultEnabled: dom.togglePii.checked },
      dom.togglePii.checked ? 'تم تفعيل درع منع تسريب البيانات 🔒' : 'تم إيقاف درع البيانات الشخصية'
    );
  });
  dom.toggleAntiClone.addEventListener('change', () => {
    saveSettingsPatch(
      { antiCloneEnabled: dom.toggleAntiClone.checked },
      dom.toggleAntiClone.checked ? 'تم تفعيل الحماية من السرقة والتقليد 🚫' : 'تم إيقاف حماية التقليد'
    );
  });
  if (dom.togglePublicRoom) {
    dom.togglePublicRoom.addEventListener('change', () => {
      saveSettingsPatch(
        { publicRoomEnabled: dom.togglePublicRoom.checked },
        dom.togglePublicRoom.checked ? 'تم تفعيل الغرفة الجماعية العامة 🌐' : 'تم إغلاق الغرفة الجماعية مؤقتاً'
      );
    });
  }
  if (dom.clearPublicRoomBtn) {
    dom.clearPublicRoomBtn.addEventListener('click', async () => {
      const res = await api('/api/admin/public-room/clear', { method: 'POST' });
      if (res.ok) showToast('تم مسح رسائل الغرفة الجماعية بنجاح 🧹');
    });
  }
  if (dom.toggleMediaSharing) {
    dom.toggleMediaSharing.addEventListener('change', () => {
      saveSettingsPatch(
        { mediaSharingEnabled: dom.toggleMediaSharing.checked },
        dom.toggleMediaSharing.checked ? 'تم تفعيل الصور والصوتيات 📷🎤' : 'تم إيقاف الصور والصوتيات مؤقتاً'
      );
    });
  }
  dom.toggleMaintenance.addEventListener('change', () => {
    saveSettingsPatch(
      { maintenanceMode: dom.toggleMaintenance.checked },
      dom.toggleMaintenance.checked ? 'تم تفعيل وضع الصيانة 🚧' : 'تم إعادة فتح المنصة للزوار ✅'
    );
  });
  dom.saveMaintMsgBtn.addEventListener('click', () => {
    saveSettingsPatch(
      { maintenanceMessage: dom.maintenanceMsgInput.value },
      'تم حفظ رسالة وضع الصيانة ✅'
    );
  });

  dom.addWordForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const word = dom.newBadWordInput.value.trim();
    if (word.length < 2) return;
    const current = (state.settings && state.settings.customBannedWords) || [];
    if (current.includes(word)) return;
    dom.newBadWordInput.value = '';
    saveSettingsPatch({ customBannedWords: [...current, word] }, `تمت إضافة «${word}» إلى قائمة الحجب.`);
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
      showToast(`تم بث الإعلان إلى ${res.data.sentTo} متصل الآن 📢`);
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

  dom.incidentFilters.querySelectorAll('.filter-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      dom.incidentFilters.querySelectorAll('.filter-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      state.incidentFilter = chip.dataset.filter || 'all';
      renderIncidents();
    });
  });

  // فحص الجلسة عند الفتح
  (async function init() {
    const res = await api('/api/admin/session');
    if (res.ok && res.data.twoFactorEnabled && dom.totpGroup) {
      dom.totpGroup.classList.remove('hidden');
    }
    if (res.ok && res.data.authenticated) {
      state.csrfToken = res.data.csrfToken || null;
      showDashboard();
    } else {
      showLogin();
    }
  })();
})();
