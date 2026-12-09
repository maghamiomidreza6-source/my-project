const taskService = require('../services/taskService');

exports.getTasks = (req, res, next) => {
  try {
    const { type, status, priority, assigneeId, fresh } = req.query;
    const bypassCache = fresh === 'true';
    const { tasks, cacheStatus } = taskService.listTasksCached(
      { type, status, priority, assigneeId },
      bypassCache
    );
    res.setHeader('X-Cache-Status', cacheStatus);
    return res.status(200).json({
      success: true,
      count: tasks.length,
      data: tasks
    });
  } catch (err) {
    next(err);
  }
};

exports.getTaskById = (req, res, next) => {
  try {
    const bypassCache = req.query.fresh === 'true';
    const { task, cacheStatus } = taskService.getTaskCached(req.params.id, bypassCache);
    res.setHeader('X-Cache-Status', cacheStatus);
    return res.status(200).json({
      success: true,
      data: task
    });
  } catch (err) {
    next(err);
  }
};

exports.createTask = (req, res, next) => {
  try {
    const task = taskService.createTask(req.body);
    return res.status(201).json({
      success: true,
      message: 'Task created successfully',
      data: task
    });
  } catch (err) {
    next(err);
  }
};

exports.updateTask = (req, res, next) => {
  try {
    const updated = taskService.updateTask(req.params.id, req.body);
    return res.status(200).json({
      success: true,
      message: 'Task updated successfully',
      data: updated
    });
  } catch (err) {
    next(err);
  }
};

exports.updateTaskStatus = (req, res, next) => {
  try {
    const { status } = req.body;
    const updated = taskService.updateStatus(req.params.id, status, req.authUser, req.ip || 'unknown');
    return res.status(200).json({
      success: true,
      message: `Task status transitioned to '${status}'`,
      data: updated
    });
  } catch (err) {
    next(err);
  }
};

exports.deleteTask = (req, res, next) => {
  try {
    taskService.deleteTask(req.params.id, req.authUser, req.ip || 'unknown');
    return res.status(204).send();
  } catch (err) {
    next(err);
  }
};

exports.getTaskActivity = (req, res, next) => {
  try {
    const entries = taskService.listTaskActivity(req.params.id);
    return res.status(200).json({
      success: true,
      storageTier: 'mongo-document-store',
      count: entries.length,
      data: entries
    });
  } catch (err) {
    next(err);
  }
};

exports.postTaskActivity = (req, res, next) => {
  try {
    const entry = taskService.appendTaskActivity(req.params.id, req.body, req.authUser);
    return res.status(201).json({
      success: true,
      storageTier: 'mongo-document-store',
      message: 'Activity entry recorded',
      data: entry
    });
  } catch (err) {
    next(err);
  }
};
