'use strict';

/**
 * محرك لعبة «بناكل / هاند ثنائي» (Jawaker-style Hand / Pinakol Rummy 2-Player) — موثّق بالكامل في الخادم
 * جميع الحقوق محفوظة © 2026 Aghrab Global — برمجة وتطوير معاذ مبارك
 *
 * القواعد (بأسلوب جواكر الكلاسيكي السريع):
 * - 54 ورقة (52 ورقة + 2 جوكر 🃏)
 * - لكل لاعب 10 أوراق، وورقة مكشوفة على الأرض (Discard) والباقي في كومة السحب (Stock)
 * - دورك يتكون من:
 *   1) سحب ورقة من الكومة أو أخذ الورقة المكشوفة من الأرض
 *   2) (اختياري) تنزيل تشكيلة (3 أوراق فأكثر: نفس الرقم بأنواع مختلفة «مجموعة» أو متتالية من نفس النوع «سيريا»، والجوكر يكمل أي ورقة!)
 *   3) رمي ورقة على الأرض لإنهاء الدور — وإذا فرغت يدك تماماً تفوز بالجولة وتحصل على نقاط الأوراق المتبقية في يد الخصم!
 */

const crypto = require('crypto');

const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = [
  { rank: 'A', val: 1, points: 11 },
  { rank: '2', val: 2, points: 2 },
  { rank: '3', val: 3, points: 3 },
  { rank: '4', val: 4, points: 4 },
  { rank: '5', val: 5, points: 5 },
  { rank: '6', val: 6, points: 6 },
  { rank: '7', val: 7, points: 7 },
  { rank: '8', val: 8, points: 8 },
  { rank: '9', val: 9, points: 9 },
  { rank: '10', val: 10, points: 10 },
  { rank: 'J', val: 11, points: 10 },
  { rank: 'Q', val: 12, points: 10 },
  { rank: 'K', val: 13, points: 10 }
];

function createRummyDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const r of RANKS) {
      deck.push({
        id: `${r.rank}${suit}`,
        rank: r.rank,
        suit,
        val: r.val,
        points: r.points,
        isJoker: false,
        isRed: suit === '♥' || suit === '♦'
      });
    }
  }
  deck.push({ id: 'JOKER1', rank: '🃏', suit: '★', val: 0, points: 25, isJoker: true, isRed: true });
  deck.push({ id: 'JOKER2', rank: '🃏', suit: '★', val: 0, points: 25, isJoker: true, isRed: false });

  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

function sortHand(hand) {
  const suitOrder = { '♠': 0, '♥': 1, '♣': 2, '♦': 3, '★': 4 };
  return hand.sort((a, b) => {
    if (suitOrder[a.suit] !== suitOrder[b.suit]) return suitOrder[a.suit] - suitOrder[b.suit];
    return a.val - b.val;
  });
}

/**
 * التحقق من صحة تشكيلة (مجموعة Set أو سيريا Run) مع دعم كامل للجوكر
 */
function isValidMeld(cards) {
  if (!Array.isArray(cards) || cards.length < 3) return { valid: false };
  const jokers = cards.filter((c) => c.isJoker);
  const normals = cards.filter((c) => !c.isJoker);

  if (normals.length === 0) return { valid: false };

  // 1) فحص «المجموعة» (Set): 3 أو 4 أوراق بنفس الرقم وأنواع مختلفة
  if (cards.length <= 4) {
    const rank = normals[0].rank;
    const allSameRank = normals.every((c) => c.rank === rank);
    const uniqueSuits = new Set(normals.map((c) => c.suit));
    if (allSameRank && uniqueSuits.size === normals.length) {
      return { valid: true, kind: 'set' };
    }
  }

  // 2) فحص «السيريا / المتتالية» (Run): نفس النوع وأرقام متتالية (مع قبول A كـ 1 أو 14 مثل Q-K-A)
  const suit = normals[0].suit;
  if (normals.every((c) => c.suit === suit)) {
    const checkRunWithAce = (aceVal) => {
      const vals = normals.map((c) => (c.rank === 'A' ? aceVal : c.val)).sort((a, b) => a - b);
      // ممنوع تكرار نفس الرقم في السيريا
      for (let i = 1; i < vals.length; i += 1) {
        if (vals[i] === vals[i - 1]) return false;
      }
      let gaps = 0;
      for (let i = 1; i < vals.length; i += 1) {
        gaps += vals[i] - vals[i - 1] - 1;
      }
      return gaps <= jokers.length;
    };

    if (checkRunWithAce(1) || checkRunWithAce(14)) {
      return { valid: true, kind: 'run' };
    }
  }

  return { valid: false };
}

function sumHandPoints(hand) {
  return hand.reduce((acc, c) => acc + (c.points || 0), 0);
}

