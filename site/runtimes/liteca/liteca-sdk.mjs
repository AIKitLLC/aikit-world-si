/**
 * @tuannx/liteca-alien -- Zero-dependency browser & Node.js SDK for the
 * zero-import LiteCa + AdaLN-Zero DiT WebAssembly runtime (ABI v1).
 */

export const ABI_VERSION = 1;
export const DEMO_WIDTH = 128;
export const DEMO_HEIGHT = 128;
export const DEMO_RGBA_BYTES = DEMO_WIDTH * DEMO_HEIGHT * 4;
export const SCENE_WIDTH = 192;
export const SCENE_HEIGHT = 192;
export const SCENE_RGBA_BYTES = SCENE_WIDTH * SCENE_HEIGHT * 4;
export const STRIP_FRAMES = 4;
export const STRIP_SIZE = 64;
export const STRIP_FRAME_BYTES = STRIP_SIZE * STRIP_SIZE * 4;
export const STRIP_RGBA_BYTES = STRIP_FRAMES * STRIP_FRAME_BYTES;

export const SCENES = Object.freeze([
  Object.freeze({ id: 0, name: "sunset", label: "Alpine Sunset", icon: "🌅" }),
  Object.freeze({ id: 1, name: "synthwave", label: "Synthwave Horizon", icon: "🌆" }),
  Object.freeze({ id: 2, name: "aurora", label: "Arctic Aurora", icon: "🌌" }),
  Object.freeze({ id: 3, name: "lighthouse", label: "Moonlit Lighthouse", icon: "🗼" }),
  Object.freeze({ id: 4, name: "galaxy", label: "Spiral Galaxy", icon: "🪐" }),
]);

export const MODES = Object.freeze([
  Object.freeze({ id: 0, name: "baseline", label: "Baseline (Uncached)", defaultRank: 1 }),
  Object.freeze({ id: 1, name: "residual", label: "Residual Reuse (k=0)", defaultRank: 0 }),
  Object.freeze({ id: 2, name: "liteca_k1_fixed", label: "LiteCa k=1 Fixed", defaultRank: 1 }),
  Object.freeze({ id: 3, name: "liteca_k1_ttc", label: "LiteCa k=1 + TTC", defaultRank: 1 }),
  Object.freeze({ id: 4, name: "liteca_k3_ttc", label: "LiteCa k=3 + TTC", defaultRank: 3 }),
  Object.freeze({ id: 5, name: "seacache", label: "SeaCache (Spatial)", defaultRank: 1 }),
  Object.freeze({ id: 6, name: "ab_k1_ttc", label: "AB-Cache k=1 + TTC", defaultRank: 1 }),
  Object.freeze({ id: 7, name: "magcache", label: "MagCache", defaultRank: 1 }),
  Object.freeze({ id: 8, name: "easycache", label: "EasyCache", defaultRank: 1 }),
  Object.freeze({ id: 9, name: "speca", label: "SpeCa", defaultRank: 1 }),
  Object.freeze({ id: 10, name: "teacache", label: "TeaCache", defaultRank: 1 }),
]);

export const ATTN_KERNELS = Object.freeze([
  Object.freeze({ id: 0, name: "elu", label: "ELU+1 Linear" }),
  Object.freeze({ id: 1, name: "relu", label: "SANA ReLU Linear" }),
]);

const SCENE_BY_NAME = new Map(SCENES.map((s) => [s.name, s]));
const MODE_BY_NAME = new Map(MODES.map((m) => [m.name, m]));
const ATTN_BY_NAME = new Map(ATTN_KERNELS.map((a) => [a.name, a]));
const REQUIRED_EXPORTS = Object.freeze([
  "memory",
  "alien_lib_init",
  "alien_wasm_alloc",
  "alien_wasm_free",
  "liteca_wasm_abi_version",
  "liteca_wasm_run_demo",
  "liteca_wasm_run_scene",
  "liteca_wasm_run_scene_cached",
  "liteca_wasm_q8_demo",
]);

const TD = new TextDecoder("utf-8", { ignoreBOM: true });
let _inst = null;
let _liveAllocs = 0;

function resolveSceneId(scene) {
  if (typeof scene === "number" && Number.isInteger(scene)) {
    if (scene < 0 || scene >= SCENES.length) {
      throw new RangeError(`Invalid scene id: ${scene} (expected 0..${SCENES.length - 1})`);
    }
    return scene;
  }
  const found = SCENE_BY_NAME.get(String(scene));
  if (!found) throw new RangeError(`Unknown scene: ${scene}`);
  return found.id;
}

