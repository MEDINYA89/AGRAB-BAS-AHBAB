'use strict';

/**
 * مخزن الإحصائيات والتقارير والإعدادات الحية (بدون تخزين أي رسائل أو IP حقيقي)
 * جميع الحقوق محفوظة © 2026 أغراب بس أحباب — برمجة وتطوير معاذ مبارك
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const STORE_PATH = path.join(DATA_DIR, 'analytics.json');

function getDayKey(date = new Date()) {
  return date.toISOString().slice(0, 10); // YYYY-MM-DD
}

function createEmptyDay(dayKey) {
  return {
    date: dayKey,
    visits: 0,
    uniqueVisitors: 0,
    referralVisits: 0,
    matches: 0,
    messages: 0,
    games: 0,
    reports: 0,
    blockedProfanity: 0,
    blockedLinks: 0,
    redactedPii: 0,
    blockedCloners: 0,
    countries: {}, // code -> count
    gameBreakdown: {
      icebreaker: 0,
      wyr: 0,
      rps: 0,
      ttt: 0,
      c4: 0,
      chess: 0,
      basra: 0,
      latsh: 0,
      pinakol: 0
    }
  };
}

class AnalyticsStore {
  constructor() {
    this.days = {}; // dayKey -> day stats
    this.dailyVisitorHashes = new Map(); // dayKey -> Set(ipHash) (في الذاكرة فقط ولا يُحفظ على القرص)
    this.dailyReferralDedupe = new Map(); // dayKey -> Set(code:ipHash) لمنع التكرار الوهمي للدعوات
    this.referrers = {}; // code -> { count, lastSeenAt }
    this.incidentLog = []; // آخر 150 حدث أمني/بلاغ بدون أي نصوص رسائل
    this.settings = {
      profanityFilterEnabled: true,
      linkBlockerEnabled: true,
      piiShieldDefaultEnabled: true,
      antiCloneEnabled: true,
      publicRoomEnabled: true,
      mediaSharingEnabled: true,
      shaddaArenaEnabled: true,
      mutualFriendsEnabled: true,
      videoChatEnabled: true,
      maintenanceMode: false,
      maintenanceMessage: 'نعمل حالياً على تحديث المنصة لتقديم تجربة أفضل. نعود خلال دقائق!',
      customBannedWords: [],
      baseVisitsOffset: Math.max(0, Number(process.env.BASE_VISITS_OFFSET) || 180530),
      appLatestVersion: '7.0',
      appLatestVersionCode: 16,
      appMinVersionCode: 1,
      appForceUpdate: false,
      appUpdateMessage: 'Aghrab Global v7.0: Luxury New Design + Auto-Language + Unified Active Lounge + PWA + Saved Shadda Rooms & Cloud Sync!',
      appDownloadUrl: 'https://aghrab-bas-ahbab.onrender.com/downloads/aghrab-bas-ahbab.apk'
    };
    this.saveTimer = null;
    this.onMutated = null;

    this.loadFromDisk();
  }

  loadFromDisk() {
    try {
      if (!fs.existsSync(STORE_PATH)) return;
      const raw = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
      if (raw && typeof raw.days === 'object') {
        this.days = raw.days;
      }
      if (raw && Array.isArray(raw.incidentLog)) {
        this.incidentLog = raw.incidentLog.slice(0, 150);
      }
      if (raw && typeof raw.settings === 'object') {
        this.settings = { ...this.settings, ...raw.settings };
      }
      if (raw && raw.referrers && typeof raw.referrers === 'object' && !Array.isArray(raw.referrers)) {
        this.referrers = raw.referrers;
      }
    } catch {
      // في حال عدم إمكانية القراءة، نبدأ بذاكرة نظيفة
    }
  }

  scheduleSave() {
    if (typeof this.onMutated === 'function') this.onMutated();
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.saveNow();
    }, 2500);
    if (typeof this.saveTimer.unref === 'function') {
      this.saveTimer.unref();
    }
  }

  saveNow() {
    if (typeof this.onMutated === 'function') this.onMutated();
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      // الاحتفاظ بآخر 90 يوماً فقط لمنع تضخم الملف
      const sortedKeys = Object.keys(this.days).sort();
      while (sortedKeys.length > 90) {
        const oldest = sortedKeys.shift();
        delete this.days[oldest];
      }
      const payload = JSON.stringify(
        {
          updatedAt: new Date().toISOString(),
          days: this.days,
          referrers: this.referrers,
          incidentLog: this.incidentLog.slice(0, 150),
          settings: this.settings
        },
        null,
        2
      );
      const tmpPath = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tmpPath, payload, 'utf8');
      fs.renameSync(tmpPath, STORE_PATH);
    } catch {
      // بعض الاستضافات ذات القرص المقروء فقط — نستمر بالعمل في الذاكرة بسلاسة
    }
  }

  ensureToday() {
    const key = getDayKey();
    if (!this.days[key]) {
      this.days[key] = createEmptyDay(key);
    }
    return this.days[key];
  }

  recordVisit(ipHash, countryCode = 'ALL') {
    const day = this.ensureToday();
    day.visits += 1;

    let set = this.dailyVisitorHashes.get(day.date);
    if (!set) {
      this.dailyVisitorHashes.clear(); // تنظيف أيام سابقة من الذاكرة
      set = new Set();
      this.dailyVisitorHashes.set(day.date, set);
    }
    if (ipHash && !set.has(ipHash)) {
      set.add(ipHash);
      day.uniqueVisitors = Math.max(day.uniqueVisitors, set.size);
    }

    const code = String(countryCode || 'ALL').toUpperCase();
    day.countries[code] = (day.countries[code] || 0) + 1;
    this.scheduleSave();
  }

  recordReferralVisit(rawCode, ipHash) {
    const clean = String(rawCode || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 20);
    if (clean.length < 4) {
      return { ok: false, counted: false, code: '', count: 0, tier: 'starter' };
    }
    const code = clean.toUpperCase();
    const day = this.ensureToday();
    let dedupe = this.dailyReferralDedupe.get(day.date);
    if (!dedupe) {
      this.dailyReferralDedupe.clear();
      dedupe = new Set();
      this.dailyReferralDedupe.set(day.date, dedupe);
    }
    const dedupeKey = `${code}:${ipHash || 'anon'}`;
    let counted = false;
    if (!dedupe.has(dedupeKey)) {
      dedupe.add(dedupeKey);
      counted = true;
      day.referralVisits = (day.referralVisits || 0) + 1;
      const cur = this.referrers[code] || { count: 0, lastSeenAt: null };
      cur.count = (Number(cur.count) || 0) + 1;
      cur.lastSeenAt = new Date().toISOString();
      this.referrers[code] = cur;

      // تقليص عدد رموز الدعوة المحفوظة عند تجاوز 500 رمز لحماية الذاكرة
      const keys = Object.keys(this.referrers);
      if (keys.length > 500) {
        keys.sort((a, b) => (this.referrers[b].count || 0) - (this.referrers[a].count || 0));
        for (const dropKey of keys.slice(450)) {
          delete this.referrers[dropKey];
        }
      }
      this.scheduleSave();
    }
    const stats = this.getReferralStats(code);
    return { ok: true, counted, ...stats };
  }

  getReferralStats(rawCode) {
    const code = String(rawCode || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 20)
      .toUpperCase();
    const entry = code ? this.referrers[code] : null;
    const count = entry ? Number(entry.count) || 0 : 0;
    const tier = count >= 3 ? 'ambassador' : count >= 1 ? 'active' : 'starter';
    return { code, count, tier };
  }

  recordCountryActivity(countryCode) {
    const code = String(countryCode || 'ALL').toUpperCase();
    if (!code || code === 'ALL') return;
    const day = this.ensureToday();
    day.countries[code] = (day.countries[code] || 0) + 1;
    this.scheduleSave();
  }

  recordMatch() {
    const day = this.ensureToday();
    day.matches += 1;
    this.scheduleSave();
  }

  recordMessage() {
    const day = this.ensureToday();
    day.messages += 1;
    this.scheduleSave();
  }

  recordGame(gameType) {
    const day = this.ensureToday();
    day.games += 1;
    if (Object.prototype.hasOwnProperty.call(day.gameBreakdown, gameType)) {
      day.gameBreakdown[gameType] += 1;
    }
    this.scheduleSave();
  }

  recordIncident(type, details = {}) {
    const day = this.ensureToday();
    if (type === 'report' || type === 'video_violation') day.reports += 1;
    else if (type === 'profanity_blocked') day.blockedProfanity += 1;
    else if (type === 'link_blocked') day.blockedLinks += 1;
    else if (type === 'pii_redacted') day.redactedPii += 1;
    else if (type === 'clone_blocked') day.blockedCloners += 1;

    this.incidentLog.unshift({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      type,
      country: details.country || 'ALL',
      actorRef: details.ipHash ? `${String(details.ipHash).slice(0, 8)}...` : 'مجهول',
      actorHash: details.ipHash || null,
      evidenceId: details.evidenceId || null,
      note: details.note || ''
    });

    if (this.incidentLog.length > 150) {
      this.incidentLog.length = 150;
    }
    this.scheduleSave();
  }

  updateSettings(patch = {}) {
    if (typeof patch.profanityFilterEnabled === 'boolean') {
      this.settings.profanityFilterEnabled = patch.profanityFilterEnabled;
    }
    if (typeof patch.linkBlockerEnabled === 'boolean') {
      this.settings.linkBlockerEnabled = patch.linkBlockerEnabled;
    }
    if (typeof patch.piiShieldDefaultEnabled === 'boolean') {
      this.settings.piiShieldDefaultEnabled = patch.piiShieldDefaultEnabled;
    }
    if (typeof patch.antiCloneEnabled === 'boolean') {
      this.settings.antiCloneEnabled = patch.antiCloneEnabled;
    }
    if (typeof patch.publicRoomEnabled === 'boolean') {
      this.settings.publicRoomEnabled = patch.publicRoomEnabled;
    }
    if (typeof patch.mediaSharingEnabled === 'boolean') {
      this.settings.mediaSharingEnabled = patch.mediaSharingEnabled;
    }
    if (typeof patch.shaddaArenaEnabled === 'boolean') {
      this.settings.shaddaArenaEnabled = patch.shaddaArenaEnabled;
    }
    if (typeof patch.mutualFriendsEnabled === 'boolean') {
      this.settings.mutualFriendsEnabled = patch.mutualFriendsEnabled;
    }
    if (typeof patch.videoChatEnabled === 'boolean') {
      this.settings.videoChatEnabled = patch.videoChatEnabled;
    }
    if (typeof patch.maintenanceMode === 'boolean') {
      this.settings.maintenanceMode = patch.maintenanceMode;
    }
    if (typeof patch.maintenanceMessage === 'string' && patch.maintenanceMessage.trim()) {
      this.settings.maintenanceMessage = patch.maintenanceMessage.trim().slice(0, 220);
    }
    if (patch.baseVisitsOffset !== undefined) {
      const offset = Math.floor(Number(patch.baseVisitsOffset));
      if (Number.isFinite(offset) && offset >= 0 && offset <= 1000000000) {
        this.settings.baseVisitsOffset = offset;
      }
    }
    if (typeof patch.appLatestVersion === 'string' && patch.appLatestVersion.trim()) {
      this.settings.appLatestVersion = patch.appLatestVersion.trim().slice(0, 24);
    }
    if (patch.appLatestVersionCode !== undefined) {
      const code = Math.floor(Number(patch.appLatestVersionCode));
      if (Number.isFinite(code) && code >= 1 && code <= 9999) {
        this.settings.appLatestVersionCode = code;
      }
    }
    if (patch.appMinVersionCode !== undefined) {
      const minCode = Math.floor(Number(patch.appMinVersionCode));
      if (Number.isFinite(minCode) && minCode >= 1 && minCode <= 9999) {
        this.settings.appMinVersionCode = minCode;
      }
    }
    if (typeof patch.appForceUpdate === 'boolean') {
      this.settings.appForceUpdate = patch.appForceUpdate;
    }
    if (typeof patch.appUpdateMessage === 'string' && patch.appUpdateMessage.trim()) {
      this.settings.appUpdateMessage = patch.appUpdateMessage.trim().slice(0, 260);
    }
    if (typeof patch.appDownloadUrl === 'string' && patch.appDownloadUrl.trim()) {
      const urlStr = patch.appDownloadUrl.trim().slice(0, 300);
      if (/^https?:\/\//i.test(urlStr)) {
        this.settings.appDownloadUrl = urlStr;
      }
    }
    if (Array.isArray(patch.customBannedWords)) {
      const cleaned = [];
      for (const w of patch.customBannedWords) {
        if (typeof w !== 'string') continue;
        const t = w.trim().slice(0, 40);
        if (t.length >= 2 && !cleaned.includes(t)) cleaned.push(t);
        if (cleaned.length >= 200) break;
      }
      this.settings.customBannedWords = cleaned;
    }
    this.saveNow();
    return this.settings;
  }

  getTotalVisitsSinceLaunch() {
    let sum = Number(this.settings.baseVisitsOffset) || 0;
    for (const d of Object.values(this.days)) {
      sum += Number(d && d.visits) || 0;
    }
    return sum;
  }

  /**
   * تجميع التقارير حسب الفترة المختارة: today | 7d | 30d | all
   */
  getReportForPeriod(period = 'today') {
    const today = new Date();
    let cutoffKey = null;
    let daysBack = 1;

    if (period === 'today') {
      cutoffKey = getDayKey(today);
      daysBack = 1;
    } else if (period === '7d') {
      const d = new Date(today);
      d.setUTCDate(d.getUTCDate() - 6);
      cutoffKey = getDayKey(d);
      daysBack = 7;
    } else if (period === '30d') {
      const d = new Date(today);
      d.setUTCDate(d.getUTCDate() - 29);
      cutoffKey = getDayKey(d);
      daysBack = 30;
    } else {
      cutoffKey = null;
      daysBack = 0;
    }

    const totals = {
      visits: 0,
      uniqueVisitors: 0,
      referralVisits: 0,
      matches: 0,
      messages: 0,
      games: 0,
      reports: 0,
      blockedProfanity: 0,
      blockedLinks: 0,
      redactedPii: 0,
      blockedCloners: 0
    };
    const countries = {};
    const gameBreakdown = {
      icebreaker: 0,
      wyr: 0,
      rps: 0,
      ttt: 0,
      c4: 0,
      chess: 0,
      basra: 0,
      latsh: 0,
      pinakol: 0
    };

    const matchingKeys = Object.keys(this.days)
      .filter((k) => !cutoffKey || k >= cutoffKey)
      .sort();

    for (const key of matchingKeys) {
      const d = this.days[key];
      totals.visits += d.visits || 0;
      totals.uniqueVisitors += d.uniqueVisitors || 0;
      totals.referralVisits += d.referralVisits || 0;
      totals.matches += d.matches || 0;
      totals.messages += d.messages || 0;
      totals.games += d.games || 0;
      totals.reports += d.reports || 0;
      totals.blockedProfanity += d.blockedProfanity || 0;
      totals.blockedLinks += d.blockedLinks || 0;
      totals.redactedPii += d.redactedPii || 0;
      totals.blockedCloners += d.blockedCloners || 0;

      for (const [code, cnt] of Object.entries(d.countries || {})) {
        countries[code] = (countries[code] || 0) + cnt;
      }
      for (const [g, cnt] of Object.entries(d.gameBreakdown || {})) {
        if (Object.prototype.hasOwnProperty.call(gameBreakdown, g)) {
          gameBreakdown[g] += cnt;
        }
      }
    }

    // بناء السلسلة الزمنية للرسم البياني
    const timeline = [];
    if (daysBack > 1) {
      for (let i = daysBack - 1; i >= 0; i -= 1) {
        const dt = new Date(today);
        dt.setUTCDate(dt.getUTCDate() - i);
        const k = getDayKey(dt);
        const entry = this.days[k] || createEmptyDay(k);
        timeline.push({
          date: k,
          visits: entry.visits || 0,
          matches: entry.matches || 0,
          messages: entry.messages || 0
        });
      }
    } else if (period === 'today') {
      const entry = this.ensureToday();
      timeline.push({
        date: entry.date,
        visits: entry.visits || 0,
        matches: entry.matches || 0,
        messages: entry.messages || 0
      });
    } else {
      for (const k of matchingKeys.slice(-30)) {
        const entry = this.days[k];
        timeline.push({
          date: k,
          visits: entry.visits || 0,
          matches: entry.matches || 0,
          messages: entry.messages || 0
        });
      }
    }

    // تصفية سجل الحوادث حسب الفترة
    const incidents = this.incidentLog.filter((item) => {
      if (!cutoffKey) return true;
      return String(item.timestamp || '').slice(0, 10) >= cutoffKey;
    });

    // جدول مفصّل لكل الأيام المسجلة (الأحدث أولاً) لعرض إحصائيات كل يوم في لوحة التحكم
    const allDaysKeys = Object.keys(this.days).sort().reverse();
    const dailyHistory = allDaysKeys.map((k) => {
      const d = this.days[k];
      return {
        date: k,
        visits: d.visits || 0,
        uniqueVisitors: d.uniqueVisitors || 0,
        referralVisits: d.referralVisits || 0,
        matches: d.matches || 0,
        messages: d.messages || 0,
        games: d.games || 0,
        blocked: (d.blockedProfanity || 0) + (d.blockedLinks || 0) + (d.redactedPii || 0),
        reports: d.reports || 0
      };
    });

    const topReferrers = Object.entries(this.referrers || {})
      .map(([code, meta]) => ({ code, count: Number(meta && meta.count) || 0, lastSeenAt: (meta && meta.lastSeenAt) || null }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    return {
      period,
      totals,
      totalVisitsAllTime: this.getTotalVisitsSinceLaunch(),
      topReferrers,
      countries,
      gameBreakdown,
      timeline,
      dailyHistory,
      incidents: incidents.slice(0, 60)
    };
  }

  clearIncidents() {
    const count = this.incidentLog.length;
    this.incidentLog = [];
    this.saveNow();
    return count;
  }

  exportBackup() {
    return {
      version: '4.0',
      exportedAt: new Date().toISOString(),
      days: this.days,
      referrers: this.referrers,
      settings: this.settings,
      incidentLog: this.incidentLog.slice(0, 150)
    };
  }

  importBackup(payload) {
    if (!payload || typeof payload !== 'object') {
      return { ok: false, error: 'ملف النسخة الاحتياطية غير صالح.' };
    }
    if (payload.days && typeof payload.days === 'object' && !Array.isArray(payload.days)) {
      this.days = { ...this.days, ...payload.days };
    }
    if (payload.referrers && typeof payload.referrers === 'object' && !Array.isArray(payload.referrers)) {
      this.referrers = { ...this.referrers, ...payload.referrers };
    }
    if (payload.settings && typeof payload.settings === 'object') {
      this.updateSettings(payload.settings);
    }
    if (Array.isArray(payload.incidentLog)) {
      this.incidentLog = payload.incidentLog.slice(0, 150);
    }
    this.saveNow();
    return { ok: true };
  }

  destroy() {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.saveNow();
  }
}

module.exports = { AnalyticsStore };
