# BBL SOMITI — Security Rules Specification & Red Team Audit

## 1. Data Invariants
1. **Default-Deny Catch-All**: Every undefined collection and path is rejected by default (`match /{document=**} { allow read, write: if false; }`).
2. **Verified Authentication & Admin Bootstrap**:
   - Every read/write on operational or PII data requires a verified Google email (`request.auth != null && request.auth.token.email_verified == true`).
   - Super Admin (`jehadbiswas57@gmail.com`) is bootstrapped only when `email_verified == true`. Additional admins require explicit lookup in `/admins/$(request.auth.uid)`.
3. **Zero PII Blanket Reads & Zero Client Query Delegation**:
   - No collection allows `allow read: if isSignedIn();` or `allow list: if isSignedIn();`.
   - `allow list` rules explicitly evaluate `isBootstrappedAdmin()`, `resource.data.ownerUid == request.auth.uid`, or `request.auth.token.email in resource.data.authorizedEmails` with **zero** `get()` or `exists()` DB reads inside `allow list`.
4. **Path ID & Schema Strictness**:
   - Every single-document operation (`get`, `create`, `update`, `delete`) enforces `isValidId(docId)` (`^[a-zA-Z0-9_\-]+$`, max 64 chars) matching the payload `id` field.
   - Every write enforces `data.keys().hasAll(...) && data.keys().hasOnly(...)` and strict field types + string `.size()` bounds + bounded list `.size()` checks.
5. **Temporal Integrity & Field Immutability**:
   - `create` enforces `incoming().createdAt == request.time && incoming().updatedAt == request.time`.
   - `update` enforces `incoming().createdAt == existing().createdAt && incoming().updatedAt == request.time && incoming().ownerUid == existing().ownerUid` and `incoming().diff(existing()).affectedKeys().hasOnly(...)`.
6. **Partner-Initiated Proxy & Admission Requests**:
   - Only `ACTIVE` Partners verified by `portalUid` (matching `ptr_...@portal.bblsomiti.app`) or `linkedGoogleEmail`/`authorizedEmails` (with `email_verified == true`) can set `submittedByPartnerId` on `member_requests` (`PAYMENT`, `ADMISSION`) or `partner_records` (`PARTNER_REQUEST`, `APPLICATION`).
   - All Partner-initiated deposits & admissions must start in `PENDING` / `RESUBMITTED` and cannot set `partnerScope`/`partnerEmails` or modify balances directly.
   - Proxy deposit requests require `exists()` on the target `/members/{memberId}` or `/partners/{partnerId}`.

## 2. "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Member Read**: `get(/members/BBL-001)` with `auth = null` -> DENIED.
2. **Unverified Email Spoofing**: `create(/members/BBL-001)` with `auth.token = { email: "jehadbiswas57@gmail.com", email_verified: false }` -> DENIED.
3. **Shadow Field Injection ("Ghost Field")**: `create(/members/BBL-001)` including `{ ..., isAdmin: true }` -> DENIED by `hasOnly(...)`.
4. **Path ID Poisoning**: `create(/members/../../../etc/passwd)` or 1.5KB ID string -> DENIED by `isValidId(memberId)`.
5. **Cross-Owner Identity Spoofing**: Non-admin user creating `/member_requests/REQ-1` with `ownerUid: "someone_else"` -> DENIED (`ownerUid == request.auth.uid`).
6. **Privilege Escalation**: Non-admin creating `/admins/<ownUid>` -> DENIED (`isBootstrappedAdmin()` required).
7. **Timestamp Forgery**: Creating `/transactions/TRX-1` with client `createdAt: Timestamp(2020-01-01)` -> DENIED (`createdAt == request.time`).
8. **Immutable Field Overwrite**: Updating `/members/BBL-001` changing `ownerUid` or `createdAt` -> DENIED.
9. **Unauthorized List Scraping**: Signed-in non-admin user listing `/partners` -> DENIED unless `resource.data.ownerUid == request.auth.uid` or `email in authorizedEmails`.
10. **JSON String / Type Poisoning**: Writing `amount: "1000"` (string instead of number) in `/transactions/TRX-1` -> DENIED by `is number`.
11. **Unbounded Array / Resource Exhaustion**: Writing `authorizedEmails` with 50 items or `fullNameBn` with 5,000 chars -> DENIED by `.size()` bounds.
12. **State Shortcutting by Non-Admin**: Member or Partner creating/updating `/member_requests/REQ-1` or `/partner_records/APP-1` directly setting `status: "APPROVED"` -> DENIED (only `isAdmin()` can approve).
13. **Partner Identity Spoofing on Proxy Request**: Partner A creating `/partner_records/PR-1` with `submittedByPartnerId: "BBL-PTR-OTHER"` -> DENIED (`isActingAsActivePartner`).
14. **Orphaned Target on Proxy Deposit**: Active Partner creating `/member_requests/PAY-X` (`requestKind: "PAYMENT"`) for non-existent `memberId: "MISSING-99"` -> DENIED (`exists(/members/MISSING-99)`).

## 3. Red Team Audit Checklist
- [x] Catch-all `allow read, write: if false` first in `/databases/{database}/documents`.
- [x] Every write validates `isValid[Entity](incoming())`.
- [x] Every `allow get/create/update/delete` checks `isValidId(...)`.
- [x] Every `allow list` checks `resource.data` or `isBootstrappedAdmin()` with zero `get()`/`exists()` DB calls.
- [x] Every string check pairs `is string` with `.size()`.
- [x] Every update splits actions with `affectedKeys().hasOnly(...)` and locks `createdAt`/`ownerUid`.
- [x] `rules_version = '2';` with no syntax errors or `request.resource` calls inside `get`/`list`/`delete`.
