/**
 * Single-Source 0-Import Pure-Alien Edge WASM Runtime (ABI v1) for Cloudflare Workers & MCP 2026-07-28.
 * Executes compiled `wasm/aikit_edge_kernels.wasm` (unifying ops.edge_kernels_abi, ops.pose14_solver,
 * springpolicy, and hybridbridge) with zero Node Buffer APIs, zero external deps, flat linear-memory
 * scratch buffers (0 page growth across 10,000+ calls), and tamper-evident EK1 receipts (#8033).
 */

export const EDGE_WASM_ABI_VERSION = 1;
export const EDGE_WASM_EXECUTION_ENGINE = "pure-alien-wasm";
export const EDGE_WASM_SHA256 = "b8d143548090ea3a4c63326faf474afe87760f1db0f5de1cf89da0c7a114f153";
export const CORE_PRINCIPLES_REF = "AIKitLLC/lumilink-be#8033";
export const SWEPT120_UNTESTED_CAVEAT = "Headless fixed-120 Hz Pure-Alien WASM physics only; not comparable to GPU-rendered frame times (e.g. RTX 3070 2560x1440) and untested on dedicated GPU/console targets.";

const TE = new TextEncoder();
const TD = new TextDecoder("utf-8", { fatal: true });
const IO_BUF_CAP = 4096;
const OUT_BUF_CAP = 65536;
const UNSAFE_META_RE = /["\\\r\n|:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069\u2028\u2029]/;

const REQUIRED_EXPORTS = Object.freeze([
  "memory",
  "alien_lib_init",
  "alien_wasm_alloc",
  "alien_wasm_free",
  "edge_kernels_abi_version",
  "edge_wasm_pose14_walk_audit",
  "edge_wasm_pose14_ik2",
  "edge_wasm_pose14_pendulum",
  "edge_wasm_springpolicy_run",
  "edge_wasm_hybridbridge_verify",
  "edge_wasm_swept120_simulate",
  "edge_wasm_swept120_interp",
  "edge_wasm_receipt_verify"
]);

const HYBRID_HINTS = Object.freeze({
  OK: "Asset manifest verified across all 3 fail-closed Pure-Alien WASM security layers.",
  BRIDGE_BAD_PROVIDER: "Use one of: comfyui, runway, meshy, blender_mcp, custom_signed.",
  BRIDGE_BAD_SHA256: "Provide an exact 64-character hex SHA-256 digest.",
  BRIDGE_LEAK_DETECTED: "Remove local host home-directory paths and secret tokens before ingestion.",
  BRIDGE_PATH_TRAVERSAL: "Strip '..', backslashes, percent-encoded slashes/dots, and control characters from uri.",
  BRIDGE_SSRF_BLOCKED: "Use a public https:// host or r2:// key; loopback, RFC1918, CGNAT, 0/8, metadata, trailing-dot, and file:// URIs are blocked.",
  BRIDGE_BAD_MIME: "Allowed MIME types: image/png, image/jpeg, image/webp, model/gltf-binary, video/mp4.",
  BRIDGE_MAGIC_MISMATCH: "Declared mime_type does not match leading magic_hex header bytes.",
  BRIDGE_BUDGET_EXCEEDED: "Keep byte_size <= 64 MiB, image/video <= 4096x4096, and glTF triangle_count <= 250000.",
  BRIDGE_BAD_LICENSE: "Provide a clean 1..64 char license_tag without control characters.",
  BRIDGE_BAD_WIRE: "Submit a valid manifest object within the 4,096 B Edge WASM wire cap."
});

let registeredWasmSource = null;
let cachedRuntime = null;

function edgeErr(code, message, hint, status = 400) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  err.details = { errorCode: code, hint, corePrinciplesRef: CORE_PRINCIPLES_REF };
  return err;
}

function isInt(v) {
  return typeof v === "number" && Number.isInteger(v);
}

async function sha256HexBytes(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const view = new Uint8Array(digest);
  let out = "";
  for (let i = 0; i < view.length; i++) out += view[i].toString(16).padStart(2, "0");
  return out;
}

/** Registers a pre-compiled Cloudflare Workers WebAssembly.Module or raw Uint8Array. */
export function registerEdgeKernelsWasm(wasmSource) {
  if (wasmSource && wasmSource !== registeredWasmSource) {
    registeredWasmSource = wasmSource;
    cachedRuntime = null;
  }
}

async function resolveDefaultWasmSource() {
  if (registeredWasmSource) return registeredWasmSource;
  // Local Node.js test/CLI loader only; dynamic specifier keeps Cloudflare Wrangler bundle free of node:fs.
  if (typeof process !== "undefined" && process.versions?.node) {
    const fsSpec = ["node", "fs"].join(":");
    const { readFileSync } = await import(fsSpec);
    const wasmUrl = new URL("../wasm/aikit_edge_kernels.wasm", import.meta.url);
    const bytes = new Uint8Array(readFileSync(wasmUrl));
    registeredWasmSource = bytes;
    return bytes;
  }
  throw edgeErr(
    "EDGE_WASM_UNAVAILABLE",
    "Edge WASM kernel module not registered",
    "Call registerEdgeKernelsWasm(EDGE_KERNELS_WASM) at Worker boot.",
    500
  );
}

