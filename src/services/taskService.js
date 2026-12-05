const repo = require('../repositories/repository');
const eventTracker = require('../security/eventTracker');

const VALID_TYPES = ['BUG', 'FEATURE', 'TASK', 'DOCS'];
const VALID_STATUSES = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'];
const VALID_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

class TaskService {
  listTasks(filters) {
    return repo.getAllTasks(filters);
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

    return repo.insertTask({
      title: title.trim(),
      description,
      type: type || 'TASK',
      status: status || 'TODO',
      priority: priority || 'MEDIUM',
      assigneeId: assigneeId || null,
      estimatedHours: Number(estimatedHours) || 0,
      tags: tags || []
    });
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

    return repo.updateTask(id, payload);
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

    return repo.updateTask(id, { status: newStatus });
  }

  deleteTask(id, actor = null, sourceIp = 'unknown') {
    this.getTask(id);
    const removed = repo.removeTask(id);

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
}

module.exports = new TaskService();
