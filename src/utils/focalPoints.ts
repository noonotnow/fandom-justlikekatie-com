/**
 * Face-aware crops. Archive and collection images live in MEDIA at
 * https://images.xhs.justlikekatie.com/images/sha256/<aa>/<bb>/<sha256>.<ext>;
 * `/.netlify/functions/media-focus` returns where the most prominent face sits
 * in each one. Lookups are batched, cached for the page's lifetime, and never
 * block rendering: until a focal point arrives, or when an image has no face
 * or is not a MEDIA image, the existing default crop is used.
 */

export interface FocalPoint {
  /** Horizontal centre of the face, 0–100 (% of the image width). */
  x: number;
  /** Vertical centre of the face, 0–100 (% of the image height). */
  y: number;
}

const MEDIA_HOST = 'images.xhs.justlikekatie.com';
const MEDIA_PATH = /\/images\/sha256\/([0-9a-f]{2})\/([0-9a-f]{2})\/([0-9a-f]{64})\.(jpe?g|png|webp)$/i;
const ENDPOINT = '/.netlify/functions/media-focus';
const BATCH_SIZE = 24;
const PENDING_RETRY_MS = 2_500;
const MAX_PENDING_RETRIES = 2;

export interface MediaImageRef {
  checksum: string;
  url: string;
}

/** The canonical MEDIA image behind a URL, unwrapping proxy `?url=` layers. */
export function mediaImageFromUrl(value: string | null | undefined): MediaImageRef | null {
  if (!value) return null;
  let candidate = value;
  for (let depth = 0; depth < 3; depth++) {
    let parsed: URL;
    try {
      parsed = new URL(candidate, 'https://fandom.justlikekatie.com');
    } catch {
      return null;
    }
    if (parsed.hostname === MEDIA_HOST && parsed.protocol === 'https:') {
      const match = parsed.pathname.match(MEDIA_PATH);
      if (!match) return null;
      const checksum = match[3].toLowerCase();
      if (checksum.slice(0, 2) !== match[1].toLowerCase() || checksum.slice(2, 4) !== match[2].toLowerCase()) return null;
      return { checksum, url: `https://${MEDIA_HOST}${parsed.pathname}` };
    }
    const inner = parsed.searchParams.get('url');
    if (!inner) return null;
    candidate = inner;
  }
  return null;
}

type Listener = () => void;

const cache = new Map<string, FocalPoint | null>();
const inflight = new Map<string, Promise<void>>();
const listeners = new Set<Listener>();
let queue = new Map<string, MediaImageRef>();
let flushScheduled = false;
let fetchImpl: typeof fetch = (...args) => fetch(...args);

/** Test hook: swap the transport and clear all cached state. */
export function resetFocalPointsForTests(nextFetch?: typeof fetch): void {
  cache.clear();
  inflight.clear();
  listeners.clear();
  queue = new Map();
  flushScheduled = false;
  fetchImpl = nextFetch || ((...args) => fetch(...args));
}