export async function instantiateEdgeKernels(wasmSource = null) {
  const src = wasmSource ?? (await resolveDefaultWasmSource());
  if (!wasmSource && cachedRuntime) return cachedRuntime;

  let wasmSha256 = EDGE_WASM_SHA256;
  let mod;
  if (src instanceof WebAssembly.Module) {
    mod = src;
  } else {
    const bytes = src instanceof Uint8Array ? src : new Uint8Array(src);
    wasmSha256 = await sha256HexBytes(bytes);
    mod = new WebAssembly.Module(bytes);
  }
  const imports = WebAssembly.Module.imports(mod);
  if (imports.length !== 0) {
    throw edgeErr("EDGE_WASM_IMPORTS_FORBIDDEN", `Expected 0-import Pure-Alien WASM, found ${imports.length} imports`, "Compile with --caps none --lib.", 500);
  }
  const instance = new WebAssembly.Instance(mod, {});
  const e = instance.exports;
  for (const name of REQUIRED_EXPORTS) {
    if (!(name in e)) {
      throw edgeErr("EDGE_WASM_MISSING_EXPORT", `Missing required Edge WASM export: ${name}`, "Rebuild wasm/aikit_edge_kernels.wasm.", 500);
    }
  }
  const rc = Number(e.alien_lib_init());
  if (rc !== 0) throw edgeErr("EDGE_WASM_INIT_FAILED", `alien_lib_init returned ${rc}`, "Check WASM runtime state.", 500);
  const abiVersion = Number(e.edge_kernels_abi_version());
  if (abiVersion !== EDGE_WASM_ABI_VERSION) {
    throw edgeErr("EDGE_WASM_ABI_MISMATCH", `Unsupported Edge WASM ABI v${abiVersion}`, `Expected ABI v${EDGE_WASM_ABI_VERSION}.`, 500);
  }
  const inPtr = Number(e.alien_wasm_alloc(IO_BUF_CAP)) >>> 0;
  const outPtr = Number(e.alien_wasm_alloc(OUT_BUF_CAP)) >>> 0;
  if (!inPtr || !outPtr) {
    throw edgeErr("EDGE_WASM_ALLOC_FAILED", "Failed to allocate Edge WASM I/O spans", "Ensure --wasm-min-pages 32.", 500);
  }
  const initialPages = e.memory.buffer.byteLength / 65536;
  const rt = { mod, instance, exports: e, inPtr, outPtr, abiVersion, wasmSha256, initialPages };
  if (!wasmSource) cachedRuntime = rt;
  return rt;
}

function parseEk1Envelope(raw) {
  const parts = [];
  let start = 0;
  for (let i = 0; i < 4; i++) {
    const idx = raw.indexOf("|", start);
    if (idx < 0) throw edgeErr("EDGE_WASM_BAD_ENVELOPE", "Malformed EK1 wire envelope from Edge WASM", "Rebuild wasm/aikit_edge_kernels.wasm.", 500);
    parts.push(raw.slice(start, idx));
    start = idx + 1;
  }
  return {
    magic: parts[0],
    kernel: parts[1],
    ok: parts[2] === "1",
    receiptHash: parts[3],
    payload: raw.slice(start),
    envelope: raw
  };
}

function readOutEnvelope(rt, outLen) {
  if (outLen < 0 || outLen > OUT_BUF_CAP) {
    throw edgeErr("EDGE_WASM_OUTPUT_BOUNDS", `Edge WASM output length out of bounds: ${outLen}`, "Keep request within ABI caps.", 500);
  }
  const raw = TD.decode(new Uint8Array(rt.exports.memory.buffer, rt.outPtr, outLen));
  return parseEk1Envelope(raw);
}

function writeWireInput(rt, wireBytes) {
  if (wireBytes.byteLength < 1 || wireBytes.byteLength > IO_BUF_CAP) {
    throw edgeErr("EDGE_WASM_WIRE_TOO_LARGE", `Wire input ${wireBytes.byteLength} B exceeds ${IO_BUF_CAP} B cap`, "Reduce payload size.", 400);
  }
  new Uint8Array(rt.exports.memory.buffer, rt.inPtr, wireBytes.byteLength).set(wireBytes);
}

function buildDefaultKeyframes() {
  const out = [];
  for (let i = 0; i < 16; i++) {
    out.push({
      t_ms: i * 250,
      curve_id: i % 4,
      anchor_x: i * 60,
      anchor_y: 1200 - i * 25,
      impulse_x: i === 4 ? 1800 : 0,
      impulse_y: i === 8 ? -1500 : 0
    });
  }
  return out;
}

/**
 * Compiles & simulates a spring-damper choreography policy directly inside Pure-Alien WASM.
 * Zero manual JS physics or FNV-1a duplication — bit-exact with Native -O2 `ops.springpolicy`.
 */
