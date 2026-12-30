import { useId } from "react";

// FixHub logo mark: a phone outline with a wrench across it, on a
// theme-accent gradient tile. The tile carries its own background so
// the mark reads on light and dark pages, favicons, and app icons.
// Static copies of the same mark: public/favicon.svg, PWA icons in
// public/branding/, Android mipmap + iOS AppIcon assets.
export function FixHubMark({ size = 40, className = "", title = "FixHub Isabela" }) {
  const gradientId = useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label={title}
      className={className}
      style={{ flexShrink: 0, display: "block" }}
    >
      <defs>
        <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--fx-acc1, #38bdf8)" />
          <stop offset="55%" stopColor="var(--fx-acc2, #1d4ed8)" />
          <stop offset="100%" stopColor="var(--fx-acc3, #0a1a38)" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${gradientId})`} />
      <rect x="1" y="1" width="62" height="62" rx="15" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.5" />
      {/* phone */}
      <rect x="15" y="11" width="25" height="42" rx="7" fill="rgba(2,6,23,0.30)" stroke="#ffffff" strokeWidth="4" />
      <circle cx="27.5" cy="17.5" r="2" fill="#ffffff" />
      <rect x="22" y="46" width="11" height="3.4" rx="1.7" fill="#ffffff" opacity="0.9" />
      {/* wrench, diagonal across the phone's lower right */}
      <g transform="translate(25 23) scale(1.45)">
        <path
          d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"
          fill="#ffffff"
          stroke="rgba(2,6,23,0.35)"
          strokeWidth="0.7"
          strokeLinejoin="round"
        />
      </g>
      {/* spark */}
      <path d="M50 10l1.6 4.2L56 15.8l-4.4 1.6L50 21.6l-1.6-4.2L44 15.8l4.4-1.6z" fill="#ffd166" />
    </svg>
  );
}

// Mark + wordmark lockup. `compact` drops the ISABELA line for tight
// headers; the wordmark follows the active theme's text/accent colors.
export default function FixHubLogo({ size = 40, compact = false, subtitle = "" }) {
  return (
    <span className="fx-logo">
      <FixHubMark size={size} />
      <span className="fx-logo-text">
        <span className="fx-wordmark">
          Fix<span className="fx-wordmark-accent">Hub</span>
          {compact ? null : <span className="fx-wordmark-place"> Isabela</span>}
        </span>
        {subtitle ? <span className="fx-logo-sub">{subtitle}</span> : null}
      </span>
    </span>
  );
}
