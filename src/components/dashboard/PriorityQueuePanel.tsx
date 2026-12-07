import { ArrowRight, Info } from 'lucide-react';
import type { PriorityActionItem } from '../../domain/types';
import { RiskIndicator } from '../ui/RiskIndicator';

interface PriorityQueuePanelProps {
  items: readonly PriorityActionItem[];
  spanClass?: string;
  onExplainAction: (item: PriorityActionItem) => void;
  onReviewTransfer: (transferId?: string) => void;
}

export function PriorityQueuePanel({
  items,
  spanClass = '',
  onExplainAction,
  onReviewTransfer,
}: PriorityQueuePanelProps) {
  return (
    <section
      aria-labelledby="priority-queue-heading"
      className={`rounded-lg border border-slate-200 bg-white ${spanClass}`}
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div>
          <h2 id="priority-queue-heading" className="text-base font-semibold text-slate-900">
            Action Priority Queue
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Ranked interventions generated from live stockout, FEFO expiry, and redistribution
            constraints.
          </p>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="p-8 text-center">
          <p className="text-sm font-medium text-slate-900">
            All immediate stockout and expiry interventions are resolved.
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Use the What-If Simulator to stress-test demand spikes or supplier delays.
          </p>
        </div>
      ) : (
        <ol className="divide-y divide-slate-200">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span className="font-mono font-semibold text-slate-800">0{item.rank}.</span>
                  <RiskIndicator
                    level={item.severity === 'CRITICAL' ? 'CRITICAL' : 'WARNING'}
                    compact
                  />
                  <span aria-hidden="true">·</span>
                  <span>{item.type}</span>
                </div>
                <p className="mt-1 text-sm font-semibold text-slate-900">{item.title}</p>
                <p className="mt-0.5 text-xs text-slate-600">{item.summary}</p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => onExplainAction(item)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Explain Decision</span>
                </button>
                {item.type === 'TRANSFER' && (
                  <button
                    type="button"
                    onClick={() => onReviewTransfer(item.relatedTransferId)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
                  >
                    <span>Review Transfer</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
