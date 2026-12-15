'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeArabic, inspectAndSanitizeMessage } = require('../src/security/contentFilter');
const { hashClientIp, detectCountryFromHeaders } = require('../src/security/identity');
const { RateLimiter } = require('../src/security/rateLimiter');
const { Matchmaker } = require('../src/matchmaking/matcher');
const { GameEngine } = require('../src/games/gameEngine');
const { sanitizeCountry } = require('../src/config');

test('Arabic normalizer strips diacritics, tatweel, invisible chars, and unifies letters', () => {
  const input = 'أَهْــــلاً\u200B بِكُمْ فِي مَدْرَسَةٍ كَبِيرَى';
  const norm = normalizeArabic(input);
  assert.equal(norm, 'اهلا بكم في مدرسه كبيري');
});

test('Content filter blocks obfuscated profanity and phishing URLs', () => {
  const obfuscated = inspectAndSanitizeMessage('س.ك.س مجاني');
  assert.equal(obfuscated.allowed, false);
  assert.equal(obfuscated.matchedWord, 'سكس');

  const linkMsg = inspectAndSanitizeMessage('ادخل هنا https://evil-phish.example.com/login');
  assert.equal(linkMsg.allowed, false);

  const shortLink = inspectAndSanitizeMessage('تواصل معي على t.me/spammer123');
  assert.equal(shortLink.allowed, false);
});

test('Strict privacy shield redacts phone numbers, emails, and handles to prevent data leaks', () => {
  const res = inspectAndSanitizeMessage(
    'رقمي 079 123 4567 وإيميلي user@example.com وحسابي @my_handle',
    { strictPrivacy: true }
  );
  assert.equal(res.allowed, true);
  assert.ok(!res.cleanedText.includes('079'));
  assert.ok(!res.cleanedText.includes('user@example.com'));
  assert.ok(!res.cleanedText.includes('@my_handle'));
  assert.ok(res.warnings.length >= 2);
});

test('Identity module hashes IPs irreversibly and detects CF-IPCountry', () => {
  const h1 = hashClientIp('192.0.2.10');
  const h2 = hashClientIp('192.0.2.10');
  const h3 = hashClientIp('192.0.2.11');
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
  assert.ok(!h1.includes('192.0.2'));

  const country = detectCountryFromHeaders({ 'cf-ipcountry': 'JO' });
  assert.equal(country.code, 'JO');
  assert.equal(country.name, 'الأردن');
});

test('RateLimiter enforces flood limits and multi-report temporary ban', () => {
  const rl = new RateLimiter({
    maxConnectionsPerIp: 2,
    maxMessagesPerWindow: 2,
    messageWindowMs: 5000,
    maxActionsPerWindow: 5,
    actionWindowMs: 5000,
    reportBanThreshold: 2,
    reportBanDurationMs: 60000
  });

  try {
    assert.equal(rl.registerConnection('ipA').allowed, true);
    assert.equal(rl.registerConnection('ipA').allowed, true);
    assert.equal(rl.registerConnection('ipA').allowed, false);

    assert.equal(rl.checkMessageRate('sock1').allowed, true);
    assert.equal(rl.checkMessageRate('sock1').allowed, true);
    assert.equal(rl.checkMessageRate('sock1').allowed, false);

    const r1 = rl.recordReport('rep1', 'badIp');
    assert.equal(r1.bannedNow, false);
    const r2 = rl.recordReport('rep2', 'badIp');
    assert.equal(r2.bannedNow, true);
    assert.equal(rl.isBanned('badIp').banned, true);
  } finally {
    rl.destroy();
  }
});

