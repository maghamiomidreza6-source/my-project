const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');

process.env.AUTH_SECRET = crypto.randomBytes(32).toString('hex');

const app = require('../src/app');
const repo = require('../src/repositories/repository');
const sessionManager = require('../src/security/sessionManager');
const eventTracker = require('../src/security/eventTracker');
const authRoutes = require('../src/routes/authRoutes');
const redisCache = require('../src/storage/redisCacheAdapter');
const mongoActivityStore = require('../src/storage/mongoActivityStore');
const aiRoutes = require('../src/routes/aiRoutes');
const llmClient = require('../src/ai/llmClient');
const { createHash } = require('../src/security/passwordHasher');

let server;
let hostAddress;
let adminToken;
let managerToken;
let memberToken;
let memberId;
const TEST_SECRET_PASS = 'Track3rPass#2026';

function executeRequest(endpoint, options = {}) {
  return new Promise((resolve, reject) => {
    const targetUrl = new URL(endpoint, hostAddress);
    const config = {
      method: options.method || 'GET',
      headers: { ...(options.headers || {}) }
    };

    if (options.token) {
      config.headers['Authorization'] = `Bearer ${options.token}`;
    }

    if (options.rawBody || options.body) {
      config.headers['Content-Type'] = 'application/json';
    }

    const req = http.request(targetUrl, config, (res) => {
      let rawData = '';
      res.on('data', chunk => { rawData += chunk; });
      res.on('end', () => {
        let parsed = null;
        try {
          if (rawData) parsed = JSON.parse(rawData);
        } catch {
          parsed = rawData;
        }
        resolve({ status: res.statusCode, headers: res.headers, body: parsed });
      });
    });

    req.on('error', reject);

    if (options.rawBody) {
      req.write(options.rawBody);
    } else if (options.body) {
      req.write(JSON.stringify(options.body));
    }
    req.end();
  });
}

async function signinAs(identifier, password) {
  const res = await executeRequest('/api/v1/auth/signin', {
    method: 'POST',
    body: { username: identifier, password }
  });
  return res.body.token;
}

