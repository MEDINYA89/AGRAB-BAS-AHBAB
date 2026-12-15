/* Bilingual Shadda Card Table UI (4-Player & 2-Player • Latsh • Pinakol • Basra + Invite Links) — Aghrab Global | Moath Mubarak */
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
      selectedMaxPlayers: 4, // default 4-player full table
      tableData: null,
      waitingData: null,
      selectedPinakolIds: new Set(),
      mutualStatus: 'idle',
      pendingInvite: null,
      pendingSavedRoomCode: null,
      savedRooms: [],
      savedRoomsAuth: false,
      openTables: [],
      activeInviteCode: null,
      urlInviteHandled: false
    };

    const dom = {
      openCardLobbyBtn: document.getElementById('openCardLobbyBtn'),
      landingCardTablesCount: document.getElementById('landingCardTablesCount'),
      cardLobbyModal: document.getElementById('cardLobbyModal'),
      closeCardLobbyBtn: document.getElementById('closeCardLobbyBtn'),
      cardPlayerModeSwitcher: document.getElementById('cardPlayerModeSwitcher'),

      cardArenaView: document.getElementById('cardArenaView'),
      cardArenaGameTitle: document.getElementById('cardArenaGameTitle'),
      cardArenaOpponentLabel: document.getElementById('cardArenaOpponentLabel'),
      cardArenaScorePill: document.getElementById('cardArenaScorePill'),
      cardKeepInTouchBtn: document.getElementById('cardKeepInTouchBtn'),
      cardShareVictoryBtn: document.getElementById('cardShareVictoryBtn'),
      cardRematchBtn: document.getElementById('cardRematchBtn'),
      cardLeaveBtn: document.getElementById('cardLeaveBtn'),

      cardArenaWaitingBox: document.getElementById('cardArenaWaitingBox'),
      cardArenaWaitingText: document.getElementById('cardArenaWaitingText'),
      cardWaitingSeatsList: document.getElementById('cardWaitingSeatsList'),
      cardInviteLinkBox: document.getElementById('cardInviteLinkBox'),
      cardInviteLinkInput: document.getElementById('cardInviteLinkInput'),
      whatsappCardInviteBtn: document.getElementById('whatsappCardInviteBtn'),
      copyCardInviteLinkBtn: document.getElementById('copyCardInviteLinkBtn'),
      shareCardInviteLinkBtn: document.getElementById('shareCardInviteLinkBtn'),

      cardTableBoard: document.getElementById('cardTableBoard'),
      cardOtherSeatsRow: document.getElementById('cardOtherSeatsRow'),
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
      cardInviteDeclineBtn: document.getElementById('cardInviteDeclineBtn'),

      savedCardRoomsBox: document.getElementById('savedCardRoomsBox'),
      savedRoomsCountPill: document.getElementById('savedRoomsCountPill'),
      savedCardRoomsGuestHint: document.getElementById('savedCardRoomsGuestHint'),
      savedRoomsSignInBtn: document.getElementById('savedRoomsSignInBtn'),
      savedCardRoomsList: document.getElementById('savedCardRoomsList'),
      openCardTablesBox: document.getElementById('openCardTablesBox'),
      openTablesCountPill: document.getElementById('openTablesCountPill'),
      openCardTablesList: document.getElementById('openCardTablesList')
    };

    function t(key, vars) {
      return window.I18n ? window.I18n.t(key, vars) : key;
    }

    function isAr() {
      return window.I18n && window.I18n.isArabic();
    }

    function gameDisplayName(g, maxP) {
      const modeTag = maxP === 4 ? (isAr() ? ' (رباعي)' : ' (4P)') : maxP === 2 ? (isAr() ? ' (ثنائي)' : ' (2P)') : '';
      if (g === 'latsh') return (isAr() ? '♠️ لطش' : '♠️ Latsh / Tarneeb') + modeTag;
      if (g === 'pinakol') return (isAr() ? '♦️ بناكل' : '♦️ Pinakol / Hand') + modeTag;
      return isAr() ? '🃏 باصرة (ثنائي)' : '🃏 Classic Basra (2P)';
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

    function appendMiniChat(text, mine = false, senderName = null) {
      const line = document.createElement('div');
      line.className = `mini-chat-line ${mine ? 'mine' : 'opp'}`;
      const prefix = mine ? (isAr() ? 'أنت' : 'You') : senderName || (isAr() ? 'لاعب' : 'Player');
      line.textContent = `${prefix}: ${text}`;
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

    function renderWaitingRoom(w) {
      state.waitingData = w;
      dom.cardArenaWaitingBox.classList.remove('hidden');
      dom.cardTableBoard.classList.add('hidden');
      dom.cardArenaGameTitle.textContent = gameDisplayName(w.gameType, w.maxPlayers);

      const joined = (w.players || []).length;
      dom.cardArenaOpponentLabel.textContent = `${t('seatsFilledLabel')} ${joined} / ${w.maxPlayers}`;
      dom.cardArenaWaitingText.textContent = isAr()
        ? `⏳ بانتظار اكتمال الطاولة (${joined} من ${w.maxPlayers} لاعبين)...`
        : `⏳ Waiting for players to fill the table (${joined} / ${w.maxPlayers})...`;

      if (dom.cardWaitingSeatsList) {
        dom.cardWaitingSeatsList.replaceChildren();
        dom.cardWaitingSeatsList.classList.remove('hidden');
        for (let i = 0; i < w.maxPlayers; i += 1) {
          const p = w.players && w.players[i];
          const pill = document.createElement('span');
          pill.className = `waiting-seat-pill${p ? ' filled' : ''}`;
          pill.textContent = p
            ? `${(p.country && p.country.flag) || '🌍'} ${p.displayName}`
            : isAr()
              ? `مقعد ${i + 1} (شاغر)`
              : `Seat ${i + 1} (Open)`;
          dom.cardWaitingSeatsList.appendChild(pill);
        }
      }

      if (w.inviteCode && dom.cardInviteLinkBox && dom.cardInviteLinkInput) {
        state.activeInviteCode = w.inviteCode;
        const shareUrl = `${window.location.origin}/?shadda=${encodeURIComponent(w.inviteCode)}`;
        dom.cardInviteLinkInput.value = shareUrl;
        dom.cardInviteLinkBox.classList.remove('hidden');
      } else if (dom.cardInviteLinkBox) {
        dom.cardInviteLinkBox.classList.add('hidden');
      }
    }

    function renderTable() {
      const data = state.tableData;
      if (!data || !data.state) return;
      const g = data.state;

      dom.cardArenaWaitingBox.classList.add('hidden');
      dom.cardTableBoard.classList.remove('hidden');

      dom.cardArenaGameTitle.textContent = gameDisplayName(data.gameType, data.maxPlayers);
      if (data.maxPlayers === 4) {
        dom.cardArenaOpponentLabel.textContent = isAr()
          ? `طاولة رباعية (4 لاعبين) • الجولة ${g.roundNumber || 1}`
          : `4-Player Table • Round ${g.roundNumber || 1}`;
      } else {
        const oppCountryName = window.I18n ? window.I18n.countryName(data.opponent.country) : '';
        const oppFlag = (data.opponent.country && data.opponent.country.flag) || '🌍';
        dom.cardArenaOpponentLabel.textContent = `${oppFlag} ${data.opponent.displayName} (${oppCountryName})`;
      }

      // Score pill
      if (data.gameType === 'latsh') {
        const lbl = data.maxPlayers === 4 ? (isAr() ? 'فريقك' : 'Your Team') : (isAr() ? 'لطشات' : 'Tricks');
        dom.cardArenaScorePill.textContent = `${lbl}: ${g.yourTricks}-${g.opponentTricks} | ${isAr() ? 'النقاط' : 'Score'}: ${g.yourScore}-${g.opponentScore}`;
      } else if (data.gameType === 'pinakol') {
        dom.cardArenaScorePill.textContent = `${isAr() ? 'الجولة' : 'R'}${g.roundNumber} • ${isAr() ? 'نقاطك' : 'You'} ${g.yourScore} — ${g.opponentScore}`;
      } else {
        dom.cardArenaScorePill.textContent = `${isAr() ? 'نقاطك' : 'You'} ${g.yourScore ?? 0} — ${g.opponentScore ?? 0}`;
      }

      // Render all other seated players (1 opponent in 2P, or 3 players including Partner in 4P!)
      if (dom.cardOtherSeatsRow) {
        dom.cardOtherSeatsRow.replaceChildren();
        const others = g.otherSeats || [];
        others.forEach((seat) => {
          const cardBox = document.createElement('div');
          cardBox.className = `felt-seat-card${seat.isTurn ? ' is-active-turn' : ''}${seat.isTeammate ? ' is-partner' : ''}`;

          const flag = (seat.country && seat.country.flag) || '🌍';
          const nameLine = document.createElement('div');
          nameLine.className = 'felt-seat-name';
          nameLine.textContent = `${flag} ${seat.displayName}`;
          cardBox.appendChild(nameLine);

          const metaLine = document.createElement('div');
          metaLine.className = 'felt-seat-meta';
          const partnerTag = seat.isTeammate ? `${t('partnerBadge')} • ` : '';
          const turnDot = seat.isTurn ? '🟢 ' : '';
          metaLine.textContent = `${turnDot}${partnerTag}🃏 ${seat.cardCount}`;
          cardBox.appendChild(metaLine);

          dom.cardOtherSeatsRow.appendChild(cardBox);
        });
      }

      // Status strip (واضح جداً: يذكر صراحةً من عليه الدور بالرمي أو السحب!) & Rematch button
      const eventText = isAr() ? g.lastEventAr : g.lastEventEn;
      const activeOther = (g.otherSeats || []).find((s) => s.isTurn);
      const otherTurnName = activeOther
        ? `${(activeOther.country && activeOther.country.flag) || '🌍'} ${activeOther.displayName}`
        : isAr()
          ? 'الخصم'
          : 'Opponent';

      let turnPrefix = '';
      if (g.phase === 'round_over') {
        turnPrefix = g.roundWinner === 'you' ? t('cardYouWonRound') : g.roundWinner === 'draw' ? t('cardDrawRound') : t('cardOppWonRound');
      } else if (data.gameType === 'latsh' && g.phase === 'choose_trump') {
        turnPrefix = g.isYourTrumpChoice
          ? (isAr() ? '🟢 دورك! اختر نوع الحكم (Trump) الآن' : '🟢 Your Turn! Pick the Trump suit now')
          : (isAr() ? `⏳ دور ${otherTurnName} لاختيار الحكم...` : `⏳ Waiting for ${otherTurnName} to pick Trump...`);
      } else if (data.gameType === 'pinakol') {
        if (g.isYourTurn) {
          turnPrefix = g.canDraw
            ? (isAr() ? '🟢 دورك! الخطوة 1: اسحب ورقة من الكومة أو الأرض 🂠' : '🟢 Your Turn! Step 1: Draw from Deck or Discard 🂠')
            : (isAr() ? '🟢 دورك! الخطوة 2: نزّل تشكيلة أو اختر ورقة للرمي 📤' : '🟢 Your Turn! Step 2: Meld or Discard 1 card 📤');
        } else {
          turnPrefix = isAr() ? `⏳ دور ${otherTurnName} الآن...` : `⏳ ${otherTurnName}'s turn...`;
        }
      } else {
        if (g.isYourTurn) {
          turnPrefix = isAr() ? '🟢 دورك الآن — اضغط على ورقة لرميها!' : '🟢 Your Turn — Tap a card to play!';
        } else {
          turnPrefix = activeOther && activeOther.isTeammate
            ? (isAr() ? `🤝 دور شريكك ${otherTurnName} بالرمي الآن...` : `🤝 Your partner ${otherTurnName}'s turn...`)
            : (isAr() ? `⏳ دور ${otherTurnName} بالرمي الآن...` : `⏳ ${otherTurnName}'s turn to play...`);
        }
      }
      const trumpTag = g.trumpSuit ? ` • ${t('cardTrumpBadge')} ${g.trumpSuit}` : '';
      dom.cardStatusStrip.textContent = `${turnPrefix}${trumpTag}${eventText ? ` — ${eventText}` : ''}`;
      const isMyActionNow = g.phase !== 'round_over' && (Boolean(g.isYourTurn) || Boolean(g.isYourTrumpChoice));
      dom.cardStatusStrip.classList.toggle('is-my-turn', isMyActionNow);
      dom.cardStatusStrip.classList.toggle('is-opp-turn', g.phase !== 'round_over' && !isMyActionNow);
      if (dom.cardMyHand) {
        dom.cardMyHand.classList.toggle('is-my-turn', Boolean(g.isYourTurn) && g.phase !== 'round_over');
      }

      const roundEnded = g.phase === 'round_over';
      dom.cardRematchBtn.classList.toggle('hidden', !roundEnded);
      if (dom.cardShareVictoryBtn) {
        dom.cardShareVictoryBtn.classList.toggle('hidden', !(roundEnded && g.roundWinner === 'you'));
      }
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

      // === 1. LATSH RENDER (2P & 4P) ===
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
          lbl.textContent = item.isMine ? (isAr() ? 'أنت' : 'You') : (isAr() ? item.nameAr || item.name : item.name);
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

      // === 2. PINAKOL (HAND RUMMY 2P & 4P) RENDER ===
      if (data.gameType === 'pinakol') {
        const handIds = new Set((g.yourHand || []).map((c) => c.id));
        for (const id of Array.from(state.selectedPinakolIds)) {
          if (!handIds.has(id)) state.selectedPinakolIds.delete(id);
        }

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

        const allMelds = g.allMelds || [];
        if (allMelds.length) {
          dom.cardMeldsTray.classList.remove('hidden');
          allMelds.forEach((m) => {
            const grp = document.createElement('div');
            grp.className = 'meld-group';
            const tag = document.createElement('span');
            tag.className = 'meld-tag';
            tag.textContent = `${m.isMine ? (isAr() ? 'أنت' : 'You') : m.ownerName}:`;
            grp.appendChild(tag);
            m.cards.forEach((c) => grp.appendChild(makePlayingCardEl(c, { clickable: false, small: true })));
            dom.cardMeldsTray.appendChild(grp);
          });
        }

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
                if (state.selectedPinakolIds.has(card.id)) state.selectedPinakolIds.delete(card.id);
                else state.selectedPinakolIds.add(card.id);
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

    function prepareArenaShell(gameType, maxPlayers) {
      state.inArena = true;
      state.activeGameType = gameType;
      state.tableData = null;
      state.waitingData = null;
      state.selectedPinakolIds.clear();
      state.mutualStatus = 'idle';
      updateMutualBtn(false);
      dom.cardMiniChatLog.replaceChildren();
      dom.cardArenaGameTitle.textContent = gameDisplayName(gameType, maxPlayers);
      dom.cardArenaOpponentLabel.textContent = t('cardSearching');
      dom.cardArenaScorePill.textContent = '0 — 0';
      dom.cardArenaWaitingBox.classList.remove('hidden');
      dom.cardTableBoard.classList.add('hidden');
      dom.cardRematchBtn.classList.add('hidden');
      if (dom.cardInviteLinkBox) dom.cardInviteLinkBox.classList.add('hidden');
      if (dom.cardWaitingSeatsList) dom.cardWaitingSeatsList.classList.add('hidden');
      if (onEnterArena) onEnterArena();
      dom.cardArenaView.classList.remove('hidden');
    }

    function copyTextUniversal(text) {
      if (!text) return Promise.resolve(false);
      if (window.AghrabNative && typeof window.AghrabNative.copyToClipboard === 'function') {
        try {
          window.AghrabNative.copyToClipboard(text);
          return Promise.resolve(true);
        } catch {
          // fallback below
        }
      }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        return navigator.clipboard.writeText(text).then(() => true).catch(() => legacyCopy(text));
      }
      return Promise.resolve(legacyCopy(text));
    }

    function legacyCopy(text) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, text.length);
        const ok = document.execCommand('copy');
        ta.remove();
        return Boolean(ok);
      } catch {
        return false;
      }
    }

    function joinRandomQueue(gameType, explicitMaxPlayers = null) {
      const socket = getSocket();
      if (!socket) {
        showToast(isAr() ? 'جاري تجهيز الاتصال...' : 'Connecting...');
        return;
      }
      const requestedCap = explicitMaxPlayers ? (Number(explicitMaxPlayers) === 4 ? 4 : 2) : state.selectedMaxPlayers;
      const maxPlayers = gameType === 'basra' ? 2 : requestedCap;
      prepareArenaShell(gameType, maxPlayers);
      dom.cardArenaWaitingText.textContent = isAr()
        ? `🔍 جاري الانضمام لطاولة ${gameDisplayName(gameType, maxPlayers)} (${maxPlayers} لاعبين)...`
        : `🔍 Joining ${gameDisplayName(gameType, maxPlayers)} (${maxPlayers} players)...`;

      const emitJoin = () => {
        if (!state.inArena) return;
        socket.emit('card_join_queue', { gameType, maxPlayers }, (res) => {
          if (res && !res.ok) {
            showToast(isAr() ? res.errorAr || res.errorEn : res.errorEn || res.errorAr);
            leaveArenaToHome();
            return;
          }
          if (res && !res.matched && res.waitingCount) {
            dom.cardArenaWaitingText.textContent = isAr()
              ? `⏳ أنت الآن في طاولة ${gameDisplayName(gameType, maxPlayers)} (${res.waitingCount} من ${maxPlayers} لاعبين — تبدأ تلقائياً فور الاكتمال)...`
              : `⏳ Seated in ${gameDisplayName(gameType, maxPlayers)} (${res.waitingCount}/${maxPlayers} players — starts automatically when full)...`;
          }
        });
      };
      if (socket.connected) emitJoin();
      else {
        socket.connect();
        socket.once('connect', emitJoin);
      }
    }

    function createPrivateInviteRoom(gameType) {
      const socket = getSocket();
      if (!socket) {
        showToast(isAr() ? 'جاري تجهيز الاتصال...' : 'Connecting...');
        return;
      }
      const maxPlayers = gameType === 'basra' ? 2 : state.selectedMaxPlayers;
      prepareArenaShell(gameType, maxPlayers);
      dom.cardArenaWaitingText.textContent = isAr()
        ? '🔗 جاري إنشاء رابط الدعوة الخاص بالطاولة...'
        : '🔗 Creating your private table invite link...';

      const emitCreate = () => {
        if (!state.inArena) return;
        socket.emit('card_create_private_table', { gameType, maxPlayers }, async (res) => {
          if (!res || !res.ok) {
            showToast(isAr() ? (res && res.errorAr) || 'تعذر إنشاء الطاولة.' : (res && res.errorEn) || 'Could not create table.');
            leaveArenaToHome();
            return;
          }
          if (res.table) {
            renderWaitingRoom(res.table);
            if (res.table.inviteCode) {
              const shareUrl = `${window.location.origin}/?shadda=${encodeURIComponent(res.table.inviteCode)}`;
              const copied = await copyTextUniversal(shareUrl);
              if (copied) showToast(t('inviteLinkCopied'), 4000);
            }
          }
        });
      };
      if (socket.connected) emitCreate();
      else {
        socket.connect();
        socket.once('connect', emitCreate);
      }
    }

    function joinPrivateByCode(code) {
      const socket = getSocket();
      if (!socket || !code) return;
      prepareArenaShell('latsh', 4);
      socket.emit('card_join_private_table', { code }, (res) => {
        if (!res || !res.ok) {
          showToast(isAr() ? (res && res.errorAr) || 'رابط الدعوة منتهي.' : (res && res.errorEn) || 'Invite link expired.', 5000);
          leaveArenaToHome(true);
          return;
        }
        if (!res.started && res.table) {
          renderWaitingRoom(res.table);
        }
      });
    }

    function checkUrlInviteOnConnect() {
      if (state.urlInviteHandled) return;
      try {
        const params = new URLSearchParams(window.location.search);
        const code = params.get('shadda');
        if (code && /^[a-zA-Z0-9]{4,10}$/.test(code.trim())) {
          state.urlInviteHandled = true;
          window.history.replaceState({}, document.title, window.location.pathname);
          joinPrivateByCode(code.trim().toUpperCase());
        }
      } catch {
        // ignore URL parsing errors
      }
    }

    function leaveArenaToHome(skipEmit = false) {
      const socket = getSocket();
      if (state.inArena && socket && !skipEmit) {
        socket.emit('card_leave');
      }
      state.inArena = false;
      state.tableData = null;
      state.waitingData = null;
      state.activeInviteCode = null;
      state.selectedPinakolIds.clear();
      state.mutualStatus = 'idle';
      dom.cardArenaView.classList.add('hidden');
      if (onExitArena) onExitArena();
    }

    function renderSavedRooms() {
      if (!dom.savedCardRoomsList) return;
      if (dom.savedRoomsCountPill) dom.savedRoomsCountPill.textContent = String(state.savedRooms.length);
      if (dom.savedCardRoomsGuestHint) {
        dom.savedCardRoomsGuestHint.classList.toggle('hidden', state.savedRoomsAuth);
      }
      dom.savedCardRoomsList.replaceChildren();
      if (!state.savedRoomsAuth) return;

      if (!state.savedRooms.length) {
        const empty = document.createElement('p');
        empty.className = 'saved-rooms-empty';
        empty.textContent = t('savedRoomsEmpty');
        dom.savedCardRoomsList.appendChild(empty);
        return;
      }

      state.savedRooms.forEach((room) => {
        const card = document.createElement('div');
        card.className = 'saved-room-card';

        const top = document.createElement('div');
        top.className = 'saved-room-top';
        const title = document.createElement('strong');
        title.textContent = `${gameDisplayName(room.gameType, room.maxPlayers)} • #${room.roomCode}`;
        const meta = document.createElement('span');
        meta.className = 'saved-room-meta';
        meta.textContent = isAr()
          ? `🎮 ${room.gamesPlayed || 0} جولات`
          : `🎮 ${room.gamesPlayed || 0} rounds`;
        top.appendChild(title);
        top.appendChild(meta);
        card.appendChild(top);

        const memRow = document.createElement('div');
        memRow.className = 'saved-room-members';
        (room.members || []).forEach((m) => {
          const chip = document.createElement('span');
          chip.className = `saved-member-chip${m.online ? ' is-online' : ''}`;
          const dot = m.online ? '🟢' : '⚪';
          const winTag = m.wins > 0 ? ` 🏆${m.wins}` : '';
          chip.textContent = `${dot} ${m.displayName}${winTag}`;
          memRow.appendChild(chip);
        });
        card.appendChild(memRow);

        const actions = document.createElement('div');
        actions.className = 'saved-room-actions';
        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'ctrl-btn ctrl-match';
        openBtn.textContent = t('savedRoomReopenBtn');
        openBtn.addEventListener('click', () => {
          if (dom.cardLobbyModal) dom.cardLobbyModal.classList.add('hidden');
          reopenSavedRoom(room.roomCode, room.gameType, room.maxPlayers);
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'ctrl-btn ctrl-ghost';
        delBtn.textContent = '🗑️';
        delBtn.title = isAr() ? 'إزالة من غرفي المحفوظة' : 'Remove saved room';
        delBtn.addEventListener('click', async () => {
          try {
            const res = await fetch('/api/card-rooms/leave', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ roomCode: room.roomCode })
            });
            if (res.ok) {
              const data = await res.json();
              state.savedRooms = Array.isArray(data.rooms) ? data.rooms : [];
              renderSavedRooms();
            }
          } catch {
            // ignore
          }
        });

        actions.appendChild(openBtn);
        actions.appendChild(delBtn);
        card.appendChild(actions);
        dom.savedCardRoomsList.appendChild(card);
      });
    }

    function renderOpenTables() {
      if (!dom.openCardTablesList) return;
      const list = Array.isArray(state.openTables) ? state.openTables : [];
      if (dom.openTablesCountPill) dom.openTablesCountPill.textContent = String(list.length);
      dom.openCardTablesList.replaceChildren();
      if (!list.length) {
        const empty = document.createElement('p');
        empty.className = 'open-tables-empty';
        empty.textContent = t('openTablesEmpty');
        dom.openCardTablesList.appendChild(empty);
        return;
      }
      list.forEach((tbl) => {
        const row = document.createElement('div');
        row.className = 'open-table-row';

        const info = document.createElement('div');
        info.className = 'open-table-info';
        const flag = (tbl.hostCountry && tbl.hostCountry.flag) || '🌍';
        const title = document.createElement('strong');
        title.textContent = `${gameDisplayName(tbl.gameType, tbl.maxPlayers)}`;
        const meta = document.createElement('span');
        meta.textContent = isAr()
          ? `${flag} ${tbl.filledSeats}/${tbl.maxPlayers} مقاعد • ينقص ${tbl.seatsLeft} فقط!`
          : `${flag} ${tbl.filledSeats}/${tbl.maxPlayers} seats • Needs ${tbl.seatsLeft} more!`;
        info.appendChild(title);
        info.appendChild(meta);

        const joinBtn = document.createElement('button');
        joinBtn.type = 'button';
        joinBtn.className = 'ctrl-btn ctrl-warn open-table-join-btn';
        joinBtn.textContent = t('openTablesJoinBtn');
        joinBtn.addEventListener('click', () => {
          state.selectedMaxPlayers = tbl.maxPlayers;
          if (dom.cardLobbyModal) dom.cardLobbyModal.classList.add('hidden');
          joinRandomQueue(tbl.gameType, tbl.maxPlayers);
        });

        row.appendChild(info);
        row.appendChild(joinBtn);
        dom.openCardTablesList.appendChild(row);
      });
    }

    function updateOpenTables(tables) {
      if (Array.isArray(tables)) {
        state.openTables = tables;
        renderOpenTables();
      }
    }

    async function loadOpenTables() {
      try {
        const res = await fetch('/api/card-rooms/open', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (data && Array.isArray(data.tables)) {
          state.openTables = data.tables;
          renderOpenTables();
        }
      } catch {
        // ignore
      }
    }

    async function loadSavedRooms() {
      try {
        const res = await fetch('/api/card-rooms/mine', { credentials: 'same-origin', cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        state.savedRoomsAuth = Boolean(data && data.authenticated);
        state.savedRooms = Array.isArray(data && data.rooms) ? data.rooms : [];
        renderSavedRooms();
      } catch {
        // ignore
      }
    }

    function reopenSavedRoom(roomCode, gameType = 'latsh', maxPlayers = 4) {
      const socket = getSocket();
      if (!socket || !roomCode) return;
      prepareArenaShell(gameType, maxPlayers);
      state.activeInviteCode = roomCode;
      dom.cardArenaWaitingText.textContent = isAr()
        ? `📌 جاري فتح غرفتك المحفوظة (#${roomCode}) وإرسال دعوة للأعضاء المتصلين...`
        : `📌 Reopening saved room (#${roomCode}) & notifying online members...`;

      const emitReopen = () => {
        if (!state.inArena) return;
        socket.emit('card_reopen_saved_room', { roomCode }, (res) => {
          if (!res || !res.ok) {
            showToast(isAr() ? (res && res.errorAr) || 'تعذر فتح الغرفة.' : (res && res.errorEn) || 'Could not reopen room.');
            leaveArenaToHome(true);
            return;
          }
          if (!res.started && res.table) {
            renderWaitingRoom(res.table);
            showToast(
              isAr() ? '📌 تم فتح الغرفة المحفوظة وإرسال تنبيه فوري للأعضاء المتصلين!' : '📌 Saved room reopened & online group notified!',
              4500
            );
          }
        });
      };
      if (socket.connected) emitReopen();
      else {
        socket.connect();
        socket.once('connect', emitReopen);
      }
    }

    function wireSocketEvents(socket) {
      socket.on('connect', () => {
        checkUrlInviteOnConnect();
        loadSavedRooms();
        // إذا كان المضيف أو اللاعب ينتظر داخل طاولة رابط دعوة وانقطع اتصاله لحظياً (مثلاً ذهب لواتساب)، يُعاد ربطه تلقائياً!
        if (state.inArena && state.activeInviteCode && !state.tableData) {
          joinPrivateByCode(state.activeInviteCode);
        }
      });
      if (socket.connected) {
        checkUrlInviteOnConnect();
        loadSavedRooms();
      }

      socket.on('saved_card_rooms_updated', ({ rooms } = {}) => {
        if (Array.isArray(rooms)) {
          state.savedRoomsAuth = true;
          state.savedRooms = rooms;
          renderSavedRooms();
        }
      });

      socket.on('card_saved_room_ping', (ping) => {
        if (!ping || !ping.roomCode) return;
        state.pendingInvite = null;
        state.pendingSavedRoomCode = ping.roomCode;
        dom.cardInviteText.textContent = t('savedRoomPingPrompt', {
          name: ping.fromName || 'Friend',
          game: gameDisplayName(ping.gameType, ping.maxPlayers)
        });
        dom.cardInviteBanner.classList.remove('hidden');
        if (window.ChatAudio) window.ChatAudio.playMatch();
      });

      socket.on('card_table_waiting', (waitingPayload) => {
        if (!state.inArena) {
          prepareArenaShell(waitingPayload.gameType, waitingPayload.maxPlayers);
        }
        renderWaitingRoom(waitingPayload);
      });

      socket.on('card_match_started', (data) => {
        state.inArena = true;
        state.tableData = data;
        state.waitingData = null;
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

      socket.on('card_rematch_requested', ({ votesCount, needed } = {}) => {
        showToast(
          isAr()
            ? `🔄 طلب جولة جديدة (${votesCount || 1}/${needed || 2}) — اضغط «جولة جديدة» للموافقة.`
            : `🔄 Next Round requested (${votesCount || 1}/${needed || 2}) — click «Next Round» to join!`,
          4500
        );
      });

      socket.on('card_chat_receive', ({ senderName, text }) => {
        if (!state.inArena || !text) return;
        appendMiniChat(text, false, senderName);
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
          game: gameDisplayName(inv.gameType, 2)
        });
        dom.cardInviteBanner.classList.remove('hidden');
        if (window.ChatAudio) window.ChatAudio.playMatch();
      });
    }

    function updateArenaCounts(counts) {
      if (dom.landingCardTablesCount && counts) {
        const total = (counts.activeTables || 0) + (counts.waitingTotal || 0);
        dom.landingCardTablesCount.textContent = String(total);
      }
    }

    // --- DOM Event Bindings ---
    if (dom.cardPlayerModeSwitcher) {
      dom.cardPlayerModeSwitcher.querySelectorAll('.card-mode-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.selectedMaxPlayers = Number(btn.dataset.maxPlayers) === 2 ? 2 : 4;
          dom.cardPlayerModeSwitcher.querySelectorAll('.card-mode-btn').forEach((b) => {
            b.classList.toggle('active', b === btn);
          });
        });
      });
    }

    if (dom.openCardLobbyBtn) {
      dom.openCardLobbyBtn.addEventListener('click', () => {
        dom.cardLobbyModal.classList.remove('hidden');
        loadOpenTables();
        loadSavedRooms();
      });
    }
    if (dom.savedRoomsSignInBtn) {
      dom.savedRoomsSignInBtn.addEventListener('click', () => {
        if (dom.cardLobbyModal) dom.cardLobbyModal.classList.add('hidden');
        const authBtn = document.getElementById('openAuthFromFriendsBtn') || document.getElementById('friendsBtn');
        const authModal = document.getElementById('authModal');
        if (authModal) authModal.classList.remove('hidden');
        else if (authBtn) authBtn.click();
      });
    }
    if (dom.closeCardLobbyBtn) {
      dom.closeCardLobbyBtn.addEventListener('click', () => dom.cardLobbyModal.classList.add('hidden'));
    }
    if (dom.cardLobbyModal) {
      dom.cardLobbyModal.addEventListener('click', (e) => {
        if (e.target === dom.cardLobbyModal) dom.cardLobbyModal.classList.add('hidden');
      });
      dom.cardLobbyModal.querySelectorAll('[data-card-random]').forEach((btn) => {
        btn.addEventListener('click', () => {
          dom.cardLobbyModal.classList.add('hidden');
          joinRandomQueue(btn.dataset.cardRandom);
        });
      });
      dom.cardLobbyModal.querySelectorAll('[data-card-invite]').forEach((btn) => {
        btn.addEventListener('click', () => {
          dom.cardLobbyModal.classList.add('hidden');
          createPrivateInviteRoom(btn.dataset.cardInvite);
        });
      });
    }

    if (dom.copyCardInviteLinkBtn && dom.cardInviteLinkInput) {
      dom.copyCardInviteLinkBtn.addEventListener('click', async () => {
        const url = dom.cardInviteLinkInput.value;
        if (!url) return;
        const ok = await copyTextUniversal(url);
        if (ok) {
          showToast(t('inviteLinkCopied'), 4000);
        } else {
          dom.cardInviteLinkInput.focus();
          dom.cardInviteLinkInput.select();
          showToast(url, 5000);
        }
      });
    }

    if (dom.shareCardInviteLinkBtn && dom.cardInviteLinkInput) {
      dom.shareCardInviteLinkBtn.addEventListener('click', async () => {
        const url = dom.cardInviteLinkInput.value;
        if (!url) return;
        const shareTitle = isAr() ? '🃏 انضم لطاولة الشدّة معي الآن!' : '🃏 Join my Shadda card table now!';
        if (window.AghrabNative && typeof window.AghrabNative.shareLink === 'function') {
          try {
            window.AghrabNative.shareLink(shareTitle, url);
            return;
          } catch {
            // fallback below
          }
        }
        if (navigator.share) {
          try {
            await navigator.share({ title: shareTitle, text: shareTitle, url });
            return;
          } catch {
            // fallback to copy
          }
        }
        const ok = await copyTextUniversal(url);
        showToast(ok ? t('inviteLinkCopied') : url, 4500);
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

    if (dom.cardShareVictoryBtn) {
      dom.cardShareVictoryBtn.addEventListener('click', () => {
        if (!window.AghrabGrowth || !state.tableData) return;
        const gName = gameDisplayName(state.tableData.gameType, state.tableData.maxPlayers);
        const scoreText = dom.cardArenaScorePill ? dom.cardArenaScorePill.textContent : '';
        window.AghrabGrowth.shareVictoryCard({ gameName: gName, scoreText });
      });
    }

    if (dom.whatsappCardInviteBtn) {
      dom.whatsappCardInviteBtn.addEventListener('click', () => {
        const url = dom.cardInviteLinkInput ? dom.cardInviteLinkInput.value : '';
        if (!url || !window.AghrabGrowth) return;
        const gName = state.waitingData
          ? gameDisplayName(state.waitingData.gameType, state.waitingData.maxPlayers)
          : isAr()
            ? 'شدّة'
            : 'Shadda';
        const msg = isAr()
          ? `🃏 تعال العب معنا ${gName} أونلاين الآن على «أغراب بس أحباب» بدون تسجيل!\nاضغط الرابط للانضمام لطاولتنا فوراً:\n${url}`
          : `🃏 Join my ${gName} table live on Aghrab Global (Free, No Sign-up)!\nTap to sit at our table:\n${url}`;
        window.AghrabGrowth.shareWhatsApp(msg);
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
        if (!socket) return;
        if (state.pendingSavedRoomCode) {
          const code = state.pendingSavedRoomCode;
          state.pendingSavedRoomCode = null;
          dom.cardInviteBanner.classList.add('hidden');
          joinPrivateByCode(code);
          return;
        }
        if (!state.pendingInvite) return;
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
        state.pendingSavedRoomCode = null;
        dom.cardInviteBanner.classList.add('hidden');
      });
    }

    if (window.I18n) {
      window.I18n.onChange(() => {
        renderOpenTables();
        if (state.inArena && state.tableData) {
          renderTable();
          updateMutualBtn(!dom.cardKeepInTouchBtn.disabled || state.mutualStatus !== 'idle');
        } else if (state.inArena && state.waitingData) {
          renderWaitingRoom(state.waitingData);
        }
      });
    }

    return {
      wireSocketEvents,
      updateArenaCounts,
      updateOpenTables,
      loadOpenTables,
      leaveArenaToHome,
      checkUrlInviteOnConnect,
      isInArena: () => state.inArena
    };
  }

  window.createCardArenaController = createCardArenaController;
})();
