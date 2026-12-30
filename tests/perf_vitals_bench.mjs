#!/usr/bin/env node
/**
 * Strict Performance Speed & Memory Footprint Harness for AIKit-WORLD SI.
 *
 * Measures strictly sequentially (warmup + multi-sample p50/p95/p99):
 * 1. Native `.aln` binaries (build/aikit-world-si-test, build/ops-leaf-test):
 *    binary raw/gzip9/brotli11 bytes, optional compile time/RSS (--measure-compile),
 *    wall ms, user/sys CPU, peak RSS, peak memory footprint, retired instructions, swaps.
 * 2. All 7 zero-import WASM runtimes:
 *    raw/gzip9/brotli11 bytes, imports === 0, ABI version, fresh-subprocess cold compile ms/RSS,
 *    warm compile & instantiate p50/p95/p99, initial & peak linear memory (bytes & 64 KiB pages),
 *    1,000-iteration repeated-call churn leak check (memoryGrowthBytes === 0),
 *    per-kernel latency (p50/p95/p99) and ops/sec.
 * 3. Cloud / JS hot plane (7 modules including site/studio_i18n.js):
 *    fresh-subprocess cold import ms + V8 heapUsed/rss delta,
 *    throughput p50/p95/p99 + ops/sec, MCP 2026-07-28 sequential latency & wire bytes,
 *    1,000-iteration V8 heap churn check (with GC when --expose-gc is enabled).
 * 4. Hot Web Boot Audit (index.html, admin.html, architecture.html, mcp.html):
 *    exact raw/gzip9/brotli11 bytes loaded eagerly (HTML + CSS + <script> + eager WASM fetches)
 *    vs lazy runtime payloads under site/runtimes/**.
 *
 * Flags:
 *   --strict                 Fail-closed mode reading benchmarks/perf_budgets.json (exit 1 on any breach)
 *   --budgets <path>         Custom budget JSON path (default: benchmarks/perf_budgets.json)
 *   --json                   Output structured JSON report only
 *   --write-baseline <path>  Save structured JSON report to <path>
 *   --measure-compile        Recompile native .aln test binaries & record compile time/RSS
 *   --skip-native            Explicitly skip native binary benchmarks (printed visibly)
 */

import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import vm from "node:vm";
import { handleWorldRequest } from "../cloud/aliendb_r2_runtime.mjs";
import {
  createDefaultAdminConfig,
  normalizeAdminConfig
} from "../cloud/studio_admin_config.mjs";
import {
  applySafeAutoRefinement,
  evaluateMultiLevelScorecard
} from "../cloud/studio_multilevel_scorer.mjs";
import { buildServerCard } from "../cloud/studio_mcp_server.mjs";
import {
  compileStepSkillsPrompt,
  createDefaultSkills,
  normalizeSkillsList
} from "../cloud/studio_skills.mjs";
import {
  buildEnhancePlan,
  compileBobPipeScript,
  createDefaultStage3d,
  normalizeStage3d,
  projectStageKeypoints2d
} from "../cloud/studio_stage3d.mjs";
import { createStarterCyberLotusEpisode } from "../cloud/studio_schema.mjs";
import {
  createStudioEpisode,
  getStudioEpisode,
  putStudioEpisodeLww,
  summarizeEpisode
} from "../cloud/studio_store.mjs";
import {
  bytesToMiB,
  computeStats,
  measureCompression,
  measureFileSizes,
  measureSubprocessStats,
  resolveAlienToolchain,
  roundNum,
  runWithTimeRss
} from "../tools/bench_mem_rss.mjs";

const ROOT = process.cwd();
const ORIGIN = "https://api.world.ai-kit.net";
const WASM_PAGE_BYTES = 65536;
const CHURN_ITERS = 1000;
const TE = new TextEncoder();
const compressionCache = new Map();

function getCachedFileSizes(absPath) {
  const full = path.resolve(absPath);
  let hit = compressionCache.get(full);
  if (!hit) {
    hit = measureCompression(fs.readFileSync(full));
    compressionCache.set(full, hit);
  }
  return hit;
}

function logPhase(label, startMs) {
  if (!OPTS.json && OPTS.verbose) {
    console.log(`[phase] ${label}: ${(performance.now() - startMs).toFixed(0)}ms`);
  }
}

function parseArgs(argv) {
  const opts = {
    strict: false,
    json: false,
    verbose: false,
    measureCompile: false,
    skipNative: false,
    budgetsPath: path.join(ROOT, "benchmarks", "perf_budgets.json"),
    writeBaselinePath: null
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--strict") opts.strict = true;
    else if (a === "--json") opts.json = true;
    else if (a === "--verbose") opts.verbose = true;
    else if (a === "--measure-compile") opts.measureCompile = true;
    else if (a === "--skip-native") opts.skipNative = true;
    else if (a === "--budgets" && argv[i + 1]) opts.budgetsPath = path.resolve(argv[++i]);
    else if (a === "--write-baseline" && argv[i + 1]) opts.writeBaselinePath = path.resolve(argv[++i]);
  }
  return opts;
}

const OPTS = parseArgs(process.argv.slice(2));

class MemoryR2Bucket {
  constructor() {
    this.store = new Map();
  }
  async delete(key) {
    return this.store.delete(key);
  }
  async head(key) {
    const rec = this.store.get(key);
    return rec
      ? { key, size: rec.bytes.byteLength, etag: rec.etag, httpMetadata: rec.httpMetadata, customMetadata: rec.customMetadata }
      : null;
  }
  async put(key, value, options = {}) {
    const bytes = value instanceof Uint8Array
      ? value.slice()
      : typeof value === "string"
        ? TE.encode(value)
        : new Uint8Array(value);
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

function getGitSha() {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}

function benchSync(fn, warmup = 5, iters = 50) {
  for (let w = 0; w < warmup; w++) fn(w);
  const samples = new Array(iters);
  const tAll0 = performance.now();
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now();
    fn(i);
    samples[i] = performance.now() - t0;
  }
  const totalMs = Math.max(0.0001, performance.now() - tAll0);
  const st = computeStats(samples, 4);
  return {
    ...st,
    totalMs: roundNum(totalMs, 3),
    opsPerSec: roundNum((iters * 1000) / totalMs, 1)
  };
}

async function benchAsync(fn, warmup = 5, iters = 40) {
  for (let w = 0; w < warmup; w++) await fn(w);
  const samples = new Array(iters);
  const tAll0 = performance.now();
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now();
    await fn(i);
    samples[i] = performance.now() - t0;
  }
  const totalMs = Math.max(0.0001, performance.now() - tAll0);
  const st = computeStats(samples, 4);
  return {
    ...st,
    totalMs: roundNum(totalMs, 3),
    opsPerSec: roundNum((iters * 1000) / totalMs, 1)
  };
}

function withWasmBytes(e, data, fn) {
  const bytes = data instanceof Uint8Array ? data : TE.encode(String(data));
  const cap = Math.max(16, bytes.byteLength);
  const ptr = Number(e.alien_wasm_alloc(cap)) >>> 0;
  if (!ptr) throw new Error(`alien_wasm_alloc(${cap}) returned 0`);
  try {
    new Uint8Array(e.memory.buffer, ptr, bytes.byteLength).set(bytes);
    return fn(ptr, bytes.byteLength);
  } finally {
    e.alien_wasm_free(ptr, cap);
  }
}

function withWasmOut(e, cap, fn) {
  const ptr = Number(e.alien_wasm_alloc(cap)) >>> 0;
  if (!ptr) throw new Error(`alien_wasm_alloc(${cap}) returned 0`);
  try {
    return fn(ptr, cap);
  } finally {
    e.alien_wasm_free(ptr, cap);
  }
}

function measureColdWasmSubprocess(wasmAbsPath) {
  const code = `
    import fs from "node:fs";
    import { performance } from "node:perf_hooks";
    const bytes = fs.readFileSync(${JSON.stringify(wasmAbsPath)});
    const t0 = performance.now();
    const mod = await WebAssembly.compile(bytes);
    const compileMs = performance.now() - t0;
    const t1 = performance.now();
    const inst = await WebAssembly.instantiate(mod, {});
    const instMs = performance.now() - t1;
    const initRc = inst.exports.alien_lib_init ? Number(inst.exports.alien_lib_init()) : 0;
    const memBytes = inst.exports.memory ? inst.exports.memory.buffer.byteLength : 0;
    console.log(JSON.stringify({ compileMs, instMs, initRc, memBytes, imports: WebAssembly.Module.imports(mod).length }));
  `;
  const r = runWithTimeRss(process.execPath, ["--input-type=module", "-e", code], { cwd: ROOT });
  if (r.status !== 0) {
    throw new Error(`Cold WASM subprocess failed for ${wasmAbsPath}: ${r.stdout}\n${r.stderr}`);
  }
  const parsed = JSON.parse(r.stdout.trim());
  return {
    coldCompileMs: roundNum(parsed.compileMs, 3),
    coldInstantiateMs: roundNum(parsed.instMs, 3),
    coldInitRc: parsed.initRc,
    initialMemoryBytes: parsed.memBytes,
    processMaxRssBytes: r.timeMetrics.maxRssBytes,
    processMaxRssMiB: r.timeMetrics.maxRssMiB,
    swaps: r.timeMetrics.swaps
  };
}

