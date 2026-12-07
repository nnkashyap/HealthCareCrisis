import type { IntelligenceSnapshot, PriorityActionItem } from '../../domain/types';
import { KpiStrip } from './KpiStrip';
import { LocalStockLogForm } from './LocalStockLogForm';
import { PriorityQueuePanel } from './PriorityQueuePanel';
import { RiskMatrixTable } from './RiskMatrixTable';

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
  const visibleFacilities = snapshot.scopedFacilityId
    ? snapshot.facilities.filter((f) => f.id === snapshot.scopedFacilityId)
    : snapshot.facilities;

  const activePharmacistFacility = visibleFacilities[0];
  const isPharmacist = snapshot.role === 'PHARMACIST' && activePharmacistFacility !== undefined;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Supply Intelligence Command Center
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {isPharmacist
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

      <KpiStrip kpis={snapshot.kpis} />

      <RiskMatrixTable
        facilities={visibleFacilities}
        medicines={snapshot.medicines}
        forecasts={snapshot.forecasts}
        onInspectCell={onInspectCell}
      />

      <div className={`grid grid-cols-1 gap-8 ${isPharmacist ? 'lg:grid-cols-12' : ''}`}>
        <PriorityQueuePanel
          items={snapshot.priorityQueue}
          spanClass={isPharmacist ? 'lg:col-span-7' : ''}
          onExplainAction={onExplainAction}
          onReviewTransfer={onReviewTransfer}
        />

        {isPharmacist && (
          <LocalStockLogForm
            facility={activePharmacistFacility}
            medicines={snapshot.medicines}
            onSubmitUpdate={onLogInventoryUpdate}
          />
        )}
      </div>
    </div>
  );
}
