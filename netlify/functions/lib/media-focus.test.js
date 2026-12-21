import test from "node:test";
import assert from "node:assert/strict";
import {
  createMediaFocusHandler,
  mediaImageFromUrl,
  resolveMediaFocus,
  MAX_CHECKSUMS_PER_REQUEST,
} from "./media-focus.js";
import { decodeFaces, focalPointFromFaces, FOCAL_POINT_VERSION } from "./focal-point.js";

const SHA = "0b662415ba20d85154d36922c126664a8c77007020785da569d4e20dc9152afd";
const MEDIA_URL = `https://images.xhs.justlikekatie.com/images/sha256/0b/66/${SHA}.jpg`;

function memoryStore(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    async get(key) { return data.has(key) ? structuredClone(data.get(key)) : null; },
    async setJSON(key, value) { data.set(key, structuredClone(value)); },
  };
}

const okFetch = async () => new Response(new Uint8Array([1, 2, 3]), { status: 200 });

test("only canonical MEDIA images resolve, including through the image proxy", () => {
  assert.deepEqual(mediaImageFromUrl(MEDIA_URL), { checksum: SHA, url: MEDIA_URL });
  assert.deepEqual(
    mediaImageFromUrl(`/.netlify/functions/image-proxy?url=${encodeURIComponent(MEDIA_URL)}`),
    { checksum: SHA, url: MEDIA_URL },
  );
  assert.equal(mediaImageFromUrl("https://example.com/images/sha256/0b/66/" + SHA + ".jpg"), null);
  assert.equal(mediaImageFromUrl(`http://images.xhs.justlikekatie.com/images/sha256/0b/66/${SHA}.jpg`), null);
  assert.equal(mediaImageFromUrl(`https://images.xhs.justlikekatie.com/images/sha256/aa/bb/${SHA}.jpg`), null,
    "shard prefixes must match the checksum");
  assert.equal(mediaImageFromUrl(`https://images.xhs.justlikekatie.com/images/sha256/0b/66/${SHA}.gif`), null);
  assert.equal(mediaImageFromUrl("not a url"), null);
});

test("cached focal points are reused and misses are computed once", async () => {
  const store = memoryStore();
  let detections = 0;
  const detect = async () => { detections++; return { x: 88, y: 28, score: 0.81, method: "face", version: FOCAL_POINT_VERSION }; };
  const first = await resolveMediaFocus([{ checksum: SHA, url: MEDIA_URL }], { store, detect, fetchImpl: okFetch });
  assert.deepEqual(first, { focus: { [SHA]: { x: 88, y: 28 } }, pending: [] });
  const second = await resolveMediaFocus([{ checksum: SHA, url: MEDIA_URL }], { store, detect, fetchImpl: okFetch });
  assert.deepEqual(second.focus, { [SHA]: { x: 88, y: 28 } });
  assert.equal(detections, 1);
});

test("no face is cached as null so the default crop stays", async () => {
  const store = memoryStore();
  const detect = async () => ({ method: "none", version: FOCAL_POINT_VERSION });
  const result = await resolveMediaFocus([{ checksum: SHA, url: MEDIA_URL }], { store, detect, fetchImpl: okFetch });
  assert.deepEqual(result, { focus: { [SHA]: null }, pending: [] });
  assert.equal(store.data.get(SHA).method, "none");
});

test("failures are not cached and the compute budget leaves the rest pending", async () => {
  const store = memoryStore();
  const failing = await resolveMediaFocus([{ checksum: SHA, url: MEDIA_URL }], {
    store,
    detect: async () => { throw new Error("decode failed"); },
    fetchImpl: okFetch,
  });
  assert.deepEqual(failing, { focus: {}, pending: [SHA] });
  assert.equal(store.data.size, 0);

  const images = ["a", "b", "c"].map(letter => ({ checksum: letter.repeat(64), url: MEDIA_URL }));
  const budgeted = await resolveMediaFocus(images, {
    store,
    computeBudget: 2,
    detect: async () => ({ x: 50, y: 40, score: 0.9, method: "face", version: FOCAL_POINT_VERSION }),
    fetchImpl: okFetch,
  });
  assert.equal(Object.keys(budgeted.focus).length, 2);
  assert.equal(budgeted.pending.length, 1);
});

