import React from 'react';

export default function ConfidenceGauge({ score = 0, verdict = 'HOLD', size = 108 }) {
  const clamped = Math.max(0, Math.min(100, Number(score) || 0));
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  const color =
    verdict === 'SHIP'
      ? 'var(--br-ship)'
      : verdict === 'CAUTION'
        ? 'var(--br-caution)'
        : 'var(--br-hold)';

  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--br-border)"
          strokeWidth={strokeWidth}
          opacity="0.45"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 0.5s ease' }}
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <span style={{ fontSize: size * 0.27, fontWeight: 800, color, lineHeight: 1 }}>
          {clamped}
        </span>
        <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--br-text-muted)', marginTop: 2 }}>
          / 100
        </span>
      </div>
    </div>
  );
}
