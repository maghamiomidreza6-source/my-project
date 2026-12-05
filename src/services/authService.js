const repo = require('../repositories/repository');
const { createHash, checkHash } = require('../security/passwordHasher');
const sessionManager = require('../security/sessionManager');
const eventTracker = require('../security/eventTracker');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_POLICY = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;

class AuthService {
  signup(payload, sourceIp = 'unknown') {
    const { username, fullName, email, password, department, jobTitle, role } = payload;

    if (!username || typeof username !== 'string' || username.trim().length < 3) {
      const err = new Error('Field "username" must contain at least 3 characters');
      err.status = 400;
      throw err;
    }

    if (!fullName || typeof fullName !== 'string' || fullName.trim() === '') {
      const err = new Error('Field "fullName" is required');
      err.status = 400;
      throw err;
    }

    if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email)) {
      const err = new Error('Field "email" must be a valid email format');
      err.status = 400;
      throw err;
    }

    if (!password || typeof password !== 'string' || !PASSWORD_POLICY.test(password)) {
      const err = new Error('Password must be at least 8 characters and include letters and numbers');
      err.status = 400;
      throw err;
    }

    if (role && role !== 'member') {
      eventTracker.log({
        eventType: 'PRIVILEGE_ESCALATION_BLOCKED',
        resource: `signup:${username.toLowerCase()}`,
        status: 'BLOCKED',
        sourceIp
      });
      const err = new Error('Self-registration is restricted to the "member" role');
      err.status = 403;
      throw err;
    }

    const normalizedUsername = username.trim().toLowerCase();
    const normalizedEmail = email.trim().toLowerCase();

    if (repo.getUserByUsername(normalizedUsername)) {
      const err = new Error(`Username '${normalizedUsername}' is already registered`);
      err.status = 409;
      throw err;
    }

    if (repo.getUserByEmail(normalizedEmail)) {
      const err = new Error(`Email '${normalizedEmail}' is already in use`);
      err.status = 409;
      throw err;
    }

    const createdUser = repo.insertUser({
      username: normalizedUsername,
      fullName: fullName.trim(),
      email: normalizedEmail,
      department: department || 'General Engineering',
      jobTitle: jobTitle || 'Software Engineer',
      role: 'member',
      passwordHash: createHash(password)
    });

    const token = sessionManager.issueSession(createdUser);

    eventTracker.log({
      eventType: 'SIGNUP',
      actorId: createdUser.id,
      actorRole: createdUser.role,
      resource: createdUser.id,
      status: 'SUCCESS',
      sourceIp
    });

    return { token, user: createdUser };
  }

  signin(payload, sourceIp = 'unknown') {
    const identifier = payload.email || payload.username;
    const { password } = payload;

    if (!identifier || typeof identifier !== 'string' || !password || typeof password !== 'string') {
      const err = new Error('Credentials (email or username, and password) are required');
      err.status = 400;
      throw err;
    }

    const authUser = repo.getAuthUserByIdentifier(identifier);
    if (!authUser || !checkHash(password, authUser.passwordHash)) {
      eventTracker.log({
        eventType: 'SIGNIN_DENIED',
        resource: identifier.toLowerCase(),
        status: 'FAILED',
        sourceIp
      });
      const err = new Error('Invalid credentials');
      err.status = 401;
      throw err;
    }

    const { passwordHash, ...safeUser } = authUser;
    const token = sessionManager.issueSession(safeUser);

    eventTracker.log({
      eventType: 'SIGNIN_OK',
      actorId: safeUser.id,
      actorRole: safeUser.role,
      resource: safeUser.id,
      status: 'SUCCESS',
      sourceIp
    });

    return { token, user: safeUser };
  }

  signout(token, authUser, sourceIp = 'unknown') {
    sessionManager.revokeSession(token);
    eventTracker.log({
      eventType: 'SIGNOUT',
      actorId: authUser.id,
      actorRole: authUser.role,
      resource: authUser.id,
      status: 'SUCCESS',
      sourceIp
    });
  }
}

module.exports = new AuthService();
