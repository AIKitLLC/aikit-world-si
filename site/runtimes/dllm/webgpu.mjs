/**
 * @tuannx/dllm-alien WebGPU WGSL compute backend (7 shaders, incl. Q4_0 GEMV)
 * with BufferPool and graceful CPU Float32Array fallback when navigator.gpu is
 * unavailable.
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
// Shared memory: 2 * 64 * 16 * 4 B = 8 KiB.
var<workgroup> tileA: array<f32, 1024>;
var<workgroup> tileB: array<f32, 1024>;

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
    for (var i: u32 = 0u; i < 4u; i = i + 1u) {
      let idx = tid + i * 256u;

      let ar = idx >> 4u;
      let ak = idx & 15u;
      let gr = rowBase + ar;
      let gk = kt + ak;
      var av: f32 = 0.0;
      if (gr < M && gk < K) {
        av = matA[gr * K + gk];
      }
      tileA[idx] = av;

      let bk = idx >> 6u;
      let bc = idx & 63u;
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

    let aRowBase = ty * 64u;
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

export const WGSL_RMSNORM = /* wgsl */ `
struct RmsParams {
  rows: u32,
  dim: u32,
  eps: f32,
  _pad: u32,
}

@group(0) @binding(0) var<uniform> params: RmsParams;
@group(0) @binding(1) var<storage, read> xIn: array<f32>;
@group(0) @binding(2) var<storage, read> gamma: array<f32>;
@group(0) @binding(3) var<storage, read_write> yOut: array<f32>;

var<workgroup> wgSum: array<f32, 256>;

@compute @workgroup_size(256, 1, 1)
fn main(
  @builtin(workgroup_id) wg: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let row = wg.x;
  let dim = params.dim;
  if (row >= params.rows) {
    return;
  }
  let tid = lid.x;
  let base = row * dim;

  var localSq: f32 = 0.0;
  for (var c: u32 = tid; c < dim; c = c + 256u) {
    let v = xIn[base + c];
    localSq = fma(v, v, localSq);
  }
  wgSum[tid] = localSq;
  workgroupBarrier();

  for (var stride: u32 = 128u; stride > 0u; stride = stride >> 1u) {
    if (tid < stride) {
      wgSum[tid] = wgSum[tid] + wgSum[tid + stride];
    }
    workgroupBarrier();
  }

  let invRms = inverseSqrt(wgSum[0] / f32(dim) + params.eps);
  for (var c: u32 = tid; c < dim; c = c + 256u) {
    yOut[base + c] = xIn[base + c] * invRms * gamma[c];
  }
}
`;

export const WGSL_ROPE = /* wgsl */ `
struct RopeParams {
  N: u32,
  H: u32,
  D: u32,
  posOffset: u32,
  base: f32,
  _p0: u32,
  _p1: u32,
  _p2: u32,
}

@group(0) @binding(0) var<uniform> params: RopeParams;
@group(0) @binding(1) var<storage, read> xIn: array<f32>;
@group(0) @binding(2) var<storage, read_write> yOut: array<f32>;

@compute @workgroup_size(256, 1, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let N = params.N;
  let H = params.H;
  let D = params.D;
  let halfD = D >> 1u;
  let totalHeads = N * H;
  let stridePairs = halfD + (D & 1u);
  let totalWork = totalHeads * stridePairs;
  let idx = gid.x;
  if (idx >= totalWork) {
    return;
  }

  let slot = idx % stridePairs;
  let nh = idx / stridePairs;
  let n = nh / H;
  let baseOff = nh * D;

  if (slot >= halfD) {
    // Preserve trailing odd dimension untouched on non-aligned D.
    yOut[baseOff + D - 1u] = xIn[baseOff + D - 1u];
    return;
  }

  let pos = f32(params.posOffset + n);
  let expVal = -2.0 * f32(slot) / f32(D);
  let angle = pos * pow(params.base, expVal);
  let cs = cos(angle);
  let sn = sin(angle);

  let i0 = baseOff + slot;
  let i1 = baseOff + slot + halfD;
  let x0 = xIn[i0];
  let x1 = xIn[i1];
  yOut[i0] = fma(x0, cs, -x1 * sn);
  yOut[i1] = fma(x0, sn, x1 * cs);
}
`;

export const WGSL_BLOCK_GQA_ATTN = /* wgsl */ `
struct GqaParams {
  N: u32,
  Hq: u32,
  Hkv: u32,
  D: u32,
  blockSize: u32,
  scale: f32,
  _p0: u32,
  _p1: u32,
}

@group(0) @binding(0) var<uniform> params: GqaParams;
@group(0) @binding(1) var<storage, read> matQ: array<f32>;
@group(0) @binding(2) var<storage, read> matK: array<f32>;
@group(0) @binding(3) var<storage, read> matV: array<f32>;
@group(0) @binding(4) var<storage, read_write> matOut: array<f32>;

// 64 threads cooperate per (query_pos, q_head) with online softmax (supports D <= 256).
var<workgroup> wgRed: array<f32, 64>;

@compute @workgroup_size(64, 1, 1)
fn main(
  @builtin(workgroup_id) wg: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let N = params.N;
  let Hq = params.Hq;
  let Hkv = params.Hkv;
  let D = params.D;
  let blk = params.blockSize;
  let scale = params.scale;

  let qi = wg.x;
  let qh = wg.y;
  if (qi >= N || qh >= Hq) {
    return;
  }
  let tid = lid.x;
  let groupSize = Hq / Hkv;
  let kvh = qh / groupSize;

  // Block-causal visibility: intra-block bidirectional, future blocks masked out.
  let qBlk = qi / blk;
  let maxK = min(N, (qBlk + 1u) * blk);

  let qBase = (qi * Hq + qh) * D;
  let kvd = Hkv * D;
  let kvhOff = kvh * D;

  let d0 = tid;
  let d1 = tid + 64u;
  let d2 = tid + 128u;
  let d3 = tid + 192u;

  var q0: f32 = 0.0; var q1: f32 = 0.0; var q2: f32 = 0.0; var q3: f32 = 0.0;
  if (d0 < D) { q0 = matQ[qBase + d0]; }
  if (d1 < D) { q1 = matQ[qBase + d1]; }
  if (d2 < D) { q2 = matQ[qBase + d2]; }
  if (d3 < D) { q3 = matQ[qBase + d3]; }

  var o0: f32 = 0.0; var o1: f32 = 0.0; var o2: f32 = 0.0; var o3: f32 = 0.0;
  var m: f32 = 0.0;
  var l: f32 = 0.0;
  var hasScore: bool = false;

  for (var ki: u32 = 0u; ki < maxK; ki = ki + 1u) {
    let kvBase = ki * kvd + kvhOff;
    var prod: f32 = 0.0;
    if (d0 < D) { prod = fma(q0, matK[kvBase + d0], prod); }
    if (d1 < D) { prod = fma(q1, matK[kvBase + d1], prod); }
    if (d2 < D) { prod = fma(q2, matK[kvBase + d2], prod); }
    if (d3 < D) { prod = fma(q3, matK[kvBase + d3], prod); }

    wgRed[tid] = prod;
    workgroupBarrier();

    if (tid < 32u) { wgRed[tid] = wgRed[tid] + wgRed[tid + 32u]; }
    workgroupBarrier();
    if (tid < 16u) { wgRed[tid] = wgRed[tid] + wgRed[tid + 16u]; }
    workgroupBarrier();
    if (tid < 8u) { wgRed[tid] = wgRed[tid] + wgRed[tid + 8u]; }
    workgroupBarrier();
    if (tid < 4u) { wgRed[tid] = wgRed[tid] + wgRed[tid + 4u]; }
    workgroupBarrier();
    if (tid < 2u) { wgRed[tid] = wgRed[tid] + wgRed[tid + 2u]; }
    workgroupBarrier();
    if (tid == 0u) { wgRed[0] = (wgRed[0] + wgRed[1]) * scale; }
    workgroupBarrier();

    let s = wgRed[0];
    if (!hasScore) {
      m = s;
      l = 1.0;
      if (d0 < D) { o0 = matV[kvBase + d0]; }
      if (d1 < D) { o1 = matV[kvBase + d1]; }
      if (d2 < D) { o2 = matV[kvBase + d2]; }
      if (d3 < D) { o3 = matV[kvBase + d3]; }
      hasScore = true;
    } else {
      let mNew = max(m, s);
      let alpha = exp(m - mNew);
      let beta = exp(s - mNew);
      l = fma(l, alpha, beta);

      if (d0 < D) { o0 = fma(o0, alpha, beta * matV[kvBase + d0]); }
      if (d1 < D) { o1 = fma(o1, alpha, beta * matV[kvBase + d1]); }
      if (d2 < D) { o2 = fma(o2, alpha, beta * matV[kvBase + d2]); }
      if (d3 < D) { o3 = fma(o3, alpha, beta * matV[kvBase + d3]); }
      m = mNew;
    }
  }

  let invL = 1.0 / max(l, 1e-12);
  if (d0 < D) { matOut[qBase + d0] = o0 * invL; }
  if (d1 < D) { matOut[qBase + d1] = o1 * invL; }
  if (d2 < D) { matOut[qBase + d2] = o2 * invL; }
  if (d3 < D) { matOut[qBase + d3] = o3 * invL; }
}
`;

