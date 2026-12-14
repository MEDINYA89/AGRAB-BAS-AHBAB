'use strict';

/**
 * محرك لعبة «لطش / حكم ثنائي» (Jawaker-style Tarneeb / Latsh 2-Player) — موثّق بالكامل في الخادم
 * جميع الحقوق محفوظة © 2026 Aghrab Global — برمجة وتطوير معاذ مبارك
 *
 * القواعد:
 * - 52 ورقة: لكل لاعب 13 ورقة في الجولة (جولة سريعة وممتعة من 13 لطشة)
 * - مرحلة اختيار الحكم (Trump Suit): يختار اللاعب البادئ نوع الحكم (♠ ♥ ♦ ♣) من أوراقه
 * - التزام النوع إلزامي (Follow Suit): إذا كان لديك من نوع الورقة المفتوحة يجب اللعب منها
 * - إذا لم يكن لديك، يمكنك القطع بورقة حكم (Trump) أو رمي أي ورقة
 * - الفائز بأكبر عدد لطشات من 13 يكسب نقاط الفارق + نقاطه التراكمية
 */

const crypto = require('crypto');

const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = [
  { rank: '2', power: 2 },
  { rank: '3', power: 3 },
  { rank: '4', power: 4 },
  { rank: '5', power: 5 },
  { rank: '6', power: 6 },
  { rank: '7', power: 7 },
  { rank: '8', power: 8 },
  { rank: '9', power: 9 },
  { rank: '10', power: 10 },
  { rank: 'J', power: 11 },
  { rank: 'Q', power: 12 },
  { rank: 'K', power: 13 },
  { rank: 'A', power: 14 }
];

function createShuffledDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const r of RANKS) {
      deck.push({
        id: `${r.rank}${suit}`,
        rank: r.rank,
        suit,
        power: r.power,
        isRed: suit === '♥' || suit === '♦'
      });
    }
  }
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

function sortHand(hand) {
  const suitOrder = { '♠': 0, '♥': 1, '♣': 2, '♦': 3 };
  return hand.sort((a, b) => {
    if (suitOrder[a.suit] !== suitOrder[b.suit]) {
      return suitOrder[a.suit] - suitOrder[b.suit];
    }
    return b.power - a.power;
  });
}

function createLatshGame(p1SocketId, p2SocketId, prevMatch = null) {
  const deck = createShuffledDeck();
  const hand1 = sortHand(deck.splice(0, 13));
  const hand2 = sortHand(deck.splice(0, 13));
  const roundNumber = prevMatch ? prevMatch.roundNumber + 1 : 1;
  const starter = roundNumber % 2 === 1 ? 'p1' : 'p2';

  return {
    gameId: crypto.randomBytes(6).toString('hex'),
    gameType: 'latsh',
    players: { p1: p1SocketId, p2: p2SocketId },
    roundNumber,
    phase: 'choose_trump', // 'choose_trump' | 'playing' | 'round_over'
    trumpSuit: null,
    trumpChooser: starter,
    turn: starter,
    hands: { p1: hand1, p2: hand2 },
    currentTrick: [], // [{ side, card }]
    lastTrick: null, // { cards: [{ side, card }], winnerSide }
    tricksWon: { p1: 0, p2: 0 },
    matchScore: prevMatch
      ? { p1: prevMatch.matchScore.p1, p2: prevMatch.matchScore.p2 }
      : { p1: 0, p2: 0 },
    roundWinner: null, // 'p1' | 'p2'
    lastEventAr: 'جولة جديدة! اختر نوع الحكم (♠ ♥ ♦ ♣) لبدء اللطش.',
    lastEventEn: 'New round! Choose the Trump suit (♠ ♥ ♦ ♣) to begin.'
  };
}

function getSide(game, socketId) {
  if (game.players.p1 === socketId) return 'p1';
  if (game.players.p2 === socketId) return 'p2';
  return null;
}

function chooseLatshTrump(game, socketId, suit) {
  const side = getSide(game, socketId);
  if (!side) return { errorAr: 'لست مشاركاً في هذه الطاولة.', errorEn: 'Not a player at this table.' };
  if (game.phase !== 'choose_trump') {
    return { errorAr: 'تم اختيار الحكم بالفعل.', errorEn: 'Trump suit was already chosen.' };
  }
  if (game.trumpChooser !== side) {
    return { errorAr: 'بانتظار الخصم لاختيار الحكم.', errorEn: 'Waiting for opponent to pick Trump.' };
  }
  if (!SUITS.includes(suit)) {
    return { errorAr: 'نوع حكم غير صالح.', errorEn: 'Invalid suit.' };
  }

  game.trumpSuit = suit;
  game.phase = 'playing';
  game.turn = side;
  game.lastEventAr = `تم اعتماد الحكم (${suit})! ابدأ اللطشة الأولى.`;
  game.lastEventEn = `Trump set to (${suit})! Play the opening card.`;
  return { ok: true };
}

