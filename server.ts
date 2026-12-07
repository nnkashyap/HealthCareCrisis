import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { supplyRepository } from './src/data/repository.ts';
import {
  AssistantQuerySchema,
  EmergencyTransferRequestSchema,
  IntelligenceQuerySchema,
  InventoryUpdateSchema,
  ResetDatasetSchema,
  SimulationRequestSchema,
  TransferDecisionSchema,
} from './src/domain/schemas.ts';
import { generateSupplyAssistantReply } from './src/services/aiAssistant.ts';
import {
  canApproveTransfers,
  canMutateFacilityInventory,
  resolveRequestRole,
  TokenBucketRateLimiter,
} from './src/services/security.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const assistantRateLimiter = new TokenBucketRateLimiter(12, 0.5);
export const simulationRateLimiter = new TokenBucketRateLimiter(25, 1.0);

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return (raw?.split(',')[0]?.trim() || req.ip || 'local-client').slice(0, 64);
}

/**
 * Builds the Express application with strict security headers, Zod validation,
 * RBAC enforcement, rate limiting, and supply intelligence API routes.
 */
export function createApp(): express.Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // HTTP Security Headers (iframe-compatible for AI Studio preview)
  const isProd = process.env.NODE_ENV === 'production';
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: blob:",
        isProd ? "connect-src 'self'" : "connect-src 'self' ws: wss:",
        "object-src 'none'",
        "base-uri 'self'",
      ].join('; ')
    );
    next();
  });

  // GET /api/intelligence — Returns full computed intelligence snapshot
  app.get('/api/intelligence', (req: Request, res: Response) => {
    const parsed = IntelligenceQuerySchema.safeParse({
      dataset: req.query.dataset ?? 'reference',
      role: req.query.role ?? resolveRequestRole(req.headers['x-user-role']),
      facilityId:
        typeof req.query.facilityId === 'string' && req.query.facilityId.length > 0
          ? req.query.facilityId
          : undefined,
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

  // POST /api/transfers — Coordinator-only RBAC endpoint for transfer approval/rejection
  app.post('/api/transfers', (req: Request, res: Response) => {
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
      modifiedQuantity: parsed.data.modifiedQuantity,
      reason: parsed.data.reason,
      actorLabel: 'District Supply Coordinator',
    });

    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    res.json({
      transfer: result.transfer,
      snapshot: result.snapshot,
    });
  });

  // POST /api/transfers/request — Pharmacist or Coordinator emergency transfer request
  app.post('/api/transfers/request', (req: Request, res: Response) => {
    const role = resolveRequestRole(req.headers['x-user-role']);
    const headerFacility =
      typeof req.headers['x-user-facility'] === 'string'
        ? req.headers['x-user-facility']
        : null;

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
        error: 'Forbidden: Pharmacists can only request emergency transfers for their assigned facility.',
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
  app.post('/api/inventory', (req: Request, res: Response) => {
    const role = resolveRequestRole(req.headers['x-user-role']);
    const headerFacility =
      typeof req.headers['x-user-facility'] === 'string'
        ? req.headers['x-user-facility']
        : null;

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
      expiryDaysFromNow: parsed.data.expiryDaysFromNow,
      note: parsed.data.note,
      actorRole: role,
    });

    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    res.json({ snapshot: result.snapshot });
  });

  // POST /api/simulate — Rate-limited What-If stress simulator
  app.post('/api/simulate', (req: Request, res: Response) => {
    const rateCheck = simulationRateLimiter.consume(getClientKey(req));
    if (!rateCheck.allowed) {
      res.setHeader('Retry-After', String(rateCheck.retryAfterSeconds));
      res.status(429).json({
        error: 'Too many simulation requests. Please wait before running another scenario.',
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      });
      return;
    }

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
  app.post('/api/assistant', async (req: Request, res: Response) => {
    const rateCheck = assistantRateLimiter.consume(getClientKey(req));
    if (!rateCheck.allowed) {
      res.setHeader('Retry-After', String(rateCheck.retryAfterSeconds));
      res.status(429).json({
        error: 'Assistant rate limit reached. Please retry shortly.',
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      });
      return;
    }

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

  // POST /api/reset — Resets active simulation dataset to clean seeded state
  app.post('/api/reset', (req: Request, res: Response) => {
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

  // Safe JSON parse error handler (never leaks stack traces)
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

async function startServer(): Promise<void> {
  const app = createApp();
  const port = Number(process.env.PORT ?? 3000);
  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const useStaticDist =
    process.env.NODE_ENV === 'production' ||
    (process.env.NODE_ENV !== 'development' && fs.existsSync(distIndex));

  if (useStaticDist) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(distIndex);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`MedBridge AI server listening on http://localhost:${port}`);
  });
}

// Only start listening when executed directly (not when imported by unit/API tests)
const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectExecution) {
  void startServer();
}