export function subscribeFocalPoints(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify() {
  for (const listener of [...listeners]) listener();
}

/** Synchronous read: a point, null (no face / not MEDIA), or undefined (not known yet). */
export function cachedFocalPoint(url: string | null | undefined): FocalPoint | null | undefined {
  const image = mediaImageFromUrl(url);
  if (!image) return null;
  return cache.get(image.checksum);
}

async function requestBatch(batch: MediaImageRef[], attempt: number): Promise<void> {
  const params = new URLSearchParams();
  for (const image of batch) params.append('u', image.url);
  let pending: string[] = [];
  try {
    const response = await fetchImpl(`${ENDPOINT}?${params}`, { credentials: 'omit' });
    if (!response.ok) throw new Error(`media-focus ${response.status}`);
    const body = await response.json() as { focus?: Record<string, FocalPoint | null>; pending?: string[] };
    for (const [checksum, point] of Object.entries(body.focus || {})) {
      cache.set(checksum, point && Number.isFinite(point.x) && Number.isFinite(point.y)
        ? { x: Math.min(100, Math.max(0, point.x)), y: Math.min(100, Math.max(0, point.y)) }
        : null);
    }
    pending = (body.pending || []).filter(checksum => !cache.has(checksum));
  } catch {
    pending = batch.map(image => image.checksum).filter(checksum => !cache.has(checksum));
  }
  notify();
  if (pending.length && attempt < MAX_PENDING_RETRIES) {
    const retry = batch.filter(image => pending.includes(image.checksum));
    await new Promise(resolve => setTimeout(resolve, PENDING_RETRY_MS * (attempt + 1)));
    await requestBatch(retry, attempt + 1);
    return;
  }
  // Give up quietly: these keep the default crop for this page view.
  for (const checksum of pending) if (!cache.has(checksum)) cache.set(checksum, null);
  if (pending.length) notify();
}

function flush() {
  flushScheduled = false;
  const images = [...queue.values()];
  queue = new Map();
  for (let start = 0; start < images.length; start += BATCH_SIZE) {
    const batch = images.slice(start, start + BATCH_SIZE);
    const request = requestBatch(batch, 0).finally(() => {
      for (const image of batch) inflight.delete(image.checksum);
    });
    for (const image of batch) inflight.set(image.checksum, request);
  }
}

/** Ask for focal points; calls in the same tick share one request. */
export function requestFocalPoints(urls: Array<string | null | undefined>): Promise<void> {
  const waits: Promise<void>[] = [];
  for (const url of urls) {
    const image = mediaImageFromUrl(url);
    if (!image || cache.has(image.checksum)) continue;
    const existing = inflight.get(image.checksum);
    if (existing) { waits.push(existing); continue; }
    queue.set(image.checksum, image);
  }
  if (queue.size && !flushScheduled) {
    flushScheduled = true;
    queueMicrotask(flush);
  }
  if (queue.size) {
    waits.push(new Promise<void>(resolve => {
      const unsubscribe = subscribeFocalPoints(() => {
        if ([...urls].every(url => cachedFocalPoint(url) !== undefined)) {
          unsubscribe();
          resolve();
        }
      });
    }));
  }
  return Promise.all(waits).then(() => undefined);
}

/** Resolve one image's focal point, giving up after `timeoutMs` (exports). */
export async function focalPointFor(url: string | null | undefined, timeoutMs = 2_500): Promise<FocalPoint | null> {
  const known = cachedFocalPoint(url);
  if (known !== undefined) return known;
  await Promise.race([
    requestFocalPoints([url]),
    new Promise(resolve => setTimeout(resolve, timeoutMs)),
  ]);
  return cachedFocalPoint(url) ?? null;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * Source rectangle that covers a `dstW`×`dstH` box while keeping the focal
 * point as close to the centre as the image allows. Without a focal point it
 * reproduces the previous default: centred horizontally, 15% from the top.
 */
export function coverSourceRect(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  focus: FocalPoint | null | undefined,
): { sx: number; sy: number; sw: number; sh: number } {
  const dstRatio = dstW / dstH;
  if (srcW / srcH > dstRatio) {
    const sh = srcH;
    const sw = srcH * dstRatio;
    const sx = focus
      ? Math.min(srcW - sw, Math.max(0, (focus.x / 100) * srcW - sw / 2))
      : (srcW - sw) / 2;
    return { sx, sy: 0, sw, sh };
  }
  const sw = srcW;
  const sh = srcW / dstRatio;
  const sy = focus
    ? Math.min(srcH - sh, Math.max(0, (focus.y / 100) * srcH - sh / 2))
    : (srcH - sh) * 0.15;
  return { sx: 0, sy, sw, sh };
}

/**
 * CSS `object-position` that centres the focal point inside an
 * `object-fit: cover` box of the given size, clamped to the image edges.
 */
export function focusObjectPosition(
  focus: FocalPoint,
  naturalW: number,
  naturalH: number,
  boxW: number,
  boxH: number,
): string {
  if (!naturalW || !naturalH || !boxW || !boxH) return `${focus.x}% ${focus.y}%`;
  const scale = Math.max(boxW / naturalW, boxH / naturalH);
  const renderedW = naturalW * scale;
  const renderedH = naturalH * scale;
  const axis = (point: number, rendered: number, box: number) => {
    if (rendered - box < 0.5) return 50;
    return Math.round(clamp01(((point / 100) * rendered - box / 2) / (rendered - box)) * 1000) / 10;
  };
  return `${axis(focus.x, renderedW, boxW)}% ${axis(focus.y, renderedH, boxH)}%`;
}
