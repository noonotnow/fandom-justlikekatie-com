import assert from "node:assert/strict";
import { test } from "node:test";
import {
  RELEASED_PACK_CATALOG_SNAPSHOT_KEY,
  RELEASED_PACK_CATALOG_SNAPSHOT_KIND,
  RELEASED_PACK_CATALOG_SNAPSHOT_MAX_AGE_MS,
  RELEASED_PACK_CATALOG_SNAPSHOT_STORE,
  RELEASED_PACK_CATALOG_SNAPSHOT_VERSION,
  isUsableReleasedPackCatalogSnapshot,
  publishedProductionDeployId,
  readReleasedPackCatalogForPublicPage,
  releasedPackCatalogInputFingerprint,
} from "./released-pack-catalog-snapshot.js";
import {
  config as refreshConfig,
  createReleasedPackCatalogRefreshHandler,
} from "../released-pack-catalog-refresh-scheduled.js";

const ACTOR_PACKS = [{ id: "actor-a", name: "Actor A", vibes: [{ label: "Vibe", queries: ["q"] }] }];
const PRODUCTION = { deploy: { context: "production", id: "deploy-1", published: true } };
const NOW = Date.parse("2026-12-21T12:00:00.000Z");

function completeCatalog(label = "first") {
  return {
    schemaVersion: 1,
    complete: true,
    indexingComplete: true,
    indexingFailureReason: null,
    collectorPackIds: ["actor-a:0"],
    packs: [{ actorId: "actor-a", vibeIdx: 0, canonical: `https://example.test/${label}` }],
  };
}

function memoryStores({ failGet = false, failSet = false } = {}) {
  const stores = new Map();
  const calls = { get: 0, set: 0, names: [] };
  const getStore = name => {
    calls.names.push(name);
    if (!stores.has(name)) stores.set(name, new Map());
    const blobs = stores.get(name);
    return {
      async get(key) {
        calls.get += 1;
        if (failGet) throw new Error("get unavailable");
        return blobs.has(key) ? JSON.parse(blobs.get(key)) : null;
      },
      async setJSON(key, value) {
        calls.set += 1;
        if (failSet) throw new Error("set unavailable");
        blobs.set(key, JSON.stringify(value));
      },
    };
  };
  return { getStore, calls, stores };
}

function counter(catalogs) {
  let builds = 0;
  return {
    build: async () => {
      const catalog = catalogs[Math.min(builds, catalogs.length - 1)];
      builds += 1;
      return catalog;
    },
    get builds() { return builds; },
  };
}

test("only a published production deploy has a snapshot identity", () => {
  assert.equal(publishedProductionDeployId(PRODUCTION), "deploy-1");
  assert.equal(publishedProductionDeployId(undefined), null);
  assert.equal(publishedProductionDeployId({}), null);
  assert.equal(publishedProductionDeployId({
    deploy: { context: "deploy-preview", id: "preview-1", published: false },
  }), null);
  assert.equal(publishedProductionDeployId({
    deploy: { context: "deploy-preview", id: "preview-1", published: true },
  }), null);
  assert.equal(publishedProductionDeployId({
    deploy: { context: "production", id: "deploy-0", published: false },
  }), null);
  assert.equal(publishedProductionDeployId({
    deploy: { context: "production", id: "", published: true },
  }), null);
});

test("the input fingerprint follows the actor-pack definitions", () => {
  const same = JSON.parse(JSON.stringify(ACTOR_PACKS));
  const changed = [{ ...ACTOR_PACKS[0], name: "Renamed" }];
  assert.equal(releasedPackCatalogInputFingerprint(ACTOR_PACKS), releasedPackCatalogInputFingerprint(same));
  assert.notEqual(releasedPackCatalogInputFingerprint(ACTOR_PACKS), releasedPackCatalogInputFingerprint(changed));
  assert.equal(releasedPackCatalogInputFingerprint(null), null);
});

test("a deploy without a production identity always builds live and never touches storage", async () => {
  const { getStore, calls } = memoryStores();
  const live = counter([completeCatalog()]);
  for (const context of [undefined, {}, { deploy: { context: "deploy-preview", id: "p", published: false } }]) {
    const result = await readReleasedPackCatalogForPublicPage({
      context, getStore, actorPacks: ACTOR_PACKS, build: live.build, now: () => NOW,
    });
    assert.equal(result.source, "live");
    assert.deepEqual(result.catalog, completeCatalog());
  }
  assert.equal(live.builds, 3);
  assert.deepEqual(calls, { get: 0, set: 0, names: [] });
});

