'use strict';

/**
 * محرك لعبة الشدّة الثنائية العربية — «الباصرة (Basra — 52 ورقة)»
 * الخادم يحتفظ بالكومة وأوراق كل لاعب بسرية تامة لمنع الغش
 * جميع الحقوق محفوظة © 2026 أغراب بس أحباب — برمجة وتطوير معاذ مبارك
 */

const crypto = require('crypto');

const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = [
  { label: 'A', num: 1 },
  { label: '2', num: 2 },
  { label: '3', num: 3 },
  { label: '4', num: 4 },
  { label: '5', num: 5 },
  { label: '6', num: 6 },
  { label: '7', num: 7 },
  { label: '8', num: 8 },
  { label: '9', num: 9 },
  { label: '10', num: 10 },
  { label: 'J', num: 11 },
  { label: 'Q', num: 12 },
  { label: 'K', num: 13 }
];

function createShuffledDeck() {
  const deck = [];
  let seq = 0;
  for (const suit of SUITS) {
    for (const r of RANKS) {
      deck.push({
        id: `${r.label}${suit}_${seq++}`,
        rank: r.label,
        num: r.num,
        suit,
        red: suit === '♥' || suit === '♦'
      });
    }
  }
  // Fisher-Yates shuffle باستخدام crypto.randomInt لعدالة مطلقة
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

/**
 * إيجاد كل أوراق الطاولة التي يمكن التقاطها بالورقة الملعوبة (المطابقة + مجموع الأرقام 1..10)
 */
function findCapturableCards(card, table) {
  if (!table.length) return { captured: [], isJackSweep: false };

  // الولد (J) أو سبعة الديمون (7♦ الكومي) يأكل كل الطاولة
  const isJack = card.rank === 'J';
  const isSevenDiamonds = card.rank === '7' && card.suit === '♦';
  if (isJack || isSevenDiamonds) {
    return {
      captured: [...table],
      isJackSweep: isJack && !isSevenDiamonds
    };
  }

  const capturedIds = new Set();

  // 1. الأوراق المطابقة تماماً للرتبة
  for (const tc of table) {
    if (tc.rank === card.rank) {
      capturedIds.add(tc.id);
    }
  }

  // 2. مجموعات الأرقام (للأوراق الرقمية 1..10 فقط)
  if (card.num <= 10) {
    const numericRemaining = table.filter((tc) => tc.num <= 10 && !capturedIds.has(tc.id));
    const n = numericRemaining.length;
    const used = new Set();

    // نبحث عن مجموعات غير متداخلة مجموعها يساوي card.num (بحجم 2 أو 3 أوراق)
    for (let i = 0; i < n; i += 1) {
      if (used.has(i)) continue;
      for (let j = i + 1; j < n; j += 1) {
        if (used.has(j)) continue;
        if (numericRemaining[i].num + numericRemaining[j].num === card.num) {
          used.add(i);
          used.add(j);
          capturedIds.add(numericRemaining[i].id);
          capturedIds.add(numericRemaining[j].id);
          break;
        }
      }
    }

    // فحص ثلاثيات متبقية
    for (let i = 0; i < n; i += 1) {
      if (used.has(i)) continue;
      for (let j = i + 1; j < n; j += 1) {
        if (used.has(j)) continue;
        for (let k = j + 1; k < n; k += 1) {
          if (used.has(k)) continue;
          if (numericRemaining[i].num + numericRemaining[j].num + numericRemaining[k].num === card.num) {
            used.add(i);
            used.add(j);
            used.add(k);
            capturedIds.add(numericRemaining[i].id);
            capturedIds.add(numericRemaining[j].id);
            capturedIds.add(numericRemaining[k].id);
            break;
          }
        }
      }
    }
  }

  return {
    captured: table.filter((tc) => capturedIds.has(tc.id)),
    isJackSweep: false
  };
}

function createBasraGame(p1SocketId, p2SocketId) {
  const deck = createShuffledDeck();

  // توزيع 4 أوراق على الطاولة (مع تجنب وضع J على الطاولة في البداية)
  const table = [];
  while (table.length < 4 && deck.length > 0) {
    const c = deck.pop();
    if (c.rank === 'J' && deck.length > 10) {
      deck.unshift(c);
    } else {
      table.push(c);
    }
  }

  const hands = {
    P1: deck.splice(-4),
    P2: deck.splice(-4)
  };

  return {
    gameId: crypto.randomBytes(6).toString('hex'),
    deck,
    table,
    players: { P1: p1SocketId, P2: p2SocketId },
    hands,
    capturedCount: { P1: 0, P2: 0 },
    basras: { P1: 0, P2: 0 },
    lastCapturer: null,
    turn: 'P1',
    roundNumber: 1,
    lastEventText: '🃏 بدأت لعبة الشدّة (الباصرة)! وزّعت 4 أوراق لكل لاعب و4 على الطاولة.',
    winner: null,
    scores: { P1: 0, P2: 0 },
    finished: false
  };
}

function playBasraCard(game, socketId, cardId) {
  if (!game || game.finished) return { error: 'انتهت لعبة الشدّة.' };
  const side = game.players.P1 === socketId ? 'P1' : game.players.P2 === socketId ? 'P2' : null;
  if (!side) return { error: 'غير مصرح لك باللعب.' };
  if (game.turn !== side) return { error: 'ليس دورك الآن!' };

  const hand = game.hands[side];
  const cardIdx = hand.findIndex((c) => c.id === cardId);
  if (cardIdx === -1) return { error: 'هذه الورقة غير موجودة في يدك.' };

  const [played] = hand.splice(cardIdx, 1);
  const { captured, isJackSweep } = findCapturableCards(played, game.table);

  const playerLabel = side === 'P1' ? 'اللاعب 1' : 'اللاعب 2';

  if (captured.length > 0) {
    const capturedIds = new Set(captured.map((c) => c.id));
    game.table = game.table.filter((c) => !capturedIds.has(c.id));
    game.capturedCount[side] += captured.length + 1;
    game.lastCapturer = side;

    // باصرة! عند تنظيف الطاولة بالكامل (بغير الولد J)
    if (game.table.length === 0 && !isJackSweep) {
      game.basras[side] += 1;
      game.lastEventText = `🔥 باصرة (+10 نقاط)! التقط ${playerLabel} كل الطاولة بورقة ${played.rank}${played.suit}`;
    } else if (isJackSweep) {
      game.lastEventText = `🃏 لعب ${playerLabel} الولد (${played.rank}${played.suit}) ومسح ${captured.length} أوراق!`;
    } else {
      game.lastEventText = `✨ التقط ${playerLabel} ${captured.length} أوراق باستخدام ${played.rank}${played.suit}`;
    }
  } else {
    game.table.push(played);
    game.lastEventText = `⬇️ أنزل ${playerLabel} ورقة ${played.rank}${played.suit} على الطاولة.`;
  }

  // التبديل للدور التالي
  game.turn = side === 'P1' ? 'P2' : 'P1';

  // إذا فرغت أيدي اللاعبين
  if (game.hands.P1.length === 0 && game.hands.P2.length === 0) {
    if (game.deck.length >= 8) {
      game.hands.P1 = game.deck.splice(-4);
      game.hands.P2 = game.deck.splice(-4);
      game.roundNumber += 1;
      game.lastEventText += ` — تم توزيع الجولة ${game.roundNumber} (متبقي في الكومة: ${game.deck.length})`;
    } else {
      // نهاية اللعبة: آخر من التقط يأخذ الأوراق المتبقية على الطاولة
      if (game.table.length > 0 && game.lastCapturer) {
        game.capturedCount[game.lastCapturer] += game.table.length;
        game.table = [];
      }
      const p1Bonus = game.capturedCount.P1 > game.capturedCount.P2 ? 30 : 0;
      const p2Bonus = game.capturedCount.P2 > game.capturedCount.P1 ? 30 : 0;
      game.scores = {
        P1: p1Bonus + game.basras.P1 * 10,
        P2: p2Bonus + game.basras.P2 * 10
      };
      if (game.scores.P1 > game.scores.P2) game.winner = 'P1';
      else if (game.scores.P2 > game.scores.P1) game.winner = 'P2';
      else game.winner = 'DRAW';
      game.finished = true;
      game.lastEventText = '🏆 انتهت جميع أوراق الشدّة! تم احتساب النقاط النهائية.';
    }
  }

  return { ok: true };
}

function buildBasraPayload(game) {
  const base = {
    gameId: game.gameId,
    type: 'basra',
    table: game.table.map((c) => ({ ...c })),
    deckRemaining: game.deck.length,
    roundNumber: game.roundNumber,
    lastEventText: game.lastEventText,
    finished: game.finished,
    winner: game.winner
  };

  return {
    forP1: {
      ...base,
      yourSide: 'P1',
      isYourTurn: !game.finished && game.turn === 'P1',
      yourHand: game.hands.P1.map((c) => ({ ...c })),
      partnerHandCount: game.hands.P2.length,
      yourCaptured: game.capturedCount.P1,
      partnerCaptured: game.capturedCount.P2,
      yourBasras: game.basras.P1,
      partnerBasras: game.basras.P2,
      yourScore: game.scores.P1,
      partnerScore: game.scores.P2
    },
    forP2: {
      ...base,
      yourSide: 'P2',
      isYourTurn: !game.finished && game.turn === 'P2',
      yourHand: game.hands.P2.map((c) => ({ ...c })),
      partnerHandCount: game.hands.P1.length,
      yourCaptured: game.capturedCount.P2,
      partnerCaptured: game.capturedCount.P1,
      yourBasras: game.basras.P2,
      partnerBasras: game.basras.P1,
      yourScore: game.scores.P2,
      partnerScore: game.scores.P1
    },
    p1SocketId: game.players.P1,
    p2SocketId: game.players.P2
  };
}

module.exports = {
  createBasraGame,
  playBasraCard,
  buildBasraPayload
};
