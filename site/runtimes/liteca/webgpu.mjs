/**
 * @tuannx/liteca-alien WebGPU WGSL compute backend with buffer pooling
 * and graceful CPU fallback when navigator.gpu is unavailable.
 *
 * Zero runtime dependencies. Pure ESM.
 */

export const WGSL_TILED_GEMM = /* wgsl */ `
struct GemmParams {
  M: u32,
  N: u32,
  K: u32,
  flags: u32, // bit 0: transposeB (B is [N, K]), bit 1: hasBias (add bias[col])
}

@group(0) @binding(0) var<uniform> params: GemmParams;
@group(0) @binding(1) var<storage, read> matA: array<f32>;
@group(0) @binding(2) var<storage, read> matB: array<f32>;
@group(0) @binding(3) var<storage, read> bias: array<f32>;
@group(0) @binding(4) var<storage, read_write> matC: array<f32>;

// 16x16 threads compute a 64x64 output tile (4x4 register block per thread).
// Shared memory: 2 * 64 * 16 * 4 B = 8 KiB (half of WebGPU 16 KiB minimum).
var<workgroup> tileA: array<f32, 1024>; // 64 rows x 16 k
var<workgroup> tileB: array<f32, 1024>; // 16 k x 64 cols

@compute @workgroup_size(16, 16, 1)
fn main(
  @builtin(workgroup_id) wg: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let M = params.M;
  let N = params.N;
  let K = params.K;
  let transposeB = (params.flags & 1u) != 0u;
  let hasBias = (params.flags & 2u) != 0u;

  let tx = lid.x;
  let ty = lid.y;
  let tid = ty * 16u + tx;

  let rowBase = wg.y * 64u;
  let colBase = wg.x * 64u;

  var c00: f32 = 0.0; var c01: f32 = 0.0; var c02: f32 = 0.0; var c03: f32 = 0.0;
  var c10: f32 = 0.0; var c11: f32 = 0.0; var c12: f32 = 0.0; var c13: f32 = 0.0;
  var c20: f32 = 0.0; var c21: f32 = 0.0; var c22: f32 = 0.0; var c23: f32 = 0.0;
  var c30: f32 = 0.0; var c31: f32 = 0.0; var c32: f32 = 0.0; var c33: f32 = 0.0;

  let numTiles = (K + 15u) / 16u;
  for (var t: u32 = 0u; t < numTiles; t = t + 1u) {
    let kt = t * 16u;

    // Cooperatively load tileA (64 x 16) and tileB (16 x 64): 4 elements/thread each.
    for (var i: u32 = 0u; i < 4u; i = i + 1u) {
      let idx = tid + i * 256u;

      let ar = idx >> 4u;   // 0..63
      let ak = idx & 15u;   // 0..15
      let gr = rowBase + ar;
      let gk = kt + ak;
      var av: f32 = 0.0;
      if (gr < M && gk < K) {
        av = matA[gr * K + gk];
      }
      tileA[idx] = av;

      let bk = idx >> 6u;   // 0..15
      let bc = idx & 63u;   // 0..63
      let gbk = kt + bk;
      let gc = colBase + bc;
      var bv: f32 = 0.0;
      if (gbk < K && gc < N) {
        if (transposeB) {
          bv = matB[gc * K + gbk];
        } else {
          bv = matB[gbk * N + gc];
        }
      }
      tileB[idx] = bv;
    }

    workgroupBarrier();

    let aRowBase = ty * 64u; // (ty * 4) * 16
    let bColBase = tx * 4u;
    for (var k: u32 = 0u; k < 16u; k = k + 1u) {
      let a0 = tileA[aRowBase + k];
      let a1 = tileA[aRowBase + 16u + k];
      let a2 = tileA[aRowBase + 32u + k];
      let a3 = tileA[aRowBase + 48u + k];

      let bo = k * 64u + bColBase;
      let b0 = tileB[bo];
      let b1 = tileB[bo + 1u];
      let b2 = tileB[bo + 2u];
      let b3 = tileB[bo + 3u];

      c00 = fma(a0, b0, c00); c01 = fma(a0, b1, c01); c02 = fma(a0, b2, c02); c03 = fma(a0, b3, c03);
      c10 = fma(a1, b0, c10); c11 = fma(a1, b1, c11); c12 = fma(a1, b2, c12); c13 = fma(a1, b3, c13);
      c20 = fma(a2, b0, c20); c21 = fma(a2, b1, c21); c22 = fma(a2, b2, c22); c23 = fma(a2, b3, c23);
      c30 = fma(a3, b0, c30); c31 = fma(a3, b1, c31); c32 = fma(a3, b2, c32); c33 = fma(a3, b3, c33);
    }

    workgroupBarrier();
  }

  let r0 = rowBase + ty * 4u;
  let c0 = colBase + tx * 4u;
  var bv0: f32 = 0.0; var bv1: f32 = 0.0; var bv2: f32 = 0.0; var bv3: f32 = 0.0;
  if (hasBias) {
    if (c0 < N) { bv0 = bias[c0]; }
    if (c0 + 1u < N) { bv1 = bias[c0 + 1u]; }
    if (c0 + 2u < N) { bv2 = bias[c0 + 2u]; }
    if (c0 + 3u < N) { bv3 = bias[c0 + 3u]; }
  }

  if (r0 < M) {
    let o = r0 * N + c0;
    if (c0 < N) { matC[o] = c00 + bv0; }
    if (c0 + 1u < N) { matC[o + 1u] = c01 + bv1; }
    if (c0 + 2u < N) { matC[o + 2u] = c02 + bv2; }
    if (c0 + 3u < N) { matC[o + 3u] = c03 + bv3; }
  }
  if (r0 + 1u < M) {
    let o = (r0 + 1u) * N + c0;
    if (c0 < N) { matC[o] = c10 + bv0; }
    if (c0 + 1u < N) { matC[o + 1u] = c11 + bv1; }
    if (c0 + 2u < N) { matC[o + 2u] = c12 + bv2; }
    if (c0 + 3u < N) { matC[o + 3u] = c13 + bv3; }
  }
  if (r0 + 2u < M) {
    let o = (r0 + 2u) * N + c0;
    if (c0 < N) { matC[o] = c20 + bv0; }
    if (c0 + 1u < N) { matC[o + 1u] = c21 + bv1; }
    if (c0 + 2u < N) { matC[o + 2u] = c22 + bv2; }
    if (c0 + 3u < N) { matC[o + 3u] = c23 + bv3; }
  }
  if (r0 + 3u < M) {
    let o = (r0 + 3u) * N + c0;
    if (c0 < N) { matC[o] = c30 + bv0; }
    if (c0 + 1u < N) { matC[o + 1u] = c31 + bv1; }
    if (c0 + 2u < N) { matC[o + 2u] = c32 + bv2; }
    if (c0 + 3u < N) { matC[o + 3u] = c33 + bv3; }
  }
}
`;

