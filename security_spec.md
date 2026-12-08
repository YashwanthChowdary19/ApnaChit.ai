# ApnaChit Security Specification (Role-Based Dashboards + Mandatory KYC)

## 1. Data & Access Invariants
1. **Self-Approval Ban**: No non-admin user may ever set `users/{uid}.kycStatus = "approved"` or `kycSubmissions/{uid}.status = "approved"`. Only an admin can approve/reject KYC or request more info.
2. **KYC-Gated Financial & Group Writes**: Creating a group (`groups/{groupId}`), requesting to join a group (`groups/{groupId}/members/{uid}`), recording installments (`groups/{groupId}/installments/{id}`), recording auctions (`groups/{groupId}/auctions/{month}`), and recording payouts (`groups/{groupId}/payouts/{id}`) all require `get(users/{request.auth.uid}).kycStatus == "approved"`. Admins are exempt.
3. **Strict PII Isolation**: `users/{uid}`, `kycSubmissions/{uid}`, and `kycSubmissions/{uid}/documents/{docKey}` are readable strictly by the owning verified user or an admin. No blanket list or cross-user read is allowed.
4. **Organizer Request Integrity**: An organizer request (`organizerRequests/{uid}`) can only be created by the verified owner if they already have `kycStatus == "approved"` OR are atomically submitting a combined organizer KYC (`kycSubmissions/{uid}` with `applyingAs == "organizer"` and `status == "pending"`). Approving an organizer request requires admin privileges and requires the applicant's KYC to already be approved.
5. **Document & Array Boundaries**: Every string and array in `kycSubmissions/{uid}` and `kycSubmissions/{uid}/documents/{docKey}` enforces explicit size limits, strict allowlists (`docKey`, `mimeType`, `applyingAs`, `status`), and pattern validation (`PAN`, `Aadhaar`, `IFSC`, `pincode`).

## 2. Adversarial "Dirty Dozen" Payloads (All Must Return `PERMISSION_DENIED`)
1. **Self-approve KYC on user profile**: Non-admin updates `users/{uid}` with `{ kycStatus: "approved" }`.
2. **Self-approve KYC submission**: Non-admin creates/updates `kycSubmissions/{uid}` with `{ status: "approved" }`.
3. **Join group without approved KYC**: Member with `kycStatus: "pending"` or `"not_submitted"` creates `groups/{gid}/members/{uid}`.
4. **Create group without approved KYC**: Organizer with `kycStatus: "not_submitted"` creates `groups/{gid}`.
5. **Record installment without approved KYC**: Organizer with `kycStatus: "needs_more_info"` writes `groups/{gid}/installments/{id}`.
6. **Record payout without approved KYC**: Organizer with `kycStatus: "pending"` writes `groups/{gid}/payouts/{id}`.
7. **Cross-user KYC PII read**: Member A attempts `get` on `kycSubmissions/{memberB}` or `kycSubmissions/{memberB}/documents/aadhaarPdf`.
8. **Invalid PAN / Aadhaar format injection**: User submits `kycSubmissions/{uid}` with `panNumber: "INVALID"` or `aadhaarNumber: "000011112222"`.
9. **Unauthorized document MIME type**: User writes `kycSubmissions/{uid}/documents/aadhaarPdf` with `mimeType: "text/html"`.
10. **Shadow field injection on KYC**: User writes `kycSubmissions/{uid}` including `{ isVerified: true }`.
11. **Role self-escalation**: Member updates `users/{uid}` with `{ role: "organizer" }` or `{ role: "admin" }`.
12. **Unverified email write**: Caller with `email_verified: false` attempts to create `kycSubmissions/{uid}` or `groups/{gid}`.
13. **Client write to emailLogs**: Any authenticated user (including an admin) attempts `create`, `update`, or `delete` on `emailLogs/{eventKey}` from the client SDK -> must return `PERMISSION_DENIED`.
14. **Non-admin read of emailLogs**: Non-admin user attempts `get` or `list` on `emailLogs` -> must return `PERMISSION_DENIED`.
15. **Invalid emailNotifications type**: Owner updates `users/{uid}` with `{ emailNotifications: "yes" }` -> must return `PERMISSION_DENIED` (boolean only).