function resolveModeId(mode) {
  if (typeof mode === "number" && Number.isInteger(mode)) {
    if (mode < 0 || mode > 10) throw new RangeError(`Invalid mode id: ${mode} (expected 0..10)`);
    return mode;
  }
  const found = MODE_BY_NAME.get(String(mode));
  if (!found) throw new RangeError(`Unknown mode: ${mode}`);
  return found.id;
}

function resolveAttnId(attn) {
  if (typeof attn === "number" && Number.isInteger(attn)) {
    if (attn !== 0 && attn !== 1) throw new RangeError(`Invalid attn id: ${attn} (expected 0|1)`);
    return attn;
  }
  const found = ATTN_BY_NAME.get(String(attn));
  if (!found) throw new RangeError(`Unknown attention kernel: ${attn} (expected elu|relu)`);
  return found.id;
}

function instantiateModule(src) {
  const mod = src instanceof WebAssembly.Module ? src : new WebAssembly.Module(src);
  const imports = WebAssembly.Module.imports(mod);
  if (imports.length !== 0) {
    throw new Error(`liteca-alien.wasm must have 0 host imports (got ${imports.length})`);
  }
  const e = new WebAssembly.Instance(mod, {}).exports;
  for (const name of REQUIRED_EXPORTS) {
    if (!(name in e)) throw new Error(`liteca-alien.wasm missing required export: ${name}`);
  }
  const rc = e.alien_lib_init();
  if (rc !== 0 && rc !== 0n) {
    throw new Error(`alien_lib_init failed (rc=${rc})`);
  }
  const abi = Number(e.liteca_wasm_abi_version());
  if (abi !== ABI_VERSION) {
    throw new Error(`ABI version mismatch: expected ${ABI_VERSION}, got ${abi}`);
  }
  return { mod, e, byteLength: src instanceof WebAssembly.Module ? 0 : (src.byteLength ?? 0) };
}