export const WGSL_RELU_LIN_ATTN_KV = /* wgsl */ `
struct AttnParams {
  N: u32,
  H: u32,
  D: u32,
  eps: f32,
}

@group(0) @binding(0) var<uniform> params: AttnParams;
@group(0) @binding(1) var<storage, read> matK: array<f32>;
@group(0) @binding(2) var<storage, read> matV: array<f32>;
@group(0) @binding(3) var<storage, read_write> matKV: array<f32>;
@group(0) @binding(4) var<storage, read_write> vecKsum: array<f32>;

// Shared memory tiles over sequence length N (16 tokens x 16 dims each).
var<workgroup> tileK: array<f32, 256>;
var<workgroup> tileV: array<f32, 256>;

@compute @workgroup_size(16, 16, 1)
fn main(
  @builtin(workgroup_id) wg: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let N = params.N;
  let H = params.H;
  let D = params.D;
  let eps = params.eps;

  let h = wg.z;
  let dvLocal = lid.x;
  let dkLocal = lid.y;
  let dk = wg.y * 16u + dkLocal;
  let dv = wg.x * 16u + dvLocal;
  let hd = H * D;

  var acc: f32 = 0.0;
  var ksum: f32 = 0.0;

  let numTiles = (N + 15u) / 16u;
  for (var t: u32 = 0u; t < numTiles; t = t + 1u) {
    let nBase = t * 16u;

    // Load phi(K[nBase + dvLocal, h, dk]) into tileK[dvLocal * 16 + dkLocal]
    let nk = nBase + dvLocal;
    var kv: f32 = 0.0;
    if (nk < N && dk < D) {
      let rawK = matK[(nk * hd) + h * D + dk];
      kv = max(rawK, 0.0) + eps;
    }
    tileK[dvLocal * 16u + dkLocal] = kv;

    // Load V[nBase + dkLocal, h, dv] into tileV[dkLocal * 16 + dvLocal]
    let nv = nBase + dkLocal;
    var vv: f32 = 0.0;
    if (nv < N && dv < D) {
      vv = matV[(nv * hd) + h * D + dv];
    }
    tileV[dkLocal * 16u + dvLocal] = vv;

    workgroupBarrier();

    for (var i: u32 = 0u; i < 16u; i = i + 1u) {
      let phiK = tileK[i * 16u + dkLocal];
      acc = fma(phiK, tileV[i * 16u + dvLocal], acc);
      if (wg.x == 0u && dvLocal == 0u) {
        ksum = ksum + phiK;
      }
    }

    workgroupBarrier();
  }

  if (h < H && dk < D && dv < D) {
    matKV[(h * D + dk) * D + dv] = acc;
  }
  if (h < H && wg.x == 0u && dvLocal == 0u && dk < D) {
    vecKsum[h * D + dk] = ksum;
  }
}
`;

