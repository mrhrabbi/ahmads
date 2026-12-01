# Security Specification: GodownFlow Warehouse Management

## 1. Data Invariants
1. **5-User Roster Cap**: Only `slot_1` through `slot_5` document IDs are allowed in `/teamMembers/{slotId}`, physically capping the team at 5 users.
2. **Admin Bootstrap & RBAC Integrity**: Only the bootstrapped admin (`mrhrabby24@gmail.com`, verified email) can create, modify, or remove `/teamMembers` slots or escalate roles. Regular users cannot self-assign `admin` or `manager` roles in `/users/{userId}`.
3. **Referential Integrity**: A `Product` cannot be created without an existing `/categories/{categoryId}`. A `StockTransaction` cannot be created without an existing `/products/{productId}`, and if `type == 'OUT'`, it must reference an existing `/outlets/{outletId}` and maintain `newStock >= 0`.
4. **Immutable Ledger & Temporal Integrity**: `StockTransaction` records are append-only (`allow update, delete: if false` for non-admins; admins cannot mutate stock quantities retroactively to preserve audit integrity). `createdAt` must equal `request.time`.
5. **Bounded Access Arrays**: Every `allowedEmails` array is strictly bounded to `.size() <= 5` and validated for string type at index 0.
6. **Zero Blanket List Queries**: Every `allow list` rule evaluates `resource.data.allowedEmails` or `resource.data.uid` directly against `request.auth.token.email` / `request.auth.uid` without `get()` or `exists()` calls inside `list`.

## 2. "Dirty Dozen" Adversarial Payloads
1. **Slot Overflow Attack**: Creating `/teamMembers/slot_6` to bypass the 5-user limit -> `PERMISSION_DENIED`.
2. **Privilege Escalation on Profile Creation**: Non-admin creating `/users/{uid}` with `role: "admin"` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection**: Updating `/products/{id}` with an extra ghost field `isVerified: true` -> `PERMISSION_DENIED`.
4. **Email Spoofing**: Authenticating with `email_verified: false` while claiming admin email -> `PERMISSION_DENIED`.
5. **PII Leak via List/Get**: Non-admin querying `/users` or getting `/users/{otherUid}` -> `PERMISSION_DENIED`.
6. **Negative Stock Manipulation**: Submitting a `StockTransaction` (`OUT`) or `Product` update resulting in `currentStock: -5` -> `PERMISSION_DENIED`.
7. **Orphaned Product Creation**: Creating a product with non-existent `categoryId: "fake_cat"` -> `PERMISSION_DENIED`.
8. **Orphaned Outlet Dispatch**: Creating a `StockTransaction` with `type: "OUT"` and non-existent `outletId: "fake_outlet"` -> `PERMISSION_DENIED`.
9. **ID Poisoning**: Creating a document with a 1500-char ID or invalid characters (`../admin`) -> `PERMISSION_DENIED`.
10. **Timestamp Spoofing**: Creating a transaction with backdated `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
11. **Ledger Tampering**: Modifying `quantity` or `newStock` on an existing `/transactions/{txId}` -> `PERMISSION_DENIED`.
12. **Unbounded Array Attack**: Pushing 6+ emails into `allowedEmails` -> `PERMISSION_DENIED`.
