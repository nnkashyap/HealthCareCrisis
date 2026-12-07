import { z } from 'zod';
import {
  MAX_ASSISTANT_QUERY_LENGTH,
  MAX_DECISION_REASON_LENGTH,
  MAX_LEAD_TIME_DELTA_DAYS,
  MAX_SIMULATION_MULTIPLIER,
  MIN_SIMULATION_MULTIPLIER,
} from './constants.ts';

export const DatasetIdSchema = z.enum(['reference', 'regional']);
export const UserRoleSchema = z.enum(['COORDINATOR', 'PHARMACIST']);

export const IntelligenceQuerySchema = z
  .object({
    dataset: DatasetIdSchema.default('reference'),
    role: UserRoleSchema.default('COORDINATOR'),
    facilityId: z.string().min(1).max(64).optional(),
  })
  .strict();

export const TransferDecisionSchema = z
  .object({
    dataset: DatasetIdSchema,
    proposalId: z.string().min(1).max(120),
    decision: z.enum(['APPROVE', 'REJECT']),
    modifiedQuantity: z.number().int().positive().max(100_000).optional(),
    reason: z.string().trim().max(MAX_DECISION_REASON_LENGTH).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.decision === 'REJECT' && (!val.reason || val.reason.length < 3)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'A rejection reason (at least 3 characters) is required for audit compliance.',
      });
    }
  });

export const EmergencyTransferRequestSchema = z
  .object({
    dataset: DatasetIdSchema,
    facilityId: z.string().min(1).max(64),
    medicineId: z.string().min(1).max(64),
    requestedQuantity: z.number().int().positive().max(50_000),
    note: z.string().trim().min(3).max(MAX_DECISION_REASON_LENGTH),
  })
  .strict();

export const InventoryUpdateSchema = z
  .object({
    dataset: DatasetIdSchema,
    facilityId: z.string().min(1).max(64),
    medicineId: z.string().min(1).max(64),
    updateType: z.enum(['CONSUMPTION_SPIKE', 'STOCK_RECEIPT']),
    units: z.number().int().positive().max(50_000),
    expiryDaysFromNow: z.number().int().min(10).max(730).optional(),
    note: z.string().trim().max(240).optional(),
  })
  .strict();

export const SimulationRequestSchema = z
  .object({
    dataset: DatasetIdSchema,
    active: z.boolean(),
    label: z.string().trim().min(1).max(120),
    targetFacilityId: z.string().min(1).max(64),
    targetMedicineId: z.string().min(1).max(64),
    demandMultiplier: z
      .number()
      .min(MIN_SIMULATION_MULTIPLIER)
      .max(MAX_SIMULATION_MULTIPLIER),
    supplierLeadTimeDeltaDays: z.number().int().min(0).max(MAX_LEAD_TIME_DELTA_DAYS),
    disableColdChainFacilityId: z.string().min(1).max(64).nullable().default(null),
  })
  .strict();

export const AssistantQuerySchema = z
  .object({
    dataset: DatasetIdSchema,
    role: UserRoleSchema,
    scopedFacilityId: z.string().min(1).max(64).nullable().optional(),
    activePage: z
      .enum(['overview', 'forecasts', 'expiry', 'transfers', 'procurement'])
      .default('overview'),
    selectedFacilityId: z.string().min(1).max(64).nullable().optional(),
    selectedMedicineId: z.string().min(1).max(64).nullable().optional(),
    message: z.string().trim().min(2).max(MAX_ASSISTANT_QUERY_LENGTH),
  })
  .strict();

export const ResetDatasetSchema = z
  .object({
    dataset: DatasetIdSchema,
  })
  .strict();
