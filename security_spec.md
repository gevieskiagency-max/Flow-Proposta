# Security Specification — Flow Propostas

## 1. Data Invariants
1. **Strict Proposal Ownership**: Every document in `/proposals/{proposalId}` MUST belong to `request.auth.uid` (`ownerId == request.auth.uid`), and no non-owner (even another signed-in user) may read, list, update, or delete it.
2. **Quota & Role Integrity**: On `/users/{userId}` creation, `role` MUST equal `'user'`, `generationsUsed` MUST equal `0`, and `generationLimit` MUST be bounded (`<= 25`). Users may never escalate `role` or raise their own `generationLimit`.
3. **Immutable Ownership & Timestamps**: `ownerId` / `uid` and `createdAt` are immutable after document creation. `createdAt` and `updatedAt` MUST equal `request.time`.
4. **Admin Isolation**: Only verified admin (`request.auth.token.email == 'plrchurch@gmail.com' && request.auth.token.email_verified == true` or existence in `/admins/{uid}`) may write `/platformSettings/*`, read all `/users/*` records, or adjust user quotas.
5. **Bounded Payloads**: Every string, map, and deliverables array (`<= 25` entries) is strictly bounded in size to prevent resource exhaustion.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/proposals/{proposalId}`.
2. User B attempts `get` or `list` on User A's proposal.
3. User A creates proposal with `ownerId: "user-b"`.
4. User A updates proposal adding a ghost field `shadowField: true`.
5. User A creates `/users/userA` with `role: "admin"`.
6. User A updates `/users/userA` attempting to increase `generationLimit` from 10 to 9999.
7. User A updates `/users/userA` attempting to change `role` to `"admin"`.
8. Unverified email spoof claiming `email == "plrchurch@gmail.com"` with `email_verified == false` attempts admin write on `/platformSettings/global`.
9. User A attempts to read `/companyProfiles/userB`.
10. User A injects oversized 1.5KB invalid `proposalId` failing `isValidId()`.
11. User A creates proposal with backdated `createdAt` (`!= request.time`).
12. User A attempts to write to `/admins/userA` to grant themselves admin privileges.
