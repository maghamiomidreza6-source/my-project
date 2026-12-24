const VALID_ISSUE_TYPES = ['BUG', 'FEATURE', 'TASK', 'DOCS'];
const VALID_ISSUE_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

function parseJsonPayload(raw) {
  if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw;
  }

  if (typeof raw !== 'string' || raw.trim() === '') {
    const err = new Error('LLM returned an empty or non-text response');
    err.status = 502;
    throw err;
  }

  let body = raw.trim();
  const fence = body.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) {
    body = fence[1].trim();
  }

  try {
    return JSON.parse(body);
  } catch {
    const err = new Error('LLM output could not be parsed as valid JSON');
    err.status = 502;
    throw err;
  }
}

function validateTriageResponse(raw) {
  const obj = parseJsonPayload(raw);

  const normalizedType = typeof obj.type === 'string' ? obj.type.trim().toUpperCase() : '';
  if (!VALID_ISSUE_TYPES.includes(normalizedType)) {
    const err = new Error(`Invalid AI issue type '${obj.type}'. Allowed: ${VALID_ISSUE_TYPES.join(', ')}`);
    err.status = 502;
    throw err;
  }

  const normalizedPriority = typeof obj.priority === 'string' ? obj.priority.trim().toUpperCase() : '';
  if (!VALID_ISSUE_PRIORITIES.includes(normalizedPriority)) {
    const err = new Error(`Invalid AI priority '${obj.priority}'. Allowed: ${VALID_ISSUE_PRIORITIES.join(', ')}`);
    err.status = 502;
    throw err;
  }

  if (typeof obj.summary !== 'string' || obj.summary.trim() === '') {
    const err = new Error('AI triage summary must be a non-empty string');
    err.status = 502;
    throw err;
  }

  if (!Array.isArray(obj.suggestedTags) || obj.suggestedTags.length === 0) {
    const err = new Error('AI suggestedTags must be a non-empty array');
    err.status = 502;
    throw err;
  }

  const cleanTags = Array.from(
    new Set(
      obj.suggestedTags
        .slice(0, 5)
        .map(tag => (typeof tag === 'string' ? tag.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-') : ''))
        .filter(Boolean)
    )
  );

  if (cleanTags.length === 0) {
    const err = new Error('AI suggestedTags produced no valid tags');
    err.status = 502;
    throw err;
  }

  const estimatedHours = Number(obj.estimatedHours);
  if (!Number.isInteger(estimatedHours) || estimatedHours < 1 || estimatedHours > 100) {
    const err = new Error('AI estimatedHours must be an integer between 1 and 100');
    err.status = 502;
    throw err;
  }

  return {
    type: normalizedType,
    priority: normalizedPriority,
    summary: obj.summary.trim().slice(0, 200),
    suggestedTags: cleanTags,
    estimatedHours
  };
}

function validateSummaryResponse(raw) {
  const obj = parseJsonPayload(raw);

  if (typeof obj.headline !== 'string' || obj.headline.trim() === '') {
    const err = new Error('AI summary headline must be a non-empty string');
    err.status = 502;
    throw err;
  }

  if (!Array.isArray(obj.keyPoints) || obj.keyPoints.length === 0) {
    const err = new Error('AI summary keyPoints must be a non-empty array');
    err.status = 502;
    throw err;
  }

  const cleanPoints = obj.keyPoints
    .slice(0, 4)
    .map(p => (typeof p === 'string' ? p.trim().slice(0, 140) : ''))
    .filter(Boolean);

  if (cleanPoints.length === 0) {
    const err = new Error('AI summary keyPoints contained no valid entries');
    err.status = 502;
    throw err;
  }

  if (typeof obj.blockerDetected !== 'boolean') {
    const err = new Error('AI summary blockerDetected must be a boolean');
    err.status = 502;
    throw err;
  }

  if (typeof obj.nextStepRecommendation !== 'string' || obj.nextStepRecommendation.trim() === '') {
    const err = new Error('AI summary nextStepRecommendation must be a non-empty string');
    err.status = 502;
    throw err;
  }

  return {
    headline: obj.headline.trim().slice(0, 180),
    keyPoints: cleanPoints,
    blockerDetected: obj.blockerDetected,
    nextStepRecommendation: obj.nextStepRecommendation.trim().slice(0, 180)
  };
}

module.exports = {
  VALID_ISSUE_TYPES,
  VALID_ISSUE_PRIORITIES,
  validateTriageResponse,
  validateSummaryResponse
};
