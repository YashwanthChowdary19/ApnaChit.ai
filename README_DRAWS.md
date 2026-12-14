# ApnaChit Automated Auction & Verifiable Lottery System

This document describes the server-authoritative automated Auction and Lottery (draw) architecture for ApnaChit, its Firestore/Storage security model, deployment steps, and end-to-end verification checklist.

## 1. Architecture Overview

All sensitive draw operations run exclusively on the **server** via **Firebase Cloud Functions v2 (Node 20, TypeScript)** located in `/functions`:

- **Browser never decides winners, generates randomness, or writes draw results.**
- **Scheduled Orchestrator (`processScheduledDraws`)**: Runs every 1 minute (`Asia/Kolkata`) using Firestore transaction locks (`drawLocks/{groupId}_{month}`) and an idempotent state machine (`scheduled → attendance_open → bidding_open → closed → drawn → settled`, plus `postponed_no_quorum`, `postponed_no_bids`, and `voided`).
- **Cryptographic Verifiability (Commit-Reveal + Unbiased Rejection Sampling)**:
  1. Before opening a draw, the server generates a 32-byte CSPRNG `seed` stored in a server-only collection `drawSecrets/{groupId}_{month}` (default-deny to all clients) and publishes `commitHash = SHA-256(seed)` on `groups/{groupId}/draws/{month}`.
  2. Candidate selection uses unbiased HMAC-SHA256 rejection sampling (`selectVerifiableWinner`) over the sorted eligible member list so modulo bias cannot occur.
  3. On completion, the server reveals `revealedSeed` and publishes a canonical `resultHash = SHA-256(canonicalPayload)` so any member can independently verify `SHA-256(seed) == commitHash`, winner index derivation, and financial figures right in the browser (`VerifyDrawDialog`).
- **Chit Funds (Amendment) Act, 2019 Math & Invariants (`shared/chitMath.ts` & `functions/src/draws/chitMath.ts`)**:
  - Whole-rupee integer arithmetic with explicit rounding remainder tracking (`remainderRupees`).
  - Statutory Foreman Commission cap (`<= 7%`).
  - Shortfall handling when `winningDiscount < foremanCommission` (`shareOfDiscountPerMember = 0`, shortfall logged).
  - Pre-settlement balance invariant check: if ledger balance verification fails, settlement aborts cleanly, flags the draw for Admin review, and emails platform admins.
- **Anti-Sniping & Sealed-Bid Privacy**:
  - Open auctions anonymise bidder identities on `leaderboard/public` until close and support anti-sniping extensions (default 3 minutes when a bid arrives in the last 3 minutes, up to 5 extensions).
  - Sealed bids are protected by Firestore rules so members can only read their own bid while `bidding_open` is active.
- **Minutes PDF & Section 17 Compliance**:
  - Settled draws generate downloadable official Minutes PDFs referencing the Chit Funds Act Section 17 21-day Registrar filing obligation.
  - Stored in Cloud Storage at `draws/{groupId}/{month}/minutes.pdf` with a Firestore record fallback (`minutes/record`) so minutes remain downloadable even if Storage is unavailable.
- **Graceful Manual Fallback**:
  - On load, the client probes the `getServerTime` callable function to compute server-time offset and detect whether Cloud Functions are deployed.
  - If Cloud Functions are not deployed yet, the UI displays *"Automation is not deployed. Draws must be run manually."* and offers a direct link/action to the manual organizer auction flow.

## 2. Cloud Functions Exported (`/functions/src/index.ts`)

| Function | Trigger | Purpose |
|---|---|---|
| `processScheduledDraws` | Scheduled (`every 1 minutes`, `Asia/Kolkata`) | Opens attendance/bidding, closes expired auctions, runs lotteries, settles winners, flags stuck draws (>15m overdue) |
| `getServerTime` | Callable | Returns authoritative server epoch ms for client countdown sync & deployment probe |
| `scheduleDraw` | Callable (Organizer/Admin) | Snapshots eligible non-prized members, commits server seed hash, creates `scheduled` draw |
| `placeBid` | Callable (Eligible Member) | Server-validated integer bid with 2s rate-limit, anti-sniping extension, anonymised leaderboard update, and rate-limited outbid email |
| `withdrawBid` | Callable (Member) | Withdraws active bid when >5 minutes remain before close |
| `joinWitnessList` / `confirmAttendance` | Callable (Active Member) | Records subscriber witness check-in toward statutory quorum (default >= 2 witnesses) |
| `runDrawNow` | Callable (Organizer/Admin) | Executes a due draw (or manual mode) via the same server settlement pipeline |
| `extendDraw` | Callable (Organizer/Admin) | Extends open bidding deadline |
| `postponeDraw` | Callable (Organizer/Admin) | Postpones a draw with audit reason and member notifications |
| `confirmDrawSettlement` | Callable (Organizer/Admin) | Finalizes settlement when `autoConfirm` is disabled |
| `voidDraw` | Callable (Admin only) | Voids a draw with mandatory audit reason and reverts unsettled winner status |

