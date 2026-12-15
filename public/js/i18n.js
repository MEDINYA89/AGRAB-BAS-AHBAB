/* Bilingual i18n Engine (English + Arabic) — Aghrab Global / أغراب بس أحباب | Developed by Moath Mubarak */
(function () {
  'use strict';

  const STORAGE_KEY = 'aghrab_lang';

  const DICT = {
    en: {
      pageTitle: 'Aghrab Global | Strangers & Friends — Worldwide Chat & Games',
      brandName: 'Aghrab Global',
      brandSub: 'Strangers & Friends • Worldwide Lounges',
      apkLabel: 'APK App',
      friendsBtn: 'Friends',
      langSwitch: 'عربي',
      onlineLabel: 'Online:',
      heroHeadline: 'Meet Strangers Worldwide.. Instantly! ✨',
      heroLivePill: '🔥 LIVE NOW AROUND THE WORLD',
      heroMarquee: '🔥 Instant Random Chat  •  📹 Live P2P Video (+18)  •  🃏 4-Player Shadda (Latsh • Pinakol • Basra)  •  ✨ Animated GIFs & Neon Fonts  •  🤝 Mutual Friends Forever  •  🌍 150+ Verified Countries',
      heroBadgeFree: '⚡ 100% Free',
      heroBadgeCountries: '🌍 150+ Countries',
      heroBadgeSafe: '🛡️ Zero-Trace Privacy',
      heroTagline: '🌍 All Countries • 🔒 Instant Chat • 🎮 7 Games (Chess & Cards) • 🤝 Mutual Friends',
      yourCountry: 'Your Country (Auto-Verified by IP)',
      verifiedByIp: '🔒 IP Verified',
      matchScope: '1-on-1 Match Scope',
      scopeAll: '🌍 Worldwide (Fastest)',
      scopeSameFirst: '📍 My Country First, then Global',
      scopeSameLocked: '🔒 My Country Only',
      startRandomTitle: 'Start Instant Chat Now',
      startRandomSub: 'Match 1-on-1 worldwide in 1 click • Chess, Cards & 7 built-in games',
      randomPopularBadge: '🔥 Most Popular',
      randomCardTitle: 'Random 1-on-1 Chat',
      randomCardSub: 'Instant chat • Live Voice & Video (+18) • 7 games',
      btnVoiceCall: '📞 Voice',
      btnVideoCall: '📹 Video',
      btnReportVideo: '🚩 Report Video',
      loungeVoiceJoinBtn: '🎙️ Join Voice',
      loungeVoiceQuickJoinBtn: '🎧 Join Voice',
      loungeVoiceLeaveBtn: '🔴 Leave Voice',
      callIncomingVoice: '📞 Stranger is calling you (Voice Call)...',
      callIncomingVideo: '📹 Stranger is calling you (Video Call)...',
      callAcceptBtn: '✅ Accept',
      callDeclineBtn: '✕ Decline',
      callEndBtn: '🔴 End Call',
      callDeclinedToast: '📞 Call was declined.',
      callEndedToast: '📞 Call ended.',
      callMicPermErr: 'Please allow Microphone / Camera permission to start the call.',
      enterHereCta: '⚡ Enter Here',
      enterVideoCta: 'Click to Enter 📹',
      playShaddaCta: 'Play Now 🃏',
      enterLoungeCta: 'Enter Lounge 🌍',
      inviteFriendsBtn: '🎁 Invite Friends & Earn 👑',
      loungeInviteBtn: '🎁 Invite Friend',
      refModalTitle: '🎁 Invite Friends & Earn 👑 Ambassador',
      refModalDesc: 'Share your personal invite link on WhatsApp or Telegram — bring 3 friends and unlock the Official 👑 Aghrab Ambassador badge!',
      refInvitedLabel: 'Friends invited via your link:',
      refCopyBtn: '📋 Copy Invite Link',
      refWaBtn: '💬 Share on WhatsApp',
      refTgBtn: '✈️ Share on Telegram',
      refNativeBtn: '📲 More Apps',
      refLinkCopied: '🔗 Your personal invite link is copied! Share it now.',
      openTablesTitle: '🔥 Open Tables Right Now (1-Click Join)',
      openTablesEmpty: 'No players waiting right now — pick a game below to open the first table!',
      openTablesJoinBtn: '⚡ Join Now',
      waInviteTableBtn: '💬 WhatsApp Invite',
      shareWinBtn: '📸 Share Win',
      victoryModalTitle: '🏆 Share Your Victory Card!',
      victoryShareImgBtn: '📲 Share Image / Story',
      victoryWaChallengeBtn: '💬 WhatsApp Challenge',
      victoryDownloadBtn: '⬇️ Save Image (PNG)',
      videoChatTitle: 'Live Video Chat',
      videoChatSub: 'P2P camera chat with blur shield',
      loungesTitle: 'Active Public Lounge',
      loungesSub: 'Jump straight into the live group chat (+ switch country inside)',
      chooseCountryLoungeLink: 'Choose Specific Country',
      pwaInstallBtn: '📲 Install App (Home Screen)',
      pwaInstalledToast: '✅ App added to your home screen! Come back anytime in 1 tap.',
      leaderboardTitle: '🏆 Top Shadda Champions',
      leaderboardEmpty: 'Play Shadda rounds while signed in to climb the Hall of Fame!',
      videoLivePill: 'Live:',
      videoSearching: '📹 Searching for a video partner...',
      videoConnecting: '🔄 Connecting camera P2P...',
      videoLiveBadge: '🔴 Live P2P',
      videoBlurNotice: '🛡️ Video starts blurred for your safety',
      videoRevealBtn: '👁️ Reveal Video',
      videoRevealShort: '👁️ Reveal',
      videoBlurBtn: '🙈 Blur',
      videoMute: '🎤 Mute',
      videoUnmute: '🔇 Unmute',
      videoCamOff: '📷 Cam Off',
      videoCamOn: '📷 Cam On',
      videoFlipCam: '🔄 Flip',
      videoNoCamErr: 'Camera or microphone is not supported in this browser.',
      videoPermDeniedErr: 'Please allow Camera & Microphone permission to start Video Chat.',
      videoConnected: '📹 Video matched with someone from ({country})! Tap Reveal when ready.',
      videoPartnerLeft: '⚠️ Video partner left — matching next stranger...',
      ageGateTitle: '🔞 18+ Age Verification & Strict Video Safety',
      ageGateDesc: 'Live Video Chat is strictly for adults (18 years and older). Minors and children are strictly prohibited.',
      ageGateRule1: '🚸 No children or anyone under 18 years old allowed on camera.',
      ageGateRule2: '🔞 Zero tolerance for nudity, indecent exposure, or sexual acts.',
      ageGateRule3: '🚫 Any violation triggers an INSTANT automatic platform-wide ban (24 hours to 7 days).',
      ageGateRule4: '📸 Safety Evidence: If a user submits a violation report, one single still frame from the reported video is sent to moderators for verification only.',
      ageGateCheck: 'I confirm that I am 18 years or older and accept the strict instant-ban policy.',
      ageGateConfirmBtn: '✅ I am 18+ — Enter Video',
      ageGateUnder18Btn: '🚪 Under 18 — Exit',
      ageGateUnder18Msg: '🚸 Access denied: Video Chat is strictly restricted to users 18 years and older.',
      videoReportTitle: '🚨 Strict Video Violation Report',
      videoReportDesc: 'Select the violation below. Severe violations trigger an INSTANT platform-wide ban and kick the user from the entire site.',
      vReasonNudity: '🔞 Nudity / Explicit or Indecent Content (Instant 24h Platform Ban)',
      vReasonUnderage: '🚸 Child / Underage User Under 18 (Instant 24h Platform Ban)',
      vReasonHarassment: '⚠️ Harassment or Inappropriate Behavior (Instant 2h Ban)',
      vReasonProfanity: '🤬 Abusive Language or Hate Speech (Instant 2h Ban)',
      vReasonSpam: '📢 Spam or Scam (Instant 2h Ban)',
      confirmStrictVideoReport: '🚫 Report & Ban from Platform Now',
      banOverlayBadge: '🚫 PLATFORM ACCESS BLOCKED',
      banOverlayTitle: 'You Have Been Banned from the Platform',
      banOverlaySub: 'Access to Video, Chat, Shadda, and Lounges is suspended due to a strict safety policy violation.',
      loungesTitle: 'World Country Lounges',
      loungesSub: 'Live group chat & voice lounge for every country in the world',
      cardArenaTitle: 'Shadda',
      cardArenaSub: '4-Player & 2-Player • Latsh • Pinakol • Basra + Invite Link',
      cardArenaBadge: 'Tables:',
      cardLobbyTitle: '🃏 Shadda — Choose Your Game',
      cardLobbySub: 'Play 4-player or 2-player with strangers worldwide, or create a private invite link for friends!',
      players4Btn: '👥👥 4 Players (Full Table)',
      players2Btn: '👥 2 Players (Fast)',
      playRandomBtn: '🎲 Play with Strangers',
      createInviteLinkBtn: '🔗 Create Invite Link',
      copyInviteLinkBtn: '📋 Copy Invite Link',
      shareInviteLinkBtn: '📲 Share Link',
      inviteLinkCopied: '🔗 Shadda invite link copied! Send it to friends so they join your table.',
      inviteLinkHint: 'Share this link with friends — the game starts automatically as soon as all seats are filled!',
      seatsFilledLabel: 'Seats:',
      partnerBadge: '🤝 Partner',
      latshTitle: '♠️ Latsh / Tarneeb (2v2 Teams or 2P)',
      latshDesc: '52 cards • Pick Trump suit • 4-player 2v2 Teams or 2P • 13 tricks per round',
      pinakolTitle: '♦️ Pinakol / Hand Rummy (4P or 2P)',
      pinakolDesc: 'Double deck + 4 Jokers in 4P • Draw, Meld Sets & Runs, Close hand to win',
      basraArenaTitle: '🃏 Classic Basra (2P)',
      basraArenaDesc: '52 cards • Sum capture + J & 7♦ Sweep • Basra +10 bonus',
      cardSearching: '🔍 Searching for a Card Arena opponent...',
      cardLeaveTable: '🚪 Leave',
      cardRematch: '🔄 Next Round',
      cardRematchWaiting: '⏳ Waiting for opponent...',
      cardChooseTrump: 'Pick the Trump Suit (حكم):',
      cardWaitTrump: '⏳ Waiting for opponent to choose Trump...',
      cardTrumpBadge: 'Trump:',
      cardYourTurn: '🟢 Your Turn!',
      cardOppTurn: '⏳ Opponent Turn...',
      cardDrawDeck: '🂠 Draw Deck',
      cardTakeDiscard: '📥 Take Table',
      cardMeldBtn: '⬇️ Meld Selected',
      cardDiscardBtn: '📤 Discard Selected',
      cardYouWonRound: '🏆 You Won the Round!',
      cardOppWonRound: '🤝 Opponent Won the Round',
      cardDrawRound: '🤝 Round Draw!',
      cardOppLeft: '⚠️ Opponent left the table.',
      cardChatPlaceholder: 'Quick table chat...',
      cardInviteFriendBtn: '🃏 Play Cards',
      cardInviteSent: '🃏 Card game invite sent to {name}!',
      cardInvitePrompt: '🃏 {name} invited you to play {game}!',
      cardInviteAccept: '✅ Accept & Play',
      cardInviteDecline: '✕',
      savedRoomsTitle: '📌 Your Saved Rooms (Same Group)',
      savedRoomsGuestHint: 'Sign in to automatically save your Shadda rooms & scores with the same friends!',
      savedRoomsEmpty: 'No saved rooms yet — create an invite link or play with registered friends to save your room automatically!',
      savedRoomReopenBtn: '▶️ Open Room & Ping Group',
      savedRoomPingPrompt: '📌 {name} reopened your saved room ({game}) — tap to join!',
      inLoungesBadge: 'Live:',
      legalPrefix: 'By entering you confirm you are 18+ and agree to treat everyone respectfully •',
      apkInlineLink: '📲 Download Android App (APK)',

      searchingTitle: 'Searching for a stranger...',
      searchingSub: 'Finding someone online for you right now',
      btnKeepInTouch: '🤝 Keep in Touch',
      btnKeepInTouchWaiting: '⏳ Waiting for partner...',
      btnKeepInTouchAccept: '🤝 Accept Match!',
      btnKeepInTouchDone: '✅ Friends!',
      btnExit: '🧹 Exit',
      btnReport: '🚩 Report',
      btnNext: 'Next ⏭️',
      gamesLabel: '🎮 Games (7):',
      gameChess: '♟️ Chess',
      gameBasra: '🃏 Cards (Basra)',
      gameTtt: '❌ Tic-Tac-Toe',
      gameC4: '🔴 Connect Four',
      gameRps: '✊ Rock Paper Scissors',
      gameWyr: '🎲 Would You Rather',
      gameIce: '💡 Icebreaker',
      typingNow: 'Stranger is typing...',
      recordingVoice: 'Recording voice:',
      cancel: 'Cancel',
      chatPlaceholder: 'Type your message...',
      send: 'Send',

      loungeGlobalTitle: 'Global World Lounge',
      loungeMembersPrefix: 'People in this lounge:',
      loungeMembersSuffix: '• Ephemeral & Zero Storage',
      btnSwitchRandom: '💬 1-on-1 Chat',
      loungePlaceholder: 'Share a message in the lounge...',

      chooseLoungeTitle: '🌍 Choose a Country Lounge',
      nicknameLabel: 'Temporary Nickname (optional)',
      nicknamePlaceholder: 'Leave empty for an automatic nickname...',
      searchCountryPlaceholder: '🔍 Search any country...',

      reportTitle: '🚩 Report User',
      reportDesc: 'Select the reason so moderators can review the issue. You will never be matched with this user again.',
      reasonProfanity: '🤬 Offensive language / Abuse',
      reasonHarassment: '🚨 Harassment or explicit content',
      reasonSpam: '📢 Spam or external links',
      reasonScam: '🎭 Impersonation or scam',
      reasonOther: '⚠️ Other violation',
      confirmReport: 'Confirm Report & Block',

      maintBadge: '🚧 Maintenance Mode Active',
      maintTitle: 'Platform Under Maintenance',
      maintRetry: '🔄 Check Status Again',

      authTitle: '🤝 Mutual Friends Account',
      authMatchBanner: '🎉 You both agreed to keep in touch! Create a quick account or sign in to become Friends and message anytime.',
      authTabRegister: 'Create Account',
      authTabLogin: 'Sign In',
      usernameLabel: 'Username (English letters, numbers, _)',
      usernamePlaceholder: 'e.g. alex_99',
      displayNameLabel: 'Display Name',
      displayNamePlaceholder: 'How your friends see you',
      passwordLabel: 'Password (6+ characters)',
      passwordPlaceholder: '••••••••',
      authSubmitRegister: 'Create Account & Connect 🤝',
      authSubmitLogin: 'Sign In 🔐',

      friendsTitle: '👥 My Mutual Friends',
      friendsSubtitle: 'Only people you mutually agreed to stay in touch with appear here.',
      friendsEmpty: 'No friends yet! In a 1-on-1 chat, click «🤝 Keep in Touch» — once both sides agree, you can register and message here anytime.',
      signInToSeeFriends: 'Sign in or create a free account to view your mutual friends and private messages.',
      openSignInBtn: '🔐 Sign In / Create Account',
      signOutBtn: 'Sign Out',
      dmSelectHint: 'Select a friend to open your private chat.',
      dmPlaceholder: 'Message your friend...',
      friendOnline: 'Online',
      friendOffline: 'Offline',
      removeFriendConfirm: 'Remove this friend? You will no longer be able to message each other.',

      footerRights: '© 2026 Aghrab Global (Strangers & Friends) — All Rights Reserved',
      footerDev: 'Developed by',
      devName: 'Moath Mubarak',
      footerContactLabel: 'Contact:',
      footerVisitsLabel: 'Total Visitors:',

      // Dynamic messages
      strangerFrom: 'Stranger from {country}',
      connectedSub: 'Connected now • Instant & Private',
      matchedSys: '🎉 Matched with someone from ({country}). Say hi, play a game, or click «🤝 Keep in Touch» if you click!',
      relaxedSys: '🌍 Expanded search worldwide to match you faster.',
      searchingSys: '⏳ Searching for a chat partner...',
      activeStatsSub: 'In active chats: {active} • Waiting: {waiting}',
      partnerLeftTitle: 'Partner left — auto-matching...',
      partnerLeftSub: 'Automatically finding a new stranger in a moment',
      partnerLeftSys: '⚠️ Partner left the chat. Auto-matching with someone new...',
      partnerWantsConnect: '🤝 The stranger wants to stay in touch! Click «🤝 Accept Match!» above if you agree.',
      youRequestedConnect: '🤝 Request sent! Waiting for the stranger to agree too...',
      bothAgreedSignIn: '🎉 Mutual match! Sign in or create a quick account now to save each other as Friends.',
      waitingPartnerAccount: '✅ Your account is linked! Waiting for your partner to finish signing in...',
      partnerReadyWaitingYou: '🎉 Your partner linked their account! Finish signing in so you both become Friends.',
      friendsLinkedNow: '🎉 You and {name} (@{username}) are now Mutual Friends! Open «👥 Friends» anytime to keep messaging.',
      newDmToast: '💬 New message from {name}',
      loungeWelcome: '{flag} Welcome ({nick}) to {lounge}! Please be respectful.',
      soundOn: 'Sound effects enabled 🔊',
      soundOff: 'Sound muted 🔇',
      panicCleared: '🧹 Chat cleared and exited immediately.',
      inviteTitle: '✨ Invite a friend or wait a moment',
      inviteBody: 'As soon as anyone joins worldwide, you will be matched automatically with a chime!',
      inviteCopyBtn: '📋 Copy Platform Link to Share',
      inviteCopied: 'Platform link copied! Share it with friends 🚀'
    },
    ar: {
      pageTitle: 'أغراب بس أحباب | Aghrab Global — دردشة عالمية وديوانية لكل دولة',
      brandName: 'أغراب بس أحباب',
      brandSub: 'دردشة عالمية عشوائية • ديوانية لكل دولة',
      apkLabel: 'تطبيق APK',
      friendsBtn: 'الأصدقاء',
      langSwitch: 'EN',
      onlineLabel: 'متصل الآن:',
      heroHeadline: 'التقِ بغرباء من العالم.. بلحظة! ✨',
      heroLivePill: '🔥 بث وتواصل حيّ حول العالم الآن',
      heroMarquee: '🔥 دردشة فورية بلا تسجيل  •  📹 فيديو مباشر P2P (+18)  •  🃏 شدّة رباعي: لطش • بناكل • باصرة  •  ✨ ملصقات GIF ومؤثرات خطوط نيون  •  🤝 توافق وأصدقاء للأبد  •  🌍 150+ دولة موثّقة',
      heroBadgeFree: '⚡ مجاني 100%',
      heroBadgeCountries: '🌍 150+ دولة',
      heroBadgeSafe: '🛡️ خصوصية بلا أثر',
      heroTagline: '🌍 كل دول العالم • 🔒 بدون تسجيل إلزامي • 🎮 7 ألعاب • 🤝 توافق وإعادة تراسل',
      yourCountry: 'دولتك (معتمدة تلقائياً من الـ IP)',
      verifiedByIp: '🔒 موثّق بالـ IP',
      matchScope: 'نطاق الدردشة الثنائية',
      scopeAll: '🌍 كل دول العالم (أسرع)',
      scopeSameFirst: '📍 دولتي أولاً ثم العالم',
      scopeSameLocked: '🔒 دولتي فقط',
      startRandomTitle: 'ابدأ الدردشة العشوائية الآن',
      startRandomSub: 'مطابقة فورية بضغطة واحدة مع غرباء العالم • 7 ألعاب مدمجة ومجانية',
      randomPopularBadge: '🔥 الأكثر دخولاً',
      randomCardTitle: 'الدردشة العشوائية',
      randomCardSub: 'دردشة فورية • مكالمة صوت وفيديو (+18) • 7 ألعاب',
      btnVoiceCall: '📞 صوت',
      btnVideoCall: '📹 فيديو',
      btnReportVideo: '🚩 إبلاغ فيديو',
      loungeVoiceJoinBtn: '🎙️ دردشة صوتية',
      loungeVoiceQuickJoinBtn: '🎧 انضم للصوتي',
      loungeVoiceLeaveBtn: '🔴 خروج من الصوتي',
      callIncomingVoice: '📞 الطرف الآخر يدعوك لمكالمة صوتية مباشرة...',
      callIncomingVideo: '📹 الطرف الآخر يدعوك لمكالمة فيديو مباشرة...',
      callAcceptBtn: '✅ قبول',
      callDeclineBtn: '✕ رفض',
      callEndBtn: '🔴 إنهاء المكالمة',
      callDeclinedToast: '📞 تم رفض طلب المكالمة.',
      callEndedToast: '📞 انتهت المكالمة.',
      callMicPermErr: 'يرجى السماح بإذن الميكروفون أو الكاميرا لبدء المكالمة.',
      enterHereCta: '⚡ ادخل هنا',
      enterVideoCta: 'انقر للدخول 📹',
      playShaddaCta: 'العب الآن 🃏',
      enterLoungeCta: 'ادخل الديوانية 🌍',
      inviteFriendsBtn: '🎁 ادعُ أصدقاءك واكسب 👑',
      loungeInviteBtn: '🎁 ادعُ صديقاً',
      refModalTitle: '🎁 ادعُ أصدقاءك واحصل على وسام 👑 سفير أغراب',
      refModalDesc: 'شارك رابط الدعوة الخاص بك على واتساب أو تيليجرام — اجلب 3 أصدقاء فقط لفتح لقب 👑 سفير أغراب الرسمي!',
      refInvitedLabel: 'الأصدقاء الذين دخلوا عبر رابطك:',
      refCopyBtn: '📋 نسخ رابط الدعوة',
      refWaBtn: '💬 مشاركة عبر واتساب',
      refTgBtn: '✈️ مشاركة عبر تيليجرام',
      refNativeBtn: '📲 تطبيقات أخرى',
      refLinkCopied: '🔗 تم نسخ رابط الدعوة الخاص بك! أرسله لأصدقائك الآن.',
      openTablesTitle: '🔥 طاولات مفتوحة الآن (انضمام فوري بضغطة واحدة)',
      openTablesEmpty: 'لا توجد طاولات بانتظار لاعبين حالياً — اختر لعبة بالأسفل لفتح أول طاولة فوراً!',
      openTablesJoinBtn: '⚡ انضم الآن',
      waInviteTableBtn: '💬 دعوة عبر واتساب',
      shareWinBtn: '📸 شارك فوزك',
      victoryModalTitle: '🏆 شارك بطاقة فوزك وتحدّ أصدقاءك!',
      victoryShareImgBtn: '📲 مشاركة الصورة / ستوري',
      victoryWaChallengeBtn: '💬 تحدّي عبر واتساب',
      victoryDownloadBtn: '⬇️ حفظ الصورة (PNG)',
      videoChatTitle: 'دردشة فيديو مباشرة',
      videoChatSub: 'كاميرا P2P مع درع التمويه الآمن',
      loungesTitle: 'الديوانية العامة النشطة',
      loungesSub: 'ادخل مباشرة للغرفة المليئة بالمتصلين الآن (ويمكنك تبديل الدولة بالداخل)',
      chooseCountryLoungeLink: 'اختر دولة معينة',
      pwaInstallBtn: '📲 تثبيت سريع على الشاشة الرئيسية',
      pwaInstalledToast: '✅ تم تثبيت المنصة على شاشتك الرئيسية للعودة بضغطة واحدة!',
      leaderboardTitle: '🏆 أبطال شدّة المتصدرون',
      leaderboardEmpty: 'سجّل دخولك والعب شدّة ليظهر اسمك في قائمة الأبطال هنا!',
      videoLivePill: 'مباشر:',
      videoSearching: '📹 جاري البحث عن شريك فيديو الآن...',
      videoConnecting: '🔄 جاري ربط الكاميرا مباشرة (P2P)...',
      videoLiveBadge: '🔴 بث مباشر',
      videoBlurNotice: '🛡️ يتم تمويه الكاميرا تلقائياً لحمايتك قبل الإظهار',
      videoRevealBtn: '👁️ إظهار الفيديو',
      videoRevealShort: '👁️ إظهار',
      videoBlurBtn: '🙈 تمويه',
      videoMute: '🎤 كتم',
      videoUnmute: '🔇 إلغاء الكتم',
      videoCamOff: '📷 إيقاف الكاميرا',
      videoCamOn: '📷 تشغيل الكاميرا',
      videoFlipCam: '🔄 قلب الكاميرا',
      videoNoCamErr: 'الكاميرا أو الميكروفون غير مدعومين في هذا المتصفح.',
      videoPermDeniedErr: 'يرجى السماح بإذن الكاميرا والميكروفون لبدء دردشة الفيديو.',
      videoConnected: '📹 تم الربط بالفيديو مع شخص من ({country})! اضغط إظهار عندما تكون جاهزاً.',
      videoPartnerLeft: '⚠️ غادر شريك الفيديو — جاري الانتقال لشخص جديد...',
      ageGateTitle: '🔞 تأكيد العمر (+18) وسياسة أمان الفيديو الصارمة',
      ageGateDesc: 'قسم دردشة الفيديو مخصّص للبالغين فقط (18 عاماً فأكثر). يُمنع دخول الأطفال أو القاصرين منعاً باتاً.',
      ageGateRule1: '🚸 يُمنع منعاً باتاً دخول الأطفال أو أي شخص أقل من 18 عاماً.',
      ageGateRule2: '🔞 ممنوع التعري أو أي محتوى إباحي أو سلوك غير أخلاقي نهائياً.',
      ageGateRule3: '🚫 أي مخالفة تؤدي إلى حظر تلقائي فوري وطرد كامل من المنصة بالكامل (24 ساعة إلى 7 أيام).',
      ageGateRule4: '📸 إثبات البلاغات: في حال قيام أحد الطرفين بالإبلاغ عن مخالفة فقط، تُلتقط لقطة ثابتة واحدة من الفيديو المُبلّغ عنه لمراجعة الإدارة والتأكد من المخالفة.',
      ageGateCheck: 'أؤكد أن عمري 18 عاماً فأكثر وأوافق على سياسة الحظر الفوري للمخالفات.',
      ageGateConfirmBtn: '✅ عمري 18+ — دخول الفيديو',
      ageGateUnder18Btn: '🚪 أقل من 18 عاماً — خروج',
      ageGateUnder18Msg: '🚸 عذراً: يُمنع دخول من هم دون 18 عاماً حفاظاً على سلامة الأطفال.',
      videoReportTitle: '🚨 بلاغ صارم عن مخالفة فيديو',
      videoReportDesc: 'اختر نوع المخالفة. مخالفات التعري أو القاصرين تؤدي فوراً لحظر المخالف وطرده من المنصة بالكامل.',
      vReasonNudity: '🔞 تعري أو محتوى إباحي / غير أخلاقي (حظر فوري 24 ساعة من المنصة)',
      vReasonUnderage: '🚸 طفل / قاصر أقل من 18 عاماً (حظر فوري 24 ساعة من المنصة)',
      vReasonHarassment: '⚠️ تحرش أو سلوك غير لائق (حظر فوري ساعتين من المنصة)',
      vReasonProfanity: '🤬 ألفاظ مسيئة أو خطاب كراهية (حظر فوري ساعتين)',
      vReasonSpam: '📢 إزعاج أو احتيال (حظر فوري ساعتين)',
      confirmStrictVideoReport: '🚫 إبلاغ وحظر فوري من المنصة',
      banOverlayBadge: '🚫 تم حظر دخولك للمنصة',
      banOverlayTitle: 'تم منعك من استخدام المنصة',
      banOverlaySub: 'تم إيقاف دخولك للفيديو والدردشة والشدّة والديوانيات بسبب مخالفة صارمة لسياسة الأمان والأخلاق.',
      loungesTitle: 'ديوانيات دول العالم',
      loungesSub: 'غرفة جماعية + دردشة صوتية مباشرة لكل دولة في العالم',
      cardArenaTitle: 'شدّة',
      cardArenaSub: 'رباعي (4 لاعبين) وثنائي • لطش • بناكل • باصرة + رابط دعوة',
      cardArenaBadge: 'طاولات:',
      cardLobbyTitle: '🃏 شدّة — اختر لعبتك',
      cardLobbySub: 'العب رباعي (4 لاعبين) أو ثنائي مع غرباء من العالم، أو أنشئ رابط دعوة خاص لإرساله لأصدقائك!',
      players4Btn: '👥👥 رباعي (4 لاعبين)',
      players2Btn: '👥 ثنائي (2 لاعبين)',
      playRandomBtn: '🎲 العب مع غرباء',
      createInviteLinkBtn: '🔗 إنشاء رابط دعوة',
      copyInviteLinkBtn: '📋 نسخ رابط الدعوة',
      shareInviteLinkBtn: '📲 مشاركة الرابط',
      inviteLinkCopied: '🔗 تم نسخ رابط دعوة طاولة الشدّة! أرسله لأصدقائك لينضموا فوراً.',
      inviteLinkHint: 'أرسل هذا الرابط لأصدقائك — تبدأ اللعبة تلقائياً فور اكتمال المقاعد!',
      seatsFilledLabel: 'المقاعد:',
      partnerBadge: '🤝 شريكك',
      latshTitle: '♠️ لطش / حكم (رباعي 2 ضد 2 أو ثنائي)',
      latshDesc: '52 ورقة • اختيار الحكم • فريقان 2 ضد 2 في الرباعي • 13 لطشة',
      pinakolTitle: '♦️ بناكل / هاند (رباعي أو ثنائي)',
      pinakolDesc: 'مجموعتا ورق + 4 جوكر في الرباعي • سحب، تنزيل مجموعات وسيريا وإغلاق اليد',
      basraArenaTitle: '🃏 باصرة كلاسيكية (ثنائي)',
      basraArenaDesc: '52 ورقة • قش المجموع + الولد و7♦ الكومي + بونص باصرة 10+',
      cardSearching: '🔍 جاري البحث عن خصم في ساحة الشدّة...',
      cardLeaveTable: '🚪 مغادرة',
      cardRematch: '🔄 جولة جديدة',
      cardRematchWaiting: '⏳ بانتظار الخصم...',
      cardChooseTrump: 'اختر نوع الحكم (Trump):',
      cardWaitTrump: '⏳ بانتظار الخصم لاختيار الحكم...',
      cardTrumpBadge: 'الحكم:',
      cardYourTurn: '🟢 دورك الآن!',
      cardOppTurn: '⏳ دور الخصم...',
      cardDrawDeck: '🂠 اسحب من الكومة',
      cardTakeDiscard: '📥 خذ من الأرض',
      cardMeldBtn: '⬇️ نزّل تشكيلة',
      cardDiscardBtn: '📤 ارمِ الورقة',
      cardYouWonRound: '🏆 فزت بهذه الجولة!',
      cardOppWonRound: '🤝 فاز الخصم بالجولة',
      cardDrawRound: '🤝 تعادل في الجولة!',
      cardOppLeft: '⚠️ غادر الخصم الطاولة.',
      cardChatPlaceholder: 'دردشة سريعة على الطاولة...',
      cardInviteFriendBtn: '🃏 لعبة شدّة',
      cardInviteSent: '🃏 تم إرسال دعوة الشدّة إلى {name}!',
      cardInvitePrompt: '🃏 دعاك {name} للعب {game}!',
      cardInviteAccept: '✅ قبول واللعب الآن',
      cardInviteDecline: '✕',
      savedRoomsTitle: '📌 غرفك المحفوظة (مع نفس الأصدقاء)',
      savedRoomsGuestHint: 'سجّل دخولك لحفظ غرف الشدّة والنتائج تلقائياً والعودة للعب مع نفس الأشخاص بأي وقت!',
      savedRoomsEmpty: 'لا توجد غرف محفوظة بعد — أنشئ رابط دعوة أو العب مع أصدقاء مسجّلين ليتم حفظ غرفتكم تلقائياً هنا!',
      savedRoomReopenBtn: '▶️ فتح الغرفة ودعوة الأعضاء',
      savedRoomPingPrompt: '📌 فتح {name} غرفتكم المحفوظة ({game}) — اضغط للانضمام الآن!',
      inLoungesBadge: 'متواجد:',
      legalPrefix: 'بالدخول تقرّ بأن عمرك 18 عاماً أو أكثر وتلتزم بالآداب العامة واحترام الآخرين •',
      apkInlineLink: '📲 تحميل تطبيق الأندرويد (APK)',

      searchingTitle: 'جاري البحث عن غريب...',
      searchingSub: 'نبحث لك عن شخص متصل الآن',
      btnKeepInTouch: '🤝 توافق للتواصل',
      btnKeepInTouchWaiting: '⏳ بانتظار موافقة الطرف الآخر...',
      btnKeepInTouchAccept: '🤝 قبول التوافق!',
      btnKeepInTouchDone: '✅ أصبحتما أصدقاء!',
      btnExit: '🧹 خروج',
      btnReport: '🚩 إبلاغ',
      btnNext: 'التالي ⏭️',
      gamesLabel: '🎮 الألعاب (7):',
      gameChess: '♟️ شطرنج',
      gameBasra: '🃏 شدّة (باصرة)',
      gameTtt: '❌ إكس أو',
      gameC4: '🔴 أربعة في صف',
      gameRps: '✊ حجر ورقة مقص',
      gameWyr: '🎲 لو خيروك',
      gameIce: '💡 سؤال كسر جليد',
      typingNow: 'الطرف الآخر يكتب الآن...',
      recordingVoice: 'جاري التسجيل الصوتي:',
      cancel: 'إلغاء',
      chatPlaceholder: 'اكتب رسالتك هنا...',
      send: 'إرسال',

      loungeGlobalTitle: 'الديوانية العالمية العامة',
      loungeMembersPrefix: 'المتواجدون في هذه الديوانية:',
      loungeMembersSuffix: '• محادثة مؤقتة بلا تخزين',
      btnSwitchRandom: '💬 دردشة ثنائية',
      loungePlaceholder: 'شارك رسالتك في الديوانية...',

      chooseLoungeTitle: '🌍 اختر ديوانية الدولة',
      nicknameLabel: 'اسم مستعار مؤقت (اختياري)',
      nicknamePlaceholder: 'اتركه فارغاً لتوليد اسم تلقائي...',
      searchCountryPlaceholder: '🔍 ابحث عن أي دولة في العالم...',

      reportTitle: '🚩 الإبلاغ عن مستخدم',
      reportDesc: 'اختر سبب البلاغ حتى تتمكن الإدارة من معالجة المشكلة بدقة. لن يتم ربطك بهذا المستخدم مجدداً.',
      reasonProfanity: '🤬 ألفاظ غير لائقة / إساءة',
      reasonHarassment: '🚨 تحرش أو محتوى إباحي',
      reasonSpam: '📢 إزعاج أو سبام / روابط',
      reasonScam: '🎭 انتحال أو احتيال',
      reasonOther: '⚠️ مخالفة أخرى',
      confirmReport: 'تأكيد الإبلاغ والحظر',

      maintBadge: '🚧 وضع الصيانة مفعّل',
      maintTitle: 'المنصة قيد التطوير والصيانة حالياً',
      maintRetry: '🔄 التحقق من عودة المنصة',

      authTitle: '🤝 حساب الأصدقاء المتوافقين',
      authMatchBanner: '🎉 اتفق كلاكما على التواصل مجدداً! أنشئ حساباً سريعاً أو سجّل دخولك لحفظ الصداقة والمراسلة بأي وقت.',
      authTabRegister: 'إنشاء حساب جديد',
      authTabLogin: 'تسجيل الدخول',
      usernameLabel: 'اسم المستخدم (حروف إنجليزية أو أرقام أو _)',
      usernamePlaceholder: 'مثال: moath_99',
      displayNameLabel: 'الاسم الظاهر لأصدقائك',
      displayNamePlaceholder: 'كيف يظهر اسمك',
      passwordLabel: 'كلمة المرور (6 أحرف فأكثر)',
      passwordPlaceholder: '••••••••',
      authSubmitRegister: 'إنشاء الحساب والربط 🤝',
      authSubmitLogin: 'تسجيل الدخول 🔐',

      friendsTitle: '👥 قائمة الأصدقاء المتوافقين',
      friendsSubtitle: 'يظهر هنا فقط الأشخاص الذين توافق كلاكما على التواصل مجدداً معهم.',
      friendsEmpty: 'لا يوجد أصدقاء بعد! أثناء أي دردشة ثنائية اضغط «🤝 توافق للتواصل» — وبمجرد موافقة الطرفين يمكنكما التسجيل والمراسلة هنا بأي وقت.',
      signInToSeeFriends: 'سجّل دخولك أو أنشئ حساباً مجانياً لعرض أصدقائك المتوافقين ورسائلك الخاصة.',
      openSignInBtn: '🔐 تسجيل الدخول / إنشاء حساب',
      signOutBtn: 'تسجيل خروج',
      dmSelectHint: 'اختر صديقاً من القائمة لفتح المحادثة الخاصة.',
      dmPlaceholder: 'اكتب رسالة لصديقك...',
      friendOnline: 'متصل الآن',
      friendOffline: 'غير متصل',
      removeFriendConfirm: 'هل تريد إلغاء الصداقة؟ لن يتمكن أي منكما من مراسلة الآخر بعدها.',

      footerRights: '© 2026 أغراب بس أحباب — جميع الحقوق محفوظة',
      footerDev: 'برمجة وتطوير',
      devName: 'معاذ مبارك',
      footerContactLabel: 'للتواصل:',
      footerVisitsLabel: 'إجمالي الزوار منذ البداية:',

      strangerFrom: 'غريب من {country}',
      connectedSub: 'متصل الآن • محادثة فورية وآمنة',
      matchedSys: '🎉 تم ربطك مع شخص من ({country}). ابدأ بالتحية أو الألعاب، واضغط «🤝 توافق للتواصل» إذا أردتما إضافة بعضكما!',
      relaxedSys: '🌍 تم توسيع نطاق البحث عالمياً لربطك بشكل أسرع.',
      searchingSys: '⏳ جاري البحث عن شريك دردشة...',
      activeStatsSub: 'في محادثات نشطة الآن: {active} • بانتظار شريك: {waiting}',
      partnerLeftTitle: 'غادر الطرف الآخر — انتقال تلقائي...',
      partnerLeftSub: 'جاري البحث تلقائياً عن شريك جديد خلال لحظة',
      partnerLeftSys: '⚠️ غادر الطرف الآخر المحادثة. جاري الانتقال تلقائياً لشخص جديد...',
      partnerWantsConnect: '🤝 الطرف الآخر يرغب بالتواصل معك مجدداً! اضغط «🤝 قبول التوافق!» بالأعلى إذا كنت موافقاً.',
      youRequestedConnect: '🤝 تم إرسال رغبتك بالتوافق! بانتظار موافقة الطرف الآخر...',
      bothAgreedSignIn: '🎉 تم التوافق بينكما! سجّل دخولك أو أنشئ حساباً سريعاً الآن لحفظ الصداقة والمراسلة بأي وقت.',
      waitingPartnerAccount: '✅ تم ربط حسابك بنجاح! بانتظار أن يُكمل الطرف الآخر تسجيله...',
      partnerReadyWaitingYou: '🎉 أكمل الطرف الآخر تسجيل حسابه! أكمل تسجيلك الآن لتصبحا صديقين فوراً.',
      friendsLinkedNow: '🎉 أصبحت أنت و{name} (@{username}) صديقين الآن! افتح «👥 الأصدقاء» بأي وقت لإعادة التراسل.',
      newDmToast: '💬 رسالة خاصة جديدة من {name}',
      loungeWelcome: '{flag} أهلاً بك ({nick}) في {lounge}! التزم بالاحترام.',
      soundOn: 'تم تفعيل المؤثرات الصوتية 🔊',
      soundOff: 'تم كتم الصوت 🔇',
      panicCleared: '🧹 تم مسح المحادثة والخروج فوراً.',
      inviteTitle: '✨ ادعُ صديقاً أو انتظر لحظات',
      inviteBody: 'بمجرد دخول أي شخص جديد من العالم سيتم ربطك به تلقائياً مع تنبيه صوتي!',
      inviteCopyBtn: '📋 نسخ رابط المنصة لمشاركته',
      inviteCopied: 'تم نسخ رابط المنصة بنجاح! شاركه مع أصدقائك 🚀'
    }
  };

  const ARAB_COUNTRY_CODES = new Set([
    'JO', 'SA', 'EG', 'AE', 'KW', 'QA', 'BH', 'OM', 'LB', 'SY', 'IQ', 'PS',
    'MA', 'DZ', 'TN', 'LY', 'SD', 'YE', 'MR', 'SO', 'DJ', 'KM'
  ]);
  let hasExplicitUserPref = false;
  let currentLang = 'en';
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'ar' || saved === 'en') {
      currentLang = saved;
      hasExplicitUserPref = true;
    } else {
      const langs = Array.isArray(navigator.languages) && navigator.languages.length
        ? navigator.languages
        : [navigator.language || 'en'];
      if (langs.some((l) => String(l || '').toLowerCase().startsWith('ar'))) {
        currentLang = 'ar';
      }
    }
  } catch {
    currentLang = 'en';
  }

  const listeners = [];

  function t(key, vars = {}) {
    const table = DICT[currentLang] || DICT.en;
    let str = table[key] !== undefined ? table[key] : DICT.en[key] || key;
    for (const [k, v] of Object.entries(vars)) {
      str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
    return str;
  }

  function countryName(country) {
    if (!country) return currentLang === 'ar' ? 'جميع دول العالم' : 'Worldwide';
    if (currentLang === 'en') return country.nameEn || country.name || country.code;
    return country.nameAr || country.name || country.code;
  }

  function loungeLabel(country) {
    if (!country || country.code === 'ALL') {
      return t('loungeGlobalTitle');
    }
    return currentLang === 'en'
      ? `${countryName(country)} Lounge`
      : `ديوانية ${countryName(country)}`;
  }

  function applyDomTranslations() {
    document.documentElement.lang = currentLang;
    document.documentElement.dir = currentLang === 'ar' ? 'rtl' : 'ltr';
    document.title = t('pageTitle');

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const k = el.getAttribute('data-i18n');
      if (k) el.textContent = t(k);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const k = el.getAttribute('data-i18n-placeholder');
      if (k) el.placeholder = t(k);
    });
    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const k = el.getAttribute('data-i18n-title');
      if (k) el.title = t(k);
    });
  }

  function setLang(lang, isManual = true) {
    const next = lang === 'ar' ? 'ar' : 'en';
    currentLang = next;
    if (isManual) {
      hasExplicitUserPref = true;
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore storage restrictions
      }
    }
    applyDomTranslations();
    listeners.forEach((fn) => {
      try {
        fn(next);
      } catch {
        // ignore
      }
    });
  }

  function autoDetectFromCountry(countryCode) {
    if (hasExplicitUserPref) return;
    const code = String(countryCode || '').toUpperCase();
    if (ARAB_COUNTRY_CODES.has(code) && currentLang !== 'ar') {
      setLang('ar', false);
    }
  }

  window.I18n = {
    getLang: () => currentLang,
    isArabic: () => currentLang === 'ar',
    setLang,
    autoDetectFromCountry,
    toggle: () => setLang(currentLang === 'en' ? 'ar' : 'en', true),
    t,
    countryName,
    loungeLabel,
    applyDomTranslations,
    onChange: (fn) => listeners.push(fn)
  };
})();
