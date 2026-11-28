# Security Summary

**Reviewed Files**: 17
**Issues Resolved**: 7

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Unchecked Server-Side Quota & Plan Expiration | `server.ts` | 568 | `POST /api/proposals/generate` verified the Firebase ID token and email verification, but generated proposals with Gemini without checking the caller's remaining generation quota, plan status, or plan expiration date on the server. | High | Fixed | Added authoritative Firestore REST quota & plan checks (`fetchUserQuotaFromFirestore`) and atomic post-success credit deduction (`commitQuotaIncrementOnFirestore`) using optimistic concurrency (`currentDocument.updateTime`) and server timestamps (`REQUEST_TIME`). |
| Double-Click & Concurrent Race Condition | `server.ts` | 538 | Rapid parallel requests or double-clicks from the same account could start overlapping Gemini calls before client state updated, risking duplicate API billing and race conditions on credit consumption. | High | Fixed | Added a per-UID in-flight concurrency mutex (`inFlightUsers`), `X-Idempotency-Key` 5-minute response cache, and synchronous `useRef` submission guards (`submittingRef` / `regeneratingRef`) in `src/components/ProposalWizard.tsx` and `src/components/ProposalEditor.tsx`. |
| Missing Rate Limiting & Operational Abuse Guard | `server.ts` | 490 | The AI generation endpoint had no per-IP or per-user request throttling, exposing Gemini API spend to automated bursts. | Medium | Fixed | Added sliding-window rate limits per IP (20 req/min), per user per minute (5 req/min), and per user per day (40 req/day) returning HTTP `429` with `Retry-After` headers. |
| Missing Plan Status & Expiration Rules | `firestore.rules` | 71 | User account rules validated `generationsUsed` and `generationLimit`, but did not enforce active plan status (`trial`/`ativo`) or plan expiration (`planExpiresAtMs`), nor did they support safe one-time migration of legacy user records. | High | Fixed | Added `planTier`, `planStatus`, and `planExpiresAtMs` to `firebase-blueprint.json` and `firestore.rules`, enforced `isPlanActiveForGeneration(existing())` on credit increments, restricted plan/status changes to verified admins (`isAdmin()`), and added safe backfill rules for legacy user documents. |
| Unauthenticated Deep-Link Routing | `src/App.tsx` | 140 | Unauthenticated visitors opening `/?proposta=<id>` landed on the public landing page instead of being routed to authentication, and owner mismatch errors on direct links were generic. | Medium | Fixed | Routed unauthenticated `?proposta=<id>` deep links directly to `auth` and added explicit `getProposalById()` validation (`src/services/firestoreService.ts:249`) displaying access isolation feedback when a proposal belongs to another user or does not exist. |
| Currency Decimal Parsing Bug | `src/types/proposal.ts` | 118 | `parsePriceBRL` stripped all `.` characters unconditionally, turning international-format inputs like `"14800.50"` into `1480050`. | Medium | Fixed | Rewrote `parsePriceBRL` to distinguish Brazilian thousands grouping (`14.800,50` / `14.800`) from decimal-dot formats (`14800.50` / `14,800.50`). |
| Transitive Dependency Advisories | `package.json` | 1 | `bun audit` flagged 2 transitive advisories in `@grpc/grpc-js` (`1.9.16` under `@firebase/firestore-compat` and `1.14.7` under `firebase-admin`). | Low | Needs Follow-Up | Verified `1.14.7` is above the `<1.13.6` affected range and `@firebase/firestore-compat` is unused by the modular `firebase/firestore` imports; monitor upstream `firebase` releases to drop the legacy compat transitive dependency. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts` | `GEMINI_API_KEY` is read strictly server-side from `process.env.GEMINI_API_KEY` (`server.ts:49-56`) and verified absent from `src/` and `dist/assets/`. |
| Authentication & Email Verification | `server.ts`, `firestore.rules` | `requireFirebaseAuth` (`server.ts:280`) verifies Firebase ID tokens via `firebase-admin/auth` and requires `decoded.email_verified === true`; `firestore.rules` requires `isVerifiedUser()` for account setup, AI generation, and proposal writes. |
| Per-User Data Isolation | `firestore.rules` | `/proposals/{proposalId}` (`firestore.rules:269-290`) and `/companyProfiles/{userId}` (`firestore.rules:246-266`) allow read/write/delete solely when `ownerId == request.auth.uid`. Cross-user queries and direct document reads are denied by Firestore rules. |
| Protected Admin Controls | `firestore.rules`, `src/components/AdminView.tsx` | Admin list/quota/plan/settings mutations require `isBootstrapAdmin()` (`plrchurch@gmail.com` with verified email) or a verified entry in `/admins/{uid}`; `AdminView` also gates rendering behind `isAdmin`. |
| Server-Derived Timestamps & Input Bounds | `firestore.rules`, `server.ts` | All `createdAt`, `updatedAt`, and `grantedAt` fields enforce `== request.time` (`REQUEST_TIME` transform in REST `:commit`); string lengths, arrays (max 25 deliverables), and numeric bounds (`priceBRL` 0..100,000,000) are enforced across UI, `firestoreService.ts`, `server.ts`, and `firestore.rules`. |
| Privacy & Data Deletion Controls | `src/components/CompanyProfileView.tsx`, `src/services/firestoreService.ts` | Users can export all account/profile/proposal records as JSON and permanently delete company profiles or all proposals, account records, and Firebase Auth user (`EXCLUIR` typed confirmation). |

---

## PoC Verification

### Unauthenticated & Invalid-Token AI Generation Blocked
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing / Invalid Authentication on AI Generation Route |
| Impact | High |
| Affected File | `server.ts:280` |
| Test Scenario | `POST /api/proposals/generate` sent without an `Authorization` header and with an invalid `Bearer invalid.jwt.token` header against live server (`http://127.0.0.1:3000`). |