test('Matchmaker prioritizes shared tags/country and respects reported blocks', () => {
  const mm = new Matchmaker();

  // نضع مستخدمين مختلفين في الطابور (محظورين عن بعضهما) لاختبار أولوية اختيار الشريك الأفضل لـ s3
  mm.blockPair('h1', 'h2');

  mm.enqueueOrMatch({
    socketId: 's2',
    ipHash: 'h2',
    country: sanitizeCountry('SA'),
    matchScope: 'all',
    lockCountry: false,
    mode: 'games',
    tags: ['أفلام'],
    strictPrivacy: true
  });

  mm.enqueueOrMatch({
    socketId: 's1',
    ipHash: 'h1',
    country: sanitizeCountry('JO'),
    matchScope: 'all',
    lockCountry: false,
    mode: 'games',
    tags: ['برمجة'],
    strictPrivacy: true
  });

  // s3 يشارك الوسم "برمجة" ودولة JO مع s1، فيجب أن يختاره قبل s2
  const match = mm.enqueueOrMatch({
    socketId: 's3',
    ipHash: 'h3',
    country: sanitizeCountry('JO'),
    matchScope: 'all',
    lockCountry: false,
    mode: 'games',
    tags: ['برمجة'],
    strictPrivacy: true
  });

  assert.equal(match.matched, true);
  assert.equal(match.partner.socketId, 's1');
  assert.deepEqual(match.commonTags, ['برمجة']);

  // حظر h3 <-> h1 والتأكد من عدم مطابقتهما مجدداً
  mm.leaveRoom('s3');
  mm.removeFromQueue('s2');
  mm.blockPair('h3', 'h1');
  mm.enqueueOrMatch({
    socketId: 's1',
    ipHash: 'h1',
    country: sanitizeCountry('JO'),
    matchScope: 'all',
    lockCountry: false,
    mode: 'general',
    tags: [],
    strictPrivacy: true
  });
  const blockedAttempt = mm.enqueueOrMatch({
    socketId: 's3',
    ipHash: 'h3',
    country: sanitizeCountry('JO'),
    matchScope: 'all',
    lockCountry: false,
    mode: 'general',
    tags: [],
    strictPrivacy: true
  });
  assert.equal(blockedAttempt.matched, false);
});

