import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cachedFocalPoint,
  coverSourceRect,
  focalPointFor,
  focusObjectPosition,
  mediaImageFromUrl,
  requestFocalPoints,
  resetFocalPointsForTests,
} from '../src/utils/focalPoints.ts';

const SHA = '0b662415ba20d85154d36922c126664a8c77007020785da569d4e20dc9152afd';
const MEDIA = `https://images.xhs.justlikekatie.com/images/sha256/0b/66/${SHA}.jpg`;
const OTHER_SHA = 'bb06881ae7f44dc9ee847829665918ff67e303c4a830de966cba330cfd9713b3';
const OTHER = `https://images.xhs.justlikekatie.com/images/sha256/bb/06/${OTHER_SHA}.jpg`;

test('MEDIA images resolve directly and through the image proxy; others do not', () => {
  assert.deepEqual(mediaImageFromUrl(MEDIA), { checksum: SHA, url: MEDIA });
  assert.deepEqual(mediaImageFromUrl(`/.netlify/functions/image-proxy?url=${encodeURIComponent(MEDIA)}`), { checksum: SHA, url: MEDIA });
  assert.equal(mediaImageFromUrl('https://k.sina.cn/a.jpg'), null);
  assert.equal(mediaImageFromUrl('data:image/png;base64,AAAA'), null);
  assert.equal(mediaImageFromUrl(''), null);
});

test('without a focal point the export crop matches the previous default', () => {
  assert.deepEqual(coverSourceRect(600, 300, 100, 100, null), { sx: 150, sy: 0, sw: 300, sh: 300 });
  assert.deepEqual(coverSourceRect(300, 600, 100, 100, null), { sx: 0, sy: 45, sw: 300, sh: 300 });
});

test('a focal point recentres the crop and clamps at the image edge', () => {
  // A face near the right edge of a wide still (the "shoulder in box 7" case).
  assert.deepEqual(coverSourceRect(594, 336, 100, 100, { x: 88, y: 28 }), { sx: 258, sy: 0, sw: 336, sh: 336 });
  assert.deepEqual(coverSourceRect(600, 300, 100, 100, { x: 50, y: 50 }), { sx: 150, sy: 0, sw: 300, sh: 300 });
  assert.deepEqual(coverSourceRect(300, 900, 100, 100, { x: 50, y: 10 }), { sx: 0, sy: 0, sw: 300, sh: 300 });
});

test('CSS object-position centres the face inside a cover box', () => {
  assert.equal(focusObjectPosition({ x: 88, y: 28 }, 594, 336, 200, 200), '100% 50%');
  assert.equal(focusObjectPosition({ x: 50, y: 50 }, 600, 300, 200, 200), '50% 50%');
  assert.equal(focusObjectPosition({ x: 60, y: 30 }, 300, 600, 200, 200), '50% 10%');
});

test('lookups in one tick share one request and are cached', async () => {
  const requests: string[] = [];
  resetFocalPointsForTests(async input => {
    requests.push(String(input));
    return new Response(JSON.stringify({ focus: { [SHA]: { x: 88, y: 28 }, [OTHER_SHA]: null }, pending: [] }));
  });
  await Promise.all([requestFocalPoints([MEDIA]), requestFocalPoints([OTHER, 'https://k.sina.cn/x.jpg'])]);
  assert.equal(requests.length, 1);
  assert.equal(new URL(requests[0], 'https://x.test').searchParams.getAll('u').length, 2);
  assert.deepEqual(cachedFocalPoint(MEDIA), { x: 88, y: 28 });
  assert.equal(cachedFocalPoint(OTHER), null);
  assert.equal(cachedFocalPoint('https://k.sina.cn/x.jpg'), null, 'non-MEDIA images keep the default crop');
  await requestFocalPoints([MEDIA]);
  assert.equal(requests.length, 1, 'cached answers are not requested again');
});

test('a failing endpoint never blocks exports', async () => {
  resetFocalPointsForTests(async () => { throw new Error('offline'); });
  const started = Date.now();
  assert.equal(await focalPointFor(MEDIA, 50), null);
  assert.ok(Date.now() - started < 1_000);
  resetFocalPointsForTests();
});
