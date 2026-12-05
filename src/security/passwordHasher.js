const crypto = require('node:crypto');

const ITERATIONS = 100000;
const KEY_LENGTH = 64;
const DIGEST = 'sha512';

/**
 * Generates a PBKDF2-HMAC-SHA512 salted password digest.
 */
function createHash(plainPassword) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.pbkdf2Sync(plainPassword, salt, ITERATIONS, KEY_LENGTH, DIGEST).toString('hex');
  return `${salt}$${derived}`;
}

/**
 * Verifies a plaintext password against a stored PBKDF2 hash in constant time.
 */
function checkHash(plainPassword, storedDigest) {
  if (!plainPassword || !storedDigest || !storedDigest.includes('$')) {
    return false;
  }
  const [salt, originalHex] = storedDigest.split('$');
  if (!salt || !originalHex) return false;

  const originalBuf = Buffer.from(originalHex, 'hex');
  const candidateBuf = crypto.pbkdf2Sync(plainPassword, salt, ITERATIONS, KEY_LENGTH, DIGEST);

  if (originalBuf.length !== candidateBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(originalBuf, candidateBuf);
}

module.exports = {
  createHash,
  checkHash
};
