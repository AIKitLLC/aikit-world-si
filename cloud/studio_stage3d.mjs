/**
 * Stage-3D Scene IR (`stage3d.scene.v1`), deterministic pinhole 14-bone projection,
 * `bob-alien` `.pipe` compiler, 2-pass Diffusion Enhance Plan builder, keyframe capture,
 * and ADX machine-readable discovery manifest for AIKit Comic Studio.
 */

import { getAdminConfig } from "./studio_admin_config.mjs";
import { getStudioEpisode, putStudioEpisodeLww } from "./studio_store.mjs";
import {
  assertSafeId, hasTraversalSequence, httpError, safeHex, sanitizeObject,
  stripBidiAndControls, SVG_VIEWBOX_H, SVG_VIEWBOX_W
} from "./studio_validators.mjs";

const STAGE3D_SCHEMA = "stage3d.scene.v1";
const STAGE3D_PREFIX = "studio/stage3d/";
const ENV_PRESETS = Object.freeze(["cyber-sector-9", "rooftop-rain", "corridor-noir", "orbital-bay"]);
const LENS_MM_OPTIONS = Object.freeze([18, 24, 35, 50, 85]);
const TRANSITION_STYLES = Object.freeze(["cut", "pan", "push-in", "whip"]);
const POSES = Object.freeze(["standing", "action", "duo", "distant", "hands", "closeup-visor", "crouch", "point"]);
const EXPRESSIONS = Object.freeze(["neutral", "determined", "alert", "calm", "shock", "smirk", "focused"]);
const PROP_KINDS = Object.freeze(["console", "tower", "oscilloscope", "crate", "pillar", "beacon", "rail", "holo-desk"]);
const SECRET_KEYS = new Set(["apikey", "api_key", "byokey", "byo_key", "secret", "token", "password", "authorization"]);
const SFX_SAFE = Object.freeze({ x: 242, y: 184, w: 106, h: 24 });
const MAX_DATA_URL_LEN = 512 * 1024;
const stage3dKey = (epId) => `${STAGE3D_PREFIX}${assertSafeId(epId, "episodeId")}.json`;

const ENV_DEFAULTS = Object.freeze({
  "cyber-sector-9": { keyHex: "#38bdf8", rimHex: "#f59e0b", ambientHex: "#0e1c24", sunAzimuthDeg: 38, sunElevationDeg: 28, fogDensity: 0.025 },
  "rooftop-rain": { keyHex: "#60a5fa", rimHex: "#14b8a6", ambientHex: "#0a1622", sunAzimuthDeg: 132, sunElevationDeg: 18, fogDensity: 0.04 },
  "corridor-noir": { keyHex: "#f59e0b", rimHex: "#ef4444", ambientHex: "#111318", sunAzimuthDeg: -45, sunElevationDeg: 22, fogDensity: 0.03 },
  "orbital-bay": { keyHex: "#e2e8f0", rimHex: "#0ea5e9", ambientHex: "#0b1220", sunAzimuthDeg: 75, sunElevationDeg: 42, fogDensity: 0.01 }
});
const LENS_FOV_DEG = Object.freeze({ 18: 72, 24: 58, 35: 44, 50: 32, 85: 20 });
const RIG_EDGES = Object.freeze([
  ["head", "neck"], ["neck", "chest"], ["chest", "hips"],
  ["chest", "l_shoulder"], ["l_shoulder", "l_elbow"], ["l_elbow", "l_hand"],
  ["chest", "r_shoulder"], ["r_shoulder", "r_elbow"], ["r_elbow", "r_hand"],
  ["hips", "l_knee"], ["l_knee", "l_foot"], ["hips", "r_knee"], ["r_knee", "r_foot"]
]);
const BASE_RIG_LOCAL = Object.freeze({
  hips: [0, 0, 0.92], chest: [0, 0, 1.30], neck: [0, 0, 1.46], head: [0, 0, 1.63],
  l_shoulder: [0.20, 0, 1.38], l_elbow: [0.28, -0.05, 1.12], l_hand: [0.30, -0.14, 0.90],
  r_shoulder: [-0.20, 0, 1.38], r_elbow: [-0.28, -0.05, 1.12], r_hand: [-0.30, -0.14, 0.90],
  l_knee: [0.11, -0.02, 0.48], l_foot: [0.12, 0.0, 0.04], r_knee: [-0.11, -0.02, 0.48], r_foot: [-0.12, 0.0, 0.04]
});

const r3 = (n) => Math.round(n * 1000) / 1000;
const clampNum = (raw, min, max, fb) => (Number.isFinite(Number(raw)) ? Math.max(min, Math.min(max, Number(raw))) : fb);
const cleanStr = (raw, maxLen, fb = "") => (raw === undefined || raw === null ? fb : stripBidiAndControls(String(raw)).trim().slice(0, maxLen));
const cleanVec3 = (raw, fb, min = -100, max = 100) =>
  Array.isArray(raw) && raw.length === 3
    ? [r3(clampNum(raw[0], min, max, fb[0])), r3(clampNum(raw[1], min, max, fb[1])), r3(clampNum(raw[2], min, max, fb[2]))]
    : [...fb];

function stripSecretsDeep(v) {
  if (Array.isArray(v)) return v.map(stripSecretsDeep);
  if (!v || typeof v !== "object") return v;
  const out = {};
  for (const [k, val] of Object.entries(v)) if (!SECRET_KEYS.has(k.toLowerCase())) out[k] = stripSecretsDeep(val);
  return out;
}

