/**
 * Abstract geometric CSS/SVG illustration representing a structured
 * rotating savings circle, member nodes, and transparent cycle cadence.
 * Reads exclusively from CSS theme tokens—zero hard-coded hex colors.
 */
export function HeroIllustration() {
  const memberAngles = [0, 45, 90, 135, 180, 225, 270, 315];
  const centerX = 240;
  const centerY = 165;
  const ringRadius = 104;

  return (
    <div
      className="relative w-full rounded-2xl border border-border bg-surface p-5 sm:p-7 shadow-card overflow-hidden"
      aria-hidden="true"
    >
      {/* Subtle architectural background grid using theme border token */}
      <div
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          backgroundImage:
            'linear-gradient(to right, var(--border) 1px, transparent 1px), linear-gradient(to bottom, var(--border) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      <div className="relative">
        {/* Top abstract chrome bar */}
        <div className="mb-5 flex items-center justify-between border-b border-border pb-3.5">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-primary/85" />
            <span className="h-2.5 w-2.5 rounded-full bg-success/85" />
            <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-16 rounded-full bg-border" />
            <span className="h-2 w-8 rounded-full bg-primary-soft-border" />
          </div>
        </div>

        {/* Abstract Rotating Savings Diagram SVG */}
        <svg
          viewBox="0 0 480 390"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-auto"
        >
          {/* Outer reference circle */}
          <circle
            cx={centerX}
            cy={centerY}
            r="130"
            stroke="var(--border)"
            strokeWidth="1"
          />

          {/* Slow rotating dashed cadence orbit */}
          <g className="hero-orbit-slow" style={{ transformOrigin: `${centerX}px ${centerY}px` }}>
            <circle
              cx={centerX}
              cy={centerY}
              r="118"
              stroke="var(--border-strong)"
              strokeWidth="1.25"
              strokeDasharray="5 7"
            />
          </g>

          {/* Primary rotating pool arcs */}
          <path
            d="M 240 61 A 104 104 0 0 1 344 165"
            stroke="var(--success)"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path
            d="M 344 165 A 104 104 0 1 1 240 61"
            stroke="var(--primary)"
            strokeWidth="2.5"
            strokeOpacity="0.35"
          />

          {/* Inner concentric ring */}
          <circle
            cx={centerX}
            cy={centerY}
            r="64"
            fill="var(--surface)"
            stroke="var(--border)"
            strokeWidth="1.25"
          />
          <circle
            cx={centerX}
            cy={centerY}
            r="46"
            fill="var(--primary-soft)"
            stroke="var(--primary-soft-border)"
            strokeWidth="1"
          />

          {/* Spokes & radial member nodes */}
          {memberAngles.map((angleDeg, idx) => {
            const rad = ((angleDeg - 90) * Math.PI) / 180;
            const nx = centerX + ringRadius * Math.cos(rad);
            const ny = centerY + ringRadius * Math.sin(rad);
            const sx = centerX + 64 * Math.cos(rad);
            const sy = centerY + 64 * Math.sin(rad);
            const isHighlighted = idx === 0 || idx === 1 || idx === 2;

            return (
              <g key={angleDeg}>
                <line
                  x1={sx}
                  y1={sy}
                  x2={nx}
                  y2={ny}
                  stroke={isHighlighted ? 'var(--primary)' : 'var(--border-strong)'}
                  strokeWidth={isHighlighted ? '1.5' : '1'}
                  strokeOpacity={isHighlighted ? '0.65' : '0.8'}
                />
                <circle
                  cx={nx}
                  cy={ny}
                  r={idx === 1 ? '11' : '8'}
                  fill={
                    idx === 1
                      ? 'var(--success)'
                      : isHighlighted
                        ? 'var(--primary)'
                        : 'var(--surface)'
                  }
                  stroke={
                    idx === 1
                      ? 'var(--success)'
                      : isHighlighted
                        ? 'var(--primary)'
                        : 'var(--text-muted)'
                  }
                  strokeWidth="2"
                />
                {idx === 1 && (
                  <circle cx={nx} cy={ny} r="3.5" fill="var(--primary-contrast)" />
                )}
              </g>
            );
          })}

          {/* Center vault emblem */}
          <rect
            x={centerX - 20}
            y={centerY - 20}
            width="40"
            height="40"
            rx="10"
            fill="var(--brand-mark-bg)"
          />
          <path
            d={`M ${centerX} ${centerY - 9} A 9 9 0 0 1 ${centerX + 9} ${centerY}`}
            stroke="var(--brand-mark-accent)"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <path
            d={`M ${centerX} ${centerY + 9} A 9 9 0 0 1 ${centerX - 9} ${centerY}`}
            stroke="var(--brand-mark-ring)"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <circle cx={centerX} cy={centerY} r="3" fill="var(--brand-mark-dot)" />

          {/* Lower abstract structured ledger geometry */}
          <rect
            x="24"
            y="314"
            width="432"
            height="62"
            rx="14"
            fill="var(--surface-raised)"
            stroke="var(--border)"
            strokeWidth="1.25"
          />

          {/* Abstract cadence bars (equal rhythm, no fake numbers) */}
          <rect x="44" y="334" width="76" height="8" rx="4" fill="var(--primary)" fillOpacity="0.88" />
          <rect x="44" y="349" width="52" height="6" rx="3" fill="var(--border-strong)" />

          <rect x="160" y="334" width="62" height="8" rx="4" fill="var(--success)" fillOpacity="0.85" />
          <rect x="160" y="349" width="84" height="6" rx="3" fill="var(--border)" />

          <rect x="284" y="334" width="72" height="8" rx="4" fill="var(--primary)" fillOpacity="0.4" />
          <rect x="284" y="349" width="48" height="6" rx="3" fill="var(--border)" />

          {/* Geometric progression columns on the right */}
          <rect x="386" y="346" width="8" height="14" rx="2" fill="var(--border-strong)" />
          <rect x="400" y="339" width="8" height="21" rx="2" fill="var(--primary)" fillOpacity="0.55" />
          <rect x="414" y="333" width="8" height="27" rx="2" fill="var(--primary)" />
          <rect x="428" y="328" width="8" height="32" rx="2" fill="var(--success)" />
        </svg>
      </div>
    </div>
  );
}
