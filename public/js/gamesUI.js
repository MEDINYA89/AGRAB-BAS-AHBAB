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
      } else if (payload.type === 'chess') {
        this.renderChess(payload);
      } else if (payload.type === 'basra') {
        this.renderBasra(payload);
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
      } else if (payload.type === 'chess') {
        this.updateChess(payload);
      } else if (payload.type === 'basra') {
        this.updateBasra(payload);
      }

      this.onScroll();
    }

    renderIcebreaker(data) {
      const isEn = window.I18n && window.I18n.getLang() === 'en';
      const card = el('div', 'game-card');
      card.appendChild(el('div', 'game-card-title', isEn && data.titleEn ? data.titleEn : data.title));
      card.appendChild(el('div', 'game-card-body', isEn && data.questionEn ? data.questionEn : data.question));
      this.container.appendChild(card);
    }

    renderWouldYouRather(data) {
      const isEn = window.I18n && window.I18n.getLang() === 'en';
      const card = el('div', 'game-card');
      card.appendChild(el('div', 'game-card-title', isEn && data.titleEn ? data.titleEn : data.title));
      card.appendChild(el('div', 'game-card-body', isEn && data.promptEn ? data.promptEn : data.prompt));

      const btnRow = el('div', 'game-actions-row');
      const btnA = el('button', 'game-choice-btn', `🅰️ ${isEn && data.optionAEn ? data.optionAEn : data.optionA}`);
      btnA.type = 'button';
      const btnB = el('button', 'game-choice-btn', `🅱️ ${isEn && data.optionBEn ? data.optionBEn : data.optionB}`);
      btnB.type = 'button';

      const status = el(
        'div',
        'game-status',
        isEn ? 'Pick secretly — both answers reveal together!' : 'اختر إجابتك بسرية لتظهر النتيجة معاً'
      );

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
          this.appendVictoryShareBtn(ref.status, '❌ إكس أو (Tic-Tac-Toe)', '');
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

    // --- 6. لعبة الشطرنج الكاملة (Chess 8x8) ---
    renderChess(data) {
      const CHESS_SYMBOLS = {
        wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙',
        bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟'
      };
      const colorText = data.yourColor === 'w' ? 'الأبيض ♔' : 'الأسود ♚';
      const card = el('div', 'game-card game-card-wide');

      const headerRow = el('div', 'chess-head-row');
      headerRow.appendChild(el('div', 'game-card-title', `♟️ شطرنج (لونك: ${colorText})`));
      const resignBtn = el('button', 'chess-resign-btn', '🏳️ استسلام');
      resignBtn.type = 'button';
      resignBtn.addEventListener('click', () => {
        this.onMove({ type: 'chess', gameId: data.gameId, move: { resign: true } });
      });
      headerRow.appendChild(resignBtn);

      const capturedBar = el('div', 'chess-captured');
      const boardEl = el('div', 'chess-board');
      const status = el('div', 'game-status', '');

      card.appendChild(headerRow);
      card.appendChild(capturedBar);
      card.appendChild(boardEl);
      card.appendChild(status);

      this.cardsByGameId.set(data.gameId, {
        card,
        boardEl,
        capturedBar,
        status,
        resignBtn,
        symbols: CHESS_SYMBOLS,
        selected: null,
        lastData: data
      });
      this.container.appendChild(card);
      this.updateChess(data);
    }

    updateChess(data) {
      const ref = this.cardsByGameId.get(data.gameId);
      if (!ref) return;
      ref.lastData = data;
      ref.selected = null;

      this.drawChessBoard(ref);

      const myCap = (data.captured[data.yourColor] || []).map((p) => ref.symbols[p] || '').join(' ');
      const oppColor = data.yourColor === 'w' ? 'b' : 'w';
      const oppCap = (data.captured[oppColor] || []).map((p) => ref.symbols[p] || '').join(' ');
      ref.capturedBar.textContent = `أسرى قطَعك: ${myCap || '—'}  |  أسرى الخصم: ${oppCap || '—'}`;
      ref.resignBtn.disabled = Boolean(data.finished);

      if (data.finished) {
        if (data.winner === 'DRAW') {
          ref.status.className = 'game-status';
          ref.status.textContent = '🤝 انتهت المباراة بالتعادل (Stalemate)!';
        } else if (data.winner === data.yourColor) {
          ref.status.className = 'game-status win';
          ref.status.textContent =
            data.winReason === 'resign'
              ? '🏆 فزت بالمباراة! استسلم الطرف الآخر.'
              : '👑 كش مات! أنت الفائز في الشطرنج!';
          if (window.ChatAudio) window.ChatAudio.playWin();
          this.appendVictoryShareBtn(ref.status, '♟️ الشطرنج (Chess)', data.winReason === 'resign' ? 'فوز بالاستسلام' : '👑 كش مات!');
        } else {
          ref.status.className = 'game-status lose';
          ref.status.textContent =
            data.winReason === 'resign'
              ? '🏳️ انتهت المباراة باستسلامك.'
              : '😅 كش مات! فاز الطرف الآخر.';
        }
      } else {
        ref.status.className = 'game-status';
        const checkNote = data.inCheck === data.yourColor
          ? ' — ⚠️ كش ملك!'
          : data.inCheck
            ? ' — 🔥 كش على الخصم!'
            : '';
        ref.status.textContent =
          (data.isYourTurn ? '🎯 دورك الآن — اختر قطعة لتحريكها' : '⏳ بانتظار حركة الطرف الآخر...') +
          checkNote;
        if (window.ChatAudio) window.ChatAudio.playGameMove();
      }
    }

    drawChessBoard(ref) {
      const data = ref.lastData;
      ref.boardEl.replaceChildren();

      const rows = data.yourColor === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
      const cols = data.yourColor === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];

      const legalTargets = new Set();
      if (ref.selected) {
        const key = `${ref.selected[0]},${ref.selected[1]}`;
        (data.legalMoves[key] || []).forEach(([tr, tc]) => legalTargets.add(`${tr},${tc}`));
      }

      const lastFrom = data.lastMove ? `${data.lastMove.from[0]},${data.lastMove.from[1]}` : '';
      const lastTo = data.lastMove ? `${data.lastMove.to[0]},${data.lastMove.to[1]}` : '';

      for (const r of rows) {
        for (const c of cols) {
          const piece = data.board[r][c];
          const sqKey = `${r},${c}`;
          const isLight = (r + c) % 2 === 0;
          const cell = el('button', `chess-sq ${isLight ? 'sq-light' : 'sq-dark'}`);
          cell.type = 'button';

          if (sqKey === lastFrom || sqKey === lastTo) cell.classList.add('sq-last');
          if (ref.selected && ref.selected[0] === r && ref.selected[1] === c) {
            cell.classList.add('sq-selected');
          }
          if (legalTargets.has(sqKey)) {
            cell.classList.add(piece ? 'sq-capture' : 'sq-legal');
          }
          if (piece && piece[1] === 'K' && data.inCheck === piece[0]) {
            cell.classList.add('sq-check');
          }

          if (piece) {
            const pSpan = el(
              'span',
              `chess-piece ${piece[0] === 'w' ? 'piece-w' : 'piece-b'}`,
              ref.symbols[piece] || ''
            );
            cell.appendChild(pSpan);
          }

          cell.disabled = Boolean(data.finished) || !data.isYourTurn;
          cell.addEventListener('click', () => {
            if (data.finished || !data.isYourTurn) return;

            if (ref.selected && legalTargets.has(sqKey)) {
              const from = ref.selected;
              ref.selected = null;
              this.onMove({
                type: 'chess',
                gameId: data.gameId,
                move: { from, to: [r, c] }
              });
              return;
            }

            if (piece && piece[0] === data.yourColor && data.legalMoves[sqKey]) {
              ref.selected = [r, c];
              this.drawChessBoard(ref);
            } else {
              ref.selected = null;
              this.drawChessBoard(ref);
            }
          });

          ref.boardEl.appendChild(cell);
        }
      }
    }

    // --- 7. لعبة الشدّة الثنائية (الباصرة 52 ورقة) ---
    renderBasra(data) {
      const card = el('div', 'game-card game-card-wide basra-card');
      card.appendChild(el('div', 'game-card-title', '🃏 شدّة ثنائية — لعبة الباصرة (52 ورقة)'));

      const scoreBar = el('div', 'basra-scorebar');
      const oppRow = el('div', 'basra-opp-row');
      const tableFelt = el('div', 'basra-table');
      const eventLine = el('div', 'basra-event');
      const handLabel = el('div', 'basra-hand-label', 'أوراقك (اضغط على الورقة للعبها):');
      const handRow = el('div', 'basra-hand');
      const status = el('div', 'game-status', '');

      card.appendChild(scoreBar);
      card.appendChild(oppRow);
      card.appendChild(tableFelt);
      card.appendChild(eventLine);
      card.appendChild(handLabel);
      card.appendChild(handRow);
      card.appendChild(status);

      this.cardsByGameId.set(data.gameId, {
        card,
        scoreBar,
        oppRow,
        tableFelt,
        eventLine,
        handRow,
        status
      });
      this.container.appendChild(card);
      this.updateBasra(data);
    }

    createPlayingCardEl(cardObj, clickable, onClick) {
      const btn = el(
        clickable ? 'button' : 'div',
        `play-card ${cardObj.red ? 'card-red' : 'card-black'}${clickable ? ' card-playable' : ''}`
      );
      if (clickable) {
        btn.type = 'button';
        btn.addEventListener('click', onClick);
      }
      btn.appendChild(el('span', 'card-rank', cardObj.rank));
      btn.appendChild(el('span', 'card-suit', cardObj.suit));
      return btn;
    }

    updateBasra(data) {
      const ref = this.cardsByGameId.get(data.gameId);
      if (!ref) return;

      ref.scoreBar.textContent =
        `أنت: ${data.yourCaptured} ورقة (${data.yourBasras} باصرة)  •  الغريب: ${data.partnerCaptured} ورقة (${data.partnerBasras} باصرة)  •  الكومة: ${data.deckRemaining}`;

      // أوراق الخصم المقلوبة
      ref.oppRow.replaceChildren();
      for (let i = 0; i < (data.partnerHandCount || 0); i += 1) {
        ref.oppRow.appendChild(el('div', 'play-card card-back', '🂠'));
      }
      if (!data.partnerHandCount && !data.finished) {
        ref.oppRow.appendChild(el('span', 'basra-muted', 'لا توجد أوراق متبقية في يد الغريب هذه الجولة'));
      }

      // أوراق الطاولة
      ref.tableFelt.replaceChildren();
      if (data.table && data.table.length > 0) {
        data.table.forEach((c) => {
          ref.tableFelt.appendChild(this.createPlayingCardEl(c, false));
        });
      } else {
        ref.tableFelt.appendChild(el('span', 'basra-muted', 'الطاولة فارغة الآن ✨'));
      }

      ref.eventLine.textContent = data.lastEventText || '';

      // أوراق يدك السرية
      ref.handRow.replaceChildren();
      (data.yourHand || []).forEach((c) => {
        const cardBtn = this.createPlayingCardEl(c, true, () => {
          if (!data.isYourTurn || data.finished) return;
          this.onMove({ type: 'basra', gameId: data.gameId, move: c.id });
        });
        cardBtn.disabled = !data.isYourTurn || Boolean(data.finished);
        ref.handRow.appendChild(cardBtn);
      });

      if (data.finished) {
        if (data.winner === 'DRAW') {
          ref.status.className = 'game-status';
          ref.status.textContent = `🤝 تعادل في الباصرة! نتيجتك: ${data.yourScore} | الغريب: ${data.partnerScore}`;
        } else if (data.winner === data.yourSide) {
          ref.status.className = 'game-status win';
          ref.status.textContent = `🏆 مبروك الفوز بالشدّة! نتيجتك: ${data.yourScore} نقطة | الغريب: ${data.partnerScore} نقطة`;
          if (window.ChatAudio) window.ChatAudio.playWin();
          this.appendVictoryShareBtn(ref.status, '🃏 باصرة (Basra)', `${data.yourScore} — ${data.partnerScore}`);
        } else {
          ref.status.className = 'game-status lose';
          ref.status.textContent = `😅 فاز الغريب بالشدّة! نتيجتك: ${data.yourScore} | الغريب: ${data.partnerScore}`;
        }
      } else {
        ref.status.className = 'game-status';
        ref.status.textContent = data.isYourTurn
          ? '🎯 دورك الآن — اختر ورقة من يدك للعبها'
          : '⏳ بانتظار ورقة الطرف الآخر...';
        if (window.ChatAudio) window.ChatAudio.playGameMove();
      }
    }

    appendVictoryShareBtn(statusEl, gameName, scoreText) {
      if (!statusEl || !window.AghrabGrowth) return;
      const parent = statusEl.parentElement;
      if (!parent || parent.querySelector('.victory-share-inline-btn')) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'victory-share-inline-btn';
      btn.textContent = window.I18n ? window.I18n.t('shareWinBtn') : '📸 شارك فوزك';
      btn.addEventListener('click', () => {
        window.AghrabGrowth.shareVictoryCard({ gameName, scoreText });
      });
      parent.appendChild(btn);
    }
  }

  window.GamesUI = GamesUI;
})();