test("the first production read rebuilds and stores, later reads use the snapshot", async () => {
  const { getStore, calls, stores } = memoryStores();
  const live = counter([completeCatalog("first"), completeCatalog("second")]);
  const options = { context: PRODUCTION, getStore, actorPacks: ACTOR_PACKS, build: live.build };

  const first = await readReleasedPackCatalogForPublicPage({ ...options, now: () => NOW });
  assert.equal(first.source, "rebuilt");
  assert.equal(calls.names.every(name => name === RELEASED_PACK_CATALOG_SNAPSHOT_STORE), true);
  const stored = JSON.parse(stores.get(RELEASED_PACK_CATALOG_SNAPSHOT_STORE).get(RELEASED_PACK_CATALOG_SNAPSHOT_KEY));
  assert.equal(stored.kind, RELEASED_PACK_CATALOG_SNAPSHOT_KIND);
  assert.equal(stored.version, RELEASED_PACK_CATALOG_SNAPSHOT_VERSION);
  assert.equal(stored.deployId, "deploy-1");
  assert.equal(stored.builtAt, new Date(NOW).toISOString());

  const second = await readReleasedPackCatalogForPublicPage({
    ...options, now: () => NOW + RELEASED_PACK_CATALOG_SNAPSHOT_MAX_AGE_MS,
  });
  assert.equal(second.source, "snapshot");
  assert.deepEqual(second.catalog, completeCatalog("first"));
  assert.equal(live.builds, 1);
});

test("an expired snapshot is rebuilt so a revoked pairing cannot outlive the maximum age", async () => {
  const { getStore } = memoryStores();
  const live = counter([completeCatalog("first"), { ...completeCatalog("second"), packs: [] }]);
  const options = { context: PRODUCTION, getStore, actorPacks: ACTOR_PACKS, build: live.build };
  await readReleasedPackCatalogForPublicPage({ ...options, now: () => NOW });
  const later = await readReleasedPackCatalogForPublicPage({
    ...options, now: () => NOW + RELEASED_PACK_CATALOG_SNAPSHOT_MAX_AGE_MS + 1,
  });
  assert.equal(later.source, "rebuilt");
  assert.deepEqual(later.catalog.packs, []);
  assert.equal(live.builds, 2);
});

test("a snapshot from another deploy or other actor packs is not trusted", async () => {
  const { getStore } = memoryStores();
  const live = counter([completeCatalog("first"), completeCatalog("second"), completeCatalog("third")]);
  const base = { getStore, build: live.build, now: () => NOW };
  await readReleasedPackCatalogForPublicPage({ ...base, context: PRODUCTION, actorPacks: ACTOR_PACKS });

  const otherDeploy = await readReleasedPackCatalogForPublicPage({
    ...base,
    context: { deploy: { context: "production", id: "deploy-2", published: true } },
    actorPacks: ACTOR_PACKS,
  });
  assert.equal(otherDeploy.source, "rebuilt");
  assert.deepEqual(otherDeploy.catalog, completeCatalog("second"));

  const otherPacks = await readReleasedPackCatalogForPublicPage({
    ...base,
    context: { deploy: { context: "production", id: "deploy-2", published: true } },
    actorPacks: [{ ...ACTOR_PACKS[0], name: "Renamed" }],
  });
  assert.equal(otherPacks.source, "rebuilt");
  assert.deepEqual(otherPacks.catalog, completeCatalog("third"));
});

test("an incomplete catalog is returned but never stored", async () => {
  const { getStore, calls } = memoryStores();
  const incomplete = { schemaVersion: 1, complete: false, failureReason: "eligibility_unavailable", indexingComplete: true, packs: [] };
  const unindexed = { ...completeCatalog(), indexingComplete: false, indexingFailureReason: "publication_inventory_incomplete" };
  for (const catalog of [incomplete, unindexed]) {
    const result = await readReleasedPackCatalogForPublicPage({
      context: PRODUCTION, getStore, actorPacks: ACTOR_PACKS, build: async () => catalog, now: () => NOW,
    });
    assert.equal(result.source, "live");
    assert.deepEqual(result.catalog, catalog);
  }
  assert.equal(calls.set, 0);
});

test("storage failures fall back to the live catalog", async () => {
  for (const failure of [{ failGet: true }, { failSet: true }, { failGet: true, failSet: true }]) {
    const { getStore } = memoryStores(failure);
    const live = counter([completeCatalog()]);
    const result = await readReleasedPackCatalogForPublicPage({
      context: PRODUCTION, getStore, actorPacks: ACTOR_PACKS, build: live.build, now: () => NOW,
    });
    assert.deepEqual(result.catalog, completeCatalog());
    assert.equal(result.source, failure.failSet ? "live" : "rebuilt");
    assert.equal(live.builds, 1);
  }
  const throwing = await readReleasedPackCatalogForPublicPage({
    context: PRODUCTION,
    getStore: () => { throw new Error("no store"); },
    actorPacks: ACTOR_PACKS,
    build: async () => completeCatalog(),
    now: () => NOW,
  });
  assert.equal(throwing.source, "live");
});