function safeStageAssetUrl(raw, allowSvgData = false) {
  if (raw === undefined || raw === null || raw === "") return "";
  const s = stripBidiAndControls(String(raw)).trim();
  if (!s || s.length > MAX_DATA_URL_LEN) return "";
  if (/^\/v1\/studio\/assets\/[0-9a-f]{64}$/i.test(s)) return s;
  if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(s)) return s;
  if (allowSvgData && /^data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+$/i.test(s)) return s;
  if (/^https:\/\/[A-Za-z0-9.-]+(?::\d+)?\/[^\s"'<>\\]*$/i.test(s)) {
    try { const u = new URL(s); if (u.protocol === "https:" && !u.username && !u.password && !hasTraversalSequence(u.pathname)) return s; } catch { return ""; }
  }
  return "";
}

function parseLensMm(raw, fb = 35) {
  const num = typeof raw === "string" ? parseInt(raw.replace(/[^0-9]/g, ""), 10) : Math.round(Number(raw));
  if (LENS_MM_OPTIONS.includes(num)) return num;
  if (!Number.isFinite(num)) return fb;
  return LENS_MM_OPTIONS.reduce((best, cur) => (Math.abs(cur - num) < Math.abs(best - num) ? cur : best), fb);
}

function pipeIdent(raw, fb) {
  const s = String(raw || "").toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 28);
  return !s || /^[0-9]/.test(s) ? fb : s;
}

const vSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vNorm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

function defaultActorsForPanel(episode, panel, idx) {
  const chars = Array.isArray(episode?.characters) && episode.characters.length > 0
    ? episode.characters : [{ characterId: "char-lead", name: "Lead", primaryHex: "#0f766e", secondaryHex: "#ccfbf1" }];
  const pose = POSES.includes(panel?.layers?.character?.pose) ? panel.layers.character.pose : "standing";
  const count = pose === "duo" && chars.length > 1 ? 2 : Math.min(2, chars.length);
  return Array.from({ length: count }, (_, i) => ({
    characterId: cleanStr(chars[i].characterId, 64, `char-${i + 1}`),
    name: cleanStr(chars[i].name, 64, `Actor ${i + 1}`),
    primaryHex: safeHex(chars[i].primaryHex, i === 0 ? "#0f766e" : "#d97706"),
    secondaryHex: safeHex(chars[i].secondaryHex, i === 0 ? "#ccfbf1" : "#fef3c7"),
    pose, expression: i === 0 ? "determined" : "alert",
    pos: [r3(count === 1 ? (idx % 2 === 0 ? -0.15 : 0.15) : (i === 0 ? -0.85 : 0.85)), r3(count === 1 ? 0 : (i === 0 ? 0.1 : -0.15)), 0],
    yawDeg: count === 1 ? (idx % 2 === 0 ? 8 : -10) : (i === 0 ? 22 : -28), scale: 1
  }));
}

function defaultCameraForLens(lensMm, pose, idx) {
  const fovDeg = LENS_FOV_DEG[lensMm] || 44;
  if (pose === "closeup-visor" || lensMm === 85) return { pos: [0.15, -2.55, 1.56], target: [0.05, 0, 1.52], fovDeg, rollDeg: 0 };
  if (lensMm === 18) return { pos: [-0.9, -5.8, 1.2], target: [0, 0.3, 1.15], fovDeg, rollDeg: idx % 2 ? 2 : -2 };
  if (lensMm === 24) return { pos: [0.6, -5.0, 1.45], target: [0, 0.1, 1.15], fovDeg, rollDeg: 0 };
  if (lensMm === 50) return { pos: [-0.35, -3.55, 1.48], target: [0, 0, 1.3], fovDeg, rollDeg: 0 };
  return { pos: [0.25, -4.3, 1.42], target: [0, 0, 1.2], fovDeg, rollDeg: 0 };
}

export function createDefaultStage3d(episode) {
  const ep = episode && typeof episode === "object" ? episode : {};
  const settingLower = String(ep.world?.setting || "").toLowerCase();
  const envPreset = settingLower.includes("rooftop") || settingLower.includes("rain") ? "rooftop-rain"
    : settingLower.includes("orbit") || settingLower.includes("bay") ? "orbital-bay"
    : settingLower.includes("corridor") || settingLower.includes("noir") ? "corridor-noir" : "cyber-sector-9";
  const srcPanels = Array.isArray(ep.panels) && ep.panels.length > 0 ? ep.panels : [{ panelIndex: 1, lens: "35mm" }];
  const transitions = ["cut", "push-in", "pan", "whip"];
  const panels = srcPanels.slice(0, 24).map((p, idx) => {
    const panelIndex = Math.max(1, Math.min(24, Math.trunc(Number(p.panelIndex) || idx + 1)));
    const lensMm = parseLensMm(p.lens, idx === 0 ? 24 : 35);
    const actors = defaultActorsForPanel(ep, p, idx);
    const kind = PROP_KINDS.includes(p?.layers?.prop?.propType) ? p.layers.prop.propType : "console";
    return {
      panelIndex, lensMm, camera: defaultCameraForLens(lensMm, actors[0]?.pose || "standing", idx),
      transitionStyle: transitions[idx % transitions.length], actors,
      props: [
        { id: `prop-p${panelIndex}-1`, kind, pos: [1.55, 0.85, 0], yawDeg: -18, scale: 1, hex: "#334155" },
        { id: `prop-p${panelIndex}-2`, kind: "pillar", pos: [-2.1, 2.2, 0], yawDeg: 0, scale: 1, hex: "#1e293b" }
      ],
      passes: { flatAlbedo: true, depth: true, normal: true, partIdMask: true, lineart: true, keypoints2d: true },
      renderedAssets: {}, enhancedAssetUrl: ""
    };
  });
  return {
    schema: STAGE3D_SCHEMA, episodeId: cleanStr(ep.episodeId, 64, "cyber-lotus-ep01"),
    version: 1, updatedAt: new Date().toISOString(), envPreset, lighting: { ...ENV_DEFAULTS[envPreset] }, panels
  };
}

