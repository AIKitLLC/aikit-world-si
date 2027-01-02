/**
 * Pure zero-import, zero-Buffer 14-Bone Physics Pose & Secondary-Motion Solver
 * (`stage3d.pose14.v1`) for Cloudflare Workers, MCP 2026-07-28, and Stage-3D `.pipe`.
 * Parity kernel for Pure-Alien leaf `wasm/ops/pose14_solver.aln`.
 */

export const POSE14_SCHEMA = "stage3d.pose14.v1";
export const CORE_PRINCIPLES_REF = "AIKitLLC/lumilink-be#8033";
export const POSE14_PRESETS = Object.freeze([
  "walk_cycle",
  "lantern_swing",
  "front_kick_impact",
  "idle_breathe"
]);
export const MAX_FPS = 60;
export const MAX_FRAMES = 360;

export const BONE_NAMES_14 = Object.freeze([
  "hips", "chest", "neck", "head",
  "l_shoulder", "l_elbow", "l_hand",
  "r_shoulder", "r_elbow", "r_hand",
  "l_knee", "l_foot", "r_knee", "r_foot"
]);

export const ROM_LIMITS_14 = Object.freeze({
  hips:       Object.freeze({ pitch: [-30, 45],  yaw: [-45, 45],   roll: [-25, 25] }),
  chest:      Object.freeze({ pitch: [-25, 40],  yaw: [-40, 40],   roll: [-25, 25] }),
  neck:       Object.freeze({ pitch: [-35, 45],  yaw: [-65, 65],   roll: [-35, 35] }),
  head:       Object.freeze({ pitch: [-40, 45],  yaw: [-75, 75],   roll: [-35, 35] }),
  l_shoulder: Object.freeze({ pitch: [-60, 170], yaw: [-45, 130],  roll: [-30, 165] }),
  l_elbow:    Object.freeze({ pitch: [0, 145],   yaw: [0, 0],      roll: [-10, 10] }),
  l_hand:     Object.freeze({ pitch: [-70, 75],  yaw: [-25, 35],   roll: [-80, 80] }),
  r_shoulder: Object.freeze({ pitch: [-60, 170], yaw: [-130, 45],  roll: [-165, 30] }),
  r_elbow:    Object.freeze({ pitch: [0, 145],   yaw: [0, 0],      roll: [-10, 10] }),
  r_hand:     Object.freeze({ pitch: [-70, 75],  yaw: [-35, 25],   roll: [-80, 80] }),
  l_knee:     Object.freeze({ pitch: [0, 140],   yaw: [0, 0],      roll: [-5, 5] }),
  l_foot:     Object.freeze({ pitch: [-45, 25],  yaw: [-20, 20],   roll: [-25, 25] }),
  r_knee:     Object.freeze({ pitch: [0, 140],   yaw: [0, 0],      roll: [-5, 5] }),
  r_foot:     Object.freeze({ pitch: [-45, 25],  yaw: [-20, 20],   roll: [-25, 25] })
});

const TE = new TextEncoder();
const TWO_PI = Math.PI * 2;
const RAD2DEG = 180 / Math.PI;
const DEG2RAD = Math.PI / 180;
const r4 = (n) => Math.round(n * 10000) / 10000;
const r3 = (n) => Math.round(n * 1000) / 1000;
const isFin = (v) => typeof v === "number" && Number.isFinite(v);
const clamp = (v, lo, hi) => (!isFin(v) ? lo : v < lo ? lo : v > hi ? hi : v);

function poseErr(code, message, status = 400) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  err.details = { errorCode: code, corePrinciplesRef: CORE_PRINCIPLES_REF };
  return err;
}

function v3Dist(a, b) {
  const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function pointSegDist3(p, a, b) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const l2 = abx * abx + aby * aby + abz * abz;
  if (l2 <= 1e-12) return v3Dist(p, a);
  const rawT = ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby + (p[2] - a[2]) * abz) / l2;
  const t = rawT < 0 ? 0 : rawT > 1 ? 1 : rawT;
  const dx = p[0] - (a[0] + abx * t), dy = p[1] - (a[1] + aby * t), dz = p[2] - (a[2] + abz * t);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

const ROM_LIST = Object.freeze(BONE_NAMES_14.map((k) => ROM_LIMITS_14[k]));

function romObj(lim, p, y, r) {
  return {
    pitch: r3(clamp(p, lim.pitch[0], lim.pitch[1])),
    yaw:   r3(clamp(y, lim.yaw[0], lim.yaw[1])),
    roll:  r3(clamp(r, lim.roll[0], lim.roll[1]))
  };
}

export function clampJointRom(joint, angles) {
  const lim = ROM_LIMITS_14[joint];
  if (!lim) return { pitch: 0, yaw: 0, roll: 0 };
  const p = isFin(angles?.pitch) ? angles.pitch : 0;
  const y = isFin(angles?.yaw) ? angles.yaw : 0;
  const r = isFin(angles?.roll) ? angles.roll : 0;
  return {
    pitch: r3(clamp(p, lim.pitch[0], lim.pitch[1])),
    yaw:   r3(clamp(y, lim.yaw[0], lim.yaw[1])),
    roll:  r3(clamp(r, lim.roll[0], lim.roll[1]))
  };
}