test('HTTP server exposes /health, /api/config, and strict Helmet CSP headers without X-Powered-By', async () => {
  const { createAppServer } = require('../src/server');
  const instance = createAppServer();
  await new Promise((resolve) => instance.server.listen(0, '127.0.0.1', resolve));
  const { port } = instance.server.address();

  try {
    const healthRes = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-powered-by'), null);
    const csp = healthRes.headers.get('content-security-policy') || '';
    assert.ok(csp.includes("default-src 'self'"));
    assert.ok(!csp.includes('unsafe-eval'));
    const perms = healthRes.headers.get('permissions-policy') || '';
    assert.ok(perms.includes('camera=(self)'));
    assert.ok(perms.includes('microphone=(self)'));
    const healthBody = await healthRes.json();
    assert.equal(healthBody.status, 'ok');

    const cfgRes = await fetch(`http://127.0.0.1:${port}/api/config`, {
      headers: { 'cf-ipcountry': 'SA' }
    });
    assert.equal(cfgRes.status, 200);
    const cfgBody = await cfgRes.json();
    assert.equal(cfgBody.detectedCountry.code, 'SA');
    assert.ok(Array.isArray(cfgBody.countries) && cfgBody.countries.length > 10);
    assert.ok(typeof cfgBody.clientToken === 'string' && cfgBody.clientToken.includes('.'));
    assert.equal(typeof cfgBody.videoChatEnabled, 'boolean');
    assert.equal(typeof cfgBody.videoRoomsCount, 'number');
    assert.equal(cfgBody.banStatus.banned, false);

    // Anti-clone: block site copier UA, sensitive paths, and hotlinking
    const cloneRes = await fetch(`http://127.0.0.1:${port}/`, {
      headers: { 'user-agent': 'HTTrack 3.49' }
    });
    assert.equal(cloneRes.status, 403);

    const envRes = await fetch(`http://127.0.0.1:${port}/.env`);
    assert.equal(envRes.status, 403);

    const hotlinkRes = await fetch(`http://127.0.0.1:${port}/js/app.js`, {
      headers: { referer: 'https://fake-clone-site.example/index.html' }
    });
    assert.equal(hotlinkRes.status, 403);

    // Admin auth + dashboard period report + live filter toggle + CSV export
    const unauthAdmin = await fetch(`http://127.0.0.1:${port}/api/admin/overview?period=today`);
    assert.equal(unauthAdmin.status, 401);

    const loginRes = await fetch(`http://127.0.0.1:${port}/api/admin/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: process.env.ADMIN_PASSWORD || 'admin2026' })
    });
    assert.equal(loginRes.status, 200);
    const loginBody = await loginRes.json();
    assert.ok(typeof loginBody.csrfToken === 'string' && loginBody.csrfToken.length > 10);
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];

    const overviewRes = await fetch(`http://127.0.0.1:${port}/api/admin/overview?period=7d`, {
      headers: { cookie }
    });
    assert.equal(overviewRes.status, 200);
    const overview = await overviewRes.json();
    assert.equal(overview.ok, true);
    assert.equal(overview.report.period, '7d');
    assert.ok(overview.report.totals.visits >= 1);
    assert.ok(overview.report.totals.blockedCloners >= 2);

    // CSRF protection: POST without X-Admin-CSRF must be rejected (403)
    const noCsrfRes = await fetch(`http://127.0.0.1:${port}/api/admin/settings`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ customBannedWords: ['محاولة'] })
    });
    assert.equal(noCsrfRes.status, 403);

    // Valid CSRF succeeds
    const settingsRes = await fetch(`http://127.0.0.1:${port}/api/admin/settings`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie, 'x-admin-csrf': loginBody.csrfToken },
      body: JSON.stringify({ customBannedWords: ['كلمةاختبار'] })
    });
    assert.equal(settingsRes.status, 200);
    const settingsBody = await settingsRes.json();
    assert.deepEqual(settingsBody.settings.customBannedWords, ['كلمةاختبار']);

    // Direct /admin.html must be hidden (404)
    const rawAdminHtml = await fetch(`http://127.0.0.1:${port}/admin.html`);
    assert.equal(rawAdminHtml.status, 404);

    // TOTP 2FA verification check
    const { generateBase32Secret, computeTotpCode, verifyTotp } = require('../src/security/totp');
    const sec = generateBase32Secret();
    const validCode = computeTotpCode(sec, Math.floor(Date.now() / 1000 / 30));
    assert.equal(verifyTotp(sec, validCode), true);
    assert.equal(verifyTotp(sec, '000000'), false);

    const csvRes = await fetch(`http://127.0.0.1:${port}/api/admin/export?period=7d&format=csv`, {
      headers: { cookie }
    });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes('التاريخ,الزيارات,المطابقات,الرسائل'));

    // Admin v4.0: manual ban, backup download, backup restore, clear incidents
    const banRes = await fetch(`http://127.0.0.1:${port}/api/admin/bans/ban`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie, 'x-admin-csrf': loginBody.csrfToken },
      body: JSON.stringify({ ipHash: 'spammerhash123456', minutes: 15 })
    });
    assert.equal(banRes.status, 200);
    const banBody = await banRes.json();
    assert.equal(banBody.ok, true);
    assert.equal(banBody.bans.length, 1);

    const backupRes = await fetch(`http://127.0.0.1:${port}/api/admin/backup`, {
      headers: { cookie }
    });
    assert.equal(backupRes.status, 200);
    const backupJson = await backupRes.json();
    assert.equal(backupJson.version, '4.0');

    const restoreRes = await fetch(`http://127.0.0.1:${port}/api/admin/backup/restore`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie, 'x-admin-csrf': loginBody.csrfToken },
      body: JSON.stringify(backupJson)
    });
    assert.equal(restoreRes.status, 200);

    // v4.4: /api/app-status synced with Admin Maintenance & APK Update settings
    const appUpdateRes = await fetch(`http://127.0.0.1:${port}/api/admin/settings`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie, 'x-admin-csrf': loginBody.csrfToken },
      body: JSON.stringify({
        maintenanceMode: true,
        maintenanceMessage: 'صيانة تجريبية سريعة',
        appLatestVersion: '4.5',
        appLatestVersionCode: 7,
        appForceUpdate: true
      })
    });
    assert.equal(appUpdateRes.status, 200);

    const statusRes = await fetch(`http://127.0.0.1:${port}/api/app-status`);
    assert.equal(statusRes.status, 200);
    const statusBody = await statusRes.json();
    assert.equal(statusBody.ok, true);
    assert.equal(statusBody.maintenance.enabled, true);
    assert.equal(statusBody.maintenance.message, 'صيانة تجريبية سريعة');
    assert.equal(statusBody.appUpdate.latestVersion, '4.5');
    assert.equal(statusBody.appUpdate.latestVersionCode, 7);
    assert.equal(statusBody.appUpdate.forceUpdate, true);
    assert.equal(statusBody.online, 0);

    // Restore settings cleanly
    await fetch(`http://127.0.0.1:${port}/api/admin/settings`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie, 'x-admin-csrf': loginBody.csrfToken },
      body: JSON.stringify({
        maintenanceMode: false,
        videoChatEnabled: true,
        appLatestVersion: '7.0',
        appLatestVersionCode: 16,
        appForceUpdate: false
      })
    });

    // v7.0: /api/leaderboard returns HTTP 200
    const lbRes = await fetch(`http://127.0.0.1:${port}/api/leaderboard`);
    assert.equal(lbRes.status, 200);
    const lbBody = await lbRes.json();
    assert.equal(lbBody.ok, true);
    assert.ok(Array.isArray(lbBody.leaders));

    // v5.0: Auth registration enforces IP-detected country (GB) and ignores spoofed client country (US)
    const uniqueUser = `global_${Date.now().toString(36)}`;
    const regRes = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-ipcountry': 'GB' },
      body: JSON.stringify({
        username: uniqueUser,
        displayName: 'Alex Global',
        password: 'StrongPassword123',
        countryCode: 'US'
      })
    });
    assert.equal(regRes.status, 201);
    const regBody = await regRes.json();
    assert.equal(regBody.ok, true);
    assert.equal(regBody.user.countryCode, 'GB');
    const userCookie = regRes.headers.get('set-cookie').split(';')[0];

    const meRes = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
      headers: { cookie: userCookie }
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.user.username, uniqueUser);

    // v6.5: /api/card-rooms/mine returns HTTP 200 for both guests and signed-in users
    const guestRoomsRes = await fetch(`http://127.0.0.1:${port}/api/card-rooms/mine`);
    assert.equal(guestRoomsRes.status, 200);
    const guestRoomsBody = await guestRoomsRes.json();
    assert.equal(guestRoomsBody.authenticated, false);

    const userRoomsRes = await fetch(`http://127.0.0.1:${port}/api/card-rooms/mine`, {
      headers: { cookie: userCookie }
    });
    assert.equal(userRoomsRes.status, 200);
    const userRoomsBody = await userRoomsRes.json();
    assert.equal(userRoomsBody.authenticated, true);
    assert.ok(Array.isArray(userRoomsBody.rooms));
  } finally {
    await instance.close();
  }
});