export const WGSL_RELU_LIN_ATTN_OUT = /* wgsl */ `
struct AttnParams {
  N: u32,
  H: u32,
  D: u32,
  eps: f32,
}

@group(0) @binding(0) var<uniform> params: AttnParams;
@group(0) @binding(1) var<storage, read> matQ: array<f32>;
@group(0) @binding(2) var<storage, read> matKV: array<f32>;
@group(0) @binding(3) var<storage, read> vecKsum: array<f32>;
@group(0) @binding(4) var<storage, read_write> matOut: array<f32>;

var<workgroup> tileQ: array<f32, 256>;   // 16 tokens (ty) x 16 dk (tx)
var<workgroup> tileKV: array<f32, 256>;  // 16 dk (ty) x 16 dv (tx)
var<workgroup> tileKs: array<f32, 16>;   // 16 dk

@compute @workgroup_size(16, 16, 1)
fn main(
  @builtin(workgroup_id) wg: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let N = params.N;
  let H = params.H;
  let D = params.D;
  let eps = params.eps;

  let h = wg.z;
  let tx = lid.x; // dv offset within tile
  let ty = lid.y; // token offset within tile
  let n = wg.y * 16u + ty;
  let dv = wg.x * 16u + tx;
  let hd = H * D;

  var num: f32 = 0.0;
  var den: f32 = 0.0;

  let numTiles = (D + 15u) / 16u;
  for (var t: u32 = 0u; t < numTiles; t = t + 1u) {
    let dkBase = t * 16u;

    let gdkQ = dkBase + tx;
    var qv: f32 = 0.0;
    if (n < N && gdkQ < D) {
      let rawQ = matQ[(n * hd) + h * D + gdkQ];
      qv = max(rawQ, 0.0) + eps;
    }
    tileQ[ty * 16u + tx] = qv;

    let gdkKV = dkBase + ty;
    var kvv: f32 = 0.0;
    if (gdkKV < D && dv < D) {
      kvv = matKV[(h * D + gdkKV) * D + dv];
    }
    tileKV[ty * 16u + tx] = kvv;

    if (ty == 0u) {
      let gdkKs = dkBase + tx;
      var ksv: f32 = 0.0;
      if (gdkKs < D) {
        ksv = vecKsum[h * D + gdkKs];
      }
      tileKs[tx] = ksv;
    }

    workgroupBarrier();

    for (var k: u32 = 0u; k < 16u; k = k + 1u) {
      let pq = tileQ[ty * 16u + k];
      num = fma(pq, tileKV[k * 16u + tx], num);
      den = fma(pq, tileKs[k], den);
    }

    workgroupBarrier();
  }

  if (h < H && n < N && dv < D) {
    let invDen = 1.0 / max(den, 1e-6);
    matOut[(n * hd) + h * D + dv] = num * invDen;
  }
}
`;

export const WGSL_ADALN_MODULATE = /* wgsl */ `
struct AdaLnParams {
  total: u32,
  dim: u32,
  _pad0: u32,
  _pad1: u32,
}

@group(0) @binding(0) var<uniform> params: AdaLnParams;
@group(0) @binding(1) var<storage, read> src: array<f32>;
@group(0) @binding(2) var<storage, read> scale: array<f32>;
@group(0) @binding(3) var<storage, read> shift: array<f32>;
@group(0) @binding(4) var<storage, read_write> dst: array<f32>;

@compute @workgroup_size(256, 1, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i >= params.total) {
    return;
  }
  let c = i % params.dim;
  dst[i] = fma(src[i], 1.0 + scale[c], shift[c]);
}
`;