export function isJointInRom(joint, angles) {
  const lim = ROM_LIMITS_14[joint];
  if (!lim || !angles) return false;
  const { pitch, yaw, roll } = angles;
  return isFin(pitch) && isFin(yaw) && isFin(roll) &&
    pitch >= lim.pitch[0] - 1e-6 && pitch <= lim.pitch[1] + 1e-6 &&
    yaw >= lim.yaw[0] - 1e-6 && yaw <= lim.yaw[1] + 1e-6 &&
    roll >= lim.roll[0] - 1e-6 && roll <= lim.roll[1] + 1e-6;
}

function solveTwoBoneIkRaw(hx, hy, hz, tx, ty, tz, l1, l2, bx, by, bz) {
  const vx = tx - hx, vy = ty - hy, vz = tz - hz;
  const rawD = Math.sqrt(vx * vx + vy * vy + vz * vz);
  const minD = Math.abs(l1 - l2) + 1e-4;
  const maxD = l1 + l2 - 1e-4;
  const d = rawD < minD ? minD : rawD > maxD ? maxD : rawD;
  const ux = rawD > 1e-6 ? vx / rawD : 0;
  const uy = rawD > 1e-6 ? vy / rawD : 0;
  const uz = rawD > 1e-6 ? vz / rawD : -1;

  const rawCosH = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  const cosH = rawCosH < -1 ? -1 : rawCosH > 1 ? 1 : rawCosH;
  const sinH = Math.sqrt(cosH * cosH >= 1 ? 0 : 1 - cosH * cosH);
  const rawCosK = (l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2);
  const cosK = rawCosK < -1 ? -1 : rawCosK > 1 ? 1 : rawCosK;
  const rawKneeDeg = (Math.PI - Math.acos(cosK)) * RAD2DEG;
  const kneeDeg = rawKneeDeg < 0 ? 0 : rawKneeDeg > 140 ? 140 : rawKneeDeg;

  const dotB = bx * ux + by * uy + bz * uz;
  let px = bx - dotB * ux, py = by - dotB * uy, pz = bz - dotB * uz;
  const pLen = Math.sqrt(px * px + py * py + pz * pz);
  if (pLen > 1e-6) { px /= pLen; py /= pLen; pz /= pLen; }
  else { px = 0; py = -1; pz = 0; }

  const along = l1 * cosH, perp = l1 * sinH;
  const knee = [
    r4(hx + ux * along + px * perp),
    r4(hy + uy * along + py * perp),
    r4(hz + uz * along + pz * perp)
  ];
  const ankle = rawD <= maxD
    ? [r4(tx), r4(ty), r4(tz)]
    : [r4(hx + ux * maxD), r4(hy + uy * maxD), r4(hz + uz * maxD)];
  return { knee, ankle, kneeDeg: r3(kneeDeg), reachClamped: rawD > maxD };
}

/**
 * Analytic Law-of-Cosines 2-bone IK solver pinning ankle to ankleTarget within reach.
 */
export function solveTwoBoneIk(hip, ankleTarget, l1, l2, bendDir = [0, -1, 0]) {
  if (!Array.isArray(hip) || hip.length !== 3 || !isFin(hip[0]) || !isFin(hip[1]) || !isFin(hip[2]) ||
      !Array.isArray(ankleTarget) || ankleTarget.length !== 3 || !isFin(ankleTarget[0]) || !isFin(ankleTarget[1]) || !isFin(ankleTarget[2]) ||
      !Array.isArray(bendDir) || bendDir.length !== 3 || !isFin(bendDir[0]) || !isFin(bendDir[1]) || !isFin(bendDir[2]) ||
      !isFin(l1) || !isFin(l2) || l1 <= 0 || l2 <= 0) {
    throw poseErr("POSE14_INVALID_IK", "solveTwoBoneIk requires finite 3D vectors and positive l1, l2");
  }
  return solveTwoBoneIkRaw(hip[0], hip[1], hip[2], ankleTarget[0], ankleTarget[1], ankleTarget[2], l1, l2, bendDir[0], bendDir[1], bendDir[2]);
}

// Pure-JS sync SHA-256 over Uint8Array (zero Node Buffer calls — Cloudflare Worker safe)
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

const SHA256_W = new Uint32Array(64);
let _shaScratch = new Uint8Array(0);
let _shaView = null;

function ensureShaScratch(padLen) {
  if (_shaScratch.length < padLen) {
    _shaScratch = new Uint8Array(padLen);
    _shaView = new DataView(_shaScratch.buffer);
  }
  return _shaScratch;
}

