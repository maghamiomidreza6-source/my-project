const express = require('express');
const router = express.Router();
const taskController = require('../controllers/taskController');
const { requireAuth, requireRole } = require('../middlewares/rbacGuard');

router.use(requireAuth);

router.get('/', requireRole('member', 'manager', 'admin'), taskController.getTasks);
router.get('/:id', requireRole('member', 'manager', 'admin'), taskController.getTaskById);
router.post('/', requireRole('manager', 'admin'), taskController.createTask);
router.put('/:id', requireRole('manager', 'admin'), taskController.updateTask);
router.patch('/:id/status', requireRole('member', 'manager', 'admin'), taskController.updateTaskStatus);
router.delete('/:id', requireRole('manager', 'admin'), taskController.deleteTask);

// Polymorphic Activity & Diagnostic Feed routes (MongoDB Document tier)
router.get('/:id/activity', requireRole('member', 'manager', 'admin'), taskController.getTaskActivity);
router.post('/:id/activity', requireRole('member', 'manager', 'admin'), taskController.postTaskActivity);

module.exports = router;