function createPinakolGame(p1SocketId, p2SocketId, prevMatch = null) {
  const deck = createRummyDeck();
  const hand1 = sortHand(deck.splice(0, 10));
  const hand2 = sortHand(deck.splice(0, 10));
  const firstDiscard = deck.pop();
  const roundNumber = prevMatch ? prevMatch.roundNumber + 1 : 1;
  const starter = roundNumber % 2 === 1 ? 'p1' : 'p2';

  return {
    gameId: crypto.randomBytes(6).toString('hex'),
    gameType: 'pinakol',
    players: { p1: p1SocketId, p2: p2SocketId },
    roundNumber,
    phase: 'draw', // 'draw' | 'play' | 'round_over'
    turn: starter,
    stock: deck,
    discardPile: [firstDiscard],
    hands: { p1: hand1, p2: hand2 },
    melds: { p1: [], p2: [] }, // Array<{ kind: 'set'|'run', cards: Card[] }>
    matchScore: prevMatch
      ? { p1: prevMatch.matchScore.p1, p2: prevMatch.matchScore.p2 }
      : { p1: 0, p2: 0 },
    roundWinner: null,
    lastEventAr: 'جولة بناكل جديدة! اسحب ورقة من الكومة أو الأرض للبدء.',
    lastEventEn: 'New Pinakol round! Draw from the deck or discard pile to start.'
  };
}

function getSide(game, socketId) {
  if (game.players.p1 === socketId) return 'p1';
  if (game.players.p2 === socketId) return 'p2';
  return null;
}

function reshuffleDiscardIntoStockIfEmpty(game) {
  if (game.stock.length > 0 || game.discardPile.length <= 1) return;
  const top = game.discardPile.pop();
  while (game.discardPile.length > 0) {
    game.stock.push(game.discardPile.pop());
  }
  for (let i = game.stock.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = game.stock[i];
    game.stock[i] = game.stock[j];
    game.stock[j] = tmp;
  }
  game.discardPile = [top];
}

function drawPinakolCard(game, socketId, source) {
  const side = getSide(game, socketId);
  if (!side) return { errorAr: 'لست مشاركاً في هذه الطاولة.', errorEn: 'Not a player at this table.' };
  if (game.phase !== 'draw') {
    return { errorAr: 'لقد سحبت بالفعل — نزّل تشكيلة أو ارمِ ورقة.', errorEn: 'Already drawn — meld or discard a card.' };
  }
  if (game.turn !== side) {
    return { errorAr: 'ليس دورك الآن!', errorEn: 'Not your turn!' };
  }

  let card = null;
  if (source === 'discard') {
    if (game.discardPile.length === 0) {
      return { errorAr: 'الأرض فارغة، اسحب من الكومة.', errorEn: 'Discard pile is empty, draw from deck.' };
    }
    card = game.discardPile.pop();
    game.lastEventAr = `أخذ ورقة من الأرض (${card.id}).`;
    game.lastEventEn = `Picked up ${card.id} from the table.`;
  } else {
    reshuffleDiscardIntoStockIfEmpty(game);
    if (game.stock.length === 0) {
      return finishByLowestDeadwood(game);
    }
    card = game.stock.pop();
    game.lastEventAr = 'سحب ورقة جديدة من الكومة.';
    game.lastEventEn = 'Drew a card from the deck.';
  }

  game.hands[side].push(card);
  sortHand(game.hands[side]);
  game.phase = 'play';
  return { ok: true };
}

function meldPinakolCards(game, socketId, cardIds) {
  const side = getSide(game, socketId);
  if (!side) return { errorAr: 'لست مشاركاً في هذه الطاولة.', errorEn: 'Not a player at this table.' };
  if (game.phase !== 'play' || game.turn !== side) {
    return { errorAr: 'اسحب ورقة أولاً في دورك ثم نزّل التشكيلة.', errorEn: 'Draw first on your turn before melding.' };
  }
  if (!Array.isArray(cardIds) || cardIds.length < 3) {
    return { errorAr: 'التشكيلة تحتاج 3 أوراق على الأقل.', errorEn: 'Select at least 3 cards for a valid meld.' };
  }

  const hand = game.hands[side];
  const uniqueIds = Array.from(new Set(cardIds.map(String)));
  const selected = [];
  for (const id of uniqueIds) {
    const found = hand.find((c) => c.id === id);
    if (!found) {
      return { errorAr: 'بعض الأوراق المختارة غير موجودة في يدك.', errorEn: 'Some selected cards are not in your hand.' };
    }
    selected.push(found);
  }

  const check = isValidMeld(selected);
  if (!check.valid) {
    return {
      errorAr: 'تشكيلة غير صحيحة! يجب أن تكون 3+ بنفس الرقم (أنواع مختلفة) أو متتالية من نفس النوع.',
      errorEn: 'Invalid meld! Pick 3–4 of a kind (different suits) or 3+ consecutive same-suit cards.'
    };
  }

  // إزالة الأوراق المنزّلة من اليد ووضعها على الطاولة
  const removeSet = new Set(uniqueIds);
  game.hands[side] = hand.filter((c) => !removeSet.has(c.id));
  game.melds[side].push({ kind: check.kind, cards: selected });

  game.lastEventAr = check.kind === 'set'
    ? `🔥 تم تنزيل مجموعة (${selected.map((c) => c.id).join(' ')})!`
    : `🔥 تم تنزيل سيريا (${selected.map((c) => c.id).join(' ')})!`;
  game.lastEventEn = check.kind === 'set'
    ? `🔥 Laid down a Set (${selected.map((c) => c.id).join(' ')})!`
    : `🔥 Laid down a Run (${selected.map((c) => c.id).join(' ')})!`;

  // إذا فرغت اليد تماماً بالتنزيل -> فوز فوري (إغلاق هاند!)
  if (game.hands[side].length === 0) {
    return finishByHandOut(game, side);
  }

  return { ok: true };
}

