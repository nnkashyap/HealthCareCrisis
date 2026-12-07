import { useMemo, useState } from 'react';
import type { IntelligenceSnapshot } from '../../domain/types';

interface ProcurementViewProps {
  snapshot: IntelligenceSnapshot;
}

export function ProcurementView({ snapshot }: ProcurementViewProps) {
  const [onlyReorders, setOnlyReorders] = useState(false);

  const summary = useMemo(() => {
    let withoutRedist = 0;
    let withRedist = 0;
    let totalSavings = 0;
    let reorderLines = 0;

    for (const row of snapshot.procurementPlan) {
      withoutRedist += row.costWithoutRedistributionUsd;
      withRedist += row.estimatedOrderCostUsd;
      totalSavings += row.savingsFromRedistributionUsd;
      if (row.needsReorder) reorderLines += 1;
    }

    return {
      withoutRedist: Math.round(withoutRedist * 100) / 100,
      withRedist: Math.round(withRedist * 100) / 100,
      totalSavings: Math.round(totalSavings * 100) / 100,
      reorderLines,
    };
  }, [snapshot.procurementPlan]);

  const rows = useMemo(
    () =>
      onlyReorders
        ? snapshot.procurementPlan.filter(
            (r) => r.needsReorder || r.savingsFromRedistributionUsd > 0
          )
        : snapshot.procurementPlan,
    [snapshot.procurementPlan, onlyReorders]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Intelligent Procurement Planner
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Statistical Reorder Points (95% service level, Z = 1.65) calculated net of internal
            transfers and FEFO expiry deductions.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={onlyReorders}
            onChange={(e) => setOnlyReorders(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 accent-teal-700"
          />
          <span>Show active reorder / savings lines only</span>
        </label>
      </div>

      {/* Cost Comparison Strip */}
      <section aria-label="Procurement Budget Comparison">
        <div className="grid grid-cols-1 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="p-5">
            <p className="text-xs font-medium text-slate-600">Cost Without Redistribution</p>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-700">
              ${summary.withoutRedist.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              External orders if shortages were solved solely via suppliers
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-600">Net Order Cost With MedBridge</p>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
              ${summary.withRedist.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {summary.reorderLines} facility-medicine lines currently below ROP
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-600">
              Procurement Cost Saved via Redistribution
            </p>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-emerald-700">
              ${summary.totalSavings.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Plus $
              {Math.max(
                0,
                Math.round(
                  (snapshot.kpis.estimatedProcurementSavingsUsd - summary.totalSavings) * 100
                ) / 100
              ).toLocaleString()}{' '}
              already realized from approved transfers
            </p>
          </div>
        </div>
      </section>

      {/* Procurement Table */}
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">
            Facility and medicine reorder point calculations and recommended net purchase orders
          </caption>
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
              <th scope="col" className="px-4 py-3">
                Facility &amp; Medicine
              </th>
              <th scope="col" className="px-4 py-3 text-right">
                Usable
              </th>
              <th scope="col" className="px-4 py-3 text-right">
                Net Transfers
              </th>
              <th scope="col" className="px-4 py-3 text-right">
                Expiring
              </th>
              <th scope="col" className="px-4 py-3 text-right">
                Net Effective
              </th>
              <th scope="col" className="px-4 py-3 text-right">
                ROP (Lead)
              </th>
              <th scope="col" className="px-4 py-3 text-right">
                Recommended PO
              </th>
              <th scope="col" className="px-4 py-3 text-right">
                Savings
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((row) => {
              const netTransfer = row.incomingTransferUnits - row.outgoingTransferUnits;
              return (
                <tr
                  key={`${row.facilityId}-${row.medicineId}`}
                  className="hover:bg-slate-50/70 transition-colors"
                >
                  <th scope="row" className="px-4 py-3.5 align-top font-normal">
                    <p className="font-medium text-slate-900">{row.medicineName}</p>
                    <p className="mt-0.5 text-xs text-slate-600">{row.facilityName}</p>
                  </th>
                  <td className="px-4 py-3.5 align-top text-right font-mono text-xs tabular-nums text-slate-700">
                    {row.usableStock}
                  </td>
                  <td className="px-4 py-3.5 align-top text-right font-mono text-xs tabular-nums">
                    <span
                      className={
                        netTransfer > 0
                          ? 'font-semibold text-emerald-700'
                          : netTransfer < 0
                            ? 'text-sky-800'
                            : 'text-slate-600'
                      }
                    >
                      {netTransfer > 0 ? `+${netTransfer}` : netTransfer}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 align-top text-right font-mono text-xs tabular-nums text-amber-800">
                    {row.expiringBeforeUseUnits > 0 ? `-${row.expiringBeforeUseUnits}` : '0'}
                  </td>
                  <td className="px-4 py-3.5 align-top text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                    {row.netEffectiveStock}
                  </td>
                  <td className="px-4 py-3.5 align-top text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                    {row.reorderPoint}u{' '}
                    <span className="text-slate-600">({row.supplierLeadTimeDays}d)</span>
                  </td>
                  <td className="px-4 py-3.5 align-top text-right font-mono text-xs tabular-nums whitespace-nowrap">
                    {row.needsReorder ? (
                      <div>
                        <p className="font-semibold text-red-700">
                          Order {row.recommendedOrderQty}u
                        </p>
                        <p className="text-[11px] text-slate-600">
                          ${row.estimatedOrderCostUsd.toLocaleString()}
                        </p>
                      </div>
                    ) : (
                      <span className="text-emerald-700">No PO Needed</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 align-top text-right font-mono text-xs tabular-nums whitespace-nowrap">
                    {row.savingsFromRedistributionUsd > 0 ? (
                      <span className="font-semibold text-emerald-700">
                        ${row.savingsFromRedistributionUsd.toLocaleString()}
                      </span>
                    ) : (
                      <span className="text-slate-600">$0</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
