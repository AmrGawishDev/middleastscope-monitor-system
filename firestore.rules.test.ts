import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
);

function emailToDocId(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
}

function isValidId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

test('firestore.rules enforces default-deny catch-all and covers every blueprint collection', () => {
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  for (const collectionPath of Object.keys(blueprint.firestore)) {
    const cleanPath = collectionPath.replace(/^\//, '');
    assert.ok(
      rulesText.includes(`match /${cleanPath}`),
      `Missing match block for ${collectionPath}`
    );
  }
});

test('Dirty Dozen #1-#5: auth, email_verified, PII isolation, and no blanket list queries', () => {
  assert.ok(rulesText.includes('request.auth.token.email_verified == true'));
  assert.ok(rulesText.includes("youmnaa.aymann@gmail.com"));
  assert.ok(!rulesText.includes('allow read: if isSignedIn();'));
  assert.ok(!rulesText.includes('allow list: if isSignedIn();'));
  assert.ok(rulesText.includes("resource.data.ownerEmail == 'amrgawish01@gmail.com'"));
  assert.ok(rulesText.includes("resource.data.workspaceKey == 'default'"));
});

test('Dirty Dozen #6-#12: strict key blueprints, path ID hardening, timestamps, URLs, bounded lists, and terminal lock', () => {
  assert.ok(rulesText.includes('isValidApprovedManager(incoming(), managerId)'));
  assert.ok(rulesText.includes('isValidWorkspaceSettings(incoming())'));
  assert.ok(rulesText.includes('isValidMonitoredSource(incoming())'));
  assert.ok(rulesText.includes('isValidQueueItem(incoming())'));
  assert.ok(rulesText.includes('incoming().createdAt == request.time'));
  assert.ok(rulesText.includes('incoming().updatedAt == request.time'));
  assert.ok(rulesText.includes("data.url.matches('^https?://.+')"));
  assert.ok(rulesText.includes('isValidStringList(data.keyPointsEn, 6)'));
  assert.ok(rulesText.includes('data.cadence in [0, 1, 6, 12, 24]'));
  assert.ok(rulesText.includes("existing().workflowStatus != 'posted'"));
});

test('emailToDocId produces strictly valid Firestore path IDs', () => {
  const adminId = emailToDocId('AmrGawish01@gmail.com');
  assert.equal(adminId, 'amrgawish01_gmail_com');
  assert.equal(isValidId(adminId), true);
  assert.equal(isValidId('../evil/path'), false);
  assert.equal(isValidId('a'.repeat(129)), false);
});
