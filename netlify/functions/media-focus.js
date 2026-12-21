import { getBlobStore } from "./lib/blob-store.js";
import { createMediaFocusHandler } from "./lib/media-focus.js";

export default createMediaFocusHandler({ getStore: getBlobStore });
