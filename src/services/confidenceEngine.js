/**
 * Pure, deterministic 5-factor Ship Confidence Engine & Blast-Radius Graph Builder.
 * Zero external runtime dependencies — 100% unit-testable and auditable.
 */

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'this', 'that', 'will', 'have',
  'been', 'your', 'about', 'after', 'before', 'when', 'where', 'what', 'which',
  'migrate', 'update', 'refactor', 'implement', 'create', 'build', 'issue', 'task',
  'story', 'demo', 'blastradius', 'release', 'ticket', 'feature', 'service', 'system'
]);

export function extractServiceTokens(issue) {
  const tokens = new Set();

  for (const comp of issue.components || []) {
    const cleaned = String(comp).toLowerCase().trim();
    if (cleaned.length >= 2) tokens.add(cleaned);
  }

  for (const label of issue.labels || []) {
    const cleaned = String(label).toLowerCase().trim();
    if (cleaned.length >= 2 && cleaned !== 'blastradius-demo') tokens.add(cleaned);
  }

  // Pull hyphenated service identifiers & domain terms from summary
  const text = `${issue.summary || ''} ${issue.description || ''}`
    .replace(/\[blastradius-demo\]/gi, ' ')
    .replace(/blastradius-demo/gi, ' ')
    .toLowerCase();
  const hyphenated = text.match(/[a-z0-9]+-[a-z0-9-]+/g) || [];
  for (const h of hyphenated) {
    if (!h.includes('blastradius') && !h.includes('demo') && h.length >= 4) tokens.add(h);
  }

  const words = text.replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/);
  for (const w of words) {
    if (w.length >= 5 && !STOP_WORDS.has(w)) {
      tokens.add(w);
    }
    if (tokens.size >= 10) break;
  }

  return [...tokens];
}

function sharesServiceContext(tokens, textOrList) {
  if (!tokens.length) return [];
  const haystack = Array.isArray(textOrList)
    ? textOrList.join(' ').toLowerCase()
    : String(textOrList || '').toLowerCase();

  return tokens.filter((t) => haystack.includes(t));
}

function isIncidentOrHighBug(issue) {
  const type = (issue.issueType || '').toLowerCase();
  const priority = (issue.priority || '').toLowerCase();
  const summary = (issue.summary || '').toLowerCase();
  const labels = (issue.labels || []).map((l) => l.toLowerCase());

  const isIncidentType =
    type.includes('incident') ||
    type.includes('problem') ||
    type.includes('outage') ||
    labels.some((l) => l.includes('incident') || l.includes('p1') || l.includes('sev1') || l.includes('outage')) ||
    /\b(p0|p1|sev0|sev1|outage|incident)\b/.test(summary);

  const isHighBug =
    type.includes('bug') &&
    (priority.includes('highest') || priority.includes('high') || priority.includes('critical') || priority.includes('blocker'));

  return isIncidentType || isHighBug;
}

function classifyAdrOrRunbook(page) {
  const title = (page.title || '').toLowerCase();
  const excerpt = (page.excerpt || '').toLowerCase();
  const labels = (page.labels || []).map((l) => l.toLowerCase());
  const combined = `${title} ${excerpt} ${labels.join(' ')}`;

  const isRunbook =
    title.includes('runbook') ||
    title.includes('rollback') ||
    title.includes('playbook') ||
    labels.some((l) => l.includes('runbook') || l.includes('rollback'));

  const isAdr =
    title.includes('adr') ||
    title.includes('rfc') ||
    title.includes('architecture decision') ||
    title.includes('decision record') ||
    labels.some((l) => l.includes('adr') || l.includes('rfc') || l.includes('architecture'));

  const isDeprecatedOrSuperseded =
    combined.includes('superseded') ||
    combined.includes('deprecated') ||
    combined.includes('do not use') ||
    combined.includes('breaking change') ||
    combined.includes('rejected');

  return { isRunbook, isAdr, isDeprecatedOrSuperseded };
}

