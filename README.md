# MedBridge AI

**Healthcare Supply-Chain Intelligence — _The Last-Mile Healthcare Crisis: Preventing Essential Medicine Stockouts Before They Happen_**

MedBridge AI is a predictive, context-aware healthcare supply-chain intelligence platform that prevents essential medicine stockouts and expiry wastage across regional healthcare networks.

## Problem & Real-World Approach

Regional hospitals and primary health centers frequently experience simultaneous preventable stockouts at one clinic and unused batch expiry write-offs miles away. MedBridge AI closes this visibility-prediction-redistribution gap with two role-based operational personas enforced server-side:

- **District Supply Coordinator**: Regional multi-facility visibility, authority to approve/modify/reject inter-facility transfer proposals, review net-of-transfer procurement orders, and run What-If disruption stress tests.
- **Facility Pharmacist**: Scoped to an assigned local facility with visibility into local batches and relevant regional transfers, able to log local consumption spikes/stock receipts and submit emergency transfer requests (while transfer approvals remain strictly gated to Coordinators via HTTP 403 RBAC enforcement).

## Architecture & Mathematical Logic

```mermaid
flowchart LR
  UI[Accessible React 19 UI] --> API[Express Security & Zod API Layer]
  API --> REPO[SupplyRepository + LRU Cache + Audit Trail]
  REPO --> M1[Module 1: Predictive Stockout Engine]
  REPO --> M2[Module 2: FEFO Expiry Simulator]
  REPO --> M3[Module 3: 4-Constraint Redistribution Matcher]
  REPO --> M4[Module 4: Net-of-Transfer Procurement ROP]
  API --> M5[Module 5: Hybrid AI Copilot - Gemini + Deterministic Fallback]
```

1. **Predictive Stockout Intelligence (`src/domain/forecasting.ts`)**: Computes weighted daily burn $D_w = 0.5\bar{d}_7 + 0.3\bar{d}_{14} + 0.2\bar{d}_{30}$ with a demand trend multiplier $T$ when 7-day demand deviates $>15\%$ from the 30-day baseline, computing Days of Stock (DoS) over usable non-expired inventory.
2. **Medicine Expiry Intelligence (`src/domain/expiryEngine.ts`)**: Simulates chronological FEFO batch depletion to compute exact projected consumed units, at-risk expiry waste units, and disposition recommendations (`REDISTRIBUTE_IMMEDIATELY`, `PRIORITIZE_FEFO`, `QUARANTINE_RETURN`).
3. **Smart Resource Redistribution (`src/domain/redistribution.ts`)**: Enforces 4 hard/operational constraints (Donor Safety Stock Preserved, Consumed Before Expiry, Cold-Chain Compatibility, and Transit < Stockout Window) and ranks candidates by a 0–100 multi-factor Match Score.
4. **Intelligent Procurement Planning (`src/domain/procurement.ts`)**: Computes statistical Safety Stock ($Z = 1.65$ for 95% essential medicine service level), Reorder Point (ROP), Net Effective Stock incorporating planned transfers and expiry deductions, and explicit procurement cost savings.
5. **Hybrid Explainable AI Assistant (`src/services/aiAssistant.ts`)**: Grounds every answer in live deterministic telemetry using `@google/genai` server-side when `GEMINI_API_KEY` is configured and seamlessly falls back to a structured NLP engine offline.

## Walkthrough: Built-In Reference Scenario (Facility A / B / C)

1. Open the **Command Center** on the default **Reference Scenario (A/B/C)** dataset.
2. Observe **Medicine X** at **Facility A** (`5 units`, `4.0d CRITICAL`) vs. **Facility B** (`100 units`, `66.7d SURPLUS`, `22.5u expiry risk` on Batch `BX-402`).
3. Open **Redistribution Hub** to inspect the constraint-verified `Facility B -> Facility A` proposal (`20 units` of Batch `BX-402`, 1-day transit), **Medicine Y** cold-chain transfers (`A -> B` 15u, `A -> C` 10u), and **Medicine Z** transfers (`C -> B`, `C -> A`).
4. Click **Approve Transfer** as Coordinator to watch inventory, DoS (`4.0d -> 20.0d`), procurement savings, and the immutable Audit Trail update immediately.
5. Open **What-If Simulator** in the top header to trigger **Monsoon Outbreak (+80% Demand)** or **Supplier Delay (+7d Lead Time)**, or query **AI Copilot** (_"Why is Facility A at risk for Medicine X?"_).

## Engineering Highlights

- **Strict TypeScript**: `"strict": true`, `"noUncheckedIndexedAccess": true`, `"noImplicitReturns": true`, zero `any` types, and pure framework-agnostic domain modules.
- **Security Controls**: Strict Zod `.strict()` runtime input validation, server-side RBAC enforcement (`403` on unauthorized approvals), HTTP security headers (CSP, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`), token-bucket rate limiting (`429` with `Retry-After`), and AI prompt-injection/clinical-dosing guardrails.
- **Efficiency**: Pre-indexed `Map<string, T>` lookups ($O(B \log B + L)$ forecasting/expiry and $O(M \cdot F_{\text{short}} \cdot F_{\text{surplus}})$ matching with early pruning) plus LRU snapshot and assistant caching.
- **Accessibility (WCAG 2.1 AA)**: Skip-to-content link, semantic landmarks, keyboard Escape-to-close drawers/modals, high-contrast non-color-only risk indicators, polite ARIA live announcements, and tabular data fallbacks beneath every chart.

## Assumptions & Limitations

- Simulated inventory batches, expiry dates, and 30-day consumption logs model HL7 FHIR / hospital ERP feeds.
- Inter-facility road distances, transit times, and cold-chain capabilities are modeled deterministically from facility attributes.
- Transfer approvals model digital governance authorization; physical courier dispatch is out of scope.
- Operational supply-chain decision support only — not clinical prescribing or medical advice.

## Quick Start & Verification

```bash
npm install
npm run dev
npm run typecheck
npm test
npm run build
```