describe('Issue & Task Tracker API & Security Suite', () => {
  before(() => new Promise((resolve) => {
    server = app.listen(0, () => {
      const port = server.address().port;
      hostAddress = `http://127.0.0.1:${port}`;
      resolve();
    });
  }));

  after(() => new Promise((resolve) => {
    server.close(resolve);
  }));

  beforeEach(async () => {
    repo.reset();
    sessionManager.clearAll();
    eventTracker.clear();
    redisCache.reset();
    mongoActivityStore.reset();
    llmClient.reset();
    aiRoutes.aiThrottle.reset();
    authRoutes.authThrottle.reset();

    const digest = createHash(TEST_SECRET_PASS);
    const admin = repo.insertUser({
      username: 'qa_admin',
      fullName: 'QA Admin',
      email: 'qa.admin@company.internal',
      role: 'admin',
      passwordHash: digest
    });
    const manager = repo.insertUser({
      username: 'qa_manager',
      fullName: 'QA Manager',
      email: 'qa.manager@company.internal',
      role: 'manager',
      passwordHash: digest
    });
    const member = repo.insertUser({
      username: 'qa_member',
      fullName: 'QA Member',
      email: 'qa.member@company.internal',
      role: 'member',
      passwordHash: digest
    });
    memberId = member.id;

    // Assign TSK-103 to test member for ownership enforcement checks
    repo.updateTask('TSK-103', { assigneeId: member.id });

    adminToken = await signinAs(admin.username, TEST_SECRET_PASS);
    managerToken = await signinAs(manager.username, TEST_SECRET_PASS);
    memberToken = await signinAs(member.username, TEST_SECRET_PASS);
    authRoutes.authThrottle.reset();
  });

  describe('Service Health & Security Headers', () => {
    test('GET /api/v1/health responds HEALTHY with hardened security headers', async () => {
      const res = await executeRequest('/api/v1/health');
      assert.equal(res.status, 200);
      assert.equal(res.body.status, 'HEALTHY');
      assert.equal(res.headers['x-content-type-options'], 'nosniff');
      assert.equal(res.headers['x-frame-options'], 'DENY');
      assert.ok(res.headers['strict-transport-security']);
      assert.equal(res.headers['x-powered-by'], undefined);
    });
  });

  describe('Authentication, Sessions & Throttling', () => {
    test('POST /api/v1/auth/signup registers member without passwordHash and blocks privilege escalation', async () => {
      const signup = await executeRequest('/api/v1/auth/signup', {
        method: 'POST',
        body: {
          username: 'dev_new',
          fullName: 'New Developer',
          email: 'dev.new@company.internal',
          password: 'ValidUser99!'
        }
      });
      assert.equal(signup.status, 201);
      assert.equal(signup.body.data.role, 'member');
      assert.equal(signup.body.data.passwordHash, undefined);
      assert.ok(signup.body.token);

      const escalate = await executeRequest('/api/v1/auth/signup', {
        method: 'POST',
        body: {
          username: 'bad_actor',
          fullName: 'Bad Actor',
          email: 'bad@company.internal',
          password: 'ValidUser99!',
          role: 'admin'
        }
      });
      assert.equal(escalate.status, 403);
    });

    test('POST /api/v1/auth/signin throttles brute-force attempts with 429', async () => {
      for (let i = 0; i < 8; i++) {
        const fail = await executeRequest('/api/v1/auth/signin', {
          method: 'POST',
          body: { email: 'qa.admin@company.internal', password: 'WrongPassword123' }
        });
        assert.equal(fail.status, 401);
      }

      const throttled = await executeRequest('/api/v1/auth/signin', {
        method: 'POST',
        body: { email: 'qa.admin@company.internal', password: TEST_SECRET_PASS }
      });
      assert.equal(throttled.status, 429);
      assert.equal(throttled.headers['x-ratelimit-remaining'], '0');
      assert.ok(throttled.headers['retry-after']);
    });

    test('POST /api/v1/auth/signout revokes session token immediately', async () => {
      const profileOk = await executeRequest('/api/v1/auth/profile', { token: memberToken });
      assert.equal(profileOk.status, 200);
      assert.equal(profileOk.body.data.username, 'qa_member');

      const signout = await executeRequest('/api/v1/auth/signout', {
        method: 'POST',
        token: memberToken
      });
      assert.equal(signout.status, 200);

      const profileRevoked = await executeRequest('/api/v1/auth/profile', { token: memberToken });
      assert.equal(profileRevoked.status, 401);
    });
  });

  describe('Users RBAC (Member, Manager, Admin)', () => {
    test('GET /api/v1/users allows Manager/Admin and blocks Member (403)', async () => {
      const memberRes = await executeRequest('/api/v1/users', { token: memberToken });
      assert.equal(memberRes.status, 403);

      const mgrRes = await executeRequest('/api/v1/users', { token: managerToken });
      assert.equal(mgrRes.status, 200);
      mgrRes.body.data.forEach(u => assert.equal(u.passwordHash, undefined));
    });

    test('GET and PUT /api/v1/users/:id enforce Member self-only rules and Manager admin-protection', async () => {
      const selfGet = await executeRequest(`/api/v1/users/${memberId}`, { token: memberToken });
      assert.equal(selfGet.status, 200);

      const otherGet = await executeRequest('/api/v1/users/usr-201', { token: memberToken });
      assert.equal(otherGet.status, 403);

      const selfPut = await executeRequest(`/api/v1/users/${memberId}`, {
        method: 'PUT',
        token: memberToken,
        body: { department: 'Mobile QA' }
      });
      assert.equal(selfPut.status, 200);
      assert.equal(selfPut.body.data.department, 'Mobile QA');

      const memberEscalate = await executeRequest(`/api/v1/users/${memberId}`, {
        method: 'PUT',
        token: memberToken,
        body: { role: 'admin' }
      });
      assert.equal(memberEscalate.status, 403);

      const mgrModifyAdmin = await executeRequest('/api/v1/users/usr-201', {
        method: 'PUT',
        token: managerToken,
        body: { fullName: 'Hacked Admin' }
      });
      assert.equal(mgrModifyAdmin.status, 403);
    });

    test('POST, PATCH permissions, and DELETE /api/v1/users are restricted to Admin', async () => {
      const mgrCreate = await executeRequest('/api/v1/users', {
        method: 'POST',
        token: managerToken,
        body: { username: 'fail_user', fullName: 'Fail', email: 'fail@company.internal' }
      });
      assert.equal(mgrCreate.status, 403);

      const adminCreate = await executeRequest('/api/v1/users', {
        method: 'POST',
        token: adminToken,
        body: { username: 'new_eng', fullName: 'New Eng', email: 'new.eng@company.internal', role: 'member' }
      });
      assert.equal(adminCreate.status, 201);
      const newId = adminCreate.body.data.id;

      const mgrPerm = await executeRequest(`/api/v1/users/${newId}/permissions`, {
        method: 'PATCH',
        token: managerToken,
        body: { role: 'manager' }
      });
      assert.equal(mgrPerm.status, 403);

      const adminPerm = await executeRequest(`/api/v1/users/${newId}/permissions`, {
        method: 'PATCH',
        token: adminToken,
        body: { role: 'manager' }
      });
      assert.equal(adminPerm.status, 200);
      assert.equal(adminPerm.body.data.role, 'manager');

      const mgrDel = await executeRequest(`/api/v1/users/${newId}`, {
        method: 'DELETE',
        token: managerToken
      });
      assert.equal(mgrDel.status, 403);

      const adminDel = await executeRequest(`/api/v1/users/${newId}`, {
        method: 'DELETE',
        token: adminToken
      });
      assert.equal(adminDel.status, 204);
    });
  });

  describe('Tasks RBAC & Workflow Enforcement', () => {
    test('GET, POST, PUT, DELETE /api/v1/tasks enforce RBAC and assignee FK integrity', async () => {
      const listRes = await executeRequest('/api/v1/tasks?priority=HIGH', { token: memberToken });
      assert.equal(listRes.status, 200);
      assert.ok(listRes.body.data.length >= 1);

      const memberPost = await executeRequest('/api/v1/tasks', {
        method: 'POST',
        token: memberToken,
        body: { title: 'Blocked Task' }
      });
      assert.equal(memberPost.status, 403);

      const badFk = await executeRequest('/api/v1/tasks', {
        method: 'POST',
        token: managerToken,
        body: { title: 'Ghost Assignee', assigneeId: 'usr-none' }
      });
      assert.equal(badFk.status, 404);

      const created = await executeRequest('/api/v1/tasks', {
        method: 'POST',
        token: managerToken,
        body: {
          title: 'Sprint Security Audit',
          type: 'FEATURE',
          status: 'TODO',
          priority: 'HIGH',
          assigneeId: memberId
        }
      });
      assert.equal(created.status, 201);
      const taskId = created.body.data.id;

      const updated = await executeRequest(`/api/v1/tasks/${taskId}`, {
        method: 'PUT',
        token: managerToken,
        body: { status: 'IN_REVIEW', priority: 'CRITICAL' }
      });
      assert.equal(updated.status, 200);
      assert.equal(updated.body.data.status, 'IN_REVIEW');

      const memberDelete = await executeRequest(`/api/v1/tasks/${taskId}`, {
        method: 'DELETE',
        token: memberToken
      });
      assert.equal(memberDelete.status, 403);

      const mgrDelete = await executeRequest(`/api/v1/tasks/${taskId}`, {
        method: 'DELETE',
        token: managerToken
      });
      assert.equal(mgrDelete.status, 204);
    });

    test('PATCH /api/v1/tasks/:id/status allows Member only on assigned issues', async () => {
      // TSK-103 is assigned to memberId
      const ownOk = await executeRequest('/api/v1/tasks/TSK-103/status', {
        method: 'PATCH',
        token: memberToken,
        body: { status: 'IN_PROGRESS' }
      });
      assert.equal(ownOk.status, 200);
      assert.equal(ownOk.body.data.status, 'IN_PROGRESS');

      // TSK-101 belongs to usr-201
      const otherDenied = await executeRequest('/api/v1/tasks/TSK-101/status', {
        method: 'PATCH',
        token: memberToken,
        body: { status: 'TODO' }
      });
      assert.equal(otherDenied.status, 403);
    });
  });

  describe('Security Telemetry & Payload Sanitization', () => {
    test('GET /api/v1/security/events is strictly Admin-only', async () => {
      const memDeny = await executeRequest('/api/v1/security/events', { token: memberToken });
      assert.equal(memDeny.status, 403);

      const mgrDeny = await executeRequest('/api/v1/security/events', { token: managerToken });
      assert.equal(mgrDeny.status, 403);

      const adminOk = await executeRequest('/api/v1/security/events', { token: adminToken });
      assert.equal(adminOk.status, 200);
      assert.ok(adminOk.body.count > 0);
    });

    test('Sanitizes prototype keys, rejects malformed JSON, and returns 404 on unknown paths', async () => {
      const protoTest = await executeRequest('/api/v1/tasks', {
        method: 'POST',
        token: managerToken,
        rawBody: '{"title":"Sanitized Task","__proto__":{"isAdmin":true}}'
      });
      assert.equal(protoTest.status, 201);
      assert.equal({}.isAdmin, undefined);

      const malformed = await executeRequest('/api/v1/tasks', {
        method: 'POST',
        token: managerToken,
        rawBody: '{"title":"broken'
      });
      assert.equal(malformed.status, 400);

      const missing = await executeRequest('/api/v1/unknown-route', { token: adminToken });
      assert.equal(missing.status, 404);
    });
  });

  describe('Polyglot Storage, LRU Caching & Polymorphic Activity', () => {
    test('GET /api/v1/tasks returns X-Cache-Status MISS, HIT, BYPASS and invalidates on write', async () => {
      const miss = await executeRequest('/api/v1/tasks', { token: memberToken });
      assert.equal(miss.status, 200);
      assert.equal(miss.headers['x-cache-status'], 'MISS');

      const hit = await executeRequest('/api/v1/tasks', { token: memberToken });
      assert.equal(hit.status, 200);
      assert.equal(hit.headers['x-cache-status'], 'HIT');

      const bypass = await executeRequest('/api/v1/tasks?fresh=true', { token: memberToken });
      assert.equal(bypass.status, 200);
      assert.equal(bypass.headers['x-cache-status'], 'BYPASS');

      const singleMiss = await executeRequest('/api/v1/tasks/TSK-103', { token: memberToken });
      assert.equal(singleMiss.headers['x-cache-status'], 'MISS');
      const singleHit = await executeRequest('/api/v1/tasks/TSK-103', { token: memberToken });
      assert.equal(singleHit.headers['x-cache-status'], 'HIT');

      // Mutating status invalidates cache
      await executeRequest('/api/v1/tasks/TSK-103/status', {
        method: 'PATCH',
        token: memberToken,
        body: { status: 'IN_REVIEW' }
      });
      const afterMutation = await executeRequest('/api/v1/tasks', { token: memberToken });
      assert.equal(afterMutation.headers['x-cache-status'], 'MISS');
    });

    test('GET and POST /api/v1/tasks/:id/activity enforce RBAC ownership on Mongo document feed', async () => {
      const readFeed = await executeRequest('/api/v1/tasks/TSK-103/activity', { token: memberToken });
      assert.equal(readFeed.status, 200);
      assert.equal(readFeed.body.storageTier, 'mongo-document-store');

      // Member owns TSK-103
      const ownPost = await executeRequest('/api/v1/tasks/TSK-103/activity', {
        method: 'POST',
        token: memberToken,
        body: {
          entryType: 'DIAGNOSTIC',
          message: 'Completed integration check locally.',
          diagnostics: { nodeVersion: process.version }
        }
      });
      assert.equal(ownPost.status, 201);
      assert.equal(ownPost.body.data.diagnostics.nodeVersion, process.version);

      // Member does not own TSK-101 -> 403
      const peerPost = await executeRequest('/api/v1/tasks/TSK-101/activity', {
        method: 'POST',
        token: memberToken,
        body: { message: 'Should be blocked' }
      });
      assert.equal(peerPost.status, 403);
    });

    test('GET /api/v1/system/storage-health exposes MySQL, Redis, and Mongo metrics to Admin only', async () => {
      const memberRes = await executeRequest('/api/v1/system/storage-health', { token: memberToken });
      assert.equal(memberRes.status, 403);

      const managerRes = await executeRequest('/api/v1/system/storage-health', { token: managerToken });
      assert.equal(managerRes.status, 403);

      const adminRes = await executeRequest('/api/v1/system/storage-health', { token: adminToken });
      assert.equal(adminRes.status, 200);
      assert.equal(adminRes.body.data.mysqlRelationalTier.engineTarget, 'MySQL 8.4 (InnoDB)');
      assert.equal(adminRes.body.data.redisCacheTier.engineTarget, 'Redis 7 (LRU/TTL Cache + Sessions)');
      assert.equal(adminRes.body.data.mongoDocumentTier.engineTarget, 'MongoDB 7 (Polymorphic Issue Activity)');
    });
  });

  describe('AI Issue Triage, Thread Summarizer, Human Review & Workbench UI', () => {
    test('GET / serves static Workbench Front-End with self CSP and no exposed secrets', async () => {
      const res = await executeRequest('/');
      assert.equal(res.status, 200);
      assert.equal(res.headers['content-security-policy'], "default-src 'self'");
      assert.equal(typeof res.body, 'string');
      assert.ok(res.body.includes('Issue Tracker &amp; AI Triage Workbench'));
      assert.equal(res.body.includes('LLM_API_KEY'), false);
    });

    test('POST /api/v1/ai/triage scrubs PII and awaits human review before creating issues', async () => {
      const beforeList = await executeRequest('/api/v1/tasks', { token: memberToken });
      const initialCount = beforeList.body.count;

      const triage = await executeRequest('/api/v1/ai/triage', {
        method: 'POST',
        token: memberToken,
        body: {
          rawReport: 'Critical production crash at 10.1.2.3 reported by ops@company.internal with sk-abc1234567890xyz'
        }
      });

      assert.equal(triage.status, 200);
      assert.equal(triage.body.data.classification.type, 'BUG');
      assert.equal(triage.body.data.classification.priority, 'CRITICAL');
      assert.equal(triage.body.data.requiresHumanReview, true);
      assert.equal(triage.body.data.reviewState, 'AWAITING_HUMAN_APPROVAL');
      assert.equal(triage.body.data.privacyReport.maskedCount, 3);
      assert.equal(triage.body.data.privacyReport.scrubbedPreview.includes('10.1.2.3'), false);

      // Confirm no issue was created prior to human approval
      const afterList = await executeRequest('/api/v1/tasks', { token: memberToken });
      assert.equal(afterList.body.count, initialCount);
    });

    test('POST /api/v1/ai/triage/:triageId/review enforces Manager/Admin RBAC and supports ACCEPT/MODIFY/DISMISS', async () => {
      const triage = await executeRequest('/api/v1/ai/triage', {
        method: 'POST',
        token: managerToken,
        body: { rawReport: 'Implement Redis cache latency histogram metric' }
      });
      const triageId = triage.body.data.triageId;

      // Member cannot commit triage proposals
      const memberReview = await executeRequest(`/api/v1/ai/triage/${triageId}/review`, {
        method: 'POST',
        token: memberToken,
        body: { action: 'ACCEPT' }
      });
      assert.equal(memberReview.status, 403);

      // Manager modifies priority and accepts to create a real issue
      const acceptRes = await executeRequest(`/api/v1/ai/triage/${triageId}/review`, {
        method: 'POST',
        token: managerToken,
        body: { action: 'MODIFY_AND_ACCEPT', overrides: { priority: 'HIGH' } }
      });
      assert.equal(acceptRes.status, 200);
      assert.equal(acceptRes.body.data.task.priority, 'HIGH');
      assert.equal(acceptRes.body.data.proposal.reviewState, 'MODIFIED_AND_ACCEPTED');

      // Dismissing a second proposal leaves issue count unchanged
      const triage2 = await executeRequest('/api/v1/ai/triage', {
        method: 'POST',
        token: managerToken,
        body: { rawReport: 'Minor spacing typo in docs' }
      });
      const dismissRes = await executeRequest(`/api/v1/ai/triage/${triage2.body.data.triageId}/review`, {
        method: 'POST',
        token: managerToken,
        body: { action: 'DISMISS' }
      });
      assert.equal(dismissRes.status, 200);
      assert.equal(dismissRes.body.data.proposal.reviewState, 'DISMISSED');
    });

    test('POST /api/v1/ai/summarize/:taskId summarizes issue + MongoDB activity and scrubs PII', async () => {
      await executeRequest('/api/v1/tasks/TSK-103/activity', {
        method: 'POST',
        token: memberToken,
        body: {
          entryType: 'DIAGNOSTIC',
          message: 'Timeout spike seen on 172.16.0.10 while testing email alert@company.internal'
        }
      });

      const sumRes = await executeRequest('/api/v1/ai/summarize/TSK-103', {
        method: 'POST',
        token: memberToken
      });
      assert.equal(sumRes.status, 200);
      assert.equal(sumRes.body.data.blockerDetected, true);
      assert.ok(sumRes.body.data.privacyReport.maskedCount >= 2);
      assert.ok(Array.isArray(sumRes.body.data.keyPoints));
    });

    test('POST /api/v1/ai/triage enforces throttle (429) and GET /api/v1/ai/proposals requires Manager/Admin', async () => {
      const memProp = await executeRequest('/api/v1/ai/proposals', { token: memberToken });
      assert.equal(memProp.status, 403);

      const mgrProp = await executeRequest('/api/v1/ai/proposals', { token: managerToken });
      assert.equal(mgrProp.status, 200);

      for (let i = 0; i < 12; i++) {
        const ok = await executeRequest('/api/v1/ai/triage', {
          method: 'POST',
          token: adminToken,
          body: { rawReport: `Throttle test report ${i}` }
        });
        assert.equal(ok.status, 200);
      }

      const throttled = await executeRequest('/api/v1/ai/triage', {
        method: 'POST',
        token: adminToken,
        body: { rawReport: 'Blocked 13th call' }
      });
      assert.equal(throttled.status, 429);
    });
  });
});
