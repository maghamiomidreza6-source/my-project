const repo = require('../repositories/repository');
const eventTracker = require('../security/eventTracker');
const redisCache = require('../storage/redisCacheAdapter');
const mongoActivityStore = require('../storage/mongoActivityStore');

const VALID_TYPES = ['BUG', 'FEATURE', 'TASK', 'DOCS'];
const VALID_STATUSES = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];
const VALID_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

function makeListKey(filters = {}) {
  const { type = '', status = '', priority = '', assigneeId = '' } = filters;
  return `issues:list:t=${type}|s=${status}|p=${priority}|a=${assigneeId}`;
}

class TaskService {
  listTasks(filters = {}) {
    return repo.getAllTasks(filters);
  }

  listTasksCached(filters = {}, bypassCache = false) {
    if (bypassCache) {
      redisCache.recordBypass();
      return { tasks: repo.getAllTasks(filters), cacheStatus: 'BYPASS' };
    }

    const key = makeListKey(filters);
    const cached = redisCache.get(key);
    if (cached) {
      return { tasks: cached, cacheStatus: 'HIT' };
    }

    const tasks = repo.getAllTasks(filters);
    redisCache.set(key, tasks);
    return { tasks, cacheStatus: 'MISS' };
  }

  getTask(id) {
    const task = repo.getTaskById(id);
    if (!task) {
      const err = new Error(`Task with ID '${id}' not found`);
      err.status = 404;
      throw err;
    }
    return task;
  }

  getTaskCached(id, bypassCache = false) {
    if (bypassCache) {
      redisCache.recordBypass();
      return { task: this.getTask(id), cacheStatus: 'BYPASS' };
    }

    const key = `issues:item:${id}`;
    const cached = redisCache.get(key);
    if (cached) {
      return { task: cached, cacheStatus: 'HIT' };
    }

    const task = this.getTask(id);
    redisCache.set(key, task);
    return { task, cacheStatus: 'MISS' };
  }

  createTask(payload) {
    const { title, description, type, status, priority, assigneeId, estimatedHours, tags } = payload;

    if (!title || typeof title !== 'string' || title.trim() === '') {
      const err = new Error('Field "title" is required and must not be empty');
      err.status = 400;
      throw err;
    }

    if (type && !VALID_TYPES.includes(type)) {
      const err = new Error(`Field "type" must be one of: ${VALID_TYPES.join(', ')}`);
      err.status = 400;
      throw err;
    }

    if (status && !VALID_STATUSES.includes(status)) {
      const err = new Error(`Field "status" must be one of: ${VALID_STATUSES.join(', ')}`);
      err.status = 400;
      throw err;
    }

    if (priority && !VALID_PRIORITIES.includes(priority)) {
      const err = new Error(`Field "priority" must be one of: ${VALID_PRIORITIES.join(', ')}`);
      err.status = 400;
      throw err;
    }

    if (assigneeId) {
      const user = repo.getUserById(assigneeId);
      if (!user) {
        const err = new Error(`Assignee user with ID '${assigneeId}' does not exist`);
        err.status = 404;
        throw err;
      }
    }

    const created = repo.insertTask({
      title: title.trim(),
      description,
      type: type || 'TASK',
      status: status || 'TODO',
      priority: priority || 'MEDIUM',
      assigneeId: assigneeId || null,
      estimatedHours: Number(estimatedHours) || 0,
      tags: tags || []
    });

    redisCache.invalidatePattern('issues:');
    return created;
  }

  updateTask(id, payload) {
    this.getTask(id);

    if (payload.type && !VALID_TYPES.includes(payload.type)) {
      const err = new Error(`Field "type" must be one of: ${VALID_TYPES.join(', ')}`);
      err.status = 400;
      throw err;
    }

    if (payload.status && !VALID_STATUSES.includes(payload.status)) {
      const err = new Error(`Field "status" must be one of: ${VALID_STATUSES.join(', ')}`);
      err.status = 400;
      throw err;
    }

    if (payload.priority && !VALID_PRIORITIES.includes(payload.priority)) {
      const err = new Error(`Field "priority" must be one of: ${VALID_PRIORITIES.join(', ')}`);
      err.status = 400;
      throw err;
    }

    if (payload.assigneeId) {
      const user = repo.getUserById(payload.assigneeId);
      if (!user) {
        const err = new Error(`Assignee user with ID '${payload.assigneeId}' does not exist`);
        err.status = 404;
        throw err;
      }
    }

    const updated = repo.updateTask(id, payload);
    redisCache.invalidatePattern('issues:');
    return updated;
  }

  updateStatus(id, newStatus, actor = null, sourceIp = 'unknown') {
    const task = this.getTask(id);

    // Ownership enforcement for Member tier
    if (actor && actor.role === 'member' && task.assigneeId !== actor.id) {
      eventTracker.log({
        eventType: 'ACCESS_DENIED',
        actorId: actor.id,
        actorRole: actor.role,
        resource: `task-status:${id}`,
        status: 'DENIED',
        sourceIp
      });
      const err = new Error('Members can only update status for tasks assigned directly to them');
      err.status = 403;
      throw err;
    }

    if (!newStatus || !VALID_STATUSES.includes(newStatus)) {
      const err = new Error(`Invalid status '${newStatus}'. Must be one of: ${VALID_STATUSES.join(', ')}`);
      err.status = 400;
      throw err;
    }

    const updated = repo.updateTask(id, { status: newStatus });
    redisCache.invalidatePattern('issues:');
    return updated;
  }

  deleteTask(id, actor = null, sourceIp = 'unknown') {
    this.getTask(id);
    const removed = repo.removeTask(id);
    mongoActivityStore.deleteTaskActivity(id);
    redisCache.invalidatePattern('issues:');

    if (actor) {
      eventTracker.log({
        eventType: 'TASK_REMOVED',
        actorId: actor.id,
        actorRole: actor.role,
        resource: id,
        status: 'SUCCESS',
        sourceIp
      });
    }

    return removed;
  }

  listTaskActivity(id) {
    this.getTask(id);
    return mongoActivityStore.listActivity(id);
  }

  appendTaskActivity(id, payload, actor) {
    const task = this.getTask(id);

    if (actor && actor.role === 'member' && task.assigneeId !== actor.id) {
      const err = new Error('Members can only append activity notes to issues assigned to them');
      err.status = 403;
      throw err;
    }

    return mongoActivityStore.appendActivity(id, {
      entryType: payload.entryType || 'COMMENT',
      authorId: actor.id,
      message: payload.message,
      diagnostics: payload.diagnostics
    });
  }
}

module.exports = new TaskService();