export const WGSL_RESIDUAL_ACCUM = /* wgsl */ `
struct BankParams {
  total: u32,
  rank: u32,
  _pad0: u32,
  _pad1: u32,
}

@group(0) @binding(0) var<uniform> params: BankParams;
@group(0) @binding(1) var<storage, read> base: array<f32>;
@group(0) @binding(2) var<storage, read> bank: array<f32>;
@group(0) @binding(3) var<storage, read> alpha: array<f32>;
@group(0) @binding(4) var<storage, read_write> dst: array<f32>;

@compute @workgroup_size(256, 1, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  let total = params.total;
  if (i >= total) {
    return;
  }
  var acc = base[i];
  for (var k: u32 = 0u; k < params.rank; k = k + 1u) {
    acc = fma(alpha[k], bank[k * total + i], acc);
  }
  dst[i] = acc;
}
`;

export const WGSL_SHADERS = Object.freeze({
  tiled_gemm: WGSL_TILED_GEMM,
  relu_lin_attn_kv: WGSL_RELU_LIN_ATTN_KV,
  relu_lin_attn_out: WGSL_RELU_LIN_ATTN_OUT,
  adaln_modulate: WGSL_ADALN_MODULATE,
  residual_accum: WGSL_RESIDUAL_ACCUM,
});

export function getShaderInfo() {
  const te = new TextEncoder();
  const sizes = {};
  let totalBytes = 0;
  for (const [name, src] of Object.entries(WGSL_SHADERS)) {
    const n = te.encode(src).byteLength;
    sizes[name] = n;
    totalBytes += n;
  }
  return { count: Object.keys(sizes).length, totalBytes, sizes };
}

function nextPow2Min256(bytes) {
  let cap = 256;
  while (cap < bytes) cap *= 2;
  return cap;
}

class BufferPool {
  constructor(device) {
    this.device = device;
    this.free = new Map();
    this.hits = 0;
    this.misses = 0;
    this.pooledBytes = 0;
    this.pooledBuffers = 0;
  }

  acquire(minBytes, usage) {
    const size = nextPow2Min256(Math.max(4, minBytes));
    const key = `${usage}:${size}`;
    const list = this.free.get(key);
    if (list && list.length > 0) {
      this.hits += 1;
      this.pooledBytes -= size;
      this.pooledBuffers -= 1;
      return { buffer: list.pop(), size, usage };
    }
    this.misses += 1;
    const buffer = this.device.createBuffer({ size, usage });
    return { buffer, size, usage };
  }

  release(entry) {
    if (!entry || !entry.buffer) return;
    const key = `${entry.usage}:${entry.size}`;
    let list = this.free.get(key);
    if (!list) {
      list = [];
      this.free.set(key, list);
    }
    // Bound retained pool per bucket to avoid unbounded memory growth.
    if (list.length >= 8) {
      entry.buffer.destroy();
      return;
    }
    list.push(entry.buffer);
    this.pooledBytes += entry.size;
    this.pooledBuffers += 1;
  }

  stats() {
    return {
      hits: this.hits,
      misses: this.misses,
      pooledBuffers: this.pooledBuffers,
      pooledBytes: this.pooledBytes,
    };
  }

  destroy() {
    for (const list of this.free.values()) {
      for (const buf of list) buf.destroy();
    }
    this.free.clear();
    this.pooledBytes = 0;
    this.pooledBuffers = 0;
  }
}

export function relL2F32(a, b) {
  if (a.length !== b.length) throw new RangeError(`Length mismatch: ${a.length} vs ${b.length}`);
  let sd = 0;
  let sb = 0;
  for (let i = 0; i < a.length; i += 1) {
    const d = a[i] - b[i];
    sd += d * d;
    sb += b[i] * b[i];
  }
  return sb <= 1e-24 ? Math.sqrt(sd) : Math.sqrt(sd / sb);
}

/**
 * Pure JS/f32 reference GEMM: C[M, N] = A[M, K] @ op(B) (+ bias[N]).
 */
