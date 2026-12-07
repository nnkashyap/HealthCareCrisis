import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { ExpiryAction, IntelligenceSnapshot } from '../../domain/types';
import { ExpiryActionIndicator } from '../ui/RiskIndicator';

interface ExpiryViewProps {
  snapshot: IntelligenceSnapshot;
  onJumpToTransfers: () => void;
}

type FilterOption = 'ALL' | ExpiryAction;

export function ExpiryView({ snapshot, onJumpToTransfers }: ExpiryViewProps) {
  const [filterAction, setFilterAction] = useState<FilterOption>('ALL');
  const [rawSearch, setRawSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(rawSearch.trim().toLowerCase()), 180);
    return () => window.clearTimeout(timer);
  }, [rawSearch]);

  const filteredBatches = useMemo(() => {
    return snapshot.expiryWatchlist.filter((batch) => {
      if (filterAction !== 'ALL' && batch.recommendedAction !== filterAction) return false;
      if (debouncedSearch.length > 0) {
        const hay = `${batch.batchId} ${batch.medicineName} ${batch.facilityName}`.toLowerCase();
        if (!hay.includes(debouncedSearch)) return false;
      }
      return true;
    });
  }, [snapshot.expiryWatchlist, filterAction, debouncedSearch]);

  const totalAtRiskValue = useMemo(
    () => Math.round(filteredBatches.reduce((acc, b) => acc + b.atRiskValueUsd, 0) * 100) / 100,
    [filteredBatches]
  );

  const totalAtRiskUnits = useMemo(
    () => Math.round(filteredBatches.reduce((acc, b) => acc + b.atRiskExpiryUnits, 0) * 10) / 10,
    [filteredBatches]
  );

  const filterButtons: { id: FilterOption; label: string }[] = [
    { id: 'ALL', label: 'All Batches' },
    { id: 'REDISTRIBUTE_IMMEDIATELY', label: 'Redistribute' },
    { id: 'PRIORITIZE_FEFO', label: 'FEFO Priority' },
    { id: 'QUARANTINE_RETURN', label: 'Quarantine' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Expiry Intelligence &amp; FEFO Watchlist
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            First-Expired, First-Out sequential batch depletion simulation detecting unused expiry
            waste before write-off.
          </p>
        </div>

        <div className="flex items-center gap-6 font-mono text-xs tabular-nums text-slate-700">
          <div>
            <span className="text-slate-600">At-Risk Units: </span>
            <span className="font-semibold text-amber-800">{totalAtRiskUnits}u</span>
          </div>
          <div>
            <span className="text-slate-600">Exposure Value: </span>
            <span className="font-semibold text-red-700">${totalAtRiskValue.toLocaleString()}</span>
          </div>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1"
          role="group"
          aria-label="Filter batches by disposition action"
        >
          {filterButtons.map((btn) => {
            const active = filterAction === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilterAction(btn.id)}
                aria-pressed={active}
                className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <label htmlFor="expiry-search" className="sr-only">
            Search batches by ID, medicine, or facility
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600"
            aria-hidden="true"
          />
          <input
            id="expiry-search"
            type="search"
            value={rawSearch}
            onChange={(e) => setRawSearch(e.target.value)}
            placeholder="Filter batch ID, medicine, facility..."
            className="min-h-[40px] w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-500"
          />
        </div>
      </div>

      {/* Batch Table */}
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        {filteredBatches.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-slate-900">
              No batches match the active filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setFilterAction('ALL');
                setRawSearch('');
              }}
              className="mt-3 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <table className="w-full border-collapse text-left text-sm">
            <caption className="sr-only">
              FEFO batch expiry watchlist sorted by operational urgency
            </caption>
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                <th scope="col" className="px-4 py-3">
                  Batch ID
                </th>
                <th scope="col" className="px-4 py-3">
                  Medicine &amp; Facility
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Expiry Date
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Batch Qty
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Est. Consumed
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  At-Risk Waste
                </th>
                <th scope="col" className="px-4 py-3">
                  Recommended Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredBatches.map((batch) => (
                <tr key={batch.batchId} className="hover:bg-slate-50/70 transition-colors">
                  <th
                    scope="row"
                    className="px-4 py-3.5 align-top font-mono text-xs font-semibold text-slate-900 whitespace-nowrap"
                  >
                    {batch.batchId}
                  </th>
                  <td className="px-4 py-3.5 align-top">
                    <p className="font-medium text-slate-900">{batch.medicineName}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{batch.facilityName}</p>
                  </td>
                  <td className="px-4 py-3.5 align-top text-right font-mono text-xs tabular-nums whitespace-nowrap">
                    <p className="font-medium text-slate-900">{batch.expiryDate}</p>
                    <p
                      className={`mt-0.5 ${
                        batch.daysUntilExpiry <= 7
                          ? 'font-semibold text-red-700'
                          : batch.daysUntilExpiry <= 30
                            ? 'font-semibold text-amber-800'
                            : 'text-slate-500'
                      }`}
                    >
                      {batch.daysUntilExpiry <= 0 ? 'Expired' : `${batch.daysUntilExpiry}d left`}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 align-top text-right font-mono text-xs tabular-nums text-slate-900">
                    {batch.quantity}
                  </td>
                  <td className="px-4 py-3.5 align-top text-right font-mono text-xs tabular-nums text-slate-600">
                    {batch.projectedConsumedUnits}
                  </td>
                  <td className="px-4 py-3.5 align-top text-right font-mono text-xs tabular-nums whitespace-nowrap">
                    <p
                      className={
                        batch.atRiskExpiryUnits > 0
                          ? 'font-semibold text-red-700'
                          : 'text-slate-500'
                      }
                    >
                      {batch.atRiskExpiryUnits}u
                    </p>
                    {batch.atRiskValueUsd > 0 && (
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        ${batch.atRiskValueUsd.toLocaleString()}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3.5 align-top">
                    <ExpiryActionIndicator action={batch.recommendedAction} />
                    <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-600">
                      {batch.actionReason}
                    </p>
                    {batch.recommendedAction === 'REDISTRIBUTE_IMMEDIATELY' && (
                      <button
                        type="button"
                        onClick={onJumpToTransfers}
                        className="mt-1.5 text-xs font-semibold text-teal-800 underline underline-offset-2 hover:text-teal-900"
                      >
                        Review Transfer Proposal
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
