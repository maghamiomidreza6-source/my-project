const appState = {
  token: null,
  user: null,
  activeProposal: null,
  issues: []
};

const userBadge = document.getElementById('userBadge');
const authStatus = document.getElementById('authStatus');
const aiFeedback = document.getElementById('aiFeedback');
const cacheStatusPill = document.getElementById('cacheStatusPill');
const issueTable = document.getElementById('issueTable');
const triagePreview = document.getElementById('triagePreview');
const summaryResult = document.getElementById('summaryResult');

function showMessage(target, text, isError = false) {
  target.textContent = text;
  target.classList.toggle('err', isError);
}

async function callBackend(path, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (appState.token) {
    headers.Authorization = `Bearer ${appState.token}`;
  }
  if (opts.body) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(path, {
    method: opts.method || 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  const json = res.status === 204 ? null : await res.json();
  return { status: res.status, headers: res.headers, body: json };
}

function updateHeaderBadge() {
  userBadge.textContent = appState.user
    ? `${appState.user.username} (${appState.user.role})`
    : 'Guest Session';
}

function renderIssues() {
  issueTable.textContent = '';
  if (appState.issues.length === 0) {
    const msg = document.createElement('p');
    msg.className = 'note';
    msg.textContent = 'Sign in and click Load Issues to browse sprint items.';
    issueTable.appendChild(msg);
    return;
  }

  for (const issue of appState.issues) {
    const card = document.createElement('div');
    card.className = 'issue-item';

    const title = document.createElement('h3');
    title.textContent = `[${issue.type}] ${issue.title}`;
    card.appendChild(title);

    const details = document.createElement('p');
    details.className = 'line';
    details.textContent = `ID: ${issue.id} | Status: ${issue.status} | Priority: ${issue.priority}`;
    card.appendChild(details);

    const sumBtn = document.createElement('button');
    sumBtn.type = 'button';
    sumBtn.className = 'btn-outline';
    sumBtn.textContent = 'Summarize Thread';
    sumBtn.addEventListener('click', () => summarizeIssue(issue.id));
    card.appendChild(sumBtn);

    issueTable.appendChild(card);
  }
}

async function fetchIssues() {
  if (!appState.token) {
    renderIssues();
    return;
  }
  const res = await callBackend('/api/v1/tasks');
  if (res.status === 200) {
    appState.issues = res.body.data || [];
    cacheStatusPill.textContent = `Cache: ${res.headers.get('x-cache-status') || '-'}`;
    renderIssues();
  }
}

async function summarizeIssue(taskId) {
  const res = await callBackend(`/api/v1/ai/summarize/${taskId}`, { method: 'POST' });
  if (res.status === 200) {
    const data = res.body.data;
    document.getElementById('sumHeadline').textContent = data.headline;
    document.getElementById('sumNextStep').textContent = data.nextStepRecommendation;

    const list = document.getElementById('sumPoints');
    list.textContent = '';
    for (const pt of data.keyPoints) {
      const li = document.createElement('li');
      li.textContent = pt;
      list.appendChild(li);
    }

    summaryResult.classList.remove('hidden');
    showMessage(aiFeedback, `Thread summary generated for ${taskId}.`);
  } else {
    showMessage(aiFeedback, res.body?.error || 'Failed to summarize thread.', true);
  }
}

document.getElementById('btnSignup').addEventListener('click', async () => {
  const res = await callBackend('/api/v1/auth/signup', {
    method: 'POST',
    body: {
      username: document.getElementById('uUsername').value.trim(),
      fullName: document.getElementById('uFullName').value.trim(),
      email: document.getElementById('uEmail').value.trim(),
      password: document.getElementById('uPassword').value
    }
  });
  if (res.status === 201) {
    appState.token = res.body.token;
    appState.user = res.body.data;
    updateHeaderBadge();
    showMessage(authStatus, 'Account created and signed in.');
    await fetchIssues();
  } else {
    showMessage(authStatus, res.body?.error || 'Signup failed.', true);
  }
});

document.getElementById('signinForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const res = await callBackend('/api/v1/auth/signin', {
    method: 'POST',
    body: {
      username: document.getElementById('uUsername').value.trim(),
      password: document.getElementById('uPassword').value
    }
  });
  if (res.status === 200) {
    appState.token = res.body.token;
    appState.user = res.body.data;
    updateHeaderBadge();
    showMessage(authStatus, 'Signed in successfully.');
    await fetchIssues();
  } else {
    showMessage(authStatus, res.body?.error || 'Signin failed.', true);
  }
});

document.getElementById('btnSignout').addEventListener('click', async () => {
  if (appState.token) {
    await callBackend('/api/v1/auth/signout', { method: 'POST' });
  }
  appState.token = null;
  appState.user = null;
  appState.issues = [];
  appState.activeProposal = null;
  triagePreview.classList.add('hidden');
  summaryResult.classList.add('hidden');
  updateHeaderBadge();
  renderIssues();
  showMessage(authStatus, 'Signed out and session revoked.');
});

document.getElementById('triageForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!appState.token) {
    showMessage(aiFeedback, 'Sign in before running AI triage.', true);
    return;
  }

  const rawReport = document.getElementById('rawReportInput').value.trim();
  const res = await callBackend('/api/v1/ai/triage', {
    method: 'POST',
    body: { rawReport }
  });

  if (res.status === 200) {
    const proposal = res.body.data;
    appState.activeProposal = proposal;
    document.getElementById('triageMaskBadge').textContent = `Masked: ${proposal.privacyReport.maskedCount}`;
    document.getElementById('pType').textContent = proposal.classification.type;
    document.getElementById('pPriority').textContent = proposal.classification.priority;
    document.getElementById('pHours').textContent = String(proposal.classification.estimatedHours);
    document.getElementById('pSummary').textContent = proposal.classification.summary;
    document.getElementById('pTags').textContent = proposal.classification.suggestedTags.join(', ');
    document.getElementById('pScrubbed').textContent = proposal.privacyReport.scrubbedPreview;

    triagePreview.classList.remove('hidden');
    showMessage(aiFeedback, 'Triage proposal awaiting human review.');
  } else {
    showMessage(aiFeedback, res.body?.error || 'AI triage failed.', true);
  }
});

async function submitTriageReview(action) {
  if (!appState.activeProposal) return;

  const overridePriority = document.getElementById('overridePrioritySelect').value;
  const effectiveAction = overridePriority && action === 'ACCEPT' ? 'MODIFY_AND_ACCEPT' : action;
  const overrides = overridePriority ? { priority: overridePriority } : {};

  const res = await callBackend(`/api/v1/ai/triage/${appState.activeProposal.triageId}/review`, {
    method: 'POST',
    body: { action: effectiveAction, overrides }
  });

  if (res.status === 200) {
    showMessage(aiFeedback, res.body.message);
    triagePreview.classList.add('hidden');
    appState.activeProposal = null;
    await fetchIssues();
  } else {
    showMessage(aiFeedback, res.body?.error || 'Review failed (requires Manager or Admin role).', true);
  }
}

document.getElementById('btnAcceptTriage').addEventListener('click', () => submitTriageReview('ACCEPT'));
document.getElementById('btnDismissTriage').addEventListener('click', () => submitTriageReview('DISMISS'));
document.getElementById('btnReloadIssues').addEventListener('click', fetchIssues);

renderIssues();
