# Security Specification & Payload-First Verification

## 1. Data Invariants
1. **Exclusive Admin Privilege**: Only `request.auth.token.email == 'rc9403670@gmail.com'` with `request.auth.token.email_verified == true` is treated as Admin. No user document field (`role`, `isAdmin`, `verified`) grants admin privileges.
2. **PII & Wallet Protection**: Private user records (`/users/{userId}`) containing email, phone, and wallet balances can only be read by the document owner or Admin (`rc9403670@gmail.com`). Users can never increase their own `depositBalance` or `winningBalance` or toggle `verified`/`blocked`.
3. **Room ID & Password Secrecy**: `/tournaments/{tournamentId}/private/room` can only be read by Admin or an authenticated user whose deterministic registration `/registrations/{tournamentId}_{uid}` exists with `status == 'joined'`.
4. **Atomic Join Integrity**: A registration `/registrations/{tournamentId}_{uid}` requires the parent `/tournaments/{tournamentId}` to exist with `status == 'upcoming'`, and enforces `userId == request.auth.uid` and `createdAt == request.time`.
5. **Terminal State Locking**: Once a deposit or withdrawal moves out of `'pending'` (`'approved'` or `'rejected'`), or a ticket is `'resolved'`, non-admin users cannot modify it.
6. **Challenge Arena & Escrow Isolation**: `/challenges/{challengeId}` allows verified users to create `'open'` challenges with `creatorId == request.auth.uid`, another verified user (`creatorId != request.auth.uid`) to accept `'open'` -> `'matched'`, creator to cancel `'open'` -> `'cancelled'` (admin processes refunds), and participants to upload `resultProofUrl`. `/challenges/{challengeId}/private/room` is readable only by `creatorId`, `opponentId`, or Admin.
7. **QR Withdrawal Evidence**: `/withdrawals/{withdrawalId}` accepts an optional compressed `qrImageUrl` string (`<= 65000` chars) written at creation and immutable after creation.
8. **Diamond Topup Store Integrity**: `/topupPackages/{packageId}` is Admin-write only. `/topupOrders/{orderId}` validates `userId == request.auth.uid`, `status == 'pending'`, and `exists(/topupPackages/{packageId})`, and only Admin can fulfill (`delivered`) or refund (`refunded`).
9. **ID Buy & Sell Escrow & PII Isolation**: `/marketListings/{listingId}` exposes only non-PII listing summary fields (`uidMasked`, `evoGuns`, `price`, `status`), while `/marketOrders/{orderId}` containing `buyerContact` is restricted solely to `buyerId`, `sellerId`, or Admin.

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Non-Admin Impersonation**: `tharuubikachoda@gmail.com` or `attacker@gmail.com` attempting to write `/tournaments/t1` or `/settings/global`.
2. **Unverified Email Admin Spoof**: Token with `email: 'rc9403670@gmail.com'` and `email_verified: false` attempting admin write.
3. **Self-Crediting Wallet**: User writing `{ depositBalance: 999999 }` to `/users/{uid}`.
4. **Self-Verification / Unblock**: User updating `{ verified: true, blocked: false }` on `/users/{uid}` or `/publicPlayers/{uid}`.
5. **PII Scraping**: Signed-in non-owner calling `get` or `list` on `/users`.
6. **Shadow Ghost Field**: User creating `/deposits/d1` with extra `{ approvedBySelf: true }` field not in allowlist.
7. **Room Secret Leak**: Non-joined signed-in user calling `get` on `/tournaments/t1/private/room`.
8. **Orphan Registration**: User creating `/registrations/fake_uid` pointing to non-existent `tournamentId`.
9. **Identity Spoof**: User creating `/tickets/t1` with `userId: 'victim_uid'`.
10. **Terminal Deposit Mutation**: User updating `/deposits/d1` from `pending` to `approved`.
11. **Oversized ID Poisoning**: User creating a document with a 200-char non-alphanumeric ID.
12. **Client Timestamp Forgery**: User creating `/registrations/r1` with backdated `createdAt` instead of `request.time`.
