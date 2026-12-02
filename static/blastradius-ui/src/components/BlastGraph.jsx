import React, { useMemo, useState } from 'react';

const NODE_COLORS = {
  target: '#0c66e4',
  incident: '#c9372c',
  blocker: '#de350b',
  adr: '#8f4f00',
  runbook: '#1f845a',
  parallel: '#d97706',
  'deploy-signal': '#b91c1c',
  'twg-node': '#6e5dc6',
  owner: '#0e7490'
};

const TYPE_LABELS = {
  target: 'Release Target',
  incident: 'Active Incident / P1',
  blocker: 'Blocking Issue',
  adr: 'Confluence ADR',
  runbook: 'Runbook',
  parallel: 'Parallel Squad Work',
  'deploy-signal': 'CI/CD / Feature Flag',
  'twg-node': 'Teamwork Graph',
  owner: 'Release Owner'
};

function shortInnerLabel(node) {
  if (node.type === 'deploy-signal') {
    const env = (node.meta?.environment || 'CI').slice(0, 6);
    return env.toUpperCase();
  }
  if (node.type === 'owner') {
    return 'OWNER';
  }
  if (node.type === 'runbook') {
    return 'DOCS';
  }
  return String(node.label || '').slice(0, 7);
}

function shortEdgePill(label) {
  const s = String(label || '');
  if (s.includes('collides')) return 'incident collision';
  if (s.includes('superseded')) return 'superseded ADR';
  if (s.includes('blocked')) return 'blocked by';
  if (s.includes('deployment')) return 'deploy failed';
  if (s.includes('feature-flag')) return 'canary degraded';
  return s.slice(0, 18);
}

