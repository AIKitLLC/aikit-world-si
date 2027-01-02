#!/usr/bin/env node
/**
 * Single-Source 0-Import Edge WASM Swept-120 Hz Physics Verification, Adversarial Security Matrix,
 * 10,000-Call Soak & Apples-to-Apples Full 1,200-Tick Trajectory Benchmark (#75 / #8033).
 * Zero duplicated JS physics math — executes strictly against `wasm/aikit_edge_kernels.wasm`.
 */

import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { performance } from "node:perf_hooks";
import {
  EDGE_WASM_EXECUTION_ENGINE,
  getEdgeWasmTelemetry,
  interpSwept120GhostInWasm,
  simulateSwept120InWasm,
  SWEPT120_UNTESTED_CAVEAT,
  verifyEdgeReceiptInWasm
} from "../cloud/edge_wasm_runtime.mjs";
import { handleWorldRequest } from "../cloud/aliendb_r2_runtime.mjs";

// 1. Static hygiene: 0 Node Buffer., 0 static imports, 0 static node: specifiers, 0 JS physics fallback
const rtSrc = fs.readFileSync(path.join(process.cwd(), "cloud", "edge_wasm_runtime.mjs"), "utf8");
assert.ok(!/\bBuffer\./.test(rtSrc), "cloud/edge_wasm_runtime.mjs must have 0 Node Buffer. calls");
assert.ok(!/^\s*import\s/m.test(rtSrc), "cloud/edge_wasm_runtime.mjs must have 0 static imports");
assert.ok(!/["']node:/.test(rtSrc), "cloud/edge_wasm_runtime.mjs must not contain static node: specifiers");

const wasmBytes = fs.readFileSync(path.join(process.cwd(), "wasm", "aikit_edge_kernels.wasm"));
const wasmGz = zlib.gzipSync(wasmBytes, { level: 9 }).byteLength;
const wasmSha = crypto.createHash("sha256").update(wasmBytes).digest("hex");
assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(wasmBytes)).length, 0, "0 WASM host imports required");

// 2. Bit-exact Native -O2 <-> Edge WASM canonical 1,200-tick replay (with full 1,200-tick trajectory!)
const canonA = await simulateSwept120InWasm({ seed: 42, ticks: 1200, dt_us: 8333, substeps: 2, includeTrajectory: true });
const canonB = await simulateSwept120InWasm({ seed: 42, ticks: 1200, dt_us: 8333, substeps: 2, includeTrajectory: true });
assert.equal(canonA.executionEngine, EDGE_WASM_EXECUTION_ENGINE);
assert.equal(canonA.wasm_sha256, wasmSha);
assert.equal(canonA.untested_hardware_caveat, SWEPT120_UNTESTED_CAVEAT);
assert.equal(canonA.ticks_run, 1200);
assert.equal(canonA.trajectory.length, 1200);
assert.equal(canonA.final_state.x_mm, 397, "Must match Native -O2 final_x bit-exact");
assert.equal(canonA.final_state.y_mm, 1163, "Must match Native -O2 final_y bit-exact");
assert.equal(canonA.hits_count, 23, "Must match Native -O2 hits bit-exact");
assert.equal(canonA.damage_events, 19, "Must match Native -O2 damage_events bit-exact");
assert.equal(canonA.trajectory_receipt_u32, 1874210392, "Must match Native -O2 receipt_u32 bit-exact");
assert.equal(canonA.receipt_hash, canonB.receipt_hash);
assert.deepEqual(canonA.final_state, canonB.final_state);
assert.equal(await verifyEdgeReceiptInWasm(canonA.receipt_envelope), true);
assert.equal(await verifyEdgeReceiptInWasm(canonA.receipt_envelope + "0"), false, "Tampered EK1 receipt must fail");

