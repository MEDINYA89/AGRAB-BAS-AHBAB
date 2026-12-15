'use strict';

/**
 * محرك الحفظ السحابي الدائم المجاني (Upstash Redis REST API — صفر مكتبات خارجية)
 * يحفظ تلقائياً عدّاد الزوار، سجل كل الأيام، الحسابات المسجّلة، الأصدقاء، وغرف الشدّة المحفوظة
 * حتى لا تضيع أي بيانات عند إعادة تشغيل حاويات Render المجانية!
 * جميع الحقوق محفوظة © 2026 أغراب بس أحباب — برمجة وتطوير معاذ مبارك
 */

const KEY_ANALYTICS = 'aghrab:v7:analytics';
const KEY_ACCOUNTS = 'aghrab:v7:accounts';

function createCloudSync() {
  const baseUrl = String(process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const token = String(process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  const enabled = Boolean(baseUrl && token);

  let lastSyncAt = null;
  let lastError = null;
  let pendingTimers = new Map();

  async function runCommand(cmdArray) {
    if (!enabled) return null;
    try {
      const res = await fetch(baseUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(cmdArray)
      });
      if (!res.ok) {
        lastError = `HTTP ${res.status}`;
        return null;
      }
      const json = await res.json();
      lastSyncAt = new Date().toISOString();
      lastError = null;
      return json && json.result !== undefined ? json.result : null;
    } catch (err) {
      lastError = err && err.message ? err.message : 'network_error';
      return null;
    }
  }

  async function loadJson(key) {
    if (!enabled) return null;
    const raw = await runCommand(['GET', key]);
    if (typeof raw !== 'string' || !raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  async function saveJson(key, data) {
    if (!enabled) return false;
    try {
      const serialized = JSON.stringify(data);
      const res = await runCommand(['SET', key, serialized]);
      return res === 'OK';
    } catch {
      return false;
    }
  }

  function schedulePush(key, getPayloadFn, delayMs = 8000) {
    if (!enabled) return;
    if (pendingTimers.has(key)) return;
    const timer = setTimeout(async () => {
      pendingTimers.delete(key);
      try {
        const data = getPayloadFn();
        if (data) await saveJson(key, data);
      } catch {
        // تجاهل بصمت وإعادة المحاولة عند الحفظ القادم
      }
    }, delayMs);
    if (typeof timer.unref === 'function') timer.unref();
    pendingTimers.set(key, timer);
  }

  async function hydrateStores(analytics, accounts) {
    if (!enabled) return { hydrated: false, reason: 'not_configured' };
    const [cloudAnalytics, cloudAccounts] = await Promise.all([
      loadJson(KEY_ANALYTICS),
      loadJson(KEY_ACCOUNTS)
    ]);

    let restoredAnalytics = false;
    let restoredAccounts = false;

    if (cloudAnalytics && typeof cloudAnalytics === 'object') {
      analytics.importBackup(cloudAnalytics);
      restoredAnalytics = true;
    }
    if (cloudAccounts && typeof cloudAccounts === 'object') {
      accounts.importBackup(cloudAccounts);
      restoredAccounts = true;
    }

    // في حال كانت السحابة فارغة لأول مرة، نرفع الحالة المحلية الأولية إليها فوراً
    if (!restoredAnalytics) {
      await saveJson(KEY_ANALYTICS, analytics.exportBackup());
    }
    if (!restoredAccounts) {
      await saveJson(KEY_ACCOUNTS, accounts.exportBackup());
    }
    return { hydrated: true, restoredAnalytics, restoredAccounts };
  }

  async function flushAll(analytics, accounts) {
    for (const timer of pendingTimers.values()) clearTimeout(timer);
    pendingTimers.clear();
    if (!enabled) return;
    await Promise.all([
      saveJson(KEY_ANALYTICS, analytics.exportBackup()),
      saveJson(KEY_ACCOUNTS, accounts.exportBackup())
    ]);
  }

  return {
    enabled,
    KEY_ANALYTICS,
    KEY_ACCOUNTS,
    scheduleAnalyticsPush: (analytics) => schedulePush(KEY_ANALYTICS, () => analytics.exportBackup(), 8000),
    scheduleAccountsPush: (accounts) => schedulePush(KEY_ACCOUNTS, () => accounts.exportBackup(), 5000),
    hydrateStores,
    flushAll,
    getStatus: () => ({
      enabled,
      provider: enabled ? 'Upstash Redis (Cloud)' : 'Local Ephemeral Disk',
      lastSyncAt,
      lastError
    })
  };
}

module.exports = { createCloudSync };
