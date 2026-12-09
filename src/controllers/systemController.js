const repo = require('../repositories/repository');
const redisCache = require('../storage/redisCacheAdapter');
const mongoActivityStore = require('../storage/mongoActivityStore');
const sessionManager = require('../security/sessionManager');
const eventTracker = require('../security/eventTracker');

exports.getStorageHealth = (req, res) => {
  return res.status(200).json({
    success: true,
    data: {
      mysqlRelationalTier: {
        engineTarget: 'MySQL 8.4 (InnoDB)',
        usersCount: repo.getAllUsers().length,
        tasksCount: repo.getAllTasks().length,
        securityEventsCount: eventTracker.getRecent(400).length
      },
      redisCacheTier: {
        engineTarget: 'Redis 7 (LRU/TTL Cache + Sessions)',
        activeSessionsCount: sessionManager.sessions.size,
        ...redisCache.getMetrics()
      },
      mongoDocumentTier: {
        engineTarget: 'MongoDB 7 (Polymorphic Issue Activity)',
        activityEntriesCount: mongoActivityStore.countEntries()
      }
    }
  });
};
