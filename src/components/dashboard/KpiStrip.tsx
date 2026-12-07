import type { ExecutiveKpis } from '../../domain/types';

export function KpiStrip({ kpis }: { kpis: ExecutiveKpis }) {
  return (
    <section aria-label="Executive Supply Chain Metrics">
      <div className="grid grid-cols-1 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-600">Predicted Stockouts (&le;7d)</p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-red-700">
            {kpis.predictedStockoutsUnder7d}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Across {kpis.criticalFacilitiesCount}{' '}
            {kpis.criticalFacilitiesCount === 1 ? 'facility' : 'facilities'}
          </p>
        </div>

        <div className="p-5 sm:border-t sm:border-slate-200 lg:border-t-0">
          <p className="text-xs font-medium text-slate-600">Units Saved from Expiry</p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-teal-800">
            {kpis.unitsSavedFromExpiry}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Of {kpis.unitsAtExpiryRisk} total units at FEFO risk
          </p>
        </div>

        <div className="p-5 sm:border-t sm:border-slate-200 lg:border-t-0">
          <p className="text-xs font-medium text-slate-600">Pending Transfer Proposals</p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-slate-900">
            {kpis.pendingTransferProposals}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {kpis.approvedTransfersCount} approved in audit trail
          </p>
        </div>

        <div className="p-5 sm:border-t sm:border-slate-200 lg:border-t-0">
          <p className="text-xs font-medium text-slate-600">Estimated Procurement Savings</p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-emerald-700">
            ${kpis.estimatedProcurementSavingsUsd.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-slate-600">Via internal surplus redistribution</p>
        </div>
      </div>
    </section>
  );
}
