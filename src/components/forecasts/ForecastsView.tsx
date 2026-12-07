import { useMemo } from 'react';
import type { IntelligenceSnapshot } from '../../domain/types';
import { RiskIndicator } from '../ui/RiskIndicator';
import { DepletionChartCard } from './DepletionChartCard';
import { HistoryChartCard } from './HistoryChartCard';

interface ForecastsViewProps {
  snapshot: IntelligenceSnapshot;
  selectedFacilityId: string;
  selectedMedicineId: string;
  onSelectFacility: (facilityId: string) => void;
  onSelectMedicine: (medicineId: string) => void;
}

export function ForecastsView({
  snapshot,
  selectedFacilityId,
  selectedMedicineId,
  onSelectFacility,
  onSelectMedicine,
}: ForecastsViewProps) {
  const availableFacilities = useMemo(
    () =>
      snapshot.scopedFacilityId
        ? snapshot.facilities.filter((f) => f.id === snapshot.scopedFacilityId)
        : snapshot.facilities,
    [snapshot.facilities, snapshot.scopedFacilityId]
  );

  const activeFacilityId = availableFacilities.some((f) => f.id === selectedFacilityId)
    ? selectedFacilityId
    : (availableFacilities[0]?.id ?? '');

  const activeMedicineId = snapshot.medicines.some((m) => m.id === selectedMedicineId)
    ? selectedMedicineId
    : (snapshot.medicines[0]?.id ?? '');

  const forecast = useMemo(
    () =>
      snapshot.forecasts.find(
        (f) => f.facilityId === activeFacilityId && f.medicineId === activeMedicineId
      ) ?? snapshot.forecasts[0],
    [snapshot.forecasts, activeFacilityId, activeMedicineId]
  );

  const medicine = snapshot.medicines.find((m) => m.id === forecast?.medicineId);

  if (!forecast) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <h1 className="text-lg font-semibold text-slate-900">No Forecast Data</h1>
        <p className="mt-1 text-sm text-slate-600">
          Select a facility and medicine with active inventory telemetry.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Predictive Stockout &amp; Consumption Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Weighted moving average (50% 7d / 30% 14d / 20% 30d) with automated &gt;15% demand surge
            adjustment.
          </p>
        </div>

        <div className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="forecast-facility-select"
              className="block text-xs font-semibold text-slate-700"
            >
              Facility
            </label>
            <select
              id="forecast-facility-select"
              value={activeFacilityId}
              onChange={(e) => onSelectFacility(e.target.value)}
              className="mt-1 block min-h-[40px] w-full min-w-[200px] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {availableFacilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="forecast-medicine-select"
              className="block text-xs font-semibold text-slate-700"
            >
              Medicine
            </label>
            <select
              id="forecast-medicine-select"
              value={activeMedicineId}
              onChange={(e) => onSelectMedicine(e.target.value)}
              className="mt-1 block min-h-[40px] w-full min-w-[200px] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {snapshot.medicines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <section aria-label="Selected Medicine Forecast Summary">
        <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
          <div className="p-4">
            <p className="text-xs text-slate-600">Usable Stock</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {forecast.usableStock}{' '}
              <span className="text-xs font-normal text-slate-600">
                {medicine?.unit ?? 'units'}
              </span>
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs text-slate-600">Days of Stock (DoS)</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {forecast.daysOfStock >= 999 ? '999+d' : `${forecast.daysOfStock.toFixed(1)}d`}
            </p>
            <div className="mt-1">
              <RiskIndicator level={forecast.riskLevel} compact />
            </div>
          </div>

          <div className="p-4">
            <p className="text-xs text-slate-600">Weighted Daily Burn</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {forecast.effectiveDailyBurn}/d
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-600">
              Base {forecast.weightedDailyBurn}/d
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs text-slate-600">Trend Multiplier</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {forecast.trendMultiplier.toFixed(2)}x
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-600">
              7d vs 30d: {forecast.trendDeltaPct >= 0 ? '+' : ''}
              {forecast.trendDeltaPct}%
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs text-slate-600">Projected Stockout</p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
              {forecast.projectedStockoutDate ?? 'None'}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-600">
              Lead time {forecast.supplierLeadTimeDays}d
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs text-slate-600">Safety Stock Buffer</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {forecast.safetyStockUnits}{' '}
              <span className="text-xs font-normal text-slate-600">u</span>
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-600">
              At-risk expiry: {forecast.atRiskExpiryUnits}u
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
        <DepletionChartCard forecast={forecast} />
        <HistoryChartCard forecast={forecast} />
      </div>
    </div>
  );
}
