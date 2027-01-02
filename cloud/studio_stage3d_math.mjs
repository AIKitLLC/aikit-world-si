/**
 * Pure zero-import 3D geometry, camera, 14-bone rig projection, and Stage-3D constants leaf.
 * Keeps vector/projection math decoupled from Cloudflare R2, studio_store, and admin config.
 */

export const STAGE3D_SCHEMA = "stage3d.scene.v1";
export const STAGE3D_VIEWBOX_W = 360;
export const STAGE3D_VIEWBOX_H = 220;

export const ENV_PRESETS = Object.freeze(["cyber-sector-9", "rooftop-rain", "corridor-noir", "orbital-bay"]);
export const LENS_MM_OPTIONS = Object.freeze([18, 24, 35, 50, 85]);
export const TRANSITION_STYLES = Object.freeze(["cut", "pan", "push-in", "whip"]);
export const POSES = Object.freeze(["standing", "action", "duo", "distant", "hands", "closeup-visor", "crouch", "point"]);
export const EXPRESSIONS = Object.freeze(["neutral", "determined", "alert", "calm", "shock", "smirk", "focused"]);
export const PROP_KINDS = Object.freeze(["console", "tower", "oscilloscope", "crate", "pillar", "beacon", "rail", "holo-desk"]);
export const SFX_SAFE = Object.freeze({ x: 242, y: 184, w: 106, h: 24 });

export const ENV_DEFAULTS = Object.freeze({
  "cyber-sector-9": { keyHex: "#38bdf8", rimHex: "#f59e0b", ambientHex: "#0e1c24", sunAzimuthDeg: 38, sunElevationDeg: 28, fogDensity: 0.025 },
  "rooftop-rain": { keyHex: "#60a5fa", rimHex: "#14b8a6", ambientHex: "#0a1622", sunAzimuthDeg: 132, sunElevationDeg: 18, fogDensity: 0.04 },
  "corridor-noir": { keyHex: "#f59e0b", rimHex: "#ef4444", ambientHex: "#111318", sunAzimuthDeg: -45, sunElevationDeg: 22, fogDensity: 0.03 },
  "orbital-bay": { keyHex: "#e2e8f0", rimHex: "#0ea5e9", ambientHex: "#0b1220", sunAzimuthDeg: 75, sunElevationDeg: 42, fogDensity: 0.01 }
});

export const LENS_FOV_DEG = Object.freeze({ 18: 72, 24: 58, 35: 44, 50: 32, 85: 20 });

export const RIG_EDGES = Object.freeze([
  ["head", "neck"], ["neck", "chest"], ["chest", "hips"],
  ["chest", "l_shoulder"], ["l_shoulder", "l_elbow"], ["l_elbow", "l_hand"],
  ["chest", "r_shoulder"], ["r_shoulder", "r_elbow"], ["r_elbow", "r_hand"],
  ["hips", "l_knee"], ["l_knee", "l_foot"], ["hips", "r_knee"], ["r_knee", "r_foot"]
]);

export const BASE_RIG_LOCAL = Object.freeze({
  hips: [0, 0, 0.92], chest: [0, 0, 1.30], neck: [0, 0, 1.46], head: [0, 0, 1.63],
  l_shoulder: [0.20, 0, 1.38], l_elbow: [0.28, -0.05, 1.12], l_hand: [0.30, -0.14, 0.90],
  r_shoulder: [-0.20, 0, 1.38], r_elbow: [-0.28, -0.05, 1.12], r_hand: [-0.30, -0.14, 0.90],
  l_knee: [0.11, -0.02, 0.48], l_foot: [0.12, 0.0, 0.04], r_knee: [-0.11, -0.02, 0.48], r_foot: [-0.12, 0.0, 0.04]
});

const BASE_RIG_ENTRIES = Object.freeze(Object.entries(BASE_RIG_LOCAL));
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

const ACTION_OFFSETS = Object.freeze({
  l_elbow: [0.34, -0.22, 1.24], l_hand: [0.46, -0.45, 1.38],
  r_elbow: [-0.30, 0.14, 1.18], r_hand: [-0.26, 0.25, 0.96],
  l_knee: [0.16, -0.18, 0.44], r_knee: [-0.14, 0.18, 0.46]
});
const POINT_OFFSETS = Object.freeze({ r_elbow: [-0.22, -0.28, 1.32], r_hand: [-0.14, -0.56, 1.38] });
const CROUCH_OFFSETS = Object.freeze({
  hips: [0, 0.08, 0.62], chest: [0, -0.12, 0.98], neck: [0, -0.18, 1.14],
  head: [0, -0.22, 1.30], l_shoulder: [0.20, -0.12, 1.06], r_shoulder: [-0.20, -0.12, 1.06]
});
const EMPTY_OFFSETS = Object.freeze({});