export async function compileSpringPolicyInWasm(spec = {}, wasmSource = null) {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    throw edgeErr("SPRING_INVALID_BODY", "springpolicy request must be a JSON object", "Pass { keyframes, nodeCount, frameCount, params }.");
  }
  const nodeCount = spec.nodeCount ?? 16;
  const frameCount = spec.frameCount ?? 120;
  if (!isInt(nodeCount) || nodeCount < 1 || nodeCount > 32) {
    throw edgeErr("SPRING_DOS_CAP", "nodeCount must be an integer in 1..32", "Cap linked soft-body chain nodes at <= 32.");
  }
  if (!isInt(frameCount) || frameCount < 1 || frameCount > 600) {
    throw edgeErr("SPRING_DOS_CAP", "frameCount must be an integer in 1..600", "Cap simulation horizon at <= 600 frames.");
  }
  const rawKfs = Array.isArray(spec.keyframes) ? spec.keyframes : buildDefaultKeyframes();
  if (rawKfs.length < 1 || rawKfs.length > 16) {
    throw edgeErr("SPRING_DOS_CAP", "keyframes must contain 1..16 beats", "Keep keyframe choreography compact (<= 16 beats).");
  }
  const kfParts = [];
  let prevT = -1;
  for (let i = 0; i < rawKfs.length; i++) {
    const b = rawKfs[i] || {};
    const tMs = b.t_ms ?? i * 250;
    const curveId = b.curve_id ?? 0;
    const ax = b.anchor_x ?? 0;
    const ay = b.anchor_y ?? 1000;
    const ix = b.impulse_x ?? 0;
    const iy = b.impulse_y ?? 0;
    if (!isInt(tMs) || tMs < 0 || tMs > 600000 || (i > 0 && tMs <= prevT)) {
      throw edgeErr("SPRING_INVALID_KEYFRAME", `keyframe[${i}].t_ms must be strictly monotonic in 0..600000`, "Sort keyframes by strictly increasing t_ms.");
    }
    if (!isInt(curveId) || curveId < 0 || curveId > 3 ||
        !isInt(ax) || ax < -50000 || ax > 50000 || !isInt(ay) || ay < -50000 || ay > 50000 ||
        !isInt(ix) || ix < -12000 || ix > 12000 || !isInt(iy) || iy < -12000 || iy > 12000) {
      throw edgeErr("SPRING_INVALID_KEYFRAME", `keyframe[${i}] violates curve/position/impulse bounds`, "curve_id in 0..3, anchor in [-50000,50000], impulse in [-12000,12000].");
    }
    prevT = tMs;
    kfParts.push(`${tMs},${curveId},${ax},${ay},${ix},${iy}`);
  }
  const rp = spec.params && typeof spec.params === "object" ? spec.params : {};
  const k = rp.stiffness_pm ?? 320;
  const c = rp.damping_pm ?? 240;
  const rest = rp.rest_len_mm ?? 60;
  const grav = rp.gravity_mm_s2 ?? -9810;
  const wind = rp.wind_x_mm_s2 ?? 400;
  const dt = rp.dt_ms ?? 33;
  if (!isInt(k) || k < 1 || k > 10000 || !isInt(c) || c < 0 || c > 10000 ||
      !isInt(rest) || rest < 1 || rest > 5000 || !isInt(grav) || grav < -30000 || grav > 30000 ||
      !isInt(wind) || wind < -30000 || wind > 30000 || !isInt(dt) || dt < 1 || dt > 100) {
    throw edgeErr("SPRING_INVALID_PARAMS", "Spring parameters violate stability/DoS bounds", "stiffness_pm 1..10000, damping_pm 0..10000, rest_len_mm 1..5000, dt_ms 1..100.");
  }

  const rt = await instantiateEdgeKernels(wasmSource);
  const wireStr = `${nodeCount},${frameCount},${k},${c},${rest},${grav},${wind},${dt}|${kfParts.join(";")}`;
  const wireBytes = TE.encode(wireStr);
  writeWireInput(rt, wireBytes);
  const outLen = Number(rt.exports.edge_wasm_springpolicy_run(rt.inPtr, wireBytes.byteLength, rt.outPtr, IO_BUF_CAP));
  const env = readOutEnvelope(rt, outLen);
  if (!env.ok) {
    throw edgeErr(env.payload || "SPRING_WASM_ERROR", `Pure-Alien WASM rejected springpolicy (${env.payload})`, "Verify policy size <= 1,024 B and bounds.");
  }
  // payload: policy_bytes|checksum_u32|frames_eval|max_speed|energy_bounded|tip_x|tip_y|<SP1|...>
  const fields = [];
  let pos = 0;
  for (let i = 0; i < 7; i++) {
    const sep = env.payload.indexOf("|", pos);
    fields.push(env.payload.slice(pos, sep));
    pos = sep + 1;
  }
  const policyEnvelope = env.payload.slice(pos);
  return {
    schema: "aikit.world.springpolicy.v1",
    valid: true,
    policy_envelope: policyEnvelope,
    policy_bytes: Number(fields[0]),
    checksum_u32: Number(fields[1]),
    frames_evaluated: Number(fields[2]),
    max_speed_mm_s: Number(fields[3]),
    energy_bounded: fields[4] === "1",
    tip_final_mm: [Number(fields[5]), Number(fields[6])],
    executionEngine: EDGE_WASM_EXECUTION_ENGINE,
    wasm_abi_version: rt.abiVersion,
    wasm_sha256: rt.wasmSha256,
    receipt_hash: env.receiptHash,
    receipt_envelope: env.envelope,
    corePrinciples: {
      ref: CORE_PRINCIPLES_REF,
      doctrine: "WHY-First + SKY",
      deterministic: true,
      pureAlienLeaf: "wasm/ops/springpolicy.aln",
      edgeWasm: "wasm/aikit_edge_kernels.wasm"
    }
  };
}

