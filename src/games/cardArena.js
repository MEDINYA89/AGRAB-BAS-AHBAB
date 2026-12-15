'use strict';

/**
 * ساحة الشدّة العالمية (Shadda Arena Manager)
 * يدعم اللعب الثنائي (2P) والرباعي (4P) + طاولات خاصة بروابط دعوة مباشرة (?shadda=CODE) + تحدّي الأصدقاء
 * الألعاب: لطش (Latsh/Tarneeb) • بناكل (Pinakol/Hand) • باصرة (Basra)
 * جميع الحقوق محفوظة © 2026 Aghrab Global — برمجة وتطوير معاذ مبارك
 */

const crypto = require('crypto');
const {
  createLatshGame,
  chooseLatshTrump,
  playLatshCard,
  buildLatshStateForSeat
} = require('./latshEngine');
const {
  createPinakolGame,
  drawPinakolCard,
  meldPinakolCards,
  discardPinakolCard,
  buildPinakolStateForSeat
} = require('./pinakolEngine');
const {
  createBasraGame,
  playBasraCard,
  buildBasraPayload
} = require('./basraEngine');

const VALID_CARD_GAMES = new Set(['latsh', 'pinakol', 'basra']);

function generateInviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i += 1) {
    code += chars[bytes[i] % chars.length];
  }
  return code;
}

class CardArenaManager {
  constructor() {
    // key (`${gameType}:${maxPlayers}`) -> Array<playerMeta>
    this.queues = new Map();
    // tableId -> table
    this.tables = new Map();
    // inviteCode -> tableId (للطاولات الخاصة بروابط دعوة ?shadda=CODE)
    this.tablesByCode = new Map();
    // socketId -> tableId
    this.socketToTable = new Map();
    // inviteId -> friend invite
    this.friendInvites = new Map();
  }

  isValidGameType(gameType) {
    return VALID_CARD_GAMES.has(String(gameType || '').toLowerCase());
  }

  normalizeMaxPlayers(gameType, requested) {
    if (gameType === 'basra') return 2; // باصرة ثنائية دائماً
    return Number(requested) === 4 ? 4 : 2;
  }

  removeFromAllQueues(socketId) {
    for (const [key, list] of this.queues.entries()) {
      const next = list.filter((q) => q.socketId !== socketId);
      if (next.length) this.queues.set(key, next);
      else this.queues.delete(key);
    }
  }

  getQueueCounts() {
    let waitingTotal = 0;
    for (const list of this.queues.values()) {
      waitingTotal += list.length;
    }
    return {
      waitingTotal,
      activeTables: this.tables.size
    };
  }

  /**
   * إرجاع الطاولات العامة المفتوحة حالياً التي تنتظر اكتمال المقاعد للانضمام الفوري بضغطة واحدة
   */
  getOpenPublicTables() {
    const open = [];
    for (const [key, list] of this.queues.entries()) {
      if (!Array.isArray(list) || list.length === 0) continue;
      const [gameType, capStr] = key.split(':');
      const maxPlayers = Number(capStr) === 4 ? 4 : 2;
      const first = list[0];
      open.push({
        queueKey: key,
        gameType,
        maxPlayers,
        filledSeats: list.length,
        seatsLeft: Math.max(1, maxPlayers - list.length),
        hostName: (first && first.displayName) || 'Player',
        hostCountry: (first && first.country) || { code: 'ALL', flag: '🌍', name: 'Global', nameEn: 'Global' },
        createdAt: (first && first.joinedAt) || Date.now()
      });
    }
    open.sort((a, b) => a.seatsLeft - b.seatsLeft || b.filledSeats - a.filledSeats);
    return open.slice(0, 10);
  }

  createGameInstance(gameType, seatsSocketIds, prevGame = null) {
    if (gameType === 'latsh') {
      return createLatshGame(seatsSocketIds, prevGame);
    }
    if (gameType === 'pinakol') {
      return createPinakolGame(seatsSocketIds, prevGame);
    }
    return createBasraGame(seatsSocketIds[0], seatsSocketIds[1]);
  }

  /**
   * إنشاء طاولة جديدة (إما ممتلئة وجاهزة للبدء، أو طاولة خاصة برابط دعوة تنتظر انضمام اللاعبين)
   */
  createTable({ gameType, maxPlayers, players = [], isFriendMatch = false, isPrivateLink = false, preferredCode = null }) {
    const g = String(gameType || 'latsh').toLowerCase();
    const cap = this.normalizeMaxPlayers(g, maxPlayers);
    const tableId = `card_${crypto.randomBytes(6).toString('hex')}`;
    let inviteCode = null;
    if (isPrivateLink) {
      const cleanPref = preferredCode
        ? String(preferredCode).trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10)
        : '';
      if (cleanPref.length >= 4 && !this.tablesByCode.has(cleanPref)) {
        inviteCode = cleanPref;
      } else {
        do {
          inviteCode = generateInviteCode();
        } while (this.tablesByCode.has(inviteCode));
      }
    }