function sha256HexSyncInPlace(byteLen) {
  const bitLen = byteLen * 8;
  const padLen = (byteLen + 9 + 63) & ~63;
  const buf = _shaScratch;
  buf[byteLen] = 0x80;
  buf.fill(0, byteLen + 1, padLen - 8);
  const view = _shaView;
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = SHA256_W;
  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => x.toString(16).padStart(8, "0")).join("");
}

function digestPoseTrack(headerStr, frames, pipeSnippets) {
  const headBytes = TE.encode(headerStr);
  const pipeText = pipeSnippets.map((s) => s.pipe).join("\n");
  const pipeBytes = TE.encode(pipeText);
  // Fold each frame's full 14-bone positions + 14-bone angles + pendulum into 16 deterministic bytes, then SHA-256.
  const kinBytesLen = frames.length * 16;
  const totalLen = headBytes.length + kinBytesLen + pipeBytes.length;
  const padLen = (totalLen + 9 + 63) & ~63;
  const out = ensureShaScratch(padLen);
  out.set(headBytes, 0);
  const dv = _shaView;
  let off = headBytes.length;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const fb = f.bones, fa = f.angles;
    let h1 = (0x811c9dc5 ^ i) >>> 0;
    let h2 = (0x9e3779b9 + i * 2654435761) >>> 0;
    let h3 = 0x85ebca6b;
    let h4 = 0xc2b2ae35;
    for (let j = 0; j < 14; j++) {
      const bn = BONE_NAMES_14[j];
      const bp = fb[bn];
      const ba = fa[bn];
      h1 = Math.imul(h1 ^ ((bp[0] * 10000) | 0), 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ ((bp[1] * 10000) | 0), 0x01000193) >>> 0;
      h3 = Math.imul(h3 ^ ((bp[2] * 10000) | 0), 0x01000193) >>> 0;
      h4 = Math.imul(h4 ^ (((ba.pitch * 1000) | 0) ^ (((ba.yaw * 1000) | 0) << 11) ^ (((ba.roll * 1000) | 0) << 21)), 0x01000193) >>> 0;
    }
    const p = f.prop_pendulum;
    h1 = Math.imul(h1 ^ ((p.theta_rad * 10000) | 0), 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ((p.omega_rad_s * 10000) | 0), 0x01000193) >>> 0;
    h3 = Math.imul(h3 ^ ((p.bob_pos[1] * 10000) | 0), 0x01000193) >>> 0;
    h4 = Math.imul(h4 ^ ((p.bob_pos[2] * 10000) | 0), 0x01000193) >>> 0;
    dv.setUint32(off, h1, true);
    dv.setUint32(off + 4, h2, true);
    dv.setUint32(off + 8, h3, true);
    dv.setUint32(off + 12, h4, true);
    off += 16;
  }
  out.set(pipeBytes, off);
  return sha256HexSyncInPlace(totalLen);
}

function stepPendulumSub(state, aHand, lengthM, damping, dt, substeps = 4) {
  let th = state.theta, om = state.omega;
  const subDt = dt / substeps;
  for (let s = 0; s < substeps; s++) {
    const acc = -(9.81 / lengthM) * Math.sin(th) - damping * om - (aHand / lengthM) * Math.cos(th);
    om = clamp(om + acc * subDt, -25, 25);
    th = clamp(th + om * subDt, -1.45, 1.45);
  }
  return { theta: th, omega: om };
}

function buildArmBones(chestPos, cC, sC, sc, sideSign, shPitch, elPitch) {
  const sx = sideSign * 0.21 * sc;
  const sh = [r4(chestPos[0] + sx * cC), r4(chestPos[1] + sx * sC), r4(chestPos[2] + 0.08 * sc)];
  const uLen = 0.28 * sc, fLen = 0.25 * sc;
  const sp = shPitch * DEG2RAD, ep = (shPitch + elPitch) * DEG2RAD;
  const elX = sideSign * 0.06 * sc, elY = -Math.sin(sp) * uLen;
  const el = [r4(sh[0] + elX * cC - elY * sC), r4(sh[1] + elX * sC + elY * cC), r4(sh[2] - Math.cos(sp) * uLen)];
  const haX = sideSign * 0.04 * sc, haY = -Math.sin(ep) * fLen;
  const ha = [r4(el[0] + haX * cC - haY * sC), r4(el[1] + haX * sC + haY * cC), r4(el[2] - Math.cos(ep) * fLen)];
  return [sh, el, ha];
}

