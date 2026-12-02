import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractServiceTokens,
  evaluateBlastRadius,
  buildRollbackPlan
} from '../src/services/confidenceEngine.js';

const baseTarget = {
  key: 'PAY-101',
  projectKey: 'PAY',
  summary: 'Migrate Checkout API to Payment Gateway v3',
  description: 'Cut over checkout-api to new settlement webhook.',
  status: 'In Progress',
  statusCategory: 'indeterminate',
  priority: 'High',
  issueType: 'Story',
  labels: ['checkout-api', 'payments'],
  components: ['checkout-api'],
  assignee: { accountId: 'u1', displayName: 'Aarav Patel' },
  created: '2026-11-20T10:00:00.000Z',
  links: [
    {
      id: 'l1',
      typeName: 'Blocks',
      direction: 'inward',
      relationLabel: 'is blocked by',
      issueKey: 'PAY-103',
      summary: 'Update Ledger Idempotency Keys',
      status: 'In Progress',
      statusCategory: 'indeterminate',
      priority: 'High',
      issueType: 'Task'
    }
  ]
};

test('extractServiceTokens identifies components, labels, and hyphenated service tags', () => {
  const tokens = extractServiceTokens(baseTarget);
  assert.ok(tokens.includes('checkout-api'));
  assert.ok(tokens.includes('payments'));
});

test('evaluateBlastRadius produces HOLD verdict when incident, superseded ADR, blocker, and failed deploy collide', () => {
  const result = evaluateBlastRadius({
    targetIssue: baseTarget,
    projectIssues: [
      baseTarget,
      {
        key: 'PAY-102',
        summary: 'P1 Incident: Payment webhook timeouts on checkout-api',
        description: 'Duplicate charges',
        status: 'Open',
        statusCategory: 'new',
        priority: 'Highest',
        issueType: 'Bug',
        labels: ['checkout-api', 'incident', 'p1'],
        components: ['checkout-api']
      },
      {
        key: 'PAY-104',
        summary: 'Refactor Tax Calculation Middleware in checkout-api',
        status: 'In Progress',
        statusCategory: 'indeterminate',
        priority: 'Medium',
        issueType: 'Task',
        labels: ['checkout-api'],
        components: ['checkout-api'],
        assignee: { accountId: 'u2', displayName: 'Maya Chen' }
      }
    ],
    confluencePages: [
      {
        id: 'adr-14',
        title: 'ADR-014: Legacy Sync Payment Callbacks on checkout-api [SUPERSEDED]',
        excerpt: 'Superseded by ADR-019 async webhooks.',
        labels: ['adr', 'checkout-api'],
        lastModified: '2026-11-28T10:00:00.000Z',
        source: 'confluence'
      }
    ],
    deploymentSignals: [
      {
        id: 'sig-1',
        service: 'checkout-api',
        environment: 'staging',
        status: 'failed',
        type: 'deployment',
        title: 'Staging build #482 failed',
        details: 'Smoke test timeout'
      }
    ],
    teamworkGraph: {
      connected: true,
      source: 'atlassian-teamwork-graph',
      queryLatencyMs: 92,
      assignedWorkCount: 3,
      assignedWorkItems: [{ id: 'ari:1', key: 'PAY-199', summary: 'Billing Metrics', status: 'In Progress' }],
      collaborators: [{ id: 'u2', name: 'Maya Chen' }]
    }
  });

  assert.equal(result.verdict, 'HOLD');
  assert.ok(result.score < 50, `Expected score < 50, got ${result.score}`);
  assert.equal(result.metrics.collidingIncidents, 1);
  assert.equal(result.metrics.adrConflicts, 1);
  assert.equal(result.metrics.unresolvedBlockers, 1);
  assert.equal(result.metrics.parallelWorkItems, 1);
  assert.equal(result.metrics.twgConnected, true);
  assert.ok(result.graph.nodes.length >= 6);
  assert.ok(result.graph.edges.length >= 5);

  const rollback = buildRollbackPlan(result);
  assert.ok(rollback.preFlight.length >= 3);
  assert.ok(rollback.markdown.includes('PAY-101'));
});

test('evaluateBlastRadius produces SHIP verdict (80+) when risks are cleared and runbook exists', () => {
  const cleanTarget = {
    ...baseTarget,
    links: [],
    description: 'Includes feature flag canary and rollback checklist.'
  };

  const result = evaluateBlastRadius({
    targetIssue: cleanTarget,
    projectIssues: [cleanTarget],
    confluencePages: [
      {
        id: 'rb-1',
        title: 'Runbook: checkout-api Rollback Playbook',
        excerpt: 'Step-by-step revert instructions.',
        labels: ['runbook', 'checkout-api'],
        lastModified: '2026-11-10T10:00:00.000Z',
        source: 'confluence'
      }
    ],
    deploymentSignals: [
      {
        id: 'sig-ok',
        service: 'checkout-api',
        environment: 'staging',
        status: 'healthy',
        type: 'deployment',
        title: 'Staging build #490 passed'
      }
    ],
    teamworkGraph: { connected: true, source: 'atlassian-teamwork-graph', assignedWorkCount: 2 }
  });

  assert.equal(result.verdict, 'SHIP');
  assert.equal(result.score, 100);
  assert.equal(result.findings.length, 0);
});

test('acknowledging a superseded ADR immediately removes its penalty', () => {
  const sharedArgs = {
    targetIssue: { ...baseTarget, links: [], description: 'Feature flag rollback ready.' },
    projectIssues: [],
    confluencePages: [
      {
        id: 'adr-14',
        title: 'ADR-014: checkout-api [SUPERSEDED]',
        excerpt: 'Deprecated.',
        labels: ['adr', 'checkout-api'],
        lastModified: '2026-11-29T10:00:00.000Z'
      }
    ],
    teamworkGraph: { connected: false }
  };

  const before = evaluateBlastRadius({ ...sharedArgs, acknowledgedAdrs: [] });
  const after = evaluateBlastRadius({ ...sharedArgs, acknowledgedAdrs: ['adr-14'] });

  assert.equal(before.score, 80);
  assert.equal(after.score, 100);
});
