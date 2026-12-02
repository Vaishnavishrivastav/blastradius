import React, { useCallback, useEffect, useState } from 'react';
import { invoke, router, view } from '@forge/bridge';
import ConfidenceGauge from './components/ConfidenceGauge';
import BlastGraph from './components/BlastGraph';

function verdictClass(verdict) {
  if (verdict === 'SHIP') return 'br-pill--ship';
  if (verdict === 'CAUTION') return 'br-pill--caution';
  return 'br-pill--hold';
}

function verdictText(verdict) {
  if (verdict === 'SHIP') return 'Ship with Confidence';
  if (verdict === 'CAUTION') return 'Ship with Caution';
  return 'Hold Release';
}

function barColor(penalty, maxPenalty) {
  if (penalty === 0) return 'var(--br-ship)';
  const ratio = penalty / Math.max(1, maxPenalty);
  return ratio >= 0.55 ? 'var(--br-hold)' : 'var(--br-caution)';
}

export default function App() {
  const [surface, setSurface] = useState('loading'); // 'panel' | 'warroom'
  const [contextInfo, setContextInfo] = useState({ issueKey: '', projectKey: '' });
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState('');
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');

  // Data state
  const [issueAnalysis, setIssueAnalysis] = useState(null);
  const [warRoom, setWarRoom] = useState(null);
  const [selectedIssueKey, setSelectedIssueKey] = useState('');

  // Modals
  const [rollbackModal, setRollbackModal] = useState(null);
  const [decisionModalOpen, setDecisionModalOpen] = useState(false);
  const [decisionType, setDecisionType] = useState('HOLD');
  const [decisionRationale, setDecisionRationale] = useState('');
  const [aiGuideOpen, setAiGuideOpen] = useState(false);

  // External signal simulator form
  const [sigService, setSigService] = useState('checkout-api');
  const [sigEnv, setSigEnv] = useState('staging');
  const [sigStatus, setSigStatus] = useState('failed');
  const [sigTitle, setSigTitle] = useState('CI pipeline smoke test failure on checkout-api');

  const openAtlassianUrl = useCallback((url) => {
    if (!url) return;
    try {
      router.open(url);
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }, []);

  const loadPanelData = useCallback(async (issueKey) => {
    setLoading(true);
    setError('');
    try {
      const data = await invoke('analyzeIssue', { issueKey });
      setIssueAnalysis(data);
    } catch (e) {
      setError(e?.message || 'Unable to analyze issue blast radius.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadWarRoomData = useCallback(async (projectKey, preferredIssueKey = '') => {
    setLoading(true);
    setError('');
    try {
      const data = await invoke('getWarRoom', { projectKey });
      setWarRoom(data);
      const firstKey =
        preferredIssueKey && data.issues.some((i) => i.issueKey === preferredIssueKey)
          ? preferredIssueKey
          : data.issues[0]?.issueKey || '';
      setSelectedIssueKey(firstKey);
    } catch (e) {
      setError(e?.message || 'Unable to load BlastRadius War-Room.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    async function init() {
      try {
        await view.theme.enable().catch(() => null);
        const ctx = await view.getContext();
        if (!mounted) return;
        const moduleKey = ctx?.moduleKey || '';
        const issueKey = ctx?.extension?.issue?.key || '';
        const projectKey = ctx?.extension?.project?.key || (issueKey ? issueKey.split('-')[0] : '');

        setContextInfo({ issueKey, projectKey, moduleKey });
        if (moduleKey.includes('war-room') || (!issueKey && projectKey)) {
          setSurface('warroom');
          await loadWarRoomData(projectKey);
        } else {
          setSurface('panel');
          await loadPanelData(issueKey);
        }
      } catch (e) {
        if (!mounted) return;
        setError(e?.message || 'Could not initialize Forge bridge context.');
        setLoading(false);
      }
    }
    init();
    return () => {
      mounted = false;
    };
  }, [loadPanelData, loadWarRoomData]);

  const activeAnalysis =
    surface === 'panel'
      ? issueAnalysis
      : (warRoom?.issues || []).find((i) => i.issueKey === selectedIssueKey) || warRoom?.issues?.[0] || null;

  async function refreshCurrent() {
    setBanner('');
    if (surface === 'panel') {
      await loadPanelData(contextInfo.issueKey);
    } else {
      await loadWarRoomData(contextInfo.projectKey, selectedIssueKey);
    }
  }

  async function handleGenerateRollback() {
    if (!activeAnalysis) return;
    setBusyAction('rollback');
    try {
      const plan = await invoke('generateRollback', { issueKey: activeAnalysis.issueKey });
      setRollbackModal(plan);
    } catch (e) {
      setError(e?.message || 'Failed to generate rollback plan.');
    } finally {
      setBusyAction('');
    }
  }

  async function handleAcknowledgeAdr(adrId) {
    if (!activeAnalysis) return;
    setBusyAction(`ack-${adrId}`);
    try {
      const updated = await invoke('acknowledgeAdr', {
        issueKey: activeAnalysis.issueKey,
        adrId
      });
      if (surface === 'panel') {
        setIssueAnalysis(updated);
      } else {
        await loadWarRoomData(contextInfo.projectKey, activeAnalysis.issueKey);
      }
      setBanner(`ADR acknowledged for ${activeAnalysis.issueKey} — Ship Confidence recalculated.`);
    } catch (e) {
      setError(e?.message || 'Failed to acknowledge ADR.');
    } finally {
      setBusyAction('');
    }
  }

  async function handleSubmitDecision(e) {
    e.preventDefault();
    if (!activeAnalysis) return;
    setBusyAction('decision');
    try {
      const res = await invoke('recordDecision', {
        issueKey: activeAnalysis.issueKey,
        decision: decisionType,
        rationale: decisionRationale
      });
      setDecisionModalOpen(false);
      setDecisionRationale('');
      setBanner(
        `Decision "${res.record.decision}" recorded for ${activeAnalysis.issueKey}${
          res.commentedOnJira ? ' and stamped as a Jira comment.' : '.'
        }`
      );
      await refreshCurrent();
    } catch (err) {
      setError(err?.message || 'Failed to record ship decision.');
    } finally {
      setBusyAction('');
    }
  }

  async function handleAddSignal(e) {
    e.preventDefault();
    const projectKey = contextInfo.projectKey || activeAnalysis?.projectKey;
    if (!projectKey) return;
    setBusyAction('signal');
    try {
      await invoke('upsertSignal', {
        projectKey,
        signal: {
          service: sigService,
          environment: sigEnv,
          status: sigStatus,
          type: 'deployment',
          title: sigTitle,
          details: `Ingested live into BlastRadius for ${sigService} (${sigEnv}).`
        }
      });
      setBanner(`External deployment signal (${sigStatus.toUpperCase()}) ingested for "${sigService}" — scores updated.`);
      await refreshCurrent();
    } catch (err) {
      setError(err?.message || 'Failed to ingest external deployment signal.');
    } finally {
      setBusyAction('');
    }
  }

  async function handleDeleteSignal(signalId) {
    const projectKey = contextInfo.projectKey || activeAnalysis?.projectKey;
    if (!projectKey) return;
    setBusyAction(`del-${signalId}`);
    try {
      await invoke('deleteSignal', { projectKey, signalId });
      await refreshCurrent();
    } finally {
      setBusyAction('');
    }
  }

  async function handleSeedDemo() {
    const projectKey = contextInfo.projectKey || activeAnalysis?.projectKey;
    if (!projectKey) return;
    setBusyAction('seed');
    setError('');
    try {
      const res = await invoke('seedDemoScenario', { projectKey });
      setBanner(
        res.alreadySeeded
          ? `Demo scenario is already active (target issue ${res.targetIssueKey}).`
          : `Loaded Checkout Gateway v3 demo scenario! Inspect ${res.targetIssueKey} below.`
      );
      await loadWarRoomData(projectKey, res.targetIssueKey);
    } catch (err) {
      setError(err?.message || 'Failed to load demo scenario.');
    } finally {
      setBusyAction('');
    }
  }

  async function handleResetDemo() {
    const projectKey = contextInfo.projectKey || activeAnalysis?.projectKey;
    if (!projectKey) return;
    setBusyAction('reset');
    setError('');
    try {
      await invoke('resetDemoScenario', { projectKey });
      setBanner('Demo scenario and simulated deployment signals cleaned up.');
      await loadWarRoomData(projectKey);
    } catch (err) {
      setError(err?.message || 'Failed to reset demo scenario.');
    } finally {
      setBusyAction('');
    }
  }

  function renderAnalysisBody(analysis, compact) {
    if (!analysis) {
      return (
        <div className="br-card" style={{ textAlign: 'center', padding: 28 }}>
          <h3 style={{ margin: '0 0 6px' }}>No active issues found in this project yet</h3>
          <p style={{ color: 'var(--br-text-muted)', margin: '0 0 14px' }}>
            Click <strong>Load Demo Scenario</strong> above to populate a realistic Checkout Payment Gateway v3 release with an active P1 incident, superseded ADR, blocker, and failed staging build.
          </p>
        </div>
      );
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* Hero Score + Breakdown Card */}
        <div className="br-card">
          <div className="br-panel-hero">
            <ConfidenceGauge score={analysis.score} verdict={analysis.verdict} size={compact ? 96 : 112} />
            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <span className={`br-pill ${verdictClass(analysis.verdict)}`}>{verdictText(analysis.verdict)}</span>
                <span className="br-pill br-pill--twg">
                  {analysis.teamworkGraph?.connected
                    ? `Teamwork Graph Live (${analysis.teamworkGraph.queryLatencyMs}ms)`
                    : 'Context Graph Active'}
                </span>
                {analysis.latestDecision && (
                  <span className="br-pill br-pill--neutral">
                    Last Gate: {analysis.latestDecision.decision}
                  </span>
                )}
              </div>
              <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>
                {analysis.issueKey}: {analysis.summary}
              </div>
              <div className="br-tags">
                <span className="br-tag">Owner: {analysis.assignee}</span>
                {(analysis.serviceTokens || []).slice(0, 5).map((t) => (
                  <span key={t} className="br-tag">#{t}</span>
                ))}
              </div>
              <div className="br-actions" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="br-btn br-btn--primary br-btn--sm"
                  onClick={() => {
                    setDecisionType(analysis.verdict === 'SHIP' ? 'APPROVED' : 'HOLD');
                    setDecisionModalOpen(true);
                  }}
                >
                  Record Ship Decision
                </button>
                <button
                  type="button"
                  className="br-btn br-btn--sm"
                  disabled={busyAction === 'rollback'}
                  onClick={handleGenerateRollback}
                >
                  {busyAction === 'rollback' ? 'Generating…' : 'Generate Rollback Plan'}
                </button>
                <button
                  type="button"
                  className="br-btn br-btn--sm"
                  onClick={() => setAiGuideOpen(true)}
                >
                  Rovo & MCP Tools
                </button>
              </div>
            </div>
          </div>

          {/* 5-Factor Risk Breakdown */}
          <div className="br-breakdown-list">
            {(analysis.breakdown || []).map((b) => {
              const pct = Math.min(100, Math.round((b.penalty / Math.max(1, b.maxPenalty)) * 100));
              return (
                <div key={b.key} className="br-bar-row">
                  <div className="br-bar-meta">
                    <span>{b.label}</span>
                    <span style={{ color: b.penalty > 0 ? 'var(--br-hold)' : 'var(--br-ship)' }}>
                      {b.penalty > 0 ? `-${b.penalty} / -${b.maxPenalty} pts` : 'Clear (0 penalty)'}
                    </span>
                  </div>
                  <div className="br-bar-track">
                    <div
                      className="br-bar-fill"
                      style={{
                        width: `${b.penalty === 0 ? 100 : pct}%`,
                        background: barColor(b.penalty, b.maxPenalty),
                        opacity: b.penalty === 0 ? 0.35 : 1
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Interactive Blast-Radius Graph */}
        <div className="br-card">
          <div className="br-card-title">
            <span>Interactive Blast-Radius Context Graph</span>
            <span style={{ fontWeight: 500, textTransform: 'none', fontSize: 11.5 }}>
              Click any node to inspect cross-product relationships
            </span>
          </div>
          <BlastGraph graph={analysis.graph} onOpenUrl={openAtlassianUrl} compact={compact} />
        </div>

        {/* Prioritized Risk Findings */}
        <div className="br-card">
          <div className="br-card-title">
            <span>Prioritized Risk Findings ({analysis.findings?.length || 0})</span>
            <span style={{ fontWeight: 500, textTransform: 'none', fontSize: 11.5 }}>
              Deterministic evidence powering Rovo & MCP
            </span>
          </div>
          {analysis.findings?.length === 0 ? (
            <div style={{ color: 'var(--br-ship)', fontWeight: 600 }}>
              All 5 organizational context gates are green. Clear to ship with confidence!
            </div>
          ) : (
            <div className="br-finding-list">
              {analysis.findings.map((f) => (
                <div key={f.id} className={`br-finding br-finding--${f.severity}`}>
                  <div className="br-finding-head">
                    <span>{f.title}</span>
                    <span className={`br-pill ${f.severity === 'critical' ? 'br-pill--hold' : 'br-pill--caution'}`}>
                      {f.penalty} pts
                    </span>
                  </div>
                  <p className="br-finding-detail">{f.detail}</p>
                  <div className="br-finding-foot">
                    {f.refUrl && (
                      <button
                        type="button"
                        className="br-btn br-btn--sm"
                        onClick={() => openAtlassianUrl(f.refUrl)}
                      >
                        Open {f.refKey || 'Reference'} ↗
                      </button>
                    )}
                    {f.acknowledgeableAdrId && (
                      <button
                        type="button"
                        className="br-btn br-btn--primary br-btn--sm"
                        disabled={busyAction === `ack-${f.acknowledgeableAdrId}`}
                        onClick={() => handleAcknowledgeAdr(f.acknowledgeableAdrId)}
                      >
                        {busyAction === `ack-${f.acknowledgeableAdrId}`
                          ? 'Updating…'
                          : 'Acknowledge ADR & Recalculate'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`br-shell ${surface === 'panel' ? 'br-shell--panel' : ''}`}>
      {/* Header */}
      <div className="br-header">
        <div className="br-title-group">
          <div className="br-logo">BR</div>
          <div>
            <h1 className="br-title">
              BlastRadius {surface === 'warroom' ? `Release War-Room · ${contextInfo.projectKey}` : 'Ship Confidence Gate'}
            </h1>
            <p className="br-subtitle">
              Teamwork Graph + Jira + Confluence ADRs + External Deploy Signals + Rovo & MCP
            </p>
          </div>
        </div>
        <div className="br-actions">
          {surface === 'warroom' && (
            <>
              <button
                type="button"
                className="br-btn br-btn--primary"
                disabled={busyAction === 'seed'}
                onClick={handleSeedDemo}
              >
                {busyAction === 'seed' ? 'Seeding Demo…' : '⚡ Load Demo Scenario'}
              </button>
              {warRoom?.demoLoaded && (
                <button
                  type="button"
                  className="br-btn br-btn--danger"
                  disabled={busyAction === 'reset'}
                  onClick={handleResetDemo}
                >
                  {busyAction === 'reset' ? 'Resetting…' : 'Reset Demo'}
                </button>
              )}
            </>
          )}
          <button type="button" className="br-btn" disabled={loading} onClick={refreshCurrent}>
            {loading ? 'Scanning…' : '↻ Refresh Graph'}
          </button>
        </div>
      </div>

      {banner && (
        <div className="br-banner br-banner--info">
          <span>{banner}</span>
          <button type="button" className="br-btn br-btn--sm" onClick={() => setBanner('')}>
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="br-banner br-banner--error">
          <span>{error}</span>
          <button type="button" className="br-btn br-btn--sm" onClick={() => setError('')}>
            Dismiss
          </button>
        </div>
      )}

      {loading && !activeAnalysis ? (
        <div className="br-card" style={{ padding: 32, textAlign: 'center', color: 'var(--br-text-muted)' }}>
          Traversing Teamwork Graph, Jira dependencies, Confluence ADRs, and deployment signals…
        </div>
      ) : surface === 'panel' ? (
        renderAnalysisBody(activeAnalysis, true)
      ) : (
        <>
          {/* Executive KPI Ribbon */}
          {warRoom && (
            <div className="br-kpi-grid">
              <div className="br-kpi">
                <div className="br-kpi-label">Avg Ship Confidence</div>
                <div className="br-kpi-value" style={{ color: 'var(--br-brand)' }}>
                  {warRoom.averageConfidence} / 100
                </div>
              </div>
              <div className="br-kpi">
                <div className="br-kpi-label">Hold Release</div>
                <div className="br-kpi-value" style={{ color: 'var(--br-hold)' }}>
                  {warRoom.verdictCounts.hold}
                </div>
              </div>
              <div className="br-kpi">
                <div className="br-kpi-label">Ship with Caution</div>
                <div className="br-kpi-value" style={{ color: 'var(--br-caution)' }}>
                  {warRoom.verdictCounts.caution}
                </div>
              </div>
              <div className="br-kpi">
                <div className="br-kpi-label">Ready to Ship</div>
                <div className="br-kpi-value" style={{ color: 'var(--br-ship)' }}>
                  {warRoom.verdictCounts.ship}
                </div>
              </div>
              <div className="br-kpi">
                <div className="br-kpi-label">Teamwork Graph</div>
                <div className="br-kpi-value" style={{ fontSize: 15, color: 'var(--br-purple)' }}>
                  {warRoom.teamworkGraph?.connected
                    ? `Live · ${warRoom.teamworkGraph.queryLatencyMs}ms`
                    : 'Context Synced'}
                </div>
              </div>
            </div>
          )}

          {/* Main War-Room Split */}
          <div className="br-split">
            <div className="br-card">
              <div className="br-card-title">
                <span>Release Readiness Queue ({warRoom?.issues?.length || 0})</span>
                <span style={{ fontWeight: 500, textTransform: 'none', fontSize: 11 }}>Riskiest first</span>
              </div>
              <div className="br-issue-list">
                {(warRoom?.issues || []).map((item) => (
                  <div
                    key={item.issueKey}
                    className={`br-issue-row ${item.issueKey === activeAnalysis?.issueKey ? 'br-issue-row--active' : ''}`}
                    onClick={() => setSelectedIssueKey(item.issueKey)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <strong>{item.issueKey}</strong>
                      <span className={`br-pill ${verdictClass(item.verdict)}`}>
                        {item.score} · {item.verdict}
                      </span>
                    </div>
                    <div style={{ fontSize: 12.5, marginTop: 4, color: 'var(--br-text)' }}>{item.summary}</div>
                    <div style={{ fontSize: 11, marginTop: 5, color: 'var(--br-text-muted)' }}>
                      {item.findings.length} risk signal(s) · Owner: {item.assignee}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>{renderAnalysisBody(activeAnalysis, false)}</div>
          </div>

          {/* Bottom Dock: External Signal Simulator + Audit Trail */}
          <div className="br-dock-grid">
            <div className="br-card">
              <div className="br-card-title">
                <span>External CI/CD & Feature-Flag Signal Feed</span>
                <span style={{ fontWeight: 500, textTransform: 'none', fontSize: 11 }}>
                  Live Forge KVS ingestion
                </span>
              </div>
              <form onSubmit={handleAddSignal}>
                <div className="br-form-row">
                  <input
                    className="br-input"
                    value={sigService}
                    onChange={(e) => setSigService(e.target.value)}
                    placeholder="Service tag (e.g. checkout-api)"
                    required
                  />
                  <select className="br-select" value={sigEnv} onChange={(e) => setSigEnv(e.target.value)}>
                    <option value="staging">staging</option>
                    <option value="production">production</option>
                    <option value="canary">canary</option>
                  </select>
                  <select className="br-select" value={sigStatus} onChange={(e) => setSigStatus(e.target.value)}>
                    <option value="failed">failed (-8 pts)</option>
                    <option value="degraded">degraded (-4 pts)</option>
                    <option value="healthy">healthy (0 pts)</option>
                  </select>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="br-input"
                    value={sigTitle}
                    onChange={(e) => setSigTitle(e.target.value)}
                    placeholder="Signal headline"
                    required
                  />
                  <button type="submit" className="br-btn br-btn--primary" disabled={busyAction === 'signal'}>
                    {busyAction === 'signal' ? 'Saving…' : 'Ingest Signal'}
                  </button>
                </div>
              </form>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }}>
                {(warRoom?.deploymentSignals || []).length === 0 ? (
                  <div style={{ color: 'var(--br-text-muted)', fontSize: 12 }}>
                    No active external deployment signals. Ingest one above to watch confidence scores recalculate live.
                  </div>
                ) : (
                  warRoom.deploymentSignals.map((s) => (
                    <div
                      key={s.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        padding: '8px 10px',
                        borderRadius: 7,
                        background: 'var(--br-surface)',
                        border: '1px solid var(--br-border)'
                      }}
                    >
                      <div>
                        <span
                          className={`br-pill ${
                            s.status === 'failed'
                              ? 'br-pill--hold'
                              : s.status === 'degraded'
                                ? 'br-pill--caution'
                                : 'br-pill--ship'
                          }`}
                          style={{ marginRight: 6 }}
                        >
                          {s.status}
                        </span>
                        <strong>{s.title}</strong>
                        <div style={{ fontSize: 11, color: 'var(--br-text-muted)', marginTop: 2 }}>
                          #{s.service} · {s.environment}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="br-btn br-btn--sm"
                        disabled={busyAction === `del-${s.id}`}
                        onClick={() => handleDeleteSignal(s.id)}
                      >
                        Remove
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="br-card">
              <div className="br-card-title">
                <span>Ship Gate Decision Audit Log</span>
                <span style={{ fontWeight: 500, textTransform: 'none', fontSize: 11 }}>
                  UI + Rovo + MCP decisions
                </span>
              </div>
              {(warRoom?.recentDecisions || []).length === 0 ? (
                <div style={{ color: 'var(--br-text-muted)', fontSize: 12 }}>
                  No ship decisions stamped yet. Record an APPROVED, HOLD, or OVERRIDE decision from any issue or via Rovo Chat.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {warRoom.recentDecisions.map((d) => (
                    <div
                      key={d.id}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 7,
                        background: 'var(--br-surface)',
                        border: '1px solid var(--br-border)'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>
                          {d.issueKey} — {d.decision}
                        </strong>
                        <span className="br-tag">Score: {d.scoreAtDecision ?? '—'}/100</span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--br-text-subtle)', marginTop: 3 }}>{d.rationale}</div>
                      <div style={{ fontSize: 11, color: 'var(--br-text-muted)', marginTop: 3 }}>
                        {d.actor} · {d.source} · {new Date(d.createdAt).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Rollback Plan Modal */}
      {rollbackModal && (
        <div className="br-modal-backdrop" onClick={() => setRollbackModal(null)}>
          <div className="br-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h2 style={{ margin: 0, fontSize: 16 }}>
                Pre-Flight & Rollback Plan — {rollbackModal.issueKey}
              </h2>
              <button type="button" className="br-btn br-btn--sm" onClick={() => setRollbackModal(null)}>
                Close
              </button>
            </div>
            <div className="br-code">{rollbackModal.markdown}</div>
            <div className="br-actions" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="br-btn br-btn--primary"
                onClick={() => {
                  navigator.clipboard?.writeText(rollbackModal.markdown);
                  setBanner('Rollback checklist copied to clipboard!');
                }}
              >
                Copy Markdown Checklist
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Record Ship Decision Modal */}
      {decisionModalOpen && activeAnalysis && (
        <div className="br-modal-backdrop" onClick={() => setDecisionModalOpen(false)}>
          <div className="br-modal" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ margin: '0 0 10px', fontSize: 16 }}>
              Record Ship Gate Decision — {activeAnalysis.issueKey} ({activeAnalysis.score}/100)
            </h2>
            <form onSubmit={handleSubmitDecision} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Decision Outcome
                <select
                  className="br-select"
                  style={{ marginTop: 4 }}
                  value={decisionType}
                  onChange={(e) => setDecisionType(e.target.value)}
                >
                  <option value="APPROVED">APPROVED — Ship with Confidence</option>
                  <option value="HOLD">HOLD — Block Release Until Risks Cleared</option>
                  <option value="OVERRIDE">OVERRIDE — Ship with Mitigated Exception</option>
                </select>
              </label>
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Audit Rationale (stamped in BlastRadius + Jira issue comment)
                <textarea
                  className="br-textarea"
                  rows={3}
                  style={{ marginTop: 4 }}
                  value={decisionRationale}
                  onChange={(e) => setDecisionRationale(e.target.value)}
                  placeholder="e.g. Holding Gateway v3 rollout until P1 webhook incident is resolved and ADR-019 async callback verified."
                  required
                />
              </label>
              <div className="br-actions" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="br-btn" onClick={() => setDecisionModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="br-btn br-btn--primary" disabled={busyAction === 'decision'}>
                  {busyAction === 'decision' ? 'Stamping…' : 'Stamp Decision & Post to Jira'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rovo & MCP Quick-Connect Modal */}
      {aiGuideOpen && (
        <div className="br-modal-backdrop" onClick={() => setAiGuideOpen(false)}>
          <div className="br-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h2 style={{ margin: 0, fontSize: 16 }}>Rovo Agent, Skills & Atlassian MCP Server</h2>
              <button type="button" className="br-btn br-btn--sm" onClick={() => setAiGuideOpen(false)}>
                Close
              </button>
            </div>
            <p style={{ marginTop: 0, color: 'var(--br-text-subtle)' }}>
              BlastRadius exposes its live context engine to <strong>Atlassian Rovo Chat</strong>, reusable <strong>Rovo Studio Skills</strong>, and external AI coding IDEs via the <strong>BlastRadius MCP Server</strong>:
            </p>
            <div className="br-code">
{`Rovo Agent: @BlastRadius Release Officer
Try asking:
  "Is ${activeAnalysis?.issueKey || 'PROJ-1'} safe to ship right now?"
  "Check for ADR conflicts and active incidents on ${activeAnalysis?.issueKey || 'PROJ-1'}"
  "Generate a rollback plan for ${activeAnalysis?.issueKey || 'PROJ-1'}"

Reusable Rovo Skills:
  • release-confidence-gate
  • adr-conflict-auditor

Exposed Forge MCP Server Tools (BlastRadius MCP):
  • analyze-blast-radius
  • detect-adr-conflicts
  • check-incident-overlap
  • generate-rollback-plan
  • record-ship-decision`}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
