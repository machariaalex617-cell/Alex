# Security Specification & Invariants

## 1. Data Invariants
1. **Identity Integrity**: Users can only read/write their own `/users/{userId}` profile and `/users/{userId}/projectRefs/{projectId}`. `ownerId` and `authorId` in created documents must strictly match `request.auth.uid`.
2. **Master Gate RBAC**: Access to `/projects/{projectId}` subcollections (`versions`, `comments`, `renders`, `members`) derives from the parent `/projects/{projectId}` document (`ownerId`, `isShared`, `shareRole`) or `/projects/{projectId}/members/{request.auth.uid}`.
3. **Immutability & Temporal Integrity**: `createdAt`, `ownerId`, `projectId`, and `authorId` are immutable once created. All `createdAt` / `updatedAt` timestamps must equal `request.time`. Version snapshots (`/versions/{versionId}`) are append-only immutable records (cannot be modified or spoofed after creation).
4. **Bounded Payloads**: All strings, IDs, and arrays (`keyframes`, `suggestions`) enforce strict `.size()` bounds to prevent resource exhaustion attacks.
5. **Email Verification**: Standard write operations require `request.auth.token.email_verified == true`.

## 2. Adversarial "Dirty Dozen" Payloads Blocked by Rules
1. Unauthenticated read/write to `/projects/p1` -> DENIED.
2. Identity spoofing: creating `/projects/p1` with `ownerId: "victim_uid"` -> DENIED.
3. Shadow field injection: adding `isAdmin: true` to `/users/{uid}` or `/projects/{projectId}` -> DENIED via `keys().hasOnly(...)`.
4. ID poisoning: creating `/projects/<1500-char-id>` -> DENIED via `isValidId()`.
5. Backdated timestamp: setting `createdAt` to client date instead of `request.time` -> DENIED.
6. Immutable hijack: updating `ownerId` or `createdAt` on `/projects/{projectId}` -> DENIED.
7. Cross-user PII read: reading `/users/other_uid` -> DENIED.
8. Unverified email write: `email_verified == false` -> DENIED.
9. Version tampering: updating an existing `/projects/{id}/versions/{v}` snapshot -> DENIED (`allow update: if false`).
10. Unbounded array DoS: sending 500 keyframes in one project write -> DENIED (`keyframes.size() <= 150`).
11. Unauthorized viewer edit: member with `role == 'viewer'` updating project `keyframes` -> DENIED.
12. Blanket list scraping: `list` on `/projects` without `ownerId == request.auth.uid` -> DENIED.
