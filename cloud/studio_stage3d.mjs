/**
 * Stage-3D Scene IR (`stage3d.scene.v1`), deterministic pinhole 14-bone projection,
 * `bob-alien` `.pipe` compiler, 2-pass Diffusion Enhance Plan builder, keyframe capture,
 * and ADX machine-readable discovery manifest for AIKit Comic Studio.
 */

import {
  BASE_RIG_LOCAL, clampNum, defaultCameraForLens, ENV_DEFAULTS, ENV_PRESETS, EXPRESSIONS,
  LENS_FOV_DEG, LENS_MM_OPTIONS, parseLensMm, pipeIdent, pipePoseFor, POSES,
  projectStageKeypoints2d, PROP_KINDS, r3, RIG_EDGES, SFX_SAFE, STAGE3D_SCHEMA, TRANSITION_STYLES
} from "./studio_stage3d_math.mjs";
import {
  assertSafeId, hasTraversalSequence, httpError, safeHex, sanitizeObject,
  stripBidiAndControls, SVG_VIEWBOX_H, SVG_VIEWBOX_W
} from "./studio_validators.mjs";

export {
  BASE_RIG_LOCAL, ENV_DEFAULTS, ENV_PRESETS, EXPRESSIONS, LENS_FOV_DEG, LENS_MM_OPTIONS,
  POSES, projectStageKeypoints2d, PROP_KINDS, RIG_EDGES, SFX_SAFE, STAGE3D_SCHEMA, TRANSITION_STYLES
};

const lazyMod = (loader) => {
  let pending = null;
  return () => {
    if (!pending) pending = loader().catch((err) => { pending = null; throw err; });
    return pending;
  };
};
const loadAdminConfig = lazyMod(() => import("./studio_admin_config.mjs"));
const loadStudioStore = lazyMod(() => import("./studio_store.mjs"));

const STAGE3D_PREFIX = "studio/stage3d/";
const SECRET_KEYS = new Set(["apikey", "api_key", "byokey", "byo_key", "secret", "token", "password", "authorization"]);
const MAX_DATA_URL_LEN = 512 * 1024;
const stage3dKey = (epId) => `${STAGE3D_PREFIX}${assertSafeId(epId, "episodeId")}.json`;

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

const isFiniteVec3 = (v) =>
  Array.isArray(v) && v.length === 3 &&
  typeof v[0] === "number" && Number.isFinite(v[0]) &&
  typeof v[1] === "number" && Number.isFinite(v[1]) &&
  typeof v[2] === "number" && Number.isFinite(v[2]);

const safePoseAngle = (angles, bone, axis) => {
  const raw = angles && typeof angles === "object" && angles[bone] && typeof angles[bone] === "object"
    ? angles[bone][axis] : undefined;
  return typeof raw === "number" && Number.isFinite(raw) ? r3(clampNum(raw, -180, 180, 0)) : 0;
};