    const table = {
      tableId,
      inviteCode,
      gameType: g,
      maxPlayers: cap,
      isFriendMatch: Boolean(isFriendMatch),
      isPrivateLink: Boolean(isPrivateLink),
      players: players.map((p) => ({ ...p })), // index 0..cap-1
      status: players.length >= cap ? 'playing' : 'waiting',
      game: null,
      rematchVotes: new Set(),
      emptySince: null,
      createdAt: Date.now()
    };

    if (table.status === 'playing') {
      table.game = this.createGameInstance(
        g,
        table.players.map((p) => p.socketId),
        null
      );
    }

    this.tables.set(tableId, table);
    if (inviteCode) this.tablesByCode.set(inviteCode, tableId);
    for (const p of table.players) {
      this.socketToTable.set(p.socketId, tableId);
    }
    return table;
  }

  /**
   * إنشاء طاولة خاصة برابط دعوة (?shadda=CODE) — أو إعادة فتح غرفة محفوظة بنفس الكود للمسجّلين!
   */
  createPrivateLinkTable(gameType, maxPlayers, hostMeta, preferredCode = null) {
    this.pruneExpiredEmptyPrivateTables();
    const g = String(gameType || 'latsh').toLowerCase();
    if (!this.isValidGameType(g)) {
      return { ok: false, errorEn: 'Invalid Shadda game.', errorAr: 'لعبة شدّة غير صالحة.' };
    }
    const cleanPref = preferredCode
      ? String(preferredCode).trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10)
      : '';
    if (cleanPref.length >= 4 && this.tablesByCode.has(cleanPref)) {
      const existing = this.tables.get(this.tablesByCode.get(cleanPref));
      if (existing && existing.status === 'waiting') {
        return this.joinPrivateLinkTable(cleanPref, hostMeta);
      }
      if (existing && existing.status === 'playing') {
        return {
          ok: false,
          errorEn: 'This saved room is currently in an active round.',
          errorAr: 'هذه الغرفة المحفوظة تلعب جولة الآن بالفعل.'
        };
      }
    }

    this.removeFromAllQueues(hostMeta.socketId);
    const table = this.createTable({
      gameType: g,
      maxPlayers,
      players: [hostMeta],
      isFriendMatch: false,
      isPrivateLink: true,
      preferredCode: cleanPref || null
    });
    return { ok: true, started: false, table };
  }

  pruneExpiredEmptyPrivateTables() {
    const now = Date.now();
    const TTL_MS = 10 * 60 * 1000; // إبقاء رابط الدعوة الخاص صالحاً لمدة 10 دقائق حتى لو غادر المنشئ مؤقتاً لإرساله
    for (const [tid, tbl] of this.tables.entries()) {
      if (tbl.status === 'waiting' && tbl.players.length === 0 && tbl.emptySince && now - tbl.emptySince > TTL_MS) {
        if (tbl.inviteCode) this.tablesByCode.delete(tbl.inviteCode);
        this.tables.delete(tid);
      }
    }
  }

  /**
   * الانضمام إلى طاولة خاصة عبر رمز الدعوة (?shadda=CODE)
   */
  joinPrivateLinkTable(rawCode, playerMeta) {
    this.pruneExpiredEmptyPrivateTables();
    const code = String(rawCode || '').trim().toUpperCase();
    const tid = this.tablesByCode.get(code);
    const table = tid ? this.tables.get(tid) : null;
    if (!table) {
      return {
        ok: false,
        errorEn: 'Invite link expired or table not found.',
        errorAr: 'رابط الدعوة منتهي أو الطاولة غير موجودة.'
      };
    }
    if (table.players.some((p) => p.socketId === playerMeta.socketId)) {
      return { ok: true, started: table.status === 'playing', table };
    }
    if (table.status !== 'waiting' || table.players.length >= table.maxPlayers) {
      return {
        ok: false,
        errorEn: 'This Shadda table is already full.',
        errorAr: 'طاولة الشدّة ممتلئة بالفعل.'
      };
    }

    this.removeFromAllQueues(playerMeta.socketId);
    table.emptySince = null;
    table.players.push({ ...playerMeta });
    this.socketToTable.set(playerMeta.socketId, table.tableId);

    if (table.players.length >= table.maxPlayers) {
      table.status = 'playing';
      table.game = this.createGameInstance(
        table.gameType,
        table.players.map((p) => p.socketId),
        null
      );
      return { ok: true, started: true, table };
    }

    return { ok: true, started: false, table };
  }

  /**
   * مطابقة عشوائية مع غرباء (ثنائي 2P أو رباعي 4P)
   */
  enqueueOrMatch(gameType, maxPlayers, playerMeta) {
    // توافق مع الاستدعاء القديم (gameType, playerMeta)
    let cap = maxPlayers;
    let meta = playerMeta;
    if (typeof maxPlayers === 'object' && maxPlayers !== null) {
      meta = maxPlayers;
      cap = 2;
    }

    const g = String(gameType || '').toLowerCase();
    if (!this.isValidGameType(g)) {
      return { ok: false, errorEn: 'Invalid Shadda game.', errorAr: 'لعبة شدّة غير صالحة.' };
    }
    const maxP = this.normalizeMaxPlayers(g, cap);
    this.removeFromAllQueues(meta.socketId);

    const qKey = `${g}:${maxP}`;
    const queue = this.queues.get(qKey) || [];
    queue.push({ ...meta, joinedAt: Date.now() });

    if (queue.length >= maxP) {
      const group = queue.splice(0, maxP);
      if (queue.length) this.queues.set(qKey, queue);
      else this.queues.delete(qKey);
      const table = this.createTable({
        gameType: g,
        maxPlayers: maxP,
        players: group,
        isFriendMatch: false,
        isPrivateLink: false
      });
      return { ok: true, matched: true, table };
    }

    this.queues.set(qKey, queue);
    return { ok: true, matched: false, gameType: g, maxPlayers: maxP, waitingCount: queue.length };
  }

  getTableForSocket(socketId) {
    const tid = this.socketToTable.get(socketId);
    return tid ? this.tables.get(tid) || null : null;
  }

  leaveTable(socketId) {
    this.removeFromAllQueues(socketId);
    const tid = this.socketToTable.get(socketId);
    if (!tid) return null;
    const table = this.tables.get(tid);
    this.socketToTable.delete(socketId);
    if (!table) return null;

    // إذا كانت الطاولة لا تزال في انتظار اللاعبين، نحذف اللاعب المغادر فقط؛
    // وإذا كانت طاولة رابط دعوة خاص، نُبقي الرابط صالحاً لمدة 10 دقائق (حتى لا ينتهي عند ذهاب المنشئ لواتساب لإرسال الرابط!)
    if (table.status === 'waiting') {
      table.players = table.players.filter((p) => p.socketId !== socketId);
      if (table.players.length === 0) {
        if (table.isPrivateLink && table.inviteCode) {
          table.emptySince = Date.now();
          this.pruneExpiredEmptyPrivateTables();
          return { tableId: tid, destroyed: false, waitingUpdated: false, table, remainingSocketIds: [] };
        }
        if (table.inviteCode) this.tablesByCode.delete(table.inviteCode);
        this.tables.delete(tid);
        return { tableId: tid, destroyed: true, remainingSocketIds: [] };
      }
      return {
        tableId: tid,
        destroyed: false,
        waitingUpdated: true,
        table,
        remainingSocketIds: table.players.map((p) => p.socketId)
      };
    }

    // أثناء اللعب: نغلق الطاولة ونُبلغ باقي اللاعبين
    const remainingSocketIds = table.players
      .map((p) => p.socketId)
      .filter((sid) => sid !== socketId);

    for (const sid of remainingSocketIds) {
      this.socketToTable.delete(sid);
    }
    if (table.inviteCode) this.tablesByCode.delete(table.inviteCode);
    this.tables.delete(tid);
    return { tableId: tid, destroyed: true, table, remainingSocketIds };
  }

  handleAction(socketId, action = {}) {
    const table = this.getTableForSocket(socketId);
    if (!table || table.status !== 'playing' || !table.game) {
      return { ok: false, errorEn: 'Table is not active yet.', errorAr: 'الطاولة لم تبدأ بعد.' };
    }

    let res = { errorEn: 'Invalid action.', errorAr: 'حركة غير صالحة.' };
    const { gameType, game } = table;

    if (gameType === 'latsh') {
      if (action.kind === 'choose_trump') {
        res = chooseLatshTrump(game, socketId, action.suit);
      } else if (action.kind === 'play_card') {
        res = playLatshCard(game, socketId, action.cardId);
      }
    } else if (gameType === 'pinakol') {
      if (action.kind === 'draw') {
        res = drawPinakolCard(game, socketId, action.source);
      } else if (action.kind === 'meld') {
        res = meldPinakolCards(game, socketId, action.cardIds);
      } else if (action.kind === 'discard') {
        res = discardPinakolCard(game, socketId, action.cardId);
      }
    } else if (gameType === 'basra') {
      if (action.kind === 'play_card') {
        const bRes = playBasraCard(game, socketId, action.cardId);
        res = bRes.error ? { errorEn: bRes.error, errorAr: bRes.error } : { ok: true };
      }
    }

    if (res.errorEn || res.errorAr) {
      return { ok: false, errorEn: res.errorEn || res.errorAr, errorAr: res.errorAr || res.errorEn };
    }
    return { ok: true, table };
  }

  requestRematch(socketId) {
    const table = this.getTableForSocket(socketId);
    if (!table || table.status !== 'playing') return { ok: false };
    table.rematchVotes.add(socketId);
    const allAgreed = table.players.every((p) => table.rematchVotes.has(p.socketId));
    if (allAgreed) {
      table.rematchVotes.clear();
      table.game = this.createGameInstance(
        table.gameType,
        table.players.map((p) => p.socketId),
        table.game
      );
      return { ok: true, started: true, table };
    }
    return {
      ok: true,
      started: false,
      otherSocketIds: table.players.map((p) => p.socketId).filter((id) => id !== socketId),
      votesCount: table.rematchVotes.size,
      needed: table.players.length
    };
  }

  buildWaitingPayload(table) {
    return {
      tableId: table.tableId,
      inviteCode: table.inviteCode,
      gameType: table.gameType,
      maxPlayers: table.maxPlayers,
      status: 'waiting',
      players: table.players.map((p) => ({
        displayName: p.displayName,
        country: p.country
      }))
    };
  }

  buildStateForSeat(table, seatIdx) {
    const me = table.players[seatIdx];
    const opp = table.players[(seatIdx + 1) % table.players.length];
    let gameState = null;

    if (table.gameType === 'latsh') {
      gameState = buildLatshStateForSeat(table.game, seatIdx, table.players);
    } else if (table.gameType === 'pinakol') {
      gameState = buildPinakolStateForSeat(table.game, seatIdx, table.players);
    } else {
      const b = buildBasraPayload(table.game);
      const raw = seatIdx === 0 ? b.forP1 : b.forP2;
      const myPts = (raw.yourBasras || 0) * 10 + (raw.yourCaptured || 0);
      const oppPts = (raw.partnerBasras || 0) * 10 + (raw.partnerCaptured || 0);
      gameState = {
        ...raw,
        gameType: 'basra',
        numPlayers: 2,
        yourScore: table.game.finished ? (raw.scores && raw.scores[raw.yourSide]) || myPts : myPts,
        opponentScore: table.game.finished ? (raw.scores && raw.scores[raw.yourSide === 'P1' ? 'P2' : 'P1']) || oppPts : oppPts,
        phase: raw.finished ? 'round_over' : 'playing',
        otherSeats: [
          {
            seatIdx: seatIdx === 0 ? 1 : 0,
            displayName: opp.displayName,
            country: opp.country,
            isTurn: !raw.isYourTurn && !raw.finished,
            cardCount: raw.partnerHandCount ?? 0
          }
        ],
        roundWinner: raw.winner
          ? raw.winner === raw.yourSide
            ? 'you'
            : raw.winner === 'DRAW'
              ? 'draw'
              : 'opponent'
          : null,
        lastEventAr: raw.lastEventText || '',
        lastEventEn: raw.lastEventText || ''
      };
    }

    return {
      tableId: table.tableId,
      inviteCode: table.inviteCode,
      gameType: table.gameType,
      maxPlayers: table.maxPlayers,
      isFriendMatch: table.isFriendMatch,
      me: { displayName: me.displayName, country: me.country },
      opponent: { displayName: opp.displayName, country: opp.country },
      state: gameState
    };
  }

  createFriendInvite({ gameType, fromUserId, fromSocketId, fromName, fromCountry, toUserId }) {
    const g = String(gameType || 'latsh').toLowerCase();
    if (!this.isValidGameType(g)) return null;
    const inviteId = `inv_${crypto.randomBytes(6).toString('hex')}`;
    const inv = {
      inviteId,
      gameType: g,
      fromUserId,
      fromSocketId,
      fromName,
      fromCountry,
      toUserId,
      expiresAt: Date.now() + 2 * 60 * 1000
    };
    this.friendInvites.set(inviteId, inv);
    return inv;
  }

  consumeFriendInvite(inviteId, toUserId) {
    const inv = this.friendInvites.get(String(inviteId || ''));
    if (!inv || Date.now() > inv.expiresAt || inv.toUserId !== toUserId) {
      this.friendInvites.delete(String(inviteId || ''));
      return null;
    }
    this.friendInvites.delete(inv.inviteId);
    return inv;
  }
}

module.exports = { CardArenaManager, VALID_CARD_GAMES };
