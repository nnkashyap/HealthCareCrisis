import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Table2 } from 'lucide-react';
import type { StockoutForecast } from '../../domain/types';

interface DepletionChartCardProps {
  forecast: StockoutForecast;
}

export function DepletionChartCard({ forecast }: DepletionChartCardProps) {
  const [showTable, setShowTable] = useState(false);

  const stockoutMarkerDate = useMemo(() => {
    const hitZero = forecast.depletionCurve.find((pt) => pt.projectedStock <= 0);
    return hitZero?.date ?? null;
  }, [forecast.depletionCurve]);

  const summaryId = `depletion-summary-${forecast.facilityId}-${forecast.medicineId}`;

  return (
    <section
      aria-labelledby="depletion-chart-heading"
      className="rounded-lg border border-slate-200 bg-white p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 id="depletion-chart-heading" className="text-base font-semibold text-slate-900">
            14-Day Projected Depletion Curve
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Projected remaining inventory vs. facility Safety Stock threshold (
            {forecast.safetyStockUnits}u).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowTable((v) => !v)}
          aria-expanded={showTable}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
        >
          <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{showTable ? 'Hide Data Table' : 'View Data Table'}</span>
        </button>
      </div>

      <p id={summaryId} className="sr-only">
        Starting usable stock is {forecast.usableStock} units with effective daily burn of{' '}
        {forecast.effectiveDailyBurn} units per day and safety stock threshold of{' '}
        {forecast.safetyStockUnits} units.{' '}
        {stockoutMarkerDate
          ? `Projected zero-stockout occurs on ${stockoutMarkerDate}.`
          : 'No zero-stockout projected within the 14-day horizon.'}
      </p>

      <div
        className="mt-4 h-72 w-full"
        role="img"
        aria-label={`14-day projected depletion chart for ${forecast.medicineName} at ${forecast.facilityName}`}
        aria-describedby={summaryId}
      >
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

      {showTable && (
        <div className="mt-4 max-h-60 overflow-y-auto border-t border-slate-200 pt-3">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">14-day depletion projection table</caption>
            <thead>
              <tr className="border-b border-slate-200 text-slate-700">
                <th scope="col" className="py-2 pr-3 font-semibold">
                  Date
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">
                  Day Offset
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-semibold">
                  Projected Stock
                </th>
                <th scope="col" className="py-2 text-right font-semibold">
                  Safety Stock
                </th>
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
  );
}