export const WGSL_SWIGLU = /* wgsl */ `
struct SwigluParams {
  total: u32,
  _p0: u32,
  _p1: u32,
  _p2: u32,
}

@group(0) @binding(0) var<uniform> params: SwigluParams;
@group(0) @binding(1) var<storage, read> gate: array<f32>;
@group(0) @binding(2) var<storage, read> up: array<f32>;
@group(0) @binding(3) var<storage, read_write> dst: array<f32>;

@compute @workgroup_size(256, 1, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i >= params.total) {
    return;
  }
  let g = gate[i];
  var silu: f32 = 0.0;
  if (g >= -80.0) {
    silu = g / (1.0 + exp(-g));
  }
  dst[i] = silu * up[i];
}
`;

export const WGSL_CONFIDENCE_UNMASK = /* wgsl */ `
struct UnmaskParams {
  B: u32,
  V: u32,
  maskToken: u32,
  threshold: f32,
}

@group(0) @binding(0) var<uniform> params: UnmaskParams;
@group(0) @binding(1) var<storage, read> logits: array<f32>;
@group(0) @binding(2) var<storage, read> tokens: array<u32>;
@group(0) @binding(3) var<storage, read_write> outTokens: array<u32>;
@group(0) @binding(4) var<storage, read_write> outConf: array<f32>;

var<workgroup> wgVal: array<f32, 256>;
var<workgroup> wgIdx: array<u32, 256>;
var<workgroup> wgHas: array<u32, 256>;
var<workgroup> wgSum: array<f32, 256>;

fn isF32Nan(x: f32) -> bool {
  return (bitcast<u32>(x) & 0x7fffffffu) > 0x7f800000u;
}

@compute @workgroup_size(256, 1, 1)
fn main(
  @builtin(workgroup_id) wg: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let b = wg.x;
  if (b >= params.B) {
    return;
  }
  let curTok = tokens[b];
  if (curTok != params.maskToken) {
    if (lid.x == 0u) {
      outTokens[b] = curTok;
      outConf[b] = 1.0;
    }
    return;
  }

  let tid = lid.x;
  let V = params.V;
  let rowOff = b * V;
  let excludeMask = V > 1u;

  var bestV: f32 = 0.0;
  var bestI: u32 = 0u;
  var hasValid: bool = false;
  for (var v: u32 = tid; v < V; v = v + 256u) {
    if (excludeMask && v == params.maskToken) {
      continue;
    }
    let val = logits[rowOff + v];
    if (isF32Nan(val)) {
      continue;
    }
    if (!hasValid || val > bestV || (val == bestV && v < bestI)) {
      bestV = val;
      bestI = v;
      hasValid = true;
    }
  }
  wgVal[tid] = bestV;
  wgIdx[tid] = bestI;
  wgHas[tid] = select(0u, 1u, hasValid);
  workgroupBarrier();

  for (var stride: u32 = 128u; stride > 0u; stride = stride >> 1u) {
    if (tid < stride) {
      let oh = wgHas[tid + stride];
      let ch = wgHas[tid];
      if (oh != 0u) {
        let ov = wgVal[tid + stride];
        let oi = wgIdx[tid + stride];
        let cv = wgVal[tid];
        let ci = wgIdx[tid];
        if (ch == 0u || ov > cv || (ov == cv && oi < ci)) {
          wgVal[tid] = ov;
          wgIdx[tid] = oi;
          wgHas[tid] = 1u;
        }
      }
    }
    workgroupBarrier();
  }

  let anyValid = wgHas[0] != 0u;
  let maxV = wgVal[0];
  let maxI = wgIdx[0];
  let maxBits = bitcast<u32>(maxV);

  var localSum: f32 = 0.0;
  if (anyValid) {
    for (var v: u32 = tid; v < V; v = v + 256u) {
      if (excludeMask && v == params.maskToken) {
        continue;
      }
      let val = logits[rowOff + v];
      if (!isF32Nan(val)) {
        let diff = select(0.0, val - maxV, bitcast<u32>(val) != maxBits);
        localSum = localSum + exp(diff);
      }
    }
  }
  wgSum[tid] = localSum;
  workgroupBarrier();

  for (var stride: u32 = 128u; stride > 0u; stride = stride >> 1u) {
    if (tid < stride) {
      wgSum[tid] = wgSum[tid] + wgSum[tid + stride];
    }
    workgroupBarrier();
  }

  if (tid == 0u) {
    if (!anyValid) {
      outConf[b] = 0.0;
      outTokens[b] = params.maskToken;
    } else {
      let s = wgSum[0];
      let conf = select(0.0, 1.0 / max(s, 1e-12), !isF32Nan(s) && s > 0.0);
      outConf[b] = conf;
      outTokens[b] = select(params.maskToken, maxI, conf >= params.threshold);
    }
  }
}
`;

