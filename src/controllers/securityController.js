const eventTracker = require('../security/eventTracker');

exports.getSecurityEvents = (req, res) => {
  const { limit } = req.query;
  const events = eventTracker.getRecent(limit);
  return res.status(200).json({
    success: true,
    count: events.length,
    data: events
  });
};
