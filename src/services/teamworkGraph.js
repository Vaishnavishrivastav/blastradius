import api from '@forge/api';

/**
 * Queries Atlassian's Teamwork Graph GraphQL API as the active user.
 * Uses exact 2026 Teamwork Graph Direct Object + Curated queries
 * with required [Company]_[Operation] naming convention.
 */

const TWG_DIRECT_ISSUE_QUERY = `
  query BlastRadius_DirectWorkItem($id: ID!) {
    jiraWorkItem(id: $id) {
      id
      key
      summary
    }
  }
`;

const TWG_USER_WORK_QUERY = `
  query BlastRadius_UserAssignedWork($userId: ID!, $first: Int) {
    atlassianUserAssignedJiraWorkItems(userId: $userId, first: $first) {
      edges {
        node {
          id
          __typename
          ... on JiraWorkItem {
            key
            summary
          }
        }
      }
    }
  }
`;

const TWG_USER_WORK_NO_ARG_QUERY = `
  query BlastRadius_CurrentUserWork($first: Int) {
    atlassianUserAssignedJiraWorkItems(first: $first) {
      edges {
        node {
          id
          __typename
          ... on JiraWorkItem {
            key
            summary
          }
        }
      }
    }
  }
`;

async function runTwgQuery(query, variables = {}) {
  const startedAt = Date.now();
  try {
    const client = api.asUser();
    if (typeof client.requestTeamworkGraph !== 'function') {
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        reason: 'requestTeamworkGraph runtime API unavailable',
        data: null
      };
    }

    const response = await client.requestTeamworkGraph(query, variables);
    const latencyMs = Date.now() - startedAt;

    if (!response || !response.ok) {
      const text = response ? await response.text().catch(() => '') : 'No response';
      console.log(`[BlastRadius TWG] HTTP ${response?.status}: ${text.slice(0, 220)}`);
      return {
        ok: false,
        status: response ? response.status : 0,
        latencyMs,
        reason: `TWG HTTP ${response ? response.status : 'ERR'}`,
        data: null
      };
    }

    const json = await response.json();
    if (json.errors && json.errors.length > 0) {
      console.log('[BlastRadius TWG] GraphQL errors:', JSON.stringify(json.errors.slice(0, 2)));
    }
    if (json.errors && json.errors.length > 0 && !json.data) {
      return {
        ok: false,
        latencyMs,
        reason: json.errors[0].message || 'TWG GraphQL error',
        data: null
      };
    }

    return {
      ok: true,
      latencyMs,
      data: json.data || {},
      warnings: (json.errors || []).map((e) => e.message)
    };
  } catch (err) {
    console.log('[BlastRadius TWG] Exception:', err?.message || String(err));
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      reason: err?.message || String(err),
      data: null
    };
  }
}

export async function fetchTeamworkGraphContext({
  cloudId = '',
  accountId = '',
  issueId = '',
  issueKey = ''
} = {}) {
  const calls = [];

  if (accountId) {
    const userAri = accountId.startsWith('ari:')
      ? accountId
      : `ari:cloud:identity::user/${accountId}`;
    calls.push(runTwgQuery(TWG_USER_WORK_QUERY, { userId: userAri, first: 15 }));
  } else {
    calls.push(runTwgQuery(TWG_USER_WORK_NO_ARG_QUERY, { first: 15 }));
  }

  if (cloudId && issueId) {
    const issueAri = `ari:cloud:jira:${cloudId}:issue/${issueId}`;
    calls.push(runTwgQuery(TWG_DIRECT_ISSUE_QUERY, { id: issueAri }));
  } else {
    calls.push(Promise.resolve({ ok: false, latencyMs: 0, data: null }));
  }

  let [workRes, directRes] = await Promise.all(calls);

  // Fallback to no-arg curated query if userId variant errored
  if (!workRes.ok && accountId) {
    workRes = await runTwgQuery(TWG_USER_WORK_NO_ARG_QUERY, { first: 15 });
  }

  const workEdges = workRes.data?.atlassianUserAssignedJiraWorkItems?.edges || [];
  const assignedWorkItems = workEdges
    .map((e) => e?.node)
    .filter(Boolean)
    .map((n) => ({
      id: n.id,
      key: n.key || null,
      summary: n.summary || 'Teamwork Graph Work Item',
      status: 'Active'
    }));

  const directNode = directRes.data?.jiraWorkItem || null;
  const connected = Boolean(workRes.ok || directRes.ok);
  const queryLatencyMs = Math.max(workRes.latencyMs || 0, directRes.latencyMs || 0);

  const siblingWork = assignedWorkItems.filter(
    (item) => !issueKey || item.key !== issueKey
  );

  return {
    connected,
    source: connected ? 'atlassian-teamwork-graph' : 'jira-confluence-graph-fallback',
    queryLatencyMs,
    directWorkItemFound: Boolean(directNode),
    assignedWorkCount: assignedWorkItems.length,
    assignedWorkItems: siblingWork.slice(0, 8),
    collaborators: [],
    diagnostics: {
      workQueryOk: workRes.ok,
      directQueryOk: directRes.ok,
      notes: [workRes.reason, directRes.reason].filter(Boolean)
    }
  };
}