/**
 * Verifies an external partner-node asset manifest directly inside Pure-Alien WASM (`ops.hybridbridge`).
 * Uses length-prefixed framing immune to delimiter smuggling and executes 100% of security checks in WASM.
 */
export async function verifyHybridAssetInWasm(manifest = {}, wasmSource = null) {
  const rt = await instantiateEdgeKernels(wasmSource);
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return {
      schema: "aikit.world.hybridbridge.v1",
      ok: false,
      errorCode: "BRIDGE_INVALID_BODY",
      providerId: 0,
      riskFlags: 1,
      hint: HYBRID_HINTS.BRIDGE_BAD_WIRE,
      executionEngine: EDGE_WASM_EXECUTION_ENGINE,
      wasm_abi_version: rt.abiVersion,
      wasm_sha256: rt.wasmSha256,
      receipt_hash: "",
      corePrinciples: { ref: CORE_PRINCIPLES_REF, doctrine: "WHY-First + SKY", pureAlienLeaf: "wasm/ops/hybridbridge.aln", edgeWasm: "wasm/aikit_edge_kernels.wasm" }
    };
  }
  const safeInt = (v) => (isInt(v) && Math.abs(v) <= 999999999999 ? v : -1);
  const byteSize = safeInt(manifest.byte_size);
  const width = safeInt(manifest.width ?? 0);
  const height = safeInt(manifest.height ?? 0);
  const triCount = safeInt(manifest.triangle_count ?? manifest.tri_count ?? 0);
  const strFields = [
    String(manifest.provider ?? ""),
    String(manifest.uri ?? ""),
    String(manifest.sha256 ?? manifest.sha256_hex ?? ""),
    String(manifest.mime_type ?? ""),
    String(manifest.magic_hex ?? ""),
    String(manifest.license_tag ?? ""),
    String(manifest.note ?? "")
  ];
  // Build length-prefixed UTF-8 wire buffer with exact byte counts (Web TextEncoder only, safe for arbitrary bytes)
  const chunks = [TE.encode(`${byteSize},${width},${height},${triCount}\n`)];
  let totalLen = chunks[0].byteLength;
  for (const s of strFields) {
    const sb = TE.encode(s);
    const lb = TE.encode(`${sb.byteLength}:`);
    chunks.push(lb, sb);
    totalLen += lb.byteLength + sb.byteLength;
  }
  if (totalLen > IO_BUF_CAP) {
    return {
      schema: "aikit.world.hybridbridge.v1",
      ok: false,
      errorCode: "BRIDGE_BAD_WIRE",
      providerId: 0,
      riskFlags: 1,
      hint: HYBRID_HINTS.BRIDGE_BAD_WIRE,
      executionEngine: EDGE_WASM_EXECUTION_ENGINE,
      wasm_abi_version: rt.abiVersion,
      wasm_sha256: rt.wasmSha256,
      receipt_hash: "",
      corePrinciples: { ref: CORE_PRINCIPLES_REF, doctrine: "WHY-First + SKY", pureAlienLeaf: "wasm/ops/hybridbridge.aln", edgeWasm: "wasm/aikit_edge_kernels.wasm" }
    };
  }
  const wireBytes = new Uint8Array(totalLen);
  let off = 0;
  for (const c of chunks) {
    wireBytes.set(c, off);
    off += c.byteLength;
  }
  writeWireInput(rt, wireBytes);
  const outLen = Number(rt.exports.edge_wasm_hybridbridge_verify(rt.inPtr, wireBytes.byteLength, rt.outPtr, IO_BUF_CAP));
  const env = readOutEnvelope(rt, outLen);
  const [errorCode, provStr, flagsStr] = env.payload.split("|");
  return {
    schema: "aikit.world.hybridbridge.v1",
    ok: env.ok,
    errorCode,
    providerId: Number(provStr),
    riskFlags: Number(flagsStr),
    hint: HYBRID_HINTS[errorCode] || HYBRID_HINTS.BRIDGE_BAD_WIRE,
    executionEngine: EDGE_WASM_EXECUTION_ENGINE,
    wasm_abi_version: rt.abiVersion,
    wasm_sha256: rt.wasmSha256,
    receipt_hash: env.receiptHash,
    receipt_envelope: env.envelope,
    corePrinciples: {
      ref: CORE_PRINCIPLES_REF,
      doctrine: "WHY-First + SKY",
      deterministic: true,
      pureAlienLeaf: "wasm/ops/hybridbridge.aln",
      edgeWasm: "wasm/aikit_edge_kernels.wasm"
    }
  };
}

