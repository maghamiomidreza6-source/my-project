const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { RedisCacheAdapter } = require('../src/storage/redisCacheAdapter');
const mongoActivityStore = require('../src/storage/mongoActivityStore');

describe('Polyglot Data Layer Unit Tests', () => {
  beforeEach(() => {
    mongoActivityStore.reset();
  });

  test('RedisCacheAdapter enforces bounded LRU eviction and TTL expiration', async () => {
    const cache = new RedisCacheAdapter({ ttlMs: 5000, maxEntries: 2 });

    cache.set('k1', { v: 1 });
    cache.set('k2', { v: 2 });
    // Access k1 so k2 becomes least-recently used
    assert.deepEqual(cache.get('k1'), { v: 1 });

    // Inserting k3 evicts k2
    cache.set('k3', { v: 3 });
    assert.equal(cache.get('k2'), null);
    assert.deepEqual(cache.get('k1'), { v: 1 });
    assert.equal(cache.getMetrics().evictions, 1);

    // TTL expiration test
    cache.set('expiring', { v: 9 }, 5);
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(cache.get('expiring'), null);
  });

  test('MongoActivityStore stores polymorphic diagnostic documents and cleans up on deletion', () => {
    const entry = mongoActivityStore.appendActivity('TSK-102', {
      entryType: 'DIAGNOSTIC',
      authorId: 'usr-202',
      message: 'Latency spike captured under load.',
      diagnostics: { p99Ms: 412, region: 'eu-central' }
    });
    assert.ok(entry.activityId.startsWith('act-'));
    assert.equal(entry.diagnostics.p99Ms, 412);

    const list = mongoActivityStore.listActivity('TSK-102');
    assert.equal(list.length, 1);

    assert.throws(
      () => mongoActivityStore.appendActivity('TSK-102', { entryType: 'UNKNOWN', authorId: 'usr-202', message: 'bad' }),
      err => err.status === 400
    );

    assert.equal(mongoActivityStore.deleteTaskActivity('TSK-102'), true);
    assert.deepEqual(mongoActivityStore.listActivity('TSK-102'), []);
  });
});