test('GameEngine validates Tic-Tac-Toe, Connect Four, RPS, and Would You Rather cleanly', () => {
  const ge = new GameEngine();
  const room = 'room_test';

  // Tic-Tac-Toe win test
  const tttStart = ge.startTicTacToe(room, 'p1', 'p2');
  const gid = tttStart.forX.gameId;
  assert.equal(ge.playTicTacToe(room, 'p2', gid, 0).error, 'ليس دورك الآن!');
  assert.equal(ge.playTicTacToe(room, 'p1', gid, 0).ok, true);
  assert.equal(ge.playTicTacToe(room, 'p2', gid, 3).ok, true);
  assert.equal(ge.playTicTacToe(room, 'p1', gid, 1).ok, true);
  assert.equal(ge.playTicTacToe(room, 'p2', gid, 4).ok, true);
  const winMove = ge.playTicTacToe(room, 'p1', gid, 2);
  assert.equal(winMove.ok, true);
  assert.equal(winMove.payload.forX.winner, 'X');
  assert.deepEqual(winMove.payload.forX.winLine, [0, 1, 2]);

  // Connect Four vertical win test
  const c4Start = ge.startConnectFour(room, 'p1', 'p2');
  const c4Id = c4Start.forR.gameId;
  for (let i = 0; i < 3; i += 1) {
    assert.equal(ge.playConnectFour(room, 'p1', c4Id, 0).ok, true);
    assert.equal(ge.playConnectFour(room, 'p2', c4Id, 1).ok, true);
  }
  const c4Win = ge.playConnectFour(room, 'p1', c4Id, 0);
  assert.equal(c4Win.ok, true);
  assert.equal(c4Win.payload.forR.winner, 'R');

  // RPS test
  const rps = ge.startRPS(room);
  const m1 = ge.playRPS(room, 'p1', 'p2', rps.gameId, 'rock');
  assert.equal(m1.resolved, false);
  const m2 = ge.playRPS(room, 'p2', 'p1', rps.gameId, 'scissors');
  assert.equal(m2.resolved, true);
  assert.equal(m2.forMe.status, 'lose');
  assert.equal(m2.forPartner.status, 'win');

  // Chess test (Scholar's opening legal move + turn enforcement + resign)
  const chessStart = ge.startChess(room, 'p1', 'p2');
  const chId = chessStart.forW.gameId;
  assert.equal(ge.playChess(room, 'p2', chId, { from: [1, 4], to: [3, 4] }).error, 'ليس دورك الآن!');
  const chMove1 = ge.playChess(room, 'p1', chId, { from: [6, 4], to: [4, 4] });
  assert.equal(chMove1.ok, true);
  assert.equal(chMove1.payload.forB.isYourTurn, true);
  assert.equal(chMove1.payload.forB.board[4][4], 'wP');
  const chResign = ge.playChess(room, 'p2', chId, { resign: true });
  assert.equal(chResign.ok, true);
  assert.equal(chResign.payload.forW.winner, 'w');

  // Basra Shadda (52-card) test
  const basraStart = ge.startBasra(room, 'p1', 'p2');
  const bId = basraStart.forP1.gameId;
  assert.equal(basraStart.forP1.yourHand.length, 4);
  assert.equal(basraStart.forP2.yourHand.length, 4);
  assert.equal(basraStart.forP1.table.length, 4);
  assert.equal(basraStart.forP1.deckRemaining, 40);
  const firstCardId = basraStart.forP1.yourHand[0].id;
  const bMove1 = ge.playBasra(room, 'p1', bId, firstCardId);
  assert.equal(bMove1.ok, true);
  assert.equal(bMove1.payload.forP1.yourHand.length, 3);
  assert.equal(bMove1.payload.forP2.isYourTurn, true);
});

