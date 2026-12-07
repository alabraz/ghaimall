import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../server/utils/passwordAuth.ts';

test('scrypt password hashing verifies matching password and rejects wrong or malformed hashes', () => {
  const hash1 = hashPassword('Ghaima@2026');
  const hash2 = hashPassword('Ghaima@2026');

  assert.notEqual(hash1, hash2);
  assert.equal(hash1.startsWith('scrypt:'), true);
  assert.equal(verifyPassword('Ghaima@2026', hash1), true);
  assert.equal(verifyPassword('WrongPass123', hash1), false);
  assert.equal(verifyPassword('Ghaima@2026', null), false);
  assert.equal(verifyPassword('Ghaima@2026', 'invalid-format'), false);
});

test('HMAC session token signs profileId and rejects expired or tampered tokens', () => {
  const token = signSessionToken('profile-uuid-1234', 3600);
  assert.equal(token.startsWith('ghm_sess.'), true);

  const verified = verifySessionToken(token);
  assert.deepEqual(verified, { profileId: 'profile-uuid-1234' });

  const tampered = token.slice(0, -4) + '0000';
  assert.equal(verifySessionToken(tampered), null);

  const expired = signSessionToken('profile-uuid-1234', -10);
  assert.equal(verifySessionToken(expired), null);

  assert.equal(verifySessionToken('invalid-prefix.abc.def'), null);
});
