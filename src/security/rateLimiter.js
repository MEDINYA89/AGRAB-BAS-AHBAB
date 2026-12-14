'use strict';

const config = require('../config');

class RateLimiter {
  constructor(limits = config.RATE_LIMITS) {
    this.limits = limits;
    // ipHash -> active connection count
    this.connectionsByIp = new Map();
    // socketId -> { timestamps: number[], muteUntil: number, strikes: number }
    this.messageWindows = new Map();
    // socketId -> number[]
    this.actionWindows = new Map();
    // reportedIpHash -> Map<reporterIpHash, timestamp>
    this.reportsByTarget = new Map();
    // ipHash -> { expiresAt: number, reason: string, severe: boolean }
    this.tempBans = new Map();
    // ipHash -> number (تكرار المخالفات الصارمة لتصعيد مدة الحظر)
    this.strikeCounts = new Map();

    // تنظيف دوري للذاكرة كل 5 دقائق لمنع أي تراكم
    this.cleanupTimer = setInterval(() => this.cleanup(), 5 * 60 * 1000);
    if (typeof this.cleanupTimer.unref === 'function') {
      this.cleanupTimer.unref();
    }
  }

  isBanned(ipHash) {
    const entry = this.tempBans.get(ipHash);
    if (!entry) return { banned: false, remainingSec: 0, reason: '', severe: false };
    const expiresAt = typeof entry === 'number' ? entry : entry.expiresAt;
    const now = Date.now();
    if (now >= expiresAt) {
      this.tempBans.delete(ipHash);
      return { banned: false, remainingSec: 0, reason: '', severe: false };
    }
    return {
      banned: true,
      remainingSec: Math.ceil((expiresAt - now) / 1000),
      reason: typeof entry === 'object' ? entry.reason || '' : '',
      severe: typeof entry === 'object' ? Boolean(entry.severe) : false
    };
  }

  registerConnection(ipHash, liveActiveCountForIp = null) {
    const banStatus = this.isBanned(ipHash);
    if (banStatus.banned) {
      const mins = Math.ceil(banStatus.remainingSec / 60);
      const timeLabel = mins >= 60 ? `${Math.ceil(mins / 60)} ساعة` : `${mins} دقيقة`;
      return {
        allowed: false,
        reason: banStatus.severe
          ? `🚫 تم حظرك من دخول المنصة بسبب مخالفة جسيمة (${banStatus.reason || 'سياسة الأمان'}). المتبقي: ${timeLabel}.`
          : `تم تقييد الوصول مؤقتاً بسبب بلاغات متكررة. حاول بعد ${timeLabel}.`
      };
    }

    // استخدام العدد الفعلي الحي من Socket.io إن توفر لمنع أي تسريب عدّاد نهائياً
    const current =
      typeof liveActiveCountForIp === 'number'
        ? liveActiveCountForIp
        : this.connectionsByIp.get(ipHash) || 0;

    if (current >= this.limits.maxConnectionsPerIp) {
      return {
        allowed: false,
        reason: 'وصلت للحد الأقصى من الاتصالات المفتوحة في نفس الوقت.'
      };
    }

    if (typeof liveActiveCountForIp !== 'number') {
      this.connectionsByIp.set(ipHash, current + 1);
    }
    return { allowed: true };
  }

  releaseConnection(ipHash, socketId) {
    const current = this.connectionsByIp.get(ipHash) || 0;
    if (current <= 1) {
      this.connectionsByIp.delete(ipHash);
    } else {
      this.connectionsByIp.set(ipHash, current - 1);
    }
    this.messageWindows.delete(socketId);
    this.actionWindows.delete(socketId);
  }

  checkMessageRate(socketId) {
    const now = Date.now();
    let state = this.messageWindows.get(socketId);
    if (!state) {
      state = { timestamps: [], muteUntil: 0, strikes: 0 };
      this.messageWindows.set(socketId, state);
    }

    if (now < state.muteUntil) {
      const waitSec = Math.ceil((state.muteUntil - now) / 1000);
      return {
        allowed: false,
        reason: `تمهل قليلاً! يمكنك الإرسال مرة أخرى بعد ${waitSec} ثوانٍ.`
      };
    }

    const windowStart = now - this.limits.messageWindowMs;
    state.timestamps = state.timestamps.filter((t) => t > windowStart);

    if (state.timestamps.length >= this.limits.maxMessagesPerWindow) {
      state.strikes += 1;
      const penaltyMs = Math.min(30000, 5000 * state.strikes);
      state.muteUntil = now + penaltyMs;
      return {
        allowed: false,
        reason: `إرسال سريع جداً (حماية من السبام). انتظر ${Math.ceil(penaltyMs / 1000)} ثوانٍ.`
      };
    }

    state.timestamps.push(now);
    return { allowed: true };
  }

  checkActionRate(socketId) {
    const now = Date.now();
    const windowStart = now - this.limits.actionWindowMs;
    let stamps = this.actionWindows.get(socketId) || [];
    stamps = stamps.filter((t) => t > windowStart);

    if (stamps.length >= this.limits.maxActionsPerWindow) {
      this.actionWindows.set(socketId, stamps);
      return { allowed: false, reason: 'طلبات كثيرة جداً في وقت قصير، يرجى التمهل قليلاً.' };
    }

    stamps.push(now);
    this.actionWindows.set(socketId, stamps);
    return { allowed: true };
  }