export function cpuGemm(A, B, M, N, K, { transposeB = false, bias = null } = {}) {
  const C = new Float32Array(M * N);
  if (transposeB) {
    for (let m = 0; m < M; m += 1) {
      const aOff = m * K;
      const cOff = m * N;
      for (let n = 0; n < N; n += 1) {
        const bOff = n * K;
        let acc = bias ? bias[n] : 0;
        for (let k = 0; k < K; k += 1) {
          acc += A[aOff + k] * B[bOff + k];
        }
        C[cOff + n] = acc;
      }
    }
  } else {
    for (let m = 0; m < M; m += 1) {
      const aOff = m * K;
      const cOff = m * N;
      if (bias) {
        for (let n = 0; n < N; n += 1) C[cOff + n] = bias[n];
      }
      for (let k = 0; k < K; k += 1) {
        const av = A[aOff + k];
        const bOff = k * N;
        for (let n = 0; n < N; n += 1) {
          C[cOff + n] += av * B[bOff + n];
        }
      }
    }
  }
  return C;
}

/**
 * Pure JS/f32 reference multi-head ReLU Linear Attention: phi(x) = max(x, 0) + eps.
 * Layout: Q, K, V, Out are [N, H, D].
 */
export function cpuReluLinearAttention(Q, K, V, N, H, D, eps = 1e-6) {
  const hd = H * D;
  const out = new Float32Array(N * hd);
  const kv = new Float32Array(D * D);
  const ksum = new Float32Array(D);
  const phiQ = new Float32Array(D);
  for (let h = 0; h < H; h += 1) {
    kv.fill(0);
    ksum.fill(0);
    const hOff = h * D;
    for (let n = 0; n < N; n += 1) {
      const row = n * hd + hOff;
      for (let dk = 0; dk < D; dk += 1) {
        const pk = Math.max(K[row + dk], 0) + eps;
        ksum[dk] += pk;
        const kvOff = dk * D;
        for (let dv = 0; dv < D; dv += 1) {
          kv[kvOff + dv] += pk * V[row + dv];
        }
      }
    }
    for (let n = 0; n < N; n += 1) {
      const row = n * hd + hOff;
      let den = 0;
      for (let dk = 0; dk < D; dk += 1) {
        const pq = Math.max(Q[row + dk], 0) + eps;
        phiQ[dk] = pq;
        den += pq * ksum[dk];
      }
      const invDen = 1 / Math.max(den, 1e-6);
      for (let dv = 0; dv < D; dv += 1) {
        let num = 0;
        for (let dk = 0; dk < D; dk += 1) {
          num += phiQ[dk] * kv[dk * D + dv];
        }
        out[row + dv] = num * invDen;
      }
    }
  }
  return out;
}

export function cpuAdaLnModulate(src, scale, shift, total, dim) {
  const dst = new Float32Array(total);
  for (let i = 0; i < total; i += 1) {
    const c = i % dim;
    dst[i] = src[i] * (1 + scale[c]) + shift[c];
  }
  return dst;
}

export function cpuResidualAccum(base, bank, alpha, total, rank) {
  const dst = new Float32Array(total);
  for (let i = 0; i < total; i += 1) {
    let acc = base[i];
    for (let k = 0; k < rank; k += 1) {
      acc += alpha[k] * bank[k * total + i];
    }
    dst[i] = acc;
  }
  return dst;
}

function createFallbackBackend(reason) {
  return {
    isWebGPU: false,
    backend: "cpu-fallback",
    reason,
    adapterInfo: null,
    getShaderInfo,
    getPoolStats: () => ({ hits: 0, misses: 0, pooledBuffers: 0, pooledBytes: 0 }),
    async gemm(A, B, M, N, K, opts = {}) {
      const t0 = performance.now();
      const data = cpuGemm(A, B, M, N, K, opts);
      const elapsedMs = performance.now() - t0;
      return { data, gpuMs: 0, wallMs: elapsedMs, backend: "cpu-fallback" };
    },
    async reluLinearAttention(Q, K, V, N, H, D, opts = {}) {
      const t0 = performance.now();
      const data = cpuReluLinearAttention(Q, K, V, N, H, D, opts.eps ?? 1e-6);
      const elapsedMs = performance.now() - t0;
      return { data, gpuMs: 0, wallMs: elapsedMs, backend: "cpu-fallback" };
    },
    async adaLnModulate(src, scale, shift, dim) {
      const t0 = performance.now();
      const data = cpuAdaLnModulate(src, scale, shift, src.length, dim);
      return { data, gpuMs: 0, wallMs: performance.now() - t0, backend: "cpu-fallback" };
    },
    async residualAccum(base, bank, alpha, rank) {
      const t0 = performance.now();
      const data = cpuResidualAccum(base, bank, alpha, base.length, rank);
      return { data, gpuMs: 0, wallMs: performance.now() - t0, backend: "cpu-fallback" };
    },
    destroy() {},
  };
}