function buildSkeletonFrame(preset, idx, frameCount, fps, sc, impactFrame) {
  const u = idx / frameCount;
  const armDelay = 3;
  const uArm = ((idx - armDelay + frameCount) % frameCount) / frameCount;
  const ang = TWO_PI * u;
  const angArm = TWO_PI * uArm;
  const l1 = 0.45 * sc, l2 = 0.45 * sc;

  let hipPos = [0, 0, 0.85 * sc];
  let hipYaw = 0, hipPitch = 0, hipRoll = 0;
  let chestYaw = 0, chestPitch = 0, chestRoll = 0;
  let lFootTgt = [0.11 * sc, 0, 0], rFootTgt = [-0.11 * sc, 0, 0];
  let plantedFoot = "both";
  let lArmPitch = 8, rArmPitch = 8, lElbowPitch = 22, rElbowPitch = 22;
  let propAnchor = "r_hand";

  if (preset === "walk_cycle") {
    const sw = Math.sin(ang);
    hipPos = [0.025 * sw * sc, 0.02 * sw * sc, (0.84 + 0.02 * Math.abs(sw)) * sc];
    hipYaw = 14 * sw;
    hipRoll = 3.5 * sw;
    chestYaw = -hipYaw * 0.72;
    chestPitch = 4 + 1.5 * Math.cos(ang * 2);
    chestRoll = -hipRoll * 0.5;
    if (u < 0.5) {
      plantedFoot = "l_foot";
      const s = u * 2, sq = Math.sin(Math.PI * s) ** 2;
      lFootTgt = [0.11 * sc, 0, 0];
      rFootTgt = [-0.11 * sc, -0.18 * sq * sc, 0.14 * sq * sc];
    } else {
      plantedFoot = "r_foot";
      const s = (u - 0.5) * 2, sq = Math.sin(Math.PI * s) ** 2;
      lFootTgt = [0.11 * sc, -0.18 * sq * sc, 0.14 * sq * sc];
      rFootTgt = [-0.11 * sc, 0, 0];
    }
    const armSw = Math.sin(angArm);
    lArmPitch = 8 + 18 * armSw;
    rArmPitch = 8 - 18 * armSw;
    lElbowPitch = 22 + 10 * Math.max(0, armSw);
    rElbowPitch = 22 + 10 * Math.max(0, -armSw);
  } else if (preset === "lantern_swing") {
    const sw = Math.sin(ang);
    hipPos = [0.03 * sw * sc, 0, (0.85 + 0.01 * Math.cos(ang * 2)) * sc];
    hipYaw = 18 * sw;
    chestYaw = -hipYaw * 0.65;
    chestPitch = 5;
    plantedFoot = "both";
    const armSw = Math.sin(angArm);
    rArmPitch = 48 + 38 * armSw;
    rElbowPitch = 34 + 14 * Math.sin(angArm - 0.4);
    lArmPitch = 10 - 12 * armSw;
    lElbowPitch = 20;
    propAnchor = "r_hand";
  } else if (preset === "front_kick_impact") {
    plantedFoot = "l_foot";
    const span = Math.max(4, Math.round(fps * 0.35));
    const dtF = idx - impactFrame;
    const bell = Math.exp(-(dtF * dtF) / (2 * (span * 0.42) ** 2));
    const armBell = Math.exp(-((dtF - armDelay) ** 2) / (2 * (span * 0.42) ** 2));
    hipPos = [0.06 * bell * sc, 0.05 * bell * sc, (0.85 - 0.05 * bell) * sc];
    hipYaw = 24 * bell;
    hipPitch = -10 * bell;
    chestYaw = -hipYaw * 0.7;
    chestPitch = -8 * bell;
    lFootTgt = [0.11 * sc, 0, 0];
    rFootTgt = [-0.11 * sc, -0.68 * bell * sc, 0.72 * bell * sc];
    lArmPitch = 20 + 42 * armBell;
    rArmPitch = 16 - 24 * armBell;
    lElbowPitch = 28 + 26 * armBell;
    rElbowPitch = 26 + 18 * armBell;
    propAnchor = "l_hand";
  } else {
    // idle_breathe
    const br = Math.sin(ang);
    hipPos = [0.008 * br * sc, 0, (0.85 + 0.008 * br) * sc];
    hipYaw = 3.5 * br;
    chestYaw = -hipYaw * 0.6;
    chestPitch = 2 + 2.5 * br;
    plantedFoot = "both";
    const armBr = Math.sin(angArm);
    lArmPitch = 6 + 4 * armBr;
    rArmPitch = 6 - 4 * armBr;
    lElbowPitch = 18 + 3 * armBr;
    rElbowPitch = 18 - 3 * armBr;
  }

  const hipsA = romObj(ROM_LIST[0], hipPitch, hipYaw, hipRoll);
  const chestA = romObj(ROM_LIST[1], chestPitch, chestYaw, chestRoll);
  const lShA = romObj(ROM_LIST[4], lArmPitch, 12, 14);
  const lElA = romObj(ROM_LIST[5], lElbowPitch, 0, 0);
  const rShA = romObj(ROM_LIST[7], rArmPitch, -12, -14);
  const rElA = romObj(ROM_LIST[8], rElbowPitch, 0, 0);

  const hipRad = hipsA.yaw * DEG2RAD;
  const cH = Math.cos(hipRad), sH = Math.sin(hipRad);
  const chestRad = (hipsA.yaw + chestA.yaw) * DEG2RAD;
  const cC = Math.cos(chestRad), sC = Math.sin(chestRad);
  const hipOff = 0.11 * sc;
  const ikL = solveTwoBoneIkRaw(hipPos[0] + hipOff * cH, hipPos[1] + hipOff * sH, hipPos[2], lFootTgt[0], lFootTgt[1], lFootTgt[2], l1, l2, 0, -1, 0);
  const ikR = solveTwoBoneIkRaw(hipPos[0] - hipOff * cH, hipPos[1] - hipOff * sH, hipPos[2], rFootTgt[0], rFootTgt[1], rFootTgt[2], l1, l2, 0, -1, 0);

  const angles = {
    hips: hipsA,
    chest: chestA,
    neck: romObj(ROM_LIST[2], -chestPitch * 0.35, -chestYaw * 0.45, 0),
    head: romObj(ROM_LIST[3], -chestPitch * 0.25, -chestYaw * 0.35, 0),
    l_shoulder: lShA,
    l_elbow: lElA,
    l_hand: romObj(ROM_LIST[6], -lElbowPitch * 0.2, 0, 0),
    r_shoulder: rShA,
    r_elbow: rElA,
    r_hand: romObj(ROM_LIST[9], -rElbowPitch * 0.2, 0, 0),
    l_knee: romObj(ROM_LIST[10], ikL.kneeDeg, 0, 0),
    l_foot: romObj(ROM_LIST[11], -ikL.kneeDeg * 0.22, 0, 0),
    r_knee: romObj(ROM_LIST[12], ikR.kneeDeg, 0, 0),
    r_foot: romObj(ROM_LIST[13], -ikR.kneeDeg * 0.22, 0, 0)
  };

  const chestPos = [r4(hipPos[0]), r4(hipPos[1] + Math.sin(chestA.pitch * DEG2RAD) * 0.08 * sc), r4(hipPos[2] + 0.38 * sc)];
  const neckPos = [r4(chestPos[0]), r4(chestPos[1]), r4(chestPos[2] + 0.16 * sc)];
  const headPos = [r4(neckPos[0]), r4(neckPos[1] - 0.01 * sc), r4(neckPos[2] + 0.17 * sc)];
  const [lSh, lEl, lHa] = buildArmBones(chestPos, cC, sC, sc, 1, lShA.pitch, lElA.pitch);
  const [rSh, rEl, rHa] = buildArmBones(chestPos, cC, sC, sc, -1, rShA.pitch, rElA.pitch);

  const bones = {
    hips: [r4(hipPos[0]), r4(hipPos[1]), r4(hipPos[2])],
    chest: chestPos,
    neck: neckPos,
    head: headPos,
    l_shoulder: lSh, l_elbow: lEl, l_hand: lHa,
    r_shoulder: rSh, r_elbow: rEl, r_hand: rHa,
    l_knee: ikL.knee, l_foot: ikL.ankle,
    r_knee: ikR.knee, r_foot: ikR.ankle
  };
  return {
    frame: idx,
    t_s: r4(idx / fps),
    planted_foot: plantedFoot,
    impact_event: impactFrame >= 0 && idx === impactFrame,
    bones,
    angles,
    prop_pendulum: null
  };
}

