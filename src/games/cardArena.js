'use strict';

/**
 * ساحة الشدّة العالمية (Card Arena Manager) — مطابقة غرباء + تحدّي الأصدقاء المتوافقين
 * يدعم 3 ألعاب بأسلوب جواكر: لطش (Latsh/Tarneeb) • بناكل (Pinakol/Hand) • باصرة (Basra)
 * جميع الحقوق محفوظة © 2026 Aghrab Global — برمجة وتطوير معاذ مبارك
 */

const crypto = require('crypto');
const {
  createLatshGame,
  chooseLatshTrump,
  playLatshCard,
  buildLatshStateForSide
} = require('./latshEngine');
const {
  createPinakolGame,
  drawPinakolCard,
  meldPinakolCards,
  discardPinakolCard,
  buildPinakolStateForSide
} = require('./pinakolEngine');
const {
  createBasraGame,
  playBasraCard,
  buildBasraPayload
} = require('./basraEngine');

const VALID_CARD_GAMES = new Set(['latsh', 'pinakol', 'basra']);

class CardArenaManager {
  constructor() {
    // gameType -> Array<{ socketId, ipHash, country, displayName, userId }>
    this.queues = {
      latsh: [],
      pinakol: [],
      basra: []
    };
    // tableId -> table
    this.tables = new Map();
    // socketId -> tableId
    this.socketToTable = new Map();
    // inviteId -> { inviteId, gameType, fromUserId, fromSocketId, fromName, fromCountry, toUserId, expiresAt }
    this.friendInvites = new Map();
  }

  isValidGameType(gameType) {
    return VALID_CARD_GAMES.has(String(gameType || '').toLowerCase());
  }

  removeFromAllQueues(socketId) {
    for (const key of Object.keys(this.queues)) {
      this.queues[key] = this.queues[key].filter((q) => q.socketId !== socketId);
    }
  }

  getQueueCounts() {
    return {
      latsh: this.queues.latsh.length,
      pinakol: this.queues.pinakol.length,
      basra: this.queues.basra.length,
      activeTables: this.tables.size
    };
  }

  createGameInstance(gameType, p1SocketId, p2SocketId, prevGame = null) {
    if (gameType === 'latsh') {
      return createLatshGame(p1SocketId, p2SocketId, prevGame);
    }
    if (gameType === 'pinakol') {
      return createPinakolGame(p1SocketId, p2SocketId, prevGame);
    }
    return createBasraGame(p1SocketId, p2SocketId);
  }

  createTable(gameType, p1Meta, p2Meta, isFriendMatch = false) {
    const tableId = `card_${crypto.randomBytes(6).toString('hex')}`;
    const game = this.createGameInstance(gameType, p1Meta.socketId, p2Meta.socketId, null);

    const table = {
      tableId,
      gameType,
      isFriendMatch: Boolean(isFriendMatch),
      p1: { ...p1Meta },
      p2: { ...p2Meta },
      game,
      rematchVotes: new Set(),
      createdAt: Date.now()
    };

    this.tables.set(tableId, table);
    this.socketToTable.set(p1Meta.socketId, tableId);
    this.socketToTable.set(p2Meta.socketId, tableId);
    return table;
  }

  enqueueOrMatch(gameType, playerMeta) {
    const g = String(gameType || '').toLowerCase();
    if (!this.isValidGameType(g)) {
      return { ok: false, errorEn: 'Invalid card game.', errorAr: 'لعبة شدّة غير صالحة.' };
    }
    this.removeFromAllQueues(playerMeta.socketId);

    const queue = this.queues[g];
    const oppIdx = queue.findIndex((entry) => entry.socketId !== playerMeta.socketId);
    if (oppIdx !== -1) {
      const [opponent] = queue.splice(oppIdx, 1);
      const table = this.createTable(g, opponent, playerMeta, false);
      return { ok: true, matched: true, table };
    }

    queue.push({ ...playerMeta, joinedAt: Date.now() });
    return { ok: true, matched: false, gameType: g };
  }

  getTableForSocket(socketId) {
    const tid = this.socketToTable.get(socketId);
    return tid ? this.tables.get(tid) || null : null;
  }

  getPartnerMeta(table, socketId) {
    if (!table) return null;
    if (table.p1.socketId === socketId) return table.p2;
    if (table.p2.socketId === socketId) return table.p1;
    return null;
  }

  leaveTable(socketId) {
    this.removeFromAllQueues(socketId);
    const tid = this.socketToTable.get(socketId);
    if (!tid) return null;
    const table = this.tables.get(tid);
    this.socketToTable.delete(socketId);
    if (!table) return null;

    const partner = this.getPartnerMeta(table, socketId);
    if (partner) {
      this.socketToTable.delete(partner.socketId);
    }
    this.tables.delete(tid);
    return { tableId: tid, table, partnerSocketId: partner ? partner.socketId : null };
  }

  handleAction(socketId, action = {}) {
    const table = this.getTableForSocket(socketId);
    if (!table) {
      return { ok: false, errorEn: 'You are not seated at a card table.', errorAr: 'أنت لست على طاولة شدّة حالياً.' };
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
    if (!table) return { ok: false };
    table.rematchVotes.add(socketId);
    if (table.rematchVotes.has(table.p1.socketId) && table.rematchVotes.has(table.p2.socketId)) {
      table.rematchVotes.clear();
      table.game = this.createGameInstance(table.gameType, table.p1.socketId, table.p2.socketId, table.game);
      return { ok: true, started: true, table };
    }
    return {
      ok: true,
      started: false,
      partnerSocketId: this.getPartnerMeta(table, socketId).socketId
    };
  }

  buildStateForSide(table, side) {
    const partner = side === 'p1' ? table.p2 : table.p1;
    const me = side === 'p1' ? table.p1 : table.p2;
    let gameState = null;

    if (table.gameType === 'latsh') {
      gameState = buildLatshStateForSide(table.game, side);
    } else if (table.gameType === 'pinakol') {
      gameState = buildPinakolStateForSide(table.game, side);
    } else {
      const b = buildBasraPayload(table.game);
      const raw = side === 'p1' ? b.forP1 : b.forP2;
      gameState = {
        ...raw,
        gameType: 'basra',
        phase: raw.winner ? 'round_over' : 'playing',
        roundWinner: raw.winner ? (raw.winner === raw.yourSide ? 'you' : raw.winner === 'draw' ? 'draw' : 'opponent') : null,
        lastEventAr: raw.lastAction,
        lastEventEn: raw.lastAction
      };
    }

    return {
      tableId: table.tableId,
      gameType: table.gameType,
      isFriendMatch: table.isFriendMatch,
      me: { displayName: me.displayName, country: me.country },
      opponent: { displayName: partner.displayName, country: partner.country },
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