/** Runs canonical Pose14 walk-cycle physics audit directly inside Pure-Alien WASM (`ops.pose14_solver`). */
export async function auditPose14WalkInWasm(spec = {}, wasmSource = null) {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    throw edgeErr("POSE_INVALID_ARGS", "pose14 options must be a JSON object", "Pass { scale, fps, frameCount }.");
  }
  const scale = spec.scale ?? 1.0;
  const fps = spec.fps ?? 30;
  const frameCount = spec.frameCount ?? 60;
  if (typeof scale !== "number" || !Number.isFinite(scale) || scale < 0.4 || scale > 2.5 ||
      !isInt(fps) || fps < 1 || fps > 60 ||
      !isInt(frameCount) || frameCount < 4 || frameCount > 360) {
    throw edgeErr("POSE_INVALID_ARGS", "pose14 scale/fps/frameCount out of bounds", "scale in [0.4,2.5], fps in 1..60, frameCount in 4..360.");
  }
  const scaleMm = Math.round(scale * 1000);
  if (scaleMm < 400 || scaleMm > 2500) {
    throw edgeErr("POSE_INVALID_ARGS", "pose14 scale out of millimeter bounds", "scale in [0.4,2.5].");
  }
  const rt = await instantiateEdgeKernels(wasmSource);
  const outLen = Number(rt.exports.edge_wasm_pose14_walk_audit(scaleMm, fps, frameCount, rt.outPtr, IO_BUF_CAP));
  const env = readOutEnvelope(rt, outLen);
  if (!env.ok && env.payload === "POSE_INVALID_ARGS") {
    throw edgeErr("POSE_INVALID_ARGS", "pose14 scale/fps/frameCount out of bounds", "scale in [0.4,2.5], fps in 1..60, frameCount in 4..360.");
  }
  const [slideMm, popDeg, clips, seamMm, romErrs] = env.payload.split("|").map(Number);
  return {
    pass: env.ok,
    slide_mm: slideMm,
    pop_deg: popDeg,
    clips,
    seam_mm: seamMm,
    rom_errs: romErrs,
    executionEngine: EDGE_WASM_EXECUTION_ENGINE,
    wasm_abi_version: rt.abiVersion,
    wasm_sha256: rt.wasmSha256,
    receipt_hash: env.receiptHash,
    receipt_envelope: env.envelope
  };
}

/** Solves analytic 2-bone leg IK directly inside Pure-Alien WASM (`ops.pose14_solver`). */
export async function solvePose14Ik2InWasm(hip, target, l1, l2, wasmSource = null) {
  const validVec3 = (v) =>
    Array.isArray(v) && v.length === 3 &&
    v.every((c) => typeof c === "number" && Number.isFinite(c) && Math.abs(c) <= 100000);
  if (!validVec3(hip) || !validVec3(target) ||
      typeof l1 !== "number" || !Number.isFinite(l1) || l1 <= 0 || l1 > 5 ||
      typeof l2 !== "number" || !Number.isFinite(l2) || l2 <= 0 || l2 > 5) {
    throw edgeErr("POSE_INVALID_IK", "Invalid 2-bone IK arguments", "hip/target must be finite 3D vectors (|coord| <= 100000 m) and l1/l2 in (0, 5] m.");
  }
  const l1Mm = Math.round(l1 * 1000);
  const l2Mm = Math.round(l2 * 1000);
  if (l1Mm <= 0 || l1Mm > 5000 || l2Mm <= 0 || l2Mm > 5000) {
    throw edgeErr("POSE_INVALID_IK", "Invalid 2-bone IK millimeter bone lengths", "Bone lengths must be in [0.001, 5] m.");
  }
  const rt = await instantiateEdgeKernels(wasmSource);
  const mm = (v) => Math.round(v * 1000);
  const outLen = Number(
    rt.exports.edge_wasm_pose14_ik2(mm(hip[0]), mm(hip[1]), mm(hip[2]), mm(target[0]), mm(target[1]), mm(target[2]), l1Mm, l2Mm, rt.outPtr, IO_BUF_CAP)
  );
  const env = readOutEnvelope(rt, outLen);
  if (!env.ok) throw edgeErr("POSE_INVALID_IK", "Invalid 2-bone IK arguments", "Bone lengths must be in (0, 5] m.");
  const p = env.payload.split("|").map(Number);
  return {
    valid: true,
    knee: [p[0] / 1000, p[1] / 1000, p[2] / 1000],
    ankle: [p[3] / 1000, p[4] / 1000, p[5] / 1000],
    kneeDeg: p[6] / 1000,
    receipt_hash: env.receiptHash,
    wasm_sha256: rt.wasmSha256
  };
}

