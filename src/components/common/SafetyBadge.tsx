import React from 'react';
import { ShieldCheck, AlertTriangle, Lock } from 'lucide-react';

export type SafetyLevel = 'safe' | 'review' | 'protected';

interface SafetyBadgeProps {
  level: SafetyLevel;
  label?: string;
}

const CONFIG: Record<
  SafetyLevel,
  {
    defaultLabel: string;
    classes: string;
    icon: React.ElementType;
    dot: string;
  }
> = {
  safe: {
    defaultLabel: 'Safe to Clean',
    classes: 'bg-success/15 text-success border-success/30',
    icon: ShieldCheck,
    dot: 'bg-success',
  },
  review: {
    defaultLabel: 'Review First',
    classes: 'bg-warning/15 text-warning border-warning/30',
    icon: AlertTriangle,
    dot: 'bg-warning',
  },
  protected: {
    defaultLabel: 'Protected',
    classes: 'bg-surface-raised text-text-muted border-border',
    icon: Lock,
    dot: 'bg-text-muted',
  },
};

/**
 * Plain-English traffic-light safety indicator used across Cleora cards.
 */
export const SafetyBadge: React.FC<SafetyBadgeProps> = ({ level, label }) => {
  const cfg = CONFIG[level];
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md border whitespace-nowrap shrink-0 ${cfg.classes}`}
    >
      <Icon className="w-3 h-3 shrink-0" />
      <span>{label || cfg.defaultLabel}</span>
    </span>
  );
};