/**
 * Deterministic 4-check motion auditor:
 * 1) sliding_feet_max_m  2) joint_pop_max_deg_per_frame
 * 3) clipping_pairs[]    4) loop_seam_delta_m  (+ ROM compliance)
 */
export function auditMotionTrack(frames, bounds = {}) {
  if (!Array.isArray(frames) || frames.length === 0) {
    throw poseErr("POSE14_EMPTY_TRACK", "auditMotionTrack requires a non-empty frames array");
  }
  const maxSlideM = isFin(bounds.maxSlide_m) ? bounds.maxSlide_m : 0.005;
  const maxPopDeg = isFin(bounds.maxJointPop_deg) ? bounds.maxJointPop_deg : 45.0;
  const maxSeamM = isFin(bounds.maxLoopSeam_m) ? bounds.maxLoopSeam_m : 0.01;
  const sc = isFin(bounds.scale) ? clamp(bounds.scale, 0.4, 2.5) : 1.0;
  const checkLoop = bounds.loop !== false;

  let slidingMax = 0;
  let jointPopMax = 0;
  let loopSeamDelta = 0;
  const clippingPairs = [];
  const romViolations = [];

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const b = f?.bones || {};
    const a = f?.angles || {};
    for (let j = 0; j < 14; j++) {
      const bn = BONE_NAMES_14[j];
      const ab = a[bn];
      if (ab) {
        const lim = ROM_LIST[j];
        const { pitch, yaw, roll } = ab;
        if (!(isFin(pitch) && isFin(yaw) && isFin(roll) &&
              pitch >= lim.pitch[0] - 1e-6 && pitch <= lim.pitch[1] + 1e-6 &&
              yaw >= lim.yaw[0] - 1e-6 && yaw <= lim.yaw[1] + 1e-6 &&
              roll >= lim.roll[0] - 1e-6 && roll <= lim.roll[1] + 1e-6)) {
          romViolations.push({ frame: i, bone: bn, angles: ab });
        }
      }
    }
    if (i > 0) {
      const prev = frames[i - 1];
      const pb = prev?.bones || {};
      const pa = prev?.angles || {};
      const checkFoot = (footKey) => {
        if (b[footKey] && pb[footKey]) {
          const d = v3Dist(b[footKey], pb[footKey]);
          const zPen = Math.abs(b[footKey][2]);
          if (d > slidingMax) slidingMax = d;
          if (zPen > slidingMax) slidingMax = zPen;
        }
      };
      if (prev.planted_foot === "both" || f.planted_foot === "both") {
        if ((prev.planted_foot === "both" || prev.planted_foot === "l_foot") &&
            (f.planted_foot === "both" || f.planted_foot === "l_foot")) checkFoot("l_foot");
        if ((prev.planted_foot === "both" || prev.planted_foot === "r_foot") &&
            (f.planted_foot === "both" || f.planted_foot === "r_foot")) checkFoot("r_foot");
      } else if (prev.planted_foot && prev.planted_foot === f.planted_foot) {
        checkFoot(f.planted_foot);
      }
      for (let j = 0; j < BONE_NAMES_14.length; j++) {
        const bn = BONE_NAMES_14[j];
        if (a[bn] && pa[bn]) {
          const dp = Math.abs(a[bn].pitch - pa[bn].pitch);
          const dy = Math.abs(a[bn].yaw - pa[bn].yaw);
          const dr = Math.abs(a[bn].roll - pa[bn].roll);
          const m = Math.max(dp, dy, dr);
          if (m > jointPopMax) jointPopMax = m;
        }
      }
    }
    // Capsule & body clipping checks
    if (b.hips && b.chest) {
      const torsoClear = 0.13 * sc;
      for (const limb of ["l_hand", "r_hand"]) {
        if (b[limb]) {
          const d = pointSegDist3(b[limb], b.hips, b.chest);
          if (d < torsoClear) clippingPairs.push({ frame: i, boneA: limb, boneB: "torso", dist_m: r4(d), minClearance_m: r4(torsoClear) });
        }
      }
      if (f.prop_pendulum?.bob_pos) {
        const bp = f.prop_pendulum.bob_pos;
        const dTorso = pointSegDist3(bp, b.hips, b.chest);
        if (dTorso < torsoClear) clippingPairs.push({ frame: i, boneA: "prop_pendulum", boneB: "torso", dist_m: r4(dTorso), minClearance_m: r4(torsoClear) });
        if (b.head) {
          const headClear = 0.12 * sc;
          const dHead = v3Dist(bp, b.head);
          if (dHead < headClear) clippingPairs.push({ frame: i, boneA: "prop_pendulum", boneB: "head", dist_m: r4(dHead), minClearance_m: r4(headClear) });
        }
      }
    }
    if (b.l_foot && b.r_foot) {
      const fClear = 0.08 * sc;
      const fd = v3Dist(b.l_foot, b.r_foot);
      if (fd < fClear) clippingPairs.push({ frame: i, boneA: "l_foot", boneB: "r_foot", dist_m: r4(fd), minClearance_m: r4(fClear) });
    }
  }

  if (checkLoop && frames.length >= 2) {
    const f0 = frames[0].bones || {};
    const fN = frames[frames.length - 1].bones || {};
    const fPrev = frames.length >= 3 ? (frames[frames.length - 2].bones || {}) : null;
    for (let j = 0; j < BONE_NAMES_14.length; j++) {
      const bn = BONE_NAMES_14[j];
      if (f0[bn] && fN[bn]) {
        const pred = fPrev && fPrev[bn]
          ? [2 * fN[bn][0] - fPrev[bn][0], 2 * fN[bn][1] - fPrev[bn][1], 2 * fN[bn][2] - fPrev[bn][2]]
          : fN[bn];
        const d = v3Dist(f0[bn], pred);
        if (d > loopSeamDelta) loopSeamDelta = d;
      }
    }
  }

  const footOk = slidingMax <= maxSlideM;
  const popOk = jointPopMax <= maxPopDeg;
  const clipOk = clippingPairs.length === 0;
  const seamOk = !checkLoop || loopSeamDelta <= maxSeamM;
  const romOk = romViolations.length === 0;
  const pass = footOk && popOk && clipOk && seamOk && romOk;
  return {
    pass,
    status_en: pass ? "PASS: zero foot slide, ROM clamped, zero clipping, smooth loop seam" : "FAIL: motion physics violation detected",
    status_vi: pass ? "DAT: khong truot chan, khop trong ROM, khong xuyen than, vong lap muot" : "KHONG DAT: phat hien loi vat ly chuyen dong",
    sliding_feet_max_m: r4(slidingMax),
    joint_pop_max_deg_per_frame: r3(jointPopMax),
    clipping_pairs: clippingPairs,
    loop_seam_delta_m: r4(loopSeamDelta),
    rom_violations: romViolations,
    checks: { foot_slide: footOk, joint_pop: popOk, clipping: clipOk, loop_seam: seamOk, rom: romOk }
  };
}