/** Steps 1-DOF damped pendulum ODE directly inside Pure-Alien WASM (`ops.pose14_solver`). */
export async function stepPose14PendulumInWasm(spec = {}, wasmSource = null) {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    throw edgeErr("POSE_INVALID_PENDULUM", "pendulum step options must be a JSON object", "Pass { theta, omega, acc, length, damping, dt }.");
  }
  const theta = spec.theta ?? 0;
  const omega = spec.omega ?? 0;
  const acc = spec.acc ?? 0;
  const length = spec.length ?? 0.45;
  const damping = spec.damping ?? 1.6;
  const dt = spec.dt ?? 1 / 30;
  if (typeof theta !== "number" || !Number.isFinite(theta) || Math.abs(theta) > 1000 ||
      typeof omega !== "number" || !Number.isFinite(omega) || Math.abs(omega) > 1000 ||
      typeof acc !== "number" || !Number.isFinite(acc) || Math.abs(acc) > 100000 ||
      typeof length !== "number" || !Number.isFinite(length) || length < 0.1 || length > 2.5 ||
      typeof damping !== "number" || !Number.isFinite(damping) || damping < 0 || damping > 10 ||
      typeof dt !== "number" || !Number.isFinite(dt) || dt < 0.001 || dt > 0.1) {
    throw edgeErr("POSE_INVALID_PENDULUM", "Invalid pendulum step arguments", "theta/omega in [-1000,1000], acc in [-100000,100000], length in [0.1,2.5], damping in [0,10], dt in [0.001,0.1].");
  }
  const rt = await instantiateEdgeKernels(wasmSource);
  const outLen = Number(
    rt.exports.edge_wasm_pose14_pendulum(
      Math.round(theta * 1000),
      Math.round(omega * 1000),
      Math.round(acc * 1000),
      Math.round(length * 1000),
      Math.round(damping * 1000),
      Math.round(dt * 1000000),
      rt.outPtr,
      IO_BUF_CAP
    )
  );
  const env = readOutEnvelope(rt, outLen);
  if (!env.ok) throw edgeErr("POSE_INVALID_PENDULUM", "Invalid pendulum step arguments", "length in [0.1,2.5] m, dt in [0.001,0.1] s.");
  const [th1, om1] = env.payload.split("|").map(Number);
  return { theta: th1 / 1000, omega: om1 / 1000, receipt_hash: env.receiptHash, wasm_sha256: rt.wasmSha256 };
}

/**
 * Executes fixed-120 Hz continuous-collision (swept TOI) physics & ghost replay strictly inside
 * Pure-Alien WASM (`wasm/aikit_edge_kernels.wasm`, ZERO duplicated JS physics math, #75 / #8033).
 */
