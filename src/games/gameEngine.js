'use strict';

const crypto = require('crypto');
const { WOULD_YOU_RATHER, ICEBREAKERS } = require('./prompts');
const { createChessGame, makeChessMove, buildChessPayload } = require('./chessEngine');
const { createBasraGame, playBasraCard, buildBasraPayload } = require('./basraEngine');

function randomId() {
  return crypto.randomBytes(6).toString('hex');
}

function pickRandom(arr, lastIndex = -1) {
  if (arr.length <= 1) return { item: arr[0], idx: 0 };
  let idx = Math.floor(Math.random() * arr.length);
  if (idx === lastIndex) {
    idx = (idx + 1) % arr.length;
  }
  return { item: arr[idx], idx };
}

class GameEngine {
  constructor() {
    // roomId -> { rps, wyr, ttt, c4, lastWyrIdx, lastIceIdx }
    this.roomGames = new Map();
  }

  getState(roomId) {
    let state = this.roomGames.get(roomId);
    if (!state) {
      state = {
        rps: null,
        wyr: null,
        ttt: null,
        c4: null,
        chess: null,
        basra: null,
        lastWyrIdx: -1,
        lastIceIdx: -1
      };
      this.roomGames.set(roomId, state);
    }
    return state;
  }

  clearRoom(roomId) {
    this.roomGames.delete(roomId);
  }

  // --- 1. سؤال كسر الجليد ---
  triggerIcebreaker(roomId) {
    const state = this.getState(roomId);
    const { item, idx } = pickRandom(ICEBREAKERS, state.lastIceIdx);
    state.lastIceIdx = idx;
    const arText = typeof item === 'string' ? item : item.ar;
    const enText = typeof item === 'string' ? item : item.en;
    return {
      gameId: randomId(),
      type: 'icebreaker',
      title: '💡 سؤال لكسر الجليد',
      titleEn: '💡 Icebreaker Question',
      question: arText,
      questionEn: enText
    };
  }

  // --- 2. لعبة لو خيروك التفاعلية بالتصويت ---
  startWouldYouRather(roomId) {
    const state = this.getState(roomId);
    const { item, idx } = pickRandom(WOULD_YOU_RATHER, state.lastWyrIdx);
    state.lastWyrIdx = idx;
    const gameId = randomId();
    state.wyr = {
      gameId,
      prompt: item.prompt,
      optionA: item.optionA,
      optionB: item.optionB,
      votes: {} // socketId -> 'A' | 'B'
    };
    return {
      gameId,
      type: 'wyr',
      title: '🎲 لعبة لو خيروك',
      titleEn: '🎲 Would You Rather',
      prompt: item.prompt,
      promptEn: item.promptEn || 'Would you rather:',
      optionA: item.optionA,
      optionB: item.optionB,
      optionAEn: item.optionAEn || item.optionA,
      optionBEn: item.optionBEn || item.optionB
    };
  }

  voteWouldYouRather(roomId, socketId, partnerId, gameId, choice) {
    const state = this.getState(roomId);
    if (!state.wyr || state.wyr.gameId !== gameId) return { error: 'انتهت هذه الجولة.' };
    if (!['A', 'B'].includes(choice)) return { error: 'اختيار غير صالح.' };

    state.wyr.votes[socketId] = choice;

    if (state.wyr.votes[partnerId]) {
      const myChoice = state.wyr.votes[socketId];
      const partnerChoice = state.wyr.votes[partnerId];
      const matched = myChoice === partnerChoice;
      const optionMap = { A: state.wyr.optionA, B: state.wyr.optionB };

      return {
        resolved: true,
        gameId,
        forMe: {
          yourChoice: optionMap[myChoice],
          partnerChoice: optionMap[partnerChoice],
          matched,
          summary: matched ? '✨ توافق رائع! اخترتما نفس الإجابة!' : '⚡ اختلفت آراؤكما! فرصة رائعة للنقاش.'
        },
        forPartner: {
          yourChoice: optionMap[partnerChoice],
          partnerChoice: optionMap[myChoice],
          matched,
          summary: matched ? '✨ توافق رائع! اخترتما نفس الإجابة!' : '⚡ اختلفت آراؤكما! فرصة رائعة للنقاش.'
        }
      };
    }

    return { resolved: false, gameId };
  }

  // --- 3. لعبة حجر ورقة مقص ---
  startRPS(roomId) {
    const state = this.getState(roomId);
    const gameId = randomId();
    state.rps = {
      gameId,
      moves: {} // socketId -> 'rock' | 'paper' | 'scissors'
    };
    return {
      gameId,
      type: 'rps',
      title: '✊✋✌️ تحدي حجر ورقة مقص'
    };
  }