export function evaluateBlastRadius({
  targetIssue,
  projectIssues = [],
  confluencePages = [],
  localAdrRecords = [],
  deploymentSignals = [],
  teamworkGraph = {},
  acknowledgedAdrs = [],
  decisionHistory = []
}) {
  const tokens = extractServiceTokens(targetIssue);
  const findings = [];
  const graphNodes = [];
  const graphEdges = [];
  const addedNodeIds = new Set();

  function addNode(node) {
    if (addedNodeIds.has(node.id)) return;
    addedNodeIds.add(node.id);
    graphNodes.push(node);
  }

  function addEdge(from, to, label, severity = 'info') {
    graphEdges.push({ id: `${from}->${to}:${label}`, from, to, label, severity });
  }

  // Center node: target Jira issue
  const centerId = `jira:${targetIssue.key}`;
  addNode({
    id: centerId,
    label: targetIssue.key,
    title: targetIssue.summary,
    type: 'target',
    ring: 0,
    severity: 'info',
    meta: {
      status: targetIssue.status,
      priority: targetIssue.priority,
      issueType: targetIssue.issueType,
      assignee: targetIssue.assignee?.displayName || 'Unassigned',
      serviceTokens: tokens
    }
  });

  // =========================================================================
  // 1. ACTIVE INCIDENT & HIGH-SEVERITY BUG COLLISION (Max -30 pts)
  // =========================================================================
  let incidentPenalty = 0;
  const collidingIncidents = [];

  for (const other of projectIssues) {
    if (other.key === targetIssue.key) continue;
    if (other.statusCategory === 'done') continue;
    if (!isIncidentOrHighBug(other)) continue;

    const matchedTokens = sharesServiceContext(tokens, [
      other.summary,
      other.description,
      ...(other.components || []),
      ...(other.labels || [])
    ]);

    const directlyLinked = (targetIssue.links || []).some((l) => l.issueKey === other.key);
    if (matchedTokens.length > 0 || directlyLinked) {
      collidingIncidents.push({ issue: other, matchedTokens, directlyLinked });
    }
  }

  for (const item of collidingIncidents.slice(0, 4)) {
    const pts = item.directlyLinked || /p0|p1|sev1|highest|critical/i.test(`${item.issue.priority} ${item.issue.summary}`) ? 20 : 12;
    incidentPenalty = Math.min(30, incidentPenalty + pts);

    const nodeId = `incident:${item.issue.key}`;
    addNode({
      id: nodeId,
      label: item.issue.key,
      title: item.issue.summary,
      type: 'incident',
      ring: 1,
      severity: 'critical',
      meta: {
        priority: item.issue.priority,
        status: item.issue.status,
        matchedTokens: item.matchedTokens,
        url: `/browse/${item.issue.key}`
      }
    });
    addEdge(centerId, nodeId, item.matchedTokens[0] ? `collides on ${item.matchedTokens[0]}` : 'active incident', 'critical');

    findings.push({
      id: `inc-${item.issue.key}`,
      dimension: 'incidentCollision',
      severity: 'critical',
      penalty: -pts,
      title: `Active incident/bug collision: ${item.issue.key}`,
      detail: `"${item.issue.summary}" (${item.issue.priority}, ${item.issue.status}) touches overlapping service context (${item.matchedTokens.join(', ') || 'direct link'}).`,
      refKey: item.issue.key,
      refUrl: `/browse/${item.issue.key}`
    });
  }

  // =========================================================================
  // 2. ARCHITECTURE DECISION (ADR) & SPEC DRIFT (Max -25 pts)
  // =========================================================================
  let adrPenalty = 0;
  const allDocs = [...confluencePages, ...localAdrRecords];
  const detectedAdrs = [];
  const detectedRunbooks = [];

  const targetCreatedTime = targetIssue.created ? new Date(targetIssue.created).getTime() : 0;

  for (const doc of allDocs) {
    const matchedTokens = sharesServiceContext(tokens, [doc.title, doc.excerpt, ...(doc.labels || [])]);
    const classification = classifyAdrOrRunbook(doc);

    if (classification.isRunbook && (matchedTokens.length > 0 || allDocs.length <= 5)) {
      detectedRunbooks.push({ doc, matchedTokens });
      const nodeId = `runbook:${doc.id}`;
      addNode({
        id: nodeId,
        label: 'Runbook',
        title: doc.title,
        type: 'runbook',
        ring: 1,
        severity: 'healthy',
        meta: {
          url: doc.url || '',
          lastModified: doc.lastModified,
          source: doc.source || 'confluence'
        }
      });
      addEdge(centerId, nodeId, 'covered by runbook', 'healthy');
    }

    if (classification.isAdr && (matchedTokens.length > 0 || classification.isDeprecatedOrSuperseded)) {
      const acknowledged = acknowledgedAdrs.includes(String(doc.id));
      const docUpdatedTime = doc.lastModified ? new Date(doc.lastModified).getTime() : 0;
      const updatedAfterTicket = targetCreatedTime > 0 && docUpdatedTime > targetCreatedTime;

      const isDrift = classification.isDeprecatedOrSuperseded || updatedAfterTicket;
      detectedAdrs.push({
        doc,
        matchedTokens,
        acknowledged,
        isDeprecatedOrSuperseded: classification.isDeprecatedOrSuperseded,
        updatedAfterTicket,
        isDrift
      });

      const nodeId = `adr:${doc.id}`;
      const sev = !isDrift || acknowledged ? 'healthy' : classification.isDeprecatedOrSuperseded ? 'critical' : 'warning';
      addNode({
        id: nodeId,
        label: doc.title.match(/ADR[- ]?\d+/i)?.[0] || 'ADR',
        title: doc.title,
        type: 'adr',
        ring: 1,
        severity: sev,
        meta: {
          docId: doc.id,
          url: doc.url || '',
          excerpt: doc.excerpt || '',
          lastModified: doc.lastModified,
          superseded: classification.isDeprecatedOrSuperseded,
          acknowledged,
          source: doc.source || 'confluence'
        }
      });
      addEdge(
        centerId,
        nodeId,
        acknowledged ? 'ADR acknowledged' : classification.isDeprecatedOrSuperseded ? 'superseded ADR conflict' : 'ADR updated',
        sev
      );

      if (isDrift && !acknowledged) {
        const pts = classification.isDeprecatedOrSuperseded ? 20 : 10;
        adrPenalty = Math.min(25, adrPenalty + pts);
        findings.push({
          id: `adr-${doc.id}`,
          dimension: 'adrDrift',
          severity: classification.isDeprecatedOrSuperseded ? 'critical' : 'warning',
          penalty: -pts,
          title: classification.isDeprecatedOrSuperseded
            ? `Superseded/Deprecated ADR conflict: ${doc.title}`
            : `Unacknowledged ADR update: ${doc.title}`,
          detail: classification.isDeprecatedOrSuperseded
            ? `This Architecture Decision Record is marked Superseded/Deprecated and overlaps with ${matchedTokens.join(', ') || 'this service'}. Verify your implementation aligns with the replacement decision.`
            : `Updated after ${targetIssue.key} was created. Review and acknowledge before shipping.`,
          refKey: doc.id,
          refUrl: doc.url || '',
          acknowledgeableAdrId: String(doc.id)
        });
      }
    }
  }

  // =========================================================================
  // 3. CROSS-TEAM BLAST RADIUS & UNRESOLVED BLOCKERS (Max -20 pts)
  // =========================================================================
  let blastPenalty = 0;
  const unresolvedBlockers = [];
  const parallelWork = [];

  for (const link of targetIssue.links || []) {
    const isBlockedBy = /blocked by|depends on|requires/i.test(link.relationLabel) || (/block/i.test(link.typeName) && link.direction === 'inward');
    if (isBlockedBy && link.statusCategory !== 'done') {
      unresolvedBlockers.push(link);
      const pts = 12;
      blastPenalty = Math.min(20, blastPenalty + pts);
      const nodeId = `blocker:${link.issueKey}`;
      addNode({
        id: nodeId,
        label: link.issueKey,
        title: link.summary,
        type: 'blocker',
        ring: 1,
        severity: 'critical',
        meta: { status: link.status, relation: link.relationLabel, url: `/browse/${link.issueKey}` }
      });
      addEdge(nodeId, centerId, link.relationLabel || 'blocks', 'critical');

      findings.push({
        id: `blk-${link.issueKey}`,
        dimension: 'crossTeamBlastRadius',
        severity: 'critical',
        penalty: -pts,
        title: `Unresolved blocking dependency: ${link.issueKey}`,
        detail: `${link.issueKey} ("${link.summary}") is still "${link.status}" and blocks ${targetIssue.key}.`,
        refKey: link.issueKey,
        refUrl: `/browse/${link.issueKey}`
      });
    }
  }

  for (const other of projectIssues) {
    if (other.key === targetIssue.key) continue;
    if (other.statusCategory === 'done') continue;
    if (collidingIncidents.some((c) => c.issue.key === other.key)) continue;
    if (unresolvedBlockers.some((b) => b.issueKey === other.key)) continue;

    const matchedTokens = sharesServiceContext(tokens, [
      other.summary,
      ...(other.components || []),
      ...(other.labels || [])
    ]);

    if (matchedTokens.length > 0) {
      parallelWork.push({ issue: other, matchedTokens });
      const nodeId = `parallel:${other.key}`;
      addNode({
        id: nodeId,
        label: other.key,
        title: other.summary,
        type: 'parallel',
        ring: 2,
        severity: 'warning',
        meta: {
          status: other.status,
          assignee: other.assignee?.displayName || 'Unassigned',
          matchedTokens,
          url: `/browse/${other.key}`
        }
      });
      addEdge(centerId, nodeId, `parallel on ${matchedTokens[0]}`, 'warning');
    }
  }

  if (parallelWork.length > 0) {
    const pts = Math.min(8, parallelWork.length * 4);
    blastPenalty = Math.min(20, blastPenalty + pts);
    findings.push({
      id: `par-${targetIssue.key}`,
      dimension: 'crossTeamBlastRadius',
      severity: 'warning',
      penalty: -pts,
      title: `${parallelWork.length} parallel work item(s) touching the same service`,
      detail: `Active tickets (${parallelWork.slice(0, 3).map((p) => p.issue.key).join(', ')}) are concurrently modifying overlapping components. Coordinate merge & deploy sequencing.`,
      refKey: parallelWork[0].issue.key,
      refUrl: `/browse/${parallelWork[0].issue.key}`
    });
  }

  // Add Teamwork Graph nodes into outer context ring (ring 2)
  const twgItems = teamworkGraph.assignedWorkItems || [];
  for (const twgItem of twgItems.slice(0, 4)) {
    const nodeId = `twg:${twgItem.key || twgItem.id}`;
    addNode({
      id: nodeId,
      label: twgItem.key || 'TWG Work',
      title: twgItem.summary,
      type: 'twg-node',
      ring: 2,
      severity: 'info',
      meta: { status: twgItem.status, source: 'Teamwork Graph' }
    });
    addEdge(centerId, nodeId, 'Teamwork Graph context', 'info');
  }

  // =========================================================================
  // 4. RUNBOOK & ROLLBACK READINESS (Max -15 pts)
  // =========================================================================
  let runbookPenalty = 0;
  const hasRollbackMention = /rollback|revert|feature.?flag|canary|runbook/i.test(targetIssue.description || '');
  const isHighRiskChange =
    /highest|high|critical/i.test(targetIssue.priority || '') ||
    collidingIncidents.length > 0 ||
    unresolvedBlockers.length > 0 ||
    /migrat|schema|payment|auth|gateway|release|prod/i.test(targetIssue.summary || '');

  if (detectedRunbooks.length === 0 && !hasRollbackMention) {
    runbookPenalty = isHighRiskChange ? 15 : 8;
    findings.push({
      id: `rb-missing-${targetIssue.key}`,
      dimension: 'runbookReadiness',
      severity: isHighRiskChange ? 'warning' : 'info',
      penalty: -runbookPenalty,
      title: 'Missing linked Confluence runbook or rollback plan',
      detail: `No matching rollback runbook was found in Confluence or the issue description for ${targetIssue.key}. Use "Generate Rollback Plan" or ask BlastRadius Release Officer to draft one.`
    });
  }

  // =========================================================================
  // 5. EXTERNAL DEPLOYMENT SIGNALS & OWNER RISK (Max -10 pts)
  // =========================================================================
  let deployOwnerPenalty = 0;
  const matchingSignals = deploymentSignals.filter((sig) => {
    const matched = sharesServiceContext(tokens, [sig.service, sig.title, sig.details]);
    return matched.length > 0 || sig.service === 'all';
  });

  for (const sig of matchingSignals.slice(0, 3)) {
    const isFail = sig.status === 'failed';
    const isDeg = sig.status === 'degraded';
    const sev = isFail ? 'critical' : isDeg ? 'warning' : 'healthy';
    const nodeId = `deploy:${sig.id}`;
    addNode({
      id: nodeId,
      label: `${sig.environment}:${sig.status}`,
      title: sig.title,
      type: 'deploy-signal',
      ring: 1,
      severity: sev,
      meta: {
        service: sig.service,
        environment: sig.environment,
        status: sig.status,
        signalType: sig.type,
        details: sig.details,
        updatedAt: sig.updatedAt
      }
    });
    addEdge(centerId, nodeId, `${sig.type} (${sig.status})`, sev);

    if (isFail || isDeg) {
      const pts = isFail ? 8 : 4;
      deployOwnerPenalty = Math.min(10, deployOwnerPenalty + pts);
      findings.push({
        id: `sig-${sig.id}`,
        dimension: 'deploymentAndOwner',
        severity: isFail ? 'critical' : 'warning',
        penalty: -pts,
        title: `External ${sig.type} signal ${sig.status.toUpperCase()}: ${sig.title}`,
        detail: sig.details || `Recent ${sig.environment} signal for ${sig.service} reported status "${sig.status}".`
      });
    }
  }

  if (!targetIssue.assignee) {
    const pts = Math.min(10 - deployOwnerPenalty, 4);
    if (pts > 0) {
      deployOwnerPenalty += pts;
      findings.push({
        id: `owner-none-${targetIssue.key}`,
        dimension: 'deploymentAndOwner',
        severity: 'warning',
        penalty: -pts,
        title: 'No release owner assigned',
        detail: `${targetIssue.key} currently has no Jira assignee accountable for post-deploy monitoring and rollback.`
      });
    }
  } else {
    const ownerId = `owner:${targetIssue.assignee.accountId || targetIssue.assignee.displayName}`;
    const ownerActiveCount = projectIssues.filter(
      (i) => i.assignee?.accountId && i.assignee.accountId === targetIssue.assignee.accountId && i.statusCategory !== 'done'
    ).length;
    const overloaded = ownerActiveCount >= 5 || (teamworkGraph.assignedWorkCount || 0) >= 8;

    addNode({
      id: ownerId,
      label: targetIssue.assignee.displayName.split(' ')[0],
      title: `Owner: ${targetIssue.assignee.displayName}`,
      type: 'owner',
      ring: 2,
      severity: overloaded ? 'warning' : 'healthy',
      meta: {
        displayName: targetIssue.assignee.displayName,
        activeProjectIssues: ownerActiveCount,
        twgAssignedWork: teamworkGraph.assignedWorkCount || 0
      }
    });
    addEdge(centerId, ownerId, overloaded ? `overloaded (${ownerActiveCount} active)` : 'release owner', overloaded ? 'warning' : 'healthy');

    if (overloaded && deployOwnerPenalty < 10) {
      const pts = Math.min(10 - deployOwnerPenalty, 3);
      deployOwnerPenalty += pts;
      findings.push({
        id: `owner-load-${targetIssue.key}`,
        dimension: 'deploymentAndOwner',
        severity: 'info',
        penalty: -pts,
        title: `Owner bandwidth risk: ${targetIssue.assignee.displayName}`,
        detail: `Release owner currently holds ${Math.max(ownerActiveCount, teamworkGraph.assignedWorkCount || 0)} active work items across Jira/Teamwork Graph.`
      });
    }
  }

  // =========================================================================
  // TOTAL SCORE & VERDICT
  // =========================================================================
  const totalPenalty = incidentPenalty + adrPenalty + blastPenalty + runbookPenalty + deployOwnerPenalty;
  const score = Math.max(0, Math.min(100, 100 - totalPenalty));
  const verdict = score >= 80 ? 'SHIP' : score >= 50 ? 'CAUTION' : 'HOLD';

  // Sort findings by severity & penalty impact
  const sevWeight = { critical: 3, warning: 2, info: 1 };
  findings.sort((a, b) => (sevWeight[b.severity] || 0) - (sevWeight[a.severity] || 0) || a.penalty - b.penalty);

  const breakdown = [
    { key: 'incidentCollision', label: 'Incident & Bug Collision', penalty: incidentPenalty, maxPenalty: 30 },
    { key: 'adrDrift', label: 'ADR & Decision Drift', penalty: adrPenalty, maxPenalty: 25 },
    { key: 'crossTeamBlastRadius', label: 'Cross-Team Blast Radius', penalty: blastPenalty, maxPenalty: 20 },
    { key: 'runbookReadiness', label: 'Runbook & Rollback Readiness', penalty: runbookPenalty, maxPenalty: 15 },
    { key: 'deploymentAndOwner', label: 'Deploy Health & Owner Risk', penalty: deployOwnerPenalty, maxPenalty: 10 }
  ];

  return {
    issueKey: targetIssue.key,
    projectKey: targetIssue.projectKey,
    summary: targetIssue.summary,
    status: targetIssue.status,
    priority: targetIssue.priority,
    assignee: targetIssue.assignee?.displayName || 'Unassigned',
    serviceTokens: tokens,
    score,
    verdict,
    totalPenalty,
    breakdown,
    findings,
    metrics: {
      collidingIncidents: collidingIncidents.length,
      adrConflicts: detectedAdrs.filter((a) => a.isDrift && !a.acknowledged).length,
      unresolvedBlockers: unresolvedBlockers.length,
      parallelWorkItems: parallelWork.length,
      runbooksFound: detectedRunbooks.length,
      deploymentSignalsMatched: matchingSignals.length,
      twgConnected: Boolean(teamworkGraph.connected),
      twgSignalsCount: (teamworkGraph.assignedWorkItems?.length || 0) + (teamworkGraph.collaborators?.length || 0)
    },
    graph: {
      nodes: graphNodes,
      edges: graphEdges
    },
    teamworkGraph: {
      connected: Boolean(teamworkGraph.connected),
      source: teamworkGraph.source || 'jira-confluence-graph-fallback',
      queryLatencyMs: teamworkGraph.queryLatencyMs || 0,
      collaborators: teamworkGraph.collaborators || []
    },
    latestDecision: decisionHistory[0] || null,
    decisionHistory: decisionHistory.slice(0, 5),
    evaluatedAt: new Date().toISOString()
  };
}

