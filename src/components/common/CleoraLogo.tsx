import React from 'react';
import { useAppStore } from '../../stores/appStore';

interface CleoraLogoProps {
  size?: number;
  className?: string;
}

/**
 * High-contrast, geometric Cleora emblem built directly on the brand palette:
 * - Light mode: Aegean Teal (#006D77), Seafoam (#83C5BE), Warm Peach (#FFDDD2)
 * - Dark mode:  Brushed Silver (#ADB5BD), Graphite (#495057), Slate (#343A40)
 * Accent spark uses Cleora's signature Gold (#FFBA08) & Safe Pine (#344E41).
 */
export const CleoraLogo: React.FC<CleoraLogoProps> = ({ size = 42, className = '' }) => {
  const resolvedTheme = useAppStore((s) => s.resolvedTheme);
  const isDark = resolvedTheme === 'dark';
  const uid = React.useId().replace(/:/g, '');

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Cleora Logo"
      className={`shrink-0 drop-shadow-md ${className}`}
    >
      <defs>
        <linearGradient id={`bg-${uid}`} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          {isDark ? (
            <>
              <stop offset="0%" stopColor="#6C757D" />
              <stop offset="52%" stopColor="#495057" />
              <stop offset="100%" stopColor="#2B3035" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#0E8894" />
              <stop offset="55%" stopColor="#006D77" />
              <stop offset="100%" stopColor="#004950" />
            </>
          )}
        </linearGradient>

        <linearGradient id={`sheen-${uid}`} x1="8" y1="4" x2="40" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity={isDark ? 0.32 : 0.36} />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>

        <linearGradient id={`ring-${uid}`} x1="14" y1="12" x2="50" y2="52" gradientUnits="userSpaceOnUse">
          {isDark ? (
            <>
              <stop offset="0%" stopColor="#F8F9FA" />
              <stop offset="65%" stopColor="#ADB5BD" />
              <stop offset="100%" stopColor="#83C5BE" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="60%" stopColor="#FFDDD2" />
              <stop offset="100%" stopColor="#83C5BE" />
            </>
          )}
        </linearGradient>
      </defs>

      {/* Rounded glass squircle container */}
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="16"
        fill={`url(#bg-${uid})`}
        stroke={isDark ? 'rgba(248, 249, 250, 0.35)' : 'rgba(131, 197, 190, 0.85)'}
        strokeWidth="2"
      />

      {/* Specular glass top highlight */}
      <path
        d="M18 4H46C53.732 4 60 10.268 60 18V22C45 27 24 27 4 22V18C4 10.268 10.268 4 18 4Z"
        fill={`url(#sheen-${uid})`}
      />

      {/* Inner subtle storage track ring */}
      <circle
        cx="32"
        cy="32"
        r="19"
        stroke={isDark ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.18)'}
        strokeWidth="3.5"
      />

      {/* Bold geometric "C" storage arc */}
      <path
        d="M44.8 20.6A17.2 17.2 0 1 0 44.8 43.4"
        stroke={`url(#ring-${uid})`}
        strokeWidth="6.8"
        strokeLinecap="round"
      />

      {/* Inner safe-sector sweep (#344E41 / #83C5BE contrast accent) */}
      <path
        d="M32 21.5A10.5 10.5 0 0 0 21.5 32"
        stroke={isDark ? '#83C5BE' : '#83C5BE'}
        strokeWidth="3.2"
        strokeLinecap="round"
        opacity="0.92"
      />

      {/* Precision center disk spindle + gold beacon (#FFBA08) */}
      <circle
        cx="32"
        cy="32"
        r="4.2"
        fill={isDark ? '#F8F9FA' : '#FFFFFF'}
      />
      <circle
        cx="46.5"
        cy="32"
        r="4.2"
        fill="#FFBA08"
        stroke={isDark ? '#343A40' : '#004950'}
        strokeWidth="1.6"
      />
    </svg>
  );
};
