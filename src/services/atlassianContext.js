import api, { route } from '@forge/api';

function extractPlainTextFromAdf(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text' && node.text) return node.text;
  if (Array.isArray(node.content)) {
    return node.content.map(extractPlainTextFromAdf).join(' ');
  }
  return '';
}

function normalizeJiraIssue(raw) {
  const fields = raw?.fields || {};
  const statusName = fields.status?.name || 'Unknown';
  const statusCategory = fields.status?.statusCategory?.key || 'indeterminate';
  const priorityName = fields.priority?.name || 'Medium';
  const issueTypeName = fields.issuetype?.name || 'Task';

  const links = (fields.issuelinks || []).map((link) => {
    const isInward = Boolean(link.inwardIssue);
    const linked = link.inwardIssue || link.outwardIssue;
    return {
      id: link.id,
      typeName: link.type?.name || 'Relates',
      direction: isInward ? 'inward' : 'outward',
      relationLabel: isInward ? link.type?.inward || 'is related to' : link.type?.outward || 'relates to',
      issueKey: linked?.key || '',
      summary: linked?.fields?.summary || '',
      status: linked?.fields?.status?.name || 'Unknown',
      statusCategory: linked?.fields?.status?.statusCategory?.key || 'indeterminate',
      priority: linked?.fields?.priority?.name || 'Medium',
      issueType: linked?.fields?.issuetype?.name || 'Task'
    };
  }).filter((l) => l.issueKey);

  return {
    id: raw.id,
    key: raw.key,
    projectKey: fields.project?.key || (raw.key ? raw.key.split('-')[0] : ''),
    projectName: fields.project?.name || '',
    summary: fields.summary || '',
    description: extractPlainTextFromAdf(fields.description).trim(),
    status: statusName,
    statusCategory,
    priority: priorityName,
    issueType: issueTypeName,
    labels: Array.isArray(fields.labels) ? fields.labels : [],
    components: (fields.components || []).map((c) => c.name).filter(Boolean),
    assignee: fields.assignee
      ? {
          accountId: fields.assignee.accountId,
          displayName: fields.assignee.displayName,
          avatarUrl: fields.assignee.avatarUrls?.['32x32'] || ''
        }
      : null,
    reporter: fields.reporter
      ? {
          accountId: fields.reporter.accountId,
          displayName: fields.reporter.displayName
        }
      : null,
    created: fields.created || null,
    updated: fields.updated || null,
    links
  };
}

export async function fetchJiraIssue(issueKey) {
  const fields = 'summary,description,status,priority,issuetype,labels,components,assignee,reporter,issuelinks,created,updated,project';
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${issueKey}?fields=${fields}`, {
      headers: { Accept: 'application/json' }
    });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Failed to fetch Jira issue ${issueKey} (${res.status}): ${errText.slice(0, 200)}`);
  }

  const raw = await res.json();
  return normalizeJiraIssue(raw);
}

export async function searchJiraByJql(jql, maxResults = 30) {
  const fields = ['summary', 'description', 'status', 'priority', 'issuetype', 'labels', 'components', 'assignee', 'issuelinks', 'created', 'updated', 'project'];

  // Use modern Jira Cloud /rest/api/3/search/jql endpoint
  const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      jql,
      maxResults,
      fields
    })
  });

  if (!res.ok) {
    // Fallback for older Jira cloud sandboxes if needed
    const fallbackRes = await api
      .asUser()
      .requestJira(route`/rest/api/3/search?jql=${jql}&maxResults=${maxResults}`, {
        headers: { Accept: 'application/json' }
      });
    if (!fallbackRes.ok) {
      return [];
    }
    const fallbackData = await fallbackRes.json();
    return (fallbackData.issues || []).map(normalizeJiraIssue);
  }

  const data = await res.json();
  return (data.issues || []).map(normalizeJiraIssue);
}

export async function fetchProjectIssues(projectKey, maxResults = 35) {
  const safeProj = String(projectKey || '').replace(/[^A-Za-z0-9_]/g, '');
  if (!safeProj) return [];
  return searchJiraByJql(`project = "${safeProj}" ORDER BY updated DESC`, maxResults);
}

