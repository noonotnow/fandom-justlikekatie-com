// Focal-point lookups keyed by MEDIA image checksum.
//
// The MEDIA service stores every archive and collection image at
// https://images.xhs.justlikekatie.com/images/sha256/<aa>/<bb>/<sha256>.<ext>.
// Focal points are computed here, once per checksum, and cached in a Netlify
// Blobs store so the board, Grid Builder, Collection and exports all reuse them.
// The MEDIA service itself is not changed.

import { detectFocalPoint, FOCAL_POINT_VERSION } from "./focal-point.js";

export const MEDIA_FOCUS_STORE = "media-focus";
export const MEDIA_IMAGE_HOST = "images.xhs.justlikekatie.com";
export const MAX_CHECKSUMS_PER_REQUEST = 24;
export const MAX_COMPUTED_PER_REQUEST = 9;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;

const MEDIA_PATH = /\/images\/sha256\/([0-9a-f]{2})\/([0-9a-f]{2})\/([0-9a-f]{64})\.(jpe?g|png|webp)$/i;

/**
 * Accepts a MEDIA delivery URL, or any app URL that wraps one (for example the
 * image proxy's `?url=`), and returns `{ checksum, url }` for the canonical
 * MEDIA image, or null when the image is not a MEDIA asset.
 */
export function mediaImageFromUrl(value) {
  if (typeof value !== "string" || !value) return null;
  let candidate = value;
  for (let depth = 0; depth < 3; depth++) {
    let parsed;
    try {
      parsed = new URL(candidate, "https://fandom.justlikekatie.com");
    } catch {
      return null;
    }
    if (parsed.hostname === MEDIA_IMAGE_HOST && parsed.protocol === "https:") {
      const match = parsed.pathname.match(MEDIA_PATH);
      if (!match) return null;
      const [, a, b, checksum] = match;
      const lower = checksum.toLowerCase();
      if (lower.slice(0, 2) !== a.toLowerCase() || lower.slice(2, 4) !== b.toLowerCase()) return null;
      return { checksum: lower, url: `https://${MEDIA_IMAGE_HOST}${parsed.pathname}` };
    }
    const inner = parsed.searchParams.get("url");
    if (!inner) return null;
    candidate = inner;
  }
  return null;
}

function isUsableRecord(record) {
  return Boolean(record && typeof record === "object" && record.version === FOCAL_POINT_VERSION
    && (record.method === "none" || (record.method === "face"
      && Number.isFinite(record.x) && Number.isFinite(record.y))));
}

/** The public shape: percentages for a face, null when none was found. */
export function publicFocus(record) {
  return record.method === "face" ? { x: record.x, y: record.y } : null;
}

async function fetchMediaBytes(url, fetchImpl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, { signal: controller.signal, redirect: "error" });
    if (!response.ok) throw new Error(`MEDIA image returned ${response.status}.`);
    const declared = Number(response.headers.get("content-length") || 0);
    if (declared > MAX_IMAGE_BYTES) throw new Error("MEDIA image is too large.");
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.byteLength || bytes.byteLength > MAX_IMAGE_BYTES) throw new Error("MEDIA image is empty or too large.");
    return bytes;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolve focal points for MEDIA images. Cached records are returned as-is;
 * up to `computeBudget` misses are detected now and stored. Anything left over
 * is reported as pending so the client can ask again.
 */
export async function resolveMediaFocus(images, {
  store,
  detect = detectFocalPoint,
  fetchImpl = fetch,
  computeBudget = MAX_COMPUTED_PER_REQUEST,
  now = () => new Date(),
} = {}) {
  const focus = {};
  const pending = [];
  const misses = [];
  await Promise.all(images.map(async image => {
    const record = await store.get(image.checksum, { type: "json" }).catch(() => null);
    if (isUsableRecord(record)) focus[image.checksum] = publicFocus(record);
    else misses.push(image);
  }));
  for (const image of misses) {
    if (computeBudget <= 0) {
      pending.push(image.checksum);
      continue;
    }
    computeBudget--;
    try {
      const bytes = await fetchMediaBytes(image.url, fetchImpl);
      const record = { ...(await detect(bytes)), computedAt: now().toISOString() };
      await store.setJSON(image.checksum, record);
      focus[image.checksum] = publicFocus(record);
    } catch {
      // A transient fetch or decode failure is not cached; the image keeps the
      // default crop and the client may ask again later.
      pending.push(image.checksum);
    }
  }
  return { focus, pending };
}

export function createMediaFocusHandler({ getStore, resolve = resolveMediaFocus } = {}) {
  return async function mediaFocus(req, context) {
    if (req.method && req.method !== "GET") return json(405, { error: "Method not allowed" });
    const params = new URL(req.url).searchParams;
    const requested = params.getAll("u");
    if (!requested.length) return json(400, { error: "Provide at least one image." });
    if (requested.length > MAX_CHECKSUMS_PER_REQUEST) {
      return json(400, { error: `Ask for at most ${MAX_CHECKSUMS_PER_REQUEST} images at a time.` });
    }
    const images = new Map();
    for (const value of params.getAll("u")) {
      const image = mediaImageFromUrl(value);
      if (image) images.set(image.checksum, image);
    }
    if (!images.size) return json(400, { error: "Only MEDIA archive images have focal points." });
    const result = await resolve([...images.values()], { store: getStore(MEDIA_FOCUS_STORE, context) });
    const complete = result.pending.length === 0;
    return json(200, result, complete
      ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800"
      : "no-store");
  };
}

function json(status, body, cacheControl = "no-store") {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
