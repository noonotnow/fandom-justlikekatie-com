import { createHash } from "node:crypto";

/**
 * A short-lived copy of the released-pack catalog for public read paths.
 *
 * Building the catalog verifies current eligibility for every actor/vibe
 * pairing and reads every immutable publication manifest. That is correct but
 * slow: on production it took 8-14 seconds per request, longer than the
 * front end waits, and it grows with every published edition.
 *
 * Public pages (pack pages, the pack directory, pack previews and the sitemap)
 * read this snapshot instead. A scheduled function rebuilds it, and any reader
 * that finds it missing, expired or written by other code rebuilds it inline.
 *
 * Trade-off, accepted deliberately: a pairing whose eligibility is revoked can
 * stay on public pages until the snapshot expires
 * (RELEASED_PACK_CATALOG_SNAPSHOT_MAX_AGE_MS). Paths that gate Collector
 * access must keep calling releasedPackCatalog directly and are not changed.
 *
 * Safety rules:
 * - Only a published production deploy reads or writes the snapshot, so a
 *   Deploy Preview can never serve from, or overwrite, production's copy.
 * - A snapshot is trusted only when it was written by the same deploy, for
 *   the same actor-pack definitions, within the maximum age.
 * - Only a complete, fully indexed catalog is ever stored.
 * - Every snapshot failure falls back to the live catalog build.
 */
export const RELEASED_PACK_CATALOG_SNAPSHOT_STORE = "released-pack-catalog-snapshot";
export const RELEASED_PACK_CATALOG_SNAPSHOT_VERSION = 1;
export const RELEASED_PACK_CATALOG_SNAPSHOT_KEY =
  `vibeAtlas:released-pack-catalog-snapshot:v${RELEASED_PACK_CATALOG_SNAPSHOT_VERSION}:latest`;
export const RELEASED_PACK_CATALOG_SNAPSHOT_KIND = "vibe-atlas-released-pack-catalog-snapshot";
export const RELEASED_PACK_CATALOG_SNAPSHOT_MAX_AGE_MS = 15 * 60 * 1000;
// Tolerate small clock differences between function instances.
const MAX_FUTURE_SKEW_MS = 60 * 1000;

const fingerprints = new WeakMap();

export function releasedPackCatalogInputFingerprint(actorPacks) {
  if (!Array.isArray(actorPacks)) return null;
  const cached = fingerprints.get(actorPacks);
  if (cached) return cached;
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(actorPacks))
    .digest("hex");
  fingerprints.set(actorPacks, fingerprint);
  return fingerprint;
}

/** The deploy id when this function belongs to the published production deploy. */
export function publishedProductionDeployId(context) {
  const deploy = context?.deploy;
  return deploy
    && deploy.published === true
    && deploy.context === "production"
    && typeof deploy.id === "string"
    && deploy.id.length > 0
    ? deploy.id
    : null;
}

export function isStorableReleasedPackCatalog(catalog) {
  return Boolean(catalog)
    && catalog.complete === true
    && catalog.indexingComplete === true
    && Array.isArray(catalog.packs);
}

export function isUsableReleasedPackCatalogSnapshot(record, {
  deployId,
  inputFingerprint,
  nowMs,
  maxAgeMs = RELEASED_PACK_CATALOG_SNAPSHOT_MAX_AGE_MS,
}) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return false;
  if (record.kind !== RELEASED_PACK_CATALOG_SNAPSHOT_KIND) return false;
  if (record.version !== RELEASED_PACK_CATALOG_SNAPSHOT_VERSION) return false;
  if (!deployId || record.deployId !== deployId) return false;
  if (!inputFingerprint || record.inputFingerprint !== inputFingerprint) return false;
  const builtAtMs = typeof record.builtAt === "string" ? Date.parse(record.builtAt) : NaN;
  if (!Number.isFinite(builtAtMs) || !Number.isFinite(nowMs)) return false;
  const ageMs = nowMs - builtAtMs;
  if (ageMs < -MAX_FUTURE_SKEW_MS || ageMs > maxAgeMs) return false;
  return isStorableReleasedPackCatalog(record.catalog);
}

async function writeSnapshot(store, { deployId, inputFingerprint, nowMs, catalog }) {
  await store.setJSON(RELEASED_PACK_CATALOG_SNAPSHOT_KEY, {
    kind: RELEASED_PACK_CATALOG_SNAPSHOT_KIND,
    version: RELEASED_PACK_CATALOG_SNAPSHOT_VERSION,
    deployId,
    inputFingerprint,
    builtAt: new Date(nowMs).toISOString(),
    catalog,
  });
}

/**
 * Returns the released-pack catalog for a public read path.
 *
 * `build` must return the live catalog (normally a releasedPackCatalog call).
 * The result reports where the catalog came from so callers and tests can
 * tell a snapshot hit from a live build.
 */
export async function readReleasedPackCatalogForPublicPage({
  context,
  getStore,
  actorPacks,
  build,
  now = Date.now,
  maxAgeMs = RELEASED_PACK_CATALOG_SNAPSHOT_MAX_AGE_MS,
  forceRefresh = false,
}) {
  const deployId = publishedProductionDeployId(context);
  const inputFingerprint = releasedPackCatalogInputFingerprint(actorPacks);
  if (!deployId || !inputFingerprint || typeof getStore !== "function") {
    return { catalog: await build(), source: "live" };
  }

  let store = null;
  try {
    store = getStore(RELEASED_PACK_CATALOG_SNAPSHOT_STORE, context);
  } catch {
    store = null;
  }
  if (!store) return { catalog: await build(), source: "live" };

  if (!forceRefresh) {
    try {
      const record = await store.get(RELEASED_PACK_CATALOG_SNAPSHOT_KEY, { type: "json" });
      if (isUsableReleasedPackCatalogSnapshot(record, {
        deployId,
        inputFingerprint,
        nowMs: now(),
        maxAgeMs,
      })) {
        return { catalog: record.catalog, source: "snapshot" };
      }
    } catch {
      // An unreadable snapshot is the same as no snapshot.
    }
  }

  const catalog = await build();
  if (!isStorableReleasedPackCatalog(catalog)) {
    return { catalog, source: "live" };
  }
  try {
    await writeSnapshot(store, { deployId, inputFingerprint, nowMs: now(), catalog });
    return { catalog, source: "rebuilt" };
  } catch {
    return { catalog, source: "live" };
  }
}