## 3. Firestore Collections & Security Rules

- `groups/{groupId}`: Extended with `drawConfig` (validated in `firestore.rules`; locked for organizers once `firstDrawCompleted == true`, editable by admins).
- `groups/{groupId}/members/{uid}`: Extended with `prized`, `prizedMonth`, `seatNumber`.
- `groups/{groupId}/draws/{month}`: Read-only to group members/organizer/admin; writes server-only.
- `groups/{groupId}/draws/{month}/bids/{uid}`: Member reads own bid anytime; sealed bids unreadable by others while open; writes server-only.
- `groups/{groupId}/draws/{month}/leaderboard/public`: Anonymised live leaderboard for members.
- `groups/{groupId}/draws/{month}/attendance/{uid}`: Witness check-in records.
- `groups/{groupId}/draws/{month}/minutes/record`: Structured minutes metadata.
- `groups/{groupId}/drawLogs/{logId}`: Immutable append-only audit trail.
- `drawSecrets/{id}`, `drawLocks/{id}`, `drawRateLimits/{id}`: Server-only (explicit `allow read, write: if false`).

## 4. Build & Deploy Commands

1. **Run Chit Math Unit Tests**:
   ```bash
   npx tsx --test shared/chitMath.test.ts
   ```
2. **Validate Firestore Rules & Locales**:
   ```bash
   npx eslint firestore.rules
   npm run i18n:check
   ```
3. **Build Cloud Functions**:
   ```bash
   npm --prefix functions install
   npm --prefix functions run build
   ```
4. **Deploy Rules & Cloud Functions to Firebase**:
   ```bash
   firebase deploy --only firestore:rules,storage,functions
   ```
5. **Email Notifications Configuration (Optional)**:
   Configure SMTP environment variables in Firebase Functions (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `ADMIN_EMAILS`). All draw emails exclude sensitive PII (no Aadhaar, PAN, or bank details).

## 5. Verification Test Plan

1. **Group Settings Lock**: Save `drawConfig` on a group before its first draw; verify commission > 7% is rejected; verify organizer cannot edit `drawConfig` after `firstDrawCompleted == true`.
2. **Scheduled Transitions**: Schedule a draw; confirm `processScheduledDraws` transitions `scheduled → attendance_open → bidding_open → closed → drawn → settled` without double execution.
3. **Open Auction & Anti-Sniping**: Place bids from two eligible members; verify anonymised labels (`Member #XX`), 2s rate-limit, outbid alert, and automatic closing-time extension when bidding in the final 3 minutes (capped at 5 extensions).
4. **Sealed Auction Privacy**: Verify a member cannot read another member's bid document while status is `bidding_open`, and all bids become visible in the post-close register after close.
5. **Quorum & No-Bid Fallback**: Confirm draws with < 2 witnesses postpone (`postponed_no_quorum`); confirm zero-bid auctions follow `noBidFallback` (`lottery`, `reschedule_24h`, or `foreman_decides`).
6. **Last-Member Auto-Win**: When only 1 eligible non-prized subscriber remains, confirm auto-win with `winningDiscount = 0` (`methodUsed = "last_member"`).
7. **In-Browser Cryptographic Verifier**: Click **Verify Fairness** on a settled lottery or tie-breaker draw; verify all 3 checks (`SHA-256(seed)`, unbiased HMAC-SHA256 winner derivation, and canonical `resultHash`) pass.
8. **Admin Monitor & Void**: Open `/admin/draws`; verify stuck-draw detection (>15m overdue or balance check failure) and admin-only **Void Draw** with mandatory reason.
9. **Manual Fallback**: When Cloud Functions are unavailable, verify the warning banner *"Automation is not deployed. Draws must be run manually."* renders cleanly with access to the manual flow.
