import React from 'react';
import { formatBytes } from '../../lib/format/bytes';

export interface StorageSegment {
  id: string;
  label: string;
  value: number; // in bytes
  color: string;
}

interface StorageRingProps {
  totalBytes: number;
  segments: StorageSegment[];
  size?: number;
  strokeWidth?: number;
  centerTitle?: string;
  centerSubtitle?: string;
}

export const StorageRing: React.FC<StorageRingProps> = ({
  totalBytes,
  segments,
  size = 200,
  strokeWidth = 22,
  centerTitle,
  centerSubtitle,
}) => {
  const center = size / 2;
  const radius = center - strokeWidth;
  const circumference = 2 * Math.PI * radius;

  // Compute accumulated segments
  let accumulatedPercent = 0;
  const renderSegments = segments
    .filter((s) => s.value > 0)
    .map((seg) => {
      const percent = totalBytes > 0 ? (seg.value / totalBytes) * 100 : 0;
      const strokeDashoffset = circumference - (circumference * percent) / 100;
      const rotation = (accumulatedPercent / 100) * 360 - 90;
      accumulatedPercent += percent;

      return {
        ...seg,
        percent,
        strokeDashoffset,
        rotation,
      };
    });

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      {/* SVG Donut */}
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="transform">
          {/* Background circle */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="transparent"
            stroke="var(--color-surface-raised)"
            strokeWidth={strokeWidth}
          />
          {/* Segments */}
          {renderSegments.map((seg) => (
            <circle
              key={seg.id}
              cx={center}
              cy={center}
              r={radius}
              fill="transparent"
              stroke={seg.color}
              strokeWidth={strokeWidth}
              strokeDasharray={circumference}
              strokeDashoffset={seg.strokeDashoffset}
              style={{
                transformOrigin: `${center}px ${center}px`,
                transform: `rotate(${seg.rotation}deg)`,
                transition: 'stroke-dashoffset 0.5s ease, stroke 0.2s ease',
              }}
              strokeLinecap="round"
            />
          ))}
        </svg>

        {/* Center label */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 pointer-events-none">
          <span className="text-xs text-text-muted font-medium truncate max-w-full">
            {centerSubtitle || 'Total Storage'}
          </span>
          <span className="text-base font-bold text-text truncate max-w-full">
            {centerTitle || formatBytes(totalBytes)}
          </span>
        </div>
      </div>

      {/* Legend */}
      <div className="space-y-2.5 flex-1 min-w-[200px]">
        {segments.map((seg) => {
          const pct = totalBytes > 0 ? Math.round((seg.value / totalBytes) * 100) : 0;
          return (
            <div key={seg.id} className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 truncate">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="text-text font-medium truncate">{seg.label}</span>
              </div>
              <div className="flex items-center gap-2 text-right shrink-0">
                <span className="font-mono text-text-muted">{formatBytes(seg.value)}</span>
                <span className="font-semibold text-text w-8">{pct}%</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