export function compilePosePipeSnippet(frame, actorId = "actor_0", scale = 1.0) {
  const a = frame.angles;
  const [hx, hy, hz] = frame.bones.hips;
  const p = frame.prop_pendulum;
  const lines = [
    `# pose14 t=${frame.t_s}s frame=${frame.frame} planted=${frame.planted_foot}${frame.impact_event ? " IMPACT" : ""}`,
    `_rig_${actorId} = skeleton("biped", ${r3(1.72 * scale)})`,
    `_pose_${actorId}_f${frame.frame} = pose(_rig_${actorId}, hips=(${a.hips.pitch}, ${a.hips.roll}, ${a.hips.yaw}), spine=(${a.chest.pitch}, ${a.chest.roll}, ${a.chest.yaw}), head=(${a.head.pitch}, ${a.head.roll}, ${a.head.yaw}), arm_l=(${a.l_shoulder.pitch}, ${a.l_shoulder.roll}, ${a.l_shoulder.yaw}), forearm_l=(${a.l_elbow.pitch}, 0, 0), arm_r=(${a.r_shoulder.pitch}, ${a.r_shoulder.roll}, ${a.r_shoulder.yaw}), forearm_r=(${a.r_elbow.pitch}, 0, 0), shin_l=(${a.l_knee.pitch}, 0, 0), shin_r=(${a.r_knee.pitch}, 0, 0), move=(${r3(hx)}, ${r3(hy)}, ${r3(hz - 0.85 * scale)}))`
  ];
  if (p) {
    const [ax, ay, az] = p.anchor_pos;
    const [bx, by, bz] = p.bob_pos;
    lines.push(
      `prop_cord_f${frame.frame} = tube([(${r3(ax)},${r3(ay)},${r3(az)}),(${r3(bx)},${r3(by)},${r3(bz)})], [0.008,0.008]) | mat("steel", color="#94a3b8", roughness=0.4)`,
      `prop_lantern_f${frame.frame} = sphere(${r3(0.085 * scale)}, at=(${r3(bx)},${r3(by)},${r3(bz)})) | mat("neon", color="#f59e0b", emissive="#f59e0b", emission=4.5)`
    );
  }
  return lines.join("\n");
}

