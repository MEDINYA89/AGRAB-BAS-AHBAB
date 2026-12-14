/* Jawaker-Style Bilingual Card Arena UI (Latsh • Pinakol • Basra) — Aghrab Global | Moath Mubarak */
(function () {
  'use strict';

  function createCardArenaController({
    getSocket,
    showToast,
    onEnterArena,
    onExitArena
  }) {
    const state = {
      inArena: false,
      activeGameType: 'latsh',
      tableData: null,
      selectedPinakolIds: new Set(),
      mutualStatus: 'idle',
      pendingInvite: null
    };

    const dom = {
      openCardLobbyBtn: document.getElementById('openCardLobbyBtn'),
      landingCardTablesCount: document.getElementById('landingCardTablesCount'),
      cardLobbyModal: document.getElementById('cardLobbyModal'),
      closeCardLobbyBtn: document.getElementById('closeCardLobbyBtn'),

      cardArenaView: document.getElementById('cardArenaView'),
      cardArenaGameTitle: document.getElementById('cardArenaGameTitle'),
      cardArenaOpponentLabel: document.getElementById('cardArenaOpponentLabel'),
      cardArenaScorePill: document.getElementById('cardArenaScorePill'),
      cardKeepInTouchBtn: document.getElementById('cardKeepInTouchBtn'),
      cardRematchBtn: document.getElementById('cardRematchBtn'),
      cardLeaveBtn: document.getElementById('cardLeaveBtn'),

      cardArenaWaitingBox: document.getElementById('cardArenaWaitingBox'),
      cardArenaWaitingText: document.getElementById('cardArenaWaitingText'),
      cardTableBoard: document.getElementById('cardTableBoard'),
      cardOppInfoBadge: document.getElementById('cardOppInfoBadge'),
      cardOppBacks: document.getElementById('cardOppBacks'),
      cardStatusStrip: document.getElementById('cardStatusStrip'),
      cardTrumpPicker: document.getElementById('cardTrumpPicker'),
      cardCenterCards: document.getElementById('cardCenterCards'),
      cardMeldsTray: document.getElementById('cardMeldsTray'),
      cardPinakolControls: document.getElementById('cardPinakolControls'),
      cardDrawDeckBtn: document.getElementById('cardDrawDeckBtn'),
      cardTakeDiscardBtn: document.getElementById('cardTakeDiscardBtn'),
      cardMeldBtn: document.getElementById('cardMeldBtn'),
      cardDiscardBtn: document.getElementById('cardDiscardBtn'),
      cardMyHand: document.getElementById('cardMyHand'),

      cardMiniChatLog: document.getElementById('cardMiniChatLog'),
      cardMiniChatForm: document.getElementById('cardMiniChatForm'),
      cardMiniChatInput: document.getElementById('cardMiniChatInput'),

      cardInviteBanner: document.getElementById('cardInviteBanner'),
      cardInviteText: document.getElementById('cardInviteText'),
      cardInviteAcceptBtn: document.getElementById('cardInviteAcceptBtn'),
      cardInviteDeclineBtn: document.getElementById('cardInviteDeclineBtn')
    };

    function t(key, vars) {
      return window.I18n ? window.I18n.t(key, vars) : key;
    }

    function isAr() {
      return window.I18n && window.I18n.isArabic();
    }

    function gameDisplayName(g) {
      if (g === 'latsh') return isAr() ? '♠️ لطش (حكم)' : '♠️ Latsh / Tarneeb';
      if (g === 'pinakol') return isAr() ? '♦️ بناكل (هاند)' : '♦️ Pinakol / Hand Rummy';
      return isAr() ? '🃏 باصرة' : '🃏 Classic Basra';
    }

    function makePlayingCardEl(card, { clickable = false, selected = false, dimmed = false, small = false, onClick = null } = {}) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `jw-card${card.isRed ? ' is-red' : ''}${card.isJoker ? ' is-joker' : ''}${selected ? ' is-selected' : ''}${dimmed ? ' is-dimmed' : ''}${small ? ' is-sm' : ''}`;
      btn.disabled = !clickable;

      const cornerTop = document.createElement('span');
      cornerTop.className = 'jw-corner top';
      cornerTop.textContent = card.isJoker ? '🃏' : `${card.rank}${card.suit}`;

      const center = document.createElement('span');
      center.className = 'jw-suit-big';
      center.textContent = card.isJoker ? '🃏' : card.suit;

      const cornerBot = document.createElement('span');
      cornerBot.className = 'jw-corner bot';
      cornerBot.textContent = card.isJoker ? '★' : `${card.rank}${card.suit}`;

      btn.appendChild(cornerTop);
      btn.appendChild(center);
      btn.appendChild(cornerBot);

      if (clickable && onClick) {
        btn.addEventListener('click', onClick);
      }
      return btn;
    }

    function appendMiniChat(text, mine = false) {
      const line = document.createElement('div');
      line.className = `mini-chat-line ${mine ? 'mine' : 'opp'}`;
      line.textContent = mine ? `${isAr() ? 'أنت' : 'You'}: ${text}` : `${isAr() ? 'الخصم' : 'Opp'}: ${text}`;
      dom.cardMiniChatLog.appendChild(line);
      while (dom.cardMiniChatLog.children.length > 25) {
        dom.cardMiniChatLog.firstChild.remove();
      }
      dom.cardMiniChatLog.scrollTop = dom.cardMiniChatLog.scrollHeight;
    }

    function updateMutualBtn(enabled) {
      if (!dom.cardKeepInTouchBtn) return;
      dom.cardKeepInTouchBtn.classList.remove('is-waiting', 'is-pulse', 'is-linked');
      if (!enabled) {
        dom.cardKeepInTouchBtn.disabled = true;
        dom.cardKeepInTouchBtn.textContent = t('btnKeepInTouch');
        return;
      }
      if (state.mutualStatus === 'requested') {
        dom.cardKeepInTouchBtn.disabled = true;
        dom.cardKeepInTouchBtn.classList.add('is-waiting');
        dom.cardKeepInTouchBtn.textContent = t('btnKeepInTouchWaiting');
      } else if (state.mutualStatus === 'partner_requested') {
        dom.cardKeepInTouchBtn.disabled = false;
        dom.cardKeepInTouchBtn.classList.add('is-pulse');
        dom.cardKeepInTouchBtn.textContent = t('btnKeepInTouchAccept');
      } else if (state.mutualStatus === 'linked') {
        dom.cardKeepInTouchBtn.disabled = true;
        dom.cardKeepInTouchBtn.classList.add('is-linked');
        dom.cardKeepInTouchBtn.textContent = t('btnKeepInTouchDone');
      } else {
        dom.cardKeepInTouchBtn.disabled = false;
        dom.cardKeepInTouchBtn.textContent = t('btnKeepInTouch');
      }
    }

    function renderTable() {
      const data = state.tableData;
      if (!data || !data.state) return;
      const g = data.state;

      dom.cardArenaWaitingBox.classList.add('hidden');
      dom.cardTableBoard.classList.remove('hidden');

      dom.cardArenaGameTitle.textContent = gameDisplayName(data.gameType);
      const oppCountryName = window.I18n ? window.I18n.countryName(data.opponent.country) : '';
      const oppFlag = (data.opponent.country && data.opponent.country.flag) || '🌍';
      dom.cardArenaOpponentLabel.textContent = `${oppFlag} ${data.opponent.displayName} (${oppCountryName})`;
      dom.cardOppInfoBadge.textContent = `${oppFlag} ${data.opponent.displayName} • ${g.opponentCardCount ?? 0} 🃏`;

      // Score pill
      if (data.gameType === 'latsh') {
        dom.cardArenaScorePill.textContent = `${isAr() ? 'لطشات' : 'Tricks'}: ${g.yourTricks}-${g.opponentTricks} | ${isAr() ? 'النقاط' : 'Score'}: ${g.yourScore}-${g.opponentScore}`;
      } else if (data.gameType === 'pinakol') {
        dom.cardArenaScorePill.textContent = `${isAr() ? 'الجولة' : 'R'}${g.roundNumber} • ${isAr() ? 'نقاطك' : 'You'} ${g.yourScore} — ${g.opponentScore}`;
      } else {
        dom.cardArenaScorePill.textContent = `${isAr() ? 'نقاطك' : 'You'} ${g.yourScore ?? 0} — ${g.opponentScore ?? 0}`;
      }

      // Opponent card backs
      dom.cardOppBacks.replaceChildren();
      const oppCnt = Math.min(13, Number(g.opponentCardCount) || 0);
      for (let i = 0; i < oppCnt; i += 1) {
        const back = document.createElement('span');
        back.className = 'jw-back';
        dom.cardOppBacks.appendChild(back);
      }

      // Status strip & Rematch button
      const eventText = isAr() ? g.lastEventAr : g.lastEventEn;
      let turnPrefix = '';
      if (g.phase === 'round_over') {
        turnPrefix = g.roundWinner === 'you' ? t('cardYouWonRound') : g.roundWinner === 'draw' ? t('cardDrawRound') : t('cardOppWonRound');
      } else if (data.gameType === 'latsh' && g.phase === 'choose_trump') {
        turnPrefix = g.isYourTrumpChoice ? t('cardChooseTrump') : t('cardWaitTrump');
      } else {
        turnPrefix = g.isYourTurn ? t('cardYourTurn') : t('cardOppTurn');
      }
      const trumpTag = g.trumpSuit ? ` • ${t('cardTrumpBadge')} ${g.trumpSuit}` : '';
      dom.cardStatusStrip.textContent = `${turnPrefix}${trumpTag}${eventText ? ` — ${eventText}` : ''}`;

      const roundEnded = g.phase === 'round_over';
      dom.cardRematchBtn.classList.toggle('hidden', !roundEnded);
      if (!roundEnded) {
        dom.cardRematchBtn.disabled = false;
        dom.cardRematchBtn.textContent = t('cardRematch');
      }

      // Reset center widgets
      dom.cardTrumpPicker.classList.add('hidden');
      dom.cardPinakolControls.classList.add('hidden');
      dom.cardMeldsTray.classList.add('hidden');
      dom.cardCenterCards.replaceChildren();
      dom.cardMeldsTray.replaceChildren();
      dom.cardMyHand.replaceChildren();

      // === 1. LATSH RENDER ===
      if (data.gameType === 'latsh') {
        if (g.isYourTrumpChoice) {
          dom.cardTrumpPicker.classList.remove('hidden');
        }
        const trickToShow = g.currentTrick && g.currentTrick.length
          ? g.currentTrick
          : g.lastTrick
            ? g.lastTrick.cards
            : [];
        trickToShow.forEach((item) => {
          const wrap = document.createElement('div');
          wrap.className = 'trick-slot';
          const lbl = document.createElement('span');
          lbl.className = 'trick-owner';
          lbl.textContent = item.isMine ? (isAr() ? 'أنت' : 'You') : (isAr() ? 'الخصم' : 'Opp');
          wrap.appendChild(lbl);
          wrap.appendChild(makePlayingCardEl(item.card, { clickable: false }));
          dom.cardCenterCards.appendChild(wrap);
        });

        (g.yourHand || []).forEach((card) => {
          dom.cardMyHand.appendChild(
            makePlayingCardEl(card, {
              clickable: Boolean(card.playable),
              dimmed: g.phase === 'playing' && g.isYourTurn && !card.playable,
              onClick: () => sendCardAction({ kind: 'play_card', cardId: card.id })
            })
          );
        });
        return;
      }

      // === 2. PINAKOL (HAND RUMMY) RENDER ===
      if (data.gameType === 'pinakol') {
        // Keep only still-valid selections
        const handIds = new Set((g.yourHand || []).map((c) => c.id));
        for (const id of Array.from(state.selectedPinakolIds)) {
          if (!handIds.has(id)) state.selectedPinakolIds.delete(id);
        }

        // Stock pile + Discard pile in center
        const stockBtn = document.createElement('button');
        stockBtn.type = 'button';
        stockBtn.className = `jw-pile-card${g.canDraw ? ' is-ready' : ''}`;
        stockBtn.disabled = !g.canDraw;
        stockBtn.textContent = `🂠 ${isAr() ? 'الكومة' : 'Deck'} (${g.stockRemaining})`;
        stockBtn.addEventListener('click', () => sendCardAction({ kind: 'draw', source: 'stock' }));
        dom.cardCenterCards.appendChild(stockBtn);

        if (g.topDiscard) {
          dom.cardCenterCards.appendChild(
            makePlayingCardEl(g.topDiscard, {
              clickable: Boolean(g.canDraw),
              onClick: () => sendCardAction({ kind: 'draw', source: 'discard' })
            })
          );
        }

        // Table Melds
        const allMelds = [
          ...(g.opponentMelds || []).map((m) => ({ ...m, owner: isAr() ? 'الخصم' : 'Opp' })),
          ...(g.yourMelds || []).map((m) => ({ ...m, owner: isAr() ? 'أنت' : 'You' }))
        ];
        if (allMelds.length) {
          dom.cardMeldsTray.classList.remove('hidden');
          allMelds.forEach((m) => {
            const grp = document.createElement('div');
            grp.className = 'meld-group';
            const tag = document.createElement('span');
            tag.className = 'meld-tag';
            tag.textContent = `${m.owner}:`;
            grp.appendChild(tag);
            m.cards.forEach((c) => grp.appendChild(makePlayingCardEl(c, { clickable: false, small: true })));
            dom.cardMeldsTray.appendChild(grp);
          });
        }

        // Pinakol action controls
        dom.cardPinakolControls.classList.remove('hidden');
        dom.cardDrawDeckBtn.disabled = !g.canDraw;
        dom.cardTakeDiscardBtn.disabled = !g.canDraw || !g.topDiscard;
        dom.cardMeldBtn.disabled = !g.canPlayOrDiscard || state.selectedPinakolIds.size < 3;
        dom.cardDiscardBtn.disabled = !g.canPlayOrDiscard || state.selectedPinakolIds.size !== 1;

        (g.yourHand || []).forEach((card) => {
          const isSel = state.selectedPinakolIds.has(card.id);
          dom.cardMyHand.appendChild(
            makePlayingCardEl(card, {
              clickable: Boolean(g.canPlayOrDiscard),
              selected: isSel,
              onClick: () => {
                if (state.selectedPinakolIds.has(card.id)) {
                  state.selectedPinakolIds.delete(card.id);
                } else {
                  state.selectedPinakolIds.add(card.id);
                }
                renderTable();
              }
            })
          );
        });
        return;
      }

      // === 3. BASRA RENDER ===
      const tableCards = g.table || [];
      if (!tableCards.length) {
        const emptyTag = document.createElement('span');
        emptyTag.className = 'felt-empty-tag';
        emptyTag.textContent = isAr() ? 'الطاولة فارغة — فرصة باصرة! ✨' : 'Empty table — Basra opportunity! ✨';
        dom.cardCenterCards.appendChild(emptyTag);
      } else {
        tableCards.forEach((c) => dom.cardCenterCards.appendChild(makePlayingCardEl(c, { clickable: false, small: true })));
      }
      (g.yourHand || []).forEach((card) => {
        dom.cardMyHand.appendChild(
          makePlayingCardEl(card, {
            clickable: Boolean(g.isYourTurn && g.phase !== 'round_over'),
            onClick: () => sendCardAction({ kind: 'play_card', cardId: card.id })
          })
        );
      });
    }

    function sendCardAction(action) {
      const socket = getSocket();
      if (!socket) return;
      socket.emit('card_action', action, (res) => {
        if (res && !res.ok) {
          showToast(isAr() ? res.errorAr || res.errorEn : res.errorEn || res.errorAr);
        } else if (action.kind === 'meld' || action.kind === 'discard') {
          state.selectedPinakolIds.clear();
        }
      });
    }

    function openArenaWaiting(gameType) {
      const socket = getSocket();
      if (!socket) {
        showToast(isAr() ? 'جاري تجهيز الاتصال...' : 'Connecting...');
        return;
      }
      state.inArena = true;
      state.activeGameType = gameType;
      state.tableData = null;
      state.selectedPinakolIds.clear();
      state.mutualStatus = 'idle';
      updateMutualBtn(false);
      dom.cardMiniChatLog.replaceChildren();
      dom.cardArenaGameTitle.textContent = gameDisplayName(gameType);
      dom.cardArenaOpponentLabel.textContent = t('cardSearching');
      dom.cardArenaScorePill.textContent = '0 — 0';
      dom.cardArenaWaitingBox.classList.remove('hidden');
      dom.cardTableBoard.classList.add('hidden');
      dom.cardRematchBtn.classList.add('hidden');

      if (onEnterArena) onEnterArena();
      dom.cardArenaView.classList.remove('hidden');

      socket.emit('card_join_queue', { gameType }, (res) => {
        if (res && !res.ok) {
          showToast(isAr() ? res.errorAr || res.errorEn : res.errorEn || res.errorAr);
          leaveArenaToHome();
        }
      });
    }

    function leaveArenaToHome(skipEmit = false) {
      const socket = getSocket();
      if (state.inArena && socket && !skipEmit) {
        socket.emit('card_leave');
      }
      state.inArena = false;
      state.tableData = null;
      state.selectedPinakolIds.clear();
      state.mutualStatus = 'idle';
      dom.cardArenaView.classList.add('hidden');
      if (onExitArena) onExitArena();
    }

    function wireSocketEvents(socket) {
      socket.on('card_match_started', (data) => {
        state.inArena = true;
        state.tableData = data;
        state.activeGameType = data.gameType;
        state.selectedPinakolIds.clear();
        state.mutualStatus = data.isFriendMatch ? 'linked' : 'idle';
        dom.cardMiniChatLog.replaceChildren();
        if (onEnterArena) onEnterArena();
        dom.cardArenaView.classList.remove('hidden');
        updateMutualBtn(true);
        renderTable();
        if (window.ChatAudio) window.ChatAudio.playMatch();
      });

      socket.on('card_table_update', (data) => {
        if (!state.inArena) return;
        state.tableData = data;
        renderTable();
        if (window.ChatAudio) window.ChatAudio.playGameMove();
      });

      socket.on('card_opponent_left', () => {
        if (!state.inArena) return;
        showToast(t('cardOppLeft'), 4500);
        dom.cardStatusStrip.textContent = t('cardOppLeft');
        updateMutualBtn(false);
        dom.cardRematchBtn.classList.add('hidden');
      });

      socket.on('card_rematch_requested', () => {
        showToast(isAr() ? '🔄 الخصم يطلب جولة شدّة جديدة! اضغط «جولة جديدة».' : '🔄 Opponent wants a Next Round! Click «Next Round».', 4500);
      });

      socket.on('card_chat_receive', ({ text }) => {
        if (!state.inArena || !text) return;
        appendMiniChat(text, false);
        if (window.ChatAudio) window.ChatAudio.playMessage();
      });

      socket.on('card_mutual_partner_requested', () => {
        if (!state.inArena) return;
        state.mutualStatus = 'partner_requested';
        updateMutualBtn(true);
        showToast(t('partnerWantsConnect'), 5000);
        if (window.ChatAudio) window.ChatAudio.playMatch();
      });

      socket.on('mutual_friend_linked', () => {
        if (state.inArena) {
          state.mutualStatus = 'linked';
          updateMutualBtn(true);
        }
      });

      socket.on('card_friend_invite_received', (inv) => {
        state.pendingInvite = inv;
        dom.cardInviteText.textContent = t('cardInvitePrompt', {
          name: inv.fromName,
          game: gameDisplayName(inv.gameType)
        });
        dom.cardInviteBanner.classList.remove('hidden');
        if (window.ChatAudio) window.ChatAudio.playMatch();
      });
    }

    function updateArenaCounts(counts) {
      if (dom.landingCardTablesCount && counts) {
        const total = (counts.activeTables || 0) + (counts.latsh || 0) + (counts.pinakol || 0) + (counts.basra || 0);
        dom.landingCardTablesCount.textContent = String(total);
      }
    }

    // --- DOM Event Bindings ---
    if (dom.openCardLobbyBtn) {
      dom.openCardLobbyBtn.addEventListener('click', () => {
        dom.cardLobbyModal.classList.remove('hidden');
      });
    }
    if (dom.closeCardLobbyBtn) {
      dom.closeCardLobbyBtn.addEventListener('click', () => dom.cardLobbyModal.classList.add('hidden'));
    }
    if (dom.cardLobbyModal) {
      dom.cardLobbyModal.addEventListener('click', (e) => {
        if (e.target === dom.cardLobbyModal) dom.cardLobbyModal.classList.add('hidden');
      });
      dom.cardLobbyModal.querySelectorAll('[data-card-game]').forEach((btn) => {
        btn.addEventListener('click', () => {
          dom.cardLobbyModal.classList.add('hidden');
          openArenaWaiting(btn.dataset.cardGame);
        });
      });
    }

    if (dom.cardLeaveBtn) {
      dom.cardLeaveBtn.addEventListener('click', () => leaveArenaToHome(false));
    }

    if (dom.cardTrumpPicker) {
      dom.cardTrumpPicker.querySelectorAll('.trump-btn').forEach((btn) => {
        btn.addEventListener('click', () => sendCardAction({ kind: 'choose_trump', suit: btn.dataset.suit }));
      });
    }

    if (dom.cardDrawDeckBtn) {
      dom.cardDrawDeckBtn.addEventListener('click', () => sendCardAction({ kind: 'draw', source: 'stock' }));
    }
    if (dom.cardTakeDiscardBtn) {
      dom.cardTakeDiscardBtn.addEventListener('click', () => sendCardAction({ kind: 'draw', source: 'discard' }));
    }
    if (dom.cardMeldBtn) {
      dom.cardMeldBtn.addEventListener('click', () => {
        sendCardAction({ kind: 'meld', cardIds: Array.from(state.selectedPinakolIds) });
      });
    }
    if (dom.cardDiscardBtn) {
      dom.cardDiscardBtn.addEventListener('click', () => {
        const [first] = Array.from(state.selectedPinakolIds);
        if (first) sendCardAction({ kind: 'discard', cardId: first });
      });
    }

    if (dom.cardRematchBtn) {
      dom.cardRematchBtn.addEventListener('click', () => {
        const socket = getSocket();
        if (!socket) return;
        dom.cardRematchBtn.disabled = true;
        dom.cardRematchBtn.textContent = t('cardRematchWaiting');
        socket.emit('card_rematch', () => {});
      });
    }

    if (dom.cardKeepInTouchBtn) {
      dom.cardKeepInTouchBtn.addEventListener('click', () => {
        const socket = getSocket();
        if (!socket || dom.cardKeepInTouchBtn.disabled) return;
        socket.emit('card_mutual_connect', (res) => {
          if (!res || !res.ok) {
            showToast(isAr() ? (res && res.errorAr) || 'تعذر الطلب.' : (res && res.errorEn) || 'Request failed.');
            return;
          }
          if (res.status === 'waiting_partner') {
            state.mutualStatus = 'requested';
            updateMutualBtn(true);
            showToast(t('youRequestedConnect'), 4000);
          }
        });
      });
    }

    if (dom.cardMiniChatForm) {
      dom.cardMiniChatForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const socket = getSocket();
        const text = dom.cardMiniChatInput.value.trim();
        if (!text || !socket) return;
        dom.cardMiniChatInput.value = '';
        socket.emit('card_chat', text, (res) => {
          if (res && res.ok) appendMiniChat(res.text, true);
          else if (res) showToast(isAr() ? res.errorAr || res.errorEn : res.errorEn || res.errorAr);
        });
      });
      dom.cardMiniChatForm.querySelectorAll('.react-chip').forEach((btn) => {
        btn.addEventListener('click', () => {
          const socket = getSocket();
          if (!socket) return;
          socket.emit('card_chat', btn.dataset.react, (res) => {
            if (res && res.ok) appendMiniChat(res.text, true);
          });
        });
      });
    }

    if (dom.cardInviteAcceptBtn) {
      dom.cardInviteAcceptBtn.addEventListener('click', () => {
        const socket = getSocket();
        if (!socket || !state.pendingInvite) return;
        const invId = state.pendingInvite.inviteId;
        state.pendingInvite = null;
        dom.cardInviteBanner.classList.add('hidden');
        socket.emit('card_friend_invite_accept', { inviteId: invId }, (res) => {
          if (res && !res.ok) {
            showToast(isAr() ? res.errorAr || res.errorEn : res.errorEn || res.errorAr);
          }
        });
      });
    }
    if (dom.cardInviteDeclineBtn) {
      dom.cardInviteDeclineBtn.addEventListener('click', () => {
        state.pendingInvite = null;
        dom.cardInviteBanner.classList.add('hidden');
      });
    }

    if (window.I18n) {
      window.I18n.onChange(() => {
        if (state.inArena && state.tableData) {
          renderTable();
          updateMutualBtn(!dom.cardKeepInTouchBtn.disabled || state.mutualStatus !== 'idle');
        }
      });
    }

    return {
      wireSocketEvents,
      updateArenaCounts,
      leaveArenaToHome,
      isInArena: () => state.inArena
    };
  }

  window.createCardArenaController = createCardArenaController;
})();
