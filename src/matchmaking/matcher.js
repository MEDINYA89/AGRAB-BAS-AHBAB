'use strict';

const crypto = require('crypto');
const config = require('../config');

class Matchmaker {
  constructor() {
    // طابور الانتظار: [{ socketId, ipHash, country, matchScope, mode, tags, strictPrivacy, joinedAt }]
    this.waitingQueue = [];
    // الغرف النشطة: socketId -> { roomId, partnerSocketId, partnerIpHash, commonTags, mode, strictPrivacy }
    this.activeRooms = new Map();
    // حظر إعادة المطابقة بين شخصين (بصمة IP للشبكات المختلفة + socketId للشبكات المشتركة CGNAT/Wi-Fi)
    this.blockedPairs = new Map();
    this.blockedSockets = new Map();
  }

  isPairBlocked(ipHashA, ipHashB, socketIdA = null, socketIdB = null) {
    if (!config.ALLOW_SELF_IP_MATCH && ipHashA === ipHashB) {
      return true;
    }
    if (socketIdA && socketIdB) {
      const sA = this.blockedSockets.get(socketIdA);
      if (sA && sA.has(socketIdB)) return true;
      const sB = this.blockedSockets.get(socketIdB);
      if (sB && sB.has(socketIdA)) return true;
    }
    // إذا كانا على نفس الـ IP المشترك (Wi-Fi أو CGNAT) نعتمد حظر الجلسة فقط دون تعطيل الشبكة كلها
    if (ipHashA === ipHashB) return false;

    const aBlocked = this.blockedPairs.get(ipHashA);
    if (aBlocked && aBlocked.has(ipHashB)) return true;
    const bBlocked = this.blockedPairs.get(ipHashB);
    if (bBlocked && bBlocked.has(ipHashA)) return true;
    return false;
  }

  blockPair(reporterIpHash, targetIpHash, reporterSocketId = null, targetSocketId = null) {
    if (reporterSocketId && targetSocketId) {
      if (!this.blockedSockets.has(reporterSocketId)) {
        this.blockedSockets.set(reporterSocketId, new Set());
      }
      this.blockedSockets.get(reporterSocketId).add(targetSocketId);
    }
    if (!reporterIpHash || !targetIpHash || reporterIpHash === targetIpHash) return;
    if (!this.blockedPairs.has(reporterIpHash)) {
      this.blockedPairs.set(reporterIpHash, new Set());
    }
    this.blockedPairs.get(reporterIpHash).add(targetIpHash);
  }

  removeFromQueue(socketId) {
    this.waitingQueue = this.waitingQueue.filter((entry) => entry.socketId !== socketId);
  }

  getRoomInfo(socketId) {
    return this.activeRooms.get(socketId) || null;
  }

  getQueueLength() {
    return this.waitingQueue.length;
  }

  findCommonTags(tagsA, tagsB) {
    if (!tagsA.length || !tagsB.length) return [];
    const setB = new Set(tagsB.map((t) => t.toLowerCase()));
    return tagsA.filter((t) => setB.has(t.toLowerCase()));
  }

  /**
   * حساب درجة التوافق بين منتظرين
   * return -1 إذا لم يكونا متوافقين حالياً
   */
  scoreCandidate(seeker, candidate, allowRelaxed) {
    if (seeker.socketId === candidate.socketId) return -1;
    if (this.isPairBlocked(seeker.ipHash, candidate.ipHash, seeker.socketId, candidate.socketId)) {
      return -1;
    }

    const now = Date.now();
    const candidateWaitedLong = now - candidate.joinedAt >= config.MATCH_RELAX_DELAY_MS;
    const relaxed = allowRelaxed || candidateWaitedLong;

    // فحص قيد الدولة (إذا اختار أحد الطرفين "دولتي فقط")
    const seekerStrictCountry = seeker.matchScope === 'same_country' && seeker.country.code !== 'ALL';
    const candidateStrictCountry =
      candidate.matchScope === 'same_country' && candidate.country.code !== 'ALL';
    const sameCountry = seeker.country.code === candidate.country.code && seeker.country.code !== 'ALL';

    if ((seekerStrictCountry || candidateStrictCountry) && !sameCountry) {
      // في الوضع غير الموسّع نرفض اختلاف الدولة، وعند التوسيع التلقائي نسمح به فقط إن لم يقفل المستخدم البحث
      if (!relaxed || seeker.lockCountry || candidate.lockCountry) {
        return -1;
      }
    }

    const sameMode = seeker.mode === candidate.mode;
    const commonTags = this.findCommonTags(seeker.tags, candidate.tags);

    // إذا كان الطرفان في وضع محدد غير "عام" ولم نصل لمرحلة التوسيع بعد
    if (!sameMode && !relaxed) {
      return -1;
    }

    let score = 10;
    if (sameMode) score += 40;
    if (commonTags.length > 0) score += 50 + commonTags.length * 15;
    if (sameCountry) score += 30;
    // الأقدم في الطابور يحصل على أولوية طفيفة للعدالة
    score += Math.min(15, Math.floor((now - candidate.joinedAt) / 1000));

    return score;
  }

