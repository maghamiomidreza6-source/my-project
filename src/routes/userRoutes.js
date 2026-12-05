const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { requireAuth, requireRole } = require('../middlewares/rbacGuard');

router.use(requireAuth);

router.get('/', requireRole('manager', 'admin'), userController.getUsers);
router.get('/:id', requireRole('member', 'manager', 'admin'), userController.getUserById);
router.post('/', requireRole('admin'), userController.createUser);
router.put('/:id', requireRole('member', 'manager', 'admin'), userController.updateUser);
router.patch('/:id/permissions', requireRole('admin'), userController.updateUserPermissions);
router.delete('/:id', requireRole('admin'), userController.deleteUser);

module.exports = router;
