import { Menu, MessageSquareText, SlidersHorizontal } from 'lucide-react';
import type { DatasetId, UserRole } from '../../domain/types';

interface TopHeaderProps {
  activePageTitle: string;
  dataset: DatasetId;
  role: UserRole;
  scopedFacilityShortName: string;
  simulationActive: boolean;
  onOpenMobileNav: () => void;
  onOpenSimulator: () => void;
  onOpenAssistant: () => void;
}

export function TopHeader({
  activePageTitle,
  dataset,
  role,
  scopedFacilityShortName,
  simulationActive,
  onOpenMobileNav,
  onOpenSimulator,
  onOpenAssistant,
}: TopHeaderProps) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="inline-flex h-11 w-11 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100 lg:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="min-w-0 truncate text-sm">
          <span className="hidden font-medium text-slate-600 sm:inline">MedBridge AI</span>
          <span className="mx-2 hidden text-slate-300 sm:inline" aria-hidden="true">
            /
          </span>
          <span className="font-semibold text-slate-900">{activePageTitle}</span>
          <span className="ml-3 hidden text-xs text-slate-600 md:inline">
            {dataset === 'reference' ? 'Reference Scenario (A/B/C)' : 'Regional Network'}
            {' · '}
            {role === 'COORDINATOR'
              ? 'District Coordinator'
              : `Pharmacist (${scopedFacilityShortName})`}
          </span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpenSimulator}
          aria-label="What-If Simulator"
          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:px-3.5 ${
            simulationActive
              ? 'border-amber-600 bg-amber-50 text-amber-900 hover:bg-amber-100'
              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">What-If Simulator</span>
          <span className="sm:hidden">What-If</span>
        </button>

        <button
          type="button"
          onClick={onOpenAssistant}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 sm:px-3.5"
        >
          <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
          <span>AI Copilot</span>
        </button>
      </div>
    </header>
  );
}