function measureColdJsImportSubprocess(relPath, isVmScript = false) {
  const absPath = path.resolve(ROOT, relPath);
  const code = isVmScript
    ? `
      import fs from "node:fs";
      import vm from "node:vm";
      import { performance } from "node:perf_hooks";
      const src = fs.readFileSync(${JSON.stringify(absPath)}, "utf8");
      const noop = () => {};
      const mkEl = () => ({
        nodeType: 1, tagName: "DIV", id: "", textContent: "", innerHTML: "", value: "",
        style: {}, classList: { toggle: noop, add: noop, remove: noop },
        firstChild: null, nextSibling: null, parentElement: null,
        hasAttribute: () => false, getAttribute: () => null, setAttribute: noop, addEventListener: noop
      });
      const fakeDoc = {
        readyState: "complete", documentElement: { lang: "en" }, body: mkEl(),
        getElementById: () => null, addEventListener: noop, querySelectorAll: () => []
      };
      const fakeWin = {
        document: fakeDoc, localStorage: { getItem: () => null, setItem: noop },
        CustomEvent: class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
        dispatchEvent: noop,
        setTimeout, clearTimeout, addEventListener: noop
      };
      fakeWin.window = fakeWin;
      if (typeof global.gc === "function") { global.gc(); global.gc(); }
      const before = process.memoryUsage();
      const t0 = performance.now();
      vm.runInNewContext(src, fakeWin, { filename: ${JSON.stringify(relPath)} });
      const importMs = performance.now() - t0;
      const peak = process.memoryUsage();
      if (typeof global.gc === "function") { global.gc(); global.gc(); }
      const after = process.memoryUsage();
      console.log(JSON.stringify({
        importMs,
        heapUsedDeltaBytes: after.heapUsed - before.heapUsed,
        heapUsedPeakDeltaBytes: peak.heapUsed - before.heapUsed,
        rssDeltaBytes: after.rss - before.rss,
        heapUsedBytes: after.heapUsed,
        rssBytes: after.rss,
        exports: Object.keys(fakeWin.StudioI18n || {})
      }));
    `
    : `
      import { performance } from "node:perf_hooks";
      import { pathToFileURL } from "node:url";
      const url = pathToFileURL(${JSON.stringify(absPath)}).href;
      if (typeof global.gc === "function") { global.gc(); global.gc(); }
      const before = process.memoryUsage();
      const t0 = performance.now();
      const mod = await import(url);
      const importMs = performance.now() - t0;
      const peak = process.memoryUsage();
      if (typeof global.gc === "function") { global.gc(); global.gc(); }
      const after = process.memoryUsage();
      console.log(JSON.stringify({
        importMs,
        heapUsedDeltaBytes: after.heapUsed - before.heapUsed,
        heapUsedPeakDeltaBytes: peak.heapUsed - before.heapUsed,
        rssDeltaBytes: after.rss - before.rss,
        heapUsedBytes: after.heapUsed,
        rssBytes: after.rss,
        exports: Object.keys(mod)
      }));
    `;
  const r = runWithTimeRss(process.execPath, ["--expose-gc", "--input-type=module", "-e", code], { cwd: ROOT });
  if (r.status !== 0) {
    throw new Error(`Cold import subprocess failed for ${relPath}: ${r.stdout}\n${r.stderr}`);
  }
  const parsed = JSON.parse(r.stdout.trim());
  return {
    coldImportMs: roundNum(parsed.importMs, 3),
    heapUsedDeltaBytes: parsed.heapUsedDeltaBytes,
    heapUsedDeltaKiB: roundNum(parsed.heapUsedDeltaBytes / 1024, 1),
    heapUsedPeakDeltaBytes: parsed.heapUsedPeakDeltaBytes,
    rssDeltaBytes: parsed.rssDeltaBytes,
    rssDeltaKiB: roundNum(parsed.rssDeltaBytes / 1024, 1),
    exportCount: parsed.exports.length,
    processMaxRssBytes: r.timeMetrics.maxRssBytes,
    processMaxRssMiB: r.timeMetrics.maxRssMiB
  };
}

function measureNativeBinaries() {
  if (OPTS.skipNative) {
    return { skipped: true, reason: "--skip-native flag passed", binaries: {} };
  }
  const toolchain = resolveAlienToolchain(ROOT);
  const targets = [
    {
      id: "world_test",
      src: "tests/world_test.aln",
      bin: "build/aikit-world-si-test",
      libDirs: ["src", "wasm"]
    },
    {
      id: "ops_leaf_test",
      src: "tests/ops_leaf_test.aln",
      bin: "build/ops-leaf-test",
      libDirs: ["wasm"]
    }
  ];
  const binaries = {};
  for (const t of targets) {
    const absBin = path.join(ROOT, t.bin);
    let compile = { measured: false };
    if (OPTS.measureCompile && toolchain.alienBin && toolchain.stdlibDir) {
      fs.mkdirSync(path.dirname(absBin), { recursive: true });
      const args = ["-O1"];
      for (const d of t.libDirs) args.push("--lib-dir", d);
      args.push("--lib-dir", toolchain.stdlibDir, "--file", t.src, "--bin", t.bin);
      const cr = runWithTimeRss(toolchain.alienBin, args, { cwd: ROOT });
      if (cr.status !== 0) {
        throw new Error(`Failed compiling ${t.src}: ${cr.stdout}\n${cr.stderr}`);
      }
      compile = {
        measured: true,
        wallMs: cr.wallMs,
        userMs: cr.timeMetrics.userMs,
        sysMs: cr.timeMetrics.sysMs,
        maxRssBytes: cr.timeMetrics.maxRssBytes,
        maxRssMiB: cr.timeMetrics.maxRssMiB,
        peakFootprintBytes: cr.timeMetrics.peakFootprintBytes,
        peakFootprintMiB: cr.timeMetrics.peakFootprintMiB,
        swaps: cr.timeMetrics.swaps
      };
    }
    if (!fs.existsSync(absBin)) {
      binaries[t.id] = { present: false, src: t.src, bin: t.bin, compile };
      continue;
    }
    const sizes = measureFileSizes(absBin);
    const run = measureSubprocessStats(absBin, [], { cwd: ROOT, warmup: 2, samples: 7 });
    const passLine = run.lastStdout.split("\n").find((l) => /passed|ok/i.test(l)) || "";
    binaries[t.id] = {
      present: true,
      src: t.src,
      bin: t.bin,
      sizes: {
        rawBytes: sizes.rawBytes,
        gzip9Bytes: sizes.gzip9Bytes,
        brotli11Bytes: sizes.brotli11Bytes
      },
      compile,
      runtime: {
        profiler: run.profiler,
        warmup: run.warmup,
        sampleCount: run.sampleCount,
        wallMs: run.wallMs,
        userMs: run.userMs,
        sysMs: run.sysMs,
        maxRssBytes: run.maxRssBytes,
        maxRssMiB: run.maxRssMiB,
        peakFootprintBytes: run.peakFootprintBytes,
        peakFootprintMiB: run.peakFootprintMiB,
        instructionsRetired: run.instructionsRetired,
        cyclesElapsed: run.cyclesElapsed,
        swapsMax: run.swapsMax,
        summary: passLine.trim()
      }
    };
  }
  return { skipped: false, alienAvailable: Boolean(toolchain.alienBin && toolchain.stdlibDir), binaries };
}

function encodeVocabBin(tokens) {
  const parts = tokens.map((t) => TE.encode(t));
  const total = 4 + parts.reduce((acc, p) => acc + 2 + p.byteLength, 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, tokens.length, true);
  let pos = 4;
  for (const p of parts) {
    dv.setUint16(pos, p.byteLength, true);
    pos += 2;
    out.set(p, pos);
    pos += p.byteLength;
  }
  return out;
}

