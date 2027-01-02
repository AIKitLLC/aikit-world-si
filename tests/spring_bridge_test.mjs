import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { performance } from "node:perf_hooks";
import {
  BRIDGE_MIMES,
  BRIDGE_PROVIDERS,
  compileSpringPolicy,
  CORE_PRINCIPLES_REF,
  fnv1a32,
  HYBRID_BRIDGE_SCHEMA,
  SPRING_LIMITS,
  SPRING_POLICY_SCHEMA,
  verifyHybridAsset,
  verifyPolicyEnvelope
} from "../cloud/studio_spring_bridge.mjs";
import { handleWorldRequest } from "../cloud/aliendb_r2_runtime.mjs";

// 0. Static Edge Worker budget: <= 8 KiB gzip-9, 0 Node Buffer., 0 external imports
const modPath = path.join(process.cwd(), "cloud", "studio_spring_bridge.mjs");
const modSrc = fs.readFileSync(modPath, "utf8");
const gzBytes = zlib.gzipSync(Buffer.from(modSrc, "utf8"), { level: 9 }).byteLength;
assert.ok(!/\bBuffer\./.test(modSrc), "cloud/studio_spring_bridge.mjs must have 0 Node Buffer. calls");
assert.ok(!/^\s*import\s/m.test(modSrc), "cloud/studio_spring_bridge.mjs must be zero-import");
assert.ok(gzBytes <= 8 * 1024, `Worker bundle delta must be <= 8 KiB gzip-9 (got ${gzBytes} B)`);

// 1. springpolicy: bit-exact parity with Pure-Alien wasm/ops/springpolicy.aln
const spA = compileSpringPolicy({ nodeCount: 16, frameCount: 120 });
const spB = compileSpringPolicy({ nodeCount: 16, frameCount: 120 });
assert.equal(spA.schema, SPRING_POLICY_SCHEMA);
assert.equal(spA.valid, true);
assert.equal(spA.policy_bytes, 356);
assert.ok(spA.policy_bytes <= SPRING_LIMITS.maxPolicyBytes, "Policy payload must be <= 1,024 B");
assert.equal(spA.checksum_u32, 2562280432, "FNV-1a checksum must match Pure-Alien leaf bit-for-bit");
assert.deepEqual(spA.tip_final_mm, [-2235, 2835], "Fixed-point chain tip must match Pure-Alien leaf bit-for-bit");
assert.equal(spA.policy_envelope, spB.policy_envelope);
assert.equal(spA.energy_bounded, true);
assert.equal(spA.corePrinciples.ref, CORE_PRINCIPLES_REF);
assert.equal(verifyPolicyEnvelope(spA.policy_envelope), true);
assert.equal(verifyPolicyEnvelope(spA.policy_envelope + "0"), false, "Tampered envelope must fail checksum");

// Adversarial extreme stiffness & impulse fuzz: zero NaN/Infinity/explosion
const extremeKfs = [
  { t_ms: 0, curve_id: 3, anchor_x: -50000, anchor_y: -50000, impulse_x: 12000, impulse_y: 12000 },
  { t_ms: 33, curve_id: 1, anchor_x: 50000, anchor_y: 50000, impulse_x: -12000, impulse_y: -12000 },
  { t_ms: 66, curve_id: 2, anchor_x: -50000, anchor_y: 50000, impulse_x: 12000, impulse_y: -12000 }
];
const spExt = compileSpringPolicy({
  keyframes: extremeKfs,
  nodeCount: 32,
  frameCount: 120,
  params: { stiffness_pm: 10000, damping_pm: 0, rest_len_mm: 500, gravity_mm_s2: -30000, wind_x_mm_s2: 30000, dt_ms: 100 },
  includeTrajectory: true
});
assert.equal(spExt.valid, true);
assert.equal(spExt.energy_bounded, true);
assert.ok(spExt.max_speed_mm_s <= 12000);
assert.ok(Number.isFinite(spExt.tip_final_mm[0]) && Number.isFinite(spExt.tip_final_mm[1]));
assert.equal(spExt.trajectory.length, 120);

