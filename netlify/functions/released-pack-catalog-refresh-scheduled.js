import { getBlobStore } from "./lib/blob-store.js";
import { ACTOR_PACKS } from "./lib/actor-packs.js";
import { ELIGIBILITY_STORE } from "./lib/actor-eligibility.js";
import { releasedPackCatalog } from "./lib/released-pack-catalog.js";
import { readReleasedPackCatalogForPublicPage } from "./lib/released-pack-catalog-snapshot.js";

// Rebuilds the public released-pack catalog snapshot ahead of visitors, so
// pack pages, the pack directory, pack previews and the sitemap read one
// stored copy instead of re-verifying every pairing on each request.
// The interval must stay shorter than RELEASED_PACK_CATALOG_SNAPSHOT_MAX_AGE_MS.
export const config = { schedule: "*/10 * * * *" };

export function createReleasedPackCatalogRefreshHandler({
  getStore = getBlobStore,
  actorPacks = ACTOR_PACKS,
  eligibilityStoreName = ELIGIBILITY_STORE,
  buildReleaseCatalog = releasedPackCatalog,
  refresh = readReleasedPackCatalogForPublicPage,
  logger = console,
} = {}) {
  return async (_request, context) => {
    try {
      const { catalog, source } = await refresh({
        context,
        getStore,
        actorPacks,
        forceRefresh: true,
        build: () => buildReleaseCatalog(
          getStore(eligibilityStoreName, context),
          { publicationStore: getStore("star-of-day", context), actorPacks },
        ),
      });
      if (source !== "rebuilt") {
        logger.warn("[released-pack-catalog] scheduled refresh did not store a snapshot", {
          source,
          complete: catalog?.complete === true,
          indexingComplete: catalog?.indexingComplete === true,
        });
      }
    } catch (error) {
      logger.error("[released-pack-catalog] scheduled refresh failed", {
        message: error instanceof Error ? error.message : "Unknown scheduled failure",
      });
    }
    return new Response(null, { status: 204 });
  };
}

export default createReleasedPackCatalogRefreshHandler();
