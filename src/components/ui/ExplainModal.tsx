import { useEffect, useRef } from 'react';
import { ArrowRight, X } from 'lucide-react';
import type { PriorityActionItem } from '../../domain/types';

interface ExplainModalProps {
  item: PriorityActionItem | null;
  onClose: () => void;
  onNavigateToAction: (item: PriorityActionItem) => void;
}

export function ExplainModal({
  item,
  onClose,
  onNavigateToAction,
}: ExplainModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!item) return;
    closeButtonRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="explain-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="text-xs font-medium text-teal-800">
              Deterministic Causal Explanation
            </p>
            <h2
              id="explain-modal-title"
              className="mt-1 text-lg font-semibold text-slate-900"
            >
              {item.causalTelemetry.headline}
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close explanation dialog"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <h3 className="text-xs font-semibold text-slate-700">
              Decision Summary
            </h3>
            <p className="mt-1 text-sm font-medium text-slate-900">{item.title}</p>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h3 className="text-xs font-semibold text-slate-700">
              Causal Telemetry & Verification Factors
            </h3>
            <ul className="mt-2 space-y-2.5 text-sm leading-relaxed text-slate-700">
              {item.causalTelemetry.factors.map((factor, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="mt-0.5 font-mono text-xs font-semibold text-teal-800">
                    0{idx + 1}.
                  </span>
                  <span>{factor}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h3 className="text-xs font-semibold text-slate-700">
              Projected Operational Impact
            </h3>
            <p className="mt-1 text-sm text-slate-800">
              {item.causalTelemetry.expectedImpact}
            </p>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h3 className="text-xs font-semibold text-slate-700">
              Verified Data Citations
            </h3>
            <p className="mt-1 font-mono text-xs text-slate-600">
              {item.causalTelemetry.citations.join('  ·  ')}
            </p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigateToAction(item);
              onClose();
            }}
            className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
          >
            <span>
              {item.type === 'TRANSFER'
                ? 'Review in Redistribution Hub'
                : item.type === 'EXPIRY'
                  ? 'Open Expiry Watchlist'
                  : item.type === 'PROCUREMENT'
                    ? 'Open Procurement Planner'
                    : 'Inspect Depletion Curve'}
            </span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
