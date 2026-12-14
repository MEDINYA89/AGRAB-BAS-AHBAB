'use strict';

/**
 * محرك لعبة «لطش / حكم» (Shadda Latsh / Tarneeb — يدعم اللعب الثنائي 2P والرباعي 4P بفريقين 2 ضد 2)
 * جميع الحقوق محفوظة © 2026 Aghrab Global — برمجة وتطوير معاذ مبارك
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

/**
 * @param {string[]} playerSocketIds - مصفوفة من 2 أو 4 لاعبين (في الرباعي: مقعد 0 و2 = فريق A، مقعد 1 و3 = فريق B)
 */
function createLatshGame(playerSocketIds, prevMatch = null) {
  // توافق مع الاستدعاء القديم (p1, p2)
  const seats = Array.isArray(playerSocketIds)
    ? playerSocketIds.slice()
    : [playerSocketIds, prevMatch];
  const prev = Array.isArray(playerSocketIds) ? prevMatch : null;

  const numPlayers = seats.length === 4 ? 4 : 2;
  const deck = createShuffledDeck();
  const hands = [];
  for (let i = 0; i < numPlayers; i += 1) {
    hands.push(sortHand(deck.splice(0, 13)));
  }

  const roundNumber = prev ? prev.roundNumber + 1 : 1;
  const starterIdx = (roundNumber - 1) % numPlayers;

  return {
    gameId: crypto.randomBytes(6).toString('hex'),
    gameType: 'latsh',
    numPlayers,
    seats, // index 0..numPlayers-1 -> socketId
    roundNumber,
    phase: 'choose_trump', // 'choose_trump' | 'playing' | 'round_over'
    trumpSuit: null,
    trumpChooserIdx: starterIdx,
    turnIdx: starterIdx,
    hands, // Array<Card[]>
    currentTrick: [], // [{ seatIdx, card }]
    lastTrick: null, // { cards: [{ seatIdx, card }], winnerIdx, winnerTeam }
    tricksWon: { teamA: 0, teamB: 0 }, // teamA = even seats (0, 2), teamB = odd seats (1, 3)
    matchScore: prev
      ? { teamA: prev.matchScore.teamA, teamB: prev.matchScore.teamB }
      : { teamA: 0, teamB: 0 },
    roundWinnerTeam: null, // 'teamA' | 'teamB'
    lastEventAr:
      numPlayers === 4
        ? 'جولة لطش رباعية جديدة (فريقان 2 ضد 2)! اختر نوع الحكم (♠ ♥ ♦ ♣).'
        : 'جولة لطش جديدة! اختر نوع الحكم (♠ ♥ ♦ ♣) لبدء اللعب.',
    lastEventEn:
      numPlayers === 4
        ? 'New 4-player Latsh round (2v2 Teams)! Pick the Trump suit (♠ ♥ ♦ ♣).'
        : 'New Latsh round! Choose the Trump suit (♠ ♥ ♦ ♣) to begin.'
  };
}

function teamOfSeat(seatIdx) {
  return seatIdx % 2 === 0 ? 'teamA' : 'teamB';
}

function getSeatIdx(game, socketId) {
  return game.seats.indexOf(socketId);
}

function chooseLatshTrump(game, socketId, suit) {
  const seatIdx = getSeatIdx(game, socketId);
  if (seatIdx === -1) return { errorAr: 'لست مشاركاً في هذه الطاولة.', errorEn: 'Not a player at this table.' };
  if (game.phase !== 'choose_trump') {
    return { errorAr: 'تم اختيار الحكم بالفعل.', errorEn: 'Trump suit was already chosen.' };
  }
  if (game.trumpChooserIdx !== seatIdx) {
    return { errorAr: 'بانتظار اللاعب البادئ لاختيار الحكم.', errorEn: 'Waiting for the starter to pick Trump.' };
  }
  if (!SUITS.includes(suit)) {
    return { errorAr: 'نوع حكم غير صالح.', errorEn: 'Invalid suit.' };
  }

  game.trumpSuit = suit;
  game.phase = 'playing';
  game.turnIdx = seatIdx;
  game.lastEventAr = `تم اعتماد الحكم (${suit})! ابدأ اللطشة الأولى.`;
  game.lastEventEn = `Trump set to (${suit})! Play the opening card.`;
  return { ok: true };
}