export function normalizeStage3d(raw, episode) {
  const def = createDefaultStage3d(episode);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw httpError("Stage-3D body must be a JSON object", 400);
  const clean = stripSecretsDeep(sanitizeObject(raw));
  const envPreset = ENV_PRESETS.includes(clean.envPreset) ? clean.envPreset : def.envPreset;
  const bl = ENV_DEFAULTS[envPreset];
  const rl = clean.lighting && typeof clean.lighting === "object" && !Array.isArray(clean.lighting) ? clean.lighting : {};
  const lighting = {
    keyHex: safeHex(rl.keyHex, bl.keyHex), rimHex: safeHex(rl.rimHex, bl.rimHex), ambientHex: safeHex(rl.ambientHex, bl.ambientHex),
    sunAzimuthDeg: r3(clampNum(rl.sunAzimuthDeg, -180, 180, bl.sunAzimuthDeg)),
    sunElevationDeg: r3(clampNum(rl.sunElevationDeg, 2, 88, bl.sunElevationDeg)),
    fogDensity: r3(clampNum(rl.fogDensity, 0, 0.5, bl.fogDensity))
  };
  const defByIdx = new Map(def.panels.map((p) => [p.panelIndex, p]));
  const srcPanels = Array.isArray(clean.panels) && clean.panels.length > 0 ? clean.panels.slice(0, 24) : def.panels;
  const byIdx = new Map();
  for (let i = 0; i < srcPanels.length; i++) {
    const sp = srcPanels[i] && typeof srcPanels[i] === "object" ? srcPanels[i] : {};
    const panelIndex = Math.max(1, Math.min(24, Math.trunc(Number(sp.panelIndex) || i + 1)));
    const bp = defByIdx.get(panelIndex) || def.panels[0];
    const lensMm = parseLensMm(sp.lensMm ?? sp.lens, bp.lensMm);
    const rc = sp.camera && typeof sp.camera === "object" ? sp.camera : {};
    const camera = {
      pos: cleanVec3(rc.pos, bp.camera.pos, -60, 60), target: cleanVec3(rc.target, bp.camera.target, -60, 60),
      fovDeg: r3(clampNum(rc.fovDeg, 12, 110, LENS_FOV_DEG[lensMm] || bp.camera.fovDeg)),
      rollDeg: r3(clampNum(rc.rollDeg, -45, 45, bp.camera.rollDeg))
    };
    const actors = (Array.isArray(sp.actors) ? sp.actors.slice(0, 8) : bp.actors).map((a, ai) => {
      const ba = bp.actors[ai] || bp.actors[0] || { characterId: `char-${ai + 1}`, name: `Actor ${ai + 1}`, primaryHex: "#0f766e", secondaryHex: "#ccfbf1", pos: [ai * 0.9 - 0.4, 0, 0] };
      const ra = a && typeof a === "object" ? a : {};
      return {
        characterId: cleanStr(ra.characterId, 64, ba.characterId), name: cleanStr(ra.name, 64, ba.name),
        primaryHex: safeHex(ra.primaryHex, ba.primaryHex), secondaryHex: safeHex(ra.secondaryHex, ba.secondaryHex),
        pose: POSES.includes(ra.pose) ? ra.pose : "standing", expression: EXPRESSIONS.includes(ra.expression) ? ra.expression : "determined",
        pos: cleanVec3(ra.pos, ba.pos, -30, 30), yawDeg: r3(clampNum(ra.yawDeg, -180, 180, ba.yawDeg || 0)), scale: r3(clampNum(ra.scale, 0.4, 2.5, ba.scale || 1))
      };
    });
    const props = (Array.isArray(sp.props) ? sp.props.slice(0, 16) : bp.props).map((pr, pi) => {
      const rpr = pr && typeof pr === "object" ? pr : {};
      return {
        id: cleanStr(rpr.id, 64, `prop-p${panelIndex}-${pi + 1}`), kind: PROP_KINDS.includes(rpr.kind) ? rpr.kind : "console",
        pos: cleanVec3(rpr.pos, [1.5 + pi * 0.6, 1.0, 0], -30, 30), yawDeg: r3(clampNum(rpr.yawDeg, -180, 180, 0)),
        scale: r3(clampNum(rpr.scale, 0.25, 4.0, 1)), hex: safeHex(rpr.hex, "#334155")
      };
    });
    const rp = sp.passes && typeof sp.passes === "object" ? sp.passes : {};
    const passes = {
      flatAlbedo: rp.flatAlbedo !== false, depth: rp.depth !== false, normal: rp.normal !== false,
      partIdMask: rp.partIdMask !== false, lineart: rp.lineart !== false, keypoints2d: rp.keypoints2d !== false
    };
    const renderedAssets = {};
    if (sp.renderedAssets && typeof sp.renderedAssets === "object" && !Array.isArray(sp.renderedAssets)) {
      for (const [k, v] of Object.entries(sp.renderedAssets)) {
        const ck = cleanStr(k, 40, "");
        const url = ck ? safeStageAssetUrl(v, ck === "lineartSvg" || ck === "lineart") : "";
        if (url) renderedAssets[ck] = url;
      }
    }
    byIdx.set(panelIndex, {
      panelIndex, lensMm, camera, transitionStyle: TRANSITION_STYLES.includes(sp.transitionStyle) ? sp.transitionStyle : bp.transitionStyle,
      actors, props, passes, renderedAssets, enhancedAssetUrl: safeStageAssetUrl(sp.enhancedAssetUrl, false)
    });
  }
  for (const dp of def.panels) if (!byIdx.has(dp.panelIndex)) byIdx.set(dp.panelIndex, dp);
  return {
    schema: STAGE3D_SCHEMA, episodeId: assertSafeId(clean.episodeId || def.episodeId, "episodeId"),
    version: 1, updatedAt: new Date().toISOString(), envPreset, lighting,
    panels: [...byIdx.values()].sort((a, b) => a.panelIndex - b.panelIndex)
  };
}