export function evaluatePoseTrack(spec = {}, fpsArg, frameCountArg) {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    throw poseErr("POSE14_INVALID_SPEC", "Pose solver spec must be a JSON object");
  }
  const preset = spec.preset === undefined ? "walk_cycle" : String(spec.preset);
  if (!POSE14_PRESETS.includes(preset)) {
    throw poseErr("POSE14_UNKNOWN_PRESET", `Unsupported preset '${preset}'. Allowed: ${POSE14_PRESETS.join(", ")}`);
  }
  const rawFps = fpsArg !== undefined ? fpsArg : (spec.fps ?? 30);
  const fps = Number(rawFps);
  if (!Number.isInteger(fps) || fps < 1 || fps > MAX_FPS) {
    throw poseErr("POSE14_INVALID_FPS", `fps must be an integer in 1..${MAX_FPS}`);
  }
  const rawScale = spec.scale ?? 1.0;
  const scale = Number(rawScale);
  if (!isFin(scale) || scale < 0.4 || scale > 2.5) {
    throw poseErr("POSE14_INVALID_SCALE", "scale must be a finite number in [0.4, 2.5]");
  }
  const rawPropLen = spec.prop_length_m ?? 0.45;
  const propLengthM = Number(rawPropLen);
  if (!isFin(propLengthM) || propLengthM < 0.1 || propLengthM > 2.5) {
    throw poseErr("POSE14_INVALID_PROP_LENGTH", "prop_length_m must be a finite number in [0.1, 2.5]");
  }
  const defaultDur = preset === "front_kick_impact" ? 1.5 : 2.0;
  const durationS = spec.duration_s !== undefined ? Number(spec.duration_s) : defaultDur;
  if (!isFin(durationS) || durationS <= 0 || durationS > 12) {
    throw poseErr("POSE14_INVALID_DURATION", "duration_s must be a finite number in (0, 12]");
  }
  const frameCount = frameCountArg !== undefined
    ? Number(frameCountArg)
    : (spec.frameCount !== undefined ? Number(spec.frameCount) : Math.round(durationS * fps));
  if (!Number.isInteger(frameCount) || frameCount < 4 || frameCount > MAX_FRAMES) {
    throw poseErr("POSE14_INVALID_FRAME_COUNT", `frameCount must be an integer in 4..${MAX_FRAMES}`);
  }
  const loop = spec.loop !== undefined ? Boolean(spec.loop) : (preset === "walk_cycle" || preset === "idle_breathe");
  let impactFrame = -1;
  if (spec.impact_t_s !== undefined) {
    const it = Number(spec.impact_t_s);
    if (!isFin(it) || it < 0) throw poseErr("POSE14_INVALID_IMPACT_TIME", "impact_t_s must be a finite number >= 0");
    impactFrame = Math.min(frameCount - 1, Math.max(0, Math.round(it * fps)));
  } else if (preset === "front_kick_impact") {
    impactFrame = Math.min(frameCount - 1, Math.max(0, Math.round(0.65 * fps)));
  }

  const propAnchorBone = preset === "front_kick_impact" ? "l_hand" : "r_hand";
  const frames = new Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    frames[i] = buildSkeletonFrame(preset, i, frameCount, fps, scale, impactFrame);
  }

  // Compute hand acceleration along forward (-Y) axis and integrate damped pendulum ODE
  const dt = 1 / fps;
  const damping = 1.8;
  const handY = new Float64Array(frameCount);
  const handAcc = new Float64Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    handY[i] = frames[i].bones[propAnchorBone][1];
  }
  for (let i = 0; i < frameCount; i++) {
    const prevIdx = loop ? (i - 1 + frameCount) % frameCount : Math.max(0, i - 1);
    const nextIdx = loop ? (i + 1) % frameCount : Math.min(frameCount - 1, i + 1);
    handAcc[i] = (handY[nextIdx] - 2 * handY[i] + handY[prevIdx]) / (dt * dt);
  }

  // Warmup one cycle for seamless looping pendulum
  let pend = { theta: 0, omega: 0 };
  if (loop) {
    for (let i = 0; i < frameCount; i++) {
      pend = stepPendulumSub(pend, handAcc[i], propLengthM, damping, dt);
    }
  }
  let handTurnFrame = -1, handMaxAbsY = -1;
  for (let i = 0; i < frameCount; i++) {
    const ay = Math.abs(handY[i]);
    if (ay > handMaxAbsY) { handMaxAbsY = ay; handTurnFrame = i; }
  }
  for (let i = 0; i < frameCount; i++) {
    pend = stepPendulumSub(pend, handAcc[i], propLengthM, damping, dt);
    const rf = frames[i];
    const anchorPos = rf.bones[propAnchorBone];
    const sinTh = Math.sin(pend.theta), cosTh = Math.cos(pend.theta);
    rf.prop_pendulum = {
      anchor_bone: propAnchorBone,
      anchor_pos: anchorPos,
      bob_pos: [
        r4(anchorPos[0] + sinTh * 0.12 * propLengthM),
        r4(anchorPos[1] + sinTh * propLengthM),
        r4(Math.max(0.05, anchorPos[2] - cosTh * propLengthM))
      ],
      length_m: r3(propLengthM),
      theta_rad: r4(pend.theta),
      theta_deg: r3(pend.theta * RAD2DEG),
      omega_rad_s: r4(pend.omega),
      a_hand_m_s2: r3(handAcc[i])
    };
  }

  // Measure pendulum peak lag after hand reversal (first local peak after handTurnFrame)
  let pendPeakFrame = handTurnFrame;
  let pendPeakAbs = -1;
  const searchEnd = Math.min(frameCount, handTurnFrame + Math.max(8, Math.round(fps * 0.6)));
  for (let i = handTurnFrame; i < searchEnd; i++) {
    const at = Math.abs(frames[i].prop_pendulum.theta_rad);
    if (at > pendPeakAbs) { pendPeakAbs = at; pendPeakFrame = i; }
  }
  const propPeakLagFrames = Math.max(0, pendPeakFrame - handTurnFrame);

  const audit = auditMotionTrack(frames, { loop, scale });
  const keyIndices = [...new Set([0, Math.floor(frameCount / 3), impactFrame >= 0 ? impactFrame : Math.floor(frameCount / 2), frameCount - 1])].sort((a, b) => a - b);
  const pipeSnippets = spec.include_pipe === false
    ? []
    : keyIndices.map((ki) => ({ frame: ki, t_s: frames[ki].t_s, pipe: compilePosePipeSnippet(frames[ki], "actor_0", scale) }));

  const headerStr = `${POSE14_SCHEMA}|${preset}|${fps}|${frameCount}|${r3(scale)}|${loop ? 1 : 0}|${r3(propLengthM)}|${impactFrame}|${propPeakLagFrames}|${audit.pass ? 1 : 0}|${audit.sliding_feet_max_m}|${audit.joint_pop_max_deg_per_frame}|${audit.loop_seam_delta_m}`;
  const digestSha256 = digestPoseTrack(headerStr, frames, pipeSnippets);
  return {
    schema: POSE14_SCHEMA,
    preset,
    fps,
    frameCount,
    duration_s: r4(frameCount / fps),
    scale: r3(scale),
    loop,
    prop_length_m: r3(propLengthM),
    impact_frame: impactFrame,
    prop_peak_lag_frames: propPeakLagFrames,
    frames,
    audit,
    pipe_snippets: pipeSnippets,
    digestSha256,
    corePrinciples: {
      ref: CORE_PRINCIPLES_REF,
      doctrine: "WHY-First + SKY",
      deterministic: true,
      zeroGpu: true,
      pureAlienLeaf: "wasm/ops/pose14_solver.aln"
    }
  };
}
