#!/usr/bin/env node
/**
 * Deterministic Hard Vitals & Performance Benchmark for AIKit-WORLD SI.
 * Measures sequentially:
 * 1. WASM binary raw bytes (< 262,144 B), gzip9 bytes (< 98,304 B), 0 imports, ABI v3, cold instance ms.
 * 2. Native binary `./build/aikit-world-si-test` wall ms, peak RSS MiB, and swaps (`/usr/bin/time -l` on macOS).
 * 3. MCP 2026-07-28 p50/p95 latency (ms) & response wire bytes across core discovery, mutation, QC, export & search ops.
 * Exits 1 if any hard regression gate is violated.
 */

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import zlib from "node:zlib";
import { handleWorldRequest } from "../cloud/aliendb_r2_runtime.mjs";

const ROOT = process.cwd();
const ORIGIN = "https://api.world.ai-kit.net";
const JSON_MODE = process.argv.includes("--json");

const BUDGETS = Object.freeze({
  wasmRawMaxBytes: 262144,
  wasmGzip9MaxBytes: 98304,
  wasmColdInstP95Ms: 50,
  nativeRssMaxMiB: 128,
  nativeWallMaxMs: 5000,
  mcpP95Ms: {
    "server/discover": 50,
    "tools/list": 50,
    "studio.episode.create": 100,
    "studio.panel.upsert": 100,
    "studio.qc.evaluate": 50,
    "studio.episode.export:webtoon_html": 100,
    "studio.episode.export:layered_svg_json": 100,
    "comic.search": 50
  },
  mcpWireBytesMax: {
    "server/discover": 32768,
    "tools/list": 65536,
    "studio.episode.create": 32768,
    "studio.panel.upsert": 4096,
    "studio.qc.evaluate": 4096,
    "studio.episode.export:webtoon_html": 65536,
    "studio.episode.export:layered_svg_json": 98304,
    "comic.search": 16384
  }
});

class MemoryR2Bucket {
  constructor() {
    this.store = new Map();
  }
  async delete(key) {
    return this.store.delete(key);
  }
  async head(key) {
    const rec = this.store.get(key);
    return rec ? { key, size: rec.bytes.byteLength, etag: rec.etag, httpMetadata: rec.httpMetadata, customMetadata: rec.customMetadata } : null;
  }
  async put(key, value, options = {}) {
    const bytes = value instanceof Uint8Array ? value.slice() : typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value);
    const etag = `"${crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 16)}"`;
    this.store.set(key, { bytes, etag, httpMetadata: options.httpMetadata || {}, customMetadata: options.customMetadata || {} });
    return { key, size: bytes.byteLength, etag };
  }
  async get(key) {
    const rec = this.store.get(key);
    if (!rec) return null;
    const copy = rec.bytes.slice();
    return {
      key,
      etag: rec.etag,
      size: copy.byteLength,
      body: copy,
      httpMetadata: rec.httpMetadata,
      customMetadata: rec.customMetadata,
      async arrayBuffer() {
        return copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength);
      },
      async text() {
        return new TextDecoder().decode(copy);
      }
    };
  }
}

function pct(samples, p) {
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return +sorted[idx].toFixed(3);
}

const failures = [];
const gate = (cond, msg) => {
  if (!cond) failures.push(msg);
};

// 1. WASM Vitals
const wasmPath = path.join(ROOT, "site", "aikit-world-si.wasm");
const wasmBytes = fs.readFileSync(wasmPath);
const wasmGzBytes = zlib.gzipSync(wasmBytes, { level: 9 }).length;
const wasmMod = new WebAssembly.Module(wasmBytes);
const wasmImports = WebAssembly.Module.imports(wasmMod).length;

const instSamples = [];
let abiVersion = -1;
for (let i = 0; i < 25; i++) {
  const t0 = performance.now();
  const inst = new WebAssembly.Instance(wasmMod, {});
  inst.exports.alien_lib_init();
  abiVersion = Number(inst.exports.world_wasm_abi_version());
  instSamples.push(performance.now() - t0);
}
const wasmFirstMs = +instSamples[0].toFixed(3);
const wasmP50Ms = pct(instSamples, 50);
const wasmP95Ms = pct(instSamples, 95);

gate(wasmBytes.length < BUDGETS.wasmRawMaxBytes, `WASM raw bytes ${wasmBytes.length} >= ${BUDGETS.wasmRawMaxBytes}`);
gate(wasmGzBytes < BUDGETS.wasmGzip9MaxBytes, `WASM gzip9 bytes ${wasmGzBytes} >= ${BUDGETS.wasmGzip9MaxBytes}`);
gate(wasmImports === 0, `WASM imports ${wasmImports} !== 0`);
gate(abiVersion === 3, `WASM ABI ${abiVersion} !== 3`);
gate(wasmP95Ms < BUDGETS.wasmColdInstP95Ms, `WASM cold inst p95 ${wasmP95Ms}ms >= ${BUDGETS.wasmColdInstP95Ms}ms`);

