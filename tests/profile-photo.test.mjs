import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isOwnedAvatarPath, isValidProfilePhoto, MAX_PROFILE_PHOTO_BYTES } from '../src/lib/profile-photo.js';

const userId = '11111111-1111-4111-8111-111111111111';
const otherId = '22222222-2222-4222-8222-222222222222';

test('profile photos require a real JPEG within the private bucket limit', () => {
  const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0xff, 0xd9]);
  assert.equal(isValidProfilePhoto({ type: 'image/jpeg', size: bytes.length }, bytes), true);
  assert.equal(isValidProfilePhoto({ type: 'image/png', size: bytes.length }, bytes), false);
  assert.equal(isValidProfilePhoto({ type: 'image/jpeg', size: MAX_PROFILE_PHOTO_BYTES + 1 }, bytes), false);
  assert.equal(isValidProfilePhoto({ type: 'image/jpeg', size: bytes.length }, Buffer.from('not a jpeg')), false);
  assert.equal(isValidProfilePhoto({ type: 'image/jpeg', size: bytes.length }, bytes.subarray(0, -1)), false);
});

test('avatar paths must stay in their owners folder and use a generated JPEG name', () => {
  assert.equal(isOwnedAvatarPath(`${userId}/${otherId}.jpg`, userId), true);
  assert.equal(isOwnedAvatarPath(`${otherId}/${otherId}.jpg`, userId), false);
  assert.equal(isOwnedAvatarPath(`${userId}/../secret.jpg`, userId), false);
  assert.equal(isOwnedAvatarPath(`${userId}/profile.png`, userId), false);
});