/**
 * Initialize a WebGPU WGSL compute backend if supported, otherwise fall back
 * cleanly to the CPU f32 implementation.
 */
export async function createWebGPUBackend(options = {}) {
  if (options.forceFallback) {
    return createFallbackBackend("forceFallback enabled");
  }
  const gpu = globalThis.navigator?.gpu;
  if (!gpu) {
    return createFallbackBackend("navigator.gpu unavailable");
  }

  let adapter = null;
  try {
    adapter = await gpu.requestAdapter({
      powerPreference: options.powerPreference ?? "high-performance",
    });
  } catch (err) {
    return createFallbackBackend(`requestAdapter failed: ${err?.message ?? err}`);
  }
  if (!adapter) {
    return createFallbackBackend("requestAdapter returned null");
  }

  let device = null;
  try {
    const requiredLimits = {};
    if (adapter.limits?.maxStorageBufferBindingSize) {
      requiredLimits.maxStorageBufferBindingSize = Math.min(
        adapter.limits.maxStorageBufferBindingSize,
        256 * 1024 * 1024,
      );
    }
    device = await adapter.requestDevice({ requiredLimits });
  } catch (err) {
    return createFallbackBackend(`requestDevice failed: ${err?.message ?? err}`);
  }

  const info = adapter.info ?? (adapter.requestAdapterInfo ? await adapter.requestAdapterInfo() : {});
  const adapterInfo = {
    vendor: info?.vendor ?? "",
    architecture: info?.architecture ?? "",
    device: info?.device ?? "",
    description: info?.description ?? "",
  };

  const pool = new BufferPool(device);
  const BU = globalThis.GPUBufferUsage;
  const U_STORAGE_RO = BU.STORAGE | BU.COPY_DST;
  const U_STORAGE_RW = BU.STORAGE | BU.COPY_SRC | BU.COPY_DST;
  const U_UNIFORM = BU.UNIFORM | BU.COPY_DST;
  const U_READBACK = BU.MAP_READ | BU.COPY_DST;

  const compilePipeline = (code, label) =>
    device.createComputePipeline({
      label,
      layout: "auto",
      compute: {
        module: device.createShaderModule({ label, code }),
        entryPoint: "main",
      },
    });

  const pipelines = {
    gemm: compilePipeline(WGSL_TILED_GEMM, "liteca_tiled_gemm"),
    attnKv: compilePipeline(WGSL_RELU_LIN_ATTN_KV, "liteca_relu_lin_attn_kv"),
    attnOut: compilePipeline(WGSL_RELU_LIN_ATTN_OUT, "liteca_relu_lin_attn_out"),
    adaln: compilePipeline(WGSL_ADALN_MODULATE, "liteca_adaln_modulate"),
    residual: compilePipeline(WGSL_RESIDUAL_ACCUM, "liteca_residual_accum"),
  };

  function upload(data, usage) {
    const src = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const entry = pool.acquire(src.byteLength, usage);
    // writeBuffer requires byteLength multiple of 4 for TypedArrays
    if ((src.byteLength & 3) === 0) {
      device.queue.writeBuffer(entry.buffer, 0, src);
    } else {
      const padded = new Uint8Array((src.byteLength + 3) & ~3);
      padded.set(src);
      device.queue.writeBuffer(entry.buffer, 0, padded);
    }
    return entry;
  }

  async function readback(srcEntry, byteLength) {
    const rbEntry = pool.acquire(byteLength, U_READBACK);
    const enc = device.createCommandEncoder();
    enc.copyBufferToBuffer(srcEntry.buffer, 0, rbEntry.buffer, 0, byteLength);
    device.queue.submit([enc.finish()]);
    await rbEntry.buffer.mapAsync(globalThis.GPUMapMode.READ, 0, byteLength);
    const copy = new Float32Array(rbEntry.buffer.getMappedRange(0, byteLength).slice(0));
    rbEntry.buffer.unmap();
    pool.release(rbEntry);
    return copy;
  }

  return {
    isWebGPU: true,
    backend: "webgpu",
    reason: null,
    adapterInfo,
    getShaderInfo,
    getPoolStats: () => pool.stats(),

    async gemm(A, B, M, N, K, opts = {}) {
      const repeats = Math.max(1, Math.trunc(opts.repeats ?? 1));
      const skipReadback = Boolean(opts.skipReadback);
      const flags = (opts.transposeB ? 1 : 0) | (opts.bias ? 2 : 0);
      const tWall0 = performance.now();

      const paramsData = new Uint32Array([M, N, K, flags]);
      const uBuf = upload(paramsData, U_UNIFORM);
      const aBuf = upload(A, U_STORAGE_RO);
      const bBuf = upload(B, U_STORAGE_RO);
      const biasBuf = upload(opts.bias ?? new Float32Array(4), U_STORAGE_RO);
      const outBytes = M * N * 4;
      const cBuf = pool.acquire(outBytes, U_STORAGE_RW);

      const bindGroup = device.createBindGroup({
        layout: pipelines.gemm.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uBuf.buffer } },
          { binding: 1, resource: { buffer: aBuf.buffer } },
          { binding: 2, resource: { buffer: bBuf.buffer } },
          { binding: 3, resource: { buffer: biasBuf.buffer } },
          { binding: 4, resource: { buffer: cBuf.buffer } },
        ],
      });

      const gx = Math.ceil(N / 64);
      const gy = Math.ceil(M / 64);

      const tGpu0 = performance.now();
      const enc = device.createCommandEncoder();
      for (let i = 0; i < repeats; i += 1) {
        const pass = enc.beginComputePass();
        pass.setPipeline(pipelines.gemm);
        pass.setBindGroup(0, bindGroup);
        pass.dispatchWorkgroups(gx, gy, 1);
        pass.end();
      }
      device.queue.submit([enc.finish()]);
      await device.queue.onSubmittedWorkDone();
      const gpuMs = (performance.now() - tGpu0) / repeats;

      const data = skipReadback ? null : await readback(cBuf, outBytes);
      const wallMs = performance.now() - tWall0;

      pool.release(uBuf);
      pool.release(aBuf);
      pool.release(bBuf);
      pool.release(biasBuf);
      pool.release(cBuf);

      return { data, gpuMs, wallMs, backend: "webgpu" };
    },

    async reluLinearAttention(Q, K, V, N, H, D, opts = {}) {
      const repeats = Math.max(1, Math.trunc(opts.repeats ?? 1));
      const skipReadback = Boolean(opts.skipReadback);
      const eps = opts.eps ?? 1e-6;
      const tWall0 = performance.now();

      const paramsBuf = new ArrayBuffer(16);
      const dv = new DataView(paramsBuf);
      dv.setUint32(0, N, true);
      dv.setUint32(4, H, true);
      dv.setUint32(8, D, true);
      dv.setFloat32(12, eps, true);

      const uBuf = upload(paramsBuf, U_UNIFORM);
      const qBuf = upload(Q, U_STORAGE_RO);
      const kBuf = upload(K, U_STORAGE_RO);
      const vBuf = upload(V, U_STORAGE_RO);
      const kvBuf = pool.acquire(H * D * D * 4, U_STORAGE_RW);
      const ksBuf = pool.acquire(H * D * 4, U_STORAGE_RW);
      const outBytes = N * H * D * 4;
      const outBuf = pool.acquire(outBytes, U_STORAGE_RW);

      const bgKv = device.createBindGroup({
        layout: pipelines.attnKv.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uBuf.buffer } },
          { binding: 1, resource: { buffer: kBuf.buffer } },
          { binding: 2, resource: { buffer: vBuf.buffer } },
          { binding: 3, resource: { buffer: kvBuf.buffer } },
          { binding: 4, resource: { buffer: ksBuf.buffer } },
        ],
      });
      const bgOut = device.createBindGroup({
        layout: pipelines.attnOut.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uBuf.buffer } },
          { binding: 1, resource: { buffer: qBuf.buffer } },
          { binding: 2, resource: { buffer: kvBuf.buffer } },
          { binding: 3, resource: { buffer: ksBuf.buffer } },
          { binding: 4, resource: { buffer: outBuf.buffer } },
        ],
      });

      const dTiles = Math.ceil(D / 16);
      const nTiles = Math.ceil(N / 16);

      const tGpu0 = performance.now();
      const enc = device.createCommandEncoder();
      for (let i = 0; i < repeats; i += 1) {
        const p1 = enc.beginComputePass();
        p1.setPipeline(pipelines.attnKv);
        p1.setBindGroup(0, bgKv);
        p1.dispatchWorkgroups(dTiles, dTiles, H);
        p1.end();

        const p2 = enc.beginComputePass();
        p2.setPipeline(pipelines.attnOut);
        p2.setBindGroup(0, bgOut);
        p2.dispatchWorkgroups(dTiles, nTiles, H);
        p2.end();
      }
      device.queue.submit([enc.finish()]);
      await device.queue.onSubmittedWorkDone();
      const gpuMs = (performance.now() - tGpu0) / repeats;

      const data = skipReadback ? null : await readback(outBuf, outBytes);
      const wallMs = performance.now() - tWall0;

      pool.release(uBuf);
      pool.release(qBuf);
      pool.release(kBuf);
      pool.release(vBuf);
      pool.release(kvBuf);
      pool.release(ksBuf);
      pool.release(outBuf);

      return { data, gpuMs, wallMs, backend: "webgpu" };
    },

    async adaLnModulate(src, scale, shift, dim, opts = {}) {
      const total = src.length;
      const tWall0 = performance.now();
      const uBuf = upload(new Uint32Array([total, dim, 0, 0]), U_UNIFORM);
      const sBuf = upload(src, U_STORAGE_RO);
      const scBuf = upload(scale, U_STORAGE_RO);
      const shBuf = upload(shift, U_STORAGE_RO);
      const outBytes = total * 4;
      const oBuf = pool.acquire(outBytes, U_STORAGE_RW);

      const bg = device.createBindGroup({
        layout: pipelines.adaln.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uBuf.buffer } },
          { binding: 1, resource: { buffer: sBuf.buffer } },
          { binding: 2, resource: { buffer: scBuf.buffer } },
          { binding: 3, resource: { buffer: shBuf.buffer } },
          { binding: 4, resource: { buffer: oBuf.buffer } },
        ],
      });

      const tGpu0 = performance.now();
      const enc = device.createCommandEncoder();
      const pass = enc.beginComputePass();
      pass.setPipeline(pipelines.adaln);
      pass.setBindGroup(0, bg);
      pass.dispatchWorkgroups(Math.ceil(total / 256), 1, 1);
      pass.end();
      device.queue.submit([enc.finish()]);
      await device.queue.onSubmittedWorkDone();
      const gpuMs = performance.now() - tGpu0;

      const data = opts.skipReadback ? null : await readback(oBuf, outBytes);
      const wallMs = performance.now() - tWall0;

      pool.release(uBuf);
      pool.release(sBuf);
      pool.release(scBuf);
      pool.release(shBuf);
      pool.release(oBuf);

      return { data, gpuMs, wallMs, backend: "webgpu" };
    },

    async residualAccum(base, bank, alpha, rank, opts = {}) {
      const total = base.length;
      const tWall0 = performance.now();
      const uBuf = upload(new Uint32Array([total, rank, 0, 0]), U_UNIFORM);
      const bBuf = upload(base, U_STORAGE_RO);
      const bkBuf = upload(bank, U_STORAGE_RO);
      const aBuf = upload(alpha, U_STORAGE_RO);
      const outBytes = total * 4;
      const oBuf = pool.acquire(outBytes, U_STORAGE_RW);

      const bg = device.createBindGroup({
        layout: pipelines.residual.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uBuf.buffer } },
          { binding: 1, resource: { buffer: bBuf.buffer } },
          { binding: 2, resource: { buffer: bkBuf.buffer } },
          { binding: 3, resource: { buffer: aBuf.buffer } },
          { binding: 4, resource: { buffer: oBuf.buffer } },
        ],
      });

      const tGpu0 = performance.now();
      const enc = device.createCommandEncoder();
      const pass = enc.beginComputePass();
      pass.setPipeline(pipelines.residual);
      pass.setBindGroup(0, bg);
      pass.dispatchWorkgroups(Math.ceil(total / 256), 1, 1);
      pass.end();
      device.queue.submit([enc.finish()]);
      await device.queue.onSubmittedWorkDone();
      const gpuMs = performance.now() - tGpu0;

      const data = opts.skipReadback ? null : await readback(oBuf, outBytes);
      const wallMs = performance.now() - tWall0;

      pool.release(uBuf);
      pool.release(bBuf);
      pool.release(bkBuf);
      pool.release(aBuf);
      pool.release(oBuf);

      return { data, gpuMs, wallMs, backend: "webgpu" };
    },

    destroy() {
      pool.destroy();
      device.destroy();
    },
  };
}
