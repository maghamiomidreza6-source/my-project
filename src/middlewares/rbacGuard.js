const sessionManager = require('../security/sessionManager');
const repo = require('../repositories/repository');
const eventTracker = require('../security/eventTracker');

/**
 * Validates the Bearer session token and populates req.authUser.
 */
function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required. Include a Bearer session token.'
    });
  }

  const token = header.slice(7).trim();
  const session = sessionManager.validateSession(token);
  if (!session) {
    return res.status(401).json({
      success: false,
      error: 'Session token is invalid, expired, or has been revoked.'
    });
  }

  const user = repo.getUserById(session.userId);
  if (!user) {
    sessionManager.revokeSession(token);
    return res.status(401).json({
      success: false,
      error: 'Authenticated user account no longer exists.'
    });
  }

  req.authUser = user;
  req.sessionToken = token;
  next();
}

/**
 * Enforces RBAC role authorization across Member, Manager, and Admin tiers.
 */
function requireRole(...permittedRoles) {
  return (req, res, next) => {
    if (!req.authUser) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required.'
      });
    }

    if (!permittedRoles.includes(req.authUser.role)) {
      eventTracker.log({
        eventType: 'ACCESS_DENIED',
        actorId: req.authUser.id,
        actorRole: req.authUser.role,
        resource: `${req.method} ${req.originalUrl}`,
        status: 'DENIED',
        sourceIp: req.ip || 'unknown'
      });

      return res.status(403).json({
        success: false,
        error: `Forbidden. Requires one of roles: ${permittedRoles.join(', ')}.`
      });
    }

    next();
  };
}

module.exports = {
  requireAuth,
  requireRole
};
