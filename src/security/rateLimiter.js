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
    // ipHash -> banExpiresAt
    this.tempBans = new Map();

    // تنظيف دوري للذاكرة كل 5 دقائق لمنع أي تراكم
    this.cleanupTimer = setInterval(() => this.cleanup(), 5 * 60 * 1000);
    if (typeof this.cleanupTimer.unref === 'function') {
      this.cleanupTimer.unref();
    }
  }

  isBanned(ipHash) {
    const expiresAt = this.tempBans.get(ipHash);
    if (!expiresAt) return { banned: false, remainingSec: 0 };
    const now = Date.now();
    if (now >= expiresAt) {
      this.tempBans.delete(ipHash);
      return { banned: false, remainingSec: 0 };
    }
    return { banned: true, remainingSec: Math.ceil((expiresAt - now) / 1000) };
  }

  registerConnection(ipHash, liveActiveCountForIp = null) {
    const banStatus = this.isBanned(ipHash);
    if (banStatus.banned) {
      return {
        allowed: false,
        reason: `تم تقييد الوصول مؤقتاً بسبب بلاغات متكررة. حاول بعد ${Math.ceil(banStatus.remainingSec / 60)} دقيقة.`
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
      this.tempBans.set(targetIpHash, now + this.limits.reportBanDurationMs);
      this.reportsByTarget.delete(targetIpHash);
      return { bannedNow: true, reportCount };
    }

    return { bannedNow: false, reportCount };
  }

  listActiveBans() {
    const now = Date.now();
    const list = [];
    for (const [ipHash, expiresAt] of this.tempBans.entries()) {
      if (now >= expiresAt) {
        this.tempBans.delete(ipHash);
      } else {
        list.push({
          ipHash,
          maskedHash: `${ipHash.slice(0, 8)}...`,
          remainingSec: Math.ceil((expiresAt - now) / 1000),
          expiresAt: new Date(expiresAt).toISOString()
        });
      }
    }
    return list;
  }

  manualBan(ipHash, durationMinutes = 30) {
    if (!ipHash || typeof ipHash !== 'string') return false;
    const mins = Math.min(24 * 60, Math.max(1, Number(durationMinutes) || 30));
    this.tempBans.set(ipHash, Date.now() + mins * 60 * 1000);
    return true;
  }

  unban(ipHash) {
    return this.tempBans.delete(ipHash);
  }

  clearAllBans() {
    const count = this.tempBans.size;
    this.tempBans.clear();
    return count;
  }

  cleanup() {
    const now = Date.now();
    for (const [ipHash, exp] of this.tempBans.entries()) {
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
