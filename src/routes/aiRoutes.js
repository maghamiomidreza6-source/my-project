const express = require('express');
const router = express.Router();
const aiController = require('../controllers/aiController');
const { requireAuth, requireRole } = require('../middlewares/rbacGuard');
const createThrottle = require('../middlewares/throttle');

const aiThrottle = createThrottle({
  windowMs: Number(process.env.AI_THROTTLE_WINDOW_MS) || 60000,
  maxAttempts: Number(process.env.AI_THROTTLE_MAX_ATTEMPTS) || 12
});

router.use(requireAuth);

router.post('/triage', aiThrottle, requireRole('member', 'manager', 'admin'), aiController.triageIssue);
router.post('/summarize/:taskId', aiThrottle, requireRole('member', 'manager', 'admin'), aiController.summarizeTask);
router.post('/triage/:triageId/review', requireRole('manager', 'admin'), aiController.reviewTriageProposal);
router.get('/proposals', requireRole('manager', 'admin'), aiController.listProposals);

router.aiThrottle = aiThrottle;

module.exports = router;
