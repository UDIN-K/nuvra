import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeSquareCropRect,
  isSafeAvatarUrl,
  validateAvatarImageFile,
} from './avatarImage';

test('isSafeAvatarUrl accepts resized data URLs and HTTPS URLs while blocking unsafe schemes', () => {
  assert.equal(isSafeAvatarUrl('data:image/webp;base64,UklGRh4AAABXRUJQVlA4'), true);
  assert.equal(isSafeAvatarUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeAvatarUrl('https://cdn.example.com/avatar.jpg'), true);

  assert.equal(isSafeAvatarUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeAvatarUrl('javascript:alert(1)'), false);
  assert.equal(isSafeAvatarUrl('http://insecure.example.com/a.png'), false);
  assert.equal(isSafeAvatarUrl(''), false);
  assert.equal(isSafeAvatarUrl(null), false);
});

test('validateAvatarImageFile checks extension/mime and max file size', () => {
  assert.equal(
    validateAvatarImageFile({ name: 'photo.jpg', type: 'image/jpeg', size: 250_000 }).ok,
    true
  );
  assert.equal(
    validateAvatarImageFile({ name: 'vector.svg', type: 'image/svg+xml', size: 2048 }).ok,
    false
  );
  assert.equal(
    validateAvatarImageFile({ name: 'huge.png', type: 'image/png', size: 15 * 1024 * 1024 }).ok,
    false
  );
});

test('computeSquareCropRect computes centered square crop coordinates', () => {
  assert.deepEqual(computeSquareCropRect(1600, 900), {
    sx: 350,
    sy: 0,
    sSize: 900,
  });
  assert.deepEqual(computeSquareCropRect(600, 1000), {
    sx: 0,
    sy: 200,
    sSize: 600,
  });
});
