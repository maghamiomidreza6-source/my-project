const crypto = require('node:crypto');
const { createHash } = require('../security/passwordHasher');

const VALID_ROLES = ['member', 'manager', 'admin'];

function stripSecrets(user) {
  if (!user) return null;
  const { passwordHash, ...safeUser } = user;
  return { ...safeUser };
}

/**
 * In-memory repository with indexing, immutable projections, and referential constraints.
 */
class MemoryRepository {
  constructor() {
    this.users = new Map();
    this.tasks = new Map();
    this.seed();
  }

  seed() {
    const fallbackSecret = process.env.SEED_DEFAULT_SECRET || crypto.randomBytes(24).toString('hex');
    const now = new Date().toISOString();

    const initialUsers = [
      {
        id: 'usr-201',
        username: 'omid_admin',
        fullName: 'Omid Reza Maghami',
        email: 'omid@company.internal',
        department: 'Core Infrastructure',
        jobTitle: 'Platform Admin',
        role: 'admin',
        passwordHash: createHash(fallbackSecret),
        createdAt: now
      },
      {
        id: 'usr-202',
        username: 'ali_mgr',
        fullName: 'Ali Karimi',
        email: 'ali.mgr@company.internal',
        department: 'Product Engineering',
        jobTitle: 'Engineering Manager',
        role: 'manager',
        passwordHash: createHash(fallbackSecret),
        createdAt: now
      },
      {
        id: 'usr-203',
        username: 'sara_qa',
        fullName: 'Sara Mohammadi',
        email: 'sara@company.internal',
        department: 'Quality Assurance',
        jobTitle: 'QA Engineer',
        role: 'member',
        passwordHash: createHash(fallbackSecret),
        createdAt: now
      }
    ];
    initialUsers.forEach(u => this.users.set(u.id, u));

    const initialTasks = [
      {
        id: 'TSK-101',
        title: 'Configure Container Orchestration',
        description: 'Set up multi-stage Dockerfile and healthcheck probes',
        type: 'FEATURE',
        status: 'DONE',
        priority: 'HIGH',
        assigneeId: 'usr-201',
        estimatedHours: 6,
        tags: ['docker', 'infrastructure'],
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'TSK-102',
        title: 'Formulate REST API Contract',
        description: 'Document endpoints, HTTP status codes, and architecture flows',
        type: 'DOCS',
        status: 'IN_PROGRESS',
        priority: 'MEDIUM',
        assigneeId: 'usr-202',
        estimatedHours: 4,
        tags: ['api', 'docs'],
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'TSK-103',
        title: 'Implement Integration Test Coverage',
        description: 'Write comprehensive tests covering positive and negative flows',
        type: 'TASK',
        status: 'TODO',
        priority: 'CRITICAL',
        assigneeId: 'usr-203',
        estimatedHours: 8,
        tags: ['testing', 'qa'],
        createdAt: now,
        updatedAt: now
      }
    ];
    initialTasks.forEach(t => this.tasks.set(t.id, t));
  }

  // Users
  getAllUsers() {
    return Array.from(this.users.values()).map(stripSecrets);
  }

  getUserById(id) {
    return stripSecrets(this.users.get(id) || null);
  }

  getUserByUsername(username) {
    for (const u of this.users.values()) {
      if (u.username.toLowerCase() === username.toLowerCase()) return stripSecrets(u);
    }
    return null;
  }

  getUserByEmail(email) {
    for (const u of this.users.values()) {
      if (u.email.toLowerCase() === email.toLowerCase()) return stripSecrets(u);
    }
    return null;
  }

  /**
   * Internal lookup preserving passwordHash exclusively for sign-in verification.
   */
  getAuthUserByIdentifier(identifier) {
    const normalized = identifier.trim().toLowerCase();
    for (const u of this.users.values()) {
      if (u.email.toLowerCase() === normalized || u.username.toLowerCase() === normalized) {
        return { ...u };
      }
    }
    return null;
  }

  insertUser(userData) {
    const id = `usr-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const user = {
      id,
      username: userData.username,
      fullName: userData.fullName,
      email: userData.email,
      department: userData.department || 'General Engineering',
      jobTitle: userData.jobTitle || 'Software Engineer',
      role: VALID_ROLES.includes(userData.role) ? userData.role : 'member',
      passwordHash: userData.passwordHash || createHash(crypto.randomBytes(24).toString('hex')),
      createdAt: new Date().toISOString()
    };
    this.users.set(id, user);
    return stripSecrets(user);
  }

  updateUser(id, updates) {
    const user = this.users.get(id);
    if (!user) return null;
    const updated = {
      ...user,
      fullName: updates.fullName !== undefined ? updates.fullName : user.fullName,
      department: updates.department !== undefined ? updates.department : user.department,
      jobTitle: updates.jobTitle !== undefined ? updates.jobTitle : user.jobTitle,
      role: updates.role !== undefined ? updates.role : user.role
    };
    this.users.set(id, updated);
    return stripSecrets(updated);
  }

  removeUser(id) {
    if (!this.users.has(id)) return false;
    this.users.delete(id);
    for (const [taskId, task] of this.tasks.entries()) {
      if (task.assigneeId === id) {
        this.tasks.set(taskId, {
          ...task,
          assigneeId: null,
          updatedAt: new Date().toISOString()
        });
      }
    }
    return true;
  }

  // Tasks
  getAllTasks(query = {}) {
    let list = Array.from(this.tasks.values());
    if (query.type) list = list.filter(t => t.type === query.type);
    if (query.status) list = list.filter(t => t.status === query.status);
    if (query.priority) list = list.filter(t => t.priority === query.priority);
    if (query.assigneeId) list = list.filter(t => t.assigneeId === query.assigneeId);
    return list.map(t => ({ ...t }));
  }

  getTaskById(id) {
    const task = this.tasks.get(id);
    return task ? { ...task } : null;
  }

  insertTask(taskData) {
    const id = `TSK-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const now = new Date().toISOString();
    const task = {
      id,
      title: taskData.title,
      description: taskData.description || '',
      type: taskData.type || 'TASK',
      status: taskData.status || 'TODO',
      priority: taskData.priority || 'MEDIUM',
      assigneeId: taskData.assigneeId || null,
      estimatedHours: taskData.estimatedHours || 0,
      tags: Array.isArray(taskData.tags) ? [...taskData.tags] : [],
      createdAt: now,
      updatedAt: now
    };
    this.tasks.set(id, task);
    return { ...task };
  }

  updateTask(id, updates) {
    const task = this.tasks.get(id);
    if (!task) return null;
    const updated = {
      ...task,
      title: updates.title !== undefined ? updates.title : task.title,
      description: updates.description !== undefined ? updates.description : task.description,
      type: updates.type !== undefined ? updates.type : task.type,
      status: updates.status !== undefined ? updates.status : task.status,
      priority: updates.priority !== undefined ? updates.priority : task.priority,
      assigneeId: updates.assigneeId !== undefined ? updates.assigneeId : task.assigneeId,
      estimatedHours: updates.estimatedHours !== undefined ? updates.estimatedHours : task.estimatedHours,
      tags: updates.tags !== undefined ? updates.tags : task.tags,
      updatedAt: new Date().toISOString()
    };
    this.tasks.set(id, updated);
    return { ...updated };
  }

  removeTask(id) {
    return this.tasks.delete(id);
  }

  reset() {
    this.users.clear();
    this.tasks.clear();
    this.seed();
  }
}

module.exports = new MemoryRepository();
