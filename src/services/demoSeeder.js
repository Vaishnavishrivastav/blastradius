import api, { route } from '@forge/api';
import {
  fetchFirstConfluenceSpace,
  createConfluencePage,
  fetchCurrentUser
} from './atlassianContext';
import {
  upsertDeploymentSignal,
  clearDeploymentSignals,
  saveLocalAdrRecords,
  getDemoMetadata,
  saveDemoMetadata
} from './storageService';

async function getAvailableIssueTypes(projectKey) {
  try {
    const res = await api
      .asUser()
      .requestJira(route`/rest/api/3/project/${projectKey}`, {
        headers: { Accept: 'application/json' }
      });
    if (!res.ok) return { task: 'Task', bug: 'Task' };
    const project = await res.json();
    const types = (project.issueTypes || []).filter((t) => !t.subtask);
    const taskType =
      types.find((t) => /story/i.test(t.name)) ||
      types.find((t) => /task/i.test(t.name)) ||
      types[0];
    const bugType =
      types.find((t) => /bug|incident/i.test(t.name)) ||
      taskType;
    return {
      taskId: taskType?.id || null,
      taskName: taskType?.name || 'Task',
      bugId: bugType?.id || null,
      bugName: bugType?.name || 'Task'
    };
  } catch {
    return { taskId: null, taskName: 'Task', bugId: null, bugName: 'Task' };
  }
}

async function createJiraIssue({ projectKey, issueTypeId, issueTypeName, summary, descriptionText, labels, assigneeId }) {
  const fields = {
    project: { key: projectKey },
    issuetype: issueTypeId ? { id: issueTypeId } : { name: issueTypeName || 'Task' },
    summary,
    labels: labels || ['blastradius-demo'],
    description: {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: descriptionText }]
        }
      ]
    }
  };

  if (assigneeId) {
    fields.assignee = { id: assigneeId };
  }

  const res = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ fields })
  });

  if (!res.ok) {
    // Retry without assignee if project screen restricts assignee field
    delete fields.assignee;
    const retryRes = await api.asUser().requestJira(route`/rest/api/3/issue`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ fields })
    });
    if (!retryRes.ok) {
      const txt = await retryRes.text().catch(() => '');
      throw new Error(`Could not create demo issue: ${retryRes.status} ${txt.slice(0, 180)}`);
    }
    return retryRes.json();
  }

  return res.json();
}

async function linkBlockingIssue(blockerKey, blockedKey) {
  try {
    await api.asUser().requestJira(route`/rest/api/3/issueLink`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        type: { name: 'Blocks' },
        inwardIssue: { key: blockerKey },
        outwardIssue: { key: blockedKey }
      })
    });
  } catch {
    // Non-fatal if 'Blocks' link type is renamed on custom sites
  }
}