test('MediaValidator allows valid PNG/audio and blocks SVG XSS & spoofed image signatures', () => {
  const { validateMediaDataUrl } = require('../src/security/mediaValidator');

  // 1x1 valid PNG (magic bytes 89 50 4E 47)
  const validPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  assert.equal(validateMediaDataUrl('image', validPng).valid, true);

  // SVG must be blocked (XSS vector)
  const svgAttack = 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+';
  assert.equal(validateMediaDataUrl('image', svgAttack).valid, false);

  // Fake PNG header (HTML disguised as image/png) must be blocked by magic bytes check
  const fakePng = `data:image/png;base64,${Buffer.from('<html><script>alert(1)</script></html>').toString('base64')}`;
  assert.equal(validateMediaDataUrl('image', fakePng).valid, false);

  // Valid short audio/webm payload
  const validAudio = `data:audio/webm;codecs=opus;base64,${Buffer.alloc(256, 1).toString('base64')}`;
  assert.equal(validateMediaDataUrl('audio', validAudio).valid, true);
});

test('RateLimiter liveActiveCountForIp mode prevents connection counter leaks', () => {
  const rl = new RateLimiter({
    maxConnectionsPerIp: 3,
    maxMessagesPerWindow: 5,
    messageWindowMs: 5000,
    maxActionsPerWindow: 10,
    actionWindowMs: 5000,
    reportBanThreshold: 3,
    reportBanDurationMs: 60000
  });
  try {
    // 10 repeated handshakes when actual live socket count is 1 must ALWAYS succeed (no leak!)
    for (let i = 0; i < 10; i += 1) {
      assert.equal(rl.registerConnection('ipLive', 1).allowed, true);
    }
    // Only when real live sockets reach maxConnectionsPerIp (3) is the next connection rejected
    assert.equal(rl.registerConnection('ipLive', 3).allowed, false);
  } finally {
    rl.destroy();
  }
});

