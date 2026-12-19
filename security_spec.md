# Mashreq Desk Security Specification (Phase 0)

## 1. Data Invariants
1. **Default-Deny Baseline**: Every unmapped path is denied (`allow read, write: if false`).
2. **Verified Identity Gate**: Every operation requires an authenticated Firebase user with `request.auth.token.email_verified == true`.
3. **Primary Admin Authority**: Only the bootstrapped verified primary admin (`amrgawish01@gmail.com`) can create, update, list, or delete `/approved_managers/{managerId}` records.
4. **PII Isolation**: `/approved_managers/{managerId}` holds manager emails; only the primary admin or the verified user matching that exact `managerId` (`emailToDocId(email)`) can `get` their own record. Non-admins cannot `list` approved managers.
5. **Manager Gate for Workspace Data**: `/workspace_settings/{settingId}`, `/monitored_sources/{sourceId}`, and `/queue_items/{articleId}` are strictly restricted to the verified primary admin or an active record in `/approved_managers/{emailToDocId(email)}`.
6. **Path Variable Hardening**: Every single-document operation (`get`, `create`, `update`, `delete`) validates document IDs against `^[a-zA-Z0-9_\-]+$` and max 128 chars.
7. **Strict Validation Blueprints & Anti-Update-Gap**: Every `create` and `update` calls a standalone `isValid[Entity](incoming())` helper enforcing `hasAll`/`hasOnly`, exact types, size bounds, URL regexes, bounded array lengths (`<= 6`), server timestamps (`request.time`), immutable fields (`createdAt`, `addedByUid`, `workspaceKey`), and `affectedKeys().hasOnly(...)` action branches.
8. **Terminal State Locking**: Once a `queue_items` document reaches `workflowStatus == 'posted'`, non-admin managers cannot alter it; only the primary admin may override or correct a posted item.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: Read `/queue_items/story_1` with `auth == null` -> `PERMISSION_DENIED`.
2. **Email Spoofing (Unverified Email)**: Sign in with `email: "amrgawish01@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
3. **Unauthorized Self-Elevation**: Non-admin authenticated user attempts `create` on `/approved_managers/attacker_gmail_com` -> `PERMISSION_DENIED`.
4. **PII Scraping (`list` on `approved_managers`)**: Approved non-admin manager attempts `list` on `/approved_managers` -> `PERMISSION_DENIED`.
5. **Cross-User PII Read**: Approved manager A attempts `get` on `/approved_managers/manager_b_gmail_com` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection**: Primary admin or manager creates `/monitored_sources/src_1` with an extra ghost field `{ "isSuperAdmin": true }` -> `PERMISSION_DENIED`.
7. **Path ID Poisoning**: Create `/monitored_sources/bad..id/../../root` or a 200-char ID -> `PERMISSION_DENIED`.
8. **Client-Spoofed Timestamp**: Create `/monitored_sources/src_1` with a backdated `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
9. **Identity Spoofing on `addedByUid`**: Create `/monitored_sources/src_1` where `addedByUid != request.auth.uid` -> `PERMISSION_DENIED`.
10. **Unsafe URL Scheme Injection**: Create `/monitored_sources/src_2` with `url: "javascript:alert(1)"` -> `PERMISSION_DENIED`.
11. **Array Overflow / Resource Exhaustion**: Create `/queue_items/item_1` with `keyPointsEn` containing 10 elements (exceeds max 6) -> `PERMISSION_DENIED`.
12. **Terminal State Violation**: Non-admin manager attempts to update a `/queue_items/item_posted` whose `existing().workflowStatus == 'posted'` back to `'new'` -> `PERMISSION_DENIED`.
