const taskService = require('../services/taskService');
const mongoActivityStore = require('../storage/mongoActivityStore');
const eventTracker = require('../security/eventTracker');
const llmClient = require('../ai/llmClient');
const { VALID_ISSUE_TYPES, VALID_ISSUE_PRIORITIES } = require('../ai/responseValidator');

exports.triageIssue = async (req, res, next) => {
  try {
    const { rawReport, taskId } = req.body;

    let reportText = rawReport;
    if (taskId) {
      const existingTask = taskService.getTask(taskId);
      if (!reportText) {
        reportText = `${existingTask.title}. ${existingTask.description}`;
      }
    }

    if (!reportText || typeof reportText !== 'string' || reportText.trim() === '') {
      return res.status(400).json({
        success: false,
        error: 'Field "rawReport" (or a valid "taskId") is required'
      });
    }

    if (reportText.length > 3000) {
      return res.status(400).json({
        success: false,
        error: 'Input report exceeds maximum length of 3000 characters'
      });
    }

    const proposal = await llmClient.classifyIssue({
      rawReport: reportText,
      taskId: taskId || null,
      requestedBy: req.authUser.id
    });

    eventTracker.log({
      eventType: 'AI_TRIAGE_PROPOSED',
      actorId: req.authUser.id,
      actorRole: req.authUser.role,
      resource: proposal.triageId,
      status: 'AWAITING_APPROVAL',
      sourceIp: req.ip || 'unknown'
    });

    return res.status(200).json({
      success: true,
      message: 'AI issue classification generated and awaiting human review',
      data: proposal
    });
  } catch (err) {
    next(err);
  }
};

exports.summarizeTask = async (req, res, next) => {
  try {
    const task = taskService.getTask(req.params.taskId);
    const activityEntries = mongoActivityStore.listActivity(task.id);

    const summary = await llmClient.summarizeIssueThread({
      task,
      activityEntries,
      requestedBy: req.authUser.id
    });

    eventTracker.log({
      eventType: 'AI_THREAD_SUMMARIZED',
      actorId: req.authUser.id,
      actorRole: req.authUser.role,
      resource: task.id,
      status: 'SUCCESS',
      sourceIp: req.ip || 'unknown'
    });

    return res.status(200).json({
      success: true,
      message: 'Issue thread summary generated',
      data: summary
    });
  } catch (err) {
    next(err);
  }
};

exports.reviewTriageProposal = (req, res, next) => {
  try {
    const { triageId } = req.params;
    const { action, overrides = {}, taskId } = req.body;

    const proposal = llmClient.getProposal(triageId);
    if (!proposal) {
      return res.status(404).json({
        success: false,
        error: `Triage proposal '${triageId}' not found`
      });
    }

    if (!['ACCEPT', 'MODIFY_AND_ACCEPT', 'DISMISS'].includes(action)) {
      return res.status(400).json({
        success: false,
        error: 'Field "action" must be ACCEPT, MODIFY_AND_ACCEPT, or DISMISS'
      });
    }

    if (action === 'DISMISS') {
      const dismissed = llmClient.recordReviewOutcome(triageId, {
        reviewState: 'DISMISSED',
        reviewedBy: req.authUser.id
      });

      eventTracker.log({
        eventType: 'AI_TRIAGE_DISMISSED',
        actorId: req.authUser.id,
        actorRole: req.authUser.role,
        resource: triageId,
        status: 'DISMISSED',
        sourceIp: req.ip || 'unknown'
      });

      return res.status(200).json({
        success: true,
        message: 'AI triage proposal dismissed by reviewer; no issue created or modified',
        data: { proposal: dismissed }
      });
    }

    const base = proposal.classification;
    const resolvedType = overrides.type ? String(overrides.type).trim().toUpperCase() : base.type;
    const resolvedPriority = overrides.priority ? String(overrides.priority).trim().toUpperCase() : base.priority;

    if (!VALID_ISSUE_TYPES.includes(resolvedType)) {
      return res.status(400).json({
        success: false,
        error: `Invalid override type '${resolvedType}'`
      });
    }
    if (!VALID_ISSUE_PRIORITIES.includes(resolvedPriority)) {
      return res.status(400).json({
        success: false,
        error: `Invalid override priority '${resolvedPriority}'`
      });
    }

    const finalTitle = overrides.title ? String(overrides.title).trim() : base.summary;
    const finalTags = Array.isArray(overrides.tags) ? overrides.tags : base.suggestedTags;
    const finalHours = overrides.estimatedHours !== undefined ? Number(overrides.estimatedHours) : base.estimatedHours;
    const targetTaskId = taskId || proposal.targetTaskId;

    let taskResult;
    if (targetTaskId) {
      taskResult = taskService.updateTask(targetTaskId, {
        type: resolvedType,
        priority: resolvedPriority,
        tags: finalTags,
        estimatedHours: finalHours
      });
    } else {
      taskResult = taskService.createTask({
        title: finalTitle,
        description: overrides.description || proposal.privacyReport.scrubbedPreview,
        type: resolvedType,
        status: 'TODO',
        priority: resolvedPriority,
        assigneeId: overrides.assigneeId || null,
        estimatedHours: finalHours,
        tags: finalTags
      });
    }

    const reviewed = llmClient.recordReviewOutcome(triageId, {
      reviewState: action === 'MODIFY_AND_ACCEPT' ? 'MODIFIED_AND_ACCEPTED' : 'ACCEPTED',
      reviewedBy: req.authUser.id,
      linkedTaskId: taskResult.id
    });

    eventTracker.log({
      eventType: 'AI_TRIAGE_APPLIED',
      actorId: req.authUser.id,
      actorRole: req.authUser.role,
      resource: `${triageId}->${taskResult.id}`,
      status: 'APPLIED',
      sourceIp: req.ip || 'unknown'
    });

    return res.status(200).json({
      success: true,
      message: `Human reviewer applied triage proposal to issue '${taskResult.id}'`,
      data: {
        task: taskResult,
        proposal: reviewed
      }
    });
  } catch (err) {
    next(err);
  }
};

exports.listProposals = (req, res) => {
  const proposals = llmClient.listProposals();
  return res.status(200).json({
    success: true,
    count: proposals.length,
    data: proposals
  });
};