function discardPinakolCard(game, socketId, cardId) {
  const side = getSide(game, socketId);
  if (!side) return { errorAr: 'لست مشاركاً في هذه الطاولة.', errorEn: 'Not a player at this table.' };
  if (game.phase !== 'play' || game.turn !== side) {
    return { errorAr: 'اسحب ورقة أولاً في دورك ثم ارمِ ورقة.', errorEn: 'Draw a card first before discarding.' };
  }

  const hand = game.hands[side];
  const idx = hand.findIndex((c) => c.id === cardId);
  if (idx === -1) {
    return { errorAr: 'الورقة غير موجودة في يدك.', errorEn: 'Card not found in your hand.' };
  }

  const [card] = hand.splice(idx, 1);
  game.discardPile.push(card);

  if (hand.length === 0) {
    return finishByHandOut(game, side);
  }

  const other = side === 'p1' ? 'p2' : 'p1';
  game.turn = other;
  game.phase = 'draw';
  game.lastEventAr = `رمى الورقة ${card.id} — الآن دور الطرف الآخر.`;
  game.lastEventEn = `Discarded ${card.id} — opponent's turn.`;
  return { ok: true };
}

function finishByHandOut(game, winnerSide) {
  const loserSide = winnerSide === 'p1' ? 'p2' : 'p1';
  const gained = Math.max(10, sumHandPoints(game.hands[loserSide]));
  game.matchScore[winnerSide] += gained;
  game.roundWinner = winnerSide;
  game.phase = 'round_over';
  game.lastEventAr = `🏆 هاند! أغلق يده وفاز بالجولة (+${gained} نقطة)!`;
  game.lastEventEn = `🏆 Hand Out! Cleared hand and won +${gained} points!`;
  return { ok: true };
}

function finishByLowestDeadwood(game) {
  const p1Left = sumHandPoints(game.hands.p1);
  const p2Left = sumHandPoints(game.hands.p2);
  const winnerSide = p1Left <= p2Left ? 'p1' : 'p2';
  const gained = Math.abs(p1Left - p2Left) || 10;
  game.matchScore[winnerSide] += gained;
  game.roundWinner = winnerSide;
  game.phase = 'round_over';
  game.lastEventAr = `🏆 نفدت الكومة! فاز صاحب أقل نقاط متبقية (+${gained} نقطة).`;
  game.lastEventEn = `🏆 Deck empty! Lowest hand points wins (+${gained} pts).`;
  return { ok: true };
}

function buildPinakolStateForSide(game, side) {
  const other = side === 'p1' ? 'p2' : 'p1';
  const topDiscard = game.discardPile.length ? game.discardPile[game.discardPile.length - 1] : null;
  return {
    gameId: game.gameId,
    gameType: 'pinakol',
    roundNumber: game.roundNumber,
    phase: game.phase,
    isYourTurn: game.phase !== 'round_over' && game.turn === side,
    canDraw: game.phase === 'draw' && game.turn === side,
    canPlayOrDiscard: game.phase === 'play' && game.turn === side,
    stockRemaining: game.stock.length,
    topDiscard,
    yourHand: game.hands[side],
    opponentCardCount: game.hands[other].length,
    yourMelds: game.melds[side],
    opponentMelds: game.melds[other],
    yourScore: game.matchScore[side],
    opponentScore: game.matchScore[other],
    roundWinner: game.roundWinner ? (game.roundWinner === side ? 'you' : 'opponent') : null,
    lastEventAr: game.lastEventAr,
    lastEventEn: game.lastEventEn
  };
}

module.exports = {
  isValidMeld,
  createPinakolGame,
  drawPinakolCard,
  meldPinakolCards,
  discardPinakolCard,
  buildPinakolStateForSide
};
