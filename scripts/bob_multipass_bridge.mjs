#!/usr/bin/env node
/**
 * Local Zero-Dependency HTTP Bridge for bob-alien Multi-Pass Rendering.
 *
 * Exposes:
 *   GET  /health            -> engine status, binary readiness, version, capabilities
 *   POST /v1/validate-pipe  -> runs `bob-alien check --json <tmp.pipe>`
 *   POST /v1/render-passes  -> renders fast PNG, lineart SVG, and visibility JSON
 *
 * Binary resolution:
 *   process.env.BOB_ALIEN_BIN || path.resolve(<scriptDir>, "../../bob-alien/build/bob-alien")
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const BOB_BIN =
  process.env.BOB_ALIEN_BIN ||
  path.resolve(SCRIPT_DIR, "../../bob-alien/build/bob-alien");

const MAX_BODY_BYTES = 1024 * 1024; // 1 MiB
const MAX_PIPE_CHARS = 512 * 1024;
const MIN_DIM = 64;
const MAX_DIM = 1024;
const DEFAULT_WIDTH = 384;
const DEFAULT_HEIGHT = 256;
const EXEC_TIMEOUT_MS = 20_000;
const EXEC_MAX_BUFFER = 8 * 1024 * 1024;
const CAPABILITIES = [
  "validate-pipe",
  "render-fast-png",
  "draw-lineart-svg",
  "visibility-json",
];

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With",
  "Access-Control-Max-Age": "86400",
};

const ENV_PRESETS = {
  "cyber-sector-9": {
    top: "#0b1020",
    horizon: "#1d1838",
    bottom: "#080b12",
    strength: 0.45,
    fog: 0.032,
    fogColor: "#12182b",
    fogHeight: 5.0,
    keyHex: "#00e5ff",
    rimHex: "#ff3d81",
    ambientHex: "#c8dcff",
    groundHex: "#18202c",
  },
  "rooftop-rain": {
    top: "#070b14",
    horizon: "#16263d",
    bottom: "#05070d",
    strength: 0.5,
    fog: 0.045,
    fogColor: "#0e1928",
    fogHeight: 6.0,
    keyHex: "#38bdf8",
    rimHex: "#fbbf24",
    ambientHex: "#93c5fd",
    groundHex: "#141a24",
  },
  "corridor-noir": {
    top: "#09090b",
    horizon: "#1c1917",
    bottom: "#050506",
    strength: 0.35,
    fog: 0.04,
    fogColor: "#141214",
    fogHeight: 4.0,
    keyHex: "#f59e0b",
    rimHex: "#22d3ee",
    ambientHex: "#d6d3d1",
    groundHex: "#1b191c",
  },
  "orbital-bay": {
    top: "#040814",
    horizon: "#0f2942",
    bottom: "#071019",
    strength: 0.55,
    fog: 0.018,
    fogColor: "#0d1f30",
    fogHeight: 8.0,
    keyHex: "#e0f2fe",
    rimHex: "#34d399",
    ambientHex: "#bae6fd",
    groundHex: "#232d3b",
  },
};

const POSE_LIBRARY = {
  standing: { spine: [2, 0, 0], arm_l: [0, -14, 0], forearm_l: [12, -16, 0], arm_r: [0, 14, 0], forearm_r: [12, 16, 0], head: [0, 0, 0] },
  distant: { spine: [0, 0, 0], arm_l: [0, -10, 0], forearm_l: [5, -10, 0], arm_r: [0, 10, 0], forearm_r: [5, 10, 0], head: [0, 0, 0] },
  duo: { spine: [4, 0, 0], arm_l: [0, -24, 0], forearm_l: [25, -35, 0], arm_r: [0, 18, 0], forearm_r: [10, 12, 0], head: [0, 0, -10] },
  hands: { spine: [6, 0, 0], arm_l: [35, -30, 0], forearm_l: [55, -20, 0], arm_r: [32, 28, 0], forearm_r: [52, 22, 0], head: [-8, 0, 0] },
  "closeup-visor": { spine: [2, 0, 0], arm_l: [0, -16, 0], forearm_l: [18, -14, 0], arm_r: [0, 16, 0], forearm_r: [18, 14, 0], head: [-4, 0, 8] },
  action: { spine: [14, -6, 0], arm_l: [42, -38, 0], forearm_l: [45, -22, 0], arm_r: [-32, 28, 0], forearm_r: [28, 18, 0], head: [-6, 0, -14] },
};

function parseArgs(argv) {
  let host = "127.0.0.1";
  let port = 8421;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      process.stdout.write(
        "Usage: node scripts/bob_multipass_bridge.mjs [--host 127.0.0.1] [--port 8421]\n"
      );
      process.exit(0);
    } else if (arg === "--host" && i + 1 < argv.length) {
      host = String(argv[++i]).trim() || "127.0.0.1";
    } else if (arg.startsWith("--host=")) {
      host = arg.slice("--host=".length).trim() || "127.0.0.1";
    } else if (arg === "--port" && i + 1 < argv.length) {
      const parsed = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(parsed) && parsed > 0 && parsed <= 65535) port = parsed;
    } else if (arg.startsWith("--port=")) {
      const parsed = Number.parseInt(arg.slice("--port=".length), 10);
      if (Number.isFinite(parsed) && parsed > 0 && parsed <= 65535) port = parsed;
    }
  }
  return { host, port };
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    ...CORS_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    req.on("data", (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        settled = true;
        const err = new Error("Request body exceeds 1 MiB limit");
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
          const err = new Error("JSON body must be an object");
          err.statusCode = 400;
          reject(err);
          return;
        }
        resolve(parsed);
      } catch {
        const err = new Error("Invalid JSON body");
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on("error", (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function runBob(args) {
  return new Promise((resolve) => {
    execFile(
      BOB_BIN,
      args,
      {
        timeout: EXEC_TIMEOUT_MS,
        maxBuffer: EXEC_MAX_BUFFER,
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        if (!err) {
          resolve({ exitCode: 0, stdout: String(stdout ?? ""), stderr: String(stderr ?? ""), timedOut: false });
          return;
        }
        const exitCode = typeof err.code === "number" ? err.code : 1;
        const timedOut = Boolean(err.killed && err.signal === "SIGTERM");
        resolve({
          exitCode,
          stdout: String(stdout ?? ""),
          stderr: String(stderr ?? err.message ?? ""),
          timedOut,
        });
      }
    );
  });
}

function isBobBinReady() {
  try {
    fs.accessSync(BOB_BIN, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function tryParseJson(text) {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    // Handle cases where a warning line precedes the JSON object
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function clampInt(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function clampNum(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function fmt(n) {
  const v = Number.isFinite(n) ? n : 0;
  return Number(v.toFixed(4)).toString();
}

function fmtVec3(v) {
  return `(${fmt(v[0])}, ${fmt(v[1])}, ${fmt(v[2])})`;
}

function safeHex(val, fallback) {
  if (typeof val === "string" && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
    return val.trim().toLowerCase();
  }
  return fallback;
}

function safeIdent(raw, fallback, used) {
  const cleaned = String(raw ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  let base = cleaned && /^[a-z]/.test(cleaned) ? cleaned : fallback;
  base = base.slice(0, 28);
  let candidate = base;
  let n = 2;
  while (used.has(candidate)) {
    candidate = `${base}_${n}`;
    n += 1;
  }
  used.add(candidate);
  return candidate;
}

function toZUp(pos, coordSpace) {
  if (!Array.isArray(pos) || pos.length < 3) return [0, 0, 0];
  const x = clampNum(pos[0], -200, 200, 0);
  const y = clampNum(pos[1], -200, 200, 0);
  const z = clampNum(pos[2], -200, 200, 0);
  // stage3d.scene.v1 uses Y-up (x, y, z); bob-alien uses Z-up (x, -z, y)
  return coordSpace === "z-up" ? [x, y, z] : [x, -z, y];
}

function resolvePanelScene(scene, panelIndex) {
  if (!scene || typeof scene !== "object") return {};
  if (Array.isArray(scene.panels) && scene.panels.length > 0) {
    const idx = clampInt(panelIndex, 1, 999, 1);
    const panel =
      scene.panels.find((p) => Number(p?.panelIndex) === idx) ||
      scene.panels[idx - 1] ||
      scene.panels[0];
    return {
      envPreset: panel.envPreset ?? scene.envPreset,
      lighting: { ...(scene.lighting || {}), ...(panel.lighting || {}) },
      coordSpace: panel.coordSpace ?? scene.coordSpace,
      camera: panel.camera ?? scene.camera,
      lensMm: panel.lensMm ?? scene.lensMm,
      actors: Array.isArray(panel.actors) ? panel.actors : scene.actors,
      props: Array.isArray(panel.props) ? panel.props : scene.props,
    };
  }
  return scene;
}

function lensMmToFovDeg(lensMm) {
  const lens = clampNum(lensMm, 12, 200, 35);
  return clampNum((2 * Math.atan(24 / (2 * lens)) * 180) / Math.PI, 14, 95, 38);
}

/**
 * Synthesizes a 100% valid, watertight bob-alien 1.3.1 `.pipe` scene script
 * featuring Cyberpunk Sector-9 architecture, props, ground deck, lighting,
 * camera framing, and stylized rigged/articulated humanoid characters.
 */
