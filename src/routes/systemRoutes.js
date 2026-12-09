const express = require('express');
const router = express.Router();
const systemController = require('../controllers/systemController');
const { requireAuth, requireRole } = require('../middlewares/rbacGuard');

router.use(requireAuth);
router.get('/storage-health', requireRole('admin'), systemController.getStorageHealth);

module.exports = router;