// 2. Native binary Vitals (optional if built)
const nativeBin = path.join(ROOT, "build", "aikit-world-si-test");
let nativeVitals = { present: false };
if (fs.existsSync(nativeBin)) {
  const t0 = performance.now();
  const isDarwin = process.platform === "darwin";
  const out = isDarwin
    ? execFileSync("/bin/sh", ["-c", `/usr/bin/time -l "${nativeBin}" 2>&1`], { encoding: "utf8" })
    : execFileSync(nativeBin, [], { encoding: "utf8" });
  const wallMs = +(performance.now() - t0).toFixed(2);
  let peakRssMiB = null;
  let swaps = null;
  if (isDarwin) {
    const rssMatch = out.match(/(\d+)\s+maximum resident set size/);
    if (rssMatch) peakRssMiB = +(Number(rssMatch[1]) / (1024 * 1024)).toFixed(2);
    const swapMatch = out.match(/(\d+)\s+swaps/);
    if (swapMatch) swaps = Number(swapMatch[1]);
  }
  const passLine = out.split("\n").find((l) => /passed/i.test(l)) || "";
  nativeVitals = { present: true, wallMs, peakRssMiB, swaps, summary: passLine.trim() };
  gate(wallMs < BUDGETS.nativeWallMaxMs, `Native wall ${wallMs}ms >= ${BUDGETS.nativeWallMaxMs}ms`);
  if (peakRssMiB !== null) gate(peakRssMiB < BUDGETS.nativeRssMaxMiB, `Native RSS ${peakRssMiB} MiB >= ${BUDGETS.nativeRssMaxMiB} MiB`);
  if (swaps !== null) gate(swaps === 0, `Native swaps ${swaps} !== 0`);
}

// 3. MCP Endpoint Sequential Benchmarks
const r2 = new MemoryR2Bucket();
const env = { ALIENDB_R2: r2 };
const ctx = { waitUntil() {} };

const callMcp = async (payload) => {
  const t0 = performance.now();
  const res = await handleWorldRequest(
    new Request(`${ORIGIN}/mcp/v2`, {
      method: "POST",
      headers: { "content-type": "application/json", "MCP-Protocol-Version": "2026-07-28" },
      body: JSON.stringify(payload)
    }),
    env,
    ctx,
    wasmMod
  );
  const text = await res.text();
  const ms = performance.now() - t0;
  const wireBytes = Buffer.byteLength(text, "utf8");
  const parsed = JSON.parse(text);
  if (parsed.error) throw new Error(`MCP error in bench: ${JSON.stringify(parsed.error)}`);
  if (parsed.result?.isError) throw new Error(`MCP tool isError in bench: ${parsed.result.content?.[0]?.text}`);
  return { ms, wireBytes };
};

// Seed baseline cyber-lotus starter episode
await callMcp({ jsonrpc: "2.0", id: 0, method: "tools/call", params: { name: "studio.projects.list", arguments: {} } });

const WARMUP = 5;
const ITERS = 40;
const benchCases = [
  { key: "server/discover", fn: () => callMcp({ jsonrpc: "2.0", id: 1, method: "server/discover" }) },
  { key: "tools/list", fn: () => callMcp({ jsonrpc: "2.0", id: 2, method: "tools/list" }) },
  {
    key: "studio.episode.create",
    fn: (i) =>
      callMcp({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "studio.episode.create",
          arguments: { episodeId: `bench-ep-${i}`, seriesSlug: "bench", title: `Bench Ep ${i}`, locale: "vi-VN", panelCount: 4 }
        }
      })
  },
  {
    key: "studio.panel.upsert",
    fn: (i) =>
      callMcp({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "studio.panel.upsert",
          arguments: { episodeId: "cyber-lotus-ep01", panelIndex: (i % 6) + 1, title: `Bench Panel ${i}`, consistencyBps: 9500 }
        }
      })
  },
  {
    key: "studio.qc.evaluate",
    fn: () =>
      callMcp({
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "studio.qc.evaluate", arguments: { episodeId: "cyber-lotus-ep01" } }
      })
  },
  {
    key: "studio.episode.export:webtoon_html",
    fn: () =>
      callMcp({
        jsonrpc: "2.0",
        id: 6,
        method: "tools/call",
        params: { name: "studio.episode.export", arguments: { episodeId: "cyber-lotus-ep01", format: "webtoon_html", locale: "vi-VN" } }
      })
  },
  {
    key: "studio.episode.export:layered_svg_json",
    fn: () =>
      callMcp({
        jsonrpc: "2.0",
        id: 7,
        method: "tools/call",
        params: { name: "studio.episode.export", arguments: { episodeId: "cyber-lotus-ep01", format: "layered_svg_json", locale: "vi-VN" } }
      })
  },
  {
    key: "comic.search",
    fn: () =>
      callMcp({
        jsonrpc: "2.0",
        id: 8,
        method: "tools/call",
        params: { name: "comic.search", arguments: { query: "Passkey", episodeId: "cyber-lotus-ep01" } }
      })
  }
];