  recordReport(reporterIpHash, targetIpHash) {
    if (!targetIpHash || reporterIpHash === targetIpHash) {
      return { bannedNow: false, reportCount: 0 };
    }

    const now = Date.now();
    const oneHourAgo = now - 60 * 60 * 1000;
    let reporters = this.reportsByTarget.get(targetIpHash);
    if (!reporters) {
      reporters = new Map();
      this.reportsByTarget.set(targetIpHash, reporters);
    }

    // حذف البلاغات القديمة الأقدم من ساعة
    for (const [rHash, ts] of reporters.entries()) {
      if (ts < oneHourAgo) reporters.delete(rHash);
    }

    reporters.set(reporterIpHash, now);
    const reportCount = reporters.size;

    if (reportCount >= this.limits.reportBanThreshold) {
      this.tempBans.set(targetIpHash, {
        expiresAt: now + this.limits.reportBanDurationMs,
        reason: 'بلاغات متعددة من مستخدمين',
        severe: false
      });
      this.reportsByTarget.delete(targetIpHash);
      return { bannedNow: true, reportCount };
    }

    return { bannedNow: false, reportCount };
  }

  /**
   * حظر فوري وصارم على مستوى المنصة بالكامل (لمخالفات الفيديو: التعري / الأطفال / التحرش)
   * يصعّد مدة الحظر تلقائياً إلى 7 أيام في حال تكرار المخالفة
   */
  strictBan(ipHash, baseDurationMinutes = 1440, reason = 'مخالفة جسيمة لسياسة الفيديو', severe = true) {
    if (!ipHash || typeof ipHash !== 'string') {
      return { banned: false, durationMinutes: 0, strikes: 0 };
    }
    const strikes = (this.strikeCounts.get(ipHash) || 0) + 1;
    this.strikeCounts.set(ipHash, strikes);
    let mins = Math.max(30, Number(baseDurationMinutes) || 1440);
    if (strikes >= 2) {
      mins = severe ? 7 * 24 * 60 : Math.max(mins * 4, 24 * 60); // 7 أيام للمخالفات الجسيمة المتكررة
    }
    mins = Math.min(7 * 24 * 60, mins);
    const expiresAt = Date.now() + mins * 60 * 1000;
    const prev = this.tempBans.get(ipHash);
    const prevExp = prev ? (typeof prev === 'number' ? prev : prev.expiresAt) : 0;
    this.tempBans.set(ipHash, {
      expiresAt: Math.max(expiresAt, prevExp),
      reason: String(reason || 'مخالفة جسيمة لسياسة الأمان').slice(0, 140),
      severe: Boolean(severe)
    });
    this.reportsByTarget.delete(ipHash);
    return { banned: true, durationMinutes: mins, strikes, expiresAt };
  }

  listActiveBans() {
    const now = Date.now();
    const list = [];
    for (const [ipHash, entry] of this.tempBans.entries()) {
      const expiresAt = typeof entry === 'number' ? entry : entry.expiresAt;
      if (now >= expiresAt) {
        this.tempBans.delete(ipHash);
      } else {
        list.push({
          ipHash,
          maskedHash: `${ipHash.slice(0, 8)}...`,
          remainingSec: Math.ceil((expiresAt - now) / 1000),
          reason: typeof entry === 'object' ? entry.reason || '' : '',
          severe: typeof entry === 'object' ? Boolean(entry.severe) : false,
          expiresAt: new Date(expiresAt).toISOString()
        });
      }
    }
    return list;
  }

  manualBan(ipHash, durationMinutes = 30, reason = 'حظر يدوي من الإدارة') {
    if (!ipHash || typeof ipHash !== 'string') return false;
    const mins = Math.min(7 * 24 * 60, Math.max(1, Number(durationMinutes) || 30));
    this.tempBans.set(ipHash, {
      expiresAt: Date.now() + mins * 60 * 1000,
      reason: String(reason || 'حظر يدوي من الإدارة').slice(0, 140),
      severe: mins >= 120
    });
    return true;
  }

  unban(ipHash) {
    this.strikeCounts.delete(ipHash);
    return this.tempBans.delete(ipHash);
  }

  clearAllBans() {
    const count = this.tempBans.size;
    this.tempBans.clear();
    this.strikeCounts.clear();
    return count;
  }

  cleanup() {
    const now = Date.now();
    for (const [ipHash, entry] of this.tempBans.entries()) {
      const exp = typeof entry === 'number' ? entry : entry.expiresAt;
      if (now >= exp) this.tempBans.delete(ipHash);
    }
    const oneHourAgo = now - 60 * 60 * 1000;
    for (const [target, reporters] of this.reportsByTarget.entries()) {
      for (const [rHash, ts] of reporters.entries()) {
        if (ts < oneHourAgo) reporters.delete(rHash);
      }
      if (reporters.size === 0) this.reportsByTarget.delete(target);
    }
  }

  destroy() {
    clearInterval(this.cleanupTimer);
  }
}

module.exports = { RateLimiter };