function playLatshCard(game, socketId, cardId) {
  const seatIdx = getSeatIdx(game, socketId);
  if (seatIdx === -1) return { errorAr: 'لست مشاركاً في هذه الطاولة.', errorEn: 'Not a player at this table.' };
  if (game.phase !== 'playing') {
    return { errorAr: 'اختر الحكم أولاً أو ابدأ جولة جديدة.', errorEn: 'Choose trump first or start a new round.' };
  }
  if (game.turnIdx !== seatIdx) {
    return { errorAr: 'ليس دورك الآن!', errorEn: 'Not your turn!' };
  }

  const hand = game.hands[seatIdx];
  const idx = hand.findIndex((c) => c.id === cardId);
  if (idx === -1) {
    return { errorAr: 'هذه الورقة ليست في يدك.', errorEn: 'Card not found in your hand.' };
  }

  const card = hand[idx];

  // إلزامية اتباع نوع الورقة المفتوحة (Follow Suit)
  if (game.currentTrick.length > 0) {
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
  game.currentTrick.push({ seatIdx, card });

  if (game.currentTrick.length < game.numPlayers) {
    game.turnIdx = (seatIdx + 1) % game.numPlayers;
    game.lastEventAr = `لُعبت الورقة ${card.id} — بانتظار اللاعب التالي.`;
    game.lastEventEn = `Played ${card.id} — next player's turn.`;
    return { ok: true };
  }

  // حسم اللطشة بين جميع أوراق الطاولة (2 أو 4)
  const leadSuit = game.currentTrick[0].card.suit;
  let best = game.currentTrick[0];
  for (let i = 1; i < game.currentTrick.length; i += 1) {
    const cur = game.currentTrick[i];
    const bestIsTrump = best.card.suit === game.trumpSuit;
    const curIsTrump = cur.card.suit === game.trumpSuit;
    if (curIsTrump && !bestIsTrump) {
      best = cur;
    } else if (curIsTrump && bestIsTrump && cur.card.power > best.card.power) {
      best = cur;
    } else if (!bestIsTrump && cur.card.suit === leadSuit && cur.card.power > best.card.power) {
      best = cur;
    }
  }

  const winnerIdx = best.seatIdx;
  const winnerTeam = teamOfSeat(winnerIdx);
  game.tricksWon[winnerTeam] += 1;
  game.lastTrick = {
    cards: game.currentTrick.slice(),
    winnerIdx,
    winnerTeam
  };
  game.currentTrick = [];
  game.turnIdx = winnerIdx;

  const cutWithTrump = best.card.suit === game.trumpSuit && leadSuit !== game.trumpSuit;
  game.lastEventAr = cutWithTrump
    ? `⚡ قطع بالحكم (${best.card.id}) وربح اللطشة!`
    : `✨ حُسمت اللطشة بورقة (${best.card.id}).`;
  game.lastEventEn = cutWithTrump
    ? `⚡ Trumped with ${best.card.id} and won the trick!`
    : `✨ Trick won with ${best.card.id}.`;

  // نهاية الجولة بعد 13 لطشة
  if (game.hands.every((h) => h.length === 0)) {
    game.phase = 'round_over';
    game.roundWinnerTeam = game.tricksWon.teamA >= game.tricksWon.teamB ? 'teamA' : 'teamB';
    game.matchScore.teamA += game.tricksWon.teamA;
    game.matchScore.teamB += game.tricksWon.teamB;
    game.lastEventAr = `🏆 انتهت الجولة ${game.roundNumber}! النتيجة: ${game.tricksWon.teamA} - ${game.tricksWon.teamB}`;
    game.lastEventEn = `🏆 Round ${game.roundNumber} finished! Tricks: ${game.tricksWon.teamA} - ${game.tricksWon.teamB}`;
  }

  return { ok: true };
}

function buildLatshStateForSeat(game, seatIdx, playersMeta = []) {
  const myTeam = teamOfSeat(seatIdx);
  const oppTeam = myTeam === 'teamA' ? 'teamB' : 'teamA';
  const myHand = game.hands[seatIdx] || [];
  const leadSuit = game.currentTrick.length > 0 ? game.currentTrick[0].card.suit : null;
  const mustFollowLead = Boolean(
    leadSuit && game.turnIdx === seatIdx && myHand.some((c) => c.suit === leadSuit)
  );

  const otherSeats = [];
  for (let offset = 1; offset < game.numPlayers; offset += 1) {
    const idx = (seatIdx + offset) % game.numPlayers;
    const meta = playersMeta[idx] || {};
    otherSeats.push({
      seatIdx: idx,
      displayName: meta.displayName || `Player ${idx + 1}`,
      country: meta.country || { flag: '🌍', nameEn: 'Worldwide', nameAr: 'العالم' },
      isTeammate: game.numPlayers === 4 && teamOfSeat(idx) === myTeam,
      isTurn: game.phase === 'playing' && game.turnIdx === idx,
      cardCount: (game.hands[idx] || []).length
    });
  }

  const labelSeat = (idx) => {
    if (idx === seatIdx) return { isMine: true, name: 'You', nameAr: 'أنت' };
    const m = playersMeta[idx] || {};
    return { isMine: false, name: m.displayName || `P${idx + 1}`, nameAr: m.displayName || `لاعب ${idx + 1}` };
  };

  return {
    gameId: game.gameId,
    gameType: 'latsh',
    numPlayers: game.numPlayers,
    mySeatIdx: seatIdx,
    myTeam,
    roundNumber: game.roundNumber,
    phase: game.phase,
    trumpSuit: game.trumpSuit,
    isYourTrumpChoice: game.phase === 'choose_trump' && game.trumpChooserIdx === seatIdx,
    isYourTurn: game.phase === 'playing' && game.turnIdx === seatIdx,
    yourHand: myHand.map((c) => ({
      ...c,
      playable:
        game.phase === 'playing' &&
        game.turnIdx === seatIdx &&
        (!mustFollowLead || c.suit === leadSuit)
    })),
    otherSeats,
    opponentCardCount: otherSeats[0] ? otherSeats[0].cardCount : 0,
    currentTrick: game.currentTrick.map((t) => ({
      ...labelSeat(t.seatIdx),
      seatIdx: t.seatIdx,
      card: t.card
    })),
    lastTrick: game.lastTrick
      ? {
          cards: game.lastTrick.cards.map((t) => ({ ...labelSeat(t.seatIdx), seatIdx: t.seatIdx, card: t.card })),
          youWon: game.lastTrick.winnerTeam === myTeam
        }
      : null,
    yourTricks: game.tricksWon[myTeam],
    opponentTricks: game.tricksWon[oppTeam],
    yourScore: game.matchScore[myTeam],
    opponentScore: game.matchScore[oppTeam],
    roundWinner: game.roundWinnerTeam
      ? game.roundWinnerTeam === myTeam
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
  buildLatshStateForSeat
};