  /**
   * محاولة إيجاد أفضل شريك فوري أو وضع المستخدم في الطابور
   */
  enqueueOrMatch(seeker, { allowRelaxed = false } = {}) {
    this.removeFromQueue(seeker.socketId);

    let bestIdx = -1;
    let bestScore = -1;

    for (let i = 0; i < this.waitingQueue.length; i += 1) {
      const candidate = this.waitingQueue[i];
      const score = this.scoreCandidate(seeker, candidate, allowRelaxed);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    if (bestIdx !== -1) {
      const partner = this.waitingQueue.splice(bestIdx, 1)[0];
      const roomId = `room_${crypto.randomBytes(12).toString('hex')}`;
      const commonTags = this.findCommonTags(seeker.tags, partner.tags);
      // تطبيق درع الخصوصية الصارم إذا فعّله أي من الطرفين
      const roomStrictPrivacy = Boolean(seeker.strictPrivacy || partner.strictPrivacy);
      const effectiveMode = seeker.mode === partner.mode ? seeker.mode : 'general';

      this.activeRooms.set(seeker.socketId, {
        roomId,
        partnerSocketId: partner.socketId,
        partnerIpHash: partner.ipHash,
        commonTags,
        mode: effectiveMode,
        strictPrivacy: roomStrictPrivacy
      });

      this.activeRooms.set(partner.socketId, {
        roomId,
        partnerSocketId: seeker.socketId,
        partnerIpHash: seeker.ipHash,
        commonTags,
        mode: effectiveMode,
        strictPrivacy: roomStrictPrivacy
      });

      return {
        matched: true,
        roomId,
        seeker,
        partner,
        commonTags,
        mode: effectiveMode,
        strictPrivacy: roomStrictPrivacy,
        wasRelaxed: allowRelaxed || seeker.mode !== partner.mode
      };
    }

    this.waitingQueue.push({
      ...seeker,
      joinedAt: seeker.joinedAt || Date.now()
    });

    return { matched: false };
  }

  /**
   * فحص دوري لتوسيع البحث تلقائياً لمن انتظروا أكثر من MATCH_RELAX_DELAY_MS
   */
  sweepRelaxedMatches() {
    const now = Date.now();
    const matches = [];
    const snapshotIds = this.waitingQueue
      .filter((entry) => now - entry.joinedAt >= config.MATCH_RELAX_DELAY_MS)
      .map((entry) => entry.socketId);

    for (const sockId of snapshotIds) {
      const idx = this.waitingQueue.findIndex((e) => e.socketId === sockId);
      if (idx === -1) continue;
      const entry = this.waitingQueue.splice(idx, 1)[0];
      const result = this.enqueueOrMatch(entry, { allowRelaxed: true });
      if (result.matched) {
        matches.push(result);
      }
    }

    return matches;
  }

  leaveRoom(socketId) {
    this.removeFromQueue(socketId);
    const info = this.activeRooms.get(socketId);
    if (!info) return null;

    this.activeRooms.delete(socketId);
    this.activeRooms.delete(info.partnerSocketId);
    return info;
  }
}

module.exports = { Matchmaker };