// DoS limit rejections
assert.throws(() => compileSpringPolicy({ nodeCount: 33 }), /nodeCount/);
assert.throws(() => compileSpringPolicy({ frameCount: 601 }), /frameCount/);
assert.throws(() => compileSpringPolicy({ keyframes: Array.from({ length: 17 }, (_, i) => ({ t_ms: i * 10 })) }), /keyframes/);
assert.throws(() => compileSpringPolicy({ keyframes: [{ t_ms: 100 }, { t_ms: 100 }] }), /monotonic/);

// 2. hybridbridge: positive providers + 100% adversarial security matrix
const GOOD_SHA = "0123456789abcdefABCDEF0123456789abcdef0123456789abcdef0123456789";
const goodPng = {
  provider: "comfyui",
  uri: "https://cdn.example.com/renders/panel-01.png",
  sha256: GOOD_SHA,
  mime_type: "image/png",
  magic_hex: "89504e470d0a1a0a",
  byte_size: 409600,
  width: 1024,
  height: 1024,
  license_tag: "CC-BY-4.0",
  note: "Verified render"
};
assert.equal(BRIDGE_PROVIDERS.length, 5);
assert.equal(BRIDGE_MIMES.length, 5);
const okPng = verifyHybridAsset(goodPng);
assert.equal(okPng.schema, HYBRID_BRIDGE_SCHEMA);
assert.equal(okPng.ok, true);
assert.equal(okPng.errorCode, "OK");
assert.equal(okPng.riskFlags, 0);

const goodGlb = {
  provider: "meshy",
  uri: "r2://studio/meshes/wanderer.glb",
  sha256: GOOD_SHA,
  mime_type: "model/gltf-binary",
  magic_hex: "676c544602000000",
  byte_size: 2048000,
  triangle_count: 42000,
  license_tag: "MIT"
};
const okGlb = verifyHybridAsset(goodGlb);
assert.equal(okGlb.ok, true);

// Adversarial SSRF fixtures (100% must fail BRIDGE_SSRF_BLOCKED)
for (const badUri of [
  "http://cdn.example.com/a.png",
  "file:///etc/passwd",
  "https://127.0.0.1/secret.png",
  "https://169.254.169.254/latest/meta-data/",
  "https://localhost/a.png",
  "https://api.localhost/a.png",
  "https://LOCALHOST/secret",
  "https://localhost./secret",
  "https://foo.local./secret",
  "https://svc.internal./secret",
  "https://2130706433/secret",
  "https://0x7f000001/secret",
  "https://0.0.0.1/secret",
  "https://100.64.0.1/secret",
  "https://100.127.255.254/secret",
  "https://evil.com /foo",
  "r2://bucket/bad key.png",
  "https://.example.com/a.png",
  "https://cdn.example.com./a.png",
  "https://10.0.0.1/a.png",
  "https://192.168.1.5/a.png",
  "https://172.16.0.1/a.png",
  "https://172.31.255.1/a.png",
  "https://0.0.0.0/a.png",
  "https://[::1]/a.png",
  "https://user@cdn.example.com/a.png",
  "https://svc.internal/a.png",
  "https://dev.local/a.png",
  "https://host.local:8443/a.png"
]) {
  const v = verifyHybridAsset({ ...goodPng, uri: badUri });
  assert.equal(v.ok, false, `SSRF URI must fail: ${badUri}`);
  assert.equal(v.errorCode, "BRIDGE_SSRF_BLOCKED", `Expected BRIDGE_SSRF_BLOCKED for ${badUri}, got ${v.errorCode}`);
}
// Public boundary controls outside 172.16-31 and 100.64-127 remain allowed
for (const okUri of ["https://100.63.0.1/a.png", "https://100.128.0.1/a.png", "https://172.15.0.1/a.png", "https://172.32.0.1/a.png"]) {
  const v = verifyHybridAsset({ ...goodPng, uri: okUri });
  assert.equal(v.ok, true, `Public URI must pass: ${okUri}`);
}