function buildWasmEntry(id, relPath, abiFn, benchFn) {
  const tPhase = performance.now();
  const absPath = path.join(ROOT, relPath);
  const rawBuf = fs.readFileSync(absPath);
  const sizes = getCachedFileSizes(absPath);
  const coldSub = measureColdWasmSubprocess(absPath);

  // Multi-sample warm compile (copy buffer to avoid sharing view)
  const compileSamples = [];
  for (let i = 0; i < 10; i++) {
    const copy = rawBuf.slice();
    const t0 = performance.now();
    new WebAssembly.Module(copy);
    compileSamples.push(performance.now() - t0);
  }
  const mod = new WebAssembly.Module(rawBuf);
  const imports = WebAssembly.Module.imports(mod).length;
  const exportCount = WebAssembly.Module.exports(mod).length;

  // Warm instantiate (warmup=5, samples=25)
  for (let w = 0; w < 5; w++) {
    const inst = new WebAssembly.Instance(mod, {}).exports;
    if (inst.alien_lib_init) inst.alien_lib_init();
  }
  const instSamples = [];
  for (let i = 0; i < 25; i++) {
    const t0 = performance.now();
    const inst = new WebAssembly.Instance(mod, {}).exports;
    if (inst.alien_lib_init) inst.alien_lib_init();
    instSamples.push(performance.now() - t0);
  }

  const e = new WebAssembly.Instance(mod, {}).exports;
  if (e.alien_lib_init && Number(e.alien_lib_init()) !== 0) {
    throw new Error(`alien_lib_init failed for ${relPath}`);
  }
  const abiVersion = abiFn ? Number(e[abiFn]()) : null;
  const initialMemoryBytes = e.memory ? e.memory.buffer.byteLength : 0;

  let peakMemoryBytes = initialMemoryBytes;
  const trackPeak = () => {
    const cur = e.memory ? e.memory.buffer.byteLength : 0;
    if (cur > peakMemoryBytes) peakMemoryBytes = cur;
  };

  const { kernels, churn } = benchFn(e, trackPeak);
  trackPeak();
  logPhase(`wasm:${id}`, tPhase);

  return {
    id,
    path: relPath,
    ...sizes,
    imports,
    exportCount,
    abiVersion,
    coldSubprocess: coldSub,
    warmCompileMs: computeStats(compileSamples, 4),
    warmInstantiateMs: computeStats(instSamples, 4),
    initialMemoryBytes,
    initialMemoryPages: initialMemoryBytes / WASM_PAGE_BYTES,
    peakMemoryBytes,
    peakMemoryPages: peakMemoryBytes / WASM_PAGE_BYTES,
    churn,
    kernels
  };
}