export const r3 = (n) => Math.round(n * 1000) / 1000;
export const clampNum = (raw, min, max, fb) => (Number.isFinite(Number(raw)) ? Math.max(min, Math.min(max, Number(raw))) : fb);
export const hexOrFallback = (raw, fallback = "#0f766e") => (HEX_RE.test(String(raw ?? "")) ? String(raw) : fallback);

export const vSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const vDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const vNorm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export const overlapArea = (a, b) => {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  return x1 > x0 && y1 > y0 ? (x1 - x0) * (y1 - y0) : 0;
};

export function parseLensMm(raw, fb = 35) {
  const num = typeof raw === "string" ? parseInt(raw.replace(/[^0-9]/g, ""), 10) : Math.round(Number(raw));
  if (LENS_MM_OPTIONS.includes(num)) return num;
  if (!Number.isFinite(num)) return fb;
  return LENS_MM_OPTIONS.reduce((best, cur) => (Math.abs(cur - num) < Math.abs(best - num) ? cur : best), fb);
}

export function pipeIdent(raw, fb) {
  const s = String(raw || "").toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 28);
  return !s || /^[0-9]/.test(s) ? fb : s;
}

export function defaultCameraForLens(lensMm, pose, idx) {
  const fovDeg = LENS_FOV_DEG[lensMm] || 44;
  if (pose === "closeup-visor" || lensMm === 85) return { pos: [0.15, -2.55, 1.56], target: [0.05, 0, 1.52], fovDeg, rollDeg: 0 };
  if (lensMm === 18) return { pos: [-0.9, -5.8, 1.2], target: [0, 0.3, 1.15], fovDeg, rollDeg: idx % 2 ? 2 : -2 };
  if (lensMm === 24) return { pos: [0.6, -5.0, 1.45], target: [0, 0.1, 1.15], fovDeg, rollDeg: 0 };
  if (lensMm === 50) return { pos: [-0.35, -3.55, 1.48], target: [0, 0, 1.3], fovDeg, rollDeg: 0 };
  return { pos: [0.25, -4.3, 1.42], target: [0, 0, 1.2], fovDeg, rollDeg: 0 };
}

export function posedJointOffsets(pose) {
  if (pose === "action") return ACTION_OFFSETS;
  if (pose === "point" || pose === "hands") return POINT_OFFSETS;
  if (pose === "crouch") return CROUCH_OFFSETS;
  return EMPTY_OFFSETS;
}

export function pipePoseFor(pose) {
  if (pose === "action") return `hips=(0, 0, 22), spine=(10, 0, 0), arm_l=(0, -40, 0), forearm_l=(20, -48, 0), arm_r=(0, 28, 0), forearm_r=(18, 22, 0)`;
  if (pose === "point" || pose === "hands") return `hips=(0, 0, 10), spine=(4, 0, 0), arm_r=(65, 0, 0), forearm_r=(20, 0, 0), arm_l=(0, -18, 0)`;
  if (pose === "crouch") return `hips=(14, 0, 12), spine=(16, 0, 0), arm_l=(0, -28, 0), arm_r=(0, 28, 0), thigh_l=(-38, 0, 0), thigh_r=(-38, 0, 0), shin_l=(46, 0, 0), shin_r=(46, 0, 0)`;
  return `hips=(0, 0, 14), spine=(4, 0, 0), arm_l=(0, -22, 0), forearm_l=(20, -30, 0), arm_r=(0, 18, 0), forearm_r=(10, 12, 0)`;
}

const isFiniteVec3 = (v) =>
  Array.isArray(v) && v.length === 3 &&
  typeof v[0] === "number" && Number.isFinite(v[0]) &&
  typeof v[1] === "number" && Number.isFinite(v[1]) &&
  typeof v[2] === "number" && Number.isFinite(v[2]);

