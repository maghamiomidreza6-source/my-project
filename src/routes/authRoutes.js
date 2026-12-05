const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { requireAuth } = require('../middlewares/rbacGuard');
const createThrottle = require('../middlewares/throttle');

const authThrottle = createThrottle({
  windowMs: Number(process.env.THROTTLE_WINDOW_MS) || 60000,
  maxAttempts: Number(process.env.THROTTLE_MAX_ATTEMPTS) || 8
});

router.post('/signup', authThrottle, authController.signup);
router.post('/signin', authThrottle, authController.signin);
router.post('/signout', requireAuth, authController.signout);
router.get('/profile', requireAuth, authController.getProfile);

router.authThrottle = authThrottle;

module.exports = router;