function measureAllWasms() {
  const results = {};

  // 1. aikit-world-si.wasm
  results["aikit-world-si"] = buildWasmEntry("aikit-world-si", "site/aikit-world-si.wasm", "world_wasm_abi_version", (e, trackPeak) => {
    const kernels = {};
    kernels.weighted_ooda_bps = benchSync((i) => e.world_wasm_weighted_ooda_bps(9200, 9000, 8800, 9000 + (i % 500)), 50, 500);
    kernels.downstream_stale_mask = benchSync((i) => e.world_wasm_downstream_stale_mask((i % 7) + 1, 0), 50, 500);
    kernels.release_eligible = benchSync(() => e.world_wasm_release_eligible(9200, 9000, 8800, 9500, 1), 50, 500);
    kernels.select_compute_tier = benchSync((i) => e.world_wasm_select_compute_tier(i % 3, 1, 1, 1), 50, 500);

    // Export base.adbw once for search benchmark
    const objCount = Number(e.world_wasm_r2_object_count());
    let adbwBytes = null;
    for (let idx = 0; idx < objCount; idx++) {
      const key = withWasmOut(e, 512, (p, c) => {
        const n = Number(e.world_wasm_export_r2_object_key(idx, p, c));
        return n > 0 ? Buffer.from(e.memory.buffer, p, n).toString("utf8") : "";
      });
      if (key.endsWith("gen-2/base.adbw")) {
        adbwBytes = withWasmOut(e, 262144, (p, c) => {
          const n = Number(e.world_wasm_export_r2_object_bytes(idx, p, c));
          return n > 0 ? new Uint8Array(e.memory.buffer, p, n).slice() : null;
        });
        break;
      }
    }

    kernels.run_case_study_json = benchSync(() => {
      withWasmOut(e, 65536, (p, c) => {
        const n = Number(e.world_wasm_run_case_study_json(p, c));
        if (n <= 0) throw new Error(`run_case_study_json failed: ${n}`);
      });
      trackPeak();
    }, 3, 20);

    if (adbwBytes) {
      kernels.verify_r2_adbw = benchSync(() => {
        withWasmBytes(e, adbwBytes, (p, l) => {
          const rc = Number(e.world_wasm_verify_r2_adbw(2, p, l));
          if (rc !== 87) throw new Error(`verify_r2_adbw expected 87 rows, got: ${rc}`);
        });
        trackPeak();
      }, 3, 20);

      kernels.search_in_memory = benchSync(() => {
        withWasmBytes(e, adbwBytes, (ap, al) => {
          withWasmBytes(e, "Relay-09", (qp, ql) => {
            const hits = Number(e.world_wasm_search_in_memory(ap, al, qp, ql));
            if (hits !== 2) throw new Error(`search_in_memory expected 2 hits, got: ${hits}`);
          });
        });
        trackPeak();
      }, 3, 20);
    }

    // 1,000-iter churn leak check (after warmup stabilizes arena)
    const memBefore = e.memory.buffer.byteLength;
    for (let i = 0; i < CHURN_ITERS; i++) {
      e.world_wasm_weighted_ooda_bps(9200, 9000, 8800, 9500);
      e.world_wasm_downstream_stale_mask((i % 7) + 1, 0);
      e.world_wasm_release_eligible(9200, 9000, 8800, 9500, i & 1);
      e.world_wasm_select_compute_tier(i % 3, 1, 1, 1);
    }
    const memAfter = e.memory.buffer.byteLength;
    // Heavy-kernel repeat check (ensures Case Study ADBW replay does not grow linear memory)
    const heavyBefore = e.memory.buffer.byteLength;
    for (let i = 0; i < 20; i++) {
      withWasmOut(e, 65536, (p, c) => e.world_wasm_run_case_study_json(p, c));
    }
    const heavyAfter = e.memory.buffer.byteLength;
    return {
      kernels,
      churn: {
        iterations: CHURN_ITERS,
        probe: "weighted_ooda_bps+stale_mask+release_eligible+select_compute_tier",
        memoryBeforeBytes: memBefore,
        memoryAfterBytes: memAfter,
        memoryGrowthBytes: memAfter - memBefore,
        heavyProbe: "world_wasm_run_case_study_json",
        heavyIterations: 20,
        heavyMemoryGrowthBytes: heavyAfter - heavyBefore
      }
    };
  });

  // 2. comic-studio-ops.wasm
  results["comic-studio-ops"] = buildWasmEntry(
    "comic-studio-ops",
    "site/runtimes/studio-ops/comic-studio-ops.wasm",
    "studio_ops_abi_version",
    (e, trackPeak) => {
      const sampleText = "Sector 9 orbital relay wakes up at 02:14 AM carrying Linh's own passkey signature across the monsoon roof.";
      const kernels = {};
      kernels.six_gram_overlap = benchSync(() => {
        withWasmBytes(e, sampleText, (p1, l1) =>
          withWasmBytes(e, sampleText, (p2, l2) => {
            const rc = Number(e.studio_ops_six_gram_overlap(p1, l1, p2, l2));
            if (rc < 0) throw new Error(`six_gram_overlap failed: ${rc}`);
          })
        );
      }, 10, 100);
      kernels.reading_pacing_json = benchSync(() => {
        withWasmBytes(e, sampleText, (p, l) =>
          withWasmOut(e, 4096, (po, co) => {
            const rc = Number(e.studio_ops_reading_pacing_json(p, l, 6, po, co));
            if (rc <= 0) throw new Error(`reading_pacing_json failed: ${rc}`);
          })
        );
      }, 10, 100);
      kernels.wrap_bubble_json = benchSync(() => {
        withWasmBytes(e, sampleText, (p, l) =>
          withWasmOut(e, 8192, (po, co) => {
            const rc = Number(e.studio_ops_wrap_bubble_json(p, l, 240, po, co));
            if (rc <= 0) throw new Error(`wrap_bubble_json failed: ${rc}`);
          })
        );
      }, 10, 100);
      kernels.render_script_pdf = benchSync(() => {
        withWasmBytes(e, "Cyber-Lotus Ep.01", (pt, lt) =>
          withWasmBytes(e, sampleText, (pb, lb) =>
            withWasmOut(e, 65536, (po, co) => {
              const rc = Number(e.studio_ops_render_script_pdf(pt, lt, pb, lb, po, co));
              if (rc <= 0) throw new Error(`render_script_pdf failed: ${rc}`);
            })
          )
        );
        trackPeak();
      }, 5, 50);
      kernels.synth_chime_wav = benchSync(() => {
        withWasmOut(e, 65536, (po, co) => {
          const rc = Number(e.studio_ops_synth_chime_wav(1, po, co));
          if (rc <= 0) throw new Error(`synth_chime_wav failed: ${rc}`);
        });
        trackPeak();
      }, 5, 50);
      kernels.validate_cbz_zip = benchSync(() => {
        withWasmBytes(e, "not-a-zip-payload", (p, l) => e.studio_ops_validate_cbz_zip(p, l));
      }, 10, 100);
      kernels.project_camera_rig = benchSync((i) => {
        withWasmOut(e, 4096, (po, co) => {
          const rc = Number(e.studio_ops_project_camera_rig((i % 90) - 45, -10, 35, 0, po, co));
          if (rc <= 0) throw new Error(`project_camera_rig failed: ${rc}`);
        });
      }, 10, 100);

      // Warm up churn buffers once, then assert 0-byte growth across 1,000 calls
      const memBefore = e.memory.buffer.byteLength;
      for (let i = 0; i < CHURN_ITERS; i++) {
        withWasmBytes(e, sampleText, (p, l) =>
          withWasmOut(e, 4096, (po, co) => e.studio_ops_reading_pacing_json(p, l, 6, po, co))
        );
        withWasmOut(e, 4096, (po, co) => e.studio_ops_project_camera_rig(i % 40, -10, 35, 0, po, co));
      }
      const memAfter = e.memory.buffer.byteLength;
      return {
        kernels,
        churn: {
          iterations: CHURN_ITERS,
          probe: "reading_pacing_json+project_camera_rig",
          memoryBeforeBytes: memBefore,
          memoryAfterBytes: memAfter,
          memoryGrowthBytes: memAfter - memBefore
        }
      };
    }
  );

  // 3. comic-raster.wasm
  results["comic-raster"] = buildWasmEntry(
    "comic-raster",
    "site/runtimes/raster/comic-raster.wasm",
    "raster_abi_version",
    (e, trackPeak) => {
      const svg64 = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><rect x="0" y="0" width="64" height="64" fill="#0f766e"/><circle cx="32" cy="32" r="18" fill="#d97706"/></svg>`;
      const svgPanel = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 220" width="360" height="220"><rect x="0" y="0" width="360" height="220" fill="#0b151a"/><rect x="16" y="16" width="328" height="188" rx="10" fill="#0f766e"/><circle cx="180" cy="110" r="56" fill="#d97706"/></svg>`;
      const kernels = {};
      kernels.raster_svg_to_png_64x64 = benchSync(() => {
        withWasmBytes(e, svg64, (ip, il) =>
          withWasmOut(e, 65536, (op, oc) => {
            const rc = Number(e.raster_svg_to_png(ip, il, 64, 64, op, oc));
            if (rc <= 0) throw new Error(`raster_svg_to_png(64x64) failed: ${rc}`);
          })
        );
        trackPeak();
      }, 2, 10);
      kernels.raster_svg_to_png_360x220 = benchSync(() => {
        withWasmBytes(e, svgPanel, (ip, il) =>
          withWasmOut(e, 524288, (op, oc) => {
            const rc = Number(e.raster_svg_to_png(ip, il, 360, 220, op, oc));
            if (rc <= 0) throw new Error(`raster_svg_to_png(360x220) failed: ${rc}`);
          })
        );
        trackPeak();
      }, 1, 5);

      // 1,000-iter fast ABI + alloc/free churn check + 20-iter real 16x16 SVG->PNG leak check
      const svg16 = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16"><rect x="0" y="0" width="16" height="16" fill="#0f766e"/></svg>`;
      withWasmBytes(e, svg16, (ip, il) =>
        withWasmOut(e, 16384, (op, oc) => e.raster_svg_to_png(ip, il, 16, 16, op, oc))
      );
      trackPeak();
      const memBefore = e.memory.buffer.byteLength;
      for (let i = 0; i < CHURN_ITERS; i++) {
        e.raster_abi_version();
        withWasmBytes(e, svg16, (ip, il) => ip + il);
      }
      const memAfter = e.memory.buffer.byteLength;
      const heavyBefore = e.memory.buffer.byteLength;
      for (let i = 0; i < 20; i++) {
        withWasmBytes(e, svg16, (ip, il) =>
          withWasmOut(e, 16384, (op, oc) => {
            const rc = Number(e.raster_svg_to_png(ip, il, 16, 16, op, oc));
            if (rc <= 0) throw new Error(`raster churn failed at ${i}: ${rc}`);
          })
        );
      }
      const heavyAfter = e.memory.buffer.byteLength;
      return {
        kernels,
        churn: {
          iterations: CHURN_ITERS,
          probe: "raster_abi_version+alloc_free(svg16)",
          memoryBeforeBytes: memBefore,
          memoryAfterBytes: memAfter,
          memoryGrowthBytes: memAfter - memBefore,
          heavyProbe: "raster_svg_to_png(16x16)",
          heavyIterations: 20,
          heavyMemoryGrowthBytes: heavyAfter - heavyBefore
        }
      };
    }
  );

  // 4. dllm-alien.wasm
  results["dllm-alien"] = buildWasmEntry(
    "dllm-alien",
    "site/runtimes/dllm/dllm-alien.wasm",
    "dllm_wasm_abi_version",
    (e, trackPeak) => {
      const kernels = {};
      kernels.verify_invariants = benchSync(() => {
        withWasmOut(e, 4096, (jp, jc) => {
          const rc = Number(e.dllm_wasm_verify_invariants(jp, jc));
          if (rc <= 0) throw new Error(`dllm_wasm_verify_invariants failed: ${rc}`);
        });
        trackPeak();
      }, 1, 8);
      kernels.q8_q4_demo = benchSync(() => {
        withWasmOut(e, 4096, (jp, jc) => {
          const rc = Number(e.dllm_wasm_q8_q4_demo(32, 64, 42, jp, jc));
          if (rc <= 0) throw new Error(`dllm_wasm_q8_q4_demo failed: ${rc}`);
        });
        trackPeak();
      }, 2, 10);
      kernels.run_block_demo = benchSync(() => {
        withWasmOut(e, 65536, (jp, jc) => {
          const rc = Number(e.dllm_wasm_run_block_demo(16, 2, 65, 8, 42, jp, jc));
          if (rc <= 0) throw new Error(`dllm_wasm_run_block_demo failed: ${rc}`);
        });
        trackPeak();
      }, 1, 4);

      const memBefore = e.memory.buffer.byteLength;
      for (let i = 0; i < CHURN_ITERS; i++) {
        e.dllm_wasm_abi_version();
        withWasmOut(e, 4096, (jp) => jp);
      }
      const memAfter = e.memory.buffer.byteLength;
      const heavyBefore = e.memory.buffer.byteLength;
      for (let i = 0; i < 10; i++) {
        withWasmOut(e, 4096, (jp, jc) => {
          const rc = Number(e.dllm_wasm_verify_invariants(jp, jc));
          if (rc <= 0) throw new Error(`dllm churn failed at ${i}: ${rc}`);
        });
      }
      const heavyAfter = e.memory.buffer.byteLength;
      return {
        kernels,
        churn: {
          iterations: CHURN_ITERS,
          probe: "dllm_wasm_abi_version+alloc_free(4096)",
          memoryBeforeBytes: memBefore,
          memoryAfterBytes: memAfter,
          memoryGrowthBytes: memAfter - memBefore,
          heavyProbe: "dllm_wasm_verify_invariants",
          heavyIterations: 10,
          heavyMemoryGrowthBytes: heavyAfter - heavyBefore
        }
      };
    }
  );

  // 5. liteca-alien.wasm
  results["liteca-alien"] = buildWasmEntry(
    "liteca-alien",
    "site/runtimes/liteca/liteca-alien.wasm",
    "liteca_wasm_abi_version",
    (e, trackPeak) => {
      const kernels = {};
      kernels.q8_demo = benchSync(() => {
        withWasmOut(e, 4096, (jp, jc) => {
          const rc = Number(e.liteca_wasm_q8_demo(32, 64, 42, jp, jc));
          if (rc <= 0) throw new Error(`liteca_wasm_q8_demo failed: ${rc}`);
        });
        trackPeak();
      }, 2, 10);
      kernels.run_demo_128x128_4step = benchSync(() => {
        withWasmOut(e, 4096, (jp, jc) =>
          withWasmOut(e, 128 * 128 * 4, (rp, rc) => {
            const n = Number(e.liteca_wasm_run_demo(3, 1, 4, 4, 1, 42, jp, jc, rp, rc));
            if (n <= 0) throw new Error(`liteca_wasm_run_demo failed: ${n}`);
          })
        );
        trackPeak();
      }, 0, 1);
      kernels.run_scene_192x192_6step = benchSync(() => {
        withWasmOut(e, 4096, (jp, jc) =>
          withWasmOut(e, 192 * 192 * 4, (rp, rc) =>
            withWasmOut(e, 4 * 64 * 64 * 4, (sp, sc) => {
              const n = Number(e.liteca_wasm_run_scene(0, 3, 1, 6, 4, 1, 42, jp, jc, rp, rc, sp, sc));
              if (n <= 0) throw new Error(`liteca_wasm_run_scene failed: ${n}`);
            })
          )
        );
        trackPeak();
      }, 0, 1);

      const memBefore = e.memory.buffer.byteLength;
      for (let i = 0; i < CHURN_ITERS; i++) {
        e.liteca_wasm_abi_version();
        withWasmOut(e, 4096, (jp) => jp);
      }
      const memAfter = e.memory.buffer.byteLength;
      const heavyBefore = e.memory.buffer.byteLength;
      for (let i = 0; i < 20; i++) {
        withWasmOut(e, 4096, (jp, jc) => {
          const rc = Number(e.liteca_wasm_q8_demo(16, 32, 42, jp, jc));
          if (rc <= 0) throw new Error(`liteca churn failed at ${i}: ${rc}`);
        });
      }
      const heavyAfter = e.memory.buffer.byteLength;
      return {
        kernels,
        churn: {
          iterations: CHURN_ITERS,
          probe: "liteca_wasm_abi_version+alloc_free(4096)",
          memoryBeforeBytes: memBefore,
          memoryAfterBytes: memAfter,
          memoryGrowthBytes: memAfter - memBefore,
          heavyProbe: "liteca_wasm_q8_demo(16x32)",
          heavyIterations: 20,
          heavyMemoryGrowthBytes: heavyAfter - heavyBefore
        }
      };
    }
  );

  // 6. alien_candle.wasm
  results["alien-candle"] = buildWasmEntry(
    "alien-candle",
    "site/runtimes/candle/alien_candle.wasm",
    "ac_wasm_abi_version",
    (e, trackPeak) => {
      const gguf = fs.readFileSync(path.join(ROOT, "site/runtimes/candle/samples/mini_llama_q8.gguf"));
      const kernels = {};
      kernels.load_gguf_mini = benchSync(() => {
        withWasmBytes(e, gguf, (gp, gl) => {
          const rc = Number(e.ac_wasm_load_gguf(gp, gl, 0));
          if (rc !== 0) throw new Error(`ac_wasm_load_gguf failed: ${rc}`);
        });
        trackPeak();
      }, 1, 10);
      kernels.model_info = benchSync(() => {
        withWasmOut(e, 4096, (cp, cc) => {
          const n = Number(e.ac_wasm_model_info(cp, cc));
          if (n <= 0) throw new Error(`ac_wasm_model_info failed: ${n}`);
        });
      }, 10, 100);
      kernels.run_kernel_bench_k8 = benchSync(() => {
        withWasmOut(e, 4096, (cp, cc) => {
          const n = Number(e.ac_wasm_run_kernel_bench(8, 42, cp, cc));
          if (n <= 0) throw new Error(`ac_wasm_run_kernel_bench failed: ${n}`);
        });
        trackPeak();
      }, 1, 5);
      const toks = new Int32Array([1, 2, 3, 4]);
      const tokBytes = new Uint8Array(toks.buffer);
      kernels.prefill_4tok = benchSync(() => {
        e.ac_wasm_reset_kv();
        withWasmBytes(e, tokBytes, (tp) => {
          const rc = Number(e.ac_wasm_prefill(tp, toks.length, 0, 1, 1.0, 1.0, 1.0, 42));
          if (rc < 0) throw new Error(`ac_wasm_prefill failed: ${rc}`);
        });
        trackPeak();
      }, 1, 8);
      kernels.decode_step_1tok = benchSync((i) => {
        if (i % 16 === 0) e.ac_wasm_reset_kv();
        const rc = Number(e.ac_wasm_step(1 + (i % 8), 0, 1, 1.0, 1.0, 1.0, 42));
        if (rc < 0) throw new Error(`ac_wasm_step failed: ${rc}`);
        trackPeak();
      }, 2, 16);

      const memBefore = e.memory.buffer.byteLength;
      for (let i = 0; i < CHURN_ITERS; i++) {
        withWasmOut(e, 4096, (cp, cc) => {
          const n = Number(e.ac_wasm_model_info(cp, cc));
          if (n <= 0) throw new Error(`candle model_info churn failed at ${i}: ${n}`);
        });
      }
      const memAfter = e.memory.buffer.byteLength;
      const heavyBefore = e.memory.buffer.byteLength;
      for (let i = 0; i < 20; i++) {
        if (i % 10 === 0) e.ac_wasm_reset_kv();
        const rc = Number(e.ac_wasm_step(1 + (i % 8), 0, 1, 1.0, 1.0, 1.0, 42));
        if (rc < 0) throw new Error(`candle step churn failed at ${i}: ${rc}`);
      }
      const heavyAfter = e.memory.buffer.byteLength;
      return {
        kernels,
        churn: {
          iterations: CHURN_ITERS,
          probe: "ac_wasm_model_info",
          memoryBeforeBytes: memBefore,
          memoryAfterBytes: memAfter,
          memoryGrowthBytes: memAfter - memBefore,
          heavyProbe: "ac_wasm_step(with reset_kv every 10)",
          heavyIterations: 20,
          heavyMemoryGrowthBytes: heavyAfter - heavyBefore
        }
      };
    }
  );

  // 7. alien_candle_fsm.wasm
  results["alien-candle-fsm"] = buildWasmEntry(
    "alien-candle-fsm",
    "site/runtimes/candle/alien_candle_fsm.wasm",
    "ac_fsm_abi_version",
    (e, trackPeak) => {
      const vocabBin = encodeVocabBin(["{", "}", '"', "a", "b", ":", "1", "2", ",", " ", "true", "false"]);
      const schemaJson = JSON.stringify({
        mode: "json_schema",
        schema: { type: "object", properties: { a: { type: "integer" } } }
      });
      withWasmBytes(e, vocabBin, (vp, vl) => {
        const rc = Number(e.ac_fsm_set_vocab_bin(vp, vl));
        if (rc < 0) throw new Error(`ac_fsm_set_vocab_bin failed: ${rc}`);
      });
      const kernels = {};
      kernels.compile_json_schema = benchSync(() => {
        withWasmBytes(e, schemaJson, (sp, sl) => {
          const rc = Number(e.ac_fsm_compile_json(sp, sl));
          if (rc !== 0) throw new Error(`ac_fsm_compile_json failed: ${rc}`);
        });
        trackPeak();
      }, 5, 50);
      kernels.mask = benchSync(() => {
        withWasmOut(e, 4096, (op, oc) => {
          const rc = Number(e.ac_fsm_mask(op, oc));
          if (rc <= 0) throw new Error(`ac_fsm_mask failed: ${rc}`);
        });
      }, 10, 100);
      kernels.stats = benchSync(() => {
        withWasmOut(e, 4096, (op, oc) => {
          const rc = Number(e.ac_fsm_stats(op, oc));
          if (rc <= 0) throw new Error(`ac_fsm_stats failed: ${rc}`);
        });
      }, 10, 100);

      const coldBefore = e.memory.buffer.byteLength;
      for (let i = 0; i < CHURN_ITERS; i++) {
        e.ac_fsm_reset();
        withWasmOut(e, 4096, (op, oc) => {
          const rc = Number(e.ac_fsm_mask(op, oc));
          if (rc <= 0) throw new Error(`fsm cold churn failed at ${i}: ${rc}`);
        });
      }
      const coldAfter = e.memory.buffer.byteLength;
      trackPeak();
      // Next 1,000 iterations verify the allocator plateaus (0 B unbounded leak past high-water mark)
      const memBefore = e.memory.buffer.byteLength;
      for (let i = 0; i < CHURN_ITERS; i++) {
        e.ac_fsm_reset();
        withWasmOut(e, 4096, (op, oc) => {
          const rc = Number(e.ac_fsm_mask(op, oc));
          if (rc <= 0) throw new Error(`fsm steady churn failed at ${i}: ${rc}`);
        });
      }
      const memAfter = e.memory.buffer.byteLength;
      return {
        kernels,
        churn: {
          iterations: CHURN_ITERS,
          probe: "ac_fsm_reset+ac_fsm_mask(steady-state iters 1001..2000)",
          coldBalloonGrowthBytes: coldAfter - coldBefore,
          coldBeforeBytes: coldBefore,
          coldAfterBytes: coldAfter,
          memoryBeforeBytes: memBefore,
          memoryAfterBytes: memAfter,
          memoryGrowthBytes: memAfter - memBefore
        }
      };
    }
  );

  return results;
}