test("stale-version records are recomputed", async () => {
  const store = memoryStore({ [SHA]: { x: 1, y: 1, method: "face", version: FOCAL_POINT_VERSION - 1 } });
  const result = await resolveMediaFocus([{ checksum: SHA, url: MEDIA_URL }], {
    store,
    detect: async () => ({ x: 60, y: 30, score: 0.9, method: "face", version: FOCAL_POINT_VERSION }),
    fetchImpl: okFetch,
  });
  assert.deepEqual(result.focus[SHA], { x: 60, y: 30 });
});

test("the endpoint validates input and caches only complete answers", async () => {
  const store = memoryStore({ [SHA]: { x: 88, y: 28, method: "face", version: FOCAL_POINT_VERSION } });
  const handler = createMediaFocusHandler({ getStore: () => store });
  const ok = await handler(new Request(`https://x.test/.netlify/functions/media-focus?u=${encodeURIComponent(MEDIA_URL)}`));
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { focus: { [SHA]: { x: 88, y: 28 } }, pending: [] });
  assert.match(ok.headers.get("cache-control"), /max-age/);

  const none = await handler(new Request("https://x.test/.netlify/functions/media-focus"));
  assert.equal(none.status, 400);
  const foreign = await handler(new Request(`https://x.test/.netlify/functions/media-focus?u=${encodeURIComponent("https://example.com/a.jpg")}`));
  assert.equal(foreign.status, 400);
  const tooMany = new URLSearchParams();
  for (let i = 0; i <= MAX_CHECKSUMS_PER_REQUEST; i++) tooMany.append("u", MEDIA_URL);
  assert.equal((await handler(new Request(`https://x.test/m?${tooMany}`))).status, 400);
  assert.equal((await handler(new Request(`https://x.test/m?u=${encodeURIComponent(MEDIA_URL)}`, { method: "POST" }))).status, 405);

  const pendingHandler = createMediaFocusHandler({
    getStore: () => memoryStore(),
    resolve: async () => ({ focus: {}, pending: [SHA] }),
  });
  const pending = await pendingHandler(new Request(`https://x.test/m?u=${encodeURIComponent(MEDIA_URL)}`));
  assert.equal(pending.headers.get("cache-control"), "no-store");
});

test("the most prominent confident face wins and the chin stays in frame", () => {
  assert.equal(focalPointFromFaces([]), null);
  const point = focalPointFromFaces([
    { score: 0.95, x: 0.2, y: 0.2, w: 0.05, h: 0.05 },
    { score: 0.8, x: 0.7, y: 0.3, w: 0.2, h: 0.2 },
  ]);
  assert.deepEqual(point, { x: 70, y: 31, score: 0.8 });
});

test("decoding ignores low-confidence anchors", () => {
  const size = 64;
  const outputs = {};
  for (const stride of [8, 16, 32]) {
    const cells = (size / stride) ** 2;
    outputs[`cls_${stride}`] = { data: new Float32Array(cells) };
    outputs[`obj_${stride}`] = { data: new Float32Array(cells) };
    outputs[`bbox_${stride}`] = { data: new Float32Array(cells * 4) };
  }
  outputs.cls_32.data[3] = 0.9;
  outputs.obj_32.data[3] = 0.9;
  outputs.cls_8.data[0] = 0.3;
  outputs.obj_8.data[0] = 0.3;
  const faces = decodeFaces(outputs, { width: size, height: size }, size);
  assert.equal(faces.length, 1);
  assert.equal(faces[0].x, 0.5);
  assert.equal(faces[0].y, 0.5);
});

test("the real model loads from its shipped files and reports no face on a blank image", { timeout: 60_000 }, async () => {
  const sharp = (await import("sharp")).default;
  const { detectFocalPoint } = await import("./focal-point.js");
  const blank = await sharp({ create: { width: 320, height: 180, channels: 3, background: "#f2e6dc" } }).jpeg().toBuffer();
  assert.deepEqual(await detectFocalPoint(blank), { method: "none", version: FOCAL_POINT_VERSION });
});
