import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowRightLeft,
  CalendarClock,
  LayoutDashboard,
  Menu,
  MessageSquareText,
  RotateCcw,
  ShoppingCart,
  SlidersHorizontal,
  X,
} from 'lucide-react';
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
import { OverviewView } from './components/dashboard/OverviewView';
import { ForecastsView } from './components/forecasts/ForecastsView';
import { ExpiryView } from './components/expiry/ExpiryView';
import { TransfersView } from './components/transfers/TransfersView';
import { ProcurementView } from './components/procurement/ProcurementView';
import { SimulatorDrawer } from './components/drawers/SimulatorDrawer';
import { AssistantDrawer } from './components/drawers/AssistantDrawer';
import { ExplainModal } from './components/ui/ExplainModal';

type ActivePage = 'overview' | 'forecasts' | 'expiry' | 'transfers' | 'procurement';

const NAV_ITEMS: { id: ActivePage; label: string; Icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Command Center', Icon: LayoutDashboard },
  { id: 'forecasts', label: 'Stockout Forecasts', Icon: Activity },
  { id: 'expiry', label: 'Expiry & FEFO', Icon: CalendarClock },
  { id: 'transfers', label: 'Redistribution Hub', Icon: ArrowRightLeft },
  { id: 'procurement', label: 'Procurement Planner', Icon: ShoppingCart },
];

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

  const announce = useCallback((msg: string) => {
    setLiveStatus(msg);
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
        setSnapshot(data);

        // Keep facility/medicine selections valid when switching datasets
        const validFac = data.facilities.some((f) => f.id === facId)
          ? facId
          : data.facilities[0]?.id ?? '';
        if (validFac !== facId) setScopedFacilityId(validFac);

        setSelectedFacilityId((prev) =>
          data.facilities.some((f) => f.id === prev) ? prev : data.facilities[0]?.id ?? ''
        );
        setSelectedMedicineId((prev) =>
          data.medicines.some((m) => m.id === prev) ? prev : data.medicines[0]?.id ?? ''
        );
      } catch (err) {
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load supply intelligence telemetry.'
        );
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadSnapshot(dataset, role, scopedFacilityId);
  }, [dataset, role, scopedFacilityId, loadSnapshot]);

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
    announce(`Rejected transfer proposal and recorded reason in audit trail.`);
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
    // Re-fetch scoped snapshot if Pharmacist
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

  const activePageTitle =
    NAV_ITEMS.find((n) => n.id === activePage)?.label ?? 'Command Center';

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between">
      <div>
        {/* Brand Wordmark (single clean line) */}
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <button
            type="button"
            onClick={() => {
              setActivePage('overview');
              setMobileNavOpen(false);
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap"
          >
            MedBridge AI
          </button>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Primary Navigation */}
        <nav aria-label="Primary" className="space-y-1 px-3 py-4">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = activePage === id;
            const badgeCount =
              id === 'transfers' && snapshot
                ? snapshot.kpis.pendingTransferProposals
                : null;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setActivePage(id);
                  setMobileNavOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 text-teal-900'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-teal-800' : 'text-slate-500'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </span>
                {badgeCount !== null && badgeCount > 0 && (
                  <span className="font-mono text-xs font-semibold tabular-nums text-teal-800">
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Operational Context Controls */}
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
              onChange={(e) => handleDatasetChange(e.target.value as DatasetId)}
              className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-900"
            >
              <option value="reference">Reference Scenario (A/B/C)</option>
              <option value="regional">Regional Network (6 Facilities)</option>
            </select>
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-700">
              Operational Persona (RBAC)
            </p>
            <div
              className="mt-1.5 grid grid-cols-2 gap-1 rounded-md bg-slate-100 p-1"
              role="group"
              aria-label="Switch operational persona"
            >
              <button
                type="button"
                aria-pressed={role === 'COORDINATOR'}
                onClick={() => handleRoleChange('COORDINATOR')}
                className={`rounded px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  role === 'COORDINATOR'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Coordinator
              </button>
              <button
                type="button"
                aria-pressed={role === 'PHARMACIST'}
                onClick={() => handleRoleChange('PHARMACIST')}
                className={`rounded px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  role === 'PHARMACIST'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pharmacist
              </button>
            </div>
          </div>

          {role === 'PHARMACIST' && snapshot && (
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
                onChange={(e) => setScopedFacilityId(e.target.value)}
                className="mt-1.5 block w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-900"
              >
                {snapshot.facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.shortName}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Sidebar Footer Actions */}
      <div className="border-t border-slate-200 p-4">
        <button
          type="button"
          onClick={() => void handleReset()}
          className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset Scenario Data</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* WCAG 2.1 AA Skip-to-Content Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-teal-800 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* Accessible Polite Live Region */}
      <div role="status" aria-live="polite" className="sr-only">
        {liveStatus}
      </div>

      <div className="flex min-h-screen">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block">
          <div className="sticky top-0 h-screen overflow-y-auto">{sidebarContent}</div>
        </aside>

        {/* Mobile Drawer Sidebar */}
        {mobileNavOpen && (
          <div
            className="fixed inset-0 z-40 flex bg-slate-900/40 lg:hidden"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMobileNavOpen(false);
            }}
          >
            <aside className="h-full w-72 border-r border-slate-200 bg-white">
              {sidebarContent}
            </aside>
          </div>
        )}

        {/* Workspace Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Workspace Header (Breadcrumb + 2 focused actions) */}
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
                className="inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 lg:hidden"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>

              <div className="min-w-0 truncate text-sm">
                <span className="hidden font-medium text-slate-500 sm:inline">
                  MedBridge AI
                </span>
                <span
                  className="mx-2 hidden text-slate-300 sm:inline"
                  aria-hidden="true"
                >
                  /
                </span>
                <span className="font-semibold text-slate-900">{activePageTitle}</span>
                <span className="ml-3 hidden text-xs text-slate-500 md:inline">
                  {dataset === 'reference'
                    ? 'Reference Scenario (A/B/C)'
                    : 'Regional Network'}
                  {' · '}
                  {role === 'COORDINATOR'
                    ? 'District Coordinator'
                    : `Pharmacist (${
                        snapshot?.facilities.find((f) => f.id === scopedFacilityId)
                          ?.shortName ?? 'Local'
                      })`}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setSimulatorOpen(true)}
                aria-label="What-If Simulator"
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:px-3.5 ${
                  snapshot?.simulation.active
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
                onClick={() => setAssistantOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 sm:px-3.5"
              >
                <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>AI Copilot</span>
              </button>
            </div>
          </header>

          {/* Main Content Viewport */}
          <main id="main-content" className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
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
                  className="mt-4 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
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

      {/* Accessible Modals & Slide-Over Drawers */}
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