export function projectStageKeypoints2d(stage3d, panelIndex = 1, width = STAGE3D_VIEWBOX_W, height = STAGE3D_VIEWBOX_H, options = {}) {
  const w = Math.max(64, Math.min(2048, Math.round(Number(width) || STAGE3D_VIEWBOX_W)));
  const h = Math.max(64, Math.min(2048, Math.round(Number(height) || STAGE3D_VIEWBOX_H)));
  const panels = Array.isArray(stage3d?.panels) ? stage3d.panels : [];
  const p = panels.find((x) => Number(x.panelIndex) === Number(panelIndex)) || panels[0];
  if (!p) return { width: w, height: h, actors: [], propBboxes: [], safeBubbleBands: [{ x: 10, y: 10, w: Math.round(w * 0.6), h: 48, score: 9600 }] };

  const poseTrack = options?.poseTrack || p.poseTrack || null;
  const frameIdx = Math.max(0, Math.trunc(Number(options?.frameIndex ?? 0) || 0));
  const trackFrame = poseTrack && Array.isArray(poseTrack.frames) && poseTrack.frames.length > 0
    ? poseTrack.frames[Math.min(frameIdx, poseTrack.frames.length - 1)]
    : null;

  const camPos = p.camera?.pos || [0, -4.3, 1.42];
  const target = p.camera?.target || [0, 0, 1.2];
  const fovRad = (clampNum(p.camera?.fovDeg, 12, 110, 44) * Math.PI) / 180;
  const rollRad = (clampNum(p.camera?.rollDeg, -45, 45, 0) * Math.PI) / 180;
  const cx = camPos[0], cy0 = camPos[1], cz = camPos[2];
  const fwd = vNorm([target[0] - cx, target[1] - cy0, target[2] - cz]);
  const fx = fwd[0], fy0 = fwd[1], fz = fwd[2];
  const bRight = vNorm(vCross(fwd, Math.abs(fz) > 0.98 ? [0, 1, 0] : [0, 0, 1]));
  const bUp = vCross(bRight, fwd);
  const cr = Math.cos(rollRad), sr = Math.sin(rollRad);
  const rx = bRight[0] * cr + bUp[0] * sr, ry = bRight[1] * cr + bUp[1] * sr, rz = bRight[2] * cr + bUp[2] * sr;
  const ux = bUp[0] * cr - bRight[0] * sr, uy = bUp[1] * cr - bRight[1] * sr, uz = bUp[2] * cr - bRight[2] * sr;
  const halfW = w / 2, halfH = h / 2;
  const fy = halfH / Math.tan(fovRad / 2);

  const srcActors = p.actors || [];
  const actors = new Array(srcActors.length);
  const propBboxes = [];
  for (let ai = 0; ai < srcActors.length; ai++) {
    const a = srcActors[ai];
    const yaw = (Number(a.yawDeg || 0) * Math.PI) / 180, cy = Math.cos(yaw), sy = Math.sin(yaw);
    const sc = clampNum(a.scale, 0.4, 2.5, 1), ap = a.pos || [0, 0, 0];
    const actorPoseFrame = a.poseFrame || (ai === 0 ? trackFrame : null);
    const over = actorPoseFrame?.bones ? actorPoseFrame.bones : posedJointOffsets(a.pose);
    const apx = ap[0], apy = ap[1], apz = ap[2];
    const bones = {};
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let bi = 0; bi < BASE_RIG_ENTRIES.length; bi++) {
      const entry = BASE_RIG_ENTRIES[bi];
      const bName = entry[0];
      const rawBone = over && typeof over === "object" ? over[bName] : null;
      const validPoseBone = Boolean(actorPoseFrame?.bones && isFiniteVec3(rawBone));
      const lp = validPoseBone
        ? [clampNum(rawBone[0], -50, 50, entry[1][0]), clampNum(rawBone[1], -50, 50, entry[1][1]), clampNum(rawBone[2], -50, 50, entry[1][2])]
        : (isFiniteVec3(rawBone) ? rawBone : entry[1]);
      const useSc = validPoseBone ? 1 : sc;
      const dx = (lp[0] * cy - lp[1] * sy) * useSc + apx - cx;
      const dy = (lp[0] * sy + lp[1] * cy) * useSc + apy - cy0;
      const dz = lp[2] * useSc + apz - cz;
      const zCam = Math.max(0.1, dx * fx + dy * fy0 + dz * fz);
      const px = Math.round(halfW + ((dx * rx + dy * ry + dz * rz) / zCam) * fy);
      const py = Math.round(halfH - ((dx * ux + dy * uy + dz * uz) / zCam) * fy);
      bones[bName] = [px, py, r3(zCam)];
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    let propBbox = null;
    const rawBob = actorPoseFrame?.prop_pendulum?.bob_pos;
    if (isFiniteVec3(rawBob)) {
      const bp = [clampNum(rawBob[0], -50, 50, 0), clampNum(rawBob[1], -50, 50, 0), clampNum(rawBob[2], -50, 50, 0)];
      const dx = (bp[0] * cy - bp[1] * sy) + apx - cx;
      const dy = (bp[0] * sy + bp[1] * cy) + apy - cy0;
      const dz = bp[2] + apz - cz;
      const zCam = Math.max(0.1, dx * fx + dy * fy0 + dz * fz);
      const px = Math.round(halfW + ((dx * rx + dy * ry + dz * rz) / zCam) * fy);
      const py = Math.round(halfH - ((dx * ux + dy * uy + dz * uz) / zCam) * fy);
      const pr = Math.max(10, Math.round((0.14 * sc / zCam) * fy));
      propBbox = {
        x: Math.max(0, Math.min(w - pr * 2, px - pr)),
        y: Math.max(0, Math.min(h - pr * 2, py - pr)),
        w: Math.round(pr * 2),
        h: Math.round(pr * 2)
      };
      propBboxes.push(propBbox);
    }
    const hh = Math.max(12, Math.round((0.17 * sc / bones.head[2]) * fy));
    const hx = Math.max(0, Math.min(w - hh * 2, bones.head[0] - hh));
    const hy = Math.max(0, Math.min(h - hh * 2, bones.head[1] - hh));
    const bx = Math.max(0, minX - 10), by = Math.max(0, Math.min(minY, hy));
    const edges = new Array(RIG_EDGES.length);
    for (let ei = 0; ei < RIG_EDGES.length; ei++) edges[ei] = [RIG_EDGES[ei][0], RIG_EDGES[ei][1]];
    actors[ai] = {
      characterId: a.characterId, name: a.name, primaryHex: hexOrFallback(a.primaryHex, "#0f766e"),
      headBbox: { x: Math.round(hx), y: Math.round(hy), w: Math.round(hh * 2), h: Math.round(hh * 2) },
      bodyBbox: { x: Math.round(bx), y: Math.round(by), w: Math.round(Math.max(12, Math.min(w - bx, maxX - minX + 20))), h: Math.round(Math.max(16, Math.min(h - by, maxY - by + 10))) },
      ...(propBbox ? { propBbox } : {}),
      bones, edges
    };
  }

  const sfxScaled = { x: Math.round((SFX_SAFE.x / STAGE3D_VIEWBOX_W) * w), y: Math.round((SFX_SAFE.y / STAGE3D_VIEWBOX_H) * h), w: Math.round((SFX_SAFE.w / STAGE3D_VIEWBOX_W) * w), h: Math.round((SFX_SAFE.h / STAGE3D_VIEWBOX_H) * h) };
  const slots = [
    { x: 10, y: 8, w: Math.round(w * 0.46), h: Math.round(h * 0.22), bias: 9600 },
    { x: Math.round(w * 0.52), y: 8, w: Math.round(w * 0.45), h: Math.round(h * 0.22), bias: 9400 },
    { x: 10, y: 8, w: Math.round(w * 0.68), h: Math.round(h * 0.20), bias: 9100 },
    { x: 10, y: Math.round(h * 0.34), w: Math.round(w * 0.36), h: Math.round(h * 0.22), bias: 8500 },
    { x: Math.round(w * 0.61), y: Math.round(h * 0.34), w: Math.round(w * 0.36), h: Math.round(h * 0.22), bias: 8400 },
    { x: 10, y: Math.round(h * 0.72), w: Math.round(w * 0.54), h: Math.round(h * 0.22), bias: 8200 }
  ];
  const safeBubbleBands = new Array(slots.length);
  for (let si = 0; si < slots.length; si++) {
    const s = slots[si];
    const area = Math.max(1, s.w * s.h);
    let headP = 0, bodyP = 0, propP = 0;
    for (let ai = 0; ai < actors.length; ai++) {
      headP += overlapArea(s, actors[ai].headBbox) / area;
      bodyP += overlapArea(s, actors[ai].bodyBbox) / area;
    }
    for (let pi = 0; pi < propBboxes.length; pi++) {
      propP += overlapArea(s, propBboxes[pi]) / area;
    }
    const sfxP = overlapArea(s, sfxScaled) / area;
    safeBubbleBands[si] = { x: s.x, y: s.y, w: s.w, h: s.h, score: Math.max(0, Math.min(10000, Math.round(s.bias - headP * 9000 - bodyP * 2200 - propP * 7500 - sfxP * 5000))) };
  }
  safeBubbleBands.sort((a, b) => b.score - a.score);
  return { width: w, height: h, actors, ...(propBboxes.length > 0 ? { propBboxes } : {}), safeBubbleBands };
}
