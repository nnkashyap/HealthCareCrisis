import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { createReferenceScenarioDataset } from '../../src/data/referenceScenario.ts';
import { computeIntelligenceSnapshot } from '../../src/domain/engine.ts';
import { OverviewView } from '../../src/components/dashboard/OverviewView.tsx';
import { ForecastsView } from '../../src/components/forecasts/ForecastsView.tsx';
import { ExpiryView } from '../../src/components/expiry/ExpiryView.tsx';
import { TransfersView } from '../../src/components/transfers/TransfersView.tsx';
import { ProcurementView } from '../../src/components/procurement/ProcurementView.tsx';
import { ExplainModal } from '../../src/components/ui/ExplainModal.tsx';
import { SimulatorDrawer } from '../../src/components/drawers/SimulatorDrawer.tsx';
import { AssistantDrawer } from '../../src/components/drawers/AssistantDrawer.tsx';

const noop = () => undefined;
const asyncNoop = async () => undefined;

function getReferenceSnapshot() {
  return computeIntelligenceSnapshot({
    dataset: createReferenceScenarioDataset(),
    role: 'COORDINATOR',
    scopedFacilityId: null,
  });
}

test('All primary workspace views render WCAG 2.1 AA semantics, table captions, and AA contrast classes', () => {
  const snapshot = getReferenceSnapshot();

  const overviewHtml = renderToStaticMarkup(
    <OverviewView
      snapshot={snapshot}
      onInspectCell={noop}
      onExplainAction={noop}
      onReviewTransfer={noop}
      onLogInventoryUpdate={asyncNoop}
    />
  );
  assert.equal((overviewHtml.match(/<h1[\s>]/g) ?? []).length, 1);
  assert.ok(overviewHtml.includes('<caption'));
  assert.ok(overviewHtml.includes('scope="col"'));
  assert.ok(overviewHtml.includes('scope="row"'));
  assert.match(overviewHtml, /critical/i, 'Non-color-only risk label present');
  assert.equal(overviewHtml.includes('text-slate-400'), false, 'No low-contrast text-slate-400');

  const forecastsHtml = renderToStaticMarkup(
    <ForecastsView
      snapshot={snapshot}
      selectedFacilityId="fac-a"
      selectedMedicineId="med-x"
      onSelectFacility={noop}
      onSelectMedicine={noop}
    />
  );
  assert.equal((forecastsHtml.match(/<h1[\s>]/g) ?? []).length, 1);
  assert.ok(forecastsHtml.includes('aria-describedby="depletion-summary-'));
  assert.ok(forecastsHtml.includes('aria-describedby="history-summary-'));
  assert.ok(forecastsHtml.includes('for="forecast-facility-select"'));
  assert.ok(forecastsHtml.includes('for="forecast-medicine-select"'));

  const expiryHtml = renderToStaticMarkup(
    <ExpiryView snapshot={snapshot} onJumpToTransfers={noop} />
  );
  assert.equal((expiryHtml.match(/<h1[\s>]/g) ?? []).length, 1);
  assert.ok(expiryHtml.includes('<caption'));
  assert.ok(expiryHtml.includes('for="expiry-search"'));
  assert.equal(expiryHtml.includes('text-slate-400'), false);

  const transfersHtml = renderToStaticMarkup(
    <TransfersView
      snapshot={snapshot}
      highlightedTransferId={null}
      onApproveTransfer={asyncNoop}
      onRejectTransfer={asyncNoop}
      onRequestEmergencyTransfer={asyncNoop}
    />
  );
  assert.equal((transfersHtml.match(/<h1[\s>]/g) ?? []).length, 1);
  assert.ok(transfersHtml.includes('role="tablist"'));
  assert.ok(transfersHtml.includes('role="tab"'));
  assert.equal(transfersHtml.includes('text-slate-400'), false);

  const procurementHtml = renderToStaticMarkup(<ProcurementView snapshot={snapshot} />);
  assert.equal((procurementHtml.match(/<h1[\s>]/g) ?? []).length, 1);
  assert.ok(procurementHtml.includes('<caption'));
  assert.ok(procurementHtml.includes('scope="col"'));
  assert.equal(procurementHtml.includes('text-slate-400'), false);
});

test('Modals and slide-over drawers expose role="dialog", aria-modal="true", aria-labelledby, and close controls', () => {
  const snapshot = getReferenceSnapshot();
  const actionItem = snapshot.priorityQueue[0];
  assert.ok(actionItem);

  const explainHtml = renderToStaticMarkup(
    <ExplainModal item={actionItem} onClose={noop} onNavigateToAction={noop} />
  );
  assert.ok(explainHtml.includes('role="dialog"'));
  assert.ok(explainHtml.includes('aria-modal="true"'));
  assert.ok(explainHtml.includes('aria-labelledby="explain-modal-title"'));
  assert.ok(explainHtml.includes('aria-label="Close explanation dialog"'));

  const simHtml = renderToStaticMarkup(
    <SimulatorDrawer open={true} snapshot={snapshot} onClose={noop} onApplySimulation={asyncNoop} />
  );
  assert.ok(simHtml.includes('role="dialog"'));
  assert.ok(simHtml.includes('aria-modal="true"'));
  assert.ok(simHtml.includes('aria-labelledby="simulator-drawer-title"'));
  assert.ok(simHtml.includes('for="sim-demand-slider"'));
  assert.ok(simHtml.includes('for="sim-lead-slider"'));

  const assistantHtml = renderToStaticMarkup(
    <AssistantDrawer
      open={true}
      snapshot={snapshot}
      activePage="overview"
      selectedFacilityId="fac-a"
      selectedMedicineId="med-x"
      onClose={noop}
      onAnnounce={noop}
    />
  );
  assert.ok(assistantHtml.includes('role="dialog"'));
  assert.ok(assistantHtml.includes('aria-modal="true"'));
  assert.ok(assistantHtml.includes('aria-labelledby="assistant-drawer-title"'));
  assert.ok(assistantHtml.includes('aria-live="polite"'));
  assert.ok(assistantHtml.includes('for="copilot-query-input"'));
  assert.equal(assistantHtml.includes('text-slate-400'), false);
});
