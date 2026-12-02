import { kvs } from '@forge/kvs';

const SIGNALS_PREFIX = 'br:signals:';
const DECISIONS_PREFIX = 'br:decisions:';
const PROJECT_DECISIONS_PREFIX = 'br:project-decisions:';
const LOCAL_ADRS_PREFIX = 'br:adrs:';
const ACK_PREFIX = 'br:ack:';
const DEMO_META_PREFIX = 'br:demo:';

function safeKey(prefix, id) {
  return `${prefix}${String(id || 'default').replace(/[^a-zA-Z0-9._:-]/g, '_')}`;
}

export async function getDeploymentSignals(projectKey) {
  try {
    const items = await kvs.get(safeKey(SIGNALS_PREFIX, projectKey));
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export async function upsertDeploymentSignal(projectKey, signal) {
  const existing = await getDeploymentSignals(projectKey);
  const now = new Date().toISOString();
  const normalized = {
    id: signal.id || `sig-${Date.now()}`,
    service: String(signal.service || 'checkout-api').toLowerCase().trim(),
    environment: signal.environment || 'staging',
    status: signal.status || 'failed', // 'healthy' | 'degraded' | 'failed'
    type: signal.type || 'deployment', // 'deployment' | 'feature-flag' | 'canary'
    title: signal.title || `${signal.service || 'service'} ${signal.environment || 'staging'} signal`,
    details: signal.details || '',
    pipelineUrl: signal.pipelineUrl || '',
    updatedAt: now
  };

  const idx = existing.findIndex((s) => s.id === normalized.id);
  if (idx >= 0) {
    existing[idx] = normalized;
  } else {
    existing.unshift(normalized);
  }

  const trimmed = existing.slice(0, 25);
  await kvs.set(safeKey(SIGNALS_PREFIX, projectKey), trimmed);
  return normalized;
}

export async function removeDeploymentSignal(projectKey, signalId) {
  const existing = await getDeploymentSignals(projectKey);
  const filtered = existing.filter((s) => s.id !== signalId);
  await kvs.set(safeKey(SIGNALS_PREFIX, projectKey), filtered);
  return filtered;
}

export async function clearDeploymentSignals(projectKey) {
  await kvs.set(safeKey(SIGNALS_PREFIX, projectKey), []);
}

export async function getIssueDecisions(issueKey) {
  try {
    const list = await kvs.get(safeKey(DECISIONS_PREFIX, issueKey));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function getProjectDecisions(projectKey) {
  try {
    const list = await kvs.get(safeKey(PROJECT_DECISIONS_PREFIX, projectKey));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function recordDecisionEntry(projectKey, issueKey, entry) {
  const now = new Date().toISOString();
  const record = {
    id: `dec-${Date.now()}`,
    issueKey,
    projectKey,
    decision: String(entry.decision || 'HOLD').toUpperCase(),
    rationale: String(entry.rationale || '').trim(),
    scoreAtDecision: typeof entry.scoreAtDecision === 'number' ? entry.scoreAtDecision : null,
    verdictAtDecision: entry.verdictAtDecision || null,
    actor: entry.actor || 'Team Member',
    source: entry.source || 'blastradius-ui',
    createdAt: now
  };

  const issueHistory = await getIssueDecisions(issueKey);
  issueHistory.unshift(record);
  await kvs.set(safeKey(DECISIONS_PREFIX, issueKey), issueHistory.slice(0, 20));

  if (projectKey) {
    const projHistory = await getProjectDecisions(projectKey);
    projHistory.unshift(record);
    await kvs.set(safeKey(PROJECT_DECISIONS_PREFIX, projectKey), projHistory.slice(0, 40));
  }

  return record;
}

export async function getLocalAdrRecords(projectKey) {
  try {
    const list = await kvs.get(safeKey(LOCAL_ADRS_PREFIX, projectKey));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function saveLocalAdrRecords(projectKey, records) {
  await kvs.set(safeKey(LOCAL_ADRS_PREFIX, projectKey), Array.isArray(records) ? records : []);
}

export async function getAcknowledgedAdrs(issueKey) {
  try {
    const list = await kvs.get(safeKey(ACK_PREFIX, issueKey));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function acknowledgeAdr(issueKey, adrId) {
  const existing = await getAcknowledgedAdrs(issueKey);
  if (!existing.includes(adrId)) {
    existing.push(adrId);
    await kvs.set(safeKey(ACK_PREFIX, issueKey), existing);
  }
  return existing;
}

export async function getDemoMetadata(projectKey) {
  try {
    return (await kvs.get(safeKey(DEMO_META_PREFIX, projectKey))) || null;
  } catch {
    return null;
  }
}

export async function saveDemoMetadata(projectKey, meta) {
  if (!meta) {
    await kvs.delete(safeKey(DEMO_META_PREFIX, projectKey));
    return;
  }
  await kvs.set(safeKey(DEMO_META_PREFIX, projectKey), meta);
}