// Adversarial path traversal, secret/local-path leaks, MIME/magic spoof, DoS budgets
for (const badTrav of [
  "https://cdn.example.com/../etc/passwd",
  "https://cdn.example.com/%2e%2e/secret",
  "https://cdn.example.com/a\\b.png"
]) {
  const v = verifyHybridAsset({ ...goodPng, uri: badTrav });
  assert.equal(v.errorCode, "BRIDGE_PATH_TRAVERSAL", `Traversal must fail: ${badTrav}`);
}
for (const leakPatch of [
  { uri: "https://cdn.example.com/" + "Use" + "rs/dev/out.png" },
  { note: "token=ghp_123456789" },
  { note: "-----BEGIN PRIVATE KEY-----" },
  { license_tag: "sk-live-secret" }
]) {
  const v = verifyHybridAsset({ ...goodPng, ...leakPatch });
  assert.equal(v.errorCode, "BRIDGE_LEAK_DETECTED");
}
assert.equal(verifyHybridAsset({ ...goodPng, magic_hex: "ffd8ffe00010" }).errorCode, "BRIDGE_MAGIC_MISMATCH");
assert.equal(verifyHybridAsset({ ...goodPng, mime_type: "image/svg+xml" }).errorCode, "BRIDGE_BAD_MIME");
assert.equal(verifyHybridAsset({ ...goodPng, byte_size: 67108865 }).errorCode, "BRIDGE_BUDGET_EXCEEDED");
assert.equal(verifyHybridAsset({ ...goodPng, width: 4097 }).errorCode, "BRIDGE_BUDGET_EXCEEDED");
assert.equal(verifyHybridAsset({ ...goodGlb, triangle_count: 250001 }).errorCode, "BRIDGE_BUDGET_EXCEEDED");
assert.equal(verifyHybridAsset({ ...goodPng, provider: "untrusted" }).errorCode, "BRIDGE_BAD_PROVIDER");
assert.equal(verifyHybridAsset({ ...goodPng, sha256: "short" }).errorCode, "BRIDGE_BAD_SHA256");

// 3. HTTP routes + MCP 2026-07-28 tools/call E2E
const httpSp = await handleWorldRequest(
  new Request("https://aikit.local/v1/stage3d/springpolicy/compile", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ nodeCount: 16, frameCount: 120 })
  }),
  {}, {}, null
);
assert.equal(httpSp.status, 200);
const httpSpJson = await httpSp.json();
assert.equal(httpSpJson.checksum_u32, 2562280432);

const httpHbOk = await handleWorldRequest(
  new Request("https://aikit.local/v1/stage3d/hybridbridge/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(goodPng)
  }),
  {}, {}, null
);
assert.equal(httpHbOk.status, 200);

const httpHbSsrf = await handleWorldRequest(
  new Request("https://aikit.local/v1/stage3d/hybridbridge/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...goodPng, uri: "https://169.254.169.254/latest" })
  }),
  {}, {}, null
);
assert.equal(httpHbSsrf.status, 400);
const httpHbSsrfJson = await httpHbSsrf.json();
assert.equal(httpHbSsrfJson.errorCode, "BRIDGE_SSRF_BLOCKED");

// MCP 2026-07-28 smoke tests
const mcpSp = await handleWorldRequest(
  new Request("https://aikit.local/mcp/v2", {
    method: "POST",
    headers: { "content-type": "application/json", "MCP-Protocol-Version": "2026-07-28" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 61, method: "tools/call", params: { name: "stage3d.springpolicy.compile", arguments: { nodeCount: 16, frameCount: 120, summaryOnly: true } } })
  }),
  { ALIENDB_R2: null }, {}, null
);
assert.equal(mcpSp.status, 200);
const mcpSpJson = await mcpSp.json();
assert.equal(mcpSpJson.result.isError, false);
assert.equal(mcpSpJson.result.structuredContent.checksum_u32, 2562280432);

const mcpHb = await handleWorldRequest(
  new Request("https://aikit.local/mcp/v2", {
    method: "POST",
    headers: { "content-type": "application/json", "MCP-Protocol-Version": "2026-07-28" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 62, method: "tools/call", params: { name: "stage3d.hybridbridge.verify", arguments: goodPng } })
  }),
  { ALIENDB_R2: null }, {}, null
);
assert.equal(mcpHb.status, 200);
const mcpHbJson = await mcpHb.json();
assert.equal(mcpHbJson.result.isError, false);
assert.equal(mcpHbJson.result.structuredContent.ok, true);

