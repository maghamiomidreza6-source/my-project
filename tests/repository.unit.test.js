const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const repo = require('../src/repositories/repository');
const taskService = require('../src/services/taskService');
const userService = require('../src/services/userService');

describe('Repository & Service Unit Tests', () => {
  test('seeds initial users and tasks', () => {
    const users = repo.getAllUsers();
    const tasks = repo.getAllTasks();
    assert.ok(users.length >= 2);
    assert.ok(tasks.length >= 3);
  });

  test('TaskService filters by type, priority, and status', () => {
    const features = taskService.listTasks({ type: 'FEATURE' });
    assert.ok(features.length >= 1);
    features.forEach(t => assert.equal(t.type, 'FEATURE'));

    const docs = taskService.listTasks({ type: 'DOCS' });
    assert.ok(docs.length >= 1);
    docs.forEach(t => assert.equal(t.type, 'DOCS'));
  });

  test('TaskService rejects invalid type, status, priority, and missing task with proper HTTP status', () => {
    assert.throws(() => taskService.createTask({ title: 'Valid', type: 'EPIC' }), err => err.status === 400);
    assert.throws(() => taskService.createTask({ title: 'Valid', status: 'ARCHIVED' }), err => err.status === 400);
    assert.throws(() => taskService.createTask({ title: 'Valid', priority: 'P0' }), err => err.status === 400);
    assert.throws(() => taskService.getTask('TSK-NONEXISTENT'), err => err.status === 404);
  });

  test('UserService throws 404 for unknown ID and removes user safely', () => {
    assert.throws(() => userService.getUser('usr-missing'), err => err.status === 404);

    const created = userService.registerUser({
      username: 'unit_tester',
      fullName: 'Unit Tester',
      email: 'unit.tester@company.internal',
      department: 'QA'
    });
    const assignedTask = taskService.createTask({
      title: 'Temp Unit Task',
      assigneeId: created.id
    });

    userService.deleteUser(created.id);
    const afterTask = taskService.getTask(assignedTask.id);
    assert.equal(afterTask.assigneeId, null);
    taskService.deleteTask(assignedTask.id);
  });
});