export async function seedDemoWorkspace(projectKey) {
  const cleanProj = String(projectKey || '').trim().toUpperCase();
  if (!cleanProj) throw new Error('Project key is required to seed the demo scenario.');

  const existing = await getDemoMetadata(cleanProj);
  if (existing && existing.targetIssueKey) {
    return { alreadySeeded: true, ...existing };
  }

  const [issueTypes, currentUser, firstSpace] = await Promise.all([
    getAvailableIssueTypes(cleanProj),
    fetchCurrentUser(),
    fetchFirstConfluenceSpace()
  ]);

  // 1. Target Release Ticket (will evaluate to HOLD until team mitigates!)
  const target = await createJiraIssue({
    projectKey: cleanProj,
    issueTypeId: issueTypes.taskId,
    issueTypeName: issueTypes.taskName,
    summary: '[BlastRadius-Demo] Migrate Checkout API to Payment Gateway v3',
    descriptionText:
      'Cut over checkout-api production traffic to Payment Gateway v3 webhook processing and synchronous settlement flow. Target release window: Friday 16:00 UTC.',
    labels: ['checkout-api', 'payments', 'release-v3', 'blastradius-demo'],
    assigneeId: currentUser.accountId
  });

  // 2. Active P1 Incident colliding on checkout-api
  const incident = await createJiraIssue({
    projectKey: cleanProj,
    issueTypeId: issueTypes.bugId,
    issueTypeName: issueTypes.bugName,
    summary: '[BlastRadius-Demo] P1 Incident: Payment webhook timeouts causing duplicate charges on checkout-api',
    descriptionText:
      'Active production incident affecting checkout-api payment retry queue. Elevated 504 timeouts observed under peak load.',
    labels: ['checkout-api', 'payments', 'incident', 'p1', 'blastradius-demo'],
    assigneeId: currentUser.accountId
  });

  // 3. Hard Blocking Dependency
  const blocker = await createJiraIssue({
    projectKey: cleanProj,
    issueTypeId: issueTypes.taskId,
    issueTypeName: issueTypes.taskName,
    summary: '[BlastRadius-Demo] Update Ledger Idempotency Keys for checkout-api Gateway v3',
    descriptionText:
      'Platform Ledger squad must finalize schema migration for idempotency keys before checkout-api Payment Gateway v3 can safely go live.',
    labels: ['checkout-api', 'ledger', 'blastradius-demo']
  });

  // 4. Parallel Squad Ticket modifying same component
  const parallel = await createJiraIssue({
    projectKey: cleanProj,
    issueTypeId: issueTypes.taskId,
    issueTypeName: issueTypes.taskName,
    summary: '[BlastRadius-Demo] Refactor Tax Calculation Middleware in checkout-api',
    descriptionText:
      'Billing squad is concurrently refactoring request middleware inside checkout-api in this sprint.',
    labels: ['checkout-api', 'billing', 'blastradius-demo']
  });

  // Link blocker -> target
  await linkBlockingIssue(blocker.key, target.key);

  // 5. Seed External CI/CD & Feature-Flag Signals in Forge KVS
  await upsertDeploymentSignal(cleanProj, {
    id: 'demo-sig-staging-fail',
    service: 'checkout-api',
    environment: 'staging',
    status: 'failed',
    type: 'deployment',
    title: 'checkout-api staging build #482 failed integration smoke tests',
    details: 'Webhook signature verification timed out against Payment Gateway v3 sandbox (3/5 retries failed).'
  });

  await upsertDeploymentSignal(cleanProj, {
    id: 'demo-sig-canary-flag',
    service: 'payments',
    environment: 'production',
    status: 'degraded',
    type: 'feature-flag',
    title: 'Feature flag payments-v3-canary showing +1.8% latency regression',
    details: 'Canary cohort (5% traffic) exhibits p95 latency increase from 210ms to 540ms.'
  });

  // 6. Seed Superseded ADR in Confluence (if space available) + Local Fallback ADR
  let confluenceAdrPage = null;
  if (firstSpace?.key) {
    confluenceAdrPage = await createConfluencePage(
      firstSpace.key,
      `[BlastRadius-Demo] ADR-014: Sync Payment Callbacks on checkout-api [SUPERSEDED]`,
      `<p><strong>Status: SUPERSEDED / DEPRECATED</strong></p>
       <p>Synchronous settlement callbacks in <code>checkout-api</code> are deprecated due to cascading timeout risk during Payment Gateway v3 failover. All new releases MUST use asynchronous idempotent webhook consumers per ADR-019.</p>`
    );
  }

  // Always store clean local ADR fallback if Confluence page wasn't created
  if (!confluenceAdrPage) {
    await saveLocalAdrRecords(cleanProj, [
      {
        id: 'demo-adr-014',
        title: '[BlastRadius-Demo] ADR-014: Sync Payment Callbacks on checkout-api [SUPERSEDED]',
        excerpt:
          'Status: SUPERSEDED / DEPRECATED. Synchronous payment callbacks on checkout-api are deprecated; releases must use async idempotent webhook queues per ADR-019.',
        labels: ['adr', 'checkout-api', 'payments', 'superseded'],
        lastModified: new Date().toISOString(),
        source: 'blastradius-adr-registry'
      }
    ]);
  }

  const meta = {
    seededAt: new Date().toISOString(),
    projectKey: cleanProj,
    targetIssueKey: target.key,
    incidentIssueKey: incident.key,
    blockerIssueKey: blocker.key,
    parallelIssueKey: parallel.key,
    issueKeys: [target.key, incident.key, blocker.key, parallel.key],
    confluenceAdrPageId: confluenceAdrPage?.id || null,
    confluenceAdrTitle: confluenceAdrPage?.title || 'ADR-014 (Local ADR Registry)'
  };

  await saveDemoMetadata(cleanProj, meta);
  return { alreadySeeded: false, ...meta };
}

export async function resetDemoWorkspace(projectKey) {
  const cleanProj = String(projectKey || '').trim().toUpperCase();
  const meta = await getDemoMetadata(cleanProj);

  if (meta?.issueKeys?.length) {
    for (const key of meta.issueKeys) {
      await api
        .asUser()
        .requestJira(route`/rest/api/3/issue/${key}`, { method: 'DELETE' })
        .catch(() => null);
    }
  }

  if (meta?.confluenceAdrPageId) {
    await api
      .asUser()
      .requestConfluence(route`/wiki/rest/api/content/${meta.confluenceAdrPageId}`, { method: 'DELETE' })
      .catch(() => null);
  }

  await clearDeploymentSignals(cleanProj);
  await saveLocalAdrRecords(cleanProj, []);
  await saveDemoMetadata(cleanProj, null);

  return { reset: true, deletedIssues: meta?.issueKeys || [] };
}
