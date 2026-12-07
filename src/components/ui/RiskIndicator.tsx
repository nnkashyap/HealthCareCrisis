import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  PackagePlus,
  ShieldAlert,
} from 'lucide-react';
import type { ExpiryAction, RiskLevel } from '../../domain/types';

/**
 * Accessible non-color-only risk tier indicator (paired icon + explicit label).
 * Rendered cleanly without pill capsule enclosures.
 */
export function RiskIndicator({
  level,
  compact = false,
}: {
  level: RiskLevel;
  compact?: boolean;
}) {
  const config: Record<
    RiskLevel,
    { label: string; textClass: string; Icon: typeof AlertTriangle }
  > = {
    CRITICAL: {
      label: 'CRITICAL',
      textClass: 'text-red-700',
      Icon: AlertTriangle,
    },
    WARNING: {
      label: 'WARNING',
      textClass: 'text-amber-700',
      Icon: Clock,
    },
    HEALTHY: {
      label: 'HEALTHY',
      textClass: 'text-emerald-700',
      Icon: CheckCircle2,
    },
    SURPLUS: {
      label: 'SURPLUS',
      textClass: 'text-sky-800',
      Icon: PackagePlus,
    },
  };

  const { label, textClass, Icon } = config[level];
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono font-semibold tracking-tight whitespace-nowrap ${
        compact ? 'text-[11px]' : 'text-xs'
      } ${textClass}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

/**
 * Accessible non-color-only expiry disposition indicator.
 */
export function ExpiryActionIndicator({ action }: { action: ExpiryAction }) {
  const config: Record<
    ExpiryAction,
    { label: string; textClass: string; Icon: typeof AlertTriangle }
  > = {
    QUARANTINE_RETURN: {
      label: 'Quarantine / Return',
      textClass: 'text-red-700',
      Icon: ShieldAlert,
    },
    REDISTRIBUTE_IMMEDIATELY: {
      label: 'Redistribute Immediately',
      textClass: 'text-amber-800',
      Icon: ArrowRightLeft,
    },
    PRIORITIZE_FEFO: {
      label: 'Prioritize FEFO',
      textClass: 'text-sky-800',
      Icon: Clock,
    },
    MONITOR: {
      label: 'Monitor Normally',
      textClass: 'text-slate-600',
      Icon: CheckCircle2,
    },
  };

  const { label, textClass, Icon } = config[action];
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${textClass}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
