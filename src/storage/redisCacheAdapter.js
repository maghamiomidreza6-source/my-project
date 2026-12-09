/**
 * Redis-compatible bounded LRU + TTL cache adapter for read acceleration
 * and pattern-based cache invalidation.
 */
class RedisCacheAdapter {
  constructor({ ttlMs = 45000, maxEntries = 250 } = {}) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.store = new Map();
    this.metrics = { hits: 0, misses: 0, bypasses: 0, evictions: 0, invalidations: 0 };
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) {
      this.metrics = { ...this.metrics, misses: this.metrics.misses + 1 };
      return null;
    }

    if (Date.now() >= entry.expiresAt) {
      this.store.delete(key);
      this.metrics = { ...this.metrics, misses: this.metrics.misses + 1 };
      return null;
    }

    // Refresh insertion order for LRU tracking
    this.store.delete(key);
    this.store.set(key, entry);

    this.metrics = { ...this.metrics, hits: this.metrics.hits + 1 };
    return structuredClone(entry.data);
  }

  set(key, value, customTtlMs = this.ttlMs) {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
        this.metrics = { ...this.metrics, evictions: this.metrics.evictions + 1 };
      }
    }

    this.store.set(key, {
      data: structuredClone(value),
      expiresAt: Date.now() + customTtlMs
    });
  }

  recordBypass() {
    this.metrics = { ...this.metrics, bypasses: this.metrics.bypasses + 1 };
  }

  invalidatePattern(prefix) {
    let count = 0;
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
        count += 1;
      }
    }
    if (count > 0) {
      this.metrics = { ...this.metrics, invalidations: this.metrics.invalidations + count };
    }
    return count;
  }

  getMetrics() {
    const now = Date.now();
    for (const [key, entry] of this.store.entries()) {
      if (now >= entry.expiresAt) {
        this.store.delete(key);
      }
    }
    return {
      ...this.metrics,
      maxEntries: this.maxEntries,
      ttlMs: this.ttlMs,
      currentEntries: this.store.size
    };
  }

  reset() {
    this.store.clear();
    this.metrics = { hits: 0, misses: 0, bypasses: 0, evictions: 0, invalidations: 0 };
  }
}

const instance = new RedisCacheAdapter({
  ttlMs: Number(process.env.REDIS_CACHE_TTL_MS) || 45000,
  maxEntries: Number(process.env.REDIS_CACHE_MAX_ENTRIES) || 250
});

module.exports = instance;
module.exports.RedisCacheAdapter = RedisCacheAdapter;