function loadI18nInSandbox() {
  const relPath = "site/studio_i18n.js";
  const src = fs.readFileSync(path.join(ROOT, relPath), "utf8");
  const noop = () => {};
  const mkEl = () => ({
    nodeType: 1, tagName: "DIV", id: "", textContent: "", innerHTML: "", value: "",
    style: {}, classList: { toggle: noop, add: noop, remove: noop },
    firstChild: null, nextSibling: null, parentElement: null,
    hasAttribute: () => false, getAttribute: () => null, setAttribute: noop, addEventListener: noop
  });
  const fakeDoc = {
    readyState: "complete", documentElement: { lang: "en" }, body: mkEl(),
    getElementById: () => null, addEventListener: noop, querySelectorAll: () => []
  };
  const fakeWin = {
    document: fakeDoc, localStorage: { getItem: () => null, setItem: noop },
    CustomEvent: class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    dispatchEvent: noop,
    setTimeout, clearTimeout, addEventListener: noop
  };
  fakeWin.window = fakeWin;
  vm.runInNewContext(src, fakeWin, { filename: relPath });
  return fakeWin.StudioI18n;
}

async function measureCloudAndJsPlane(wasmMod) {
  const coldImports = {
    studio_store: measureColdJsImportSubprocess("cloud/studio_store.mjs"),
    studio_mcp_server: measureColdJsImportSubprocess("cloud/studio_mcp_server.mjs"),
    studio_multilevel_scorer: measureColdJsImportSubprocess("cloud/studio_multilevel_scorer.mjs"),
    studio_skills: measureColdJsImportSubprocess("cloud/studio_skills.mjs"),
    studio_stage3d: measureColdJsImportSubprocess("cloud/studio_stage3d.mjs"),
    studio_admin_config: measureColdJsImportSubprocess("cloud/studio_admin_config.mjs"),
    studio_i18n: measureColdJsImportSubprocess("site/studio_i18n.js", true)
  };

  const r2 = new MemoryR2Bucket();
  const env = { ALIENDB_R2: r2 };
  const ctx = { waitUntil() {} };
  const starterEp = createStarterCyberLotusEpisode();
  const defaultSkills = createDefaultSkills();
  const defaultAdminCfg = createDefaultAdminConfig();
  const defaultStage3d = createDefaultStage3d(starterEp);
  const wasmExports = new WebAssembly.Instance(wasmMod, {}).exports;
  wasmExports.alien_lib_init();
  const i18n = loadI18nInSandbox();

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

  // Seed starter episode in MemoryR2Bucket
  await callMcp({ jsonrpc: "2.0", id: 0, method: "tools/call", params: { name: "studio.projects.list", arguments: {} } });

  // Module micro-benchmarks
  const moduleBench = {
    studio_store: {
      summarizeEpisode: benchSync(() => summarizeEpisode(starterEp), 10, 200),
      createStudioEpisode: await benchAsync((i) => createStudioEpisode(r2, { episodeId: `store-ep-${i}`, seriesSlug: "bench", title: `Store Ep ${i}`, locale: "vi-VN", panelCount: 4 }), 3, 25),
      getStudioEpisode: await benchAsync(() => getStudioEpisode(r2, "cyber-lotus-ep01"), 5, 40),
      putStudioEpisodeLww: await benchAsync((i) => putStudioEpisodeLww(r2, { ...starterEp, title: `Updated ${i}`, lww: { ...starterEp.lww, writeMs: Date.now() + i } }), 3, 25)
    },
    studio_mcp_server: {
      buildServerCard: benchSync(() => buildServerCard(ORIGIN), 10, 200)
    },
    studio_multilevel_scorer: {
      evaluateMultiLevelScorecard: benchSync(() => evaluateMultiLevelScorecard(starterEp, wasmExports, { locale: "vi-VN" }), 5, 80),
      applySafeAutoRefinement: benchSync(() => applySafeAutoRefinement(structuredClone(starterEp), { locale: "vi-VN" }), 3, 30)
    },
    studio_skills: {
      createDefaultSkills: benchSync(() => createDefaultSkills(), 5, 100),
      normalizeSkillsList: benchSync(() => normalizeSkillsList(defaultSkills), 5, 100),
      compileStepSkillsPrompt: benchSync((i) => compileStepSkillsPrompt(defaultSkills, (i % 7) + 1), 10, 200)
    },
    studio_stage3d: {
      createDefaultStage3d: benchSync(() => createDefaultStage3d(starterEp), 5, 100),
      normalizeStage3d: benchSync(() => normalizeStage3d(defaultStage3d, starterEp), 5, 100),
      projectStageKeypoints2d: benchSync((i) => projectStageKeypoints2d(defaultStage3d, (i % 6) + 1), 10, 200),
      compileBobPipeScript: benchSync((i) => compileBobPipeScript(starterEp, defaultStage3d, (i % 6) + 1), 5, 100),
      buildEnhancePlan: benchSync((i) => buildEnhancePlan(starterEp, defaultStage3d, (i % 6) + 1, defaultAdminCfg), 5, 100)
    },
    studio_admin_config: {
      createDefaultAdminConfig: benchSync(() => createDefaultAdminConfig(), 5, 100),
      normalizeAdminConfig: benchSync(() => normalizeAdminConfig(defaultAdminCfg), 5, 100)
    },
    studio_i18n: {
      translateText_hit: benchSync(() => i18n.translateText("Save & Sync"), 20, 500),
      translateText_miss: benchSync(() => i18n.translateText("Unmapped dynamic episode title 042"), 20, 500),
      roundTrip_toggle: benchSync(() => {
        i18n.setLang("vi");
        i18n.translateText("Library");
        i18n.setLang("en");
      }, 10, 200)
    }
  };

  // Sequential MCP 2026-07-28 endpoint benchmarks (preserving original 8 cases)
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
    for (let w = 0; w < WARMUP; w++) await bc.fn(900 + w);
    const latencies = [];
    let maxWire = 0;
    let lastWire = 0;
    const tAll0 = performance.now();
    for (let i = 0; i < ITERS; i++) {
      const r = await bc.fn(i);
      latencies.push(r.ms);
      lastWire = r.wireBytes;
      if (r.wireBytes > maxWire) maxWire = r.wireBytes;
    }
    const totalMs = Math.max(0.0001, performance.now() - tAll0);
    const st = computeStats(latencies, 3);
    mcpMetrics[bc.key] = {
      ...st,
      opsPerSec: roundNum((ITERS * 1000) / totalMs, 1),
      wireBytes: lastWire,
      maxWireBytes: maxWire
    };
  }

  // 1,000-iter V8 heap churn check (run in isolated subprocess with --expose-gc so retained leak is exact!)
  const heapChurnCode = `
    import { createStarterCyberLotusEpisode } from "./cloud/studio_schema.mjs";
    import { evaluateMultiLevelScorecard } from "./cloud/studio_multilevel_scorer.mjs";
    import { createDefaultSkills, compileStepSkillsPrompt } from "./cloud/studio_skills.mjs";
    import { createDefaultStage3d, projectStageKeypoints2d } from "./cloud/studio_stage3d.mjs";
    import { createDefaultAdminConfig, normalizeAdminConfig } from "./cloud/studio_admin_config.mjs";
    const ep = createStarterCyberLotusEpisode();
    const sk = createDefaultSkills();
    const s3d = createDefaultStage3d(ep);
    const ac = createDefaultAdminConfig();
    for (let w = 0; w < 50; w++) {
      evaluateMultiLevelScorecard(ep, null, { locale: "vi-VN" });
      compileStepSkillsPrompt(sk, (w % 7) + 1);
      projectStageKeypoints2d(s3d, (w % 6) + 1);
      normalizeAdminConfig(ac);
    }
    global.gc();
    const before = process.memoryUsage();
    for (let i = 0; i < ${CHURN_ITERS}; i++) {
      evaluateMultiLevelScorecard(ep, null, { locale: "vi-VN" });
      compileStepSkillsPrompt(sk, (i % 7) + 1);
      projectStageKeypoints2d(s3d, (i % 6) + 1);
      normalizeAdminConfig(ac);
    }
    global.gc();
    const after = process.memoryUsage();
    console.log(JSON.stringify({
      iterations: ${CHURN_ITERS},
      heapBeforeBytes: before.heapUsed,
      heapAfterBytes: after.heapUsed,
      heapDeltaBytes: after.heapUsed - before.heapUsed,
      rssBeforeBytes: before.rss,
      rssAfterBytes: after.rss,
      rssDeltaBytes: after.rss - before.rss
    }));
  `;
  const hcRes = runWithTimeRss(process.execPath, ["--expose-gc", "--input-type=module", "-e", heapChurnCode], { cwd: ROOT });
  if (hcRes.status !== 0) {
    throw new Error(`Heap churn subprocess failed: ${hcRes.stdout}\n${hcRes.stderr}`);
  }
  const heapChurn = JSON.parse(hcRes.stdout.trim());

  return { coldImports, moduleBench, mcpMetrics, heapChurn };
}

