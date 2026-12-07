import { useState } from 'react';
import {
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
import type { StockoutForecast } from '../../domain/types';

interface HistoryChartCardProps {
  forecast: StockoutForecast;
}

export function HistoryChartCard({ forecast }: HistoryChartCardProps) {
  const [showTable, setShowTable] = useState(false);
  const summaryId = `history-summary-${forecast.facilityId}-${forecast.medicineId}`;

  return (
    <section
      aria-labelledby="history-chart-heading"
      className="rounded-lg border border-slate-200 bg-white p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h2 id="history-chart-heading" className="text-base font-semibold text-slate-900">
            30-Day Historical Consumption Log
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            7d avg {forecast.avg7Day}/d · 14d avg {forecast.avg14Day}/d · 30d avg{' '}
            {forecast.avg30Day}/d.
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
        30-day historical daily consumption averages: 7-day average {forecast.avg7Day} units, 14-day
        average {forecast.avg14Day} units, and 30-day baseline {forecast.avg30Day} units. Weighted
        effective daily burn is {forecast.effectiveDailyBurn} units per day.
      </p>

      <div
        className="mt-4 h-72 w-full"
        role="img"
        aria-label={`30-day historical consumption chart for ${forecast.medicineName} at ${forecast.facilityName}`}
        aria-describedby={summaryId}
      >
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
              domain={[0, (dataMax: number) => Math.ceil(dataMax * 1.25 * 10) / 10]}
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

      {showTable && (
        <div className="mt-4 max-h-60 overflow-y-auto border-t border-slate-200 pt-3">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">30-day historical consumption table</caption>
            <thead>
              <tr className="border-b border-slate-200 text-slate-700">
                <th scope="col" className="py-2 pr-3 font-semibold">
                  Date
                </th>
                <th scope="col" className="py-2 text-right font-semibold">
                  Units Consumed
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {forecast.historical30d.map((pt) => (
                <tr key={pt.day}>
                  <td className="py-1.5 pr-3 text-slate-700">{pt.day}</td>
                  <td className="py-1.5 text-right font-semibold text-slate-900">{pt.units}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
