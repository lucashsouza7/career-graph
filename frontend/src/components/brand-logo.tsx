"use client";

interface BrandLogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

export function BrandLogo({
  size = 32,
  showWordmark = false,
  className = "",
}: BrandLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 128 128"
        width={size}
        height={size}
        aria-hidden={showWordmark ? "true" : undefined}
        role={showWordmark ? undefined : "img"}
        aria-label={showWordmark ? undefined : "CareerGraph"}
        className="shrink-0"
      >
        <rect x="6" y="6" width="116" height="116" rx="26" fill="#0E7490" />
        <rect
          x="8.5"
          y="8.5"
          width="111"
          height="111"
          rx="23.5"
          fill="none"
          stroke="#22D3EE"
          strokeOpacity="0.35"
          strokeWidth="3"
        />
        <rect x="34" y="22" width="60" height="84" rx="10" fill="#F8FAFC" />
        <line
          x1="46"
          y1="38"
          x2="76"
          y2="38"
          stroke="#94A3B8"
          strokeOpacity="0.55"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <line
          x1="46"
          y1="52"
          x2="66"
          y2="52"
          stroke="#94A3B8"
          strokeOpacity="0.45"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d="M 26 90 Q 66 88 98 38"
          fill="none"
          stroke="#0E7490"
          strokeWidth="20"
          strokeLinecap="round"
        />
        <circle cx="26" cy="90" r="13.5" fill="#0E7490" />
        <circle cx="98" cy="38" r="15.5" fill="#0E7490" />
        <path
          d="M 26 90 Q 66 88 98 38"
          fill="none"
          stroke="#22D3EE"
          strokeWidth="10.4"
          strokeLinecap="round"
        />
        <circle cx="26" cy="90" r="9.8" fill="#22D3EE" />
        <circle cx="98" cy="38" r="12" fill="#22D3EE" />
        <circle cx="98" cy="38" r="4.5" fill="#FFFFFF" />
      </svg>
      {showWordmark && (
        <span className="font-display text-[15px] font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
          CareerGraph
        </span>
      )}
    </span>
  );
}