export async function getStage3d(r2Bucket, epId, episode) {
  const safeId = assertSafeId(epId, "episodeId");
  const item = r2Bucket ? await r2Bucket.get(stage3dKey(safeId)) : null;
  if (!item) return { source: "defaults", key: stage3dKey(safeId), stage3d: createDefaultStage3d(episode) };
  try { return { source: "r2", key: stage3dKey(safeId), stage3d: normalizeStage3d(JSON.parse(await item.text()), episode) }; }
  catch { return { source: "defaults_recovered", key: stage3dKey(safeId), stage3d: createDefaultStage3d(episode) }; }
}

export async function putStage3d(r2Bucket, epId, body, episode) {
  const safeId = assertSafeId(epId, "episodeId");
  const stage3d = normalizeStage3d({ ...body, episodeId: safeId }, episode);
  if (r2Bucket) await r2Bucket.put(stage3dKey(safeId), JSON.stringify(stage3d, null, 2), { httpMetadata: { contentType: "application/json; charset=utf-8" } });
  return { source: r2Bucket ? "r2" : "memory", key: stage3dKey(safeId), stage3d };
}

function posedJointOffsets(pose) {
  if (pose === "action") return { l_elbow: [0.34, -0.22, 1.24], l_hand: [0.46, -0.45, 1.38], r_elbow: [-0.30, 0.14, 1.18], r_hand: [-0.26, 0.25, 0.96], l_knee: [0.16, -0.18, 0.44], r_knee: [-0.14, 0.18, 0.46] };
  if (pose === "point" || pose === "hands") return { r_elbow: [-0.22, -0.28, 1.32], r_hand: [-0.14, -0.56, 1.38] };
  if (pose === "crouch") return { hips: [0, 0.08, 0.62], chest: [0, -0.12, 0.98], neck: [0, -0.18, 1.14], head: [0, -0.22, 1.30], l_shoulder: [0.20, -0.12, 1.06], r_shoulder: [-0.20, -0.12, 1.06] };
  return {};
}

const overlapArea = (a, b) => {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  return x1 > x0 && y1 > y0 ? (x1 - x0) * (y1 - y0) : 0;
};

export function projectStageKeypoints2d(stage3d, panelIndex = 1, width = SVG_VIEWBOX_W, height = SVG_VIEWBOX_H) {
  const w = Math.max(64, Math.min(2048, Math.round(Number(width) || SVG_VIEWBOX_W)));
  const h = Math.max(64, Math.min(2048, Math.round(Number(height) || SVG_VIEWBOX_H)));
  const panels = Array.isArray(stage3d?.panels) ? stage3d.panels : [];
  const p = panels.find((x) => Number(x.panelIndex) === Number(panelIndex)) || panels[0];
  if (!p) return { width: w, height: h, actors: [], safeBubbleBands: [{ x: 10, y: 10, w: Math.round(w * 0.6), h: 48, score: 9600 }] };

  const camPos = p.camera?.pos || [0, -4.3, 1.42];
  const target = p.camera?.target || [0, 0, 1.2];
  const fovRad = (clampNum(p.camera?.fovDeg, 12, 110, 44) * Math.PI) / 180;
  const rollRad = (clampNum(p.camera?.rollDeg, -45, 45, 0) * Math.PI) / 180;
  const fwd = vNorm(vSub(target, camPos));
  const bRight = vNorm(vCross(fwd, Math.abs(fwd[2]) > 0.98 ? [0, 1, 0] : [0, 0, 1]));
  const bUp = vCross(bRight, fwd);
  const cr = Math.cos(rollRad), sr = Math.sin(rollRad);
  const right = [bRight[0] * cr + bUp[0] * sr, bRight[1] * cr + bUp[1] * sr, bRight[2] * cr + bUp[2] * sr];
  const up = [bUp[0] * cr - bRight[0] * sr, bUp[1] * cr - bRight[1] * sr, bUp[2] * cr - bRight[2] * sr];
  const fy = (h / 2) / Math.tan(fovRad / 2);

  const projPt = (pt) => {
    const d = vSub(pt, camPos);
    const zCam = Math.max(0.1, vDot(d, fwd));
    return [Math.round(w / 2 + (vDot(d, right) / zCam) * fy), Math.round(h / 2 - (vDot(d, up) / zCam) * fy), r3(zCam)];
  };

  const actors = (p.actors || []).map((a) => {
    const yaw = (Number(a.yawDeg || 0) * Math.PI) / 180, cy = Math.cos(yaw), sy = Math.sin(yaw);
    const sc = clampNum(a.scale, 0.4, 2.5, 1), ap = a.pos || [0, 0, 0], over = posedJointOffsets(a.pose);
    const bones = {};
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [bName, basePt] of Object.entries(BASE_RIG_LOCAL)) {
      const lp = over[bName] || basePt;
      const pt = projPt([(lp[0] * cy - lp[1] * sy) * sc + ap[0], (lp[0] * sy + lp[1] * cy) * sc + ap[1], lp[2] * sc + ap[2]]);
      bones[bName] = pt;
      minX = Math.min(minX, pt[0]); maxX = Math.max(maxX, pt[0]); minY = Math.min(minY, pt[1]); maxY = Math.max(maxY, pt[1]);
    }
    const hh = Math.max(12, Math.round((0.17 * sc / bones.head[2]) * fy));
    const hx = Math.max(0, Math.min(w - hh * 2, bones.head[0] - hh));
    const hy = Math.max(0, Math.min(h - hh * 2, bones.head[1] - hh));
    const bx = Math.max(0, minX - 10), by = Math.max(0, Math.min(minY, hy));
    return {
      characterId: a.characterId, name: a.name, primaryHex: safeHex(a.primaryHex, "#0f766e"),
      headBbox: { x: Math.round(hx), y: Math.round(hy), w: Math.round(hh * 2), h: Math.round(hh * 2) },
      bodyBbox: { x: Math.round(bx), y: Math.round(by), w: Math.round(Math.max(12, Math.min(w - bx, maxX - minX + 20))), h: Math.round(Math.max(16, Math.min(h - by, maxY - by + 10))) },
      bones, edges: RIG_EDGES.map(([u, v]) => [u, v])
    };
  });

  const sfxScaled = { x: Math.round((SFX_SAFE.x / SVG_VIEWBOX_W) * w), y: Math.round((SFX_SAFE.y / SVG_VIEWBOX_H) * h), w: Math.round((SFX_SAFE.w / SVG_VIEWBOX_W) * w), h: Math.round((SFX_SAFE.h / SVG_VIEWBOX_H) * h) };
  const slots = [
    { x: 10, y: 8, w: Math.round(w * 0.46), h: Math.round(h * 0.22), bias: 9600 },
    { x: Math.round(w * 0.52), y: 8, w: Math.round(w * 0.45), h: Math.round(h * 0.22), bias: 9400 },
    { x: 10, y: 8, w: Math.round(w * 0.68), h: Math.round(h * 0.20), bias: 9100 },
    { x: 10, y: Math.round(h * 0.34), w: Math.round(w * 0.36), h: Math.round(h * 0.22), bias: 8500 },
    { x: Math.round(w * 0.61), y: Math.round(h * 0.34), w: Math.round(w * 0.36), h: Math.round(h * 0.22), bias: 8400 },
    { x: 10, y: Math.round(h * 0.72), w: Math.round(w * 0.54), h: Math.round(h * 0.22), bias: 8200 }
  ];
  const safeBubbleBands = slots.map((s) => {
    const area = Math.max(1, s.w * s.h);
    let headP = 0, bodyP = 0;
    for (const act of actors) { headP += overlapArea(s, act.headBbox) / area; bodyP += overlapArea(s, act.bodyBbox) / area; }
    const sfxP = overlapArea(s, sfxScaled) / area;
    return { x: s.x, y: s.y, w: s.w, h: s.h, score: Math.max(0, Math.min(10000, Math.round(s.bias - headP * 9000 - bodyP * 2200 - sfxP * 5000))) };
  }).sort((a, b) => b.score - a.score);
  return { width: w, height: h, actors, safeBubbleBands };
}

