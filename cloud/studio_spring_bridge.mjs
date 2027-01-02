/**
 * Pure zero-import, zero-Buffer Tiny Byte-Budget Procedural Spring-Damper Policy Compiler
 * (`stage3d.springpolicy.v1`) & Fail-Closed Hybrid External-Asset Verification Bridge
 * (`stage3d.hybridbridge.v1`) for Cloudflare Workers & MCP 2026-07-28.
 * Parity kernel for Pure-Alien leaves `wasm/ops/springpolicy.aln` and `wasm/ops/hybridbridge.aln`.
 */

export const SPRING_POLICY_SCHEMA = "stage3d.springpolicy.v1";
export const HYBRID_BRIDGE_SCHEMA = "stage3d.hybridbridge.v1";
export const CORE_PRINCIPLES_REF = "AIKitLLC/lumilink-be#8033";

export const SPRING_LIMITS = Object.freeze({
  maxKeyframes: 16,
  maxNodes: 32,
  maxFrames: 600,
  maxPolicyBytes: 1024,
  maxVelMmS: 12000,
  maxPosMm: 50000
});

export const BRIDGE_PROVIDERS = Object.freeze([
  "comfyui",
  "runway",
  "meshy",
  "blender_mcp",
  "custom_signed"
]);

export const BRIDGE_MIMES = Object.freeze([
  "image/png",
  "image/jpeg",
  "image/webp",
  "model/gltf-binary",
  "video/mp4"
]);

const TE = new TextEncoder();
const SHA64_RE = /^[0-9a-fA-F]{64}$/;
const HEX_RE = /^[0-9a-fA-F]+$/;
const CTRL_RE = /[\x00-\x1f\x7f]/;
const TRAV_RE = /\.\.|\\|%2e|%2f|%5c/i;
const LEAK_RE = /\/users\/|\/home\/|c:\\users\\|ghp_|gho_|akia|sk-|begin private key/i;

const clampI = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const isInt = (v) => typeof v === "number" && Number.isInteger(v);

function bridgeErr(code, message, hint, status = 400) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  err.details = { errorCode: code, hint, corePrinciplesRef: CORE_PRINCIPLES_REF };
  return err;
}

export function fnv1a32(str) {
  const bytes = TE.encode(String(str));
  let h = 2166136261;
  for (let i = 0; i < bytes.length; i++) {
    h = Math.imul(h ^ bytes[i], 16777619) >>> 0;
  }
  return h >>> 0;
}

export function easeWeightPm(curveId, uPm) {
  const u = clampI(uPm | 0, 0, 1000);
  if (curveId === 0) return u;
  if (curveId === 1) {
    const u2 = Math.floor((u * u) / 1000);
    return Math.floor((u2 * (3000 - 2 * u)) / 1000);
  }
  if (curveId === 2) {
    const inv = 1000 - u;
    return 1000 - Math.floor((inv * inv) / 1000);
  }
  if (curveId === 3) return u >= 1000 ? 1000 : 0;
  return -1;
}

function defaultKeyframes16() {
  const out = new Array(16);
  for (let i = 0; i < 16; i++) {
    out[i] = {
      t_ms: i * 250,
      curve_id: i % 4,
      anchor_x: i * 60,
      anchor_y: 1200 - i * 25,
      impulse_x: i === 4 ? 1800 : 0,
      impulse_y: i === 8 ? -1500 : 0
    };
  }
  return out;
}