export async function fetchCurrentUser() {
  try {
    const res = await api.asUser().requestJira(route`/rest/api/3/myself`, {
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) return { displayName: 'Release Engineer', accountId: null };
    const data = await res.json();
    return {
      accountId: data.accountId || null,
      displayName: data.displayName || 'Release Engineer',
      emailAddress: data.emailAddress || ''
    };
  } catch {
    return { displayName: 'Release Engineer', accountId: null };
  }
}

export async function postJiraGateComment(issueKey, { decision, score, verdict, rationale, topRisks = [], actor }) {
  const riskLines =
    topRisks.length > 0
      ? topRisks.map((r) => `• [${r.severity.toUpperCase()}] ${r.title} (${r.penalty} pts)`).join('\n')
      : '• No critical blocking risks detected at evaluation time.';

  const adfBody = {
    body: {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'heading',
          attrs: { level: 3 },
          content: [{ type: 'text', text: `BlastRadius Ship Confidence Gate — ${decision}` }]
        },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Ship Confidence Score: ', marks: [{ type: 'strong' }] },
            { type: 'text', text: `${score}/100 (${verdict})  |  ` },
            { type: 'text', text: 'Recorded by: ', marks: [{ type: 'strong' }] },
            { type: 'text', text: actor || 'BlastRadius Release Officer' }
          ]
        },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Rationale: ', marks: [{ type: 'strong' }] },
            { type: 'text', text: rationale || 'Evaluated via BlastRadius Release Confidence Gate.' }
          ]
        },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Key Signals Evaluated:\n', marks: [{ type: 'strong' }] },
            { type: 'text', text: riskLines }
          ]
        }
      ]
    }
  };

  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(adfBody)
  });

  return res.ok;
}

export async function searchConfluenceContext(keywords = []) {
  const cleanTerms = [...new Set(keywords.map((k) => String(k || '').replace(/[^a-zA-Z0-9_-]/g, '')).filter((k) => k.length >= 3))].slice(0, 5);

  const termClauses = cleanTerms.map((t) => `text ~ "${t}"`);
  const cql =
    termClauses.length > 0
      ? `type = "page" AND (${termClauses.join(' OR ')} OR title ~ "ADR" OR title ~ "Runbook" OR title ~ "RFC")`
      : `type = "page" AND (title ~ "ADR" OR title ~ "Runbook" OR title ~ "RFC" OR title ~ "Architecture")`;

  try {
    const res = await api
      .asUser()
      .requestConfluence(route`/wiki/rest/api/search?cql=${cql}&limit=20&expand=content.version,content.space,content.metadata.labels`, {
        headers: { Accept: 'application/json' }
      });

    if (!res.ok) {
      return { confluenceAvailable: false, pages: [] };
    }

    const data = await res.json();
    const pages = (data.results || []).map((item) => {
      const content = item.content || item;
      const title = item.title || content.title || 'Untitled Confluence Page';
      const excerpt = (item.excerpt || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const labels = (content.metadata?.labels?.results || []).map((l) => l.name);
      return {
        id: String(content.id || item.id || title),
        title,
        excerpt,
        spaceKey: content.space?.key || '',
        url: item.url ? `/wiki${item.url.startsWith('/') ? '' : '/'}${item.url}` : '',
        lastModified: item.lastModified || content.version?.when || null,
        labels,
        source: 'confluence'
      };
    });

    return { confluenceAvailable: true, pages };
  } catch {
    return { confluenceAvailable: false, pages: [] };
  }
}

export async function fetchFirstConfluenceSpace() {
  try {
    const res = await api.asUser().requestConfluence(route`/wiki/rest/api/space?limit=5&type=global`, {
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.results?.[0] || null;
  } catch {
    return null;
  }
}

export async function createConfluencePage(spaceKey, title, htmlBody) {
  try {
    const res = await api.asUser().requestConfluence(route`/wiki/rest/api/content`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        type: 'page',
        title,
        space: { key: spaceKey },
        body: {
          storage: {
            value: htmlBody,
            representation: 'storage'
          }
        }
      })
    });
    if (!res.ok) return null;
    const data = await res.json();
    return {
      id: data.id,
      title: data.title,
      url: data._links?.webui ? `/wiki${data._links.webui}` : ''
    };
  } catch {
    return null;
  }
}