export const WGSL_Q4_0_GEMV = /* wgsl */ `
struct Q4GemvParams {
  N: u32,
  K: u32,
  blocksPerRow: u32,
  flags: u32, // bit 0: hasBias (add bias[n])
}

@group(0) @binding(0) var<uniform> params: Q4GemvParams;
@group(0) @binding(1) var<storage, read> xVec: array<f32>;
@group(0) @binding(2) var<storage, read> wBlocks: array<u32>;
@group(0) @binding(3) var<storage, read> bias: array<f32>;
@group(0) @binding(4) var<storage, read_write> yOut: array<f32>;

var<workgroup> wgSum: array<f32, 64>;

fn readU8(byteIdx: u32) -> u32 {
  return (wBlocks[byteIdx >> 2u] >> ((byteIdx & 3u) * 8u)) & 0xFFu;
}

fn readF16(byteIdx: u32) -> f32 {
  let lo = readU8(byteIdx);
  let hi = readU8(byteIdx + 1u);
  return unpack2x16float(lo | (hi << 8u)).x;
}

// GGUF-compatible Q4_0 block layout (18 bytes per 32 weights):
//   [0..1]  f16 scale d (little-endian)
//   [2..17] 16 packed bytes: low nibble -> elem j (0..15), high nibble -> elem j+16 (16..31)
@compute @workgroup_size(64, 1, 1)
fn main(
  @builtin(workgroup_id) wg: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
) {
  let n = wg.x;
  if (n >= params.N) {
    return;
  }
  let tid = lid.x;
  let K = params.K;
  let bpr = params.blocksPerRow;
  let rowByteBase = n * bpr * 18u;

  var localAcc: f32 = 0.0;
  for (var blk: u32 = tid; blk < bpr; blk = blk + 64u) {
    let boff = rowByteBase + blk * 18u;
    let d = readF16(boff);
    let kBase = blk * 32u;
    var blkSum: f32 = 0.0;
    for (var j: u32 = 0u; j < 16u; j = j + 1u) {
      let packed = readU8(boff + 2u + j);
      let qLo = f32(i32(packed & 0x0Fu) - 8);
      let qHi = f32(i32(packed >> 4u) - 8);
      let kLo = kBase + j;
      let kHi = kBase + j + 16u;
      if (kLo < K) {
        blkSum = fma(xVec[kLo], qLo, blkSum);
      }
      if (kHi < K) {
        blkSum = fma(xVec[kHi], qHi, blkSum);
      }
    }
    localAcc = fma(blkSum, d, localAcc);
  }

  wgSum[tid] = localAcc;
  workgroupBarrier();

  if (tid < 32u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 32u]; }
  workgroupBarrier();
  if (tid < 16u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 16u]; }
  workgroupBarrier();
  if (tid < 8u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 8u]; }
  workgroupBarrier();
  if (tid < 4u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 4u]; }
  workgroupBarrier();
  if (tid < 2u) { wgSum[tid] = wgSum[tid] + wgSum[tid + 2u]; }
  workgroupBarrier();

  if (tid == 0u) {
    var total = wgSum[0] + wgSum[1];
    if ((params.flags & 1u) != 0u) {
      total = total + bias[n];
    }
    yOut[n] = total;
  }
}
`;