function validateKeyframes(rawKfs) {
  if (!Array.isArray(rawKfs) || rawKfs.length < 1 || rawKfs.length > SPRING_LIMITS.maxKeyframes) {
    throw bridgeErr(
      "SPRING_INVALID_KEYFRAMES",
      `keyframes must contain 1..${SPRING_LIMITS.maxKeyframes} beats`,
      "Pass 1..16 monotonic keyframes with t_ms in [0, 600000] and curve_id in 0..3."
    );
  }
  const out = new Array(rawKfs.length);
  let prevT = -1;
  for (let i = 0; i < rawKfs.length; i++) {
    const k = rawKfs[i];
    if (!k || typeof k !== "object" || Array.isArray(k)) {
      throw bridgeErr("SPRING_INVALID_KEYFRAME", `keyframes[${i}] must be an object`, "Provide {t_ms, curve_id, anchor_x, anchor_y, impulse_x, impulse_y}.");
    }
    const tMs = k.t_ms, cid = k.curve_id ?? 0;
    const ax = k.anchor_x ?? 0, ay = k.anchor_y ?? 0;
    const ix = k.impulse_x ?? 0, iy = k.impulse_y ?? 0;
    if (!isInt(tMs) || tMs < 0 || tMs > 600000 || (i > 0 && tMs <= prevT)) {
      throw bridgeErr("SPRING_NON_MONOTONIC_TIME", `keyframes[${i}].t_ms must be strictly monotonic integer in 0..600000`, "Sort beats by strictly increasing t_ms.");
    }
    if (!isInt(cid) || cid < 0 || cid > 3) {
      throw bridgeErr("SPRING_BAD_CURVE", `keyframes[${i}].curve_id must be 0..3`, "Use 0=linear, 1=smoothstep, 2=ease-out, 3=snap.");
    }
    if (!isInt(ax) || ax < -50000 || ax > 50000 || !isInt(ay) || ay < -50000 || ay > 50000 ||
        !isInt(ix) || ix < -12000 || ix > 12000 || !isInt(iy) || iy < -12000 || iy > 12000) {
      throw bridgeErr("SPRING_OUT_OF_BOUNDS", `keyframes[${i}] anchors/impulses exceed physical bounds`, "Keep anchors in [-50000, 50000] mm and impulses in [-12000, 12000] mm/s.");
    }
    prevT = tMs;
    out[i] = { t_ms: tMs, curve_id: cid, anchor_x: ax, anchor_y: ay, impulse_x: ix, impulse_y: iy };
  }
  return out;
}

export function verifyPolicyEnvelope(env) {
  if (typeof env !== "string") return false;
  const bytes = TE.encode(env);
  if (bytes.length < 8 || bytes.length > SPRING_LIMITS.maxPolicyBytes || !env.startsWith("SP1|")) return false;
  const sep = env.lastIndexOf("|");
  if (sep <= 4) return false;
  const body = env.slice(0, sep);
  const tag = env.slice(sep + 1);
  return tag === String(fnv1a32(body));
}

