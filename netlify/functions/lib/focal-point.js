// Face-aware focal points for archive images.
//
// Runs the YuNet face detector (OpenCV Model Zoo, MIT) through onnxruntime-web's
// single-threaded WebAssembly backend, which fits a Netlify function without
// native binaries. The result is a crop hint only: the centre of the most
// prominent face as percentages of the image, never an identity.

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";

export const FOCAL_POINT_VERSION = 1;
const INPUT_SIZE = 640;
const STRIDES = [8, 16, 32];
const MIN_SCORE = 0.6;
const MAX_INPUT_PIXELS = 40_000_000;

const here = path.dirname(fileURLToPath(import.meta.url));
const MODEL_FILE = "face_detection_yunet_2023mar.onnx";
const WASM_FILES = ["ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"];

let sessionPromise = null;

// In a deployed function the code is bundled, so the model and the two
// runtime files arrive through `included_files` (netlify.toml) at their
// repository-relative paths; locally they resolve next to this file and in
// node_modules.
function firstExisting(candidates) {
  return candidates.find(candidate => existsSync(candidate)) || candidates[0];
}

function modelPath() {
  return firstExisting([
    path.join(here, "models", MODEL_FILE),
    path.join(process.cwd(), "netlify", "functions", "lib", "models", MODEL_FILE),
    path.join(here, "lib", "models", MODEL_FILE),
  ]);
}

function wasmDirectory() {
  const candidates = [
    path.join(process.cwd(), "node_modules", "onnxruntime-web", "dist"),
    path.join(here, "..", "..", "..", "node_modules", "onnxruntime-web", "dist"),
  ];
  try {
    candidates.push(path.dirname(createRequire(import.meta.url).resolve("onnxruntime-web")));
  } catch {
    // Bundled: the package entry is not on disk; the explicit paths above are.
  }
  return candidates.find(dir => WASM_FILES.every(file => existsSync(path.join(dir, file)))) || candidates[0];
}

async function loadSession() {
  const ort = await import("onnxruntime-web");
  const dir = wasmDirectory();
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = {
    mjs: pathToFileURL(path.join(dir, "ort-wasm-simd-threaded.mjs")).href,
    wasm: pathToFileURL(path.join(dir, "ort-wasm-simd-threaded.wasm")).href,
  };
  ort.env.logLevel = "error";
  const model = await readFile(modelPath());
  const session = await ort.InferenceSession.create(model);
  return { ort, session };
}

function getSession() {
  if (!sessionPromise) {
    sessionPromise = loadSession().catch(error => {
      sessionPromise = null;
      throw error;
    });
  }
  return sessionPromise;
}

const clamp01 = value => Math.min(1, Math.max(0, value));

/**
 * Decode YuNet's per-stride outputs into faces in content-relative units.
 * Exported for tests; `content` is the unpadded image size inside the input.
 */
export function decodeFaces(outputs, content, inputSize = INPUT_SIZE, minScore = MIN_SCORE) {
  const faces = [];
  for (const stride of STRIDES) {
    const cols = inputSize / stride;
    const rows = inputSize / stride;
    const cls = outputs[`cls_${stride}`]?.data;
    const obj = outputs[`obj_${stride}`]?.data;
    const box = outputs[`bbox_${stride}`]?.data;
    if (!cls || !obj || !box) continue;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const index = row * cols + col;
        const score = Math.sqrt(clamp01(cls[index]) * clamp01(obj[index]));
        if (score < minScore) continue;
        const cx = (col + box[index * 4]) * stride;
        const cy = (row + box[index * 4 + 1]) * stride;
        const width = Math.exp(box[index * 4 + 2]) * stride;
        const height = Math.exp(box[index * 4 + 3]) * stride;
        if (cx < 0 || cy < 0 || cx > content.width || cy > content.height) continue;
        faces.push({
          score,
          x: cx / content.width,
          y: cy / content.height,
          w: width / content.width,
          h: height / content.height,
        });
      }
    }
  }
  return faces;
}

/** Pick the most prominent face (size weighted by confidence) as the focal point. */
export function focalPointFromFaces(faces) {
  if (!faces.length) return null;
  const best = faces.reduce((top, face) =>
    face.w * face.h * face.score > top.w * top.h * top.score ? face : top);
  return {
    x: Math.round(clamp01(best.x) * 100),
    // Nudge slightly below the face centre so a tight crop keeps the chin.
    y: Math.round(clamp01(best.y + best.h * 0.05) * 100),
    score: Math.round(best.score * 100) / 100,
  };
}

/**
 * Returns `{ x, y, score, method: "face", version }` with percentages, or
 * `{ method: "none", version }` when no face is found.
 */
export async function detectFocalPoint(bytes) {
  const { ort, session } = await getSession();
  const image = sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS }).rotate();
  const meta = await image.metadata();
  const sourceWidth = meta.autoOrient?.width || meta.width;
  const sourceHeight = meta.autoOrient?.height || meta.height;
  if (!sourceWidth || !sourceHeight) throw new Error("Image dimensions are unavailable.");
  const scale = INPUT_SIZE / Math.max(sourceWidth, sourceHeight);
  const width = Math.max(1, Math.min(INPUT_SIZE, Math.round(sourceWidth * scale)));
  const height = Math.max(1, Math.min(INPUT_SIZE, Math.round(sourceHeight * scale)));
  const { data } = await image
    .resize(width, height, { fit: "fill" })
    .removeAlpha()
    .extend({ right: INPUT_SIZE - width, bottom: INPUT_SIZE - height, background: "#000" })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const plane = INPUT_SIZE * INPUT_SIZE;
  const input = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    // YuNet expects BGR planes with 0–255 values.
    input[i] = data[i * 3 + 2];
    input[plane + i] = data[i * 3 + 1];
    input[2 * plane + i] = data[i * 3];
  }
  const outputs = await session.run({
    input: new ort.Tensor("float32", input, [1, 3, INPUT_SIZE, INPUT_SIZE]),
  });
  const point = focalPointFromFaces(decodeFaces(outputs, { width, height }));
  return point
    ? { ...point, method: "face", version: FOCAL_POINT_VERSION }
    : { method: "none", version: FOCAL_POINT_VERSION };
}
