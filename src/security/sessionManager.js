const crypto = require('node:crypto');

let runtimeSecret = null;

function getAuthSecret() {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.trim() !== '') {
    return process.env.AUTH_SECRET;
  }
  if (!runtimeSecret) {
    runtimeSecret = crypto.randomBytes(32).toString('hex');
  }
  return runtimeSecret;
}

function signSessionId(sessionId) {
  return crypto
    .createHmac('sha256', getAuthSecret())
    .update(sessionId)
    .digest('hex');
}

/**
 * Stateful session manager supporting issuance, TTL validation, and immediate revocation.
 */
class SessionManager {
  constructor() {
    this.sessions = new Map();
  }

  issueSession(user, ttlSeconds = 3600) {
    const rawId = crypto.randomBytes(24).toString('hex');
    const signature = signSessionId(rawId);
    const token = `${rawId}.${signature}`;

    const sessionRecord = {
      userId: user.id,
      role: user.role,
      expiresAt: Date.now() + ttlSeconds * 1000
    };
    this.sessions.set(rawId, sessionRecord);
    return token;
  }

  validateSession(token) {
    if (!token || typeof token !== 'string' || !token.includes('.')) {
      return null;
    }
    const [rawId, providedSig] = token.split('.');
    if (!rawId || !providedSig) return null;

    const expectedSig = signSessionId(rawId);
    const providedBuf = Buffer.from(providedSig);
    const expectedBuf = Buffer.from(expectedSig);
    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      return null;
    }

    const record = this.sessions.get(rawId);
    if (!record) return null;
    if (Date.now() >= record.expiresAt) {
      this.sessions.delete(rawId);
      return null;
    }

    return { rawId, ...record };
  }

  revokeSession(token) {
    if (!token || !token.includes('.')) return false;
    const [rawId] = token.split('.');
    return this.sessions.delete(rawId);
  }

  revokeUserSessions(userId) {
    for (const [id, record] of this.sessions.entries()) {
      if (record.userId === userId) {
        this.sessions.delete(id);
      }
    }
  }

  clearAll() {
    this.sessions.clear();
  }
}

module.exports = new SessionManager();