function pipePoseFor(pose) {
  if (pose === "action") return `hips=(0, 0, 22), spine=(10, 0, 0), arm_l=(0, -40, 0), forearm_l=(20, -48, 0), arm_r=(0, 28, 0), forearm_r=(18, 22, 0)`;
  if (pose === "point" || pose === "hands") return `hips=(0, 0, 10), spine=(4, 0, 0), arm_r=(65, 0, 0), forearm_r=(20, 0, 0), arm_l=(0, -18, 0)`;
  if (pose === "crouch") return `hips=(14, 0, 12), spine=(16, 0, 0), arm_l=(0, -28, 0), arm_r=(0, 28, 0), thigh_l=(-38, 0, 0), thigh_r=(-38, 0, 0), shin_l=(46, 0, 0), shin_r=(46, 0, 0)`;
  return `hips=(0, 0, 14), spine=(4, 0, 0), arm_l=(0, -22, 0), forearm_l=(20, -30, 0), arm_r=(0, 18, 0), forearm_r=(10, 12, 0)`;
}

export function compileBobPipeScript(episode, stage3d, panelIndex = 1) {
  const panels = Array.isArray(stage3d?.panels) ? stage3d.panels : [];
  const p = panels.find((x) => Number(x.panelIndex) === Number(panelIndex)) || panels[0];
  if (!p) throw httpError(`Stage-3D panel ${panelIndex} not found`, 404);
  const envPreset = ENV_PRESETS.includes(stage3d.envPreset) ? stage3d.envPreset : "cyber-sector-9";
  const lgt = stage3d.lighting || ENV_DEFAULTS[envPreset];
  const fog = clampNum(lgt.fogDensity, 0, 0.25, 0.025);
  const lines = [
    `# AIKit Stage-3D -> bob-alien 1.3.1 .pipe (ep=${episode?.episodeId || stage3d.episodeId}, panel=${p.panelIndex}, env=${envPreset})`,
    `units("m")`,
    `ground_deck = box(22, 22, 0.08, z0=-0.085) | mat("concrete", color="${safeHex(lgt.ambientHex, "#18202c")}", roughness=0.45, wear=0.35)`,
    `stage_wall = box(18, 0.4, 6.2, at=(0, 6.8, 3.1)) | mat("concrete", color="#121826", roughness=0.88)`,
    `_half = join(tube([(0.1,0,0.9),(0.09,0,0.5),(0.09,0.01,0.05)], [0.09,0.065,0.05]), tube([(0.09,0.03,0.04),(0.09,-0.16,0.03)], [0.04,0.03]), tube([(0,0,1.35),(0.18,0,1.36),(0.34,0,1.14),(0.46,0,0.94)], [0.06,0.055,0.045,0.032]))`,
    `_biped = join(_half | mirror(x), tube([(0,0,0.84),(0,0,1.10),(0,0,1.36),(0,0,1.50)], [0.135,0.125,0.145,0.05]), sphere(0.108, at=(0,0,1.61))) | remesh(0.035)`
  ];
  (p.actors || []).forEach((a, i) => {
    const id = pipeIdent(`actor_${i}_${a.characterId}`, `actor_${i}`), sc = r3(clampNum(a.scale, 0.4, 2.5, 1));
    const [ax, ay, az] = a.pos || [0, 0, 0], yaw = r3(clampNum(a.yawDeg, -180, 180, 0));
    const pri = safeHex(a.primaryHex, "#00e5ff"), sec = safeHex(a.secondaryHex, "#ff3d81");
    lines.push(
      `_rig_${i} = skeleton("biped", ${r3(1.72 * sc)})`,
      `_pose_${i} = pose(_rig_${i}, ${pipePoseFor(a.pose)}, head=(0, 0, ${r3(clampNum(yaw * 0.25, -35, 35, 0))}), move=(${r3(ax)}, ${r3(ay)}, ${r3(az)}))`,
      `${id} = _biped | bind(_pose_${i}) | smooth(45) | mat("fabric", color="${pri}", roughness=0.48)`,
      `${id}_visor = box(${r3(0.15 * sc)}, ${r3(0.036 * sc)}, ${r3(0.042 * sc)}, at=(0, ${r3(-0.148 * sc)}, ${r3(1.62 * sc)})) | bind(_pose_${i}, "head") | mat("neon", color="${sec}", emissive="${sec}", emission=5.0)`
    );
  });
  (p.props || []).forEach((pr, i) => {
    const id = pipeIdent(`prop_${i}_${pr.kind}`, `prop_${i}`), sc = r3(clampNum(pr.scale, 0.25, 4.0, 1));
    const [px, py, pz] = pr.pos || [1.8, 1.4, 0], yaw = r3(clampNum(pr.yawDeg, -180, 180, 0)), col = safeHex(pr.hex, "#334155");
    if (pr.kind === "pillar" || pr.kind === "tower") lines.push(`${id} = box(${r3(0.8 * sc)}, ${r3(0.8 * sc)}, ${r3(4.6 * sc)}, z0=0) | bevel("vertical", 0.06, segs=2) | rot(0, 0, ${yaw}) | move(${r3(px)}, ${r3(py)}, ${r3(pz)}) | mat("steel", color="${col}", roughness=0.4)`);
    else if (pr.kind === "beacon") lines.push(`${id} = cyl(${r3(0.16 * sc)}, ${r3(1.4 * sc)}, z0=0) | rot(0, 0, ${yaw}) | move(${r3(px)}, ${r3(py)}, ${r3(pz)}) | mat("neon", color="${col}", emissive="${col}", emission=4.0)`);
    else lines.push(`${id} = box(${r3(1.1 * sc)}, ${r3(0.55 * sc)}, ${r3(0.95 * sc)}, z0=0) | rot(0, 0, ${yaw}) | move(${r3(px)}, ${r3(py)}, ${r3(pz)}) | mat("aluminum", color="${col}", roughness=0.35)`);
  });
  const cp = p.camera?.pos || [0.0, -4.6, 1.65], ct = p.camera?.target || [0.0, 0.4, 1.15];
  const fov = r3(clampNum(p.camera?.fovDeg, 12, 110, LENS_FOV_DEG[p.lensMm] || 44));
  lines.push(
    `world(top="${safeHex(lgt.ambientHex, "#0b1020")}", horizon="${safeHex(lgt.keyHex, "#1d1838")}", bottom="#080b12", strength=0.45, fog=${fog}, fog_color="${safeHex(lgt.ambientHex, "#12182b")}", fog_height=5.0)`,
    `light("area", at=(-3.2, -3.5, 4.2), look=(0.0, 0.2, 1.1), color="${safeHex(lgt.keyHex, "#00e5ff")}", power=900, size=1.8)`,
    `light("point", at=(2.8, 2.2, 2.9), color="${safeHex(lgt.rimHex, "#f59e0b")}", power=420)`,
    `camera((${r3(cp[0])}, ${r3(cp[1])}, ${r3(cp[2])}), (${r3(ct[0])}, ${r3(ct[1])}, ${r3(ct[2])}), fov=${fov})`,
    `render(size=(384, 256), spp=16, ground=false, tonemap="aces")`
  );
  return lines.join("\n") + "\n";
}

