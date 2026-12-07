# ApnaChit Firestore Security Specification

## Data Invariants

1. **Private PII Isolation**: A `/users/{userId}` document contains PII (`email`, `displayName`, `photoURL`) and may only be read (`get`), created, or updated by the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`). Blanket `list` on `/users` is forbidden.
2. **Relational Ownership (Master Gate)**: Every `/users/{userId}/chats/{chatId}` document requires the parent `/users/{userId}` document to exist and `ownerId == request.auth.uid`. Every `/users/{userId}/chats/{chatId}/messages/{messageId}` document requires the parent chat document to exist and belong to `request.auth.uid`.
3. **Strict Schema & Size Boundaries**: No extra/ghost fields are accepted on `create` or `update`. Every string field enforces exact `maxLength` bounds synced with `firebase-blueprint.json`. Document IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars).
4. **Immutability & Temporal Integrity**: `uid`, `ownerId`, `chatId`, and `createdAt` cannot be modified after creation. `createdAt` (on create) and `updatedAt` (on create/update) must equal `request.time`.

## The "Dirty Dozen" Adversarial Payloads (All Must Yield PERMISSION_DENIED)

1. **Unauthenticated Profile Read**: `GET /users/user_1` with `auth == null`.
2. **Cross-User PII Read**: `GET /users/victim_1` authenticated as `attacker_2` (`email_verified: true`).
3. **Unverified Email Spoof**: `CREATE /users/user_1` authenticated as `user_1` with `email_verified: false`.
4. **Shadow/Ghost Field Injection (Privilege Escalation)**: `CREATE /users/user_1` with `{ uid: "user_1", displayName: "A", email: "a@b.com", photoURL: "", createdAt: SERVER_TIME, updatedAt: SERVER_TIME, role: "admin" }`.
5. **Identity Spoofing on Chat Create**: `CREATE /users/user_1/chats/chat_1` with `{ ownerId: "victim_2", title: "Hi", createdAt: SERVER_TIME, updatedAt: SERVER_TIME }`.
6. **Orphaned Chat Without Parent User**: `CREATE /users/user_1/chats/chat_1` when `/users/user_1` does not exist.
7. **Immutable Field Tampering (`createdAt`)**: `UPDATE /users/user_1` modifying `createdAt` or `uid`.
8. **Client-Forged Timestamp**: `CREATE /users/user_1/chats/chat_1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
9. **ID Poisoning (Resource Exhaustion)**: `CREATE /users/user_1/chats/<200-char-invalid-id!@#>` with disallowed characters/length.
10. **Value Poisoning on Update**: `UPDATE /users/user_1/chats/chat_1` setting `title: 12345` or a 500-character string (> 120 maxLength).
11. **Invalid Role Enum in Message**: `CREATE /users/user_1/chats/chat_1/messages/msg_1` with `role: "system"`.
12. **User Collection Scraping (`list`)**: `LIST /users` as any signed-in user.