  playRPS(roomId, socketId, partnerId, gameId, choice) {
    const state = this.getState(roomId);
    if (!state.rps || state.rps.gameId !== gameId) return { error: 'انتهت جولة حجر ورقة مقص.' };
    if (!['rock', 'paper', 'scissors'].includes(choice)) return { error: 'حركة غير صالحة.' };

    state.rps.moves[socketId] = choice;

    if (state.rps.moves[partnerId]) {
      const myMove = state.rps.moves[socketId];
      const partnerMove = state.rps.moves[partnerId];
      const labels = { rock: 'حجر ✊', paper: 'ورقة ✋', scissors: 'مقص ✌️' };

      let meStatus = 'draw';
      let partnerStatus = 'draw';
      let meText = 'تعادل! 🤝';
      let partnerText = 'تعادل! 🤝';

      if (myMove !== partnerMove) {
        const iWon =
          (myMove === 'rock' && partnerMove === 'scissors') ||
          (myMove === 'paper' && partnerMove === 'rock') ||
          (myMove === 'scissors' && partnerMove === 'paper');
        meStatus = iWon ? 'win' : 'lose';
        partnerStatus = iWon ? 'lose' : 'win';
        meText = iWon ? 'أنت الفائز! 🎉' : 'فاز الطرف الآخر! 😅';
        partnerText = iWon ? 'فاز الطرف الآخر! 😅' : 'أنت الفائز! 🎉';
      }

      state.rps = null;
      return {
        resolved: true,
        gameId,
        forMe: {
          yourMove: labels[myMove],
          partnerMove: labels[partnerMove],
          status: meStatus,
          outcome: meText
        },
        forPartner: {
          yourMove: labels[partnerMove],
          partnerMove: labels[myMove],
          status: partnerStatus,
          outcome: partnerText
        }
      };
    }

    return { resolved: false, gameId };
  }

  // --- 4. لعبة إكس أو (Tic-Tac-Toe 3x3) ---
  startTicTacToe(roomId, starterSocketId, partnerSocketId) {
    const state = this.getState(roomId);
    const gameId = randomId();
    state.ttt = {
      gameId,
      board: Array(9).fill(null),
      players: { X: starterSocketId, O: partnerSocketId },
      turn: 'X',
      winner: null,
      winLine: null,
      finished: false
    };
    return this.buildTicTacToePayload(state.ttt);
  }

  playTicTacToe(roomId, socketId, gameId, cellIndex) {
    const state = this.getState(roomId);
    const g = state.ttt;
    if (!g || g.gameId !== gameId) return { error: 'انتهت لعبة إكس أو.' };
    if (g.finished) return { error: 'انتهت هذه الجولة بالفعل.' };

    const symbol = g.players.X === socketId ? 'X' : g.players.O === socketId ? 'O' : null;
    if (!symbol) return { error: 'غير مصرح لك باللعب في هذه الغرفة.' };
    if (g.turn !== symbol) return { error: 'ليس دورك الآن!' };

    const idx = Number(cellIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx > 8 || g.board[idx] !== null) {
      return { error: 'هذه الخانة غير متاحة.' };
    }

    g.board[idx] = symbol;

    const winLines = [
      [0, 1, 2],
      [3, 4, 5],
      [6, 7, 8],
      [0, 3, 6],
      [1, 4, 7],
      [2, 5, 8],
      [0, 4, 8],
      [2, 4, 6]
    ];

    for (const line of winLines) {
      const [a, b, c] = line;
      if (g.board[a] && g.board[a] === g.board[b] && g.board[a] === g.board[c]) {
        g.winner = symbol;
        g.winLine = line;
        g.finished = true;
        break;
      }
    }

    if (!g.finished && g.board.every((cell) => cell !== null)) {
      g.winner = 'DRAW';
      g.finished = true;
    }

    if (!g.finished) {
      g.turn = symbol === 'X' ? 'O' : 'X';
    }

    return { ok: true, payload: this.buildTicTacToePayload(g) };
  }

  buildTicTacToePayload(g) {
    const base = {
      gameId: g.gameId,
      type: 'ttt',
      board: [...g.board],
      turn: g.turn,
      winner: g.winner,
      winLine: g.winLine,
      finished: g.finished
    };
    return {
      forX: { ...base, yourSymbol: 'X', isYourTurn: !g.finished && g.turn === 'X' },
      forO: { ...base, yourSymbol: 'O', isYourTurn: !g.finished && g.turn === 'O' },
      xSocketId: g.players.X,
      oSocketId: g.players.O
    };
  }

  // --- 5. لعبة أربعة في صف (Connect Four 6x7) ---
  startConnectFour(roomId, starterSocketId, partnerSocketId) {
    const state = this.getState(roomId);
    const gameId = randomId();
    // 6 صفوف × 7 أعمدة
    const board = Array.from({ length: 6 }, () => Array(7).fill(null));
    state.c4 = {
      gameId,
      board,
      players: { R: starterSocketId, Y: partnerSocketId },
      turn: 'R',
      winner: null,
      winCells: null,
      lastMove: null,
      finished: false
    };
    return this.buildConnectFourPayload(state.c4);
  }