export function compileSpringPolicy(spec = {}) {
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    throw bridgeErr("SPRING_INVALID_SPEC", "springpolicy spec must be a JSON object", "Pass { keyframes, nodeCount, frameCount, params }.");
  }
  const kfs = spec.keyframes === undefined ? defaultKeyframes16() : validateKeyframes(spec.keyframes);
  const nodeCount = spec.nodeCount ?? 16;
  const frameCount = spec.frameCount ?? 120;
  if (!isInt(nodeCount) || nodeCount < 1 || nodeCount > SPRING_LIMITS.maxNodes) {
    throw bridgeErr("SPRING_INVALID_NODES", `nodeCount must be integer 1..${SPRING_LIMITS.maxNodes}`, "Reduce nodeCount to <= 32.");
  }
  if (!isInt(frameCount) || frameCount < 1 || frameCount > SPRING_LIMITS.maxFrames) {
    throw bridgeErr("SPRING_INVALID_FRAMES", `frameCount must be integer 1..${SPRING_LIMITS.maxFrames}`, "Reduce frameCount to <= 600.");
  }
  const rp = spec.params && typeof spec.params === "object" && !Array.isArray(spec.params) ? spec.params : {};
  const k = rp.stiffness_pm ?? 320;
  const c = rp.damping_pm ?? 240;
  const rest = rp.rest_len_mm ?? 60;
  const grav = rp.gravity_mm_s2 ?? -9810;
  const wind = rp.wind_x_mm_s2 ?? 400;
  const dt = rp.dt_ms ?? 33;
  if (!isInt(k) || k < 1 || k > 10000 || !isInt(c) || c < 0 || c > 10000 ||
      !isInt(rest) || rest < 1 || rest > 5000 ||
      !isInt(grav) || grav < -30000 || grav > 30000 ||
      !isInt(wind) || wind < -30000 || wind > 30000 ||
      !isInt(dt) || dt < 1 || dt > 100) {
    throw bridgeErr("SPRING_INVALID_PARAMS", "Spring parameters violate stability/DoS bounds", "stiffness_pm 1..10000, damping_pm 0..10000, rest_len_mm 1..5000, dt_ms 1..100.");
  }

  let kfStr = "";
  for (let i = 0; i < kfs.length; i++) {
    const b = kfs[i];
    if (i > 0) kfStr += ";";
    kfStr += `${b.t_ms},${b.curve_id},${b.anchor_x},${b.anchor_y},${b.impulse_x},${b.impulse_y}`;
  }
  const body = `SP1|${nodeCount},${frameCount},${k},${c},${rest},${grav},${wind},${dt}|${kfStr}`;
  const bodyChecksum = fnv1a32(body);
  const envelope = `${body}|${bodyChecksum}`;
  const policyBytes = TE.encode(envelope).length;
  if (policyBytes > SPRING_LIMITS.maxPolicyBytes) {
    throw bridgeErr("SPRING_POLICY_TOO_LARGE", `Policy envelope ${policyBytes} B exceeds ${SPRING_LIMITS.maxPolicyBytes} B cap`, "Use fewer keyframes or smaller coordinate values.");
  }
  const envelopeChecksum = fnv1a32(envelope);

  // Flat typed-array chain state (zero per-frame heap churn!)
  const nx = new Int32Array(nodeCount);
  const ny = new Int32Array(nodeCount);
  const nvx = new Int32Array(nodeCount);
  const nvy = new Int32Array(nodeCount);
  const rx0 = kfs[0].anchor_x, ry0 = kfs[0].anchor_y;
  for (let i = 0; i < nodeCount; i++) {
    nx[i] = rx0;
    ny[i] = ry0 - (i + 1) * rest;
  }

  const lastKfIdx = kfs.length - 1;
  const firstT = kfs[0].t_ms, lastT = kfs[lastKfIdx].t_ms;
  const includeTraj = spec.summaryOnly !== true && spec.includeTrajectory === true;
  const trajectory = includeTraj ? new Array(frameCount) : null;
  let maxSpeed = 0;
  let segHint = 0;

  for (let f = 0; f < frameCount; f++) {
    const tMs = f * dt;
    let rx, ry;
    if (tMs <= firstT) {
      rx = kfs[0].anchor_x; ry = kfs[0].anchor_y;
    } else if (tMs >= lastT) {
      rx = kfs[lastKfIdx].anchor_x; ry = kfs[lastKfIdx].anchor_y;
    } else {
      while (segHint < lastKfIdx && tMs >= kfs[segHint + 1].t_ms) segHint++;
      const k0 = kfs[segHint], k1 = kfs[segHint + 1];
      const span = k1.t_ms - k0.t_ms;
      const uPm = span <= 0 ? 1000 : Math.floor(((tMs - k0.t_ms) * 1000) / span);
      const w = easeWeightPm(k0.curve_id, uPm);
      rx = k0.anchor_x + Math.floor(((k1.anchor_x - k0.anchor_x) * w) / 1000);
      ry = k0.anchor_y + Math.floor(((k1.anchor_y - k0.anchor_y) * w) / 1000);
    }
    let ix = 0, iy = 0;
    const tEnd = tMs + dt;
    for (let j = 0; j <= lastKfIdx; j++) {
      const kt = kfs[j].t_ms;
      if (kt >= tMs && kt < tEnd) { ix += kfs[j].impulse_x; iy += kfs[j].impulse_y; }
    }
    ix = clampI(ix, -12000, 12000);
    iy = clampI(iy, -12000, 12000);

    let px = rx, py = ry;
    for (let i = 0; i < nodeCount; i++) {
      const dx = px - nx[i];
      const dy = (py - rest) - ny[i];
      const ax = Math.floor((k * dx) / 10) + wind - Math.floor((c * nvx[i]) / 100);
      const ay = Math.floor((k * dy) / 10) + grav - Math.floor((c * nvy[i]) / 100);
      const vx1 = clampI(nvx[i] + ix + Math.floor((ax * dt) / 1000), -12000, 12000);
      const vy1 = clampI(nvy[i] + iy + Math.floor((ay * dt) / 1000), -12000, 12000);
      const x1 = clampI(nx[i] + Math.floor((vx1 * dt) / 1000), -50000, 50000);
      const y1 = clampI(ny[i] + Math.floor((vy1 * dt) / 1000), -50000, 50000);
      nx[i] = x1; ny[i] = y1; nvx[i] = vx1; nvy[i] = vy1;
      const sp = Math.max(Math.abs(vx1), Math.abs(vy1));
      if (sp > maxSpeed) maxSpeed = sp;
      px = x1; py = y1;
    }
    if (trajectory) {
      trajectory[f] = { frame: f, t_ms: tMs, root: [rx, ry], tip: [nx[nodeCount - 1], ny[nodeCount - 1]] };
    }
  }

  return {
    schema: SPRING_POLICY_SCHEMA,
    valid: true,
    policy_envelope: envelope,
    policy_bytes: policyBytes,
    checksum_u32: envelopeChecksum,
    keyframe_count: kfs.length,
    node_count: nodeCount,
    frame_count: frameCount,
    max_speed_mm_s: maxSpeed,
    energy_bounded: maxSpeed <= SPRING_LIMITS.maxVelMmS,
    tip_final_mm: [nx[nodeCount - 1], ny[nodeCount - 1]],
    ...(trajectory ? { trajectory } : {}),
    corePrinciples: {
      ref: CORE_PRINCIPLES_REF,
      doctrine: "WHY-First + SKY",
      deterministic: true,
      pureAlienLeaf: "wasm/ops/springpolicy.aln"
    }
  };
}

