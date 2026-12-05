const eventTracker = require('../security/eventTracker');

/**
 * Fixed-window IP rate throttling middleware returning standard X-RateLimit headers.
 */
function createThrottle({ windowMs = 60000, maxAttempts = 8 } = {}) {
  const buckets = new Map();

  const middleware = (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${ip}:${req.baseUrl}${req.path}`;
    const now = Date.now();

    let bucket = buckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + windowMs };
    }

    const updatedCount = bucket.count + 1;
    buckets.set(key, { count: updatedCount, resetAt: bucket.resetAt });

    const remaining = Math.max(0, maxAttempts - updatedCount);
    res.setHeader('X-RateLimit-Limit', String(maxAttempts));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (updatedCount > maxAttempts) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));

      eventTracker.log({
        eventType: 'THROTTLED',
        resource: `${req.method} ${req.originalUrl}`,
        status: 'BLOCKED',
        sourceIp: ip
      });

      return res.status(429).json({
        success: false,
        error: 'Too many authentication requests. Please wait before retrying.'
      });
    }

    next();
  };

  middleware.reset = () => {
    buckets.clear();
  };

  return middleware;
}

module.exports = createThrottle;