export default function BlastGraph({ graph, onOpenUrl, compact = false }) {
  const [selectedId, setSelectedId] = useState(null);
  const [activeFilter, setActiveFilter] = useState('all');

  const width = 760;
  const height = compact ? 330 : 390;
  const cx = width / 2;
  const cy = height / 2;

  const rx1 = compact ? 165 : 185;
  const ry1 = compact ? 98 : 114;
  const rx2 = compact ? 290 : 312;
  const ry2 = compact ? 132 : 154;

  const { positionedNodes, visibleEdges, nodeMap } = useMemo(() => {
    const rawNodes = graph?.nodes || [];
    const rawEdges = graph?.edges || [];

    const filteredNodes = rawNodes.filter((n) => {
      if (activeFilter === 'all' || n.type === 'target') return true;
      if (activeFilter === 'risks') return n.severity === 'critical' || n.severity === 'warning';
      return n.type === activeFilter;
    });

    const ring1 = filteredNodes.filter((n) => n.ring === 1);
    const ring2 = filteredNodes.filter((n) => n.ring === 2);

    const pos = [];
    const map = {};

    for (const n of filteredNodes) {
      if (n.ring === 0) {
        const p = { ...n, x: cx, y: cy, r: 29 };
        pos.push(p);
        map[n.id] = p;
      }
    }

    ring1.forEach((n, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, ring1.length) - Math.PI / 2;
      const p = {
        ...n,
        x: cx + rx1 * Math.cos(angle),
        y: cy + ry1 * Math.sin(angle),
        r: n.severity === 'critical' ? 23 : 21
      };
      pos.push(p);
      map[n.id] = p;
    });

    // Offset ring 2 cleanly between ring 1 spokes to prevent overlap
    const offset = Math.PI / Math.max(3, ring1.length);
    ring2.forEach((n, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(1, ring2.length) - Math.PI / 2 + offset;
      const p = {
        ...n,
        x: cx + rx2 * Math.cos(angle),
        y: cy + ry2 * Math.sin(angle),
        r: 20
      };
      pos.push(p);
      map[n.id] = p;
    });

    const edges = rawEdges.filter((e) => map[e.from] && map[e.to]);
    return { positionedNodes: pos, visibleEdges: edges, nodeMap: map };
  }, [graph, activeFilter, cx, cy, rx1, ry1, rx2, ry2]);

  const selectedNode = selectedId ? nodeMap[selectedId] : positionedNodes[0];

  function getNodeFill(node) {
    if (node.type === 'adr' && node.severity === 'healthy') return '#1f845a';
    if (node.type === 'deploy-signal' && node.severity === 'healthy') return '#1f845a';
    if (node.type === 'deploy-signal' && node.severity === 'warning') return '#b36b00';
    return NODE_COLORS[node.type] || '#0c66e4';
  }

  function getEdgeStroke(sev) {
    if (sev === 'critical') return '#c9372c';
    if (sev === 'warning') return '#d97706';
    if (sev === 'healthy') return '#1f845a';
    return '#6e5dc6';
  }

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
        {[
          { id: 'all', label: `All Nodes (${graph?.nodes?.length || 0})` },
          { id: 'risks', label: 'Risks Only' },
          { id: 'adr', label: 'ADRs' },
          { id: 'twg-node', label: 'Teamwork Graph' },
          { id: 'deploy-signal', label: 'Deploy Signals' }
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            className={`br-btn br-btn--sm ${activeFilter === f.id ? 'br-btn--primary' : ''}`}
            onClick={() => setActiveFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="br-graph-wrap">
        <svg viewBox={`0 0 ${width} ${height}`} width="100%" style={{ display: 'block', maxHeight: height }}>
          {/* Concentric Radar Rings */}
          <ellipse
            cx={cx}
            cy={cy}
            rx={rx1}
            ry={ry1}
            fill="none"
            stroke="var(--br-border)"
            strokeDasharray="4 5"
            opacity="0.7"
          />
          <ellipse
            cx={cx}
            cy={cy}
            rx={rx2}
            ry={ry2}
            fill="none"
            stroke="var(--br-border)"
            strokeDasharray="2 6"
            opacity="0.5"
          />

          {/* Edges */}
          {visibleEdges.map((edge) => {
            const a = nodeMap[edge.from];
            const b = nodeMap[edge.to];
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;
            const stroke = getEdgeStroke(edge.severity);
            const pillText = shortEdgePill(edge.label);
            const pillW = Math.max(72, pillText.length * 5.6 + 12);

            return (
              <g key={edge.id}>
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={stroke}
                  strokeWidth={edge.severity === 'critical' ? 2.2 : 1.5}
                  strokeDasharray={edge.severity === 'info' ? '4 3' : undefined}
                  opacity={0.78}
                />
                {edge.severity === 'critical' && (
                  <g>
                    <rect
                      x={mx - pillW / 2}
                      y={my - 9}
                      width={pillW}
                      height={17}
                      rx={8.5}
                      fill="var(--br-surface-elevated)"
                      stroke={stroke}
                      strokeWidth="1"
                      opacity="0.96"
                    />
                    <text
                      x={mx}
                      y={my + 2.5}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight="700"
                      fill={stroke}
                    >
                      {pillText}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Nodes */}
          {positionedNodes.map((node) => {
            const fill = getNodeFill(node);
            const isSelected = selectedNode && selectedNode.id === node.id;
            const caption =
              node.type === 'owner'
                ? node.label
                : TYPE_LABELS[node.type] || node.type;

            return (
              <g
                key={node.id}
                onClick={() => setSelectedId(node.id)}
                style={{ cursor: 'pointer' }}
              >
                {node.severity === 'critical' && (
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={node.r + 4}
                    fill="none"
                    stroke="#c9372c"
                    strokeWidth="2"
                    className="br-pulse-ring"
                  />
                )}
                {isSelected && (
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={node.r + 5}
                    fill="none"
                    stroke="var(--br-brand)"
                    strokeWidth="2.5"
                  />
                )}
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={node.r}
                  fill={fill}
                  stroke="#ffffff"
                  strokeWidth="2.5"
                />
                <text
                  x={node.x}
                  y={node.y + 3.5}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize={node.ring === 0 ? '10.5' : '9'}
                  fontWeight="700"
                >
                  {shortInnerLabel(node)}
                </text>
                <text
                  x={node.x}
                  y={node.y + node.r + 14}
                  textAnchor="middle"
                  fill="var(--br-text)"
                  fontSize="10.5"
                  fontWeight="600"
                >
                  {caption}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="br-graph-legend">
          <span><i className="br-legend-dot" style={{ background: '#0c66e4' }} />Target</span>
          <span><i className="br-legend-dot" style={{ background: '#c9372c' }} />Incident / Blocker</span>
          <span><i className="br-legend-dot" style={{ background: '#8f4f00' }} />ADR Drift</span>
          <span><i className="br-legend-dot" style={{ background: '#6e5dc6' }} />Teamwork Graph</span>
          <span><i className="br-legend-dot" style={{ background: '#1f845a' }} />Runbook / Healthy</span>
        </div>
      </div>

      {selectedNode && (
        <div className="br-node-inspector">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div>
              <span className="br-pill br-pill--neutral" style={{ marginRight: 6 }}>
                {TYPE_LABELS[selectedNode.type] || selectedNode.type}
              </span>
              <strong>{selectedNode.title || selectedNode.label}</strong>
            </div>
            {selectedNode.meta?.url && onOpenUrl && (
              <button
                type="button"
                className="br-btn br-btn--sm"
                onClick={() => onOpenUrl(selectedNode.meta.url)}
              >
                Open in Atlassian ↗
              </button>
            )}
          </div>
          {selectedNode.meta && (
            <div className="br-tags">
              {selectedNode.meta.status && <span className="br-tag">Status: {selectedNode.meta.status}</span>}
              {selectedNode.meta.priority && <span className="br-tag">Priority: {selectedNode.meta.priority}</span>}
              {selectedNode.meta.assignee && <span className="br-tag">Owner: {selectedNode.meta.assignee}</span>}
              {selectedNode.meta.service && <span className="br-tag">Service: {selectedNode.meta.service}</span>}
              {selectedNode.meta.source && <span className="br-tag">Source: {selectedNode.meta.source}</span>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