test('Global IP country detection & Mutual Consent Accounts/Friends DM flow work securely', () => {
  // Worldwide IP header detection
  const us = detectCountryFromHeaders({ 'cf-ipcountry': 'US' });
  assert.equal(us.code, 'US');
  assert.equal(us.nameEn, 'United States');
  const de = detectCountryFromHeaders({ 'x-country-code': 'DE' });
  assert.equal(de.code, 'DE');
  assert.equal(de.nameEn, 'Germany');

  const { AccountsStore } = require('../src/accounts/store');
  const store = new AccountsStore();
  // Use fresh in-memory maps so test does not collide with local disk data
  store.usersById.clear();
  store.userIdByUsername.clear();
  store.threads.clear();

  try {
    const a = store.register({ username: 'alice_01', displayName: 'Alice', password: 'secret123', countryCode: 'US' });
    assert.equal(a.ok, true);
    const dup = store.register({ username: 'ALICE_01', displayName: 'Dup', password: 'secret123', countryCode: 'US' });
    assert.equal(dup.ok, false);
    const b = store.register({ username: 'omar_jo', displayName: 'Omar', password: 'secret456', countryCode: 'JO' });
    assert.equal(b.ok, true);

    assert.equal(store.login({ username: 'alice_01', password: 'wrong' }).ok, false);
    assert.equal(store.login({ username: 'alice_01', password: 'secret123' }).ok, true);

    // Non-friends cannot DM each other
    assert.equal(store.sendDirectMessage(a.user.id, b.user.id, 'hi').ok, false);

    // 2-way mutual consent handshake required
    const step1 = store.requestMutualConsent('room_99', 'sockA', 'sockB');
    assert.equal(step1.status, 'waiting_partner');
    const step2 = store.requestMutualConsent('room_99', 'sockB', 'sockA');
    assert.equal(step2.status, 'agreed');
    assert.ok(step2.connectionToken);

    const att1 = store.attachAccountToConnection(step2.connectionToken, 'sockA', a.user.id);
    assert.equal(att1.status, 'waiting_partner_account');
    const att2 = store.attachAccountToConnection(step2.connectionToken, 'sockB', b.user.id);
    assert.equal(att2.status, 'friends_linked');

    // Now mutual friends CAN message each other and unread counts update
    const dm = store.sendDirectMessage(a.user.id, b.user.id, 'Nice meeting you!');
    assert.equal(dm.ok, true);
    assert.equal(store.getTotalUnread(b.user.id), 1);
    const msgs = store.getThreadMessages(b.user.id, a.user.id);
    assert.equal(msgs.length, 1);
    assert.equal(store.getTotalUnread(b.user.id), 0);

    // Unfriend cuts off DM immediately
    store.removeFriend(a.user.id, b.user.id);
    assert.equal(store.sendDirectMessage(a.user.id, b.user.id, 'after unfriend').ok, false);
  } finally {
    clearInterval(store.cleanupTimer);
    if (store.saveTimer) clearTimeout(store.saveTimer);
  }
});

