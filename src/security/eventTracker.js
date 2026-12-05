const crypto = require('node:crypto');

const MAX_EVENTS = 400;

class SecurityEventTracker {
  constructor() {
    this.logs = [];
  }

  log({ eventType, actorId = 'anonymous', actorRole = 'none', resource = '-', status = 'INFO', sourceIp = 'unknown' }) {
    const record = {
      eventId: `evt-${crypto.randomUUID()}`,
      occurredAt: new Date().toISOString(),
      eventType,
      actorId,
      actorRole,
      resource,
      status,
      sourceIp
    };
    this.logs = [record, ...this.logs].slice(0, MAX_EVENTS);
    return record;
  }

  getRecent(limit = 50) {
    const max = Math.min(Math.max(Number(limit) || 50, 1), MAX_EVENTS);
    return this.logs.slice(0, max);
  }

  clear() {
    this.logs = [];
  }
}

module.exports = new SecurityEventTracker();