// 3. Zero-tunneling high-speed test: v*dt = 500mm = 20*r (>= 4*r) against thin 10mm obstacle -> 100% hit!
const fastTunnel = await simulateSwept120InWasm({
  seed: 7,
  ticks: 1,
  dt_us: 8333,
  substeps: 1,
  body: { x_mm: 0, y_mm: 0, vx_mms: 60000, vy_mms: 0, mass_g: 500, radius_mm: 25, rest_pm: 800 },
  obstacles: [{ min_x: 200, min_y: -200, max_x: 210, max_y: 200 }]
});
assert.equal(fastTunnel.hits_count, 1, "High-speed v*dt >= 4*r ball must register 100% hit (0 tunneling)");
assert.ok(fastTunnel.final_state.vx_mms < 0, "Ball must rebound cleanly off thin obstacle");

// 4. Single sustained grazing contact produces <= 1 damage event within debounce cooldown
const graze = await simulateSwept120InWasm({
  seed: 7,
  ticks: 15,
  dt_us: 8333,
  substeps: 1,
  cooldown_ticks: 20,
  body: { x_mm: 60, y_mm: 0, vx_mms: 2400, vy_mms: 8000, mass_g: 500, radius_mm: 25, rest_pm: 300 },
  obstacles: [{ min_x: 100, min_y: -1000, max_x: 110, max_y: 1000 }],
  impulses: [{ tick: 2, ax: 180000, ay: 0 }, { tick: 4, ax: 180000, ay: 0 }]
});
assert.ok(graze.damage_events <= 1, `Sustained grazing contact must emit <= 1 damage event during cooldown, got ${graze.damage_events}`);

// 5. seed=0 xorshift32 normalization (never traps at 0) + slow-motion ghost interpolation (0.125x, 0.25x, 1.0x)
const s0 = await simulateSwept120InWasm({ seed: 0, ticks: 20, dt_us: 8333, substeps: 1, jitter_mms: 50 });
assert.equal(s0.seed_normalized, true);
assert.ok(s0.final_state.seed_state > 0, "seed=0 must normalize to non-zero xorshift32 state");

const g0 = canonA.trajectory[10];
const g1 = canonA.trajectory[11];
for (const alphaPm of [125, 250, 1000]) {
  const gi = await interpSwept120GhostInWasm(g0, g1, alphaPm);
  assert.equal(gi.wasm_sha256, wasmSha);
  assert.match(gi.receipt_hash, /^[0-9a-f]{16}$/);
}

// 6. Adversarial probes: NaN, +/-Inf, non-integers, i32/2^32 wraparound, degenerate physics, BiDi/injection
const badSpecs = [
  { ticks: Number.NaN },
  { ticks: Number.POSITIVE_INFINITY },
  { ticks: 12.5 },
  { ticks: 4294967297 },
  { ticks: 1201 },
  { dt_us: 0 },
  { dt_us: -8333 },
  { dt_us: 4294975629 },
  { substeps: 9 },
  { bodies: 17 },
  { seed: -1 },
  { seed: 4294967296 },
  { body: { mass_g: 0 } },
  { body: { mass_g: -50 } },
  { body: { radius_mm: 0 } },
  { body: { radius_mm: Number.NaN } },
  { body: { rest_pm: -1 } },
  { body: { rest_pm: 1001 } },
  { obstacles: [{ min_x: 100, min_y: 0, max_x: 100, max_y: 50 }] },
  { obstacles: [{ min_x: 0, min_y: 50, max_x: 100, max_y: 10 }] },
  { obstacles: Array.from({ length: 65 }, (_, i) => ({ min_x: i * 10, min_y: 0, max_x: i * 10 + 5, max_y: 5 })) },
  { label: 'bad"quote' },
  { label: "bad\\slash" },
  { label: "bad\nline" },
  { label: "bad|pipe" },
  { label: "bad:colon" },
  { label: "bidi\u202Eattack" },
  { label: "bidi\u2066isolate" },
  { label: "sep\u2028line" }
];
for (const bad of badSpecs) {
  await assert.rejects(() => simulateSwept120InWasm(bad), /.+/, `Must reject adversarial spec: ${JSON.stringify(bad).slice(0, 80)}`);
}
await assert.rejects(() => interpSwept120GhostInWasm(g0, g1, -1), /SWEPT_INVALID_ALPHA|alpha/);
await assert.rejects(() => interpSwept120GhostInWasm(g0, g1, 1001), /SWEPT_INVALID_ALPHA|alpha/);
await assert.rejects(() => interpSwept120GhostInWasm(g0, g1, Number.NaN), /SWEPT_INVALID_ALPHA|alpha/);