export function buildEnhancePlan(episode, stage3d, panelIndex = 1, adminConfig = null) {
  const panels = Array.isArray(stage3d?.panels) ? stage3d.panels : [];
  const p = panels.find((x) => Number(x.panelIndex) === Number(panelIndex)) || panels[0];
  if (!p) throw httpError(`Stage-3D panel ${panelIndex} not found`, 404);
  const enh = adminConfig?.enhancer || {}, epPanel = (episode?.panels || []).find((x) => Number(x.panelIndex) === Number(p.panelIndex));
  const kp = projectStageKeypoints2d(stage3d, p.panelIndex, SVG_VIEWBOX_W, SVG_VIEWBOX_H);
  const targetStyle = cleanStr(enh.targetStyle, 64, "cyberpunk-webtoon-cel");
  const actorDesc = (p.actors || []).map((a) => `${a.name} (${a.primaryHex}/${a.secondaryHex}, ${a.pose}, ${a.expression})`).join("; ");
  return {
    schema: "aikit.enhance-plan.v1", episodeId: episode?.episodeId || stage3d.episodeId, panelIndex: p.panelIndex,
    backend: cleanStr(enh.backend, 48, "liteca-wasm"), targetStyle,
    outputWidth: Math.round(clampNum(enh.outputWidth, 256, 2048, 768)), outputHeight: Math.round(clampNum(enh.outputHeight, 256, 2048, 1024)),
    seed: (Number(p.panelIndex) * 7919 + 42) >>> 0,
    pass1GlobalEnhance: {
      name: "global-structure-lighting", denoiseStrength: r3(clampNum(enh.denoiseStrength, 0.05, 1.0, 0.55)),
      prompt: `${targetStyle}, ${stage3d.envPreset}, ${p.lensMm}mm lens, ${epPanel?.description || epPanel?.title || `panel ${p.panelIndex}`}, actors: ${actorDesc}`,
      negativePrompt: "blurry, deformed anatomy, extra limbs, watermark, text overlay, speech bubble",
      controls: {
        flat_albedo: { enabled: Boolean(p.passes?.flatAlbedo), weight: 0.9 },
        depth: { enabled: Boolean(p.passes?.depth), weight: r3(clampNum(enh.controlnetDepthWeight, 0, 2, 0.85)) },
        lineart: { enabled: Boolean(p.passes?.lineart), weight: r3(clampNum(enh.controlnetLineartWeight, 0, 2, 0.7)) },
        normal: { enabled: Boolean(p.passes?.normal), weight: 0.5 }
      }
    },
    pass2CharacterFaceLock: {
      name: "character-identity-face-lock", enableFaceDetailer: enh.enableFaceDetailer !== false,
      ipAdapterFaceWeight: r3(clampNum(enh.ipAdapterFaceWeight, 0, 2, 0.8)),
      controls: { part_id_mask: { enabled: Boolean(p.passes?.partIdMask), weight: 1.0 }, keypoints_2d: { enabled: Boolean(p.passes?.keypoints2d), actors: kp.actors.length } },
      characters: (p.actors || []).map((a, idx) => ({
        characterId: a.characterId, name: a.name, primaryHex: a.primaryHex, secondaryHex: a.secondaryHex,
        outfit: cleanStr((episode?.characters || []).find((c) => c.characterId === a.characterId)?.outfit, 200, ""),
        pose: a.pose, expression: a.expression, headBbox: kp.actors[idx]?.headBbox || null
      }))
    },
    liblitecaCache: {
      enabled: enh.enableLiblitecaCache !== false,
      cacheKey: `stage3d:${episode?.episodeId || stage3d.episodeId}:p${p.panelIndex}:${stage3d.envPreset}:${p.lensMm}mm`,
      reuseStaticPasses: ["depth", "normal", "lineart", "part_id_mask"], ttlMs: 3600000
    }
  };
}