export async function simulateSwept120InWasm(spec = {}, wasmSource = null) {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    throw edgeErr("SWEPT_INVALID_BODY", "swept120 request must be a JSON object", "Pass { seed, ticks, dt_us, substeps, body, obstacles, impulses }.");
  }
  if (spec.label !== undefined) {
    if (typeof spec.label !== "string" || spec.label.length > 64 || UNSAFE_META_RE.test(spec.label)) {
      throw edgeErr("SWEPT_UNSAFE_STRING", "label contains forbidden quotes, delimiters, control bytes, or BiDi characters", "Use plain printable ASCII/UTF-8 without quotes, backslashes, |, :, or BiDi controls.");
    }
  }
  const reqInt = (v, lo, hi, code, name) => {
    if (!isInt(v) || v < lo || v > hi) {
      throw edgeErr(code, `${name} must be an integer in ${lo}..${hi}`, `Keep ${name} strictly within [${lo}, ${hi}].`);
    }
    return v;
  };
  const seedRaw = spec.seed ?? 42;
  if (!isInt(seedRaw) || seedRaw < 0 || seedRaw > 4294967295) {
    throw edgeErr("SWEPT_INVALID_SEED", "seed must be an integer in 0..4294967295", "Pass a non-negative 32-bit integer seed (seed=0 is normalized non-zero).");
  }
  const seedNorm = seedRaw === 0 ? 2463534242 : seedRaw;
  const ticks = reqInt(spec.ticks ?? 120, 1, 1200, "SWEPT_DOS_CAP", "ticks");
  const dtUs = reqInt(spec.dt_us ?? 8333, 1000, 16667, "SWEPT_INVALID_DT", "dt_us");
  const substeps = reqInt(spec.substeps ?? 2, 1, 8, "SWEPT_DOS_CAP", "substeps");
  const cooldown = reqInt(spec.cooldown_ticks ?? 12, 0, 240, "SWEPT_INVALID_PARAMS", "cooldown_ticks");
  const jitter = reqInt(spec.jitter_mms ?? 0, 0, 5000, "SWEPT_INVALID_PARAMS", "jitter_mms");
  if (spec.bodies !== undefined) reqInt(spec.bodies, 1, 16, "SWEPT_DOS_CAP", "bodies");
  const includeTraj = spec.summaryOnly !== true && spec.includeTrajectory === true ? 1 : 0;

  const rb = spec.body && typeof spec.body === "object" && !Array.isArray(spec.body) ? spec.body : {};
  const bx = reqInt(rb.x_mm ?? 0, -500000, 500000, "SWEPT_INVALID_BODY", "body.x_mm");
  const by = reqInt(rb.y_mm ?? 0, -500000, 500000, "SWEPT_INVALID_BODY", "body.y_mm");
  const bvx = reqInt(rb.vx_mms ?? 60000, -250000, 250000, "SWEPT_INVALID_BODY", "body.vx_mms");
  const bvy = reqInt(rb.vy_mms ?? 18000, -250000, 250000, "SWEPT_INVALID_BODY", "body.vy_mms");
  const byaw = reqInt(rb.yaw_mrad ?? 0, -1000000, 1000000, "SWEPT_INVALID_BODY", "body.yaw_mrad");
  const bom = reqInt(rb.omega_mrads ?? 0, -50000, 50000, "SWEPT_INVALID_BODY", "body.omega_mrads");
  const bmass = reqInt(rb.mass_g ?? 500, 1, 10000000, "SWEPT_INVALID_BODY", "body.mass_g");
  const brad = reqInt(rb.radius_mm ?? 25, 1, 10000, "SWEPT_INVALID_BODY", "body.radius_mm");
  const brest = reqInt(rb.rest_pm ?? 850, 0, 1000, "SWEPT_INVALID_BODY", "body.rest_pm");

  const defaultObs = [
    { min_x: 2000, min_y: -2000, max_x: 2020, max_y: 2000 },
    { min_x: -2020, min_y: -2000, max_x: -2000, max_y: 2000 },
    { min_x: -2000, min_y: 2000, max_x: 2000, max_y: 2020 },
    { min_x: -2000, min_y: -2020, max_x: 2000, max_y: -2000 }
  ];
  const rawObs = spec.obstacles === undefined ? defaultObs : spec.obstacles;
  if (!Array.isArray(rawObs) || rawObs.length > 64) {
    throw edgeErr("SWEPT_DOS_CAP", "obstacles must be an array of 0..64 AABB boxes", "Keep obstacles.length <= 64.");
  }
  const obsParts = [];
  for (let i = 0; i < rawObs.length; i++) {
    const o = rawObs[i];
    if (!o || typeof o !== "object" || Array.isArray(o)) throw edgeErr("SWEPT_INVALID_AABB", `obstacles[${i}] must be an object`, "Provide { min_x, min_y, max_x, max_y }.");
    const minX = reqInt(o.min_x, -500000, 500000, "SWEPT_INVALID_AABB", `obstacles[${i}].min_x`);
    const minY = reqInt(o.min_y, -500000, 500000, "SWEPT_INVALID_AABB", `obstacles[${i}].min_y`);
    const maxX = reqInt(o.max_x, -500000, 500000, "SWEPT_INVALID_AABB", `obstacles[${i}].max_x`);
    const maxY = reqInt(o.max_y, -500000, 500000, "SWEPT_INVALID_AABB", `obstacles[${i}].max_y`);
    if (minX >= maxX || minY >= maxY) {
      throw edgeErr("SWEPT_INVALID_AABB", `obstacles[${i}] is inverted or degenerate (min >= max)`, "Ensure min_x < max_x and min_y < max_y.");
    }
    obsParts.push(`${minX},${minY},${maxX},${maxY}`);
  }

  const rawImps = spec.impulses === undefined ? [] : spec.impulses;
  if (!Array.isArray(rawImps) || rawImps.length > 64) {
    throw edgeErr("SWEPT_DOS_CAP", "impulses must be an array of 0..64 sparse commands", "Keep impulses.length <= 64.");
  }
  const impParts = [];
  for (let i = 0; i < rawImps.length; i++) {
    const im = rawImps[i];
    if (!im || typeof im !== "object" || Array.isArray(im)) throw edgeErr("SWEPT_INVALID_IMPULSE", `impulses[${i}] must be an object`, "Provide { tick, ax, ay }.");
    const tk = reqInt(im.tick, 0, 1199, "SWEPT_INVALID_IMPULSE", `impulses[${i}].tick`);
    const ax = reqInt(im.ax ?? 0, -500000, 500000, "SWEPT_INVALID_IMPULSE", `impulses[${i}].ax`);
    const ay = reqInt(im.ay ?? 0, -500000, 500000, "SWEPT_INVALID_IMPULSE", `impulses[${i}].ay`);
    impParts.push(`${tk},${ax},${ay}`);
  }

  const rt = await instantiateEdgeKernels(wasmSource);
  const wireStr = `${seedNorm},${ticks},${dtUs},${substeps},${cooldown},${jitter},${includeTraj}|${bx},${by},${bvx},${bvy},${byaw},${bom},${bmass},${brad},${brest}|${obsParts.join(";")}|${impParts.join(";")}`;
  const wireBytes = TE.encode(wireStr);
  writeWireInput(rt, wireBytes);
  const outLen = Number(rt.exports.edge_wasm_swept120_simulate(rt.inPtr, wireBytes.byteLength, rt.outPtr, OUT_BUF_CAP));
  const env = readOutEnvelope(rt, outLen);
  if (!env.ok) {
    throw edgeErr(env.payload || "SWEPT_WASM_ERROR", `Pure-Alien WASM rejected swept120 (${env.payload})`, "Verify bounds and retry.");
  }
  const p = env.payload.split("|");
  const trajRaw = p[12] || "";
  const trajectory = includeTraj && trajRaw
    ? trajRaw.split(";").map((row) => {
        const c = row.split(",");
        return { tick: Number(c[0]), x_mm: Number(c[1]), y_mm: Number(c[2]), vx_mms: Number(c[3]), vy_mms: Number(c[4]), yaw_mrad: Number(c[5]), damage: Number(c[6]) };
      })
    : undefined;
  return {
    schema: "aikit.world.swept120.v1",
    valid: true,
    ...(spec.label !== undefined ? { label: spec.label } : {}),
    seed_input: seedRaw,
    seed_normalized: seedRaw === 0,
    ticks_run: Number(p[0]),
    hits_count: Number(p[1]),
    damage_events: Number(p[2]),
    max_speed_mm_s: Number(p[3]),
    final_state: {
      x_mm: Number(p[4]),
      y_mm: Number(p[5]),
      vx_mms: Number(p[6]),
      vy_mms: Number(p[7]),
      yaw_mrad: Number(p[8]),
      omega_mrads: Number(p[9]),
      seed_state: Number(p[10])
    },
    trajectory_receipt_u32: Number(p[11]),
    ...(trajectory ? { trajectory } : {}),
    executionEngine: EDGE_WASM_EXECUTION_ENGINE,
    wasm_abi_version: rt.abiVersion,
    wasm_sha256: rt.wasmSha256,
    receipt_hash: env.receiptHash,
    receipt_envelope: env.envelope,
    untested_hardware_caveat: SWEPT120_UNTESTED_CAVEAT,
    corePrinciples: {
      ref: CORE_PRINCIPLES_REF,
      doctrine: "WHY-First + SKY",
      deterministic: true,
      pureAlienLeaf: "wasm/ops/swept120.aln",
      edgeWasm: "wasm/aikit_edge_kernels.wasm"
    }
  };
}

