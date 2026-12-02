import {
  fetchJiraIssue,
  fetchProjectIssues,
  searchConfluenceContext,
  fetchCurrentUser,
  postJiraGateComment
} from './atlassianContext';
import { fetchTeamworkGraphContext } from './teamworkGraph';
import {
  getDeploymentSignals,
  getIssueDecisions,
  getProjectDecisions,
  getLocalAdrRecords,
  getAcknowledgedAdrs,
  recordDecisionEntry,
  getDemoMetadata
} from './storageService';
import {
  extractServiceTokens,
  evaluateBlastRadius,
  buildRollbackPlan
} from './confidenceEngine';

export async function runIssueAnalysis(issueKey, runtimeCtx = {}) {
  const cleanKey = String(issueKey || '').trim().toUpperCase();
  if (!cleanKey) {
    throw new Error('A valid Jira issueKey (e.g. PROJ-12) is required.');
  }

  const [targetIssue, currentUser] = await Promise.all([
    fetchJiraIssue(cleanKey),
    runtimeCtx.accountId ? Promise.resolve({ accountId: runtimeCtx.accountId }) : fetchCurrentUser()
  ]);
  const projectKey = targetIssue.projectKey;
  const tokens = extractServiceTokens(targetIssue);

  const [
    projectIssues,
    confluenceResult,
    teamworkGraph,
    deploymentSignals,
    localAdrRecords,
    acknowledgedAdrs,
    decisionHistory
  ] = await Promise.all([
    fetchProjectIssues(projectKey, 35),
    searchConfluenceContext(tokens),
    fetchTeamworkGraphContext({
      cloudId: runtimeCtx.cloudId || '',
      accountId: currentUser?.accountId || '',
      issueId: targetIssue.id,
      issueKey: cleanKey
    }),
    getDeploymentSignals(projectKey),
    getLocalAdrRecords(projectKey),
    getAcknowledgedAdrs(cleanKey),
    getIssueDecisions(cleanKey)
  ]);

  const analysis = evaluateBlastRadius({
    targetIssue,
    projectIssues,
    confluencePages: confluenceResult.pages || [],
    localAdrRecords,
    deploymentSignals,
    teamworkGraph,
    acknowledgedAdrs,
    decisionHistory
  });

  return {
    ...analysis,
    confluenceAvailable: Boolean(confluenceResult.confluenceAvailable)
  };
}

export async function runProjectWarRoom(projectKey, runtimeCtx = {}) {
  const cleanProj = String(projectKey || '').trim().toUpperCase();
  if (!cleanProj) {
    throw new Error('A valid Jira projectKey is required.');
  }

  const currentUser = runtimeCtx.accountId
    ? { accountId: runtimeCtx.accountId }
    : await fetchCurrentUser();

  const [
    projectIssues,
    teamworkGraph,
    deploymentSignals,
    localAdrRecords,
    projectDecisions,
    demoMeta
  ] = await Promise.all([
    fetchProjectIssues(cleanProj, 30),
    fetchTeamworkGraphContext({
      cloudId: runtimeCtx.cloudId || '',
      accountId: currentUser?.accountId || ''
    }),
    getDeploymentSignals(cleanProj),
    getLocalAdrRecords(cleanProj),
    getProjectDecisions(cleanProj),
    getDemoMetadata(cleanProj)
  ]);

  const activeIssues = projectIssues.filter((i) => i.statusCategory !== 'done');
  const allTokens = [...new Set(activeIssues.flatMap((i) => extractServiceTokens(i)))].slice(0, 8);
  const confluenceResult = await searchConfluenceContext(allTokens);

  // Evaluate every active issue in the project
  const evaluatedIssues = await Promise.all(
    activeIssues.slice(0, 18).map(async (issue) => {
      const [acks, decisions] = await Promise.all([
        getAcknowledgedAdrs(issue.key),
        getIssueDecisions(issue.key)
      ]);
      return evaluateBlastRadius({
        targetIssue: issue,
        projectIssues,
        confluencePages: confluenceResult.pages || [],
        localAdrRecords,
        deploymentSignals,
        teamworkGraph,
        acknowledgedAdrs: acks,
        decisionHistory: decisions
      });
    })
  );

  // Sort riskiest issues first
  evaluatedIssues.sort((a, b) => a.score - b.score);

  const avgScore =
    evaluatedIssues.length > 0
      ? Math.round(evaluatedIssues.reduce((sum, i) => sum + i.score, 0) / evaluatedIssues.length)
      : 100;

  const counts = {
    total: evaluatedIssues.length,
    ship: evaluatedIssues.filter((i) => i.verdict === 'SHIP').length,
    caution: evaluatedIssues.filter((i) => i.verdict === 'CAUTION').length,
    hold: evaluatedIssues.filter((i) => i.verdict === 'HOLD').length
  };

  return {
    projectKey: cleanProj,
    averageConfidence: avgScore,
    verdictCounts: counts,
    issues: evaluatedIssues,
    deploymentSignals,
    localAdrCount: localAdrRecords.length,
    confluenceAvailable: Boolean(confluenceResult.confluenceAvailable),
    confluencePagesCount: (confluenceResult.pages || []).length,
    teamworkGraph: {
      connected: Boolean(teamworkGraph.connected),
      source: teamworkGraph.source,
      queryLatencyMs: teamworkGraph.queryLatencyMs,
      assignedWorkCount: teamworkGraph.assignedWorkCount,
      collaborators: teamworkGraph.collaborators || []
    },
    recentDecisions: projectDecisions.slice(0, 10),
    demoLoaded: Boolean(demoMeta && demoMeta.targetIssueKey),
    demoMeta: demoMeta || null,
    evaluatedAt: new Date().toISOString()
  };
}

export async function executeRollbackPlan(issueKey) {
  const analysis = await runIssueAnalysis(issueKey);
  return buildRollbackPlan(analysis);
}

export async function executeRecordShipDecision({ issueKey, decision, rationale, source = 'blastradius-ui' }) {
  const normalizedDecision = String(decision || 'HOLD').trim().toUpperCase();
  const validDecisions = ['APPROVED', 'HOLD', 'OVERRIDE'];
  const finalDecision = validDecisions.includes(normalizedDecision) ? normalizedDecision : 'HOLD';

  const [analysis, currentUser] = await Promise.all([
    runIssueAnalysis(issueKey),
    fetchCurrentUser()
  ]);

  const record = await recordDecisionEntry(analysis.projectKey, analysis.issueKey, {
    decision: finalDecision,
    rationale: rationale || `${finalDecision} recorded at ${analysis.score}/100 (${analysis.verdict}).`,
    scoreAtDecision: analysis.score,
    verdictAtDecision: analysis.verdict,
    actor: currentUser.displayName,
    source
  });

  const commented = await postJiraGateComment(analysis.issueKey, {
    decision: finalDecision,
    score: analysis.score,
    verdict: analysis.verdict,
    rationale: record.rationale,
    topRisks: analysis.findings.slice(0, 4),
    actor: currentUser.displayName
  }).catch(() => false);

  return {
    record,
    commentedOnJira: commented,
    currentScore: analysis.score,
    currentVerdict: analysis.verdict
  };
}
