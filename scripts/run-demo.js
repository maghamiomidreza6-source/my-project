const http = require('node:http');
const crypto = require('node:crypto');
const app = require('../src/app');
const repo = require('../src/repositories/repository');
const { createHash } = require('../src/security/passwordHasher');

function invoke(host, endpoint, { method = 'GET', token = null, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(endpoint, host);
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body) headers['Content-Type'] = 'application/json';

    const req = http.request(url, { method, headers }, (res) => {
      let raw = '';
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => {
        resolve({ status: res.statusCode, headers: res.headers, body: raw ? JSON.parse(raw) : null });
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function runDemo() {
  process.env.AUTH_SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString('hex');
  const server = app.listen(0);
  const { port } = server.address();
  const host = `http://127.0.0.1:${port}`;

  try {
    console.log('=== Issue Tracker & AI Triage End-to-End Demo ===');

    const demoPass = 'SprintLead#2026';
    repo.insertUser({
      username: 'demo_lead',
      fullName: 'Demo Engineering Lead',
      email: 'lead@company.internal',
      role: 'manager',
      passwordHash: createHash(demoPass)
    });

    const signin = await invoke(host, '/api/v1/auth/signin', {
      method: 'POST',
      body: { username: 'demo_lead', password: demoPass }
    });
    const managerToken = signin.body.token;
    console.log('1. Signed in Manager:', signin.body.data.username);

    const triage = await invoke(host, '/api/v1/ai/triage', {
      method: 'POST',
      token: managerToken,
      body: {
        rawReport: 'Production crash on node 192.168.10.22 reported by ops@company.internal using key sk-prod1234567890abcd'
      }
    });
    const proposal = triage.body.data;
    console.log('2. AI Triage Proposal:', {
      triageId: proposal.triageId,
      type: proposal.classification.type,
      priority: proposal.classification.priority,
      maskedTypes: proposal.privacyReport.maskedTypes,
      scrubbedPreview: proposal.privacyReport.scrubbedPreview
    });

    const review = await invoke(host, `/api/v1/ai/triage/${proposal.triageId}/review`, {
      method: 'POST',
      token: managerToken,
      body: {
        action: 'MODIFY_AND_ACCEPT',
        overrides: { priority: 'CRITICAL' }
      }
    });
    const createdIssue = review.body.data.task;
    console.log('3. Human Reviewer Accepted & Created Issue:', createdIssue.id, '| Priority:', createdIssue.priority);

    await invoke(host, `/api/v1/tasks/${createdIssue.id}/activity`, {
      method: 'POST',
      token: managerToken,
      body: {
        entryType: 'DIAGNOSTIC',
        message: 'Confirmed timeout spike on connection pool from 10.0.0.5',
        diagnostics: { poolUtilization: '99%' }
      }
    });

    const summary = await invoke(host, `/api/v1/ai/summarize/${createdIssue.id}`, {
      method: 'POST',
      token: managerToken
    });
    console.log('4. AI Thread Summary Generated:', {
      headline: summary.body.data.headline,
      blockerDetected: summary.body.data.blockerDetected,
      maskedPiiCount: summary.body.data.privacyReport.maskedCount
    });
  } finally {
    server.close();
  }
}

runDemo().catch((err) => {
  console.error('Demo run failed:', err);
  process.exit(1);
});
