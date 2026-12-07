/**
 * Abstract geometric CSS/SVG illustration representing a structured
 * rotating savings circle, member nodes, and transparent cycle cadence.
 * Contains strictly abstract geometry—no stock numbers or fake content.
 */
export function HeroIllustration() {
  const memberAngles = [0, 45, 90, 135, 180, 225, 270, 315];
  const centerX = 240;
  const centerY = 165;
  const ringRadius = 104;

  return (
    <div
      className="relative w-full rounded-xl border border-slate-200 bg-surface-subtle p-5 sm:p-7 shadow-card overflow-hidden"
      aria-hidden="true"
    >
      {/* Subtle architectural background grid */}
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(148, 163, 184, 0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.14) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      <div className="relative">
        {/* Top abstract chrome bar */}
        <div className="mb-5 flex items-center justify-between border-b border-slate-200/80 pb-3.5">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-brand-700/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-accent-600/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          </div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-16 rounded-full bg-slate-200" />
            <span className="h-2 w-8 rounded-full bg-accent-200" />
          </div>
        </div>

        {/* Abstract Rotating Savings Diagram SVG */}
        <svg
          viewBox="0 0 480 390"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-auto"
        >
          <defs>
            <linearGradient id="apnaArcNavy" x1="120" y1="60" x2="360" y2="270" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0B3B8C" />
              <stop offset="100%" stopColor="#1D4ED8" />
            </linearGradient>
            <linearGradient id="apnaArcEmerald" x1="150" y1="260" x2="330" y2="80" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#059669" />
              <stop offset="100%" stopColor="#34D399" />
            </linearGradient>
          </defs>

          {/* Outer reference circle */}
          <circle
            cx={centerX}
            cy={centerY}
            r="130"
            stroke="#E2E8F0"
            strokeWidth="1"
          />

          {/* Slow rotating dashed cadence orbit */}
          <g className="hero-orbit-slow" style={{ transformOrigin: `${centerX}px ${centerY}px` }}>
            <circle
              cx={centerX}
              cy={centerY}
              r="118"
              stroke="#CBD5E1"
              strokeWidth="1.25"
              strokeDasharray="5 7"
            />
          </g>

          {/* Primary rotating pool arcs */}
          <path
            d="M 240 61 A 104 104 0 0 1 344 165"
            stroke="url(#apnaArcEmerald)"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path
            d="M 344 165 A 104 104 0 1 1 240 61"
            stroke="url(#apnaArcNavy)"
            strokeWidth="2.5"
            strokeOpacity="0.28"
          />

          {/* Inner concentric ring */}
          <circle
            cx={centerX}
            cy={centerY}
            r="64"
            fill="#FFFFFF"
            stroke="#E2E8F0"
            strokeWidth="1.25"
          />
          <circle
            cx={centerX}
            cy={centerY}
            r="46"
            fill="#EEF4FF"
            stroke="#BFD5FE"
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
                  stroke={isHighlighted ? '#059669' : '#CBD5E1'}
                  strokeWidth={isHighlighted ? '1.5' : '1'}
                  strokeOpacity={isHighlighted ? '0.65' : '0.8'}
                />
                <circle
                  cx={nx}
                  cy={ny}
                  r={idx === 1 ? '11' : '8'}
                  fill={idx === 1 ? '#059669' : isHighlighted ? '#0B3B8C' : '#FFFFFF'}
                  stroke={idx === 1 ? '#047857' : isHighlighted ? '#0B3B8C' : '#94A3B8'}
                  strokeWidth="2"
                />
                {idx === 1 && (
                  <circle cx={nx} cy={ny} r="3.5" fill="#FFFFFF" />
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
            fill="#0B3B8C"
          />
          <path
            d={`M ${centerX} ${centerY - 9} A 9 9 0 0 1 ${centerX + 9} ${centerY}`}
            stroke="#34D399"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <path
            d={`M ${centerX} ${centerY + 9} A 9 9 0 0 1 ${centerX - 9} ${centerY}`}
            stroke="#FFFFFF"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <circle cx={centerX} cy={centerY} r="3" fill="#FFFFFF" />

          {/* Lower abstract structured ledger geometry */}
          <rect
            x="24"
            y="314"
            width="432"
            height="62"
            rx="12"
            fill="#FFFFFF"
            stroke="#E2E8F0"
            strokeWidth="1.25"
          />

          {/* Abstract cadence bars (equal rhythm, no fake numbers) */}
          <rect x="44" y="334" width="76" height="8" rx="4" fill="#0B3B8C" fillOpacity="0.85" />
          <rect x="44" y="349" width="52" height="6" rx="3" fill="#CBD5E1" />

          <rect x="160" y="334" width="62" height="8" rx="4" fill="#059669" fillOpacity="0.85" />
          <rect x="160" y="349" width="84" height="6" rx="3" fill="#E2E8F0" />

          <rect x="284" y="334" width="72" height="8" rx="4" fill="#0B3B8C" fillOpacity="0.35" />
          <rect x="284" y="349" width="48" height="6" rx="3" fill="#E2E8F0" />

          {/* Geometric progression columns on the right */}
          <rect x="386" y="346" width="8" height="14" rx="2" fill="#CBD5E1" />
          <rect x="400" y="339" width="8" height="21" rx="2" fill="#93B8FD" />
          <rect x="414" y="333" width="8" height="27" rx="2" fill="#0B3B8C" />
          <rect x="428" y="328" width="8" height="32" rx="2" fill="#059669" />
        </svg>
      </div>
    </div>
  );
}
