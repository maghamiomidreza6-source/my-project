const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, checkHash } = require('../src/security/passwordHasher');
const sessionManager = require('../src/security/sessionManager');

describe('Security Utilities Unit Tests', () => {
  test('PBKDF2 passwordHasher produces unique digests and verifies accurately', () => {
    const raw = 'SecureIssueTracker!99';
    const digest1 = createHash(raw);
    const digest2 = createHash(raw);

    assert.notEqual(digest1, digest2);
    assert.ok(digest1.includes('$'));
    assert.equal(checkHash(raw, digest1), true);
    assert.equal(checkHash('IncorrectPass!99', digest1), false);
    assert.equal(checkHash(raw, 'corrupted'), false);
  });

  test('SessionManager issues, validates, expires, and revokes tokens', () => {
    const token = sessionManager.issueSession({ id: 'usr-201', role: 'admin' }, 60);
    const valid = sessionManager.validateSession(token);
    assert.ok(valid);
    assert.equal(valid.userId, 'usr-201');

    // Tampered token rejected
    assert.equal(sessionManager.validateSession(`${token}x`), null);

    // Explicit revocation invalidates token
    assert.equal(sessionManager.revokeSession(token), true);
    assert.equal(sessionManager.validateSession(token), null);

    // Expired token rejected
    const expiredToken = sessionManager.issueSession({ id: 'usr-201', role: 'admin' }, -5);
    assert.equal(sessionManager.validateSession(expiredToken), null);
  });
});
