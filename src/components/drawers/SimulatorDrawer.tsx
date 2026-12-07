import { useRef, useState } from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { DEFAULT_SIMULATION_PARAMS } from '../../domain/engine';
import type { IntelligenceSnapshot, WhatIfSimulationParams } from '../../domain/types';
import { useFocusTrap } from '../../hooks/useFocusTrap';

interface SimulatorDrawerProps {
  open: boolean;
  snapshot: IntelligenceSnapshot;
  onClose: () => void;
  onApplySimulation: (sim: WhatIfSimulationParams) => Promise<void>;
}

export function SimulatorDrawer({
  open,
  snapshot,
  onClose,
  onApplySimulation,
}: SimulatorDrawerProps) {
  const drawerRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const syncKey = `${snapshot.datasetId}:${snapshot.stateHash}`;
  const [draftState, setDraftState] = useState<{
    key: string;
    params: WhatIfSimulationParams;
  } | null>(null);
  const [applying, setApplying] = useState(false);

  const draft = draftState?.key === syncKey ? draftState.params : snapshot.simulation;

  const setDraft = (
    updater: WhatIfSimulationParams | ((prev: WhatIfSimulationParams) => WhatIfSimulationParams)
  ) => {
    setDraftState((prev) => {
      const current = prev?.key === syncKey ? prev.params : snapshot.simulation;
      const next = typeof updater === 'function' ? updater(current) : updater;
      return { key: syncKey, params: next };
    });
  };

  useFocusTrap(open, drawerRef, onClose, closeBtnRef);

  if (!open) return null;

  const firstFac = snapshot.facilities[0];
  const secondFac = snapshot.facilities[1] ?? firstFac;
  const firstMed = snapshot.medicines[0];

  const presets: { title: string; description: string; params: WhatIfSimulationParams }[] = [
    {
      title: `Monsoon Outbreak (+80% Demand at ${firstFac?.shortName ?? 'Facility A'})`,
      description:
        'Simulates an acute respiratory/antibiotic surge compressing stockout timelines.',
      params: {
        active: true,
        label: `Monsoon Outbreak (+80% at ${firstFac?.shortName ?? 'Facility A'})`,
        targetFacilityId: firstFac?.id ?? 'ALL',
        targetMedicineId: firstMed?.id ?? 'ALL',
        demandMultiplier: 1.8,
        supplierLeadTimeDeltaDays: 0,
        disableColdChainFacilityId: null,
      },
    },
    {
      title: 'Regional Supplier Delay (+7 Days Lead Time)',
      description: 'Models wholesale transport disruption across all essential medicines.',
      params: {
        active: true,
        label: 'Supplier Delay (+7d Lead Time)',
        targetFacilityId: 'ALL',
        targetMedicineId: 'ALL',
        demandMultiplier: 1.0,
        supplierLeadTimeDeltaDays: 7,
        disableColdChainFacilityId: null,
      },
    },
    {
      title: `Cold-Chain Outage (${secondFac?.shortName ?? 'Facility B'})`,
      description: 'Disables refrigerated storage to verify automated cold-chain transfer blocks.',
      params: {
        active: true,
        label: `Cold-Chain Outage (${secondFac?.shortName ?? 'Facility B'})`,
        targetFacilityId: 'ALL',
        targetMedicineId: 'ALL',
        demandMultiplier: 1.0,
        supplierLeadTimeDeltaDays: 0,
        disableColdChainFacilityId: secondFac?.id ?? null,
      },
    },
  ];

  const runApply = async (sim: WhatIfSimulationParams) => {
    setApplying(true);
    try {
      await onApplySimulation(sim);
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Close What-If Simulator overlay"
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/40"
      />
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="simulator-drawer-title"
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-teal-800" aria-hidden="true" />
            <h2 id="simulator-drawer-title" className="text-base font-semibold text-slate-900">
              What-If Stress Simulator
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close What-If Simulator"
            className="inline-flex h-10 w-10 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          <div>
            <h3 className="text-xs font-semibold text-slate-700">One-Click Disruption Presets</h3>
            <div className="mt-2.5 space-y-2">
              {presets.map((preset) => (
                <button
                  key={preset.title}
                  type="button"
                  disabled={applying}
                  onClick={() => {
                    setDraft(preset.params);
                    void runApply(preset.params);
                  }}
                  className="block w-full rounded-md border border-slate-200 bg-slate-50/70 p-3 text-left hover:border-teal-700 hover:bg-white transition-colors"
                >
                  <p className="text-xs font-semibold text-slate-900">{preset.title}</p>
                  <p className="mt-0.5 text-xs text-slate-600">{preset.description}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4 border-t border-slate-200 pt-5">
            <h3 className="text-xs font-semibold text-slate-700">Custom Parameter Controls</h3>

            <div>
              <label htmlFor="sim-facility" className="block text-xs font-medium text-slate-700">
                Target Facility
              </label>
              <select
                id="sim-facility"
                value={draft.targetFacilityId}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    active: true,
                    label: 'Custom Stress Scenario',
                    targetFacilityId: e.target.value,
                  }))
                }
                className="mt-1 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="ALL">All Facilities in Network</option>
                {snapshot.facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="sim-medicine" className="block text-xs font-medium text-slate-700">
                Target Medicine
              </label>
              <select
                id="sim-medicine"
                value={draft.targetMedicineId}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    active: true,
                    label: 'Custom Stress Scenario',
                    targetMedicineId: e.target.value,
                  }))
                }
                className="mt-1 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                <option value="ALL">All Essential Medicines</option>
                {snapshot.medicines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="sim-demand-slider" className="text-xs font-medium text-slate-700">
                  Demand Surge Multiplier
                </label>
                <span className="font-mono text-xs font-semibold tabular-nums text-teal-800">
                  {draft.demandMultiplier.toFixed(2)}x (
                  {draft.demandMultiplier >= 1
                    ? `+${Math.round((draft.demandMultiplier - 1) * 100)}%`
                    : `${Math.round((draft.demandMultiplier - 1) * 100)}%`}
                  )
                </span>
              </div>
              <input
                id="sim-demand-slider"
                type="range"
                min={0.5}
                max={3.0}
                step={0.1}
                value={draft.demandMultiplier}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    active: true,
                    label: `Demand ${Number(e.target.value).toFixed(1)}x Surge`,
                    demandMultiplier: Number(e.target.value),
                  }))
                }
                aria-describedby="sim-demand-hint"
                className="mt-2 w-full accent-teal-700"
              />
              <p id="sim-demand-hint" className="mt-1 text-[11px] text-slate-600">
                Adjusts weighted daily consumption rate across targeted scope.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="sim-lead-slider" className="text-xs font-medium text-slate-700">
                  Supplier Lead Time Delay
                </label>
                <span className="font-mono text-xs font-semibold tabular-nums text-amber-800">
                  +{draft.supplierLeadTimeDeltaDays} days
                </span>
              </div>
              <input
                id="sim-lead-slider"
                type="range"
                min={0}
                max={14}
                step={1}
                value={draft.supplierLeadTimeDeltaDays}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    active: true,
                    label: `Lead Time +${e.target.value}d Delay`,
                    supplierLeadTimeDeltaDays: Number(e.target.value),
                  }))
                }
                aria-describedby="sim-lead-hint"
                className="mt-2 w-full accent-teal-700"
              />
              <p id="sim-lead-hint" className="mt-1 text-[11px] text-slate-600">
                Extends supplier replenishment windows and shifts Reorder Points.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-5 py-4">
          <button
            type="button"
            disabled={applying}
            onClick={() => {
              setDraft(DEFAULT_SIMULATION_PARAMS);
              void runApply(DEFAULT_SIMULATION_PARAMS);
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Restore Baseline</span>
          </button>

          <button
            type="button"
            disabled={applying}
            onClick={() =>
              void runApply({
                ...draft,
                active:
                  draft.demandMultiplier !== 1.0 ||
                  draft.supplierLeadTimeDeltaDays > 0 ||
                  draft.disableColdChainFacilityId !== null,
              })
            }
            className="min-h-[40px] rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {applying ? 'Recomputing...' : 'Apply Scenario'}
          </button>
        </div>
      </div>
    </div>
  );
}