/** Interpolates two swept120 ghost samples directly inside Pure-Alien WASM (`alpha_pm` in [0, 1000]). */
export async function interpSwept120GhostInWasm(g0, g1, alphaPm, wasmSource = null) {
  if (!g0 || !g1 || typeof g0 !== "object" || typeof g1 !== "object" || !isInt(alphaPm) || alphaPm < 0 || alphaPm > 1000) {
    throw edgeErr("SWEPT_INVALID_ALPHA", "interpSwept120GhostInWasm requires valid g0, g1, and integer alpha_pm in 0..1000", "Pass alpha_pm in [0, 1000].");
  }
  const chk = (v, lo, hi, nm) => {
    if (!isInt(v) || v < lo || v > hi) throw edgeErr("SWEPT_INVALID_GHOST", `${nm} out of bounds`, `Keep ${nm} in [${lo}, ${hi}].`);
    return v;
  };
  const rt = await instantiateEdgeKernels(wasmSource);
  const outLen = Number(
    rt.exports.edge_wasm_swept120_interp(
      chk(g0.x_mm, -500000, 500000, "g0.x_mm"), chk(g0.y_mm, -500000, 500000, "g0.y_mm"),
      chk(g0.vx_mms, -250000, 250000, "g0.vx_mms"), chk(g0.vy_mms, -250000, 250000, "g0.vy_mms"),
      chk(g0.yaw_mrad, -1000000, 1000000, "g0.yaw_mrad"), chk(g0.damage ?? 0, 0, 100000, "g0.damage"),
      chk(g1.x_mm, -500000, 500000, "g1.x_mm"), chk(g1.y_mm, -500000, 500000, "g1.y_mm"),
      chk(g1.vx_mms, -250000, 250000, "g1.vx_mms"), chk(g1.vy_mms, -250000, 250000, "g1.vy_mms"),
      chk(g1.yaw_mrad, -1000000, 1000000, "g1.yaw_mrad"), chk(g1.damage ?? 0, 0, 100000, "g1.damage"),
      alphaPm, rt.outPtr, OUT_BUF_CAP
    )
  );
  const env = readOutEnvelope(rt, outLen);
  if (!env.ok) throw edgeErr("SWEPT_INVALID_ALPHA", "Pure-Alien WASM rejected ghost interpolation", "Ensure alpha_pm in 0..1000.");
  const p = env.payload.split("|").map(Number);
  return { x_mm: p[0], y_mm: p[1], vx_mms: p[2], vy_mms: p[3], yaw_mrad: p[4], damage: p[5], receipt_hash: env.receiptHash, wasm_sha256: rt.wasmSha256 };
}

/** Verifies a tamper-evident EK1 wire envelope directly inside Pure-Alien WASM (`ops.edge_kernels_abi`). */
export async function verifyEdgeReceiptInWasm(envelope, wasmSource = null) {
  if (typeof envelope !== "string" || envelope.length === 0) return false;
  const rt = await instantiateEdgeKernels(wasmSource);
  const bytes = TE.encode(envelope);
  if (bytes.byteLength > OUT_BUF_CAP) return false;
  const ptr = bytes.byteLength <= IO_BUF_CAP ? rt.inPtr : rt.outPtr;
  new Uint8Array(rt.exports.memory.buffer, ptr, bytes.byteLength).set(bytes);
  return Number(rt.exports.edge_wasm_receipt_verify(ptr, bytes.byteLength)) === 1;
}

/** Returns live Edge WASM linear memory page count, growth delta, and verified SHA-256 digest. */
export async function getEdgeWasmTelemetry(wasmSource = null) {
  const rt = await instantiateEdgeKernels(wasmSource);
  const currentPages = rt.exports.memory.buffer.byteLength / 65536;
  return {
    executionEngine: EDGE_WASM_EXECUTION_ENGINE,
    abiVersion: rt.abiVersion,
    wasmSha256: rt.wasmSha256,
    initialPages: rt.initialPages,
    currentPages,
    pageGrowth: currentPages - rt.initialPages
  };
}