  playConnectFour(roomId, socketId, gameId, colIndex) {
    const state = this.getState(roomId);
    const g = state.c4;
    if (!g || g.gameId !== gameId) return { error: 'انتهت لعبة أربعة في صف.' };
    if (g.finished) return { error: 'انتهت هذه الجولة بالفعل.' };

    const symbol = g.players.R === socketId ? 'R' : g.players.Y === socketId ? 'Y' : null;
    if (!symbol) return { error: 'غير مصرح لك باللعب في هذه الغرفة.' };
    if (g.turn !== symbol) return { error: 'ليس دورك الآن!' };

    const col = Number(colIndex);
    if (!Number.isInteger(col) || col < 0 || col > 6) {
      return { error: 'عمود غير صالح.' };
    }

    // البحث عن أدنى خانة فارغة في العمود (تأثير الجاذبية)
    let placedRow = -1;
    for (let r = 5; r >= 0; r -= 1) {
      if (g.board[r][col] === null) {
        g.board[r][col] = symbol;
        placedRow = r;
        break;
      }
    }
    if (placedRow === -1) {
      return { error: 'هذا العمود ممتلئ! اختر عموداً آخر.' };
    }

    g.lastMove = [placedRow, col];

    const winCells = this.findConnectFourWin(g.board, placedRow, col, symbol);
    if (winCells) {
      g.winner = symbol;
      g.winCells = winCells;
      g.finished = true;
    } else if (g.board[0].every((cell) => cell !== null)) {
      g.winner = 'DRAW';
      g.finished = true;
    } else {
      g.turn = symbol === 'R' ? 'Y' : 'R';
    }

    return { ok: true, payload: this.buildConnectFourPayload(g) };
  }

  findConnectFourWin(board, row, col, symbol) {
    const directions = [
      [0, 1], // أفقي
      [1, 0], // عمودي
      [1, 1], // قطري تنازلي
      [1, -1] // قطري تصاعدي
    ];

    for (const [dr, dc] of directions) {
      const cells = [[row, col]];

      for (let step = 1; step < 4; step += 1) {
        const r = row + dr * step;
        const c = col + dc * step;
        if (r >= 0 && r < 6 && c >= 0 && c < 7 && board[r][c] === symbol) {
          cells.push([r, c]);
        } else break;
      }
      for (let step = 1; step < 4; step += 1) {
        const r = row - dr * step;
        const c = col - dc * step;
        if (r >= 0 && r < 6 && c >= 0 && c < 7 && board[r][c] === symbol) {
          cells.push([r, c]);
        } else break;
      }

      if (cells.length >= 4) {
        return cells;
      }
    }
    return null;
  }

  buildConnectFourPayload(g) {
    const base = {
      gameId: g.gameId,
      type: 'c4',
      board: g.board.map((row) => [...row]),
      turn: g.turn,
      winner: g.winner,
      winCells: g.winCells,
      lastMove: g.lastMove,
      finished: g.finished
    };
    return {
      forR: { ...base, yourSymbol: 'R', isYourTurn: !g.finished && g.turn === 'R' },
      forY: { ...base, yourSymbol: 'Y', isYourTurn: !g.finished && g.turn === 'Y' },
      rSocketId: g.players.R,
      ySocketId: g.players.Y
    };
  }

  // --- 6. لعبة الشطرنج الكاملة (Chess 8x8) ---
  startChess(roomId, whiteSocketId, blackSocketId) {
    const state = this.getState(roomId);
    state.chess = createChessGame(whiteSocketId, blackSocketId);
    return buildChessPayload(state.chess);
  }

  playChess(roomId, socketId, gameId, move) {
    const state = this.getState(roomId);
    if (!state.chess || state.chess.gameId !== gameId) {
      return { error: 'انتهت لعبة الشطرنج.' };
    }
    const res = makeChessMove(state.chess, socketId, move);
    if (res.error) return res;
    return { ok: true, payload: buildChessPayload(state.chess) };
  }

  // --- 7. لعبة الشدّة الثنائية (الباصرة 52 ورقة) ---
  startBasra(roomId, p1SocketId, p2SocketId) {
    const state = this.getState(roomId);
    state.basra = createBasraGame(p1SocketId, p2SocketId);
    return buildBasraPayload(state.basra);
  }

  playBasra(roomId, socketId, gameId, cardId) {
    const state = this.getState(roomId);
    if (!state.basra || state.basra.gameId !== gameId) {
      return { error: 'انتهت لعبة الشدّة.' };
    }
    const res = playBasraCard(state.basra, socketId, cardId);
    if (res.error) return res;
    return { ok: true, payload: buildBasraPayload(state.basra) };
  }
}

module.exports = { GameEngine };