export async function captureKeyframeToPanel(r2Bucket, epId, body, _wasmExports) {
  const safeId = assertSafeId(epId, "episodeId");
  const episode = await getStudioEpisode(r2Bucket, safeId);
  if (!episode) return null;
  const stage3d = body?.stage3d ? normalizeStage3d({ ...body.stage3d, episodeId: safeId }, episode) : (await getStage3d(r2Bucket, safeId, episode)).stage3d;
  const panelIndex = Math.max(1, Math.min(24, Math.trunc(Number(body?.panelIndex) || 1)));
  const s3dPanel = stage3d.panels.find((p) => p.panelIndex === panelIndex) || stage3d.panels[0];
  const epPanel = (episode.panels || []).find((p) => Number(p.panelIndex) === Number(panelIndex));
  if (!epPanel) throw httpError(`Panel ${panelIndex} not found in episode ${safeId}`, 404);
  const keypoints2d = projectStageKeypoints2d(stage3d, panelIndex, SVG_VIEWBOX_W, SVG_VIEWBOX_H);
  const enhancedAssetUrl = safeStageAssetUrl(body?.enhancedAssetUrl ?? s3dPanel?.enhancedAssetUrl, false);
  const renderedPngUrl = safeStageAssetUrl(body?.renderedPngUrl ?? s3dPanel?.renderedAssets?.renderedPng, false);
  epPanel.lens = `${s3dPanel.lensMm}mm`;
  epPanel.camera = `stage3d-${s3dPanel.transitionStyle}-${s3dPanel.lensMm}mm`;
  epPanel.blocking = cleanStr(`3D ${stage3d.envPreset} cam[${s3dPanel.camera.pos.join(",")}] actors: ${(s3dPanel?.actors || []).map((a) => `${a.name} (${a.pose})`).join(", ")}`, 240, epPanel.blocking);
  epPanel.stage3d = {
    schema: "stage3d.panel.v1", envPreset: stage3d.envPreset, lensMm: s3dPanel.lensMm, camera: s3dPanel.camera,
    transitionStyle: s3dPanel.transitionStyle, keypoints2d,
    ...(enhancedAssetUrl ? { enhancedAssetUrl } : {}), ...(renderedPngUrl ? { renderedPngUrl } : {}), capturedAt: new Date().toISOString()
  };
  if (body?.stage3d) await putStage3d(r2Bucket, safeId, stage3d, episode);
  const saved = await putStudioEpisodeLww(r2Bucket, episode, { writerTier: 3, force: true });
  return { panel: saved.episode.panels.find((p) => Number(p.panelIndex) === Number(panelIndex)), episode: saved.episode, keypoints2d };
}

