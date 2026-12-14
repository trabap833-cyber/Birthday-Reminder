# Security Specification — Birthday Reminder

## 1. Data Invariants
1. **Strict Ownership**: Every document in `/users/{userId}` can only be read, created, or updated by `request.auth.uid == userId`. Collection listing on `/users` is strictly denied (`allow list: if false;`) to prevent PII scraping.
2. **Private Birthdays**: Every document in `/birthdays/{birthdayId}` must contain `ownerId == request.auth.uid` on creation, `ownerId` is immutable on update, and reads (`get` and `list`) are strictly restricted to `resource.data.ownerId == request.auth.uid`.
3. **Immutable Audit Fields**: `uid`, `id`, `ownerId`, and `createdAt` can never be mutated after creation.
4. **Server Timestamp Integrity**: `createdAt` must equal `request.time` on create; `updatedAt` must equal `request.time` on create and update.
5. **Bounded Types & Strict Keys**: Every write validates exact key allowlists (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update), string length bounds, integer range checks, enum membership, and regex format validation.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: `GET /birthdays/b1` with `auth == null` -> `PERMISSION_DENIED`.
2. **Cross-User Birthday Read**: `GET /birthdays/b1` (owned by `userA`) signed in as `userB` -> `PERMISSION_DENIED`.
3. **Unscoped List Query**: `LIST /birthdays` without `where('ownerId', '==', auth.uid)` as `userB` -> `PERMISSION_DENIED`.
4. **PII Enumeration**: `LIST /users` as any signed-in user -> `PERMISSION_DENIED`.
5. **Cross-User UserProfile Read**: `GET /users/userA` signed in as `userB` -> `PERMISSION_DENIED`.
6. **Identity Spoofing on Create**: `CREATE /birthdays/b2` as `userB` with `{ ownerId: "userA", ... }` -> `PERMISSION_DENIED`.
7. **Shadow / Ghost Field Injection**: `CREATE /birthdays/b2` as `userA` with an unexpected `{ isAdmin: true }` field -> `PERMISSION_DENIED`.
8. **Owner Hijack on Update**: `UPDATE /birthdays/b1` as `userA` attempting to change `ownerId` to `"userB"` -> `PERMISSION_DENIED`.
9. **Immutable Timestamp Tampering**: `UPDATE /birthdays/b1` as `userA` attempting to backdate `createdAt` or spoof `updatedAt != request.time` -> `PERMISSION_DENIED`.
10. **Path ID Poisoning**: `CREATE /birthdays/invalid$id!` or 500-char ID -> `PERMISSION_DENIED`.
11. **Value Poisoning (Denial of Wallet)**: `UPDATE /birthdays/b1` with a 5000-char `notes` string (>1000 max) or invalid `birthMonth: 13` -> `PERMISSION_DENIED`.
12. **Unbounded Array Injection**: `CREATE /birthdays/b3` with `reminderSchedules` array of 20 items (>8 max) or invalid schedule string -> `PERMISSION_DENIED`.
