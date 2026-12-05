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

module.exports = router;
