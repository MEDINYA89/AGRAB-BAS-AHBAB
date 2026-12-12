/* عارض بطاقات الألعاب التفاعلية الخمسة داخل الدردشة (آمن بالكامل بدون innerHTML للنصوص) */
(function () {
  'use strict';

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  class GamesUI {
    constructor(container, onMove, onScroll) {
      this.container = container;
      this.onMove = onMove;
      this.onScroll = onScroll;
      this.cardsByGameId = new Map();
    }

    clear() {
      this.cardsByGameId.clear();
    }

    handleEvent(payload) {
      if (!payload || !payload.type) return;

      if (payload.type === 'icebreaker') {
        this.renderIcebreaker(payload);
      } else if (payload.type === 'wyr') {
        this.renderWouldYouRather(payload);
      } else if (payload.type === 'rps') {
        this.renderRPS(payload);
      } else if (payload.type === 'ttt') {
        this.renderTicTacToe(payload);
      } else if (payload.type === 'c4') {
        this.renderConnectFour(payload);
      }

      if (window.ChatAudio) window.ChatAudio.playGameMove();
      this.onScroll();
    }

    handleUpdate(payload) {
      if (!payload || !payload.gameId) return;

      if (payload.type === 'wyr_waiting') {
        this.updateStatus(payload.gameId, '⏳ تم تسجيل اختيارك! بانتظار اختيار الطرف الآخر...');
      } else if (payload.type === 'wyr_result') {
        this.finishWouldYouRather(payload);
      } else if (payload.type === 'rps_waiting') {
        this.updateStatus(payload.gameId, '⏳ تم تسجيل حركتك! بانتظار حركة الطرف الآخر...');
      } else if (payload.type === 'rps_result') {
        this.finishRPS(payload);
      } else if (payload.type === 'ttt') {
        this.updateTicTacToe(payload);
      } else if (payload.type === 'c4') {
        this.updateConnectFour(payload);
      }

      this.onScroll();
    }

    renderIcebreaker(data) {
      const card = el('div', 'game-card');
      card.appendChild(el('div', 'game-card-title', data.title));
      card.appendChild(el('div', 'game-card-body', data.question));
      this.container.appendChild(card);
    }

    renderWouldYouRather(data) {
      const card = el('div', 'game-card');
      card.appendChild(el('div', 'game-card-title', data.title));
      card.appendChild(el('div', 'game-card-body', data.prompt));

      const btnRow = el('div', 'game-actions-row');
      const btnA = el('button', 'game-choice-btn', `🅰️ ${data.optionA}`);
      btnA.type = 'button';
      const btnB = el('button', 'game-choice-btn', `🅱️ ${data.optionB}`);
      btnB.type = 'button';

      const status = el('div', 'game-status', 'اختر إجابتك بسرية لتظهر النتيجة معاً');

      const vote = (choice) => {
        btnA.disabled = true;
        btnB.disabled = true;
        this.onMove({ type: 'wyr', gameId: data.gameId, move: choice });
      };
      btnA.addEventListener('click', () => vote('A'));
      btnB.addEventListener('click', () => vote('B'));

      btnRow.appendChild(btnA);
      btnRow.appendChild(btnB);
      card.appendChild(btnRow);
      card.appendChild(status);

      this.cardsByGameId.set(data.gameId, { card, status, buttons: [btnA, btnB] });
      this.container.appendChild(card);
    }

    finishWouldYouRather(data) {
      const ref = this.cardsByGameId.get(data.gameId);
      if (!ref) return;
      ref.buttons.forEach((b) => {
        b.disabled = true;
      });
      ref.status.className = `game-status ${data.matched ? 'win' : ''}`;
      ref.status.textContent = `${data.summary} — أنت: (${data.yourChoice}) | الغريب: (${data.partnerChoice})`;
      if (window.ChatAudio && data.matched) window.ChatAudio.playWin();
    }

    renderRPS(data) {
      const card = el('div', 'game-card');
      card.appendChild(el('div', 'game-card-title', data.title));
      card.appendChild(el('div', 'game-card-body', 'اختر حركتك الآن! النتيجة ستظهر فور اختيار الطرفين.'));

      const btnRow = el('div', 'game-actions-row');
      const choices = [
        { id: 'rock', label: '✊ حجر' },
        { id: 'paper', label: '✋ ورقة' },
        { id: 'scissors', label: '✌️ مقص' }
      ];
      const buttons = [];

      choices.forEach((c) => {
        const b = el('button', 'game-choice-btn', c.label);
        b.type = 'button';
        b.addEventListener('click', () => {
          buttons.forEach((btn) => {
            btn.disabled = true;
          });
          this.onMove({ type: 'rps', gameId: data.gameId, move: c.id });
        });
        buttons.push(b);
        btnRow.appendChild(b);
      });

      const status = el('div', 'game-status', 'بانتظار اختياركما...');
      card.appendChild(btnRow);
      card.appendChild(status);

      this.cardsByGameId.set(data.gameId, { card, status, buttons });
      this.container.appendChild(card);
    }

    finishRPS(data) {
      const ref = this.cardsByGameId.get(data.gameId);
      if (!ref) return;
      ref.buttons.forEach((b) => {
        b.disabled = true;
      });
      ref.status.className = `game-status ${data.status === 'win' ? 'win' : data.status === 'lose' ? 'lose' : ''}`;
      ref.status.textContent = `${data.outcome} — أنت: ${data.yourMove} | الغريب: ${data.partnerMove}`;
      if (window.ChatAudio) {
        if (data.status === 'win') window.ChatAudio.playWin();
        else window.ChatAudio.playGameMove();
      }
    }

    renderTicTacToe(data) {
      const card = el('div', 'game-card');
      card.appendChild(el('div', 'game-card-title', `❌⭕ لعبة إكس أو (أنت تلعب برمز ${data.yourSymbol})`));

      const grid = el('div', 'ttt-grid');
      const cells = [];
      for (let i = 0; i < 9; i += 1) {
        const cell = el('button', 'ttt-cell', '');
        cell.type = 'button';
        cell.addEventListener('click', () => {
          this.onMove({ type: 'ttt', gameId: data.gameId, move: i });
        });
        cells.push(cell);
        grid.appendChild(cell);
      }

      const status = el('div', 'game-status', '');
      card.appendChild(grid);
      card.appendChild(status);

      this.cardsByGameId.set(data.gameId, { card, status, cells });
      this.container.appendChild(card);
      this.updateTicTacToe(data);
    }

    updateTicTacToe(data) {
      const ref = this.cardsByGameId.get(data.gameId);
      if (!ref) return;

      const winSet = new Set(data.winLine || []);
      ref.cells.forEach((cell, idx) => {
        const val = data.board[idx];
        cell.textContent = val || '';
        cell.className = 'ttt-cell';
        if (val === 'X') cell.classList.add('cell-x');
        if (val === 'O') cell.classList.add('cell-o');
        if (winSet.has(idx)) cell.classList.add('win-cell');
        cell.disabled = Boolean(val) || data.finished || !data.isYourTurn;
      });

      if (data.finished) {
        if (data.winner === 'DRAW') {
          ref.status.className = 'game-status';
          ref.status.textContent = '🤝 انتهت اللعبة بالتعادل!';
        } else if (data.winner === data.yourSymbol) {
          ref.status.className = 'game-status win';
          ref.status.textContent = '🎉 مبروك! أنت الفائز في إكس أو!';
          if (window.ChatAudio) window.ChatAudio.playWin();
        } else {
          ref.status.className = 'game-status lose';
          ref.status.textContent = '😅 فاز الطرف الآخر! جرب جولة جديدة.';
        }
      } else {
        ref.status.className = 'game-status';
        ref.status.textContent = data.isYourTurn
          ? `🎯 دورك الآن (${data.yourSymbol})`
          : `⏳ دور الطرف الآخر (${data.turn})`;
        if (window.ChatAudio) window.ChatAudio.playGameMove();
      }
    }

    renderConnectFour(data) {
      const myColorName = data.yourSymbol === 'R' ? 'الأحمر 🔴' : 'الأصفر 🟡';
      const card = el('div', 'game-card');
      card.appendChild(el('div', 'game-card-title', `🔴🟡 أربعة في صف (لونك: ${myColorName})`));

      const wrap = el('div', 'c4-wrap');
      const dropRow = el('div', 'c4-drop-row');
      const dropBtns = [];
      for (let col = 0; col < 7; col += 1) {
        const btn = el('button', 'c4-drop-btn', '▼');
        btn.type = 'button';
        btn.title = `إسقاط في العمود ${col + 1}`;
        btn.addEventListener('click', () => {
          this.onMove({ type: 'c4', gameId: data.gameId, move: col });
        });
        dropBtns.push(btn);
        dropRow.appendChild(btn);
      }

      const boardEl = el('div', 'c4-board');
      const cellMatrix = [];
      for (let r = 0; r < 6; r += 1) {
        const rowCells = [];
        for (let c = 0; c < 7; c += 1) {
          const disc = el('div', 'c4-cell');
          rowCells.push(disc);
          boardEl.appendChild(disc);
        }
        cellMatrix.push(rowCells);
      }

      wrap.appendChild(dropRow);
      wrap.appendChild(boardEl);

      const status = el('div', 'game-status', '');
      card.appendChild(wrap);
      card.appendChild(status);

      this.cardsByGameId.set(data.gameId, { card, status, dropBtns, cellMatrix });
      this.container.appendChild(card);
      this.updateConnectFour(data);
    }

    updateConnectFour(data) {
      const ref = this.cardsByGameId.get(data.gameId);
      if (!ref) return;

      const winKeys = new Set((data.winCells || []).map(([r, c]) => `${r},${c}`));

      for (let r = 0; r < 6; r += 1) {
        for (let c = 0; c < 7; c += 1) {
          const val = data.board[r][c];
          const cell = ref.cellMatrix[r][c];
          cell.className = 'c4-cell';
          if (val === 'R') cell.classList.add('disc-r');
          if (val === 'Y') cell.classList.add('disc-y');
          if (winKeys.has(`${r},${c}`)) cell.classList.add('win-disc');
        }
      }

      ref.dropBtns.forEach((btn, col) => {
        const columnFull = data.board[0][col] !== null;
        btn.disabled = columnFull || data.finished || !data.isYourTurn;
      });

      if (data.finished) {
        if (data.winner === 'DRAW') {
          ref.status.className = 'game-status';
          ref.status.textContent = '🤝 تعادل! امتلأت اللوحة بالكامل.';
        } else if (data.winner === data.yourSymbol) {
          ref.status.className = 'game-status win';
          ref.status.textContent = '🏆 رائع! أنت الفائز في أربعة في صف!';
          if (window.ChatAudio) window.ChatAudio.playWin();
        } else {
          ref.status.className = 'game-status lose';
          ref.status.textContent = '😅 فاز الطرف الآخر! هل تطلب جولة انتقام؟';
        }
      } else {
        ref.status.className = 'game-status';
        ref.status.textContent = data.isYourTurn
          ? '🎯 دورك الآن — اختر عموداً لإسقاط القرص'
          : '⏳ بانتظار حركة الطرف الآخر...';
        if (window.ChatAudio) window.ChatAudio.playGameMove();
      }
    }

    updateStatus(gameId, text) {
      const ref = this.cardsByGameId.get(gameId);
      if (ref && ref.status) {
        ref.status.textContent = text;
      }
    }
  }

  window.GamesUI = GamesUI;
})();
