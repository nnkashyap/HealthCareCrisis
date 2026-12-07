import {
  Activity,
  ArrowRightLeft,
  CalendarClock,
  LayoutDashboard,
  RotateCcw,
  ShoppingCart,
  X,
} from 'lucide-react';
import type { DatasetId, Facility, UserRole } from '../../domain/types';

export type ActivePage = 'overview' | 'forecasts' | 'expiry' | 'transfers' | 'procurement';

export const NAV_ITEMS: { id: ActivePage; label: string; Icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Command Center', Icon: LayoutDashboard },
  { id: 'forecasts', label: 'Stockout Forecasts', Icon: Activity },
  { id: 'expiry', label: 'Expiry & FEFO', Icon: CalendarClock },
  { id: 'transfers', label: 'Redistribution Hub', Icon: ArrowRightLeft },
  { id: 'procurement', label: 'Procurement Planner', Icon: ShoppingCart },
];

interface SidebarProps {
  activePage: ActivePage;
  dataset: DatasetId;
  role: UserRole;
  scopedFacilityId: string;
  facilities: readonly Facility[];
  pendingTransfersCount: number;
  onNavigate: (page: ActivePage) => void;
  onDatasetChange: (dataset: DatasetId) => void;
  onRoleChange: (role: UserRole) => void;
  onScopedFacilityChange: (facilityId: string) => void;
  onReset: () => void;
  onCloseMobile?: () => void;
}

export function Sidebar({
  activePage,
  dataset,
  role,
  scopedFacilityId,
  facilities,
  pendingTransfersCount,
  onNavigate,
  onDatasetChange,
  onRoleChange,
  onScopedFacilityChange,
  onReset,
  onCloseMobile,
}: SidebarProps) {
  return (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap"
          >
            MedBridge AI
          </button>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <nav aria-label="Primary" className="space-y-1 px-3 py-4">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = activePage === id;
            const showCount = id === 'transfers' && pendingTransfersCount > 0;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onNavigate(id)}
                className={`flex min-h-[42px] w-full items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 text-teal-900'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-teal-800' : 'text-slate-600'}`}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </span>
                {showCount && (
                  <span className="font-mono text-xs font-semibold tabular-nums text-teal-800">
                    {pendingTransfersCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="space-y-4 border-t border-slate-200 px-4 py-5">
          <div>
            <label
              htmlFor="dataset-switcher"
              className="block text-xs font-semibold text-slate-700"
            >
              Simulation Dataset
            </label>
            <select
              id="dataset-switcher"
              value={dataset}
              onChange={(e) => onDatasetChange(e.target.value as DatasetId)}
              className="mt-1.5 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-900"
            >
              <option value="reference">Reference Scenario (A/B/C)</option>
              <option value="regional">Regional Network (6 Facilities)</option>
            </select>
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-700">Operational Persona (RBAC)</p>
            <div
              className="mt-1.5 grid grid-cols-2 gap-1 rounded-md bg-slate-100 p-1"
              role="group"
              aria-label="Switch operational persona"
            >
              <button
                type="button"
                aria-pressed={role === 'COORDINATOR'}
                onClick={() => onRoleChange('COORDINATOR')}
                className={`min-h-[36px] rounded px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  role === 'COORDINATOR'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                Coordinator
              </button>
              <button
                type="button"
                aria-pressed={role === 'PHARMACIST'}
                onClick={() => onRoleChange('PHARMACIST')}
                className={`min-h-[36px] rounded px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  role === 'PHARMACIST'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                Pharmacist
              </button>
            </div>
          </div>

          {role === 'PHARMACIST' && facilities.length > 0 && (
            <div>
              <label
                htmlFor="pharmacist-facility"
                className="block text-xs font-semibold text-slate-700"
              >
                Assigned Facility
              </label>
              <select
                id="pharmacist-facility"
                value={scopedFacilityId}
                onChange={(e) => onScopedFacilityChange(e.target.value)}
                className="mt-1.5 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-900"
              >
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.shortName}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-slate-200 p-4">
        <button
          type="button"
          onClick={onReset}
          className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset Scenario Data</span>
        </button>
      </div>
    </div>
  );
}
