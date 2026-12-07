import { useState, type FormEvent } from 'react';
import { ArrowRight, Info, PlusCircle, Snowflake } from 'lucide-react';
import type {
  IntelligenceSnapshot,
  PriorityActionItem,
  StockoutForecast,
} from '../../domain/types';
import { RiskIndicator } from '../ui/RiskIndicator';

interface OverviewViewProps {
  snapshot: IntelligenceSnapshot;
  onInspectCell: (facilityId: string, medicineId: string) => void;
  onExplainAction: (item: PriorityActionItem) => void;
  onReviewTransfer: (transferId?: string) => void;
  onLogInventoryUpdate: (params: {
    facilityId: string;
    medicineId: string;
    updateType: 'CONSUMPTION_SPIKE' | 'STOCK_RECEIPT';
    units: number;
    note: string;
  }) => Promise<void>;
}

export function OverviewView({
  snapshot,
  onInspectCell,
  onExplainAction,
  onReviewTransfer,
  onLogInventoryUpdate,
}: OverviewViewProps) {
  const [logMedId, setLogMedId] = useState(snapshot.medicines[0]?.id ?? '');
  const [logType, setLogType] = useState<'CONSUMPTION_SPIKE' | 'STOCK_RECEIPT'>(
    'CONSUMPTION_SPIKE'
  );
  const [logUnits, setLogUnits] = useState('5');
  const [logNote, setLogNote] = useState('Sudden outpatient ward demand spike');
  const [logSubmitting, setLogSubmitting] = useState(false);
  const [logError, setLogError] = useState<string | null>(null);

  // Build O(1) lookup map for Facility x Medicine Risk Matrix
  const forecastLookup = new Map<string, StockoutForecast>();
  for (const fc of snapshot.forecasts) {
    forecastLookup.set(`${fc.facilityId}::${fc.medicineId}`, fc);
  }

  const visibleFacilities = snapshot.scopedFacilityId
    ? snapshot.facilities.filter((f) => f.id === snapshot.scopedFacilityId)
    : snapshot.facilities;

  const activePharmacistFacility = visibleFacilities[0];

  const handleLogSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activePharmacistFacility) return;
    const parsedUnits = Number.parseInt(logUnits, 10);
    if (!Number.isInteger(parsedUnits) || parsedUnits <= 0) {
      setLogError('Enter a valid positive whole number of units.');
      return;
    }
    setLogError(null);
    setLogSubmitting(true);
    try {
      await onLogInventoryUpdate({
        facilityId: activePharmacistFacility.id,
        medicineId: logMedId || snapshot.medicines[0]?.id || '',
        updateType: logType,
        units: parsedUnits,
        note: logNote.trim() || 'Local pharmacy update',
      });
      setLogUnits('5');
    } catch (err) {
      setLogError(err instanceof Error ? err.message : 'Unable to log inventory update.');
    } finally {
      setLogSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header Title */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Supply Intelligence Command Center
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {snapshot.role === 'PHARMACIST' && activePharmacistFacility
              ? `Local Pharmacy Scope: ${activePharmacistFacility.name} · Real-time stockout, FEFO expiry, and regional transfer coverage.`
              : `Multi-Facility Network Scope: ${snapshot.facilities.length} facilities · ${snapshot.medicines.length} essential medicines · Reference date ${snapshot.referenceDate}.`}
          </p>
        </div>
        {snapshot.simulation.active && (
          <p className="font-mono text-xs font-semibold text-amber-800">
            What-If Active: {snapshot.simulation.label}
          </p>
        )}
      </div>

      {/* 4 Executive KPI Cards — Single-level flat hairline strip */}
      <section aria-label="Executive Supply Chain Metrics">
        <div className="grid grid-cols-1 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          <div className="p-5">
            <p className="text-xs font-medium text-slate-600">
              Predicted Stockouts (&le;7d)
            </p>
            <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-red-700">
              {snapshot.kpis.predictedStockoutsUnder7d}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Across {snapshot.kpis.criticalFacilitiesCount}{' '}
              {snapshot.kpis.criticalFacilitiesCount === 1 ? 'facility' : 'facilities'}
            </p>
          </div>

          <div className="p-5 sm:border-t sm:border-slate-200 lg:border-t-0">
            <p className="text-xs font-medium text-slate-600">
              Units Saved from Expiry
            </p>
            <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-teal-800">
              {snapshot.kpis.unitsSavedFromExpiry}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Of {snapshot.kpis.unitsAtExpiryRisk} total units at FEFO risk
            </p>
          </div>

          <div className="p-5 sm:border-t sm:border-slate-200 lg:border-t-0">
            <p className="text-xs font-medium text-slate-600">
              Pending Transfer Proposals
            </p>
            <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-slate-900">
              {snapshot.kpis.pendingTransferProposals}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {snapshot.kpis.approvedTransfersCount} approved in audit trail
            </p>
          </div>

          <div className="p-5 sm:border-t sm:border-slate-200 lg:border-t-0">
            <p className="text-xs font-medium text-slate-600">
              Estimated Procurement Savings
            </p>
            <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-emerald-700">
              ${snapshot.kpis.estimatedProcurementSavingsUsd.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Via internal surplus redistribution
            </p>
          </div>
        </div>
      </section>

      {/* Network Risk Matrix */}
      <section
        aria-labelledby="risk-matrix-heading"
        className="rounded-lg border border-slate-200 bg-white"
      >
        <div className="flex flex-col gap-2 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2
              id="risk-matrix-heading"
              className="text-base font-semibold text-slate-900"
            >
              Network Risk Matrix
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Usable stock, Days of Stock (DoS), and non-color-only risk tier. Select any cell to inspect its 14-day depletion curve.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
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
                <th scope="col" className="px-5 py-3 min-w-[200px]">
                  Medicine
                </th>
                {visibleFacilities.map((fac) => (
                  <th key={fac.id} scope="col" className="px-4 py-3 min-w-[175px]">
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
              {snapshot.medicines.map((med) => (
                <tr key={med.id} className="hover:bg-slate-50/70 transition-colors">
                  <th
                    scope="row"
                    className="px-5 py-3.5 align-top font-medium text-slate-900"
                  >
                    <div className="flex items-center gap-1.5">
                      <span>{med.name}</span>
                      {med.requiresColdChain && (
                        <Snowflake
                          className="h-3.5 w-3.5 shrink-0 text-sky-700"
                          aria-label="Cold-chain required"
                        />
                      )}
                    </div>
                    <p className="mt-0.5 text-xs font-normal text-slate-500">
                      {med.category} · Lead {med.supplierLeadTimeDays}d · ${med.unitCostUsd}/{med.unit}
                    </p>
                  </th>

                  {visibleFacilities.map((fac) => {
                    const fc = forecastLookup.get(`${fac.id}::${med.id}`);
                    if (!fc) {
                      return (
                        <td key={fac.id} className="px-4 py-3.5 text-xs text-slate-400">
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
                            <span className="font-mono text-xs tabular-nums text-slate-600">
                              {fc.daysOfStock >= 999 ? '999+d' : `${fc.daysOfStock.toFixed(1)}d`}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2">
                            <RiskIndicator level={fc.riskLevel} compact />
                            <span className="font-mono text-[11px] tabular-nums text-slate-500">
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

      {/* Bottom Row: Action Priority Queue + Pharmacist Local Operations (when Pharmacist) */}
      <div
        className={`grid grid-cols-1 gap-8 ${
          snapshot.role === 'PHARMACIST' ? 'lg:grid-cols-12' : ''
        }`}
      >
        <section
          aria-labelledby="priority-queue-heading"
          className={`rounded-lg border border-slate-200 bg-white ${
            snapshot.role === 'PHARMACIST' ? 'lg:col-span-7' : ''
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2
                id="priority-queue-heading"
                className="text-base font-semibold text-slate-900"
              >
                Action Priority Queue
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Ranked interventions generated from live stockout, FEFO expiry, and redistribution constraints.
              </p>
            </div>
          </div>

          {snapshot.priorityQueue.length === 0 ? (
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
              {snapshot.priorityQueue.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-700">
                        0{item.rank}.
                      </span>
                      <RiskIndicator
                        level={item.severity === 'CRITICAL' ? 'CRITICAL' : 'WARNING'}
                        compact
                      />
                      <span aria-hidden="true">·</span>
                      <span>{item.type}</span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-900">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">{item.summary}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onExplainAction(item)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
                    >
                      <Info className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Explain Decision</span>
                    </button>
                    {item.type === 'TRANSFER' && (
                      <button
                        type="button"
                        onClick={() => onReviewTransfer(item.relatedTransferId)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap"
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

        {/* Facility Pharmacist Local Consumption / Stock Receipt Form */}
        {snapshot.role === 'PHARMACIST' && activePharmacistFacility && (
          <section
            aria-labelledby="pharmacist-log-heading"
            className="rounded-lg border border-slate-200 bg-white lg:col-span-5"
          >
            <div className="border-b border-slate-200 px-5 py-4">
              <h2
                id="pharmacist-log-heading"
                className="text-base font-semibold text-slate-900"
              >
                Local Pharmacy Stock &amp; Surge Log
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Report sudden consumption spikes or log stock receipts for {activePharmacistFacility.shortName}.
              </p>
            </div>

            <form onSubmit={handleLogSubmit} className="space-y-4 p-5">
              <div>
                <label
                  htmlFor="ph-medicine"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Medicine
                </label>
                <select
                  id="ph-medicine"
                  value={logMedId || snapshot.medicines[0]?.id || ''}
                  onChange={(e) => setLogMedId(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {snapshot.medicines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="ph-update-type"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Event Type
                  </label>
                  <select
                    id="ph-update-type"
                    value={logType}
                    onChange={(e) =>
                      setLogType(e.target.value as 'CONSUMPTION_SPIKE' | 'STOCK_RECEIPT')
                    }
                    className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="CONSUMPTION_SPIKE">Consumption Spike (-)</option>
                    <option value="STOCK_RECEIPT">Stock Receipt (+)</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="ph-units"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Units
                  </label>
                  <input
                    id="ph-units"
                    type="number"
                    min={1}
                    max={5000}
                    value={logUnits}
                    onChange={(e) => setLogUnits(e.target.value)}
                    className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="ph-note"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Operational Note
                </label>
                <input
                  id="ph-note"
                  type="text"
                  maxLength={200}
                  value={logNote}
                  onChange={(e) => setLogNote(e.target.value)}
                  className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>

              {logError && (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {logError}
                </p>
              )}

              <button
                type="submit"
                disabled={logSubmitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                <span>{logSubmitting ? 'Updating Telemetry...' : 'Record Local Update'}</span>
              </button>
            </form>
          </section>
        )}
      </div>
    </div>
  );
}