// 4. Strict Performance Gates (#61):
// - springpolicy (16 kf, 16 nodes, 120 frames): p50 <= 0.5 ms, p95 <= 1.5 ms, p99 <= 3.0 ms
// - hybridbridge verify: p50 <= 0.15 ms, p95 <= 0.50 ms, p99 <= 1.00 ms
// - Worker HTTP route main_p95 <= 3.0 ms
const pick = (arr, q) => arr[Math.min(arr.length - 1, Math.floor(arr.length * q))];
const measureMainCpu = (fn, warmup, iters) => {
  for (let w = 0; w < warmup; w++) fn();
  const s = [];
  for (let i = 0; i < iters; i++) {
    const c0 = process.cpuUsage();
    const t0 = performance.now();
    fn();
    const wMs = performance.now() - t0;
    const dc = process.cpuUsage(c0);
    s.push(Math.min(wMs, (dc.user + dc.system) / 1000));
  }
  s.sort((a, b) => a - b);
  return { p50: pick(s, 0.5), p95: pick(s, 0.95), p99: pick(s, 0.99) };
};

const spPerf = measureMainCpu(() => compileSpringPolicy({ nodeCount: 16, frameCount: 120 }), 50, 200);
assert.ok(spPerf.p50 <= 0.5, `springpolicy p50 must be <= 0.5 ms, got ${spPerf.p50.toFixed(3)} ms`);
assert.ok(spPerf.p95 <= 1.5, `springpolicy p95 must be <= 1.5 ms, got ${spPerf.p95.toFixed(3)} ms`);
assert.ok(spPerf.p99 <= 3.0, `springpolicy p99 must be <= 3.0 ms, got ${spPerf.p99.toFixed(3)} ms`);

const hbPerf = measureMainCpu(() => verifyHybridAsset(goodPng), 100, 300);
assert.ok(hbPerf.p50 <= 0.15, `hybridbridge p50 must be <= 0.15 ms, got ${hbPerf.p50.toFixed(4)} ms`);
assert.ok(hbPerf.p95 <= 0.50, `hybridbridge p95 must be <= 0.50 ms, got ${hbPerf.p95.toFixed(4)} ms`);
assert.ok(hbPerf.p99 <= 1.00, `hybridbridge p99 must be <= 1.00 ms, got ${hbPerf.p99.toFixed(4)} ms`);

const bodySp = JSON.stringify({ nodeCount: 16, frameCount: 120 });
for (let w = 0; w < 20; w++) {
  await handleWorldRequest(new Request("https://aikit.local/v1/stage3d/springpolicy/compile", { method: "POST", headers: { "content-type": "application/json" }, body: bodySp }), {}, {}, null);
}
const wrSamples = [];
for (let i = 0; i < 60; i++) {
  const c0 = process.cpuUsage();
  const t0 = performance.now();
  const res = await handleWorldRequest(new Request("https://aikit.local/v1/stage3d/springpolicy/compile", { method: "POST", headers: { "content-type": "application/json" }, body: bodySp }), {}, {}, null);
  await res.text();
  const wMs = performance.now() - t0;
  const dc = process.cpuUsage(c0);
  wrSamples.push(Math.min(wMs, (dc.user + dc.system) / 1000));
}
wrSamples.sort((a, b) => a - b);
const wrP50 = pick(wrSamples, 0.5), wrP95 = pick(wrSamples, 0.95), wrP99 = pick(wrSamples, 0.99);
assert.ok(wrP95 <= 3.0, `Worker route main_p95 must be <= 3.0 ms, got ${wrP95.toFixed(3)} ms`);
assert.equal(fnv1a32("SP1|test"), 3769202799);

console.log(
  `SPRING_BRIDGE_TEST_PASS | gz=${gzBytes}B policy=${spA.policy_bytes}B chk=${spA.checksum_u32} sp_ms=${spPerf.p50.toFixed(3)}/${spPerf.p95.toFixed(3)}/${spPerf.p99.toFixed(3)} hb_ms=${hbPerf.p50.toFixed(4)}/${hbPerf.p95.toFixed(4)}/${hbPerf.p99.toFixed(4)} worker_ms=${wrP50.toFixed(3)}/${wrP95.toFixed(3)}/${wrP99.toFixed(3)}`
);
