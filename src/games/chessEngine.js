'use strict';

/**
 * محرك لعبة الشطرنج الكامل (8x8) — التحقق الكامل من الحركات القانونية والكش وكش مات والتعادل
 * جميع الحقوق محفوظة © 2026 أغراب بس أحباب — برمجة وتطوير معاذ مبارك
 */

const crypto = require('crypto');

const INITIAL_BOARD = [
  ['bR', 'bN', 'bB', 'bQ', 'bK', 'bB', 'bN', 'bR'],
  ['bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP'],
  [null, null, null, null, null, null, null, null],
  [null, null, null, null, null, null, null, null],
  [null, null, null, null, null, null, null, null],
  [null, null, null, null, null, null, null, null],
  ['wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP'],
  ['wR', 'wN', 'wB', 'wQ', 'wK', 'wB', 'wN', 'wR']
];

function cloneBoard(b) {
  return b.map((row) => [...row]);
}

function inBounds(r, c) {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function colorOf(piece) {
  return piece ? piece[0] : null;
}

function typeOf(piece) {
  return piece ? piece[1] : null;
}

function opponent(color) {
  return color === 'w' ? 'b' : 'w';
}

function findKing(board, color) {
  const target = `${color}K`;
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      if (board[r][c] === target) return [r, c];
    }
  }
  return null;
}

