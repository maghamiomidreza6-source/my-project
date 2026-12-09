const crypto = require('node:crypto');

const VALID_ENTRY_TYPES = ['COMMENT', 'DIAGNOSTIC', 'SYSTEM_NOTE'];

/**
 * Schema-flexible MongoDB-style Document Store for polymorphic issue activity
 * feeds, diagnostic snapshots, and evolving engineering notes.
 */
class MongoActivityStore {
  constructor() {
    this.documents = new Map();
    this.seed();
  }

  seed() {
    const now = new Date().toISOString();
    this.documents.set('TSK-101', [
      {
        activityId: `act-${crypto.randomUUID()}`,
        taskId: 'TSK-101',
        entryType: 'DIAGNOSTIC',
        authorId: 'usr-201',
        message: 'Verified container healthcheck timing under Alpine image.',
        diagnostics: {
          imageTag: 'issue-tracker-backend:latest',
          portBinding: '8080:8080',
          memoryMb: 42
        },
        createdAt: now
      }
    ]);

    this.documents.set('TSK-103', [
      {
        activityId: `act-${crypto.randomUUID()}`,
        taskId: 'TSK-103',
        entryType: 'COMMENT',
        authorId: 'usr-203',
        message: 'Added unit coverage targets for sprint transitions.',
        diagnostics: {
          framework: 'node:test',
          minCoveragePct: 80
        },
        createdAt: now
      }
    ]);
  }

  listActivity(taskId) {
    const items = this.documents.get(taskId) || [];
    return structuredClone(items);
  }

  appendActivity(taskId, { entryType = 'COMMENT', authorId, message, diagnostics = {} }) {
    if (!VALID_ENTRY_TYPES.includes(entryType)) {
      const err = new Error(`Invalid entryType '${entryType}'. Must be one of: ${VALID_ENTRY_TYPES.join(', ')}`);
      err.status = 400;
      throw err;
    }

    if (!message || typeof message !== 'string' || message.trim() === '') {
      const err = new Error('Field "message" is required and must be a non-empty string');
      err.status = 400;
      throw err;
    }

    const existing = this.documents.get(taskId) || [];
    const entry = {
      activityId: `act-${crypto.randomUUID()}`,
      taskId,
      entryType,
      authorId,
      message: message.trim(),
      diagnostics:
        diagnostics && typeof diagnostics === 'object' && !Array.isArray(diagnostics)
          ? structuredClone(diagnostics)
          : {},
      createdAt: new Date().toISOString()
    };

    const updated = [...existing, entry];
    this.documents.set(taskId, updated);
    return structuredClone(entry);
  }

  deleteTaskActivity(taskId) {
    return this.documents.delete(taskId);
  }

  countEntries() {
    let total = 0;
    for (const list of this.documents.values()) {
      total += list.length;
    }
    return total;
  }

  reset() {
    this.documents.clear();
    this.seed();
  }
}

module.exports = new MongoActivityStore();
