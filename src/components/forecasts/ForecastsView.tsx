import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Table2 } from 'lucide-react';
import type { IntelligenceSnapshot } from '../../domain/types';
import { RiskIndicator } from '../ui/RiskIndicator';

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
  const [showDepletionTable, setShowDepletionTable] = useState(false);
  const [showHistoryTable, setShowHistoryTable] = useState(false);

  const availableFacilities = useMemo(
    () =>
      snapshot.scopedFacilityId
        ? snapshot.facilities.filter((f) => f.id === snapshot.scopedFacilityId)
        : snapshot.facilities,
    [snapshot.facilities, snapshot.scopedFacilityId]
  );

  const activeFacilityId = availableFacilities.some((f) => f.id === selectedFacilityId)
    ? selectedFacilityId
    : availableFacilities[0]?.id ?? '';

  const activeMedicineId = snapshot.medicines.some((m) => m.id === selectedMedicineId)
    ? selectedMedicineId
    : snapshot.medicines[0]?.id ?? '';

  const forecast = useMemo(
    () =>
      snapshot.forecasts.find(
        (f) => f.facilityId === activeFacilityId && f.medicineId === activeMedicineId
      ) ?? snapshot.forecasts[0],
    [snapshot.forecasts, activeFacilityId, activeMedicineId]
  );

  const medicine = snapshot.medicines.find((m) => m.id === forecast?.medicineId);

  const stockoutMarkerDate = useMemo(() => {
    if (!forecast) return null;
    const hitZero = forecast.depletionCurve.find((pt) => pt.projectedStock <= 0);
    return hitZero?.date ?? null;
  }, [forecast]);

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
            Weighted moving average (50% 7d / 30% 14d / 20% 30d) with automated &gt;15% demand surge adjustment.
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
              className="mt-1 block w-full min-w-[200px] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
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
              className="mt-1 block w-full min-w-[200px] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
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

      {/* Telemetry Summary Strip */}
      <section aria-label="Selected Medicine Forecast Summary">
        <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
          <div className="p-4">
            <p className="text-xs text-slate-600">Usable Stock</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {forecast.usableStock}{' '}
              <span className="text-xs font-normal text-slate-500">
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
            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
              Base {forecast.weightedDailyBurn}/d
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs text-slate-600">Trend Multiplier</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {forecast.trendMultiplier.toFixed(2)}x
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
              7d vs 30d: {forecast.trendDeltaPct >= 0 ? '+' : ''}
              {forecast.trendDeltaPct}%
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs text-slate-600">Projected Stockout</p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900">
              {forecast.projectedStockoutDate ?? 'None'}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
              Lead time {forecast.supplierLeadTimeDays}d
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs text-slate-600">Safety Stock Buffer</p>
            <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">
              {forecast.safetyStockUnits}{' '}
              <span className="text-xs font-normal text-slate-500">u</span>
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
              At-risk expiry: {forecast.atRiskExpiryUnits}u
            </p>
          </div>
        </div>
      </section>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
        {/* 14-Day Depletion Curve */}
        <section
          aria-labelledby="depletion-chart-heading"
          className="rounded-lg border border-slate-200 bg-white p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2
                id="depletion-chart-heading"
                className="text-base font-semibold text-slate-900"
              >
                14-Day Projected Depletion Curve
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Projected remaining inventory vs. facility Safety Stock threshold ({forecast.safetyStockUnits}u).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowDepletionTable((v) => !v)}
              aria-expanded={showDepletionTable}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{showDepletionTable ? 'Hide Data Table' : 'View Data Table'}</span>
            </button>
          </div>

          <div className="mt-4 h-72 w-full" role="img" aria-label={`14-day projected depletion chart for ${forecast.medicineName} at ${forecast.facilityName}`}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={forecast.depletionCurve}
                margin={{ top: 12, right: 16, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  tickFormatter={(v: string) => v.slice(5)}
                />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#cbd5e1',
                    fontSize: '12px',
                    borderRadius: '6px',
                  }}
                />
                <ReferenceLine
                  y={forecast.safetyStockUnits}
                  stroke="#b45309"
                  strokeDasharray="4 4"
                  label={{
                    value: `Safety Stock (${forecast.safetyStockUnits}u)`,
                    position: 'insideTopRight',
                    fill: '#b45309',
                    fontSize: 11,
                  }}
                />
                {stockoutMarkerDate && (
                  <ReferenceLine
                    x={stockoutMarkerDate}
                    stroke="#b91c1c"
                    strokeDasharray="3 3"
                    label={{
                      value: 'Zero Stockout',
                      position: 'insideTopLeft',
                      fill: '#b91c1c',
                      fontSize: 11,
                    }}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="projectedStock"
                  name="Projected Stock"
                  stroke="#0f766e"
                  strokeWidth={2}
                  fill="#ccfbf1"
                  fillOpacity={0.55}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {showDepletionTable && (
            <div className="mt-4 max-h-60 overflow-y-auto border-t border-slate-200 pt-3">
              <table className="w-full text-left text-xs">
                <caption className="sr-only">14-day depletion projection table</caption>
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600">
                    <th scope="col" className="py-2 pr-3 font-semibold">Date</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Day Offset</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Projected Stock</th>
                    <th scope="col" className="py-2 text-right font-semibold">Safety Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {forecast.depletionCurve.map((pt) => (
                    <tr key={pt.date}>
                      <td className="py-1.5 pr-3 text-slate-700">{pt.date}</td>
                      <td className="py-1.5 pr-3 text-right text-slate-600">+{pt.dayOffset}d</td>
                      <td className="py-1.5 pr-3 text-right font-semibold text-slate-900">
                        {pt.projectedStock}
                      </td>
                      <td className="py-1.5 text-right text-amber-800">{pt.safetyStockLevel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 30-Day Historical Consumption Chart */}
        <section
          aria-labelledby="history-chart-heading"
          className="rounded-lg border border-slate-200 bg-white p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2
                id="history-chart-heading"
                className="text-base font-semibold text-slate-900"
              >
                30-Day Historical Consumption Log
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                7d avg {forecast.avg7Day}/d · 14d avg {forecast.avg14Day}/d · 30d avg {forecast.avg30Day}/d.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowHistoryTable((v) => !v)}
              aria-expanded={showHistoryTable}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{showHistoryTable ? 'Hide Data Table' : 'View Data Table'}</span>
            </button>
          </div>

          <div className="mt-4 h-72 w-full" role="img" aria-label={`30-day historical consumption chart for ${forecast.medicineName} at ${forecast.facilityName}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={forecast.historical30d}
                margin={{ top: 24, right: 16, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="day"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  tickFormatter={(v: string) => v.slice(5)}
                  interval={4}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#475569' }}
                  domain={[0, (dataMax: number) => Math.ceil((dataMax * 1.25) * 10) / 10]}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#cbd5e1',
                    fontSize: '12px',
                    borderRadius: '6px',
                  }}
                />
                <ReferenceLine
                  y={forecast.effectiveDailyBurn}
                  stroke="#0f766e"
                  strokeDasharray="4 4"
                  label={{
                    value: `Weighted Burn (${forecast.effectiveDailyBurn}/d)`,
                    position: 'top',
                    fill: '#0f766e',
                    fontSize: 11,
                  }}
                />
                <Bar dataKey="units" name="Daily Units Consumed" fill="#334155" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {showHistoryTable && (
            <div className="mt-4 max-h-60 overflow-y-auto border-t border-slate-200 pt-3">
              <table className="w-full text-left text-xs">
                <caption className="sr-only">30-day historical consumption table</caption>
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600">
                    <th scope="col" className="py-2 pr-3 font-semibold">Date</th>
                    <th scope="col" className="py-2 text-right font-semibold">Units Consumed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {forecast.historical30d.map((pt) => (
                    <tr key={pt.day}>
                      <td className="py-1.5 pr-3 text-slate-700">{pt.day}</td>
                      <td className="py-1.5 text-right font-semibold text-slate-900">
                        {pt.units}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