function synthesizeCyberpunkScenePipe(rawScene, panelIndex, width, height) {
  const scene = resolvePanelScene(rawScene, panelIndex);
  const coordSpace = scene.coordSpace === "z-up" ? "z-up" : "y-up";
  const presetKey =
    typeof scene.envPreset === "string" && ENV_PRESETS[scene.envPreset]
      ? scene.envPreset
      : "cyber-sector-9";
  const preset = ENV_PRESETS[presetKey];
  const lighting = scene.lighting && typeof scene.lighting === "object" ? scene.lighting : {};

  const keyHex = safeHex(lighting.keyHex, preset.keyHex);
  const rimHex = safeHex(lighting.rimHex, preset.rimHex);
  const ambientHex = safeHex(lighting.ambientHex, preset.ambientHex);
  const fogDensity = clampNum(lighting.fogDensity, 0, 0.2, preset.fog);
  const sunAz = clampNum(lighting.sunAzimuthDeg, -360, 360, -32);
  const sunEl = clampNum(lighting.sunElevationDeg, 5, 88, 42);
  const azRad = (sunAz * Math.PI) / 180;
  const elRad = (sunEl * Math.PI) / 180;
  const sunDir = [
    Math.cos(elRad) * Math.sin(azRad),
    Math.cos(elRad) * Math.cos(azRad),
    -Math.sin(elRad),
  ];

  const defaultActors = [
    {
      characterId: "actor_a",
      name: "Kael",
      primaryHex: "#00e5ff",
      secondaryHex: "#ff3d81",
      pose: "duo",
      pos: coordSpace === "z-up" ? [-0.85, 0.25, 0] : [-0.85, 0, -0.25],
      yawDeg: 18,
      scale: 1.0,
    },
    {
      characterId: "actor_b",
      name: "Lyra",
      primaryHex: "#ff3d81",
      secondaryHex: "#00e5ff",
      pose: "standing",
      pos: coordSpace === "z-up" ? [0.85, 0.55, 0] : [0.85, 0, -0.55],
      yawDeg: -24,
      scale: 0.98,
    },
  ];

  const actors = (
    Array.isArray(scene.actors) && scene.actors.length > 0
      ? scene.actors.slice(0, 6)
      : defaultActors
  ).map((a, idx) => {
    const fb = defaultActors[idx % defaultActors.length];
    return {
      id: a?.characterId || a?.name || `actor_${idx + 1}`,
      primaryHex: safeHex(a?.primaryHex, fb.primaryHex),
      secondaryHex: safeHex(a?.secondaryHex, fb.secondaryHex),
      pose: typeof a?.pose === "string" && POSE_LIBRARY[a.pose] ? a.pose : fb.pose,
      pos: toZUp(Array.isArray(a?.pos) ? a.pos : fb.pos, coordSpace),
      yawDeg: clampNum(a?.yawDeg, -360, 360, fb.yawDeg),
      scale: clampNum(a?.scale, 0.5, 1.8, fb.scale),
    };
  });

  const used = new Set(["ground_deck", "tower_l", "tower_r", "bollard_l", "bollard_r", "crate_1"]);
  const lines = [
    `# Cyberpunk Sector-9 Scene (${presetKey}, bob-alien 1.3.1, Z up, metres, degrees)`,
    `units("m")`,
    ``,
    `# Ground deck sits strictly below z=0 to prevent coplanar interference warnings`,
    `ground_deck = box(22, 22, 0.08, z0=-0.085) | mat("concrete", color="${preset.groundHex}", roughness=0.45, wear=0.35)`,
    ``,
    `# Environment architecture and street props`,
    `tower_l = box(1.8, 1.8, 6.2, z0=0) | bevel("vertical", 0.08, segs=2) | move(-4.3, 5.2, 0) | mat("windows", color="#1c2536", color2="${keyHex}", scale=0.45, lit=0.65)`,
    `tower_r = box(1.8, 1.6, 5.4, z0=0) | bevel("vertical", 0.08, segs=2) | move(4.4, 5.8, 0) | mat("windows", color="#201d32", color2="${rimHex}", scale=0.5, lit=0.55)`,
    `_bollard = box(0.22, 0.22, 1.05, z0=0) | bevel("vertical", 0.03, segs=2) | mat("brushed_steel", color="#2e394a")`,
    `bollard_l = _bollard | add(box(0.06, 0.24, 0.68, z0=0.22) | mat("neon", color="${keyHex}", emissive="${keyHex}", emission=4.0)) | move(-2.1, 1.6, 0)`,
    `bollard_r = _bollard | add(box(0.06, 0.24, 0.68, z0=0.22) | mat("neon", color="${rimHex}", emissive="${rimHex}", emission=4.0)) | move(2.1, 1.6, 0)`,
    `crate_1 = box(0.85, 0.65, 0.55, z0=0) | bevel("all", 0.03, segs=1) | move(1.5, -0.7, 0) | rot(0, 0, 22) | mat("plastic", color="#263042", roughness=0.42)`,
  ];

  // Optional extra user props from scene.props
  if (Array.isArray(scene.props)) {
    scene.props.slice(0, 8).forEach((p, idx) => {
      const pName = safeIdent(p?.id || `prop_${idx + 1}`, `prop_${idx + 1}`, used);
      const pPos = toZUp(p?.pos || [0, 0, 0], coordSpace);
      const pScale = clampNum(p?.scale, 0.2, 4.0, 1.0);
      const pYaw = clampNum(p?.yawDeg, -360, 360, 0);
      const pHex = safeHex(p?.hex, keyHex);
      const kind = String(p?.kind || "crate").toLowerCase();
      let prim;
      if (kind.includes("pillar") || kind.includes("lamp") || kind.includes("bollard")) {
        prim = `cyl(${fmt(0.14 * pScale)}, ${fmt(1.6 * pScale)}, z0=0)`;
      } else if (kind.includes("console") || kind.includes("desk") || kind.includes("table")) {
        prim = `box(${fmt(1.1 * pScale)}, ${fmt(0.55 * pScale)}, ${fmt(0.82 * pScale)}, z0=0) | bevel("all", 0.025, segs=1)`;
      } else if (kind.includes("drone") || kind.includes("orb")) {
        prim = `sphere(${fmt(0.24 * pScale)}, at=(0, 0, ${fmt(1.8 + pPos[2])}))`;
      } else {
        prim = `box(${fmt(0.6 * pScale)}, ${fmt(0.5 * pScale)}, ${fmt(0.45 * pScale)}, z0=0) | bevel("all", 0.025, segs=1)`;
      }
      const moveZ = kind.includes("drone") || kind.includes("orb") ? 0 : pPos[2];
      lines.push(
        `${pName} = ${prim} | rot(0, 0, ${fmt(pYaw)}) | move(${fmt(pPos[0])}, ${fmt(pPos[1])}, ${fmt(moveZ)}) | mat("plastic", color="${pHex}", roughness=0.42)`
      );
    });
  }

  lines.push(
    ``,
    `# Stylized articulated rigged biped base mesh (faces -Y, left +X, Z up)`,
    `_half = join(`,
    `  tube([(0.10,0,0.90),(0.09,0,0.48),(0.09,0.01,0.06)], [0.085,0.06,0.048]),`,
    `  tube([(0.09,0.02,0.04),(0.09,-0.15,0.03)], [0.04,0.03]),`,
    `  tube([(0,0,1.36),(0.18,0,1.37),(0.34,0,1.15),(0.48,0,0.95)], [0.058,0.055,0.042,0.034])`,
    `)`,
    `_biped = join(`,
    `  _half | mirror(x),`,
    `  tube([(0,0,0.84),(0,0,1.10),(0,0,1.36),(0,0,1.50)], [0.135,0.125,0.145,0.05]),`,
    `  sphere(0.108, at=(0,0,1.61))`,
    `) | remesh(0.035)`,
    ``
  );

  // Actors with skeleton + pose + bind + #RRGGBB anchors + visor
  actors.forEach((a, idx) => {
    const aName = safeIdent(a.id, `actor_${idx + 1}`, used);
    const vName = safeIdent(`${aName}_visor`, `actor_${idx + 1}_visor`, used);
    const p = POSE_LIBRARY[a.pose] || POSE_LIBRARY.standing;
    const heightM = 1.72 * a.scale;
    const scaleExpr = Math.abs(a.scale - 1.0) > 0.005 ? ` | scale(${fmt(a.scale)})` : "";
    const visorY = -0.148 * a.scale;
    const visorZ = 1.62 * a.scale;
    const matPreset = idx % 2 === 0 ? "fabric" : "leather";
    const rigVar = `_rig_${idx + 1}`;
    const poseVar = `_pose_${idx + 1}`;
    lines.push(
      `${rigVar} = skeleton("biped", ${fmt(heightM)})`,
      `${poseVar} = pose(${rigVar}, hips=(0, 0, ${fmt(a.yawDeg)}), spine=${fmtVec3(p.spine)}, arm_l=${fmtVec3(p.arm_l)}, forearm_l=${fmtVec3(p.forearm_l)}, arm_r=${fmtVec3(p.arm_r)}, forearm_r=${fmtVec3(p.forearm_r)}, head=${fmtVec3(p.head)}, move=${fmtVec3(a.pos)})`,
      `${aName} = _biped${scaleExpr} | bind(${poseVar}) | smooth(45) | mat("${matPreset}", color="${a.primaryHex}", roughness=0.48)`,
      `${vName} = box(${fmt(0.15 * a.scale)}, ${fmt(0.036 * a.scale)}, ${fmt(0.042 * a.scale)}, at=(0, ${fmt(visorY)}, ${fmt(visorZ)})) | bind(${poseVar}, "head") | mat("neon", color="${a.secondaryHex}", emissive="${a.secondaryHex}", emission=5.0)`,
      ``
    );
  });

  // Camera framing from scene.camera / lensMm
  const cam = scene.camera && typeof scene.camera === "object" ? scene.camera : {};
  let camPos = Array.isArray(cam.pos) ? toZUp(cam.pos, coordSpace) : [0.0, -4.6, 1.65];
  const camTarget = Array.isArray(cam.target) ? toZUp(cam.target, coordSpace) : [0.0, 0.4, 1.15];
  const dx = camPos[0] - camTarget[0];
  const dy = camPos[1] - camTarget[1];
  const dz = camPos[2] - camTarget[2];
  if (Math.hypot(dx, dy, dz) < 0.25) {
    camPos = [camTarget[0], camTarget[1] - 4.2, camTarget[2] + 0.45];
  }
  const fovDeg = Number.isFinite(Number(cam.fovDeg))
    ? clampNum(cam.fovDeg, 14, 95, 38)
    : lensMmToFovDeg(scene.lensMm);

  lines.push(
    `# Atmosphere, lighting, camera, and render defaults`,
    `world(top="${preset.top}", horizon="${preset.horizon}", bottom="${preset.bottom}", strength=${fmt(preset.strength)}, fog=${fmt(fogDensity)}, fog_color="${preset.fogColor}", fog_height=${fmt(preset.fogHeight)})`,
    `light("area", at=(-3.2, -3.5, 4.2), look=(-0.6, 0.3, 1.0), color="${keyHex}", power=900, size=1.8)`,
    `light("area", at=(3.6, -2.5, 3.8), look=(0.7, 0.5, 1.0), color="${rimHex}", power=800, size=1.6)`,
    `light("sun", dir=${fmtVec3(sunDir)}, color="${ambientHex}", power=1.8)`,
    `camera(${fmtVec3(camPos)}, ${fmtVec3(camTarget)}, fov=${fmt(fovDeg)})`,
    `render(size=(${width}, ${height}), spp=16, ground=false, tonemap="aces")`
  );

  return lines.join("\n") + "\n";
}

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "bob-bridge-"));
}