function isIpv4Octet2InRange(host, prefix, lo, hi) {
  if (!host.startsWith(prefix)) return false;
  let acc = 0, digits = 0;
  for (let i = prefix.length; i < host.length; i++) {
    const b = host.charCodeAt(i);
    if (b === 46 && digits > 0) return acc >= lo && acc <= hi;
    if (b >= 48 && b <= 57 && digits < 3) {
      acc = acc * 10 + (b - 48);
      digits++;
    } else {
      return false;
    }
  }
  return false;
}

export function isUriSsrfSafe(uri) {
  if (typeof uri !== "string" || uri.length < 8 || uri.length > 512 || CTRL_RE.test(uri) || uri.includes(" ")) return false;
  const low = uri.toLowerCase();
  if (low.startsWith("r2://")) return true;
  if (!low.startsWith("https://")) return false;
  let aEnd = uri.length;
  for (let i = 8; i < uri.length; i++) {
    const ch = uri.charCodeAt(i);
    if (ch === 47 || ch === 63 || ch === 35) { aEnd = i; break; }
  }
  const auth = low.slice(8, aEnd);
  if (!auth || auth.includes("@") || auth.startsWith("[")) return false;
  const colon = auth.indexOf(":");
  const host = colon >= 0 ? auth.slice(0, colon) : auth;
  if (!host || !host.includes(".") || host.startsWith(".") || host.endsWith(".") ||
      host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") ||
      host.startsWith("0.") || host.startsWith("127.") || host.startsWith("169.254.") ||
      host.startsWith("10.") || host.startsWith("192.168.") ||
      isIpv4Octet2InRange(host, "172.", 16, 31) ||
      isIpv4Octet2InRange(host, "100.", 64, 127)) {
    return false;
  }
  return true;
}

export function isMimeMagicOk(mime, magicHex) {
  if (typeof magicHex !== "string" || magicHex.length < 6 || !HEX_RE.test(magicHex)) return false;
  const low = magicHex.toLowerCase();
  if (mime === "image/png") return low.startsWith("89504e47");
  if (mime === "image/jpeg") return low.startsWith("ffd8ff");
  if (mime === "image/webp") return low.startsWith("52494646");
  if (mime === "model/gltf-binary") return low.startsWith("676c5446");
  if (mime === "video/mp4") return low.length >= 16 && low.slice(8, 16) === "66747970";
  return false;
}

