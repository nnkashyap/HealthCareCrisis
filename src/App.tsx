import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DatasetId,
  IntelligenceSnapshot,
  PriorityActionItem,
  UserRole,
  WhatIfSimulationParams,
} from './domain/types';
import {
  fetchIntelligenceSnapshot,
  resetDatasetState,
  submitEmergencyTransferRequest,
  submitInventoryUpdate,
  submitSimulation,
  submitTransferDecision,
} from './lib/api';
import { useFocusTrap } from './hooks/useFocusTrap';
import { NAV_ITEMS, Sidebar, type ActivePage } from './components/layout/Sidebar';
import { TopHeader } from './components/layout/TopHeader';
import { OverviewView } from './components/dashboard/OverviewView';
import { ForecastsView } from './components/forecasts/ForecastsView';
import { ExpiryView } from './components/expiry/ExpiryView';
import { TransfersView } from './components/transfers/TransfersView';
import { ProcurementView } from './components/procurement/ProcurementView';
import { SimulatorDrawer } from './components/drawers/SimulatorDrawer';
import { AssistantDrawer } from './components/drawers/AssistantDrawer';
import { ExplainModal } from './components/ui/ExplainModal';

export default function App() {
  const [dataset, setDataset] = useState<DatasetId>('reference');
  const [role, setRole] = useState<UserRole>('COORDINATOR');
  const [scopedFacilityId, setScopedFacilityId] = useState<string>('fac-a');
  const [activePage, setActivePage] = useState<ActivePage>('overview');

  const [snapshot, setSnapshot] = useState<IntelligenceSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedFacilityId, setSelectedFacilityId] = useState<string>('fac-a');
  const [selectedMedicineId, setSelectedMedicineId] = useState<string>('med-x');
  const [highlightedTransferId, setHighlightedTransferId] = useState<string | null>(null);

  const [explainItem, setExplainItem] = useState<PriorityActionItem | null>(null);
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [liveStatus, setLiveStatus] = useState('');

  const mobileNavRef = useRef<HTMLDivElement>(null);

  const announce = useCallback((msg: string) => {
    setLiveStatus(msg);
  }, []);

  const closeMobileNav = useCallback(() => {
    setMobileNavOpen(false);
  }, []);

  useFocusTrap(mobileNavOpen, mobileNavRef, closeMobileNav);

  const applyFetchedSnapshot = useCallback((data: IntelligenceSnapshot, facId: string) => {
    setSnapshot(data);
    const validFac = data.facilities.some((f) => f.id === facId)
      ? facId
      : (data.facilities[0]?.id ?? '');
    if (validFac !== facId) setScopedFacilityId(validFac);

    setSelectedFacilityId((prev) =>
      data.facilities.some((f) => f.id === prev) ? prev : (data.facilities[0]?.id ?? '')
    );
    setSelectedMedicineId((prev) =>
      data.medicines.some((m) => m.id === prev) ? prev : (data.medicines[0]?.id ?? '')
    );
  }, []);

  const loadSnapshot = useCallback(
    async (ds: DatasetId, activeRole: UserRole, facId: string) => {
      setLoading(true);
      setLoadError(null);
      try {
        const data = await fetchIntelligenceSnapshot({
          dataset: ds,
          role: activeRole,
          facilityId: activeRole === 'PHARMACIST' ? facId : null,
        });
        applyFetchedSnapshot(data, facId);
      } catch (err) {
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load supply intelligence telemetry.'
        );
      } finally {
        setLoading(false);
      }
    },
    [applyFetchedSnapshot]
  );

  useEffect(() => {
    let cancelled = false;
    fetchIntelligenceSnapshot({
      dataset,
      role,
      facilityId: role === 'PHARMACIST' ? scopedFacilityId : null,
    })
      .then((data) => {
        if (cancelled) return;
        setLoadError(null);
        applyFetchedSnapshot(data, scopedFacilityId);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load supply intelligence telemetry.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [dataset, role, scopedFacilityId, applyFetchedSnapshot]);

  const handleDatasetChange = (nextDataset: DatasetId) => {
    setDataset(nextDataset);
    const defaultFac = nextDataset === 'reference' ? 'fac-a' : 'phc-north';
    setScopedFacilityId(defaultFac);
    setSelectedFacilityId(defaultFac);
    setHighlightedTransferId(null);
    announce(
      `Switched dataset to ${
        nextDataset === 'reference' ? 'Reference Scenario A/B/C' : 'Regional Healthcare Network'
      }.`
    );
  };

  const handleRoleChange = (nextRole: UserRole) => {
    setRole(nextRole);
    announce(
      `Switched operational persona to ${
        nextRole === 'COORDINATOR' ? 'District Supply Coordinator' : 'Facility Pharmacist'
      }.`
    );
  };

  const handleApproveTransfer = async (proposalId: string, modifiedQuantity: number) => {
    const res = await submitTransferDecision({
      dataset,
      role,
      proposalId,
      decision: 'APPROVE',
      modifiedQuantity,
    });
    setSnapshot(res.snapshot);
    announce(
      `Approved transfer of ${res.transfer.quantity} units of ${res.transfer.medicineName}. Inventory updated.`
    );
  };

  const handleRejectTransfer = async (proposalId: string, reason: string) => {
    const res = await submitTransferDecision({
      dataset,
      role,
      proposalId,
      decision: 'REJECT',
      reason,
    });
    setSnapshot(res.snapshot);
    announce('Rejected transfer proposal and recorded reason in audit trail.');
  };

  const handleEmergencyRequest = async (params: {
    facilityId: string;
    medicineId: string;
    requestedQuantity: number;
    note: string;
  }) => {
    const res = await submitEmergencyTransferRequest({
      dataset,
      role,
      ...params,
    });
    setSnapshot(res.snapshot);
    announce('Submitted emergency transfer request to District Supply Coordinator.');
  };

  const handleLogInventoryUpdate = async (params: {
    facilityId: string;
    medicineId: string;
    updateType: 'CONSUMPTION_SPIKE' | 'STOCK_RECEIPT';
    units: number;
    note: string;
  }) => {
    const res = await submitInventoryUpdate({
      dataset,
      role,
      ...params,
    });
    setSnapshot(res.snapshot);
    announce('Recorded facility inventory update and recomputed stockout forecasts.');
  };

  const handleApplySimulation = async (sim: WhatIfSimulationParams) => {
    const res = await submitSimulation({ dataset, role, simulation: sim });
    if (role === 'PHARMACIST') {
      await loadSnapshot(dataset, role, scopedFacilityId);
    } else {
      setSnapshot(res.snapshot);
    }
    announce(
      sim.active
        ? `What-If simulation applied: ${sim.label}.`
        : 'Restored baseline operational telemetry.'
    );
  };

  const handleReset = async () => {
    const res = await resetDatasetState({ dataset, role });
    if (role === 'PHARMACIST') {
      await loadSnapshot(dataset, role, scopedFacilityId);
    } else {
      setSnapshot(res.snapshot);
    }
    setHighlightedTransferId(null);
    announce('Reset dataset to clean initial state.');
  };

  const handleInspectCell = (facilityId: string, medicineId: string) => {
    setSelectedFacilityId(facilityId);
    setSelectedMedicineId(medicineId);
    setActivePage('forecasts');
  };

  const handleNavigateFromExplain = (item: PriorityActionItem) => {
    setSelectedFacilityId(item.facilityId);
    setSelectedMedicineId(item.medicineId);
    if (item.type === 'TRANSFER') {
      setHighlightedTransferId(item.relatedTransferId ?? null);
      setActivePage('transfers');
    } else if (item.type === 'EXPIRY') {
      setActivePage('expiry');
    } else if (item.type === 'PROCUREMENT') {
      setActivePage('procurement');
    } else {
      setActivePage('forecasts');
    }
  };

  const activePageTitle = NAV_ITEMS.find((n) => n.id === activePage)?.label ?? 'Command Center';
  const scopedFacilityShortName =
    snapshot?.facilities.find((f) => f.id === scopedFacilityId)?.shortName ?? 'Local';

  const handleNavigate = (page: ActivePage) => {
    setActivePage(page);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-teal-800 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      <div role="status" aria-live="polite" className="sr-only">
        {liveStatus}
      </div>

      <div className="flex min-h-screen">
        <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block">
          <div className="sticky top-0 h-screen overflow-y-auto">
            <Sidebar
              activePage={activePage}
              dataset={dataset}
              role={role}
              scopedFacilityId={scopedFacilityId}
              facilities={snapshot?.facilities ?? []}
              pendingTransfersCount={snapshot?.kpis.pendingTransferProposals ?? 0}
              onNavigate={handleNavigate}
              onDatasetChange={handleDatasetChange}
              onRoleChange={handleRoleChange}
              onScopedFacilityChange={setScopedFacilityId}
              onReset={() => void handleReset()}
            />
          </div>
        </aside>

        {mobileNavOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <button
              type="button"
              aria-label="Close navigation overlay"
              onClick={closeMobileNav}
              className="fixed inset-0 bg-slate-900/40"
            />
            <div
              ref={mobileNavRef}
              role="dialog"
              aria-modal="true"
              aria-label="Primary navigation"
              className="relative z-10 h-full w-72 border-r border-slate-200 bg-white"
            >
              <Sidebar
                activePage={activePage}
                dataset={dataset}
                role={role}
                scopedFacilityId={scopedFacilityId}
                facilities={snapshot?.facilities ?? []}
                pendingTransfersCount={snapshot?.kpis.pendingTransferProposals ?? 0}
                onNavigate={handleNavigate}
                onDatasetChange={handleDatasetChange}
                onRoleChange={handleRoleChange}
                onScopedFacilityChange={setScopedFacilityId}
                onReset={() => void handleReset()}
                onCloseMobile={closeMobileNav}
              />
            </div>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <TopHeader
            activePageTitle={activePageTitle}
            dataset={dataset}
            role={role}
            scopedFacilityShortName={scopedFacilityShortName}
            simulationActive={snapshot?.simulation.active ?? false}
            onOpenMobileNav={() => setMobileNavOpen(true)}
            onOpenSimulator={() => setSimulatorOpen(true)}
            onOpenAssistant={() => setAssistantOpen(true)}
          />

          <main
            id="main-content"
            className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8"
          >
            {loadError ? (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-white p-6 text-sm text-red-800"
              >
                <p className="font-semibold">Unable to load supply intelligence data</p>
                <p className="mt-1 text-xs">{loadError}</p>
                <button
                  type="button"
                  onClick={() => void loadSnapshot(dataset, role, scopedFacilityId)}
                  className="mt-4 min-h-[40px] rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
                >
                  Retry
                </button>
              </div>
            ) : loading && !snapshot ? (
              <div className="space-y-6" aria-busy="true" aria-label="Loading supply intelligence">
                <div className="h-8 w-72 rounded bg-slate-200 animate-pulse" />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="h-28 rounded-lg border border-slate-200 bg-white p-5">
                      <div className="h-3 w-28 rounded bg-slate-200 animate-pulse" />
                      <div className="mt-4 h-7 w-16 rounded bg-slate-200 animate-pulse" />
                    </div>
                  ))}
                </div>
                <div className="h-72 rounded-lg border border-slate-200 bg-white" />
              </div>
            ) : snapshot ? (
              <>
                {activePage === 'overview' && (
                  <OverviewView
                    snapshot={snapshot}
                    onInspectCell={handleInspectCell}
                    onExplainAction={(item) => setExplainItem(item)}
                    onReviewTransfer={(id) => {
                      setHighlightedTransferId(id ?? null);
                      setActivePage('transfers');
                    }}
                    onLogInventoryUpdate={handleLogInventoryUpdate}
                  />
                )}

                {activePage === 'forecasts' && (
                  <ForecastsView
                    snapshot={snapshot}
                    selectedFacilityId={selectedFacilityId}
                    selectedMedicineId={selectedMedicineId}
                    onSelectFacility={setSelectedFacilityId}
                    onSelectMedicine={setSelectedMedicineId}
                  />
                )}

                {activePage === 'expiry' && (
                  <ExpiryView
                    snapshot={snapshot}
                    onJumpToTransfers={() => setActivePage('transfers')}
                  />
                )}

                {activePage === 'transfers' && (
                  <TransfersView
                    snapshot={snapshot}
                    highlightedTransferId={highlightedTransferId}
                    onApproveTransfer={handleApproveTransfer}
                    onRejectTransfer={handleRejectTransfer}
                    onRequestEmergencyTransfer={handleEmergencyRequest}
                  />
                )}

                {activePage === 'procurement' && <ProcurementView snapshot={snapshot} />}
              </>
            ) : null}
          </main>
        </div>
      </div>

      <ExplainModal
        item={explainItem}
        onClose={() => setExplainItem(null)}
        onNavigateToAction={handleNavigateFromExplain}
      />

      {snapshot && (
        <>
          <SimulatorDrawer
            open={simulatorOpen}
            snapshot={snapshot}
            onClose={() => setSimulatorOpen(false)}
            onApplySimulation={handleApplySimulation}
          />
          <AssistantDrawer
            open={assistantOpen}
            snapshot={snapshot}
            activePage={activePage}
            selectedFacilityId={selectedFacilityId}
            selectedMedicineId={selectedMedicineId}
            onClose={() => setAssistantOpen(false)}
            onAnnounce={announce}
          />
        </>
      )}
    </div>
  );
}