const mcpMetrics = {};
for (const bc of benchCases) {
  for (let w = 0; w < WARMUP; w++) await bc.fn(900 + w); // warm-up
  const latencies = [];
  let maxWire = 0;
  let lastWire = 0;
  for (let i = 0; i < ITERS; i++) {
    const r = await bc.fn(i);
    latencies.push(r.ms);
    lastWire = r.wireBytes;
    if (r.wireBytes > maxWire) maxWire = r.wireBytes;
  }
  const minMs = pct(latencies, 0);
  const p50Ms = pct(latencies, 50);
  const p95Ms = pct(latencies, 95);
  const p99Ms = pct(latencies, 99);
  const maxMs = pct(latencies, 100);
  mcpMetrics[bc.key] = { minMs, p50Ms, p95Ms, p99Ms, maxMs, wireBytes: lastWire, maxWireBytes: maxWire };
  gate(p95Ms < BUDGETS.mcpP95Ms[bc.key], `${bc.key} p95 ${p95Ms}ms >= ${BUDGETS.mcpP95Ms[bc.key]}ms`);
  gate(maxWire < BUDGETS.mcpWireBytesMax[bc.key], `${bc.key} wireBytes ${maxWire} >= ${BUDGETS.mcpWireBytesMax[bc.key]}`);
}

const report = {
  wasm: {
    rawBytes: wasmBytes.length,
    rawBudgetBytes: BUDGETS.wasmRawMaxBytes,
    rawHeadroomBytes: BUDGETS.wasmRawMaxBytes - wasmBytes.length,
    gzip9Bytes: wasmGzBytes,
    gzip9BudgetBytes: BUDGETS.wasmGzip9MaxBytes,
    gzip9HeadroomBytes: BUDGETS.wasmGzip9MaxBytes - wasmGzBytes,
    imports: wasmImports,
    abiVersion,
    coldFirstMs: wasmFirstMs,
    coldP50Ms: wasmP50Ms,
    coldP95Ms: wasmP95Ms
  },
  native: nativeVitals,
  mcp: mcpMetrics,
  failures
};

if (JSON_MODE) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(
    `[PERF VITALS] WASM raw=${wasmBytes.length}B (<${BUDGETS.wasmRawMaxBytes}, +${report.wasm.rawHeadroomBytes}B) | gzip9=${wasmGzBytes}B (<${BUDGETS.wasmGzip9MaxBytes}, +${report.wasm.gzip9HeadroomBytes}B) | imports=${wasmImports} | ABI=v${abiVersion} | inst first=${wasmFirstMs}ms p50=${wasmP50Ms}ms p95=${wasmP95Ms}ms`
  );
  if (nativeVitals.present) {
    console.log(
      `[NATIVE] wall=${nativeVitals.wallMs}ms | peakRSS=${nativeVitals.peakRssMiB}MiB | swaps=${nativeVitals.swaps} | ${nativeVitals.summary}`
    );
  } else {
    console.log("[NATIVE] skipped (./build/aikit-world-si-test not found)");
  }
  console.log(`[MCP LATENCY & WIRE BYTES] (warmup=${WARMUP}, iters=${ITERS})`);
  for (const [k, m] of Object.entries(mcpMetrics)) {
    console.log(
      `  ${k.padEnd(40)} min=${String(m.minMs).padStart(6)} p50=${String(m.p50Ms).padStart(6)} p95=${String(m.p95Ms).padStart(6)} p99=${String(m.p99Ms).padStart(6)} max=${String(m.maxMs).padStart(6)}ms  wire=${String(m.wireBytes).padStart(6)}B (budget <${BUDGETS.mcpWireBytesMax[k]}B)`
    );
  }
  if (failures.length) {
    console.error("[PERF VITALS] FAIL:");
    for (const f of failures) console.error("  - " + f);
  } else {
    console.log("[PERF VITALS] PASS | all hard budgets met");
  }
}

if (failures.length > 0) process.exit(1);
