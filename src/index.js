import Resolver from '@forge/resolver';
import {
  runIssueAnalysis,
  runProjectWarRoom,
  executeRollbackPlan,
  executeRecordShipDecision
} from './services/analyzerOrchestrator';
import {
  upsertDeploymentSignal,
  removeDeploymentSignal,
  acknowledgeAdr
} from './services/storageService';
import { seedDemoWorkspace, resetDemoWorkspace } from './services/demoSeeder';

const resolver = new Resolver();

// ============================================================================
// CUSTOM UI RESOLVERS (Jira Issue Panel & Jira Project War-Room)
// ============================================================================

resolver.define('analyzeIssue', async ({ payload, context }) => {
  const issueKey = payload?.issueKey || context?.extension?.issue?.key;
  return runIssueAnalysis(issueKey, { cloudId: context?.cloudId, accountId: context?.accountId });
});

resolver.define('getWarRoom', async ({ payload, context }) => {
  const projectKey = payload?.projectKey || context?.extension?.project?.key;
  return runProjectWarRoom(projectKey, { cloudId: context?.cloudId, accountId: context?.accountId });
});

resolver.define('generateRollback', async ({ payload, context }) => {
  const issueKey = payload?.issueKey || context?.extension?.issue?.key;
  return executeRollbackPlan(issueKey);
});

resolver.define('recordDecision', async ({ payload, context }) => {
  const issueKey = payload?.issueKey || context?.extension?.issue?.key;
  return executeRecordShipDecision({
    issueKey,
    decision: payload?.decision,
    rationale: payload?.rationale,
    source: 'blastradius-ui'
  });
});

resolver.define('acknowledgeAdr', async ({ payload, context }) => {
  const issueKey = payload?.issueKey || context?.extension?.issue?.key;
  const adrId = payload?.adrId;
  if (!issueKey || !adrId) throw new Error('issueKey and adrId are required');
  await acknowledgeAdr(issueKey, String(adrId));
  return runIssueAnalysis(issueKey);
});

resolver.define('upsertSignal', async ({ payload, context }) => {
  const projectKey = payload?.projectKey || context?.extension?.project?.key;
  if (!projectKey) throw new Error('projectKey is required');
  const saved = await upsertDeploymentSignal(projectKey, payload?.signal || {});
  return { saved };
});

resolver.define('deleteSignal', async ({ payload, context }) => {
  const projectKey = payload?.projectKey || context?.extension?.project?.key;
  if (!projectKey || !payload?.signalId) throw new Error('projectKey and signalId are required');
  const remaining = await removeDeploymentSignal(projectKey, payload.signalId);
  return { remaining };
});

resolver.define('seedDemoScenario', async ({ payload, context }) => {
  const projectKey = payload?.projectKey || context?.extension?.project?.key;
  return seedDemoWorkspace(projectKey);
});

resolver.define('resetDemoScenario', async ({ payload, context }) => {
  const projectKey = payload?.projectKey || context?.extension?.project?.key;
  return resetDemoWorkspace(projectKey);
});

export const handler = resolver.getDefinitions();

// ============================================================================
// ROVO AGENT + REUSABLE ROVO SKILLS + FORGE MCP SERVER ACTIONS
// ============================================================================

function resolveActionIssueKey(payload) {
  return (
    payload?.issueKey ||
    payload?.context?.jira?.issueKey ||
    payload?.context?.extension?.issue?.key ||
    ''
  );
}

export async function analyzeBlastRadiusAction(payload) {
  try {
    const issueKey = resolveActionIssueKey(payload);
    if (!issueKey) {
      return {
        error: 'Missing issueKey. Please provide a Jira issue key such as PROJ-42.'
      };
    }
    const result = await runIssueAnalysis(issueKey);
    return {
      issueKey: result.issueKey,
      summary: result.summary,
      shipConfidenceScore: result.score,
      verdict: result.verdict,
      assignee: result.assignee,
      serviceContext: result.serviceTokens,
      teamworkGraph: result.teamworkGraph,
      breakdown: result.breakdown,
      topFindings: result.findings.slice(0, 6),
      metrics: result.metrics,
      latestDecision: result.latestDecision,
      evaluatedAt: result.evaluatedAt
    };
  } catch (err) {
    return { error: err?.message || 'Failed to analyze blast radius.' };
  }
}

export async function detectAdrConflictsAction(payload) {
  try {
    const issueKey = resolveActionIssueKey(payload);
    if (!issueKey) {
      return { error: 'Missing issueKey. Please provide a Jira issue key.' };
    }
    const result = await runIssueAnalysis(issueKey);
    const adrFindings = result.findings.filter((f) => f.dimension === 'adrDrift');
    const adrNodes = result.graph.nodes.filter((n) => n.type === 'adr');
    const runbookNodes = result.graph.nodes.filter((n) => n.type === 'runbook');

    return {
      issueKey: result.issueKey,
      serviceFilter: payload?.serviceTag || result.serviceTokens.join(', '),
      confluenceAvailable: result.confluenceAvailable,
      adrPenalty: result.breakdown.find((b) => b.key === 'adrDrift')?.penalty || 0,
      conflictsDetected: adrFindings.length,
      conflicts: adrFindings,
      relatedAdrs: adrNodes.map((n) => ({ title: n.title, severity: n.severity, ...n.meta })),
      relatedRunbooks: runbookNodes.map((n) => ({ title: n.title, ...n.meta }))
    };
  } catch (err) {
    return { error: err?.message || 'Failed to detect ADR conflicts.' };
  }
}

export async function checkIncidentOverlapAction(payload) {
  try {
    const issueKey = resolveActionIssueKey(payload);
    if (!issueKey) {
      return { error: 'Missing issueKey. Please provide a Jira issue key.' };
    }
    const result = await runIssueAnalysis(issueKey);
    const overlaps = result.findings.filter((f) =>
      ['incidentCollision', 'crossTeamBlastRadius', 'deploymentAndOwner'].includes(f.dimension)
    );
    return {
      issueKey: result.issueKey,
      shipConfidenceScore: result.score,
      verdict: result.verdict,
      collidingIncidents: result.metrics.collidingIncidents,
      unresolvedBlockers: result.metrics.unresolvedBlockers,
      parallelWorkItems: result.metrics.parallelWorkItems,
      deploymentSignalsMatched: result.metrics.deploymentSignalsMatched,
      overlaps
    };
  } catch (err) {
    return { error: err?.message || 'Failed to check incident overlap.' };
  }
}

export async function generateRollbackPlanAction(payload) {
  try {
    const issueKey = resolveActionIssueKey(payload);
    if (!issueKey) {
      return { error: 'Missing issueKey. Please provide a Jira issue key.' };
    }
    return await executeRollbackPlan(issueKey);
  } catch (err) {
    return { error: err?.message || 'Failed to generate rollback plan.' };
  }
}

export async function recordShipDecisionAction(payload) {
  try {
    const issueKey = resolveActionIssueKey(payload);
    if (!issueKey) {
      return { error: 'Missing issueKey. Please provide a Jira issue key.' };
    }
    return await executeRecordShipDecision({
      issueKey,
      decision: payload?.decision || 'HOLD',
      rationale: payload?.rationale || 'Recorded via BlastRadius Rovo / MCP action.',
      source: 'rovo-mcp-action'
    });
  } catch (err) {
    return { error: err?.message || 'Failed to record ship decision.' };
  }
}