function playLatshCard(game, socketId, cardId) {
  const side = getSide(game, socketId);
  if (!side) return { errorAr: 'لست مشاركاً في هذه الطاولة.', errorEn: 'Not a player at this table.' };
  if (game.phase !== 'playing') {
    return { errorAr: 'اختر الحكم أولاً أو ابدأ جولة جديدة.', errorEn: 'Choose trump first or start a new round.' };
  }
  if (game.turn !== side) {
    return { errorAr: 'ليس دورك الآن!', errorEn: 'Not your turn!' };
  }

  const hand = game.hands[side];
  const idx = hand.findIndex((c) => c.id === cardId);
  if (idx === -1) {
    return { errorAr: 'هذه الورقة ليست في يدك.', errorEn: 'Card not found in your hand.' };
  }

  const card = hand[idx];

  // تطبيق قاعدة الالتزام بنوع الورقة المفتوحة (Follow Suit)
  if (game.currentTrick.length === 1) {
    const leadSuit = game.currentTrick[0].card.suit;
    const hasLeadSuit = hand.some((c) => c.suit === leadSuit);
    if (hasLeadSuit && card.suit !== leadSuit) {
      return {
        errorAr: `يجب الالتزام بلعب ورقة من نوع (${leadSuit}) ما دمت تملكها!`,
        errorEn: `You must follow the lead suit (${leadSuit})!`
      };
    }
  }

  hand.splice(idx, 1);
  game.currentTrick.push({ side, card });

  const otherSide = side === 'p1' ? 'p2' : 'p1';

  if (game.currentTrick.length === 1) {
    game.turn = otherSide;
    game.lastEventAr = `لُعبت الورقة ${card.id} — بانتظار رد الخصم.`;
    game.lastEventEn = `Played ${card.id} — waiting for opponent.`;
    return { ok: true };
  }

  // حسم اللطشة بين الورقتين
  const [first, second] = game.currentTrick;
  const leadSuit = first.card.suit;
  let winnerSide = first.side;

  if (second.card.suit === first.card.suit) {
    if (second.card.power > first.card.power) {
      winnerSide = second.side;
    }
  } else if (second.card.suit === game.trumpSuit) {
    winnerSide = second.side;
  }

  game.tricksWon[winnerSide] += 1;
  game.lastTrick = {
    cards: [first, second],
    winnerSide
  };
  game.currentTrick = [];
  game.turn = winnerSide;

  const cutWithTrump = second.card.suit === game.trumpSuit && leadSuit !== game.trumpSuit;
  game.lastEventAr = cutWithTrump
    ? `⚡ قطع بالحكم (${second.card.id}) وربح اللطشة!`
    : `✨ حُسمت اللطشة (${first.card.id} مقابل ${second.card.id}).`;
  game.lastEventEn = cutWithTrump
    ? `⚡ Trumped with ${second.card.id} and won the trick!`
    : `✨ Trick won (${first.card.id} vs ${second.card.id}).`;

  // هل انتهت جميع الـ 13 لطشة؟
  if (game.hands.p1.length === 0 && game.hands.p2.length === 0) {
    game.phase = 'round_over';
    game.roundWinner = game.tricksWon.p1 > game.tricksWon.p2 ? 'p1' : 'p2';
    game.matchScore.p1 += game.tricksWon.p1;
    game.matchScore.p2 += game.tricksWon.p2;
    game.lastEventAr = `🏆 انتهت الجولة ${game.roundNumber}! النتيجة: ${game.tricksWon.p1} - ${game.tricksWon.p2}`;
    game.lastEventEn = `🏆 Round ${game.roundNumber} finished! Tricks: ${game.tricksWon.p1} - ${game.tricksWon.p2}`;
  }

  return { ok: true };
}

function buildLatshStateForSide(game, side) {
  const other = side === 'p1' ? 'p2' : 'p1';
  const myHand = game.hands[side];
  const leadSuit = game.currentTrick.length === 1 ? game.currentTrick[0].card.suit : null;
  const mustFollowLead = Boolean(
    leadSuit && game.turn === side && myHand.some((c) => c.suit === leadSuit)
  );

  return {
    gameId: game.gameId,
    gameType: 'latsh',
    roundNumber: game.roundNumber,
    phase: game.phase,
    trumpSuit: game.trumpSuit,
    isYourTrumpChoice: game.phase === 'choose_trump' && game.trumpChooser === side,
    isYourTurn: game.phase === 'playing' && game.turn === side,
    yourHand: myHand.map((c) => ({
      ...c,
      playable:
        game.phase === 'playing' &&
        game.turn === side &&
        (!mustFollowLead || c.suit === leadSuit)
    })),
    opponentCardCount: game.hands[other].length,
    currentTrick: game.currentTrick.map((t) => ({
      isMine: t.side === side,
      card: t.card
    })),
    lastTrick: game.lastTrick
      ? {
          cards: game.lastTrick.cards.map((t) => ({ isMine: t.side === side, card: t.card })),
          youWon: game.lastTrick.winnerSide === side
        }
      : null,
    yourTricks: game.tricksWon[side],
    opponentTricks: game.tricksWon[other],
    yourScore: game.matchScore[side],
    opponentScore: game.matchScore[other],
    roundWinner: game.roundWinner
      ? game.roundWinner === side
        ? 'you'
        : 'opponent'
      : null,
    lastEventAr: game.lastEventAr,
    lastEventEn: game.lastEventEn
  };
}

module.exports = {
  SUITS,
  createLatshGame,
  chooseLatshTrump,
  playLatshCard,
  buildLatshStateForSide
};