export function verifyHybridAsset(manifest = {}) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return {
      schema: HYBRID_BRIDGE_SCHEMA, ok: false, errorCode: "BRIDGE_INVALID_BODY", providerId: 0, riskFlags: 1,
      hint: "Submit a JSON object with provider, uri, sha256, mime_type, magic_hex, byte_size, dimensions/triangle_count, and license_tag.",
      corePrinciples: { ref: CORE_PRINCIPLES_REF, doctrine: "WHY-First + SKY", pureAlienLeaf: "wasm/ops/hybridbridge.aln" }
    };
  }
  const provider = String(manifest.provider ?? "");
  const uri = String(manifest.uri ?? "");
  const sha = String(manifest.sha256 ?? manifest.sha256_hex ?? "");
  const mime = String(manifest.mime_type ?? "");
  const magic = String(manifest.magic_hex ?? "");
  const byteSize = manifest.byte_size;
  const width = manifest.width ?? 0;
  const height = manifest.height ?? 0;
  const triCount = manifest.triangle_count ?? manifest.tri_count ?? 0;
  const license = String(manifest.license_tag ?? "");
  const note = String(manifest.note ?? "");
  const pid = BRIDGE_PROVIDERS.indexOf(provider) + 1;

  const fail = (errorCode, riskFlags, hint) => ({
    schema: HYBRID_BRIDGE_SCHEMA, ok: false, errorCode, providerId: pid, riskFlags, hint,
    corePrinciples: { ref: CORE_PRINCIPLES_REF, doctrine: "WHY-First + SKY", pureAlienLeaf: "wasm/ops/hybridbridge.aln" }
  });

  if (pid === 0) return fail("BRIDGE_BAD_PROVIDER", 1, `Use one of: ${BRIDGE_PROVIDERS.join(", ")}.`);
  if (!SHA64_RE.test(sha)) return fail("BRIDGE_BAD_SHA256", 2, "Provide an exact 64-character hex SHA-256 digest.");
  if (LEAK_RE.test(uri) || LEAK_RE.test(license) || LEAK_RE.test(note)) {
    return fail("BRIDGE_LEAK_DETECTED", 4, "Remove local host home-directory paths and secret tokens before ingestion.");
  }
  if (CTRL_RE.test(uri) || TRAV_RE.test(uri)) {
    return fail("BRIDGE_PATH_TRAVERSAL", 8, "Strip '..', backslashes, percent-encoded slashes/dots, and control characters from uri.");
  }
  if (!isUriSsrfSafe(uri)) {
    return fail("BRIDGE_SSRF_BLOCKED", 16, "Use a public https:// host or r2:// key; loopback, RFC1918, metadata, and file:// URIs are blocked.");
  }
  if (!BRIDGE_MIMES.includes(mime)) {
    return fail("BRIDGE_BAD_MIME", 32, `Allowed MIME types: ${BRIDGE_MIMES.join(", ")}.`);
  }
  if (!isMimeMagicOk(mime, magic)) {
    return fail("BRIDGE_MAGIC_MISMATCH", 64, "Declared mime_type does not match leading magic_hex header bytes.");
  }
  const sizeOk = isInt(byteSize) && byteSize >= 1 && byteSize <= 67108864;
  const geomOk = mime === "model/gltf-binary"
    ? (isInt(triCount) && triCount >= 1 && triCount <= 250000)
    : (isInt(width) && width >= 1 && width <= 4096 && isInt(height) && height >= 1 && height <= 4096);
  if (!sizeOk || !geomOk) {
    return fail("BRIDGE_BUDGET_EXCEEDED", 128, "Keep byte_size <= 64 MiB, image/video <= 4096x4096, and glTF triangle_count <= 250000.");
  }
  if (license.length === 0 || license.length > 64 || CTRL_RE.test(license)) {
    return fail("BRIDGE_BAD_LICENSE", 256, "Provide a clean non-empty license_tag (1..64 printable chars).");
  }
  return {
    schema: HYBRID_BRIDGE_SCHEMA,
    ok: true,
    errorCode: "OK",
    provider,
    providerId: pid,
    riskFlags: 0,
    sha256: sha.toLowerCase(),
    mime_type: mime,
    byte_size: byteSize,
    license_tag: license,
    corePrinciples: {
      ref: CORE_PRINCIPLES_REF,
      doctrine: "WHY-First + SKY",
      deterministic: true,
      pureAlienLeaf: "wasm/ops/hybridbridge.aln"
    }
  };
}
