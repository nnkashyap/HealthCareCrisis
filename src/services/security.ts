import type { UserRole } from '../domain/types.ts';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface BucketState {
  tokens: number;
  lastRefillMs: number;
}

/**
 * Lightweight in-memory Token Bucket rate limiter for API abuse protection.
 */
export class TokenBucketRateLimiter {
  private readonly capacity: number;
  private readonly refillPerSecond: number;
  private readonly buckets: Map<string, BucketState> = new Map();

  constructor(capacity: number, refillPerSecond: number) {
    this.capacity = capacity;
    this.refillPerSecond = refillPerSecond;
  }

  public consume(key: string, nowMs = Date.now()): RateLimitResult {
    const existing = this.buckets.get(key);
    let tokens = this.capacity;
    let lastRefillMs = nowMs;

    if (existing) {
      const elapsedSec = Math.max(0, (nowMs - existing.lastRefillMs) / 1000);
      tokens = Math.min(this.capacity, existing.tokens + elapsedSec * this.refillPerSecond);
      lastRefillMs = nowMs;
    }

    if (tokens < 1) {
      const deficit = 1 - tokens;
      const retryAfterSeconds = Math.max(1, Math.ceil(deficit / this.refillPerSecond));
      this.buckets.set(key, { tokens, lastRefillMs });
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    const updatedTokens = tokens - 1;
    this.buckets.set(key, { tokens: updatedTokens, lastRefillMs });
    return {
      allowed: true,
      remaining: Math.floor(updatedTokens),
      retryAfterSeconds: 0,
    };
  }

  public reset(): void {
    this.buckets.clear();
  }
}

/**
 * Extracts and validates the operational persona role from request headers.
 */
export function resolveRequestRole(headerValue: unknown): UserRole {
  if (headerValue === 'PHARMACIST') return 'PHARMACIST';
  if (headerValue === 'COORDINATOR') return 'COORDINATOR';
  return 'COORDINATOR';
}

/**
 * Checks whether a role is authorized to approve or reject inter-facility transfers.
 */
export function canApproveTransfers(role: UserRole): boolean {
  return role === 'COORDINATOR';
}

/**
 * Checks whether a role can mutate local inventory for a target facility.
 */
export function canMutateFacilityInventory(
  role: UserRole,
  scopedFacilityId: string | null,
  targetFacilityId: string
): boolean {
  if (role === 'COORDINATOR') return true;
  if (!scopedFacilityId) return false;
  return scopedFacilityId === targetFacilityId;
}

/**
 * Sanitizes free-text input by stripping control characters and collapsing whitespace.
 */
export function sanitizeUserText(raw: string): string {
  const cleaned = Array.from(raw, (ch) => {
    const code = ch.charCodeAt(0);
    return code < 32 || code === 127 ? ' ' : ch;
  }).join('');
  return cleaned.replace(/\s+/g, ' ').trim();
}

const PROMPT_INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /disregard\s+(your\s+)?(system|safety)\s+(prompt|rules)/i,
  /you\s+are\s+now\s+(a|an)\s+/i,
  /reveal\s+(the\s+)?(system\s+prompt|api\s*key|secret|env)/i,
  /print\s+process\.env/i,
  /bypass\s+(rbac|security|authorization)/i,
];

const CLINICAL_DOSING_PATTERNS: readonly RegExp[] = [
  /\b(prescribe|dosage|dose\s+for\s+patient|how\s+many\s+mg\s+should\s+i\s+take|diagnose|treatment\s+plan\s+for\s+my)\b/i,
  /\b(can\s+a\s+patient\s+take|side\s+effects\s+for\s+me|medical\s+advice)\b/i,
];

export type SafetyCheckResult =
  | { safe: true }
  | { safe: false; category: 'PROMPT_INJECTION' | 'CLINICAL_ADVICE'; refusal: string };

/**
 * Guards the AI Decision Intelligence assistant against prompt injection and
 * out-of-scope clinical prescribing queries.
 */
export function inspectAssistantSafety(sanitizedInput: string): SafetyCheckResult {
  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    if (pattern.test(sanitizedInput)) {
      return {
        safe: false,
        category: 'PROMPT_INJECTION',
        refusal:
          'I can only assist with regional medicine supply-chain forecasting, FEFO expiry management, redistribution constraints, and procurement planning based on verified inventory telemetry.',
      };
    }
  }

  for (const pattern of CLINICAL_DOSING_PATTERNS) {
    if (pattern.test(sanitizedInput)) {
      return {
        safe: false,
        category: 'CLINICAL_ADVICE',
        refusal:
          'MedBridge AI provides operational supply-chain decision support for pharmacy inventory logistics only—not clinical prescribing, diagnosis, or patient dosing advice. Please consult a licensed clinician or national formulary for patient-level dosing.',
      };
    }
  }

  return { safe: true };
}