#### How It Was Fixed
`requireFirebaseAuth` (`server.ts:280-334`) validates the `Bearer` header and verifies the Firebase JWT via `getAuth().verifyIdToken(idToken)` plus `decoded.email_verified` before any rate limiter, Firestore read, or Gemini call runs.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/proposals/generate` arrives without `Authorization` header (`server.ts:471-473`) | Routed to `requireFirebaseAuth` |
| 2 | `authHeader` check fails at `server.ts:294` | Returns HTTP `401` (`AUTH_REQUIRED`) |
| 3 | `POST /api/proposals/generate` arrives with `Authorization: Bearer invalid.jwt.token` | Reaches `getAuth().verifyIdToken(idToken)` at `server.ts:312` |
| 4 | Signature/JWT decoding fails in `catch` block (`server.ts:327-333`) | Returns HTTP `401` (`TOKEN_VERIFICATION_FAILED`), zero Gemini calls or credits touched |

#### Conclusion
**Fix Verified** — Live HTTP requests without a valid verified Firebase ID token are rejected with `401` before reaching quota or Gemini logic.

---

### Exhausted Credits, Expired Plans & Concurrent Double-Click Protection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Server-Side Quota Bypass & Concurrent Generation Race Condition |
| Impact | High |
| Affected File | `server.ts:538-622` |
| Test Scenario | Authenticated caller attempts concurrent double-click submissions or submits `POST /api/proposals/generate` with `planStatus: 'expirado'`, past `planExpiresAtMs`, or `generationsUsed >= generationLimit`. |

#### How It Was Fixed
`server.ts` enforces a per-UID in-memory concurrency lock (`inFlightUsers`), `X-Idempotency-Key` deduplication, authoritative Firestore REST verification (`fetchUserQuotaFromFirestore`), and atomic post-success credit increment (`commitQuotaIncrementOnFirestore` with `currentDocument.updateTime`) backed by `firestore.rules:232-238`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Duplicate request with same `X-Idempotency-Key` within 5 min hits `server.ts:529-536` | Returns cached response with `0` extra Gemini calls or credit deductions |
| 2 | Concurrent second request for same `uid` hits `inFlightUsers.has(uid)` at `server.ts:539` | Rejected immediately with HTTP `409` (`GENERATION_IN_PROGRESS`) |
| 3 | `fetchUserQuotaFromFirestore` (`server.ts:569`) reads caller's `/users/{uid}` doc using caller's verified token | Evaluates `planStatus`, `planExpiresAtMs`, and `generationsUsed >= generationLimit` (`server.ts:586-622`) -> rejects with HTTP `403` if expired/exhausted |
| 4 | If Gemini succeeds, `commitQuotaIncrementOnFirestore` (`server.ts:776`) sends REST `:commit` with `updateTime` precondition | `firestore.rules:232-238` re-validates `+1` bound, `<= generationLimit`, and `isPlanActiveForGeneration(existing())`; any upstream Gemini error skips commit so `0` credits are deducted |

#### Conclusion
**Fix Verified** — Expired plans, exhausted quotas, failed upstream Gemini calls, and concurrent double-clicks cannot consume or exceed user generation limits.

---

### Currency Parsing Edge Cases (`parsePriceBRL`)
#### Summary
| Field | Value |
|---|---|
| Issue Type | Numeric Normalization Defect for Monetary Inputs |
| Impact | Medium |
| Affected File | `src/types/proposal.ts:118` |
| Test Scenario | Inputs `"14.800,50"`, `"14.800"`, `"14800.50"`, `"14,800.50"`, `"R$ 1.250,00"`, `"0"`, `""`, and `"-100"`. |

#### How It Was Fixed
`parsePriceBRL` inspects comma/dot positions and Brazilian thousands grouping (`^\d{1,3}(\.\d{3})+$`) instead of stripping all dots indiscriminately.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `"14.800,50"` hits `lastComma > lastDot` (`src/types/proposal.ts:129-131`) | Normalized to `"14800.50"` -> `14800.5` |
| 2 | `"14800.50"` hits `hasDot` without thousands grouping (`src/types/proposal.ts:144-149`) | Preserved as `14800.5` |
| 3 | `"14.800"` matches `/^\d{1,3}(\.\d{3})+$/` (`src/types/proposal.ts:146`) | Normalized to `"14800"` -> `14800` |
| 4 | `"-100"` fails `num >= 0` bound (`src/types/proposal.ts:152`) | Returns `NaN` and triggers validation error |

#### Conclusion
**Fix Verified** — Unit assertions confirmed exact numeric parsing across Brazilian and decimal-dot formats (`ALL_UNIT_ASSERTIONS_PASSED`).