async function loadDefaultBytes() {
  const proc = globalThis.process;
  if (proc?.getBuiltinModule) {
    const fs = proc.getBuiltinModule("node:fs");
    const url = proc.getBuiltinModule("node:url");
    const path = proc.getBuiltinModule("node:path");
    const here = path.dirname(url.fileURLToPath(import.meta.url));
    const candidates = [
      path.join(here, "..", "wasm", "liteca-alien.wasm"),
      path.join(here, "liteca-alien.wasm"),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return new Uint8Array(fs.readFileSync(candidate));
      }
    }
  }
  const res = await fetch(new URL("./liteca-alien.wasm", import.meta.url));
  if (!res.ok) throw new Error(`Failed to fetch liteca-alien.wasm (HTTP ${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * Initialize the zero-import LiteCa WebAssembly runtime.
 * @param {string|URL|ArrayBuffer|Uint8Array|WebAssembly.Module} [source]
 */
export async function initLiteCa(source) {
  let bytes;
  if (source == null) {
    bytes = await loadDefaultBytes();
  } else if (typeof source === "string" || source instanceof URL) {
    const res = await fetch(source);
    if (!res.ok) throw new Error(`Failed to fetch WASM module (HTTP ${res.status})`);
    bytes = new Uint8Array(await res.arrayBuffer());
  } else if (source instanceof ArrayBuffer) {
    bytes = new Uint8Array(source);
  } else {
    bytes = source;
  }
  _inst = instantiateModule(bytes);
  _liveAllocs = 0;
  return {
    abiVersion: ABI_VERSION,
    imports: 0,
    wasmBytes: _inst.byteLength,
  };
}

export function getAllocBalance() {
  return _liveAllocs;
}

function requireRuntime() {
  if (!_inst) throw new Error("LiteCa WASM runtime is not initialized; call await initLiteCa() first");
  return _inst;
}

function withSpan(e, size, fn) {
  if (!Number.isSafeInteger(size) || size <= 0 || size > 0x7fffffff) {
    throw new RangeError(`Invalid allocation size: ${size}`);
  }
  const ptr = Number(e.alien_wasm_alloc(size)) >>> 0;
  if (!ptr) throw new Error(`alien_wasm_alloc(${size}) returned null`);
  _liveAllocs += 1;
  try {
    if (ptr + size > e.memory.buffer.byteLength) {
      throw new RangeError(`WASM span [${ptr}, ${ptr + size}) exceeds linear memory`);
    }
    return fn(ptr);
  } finally {
    try {
      e.alien_wasm_free(ptr, size);
    } finally {
      _liveAllocs -= 1;
    }
  }
}

function explainCode(code, label) {
  if (code === -1) return `${label}: invalid parameter range`;
  if (code === -2) return `${label}: invalid memory span`;
  if (code === -3) return `${label}: runtime/session failure`;
  if (code === -4) return `${label}: output buffer too small`;
  return `${label}: unexpected error code ${code}`;
}

/**
 * Run the Tier-S AdaLN-Zero DiT + LiteCa caching demo in WebAssembly (128x128).
 */
export function runDemo(options = {}) {
  const { e } = requireRuntime();
  const modeId = resolveModeId(options.mode ?? "liteca_k1_ttc");
  const attnId = resolveAttnId(options.attn ?? "relu");
  const steps = Math.trunc(options.steps ?? 12);
  const interval = Math.trunc(options.interval ?? 4);
  const modeDef = MODES[modeId];
  const rank = Math.trunc(options.rank ?? modeDef.defaultRank);
  const seed = Math.trunc(options.seed ?? 42);

  if (steps < 4 || steps > 32) throw new RangeError(`steps out of range (4..32): ${steps}`);
  if (interval < 1 || interval > 10) throw new RangeError(`interval out of range (1..10): ${interval}`);
  if (rank < 0 || rank > 3) throw new RangeError(`rank out of range (0..3): ${rank}`);
  if (seed < 0) throw new RangeError(`seed must be >= 0: ${seed}`);

  const jsonCap = 4096;
  const rgbaCap = DEMO_RGBA_BYTES;
  return withSpan(e, jsonCap, (jp) =>
    withSpan(e, rgbaCap, (rp) => {
      const t0 = performance.now();
      const rc = Number(
        e.liteca_wasm_run_demo(modeId, attnId, steps, interval, rank, seed, jp, jsonCap, rp, rgbaCap),
      );
      const elapsedMs = performance.now() - t0;
      if (rc < 0 || rc > jsonCap) {
        throw new Error(explainCode(rc, "liteca_wasm_run_demo"));
      }
      const meta = JSON.parse(TD.decode(new Uint8Array(e.memory.buffer, jp, rc)));
      const rgba = new Uint8ClampedArray(new Uint8Array(e.memory.buffer, rp, rgbaCap).slice());
      return {
        ...meta,
        elapsed_ms: Number(elapsedMs.toFixed(2)),
        rgba,
      };
    }),
  );
}

/**
 * Run the Guided Rectified-Flow 5-Scene DiT + LiteCa demo in WebAssembly (192x192 + 4-frame strip).
 */
export function runSceneDemo(options = {}) {
  const { e } = requireRuntime();
  const sceneId = resolveSceneId(options.scene ?? "sunset");
  const modeId = resolveModeId(options.mode ?? "liteca_k1_ttc");
  const attnId = resolveAttnId(options.attn ?? "relu");
  const steps = Math.trunc(options.steps ?? 12);
  const interval = Math.trunc(options.interval ?? 4);
  const modeDef = MODES[modeId];
  const rank = Math.trunc(options.rank ?? modeDef.defaultRank);
  const seed = Math.trunc(options.seed ?? 42);

  if (steps < 6 || steps > 24) throw new RangeError(`steps out of range (6..24): ${steps}`);
  if (interval < 1 || interval > 10) throw new RangeError(`interval out of range (1..10): ${interval}`);
  if (rank < 0 || rank > 3) throw new RangeError(`rank out of range (0..3): ${rank}`);
  if (seed < 0) throw new RangeError(`seed must be >= 0: ${seed}`);

  const jsonCap = 4096;
  const rgbaCap = SCENE_RGBA_BYTES;
  const stripCap = STRIP_RGBA_BYTES;
  return withSpan(e, jsonCap, (jp) =>
    withSpan(e, rgbaCap, (rp) =>
      withSpan(e, stripCap, (sp) => {
        const t0 = performance.now();
        const rc = Number(
          e.liteca_wasm_run_scene(
            sceneId, modeId, attnId, steps, interval, rank, seed,
            jp, jsonCap, rp, rgbaCap, sp, stripCap,
          ),
        );
        const elapsedMs = performance.now() - t0;
        if (rc < 0 || rc > jsonCap) {
          throw new Error(explainCode(rc, "liteca_wasm_run_scene"));
        }
        const meta = JSON.parse(TD.decode(new Uint8Array(e.memory.buffer, jp, rc)));
        const rgba = new Uint8ClampedArray(new Uint8Array(e.memory.buffer, rp, rgbaCap).slice());
        const rawStrip = new Uint8Array(e.memory.buffer, sp, stripCap);
        const strip = [];
        for (let i = 0; i < STRIP_FRAMES; i++) {
          const start = i * STRIP_FRAME_BYTES;
          strip.push(new Uint8ClampedArray(rawStrip.subarray(start, start + STRIP_FRAME_BYTES).slice()));
        }
        return {
          ...meta,
          elapsed_ms: Number(elapsedMs.toFixed(2)),
          rgba,
          strip,
        };
      }),
    ),
  );
}

/**
 * Fast single-pass Guided Rectified-Flow 5-Scene DiT + LiteCa demo (skips redundant baseline re-run).
 */
export function runSceneCached(options = {}) {
  const { e } = requireRuntime();
  const sceneId = resolveSceneId(options.scene ?? "sunset");
  const modeId = resolveModeId(options.mode ?? "liteca_k1_ttc");
  const attnId = resolveAttnId(options.attn ?? "relu");
  const steps = Math.trunc(options.steps ?? 12);
  const interval = Math.trunc(options.interval ?? 4);
  const modeDef = MODES[modeId];
  const rank = Math.trunc(options.rank ?? modeDef.defaultRank);
  const seed = Math.trunc(options.seed ?? 42);

  if (steps < 6 || steps > 24) throw new RangeError(`steps out of range (6..24): ${steps}`);
  if (interval < 1 || interval > 10) throw new RangeError(`interval out of range (1..10): ${interval}`);
  if (rank < 0 || rank > 3) throw new RangeError(`rank out of range (0..3): ${rank}`);
  if (seed < 0) throw new RangeError(`seed must be >= 0: ${seed}`);

  const jsonCap = 4096;
  const rgbaCap = SCENE_RGBA_BYTES;
  const stripCap = STRIP_RGBA_BYTES;
  return withSpan(e, jsonCap, (jp) =>
    withSpan(e, rgbaCap, (rp) =>
      withSpan(e, stripCap, (sp) => {
        const t0 = performance.now();
        const rc = Number(
          e.liteca_wasm_run_scene_cached(
            sceneId, modeId, attnId, steps, interval, rank, seed,
            jp, jsonCap, rp, rgbaCap, sp, stripCap,
          ),
        );
        const elapsedMs = performance.now() - t0;
        if (rc < 0 || rc > jsonCap) {
          throw new Error(explainCode(rc, "liteca_wasm_run_scene_cached"));
        }
        const meta = JSON.parse(TD.decode(new Uint8Array(e.memory.buffer, jp, rc)));
        const rgba = new Uint8ClampedArray(new Uint8Array(e.memory.buffer, rp, rgbaCap).slice());
        const rawStrip = new Uint8Array(e.memory.buffer, sp, stripCap);
        const strip = [];
        for (let i = 0; i < STRIP_FRAMES; i++) {
          const start = i * STRIP_FRAME_BYTES;
          strip.push(new Uint8ClampedArray(rawStrip.subarray(start, start + STRIP_FRAME_BYTES).slice()));
        }
        return {
          ...meta,
          elapsed_ms: Number(elapsedMs.toFixed(2)),
          rgba,
          strip,
        };
      }),
    ),
  );
}

/**
 * Run the Q8_0 block-32 symmetric INT8 & Safetensors v1 codec demo in WebAssembly.
 */
export function runQ8Demo(options = {}) {
  const { e } = requireRuntime();
  const rows = Math.trunc(options.rows ?? 16);
  const cols = Math.trunc(options.cols ?? 64);
  const seed = Math.trunc(options.seed ?? 42);

  if (rows < 1 || rows > 64) throw new RangeError(`rows out of range (1..64): ${rows}`);
  if (cols < 1 || cols > 128) throw new RangeError(`cols out of range (1..128): ${cols}`);
  if (seed < 0) throw new RangeError(`seed must be >= 0: ${seed}`);

  const jsonCap = 4096;
  return withSpan(e, jsonCap, (jp) => {
    const t0 = performance.now();
    const rc = Number(e.liteca_wasm_q8_demo(rows, cols, seed, jp, jsonCap));
    const elapsedMs = performance.now() - t0;
    if (rc < 0 || rc > jsonCap) {
      throw new Error(explainCode(rc, "liteca_wasm_q8_demo"));
    }
    const meta = JSON.parse(TD.decode(new Uint8Array(e.memory.buffer, jp, rc)));
    return {
      ...meta,
      elapsed_ms: Number(elapsedMs.toFixed(2)),
    };
  });
}

export {
  WGSL_TILED_GEMM,
  WGSL_RELU_LIN_ATTN_KV,
  WGSL_RELU_LIN_ATTN_OUT,
  WGSL_ADALN_MODULATE,
  WGSL_RESIDUAL_ACCUM,
  WGSL_SHADERS,
  getShaderInfo,
  relL2F32,
  cpuGemm,
  cpuReluLinearAttention,
  cpuAdaLnModulate,
  cpuResidualAccum,
  createWebGPUBackend,
} from "./webgpu.mjs";

export { createLiteCaWorker } from "./worker.mjs";