test('Shadda Card Arena engines (Latsh, Pinakol, CardArenaManager) enforce rules cleanly', () => {
  const { createLatshGame, chooseLatshTrump, playLatshCard } = require('../src/games/latshEngine');
  const { isValidMeld, createPinakolGame, drawPinakolCard, discardPinakolCard } = require('../src/games/pinakolEngine');
  const { CardArenaManager } = require('../src/games/cardArena');

  // 1. Latsh 4-Player (2v2 Teams, 13 cards each = 52 total)
  const lg4 = createLatshGame(['s1', 's2', 's3', 's4']);
  assert.equal(lg4.numPlayers, 4);
  assert.equal(lg4.hands[0].length, 13);
  assert.equal(lg4.hands[3].length, 13);
  assert.equal(chooseLatshTrump(lg4, 's1', '♠').ok, true);
  assert.equal(playLatshCard(lg4, 's1', lg4.hands[0][0].id).ok, true);
  assert.equal(lg4.turnIdx, 1);

  // 2. Pinakol 4-Player (double deck + 4 Jokers, 10 cards each) + sets & runs with Jokers
  assert.equal(
    isValidMeld([
      { rank: '7', suit: '♠', val: 7, isJoker: false },
      { rank: '7', suit: '♥', val: 7, isJoker: false },
      { rank: '7', suit: '♦', val: 7, isJoker: false }
    ]).valid,
    true
  );
  assert.equal(
    isValidMeld([
      { rank: 'Q', suit: '♥', val: 12, isJoker: false },
      { rank: 'K', suit: '♥', val: 13, isJoker: false },
      { rank: '🃏', suit: '★', val: 0, isJoker: true }
    ]).valid,
    true
  );
  const pg4 = createPinakolGame(['s1', 's2', 's3', 's4']);
  assert.equal(pg4.numPlayers, 4);
  assert.equal(pg4.hands[0].length, 10);
  assert.equal(drawPinakolCard(pg4, 's1', 'stock').ok, true);
  assert.equal(pg4.hands[0].length, 11);
  assert.equal(discardPinakolCard(pg4, 's1', pg4.hands[0][0].id).ok, true);
  assert.equal(pg4.turnIdx, 1);

  // 3. CardArenaManager 4-Player Private Invite Link (?shadda=CODE) flow
  const arena = new CardArenaManager();
  const created = arena.createPrivateLinkTable('latsh', 4, { socketId: 'p1', ipHash: 'h1', displayName: 'P1', country: { code: 'JO', flag: '🇯🇴' } });
  assert.equal(created.ok, true);
  assert.equal(created.table.inviteCode.length, 6);
  assert.equal(arena.joinPrivateLinkTable(created.table.inviteCode, { socketId: 'p2', ipHash: 'h2', displayName: 'P2', country: { code: 'US', flag: '🇺🇸' } }).started, false);
  assert.equal(arena.joinPrivateLinkTable(created.table.inviteCode, { socketId: 'p3', ipHash: 'h3', displayName: 'P3', country: { code: 'GB', flag: '🇬🇧' } }).started, false);
  const fourth = arena.joinPrivateLinkTable(created.table.inviteCode, { socketId: 'p4', ipHash: 'h4', displayName: 'P4', country: { code: 'SA', flag: '🇸🇦' } });
  assert.equal(fourth.ok, true);
  assert.equal(fourth.started, true);
  assert.equal(arena.getQueueCounts().activeTables, 1);

  // 4. Private invite link survives brief host disconnect (10-min TTL) & Basra turn payload is complete
  const basraPriv = arena.createPrivateLinkTable('basra', 2, { socketId: 'b1', ipHash: 'hb1', displayName: 'HostB', country: { code: 'JO', flag: '🇯🇴' } });
  assert.equal(basraPriv.ok, true);
  const bCode = basraPriv.table.inviteCode;
  arena.leaveTable('b1'); // Host momentarily switches to WhatsApp -> link MUST stay alive!
  const rejoined = arena.joinPrivateLinkTable(bCode, { socketId: 'b1_new', ipHash: 'hb1', displayName: 'HostB', country: { code: 'JO', flag: '🇯🇴' } });
  assert.equal(rejoined.ok, true);
  assert.equal(rejoined.started, false);
  const friendJoined = arena.joinPrivateLinkTable(bCode, { socketId: 'b2', ipHash: 'hb2', displayName: 'FriendB', country: { code: 'EG', flag: '🇪🇬' } });
  assert.equal(friendJoined.ok, true);
  assert.equal(friendJoined.started, true);
  const bState0 = arena.buildStateForSeat(friendJoined.table, 0);
  assert.equal(bState0.state.isYourTurn, true);
  assert.equal(bState0.state.otherSeats[0].cardCount, 4);
  assert.ok(bState0.state.lastEventAr.length > 5);
});

test('RateLimiter strictBan enforces instant 24h platform ban and 7-day escalation for repeat video violations', () => {
  const rl = new RateLimiter();
  try {
    const first = rl.strictBan('offender_hash_1', 1440, '🔞 تعري أو محتوى إباحي', true);
    assert.equal(first.banned, true);
    assert.equal(first.durationMinutes, 1440);
    assert.equal(first.strikes, 1);

    const status = rl.isBanned('offender_hash_1');
    assert.equal(status.banned, true);
    assert.equal(status.severe, true);
    assert.ok(status.remainingSec > 1400 * 60);

    const connAttempt = rl.registerConnection('offender_hash_1', 0);
    assert.equal(connAttempt.allowed, false);

    // Repeat offense escalates immediately to 7 days (10080 minutes)
    const second = rl.strictBan('offender_hash_1', 1440, '🔞 تعري أو محتوى إباحي', true);
    assert.equal(second.durationMinutes, 10080);
    assert.equal(second.strikes, 2);
  } finally {
    rl.destroy();
  }
});