export function buildAdxManifest(origin = "") {
  const base = origin ? origin.replace(/\/+$/, "") : "", u = base || "http://127.0.0.1:8787";
  return {
    schema: "aikit.adx.manifest.v1", version: "1.0.0", name: "AIKit-WORLD SI — Stage-3D & Comic Studio ADX", origin: base,
    mcp: { endpoint: `${base}/mcp/v2`, serverCard: `${base}/.well-known/mcp/server-card.json`, protocolVersion: "2026-07-28", toolCount: 23, stateless: true },
    stage3d: { schema: STAGE3D_SCHEMA, r2KeyPattern: "studio/stage3d/{episodeId}.json", envPresets: ENV_PRESETS, lensMmOptions: LENS_MM_OPTIONS, transitionStyles: TRANSITION_STYLES, rigBones: Object.keys(BASE_RIG_LOCAL) },
    bridges: { bobAlienLive: "http://127.0.0.1:8420", bobMultipassBridge: "http://127.0.0.1:8421", enhancementBackends: ["liteca-wasm", "liteca-http", "comfyui-flux", "byo-diffusion"] },
    enhancePlanSchema: "aikit.enhance-plan.v1",
    restEndpoints: [
      { method: "GET", path: "/v1/studio/adx/schema", description: "Machine-readable ADX discovery manifest" },
      { method: "GET|PUT", path: "/v1/studio/admin/config", description: "Stack URLs, models, enhancer config, and 7-step defaults" },
      { method: "GET|POST", path: "/v1/studio/episodes", description: "List or create episodes" },
      { method: "GET|PUT|DELETE", path: "/v1/studio/episodes/:id", description: "Read, LWW-save, or delete episode" },
      { method: "GET|PUT", path: "/v1/studio/episodes/:id/stage3d", description: "Read or save Stage-3D Scene IR (stage3d.scene.v1)" },
      { method: "POST", path: "/v1/studio/episodes/:id/stage3d/compile", description: "Compile bob-alien .pipe script, 2D keypoints, and 2-pass enhance plan" },
      { method: "POST", path: "/v1/studio/episodes/:id/stage3d/capture-panel", description: "Capture Stage-3D keyframe, projected keypoints, and optional render onto panel" },
      { method: "GET", path: "/v1/studio/episodes/:id/scorecard", description: "3-level 16-axis comic quality scorecard" },
      { method: "POST", path: "/v1/studio/episodes/:id/refine-step", description: "Strict monotone auto-refinement step" },
      { method: "GET", path: "/v1/studio/episodes/:id/qc", description: "WASM OODA continuity QC evaluation" },
      { method: "POST", path: "/v1/studio/episodes/:id/publish", description: "Publish gated episode release" }
    ],
    qualityGates: { minOodaScoreBps: 8400, defaultTargetScoreBps: 9400, requireOwnerApproval: true, strictRatchet: true, headAvoidanceEnabled: true },
    curlQuickstarts: [
      `curl -s ${u}/v1/studio/adx/schema | jq .`,
      `curl -s ${u}/v1/studio/episodes/cyber-lotus-ep01/stage3d | jq .`,
      `curl -s -X POST -H "content-type: application/json" -d '{"panelIndex":1}' ${u}/v1/studio/episodes/cyber-lotus-ep01/stage3d/compile | jq .`
    ]
  };
}

export async function handleStage3dRoute(request, url, env, helpers) {
  const { jsonResponse, readJsonBounded, methodNotAllowed, traceId, isGet, isHead, wasmSource, instantiateAlienDbKernel } = helpers;
  const h = { "x-trace-id": traceId }, method = request.method;
  if (url.pathname === "/v1/studio/adx/schema") {
    return isGet ? jsonResponse({ traceId, ...buildAdxManifest(url.origin) }, 200, h, isHead) : methodNotAllowed("GET, HEAD, OPTIONS", traceId);
  }
  const s3dMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/stage3d$/);
  if (s3dMatch) {
    const epId = assertSafeId(s3dMatch[1], "episodeId"), ep = await getStudioEpisode(env.ALIENDB_R2, epId);
    if (!ep) return jsonResponse({ traceId, error: "NotFound" }, 404, h, isHead);
    if (isGet) return jsonResponse({ traceId, ...(await getStage3d(env.ALIENDB_R2, epId, ep)) }, 200, h, isHead);
    if (method === "PUT") return jsonResponse({ traceId, ...(await putStage3d(env.ALIENDB_R2, epId, await readJsonBounded(request), ep)) }, 200, h);
    return methodNotAllowed("GET, HEAD, PUT, OPTIONS", traceId);
  }
  const compileMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/stage3d\/compile$/);
  if (compileMatch) {
    if (method !== "POST") return methodNotAllowed("POST, OPTIONS", traceId);
    const epId = assertSafeId(compileMatch[1], "episodeId"), ep = await getStudioEpisode(env.ALIENDB_R2, epId);
    if (!ep) return jsonResponse({ traceId, error: "NotFound" }, 404, h);
    const body = await readJsonBounded(request);
    const stage3d = body?.stage3d ? normalizeStage3d({ ...body.stage3d, episodeId: epId }, ep) : (await getStage3d(env.ALIENDB_R2, epId, ep)).stage3d;
    const panelIndex = Math.max(1, Math.min(24, Math.trunc(Number(body?.panelIndex) || 1)));
    const { config: adminConfig } = await getAdminConfig(env.ALIENDB_R2);
    const bobPipeScript = compileBobPipeScript(ep, stage3d, panelIndex);
    const keypoints2d = projectStageKeypoints2d(stage3d, panelIndex, body?.width || SVG_VIEWBOX_W, body?.height || SVG_VIEWBOX_H);
    return jsonResponse({
      traceId, episodeId: epId, panelIndex,
      bobPipeScript, pipeScript: bobPipeScript,
      keypoints2d, safeBubbleBands: keypoints2d.safeBubbleBands,
      enhancePlan: buildEnhancePlan(ep, stage3d, panelIndex, adminConfig)
    }, 200, h);
  }
  const captureMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/stage3d\/capture-panel$/);
  if (captureMatch) {
    if (method !== "POST") return methodNotAllowed("POST, OPTIONS", traceId);
    const epId = assertSafeId(captureMatch[1], "episodeId"), body = await readJsonBounded(request);
    const kernel = wasmSource && instantiateAlienDbKernel ? instantiateAlienDbKernel(wasmSource) : null;
    const res = await captureKeyframeToPanel(env.ALIENDB_R2, epId, body, kernel?.exports || null);
    return res ? jsonResponse({ traceId, episodeId: epId, ...res }, 200, h) : jsonResponse({ traceId, error: "NotFound" }, 404, h);
  }
  return null;
}