export function buildRollbackPlan(analysis) {
  const steps = [];
  const criticalIncidents = analysis.findings.filter((f) => f.dimension === 'incidentCollision');
  const adrDrifts = analysis.findings.filter((f) => f.dimension === 'adrDrift');
  const blockers = analysis.findings.filter((f) => f.dimension === 'crossTeamBlastRadius' && f.severity === 'critical');
  const deployFails = analysis.findings.filter((f) => f.dimension === 'deploymentAndOwner' && f.severity === 'critical');

  const preFlight = [];
  if (criticalIncidents.length > 0) {
    preFlight.push(`Confirm active incident(s) ${criticalIncidents.map((i) => i.refKey).join(', ')} are mitigated or isolated before rollout.`);
  }
  if (adrDrifts.length > 0) {
    preFlight.push(`Verify implementation against updated/superseded ADR(s): ${adrDrifts.map((a) => a.title).join('; ')}.`);
  }
  if (blockers.length > 0) {
    preFlight.push(`Resolve or explicitly decouple blocking Jira ticket(s): ${blockers.map((b) => b.refKey).join(', ')}.`);
  }
  if (deployFails.length > 0) {
    preFlight.push(`Re-run failing staging pipeline and confirm green health check on ${analysis.serviceTokens.slice(0, 2).join(', ') || 'target service'}.`);
  }
  if (preFlight.length === 0) {
    preFlight.push(`Verify staging smoke tests and observability dashboards for ${analysis.serviceTokens.slice(0, 2).join(', ') || analysis.issueKey}.`);
  }

  const serviceName = analysis.serviceTokens[0] || analysis.issueKey.toLowerCase();
  steps.push(
    {
      phase: '1. Canary & Kill-Switch Preparation',
      action: `Gate ${analysis.issueKey} behind a progressive canary (5% → 25% → 100%) and verify the feature-flag kill switch for "${serviceName}" reverts traffic in <30 seconds.`
    },
    {
      phase: '2. Telemetry & Error-Budget Watch (15 min)',
      action: `Monitor p95 latency, 5xx error rate, and webhook/queue depth on "${serviceName}" for 15 minutes post-deploy. Trigger automatic rollback if error rate increases >0.5%.`
    },
    {
      phase: '3. Immediate Rollback Trigger',
      action: `Disable feature flag / revert deployment artifact to last known-good build for "${serviceName}", verify schema backward-compatibility, and confirm synthetic health checks pass.`
    },
    {
      phase: '4. Stakeholder & Post-Action Comms',
      action: `Notify Release Owner (${analysis.assignee}) and linked cross-team squad owners in Jira & Confluence, then log the outcome via BlastRadius "Record Ship Decision".`
    }
  );

  const markdown = [
    `## BlastRadius Pre-Flight & Rollback Plan — ${analysis.issueKey}`,
    `**Ship Confidence:** ${analysis.score}/100 (${analysis.verdict}) | **Owner:** ${analysis.assignee}`,
    '',
    '### Pre-Flight Gates',
    ...preFlight.map((p) => `- [ ] ${p}`),
    '',
    '### Rollback & Recovery Steps',
    ...steps.map((s) => `- **${s.phase}:** ${s.action}`)
  ].join('\n');

  return {
    issueKey: analysis.issueKey,
    score: analysis.score,
    verdict: analysis.verdict,
    preFlight,
    steps,
    markdown
  };
}
