import { Router, type Request, type Response } from 'express';
import { supplyRepository } from '../data/repository.ts';
import {
  AssistantQuerySchema,
  EmergencyTransferRequestSchema,
  IntelligenceQuerySchema,
  InventoryUpdateSchema,
  ResetDatasetSchema,
  SimulationRequestSchema,
  TransferDecisionSchema,
} from '../domain/schemas.ts';
import { generateSupplyAssistantReply } from '../services/aiAssistant.ts';
import {
  canApproveTransfers,
  canMutateFacilityInventory,
  resolveRequestRole,
} from '../services/security.ts';
import {
  assistantRateLimiter,
  createRateLimitMiddleware,
  mutationRateLimiter,
  simulationRateLimiter,
} from './middleware.ts';

function readHeaderFacility(req: Request): string | null {
  return typeof req.headers['x-user-facility'] === 'string' ? req.headers['x-user-facility'] : null;
}

/**
 * Builds the modular Express API router for MedBridge AI supply-chain endpoints.
 */
export function createApiRouter(): Router {
  const router = Router();

  const limitMutations = createRateLimitMiddleware(
    mutationRateLimiter,
    'Too many mutation requests. Please wait before retrying.'
  );
  const limitSimulation = createRateLimitMiddleware(
    simulationRateLimiter,
    'Too many simulation requests. Please wait before running another scenario.'
  );
  const limitAssistant = createRateLimitMiddleware(
    assistantRateLimiter,
    'Assistant rate limit reached. Please retry shortly.'
  );

  // GET /api/health — Lightweight liveness/readiness endpoint
  router.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'medbridge-ai' });
  });

  // GET /api/intelligence — Full computed intelligence snapshot
  router.get('/intelligence', (req: Request, res: Response) => {
    const parsed = IntelligenceQuerySchema.safeParse({
      dataset: req.query.dataset ?? 'reference',
      role: req.query.role ?? resolveRequestRole(req.headers['x-user-role']),
      ...(typeof req.query.facilityId === 'string' && req.query.facilityId.length > 0
        ? { facilityId: req.query.facilityId }
        : {}),
    });

    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid query parameters.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const snapshot = supplyRepository.getSnapshot({
      datasetId: parsed.data.dataset,
      role: parsed.data.role,
      scopedFacilityId: parsed.data.facilityId ?? null,
    });
    res.json(snapshot);
  });

  // POST /api/transfers — Coordinator-only RBAC transfer approval/rejection
  router.post('/transfers', limitMutations, (req: Request, res: Response) => {
    const role = resolveRequestRole(req.headers['x-user-role']);
    if (!canApproveTransfers(role)) {
      res.status(403).json({
        error:
          'Forbidden: Only a District Supply Coordinator can approve or reject inter-facility transfers.',
      });
      return;
    }

    const parsed = TransferDecisionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid transfer decision payload.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const result = supplyRepository.decideTransfer({
      datasetId: parsed.data.dataset,
      proposalId: parsed.data.proposalId,
      decision: parsed.data.decision,
      actorLabel: 'District Supply Coordinator',
      ...(parsed.data.modifiedQuantity !== undefined
        ? { modifiedQuantity: parsed.data.modifiedQuantity }
        : {}),
      ...(parsed.data.reason !== undefined ? { reason: parsed.data.reason } : {}),
    });

    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    res.json({ transfer: result.transfer, snapshot: result.snapshot });
  });

  // POST /api/transfers/request — Emergency inter-facility transfer request
  router.post('/transfers/request', limitMutations, (req: Request, res: Response) => {
    const role = resolveRequestRole(req.headers['x-user-role']);
    const headerFacility = readHeaderFacility(req);

    const parsed = EmergencyTransferRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid emergency transfer request payload.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    if (!canMutateFacilityInventory(role, headerFacility, parsed.data.facilityId)) {
      res.status(403).json({
        error:
          'Forbidden: Pharmacists can only request emergency transfers for their assigned facility.',
      });
      return;
    }

    const result = supplyRepository.recordEmergencyRequest({
      datasetId: parsed.data.dataset,
      facilityId: parsed.data.facilityId,
      medicineId: parsed.data.medicineId,
      requestedQuantity: parsed.data.requestedQuantity,
      note: parsed.data.note,
      actorRole: role,
    });

    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    const snapshot = supplyRepository.getSnapshot({
      datasetId: parsed.data.dataset,
      role,
      scopedFacilityId: role === 'PHARMACIST' ? parsed.data.facilityId : null,
    });
    res.status(201).json({ entry: result.entry, snapshot });
  });

  // POST /api/inventory — Log local consumption spike or stock receipt (facility-scoped RBAC)
  router.post('/inventory', limitMutations, (req: Request, res: Response) => {
    const role = resolveRequestRole(req.headers['x-user-role']);
    const headerFacility = readHeaderFacility(req);

    const parsed = InventoryUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid inventory update payload.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    if (!canMutateFacilityInventory(role, headerFacility, parsed.data.facilityId)) {
      res.status(403).json({
        error: 'Forbidden: Pharmacists can only log stock updates for their assigned facility.',
      });
      return;
    }

    const result = supplyRepository.recordInventoryUpdate({
      datasetId: parsed.data.dataset,
      facilityId: parsed.data.facilityId,
      medicineId: parsed.data.medicineId,
      updateType: parsed.data.updateType,
      units: parsed.data.units,
      actorRole: role,
      ...(parsed.data.expiryDaysFromNow !== undefined
        ? { expiryDaysFromNow: parsed.data.expiryDaysFromNow }
        : {}),
      ...(parsed.data.note !== undefined ? { note: parsed.data.note } : {}),
    });

    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }
    res.json({ snapshot: result.snapshot });
  });

  // POST /api/simulate — Rate-limited What-If stress simulator
  router.post('/simulate', limitSimulation, (req: Request, res: Response) => {
    const role = resolveRequestRole(req.headers['x-user-role']);
    const parsed = SimulationRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid simulation parameters.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const snapshot = supplyRepository.applySimulation(
      parsed.data.dataset,
      {
        active: parsed.data.active,
        label: parsed.data.label,
        targetFacilityId: parsed.data.targetFacilityId,
        targetMedicineId: parsed.data.targetMedicineId,
        demandMultiplier: parsed.data.demandMultiplier,
        supplierLeadTimeDeltaDays: parsed.data.supplierLeadTimeDeltaDays,
        disableColdChainFacilityId: parsed.data.disableColdChainFacilityId,
      },
      role
    );
    res.json({ snapshot });
  });

  // POST /api/assistant — Rate-limited Hybrid AI Decision Intelligence Copilot
  router.post('/assistant', limitAssistant, async (req: Request, res: Response) => {
    const parsed = AssistantQuerySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid assistant query payload.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const snapshot = supplyRepository.getSnapshot({
      datasetId: parsed.data.dataset,
      role: parsed.data.role,
      scopedFacilityId: parsed.data.scopedFacilityId ?? null,
    });

    try {
      const reply = await generateSupplyAssistantReply({
        snapshot,
        activePage: parsed.data.activePage,
        selectedFacilityId: parsed.data.selectedFacilityId ?? null,
        selectedMedicineId: parsed.data.selectedMedicineId ?? null,
        rawMessage: parsed.data.message,
      });
      res.json(reply);
    } catch {
      res.status(500).json({
        error: 'Unable to process supply intelligence query right now.',
      });
    }
  });

  // POST /api/reset — Resets active dataset to clean seeded baseline
  router.post('/reset', limitMutations, (req: Request, res: Response) => {
    const role = resolveRequestRole(req.headers['x-user-role']);
    const parsed = ResetDatasetSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid dataset reset payload.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }
    const snapshot = supplyRepository.resetDataset(parsed.data.dataset, role);
    res.json({ snapshot });
  });

  return router;
}
