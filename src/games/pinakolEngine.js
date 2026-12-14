'use strict';

/**
 * محرك لعبة «بناكل / هاند» (Shadda Hand / Pinakol Rummy — يدعم اللعب الثنائي 2P والرباعي 4P بمجموعتين + 4 جوكر)
 * جميع الحقوق محفوظة © 2026 Aghrab Global — برمجة وتطوير معاذ مبارك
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

function createRummyDeck(deckCount = 1) {
  const deck = [];
  for (let d = 0; d < deckCount; d += 1) {
    const suffix = deckCount > 1 ? `_${d + 1}` : '';
    for (const suit of SUITS) {
      for (const r of RANKS) {
        deck.push({
          id: `${r.rank}${suit}${suffix}`,
          rank: r.rank,
          suit,
          val: r.val,
          points: r.points,
          isJoker: false,
          isRed: suit === '♥' || suit === '♦'
        });
      }
    }
    deck.push({ id: `JOKER1${suffix}`, rank: '🃏', suit: '★', val: 0, points: 25, isJoker: true, isRed: true });
    deck.push({ id: `JOKER2${suffix}`, rank: '🃏', suit: '★', val: 0, points: 25, isJoker: true, isRed: false });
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
  const suitOrder = { '♠': 0, '♥': 1, '♣': 2, '♦': 3, '★': 4 };
  return hand.sort((a, b) => {
    if (suitOrder[a.suit] !== suitOrder[b.suit]) return suitOrder[a.suit] - suitOrder[b.suit];
    return a.val - b.val;
  });
}

function isValidMeld(cards) {
  if (!Array.isArray(cards) || cards.length < 3) return { valid: false };
  const jokers = cards.filter((c) => c.isJoker);
  const normals = cards.filter((c) => !c.isJoker);
  if (normals.length === 0) return { valid: false };

  // Set (3–4 same rank, different suits)
  if (cards.length <= 4) {
    const rank = normals[0].rank;
    const allSameRank = normals.every((c) => c.rank === rank);
    const uniqueSuits = new Set(normals.map((c) => c.suit));
    if (allSameRank && uniqueSuits.size === normals.length) {
      return { valid: true, kind: 'set' };
    }
  }

  // Run (3+ consecutive same suit, Ace low or high, jokers fill gaps)
  const suit = normals[0].suit;
  if (normals.every((c) => c.suit === suit)) {
    const checkRunWithAce = (aceVal) => {
      const vals = normals.map((c) => (c.rank === 'A' ? aceVal : c.val)).sort((a, b) => a - b);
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

function createPinakolGame(playerSocketIds, prevMatch = null) {
  const seats = Array.isArray(playerSocketIds)
    ? playerSocketIds.slice()
    : [playerSocketIds, prevMatch];
  const prev = Array.isArray(playerSocketIds) ? prevMatch : null;

  const numPlayers = seats.length === 4 ? 4 : 2;
  const deck = createRummyDeck(numPlayers === 4 ? 2 : 1);
  const hands = [];
  const melds = [];
  for (let i = 0; i < numPlayers; i += 1) {
    hands.push(sortHand(deck.splice(0, 10)));
    melds.push([]);
  }
  const firstDiscard = deck.pop();
  const roundNumber = prev ? prev.roundNumber + 1 : 1;
  const starterIdx = (roundNumber - 1) % numPlayers;
  const matchScores = prev
    ? prev.matchScores.slice()
    : Array(numPlayers).fill(0);

  return {
    gameId: crypto.randomBytes(6).toString('hex'),
    gameType: 'pinakol',
    numPlayers,
    seats,
    roundNumber,
    phase: 'draw', // 'draw' | 'play' | 'round_over'
    turnIdx: starterIdx,
    stock: deck,
    discardPile: [firstDiscard],
    hands,
    melds,
    matchScores,
    roundWinnerIdx: null,
    lastEventAr:
      numPlayers === 4
        ? 'جولة بناكل رباعية جديدة (مجموعتا ورق + 4 جوكر)! اسحب ورقة للبدء.'
        : 'جولة بناكل جديدة! اسحب ورقة من الكومة أو الأرض للبدء.',
    lastEventEn:
      numPlayers === 4
        ? 'New 4-player Pinakol round (double deck + 4 Jokers)! Draw a card to begin.'
        : 'New Pinakol round! Draw from the deck or discard pile to start.'
  };
}

function getSeatIdx(game, socketId) {
  return game.seats.indexOf(socketId);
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
  const seatIdx = getSeatIdx(game, socketId);
  if (seatIdx === -1) return { errorAr: 'لست مشاركاً في هذه الطاولة.', errorEn: 'Not a player at this table.' };
  if (game.phase !== 'draw') {
    return { errorAr: 'لقد سحبت بالفعل — نزّل تشكيلة أو ارمِ ورقة.', errorEn: 'Already drawn — meld or discard a card.' };
  }
  if (game.turnIdx !== seatIdx) {
    return { errorAr: 'ليس دورك الآن!', errorEn: 'Not your turn!' };
  }

  let card = null;
  if (source === 'discard') {
    if (game.discardPile.length === 0) {
      return { errorAr: 'الأرض فارغة، اسحب من الكومة.', errorEn: 'Discard pile is empty, draw from deck.' };
    }
    card = game.discardPile.pop();
    game.lastEventAr = `أخذ ورقة من الأرض (${card.rank}${card.suit}).`;
    game.lastEventEn = `Picked up ${card.rank}${card.suit} from the table.`;
  } else {
    reshuffleDiscardIntoStockIfEmpty(game);
    if (game.stock.length === 0) {
      return finishByLowestDeadwood(game);
    }
    card = game.stock.pop();
    game.lastEventAr = 'سحب ورقة جديدة من الكومة.';
    game.lastEventEn = 'Drew a card from the deck.';
  }

  game.hands[seatIdx].push(card);
  sortHand(game.hands[seatIdx]);
  game.phase = 'play';
  return { ok: true };
}

function meldPinakolCards(game, socketId, cardIds) {
  const seatIdx = getSeatIdx(game, socketId);
  if (seatIdx === -1) return { errorAr: 'لست مشاركاً في هذه الطاولة.', errorEn: 'Not a player at this table.' };
  if (game.phase !== 'play' || game.turnIdx !== seatIdx) {
    return { errorAr: 'اسحب ورقة أولاً في دورك ثم نزّل التشكيلة.', errorEn: 'Draw first on your turn before melding.' };
  }
  if (!Array.isArray(cardIds) || cardIds.length < 3) {
    return { errorAr: 'التشكيلة تحتاج 3 أوراق على الأقل.', errorEn: 'Select at least 3 cards for a valid meld.' };
  }

  const hand = game.hands[seatIdx];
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

  const removeSet = new Set(uniqueIds);
  game.hands[seatIdx] = hand.filter((c) => !removeSet.has(c.id));
  game.melds[seatIdx].push({ kind: check.kind, cards: selected });

  const labels = selected.map((c) => (c.isJoker ? '🃏' : `${c.rank}${c.suit}`)).join(' ');
  game.lastEventAr = check.kind === 'set' ? `🔥 تم تنزيل مجموعة (${labels})!` : `🔥 تم تنزيل سيريا (${labels})!`;
  game.lastEventEn = check.kind === 'set' ? `🔥 Laid down a Set (${labels})!` : `🔥 Laid down a Run (${labels})!`;

  if (game.hands[seatIdx].length === 0) {
    return finishByHandOut(game, seatIdx);
  }
  return { ok: true };
}

function discardPinakolCard(game, socketId, cardId) {
  const seatIdx = getSeatIdx(game, socketId);
  if (seatIdx === -1) return { errorAr: 'لست مشاركاً في هذه الطاولة.', errorEn: 'Not a player at this table.' };
  if (game.phase !== 'play' || game.turnIdx !== seatIdx) {
    return { errorAr: 'اسحب ورقة أولاً في دورك ثم ارمِ ورقة.', errorEn: 'Draw a card first before discarding.' };
  }

  const hand = game.hands[seatIdx];
  const idx = hand.findIndex((c) => c.id === cardId);
  if (idx === -1) {
    return { errorAr: 'الورقة غير موجودة في يدك.', errorEn: 'Card not found in your hand.' };
  }

  const [card] = hand.splice(idx, 1);
  game.discardPile.push(card);

  if (hand.length === 0) {
    return finishByHandOut(game, seatIdx);
  }

  game.turnIdx = (seatIdx + 1) % game.numPlayers;
  game.phase = 'draw';
  game.lastEventAr = `رمى الورقة ${card.rank}${card.suit} — دور اللاعب التالي.`;
  game.lastEventEn = `Discarded ${card.rank}${card.suit} — next player's turn.`;
  return { ok: true };
}

function finishByHandOut(game, winnerIdx) {
  let gained = 0;
  for (let i = 0; i < game.numPlayers; i += 1) {
    if (i !== winnerIdx) gained += sumHandPoints(game.hands[i]);
  }
  gained = Math.max(10, gained);
  game.matchScores[winnerIdx] += gained;
  game.roundWinnerIdx = winnerIdx;
  game.phase = 'round_over';
  game.lastEventAr = `🏆 هاند! أغلق يده وفاز بالجولة (+${gained} نقطة)!`;
  game.lastEventEn = `🏆 Hand Out! Cleared hand and won +${gained} points!`;
  return { ok: true };
}

function finishByLowestDeadwood(game) {
  let bestIdx = 0;
  let bestPts = Infinity;
  let totalPts = 0;
  for (let i = 0; i < game.numPlayers; i += 1) {
    const pts = sumHandPoints(game.hands[i]);
    totalPts += pts;
    if (pts < bestPts) {
      bestPts = pts;
      bestIdx = i;
    }
  }
  const gained = Math.max(10, totalPts - bestPts);
  game.matchScores[bestIdx] += gained;
  game.roundWinnerIdx = bestIdx;
  game.phase = 'round_over';
  game.lastEventAr = `🏆 نفدت الكومة! فاز صاحب أقل نقاط متبقية (+${gained} نقطة).`;
  game.lastEventEn = `🏆 Deck empty! Lowest hand points wins (+${gained} pts).`;
  return { ok: true };
}

function buildPinakolStateForSeat(game, seatIdx, playersMeta = []) {
  const topDiscard = game.discardPile.length ? game.discardPile[game.discardPile.length - 1] : null;
  const otherSeats = [];
  const allMelds = [];

  for (let offset = 1; offset < game.numPlayers; offset += 1) {
    const idx = (seatIdx + offset) % game.numPlayers;
    const meta = playersMeta[idx] || {};
    otherSeats.push({
      seatIdx: idx,
      displayName: meta.displayName || `Player ${idx + 1}`,
      country: meta.country || { flag: '🌍', nameEn: 'Worldwide', nameAr: 'العالم' },
      isTurn: game.phase !== 'round_over' && game.turnIdx === idx,
      cardCount: (game.hands[idx] || []).length,
      score: game.matchScores[idx] || 0
    });
    for (const m of game.melds[idx] || []) {
      allMelds.push({ ...m, ownerName: meta.displayName || `P${idx + 1}`, isMine: false });
    }
  }
  for (const m of game.melds[seatIdx] || []) {
    allMelds.push({ ...m, ownerName: 'You', isMine: true });
  }

  const maxOppScore = otherSeats.reduce((mx, s) => Math.max(mx, s.score || 0), 0);

  return {
    gameId: game.gameId,
    gameType: 'pinakol',
    numPlayers: game.numPlayers,
    mySeatIdx: seatIdx,
    roundNumber: game.roundNumber,
    phase: game.phase,
    isYourTurn: game.phase !== 'round_over' && game.turnIdx === seatIdx,
    canDraw: game.phase === 'draw' && game.turnIdx === seatIdx,
    canPlayOrDiscard: game.phase === 'play' && game.turnIdx === seatIdx,
    stockRemaining: game.stock.length,
    topDiscard,
    yourHand: game.hands[seatIdx] || [],
    otherSeats,
    opponentCardCount: otherSeats[0] ? otherSeats[0].cardCount : 0,
    allMelds,
    yourScore: game.matchScores[seatIdx] || 0,
    opponentScore: maxOppScore,
    roundWinner:
      game.roundWinnerIdx !== null
        ? game.roundWinnerIdx === seatIdx
          ? 'you'
          : 'opponent'
        : null,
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
  buildPinakolStateForSeat
};
