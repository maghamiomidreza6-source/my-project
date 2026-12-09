const repo = require('../repositories/repository');
const { createHash } = require('../security/passwordHasher');
const sessionManager = require('../security/sessionManager');
const eventTracker = require('../security/eventTracker');
const redisCache = require('../storage/redisCacheAdapter');

const VALID_ROLES = ['member', 'manager', 'admin'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class UserService {
  listUsers() {
    return repo.getAllUsers();
  }

  getUser(id, actor = null) {
    if (actor && actor.role === 'member' && actor.id !== id) {
      const err = new Error('Members can only view their own user profile');
      err.status = 403;
      throw err;
    }

    const user = repo.getUserById(id);
    if (!user) {
      const err = new Error(`User with ID '${id}' not found`);
      err.status = 404;
      throw err;
    }
    return user;
  }

  registerUser(payload, actor = null, sourceIp = 'unknown') {
    const { username, fullName, email, department, jobTitle, role, password } = payload;

    if (!username || typeof username !== 'string' || username.trim().length < 3) {
      const err = new Error('Field "username" must be a string with at least 3 characters');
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

    if (role && !VALID_ROLES.includes(role)) {
      const err = new Error(`Role must be one of: ${VALID_ROLES.join(', ')}`);
      err.status = 400;
      throw err;
    }

    if (repo.getUserByUsername(username)) {
      const err = new Error(`Username '${username}' is already registered`);
      err.status = 409;
      throw err;
    }

    if (repo.getUserByEmail(email)) {
      const err = new Error(`Email '${email}' is already in use`);
      err.status = 409;
      throw err;
    }

    const created = repo.insertUser({
      username: username.trim().toLowerCase(),
      fullName: fullName.trim(),
      email: email.trim().toLowerCase(),
      department: department || 'General Engineering',
      jobTitle: jobTitle || 'Software Engineer',
      role: role || 'member',
      passwordHash: password ? createHash(password) : undefined
    });

    if (actor) {
      eventTracker.log({
        eventType: 'USER_PROVISIONED',
        actorId: actor.id,
        actorRole: actor.role,
        resource: created.id,
        status: 'SUCCESS',
        sourceIp
      });
    }

    return created;
  }

  modifyUser(id, payload, actor = null) {
    if (actor && actor.role === 'member' && actor.id !== id) {
      const err = new Error('Members can only modify their own profile');
      err.status = 403;
      throw err;
    }

    const target = repo.getUserById(id);
    if (!target) {
      const err = new Error(`User with ID '${id}' not found`);
      err.status = 404;
      throw err;
    }

    if (payload.role !== undefined && (!actor || actor.role !== 'admin')) {
      const err = new Error('Only administrators may modify user roles');
      err.status = 403;
      throw err;
    }

    if (actor && actor.role === 'manager' && target.role === 'admin') {
      const err = new Error('Managers cannot modify administrator accounts');
      err.status = 403;
      throw err;
    }

    return repo.updateUser(id, {
      fullName: payload.fullName,
      department: payload.department,
      jobTitle: payload.jobTitle,
      role: actor && actor.role === 'admin' ? payload.role : undefined
    });
  }

  updatePermissions(id, role, actor, sourceIp = 'unknown') {
    if (!role || !VALID_ROLES.includes(role)) {
      const err = new Error(`Field "role" must be one of: ${VALID_ROLES.join(', ')}`);
      err.status = 400;
      throw err;
    }

    const existing = repo.getUserById(id);
    if (!existing) {
      const err = new Error(`User with ID '${id}' not found`);
      err.status = 404;
      throw err;
    }

    const updated = repo.updateUser(id, { role });
    eventTracker.log({
      eventType: 'PERMISSION_UPDATED',
      actorId: actor.id,
      actorRole: actor.role,
      resource: `${id}:${role}`,
      status: 'SUCCESS',
      sourceIp
    });

    return updated;
  }

  deleteUser(id, actor = null, sourceIp = 'unknown') {
    const existing = repo.getUserById(id);
    if (!existing) {
      const err = new Error(`User with ID '${id}' not found`);
      err.status = 404;
      throw err;
    }

    sessionManager.revokeUserSessions(id);
    const removed = repo.removeUser(id);
    redisCache.invalidatePattern('issues:');

    if (actor) {
      eventTracker.log({
        eventType: 'USER_REMOVED',
        actorId: actor.id,
        actorRole: actor.role,
        resource: id,
        status: 'SUCCESS',
        sourceIp
      });
    }

    return removed;
  }
}

module.exports = new UserService();
