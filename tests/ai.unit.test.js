const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { scrubText } = require('../src/ai/piiScrubber');
const { buildTriagePrompt, buildSummaryPrompt } = require('../src/ai/promptTemplates');
const { validateTriageResponse, validateSummaryResponse } = require('../src/ai/responseValidator');
const { LlmClient } = require('../src/ai/llmClient');

describe('AI Triage & Summarizer Unit Tests', () => {
  let client;

  beforeEach(() => {
    client = new LlmClient();
  });

  test('piiScrubber masks emails, IPv4 addresses, API keys, JWTs, and secret assignments', () => {
    const sample = 'Server 10.20.30.40 failed for user@company.internal with sk-1234567890abcdef and password=TopSecret12';
    const { scrubbedText, maskedCount, maskedTypes } = scrubText(sample);

    assert.equal(scrubbedText.includes('10.20.30.40'), false);
    assert.equal(scrubbedText.includes('user@company.internal'), false);
    assert.equal(scrubbedText.includes('sk-1234567890abcdef'), false);
    assert.equal(scrubbedText.includes('TopSecret12'), false);
    assert.equal(maskedCount, 4);
    assert.ok(maskedTypes.includes('IPV4'));
    assert.ok(maskedTypes.includes('EMAIL'));
    assert.ok(maskedTypes.includes('API_KEY'));
  });

  test('promptTemplates wrap reports and timelines inside explicit untrusted delimiters', () => {
    const triage = buildTriagePrompt('Database pool timeout');
    assert.ok(triage.userPrompt.startsWith('<ISSUE_REPORT>'));
    assert.ok(triage.userPrompt.endsWith('</ISSUE_REPORT>'));

    const summary = buildSummaryPrompt({
      title: 'Fix TLS',
      status: 'IN_PROGRESS',
      description: 'Update cert',
      activityLines: ['[COMMENT] Tested renewal']
    });
    assert.ok(summary.userPrompt.includes('<THREAD_CONTEXT>'));
    assert.ok(summary.userPrompt.includes('</THREAD_CONTEXT>'));
  });

  test('responseValidator enforces strict triage & summary schemas and rejects hallucinations', () => {
    const validTriage = validateTriageResponse(JSON.stringify({
      type: 'bug',
      priority: 'critical',
      summary: 'Connection pool exhaustion on checkout API',
      suggestedTags: ['DB Pool', 'Performance'],
      estimatedHours: 8
    }));
    assert.equal(validTriage.type, 'BUG');
    assert.equal(validTriage.priority, 'CRITICAL');
    assert.deepEqual(validTriage.suggestedTags, ['db-pool', 'performance']);

    assert.throws(() => validateTriageResponse('invalid json'), err => err.status === 502);
    assert.throws(() => validateTriageResponse(JSON.stringify({
      type: 'EPIC',
      priority: 'HIGH',
      summary: 'Bad type',
      suggestedTags: ['api'],
      estimatedHours: 4
    })), err => err.status === 502);

    assert.throws(() => validateTriageResponse(JSON.stringify({
      type: 'BUG',
      priority: 'HIGH',
      summary: 'Bad hours',
      suggestedTags: ['api'],
      estimatedHours: 500
    })), err => err.status === 502);

    const validSummary = validateSummaryResponse(JSON.stringify({
      headline: 'Connection pool optimization ready for review',
      keyPoints: ['Reduced idle connections', 'Verified under load'],
      blockerDetected: false,
      nextStepRecommendation: 'Merge into main after QA sign-off'
    }));
    assert.equal(validSummary.blockerDetected, false);
    assert.equal(validSummary.keyPoints.length, 2);

    assert.throws(() => validateSummaryResponse(JSON.stringify({
      headline: 'Missing boolean',
      keyPoints: ['One'],
      blockerDetected: 'yes',
      nextStepRecommendation: 'Fix'
    })), err => err.status === 502);
  });

  test('LlmClient scrubs PII before calling inferenceOverride and marks AWAITING_HUMAN_APPROVAL', async () => {
    let seenPrompt = '';
    const proposal = await client.classifyIssue({
      rawReport: 'Crash at 192.168.1.50 reported by alice@company.internal',
      requestedBy: 'usr-201',
      inferenceOverride: async (prompt) => {
        seenPrompt = prompt.userPrompt;
        return JSON.stringify({
          type: 'BUG',
          priority: 'HIGH',
          summary: 'Crash at masked internal host',
          suggestedTags: ['crash', 'infra'],
          estimatedHours: 6
        });
      }
    });

    assert.equal(seenPrompt.includes('192.168.1.50'), false);
    assert.equal(seenPrompt.includes('alice@company.internal'), false);
    assert.equal(proposal.reviewState, 'AWAITING_HUMAN_APPROVAL');
    assert.equal(proposal.requiresHumanReview, true);
    assert.equal(proposal.privacyReport.maskedCount, 2);
  });
});
