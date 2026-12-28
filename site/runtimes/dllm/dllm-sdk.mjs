/**
 * @tuannx/dllm-alien -- Zero-dependency browser & Node.js SDK for the
 * zero-import Block-Diffusion LLM WebAssembly runtime (ABI v1), 6 WebGPU WGSL
 * compute shaders, Q8_0 / Q4_0 codecs, and Web Worker wrapper.
 */

export const ABI_VERSION = 1;

const REQUIRED_EXPORTS = Object.freeze([
  "memory",
  "alien_lib_init",
  "alien_wasm_alloc",
  "alien_wasm_free",
  "dllm_wasm_abi_version",
  "dllm_wasm_run_block_demo",
  "dllm_wasm_q8_q4_demo",
  "dllm_wasm_verify_invariants",
]);

const TD = new TextDecoder("utf-8", { ignoreBOM: true });
let _inst = null;
let _liveAllocs = 0;

function instantiateModule(src) {
  const mod = src instanceof WebAssembly.Module ? src : new WebAssembly.Module(src);
  const imports = WebAssembly.Module.imports(mod);
  if (imports.length !== 0) {
    throw new Error(`dllm-alien.wasm must have 0 host imports (got ${imports.length})`);
  }
  const e = new WebAssembly.Instance(mod, {}).exports;
  for (const name of REQUIRED_EXPORTS) {
    if (!(name in e)) throw new Error(`dllm-alien.wasm missing required export: ${name}`);
  }
  const rc = e.alien_lib_init();
  if (rc !== 0 && rc !== 0n) {
    throw new Error(`alien_lib_init failed (rc=${rc})`);
  }
  const abi = Number(e.dllm_wasm_abi_version());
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
      path.join(here, "..", "wasm", "dllm-alien.wasm"),
      path.join(here, "dllm-alien.wasm"),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return new Uint8Array(fs.readFileSync(candidate));
      }
    }
  }
  const res = await fetch(new URL("./dllm-alien.wasm", import.meta.url));
  if (!res.ok) throw new Error(`Failed to fetch dllm-alien.wasm (HTTP ${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * Initialize the zero-import dllm-alien WebAssembly runtime.
 * @param {string|URL|ArrayBuffer|Uint8Array|WebAssembly.Module} [source]
 */
export async function initDllm(source) {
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
  if (!_inst) throw new Error("dLLM WASM runtime is not initialized; call await initDllm() first");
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
  if (code === -3) return `${label}: runtime failure`;
  if (code === -4) return `${label}: output buffer too small`;
  return `${label}: unexpected error code ${code}`;
}

/**
 * Run the mini Qwen2.5-style Block-Diffusion Transformer demo in WebAssembly.
 */
export function runBlockDemo(options = {}) {
  const { e } = requireRuntime();
  const blockSize = Math.trunc(options.blockSize ?? 16);
  const numBlocks = Math.trunc(options.numBlocks ?? 2);
  const thresholdPct = Math.trunc(options.thresholdPct ?? 65);
  const subBlock = Math.trunc(options.subBlock ?? 8);
  const seed = Math.trunc(options.seed ?? 42);

  if (blockSize < 4 || blockSize > 32) throw new RangeError(`blockSize out of range (4..32): ${blockSize}`);
  if (numBlocks < 1 || numBlocks > 4) throw new RangeError(`numBlocks out of range (1..4): ${numBlocks}`);
  if (thresholdPct < 10 || thresholdPct > 99) throw new RangeError(`thresholdPct out of range (10..99): ${thresholdPct}`);
  if (subBlock < 2 || subBlock > 16) throw new RangeError(`subBlock out of range (2..16): ${subBlock}`);
  if (seed < 0) throw new RangeError(`seed must be >= 0: ${seed}`);

  const jsonCap = 65536;
  return withSpan(e, jsonCap, (jp) => {
    const t0 = performance.now();
    const rc = Number(
      e.dllm_wasm_run_block_demo(blockSize, numBlocks, thresholdPct, subBlock, seed, jp, jsonCap),
    );
    const elapsedMs = performance.now() - t0;
    if (rc < 0 || rc > jsonCap) {
      throw new Error(explainCode(rc, "dllm_wasm_run_block_demo"));
    }
    const meta = JSON.parse(TD.decode(new Uint8Array(e.memory.buffer, jp, rc)));
    return {
      ...meta,
      elapsed_ms: Number(elapsedMs.toFixed(2)),
    };
  });
}

/**
 * Run the F32 vs Q8_0 (3.56x) vs Q4_0 (7.11x) block-32 quantization roundtrip & matvec demo.
 */
export function runQ8Q4Demo(options = {}) {
  const { e } = requireRuntime();
  const rows = Math.trunc(options.rows ?? 32);
  const cols = Math.trunc(options.cols ?? 64);
  const seed = Math.trunc(options.seed ?? 42);

  if (rows < 1 || rows > 64) throw new RangeError(`rows out of range (1..64): ${rows}`);
  if (cols < 1 || cols > 128) throw new RangeError(`cols out of range (1..128): ${cols}`);
  if (seed < 0) throw new RangeError(`seed must be >= 0: ${seed}`);

  const jsonCap = 4096;
  return withSpan(e, jsonCap, (jp) => {
    const t0 = performance.now();
    const rc = Number(e.dllm_wasm_q8_q4_demo(rows, cols, seed, jp, jsonCap));
    const elapsedMs = performance.now() - t0;
    if (rc < 0 || rc > jsonCap) {
      throw new Error(explainCode(rc, "dllm_wasm_q8_q4_demo"));
    }
    const meta = JSON.parse(TD.decode(new Uint8Array(e.memory.buffer, jp, rc)));
    return {
      ...meta,
      elapsed_ms: Number(elapsedMs.toFixed(2)),
    };
  });
}

/**
 * Execute all 16 core integer/bounded dLLM invariants directly inside WebAssembly.
 */
export function verifyInvariants() {
  const { e } = requireRuntime();
  const jsonCap = 4096;
  return withSpan(e, jsonCap, (jp) => {
    const t0 = performance.now();
    const rc = Number(e.dllm_wasm_verify_invariants(jp, jsonCap));
    const elapsedMs = performance.now() - t0;
    if (rc < 0 || rc > jsonCap) {
      throw new Error(explainCode(rc, "dllm_wasm_verify_invariants"));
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
  WGSL_RMSNORM,
  WGSL_ROPE,
  WGSL_BLOCK_GQA_ATTN,
  WGSL_SWIGLU,
  WGSL_CONFIDENCE_UNMASK,
  WGSL_SHADERS,
  BufferPool,
  getShaderInfo,
  relL2F32,
  cpuGemm,
  cpuRmsNorm,
  cpuRope,
  cpuBlockGqaAttn,
  cpuSwiglu,
  cpuConfidenceUnmask,
  createWebGPUBackend,
  runWebGpuBenchmark,
} from "./webgpu.mjs";

export { createDllmWorker } from "./worker.mjs";