function isSquareAttacked(board, targetR, targetC, byColor) {
  // هجوم البيدق
  const pawnRow = byColor === 'w' ? targetR + 1 : targetR - 1;
  if (inBounds(pawnRow, targetC - 1) && board[pawnRow][targetC - 1] === `${byColor}P`) return true;
  if (inBounds(pawnRow, targetC + 1) && board[pawnRow][targetC + 1] === `${byColor}P`) return true;

  // هجوم الحصان
  const knightOffsets = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1]
  ];
  for (const [dr, dc] of knightOffsets) {
    const r = targetR + dr;
    const c = targetC + dc;
    if (inBounds(r, c) && board[r][c] === `${byColor}N`) return true;
  }

  // هجوم الملك
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) continue;
      const r = targetR + dr;
      const c = targetC + dc;
      if (inBounds(r, c) && board[r][c] === `${byColor}K`) return true;
    }
  }

  // هجوم القلعة والوزير (أفقي وعمودي)
  const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of ortho) {
    let r = targetR + dr;
    let c = targetC + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (colorOf(p) === byColor && (typeOf(p) === 'R' || typeOf(p) === 'Q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  // هجوم الفيل والوزير (قطري)
  const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diag) {
    let r = targetR + dr;
    let c = targetC + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (colorOf(p) === byColor && (typeOf(p) === 'B' || typeOf(p) === 'Q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  return false;
}

function isInCheck(board, color) {
  const kingPos = findKing(board, color);
  if (!kingPos) return false;
  return isSquareAttacked(board, kingPos[0], kingPos[1], opponent(color));
}

function getPseudoMovesForSquare(board, r, c, castling) {
  const piece = board[r][c];
  if (!piece) return [];
  const color = colorOf(piece);
  const type = typeOf(piece);
  const enemy = opponent(color);
  const moves = [];

  if (type === 'P') {
    const dir = color === 'w' ? -1 : 1;
    const startRow = color === 'w' ? 6 : 1;
    if (inBounds(r + dir, c) && !board[r + dir][c]) {
      moves.push([r + dir, c]);
      if (r === startRow && !board[r + dir * 2][c]) {
        moves.push([r + dir * 2, c]);
      }
    }
    for (const dc of [-1, 1]) {
      const nr = r + dir;
      const nc = c + dc;
      if (inBounds(nr, nc) && board[nr][nc] && colorOf(board[nr][nc]) === enemy) {
        moves.push([nr, nc]);
      }
    }
  } else if (type === 'N') {
    const offsets = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1]
    ];
    for (const [dr, dc] of offsets) {
      const nr = r + dr;
      const nc = c + dc;
      if (inBounds(nr, nc) && colorOf(board[nr][nc]) !== color) {
        moves.push([nr, nc]);
      }
    }
  } else if (type === 'B' || type === 'R' || type === 'Q') {
    const dirs = [];
    if (type === 'B' || type === 'Q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
    if (type === 'R' || type === 'Q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        const p = board[nr][nc];
        if (!p) {
          moves.push([nr, nc]);
        } else {
          if (colorOf(p) === enemy) moves.push([nr, nc]);
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  } else if (type === 'K') {
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (inBounds(nr, nc) && colorOf(board[nr][nc]) !== color) {
          moves.push([nr, nc]);
        }
      }
    }
    // التبييت (Castling)
    const homeRow = color === 'w' ? 7 : 0;
    if (r === homeRow && c === 4 && castling && !isSquareAttacked(board, homeRow, 4, enemy)) {
      if (
        castling[`${color}K`] &&
        !board[homeRow][5] &&
        !board[homeRow][6] &&
        board[homeRow][7] === `${color}R` &&
        !isSquareAttacked(board, homeRow, 5, enemy) &&
        !isSquareAttacked(board, homeRow, 6, enemy)
      ) {
        moves.push([homeRow, 6]);
      }
      if (
        castling[`${color}Q`] &&
        !board[homeRow][3] &&
        !board[homeRow][2] &&
        !board[homeRow][1] &&
        board[homeRow][0] === `${color}R` &&
        !isSquareAttacked(board, homeRow, 3, enemy) &&
        !isSquareAttacked(board, homeRow, 2, enemy)
      ) {
        moves.push([homeRow, 2]);
      }
    }
  }

  return moves;
}

function applyRawMove(board, fromR, fromC, toR, toC) {
  const next = cloneBoard(board);
  const piece = next[fromR][fromC];
  const color = colorOf(piece);
  const type = typeOf(piece);
  const captured = next[toR][toC];

  next[toR][toC] = piece;
  next[fromR][fromC] = null;

  // ترقية البيدق تلقائياً إلى وزير عند الصف الأخير
  if (type === 'P' && (toR === 0 || toR === 7)) {
    next[toR][toC] = `${color}Q`;
  }

  // حركة القلعة أثناء التبييت
  if (type === 'K' && Math.abs(toC - fromC) === 2) {
    if (toC === 6) {
      next[fromR][5] = next[fromR][7];
      next[fromR][7] = null;
    } else if (toC === 2) {
      next[fromR][3] = next[fromR][0];
      next[fromR][0] = null;
    }
  }

  return { nextBoard: next, captured };
}

function getAllLegalMoves(board, color, castling) {
  const map = {}; // "r,c" -> [[nr,nc], ...]
  let total = 0;

  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      if (colorOf(board[r][c]) !== color) continue;
      const pseudo = getPseudoMovesForSquare(board, r, c, castling);
      const legal = [];
      for (const [nr, nc] of pseudo) {
        const { nextBoard } = applyRawMove(board, r, c, nr, nc);
        if (!isInCheck(nextBoard, color)) {
          legal.push([nr, nc]);
          total += 1;
        }
      }
      if (legal.length > 0) {
        map[`${r},${c}`] = legal;
      }
    }
  }

  return { map, total };
}

function createChessGame(whiteSocketId, blackSocketId) {
  const board = cloneBoard(INITIAL_BOARD);
  const castling = { wK: true, wQ: true, bK: true, bQ: true };
  const legal = getAllLegalMoves(board, 'w', castling);

  return {
    gameId: crypto.randomBytes(6).toString('hex'),
    board,
    players: { w: whiteSocketId, b: blackSocketId },
    turn: 'w',
    castling,
    captured: { w: [], b: [] }, // القطع التي أسرها كل لاعب
    lastMove: null,
    inCheck: null,
    winner: null,
    winReason: null,
    finished: false,
    legalMoves: legal.map
  };
}

function makeChessMove(game, socketId, move) {
  if (!game || game.finished) return { error: 'انتهت لعبة الشطرنج.' };

  const myColor = game.players.w === socketId ? 'w' : game.players.b === socketId ? 'b' : null;
  if (!myColor) return { error: 'غير مصرح لك باللعب.' };

  // الاستسلام
  if (move && move.resign) {
    game.finished = true;
    game.winner = opponent(myColor);
    game.winReason = 'resign';
    game.legalMoves = {};
    return { ok: true };
  }

  if (game.turn !== myColor) return { error: 'ليس دورك الآن!' };

  const from = move && move.from;
  const to = move && move.to;
  if (!Array.isArray(from) || !Array.isArray(to) || from.length !== 2 || to.length !== 2) {
    return { error: 'حركة غير صالحة.' };
  }

  const [fr, fc] = from.map(Number);
  const [tr, tc] = to.map(Number);
  const allowed = game.legalMoves[`${fr},${fc}`] || [];
  const isLegal = allowed.some(([r, c]) => r === tr && c === tc);
  if (!isLegal) return { error: 'حركة غير قانونية في الشطرنج.' };

  const movingPiece = game.board[fr][fc];
  const { nextBoard, captured } = applyRawMove(game.board, fr, fc, tr, tc);
  game.board = nextBoard;
  game.lastMove = { from: [fr, fc], to: [tr, tc] };

  if (captured) {
    game.captured[myColor].push(captured);
  }

  // تحديث حقوق التبييت
  if (movingPiece === 'wK') { game.castling.wK = false; game.castling.wQ = false; }
  if (movingPiece === 'bK') { game.castling.bK = false; game.castling.bQ = false; }
  if (fr === 7 && fc === 7) game.castling.wK = false;
  if (fr === 7 && fc === 0) game.castling.wQ = false;
  if (fr === 0 && fc === 7) game.castling.bK = false;
  if (fr === 0 && fc === 0) game.castling.bQ = false;
  if (tr === 7 && tc === 7) game.castling.wK = false;
  if (tr === 7 && tc === 0) game.castling.wQ = false;
  if (tr === 0 && tc === 7) game.castling.bK = false;
  if (tr === 0 && tc === 0) game.castling.bQ = false;

  const nextTurn = opponent(myColor);
  game.turn = nextTurn;
  const nextInCheck = isInCheck(game.board, nextTurn);
  game.inCheck = nextInCheck ? nextTurn : null;

  const nextLegal = getAllLegalMoves(game.board, nextTurn, game.castling);
  game.legalMoves = nextLegal.map;

  if (nextLegal.total === 0) {
    game.finished = true;
    if (nextInCheck) {
      game.winner = myColor;
      game.winReason = 'checkmate';
    } else {
      game.winner = 'DRAW';
      game.winReason = 'stalemate';
    }
  }

  return { ok: true };
}

function buildChessPayload(game) {
  const base = {
    gameId: game.gameId,
    type: 'chess',
    board: game.board.map((r) => [...r]),
    turn: game.turn,
    lastMove: game.lastMove,
    inCheck: game.inCheck,
    captured: { w: [...game.captured.w], b: [...game.captured.b] },
    winner: game.winner,
    winReason: game.winReason,
    finished: game.finished
  };

  return {
    forW: {
      ...base,
      yourColor: 'w',
      isYourTurn: !game.finished && game.turn === 'w',
      legalMoves: !game.finished && game.turn === 'w' ? game.legalMoves : {}
    },
    forB: {
      ...base,
      yourColor: 'b',
      isYourTurn: !game.finished && game.turn === 'b',
      legalMoves: !game.finished && game.turn === 'b' ? game.legalMoves : {}
    },
    wSocketId: game.players.w,
    bSocketId: game.players.b
  };
}

module.exports = {
  createChessGame,
  makeChessMove,
  buildChessPayload
};