test("a live build failure is not hidden by the snapshot layer", async () => {
  const { getStore } = memoryStores();
  await assert.rejects(readReleasedPackCatalogForPublicPage({
    context: PRODUCTION,
    getStore,
    actorPacks: ACTOR_PACKS,
    build: async () => { throw new Error("eligibility store unavailable"); },
    now: () => NOW,
  }), /eligibility store unavailable/);
});

test("malformed, future-dated or wrong-version snapshot records are rejected", () => {
  const inputFingerprint = releasedPackCatalogInputFingerprint(ACTOR_PACKS);
  const check = record => isUsableReleasedPackCatalogSnapshot(record, {
    deployId: "deploy-1", inputFingerprint, nowMs: NOW,
  });
  const valid = {
    kind: RELEASED_PACK_CATALOG_SNAPSHOT_KIND,
    version: RELEASED_PACK_CATALOG_SNAPSHOT_VERSION,
    deployId: "deploy-1",
    inputFingerprint,
    builtAt: new Date(NOW - 1000).toISOString(),
    catalog: completeCatalog(),
  };
  assert.equal(check(valid), true);
  assert.equal(check(null), false);
  assert.equal(check([]), false);
  assert.equal(check({ ...valid, kind: "other" }), false);
  assert.equal(check({ ...valid, version: RELEASED_PACK_CATALOG_SNAPSHOT_VERSION + 1 }), false);
  assert.equal(check({ ...valid, builtAt: "not a date" }), false);
  assert.equal(check({ ...valid, builtAt: new Date(NOW + 5 * 60 * 1000).toISOString() }), false);
  assert.equal(check({ ...valid, catalog: { ...completeCatalog(), complete: false } }), false);
  assert.equal(check({ ...valid, catalog: { ...completeCatalog(), packs: null } }), false);
  assert.equal(isUsableReleasedPackCatalogSnapshot(valid, { deployId: null, inputFingerprint, nowMs: NOW }), false);
});

test("the scheduled refresh always rebuilds and runs more often than the snapshot expires", async () => {
  const minutes = Number(/^\*\/(\d+) \* \* \* \*$/.exec(refreshConfig.schedule)?.[1]);
  assert.ok(Number.isInteger(minutes) && minutes > 0, "schedule must be a simple every-N-minutes cron");
  assert.ok(minutes * 60 * 1000 < RELEASED_PACK_CATALOG_SNAPSHOT_MAX_AGE_MS);

  const { getStore, stores } = memoryStores();
  const live = counter([completeCatalog("first"), completeCatalog("second")]);
  const requested = [];
  const handler = createReleasedPackCatalogRefreshHandler({
    getStore,
    actorPacks: ACTOR_PACKS,
    eligibilityStoreName: "eligibility-test",
    buildReleaseCatalog: async (_eligibilityStore, options) => {
      requested.push(Object.keys(options).sort());
      return live.build();
    },
    logger: { warn() {}, error() {} },
  });
  assert.equal((await handler(new Request("https://example.test/"), PRODUCTION)).status, 204);
  assert.equal((await handler(new Request("https://example.test/"), PRODUCTION)).status, 204);
  assert.equal(live.builds, 2, "a scheduled run must not reuse the snapshot it is refreshing");
  assert.deepEqual(requested[0], ["actorPacks", "publicationStore"]);
  const stored = JSON.parse(stores.get(RELEASED_PACK_CATALOG_SNAPSHOT_STORE).get(RELEASED_PACK_CATALOG_SNAPSHOT_KEY));
  assert.deepEqual(stored.catalog, completeCatalog("second"));
});

test("a failing scheduled refresh reports the failure without throwing", async () => {
  const errors = [];
  const handler = createReleasedPackCatalogRefreshHandler({
    getStore: memoryStores().getStore,
    actorPacks: ACTOR_PACKS,
    buildReleaseCatalog: async () => { throw new Error("boom"); },
    logger: { warn() {}, error: (...args) => errors.push(args) },
  });
  assert.equal((await handler(new Request("https://example.test/"), PRODUCTION)).status, 204);
  assert.equal(errors.length, 1);
  assert.equal(errors[0][1].message, "boom");
});

test("the public pack directory serves repeat production requests from the snapshot", async () => {
  const { createReleasedPackDirectoryHandler } = await import("../released-pack-directory.js");
  const { getStore } = memoryStores();
  const live = counter([completeCatalog("first"), completeCatalog("second")]);
  const handler = createReleasedPackDirectoryHandler({
    getStore,
    actorPacks: ACTOR_PACKS,
    buildReleaseCatalog: live.build,
  });
  const request = () => new Request("https://example.test/.netlify/functions/released-pack-directory");
  const status = response => response.status ?? response.statusCode;

  assert.equal(status(await handler(request(), PRODUCTION)), 200);
  assert.equal(status(await handler(request(), PRODUCTION)), 200);
  assert.equal(live.builds, 1, "the second production request must not rebuild the catalog");

  assert.equal(status(await handler(request(), {})), 200);
  assert.equal(live.builds, 2, "a request without a production deploy identity builds live");
});
