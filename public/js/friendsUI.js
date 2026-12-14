/* Mutual Consent Friends & Private Re-Messaging UI — Aghrab Global | Developed by Moath Mubarak */
(function () {
  'use strict';

  function createFriendsController({
    getSocket,
    getCountryCode,
    showToast,
    addSystemMessage,
    formatLocalTime
  }) {
    const state = {
      user: null,
      friends: [],
      unreadTotal: 0,
      activeFriendId: null,
      authMode: 'register', // 'register' | 'login'
      pendingConnectionToken: null,
      mutualStatus: 'idle' // 'idle' | 'requested' | 'partner_requested' | 'agreed' | 'linked'
    };

    const dom = {
      friendsOpenBtn: document.getElementById('friendsOpenBtn'),
      friendsUnreadBadge: document.getElementById('friendsUnreadBadge'),
      keepInTouchBtn: document.getElementById('keepInTouchBtn'),

      authModal: document.getElementById('authModal'),
      closeAuthModalBtn: document.getElementById('closeAuthModalBtn'),
      authMatchBanner: document.getElementById('authMatchBanner'),
      authTabRegister: document.getElementById('authTabRegister'),
      authTabLogin: document.getElementById('authTabLogin'),
      authForm: document.getElementById('authForm'),
      authUsernameInput: document.getElementById('authUsernameInput'),
      authDisplayNameGroup: document.getElementById('authDisplayNameGroup'),
      authDisplayNameInput: document.getElementById('authDisplayNameInput'),
      authPasswordInput: document.getElementById('authPasswordInput'),
      authErrorText: document.getElementById('authErrorText'),
      authSubmitBtn: document.getElementById('authSubmitBtn'),

      friendsModal: document.getElementById('friendsModal'),
      closeFriendsModalBtn: document.getElementById('closeFriendsModalBtn'),
      friendsUserMeta: document.getElementById('friendsUserMeta'),
      friendsLogoutBtn: document.getElementById('friendsLogoutBtn'),
      friendsGuestPane: document.getElementById('friendsGuestPane'),
      friendsOpenAuthBtn: document.getElementById('friendsOpenAuthBtn'),
      friendsMainPane: document.getElementById('friendsMainPane'),
      friendsListContainer: document.getElementById('friendsListContainer'),

      dmHeader: document.getElementById('dmHeader'),
      dmPeerName: document.getElementById('dmPeerName'),
      dmPeerStatus: document.getElementById('dmPeerStatus'),
      dmCardGameSelect: document.getElementById('dmCardGameSelect'),
      dmInviteCardBtn: document.getElementById('dmInviteCardBtn'),
      dmRemoveFriendBtn: document.getElementById('dmRemoveFriendBtn'),
      dmEmptyHint: document.getElementById('dmEmptyHint'),
      dmMessagesArea: document.getElementById('dmMessagesArea'),
      dmForm: document.getElementById('dmForm'),
      dmMessageInput: document.getElementById('dmMessageInput')
    };

    function t(key, vars) {
      return window.I18n ? window.I18n.t(key, vars) : key;
    }

    function pickErr(obj, fallback) {
      if (!obj) return fallback;
      const isAr = window.I18n && window.I18n.isArabic();
      return (isAr ? obj.errorAr || obj.error : obj.errorEn || obj.error) || fallback;
    }

    function updateUnreadBadge() {
      if (!dom.friendsUnreadBadge) return;
      if (state.unreadTotal > 0) {
        dom.friendsUnreadBadge.textContent = String(state.unreadTotal > 99 ? '99+' : state.unreadTotal);
        dom.friendsUnreadBadge.classList.remove('hidden');
      } else {
        dom.friendsUnreadBadge.classList.add('hidden');
      }
    }

    function updateKeepInTouchButton(chatActive) {
      if (!dom.keepInTouchBtn) return;
      dom.keepInTouchBtn.classList.remove('is-waiting', 'is-pulse', 'is-linked');
      if (!chatActive) {
        dom.keepInTouchBtn.disabled = true;
        dom.keepInTouchBtn.textContent = t('btnKeepInTouch');
        return;
      }
      if (state.mutualStatus === 'requested') {
        dom.keepInTouchBtn.disabled = true;
        dom.keepInTouchBtn.classList.add('is-waiting');
        dom.keepInTouchBtn.textContent = t('btnKeepInTouchWaiting');
      } else if (state.mutualStatus === 'partner_requested') {
        dom.keepInTouchBtn.disabled = false;
        dom.keepInTouchBtn.classList.add('is-pulse');
        dom.keepInTouchBtn.textContent = t('btnKeepInTouchAccept');
      } else if (state.mutualStatus === 'linked') {
        dom.keepInTouchBtn.disabled = true;
        dom.keepInTouchBtn.classList.add('is-linked');
        dom.keepInTouchBtn.textContent = t('btnKeepInTouchDone');
      } else {
        dom.keepInTouchBtn.disabled = false;
        dom.keepInTouchBtn.textContent = t('btnKeepInTouch');
      }
    }

    function resetRoomMutualState(chatActive = false) {
      state.mutualStatus = 'idle';
      updateKeepInTouchButton(chatActive);
    }

    function setAuthMode(mode) {
      state.authMode = mode === 'login' ? 'login' : 'register';
      dom.authTabRegister.classList.toggle('active', state.authMode === 'register');
      dom.authTabLogin.classList.toggle('active', state.authMode === 'login');
      dom.authDisplayNameGroup.classList.toggle('hidden', state.authMode === 'login');
      dom.authSubmitBtn.textContent =
        state.authMode === 'register' ? t('authSubmitRegister') : t('authSubmitLogin');
      dom.authErrorText.classList.add('hidden');
    }

    function openAuthModal({ fromMatch = false } = {}) {
      dom.authMatchBanner.classList.toggle('hidden', !fromMatch);
      setAuthMode('register');
      dom.authErrorText.classList.add('hidden');
      dom.authModal.classList.remove('hidden');
      dom.authUsernameInput.focus();
    }

    function closeAuthModal() {
      dom.authModal.classList.add('hidden');
    }

    function renderFriendsModal() {
      const signedIn = Boolean(state.user);
      dom.friendsGuestPane.classList.toggle('hidden', signedIn);
      dom.friendsMainPane.classList.toggle('hidden', !signedIn);
      dom.friendsLogoutBtn.classList.toggle('hidden', !signedIn);
      dom.friendsUserMeta.textContent = signedIn
        ? `${state.user.displayName} (@${state.user.username})`
        : '';

      if (!signedIn) return;

      dom.friendsListContainer.replaceChildren();
      if (!state.friends.length) {
        const empty = document.createElement('p');
        empty.className = 'friends-empty-note';
        empty.textContent = t('friendsEmpty');
        dom.friendsListContainer.appendChild(empty);
        closeActiveDmPane();
        return;
      }

      state.friends.forEach((f) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = `friend-row${state.activeFriendId === f.id ? ' active' : ''}`;

        const top = document.createElement('div');
        top.className = 'friend-row-top';

        const nameWrap = document.createElement('span');
        nameWrap.className = 'friend-name';
        const dot = document.createElement('span');
        dot.className = `presence-dot${f.online ? ' online' : ''}`;
        nameWrap.appendChild(dot);
        nameWrap.appendChild(document.createTextNode(`${f.displayName} (@${f.username})`));
        top.appendChild(nameWrap);

        if (f.unread > 0) {
          const badge = document.createElement('span');
          badge.className = 'friend-unread-pill';
          badge.textContent = String(f.unread);
          top.appendChild(badge);
        }

        const preview = document.createElement('span');
        preview.className = 'friend-preview';
        preview.textContent = f.lastMessage || (f.online ? t('friendOnline') : t('friendOffline'));

        item.appendChild(top);
        item.appendChild(preview);
        item.addEventListener('click', () => openFriendThread(f.id));
        dom.friendsListContainer.appendChild(item);
      });

      if (state.activeFriendId) {
        const activeFriend = state.friends.find((x) => x.id === state.activeFriendId);
        if (activeFriend) {
          dom.dmPeerName.textContent = `${activeFriend.displayName} (@${activeFriend.username})`;
          dom.dmPeerStatus.textContent = activeFriend.online ? `🟢 ${t('friendOnline')}` : `⚫ ${t('friendOffline')}`;
        } else {
          closeActiveDmPane();
        }
      }
    }

    function closeActiveDmPane() {
      state.activeFriendId = null;
      dom.dmHeader.classList.add('hidden');
      dom.dmMessagesArea.classList.add('hidden');
      dom.dmForm.classList.add('hidden');
      dom.dmEmptyHint.classList.remove('hidden');
    }

    function appendDmBubble(msg) {
      const isMe = state.user && msg.fromUserId === state.user.id;
      const row = document.createElement('div');
      row.className = `msg-row ${isMe ? 'me' : 'partner'}`;

      const bubble = document.createElement('div');
      bubble.className = 'msg-bubble';
      bubble.textContent = msg.text;

      const timeEl = document.createElement('span');
      timeEl.className = 'msg-time';
      timeEl.textContent = formatLocalTime(msg.sentAt);

      row.appendChild(bubble);
      row.appendChild(timeEl);
      dom.dmMessagesArea.appendChild(row);
      dom.dmMessagesArea.scrollTop = dom.dmMessagesArea.scrollHeight;
    }

    async function openFriendThread(friendId) {
      const friend = state.friends.find((f) => f.id === friendId);
      if (!friend) return;
      state.activeFriendId = friendId;
      dom.dmPeerName.textContent = `${friend.displayName} (@${friend.username})`;
      dom.dmPeerStatus.textContent = friend.online ? `🟢 ${t('friendOnline')}` : `⚫ ${t('friendOffline')}`;
      dom.dmEmptyHint.classList.add('hidden');
      dom.dmHeader.classList.remove('hidden');
      dom.dmMessagesArea.classList.remove('hidden');
      dom.dmForm.classList.remove('hidden');
      dom.dmMessagesArea.replaceChildren();

      try {
        const res = await fetch(`/api/friends/${encodeURIComponent(friendId)}/messages`, {
          credentials: 'same-origin',
          cache: 'no-store'
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          (data.messages || []).forEach(appendDmBubble);
          state.unreadTotal = Number(data.unreadTotal) || 0;
          friend.unread = 0;
          updateUnreadBadge();
          renderFriendsModal();
          dom.dmMessageInput.focus();
        }
      } catch {
        // ignore network hiccup
      }
    }

    async function loadCurrentAccount() {
      try {
        const res = await fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (data && data.ok) {
          state.user = data.user || null;
          state.friends = data.friends || [];
          state.unreadTotal = Number(data.unreadTotal) || 0;
          updateUnreadBadge();
          renderFriendsModal();
        }
      } catch {
        // ignore
      }
    }

    function finalizePendingConnectionIfReady() {
      const socket = getSocket();
      if (!state.pendingConnectionToken || !state.user || !socket) return;
      const tok = state.pendingConnectionToken;
      socket.emit('mutual_finalize_friend', { connectionToken: tok }, (res) => {
        if (!res || !res.ok) return;
        if (res.status === 'waiting_partner_account') {
          showToast(t('waitingPartnerAccount'), 4500);
          addSystemMessage(t('waitingPartnerAccount'), 'success');
        }
      });
    }

    function wireSocketEvents(socket) {
      socket.on('mutual_connect_partner_requested', () => {
        if (state.mutualStatus === 'idle') {
          state.mutualStatus = 'partner_requested';
          updateKeepInTouchButton(true);
          addSystemMessage(t('partnerWantsConnect'), 'success');
          showToast(t('partnerWantsConnect'), 5000);
          if (window.ChatAudio) window.ChatAudio.playMatch();
        }
      });

      socket.on('mutual_connect_agreed', ({ connectionToken }) => {
        state.pendingConnectionToken = connectionToken;
        state.mutualStatus = 'agreed';
        if (!state.user) {
          addSystemMessage(t('bothAgreedSignIn'), 'success');
          openAuthModal({ fromMatch: true });
        } else {
          finalizePendingConnectionIfReady();
        }
      });

      socket.on('mutual_partner_ready', () => {
        if (!state.user && state.pendingConnectionToken) {
          showToast(t('partnerReadyWaitingYou'), 5000);
          openAuthModal({ fromMatch: true });
        }
      });

      socket.on('mutual_friend_linked', ({ friend }) => {
        state.pendingConnectionToken = null;
        state.mutualStatus = 'linked';
        updateKeepInTouchButton(true);
        closeAuthModal();
        const msg = t('friendsLinkedNow', {
          name: (friend && friend.displayName) || 'Friend',
          username: (friend && friend.username) || ''
        });
        addSystemMessage(msg, 'success');
        showToast(msg, 6000);
        if (window.ChatAudio) window.ChatAudio.playWin();
      });

      socket.on('friends_updated', ({ friends, unreadTotal }) => {
        if (Array.isArray(friends)) state.friends = friends;
        if (typeof unreadTotal === 'number') state.unreadTotal = unreadTotal;
        updateUnreadBadge();
        renderFriendsModal();
      });

      socket.on('dm_receive', ({ fromUser, message }) => {
        if (!message) return;
        const isModalOpen = !dom.friendsModal.classList.contains('hidden');
        if (isModalOpen && state.activeFriendId === message.fromUserId) {
          appendDmBubble(message);
          socket.emit('dm_mark_read', message.fromUserId);
        } else {
          showToast(t('newDmToast', { name: (fromUser && fromUser.displayName) || 'Friend' }), 4500);
        }
        if (window.ChatAudio) window.ChatAudio.playMessage();
      });
    }

    // --- DOM Event Listeners ---
    if (dom.keepInTouchBtn) {
      dom.keepInTouchBtn.addEventListener('click', () => {
        const socket = getSocket();
        if (!socket || dom.keepInTouchBtn.disabled) return;
        socket.emit('mutual_connect_request', (res) => {
          if (!res || !res.ok) {
            showToast(pickErr(res, 'Could not send request.'));
            return;
          }
          if (res.status === 'waiting_partner') {
            state.mutualStatus = 'requested';
            updateKeepInTouchButton(true);
            addSystemMessage(t('youRequestedConnect'), 'success');
          }
        });
      });
    }

    if (dom.friendsOpenBtn) {
      dom.friendsOpenBtn.addEventListener('click', () => {
        loadCurrentAccount();
        dom.friendsModal.classList.remove('hidden');
      });
    }
    if (dom.closeFriendsModalBtn) {
      dom.closeFriendsModalBtn.addEventListener('click', () => dom.friendsModal.classList.add('hidden'));
    }
    if (dom.friendsModal) {
      dom.friendsModal.addEventListener('click', (e) => {
        if (e.target === dom.friendsModal) dom.friendsModal.classList.add('hidden');
      });
    }
    if (dom.friendsOpenAuthBtn) {
      dom.friendsOpenAuthBtn.addEventListener('click', () => {
        dom.friendsModal.classList.add('hidden');
        openAuthModal({ fromMatch: false });
      });
    }

    if (dom.closeAuthModalBtn) {
      dom.closeAuthModalBtn.addEventListener('click', closeAuthModal);
    }
    if (dom.authModal) {
      dom.authModal.addEventListener('click', (e) => {
        if (e.target === dom.authModal) closeAuthModal();
      });
    }
    if (dom.authTabRegister) {
      dom.authTabRegister.addEventListener('click', () => setAuthMode('register'));
    }
    if (dom.authTabLogin) {
      dom.authTabLogin.addEventListener('click', () => setAuthMode('login'));
    }

    if (dom.authForm) {
      dom.authForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        dom.authErrorText.classList.add('hidden');
        const endpoint = state.authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
        const body = {
          username: dom.authUsernameInput.value.trim(),
          password: dom.authPasswordInput.value,
          displayName: dom.authDisplayNameInput.value.trim(),
          countryCode: getCountryCode ? getCountryCode() : 'ALL'
        };
        try {
          const res = await fetch(endpoint, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            dom.authErrorText.textContent = pickErr(data, 'Authentication failed.');
            dom.authErrorText.classList.remove('hidden');
            return;
          }
          state.user = data.user;
          state.friends = data.friends || [];
          state.unreadTotal = Number(data.unreadTotal) || 0;
          dom.authPasswordInput.value = '';
          updateUnreadBadge();
          renderFriendsModal();
          closeAuthModal();

          const socket = getSocket();
          if (socket && data.socketAuthToken) {
            socket.emit('auth_sync', data.socketAuthToken, () => {
              finalizePendingConnectionIfReady();
            });
          } else {
            finalizePendingConnectionIfReady();
          }

          if (!state.pendingConnectionToken) {
            dom.friendsModal.classList.remove('hidden');
          }
        } catch {
          dom.authErrorText.textContent = 'Connection error. Try again.';
          dom.authErrorText.classList.remove('hidden');
        }
      });
    }

    if (dom.friendsLogoutBtn) {
      dom.friendsLogoutBtn.addEventListener('click', async () => {
        await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
        state.user = null;
        state.friends = [];
        state.unreadTotal = 0;
        closeActiveDmPane();
        updateUnreadBadge();
        renderFriendsModal();
        const socket = getSocket();
        if (socket) socket.emit('auth_logout_sync');
      });
    }

    if (dom.dmForm) {
      dom.dmForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const socket = getSocket();
        const text = dom.dmMessageInput.value.trim();
        if (!text || !state.activeFriendId || !socket) return;
        dom.dmMessageInput.value = '';
        socket.emit('dm_send', { toUserId: state.activeFriendId, text }, (res) => {
          if (res && res.ok && res.message) {
            appendDmBubble(res.message);
          } else {
            showToast(pickErr(res, 'Could not send message.'));
          }
        });
      });
    }

    if (dom.dmInviteCardBtn) {
      dom.dmInviteCardBtn.addEventListener('click', () => {
        const socket = getSocket();
        if (!socket || !state.activeFriendId) return;
        const gameType = (dom.dmCardGameSelect && dom.dmCardGameSelect.value) || 'latsh';
        const friend = state.friends.find((f) => f.id === state.activeFriendId);
        socket.emit('card_friend_invite', { toUserId: state.activeFriendId, gameType }, (res) => {
          if (res && res.ok) {
            showToast(t('cardInviteSent', { name: (friend && friend.displayName) || 'Friend' }), 4500);
            dom.friendsModal.classList.add('hidden');
          } else {
            showToast(pickErr(res, 'Could not send card invite.'));
          }
        });
      });
    }

    if (dom.dmRemoveFriendBtn) {
      dom.dmRemoveFriendBtn.addEventListener('click', async () => {
        if (!state.activeFriendId) return;
        if (!window.confirm(t('removeFriendConfirm'))) return;
        const fid = state.activeFriendId;
        try {
          const res = await fetch('/api/friends/remove', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ friendId: fid })
          });
          const data = await res.json();
          if (res.ok && data.ok) {
            state.friends = data.friends || [];
            state.unreadTotal = Number(data.unreadTotal) || 0;
            closeActiveDmPane();
            updateUnreadBadge();
            renderFriendsModal();
          }
        } catch {
          // ignore
        }
      });
    }

    if (window.I18n) {
      window.I18n.onChange(() => {
        setAuthMode(state.authMode);
        renderFriendsModal();
        updateKeepInTouchButton(!dom.keepInTouchBtn.disabled || state.mutualStatus !== 'idle');
      });
    }

    loadCurrentAccount();

    return {
      wireSocketEvents,
      resetRoomMutualState,
      updateKeepInTouchButton
    };
  }

  window.createFriendsController = createFriendsController;
})();