function listFilesRecursive(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...listFilesRecursive(full));
    else if (ent.isFile()) out.push(full);
  }
  return out.sort();
}

function sumSizes(entries) {
  return entries.reduce(
    (acc, e) => ({
      rawBytes: acc.rawBytes + e.rawBytes,
      gzip9Bytes: acc.gzip9Bytes + e.gzip9Bytes,
      brotli11Bytes: acc.brotli11Bytes + e.brotli11Bytes
    }),
    { rawBytes: 0, gzip9Bytes: 0, brotli11Bytes: 0 }
  );
}

function resolveLocalSiteRef(ref) {
  const clean = ref.split("?")[0].split("#")[0].replace(/^\.\//, "");
  if (!clean || /^https?:\/\//i.test(clean) || /^data:/i.test(clean)) return null;
  const full = path.join(ROOT, "site", clean);
  return fs.existsSync(full) && fs.statSync(full).isFile() ? { rel: `site/${clean}`, full } : null;
}

function detectBootWasmFetches(jsScripts) {
  // Explicitly match auto-boot WASM fetches (inside boot() / top-level fetch) vs click-only lazy fetches
  const eagerWasm = new Set();
  for (const s of jsScripts) {
    const text = fs.readFileSync(s.full, "utf8");
    const rel = s.rel;
    if (rel === "site/app.js" && /fetch\(["']\.\/aikit-world-si\.wasm["']\)/.test(text)) {
      eagerWasm.add("site/aikit-world-si.wasm");
    }
    if (rel === "site/architecture.js" && /fetch\(["']\.\/aikit-world-si\.wasm["']\)/.test(text)) {
      eagerWasm.add("site/aikit-world-si.wasm");
    }
  }
  return [...eagerWasm].map((rel) => {
    const full = path.join(ROOT, rel);
    return { rel, ...getCachedFileSizes(full) };
  });
}

function auditWebBoot() {
  const htmlFiles = ["site/index.html", "site/admin.html", "site/architecture.html", "site/mcp.html"];
  const pages = {};
  for (const htmlRel of htmlFiles) {
    const htmlAbs = path.join(ROOT, htmlRel);
    const htmlBuf = fs.readFileSync(htmlAbs);
    const htmlText = htmlBuf.toString("utf8");
    const htmlSizes = { rel: htmlRel, ...getCachedFileSizes(htmlAbs) };

    const stylesheets = [];
    const scripts = [];
    const seen = new Set();

    const linkRe = /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi;
    let m;
    while ((m = linkRe.exec(htmlText)) !== null) {
      const resolved = resolveLocalSiteRef(m[1]);
      if (resolved && !seen.has(resolved.rel)) {
        seen.add(resolved.rel);
        stylesheets.push({ rel: resolved.rel, ...getCachedFileSizes(resolved.full) });
      }
    }
    const scriptRe = /<script\b[^>]*src=["']([^"']+)["'][^>]*>/gi;
    while ((m = scriptRe.exec(htmlText)) !== null) {
      const resolved = resolveLocalSiteRef(m[1]);
      if (resolved && !seen.has(resolved.rel)) {
        seen.add(resolved.rel);
        scripts.push({ rel: resolved.rel, full: resolved.full, ...getCachedFileSizes(resolved.full) });
      }
    }

    const eagerWasm = detectBootWasmFetches(scripts);
    const cleanScripts = scripts.map(({ full, ...rest }) => rest);
    const cssTotal = sumSizes(stylesheets);
    const jsTotal = sumSizes(cleanScripts);
    const wasmTotal = sumSizes(eagerWasm);
    const eagerCodeTotal = sumSizes([htmlSizes, ...stylesheets, ...cleanScripts]);
    const eagerTotalWithWasm = sumSizes([htmlSizes, ...stylesheets, ...cleanScripts, ...eagerWasm]);

    pages[htmlRel] = {
      html: { rawBytes: htmlSizes.rawBytes, gzip9Bytes: htmlSizes.gzip9Bytes, brotli11Bytes: htmlSizes.brotli11Bytes },
      stylesheetCount: stylesheets.length,
      scriptCount: cleanScripts.length,
      stylesheets,
      scripts: cleanScripts,
      eagerBootWasm: eagerWasm,
      totals: {
        css: cssTotal,
        js: jsTotal,
        eagerWasm: wasmTotal,
        eagerDocumentAssets: eagerCodeTotal,
        eagerIncludingBootWasm: eagerTotalWithWasm
      }
    };
  }

  const runtimeFiles = listFilesRecursive(path.join(ROOT, "site", "runtimes"));
  const lazyInventory = [];
  for (const full of runtimeFiles) {
    const rel = path.relative(ROOT, full).replace(/\\/g, "/");
    // SDK stubs loaded eagerly on index.html are excluded from lazy total
    const isIndexEager =
      rel === "site/runtimes/studio-ops/comic-studio-ops-sdk.js" ||
      rel === "site/runtimes/raster/comic-raster-sdk.js";
    if (isIndexEager) continue;
    lazyInventory.push({ rel, ...getCachedFileSizes(full) });
  }
  return {
    pages,
    lazyRuntimesTotal: sumSizes(lazyInventory),
    lazyRuntimesCount: lazyInventory.length,
    lazyRuntimes: lazyInventory
  };
}

function evaluateBudgets(report, budgets) {
  const failures = [];
  const checkMax = (actual, limit, label) => {
    if (limit === undefined || limit === null) return;
    if (actual === null || actual === undefined || !Number.isFinite(actual)) {
      failures.push(`${label}: missing measurement (budget <= ${limit})`);
      return;
    }
    if (actual > limit) failures.push(`${label}: ${actual} > budget ${limit}`);
  };
  const checkEq = (actual, expected, label) => {
    if (actual !== expected) failures.push(`${label}: ${actual} !== expected ${expected}`);
  };

  // Native budgets
  if (!report.native.skipped && budgets.native) {
    for (const [id, nb] of Object.entries(budgets.native)) {
      const m = report.native.binaries[id];
      if (!m || !m.present) {
        if (OPTS.strict && nb.requiredIfPresent !== true && nb.required !== false) {
          failures.push(`native.${id}: binary missing (${m?.bin || id})`);
        }
        continue;
      }
      checkMax(m.sizes.rawBytes, nb.rawMaxBytes, `native.${id}.rawBytes`);
      checkMax(m.runtime.wallMs.p95, nb.wallP95MaxMs, `native.${id}.wallP95Ms`);
      checkMax(m.runtime.maxRssMiB.max, nb.maxRssMaxMiB, `native.${id}.maxRssMiB`);
      checkMax(m.runtime.peakFootprintMiB.max, nb.peakFootprintMaxMiB, `native.${id}.peakFootprintMiB`);
      if (nb.maxInstructionsRetired !== undefined && m.runtime.instructionsRetired.max !== null) {
        checkMax(m.runtime.instructionsRetired.max, nb.maxInstructionsRetired, `native.${id}.instructionsRetired`);
      }
      if (nb.swapsMustBeZero !== false && m.runtime.swapsMax !== null) {
        checkEq(m.runtime.swapsMax, 0, `native.${id}.swapsMax`);
      }
    }
  }

  // WASM budgets
  for (const [id, wb] of Object.entries(budgets.wasm || {})) {
    const m = report.wasm[id];
    if (!m) {
      failures.push(`wasm.${id}: missing runtime measurement`);
      continue;
    }
    checkMax(m.rawBytes, wb.rawMaxBytes, `wasm.${id}.rawBytes`);
    checkMax(m.gzip9Bytes, wb.gzip9MaxBytes, `wasm.${id}.gzip9Bytes`);
    checkMax(m.brotli11Bytes, wb.brotli11MaxBytes, `wasm.${id}.brotli11Bytes`);
    checkEq(m.imports, wb.importsExact ?? 0, `wasm.${id}.imports`);
    if (wb.abiVersionExact !== undefined) checkEq(m.abiVersion, wb.abiVersionExact, `wasm.${id}.abiVersion`);
    checkMax(m.warmInstantiateMs.p95, wb.warmInstP95MaxMs, `wasm.${id}.warmInstP95Ms`);
    checkMax(m.coldSubprocess.coldCompileMs, wb.coldCompileMaxMs, `wasm.${id}.coldCompileMs`);
    checkMax(m.initialMemoryBytes, wb.initialMemMaxBytes, `wasm.${id}.initialMemoryBytes`);
    checkMax(m.peakMemoryBytes, wb.peakMemMaxBytes, `wasm.${id}.peakMemoryBytes`);
    checkMax(m.churn.memoryGrowthBytes, wb.churnGrowthMaxBytes ?? 0, `wasm.${id}.churn.memoryGrowthBytes`);
    if (m.churn.coldBalloonGrowthBytes !== undefined) {
      checkMax(
        m.churn.coldBalloonGrowthBytes,
        wb.coldBalloonMaxBytes ?? 0,
        `wasm.${id}.churn.coldBalloonGrowthBytes`
      );
    }
    if (m.churn.heavyMemoryGrowthBytes !== undefined) {
      checkMax(
        m.churn.heavyMemoryGrowthBytes,
        wb.heavyChurnGrowthMaxBytes ?? wb.churnGrowthMaxBytes ?? 0,
        `wasm.${id}.churn.heavyMemoryGrowthBytes`
      );
    }
    for (const [kName, kMaxP50] of Object.entries(wb.kernelP50MaxMs || {})) {
      const km = m.kernels[kName];
      if (!km) failures.push(`wasm.${id}.kernels.${kName}: missing measurement`);
      else checkMax(km.p50, kMaxP50, `wasm.${id}.kernels.${kName}.p50Ms`);
    }
    for (const [kName, kMaxP95] of Object.entries(wb.kernelP95MaxMs || {})) {
      const km = m.kernels[kName];
      if (!km) failures.push(`wasm.${id}.kernels.${kName}: missing measurement`);
      else checkMax(km.p95, kMaxP95, `wasm.${id}.kernels.${kName}.p95Ms`);
    }
  }

  // Cloud / JS hot plane budgets
  for (const [id, cb] of Object.entries(budgets.cloudColdImports || {})) {
    const m = report.cloud.coldImports[id];
    if (!m) {
      failures.push(`cloud.coldImports.${id}: missing measurement`);
      continue;
    }
    checkMax(m.coldImportMs, cb.coldImportMaxMs, `cloud.coldImports.${id}.coldImportMs`);
    checkMax(m.heapUsedDeltaBytes, cb.heapUsedDeltaMaxBytes, `cloud.coldImports.${id}.heapUsedDeltaBytes`);
  }
  if (budgets.cloudHeapChurn) {
    checkMax(
      report.cloud.heapChurn.heapDeltaBytes,
      budgets.cloudHeapChurn.heapDeltaMaxBytes,
      "cloud.heapChurn.heapDeltaBytes"
    );
  }
  for (const [k, mb] of Object.entries(budgets.mcp || {})) {
    const m = report.cloud.mcpMetrics[k];
    if (!m) {
      failures.push(`mcp.${k}: missing measurement`);
      continue;
    }
    checkMax(m.p95, mb.p95MaxMs, `mcp.${k}.p95Ms`);
    checkMax(m.maxWireBytes, mb.maxWireBytes, `mcp.${k}.maxWireBytes`);
  }

  // Web boot budgets
  for (const [page, pb] of Object.entries(budgets.webBoot || {})) {
    const m = report.webBoot.pages[page];
    if (!m) {
      failures.push(`webBoot.${page}: missing audit`);
      continue;
    }
    checkMax(m.totals.eagerDocumentAssets.rawBytes, pb.eagerDocRawMaxBytes, `webBoot.${page}.eagerDocRawBytes`);
    checkMax(m.totals.eagerDocumentAssets.gzip9Bytes, pb.eagerDocGzip9MaxBytes, `webBoot.${page}.eagerDocGzip9Bytes`);
    checkMax(m.totals.eagerDocumentAssets.brotli11Bytes, pb.eagerDocBrotli11MaxBytes, `webBoot.${page}.eagerDocBrotli11Bytes`);
    checkMax(m.totals.eagerIncludingBootWasm.rawBytes, pb.eagerTotalRawMaxBytes, `webBoot.${page}.eagerTotalRawBytes`);
    checkMax(m.totals.eagerIncludingBootWasm.gzip9Bytes, pb.eagerTotalGzip9MaxBytes, `webBoot.${page}.eagerTotalGzip9Bytes`);
    checkMax(m.totals.eagerIncludingBootWasm.brotli11Bytes, pb.eagerTotalBrotli11MaxBytes, `webBoot.${page}.eagerTotalBrotli11Bytes`);
  }

  return failures;
}

function loadBudgets() {
  if (!fs.existsSync(OPTS.budgetsPath)) {
    throw new Error(`Budget file not found: ${OPTS.budgetsPath}`);
  }
  return JSON.parse(fs.readFileSync(OPTS.budgetsPath, "utf8"));
}

function printHumanSummary(report, budgets) {
  console.log(`=== AIKit-WORLD SI Perf & Memory Vitals (${report.meta.gitSha} · Node ${report.meta.nodeVersion} · ${report.meta.platform}/${report.meta.arch}) ===`);
  if (report.native.skipped) {
    console.log(`[NATIVE] SKIPPED (${report.native.reason})`);
  } else {
    console.log("[NATIVE .aln BINARIES]");
    for (const [id, m] of Object.entries(report.native.binaries)) {
      if (!m.present) {
        console.log(`  ${id.padEnd(18)} MISSING (${m.bin})`);
        continue;
      }
      console.log(
        `  ${id.padEnd(18)} bin=${m.sizes.rawBytes}B (gz9=${m.sizes.gzip9Bytes}B br11=${m.sizes.brotli11Bytes}B) | ` +
        `wall p50=${m.runtime.wallMs.p50} p95=${m.runtime.wallMs.p95}ms | ` +
        `maxRSS=${m.runtime.maxRssMiB.max}MiB footprint=${m.runtime.peakFootprintMiB.max}MiB swaps=${m.runtime.swapsMax}`
      );
    }
  }
  console.log("\n[WASM RUNTIMES (7 total, 0-import check + 1000-iter churn)]");
  for (const [id, m] of Object.entries(report.wasm)) {
    console.log(
      `  ${id.padEnd(18)} raw=${String(m.rawBytes).padStart(7)}B gz9=${String(m.gzip9Bytes).padStart(6)}B br11=${String(m.brotli11Bytes).padStart(6)}B | ` +
      `imp=${m.imports} ABI=v${m.abiVersion} | cold=${m.coldSubprocess.coldCompileMs}ms instP95=${m.warmInstantiateMs.p95}ms | ` +
      `mem=${m.initialMemoryPages}->${m.peakMemoryPages}pg churn+${m.churn.memoryGrowthBytes}B`
    );
  }
  console.log("\n[CLOUD/JS COLD IMPORTS]");
  for (const [id, m] of Object.entries(report.cloud.coldImports)) {
    console.log(
      `  ${id.padEnd(26)} import=${String(m.coldImportMs).padStart(6)}ms | heap+${m.heapUsedDeltaKiB}KiB | rss+${m.rssDeltaKiB}KiB | exports=${m.exportCount}`
    );
  }
  console.log(
    `  heapChurn(${report.cloud.heapChurn.iterations} iters, --expose-gc): heapDelta=${report.cloud.heapChurn.heapDeltaBytes}B (${bytesToMiB(report.cloud.heapChurn.heapDeltaBytes)}MiB)`
  );
  console.log("\n[MCP 2026-07-28 LATENCY & WIRE BYTES]");
  for (const [k, m] of Object.entries(report.cloud.mcpMetrics)) {
    console.log(
      `  ${k.padEnd(40)} p50=${String(m.p50).padStart(6)} p95=${String(m.p95).padStart(6)} p99=${String(m.p99).padStart(6)}ms (${String(m.opsPerSec).padStart(7)} ops/s) wire=${String(m.maxWireBytes).padStart(6)}B`
    );
  }
  console.log("\n[HOT WEB BOOT AUDIT]");
  for (const [page, m] of Object.entries(report.webBoot.pages)) {
    const doc = m.totals.eagerDocumentAssets;
    const all = m.totals.eagerIncludingBootWasm;
    console.log(
      `  ${page.padEnd(22)} css=${m.stylesheetCount} js=${m.scriptCount} wasm=${m.eagerBootWasm.length} | ` +
      `doc raw=${doc.rawBytes}B gz9=${doc.gzip9Bytes}B br11=${doc.brotli11Bytes}B | ` +
      `+bootWasm raw=${all.rawBytes}B gz9=${all.gzip9Bytes}B br11=${all.brotli11Bytes}B`
    );
  }
  const lz = report.webBoot.lazyRuntimesTotal;
  console.log(`  lazy runtimes (${report.webBoot.lazyRuntimesCount} files)  raw=${lz.rawBytes}B gz9=${lz.gzip9Bytes}B br11=${lz.brotli11Bytes}B`);

  if (report.failures.length > 0) {
    console.error(`\n[PERF VITALS] FAIL (${report.failures.length} budget violations vs ${budgets.version || "budgets"}):`);
    for (const f of report.failures) console.error("  - " + f);
  } else {
    console.log(`\n[PERF VITALS] PASS | all ${OPTS.strict ? "STRICT " : ""}budgets satisfied (${path.relative(ROOT, OPTS.budgetsPath)})`);
  }
}

async function main() {
  const tAll = performance.now();
  const budgets = loadBudgets();
  let t0 = performance.now();
  const native = measureNativeBinaries();
  logPhase("native", t0);
  t0 = performance.now();
  const wasm = measureAllWasms();
  logPhase("wasm:ALL", t0);
  t0 = performance.now();
  const worldWasmMod = new WebAssembly.Module(fs.readFileSync(path.join(ROOT, "site", "aikit-world-si.wasm")));
  const cloud = await measureCloudAndJsPlane(worldWasmMod);
  logPhase("cloud+mcp+heapChurn", t0);
  t0 = performance.now();
  const webBoot = auditWebBoot();
  logPhase("webBoot", t0);
  logPhase("TOTAL", tAll);

  const report = {
    meta: {
      gitSha: getGitSha(),
      generatedAt: new Date().toISOString(),
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      strict: OPTS.strict,
      budgetsFile: path.relative(ROOT, OPTS.budgetsPath),
      churnIterations: CHURN_ITERS
    },
    native,
    wasm,
    cloud,
    webBoot,
    failures: []
  };

  report.failures = evaluateBudgets(report, budgets);

  if (OPTS.writeBaselinePath) {
    fs.mkdirSync(path.dirname(OPTS.writeBaselinePath), { recursive: true });
    fs.writeFileSync(OPTS.writeBaselinePath, JSON.stringify(report, null, 2) + "\n", "utf8");
  }

  if (OPTS.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    printHumanSummary(report, budgets);
  }

  if (report.failures.length > 0) process.exit(1);
}

main().catch((err) => {
  console.error(`[PERF VITALS] ERROR: ${err.stack || err.message}`);
  process.exit(1);
});