function cleanupTempDir(dir) {
  if (!dir) return;
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // Best-effort cleanup
  }
}

let cachedVersion = null;
async function getBobVersion(ready) {
  if (!ready) return null;
  if (cachedVersion) return cachedVersion;
  const res = await runBob(["--version"]);
  const firstLine = (res.stdout || res.stderr || "").split(/\r?\n/)[0]?.trim() || "";
  if (firstLine) cachedVersion = firstLine;
  return cachedVersion || "unknown";
}

async function handleRequest(req, res) {
  const method = req.method || "GET";
  if (method === "OPTIONS") {
    res.writeHead(204, CORS_HEADERS);
    res.end();
    return;
  }

  let pathname = "/";
  try {
    const parsedUrl = new URL(req.url || "/", "http://127.0.0.1");
    pathname = parsedUrl.pathname;
  } catch {
    sendJson(res, 400, { ok: false, error: "Malformed URL" });
    return;
  }

  if (method === "GET" && pathname === "/health") {
    const bobBinReady = isBobBinReady();
    const version = await getBobVersion(bobBinReady);
    sendJson(res, 200, {
      status: "ok",
      engine: "bob-alien",
      bobBinReady,
      version,
      capabilities: CAPABILITIES,
    });
    return;
  }

  if (method === "POST" && pathname === "/v1/validate-pipe") {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
      return;
    }

    const pipeScript = typeof body.pipeScript === "string" ? body.pipeScript : "";
    if (!pipeScript.trim()) {
      sendJson(res, 400, { ok: false, error: "pipeScript is required" });
      return;
    }
    if (pipeScript.length > MAX_PIPE_CHARS) {
      sendJson(res, 413, { ok: false, error: "pipeScript exceeds maximum allowed length" });
      return;
    }
    if (!isBobBinReady()) {
      sendJson(res, 503, { ok: false, error: "bob-alien binary not found or not executable" });
      return;
    }

    let tmpDir = null;
    try {
      tmpDir = makeTempDir();
      const pipePath = path.join(tmpDir, "scene.pipe");
      fs.writeFileSync(pipePath, pipeScript, "utf8");
      const proc = await runBob(["check", "--json", pipePath]);
      const result = tryParseJson(proc.stdout);
      const ok = !proc.timedOut && proc.exitCode === 0 && (result ? result.ok !== false : true);
      sendJson(res, 200, {
        ok,
        exitCode: proc.exitCode,
        result,
        stderr: proc.stderr.trim(),
      });
    } finally {
      cleanupTempDir(tmpDir);
    }
    return;
  }

  if (method === "POST" && pathname === "/v1/render-passes") {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.statusCode || 400, { ok: false, error: err.message });
      return;
    }

    if (!isBobBinReady()) {
      sendJson(res, 503, { ok: false, error: "bob-alien binary not found or not executable" });
      return;
    }

    const width = clampInt(body.width, MIN_DIM, MAX_DIM, DEFAULT_WIDTH);
    const height = clampInt(body.height, MIN_DIM, MAX_DIM, DEFAULT_HEIGHT);
    const providedScript = typeof body.pipeScript === "string" && body.pipeScript.trim()
      ? body.pipeScript
      : null;

    if (providedScript && providedScript.length > MAX_PIPE_CHARS) {
      sendJson(res, 413, { ok: false, error: "pipeScript exceeds maximum allowed length" });
      return;
    }

    const pipeScript = providedScript
      ? providedScript
      : synthesizeCyberpunkScenePipe(body.scene, body.panelIndex, width, height);

    const t0 = Date.now();
    let tmpDir = null;
    try {
      tmpDir = makeTempDir();
      const pipePath = path.join(tmpDir, "scene.pipe");
      const pngPath = path.join(tmpDir, "render.png");
      const svgPath = path.join(tmpDir, "lineart.svg");
      fs.writeFileSync(pipePath, pipeScript, "utf8");

      const [evalProc, drawProc] = await Promise.all([
        runBob([
          "eval",
          "--json",
          "--fast",
          "--scene",
          "--render",
          pngPath,
          "--size",
          `${width}x${height}`,
          "--visibility",
          pipePath,
        ]),
        runBob(["eval", "--draw", svgPath, "--scene", pipePath]),
      ]);

      const evalJson = tryParseJson(evalProc.stdout);
      if (evalProc.timedOut || evalProc.exitCode !== 0 || evalJson?.ok === false) {
        sendJson(res, evalProc.timedOut ? 504 : 422, {
          ok: false,
          error:
            evalJson?.error ||
            evalProc.stderr.trim() ||
            (evalProc.timedOut ? "bob-alien render timed out" : "bob-alien render failed"),
          exitCode: evalProc.exitCode,
          stderr: evalProc.stderr.trim(),
          pipeScript,
        });
        return;
      }

      if (drawProc.timedOut || drawProc.exitCode !== 0 || !fs.existsSync(svgPath)) {
        sendJson(res, drawProc.timedOut ? 504 : 422, {
          ok: false,
          error:
            drawProc.stderr.trim() ||
            (drawProc.timedOut ? "bob-alien SVG draw timed out" : "bob-alien SVG draw failed"),
          exitCode: drawProc.exitCode,
          stderr: drawProc.stderr.trim(),
          pipeScript,
        });
        return;
      }

      if (!fs.existsSync(pngPath)) {
        sendJson(res, 500, {
          ok: false,
          error: "bob-alien did not produce rendered PNG output",
          pipeScript,
        });
        return;
      }

      const pngBuf = fs.readFileSync(pngPath);
      const svgBuf = fs.readFileSync(svgPath);
      const ms = Date.now() - t0;

      sendJson(res, 200, {
        ok: true,
        ms,
        width,
        height,
        passes: {
          renderedPng: `data:image/png;base64,${pngBuf.toString("base64")}`,
          lineartSvg: `data:image/svg+xml;base64,${svgBuf.toString("base64")}`,
        },
        visibility: evalJson?.visibility ?? null,
        pipeScript,
      });
    } finally {
      cleanupTempDir(tmpDir);
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: `Route not found: ${method} ${pathname}` });
}

const { host, port } = parseArgs(process.argv.slice(2));
const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    if (!res.headersSent) {
      sendJson(res, 500, { ok: false, error: String(err?.message || "Internal server error") });
    } else {
      res.end();
    }
  });
});

server.on("error", (err) => {
  process.stderr.write(`[bob-bridge] Server error: ${err.message}\n`);
  process.exit(1);
});

server.listen(port, host, () => {
  const ready = isBobBinReady();
  process.stdout.write(
    `[bob-bridge] Listening on http://${host}:${port} (bobBinReady=${ready})\n`
  );
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  });
}
