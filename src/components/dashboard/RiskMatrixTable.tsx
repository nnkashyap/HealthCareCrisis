import { Snowflake } from 'lucide-react';
import type { Facility, Medicine, StockoutForecast } from '../../domain/types';
import { RiskIndicator } from '../ui/RiskIndicator';

interface RiskMatrixTableProps {
  facilities: readonly Facility[];
  medicines: readonly Medicine[];
  forecasts: readonly StockoutForecast[];
  onInspectCell: (facilityId: string, medicineId: string) => void;
}

export function RiskMatrixTable({
  facilities,
  medicines,
  forecasts,
  onInspectCell,
}: RiskMatrixTableProps) {
  const forecastLookup = new Map<string, StockoutForecast>();
  for (const fc of forecasts) {
    forecastLookup.set(`${fc.facilityId}::${fc.medicineId}`, fc);
  }

  return (
    <section
      aria-labelledby="risk-matrix-heading"
      className="rounded-lg border border-slate-200 bg-white"
    >
      <div className="flex flex-col gap-2 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="risk-matrix-heading" className="text-base font-semibold text-slate-900">
            Network Risk Matrix
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Usable stock, Days of Stock (DoS), and non-color-only risk tier. Select any cell to
            inspect its 14-day depletion curve.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
          <RiskIndicator level="CRITICAL" compact />
          <RiskIndicator level="WARNING" compact />
          <RiskIndicator level="HEALTHY" compact />
          <RiskIndicator level="SURPLUS" compact />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">
            Facility by Medicine usable inventory, days of stock remaining, and risk tier
          </caption>
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
              <th scope="col" className="min-w-[200px] px-5 py-3">
                Medicine
              </th>
              {facilities.map((fac) => (
                <th key={fac.id} scope="col" className="min-w-[175px] px-4 py-3">
                  <div className="flex items-center gap-1.5">
                    <span>{fac.shortName}</span>
                    {!fac.hasColdChainStorage && (
                      <span className="font-mono text-[11px] font-normal text-amber-800">
                        (No Cold-Chain)
                      </span>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {medicines.map((med) => (
              <tr key={med.id} className="hover:bg-slate-50/70 transition-colors">
                <th scope="row" className="px-5 py-3.5 align-top font-medium text-slate-900">
                  <div className="flex items-center gap-1.5">
                    <span>{med.name}</span>
                    {med.requiresColdChain && (
                      <Snowflake
                        className="h-3.5 w-3.5 shrink-0 text-sky-700"
                        aria-label="Cold-chain required"
                      />
                    )}
                  </div>
                  <p className="mt-0.5 text-xs font-normal text-slate-600">
                    {med.category} · Lead {med.supplierLeadTimeDays}d · ${med.unitCostUsd}/
                    {med.unit}
                  </p>
                </th>

                {facilities.map((fac) => {
                  const fc = forecastLookup.get(`${fac.id}::${med.id}`);
                  if (!fc) {
                    return (
                      <td key={fac.id} className="px-4 py-3.5 text-xs text-slate-600">
                        No telemetry
                      </td>
                    );
                  }
                  return (
                    <td key={fac.id} className="px-4 py-3 align-top">
                      <button
                        type="button"
                        onClick={() => onInspectCell(fac.id, med.id)}
                        aria-label={`Inspect ${med.name} at ${fac.shortName}: ${fc.usableStock} units, ${fc.daysOfStock} days, ${fc.riskLevel}`}
                        className="group block w-full rounded-md border border-transparent p-2 text-left hover:border-slate-300 hover:bg-white transition-colors"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                            {fc.usableStock} {med.unit}
                          </span>
                          <span className="font-mono text-xs tabular-nums text-slate-700">
                            {fc.daysOfStock >= 999 ? '999+d' : `${fc.daysOfStock.toFixed(1)}d`}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <RiskIndicator level={fc.riskLevel} compact />
                          <span className="font-mono text-[11px] tabular-nums text-slate-600">
                            {fc.effectiveDailyBurn}/d
                          </span>
                        </div>
                        {fc.atRiskExpiryUnits > 0 && (
                          <p className="mt-1 font-mono text-[11px] text-amber-800">
                            {fc.atRiskExpiryUnits}u expiry risk
                          </p>
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
