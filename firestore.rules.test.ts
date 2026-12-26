import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesContent = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

test('firestore.rules enforces exclusive admin email rc0470638@gmail.com with email_verified check', () => {
  assert.ok(rulesContent.includes("request.auth.token.email == 'rc0470638@gmail.com'"));
  assert.ok(rulesContent.includes('request.auth.token.email_verified == true'));
  assert.ok(!rulesContent.includes('rc9403670@gmail.com'));
  assert.ok(!rulesContent.includes('tharuubikachoda@gmail.com'));
});

test('firestore.rules enforces global default deny and protects PII & room secrets', () => {
  assert.ok(rulesContent.includes('match /{document=**} {\n      allow read, write: if false;'));
  assert.ok(rulesContent.includes('match /users/{userId}'));
  assert.ok(rulesContent.includes('allow list: if isAdmin();'));
  assert.ok(rulesContent.includes('match /private/{docId}'));
  assert.ok(rulesContent.includes('existsAfter(/databases/$(database)/documents/publicRosters/$(regId))'));
});

test('firestore.rules secures challenges escrow, private room secrets, and QR withdrawals', () => {
  assert.ok(rulesContent.includes('match /challenges/{challengeId}'));
  assert.ok(rulesContent.includes('isValidChallenge(incoming())'));
  assert.ok(rulesContent.includes('isValidChallengeRoomSecret(incoming())'));
  assert.ok(rulesContent.includes("incoming().diff(existing()).affectedKeys().hasOnly(['status', 'opponentId', 'opponentName', 'opponentUid', 'opponentPartnerUids', 'updatedAt'])"));
  assert.ok(rulesContent.includes('resultHistoryProofUrl'));
  assert.ok(rulesContent.includes('qrImageUrl'));
});

test('firestore.rules supports phone auth for players while locking admin and roomShares', () => {
  assert.ok(rulesContent.includes('request.auth.token.phone_number is string'));
  assert.ok(rulesContent.includes('match /roomShares/{shareCode}'));
  assert.ok(rulesContent.includes('allow list: if false;'));
  assert.ok(rulesContent.includes('isValidRoomShare(incoming())'));
});

test('firestore.rules secures topupPackages, topupOrders, marketListings, and marketOrders', () => {
  assert.ok(rulesContent.includes('match /topupPackages/{packageId}'));
  assert.ok(rulesContent.includes('match /topupOrders/{orderId}'));
  assert.ok(rulesContent.includes('isValidTopupOrder(incoming())'));
  assert.ok(rulesContent.includes("'processing'"));
  assert.ok(rulesContent.includes("'uidVerified'"));
  assert.ok(rulesContent.includes('match /marketListings/{listingId}'));
  assert.ok(rulesContent.includes('match /marketOrders/{orderId}'));
  assert.ok(rulesContent.includes('isValidMarketOrder(incoming())'));
});

test('firestore.rules permits Tornado Np settings branding, AI support FAQ, and user warning fields', () => {
  assert.ok(rulesContent.includes("'logoUrl'"));
  assert.ok(rulesContent.includes("'aiSupportEnabled'"));
  assert.ok(rulesContent.includes("'aiSupportFaq'"));
  assert.ok(rulesContent.includes("'staffRoles'"));
  assert.ok(rulesContent.includes("'warningCount'"));
  assert.ok(rulesContent.includes("'lastWarning'"));
  assert.ok(rulesContent.includes("'proofImageUrl'"));
  assert.ok(rulesContent.includes("'marketCommissionFlat'"));
  assert.ok(rulesContent.includes("'diamondRatePer100'"));
  assert.ok(rulesContent.includes("'photoCount'"));
  assert.ok(rulesContent.includes('match /photos/{photoId}'));
});
