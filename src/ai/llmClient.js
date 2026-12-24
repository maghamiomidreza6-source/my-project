const crypto = require('node:crypto');
const { scrubText, scrubStrings } = require('./piiScrubber');
const { buildTriagePrompt, buildSummaryPrompt } = require('./promptTemplates');
const { validateTriageResponse, validateSummaryResponse } = require('./responseValidator');

function inferTriageOffline(scrubbedReport) {
  const lower = scrubbedReport.toLowerCase();

  let type = 'TASK';
  if (/bug|crash|error|exception|500|leak|broken|fail/.test(lower)) {
    type = 'BUG';
  } else if (/doc|readme|swagger|contract|guide/.test(lower)) {
    type = 'DOCS';
  } else if (/add|implement|build|support|feature|integrat|cache/.test(lower)) {
    type = 'FEATURE';
  }

  let priority = 'MEDIUM';
  let estimatedHours = 4;
  if (/outage|breach|injection|auth|production|down|critical|crash/.test(lower)) {
    priority = 'CRITICAL';
    estimatedHours = 8;
  } else if (/urgent|latency|slow|security|token|timeout/.test(lower)) {
    priority = 'HIGH';
    estimatedHours = 6;
  } else if (/typo|minor|spacing|rename/.test(lower)) {
    priority = 'LOW';
    estimatedHours = 1;
  }

  const tags = new Set([type.toLowerCase()]);
  if (/auth|token|security|rbac/.test(lower)) tags.add('security');
  if (/sql|mysql|redis|mongo|cache|db/.test(lower)) tags.add('storage');
  if (/docker|ci|pipeline|container/.test(lower)) tags.add('devops');
  if (tags.size < 2) tags.add('triage');

  const firstSentence = scrubbedReport.split(/[\r\n.]/)[0].trim().slice(0, 140) || 'Classified sprint work item';

  return JSON.stringify({
    type,
    priority,
    summary: firstSentence,
    suggestedTags: Array.from(tags).slice(0, 5),
    estimatedHours
  });
}

function inferSummaryOffline({ title, status, activityLines }) {
  const joined = `${title} ${activityLines.join(' ')}`.toLowerCase();
  const blockerDetected = /block|stuck|fail|timeout|spike|500|error|outage/.test(joined);

  const keyPoints = [
    `Current lifecycle status is ${status} with ${activityLines.length} recorded activity entries.`
  ];
  if (activityLines.length > 0) {
    keyPoints.push(`Latest update: ${activityLines[activityLines.length - 1].slice(0, 120)}`);
  }
  if (blockerDetected) {
    keyPoints.push('Potential risk or performance blocker detected in diagnostic timeline.');
  }

  return JSON.stringify({
    headline: `${title.slice(0, 120)} (${status})`,
    keyPoints: keyPoints.slice(0, 4),
    blockerDetected,
    nextStepRecommendation: blockerDetected
      ? 'Escalate blocker for engineering review before sprint sign-off.'
      : 'Proceed with standard peer review and automated QA verification.'
  });
}

async function invokeRemoteLlm({ systemPrompt, userPrompt }) {
  const apiKey = process.env.LLM_API_KEY;
  const endpoint = process.env.LLM_ENDPOINT || 'https://api.openai.com/v1/chat/completions';
  const model = process.env.LLM_MODEL || 'gpt-4o-mini';

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ]
    }),
    signal: AbortSignal.timeout(8000)
  });

  if (!res.ok) {
    const err = new Error(`External LLM endpoint failed with HTTP ${res.status}`);
    err.status = 502;
    throw err;
  }

  const data = await res.json();
  const rawContent = data?.choices?.[0]?.message?.content;
  if (!rawContent) {
    const err = new Error('External LLM returned empty message content');
    err.status = 502;
    throw err;
  }

  return rawContent;
}

class LlmClient {
  constructor() {
    this.triageProposals = new Map();
    this.summaryHistory = [];
  }