// 7. Live HTTP REST (including HTTP 413 oversized payload & strict JSON.parse responses) + MCP 2026-07-28
const restOk = await handleWorldRequest(
  new Request("https://aikit.local/v1/stage3d/swept120/simulate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ seed: 42, ticks: 1200, dt_us: 8333, substeps: 2, label: "arena-run6" })
  }),
  { ALIENDB_R2: null }, {}, null
);
assert.equal(restOk.status, 200);
const restOkText = await restOk.text();
const restOkJson = JSON.parse(restOkText);
assert.equal(restOkJson.executionEngine, EDGE_WASM_EXECUTION_ENGINE);
assert.equal(restOkJson.wasm_sha256, wasmSha);
assert.equal(restOkJson.trajectory_receipt_u32, 1874210392);

// Oversized HTTP body (> 16,384 B) -> exact HTTP 413!
const oversized = await handleWorldRequest(
  new Request("https://aikit.local/v1/stage3d/swept120/simulate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ seed: 42, ticks: 10, pad: "x".repeat(20000) })
  }),
  { ALIENDB_R2: null }, {}, null
);
assert.equal(oversized.status, 413, `Oversized swept120 HTTP payload must return 413, got ${oversized.status}`);
const oversizedText = await oversized.text();
assert.doesNotThrow(() => JSON.parse(oversizedText), "HTTP 413 error response must be strictly JSON.parse-valid");

// BiDi/injection payload over HTTP -> 400 with strictly JSON.parse-valid error body
const bidiRes = await handleWorldRequest(
  new Request("https://aikit.local/v1/stage3d/swept120/simulate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ seed: 42, ticks: 10, label: 'evil"\u202E|\r\n' })
  }),
  { ALIENDB_R2: null }, {}, null
);
assert.equal(bidiRes.status, 400);
const bidiText = await bidiRes.text();
assert.doesNotThrow(() => JSON.parse(bidiText));

// Live MCP 2026-07-28 tools/call + tools/list < 28,000 B (R6-04)
const mcpListRes = await handleWorldRequest(
  new Request("https://aikit.local/mcp/v2", {
    method: "POST",
    headers: { "content-type": "application/json", "mcp-protocol-version": "2026-07-28" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 750, method: "tools/list" })
  }),
  { ALIENDB_R2: null }, {}, null
);
const mcpListText = await mcpListRes.text();
const mcpListBytes = Buffer.byteLength(mcpListText, "utf8");
assert.ok(mcpListBytes < 28000, `R6-04 tools/list must be < 28,000 B, got ${mcpListBytes} B`);

const mcpCall = await handleWorldRequest(
  new Request("https://aikit.local/mcp/v2", {
    method: "POST",
    headers: { "content-type": "application/json", "mcp-protocol-version": "2026-07-28" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 751,
      method: "tools/call",
      params: { name: "stage3d.swept120.simulate", arguments: { seed: 42, ticks: 1200, dt_us: 8333, substeps: 2, summaryOnly: true } }
    })
  }),
  { ALIENDB_R2: null }, {}, null
);
assert.equal(mcpCall.status, 200);
const mcpJson = await mcpCall.json();
assert.equal(mcpJson.result.isError, false);
assert.equal(mcpJson.result.structuredContent.executionEngine, EDGE_WASM_EXECUTION_ENGINE);
assert.equal(mcpJson.result.structuredContent.wasm_sha256, wasmSha);
assert.equal(mcpJson.result.structuredContent.trajectory_receipt_u32, 1874210392);