test('AccountsStore saves, scores, lists, and backs up persistent Shadda rooms for registered groups', () => {
  const { AccountsStore } = require('../src/accounts/store');
  const store = new AccountsStore();
  try {
    const suffix = Date.now().toString(36);
    const u1 = store.register({ username: `sroom1_${suffix}`, displayName: 'Moath', password: 'Password123', countryCode: 'JO' });
    const u2 = store.register({ username: `sroom2_${suffix}`, displayName: 'Sami', password: 'Password123', countryCode: 'SA' });
    assert.equal(u1.ok, true);
    assert.equal(u2.ok, true);

    const uniqueCode = `S${suffix.slice(-5).toUpperCase()}`;
    const saved = store.saveOrUpdateCardRoom({
      roomCode: uniqueCode,
      gameType: 'latsh',
      maxPlayers: 4,
      ownerUserId: u1.user.id,
      memberIds: [u1.user.id, u2.user.id]
    });
    assert.ok(saved && saved.roomCode === uniqueCode);

    store.recordSavedRoomRound(uniqueCode, [u1.user.id]);
    const list1 = store.getSavedRoomsForUser(u1.user.id, new Set([u1.user.id, u2.user.id]));
    const list2 = store.getSavedRoomsForUser(u2.user.id, new Set([u1.user.id]));
    assert.equal(list1.length, 1);
    assert.equal(list2.length, 1);
    assert.equal(list1[0].gamesPlayed, 1);
    assert.equal(list1[0].members.length, 2);

    const backup = store.exportBackup();
    assert.ok(Array.isArray(backup.savedCardRooms) && backup.savedCardRooms.some((r) => r.roomCode === uniqueCode));
  } finally {
    store.destroy();
  }
});

test('Growth Engine tracks deduplicated referrals, exposes open Shadda tables, and serves SEO files', async () => {
  const { CardArenaManager } = require('../src/games/cardArena');
  const { AnalyticsStore } = require('../src/analytics/store');

  // 1. Referral dedupe & Ambassador tier upgrade
  const analytics = new AnalyticsStore();
  try {
    const code = `TEST${Date.now().toString(36).slice(-4).toUpperCase()}`;
    const r1 = analytics.recordReferralVisit(code, 'iphash_a');
    assert.equal(r1.ok, true);
    assert.equal(r1.counted, true);
    assert.equal(r1.count, 1);
    assert.equal(r1.tier, 'active');

    // Same IP same day must NOT double-count
    const r1Dup = analytics.recordReferralVisit(code, 'iphash_a');
    assert.equal(r1Dup.counted, false);
    assert.equal(r1Dup.count, 1);

    analytics.recordReferralVisit(code, 'iphash_b');
    const r3 = analytics.recordReferralVisit(code, 'iphash_c');
    assert.equal(r3.count, 3);
    assert.equal(r3.tier, 'ambassador');
  } finally {
    analytics.destroy();
  }

  // 2. Open Shadda tables listing
  const arena = new CardArenaManager();
  arena.enqueueOrMatch('latsh', 4, {
    socketId: 'sock_1',
    displayName: 'HostOne',
    country: { code: 'JO', flag: '🇯🇴', name: 'الأردن', nameEn: 'Jordan' }
  });
  const open = arena.getOpenPublicTables();
  assert.equal(open.length, 1);
  assert.equal(open[0].gameType, 'latsh');
  assert.equal(open[0].filledSeats, 1);
  assert.equal(open[0].seatsLeft, 3);

  // 3. HTTP check for /api/referral/track, /api/card-rooms/open, /robots.txt, /sitemap.xml
  const { createAppServer } = require('../src/server');
  const instance = createAppServer();
  await new Promise((resolve) => instance.server.listen(0, '127.0.0.1', resolve));
  const { port } = instance.server.address();
  try {
    const [robotsRes, sitemapRes, openRes, refRes] = await Promise.all([
      fetch(`http://127.0.0.1:${port}/robots.txt`),
      fetch(`http://127.0.0.1:${port}/sitemap.xml`),
      fetch(`http://127.0.0.1:${port}/api/card-rooms/open`),
      fetch(`http://127.0.0.1:${port}/api/referral/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'AGHGROW1' })
      })
    ]);
    assert.equal(robotsRes.status, 200);
    assert.match(await robotsRes.text(), /Sitemap:/);
    assert.equal(sitemapRes.status, 200);
    assert.match(await sitemapRes.text(), /<urlset/);
    assert.equal(openRes.status, 200);
    const openJson = await openRes.json();
    assert.equal(openJson.ok, true);
    assert.ok(Array.isArray(openJson.tables));
    assert.equal(refRes.status, 200);
    const refJson = await refRes.json();
    assert.equal(refJson.ok, true);
  } finally {
    await instance.close();
  }
});