export const WGSL_SHADERS = Object.freeze({
  tiled_gemm: WGSL_TILED_GEMM,
  rmsnorm: WGSL_RMSNORM,
  rope: WGSL_ROPE,
  block_gqa_attn: WGSL_BLOCK_GQA_ATTN,
  swiglu: WGSL_SWIGLU,
  confidence_unmask: WGSL_CONFIDENCE_UNMASK,
  q4_0_gemv: WGSL_Q4_0_GEMV,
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

export class BufferPool {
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

export function cpuRmsNorm(x, gamma, rows, dim, eps = 1e-5) {
  const out = new Float32Array(rows * dim);
  for (let r = 0; r < rows; r += 1) {
    const off = r * dim;
    let ss = 0;
    for (let c = 0; c < dim; c += 1) {
      const v = x[off + c];
      ss += v * v;
    }
    const inv = 1 / Math.sqrt(ss / dim + eps);
    for (let c = 0; c < dim; c += 1) {
      out[off + c] = x[off + c] * inv * gamma[c];
    }
  }
  return out;
}

export function cpuRope(x, N, H, D, posOffset = 0, base = 10000) {
  const out = new Float32Array(N * H * D);
  const halfD = D >> 1;
  for (let n = 0; n < N; n += 1) {
    const pos = posOffset + n;
    for (let h = 0; h < H; h += 1) {
      const off = (n * H + h) * D;
      for (let p = 0; p < halfD; p += 1) {
        const angle = pos * Math.pow(base, (-2 * p) / D);
        const cs = Math.cos(angle);
        const sn = Math.sin(angle);
        const x0 = x[off + p];
        const x1 = x[off + p + halfD];
        out[off + p] = x0 * cs - x1 * sn;
        out[off + p + halfD] = x0 * sn + x1 * cs;
      }
      if ((D & 1) === 1) out[off + D - 1] = x[off + D - 1];
    }
  }
  return out;
}

/**
 * Pure JS/f32 reference Block-Causal Grouped-Query Attention.
 * Layout: Q is [N, Hq, D], K/V are [N, Hkv, D], Out is [N, Hq, D].
 */
export function cpuBlockGqaAttn(Q, K, V, N, Hq, Hkv, D, blockSize, scale = 1 / Math.sqrt(D)) {
  const out = new Float32Array(N * Hq * D);
  const groupSize = Math.floor(Hq / Hkv);
  const kvd = Hkv * D;
  for (let qi = 0; qi < N; qi += 1) {
    const qBlk = Math.floor(qi / blockSize);
    const maxK = Math.min(N, (qBlk + 1) * blockSize);
    for (let qh = 0; qh < Hq; qh += 1) {
      const kvh = Math.floor(qh / groupSize);
      const qBase = (qi * Hq + qh) * D;
      const kvhOff = kvh * D;
      let m = 0;
      let hasScore = false;
      const scores = new Float32Array(maxK);
      for (let ki = 0; ki < maxK; ki += 1) {
        const kvBase = ki * kvd + kvhOff;
        let dot = 0;
        for (let d = 0; d < D; d += 1) dot += Q[qBase + d] * K[kvBase + d];
        const s = dot * scale;
        scores[ki] = s;
        if (!hasScore || s > m) {
          m = s;
          hasScore = true;
        }
      }
      let l = 0;
      for (let ki = 0; ki < maxK; ki += 1) {
        const w = Math.exp(scores[ki] - m);
        scores[ki] = w;
        l += w;
      }
      const invL = 1 / Math.max(l, 1e-12);
      for (let d = 0; d < D; d += 1) {
        let acc = 0;
        for (let ki = 0; ki < maxK; ki += 1) {
          acc += scores[ki] * V[ki * kvd + kvhOff + d];
        }
        out[qBase + d] = acc * invL;
      }
    }
  }
  return out;
}

export function cpuSwiglu(gate, up) {
  const out = new Float32Array(gate.length);
  for (let i = 0; i < gate.length; i += 1) {
    const g = gate[i];
    const silu = g < -80 ? 0 : g / (1 + Math.exp(-g));
    out[i] = silu * up[i];
  }
  return out;
}

export function cpuConfidenceUnmask(logits, tokens, B, V, maskToken, threshold) {
  const outTokens = new Uint32Array(B);
  const outConf = new Float32Array(B);
  for (let b = 0; b < B; b += 1) {
    const cur = tokens[b];
    if (cur !== maskToken) {
      outTokens[b] = cur;
      outConf[b] = 1.0;
      continue;
    }
    const off = b * V;
    const excludeMask = V > 1;
    let bestV = 0;
    let bestI = 0;
    let hasValid = false;
    for (let v = 0; v < V; v += 1) {
      if (excludeMask && v === maskToken) continue;
      const val = logits[off + v];
      if (Number.isNaN(val)) continue;
      if (!hasValid || val > bestV || (val === bestV && v < bestI)) {
        bestV = val;
        bestI = v;
        hasValid = true;
      }
    }
    if (!hasValid) {
      outConf[b] = 0.0;
      outTokens[b] = maskToken;
      continue;
    }
    let sumExp = 0;
    for (let v = 0; v < V; v += 1) {
      if (excludeMask && v === maskToken) continue;
      const val = logits[off + v];
      if (Number.isNaN(val)) continue;
      const diff = val === bestV ? 0 : val - bestV;
      sumExp += Math.exp(diff);
    }
    const conf = Number.isNaN(sumExp) || sumExp <= 0 ? 0.0 : 1 / Math.max(sumExp, 1e-12);
    outConf[b] = conf;
    outTokens[b] = conf >= threshold ? bestI : maskToken;
  }
  return { tokens: outTokens, conf: outConf };
}

const _f32ViewBuf = new ArrayBuffer(4);
const _f32View = new Float32Array(_f32ViewBuf);
const _u32View = new Uint32Array(_f32ViewBuf);

export function f32ToF16Bits(val) {
  _f32View[0] = val;
  const x = _u32View[0];
  const sign = (x >>> 16) & 0x8000;
  let exp = ((x >>> 23) & 0xff) - 127 + 15;
  let mant = x & 0x7fffff;
  if (exp >= 31) {
    if ((x & 0x7fffffff) > 0x7f800000) return sign | 0x7e00;
    return sign | 0x7c00;
  }
  if (exp <= 0) {
    if (exp < -10) return sign;
    mant |= 0x800000;
    const shift = 14 - exp;
    let sub = mant >>> shift;
    const roundBit = 1 << (shift - 1);
    const rem = mant & ((1 << shift) - 1);
    if (rem > roundBit || (rem === roundBit && (sub & 1) === 1)) sub += 1;
    return sign | sub;
  }
  let halfMant = mant >>> 13;
  const rem = mant & 0x1fff;
  if (rem > 0x1000 || (rem === 0x1000 && (halfMant & 1) === 1)) {
    halfMant += 1;
    if (halfMant === 0x400) {
      halfMant = 0;
      exp += 1;
      if (exp >= 31) return sign | 0x7c00;
    }
  }
  return sign | (exp << 10) | halfMant;
}

export function f16BitsToF32(h) {
  const sign = (h & 0x8000) << 16;
  const exp = (h >>> 10) & 0x1f;
  let mant = h & 0x3ff;
  if (exp === 0) {
    if (mant === 0) {
      _u32View[0] = sign;
      return _f32View[0];
    }
    let e = -14;
    while ((mant & 0x400) === 0) {
      mant <<= 1;
      e -= 1;
    }
    mant &= 0x3ff;
    _u32View[0] = sign | ((e + 127) << 23) | (mant << 13);
    return _f32View[0];
  }
  if (exp === 31) {
    _u32View[0] = sign | 0x7f800000 | (mant << 13);
    return _f32View[0];
  }
  _u32View[0] = sign | ((exp - 15 + 127) << 23) | (mant << 13);
  return _f32View[0];
}

/**
 * Pack row-major Float32 weights [rows, cols] into GGUF-compatible Q4_0 blocks
 * (18 bytes per 32-element block: f16 scale + 16 packed low/high nibble bytes).
 */
export function packQ4_0(weights, rows, cols) {
  if (!Number.isInteger(rows) || rows <= 0 || !Number.isInteger(cols) || cols <= 0) {
    throw new RangeError(`Invalid packQ4_0 dimensions: ${rows}x${cols}`);
  }
  if (weights.length < rows * cols) {
    throw new RangeError(`weights length ${weights.length} < rows*cols (${rows * cols})`);
  }
  const blocksPerRow = Math.ceil(cols / 32);
  const blocks = new Uint8Array(rows * blocksPerRow * 18);
  for (let r = 0; r < rows; r += 1) {
    const wRow = r * cols;
    const bRow = r * blocksPerRow * 18;
    for (let blk = 0; blk < blocksPerRow; blk += 1) {
      const kBase = blk * 32;
      const cnt = Math.min(32, cols - kBase);
      let amax = 0;
      for (let i = 0; i < cnt; i += 1) {
        const v = weights[wRow + kBase + i];
        if (!Number.isFinite(v)) continue;
        const a = Math.abs(v);
        if (a > amax) amax = a;
      }
      const dBits = amax > 0 ? f32ToF16Bits(amax / 7.0) : 0;
      const d = f16BitsToF32(dBits);
      const inv = d > 0 ? 1.0 / d : 0.0;
      const boff = bRow + blk * 18;
      blocks[boff] = dBits & 0xff;
      blocks[boff + 1] = (dBits >>> 8) & 0xff;
      for (let j = 0; j < 16; j += 1) {
        const iLo = kBase + j;
        const iHi = kBase + j + 16;
        const vLo = iLo < cols && Number.isFinite(weights[wRow + iLo]) ? weights[wRow + iLo] : 0;
        const vHi = iHi < cols && Number.isFinite(weights[wRow + iHi]) ? weights[wRow + iHi] : 0;
        const qLo = Math.max(-8, Math.min(7, Math.round(vLo * inv))) + 8;
        const qHi = Math.max(-8, Math.min(7, Math.round(vHi * inv))) + 8;
        blocks[boff + 2 + j] = (qLo & 0x0f) | ((qHi & 0x0f) << 4);
      }
    }
  }
  return { blocks, rows, cols, blocksPerRow };
}

/**
 * Dequantize GGUF-compatible Q4_0 packed blocks into row-major Float32 [rows, cols].
 */
export function dequantizeQ4_0(blocks, rows, cols) {
  if (!Number.isInteger(rows) || rows <= 0 || !Number.isInteger(cols) || cols <= 0) {
    throw new RangeError(`Invalid dequantizeQ4_0 dimensions: ${rows}x${cols}`);
  }
  const blocksPerRow = Math.ceil(cols / 32);
  const needBytes = rows * blocksPerRow * 18;
  const bytes = blocks instanceof Uint8Array
    ? blocks
    : new Uint8Array(blocks.buffer, blocks.byteOffset, blocks.byteLength);
  if (bytes.byteLength < needBytes) {
    throw new RangeError(`Q4_0 buffer too small: ${bytes.byteLength} < ${needBytes}`);
  }
  const out = new Float32Array(rows * cols);
  for (let r = 0; r < rows; r += 1) {
    const wRow = r * cols;
    const bRow = r * blocksPerRow * 18;
    for (let blk = 0; blk < blocksPerRow; blk += 1) {
      const boff = bRow + blk * 18;
      const d = f16BitsToF32(bytes[boff] | (bytes[boff + 1] << 8));
      const kBase = blk * 32;
      for (let j = 0; j < 16; j += 1) {
        const packed = bytes[boff + 2 + j];
        const qLo = (packed & 0x0f) - 8;
        const qHi = (packed >>> 4) - 8;
        const kLo = kBase + j;
        const kHi = kBase + j + 16;
        if (kLo < cols) out[wRow + kLo] = qLo * d;
        if (kHi < cols) out[wRow + kHi] = qHi * d;
      }
    }
  }
  return out;
}

/**
 * Pure JS reference matching WGSL_Q4_0_GEMV (M=1 matrix-vector product directly
 * over packed GGUF Q4_0 blocks without materializing an F32 weight matrix).
 */
export function cpuQ4Gemv(x, blocks, N, K, { bias = null } = {}) {
  if (!Number.isInteger(N) || N <= 0 || !Number.isInteger(K) || K <= 0) {
    throw new RangeError(`Invalid cpuQ4Gemv dimensions: N=${N}, K=${K}`);
  }
  if (x.length < K) throw new RangeError(`x length ${x.length} < K (${K})`);
  const blocksPerRow = Math.ceil(K / 32);
  const bytes = blocks instanceof Uint8Array
    ? blocks
    : new Uint8Array(blocks.buffer, blocks.byteOffset, blocks.byteLength);
  const needBytes = N * blocksPerRow * 18;
  if (bytes.byteLength < needBytes) {
    throw new RangeError(`Q4_0 buffer too small: ${bytes.byteLength} < ${needBytes}`);
  }
  if (bias && bias.length < N) {
    throw new RangeError(`bias length ${bias.length} < N (${N})`);
  }
  const out = new Float32Array(N);
  for (let n = 0; n < N; n += 1) {
    const rowOff = n * blocksPerRow * 18;
    let total = 0;
    for (let blk = 0; blk < blocksPerRow; blk += 1) {
      const boff = rowOff + blk * 18;
      const d = f16BitsToF32(bytes[boff] | (bytes[boff + 1] << 8));
      const kBase = blk * 32;
      let blkSum = 0;
      for (let j = 0; j < 16; j += 1) {
        const packed = bytes[boff + 2 + j];
        const qLo = (packed & 0x0f) - 8;
        const qHi = (packed >>> 4) - 8;
        const kLo = kBase + j;
        const kHi = kBase + j + 16;
        if (kLo < K) blkSum += x[kLo] * qLo;
        if (kHi < K) blkSum += x[kHi] * qHi;
      }
      total += blkSum * d;
    }
    out[n] = bias ? total + bias[n] : total;
  }
  return out;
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
      return { data, gpuMs: 0, wallMs: performance.now() - t0, backend: "cpu-fallback" };
    },
    async rmsNorm(x, gamma, rows, dim, opts = {}) {
      const t0 = performance.now();
      const data = cpuRmsNorm(x, gamma, rows, dim, opts.eps ?? 1e-5);
      return { data, gpuMs: 0, wallMs: performance.now() - t0, backend: "cpu-fallback" };
    },
    async rope(x, N, H, D, opts = {}) {
      const t0 = performance.now();
      const data = cpuRope(x, N, H, D, opts.posOffset ?? 0, opts.base ?? 10000);
      return { data, gpuMs: 0, wallMs: performance.now() - t0, backend: "cpu-fallback" };
    },
    async blockGqaAttn(Q, K, V, N, Hq, Hkv, D, blockSize, opts = {}) {
      const t0 = performance.now();
      const data = cpuBlockGqaAttn(Q, K, V, N, Hq, Hkv, D, blockSize, opts.scale ?? 1 / Math.sqrt(D));
      return { data, gpuMs: 0, wallMs: performance.now() - t0, backend: "cpu-fallback" };
    },
    async swiglu(gate, up) {
      const t0 = performance.now();
      const data = cpuSwiglu(gate, up);
      return { data, gpuMs: 0, wallMs: performance.now() - t0, backend: "cpu-fallback" };
    },
    async confidenceUnmask(logits, tokens, B, V, maskToken, threshold) {
      const t0 = performance.now();
      const res = cpuConfidenceUnmask(logits, tokens, B, V, maskToken, threshold);
      return { ...res, gpuMs: 0, wallMs: performance.now() - t0, backend: "cpu-fallback" };
    },
    async q4Gemv(x, blocks, N, K, opts = {}) {
      const t0 = performance.now();
      const data = cpuQ4Gemv(x, blocks, N, K, opts);
      return { data, gpuMs: 0, wallMs: performance.now() - t0, backend: "cpu-fallback" };
    },
    destroy() {},
  };
}

/**
 * Initialize a WebGPU WGSL compute backend with 7 dLLM shaders (incl. q4_0_gemv),
 * or gracefully fall back to CPU Float32Array implementations when navigator.gpu is absent.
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
    gemm: compilePipeline(WGSL_TILED_GEMM, "dllm_tiled_gemm"),
    rmsnorm: compilePipeline(WGSL_RMSNORM, "dllm_rmsnorm"),
    rope: compilePipeline(WGSL_ROPE, "dllm_rope"),
    blockGqa: compilePipeline(WGSL_BLOCK_GQA_ATTN, "dllm_block_gqa_attn"),
    swiglu: compilePipeline(WGSL_SWIGLU, "dllm_swiglu"),
    unmask: compilePipeline(WGSL_CONFIDENCE_UNMASK, "dllm_confidence_unmask"),
    q4Gemv: compilePipeline(WGSL_Q4_0_GEMV, "dllm_q4_0_gemv"),
  };

  function upload(data, usage) {
    const src =
      data instanceof ArrayBuffer
        ? new Uint8Array(data)
        : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const entry = pool.acquire(src.byteLength, usage);
    if ((src.byteLength & 3) === 0) {
      device.queue.writeBuffer(entry.buffer, 0, src);
    } else {
      const padded = new Uint8Array((src.byteLength + 3) & ~3);
      padded.set(src);
      device.queue.writeBuffer(entry.buffer, 0, padded);
    }
    return entry;
  }

  async function readbackBuffer(srcEntry, byteLength) {
    const rbEntry = pool.acquire(byteLength, U_READBACK);
    const enc = device.createCommandEncoder();
    enc.copyBufferToBuffer(srcEntry.buffer, 0, rbEntry.buffer, 0, byteLength);
    device.queue.submit([enc.finish()]);
    await rbEntry.buffer.mapAsync(globalThis.GPUMapMode.READ, 0, byteLength);
    const copy = rbEntry.buffer.getMappedRange(0, byteLength).slice(0);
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

      const uBuf = upload(new Uint32Array([M, N, K, flags]), U_UNIFORM);
      const aBuf = upload(A, U_STORAGE_RO);
      const bBuf = upload(B, U_STORAGE_RO);
      const biasBuf = upload(opts.bias ?? new Float32Array(4), U_STORAGE_RO);
      const outBytes = M * N * 4;
      const cBuf = pool.acquire(outBytes, U_STORAGE_RW);

      const bg = device.createBindGroup({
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
        pass.setBindGroup(0, bg);
        pass.dispatchWorkgroups(gx, gy, 1);
        pass.end();
      }
      device.queue.submit([enc.finish()]);
      await device.queue.onSubmittedWorkDone();
      const gpuMs = (performance.now() - tGpu0) / repeats;

      const data = skipReadback ? null : new Float32Array(await readbackBuffer(cBuf, outBytes));
      const wallMs = performance.now() - tWall0;

      pool.release(uBuf);
      pool.release(aBuf);
      pool.release(bBuf);
      pool.release(biasBuf);
      pool.release(cBuf);
      return { data, gpuMs, wallMs, backend: "webgpu" };
    },

    async rmsNorm(x, gamma, rows, dim, opts = {}) {
      const repeats = Math.max(1, Math.trunc(opts.repeats ?? 1));
      const skipReadback = Boolean(opts.skipReadback);
      const eps = opts.eps ?? 1e-5;
      const tWall0 = performance.now();

      const pBuf = new ArrayBuffer(16);
      const dv = new DataView(pBuf);
      dv.setUint32(0, rows, true);
      dv.setUint32(4, dim, true);
      dv.setFloat32(8, eps, true);
      dv.setUint32(12, 0, true);

      const uBuf = upload(pBuf, U_UNIFORM);
      const xBuf = upload(x, U_STORAGE_RO);
      const gBuf = upload(gamma, U_STORAGE_RO);
      const outBytes = rows * dim * 4;
      const oBuf = pool.acquire(outBytes, U_STORAGE_RW);

      const bg = device.createBindGroup({
        layout: pipelines.rmsnorm.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uBuf.buffer } },
          { binding: 1, resource: { buffer: xBuf.buffer } },
          { binding: 2, resource: { buffer: gBuf.buffer } },
          { binding: 3, resource: { buffer: oBuf.buffer } },
        ],
      });

      const tGpu0 = performance.now();
      const enc = device.createCommandEncoder();
      for (let i = 0; i < repeats; i += 1) {
        const pass = enc.beginComputePass();
        pass.setPipeline(pipelines.rmsnorm);
        pass.setBindGroup(0, bg);
        pass.dispatchWorkgroups(rows, 1, 1);
        pass.end();
      }
      device.queue.submit([enc.finish()]);
      await device.queue.onSubmittedWorkDone();
      const gpuMs = (performance.now() - tGpu0) / repeats;

      const data = skipReadback ? null : new Float32Array(await readbackBuffer(oBuf, outBytes));
      const wallMs = performance.now() - tWall0;

      pool.release(uBuf);
      pool.release(xBuf);
      pool.release(gBuf);
      pool.release(oBuf);
      return { data, gpuMs, wallMs, backend: "webgpu" };
    },

    async rope(x, N, H, D, opts = {}) {
      const repeats = Math.max(1, Math.trunc(opts.repeats ?? 1));
      const skipReadback = Boolean(opts.skipReadback);
      const posOffset = Math.trunc(opts.posOffset ?? 0);
      const base = opts.base ?? 10000;
      const tWall0 = performance.now();

      const pBuf = new ArrayBuffer(32);
      const dv = new DataView(pBuf);
      dv.setUint32(0, N, true);
      dv.setUint32(4, H, true);
      dv.setUint32(8, D, true);
      dv.setUint32(12, posOffset, true);
      dv.setFloat32(16, base, true);

      const uBuf = upload(pBuf, U_UNIFORM);
      const xBuf = upload(x, U_STORAGE_RO);
      const outBytes = N * H * D * 4;
      const oBuf = pool.acquire(outBytes, U_STORAGE_RW);

      const bg = device.createBindGroup({
        layout: pipelines.rope.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uBuf.buffer } },
          { binding: 1, resource: { buffer: xBuf.buffer } },
          { binding: 2, resource: { buffer: oBuf.buffer } },
        ],
      });

      const stridePairs = (D >> 1) + (D & 1);
      const totalWork = N * H * stridePairs;
      const gx = Math.ceil(totalWork / 256);

      const tGpu0 = performance.now();
      const enc = device.createCommandEncoder();
      for (let i = 0; i < repeats; i += 1) {
        const pass = enc.beginComputePass();
        pass.setPipeline(pipelines.rope);
        pass.setBindGroup(0, bg);
        pass.dispatchWorkgroups(gx, 1, 1);
        pass.end();
      }
      device.queue.submit([enc.finish()]);
      await device.queue.onSubmittedWorkDone();
      const gpuMs = (performance.now() - tGpu0) / repeats;

      const data = skipReadback ? null : new Float32Array(await readbackBuffer(oBuf, outBytes));
      const wallMs = performance.now() - tWall0;

      pool.release(uBuf);
      pool.release(xBuf);
      pool.release(oBuf);
      return { data, gpuMs, wallMs, backend: "webgpu" };
    },

    async blockGqaAttn(Q, K, V, N, Hq, Hkv, D, blockSize, opts = {}) {
      if (D > 256) throw new RangeError(`blockGqaAttn supports D <= 256 (got ${D})`);
      const repeats = Math.max(1, Math.trunc(opts.repeats ?? 1));
      const skipReadback = Boolean(opts.skipReadback);
      const scale = opts.scale ?? 1 / Math.sqrt(D);
      const tWall0 = performance.now();

      const pBuf = new ArrayBuffer(32);
      const dv = new DataView(pBuf);
      dv.setUint32(0, N, true);
      dv.setUint32(4, Hq, true);
      dv.setUint32(8, Hkv, true);
      dv.setUint32(12, D, true);
      dv.setUint32(16, blockSize, true);
      dv.setFloat32(20, scale, true);

      const uBuf = upload(pBuf, U_UNIFORM);
      const qBuf = upload(Q, U_STORAGE_RO);
      const kBuf = upload(K, U_STORAGE_RO);
      const vBuf = upload(V, U_STORAGE_RO);
      const outBytes = N * Hq * D * 4;
      const oBuf = pool.acquire(outBytes, U_STORAGE_RW);

      const bg = device.createBindGroup({
        layout: pipelines.blockGqa.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uBuf.buffer } },
          { binding: 1, resource: { buffer: qBuf.buffer } },
          { binding: 2, resource: { buffer: kBuf.buffer } },
          { binding: 3, resource: { buffer: vBuf.buffer } },
          { binding: 4, resource: { buffer: oBuf.buffer } },
        ],
      });

      const tGpu0 = performance.now();
      const enc = device.createCommandEncoder();
      for (let i = 0; i < repeats; i += 1) {
        const pass = enc.beginComputePass();
        pass.setPipeline(pipelines.blockGqa);
        pass.setBindGroup(0, bg);
        pass.dispatchWorkgroups(N, Hq, 1);
        pass.end();
      }
      device.queue.submit([enc.finish()]);
      await device.queue.onSubmittedWorkDone();
      const gpuMs = (performance.now() - tGpu0) / repeats;

      const data = skipReadback ? null : new Float32Array(await readbackBuffer(oBuf, outBytes));
      const wallMs = performance.now() - tWall0;

      pool.release(uBuf);
      pool.release(qBuf);
      pool.release(kBuf);
      pool.release(vBuf);
      pool.release(oBuf);
      return { data, gpuMs, wallMs, backend: "webgpu" };
    },

    async swiglu(gate, up, opts = {}) {
      const repeats = Math.max(1, Math.trunc(opts.repeats ?? 1));
      const skipReadback = Boolean(opts.skipReadback);
      const total = gate.length;
      const tWall0 = performance.now();

      const uBuf = upload(new Uint32Array([total, 0, 0, 0]), U_UNIFORM);
      const gBuf = upload(gate, U_STORAGE_RO);
      const upBuf = upload(up, U_STORAGE_RO);
      const outBytes = total * 4;
      const oBuf = pool.acquire(outBytes, U_STORAGE_RW);

      const bg = device.createBindGroup({
        layout: pipelines.swiglu.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uBuf.buffer } },
          { binding: 1, resource: { buffer: gBuf.buffer } },
          { binding: 2, resource: { buffer: upBuf.buffer } },
          { binding: 3, resource: { buffer: oBuf.buffer } },
        ],
      });

      const gx = Math.ceil(total / 256);
      const tGpu0 = performance.now();
      const enc = device.createCommandEncoder();
      for (let i = 0; i < repeats; i += 1) {
        const pass = enc.beginComputePass();
        pass.setPipeline(pipelines.swiglu);
        pass.setBindGroup(0, bg);
        pass.dispatchWorkgroups(gx, 1, 1);
        pass.end();
      }
      device.queue.submit([enc.finish()]);
      await device.queue.onSubmittedWorkDone();
      const gpuMs = (performance.now() - tGpu0) / repeats;

      const data = skipReadback ? null : new Float32Array(await readbackBuffer(oBuf, outBytes));
      const wallMs = performance.now() - tWall0;

      pool.release(uBuf);
      pool.release(gBuf);
      pool.release(upBuf);
      pool.release(oBuf);
      return { data, gpuMs, wallMs, backend: "webgpu" };
    },

    async confidenceUnmask(logits, tokens, B, V, maskToken, threshold, opts = {}) {
      const repeats = Math.max(1, Math.trunc(opts.repeats ?? 1));
      const skipReadback = Boolean(opts.skipReadback);
      const tWall0 = performance.now();

      const pBuf = new ArrayBuffer(16);
      const dv = new DataView(pBuf);
      dv.setUint32(0, B, true);
      dv.setUint32(4, V, true);
      dv.setUint32(8, maskToken, true);
      dv.setFloat32(12, threshold, true);

      const uBuf = upload(pBuf, U_UNIFORM);
      const lBuf = upload(logits, U_STORAGE_RO);
      const tBuf = upload(tokens, U_STORAGE_RO);
      const tokBytes = B * 4;
      const otBuf = pool.acquire(tokBytes, U_STORAGE_RW);
      const ocBuf = pool.acquire(tokBytes, U_STORAGE_RW);

      const bg = device.createBindGroup({
        layout: pipelines.unmask.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uBuf.buffer } },
          { binding: 1, resource: { buffer: lBuf.buffer } },
          { binding: 2, resource: { buffer: tBuf.buffer } },
          { binding: 3, resource: { buffer: otBuf.buffer } },
          { binding: 4, resource: { buffer: ocBuf.buffer } },
        ],
      });

      const tGpu0 = performance.now();
      const enc = device.createCommandEncoder();
      for (let i = 0; i < repeats; i += 1) {
        const pass = enc.beginComputePass();
        pass.setPipeline(pipelines.unmask);
        pass.setBindGroup(0, bg);
        pass.dispatchWorkgroups(B, 1, 1);
        pass.end();
      }
      device.queue.submit([enc.finish()]);
      await device.queue.onSubmittedWorkDone();
      const gpuMs = (performance.now() - tGpu0) / repeats;

      let outTokens = null;
      let outConf = null;
      if (!skipReadback) {
        outTokens = new Uint32Array(await readbackBuffer(otBuf, tokBytes));
        outConf = new Float32Array(await readbackBuffer(ocBuf, tokBytes));
      }
      const wallMs = performance.now() - tWall0;

      pool.release(uBuf);
      pool.release(lBuf);
      pool.release(tBuf);
      pool.release(otBuf);
      pool.release(ocBuf);
      return { tokens: outTokens, conf: outConf, gpuMs, wallMs, backend: "webgpu" };
    },

    async q4Gemv(x, blocks, N, K, opts = {}) {
      const repeats = Math.max(1, Math.trunc(opts.repeats ?? 1));
      const skipReadback = Boolean(opts.skipReadback);
      const blocksPerRow = Math.ceil(K / 32);
      const flags = opts.bias ? 1 : 0;
      const tWall0 = performance.now();

      const uBuf = upload(new Uint32Array([N, K, blocksPerRow, flags]), U_UNIFORM);
      const xBuf = upload(x, U_STORAGE_RO);
      const wBuf = upload(blocks, U_STORAGE_RO);
      const bBuf = upload(opts.bias ?? new Float32Array(4), U_STORAGE_RO);
      const outBytes = N * 4;
      const yBuf = pool.acquire(outBytes, U_STORAGE_RW);

      const bg = device.createBindGroup({
        layout: pipelines.q4Gemv.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uBuf.buffer } },
          { binding: 1, resource: { buffer: xBuf.buffer } },
          { binding: 2, resource: { buffer: wBuf.buffer } },
          { binding: 3, resource: { buffer: bBuf.buffer } },
          { binding: 4, resource: { buffer: yBuf.buffer } },
        ],
      });

      const tGpu0 = performance.now();
      const enc = device.createCommandEncoder();
      for (let i = 0; i < repeats; i += 1) {
        const pass = enc.beginComputePass();
        pass.setPipeline(pipelines.q4Gemv);
        pass.setBindGroup(0, bg);
        pass.dispatchWorkgroups(N, 1, 1);
        pass.end();
      }
      device.queue.submit([enc.finish()]);
      await device.queue.onSubmittedWorkDone();
      const gpuMs = (performance.now() - tGpu0) / repeats;

      const data = skipReadback ? null : new Float32Array(await readbackBuffer(yBuf, outBytes));
      const wallMs = performance.now() - tWall0;

      pool.release(uBuf);
      pool.release(xBuf);
      pool.release(wBuf);
      pool.release(bBuf);
      pool.release(yBuf);
      return { data, gpuMs, wallMs, backend: "webgpu" };
    },

    destroy() {
      pool.destroy();
      device.destroy();
    },
  };
}

function makeDetF32(n, seed) {
  const out = new Float32Array(n);
  let s = seed | 0;
  for (let i = 0; i < n; i += 1) {
    s = Math.imul(s, 48271) % 2147483647;
    if (s <= 0) s += 2147483646;
    out[i] = s / 1073741823.5 - 1.0;
  }
  return out;
}

function roundNum(x, d = 3) {
  const f = 10 ** d;
  return Math.round(x * f) / f;
}

/**
 * Reusable WebGPU benchmark helper for real Qwen2.5-0.5B-BD3LM and
 * Fast-dLLM-v2-1.5B layer shapes (usable directly by a browser demo button).
 */
export async function runWebGpuBenchmark(options = {}) {
  const gpu = await createWebGPUBackend({
    powerPreference: options.powerPreference ?? "high-performance",
    forceFallback: Boolean(options.forceFallback),
  });
  const repeats = Math.max(1, Math.trunc(options.repeats ?? 6));
  const includePrefill = options.includePrefill !== false;

  const gemmShapes = [
    { model: "qwen2.5-0.5b", op: "qkv_proj", M: 32, K: 896, N: 1152 },
    { model: "qwen2.5-0.5b", op: "mlp_gate_up", M: 32, K: 896, N: 4864 },
    { model: "qwen2.5-0.5b", op: "mlp_down", M: 32, K: 4864, N: 896 },
    { model: "fast-dllm-v2-1.5b", op: "qkv_proj", M: 32, K: 1536, N: 2048 },
    { model: "fast-dllm-v2-1.5b", op: "mlp_gate_up", M: 32, K: 1536, N: 8960 },
    { model: "fast-dllm-v2-1.5b", op: "mlp_down", M: 32, K: 8960, N: 1536 },
  ];
  if (includePrefill) {
    gemmShapes.push({ model: "fast-dllm-v2-1.5b", op: "prefill_gemm", M: 512, K: 1536, N: 1536 });
  }

  const attnShapes = [
    { model: "qwen2.5-0.5b", N: 256, B: 32, Hq: 14, Hkv: 2, D: 64 },
    { model: "fast-dllm-v2-1.5b", N: 256, B: 32, Hq: 12, Hkv: 2, D: 128 },
  ];

  const rows = [];
  for (const s of gemmShapes) {
    const A = makeDetF32(s.M * s.K, 131);
    const B = makeDetF32(s.N * s.K, 151);
    await gpu.gemm(A, B, s.M, s.N, s.K, { transposeB: true, repeats: 2, skipReadback: true });
    const gTimed = await gpu.gemm(A, B, s.M, s.N, s.K, {
      transposeB: true,
      repeats: s.M >= 256 ? 3 : repeats,
      skipReadback: true,
    });
    const gE2E = await gpu.gemm(A, B, s.M, s.N, s.K, {
      transposeB: true,
      repeats: 1,
      skipReadback: false,
    });
    const tCpu = performance.now();
    const cRef = cpuGemm(A, B, s.M, s.N, s.K, { transposeB: true });
    const cpuMs = performance.now() - tCpu;
    const rl2 = relL2F32(gE2E.data, cRef);
    const gflops = gTimed.gpuMs > 0 ? (2 * s.M * s.N * s.K) / (gTimed.gpuMs * 1e6) : 0;
    rows.push({
      model: s.model,
      op: s.op,
      shape: `${s.M}x${s.K}x${s.N}`,
      webgpu_ms: roundNum(gTimed.gpuMs, 4),
      webgpu_wall_ms: roundNum(gE2E.wallMs, 3),
      cpu_f32_ms: roundNum(cpuMs, 3),
      speedup: gTimed.gpuMs > 0 ? roundNum(cpuMs / gTimed.gpuMs, 2) : 1,
      gflops: roundNum(gflops, 1),
      rel_l2: Number(rl2.toExponential(3)),
      backend: gpu.backend,
    });
  }

  for (const s of attnShapes) {
    const Q = makeDetF32(s.N * s.Hq * s.D, 163);
    const K = makeDetF32(s.N * s.Hkv * s.D, 173);
    const V = makeDetF32(s.N * s.Hkv * s.D, 181);
    await gpu.blockGqaAttn(Q, K, V, s.N, s.Hq, s.Hkv, s.D, s.B, { repeats: 2, skipReadback: true });
    const gTimed = await gpu.blockGqaAttn(Q, K, V, s.N, s.Hq, s.Hkv, s.D, s.B, {
      repeats,
      skipReadback: true,
    });
    const gE2E = await gpu.blockGqaAttn(Q, K, V, s.N, s.Hq, s.Hkv, s.D, s.B, {
      repeats: 1,
      skipReadback: false,
    });
    const tCpu = performance.now();
    const cRef = cpuBlockGqaAttn(Q, K, V, s.N, s.Hq, s.Hkv, s.D, s.B);
    const cpuMs = performance.now() - tCpu;
    const rl2 = relL2F32(gE2E.data, cRef);
    rows.push({
      model: s.model,
      op: "block_gqa_attn",
      shape: `N=${s.N},B=${s.B},Q=${s.Hq},KV=${s.Hkv},D=${s.D}`,
      webgpu_ms: roundNum(gTimed.gpuMs, 4),
      webgpu_wall_ms: roundNum(gE2E.wallMs, 3),
      cpu_f32_ms: roundNum(cpuMs, 3),
      speedup: gTimed.gpuMs > 0 ? roundNum(cpuMs / gTimed.gpuMs, 2) : 1,
      gflops: 0,
      rel_l2: Number(rl2.toExponential(3)),
      backend: gpu.backend,
    });
  }

  const poolStats = gpu.getPoolStats();
  const out = {
    isWebGPU: gpu.isWebGPU,
    backend: gpu.backend,
    reason: gpu.reason,
    adapterInfo: gpu.adapterInfo,
    shaders: getShaderInfo(),
    poolStats,
    rows,
  };
  gpu.destroy();
  return out;
}