  async classifyIssue({ rawReport, taskId = null, requestedBy, inferenceOverride = null }) {
    const { scrubbedText, maskedCount, maskedTypes } = scrubText(rawReport);
    const prompt = buildTriagePrompt(scrubbedText);

    let engine = 'offline-triage-engine';
    let rawOutput;

    if (typeof inferenceOverride === 'function') {
      engine = 'custom-llm-provider';
      rawOutput = await inferenceOverride(prompt, scrubbedText);
    } else if (process.env.LLM_API_KEY && process.env.LLM_API_KEY.trim() !== '') {
      engine = process.env.LLM_MODEL || 'external-llm';
      rawOutput = await invokeRemoteLlm(prompt);
    } else {
      rawOutput = inferTriageOffline(scrubbedText);
    }

    const validated = validateTriageResponse(rawOutput);
    const triageId = `trg-${crypto.randomUUID()}`;

    const proposal = {
      triageId,
      targetTaskId: taskId || null,
      requestedBy,
      engine,
      classification: validated,
      requiresHumanReview: true,
      reviewState: 'AWAITING_HUMAN_APPROVAL',
      reviewedBy: null,
      reviewedAt: null,
      privacyReport: {
        maskedCount,
        maskedTypes,
        scrubbedPreview: scrubbedText.slice(0, 180)
      },
      createdAt: new Date().toISOString()
    };

    this.triageProposals.set(triageId, proposal);
    return structuredClone(proposal);
  }

  async summarizeIssueThread({ task, activityEntries = [], requestedBy, inferenceOverride = null }) {
    const rawTitle = task.title || '';
    const rawDescription = task.description || '';
    const rawTimeline = activityEntries.map(e => `[${e.entryType}] ${e.message}`);

    const { scrubbedItems, totalMasked, maskedTypes } = scrubStrings([rawTitle, rawDescription, ...rawTimeline]);
    const [cleanTitle, cleanDescription, ...cleanTimeline] = scrubbedItems;

    const prompt = buildSummaryPrompt({
      title: cleanTitle,
      description: cleanDescription,
      status: task.status,
      activityLines: cleanTimeline
    });

    let engine = 'offline-summary-engine';
    let rawOutput;

    if (typeof inferenceOverride === 'function') {
      engine = 'custom-llm-provider';
      rawOutput = await inferenceOverride(prompt);
    } else if (process.env.LLM_API_KEY && process.env.LLM_API_KEY.trim() !== '') {
      engine = process.env.LLM_MODEL || 'external-llm';
      rawOutput = await invokeRemoteLlm(prompt);
    } else {
      rawOutput = inferSummaryOffline({
        title: cleanTitle,
        status: task.status,
        activityLines: cleanTimeline
      });
    }

    const validated = validateSummaryResponse(rawOutput);
    const summaryRecord = {
      summaryId: `sum-${crypto.randomUUID()}`,
      taskId: task.id,
      requestedBy,
      engine,
      ...validated,
      requiresHumanReview: true,
      privacyReport: {
        maskedCount: totalMasked,
        maskedTypes
      },
      generatedAt: new Date().toISOString()
    };

    this.summaryHistory = [summaryRecord, ...this.summaryHistory].slice(0, 100);
    return structuredClone(summaryRecord);
  }

  getProposal(triageId) {
    const record = this.triageProposals.get(triageId);
    return record ? structuredClone(record) : null;
  }

  listProposals() {
    return Array.from(this.triageProposals.values()).map(p => structuredClone(p));
  }

  recordReviewOutcome(triageId, { reviewState, reviewedBy, linkedTaskId = null }) {
    const existing = this.triageProposals.get(triageId);
    if (!existing) return null;

    const updated = {
      ...existing,
      targetTaskId: linkedTaskId || existing.targetTaskId,
      reviewState,
      reviewedBy,
      reviewedAt: new Date().toISOString()
    };
    this.triageProposals.set(triageId, updated);
    return structuredClone(updated);
  }

  reset() {
    this.triageProposals.clear();
    this.summaryHistory = [];
  }
}

module.exports = new LlmClient();
module.exports.LlmClient = LlmClient;