// 8. 10,000-call linear memory soak (0 page growth!)
const tel0 = await getEdgeWasmTelemetry();
for (let i = 0; i < 10000; i++) {
  if (i % 500 === 0) {
    await simulateSwept120InWasm({ seed: 42, ticks: 1200, dt_us: 8333, substeps: 2, includeTrajectory: true });
  } else {
    await simulateSwept120InWasm({ seed: 42, ticks: 10, dt_us: 8333, substeps: 1 });
  }
}
const tel1 = await getEdgeWasmTelemetry();
assert.equal(tel1.pageGrowth, 0, `Linear memory page growth over 10,000 calls must be 0, got ${tel1.pageGrowth}`);

// 9. Apples-to-Apples Full 1,200-Tick Trajectory Benchmark (Edge WASM)
const pick = (arr, q) => arr[Math.min(arr.length - 1, Math.floor(arr.length * q))];
// Warmup 5 full 1,200-tick runs
for (let w = 0; w < 5; w++) {
  await simulateSwept120InWasm({ seed: 42, ticks: 1200, dt_us: 8333, substeps: 2, includeTrajectory: true });
}
const batchSamples = [];
for (let i = 0; i < 40; i++) {
  const t0 = performance.now();
  const out = await simulateSwept120InWasm({ seed: 42, ticks: 1200, dt_us: 8333, substeps: 2, includeTrajectory: true });
  const ms = performance.now() - t0;
  assert.equal(out.trajectory.length, 1200);
  batchSamples.push(ms);
}
batchSamples.sort((a, b) => a - b);
const bAvg = batchSamples.reduce((a, b) => a + b, 0) / batchSamples.length;
const bP50 = pick(batchSamples, 0.5), bP95 = pick(batchSamples, 0.95), bP99 = pick(batchSamples, 0.99), bWorst = batchSamples[batchSamples.length - 1];
const bOver16 = batchSamples.filter((x) => x > 16.67).length;
const bOver33 = batchSamples.filter((x) => x > 33.33).length;

// Per-tick timing (120 single-tick calls)
const tickSamples = [];
for (let i = 0; i < 200; i++) {
  const t0 = performance.now();
  await simulateSwept120InWasm({ seed: 42, ticks: 1, dt_us: 8333, substeps: 2, includeTrajectory: true });
  tickSamples.push(performance.now() - t0);
}
tickSamples.sort((a, b) => a - b);
const tAvg = tickSamples.reduce((a, b) => a + b, 0) / tickSamples.length;
const tP50 = pick(tickSamples, 0.5), tP95 = pick(tickSamples, 0.95), tP99 = pick(tickSamples, 0.99), tWorst = tickSamples[tickSamples.length - 1];
const tOver8 = tickSamples.filter((x) => x > 8.33).length;
const tOver16 = tickSamples.filter((x) => x > 16.67).length;

console.log(
  `SWEPT120_EDGE_TEST_PASS | wasm=${wasmBytes.length}B(gz9=${wasmGz}B,delta=${wasmBytes.length - 71998}B) toolsList=${mcpListBytes}B soak10k=${tel0.initialPages}->${tel1.currentPages}(delta=${tel1.pageGrowth}) | batch1200_ms=avg:${bAvg.toFixed(3)}/p50:${bP50.toFixed(3)}/p95:${bP95.toFixed(3)}/p99:${bP99.toFixed(3)}/worst:${bWorst.toFixed(3)}(>16.67=${bOver16},>33.33=${bOver33}) | tick1_ms=avg:${tAvg.toFixed(4)}/p50:${tP50.toFixed(4)}/p95:${tP95.toFixed(4)}/p99:${tP99.toFixed(4)}/worst:${tWorst.toFixed(4)}(>8.33=${tOver8},>16.67=${tOver16})`
);
