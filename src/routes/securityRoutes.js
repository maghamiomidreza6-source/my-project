const express = require('express');
const router = express.Router();
const securityController = require('../controllers/securityController');
const { requireAuth, requireRole } = require('../middlewares/rbacGuard');

router.use(requireAuth);
router.get('/events', requireRole('admin'), securityController.getSecurityEvents);

module.exports = router;
