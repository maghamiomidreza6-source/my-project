/**
 * Scrubs PII, credentials, session tokens, and network identifiers before outbound LLM calls.
 */
const SCRUB_PATTERNS = [
  {
    type: 'API_KEY',
    regex: /\b(?:sk-[A-Za-z0-9_-]{12,}|github_pat_[A-Za-z0-9_]{16,}|ghp_[A-Za-z0-9]{16,}|xoxb-[A-Za-z0-9-]{12,})\b/g,
    mask: '[KEY_MASKED]'
  },
  {
    type: 'JWT_OR_SESSION',
    regex: /\b[a-f0-9]{32,}\.[a-f0-9]{32,}\b|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
    mask: '[TOKEN_MASKED]'
  },
  {
    type: 'SECRET_ASSIGNMENT',
    regex: /\b(password|pass|pwd|secret|auth_secret|api_key|token)\s*[:=]\s*(['"]?)[^\s,'";]+\2/gi,
    mask: '$1=[SECRET_MASKED]'
  },
  {
    type: 'EMAIL',
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    mask: '[EMAIL_MASKED]'
  },
  {
    type: 'IPV4',
    regex: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g,
    mask: '[IP_MASKED]'
  },
  {
    type: 'PHONE',
    regex: /(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g,
    mask: '[PHONE_MASKED]'
  }
];

function scrubText(input) {
  if (typeof input !== 'string' || input.length === 0) {
    return { scrubbedText: '', maskedCount: 0, maskedTypes: [] };
  }

  let scrubbedText = input;
  let maskedCount = 0;
  const maskedTypes = new Set();

  for (const rule of SCRUB_PATTERNS) {
    const matches = scrubbedText.match(rule.regex);
    if (matches && matches.length > 0) {
      maskedCount += matches.length;
      maskedTypes.add(rule.type);
      scrubbedText = scrubbedText.replace(rule.regex, rule.mask);
    }
  }

  return {
    scrubbedText,
    maskedCount,
    maskedTypes: Array.from(maskedTypes)
  };
}

function scrubStrings(items = []) {
  let totalMasked = 0;
  const types = new Set();

  const scrubbedItems = items.map((text) => {
    const res = scrubText(text);
    totalMasked += res.maskedCount;
    res.maskedTypes.forEach(t => types.add(t));
    return res.scrubbedText;
  });

  return {
    scrubbedItems,
    totalMasked,
    maskedTypes: Array.from(types)
  };
}

module.exports = {
  scrubText,
  scrubStrings
};