export function compileBobPipeScript(episode, stage3d, panelIndex = 1, options = {}) {
  const panels = Array.isArray(stage3d?.panels) ? stage3d.panels : [];
  const p = panels.find((x) => Number(x.panelIndex) === Number(panelIndex)) || panels[0];
  if (!p) throw httpError(`Stage-3D panel ${panelIndex} not found`, 404);
  const envPreset = ENV_PRESETS.includes(stage3d.envPreset) ? stage3d.envPreset : "cyber-sector-9";
  const lgt = stage3d.lighting || ENV_DEFAULTS[envPreset];
  const fog = clampNum(lgt.fogDensity, 0, 0.25, 0.025);
  const poseTrack = options?.poseTrack || p.poseTrack || null;
  const frameIdx = Math.max(0, Math.min(360, Math.trunc(clampNum(options?.frameIndex, 0, 360, 0))));
  const rawTrackFrame = poseTrack && Array.isArray(poseTrack.frames) && poseTrack.frames.length > 0
    ? poseTrack.frames[Math.min(frameIdx, poseTrack.frames.length - 1)]
    : null;
  const trackFrame = rawTrackFrame && typeof rawTrackFrame === "object" && !Array.isArray(rawTrackFrame) ? rawTrackFrame : null;
  const safeFrameNum = trackFrame ? Math.max(0, Math.min(360, Math.trunc(clampNum(trackFrame.frame, 0, 360, frameIdx)))) : 0;
  const safeFrameT = trackFrame ? r3(clampNum(trackFrame.t_s, 0, 3600, 0)) : 0;
  const lines = [
    `# AIKit Stage-3D -> bob-alien 1.3.1 .pipe (ep=${episode?.episodeId || stage3d.episodeId}, panel=${p.panelIndex}, env=${envPreset}${trackFrame ? `, pose14_frame=${safeFrameNum}, t=${safeFrameT}s` : ""})`,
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
    const pf = (a.poseFrame && typeof a.poseFrame === "object" && !Array.isArray(a.poseFrame)) ? a.poseFrame : (i === 0 ? trackFrame : null);
    const hasAngles = Boolean(pf?.angles && typeof pf.angles === "object" && !Array.isArray(pf.angles));
    const poseExpr = hasAngles
      ? `hips=(${safePoseAngle(pf.angles, "hips", "pitch")}, ${safePoseAngle(pf.angles, "hips", "roll")}, ${safePoseAngle(pf.angles, "hips", "yaw")}), spine=(${safePoseAngle(pf.angles, "chest", "pitch")}, ${safePoseAngle(pf.angles, "chest", "roll")}, ${safePoseAngle(pf.angles, "chest", "yaw")}), arm_l=(${safePoseAngle(pf.angles, "l_shoulder", "pitch")}, ${safePoseAngle(pf.angles, "l_shoulder", "roll")}, ${safePoseAngle(pf.angles, "l_shoulder", "yaw")}), forearm_l=(${safePoseAngle(pf.angles, "l_elbow", "pitch")}, 0, 0), arm_r=(${safePoseAngle(pf.angles, "r_shoulder", "pitch")}, ${safePoseAngle(pf.angles, "r_shoulder", "roll")}, ${safePoseAngle(pf.angles, "r_shoulder", "yaw")}), forearm_r=(${safePoseAngle(pf.angles, "r_elbow", "pitch")}, 0, 0), shin_l=(${safePoseAngle(pf.angles, "l_knee", "pitch")}, 0, 0), shin_r=(${safePoseAngle(pf.angles, "r_knee", "pitch")}, 0, 0)`
      : pipePoseFor(a.pose);
    lines.push(
      `_rig_${i} = skeleton("biped", ${r3(1.72 * sc)})`,
      `_pose_${i} = pose(_rig_${i}, ${poseExpr}, head=(0, 0, ${r3(clampNum(yaw * 0.25, -35, 35, 0))}), move=(${r3(ax)}, ${r3(ay)}, ${r3(az)}))`,
      `${id} = _biped | bind(_pose_${i}) | smooth(45) | mat("fabric", color="${pri}", roughness=0.48)`,
      `${id}_visor = box(${r3(0.15 * sc)}, ${r3(0.036 * sc)}, ${r3(0.042 * sc)}, at=(0, ${r3(-0.148 * sc)}, ${r3(1.62 * sc)})) | bind(_pose_${i}, "head") | mat("neon", color="${sec}", emissive="${sec}", emission=5.0)`
    );
    const rawAnchor = pf?.prop_pendulum?.anchor_pos;
    const rawBob = pf?.prop_pendulum?.bob_pos;
    if (isFiniteVec3(rawAnchor) && isFiniteVec3(rawBob)) {
      const [px0, py0, pz0] = cleanVec3(rawAnchor, [0, 0, 0], -50, 50);
      const [bx0, by0, bz0] = cleanVec3(rawBob, [0, 0, 0], -50, 50);
      lines.push(
        `${id}_prop_cord = tube([(${r3(ax + px0)},${r3(ay + py0)},${r3(az + pz0)}),(${r3(ax + bx0)},${r3(ay + by0)},${r3(az + bz0)})], [0.008,0.008]) | mat("steel", color="#94a3b8", roughness=0.4)`,
        `${id}_prop_pendulum = sphere(${r3(0.085 * sc)}, at=(${r3(ax + bx0)},${r3(ay + by0)},${r3(az + bz0)})) | mat("neon", color="${sec}", emissive="${sec}", emission=4.5)`
      );
    }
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
  const { getStudioEpisode, putStudioEpisodeLww } = await loadStudioStore();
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
    mcp: { endpoint: `${base}/mcp/v2`, serverCard: `${base}/.well-known/mcp/server-card.json`, protocolVersion: "2026-07-28", toolCount: 27, stateless: true },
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
      { method: "POST", path: "/v1/stage3d/floorplan-compile", description: "Compile FloorPlanGraphV1 (or osm_footprint_v1) into extruded bob-alien .pipe, collision-free walkthrough rail, 2D SVG preview & #41 detailInventory" },
      { method: "POST", path: "/v1/stage3d/pose-solve", description: "Solve physics-constrained 14-bone pose track (ROM clamps, 2-bone IK foot pinning, hip counter-rotation, pendulum prop lag, 4-check motion audit & .pipe snippets)" },
      { method: "POST", path: "/v1/stage3d/springpolicy/compile", description: "Compile 16-keyframe choreography + damped spring-damper chain into <=1024 B SP1 policy envelope with energy-bounded fixed-point simulation" },
      { method: "POST", path: "/v1/stage3d/hybridbridge/verify", description: "Fail-closed 3-layer external partner-node asset verifier (ComfyUI/Runway/Meshy/BlenderMCP: SHA-256, MIME/magic-hex, SSRF, traversal, leak & DoS caps)" },
      { method: "POST", path: "/v1/stage3d/swept120/simulate", description: "Fixed-120 Hz swept-TOI continuous-collision physics & ghost replay strictly via 0-import Pure-Alien WASM (HTTP 413 capped, EK1 receipt)" },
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
    const { getStudioEpisode } = await loadStudioStore();
    const epId = assertSafeId(s3dMatch[1], "episodeId"), ep = await getStudioEpisode(env.ALIENDB_R2, epId);
    if (!ep) return jsonResponse({ traceId, error: "NotFound" }, 404, h, isHead);
    if (isGet) return jsonResponse({ traceId, ...(await getStage3d(env.ALIENDB_R2, epId, ep)) }, 200, h, isHead);
    if (method === "PUT") return jsonResponse({ traceId, ...(await putStage3d(env.ALIENDB_R2, epId, await readJsonBounded(request), ep)) }, 200, h);
    return methodNotAllowed("GET, HEAD, PUT, OPTIONS", traceId);
  }
  const compileMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/stage3d\/compile$/);
  if (compileMatch) {
    if (method !== "POST") return methodNotAllowed("POST, OPTIONS", traceId);
    const { getStudioEpisode } = await loadStudioStore();
    const epId = assertSafeId(compileMatch[1], "episodeId"), ep = await getStudioEpisode(env.ALIENDB_R2, epId);
    if (!ep) return jsonResponse({ traceId, error: "NotFound" }, 404, h);
    const body = await readJsonBounded(request);
    const stage3d = body?.stage3d ? normalizeStage3d({ ...body.stage3d, episodeId: epId }, ep) : (await getStage3d(env.ALIENDB_R2, epId, ep)).stage3d;
    const panelIndex = Math.max(1, Math.min(24, Math.trunc(Number(body?.panelIndex) || 1)));
    const { getAdminConfig } = await loadAdminConfig();
    const { config: adminConfig } = await getAdminConfig(env.ALIENDB_R2);
    const poseOpts = body?.poseTrack ? { poseTrack: body.poseTrack, frameIndex: body.frameIndex } : {};
    const bobPipeScript = compileBobPipeScript(ep, stage3d, panelIndex, poseOpts);
    const keypoints2d = projectStageKeypoints2d(stage3d, panelIndex, body?.width || SVG_VIEWBOX_W, body?.height || SVG_VIEWBOX_H, poseOpts);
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
