const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function cleanPayload(input) {
  if (Array.isArray(input)) {
    return input.map(cleanPayload);
  }
  if (input !== null && typeof input === 'object') {
    const clean = {};
    for (const k of Object.keys(input)) {
      if (!FORBIDDEN_KEYS.has(k)) {
        clean[k] = cleanPayload(input[k]);
      }
    }
    return clean;
  }
  if (typeof input === 'string') {
    return input.trim();
  }
  return input;
}

/**
 * Sets defensive security headers on responses.
 */
function securityHeadersGuard(req, res, next) {
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  const isApiPath = req.path.startsWith('/api/');
  res.setHeader('Content-Security-Policy', isApiPath ? "default-src 'none'" : "default-src 'self'");
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
}

/**
 * Sanitizes incoming JSON payloads and query strings against prototype pollution.
 */
function payloadSanitizer(req, res, next) {
  if (req.body && typeof req.body === 'object') {
    req.body = cleanPayload(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    const sanitizedQuery = cleanPayload(req.query);
    Object.keys(req.query).forEach(k => delete req.query[k]);
    Object.assign(req.query, sanitizedQuery);
  }
  next();
}

module.exports = {
  securityHeadersGuard,
  payloadSanitizer
};
