/**
 * AIKit Comic Studio — Interactive 3D Stage Director, Multi-Pass Inspector,
 * Real `bob-alien` Bridge Integration & 3D → Diffusion Neural Enhancer Workbench.
 *
 * Exposes `window.StudioStage3D`:
 *   - buildDefaultScene(ep)
 *   - projectPoint(pt, cam, w, h)
 *   - renderPasses(scene, opts) -> { beauty, albedo, depthNormal, maskLineart, keypoints2d }
 *   - mountStep4StageDirector(container, ep, helpers)
 *   - mountStep5Enhancer(container, ep, panel, helpers)
 *
 * Pure browser JS, zero external CDN deps, 60 FPS Canvas2D with genuine offscreen
 * Part-ID masks + 3x3 Sobel edge detection and honest local neural/diffusion telemetry.
 */
(function (global) {
  "use strict";

  const LENS_PRESETS = Object.freeze([18, 24, 35, 50, 85]);
  const POSES = Object.freeze(["standing", "distant", "duo", "hands", "closeup-visor", "action"]);
  const LIGHTING_PRESETS = Object.freeze({
    "cyber-sector-9": {
      label: "Cyber Sector 9",
      skyTop: "#061117",
      skyBot: "#102b36",
      ground: "#0c1820",
      grid: "rgba(20, 184, 166, 0.28)",
      key: "#14b8a6",
      rim: "#f59e0b",
      fog: "#0f242c",
      rain: true
    },
    "rooftop-rain": {
      label: "Rooftop Rain",
      skyTop: "#0b1320",
      skyBot: "#1c2d3f",
      ground: "#121b26",
      grid: "rgba(125, 179, 204, 0.24)",
      key: "#64b5d6",
      rim: "#f59e0b",
      fog: "#192635",
      rain: true
    },
    "corridor-noir": {
      label: "Corridor Noir",
      skyTop: "#0c0e11",
      skyBot: "#1f2328",
      ground: "#121417",
      grid: "rgba(235, 169, 68, 0.22)",
      key: "#d9b47a",
      rim: "#14b8a6",
      fog: "#181b1f",
      rain: false
    },
    "orbital-bay": {
      label: "Orbital Bay",
      skyTop: "#071421",
      skyBot: "#12374f",
      ground: "#18242e",
      grid: "rgba(56, 189, 176, 0.26)",
      key: "#2dd4bf",
      rim: "#fbbf24",
      fog: "#132e42",
      rain: false
    }
  });

  const ENHANCE_STYLES = Object.freeze([
    { id: "cyberpunk-webtoon-cel", label: "Cyberpunk Webtoon Cel" },
    { id: "cyber-cel-halftone", label: "Cyber Cel + Halftone" },
    { id: "neo-noir-ink", label: "Neo-Noir Heavy Ink" },
    { id: "warm-editorial", label: "Warm Print Editorial" },
    { id: "sumi-mono", label: "Sumi-Ink Mono" }
  ]);

  // 14 canonical humanoid skeleton bones connecting anatomical joints
  const BONE_EDGES = Object.freeze([
    ["pelvis", "spine"],
    ["spine", "chest"],
    ["chest", "neck"],
    ["neck", "head"],
    ["chest", "lShoulder"],
    ["lShoulder", "lElbow"],
    ["lElbow", "lWrist"],
    ["chest", "rShoulder"],
    ["rShoulder", "rElbow"],
    ["rElbow", "rWrist"],
    ["pelvis", "lHip"],
    ["lHip", "lKnee"],
    ["pelvis", "rHip"],
    ["rHip", "rKnee"]
  ]);

  const PART_IDS = Object.freeze({
    bg: [12, 18, 24],
    ground: [32, 64, 96],
    prop: [96, 160, 64],
    torso: [20, 184, 166],
    head: [245, 158, 11],
    lArm: [56, 189, 248],
    rArm: [244, 114, 182],
    lLeg: [163, 230, 53],
    rLeg: [251, 146, 60]
  });

  function esc(raw) {
    return String(raw ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeHex(raw, fb) {
    return /^#[0-9a-fA-F]{6}$/.test(String(raw || "")) ? String(raw) : fb;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpAngleDeg(a, b, t) {
    const diff = ((((b - a) % 360) + 540) % 360) - 180;
    return a + diff * t;
  }

  function hexToRgb(hex) {
    const c = safeHex(hex, "#14b8a6").slice(1);
    return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)];
  }

  function shadeRgb(rgb, factor) {
    return `rgb(${clamp(Math.round(rgb[0] * factor), 0, 255)},${clamp(Math.round(rgb[1] * factor), 0, 255)},${clamp(Math.round(rgb[2] * factor), 0, 255)})`;
  }

  function getRuntime() {
    return global.AlienRuntimes || null;
  }

  function getBridgeUrl() {
    const R = getRuntime();
    const cfg = R ? R.loadAdminConfig() : null;
    return String(cfg?.stack?.bobBridgeUrl || "http://127.0.0.1:8421").replace(/\/+$/, "");
  }

  function getEnhancerDefaults() {
    const R = getRuntime();
    const cfg = R ? R.loadAdminConfig() : null;
    return cfg?.enhancer || {
      backend: "liteca-wasm",
      denoiseStrength: 0.55,
      controlnetDepthWeight: 0.85,
      controlnetLineartWeight: 0.7,
      ipAdapterFaceWeight: 0.8,
      enableFaceDetailer: true,
      enableLiblitecaCache: true,
      targetStyle: "cyberpunk-webtoon-cel",
      outputWidth: 768,
      outputHeight: 1024
    };
  }

  function lensToFocalDefault(lensStr) {
    const m = String(lensStr || "").match(/(\d+)/);
    const n = m ? Number(m[1]) : 35;
    return LENS_PRESETS.reduce((best, cur) => (Math.abs(cur - n) < Math.abs(best - n) ? cur : best), 35);
  }

  function inferLightingPreset(ep) {
    const txt = `${ep?.world?.lighting || ""} ${ep?.genre || ""} ${ep?.title || ""}`.toLowerCase();
    if (txt.includes("orbit")) return "orbital-bay";
    if (txt.includes("corridor") || txt.includes("noir") || txt.includes("alley")) return "corridor-noir";
    if (txt.includes("roof") || txt.includes("rain")) return "rooftop-rain";
    return "cyber-sector-9";
  }

  /**
   * Generates an immediate offline `stage3d.scene.v1` JSON structure from an episode.
   */
  function buildDefaultScene(ep) {
    const chars = Array.isArray(ep?.characters) && ep.characters.length
      ? ep.characters.slice(0, 4)
      : [
          { characterId: "char-lead", name: "Lead", role: "Protagonist", primaryHex: "#0f766e", secondaryHex: "#ccfbf1" },
          { characterId: "char-ally", name: "Relay", role: "Analyst", primaryHex: "#d97706", secondaryHex: "#fef3c7" }
        ];

    const panels = Array.isArray(ep?.panels) && ep.panels.length
      ? ep.panels
      : [{ panelIndex: 1, lens: "35mm", camera: "medium-shot", layers: { character: { pose: "standing" } } }];

    const actors = chars.map((c, idx) => ({
      actorId: c.characterId || `actor-${idx + 1}`,
      name: c.name || `Actor ${idx + 1}`,
      role: c.role || "Cast",
      primaryHex: safeHex(c.primaryHex, idx % 2 === 0 ? "#0f766e" : "#d97706"),
      secondaryHex: safeHex(c.secondaryHex, idx % 2 === 0 ? "#ccfbf1" : "#fef3c7"),
      x: chars.length === 1 ? 0 : Number((-0.85 + idx * 1.7 / Math.max(1, chars.length - 1)).toFixed(2)),
      y: 0,
      z: Number((idx === 0 ? 0.15 : -0.25 - idx * 0.25).toFixed(2)),
      yawDeg: idx % 2 === 0 ? 18 : -22,
      pose: panels[0]?.layers?.character?.pose || (idx === 0 ? "standing" : "duo"),
      expression: panels[0]?.expression || "determined",
      partId: idx + 1
    }));

    const keyframes = panels.map((p, i) => {
      const n = Math.max(1, panels.length - 1);
      const t = panels.length === 1 ? 0 : Number((i / n).toFixed(4));
      const focalMm = lensToFocalDefault(p.lens);
      const camYaw = [-16, 12, -28, 22, -8, 16][i % 6];
      const camPitch = [10, 6, 18, 4, 14, 8][i % 6];
      const dist = focalMm >= 85 ? 3.2 : focalMm <= 24 ? 5.6 : 4.4;
      const pose = POSES.includes(p.layers?.character?.pose) ? p.layers.character.pose : ["standing", "duo", "action", "hands", "closeup-visor", "distant"][i % 6];
      return {
        panelIndex: p.panelIndex || i + 1,
        t,
        camera: {
          yawDeg: camYaw,
          pitchDeg: camPitch,
          distance: dist,
          focalMm,
          target: [0, 1.08, 0]
        },
        actors: actors.map((a, ai) => ({
          actorId: a.actorId,
          x: Number((a.x + Math.sin(i * 0.9 + ai) * 0.35).toFixed(2)),
          z: Number((a.z + Math.cos(i * 0.7 + ai) * 0.25).toFixed(2)),
          yawDeg: a.yawDeg + (i % 2 === 0 ? -6 : 10),
          pose: ai === 0 ? pose : (pose === "closeup-visor" ? "distant" : "standing")
        }))
      };
    });

    return {
      schema: "stage3d.scene.v1",
      episodeId: ep?.episodeId || "draft-ep01",
      units: "meters",
      lightingPreset: inferLightingPreset(ep),
      camera: { ...keyframes[0].camera },
      actors,
      props: [
        { id: "pillar-l", x: -2.8, y: 0, z: -2.6, w: 0.65, h: 4.2, d: 0.65 },
        { id: "pillar-r", x: 2.8, y: 0, z: -2.4, w: 0.72, h: 3.6, d: 0.72 },
        { id: "console-mid", x: -1.65, y: 0, z: 1.0, w: 0.75, h: 0.95, d: 0.45 },
        { id: "tower-far", x: 0.4, y: 0, z: -6.0, w: 1.5, h: 7.4, d: 1.3 }
      ],
      keyframes
    };
  }

  function normalizeScene(raw, fallbackEp) {
    const def = buildDefaultScene(fallbackEp);
    if (!raw || typeof raw !== "object") return def;
    const actors = Array.isArray(raw.actors) && raw.actors.length
      ? raw.actors.map((a, i) => ({
          actorId: String(a.actorId || `actor-${i + 1}`),
          name: String(a.name || `Actor ${i + 1}`),
          role: String(a.role || "Cast"),
          primaryHex: safeHex(a.primaryHex, "#14b8a6"),
          secondaryHex: safeHex(a.secondaryHex, "#ccfbf1"),
          x: Number.isFinite(Number(a.x)) ? Number(a.x) : 0,
          y: Number.isFinite(Number(a.y)) ? Number(a.y) : 0,
          z: Number.isFinite(Number(a.z)) ? Number(a.z) : 0,
          yawDeg: Number.isFinite(Number(a.yawDeg)) ? Number(a.yawDeg) : 0,
          pose: POSES.includes(a.pose) ? a.pose : "standing",
          expression: String(a.expression || "determined"),
          partId: i + 1
        }))
      : def.actors;
    const camera = {
      yawDeg: Number.isFinite(Number(raw.camera?.yawDeg)) ? Number(raw.camera.yawDeg) : def.camera.yawDeg,
      pitchDeg: Number.isFinite(Number(raw.camera?.pitchDeg)) ? Number(raw.camera.pitchDeg) : def.camera.pitchDeg,
      distance: clamp(Number(raw.camera?.distance) || def.camera.distance, 1.8, 12),
      focalMm: clamp(Number(raw.camera?.focalMm) || def.camera.focalMm, 16, 120),
      target: Array.isArray(raw.camera?.target) && raw.camera.target.length === 3
        ? raw.camera.target.map((v, idx) => Number.isFinite(Number(v)) ? Number(v) : def.camera.target[idx])
        : [...def.camera.target]
    };
    return {
      schema: "stage3d.scene.v1",
      episodeId: String(raw.episodeId || def.episodeId),
      units: "meters",
      lightingPreset: LIGHTING_PRESETS[raw.lightingPreset] ? raw.lightingPreset : def.lightingPreset,
      camera,
      actors,
      props: Array.isArray(raw.props) && raw.props.length ? raw.props : def.props,
      keyframes: Array.isArray(raw.keyframes) && raw.keyframes.length ? raw.keyframes : def.keyframes
    };
  }

  /**
   * Generates local-space joints (in meters, Y-up, origin at feet) for each pose.
   */
  function getPoseJointsLocal(pose) {
    const base = {
      pelvis: [0, 0.96, 0],
      spine: [0, 1.18, 0.01],
      chest: [0, 1.38, 0.02],
      neck: [0, 1.5, 0.02],
      head: [0, 1.66, 0.03],
      lShoulder: [-0.21, 1.38, 0],
      lElbow: [-0.28, 1.13, 0.05],
      lWrist: [-0.26, 0.89, 0.14],
      rShoulder: [0.21, 1.38, 0],
      rElbow: [0.29, 1.13, 0.04],
      rWrist: [0.27, 0.88, 0.14],
      lHip: [-0.11, 0.94, 0],
      lKnee: [-0.13, 0.5, 0.04],
      lAnkle: [-0.13, 0.05, 0.0],
      rHip: [0.11, 0.94, 0],
      rKnee: [0.13, 0.5, -0.02],
      rAnkle: [0.13, 0.05, -0.04]
    };

    if (pose === "action") {
      base.pelvis = [0, 0.86, 0.05];
      base.spine = [0, 1.07, 0.12];
      base.chest = [0, 1.24, 0.2];
      base.neck = [0, 1.35, 0.25];
      base.head = [0, 1.5, 0.3];
      base.lShoulder = [-0.2, 1.25, 0.18];
      base.lElbow = [-0.36, 1.15, 0.38];
      base.lWrist = [-0.24, 1.24, 0.62];
      base.rShoulder = [0.22, 1.23, 0.16];
      base.rElbow = [0.42, 1.05, -0.06];
      base.rWrist = [0.56, 0.88, -0.22];
      base.lHip = [-0.12, 0.84, 0.05];
      base.lKnee = [-0.16, 0.49, 0.36];
      base.lAnkle = [-0.18, 0.05, 0.5];
      base.rHip = [0.12, 0.85, 0.03];
      base.rKnee = [0.16, 0.47, -0.28];
      base.rAnkle = [0.18, 0.05, -0.58];
    } else if (pose === "hands") {
      base.lElbow = [-0.28, 1.2, 0.22];
      base.lWrist = [-0.1, 1.28, 0.42];
      base.rElbow = [0.28, 1.2, 0.22];
      base.rWrist = [0.1, 1.28, 0.42];
    } else if (pose === "closeup-visor") {
      base.spine = [0, 1.19, 0.04];
      base.chest = [0, 1.39, 0.07];
      base.head = [0, 1.67, 0.12];
      base.rElbow = [0.3, 1.25, 0.24];
      base.rWrist = [0.18, 1.56, 0.28];
      base.lElbow = [-0.28, 1.14, 0.08];
      base.lWrist = [-0.22, 0.96, 0.18];
    } else if (pose === "duo") {
      base.lElbow = [-0.34, 1.16, 0.08];
      base.lWrist = [-0.38, 0.94, 0.16];
      base.rElbow = [0.3, 1.26, 0.2];
      base.rWrist = [0.44, 1.36, 0.36];
    } else if (pose === "distant") {
      base.lKnee = [-0.12, 0.5, 0.0];
      base.rKnee = [0.12, 0.5, 0.0];
      base.lWrist = [-0.24, 0.87, 0.04];
      base.rWrist = [0.24, 0.87, 0.04];
    }
    return base;
  }

  function transformJointsWorld(actor) {
    const local = getPoseJointsLocal(actor.pose);
    const rad = (Number(actor.yawDeg) || 0) * (Math.PI / 180);
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const out = {};
    for (const [k, p] of Object.entries(local)) {
      const rx = p[0] * cos + p[2] * sin;
      const rz = -p[0] * sin + p[2] * cos;
      out[k] = [rx + actor.x, p[1] + (actor.y || 0), rz + actor.z];
    }
    return out;
  }

  /**
   * Pinhole camera basis & 3D->2D projection using 36mm full-frame sensor width.
   */
  function makeCameraBasis(cam) {
    const yaw = (cam.yawDeg || 0) * (Math.PI / 180);
    const pitch = clamp(cam.pitchDeg || 8, -25, 75) * (Math.PI / 180);
    const dist = clamp(cam.distance || 4.4, 1.6, 15);
    const target = cam.target || [0, 1.08, 0];

    const cx = target[0] + dist * Math.sin(yaw) * Math.cos(pitch);
    const cy = target[1] + dist * Math.sin(pitch);
    const cz = target[2] + dist * Math.cos(yaw) * Math.cos(pitch);

    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const norm = (v) => {
      const l = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    const cross = (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];

    const forward = norm(sub(target, [cx, cy, cz]));
    const right = norm(cross(forward, [0, 1, 0]));
    const up = norm(cross(right, forward));
    const focalPxFactor = (cam.focalMm || 35) / 36;
    return { pos: [cx, cy, cz], forward, right, up, focalPxFactor, target };
  }

  function projectWithBasis(pt, basis, w, h) {
    const dx = pt[0] - basis.pos[0];
    const dy = pt[1] - basis.pos[1];
    const dz = pt[2] - basis.pos[2];
    const zCam = dx * basis.forward[0] + dy * basis.forward[1] + dz * basis.forward[2];
    if (zCam <= 0.12) return null;
    const xCam = dx * basis.right[0] + dy * basis.right[1] + dz * basis.right[2];
    const yCam = dx * basis.up[0] + dy * basis.up[1] + dz * basis.up[2];
    const fPx = w * basis.focalPxFactor;
    return {
      x: w * 0.5 + (xCam / zCam) * fPx,
      y: h * 0.5 - (yCam / zCam) * fPx,
      z: zCam,
      scale: fPx / zCam
    };
  }

  function projectPoint(pt, cam, w, h) {
    return projectWithBasis(pt, makeCameraBasis(cam), w, h);
  }

  function interpolateSceneAt(scene, progress) {
    const kfs = Array.isArray(scene.keyframes) && scene.keyframes.length ? scene.keyframes : null;
    if (!kfs || kfs.length === 1) return scene;
    const t = clamp(progress, 0, 1);
    let a = kfs[0];
    let b = kfs[kfs.length - 1];
    for (let i = 0; i < kfs.length - 1; i++) {
      if (t >= kfs[i].t && t <= kfs[i + 1].t) {
        a = kfs[i];
        b = kfs[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, b.t - a.t);
    const u = clamp((t - a.t) / span, 0, 1);
    const e = u * u * (3 - 2 * u); // smoothstep

    const cam = {
      yawDeg: lerpAngleDeg(a.camera.yawDeg, b.camera.yawDeg, e),
      pitchDeg: lerp(a.camera.pitchDeg, b.camera.pitchDeg, e),
      distance: lerp(a.camera.distance, b.camera.distance, e),
      focalMm: lerp(a.camera.focalMm, b.camera.focalMm, e),
      target: [
        lerp(a.camera.target[0], b.camera.target[0], e),
        lerp(a.camera.target[1], b.camera.target[1], e),
        lerp(a.camera.target[2], b.camera.target[2], e)
      ]
    };

    const actors = scene.actors.map((orig) => {
      const ka = a.actors?.find((x) => x.actorId === orig.actorId) || orig;
      const kb = b.actors?.find((x) => x.actorId === orig.actorId) || ka;
      return {
        ...orig,
        x: lerp(ka.x, kb.x, e),
        z: lerp(ka.z, kb.z, e),
        yawDeg: lerpAngleDeg(ka.yawDeg, kb.yawDeg, e),
        pose: u < 0.5 ? (ka.pose || orig.pose) : (kb.pose || orig.pose)
      };
    });

    return { ...scene, camera: cam, actors };
  }

  function depthColor(z, maxZ = 12) {
    const v = clamp(Math.round((1 - z / maxZ) * 255), 14, 248);
    return `rgb(${v},${v},${v})`;
  }

  function drawBox3D(ctx, box, basis, w, h, passMode, preset) {
    const hx = box.w * 0.5;
    const hz = box.d * 0.5;
    const verts = [
      [box.x - hx, box.y, box.z - hz],
      [box.x + hx, box.y, box.z - hz],
      [box.x + hx, box.y, box.z + hz],
      [box.x - hx, box.y, box.z + hz],
      [box.x - hx, box.y + box.h, box.z - hz],
      [box.x + hx, box.y + box.h, box.z - hz],
      [box.x + hx, box.y + box.h, box.z + hz],
      [box.x - hx, box.y + box.h, box.z + hz]
    ];
    const proj = verts.map((v) => projectWithBasis(v, basis, w, h));
    if (proj.some((p) => !p)) return;
    const avgZ = proj.reduce((s, p) => s + p.z, 0) / 8;

    const faces = [
      { idx: [0, 1, 5, 4], shade: 0.72, normRgb: "rgb(128,128,36)" },
      { idx: [1, 2, 6, 5], shade: 0.92, normRgb: "rgb(220,128,128)" },
      { idx: [2, 3, 7, 6], shade: 1.0, normRgb: "rgb(128,128,225)" },
      { idx: [3, 0, 4, 7], shade: 0.55, normRgb: "rgb(40,128,128)" },
      { idx: [4, 5, 6, 7], shade: 1.15, normRgb: "rgb(128,228,128)" }
    ];

    // Sort faces back-to-front by average Z
    faces.sort((fa, fb) => {
      const za = fa.idx.reduce((s, i) => s + proj[i].z, 0) / 4;
      const zb = fb.idx.reduce((s, i) => s + proj[i].z, 0) / 4;
      return zb - za;
    });

    for (const f of faces) {
      ctx.beginPath();
      ctx.moveTo(proj[f.idx[0]].x, proj[f.idx[0]].y);
      for (let i = 1; i < f.idx.length; i++) ctx.lineTo(proj[f.idx[i]].x, proj[f.idx[i]].y);
      ctx.closePath();
      if (passMode === "depth") {
        const dz = f.idx.reduce((s, i) => s + proj[i].z, 0) / 4;
        const v = clamp(Math.round((1 - dz / 12) * 240), 16, 238);
        const nr = f.normRgb.match(/\d+/g).map(Number);
        ctx.fillStyle = `rgb(${Math.round(v * 0.55 + nr[0] * 0.45)},${Math.round(v * 0.55 + nr[1] * 0.45)},${Math.round(v * 0.55 + nr[2] * 0.45)})`;
        ctx.fill();
      } else if (passMode === "mask") {
        const idCol = PART_IDS.prop;
        ctx.fillStyle = `rgb(${idCol[0]},${idCol[1]},${idCol[2]})`;
        ctx.fill();
      } else if (passMode === "albedo") {
        ctx.fillStyle = avgZ > 5 ? "#1b2833" : "#283947";
        ctx.fill();
      } else {
        const baseRgb = avgZ > 5 ? [19, 34, 46] : [30, 48, 61];
        ctx.fillStyle = shadeRgb(baseRgb, f.shade);
        ctx.fill();
        ctx.strokeStyle = avgZ > 5 ? "rgba(20,184,166,0.18)" : preset.key + "55";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  function drawCapsule(ctx, p1, p2, r1, r2, fill, stroke, lineWidth = 1) {
    if (!p1 || !p2) return;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy);
    const nx = len > 0.01 ? -dy / len : 0;
    const ny = len > 0.01 ? dx / len : 1;

    ctx.beginPath();
    ctx.moveTo(p1.x + nx * r1, p1.y + ny * r1);
    ctx.lineTo(p2.x + nx * r2, p2.y + ny * r2);
    ctx.arc(p2.x, p2.y, r2, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false);
    ctx.lineTo(p1.x - nx * r1, p1.y - ny * r1);
    ctx.arc(p1.x, p1.y, r1, Math.atan2(-ny, -nx), Math.atan2(ny, nx), false);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  function drawScenePass(ctx, scene, w, h, passMode, overlays = {}) {
    const preset = LIGHTING_PRESETS[scene.lightingPreset] || LIGHTING_PRESETS["cyber-sector-9"];
    const basis = makeCameraBasis(scene.camera);

    // 1. Background / Sky
    if (passMode === "depth") {
      ctx.fillStyle = "rgb(14,18,22)";
      ctx.fillRect(0, 0, w, h);
    } else if (passMode === "mask") {
      ctx.fillStyle = `rgb(${PART_IDS.bg.join(",")})`;
      ctx.fillRect(0, 0, w, h);
    } else if (passMode === "albedo") {
      ctx.fillStyle = "#102029";
      ctx.fillRect(0, 0, w, h);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, preset.skyTop);
      grad.addColorStop(0.58, preset.skyBot);
      grad.addColorStop(1, preset.ground);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Subtle atmospheric glow on horizon
      const horiz = projectWithBasis([basis.target[0], 0.2, basis.target[2] - 8], basis, w, h);
      if (horiz) {
        const rg = ctx.createRadialGradient(horiz.x, horiz.y, 4, horiz.x, horiz.y, w * 0.52);
        rg.addColorStop(0, preset.key + "33");
        rg.addColorStop(0.5, preset.rim + "14");
        rg.addColorStop(1, "transparent");
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, w, h);
      }
    }

    // 2. Ground plane & grid
    const gCorners = [
      projectWithBasis([-7, 0, -9], basis, w, h),
      projectWithBasis([7, 0, -9], basis, w, h),
      projectWithBasis([7, 0, 5], basis, w, h),
      projectWithBasis([-7, 0, 5], basis, w, h)
    ].filter(Boolean);
    if (gCorners.length >= 3) {
      ctx.beginPath();
      ctx.moveTo(gCorners[0].x, gCorners[0].y);
      for (let i = 1; i < gCorners.length; i++) ctx.lineTo(gCorners[i].x, gCorners[i].y);
      ctx.closePath();
      if (passMode === "depth") {
        const dg = ctx.createLinearGradient(0, h * 0.45, 0, h);
        dg.addColorStop(0, "rgb(42,68,54)");
        dg.addColorStop(1, "rgb(185,220,185)");
        ctx.fillStyle = dg;
        ctx.fill();
      } else if (passMode === "mask") {
        ctx.fillStyle = `rgb(${PART_IDS.ground.join(",")})`;
        ctx.fill();
      } else if (passMode === "albedo") {
        ctx.fillStyle = "#162630";
        ctx.fill();
      } else {
        ctx.fillStyle = preset.ground;
        ctx.fill();
      }
    }

    if (passMode === "beauty" && overlays.showGrid !== false) {
      ctx.strokeStyle = preset.grid;
      ctx.lineWidth = 1;
      for (let gx = -6; gx <= 6; gx += 1) {
        const a = projectWithBasis([gx, 0, -8], basis, w, h);
        const b = projectWithBasis([gx, 0, 4], basis, w, h);
        if (a && b) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
      for (let gz = -8; gz <= 4; gz += 1) {
        const a = projectWithBasis([-6, 0, gz], basis, w, h);
        const b = projectWithBasis([6, 0, gz], basis, w, h);
        if (a && b) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }

    // 3. Sort props and actors back-to-front
    const items = [];
    for (const pr of scene.props || []) {
      const cp = projectWithBasis([pr.x, pr.y + pr.h * 0.5, pr.z], basis, w, h);
      if (cp) items.push({ kind: "prop", z: cp.z, data: pr });
    }
    const keypoints2d = [];
    for (const actor of scene.actors || []) {
      const joints = transformJointsWorld(actor);
      const pj = {};
      let sumZ = 0;
      let cnt = 0;
      for (const [k, pt] of Object.entries(joints)) {
        const p = projectWithBasis(pt, basis, w, h);
        if (p) { pj[k] = p; sumZ += p.z; cnt++; }
      }
      if (cnt > 0) {
        items.push({ kind: "actor", z: sumZ / cnt, data: actor, pj });
        keypoints2d.push({
          actorId: actor.actorId,
          name: actor.name,
          pose: actor.pose,
          joints: Object.fromEntries(Object.entries(pj).map(([k, v]) => [k, [Math.round(v.x), Math.round(v.y)]]))
        });
      }
    }
    items.sort((a, b) => b.z - a.z);

    // 4. Draw sorted props & actors
    const placedLabels = [];
    for (const it of items) {
      if (it.kind === "prop") {
        drawBox3D(ctx, it.data, basis, w, h, passMode, preset);
        continue;
      }
      const actor = it.data;
      const pj = it.pj;
      const pri = hexToRgb(actor.primaryHex);
      const sec = hexToRgb(actor.secondaryHex);
      const idOff = ((actor.partId || 1) - 1) * 18;

      const partFill = (partKey, zVal, shade = 1) => {
        if (passMode === "depth") {
          const dv = clamp(Math.round((1 - zVal / 10) * 245), 35, 250);
          return `rgb(${dv},${partKey === "head" ? Math.min(255, dv + 14) : dv},${clamp(dv + (partKey === "torso" ? 18 : -8), 0, 255)})`;
        }
        if (passMode === "mask") {
          const base = PART_IDS[partKey] || PART_IDS.torso;
          return `rgb(${clamp(base[0] + idOff, 0, 255)},${clamp(base[1] - idOff * 0.5, 0, 255)},${clamp(base[2] + idOff * 0.3, 0, 255)})`;
        }
        if (passMode === "albedo") {
          return partKey === "head" ? actor.secondaryHex : actor.primaryHex;
        }
        return partKey === "head" ? shadeRgb(sec, shade) : shadeRgb(pri, shade);
      };

      const rimCol = passMode === "beauty" ? preset.rim : null;
      const sc = pj.pelvis?.scale || pj.chest?.scale || 80;

      // Ground contact shadow (beauty only)
      if (passMode === "beauty") {
        const foot = projectWithBasis([actor.x, 0.01, actor.z], basis, w, h);
        if (foot) {
          ctx.save();
          ctx.fillStyle = "rgba(0,0,0,0.42)";
          ctx.beginPath();
          ctx.ellipse(foot.x, foot.y, sc * 0.36, sc * 0.11, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Legs
      drawCapsule(ctx, pj.lHip, pj.lKnee, sc * 0.085, sc * 0.072, partFill("lLeg", pj.lKnee?.z || it.z, 0.78), rimCol, 1);
      drawCapsule(ctx, pj.lKnee, pj.lAnkle, sc * 0.072, sc * 0.056, partFill("lLeg", pj.lAnkle?.z || it.z, 0.68), null);
      drawCapsule(ctx, pj.rHip, pj.rKnee, sc * 0.085, sc * 0.072, partFill("rLeg", pj.rKnee?.z || it.z, 0.85), rimCol, 1);
      drawCapsule(ctx, pj.rKnee, pj.rAnkle, sc * 0.072, sc * 0.056, partFill("rLeg", pj.rAnkle?.z || it.z, 0.75), null);

      // Left arm (behind torso)
      drawCapsule(ctx, pj.lShoulder, pj.lElbow, sc * 0.068, sc * 0.056, partFill("lArm", pj.lElbow?.z || it.z, 0.82), rimCol, 1);
      drawCapsule(ctx, pj.lElbow, pj.lWrist, sc * 0.056, sc * 0.044, partFill("lArm", pj.lWrist?.z || it.z, 0.9), null);

      // Torso jacket silhouette
      if (pj.pelvis && pj.chest) {
        drawCapsule(ctx, pj.pelvis, pj.chest, sc * 0.16, sc * 0.21, partFill("torso", pj.chest.z, 1.0), passMode === "beauty" ? "#041014" : null, 1.5);
        if (passMode === "beauty") {
          // Rim stripe + collar highlight
          ctx.strokeStyle = preset.rim;
          ctx.lineWidth = Math.max(1.5, sc * 0.018);
          ctx.beginPath();
          ctx.moveTo(pj.chest.x + sc * 0.19, pj.chest.y - sc * 0.02);
          ctx.lineTo(pj.pelvis.x + sc * 0.15, pj.pelvis.y);
          ctx.stroke();
          // Chest accent emblem
          ctx.fillStyle = actor.secondaryHex;
          ctx.fillRect(pj.chest.x - sc * 0.055, pj.chest.y + sc * 0.05, sc * 0.11, sc * 0.032);
        }
      }

      // Right arm
      drawCapsule(ctx, pj.rShoulder, pj.rElbow, sc * 0.068, sc * 0.056, partFill("rArm", pj.rElbow?.z || it.z, 0.92), rimCol, 1);
      drawCapsule(ctx, pj.rElbow, pj.rWrist, sc * 0.056, sc * 0.044, partFill("rArm", pj.rWrist?.z || it.z, 1.05), null);

      // Neck & head
      drawCapsule(ctx, pj.chest, pj.neck, sc * 0.072, sc * 0.062, partFill("torso", pj.neck?.z || it.z, 0.85), null);
      if (pj.head) {
        const hr = Math.max(7, sc * 0.135);
        ctx.beginPath();
        ctx.arc(pj.head.x, pj.head.y, hr, 0, Math.PI * 2);
        ctx.fillStyle = partFill("head", pj.head.z, 1.0);
        ctx.fill();
        if (passMode === "beauty") {
          ctx.strokeStyle = preset.rim;
          ctx.lineWidth = 1.6;
          ctx.stroke();
          // Stylized visor/eyes band oriented by actor yaw
          const faceShift = Math.sin((actor.yawDeg || 0) * Math.PI / 180) * hr * 0.28;
          ctx.fillStyle = "#061117";
          ctx.fillRect(pj.head.x - hr * 0.65 + faceShift * 0.5, pj.head.y - hr * 0.24, hr * 1.3, hr * 0.36);
          ctx.fillStyle = preset.key;
          ctx.fillRect(pj.head.x - hr * 0.45 + faceShift * 0.7, pj.head.y - hr * 0.12, hr * 0.32, hr * 0.12);
          ctx.fillRect(pj.head.x + hr * 0.12 + faceShift * 0.7, pj.head.y - hr * 0.12, hr * 0.32, hr * 0.12);
          // Staggered pill name tag so overlapping actors never collide
          const labelTxt = String(actor.name || "Actor");
          ctx.font = "600 10px monospace";
          const tw = Math.ceil(ctx.measureText(labelTxt).width);
          const pillW = tw + 10;
          const pillH = 15;
          let lx = clamp(pj.head.x - pillW * 0.5, 4, w - pillW - 4);
          let ly = pj.head.y - hr - pillH - 6;
          for (const prev of placedLabels) {
            const overlapsX = lx < prev.x + prev.w + 4 && lx + pillW + 4 > prev.x;
            const overlapsY = ly < prev.y + prev.h + 3 && ly + pillH + 3 > prev.y;
            if (overlapsX && overlapsY) {
              ly = prev.y - pillH - 4;
            }
          }
          ly = clamp(ly, 22, h - pillH - 4);
          placedLabels.push({ x: lx, y: ly, w: pillW, h: pillH });
          ctx.save();
          ctx.fillStyle = "rgba(6, 15, 22, 0.82)";
          ctx.strokeStyle = actor.primaryHex || preset.key;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(lx, ly, pillW, pillH, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#ecf3f7";
          ctx.textAlign = "left";
          ctx.fillText(labelTxt, lx + 5, ly + 11);
          ctx.restore();
        }
      }

      // Optional 14-bone skeleton overlay
      if (passMode === "beauty" && overlays.showSkeleton !== false) {
        ctx.save();
        ctx.strokeStyle = "#f59e0b";
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.92;
        for (const [b1, b2] of BONE_EDGES) {
          if (pj[b1] && pj[b2]) {
            ctx.beginPath();
            ctx.moveTo(pj[b1].x, pj[b1].y);
            ctx.lineTo(pj[b2].x, pj[b2].y);
            ctx.stroke();
          }
        }
        for (const p of Object.values(pj)) {
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(p.x, p.y, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Optional Head safe-zone ring
      if (passMode === "beauty" && overlays.showSafeZones !== false && pj.head) {
        ctx.save();
        ctx.strokeStyle = "rgba(248,113,113,0.75)";
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(pj.head.x, pj.head.y, Math.max(12, sc * 0.23), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 5. Beauty atmospheric rain & comic safe-bubble bands
    if (passMode === "beauty") {
      if (preset.rain) {
        ctx.save();
        ctx.strokeStyle = "rgba(204,251,241,0.16)";
        ctx.lineWidth = 1;
        const tPhase = Number(overlays.timeSec || 0) * 180;
        for (let i = 0; i < 42; i++) {
          const rx = ((i * 73 + tPhase * 0.35) % (w + 40)) - 20;
          const ry = ((i * 47 + tPhase) % (h + 40)) - 20;
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - 6, ry + 20);
          ctx.stroke();
        }
        ctx.restore();
      }
      if (overlays.showSafeZones !== false) {
        // Dialogue safe band mapped from 360x220 -> (x:6..348, y:10..74)
        const bx = (6 / 360) * w;
        const by = (10 / 220) * h;
        const bw = (342 / 360) * w;
        const bh = (64 / 220) * h;
        ctx.save();
        ctx.strokeStyle = "rgba(20,184,166,0.72)";
        ctx.fillStyle = "rgba(20,184,166,0.08)";
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = 1.3;
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeRect(bx, by, bw, bh);
        ctx.font = "600 10px monospace";
        ctx.fillStyle = "#5eead4";
        ctx.textAlign = "left";
        ctx.fillText("DIALOGUE SAFE BAND (y:10..74)", bx + 6, by + 14);

        // SFX corner band mapped from 360x220 -> (x:242, y:184, w:106, h:24)
        const sx = (242 / 360) * w;
        const sy = (184 / 220) * h;
        const sw = (106 / 360) * w;
        const sh = (24 / 220) * h;
        ctx.strokeStyle = "rgba(245,158,11,0.78)";
        ctx.fillStyle = "rgba(245,158,11,0.1)";
        ctx.fillRect(sx, sy, sw, sh);
        ctx.strokeRect(sx, sy, sw, sh);
        ctx.fillStyle = "#fcd34d";
        ctx.fillText("SFX ZONE", sx + 6, sy + sh * 0.66);
        ctx.restore();
      }
    }

    return keypoints2d;
  }

  /**
   * Real 3x3 Sobel edge detector applied over Part-ID Mask ImageData.
   */
  function applySobelLineartOverlay(maskCanvas, outCanvas, lineColor = [236, 254, 255]) {
    const w = maskCanvas.width;
    const h = maskCanvas.height;
    outCanvas.width = w;
    outCanvas.height = h;
    const mctx = maskCanvas.getContext("2d", { willReadFrequently: true });
    const octx = outCanvas.getContext("2d");
    const src = mctx.getImageData(0, 0, w, h);
    const dst = octx.createImageData(w, h);
    const d = src.data;
    const o = dst.data;

    const luma = (x, y) => {
      const idx = (y * w + x) * 4;
      return d[idx] * 0.299 + d[idx + 1] * 0.587 + d[idx + 2] * 0.114;
    };

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
          o[idx] = Math.round(d[idx] * 0.45);
          o[idx + 1] = Math.round(d[idx + 1] * 0.45);
          o[idx + 2] = Math.round(d[idx + 2] * 0.45);
          o[idx + 3] = 255;
          continue;
        }
        const gx =
          -luma(x - 1, y - 1) + luma(x + 1, y - 1) -
          2 * luma(x - 1, y) + 2 * luma(x + 1, y) -
          luma(x - 1, y + 1) + luma(x + 1, y + 1);
        const gy =
          -luma(x - 1, y - 1) - 2 * luma(x, y - 1) - luma(x + 1, y - 1) +
          luma(x - 1, y + 1) + 2 * luma(x, y + 1) + luma(x + 1, y + 1);
        const mag = Math.hypot(gx, gy);
        if (mag > 28) {
          o[idx] = lineColor[0];
          o[idx + 1] = lineColor[1];
          o[idx + 2] = lineColor[2];
          o[idx + 3] = 255;
        } else {
          o[idx] = Math.round(d[idx] * 0.48);
          o[idx + 1] = Math.round(d[idx + 1] * 0.48);
          o[idx + 2] = Math.round(d[idx + 2] * 0.48);
          o[idx + 3] = 255;
        }
      }
    }
    octx.putImageData(dst, 0, 0);
    return outCanvas;
  }

  function renderLocalPipeFallback(scene, panelIndex) {
    const cam = scene.camera || { yawDeg: 0, pitchDeg: 8, distance: 4.4, focalMm: 35 };
    const fov = Math.max(18, Math.min(88, Math.round(2 * Math.atan(18 / Math.max(12, cam.focalMm || 35)) * (180 / Math.PI))));
    const a0 = scene.actors?.[0] || { actorId: "actor_a", x: -0.85, z: 0.25, yawDeg: 18, primaryHex: "#0f766e", secondaryHex: "#ccfbf1" };
    const a1 = scene.actors?.[1];
    const lines = [
      `units("m")`,
      `ground_deck = box(22, 22, 0.08, z0=-0.085) | mat("concrete", color="#18202c", roughness=0.45, wear=0.35)`,
      `tower_l = box(1.8, 1.8, 6.2, z0=0) | bevel("vertical", 0.08, segs=2) | move(-4.3, 5.2, 0) | mat("windows", color="#1c2536", color2="#14b8a6", scale=0.45, lit=0.65)`,
      `_leg = capsule((0,0,0.06), (0,0,0.84), 0.085)`,
      `_arm = capsule((0,0,0), (0,0,-0.56), 0.055)`,
      `_half = join(_leg | move(0.11,0,0), _arm | move(0.24,0,1.38))`,
      `_biped = join(_half | mirror(x), tube([(0,0,0.84),(0,0,1.10),(0,0,1.36),(0,0,1.50)], [0.135,0.125,0.145,0.05]), sphere(0.108, at=(0,0,1.61))) | remesh(0.035)`,
      `_rig_1 = skeleton("biped", 1.72)`,
      `_pose_1 = pose(_rig_1, hips=(0, 0, ${Math.round(a0.yawDeg || 0)}), spine=(4, 0, 0), move=(${Number(a0.x).toFixed(2)}, ${Number(-a0.z).toFixed(2)}, 0))`,
      `actor_a = _biped | bind(_pose_1) | smooth(45) | mat("fabric", color="${safeHex(a0.primaryHex, "#0f766e")}", roughness=0.48)`,
      `actor_a_visor = box(0.15, 0.036, 0.042, at=(0, -0.148, 1.62)) | bind(_pose_1, "head") | mat("neon", color="${safeHex(a0.secondaryHex, "#14b8a6")}", emissive="${safeHex(a0.secondaryHex, "#14b8a6")}", emission=5.0)`
    ];
    if (a1) {
      lines.push(
        `_rig_2 = skeleton("biped", 1.72)`,
        `_pose_2 = pose(_rig_2, hips=(0, 0, ${Math.round(a1.yawDeg || 0)}), spine=(3, 0, 0), move=(${Number(a1.x).toFixed(2)}, ${Number(-a1.z).toFixed(2)}, 0))`,
        `actor_b = _biped | bind(_pose_2) | smooth(45) | mat("fabric", color="${safeHex(a1.primaryHex, "#d97706")}", roughness=0.48)`,
        `actor_b_visor = box(0.15, 0.036, 0.042, at=(0, -0.148, 1.62)) | bind(_pose_2, "head") | mat("neon", color="${safeHex(a1.secondaryHex, "#f59e0b")}", emissive="${safeHex(a1.secondaryHex, "#f59e0b")}", emission=5.0)`
      );
    }
    lines.push(
      `world(top="#071319", horizon="#122b36", bottom="#080f14", strength=0.45, fog=0.03, fog_color="#0f242c", fog_height=5.0)`,
      `light("area", at=(-3.2, -3.5, 4.2), look=(0.0, 0.3, 1.0), color="#14b8a6", power=900, size=1.8)`,
      `camera((0.0, -${Number(cam.distance || 4.4).toFixed(2)}, 1.65), (0.0, 0.4, 1.15), fov=${fov})`,
      `render(size=(480, 270), spp=16, ground=false, tonemap="aces")`
    );
    return `// Panel ${panelIndex} offline bob-alien 1.3.1 .pipe\n` + lines.join("\n");
  }

  function renderLocalEnhancePlanFallback(scene, panelIndex) {
    const enh = getEnhancerDefaults();
    return {
      schema: "stage3d.enhance-plan.v1",
      episodeId: scene.episodeId,
      panelIndex,
      backend: enh.backend,
      outputWidth: enh.outputWidth,
      outputHeight: enh.outputHeight,
      targetStyle: enh.targetStyle,
      pass1: {
        stage: "global-enhance",
        denoiseStrength: enh.denoiseStrength,
        controlnetDepthWeight: enh.controlnetDepthWeight,
        controlnetLineartWeight: enh.controlnetLineartWeight
      },
      pass2: {
        stage: "character-face-lock",
        ipAdapterFaceWeight: enh.ipAdapterFaceWeight,
        enableFaceDetailer: enh.enableFaceDetailer,
        anchors: (scene.actors || []).map((a) => ({ actorId: a.actorId, primaryHex: a.primaryHex, secondaryHex: a.secondaryHex }))
      }
    };
  }

  function createOffscreen(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }

  function drawPassToCanvas(canvas, scene, passMode, overlays) {
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext("2d");
    if (passMode === "maskLineart") {
      const tmp = createOffscreen(w, h);
      const tctx = tmp.getContext("2d");
      const kp = drawScenePass(tctx, scene, w, h, "mask", overlays);
      applySobelLineartOverlay(tmp, canvas);
      return kp;
    }
    return drawScenePass(ctx, scene, w, h, passMode, overlays);
  }

  /**
   * Step 4 — Interactive 3D Stage Director
   */
  function mountStep4StageDirector(container, ep, helpers = {}) {
    if (!container || !ep) return;
    const wb = helpers.getWorkerBase ? helpers.getWorkerBase() : "";
    const notify = helpers.notify || (() => {});
    const panelCount = Math.max(1, (ep.panels || []).length);

    let scene = normalizeScene(ep.stage3d, ep);
    let activeActorIdx = 0;
    let activePanelIdx = 1;
    let viewMode = "single"; // "single" | "quad"
    let singlePass = "beauty"; // "beauty" | "albedo" | "depth" | "maskLineart"
    let timelinePct = 0;
    let playing = false;
    let rafId = null;
    let lastTs = 0;
    let playTimeSec = 0;
    let compiledCache = null;
    let activeAdxTab = "ir";
    let dragging = false;
    let dragStart = null;
    const overlays = { showSkeleton: true, showSafeZones: true, showGrid: true };

    container.innerHTML = `<section class="s3d-shell card" aria-label="Interactive 3D Stage Director">
      <div class="s3d-header row-between">
        <div>
          <h3 style="margin:0;">Interactive 3D Stage Director &amp; Multi-Pass Inspector</h3>
          <p class="tiny" style="margin:0.15rem 0 0;">Drag canvas to orbit yaw/pitch. Switch lens presets, scrub cutscene timeline, inspect genuine 4-pass albedo/depth/Part-ID Sobel lineart, or render real <code>bob-alien</code> 3D.</p>
        </div>
        <div class="row" style="gap:0.35rem;">
          <span class="pill mono pill-accent" id="s3d-status" role="status" aria-live="polite">60 FPS Ready · offline IR</span>
        </div>
      </div>

      <div class="s3d-toolbar">
        <div class="s3d-lens-group" role="group" aria-label="Camera lens presets">
          ${LENS_PRESETS.map((mm) => `<button type="button" class="btn btn-sm mono" data-s3d-lens="${mm}" aria-pressed="${Math.round(scene.camera.focalMm) === mm ? "true" : "false"}">${mm}mm</button>`).join("")}
        </div>
        <div class="row" style="gap:0.45rem;">
          <label class="tiny" for="s3d-lighting">Lighting</label>
          <select id="s3d-lighting" class="mono" style="width:auto;min-height:32px;">
            ${Object.entries(LIGHTING_PRESETS).map(([k, v]) => `<option value="${k}" ${scene.lightingPreset === k ? "selected" : ""}>${esc(v.label)}</option>`).join("")}
          </select>
        </div>
        <div class="row" style="gap:0.35rem;" role="group" aria-label="Viewport pass layout">
          <button type="button" class="btn btn-sm" id="s3d-mode-single" aria-pressed="true">Single-Pass</button>
          <button type="button" class="btn btn-sm" id="s3d-mode-quad" aria-pressed="false">4-Up Multi-Pass</button>
        </div>
      </div>

      <div class="s3d-layout">
        <div class="s3d-viewport-wrap">
          <div id="s3d-single-pane">
            <div class="s3d-pass-tabs row" style="gap:0.3rem;margin-bottom:0.4rem;" role="group" aria-label="Active single pass">
              <button type="button" class="btn btn-sm" data-s3d-pass="beauty" aria-pressed="true">3D Stage + Rig</button>
              <button type="button" class="btn btn-sm" data-s3d-pass="albedo" aria-pressed="false">Flat Albedo</button>
              <button type="button" class="btn btn-sm" data-s3d-pass="depth" aria-pressed="false">Depth + Normal</button>
              <button type="button" class="btn btn-sm" data-s3d-pass="maskLineart" aria-pressed="false">Part-ID + Sobel</button>
            </div>
            <div class="s3d-viewport">
              <canvas id="s3d-main-canvas" width="640" height="360" aria-label="Interactive 3D stage canvas. Drag to orbit camera."></canvas>
              <div class="s3d-hud mono" id="s3d-hud"></div>
            </div>
          </div>

          <div class="s3d-pass-grid" id="s3d-quad-pane" hidden>
            <figure class="s3d-pass-card"><figcaption>3D Stage + Rig</figcaption><canvas id="s3d-q-beauty" width="320" height="180"></canvas></figure>
            <figure class="s3d-pass-card"><figcaption>Flat Albedo (#RRGGBB)</figcaption><canvas id="s3d-q-albedo" width="320" height="180"></canvas></figure>
            <figure class="s3d-pass-card"><figcaption>Depth + Normal</figcaption><canvas id="s3d-q-depth" width="320" height="180"></canvas></figure>
            <figure class="s3d-pass-card"><figcaption>Part-ID Mask + Sobel Lineart</figcaption><canvas id="s3d-q-mask" width="320" height="180"></canvas></figure>
          </div>

          <div class="s3d-timeline">
            <div class="row-between" style="margin-bottom:0.35rem;">
              <div class="row" style="gap:0.4rem;">
                <button type="button" class="btn btn-sm btn-primary" id="s3d-play-btn" aria-pressed="false">Play Cutscene</button>
                <span class="tiny mono" id="s3d-time-readout">0% · Panel 1</span>
              </div>
              <div class="s3d-timeline-ticks">
                ${Array.from({ length: panelCount }, (_, i) => `<button type="button" class="btn btn-sm mono" data-s3d-jump="${i + 1}">P${i + 1}</button>`).join("")}
              </div>
            </div>
            <label for="s3d-timeline-range" class="tiny" style="display:block;margin-bottom:0.15rem;">Cutscene Timeline Scrubber (0–100%)</label>
            <input type="range" id="s3d-timeline-range" min="0" max="100" step="0.5" value="0" />
          </div>

          <div class="row s3d-overlays-row" style="gap:0.9rem;margin-top:0.55rem;">
            <label class="tiny row" style="gap:0.3rem;cursor:pointer;"><input type="checkbox" id="s3d-ov-skel" checked /> 14-Bone Skeleton Rig</label>
            <label class="tiny row" style="gap:0.3rem;cursor:pointer;"><input type="checkbox" id="s3d-ov-safe" checked /> Head Safe-Zones &amp; Bubble Bands</label>
            <label class="tiny row" style="gap:0.3rem;cursor:pointer;"><input type="checkbox" id="s3d-ov-grid" checked /> Grid &amp; Horizon</label>
          </div>
        </div>

        <div class="s3d-controls-col">
          <fieldset class="s3d-fieldset">
            <legend>Camera Orbit &amp; Zoom</legend>
            <div class="s3d-slider-row">
              <label for="s3d-cam-zoom" class="tiny">Distance (<span id="s3d-cam-zoom-v">${scene.camera.distance.toFixed(1)}m</span>)</label>
              <input type="range" id="s3d-cam-zoom" min="2" max="10" step="0.1" value="${scene.camera.distance}" />
            </div>
            <div class="row" style="gap:0.35rem;margin-top:0.35rem;">
              <button type="button" class="btn btn-sm" id="s3d-cam-reset">Reset Camera</button>
              <span class="tiny mono" id="s3d-cam-angles"></span>
            </div>
          </fieldset>

          <fieldset class="s3d-fieldset">
            <legend>Actor Controls</legend>
            <div class="s3d-actor-row">
              <label for="s3d-actor-sel" class="tiny">Actor</label>
              <select id="s3d-actor-sel" class="mono">
                ${scene.actors.map((a, idx) => `<option value="${idx}">${esc(a.name)} (${esc(a.role)})</option>`).join("")}
              </select>
            </div>
            <div class="row" style="gap:0.45rem;margin-bottom:0.45rem;" id="s3d-actor-anchors"></div>
            <div class="s3d-actor-row">
              <label for="s3d-actor-pose" class="tiny">Pose</label>
              <select id="s3d-actor-pose" class="mono">
                ${POSES.map((p) => `<option value="${p}">${p}</option>`).join("")}
              </select>
            </div>
            <div class="s3d-slider-row">
              <label for="s3d-actor-x" class="tiny">Position X (<span id="s3d-actor-x-v">0.0m</span>)</label>
              <input type="range" id="s3d-actor-x" min="-3.5" max="3.5" step="0.05" value="0" />
            </div>
            <div class="s3d-slider-row">
              <label for="s3d-actor-z" class="tiny">Position Z (<span id="s3d-actor-z-v">0.0m</span>)</label>
              <input type="range" id="s3d-actor-z" min="-3.5" max="2.8" step="0.05" value="0" />
            </div>
            <div class="s3d-slider-row">
              <label for="s3d-actor-yaw" class="tiny">Yaw (<span id="s3d-actor-yaw-v">0°</span>)</label>
              <input type="range" id="s3d-actor-yaw" min="-180" max="180" step="1" value="0" />
            </div>
          </fieldset>

          <fieldset class="s3d-fieldset">
            <legend>Actions &amp; Real <code>bob-alien</code> Bridge</legend>
            <div class="s3d-action-stack">
              <button type="button" class="btn btn-sm btn-primary" id="s3d-save-ir">Save Scene IR (R2)</button>
              <button type="button" class="btn btn-sm" id="s3d-render-bob">Render Real bob-alien 3D</button>
              <button type="button" class="btn btn-sm" id="s3d-capture-panel">Capture Keyframe &rarr; Panel <span id="s3d-cap-pnum">1</span></button>
            </div>
            <div class="s3d-bob-result" id="s3d-bob-result" hidden></div>
          </fieldset>
        </div>
      </div>

      <details class="s3d-adx-drawer" id="s3d-adx-drawer">
        <summary>Agentic DX Drawer — Scene IR, <code>bob-alien .pipe</code>, Enhance Plan &amp; ADX <code>curl</code></summary>
        <div class="s3d-adx-body">
          <div class="row-between" style="margin-bottom:0.45rem;">
            <div class="s3d-adx-tabs row" role="tablist" aria-label="Agentic DX artifacts">
              <button type="button" class="btn btn-sm" role="tab" data-adx-tab="ir" aria-selected="true">Scene IR JSON</button>
              <button type="button" class="btn btn-sm" role="tab" data-adx-tab="pipe" aria-selected="false">bob-alien .pipe</button>
              <button type="button" class="btn btn-sm" role="tab" data-adx-tab="plan" aria-selected="false">Enhance Plan JSON</button>
              <button type="button" class="btn btn-sm" role="tab" data-adx-tab="curl" aria-selected="false">curl / ADX</button>
            </div>
            <button type="button" class="btn btn-sm btn-primary" id="s3d-adx-copy">Copy Active Tab</button>
          </div>
          <pre class="code-box" id="s3d-adx-code" style="max-height:220px;overflow-y:auto;"></pre>
        </div>
      </details>
    </section>`;

    const $ = (sel) => container.querySelector(sel);
    const setStatus = (msg, cls = "pill mono pill-accent") => {
      const el = $("#s3d-status");
      if (el) { el.className = cls; el.textContent = msg; }
    };

    const syncActorInputs = () => {
      const a = scene.actors[activeActorIdx] || scene.actors[0];
      if (!a) return;
      $("#s3d-actor-pose").value = a.pose;
      $("#s3d-actor-x").value = String(a.x);
      $("#s3d-actor-z").value = String(a.z);
      $("#s3d-actor-yaw").value = String(Math.round(a.yawDeg));
      $("#s3d-actor-x-v").textContent = `${Number(a.x).toFixed(2)}m`;
      $("#s3d-actor-z-v").textContent = `${Number(a.z).toFixed(2)}m`;
      $("#s3d-actor-yaw-v").textContent = `${Math.round(a.yawDeg)}°`;
      $("#s3d-actor-anchors").innerHTML = `
        <span class="s3d-anchor-swatch" title="Locked primary anchor"><span style="background:${esc(a.primaryHex)}"></span>${esc(a.primaryHex)}</span>
        <span class="s3d-anchor-swatch" title="Locked secondary anchor"><span style="background:${esc(a.secondaryHex)}"></span>${esc(a.secondaryHex)}</span>
      `;
    };

    const syncCameraUi = () => {
      $("#s3d-cam-zoom").value = String(scene.camera.distance.toFixed(1));
      $("#s3d-cam-zoom-v").textContent = `${scene.camera.distance.toFixed(1)}m`;
      $("#s3d-cam-angles").textContent = `yaw ${Math.round(scene.camera.yawDeg)}° · pitch ${Math.round(scene.camera.pitchDeg)}° · ${Math.round(scene.camera.focalMm)}mm`;
      container.querySelectorAll("[data-s3d-lens]").forEach((b) => {
        b.setAttribute("aria-pressed", Math.round(scene.camera.focalMm) === Number(b.dataset.s3dLens) ? "true" : "false");
      });
    };

    const getEffectiveScene = () => (playing || timelinePct > 0.1 ? interpolateSceneAt(scene, timelinePct / 100) : scene);

    const drawFrame = () => {
      const eff = getEffectiveScene();
      const ov = { ...overlays, timeSec: playTimeSec };
      if (viewMode === "quad") {
        drawPassToCanvas($("#s3d-q-beauty"), eff, "beauty", ov);
        drawPassToCanvas($("#s3d-q-albedo"), eff, "albedo", ov);
        drawPassToCanvas($("#s3d-q-depth"), eff, "depth", ov);
        drawPassToCanvas($("#s3d-q-mask"), eff, "maskLineart", ov);
      } else {
        drawPassToCanvas($("#s3d-main-canvas"), eff, singlePass, ov);
        const hud = $("#s3d-hud");
        if (hud) {
          hud.textContent = `${Math.round(eff.camera.focalMm)}mm · yaw ${Math.round(eff.camera.yawDeg)}° · pitch ${Math.round(eff.camera.pitchDeg)}° · ${eff.actors.length} actors · ${singlePass}`;
        }
      }
      $("#s3d-cap-pnum").textContent = String(activePanelIdx);
    };

    const renderAdxContent = () => {
      const code = $("#s3d-adx-code");
      if (!code) return;
      if (activeAdxTab === "ir") {
        code.textContent = JSON.stringify(scene, null, 2);
      } else if (activeAdxTab === "pipe") {
        code.textContent = compiledCache?.bobPipeScript || renderLocalPipeFallback(scene, activePanelIdx);
      } else if (activeAdxTab === "plan") {
        code.textContent = JSON.stringify(compiledCache?.enhancePlan || renderLocalEnhancePlanFallback(scene, activePanelIdx), null, 2);
      } else {
        const origin = wb || "http://127.0.0.1:8787";
        const bridge = getBridgeUrl();
        code.textContent = [
          `# 1. Discover full ADX schema`,
          `curl -s ${origin}/v1/studio/adx/schema | jq '.version, .routes | keys'`,
          ``,
          `# 2. Fetch or save Stage-3D Scene IR`,
          `curl -s ${origin}/v1/studio/episodes/${ep.episodeId}/stage3d | jq '.stage3d.camera'`,
          ``,
          `# 3. Compile Panel ${activePanelIdx} -> keypoints2d + bob-alien .pipe + Enhance Plan`,
          `curl -s -X POST ${origin}/v1/studio/episodes/${ep.episodeId}/stage3d/compile \\`,
          `  -H 'content-type: application/json' -d '{"panelIndex":${activePanelIdx}}' | jq`,
          ``,
          `# 4. Render real bob-alien 3D multi-pass PNG + SVG lineart`,
          `curl -s -X POST ${bridge}/v1/render-passes \\`,
          `  -H 'content-type: application/json' -d '{"panelIndex":${activePanelIdx},"width":640,"height":360}' | jq '.ok,.ms,.visibility'`
        ].join("\n");
      }
    };

    const fetchCompileIfAvailable = async () => {
      if (!wb) return;
      try {
        const res = await fetch(`${wb}/v1/studio/episodes/${encodeURIComponent(ep.episodeId)}/stage3d/compile`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ panelIndex: activePanelIdx })
        });
        if (res.ok) {
          compiledCache = await res.json();
          if ($("#s3d-adx-drawer")?.open) renderAdxContent();
        }
      } catch { /* offline fallback remains */ }
    };

    // Animation loop for cutscene playback
    const tick = (ts) => {
      if (!playing) { rafId = null; return; }
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      playTimeSec += dt;
      timelinePct = (timelinePct + dt * 14) % 100;
      const pIdx = clamp(1 + Math.floor((timelinePct / 100) * panelCount), 1, panelCount);
      activePanelIdx = pIdx;
      $("#s3d-timeline-range").value = String(timelinePct.toFixed(1));
      $("#s3d-time-readout").textContent = `${Math.round(timelinePct)}% · Panel ${pIdx}`;
      drawFrame();
      rafId = requestAnimationFrame(tick);
    };

    // Wire pointer orbit on main canvas
    const mainCanvas = $("#s3d-main-canvas");
    mainCanvas.addEventListener("pointerdown", (e) => {
      dragging = true;
      dragStart = { x: e.clientX, y: e.clientY, yaw: scene.camera.yawDeg, pitch: scene.camera.pitchDeg };
      mainCanvas.setPointerCapture(e.pointerId);
    });
    mainCanvas.addEventListener("pointermove", (e) => {
      if (!dragging || !dragStart) return;
      playing = false;
      $("#s3d-play-btn").textContent = "Play Cutscene";
      $("#s3d-play-btn").setAttribute("aria-pressed", "false");
      scene.camera.yawDeg = dragStart.yaw - (e.clientX - dragStart.x) * 0.45;
      scene.camera.pitchDeg = clamp(dragStart.pitch + (e.clientY - dragStart.y) * 0.35, -18, 72);
      timelinePct = 0;
      $("#s3d-timeline-range").value = "0";
      syncCameraUi();
      drawFrame();
    });
    const endDrag = () => { dragging = false; dragStart = null; };
    mainCanvas.addEventListener("pointerup", endDrag);
    mainCanvas.addEventListener("pointercancel", endDrag);

    mainCanvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      scene.camera.distance = clamp(scene.camera.distance + e.deltaY * 0.006, 2, 10);
      syncCameraUi();
      drawFrame();
    }, { passive: false });

    // Toolbar controls
    container.querySelectorAll("[data-s3d-lens]").forEach((btn) => {
      btn.addEventListener("click", () => {
        scene.camera.focalMm = Number(btn.dataset.s3dLens);
        timelinePct = 0;
        syncCameraUi();
        drawFrame();
      });
    });

    $("#s3d-lighting").addEventListener("change", (e) => {
      scene.lightingPreset = e.target.value;
      drawFrame();
    });

    const setMode = (mode) => {
      viewMode = mode;
      $("#s3d-single-pane").hidden = mode !== "single";
      $("#s3d-quad-pane").hidden = mode !== "quad";
      $("#s3d-mode-single").setAttribute("aria-pressed", mode === "single" ? "true" : "false");
      $("#s3d-mode-quad").setAttribute("aria-pressed", mode === "quad" ? "true" : "false");
      drawFrame();
    };
    $("#s3d-mode-single").addEventListener("click", () => setMode("single"));
    $("#s3d-mode-quad").addEventListener("click", () => setMode("quad"));

    container.querySelectorAll("[data-s3d-pass]").forEach((btn) => {
      btn.addEventListener("click", () => {
        singlePass = btn.dataset.s3dPass;
        container.querySelectorAll("[data-s3d-pass]").forEach((b) => b.setAttribute("aria-pressed", b === btn ? "true" : "false"));
        drawFrame();
      });
    });

    // Timeline
    $("#s3d-timeline-range").addEventListener("input", (e) => {
      timelinePct = Number(e.target.value);
      activePanelIdx = clamp(1 + Math.round((timelinePct / 100) * Math.max(0, panelCount - 1)), 1, panelCount);
      $("#s3d-time-readout").textContent = `${Math.round(timelinePct)}% · Panel ${activePanelIdx}`;
      drawFrame();
    });

    container.querySelectorAll("[data-s3d-jump]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pNum = Number(btn.dataset.s3dJump);
        activePanelIdx = pNum;
        timelinePct = panelCount <= 1 ? 0 : ((pNum - 1) / (panelCount - 1)) * 100;
        $("#s3d-timeline-range").value = String(timelinePct);
        $("#s3d-time-readout").textContent = `${Math.round(timelinePct)}% · Panel ${pNum}`;
        drawFrame();
        void fetchCompileIfAvailable();
      });
    });

    $("#s3d-play-btn").addEventListener("click", () => {
      playing = !playing;
      $("#s3d-play-btn").textContent = playing ? "Pause" : "Play Cutscene";
      $("#s3d-play-btn").setAttribute("aria-pressed", playing ? "true" : "false");
      if (playing) {
        lastTs = 0;
        if (!rafId) rafId = requestAnimationFrame(tick);
      }
    });

    // Overlays
    $("#s3d-ov-skel").addEventListener("change", (e) => { overlays.showSkeleton = e.target.checked; drawFrame(); });
    $("#s3d-ov-safe").addEventListener("change", (e) => { overlays.showSafeZones = e.target.checked; drawFrame(); });
    $("#s3d-ov-grid").addEventListener("change", (e) => { overlays.showGrid = e.target.checked; drawFrame(); });

    // Camera sliders
    $("#s3d-cam-zoom").addEventListener("input", (e) => {
      scene.camera.distance = Number(e.target.value);
      syncCameraUi();
      drawFrame();
    });
    $("#s3d-cam-reset").addEventListener("click", () => {
      const def = buildDefaultScene(ep);
      scene.camera = { ...def.camera };
      timelinePct = 0;
      $("#s3d-timeline-range").value = "0";
      syncCameraUi();
      drawFrame();
    });

    // Actor controls
    $("#s3d-actor-sel").addEventListener("change", (e) => { activeActorIdx = Number(e.target.value); syncActorInputs(); });
    const updateActor = (fn) => {
      const a = scene.actors[activeActorIdx];
      if (!a) return;
      fn(a);
      timelinePct = 0;
      syncActorInputs();
      drawFrame();
    };
    $("#s3d-actor-pose").addEventListener("change", (e) => updateActor((a) => { a.pose = e.target.value; }));
    $("#s3d-actor-x").addEventListener("input", (e) => updateActor((a) => { a.x = Number(e.target.value); }));
    $("#s3d-actor-z").addEventListener("input", (e) => updateActor((a) => { a.z = Number(e.target.value); }));
    $("#s3d-actor-yaw").addEventListener("input", (e) => updateActor((a) => { a.yawDeg = Number(e.target.value); }));

    // Save Scene IR to R2
    $("#s3d-save-ir").addEventListener("click", async () => {
      ep.stage3d = scene;
      if (helpers.saveActiveEp) helpers.saveActiveEp(ep);
      if (!wb) {
        setStatus("Saved locally (offline)", "pill mono pill-warn");
        notify("Saved Scene IR locally (no Worker origin).");
        return;
      }
      setStatus("Saving to R2...", "pill mono pill-warn");
      try {
        const res = await fetch(`${wb}/v1/studio/episodes/${encodeURIComponent(ep.episodeId)}/stage3d`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ stage3d: scene })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        setStatus(`Saved R2 (${json.source || "r2"})`, "pill mono pill-ok");
        notify(`Scene IR saved to Cloudflare R2 (${json.key || "stage3d"}).`);
        if ($("#s3d-adx-drawer")?.open) renderAdxContent();
      } catch (err) {
        setStatus("Saved local (R2 error)", "pill mono pill-warn");
        notify(`R2 save warning: ${err.message}`, true);
      }
    });

    // Render Real bob-alien 3D via :8421 bridge
    $("#s3d-render-bob").addEventListener("click", async () => {
      const bridge = getBridgeUrl();
      const box = $("#s3d-bob-result");
      box.hidden = false;
      box.innerHTML = `<div class="tiny mono">Calling ${esc(bridge)}/v1/render-passes ...</div>`;
      setStatus("Rendering bob-alien 3D...", "pill mono pill-warn");
      try {
        const effForBridge = getEffectiveScene();
        const bridgeScene = {
          ...effForBridge,
          camera: { ...effForBridge.camera, lensMm: Math.round(effForBridge.camera.focalMm || 35) }
        };
        const res = await fetch(`${bridge}/v1/render-passes`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            scene: bridgeScene,
            panelIndex: activePanelIdx,
            width: 480,
            height: 270
          })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const pngRaw = data.passes?.renderedPng || "";
        const pngSrc = pngRaw.startsWith("data:") ? pngRaw : `data:image/png;base64,${pngRaw}`;
        const svgRaw = data.passes?.lineartSvg || "";
        const svgSrc = svgRaw
          ? (svgRaw.startsWith("data:") ? svgRaw : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgRaw)}`)
          : "";
        const visTxt = data.visibility
          ? `${Object.keys(data.visibility.parts || data.visibility).length} vis keys`
          : "n/a";
        box.innerHTML = `
          <div class="row-between" style="margin-bottom:0.35rem;">
            <span class="pill mono pill-ok">bob-alien · ${esc(data.ms ?? "?")} ms</span>
            <span class="tiny mono">${esc(visTxt)}</span>
          </div>
          <div class="grid-2" style="gap:0.4rem;">
            <figure style="margin:0;"><figcaption class="tiny mono">Rendered PNG</figcaption><img src="${esc(pngSrc)}" alt="bob-alien 3D rendered panel" style="width:100%;border-radius:6px;border:1px solid var(--border-strong);display:block;" /></figure>
            <figure style="margin:0;"><figcaption class="tiny mono">Lineart SVG</figcaption>${svgSrc ? `<img src="${esc(svgSrc)}" alt="bob-alien SVG lineart pass" style="width:100%;border-radius:6px;border:1px solid var(--border-strong);background:#081014;display:block;" />` : '<span class="tiny">No SVG returned</span>'}</figure>
          </div>
        `;
        if (data.pipeScript) {
          compiledCache = { ...(compiledCache || {}), bobPipeScript: data.pipeScript };
          if ($("#s3d-adx-drawer")?.open) renderAdxContent();
        }
        setStatus(`bob-alien rendered (${data.ms ?? "?"} ms)`, "pill mono pill-ok");
        notify(`Real bob-alien 3D render complete (${data.ms ?? "?"} ms).`);
      } catch (err) {
        box.innerHTML = `<div class="tiny" style="color:var(--red);">Bridge offline at <code>${esc(bridge)}</code>: ${esc(err.message)}</div>`;
        setStatus("Bridge offline (:8421)", "pill mono pill-err");
        notify(`bob-alien bridge error: ${err.message}`, true);
      }
    });

    // Capture Keyframe -> Panel N
    $("#s3d-capture-panel").addEventListener("click", async () => {
      const targetPanel = ep.panels?.[activePanelIdx - 1];
      const eff = getEffectiveScene();
      if (targetPanel) {
        targetPanel.lens = `${Math.round(eff.camera.focalMm)}mm`;
        targetPanel.layers = targetPanel.layers || {};
        targetPanel.layers.character = targetPanel.layers.character || {};
        targetPanel.layers.character.pose = eff.actors[0]?.pose || "standing";
      }
      ep.stage3d = scene;
      if (helpers.saveActiveEp) helpers.saveActiveEp(ep);

      if (!wb) {
        notify(`Captured keyframe locally to Panel ${activePanelIdx}.`);
        return;
      }
      try {
        const res = await fetch(`${wb}/v1/studio/episodes/${encodeURIComponent(ep.episodeId)}/stage3d/capture-panel`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ panelIndex: activePanelIdx, stage3d: eff })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        setStatus(`Captured -> Panel ${activePanelIdx}`, "pill mono pill-ok");
        notify(`Captured 3D keyframe to Panel ${activePanelIdx} (${(json.keypoints2d || []).length} actor rigs).`);
      } catch (err) {
        notify(`Capture warning: ${err.message}`, true);
      }
    });

    // Agentic DX Drawer tabs
    $("#s3d-adx-drawer").addEventListener("toggle", (e) => {
      if (e.target.open) {
        renderAdxContent();
        if (activeAdxTab === "pipe" || activeAdxTab === "plan") void fetchCompileIfAvailable();
      }
    });
    container.querySelectorAll("[data-adx-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeAdxTab = btn.dataset.adxTab;
        container.querySelectorAll("[data-adx-tab]").forEach((b) => b.setAttribute("aria-selected", b === btn ? "true" : "false"));
        renderAdxContent();
        if (activeAdxTab === "pipe" || activeAdxTab === "plan") void fetchCompileIfAvailable();
      });
    });
    $("#s3d-adx-copy").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText($("#s3d-adx-code").textContent);
        notify(`Copied ${activeAdxTab} snippet to clipboard.`);
      } catch {
        notify("Copy failed.", true);
      }
    });

    // Initial instant offline render
    syncCameraUi();
    syncActorInputs();
    drawFrame();

    // Non-blocking hydrate from R2 Stage-3D endpoint
    if (wb) {
      fetch(`${wb}/v1/studio/episodes/${encodeURIComponent(ep.episodeId)}/stage3d`)
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (json?.stage3d) {
            scene = normalizeScene(json.stage3d, ep);
            ep.stage3d = scene;
            $("#s3d-lighting").value = scene.lightingPreset;
            syncCameraUi();
            syncActorInputs();
            drawFrame();
            setStatus(`Synced R2 (${json.source || "r2"}) · 60 FPS`, "pill mono pill-ok");
          }
        })
        .catch(() => {});
    }
  }

  /**
   * Step 5 — 3D → Diffusion Neural Enhancer Workbench
   */
  function mountStep5Enhancer(container, ep, panel, helpers = {}) {
    if (!container || !ep || !panel) return;
    const R = getRuntime();
    const wb = helpers.getWorkerBase ? helpers.getWorkerBase() : "";
    const notify = helpers.notify || (() => {});
    const enhCfg = getEnhancerDefaults();
    const stackCfg = R ? R.loadAdminConfig().stack : {};
    const isHttpBackend = ["liteca-http", "byo-diffusion", "local-diffusion-http"].includes(enhCfg.backend);
    const hasDiffHttp = isHttpBackend && Boolean(stackCfg.diffusionServerUrl);
    const initialBackendLabel = hasDiffHttp ? "Local Diffusion HTTP" : "Local Neural Blend + liteca-alien.wasm";

    const scene = normalizeScene(ep.stage3d, ep);
    const kfs = scene.keyframes || [];
    const kf = kfs.find((k) => Number(k.panelIndex) === Number(panel.panelIndex));
    const panelScene = kf
      ? {
          ...scene,
          camera: { ...kf.camera },
          actors: scene.actors.map((a) => {
            const ka = kf.actors?.find((x) => x.actorId === a.actorId);
            return ka ? { ...a, ...ka } : a;
          })
        }
      : scene;

    let compareMode = "split"; // "split" | "side"
    let splitPct = 52;
    let lastEnhancedCanvas = null;

    container.innerHTML = `<section class="s3d-shell card" aria-label="3D to Diffusion Neural Enhancer Workbench" style="margin-bottom:0.9rem;">
      <div class="row-between" style="margin-bottom:0.65rem;">
        <div>
          <h3 style="margin:0;">3D &rarr; Diffusion Neural Enhancer (Panel ${esc(panel.panelIndex)})</h3>
          <p class="tiny" style="margin:0.15rem 0 0;">2-Pass stylized enhancement locked to 3D silhouette, depth fog, Sobel ink contours &amp; <code>#RRGGBB</code> anchors.</p>
        </div>
        <div class="row" style="gap:0.35rem;">
          <span class="pill mono pill-accent" id="s3d-enh-backend">${esc(initialBackendLabel)}</span>
          <span class="pill mono" id="s3d-enh-stat" role="status" aria-live="polite">Ready</span>
        </div>
      </div>

      <div class="grid-4 s3d-enh-controls" style="gap:0.6rem;margin-bottom:0.75rem;">
        <div>
          <label class="tiny" for="s3d-enh-denoise">Denoise (<span id="s3d-enh-denoise-v">${enhCfg.denoiseStrength.toFixed(2)}</span>)</label>
          <input type="range" id="s3d-enh-denoise" min="0.05" max="0.95" step="0.05" value="${enhCfg.denoiseStrength}" />
        </div>
        <div>
          <label class="tiny" for="s3d-enh-lineart">Lineart Weight (<span id="s3d-enh-lineart-v">${enhCfg.controlnetLineartWeight.toFixed(2)}</span>)</label>
          <input type="range" id="s3d-enh-lineart" min="0" max="1.5" step="0.05" value="${enhCfg.controlnetLineartWeight}" />
        </div>
        <div>
          <label class="tiny" for="s3d-enh-style">Target Style</label>
          <select id="s3d-enh-style" class="mono">
            ${ENHANCE_STYLES.map((s) => `<option value="${s.id}" ${enhCfg.targetStyle === s.id ? "selected" : ""}>${esc(s.label)}</option>`).join("")}
          </select>
        </div>
        <label class="tiny row" style="gap:0.35rem;align-self:end;padding-bottom:0.35rem;cursor:pointer;">
          <input type="checkbox" id="s3d-enh-face" ${enhCfg.enableFaceDetailer ? "checked" : ""} /> Pass 2 Face / Visor Lock
        </label>
      </div>

      <div class="row-between" style="margin-bottom:0.45rem;">
        <div class="row" style="gap:0.35rem;" role="group" aria-label="Comparison view mode">
          <button type="button" class="btn btn-sm" id="s3d-cmp-split" aria-pressed="true">Split Slider</button>
          <button type="button" class="btn btn-sm" id="s3d-cmp-side" aria-pressed="false">Side-by-Side</button>
        </div>
        <div class="row" style="gap:0.35rem;">
          <button type="button" class="btn btn-sm btn-primary" id="s3d-enh-run">Run 2-Pass Enhance</button>
          <button type="button" class="btn btn-sm" id="s3d-enh-apply" disabled>Apply Enhanced to Panel ${esc(panel.panelIndex)}</button>
          <button type="button" class="btn btn-sm" id="s3d-enh-copy-plan">Copy Enhance Plan JSON</button>
        </div>
      </div>

      <div id="s3d-compare-wrap" class="s3d-compare">
        <div class="s3d-compare-stage" id="s3d-compare-stage">
          <canvas id="s3d-enh-before" width="640" height="360" aria-label="Before: 3D control pass"></canvas>
          <div class="s3d-compare-after" id="s3d-compare-after" style="clip-path:inset(0 0 0 52%);">
            <canvas id="s3d-enh-after" width="640" height="360" aria-label="After: neural enhanced artwork"></canvas>
          </div>
          <div class="s3d-compare-handle" id="s3d-compare-handle" style="left:52%;" aria-hidden="true"><span>&harr;</span></div>
          <div class="s3d-compare-badge s3d-badge-left mono">BEFORE · 3D Control Pass</div>
          <div class="s3d-compare-badge s3d-badge-right mono">AFTER · Neural Enhanced</div>
        </div>
        <div class="s3d-compare-slider-bar">
          <label for="s3d-compare-range" class="tiny mono">Before &harr; After Split (<span id="s3d-compare-pct">52%</span>)</label>
          <input type="range" id="s3d-compare-range" min="0" max="100" step="1" value="52" />
        </div>
      </div>

      <div id="s3d-side-wrap" class="s3d-side-by-side" hidden>
        <figure class="s3d-pass-card"><figcaption>Before: 3D Control Pass</figcaption><canvas id="s3d-side-before" width="480" height="270"></canvas></figure>
        <figure class="s3d-pass-card"><figcaption>After: Neural Enhanced</figcaption><canvas id="s3d-side-after" width="480" height="270"></canvas></figure>
      </div>
    </section>`;

    const $ = (sel) => container.querySelector(sel);
    const beforeC = $("#s3d-enh-before");
    const afterC = $("#s3d-enh-after");
    const sideBefore = $("#s3d-side-before");
    const sideAfter = $("#s3d-side-after");

    const drawBefore = () => {
      drawPassToCanvas(beforeC, panelScene, "beauty", { showSkeleton: false, showSafeZones: false, showGrid: true });
      sideBefore.getContext("2d").drawImage(beforeC, 0, 0, sideBefore.width, sideBefore.height);
    };

    const updateSplit = (pct) => {
      splitPct = clamp(Math.round(pct), 0, 100);
      $("#s3d-compare-after").style.clipPath = `inset(0 0 0 ${splitPct}%)`;
      $("#s3d-compare-handle").style.left = `${splitPct}%`;
      $("#s3d-compare-range").value = String(splitPct);
      $("#s3d-compare-pct").textContent = `${splitPct}%`;
    };

    // Synthesize crisp Ben-Day halftone pattern
    const makeHalftonePattern = (ctx, inkColor) => {
      const p = createOffscreen(6, 6);
      const pc = p.getContext("2d");
      pc.fillStyle = inkColor;
      pc.beginPath();
      pc.arc(1.5, 1.5, 1.1, 0, Math.PI * 2);
      pc.arc(4.5, 4.5, 1.0, 0, Math.PI * 2);
      pc.fill();
      return ctx.createPattern(p, "repeat");
    };

    const runLocalTwoPassEnhance = async (fallbackNote = "") => {
      const t0 = performance.now();
      const w = afterC.width;
      const h = afterC.height;
      const actx = afterC.getContext("2d");
      const denoise = Number($("#s3d-enh-denoise").value);
      const lineWeight = Number($("#s3d-enh-lineart").value);
      const style = $("#s3d-enh-style").value;
      const faceLock = $("#s3d-enh-face").checked;

      // Render genuine offscreen passes
      const albedoC = createOffscreen(w, h);
      const depthC = createOffscreen(w, h);
      const maskC = createOffscreen(w, h);
      const lineC = createOffscreen(w, h);
      drawScenePass(albedoC.getContext("2d"), panelScene, w, h, "albedo", {});
      drawScenePass(depthC.getContext("2d"), panelScene, w, h, "depth", {});
      const kp = drawScenePass(maskC.getContext("2d"), panelScene, w, h, "mask", {});
      const inkRgb = style === "warm-editorial" ? [38, 22, 12] : [6, 14, 18];
      applySobelLineartOverlay(maskC, lineC, style === "sumi-mono" ? [245, 245, 245] : [204, 251, 241]);

      // Pass 1: Global Enhance — real liteca-alien.wasm blended with 3D albedo + depth fog
      actx.clearRect(0, 0, w, h);
      actx.drawImage(beforeC, 0, 0);

      let usedLiteCa = false;
      if (R && typeof R.ensureLiteCa === "function") {
        try {
          const sdk = await R.ensureLiteCa();
          const lcRes = sdk.runSceneCached({
            scene: style === "warm-editorial" ? "sunset" : style === "sumi-mono" ? "aurora" : "synthwave",
            mode: "ab_k1_ttc",
            attn: "relu",
            steps: 6,
            seed: 42 + (panel.panelIndex || 1) * 11
          });
          const lcCanvas = createOffscreen(sdk.SCENE_WIDTH, sdk.SCENE_HEIGHT);
          const rgba = lcRes.rgba || lcRes.pixels || lcRes.image;
          lcCanvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(rgba), sdk.SCENE_WIDTH, sdk.SCENE_HEIGHT), 0, 0);
          actx.save();
          actx.globalAlpha = clamp(0.28 + denoise * 0.55, 0.22, 0.78);
          actx.globalCompositeOperation = "screen";
          actx.drawImage(lcCanvas, 0, 0, w, h);
          actx.restore();
          usedLiteCa = true;
        } catch {
          usedLiteCa = false;
        }
      }

      // Blend flat albedo anchors for strong color fidelity
      actx.save();
      actx.globalAlpha = clamp(0.32 + (1 - denoise) * 0.36, 0.22, 0.68);
      actx.globalCompositeOperation = "color";
      actx.drawImage(albedoC, 0, 0);
      actx.restore();

      // Atmospheric depth grade
      actx.save();
      actx.globalAlpha = clamp(enhCfg.controlnetDepthWeight * 0.24, 0, 0.32);
      actx.globalCompositeOperation = "soft-light";
      actx.drawImage(depthC, 0, 0);
      actx.restore();

      // Stylized Ben-Day halftone shadows
      if (style !== "sumi-mono") {
        const pat = makeHalftonePattern(actx, style === "warm-editorial" ? "rgba(180,83,9,0.2)" : "rgba(6,16,22,0.28)");
        if (pat) {
          actx.save();
          actx.fillStyle = pat;
          actx.fillRect(0, 0, w, h);
          actx.restore();
        }
      }
      const t1 = Math.round(performance.now() - t0);

      // Pass 2: Character & Face Lock — crisp #RRGGBB silhouette + Sobel ink contours + visor/eyes detailer
      const tPass2 = performance.now();
      if (lineWeight > 0.02) {
        actx.save();
        actx.globalAlpha = clamp(lineWeight * 0.72, 0.1, 0.96);
        actx.globalCompositeOperation = "screen";
        actx.drawImage(lineC, 0, 0);
        actx.restore();
      }

      if (style === "sumi-mono") {
        actx.save();
        actx.globalCompositeOperation = "saturation";
        actx.fillStyle = "#808080";
        actx.fillRect(0, 0, w, h);
        actx.restore();
      } else if (style === "neo-noir-ink") {
        actx.save();
        actx.strokeStyle = `rgba(${inkRgb.join(",")},0.6)`;
        actx.lineWidth = 4;
        actx.strokeRect(2, 2, w - 4, h - 4);
        actx.restore();
      }

      // Face & Visor detailer highlights aligned with real 3D projected head keypoints
      if (faceLock && kp.length) {
        for (const actorKp of kp) {
          const head = actorKp.joints?.head;
          const actor = panelScene.actors.find((a) => a.actorId === actorKp.actorId);
          if (!head || !actor) continue;
          actx.save();
          const gr = actx.createRadialGradient(head[0], head[1], 2, head[0], head[1], 26);
          gr.addColorStop(0, actor.secondaryHex + "99");
          gr.addColorStop(0.55, actor.primaryHex + "44");
          gr.addColorStop(1, "transparent");
          actx.fillStyle = gr;
          actx.beginPath();
          actx.arc(head[0], head[1], 26, 0, Math.PI * 2);
          actx.fill();

          // Sharp comic visor highlight
          actx.fillStyle = "#061117";
          actx.fillRect(head[0] - 11, head[1] - 4, 22, 6);
          actx.fillStyle = "#5eead4";
          actx.fillRect(head[0] - 8, head[1] - 2, 6, 2);
          actx.fillRect(head[0] + 2, head[1] - 2, 6, 2);
          actx.restore();
        }
      }

      const t2 = Math.round(performance.now() - tPass2);
      const label = usedLiteCa
        ? `Local Neural Blend + liteca-alien.wasm${fallbackNote}`
        : `Local Neural Blend (Canvas2D fallback)${fallbackNote}`;
      $("#s3d-enh-backend").textContent = label;
      $("#s3d-enh-stat").className = "pill mono pill-ok";
      $("#s3d-enh-stat").textContent = `P1 ${t1}ms · P2 ${t2}ms`;
      sideAfter.getContext("2d").drawImage(afterC, 0, 0, sideAfter.width, sideAfter.height);
      lastEnhancedCanvas = afterC;
      $("#s3d-enh-apply").disabled = false;
    };

    const runEnhance = async () => {
      $("#s3d-enh-stat").className = "pill mono pill-warn";
      $("#s3d-enh-stat").textContent = "Enhancing...";
      const curCfg = getEnhancerDefaults();
      const curStack = R ? R.loadAdminConfig().stack : {};
      const diffUrl = String(curStack.diffusionServerUrl || "").replace(/\/+$/, "");

      if (["liteca-http", "byo-diffusion", "local-diffusion-http"].includes(curCfg.backend) && diffUrl) {
        try {
          const initB64 = beforeC.toDataURL("image/png").split(",")[1];
          const prompt = R?.buildDiffusionPrompt ? R.buildDiffusionPrompt(ep, panel).positive : (panel.description || "cyberpunk comic panel");
          const res = await fetch(`${diffUrl}/sdapi/v1/img2img`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              init_images: [initB64],
              prompt,
              denoising_strength: Number($("#s3d-enh-denoise").value),
              width: curCfg.outputWidth,
              height: curCfg.outputHeight,
              steps: 20
            })
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          const imgB64 = data.images?.[0];
          if (!imgB64) throw new Error("No image returned");
          const img = new Image();
          await new Promise((ok, bad) => {
            img.onload = ok;
            img.onerror = bad;
            img.src = imgB64.startsWith("data:") ? imgB64 : `data:image/png;base64,${imgB64}`;
          });
          afterC.getContext("2d").drawImage(img, 0, 0, afterC.width, afterC.height);
          sideAfter.getContext("2d").drawImage(afterC, 0, 0, sideAfter.width, sideAfter.height);
          lastEnhancedCanvas = afterC;
          $("#s3d-enh-backend").textContent = "Local Diffusion HTTP";
          $("#s3d-enh-stat").className = "pill mono pill-ok";
          $("#s3d-enh-stat").textContent = `HTTP img2img OK`;
          $("#s3d-enh-apply").disabled = false;
          notify("Enhanced panel via Local Diffusion HTTP!");
          return;
        } catch (err) {
          notify(`Diffusion HTTP unavailable (${err.message}); falling back locally.`, true);
          await runLocalTwoPassEnhance(" (HTTP fallback)");
          return;
        }
      }

      await runLocalTwoPassEnhance("");
    };

    // Controls wiring
    $("#s3d-enh-denoise").addEventListener("input", (e) => { $("#s3d-enh-denoise-v").textContent = Number(e.target.value).toFixed(2); });
    $("#s3d-enh-lineart").addEventListener("input", (e) => { $("#s3d-enh-lineart-v").textContent = Number(e.target.value).toFixed(2); });
    $("#s3d-compare-range").addEventListener("input", (e) => updateSplit(Number(e.target.value)));

    // Pointer drag directly on compare stage
    const stage = $("#s3d-compare-stage");
    let cmpDrag = false;
    const setFromEvent = (ev) => {
      const r = stage.getBoundingClientRect();
      updateSplit(((ev.clientX - r.left) / Math.max(1, r.width)) * 100);
    };
    stage.addEventListener("pointerdown", (e) => { cmpDrag = true; stage.setPointerCapture(e.pointerId); setFromEvent(e); });
    stage.addEventListener("pointermove", (e) => { if (cmpDrag) setFromEvent(e); });
    stage.addEventListener("pointerup", () => { cmpDrag = false; });
    stage.addEventListener("pointercancel", () => { cmpDrag = false; });

    const setCmpMode = (m) => {
      compareMode = m;
      $("#s3d-compare-wrap").hidden = m !== "split";
      $("#s3d-side-wrap").hidden = m !== "side";
      $("#s3d-cmp-split").setAttribute("aria-pressed", m === "split" ? "true" : "false");
      $("#s3d-cmp-side").setAttribute("aria-pressed", m === "side" ? "true" : "false");
    };
    $("#s3d-cmp-split").addEventListener("click", () => setCmpMode("split"));
    $("#s3d-cmp-side").addEventListener("click", () => setCmpMode("side"));

    $("#s3d-enh-run").addEventListener("click", () => void runEnhance());

    $("#s3d-enh-apply").addEventListener("click", async () => {
      if (!lastEnhancedCanvas) return;
      const blob = await new Promise((res) => lastEnhancedCanvas.toBlob(res, "image/png"));
      if (!blob) return;
      panel.layers = panel.layers || {};
      panel.layers.background = panel.layers.background || {};

      if (wb) {
        try {
          const up = await fetch(`${wb}/v1/studio/assets`, {
            method: "POST",
            headers: { "content-type": "image/png" },
            body: await blob.arrayBuffer()
          });
          if (up.ok) {
            const j = await up.json();
            panel.layers.background.assetUrl = (wb.startsWith("https://") && wb !== location.origin) ? `${wb}${j.asset.url}` : j.asset.url;
            if (helpers.saveActiveEp) helpers.saveActiveEp(ep);
            if (helpers.liveRefresh) helpers.liveRefresh();
            notify(`Uploaded enhanced PNG to R2 CAS & applied to Panel ${panel.panelIndex}!`);
            return;
          }
        } catch { /* fallback to dataURL */ }
      }
      panel.layers.background.assetUrl = lastEnhancedCanvas.toDataURL("image/png");
      if (helpers.saveActiveEp) helpers.saveActiveEp(ep);
      if (helpers.liveRefresh) helpers.liveRefresh();
      notify(`Applied enhanced PNG to Panel ${panel.panelIndex} locally!`);
    });

    $("#s3d-enh-copy-plan").addEventListener("click", async () => {
      let plan = renderLocalEnhancePlanFallback(panelScene, panel.panelIndex);
      if (wb) {
        try {
          const res = await fetch(`${wb}/v1/studio/episodes/${encodeURIComponent(ep.episodeId)}/stage3d/compile`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ panelIndex: panel.panelIndex })
          });
          if (res.ok) {
            const j = await res.json();
            if (j.enhancePlan) plan = j.enhancePlan;
          }
        } catch { /* fallback */ }
      }
      try {
        await navigator.clipboard.writeText(JSON.stringify(plan, null, 2));
        notify(`Copied Enhance Plan JSON for Panel ${panel.panelIndex}.`);
      } catch {
        notify("Copy failed.", true);
      }
    });

    // Draw instant before pass and pre-seed initial preview so slider immediately works!
    drawBefore();
    void runLocalTwoPassEnhance(" (preview)");
  }

  const POSE14_PRESETS = Object.freeze(["walk_cycle", "lantern_swing", "front_kick_impact", "idle_breathe"]);

  async function solvePose14Track(workerBase, spec) {
    const base = String(workerBase || "").replace(/\/+$/, "");
    const payload = spec && typeof spec === "object" ? spec : { preset: "walk_cycle", fps: 30, duration_s: 2.0, loop: true };
    const res = await fetch(`${base}/v1/stage3d/pose-solve`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
    return data;
  }

  global.StudioStage3D = {
    LENS_PRESETS,
    LIGHTING_PRESETS,
    POSES,
    POSE14_PRESETS,
    BONE_EDGES,
    buildDefaultScene,
    normalizeScene,
    projectPoint,
    drawPassToCanvas,
    solvePose14Track,
    mountStep4StageDirector,
    mountStep5Enhancer
  };
})(window);
