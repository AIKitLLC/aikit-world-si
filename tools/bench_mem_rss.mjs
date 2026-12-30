#!/usr/bin/env node
/**
 * Reusable measurement helper for strict sequential subprocess benchmarking:
 * - Exact wall ms, user/sys CPU, peak RSS (macOS `/usr/bin/time -l`, Linux `/usr/bin/time -v`),
 *   peak memory footprint (macOS), swaps, page faults/reclaims, and retired instructions/cycles.
 * - Binary compression sizes: raw bytes, gzip-9 bytes, brotli-11 bytes.
 * - Portable Alien compiler & stdlib lookup without hardcoded user paths.
 *
 * CLI usage:
 *   node tools/bench_mem_rss.mjs [--samples 5] [--warmup 1] -- <cmd> [args...]
 *   node tools/bench_mem_rss.mjs --sizes <file1> [file2...]
 */

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const MIB = 1024 * 1024;
const TIME_BIN = "/usr/bin/time";

export function roundNum(value, decimals = 3) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function bytesToMiB(bytes) {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return null;
  return roundNum(bytes / MIB, 2);
}

export function computeStats(rawSamples, decimals = 3) {
  if (!Array.isArray(rawSamples) || rawSamples.length === 0) {
    return { count: 0, min: null, p50: null, p95: null, p99: null, max: null, mean: null };
  }
  const sorted = rawSamples.filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (sorted.length === 0) {
    return { count: 0, min: null, p50: null, p95: null, p99: null, max: null, mean: null };
  }
  const pick = (p) => {
    if (p <= 0) return sorted[0];
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return roundNum(sorted[idx], decimals);
  };
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: sorted.length,
    min: pick(0),
    p50: pick(50),
    p95: pick(95),
    p99: pick(99),
    max: pick(100),
    mean: roundNum(sum / sorted.length, decimals)
  };
}

export function measureCompression(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  const rawBytes = buf.byteLength;
  const gzip9Bytes = zlib.gzipSync(buf, { level: 9 }).byteLength;
  const brotli11Bytes = zlib.brotliCompressSync(buf, {
    params: {
      [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
      [zlib.constants.BROTLI_PARAM_SIZE_HINT]: rawBytes
    }
  }).byteLength;
  return {
    rawBytes,
    gzip9Bytes,
    brotli11Bytes,
    gzip9Ratio: rawBytes > 0 ? roundNum(gzip9Bytes / rawBytes, 4) : 0,
    brotli11Ratio: rawBytes > 0 ? roundNum(brotli11Bytes / rawBytes, 4) : 0
  };
}

export function measureFileSizes(filePath) {
  const buf = fs.readFileSync(filePath);
  return {
    path: filePath,
    ...measureCompression(buf)
  };
}

export function parseDarwinTimeL(stderrText) {
  const text = String(stderrText || "");
  const num = (re) => {
    const m = text.match(re);
    return m ? Number(m[1]) : null;
  };
  const realMatch = text.match(/^\s*([\d.]+)\s+real\s+([\d.]+)\s+user\s+([\d.]+)\s+sys/m);
  const maxRssBytes = num(/(\d+)\s+maximum resident set size/);
  const peakFootprintBytes = num(/(\d+)\s+peak memory footprint/);
  return {
    profiler: "/usr/bin/time -l",
    realSec: realMatch ? Number(realMatch[1]) : null,
    userSec: realMatch ? Number(realMatch[2]) : null,
    sysSec: realMatch ? Number(realMatch[3]) : null,
    userMs: realMatch ? roundNum(Number(realMatch[2]) * 1000, 2) : null,
    sysMs: realMatch ? roundNum(Number(realMatch[3]) * 1000, 2) : null,
    maxRssBytes,
    maxRssMiB: bytesToMiB(maxRssBytes),
    peakFootprintBytes,
    peakFootprintMiB: bytesToMiB(peakFootprintBytes),
    swaps: num(/(\d+)\s+swaps/),
    pageReclaims: num(/(\d+)\s+page reclaims/),
    pageFaults: num(/(\d+)\s+page faults/),
    instructionsRetired: num(/(\d+)\s+instructions retired/),
    cyclesElapsed: num(/(\d+)\s+cycles elapsed/),
    voluntaryCtxSwitches: num(/(\d+)\s+voluntary context switches/),
    involuntaryCtxSwitches: num(/(\d+)\s+involuntary context switches/)
  };
}

function parseElapsedLinux(str) {
  const parts = String(str || "").trim().split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts.length === 1 ? parts[0] : null;
}

export function parseLinuxTimeV(stderrText) {
  const text = String(stderrText || "");
  const num = (re) => {
    const m = text.match(re);
    return m ? Number(m[1]) : null;
  };
  const elapsedMatch = text.match(/Elapsed \(wall clock\) time \(h:mm:ss or m:ss\):\s*([\d:.]+)/);
  const userSec = num(/User time \(seconds\):\s*([\d.]+)/);
  const sysSec = num(/System time \(seconds\):\s*([\d.]+)/);
  const maxRssKiB = num(/Maximum resident set size \(kbytes\):\s*(\d+)/);
  const maxRssBytes = maxRssKiB !== null ? maxRssKiB * 1024 : null;
  return {
    profiler: "/usr/bin/time -v",
    realSec: elapsedMatch ? parseElapsedLinux(elapsedMatch[1]) : null,
    userSec,
    sysSec,
    userMs: userSec !== null ? roundNum(userSec * 1000, 2) : null,
    sysMs: sysSec !== null ? roundNum(sysSec * 1000, 2) : null,
    maxRssBytes,
    maxRssMiB: bytesToMiB(maxRssBytes),
    peakFootprintBytes: null,
    peakFootprintMiB: null,
    swaps: num(/Swaps:\s*(\d+)/),
    pageReclaims: num(/Minor \(reclaiming a frame\) page faults:\s*(\d+)/),
    pageFaults: num(/Major \(requiring I\/O\) page faults:\s*(\d+)/),
    instructionsRetired: null,
    cyclesElapsed: null,
    voluntaryCtxSwitches: num(/Voluntary context switches:\s*(\d+)/),
    involuntaryCtxSwitches: num(/Involuntary context switches:\s*(\d+)/)
  };
}

export function runWithTimeRss(cmd, args = [], opts = {}) {
  const hasTime = fs.existsSync(TIME_BIN);
  const isDarwin = process.platform === "darwin";
  const isLinux = process.platform === "linux";
  const useTime = hasTime && (isDarwin || isLinux) && opts.disableTime !== true;
  const timeFlag = isDarwin ? "-l" : "-v";

  const execCmd = useTime ? TIME_BIN : cmd;
  const execArgs = useTime ? [timeFlag, cmd, ...args] : args;

  const t0 = performance.now();
  const res = spawnSync(execCmd, execArgs, {
    encoding: "utf8",
    cwd: opts.cwd || process.cwd(),
    env: opts.env || process.env,
    maxBuffer: opts.maxBuffer || 64 * 1024 * 1024,
    timeout: opts.timeoutMs || 120000
  });
  const wallMs = roundNum(performance.now() - t0, 2);
  if (res.error) {
    throw new Error(`Failed executing ${cmd}: ${res.error.message}`);
  }
  const timeMetrics = useTime
    ? (isDarwin ? parseDarwinTimeL(res.stderr) : parseLinuxTimeV(res.stderr))
    : {
        profiler: "none",
        realSec: roundNum(wallMs / 1000, 4),
        userSec: null,
        sysSec: null,
        userMs: null,
        sysMs: null,
        maxRssBytes: null,
        maxRssMiB: null,
        peakFootprintBytes: null,
        peakFootprintMiB: null,
        swaps: null,
        pageReclaims: null,
        pageFaults: null,
        instructionsRetired: null,
        cyclesElapsed: null,
        voluntaryCtxSwitches: null,
        involuntaryCtxSwitches: null
      };

  return {
    status: res.status ?? -1,
    signal: res.signal ?? null,
    wallMs,
    stdout: res.stdout || "",
    stderr: res.stderr || "",
    timeMetrics
  };
}

export function measureSubprocessStats(cmd, args = [], opts = {}) {
  const warmup = Number.isInteger(opts.warmup) && opts.warmup >= 0 ? opts.warmup : 1;
  const samplesCount = Number.isInteger(opts.samples) && opts.samples >= 1 ? opts.samples : 5;
  const allowNonZero = opts.allowNonZero === true;

  for (let w = 0; w < warmup; w++) {
    const wr = runWithTimeRss(cmd, args, opts);
    if (!allowNonZero && wr.status !== 0) {
      throw new Error(`Warmup failed (${cmd} exit ${wr.status}): ${wr.stdout}\n${wr.stderr}`);
    }
  }

  const runs = [];
  for (let i = 0; i < samplesCount; i++) {
    const r = runWithTimeRss(cmd, args, opts);
    if (!allowNonZero && r.status !== 0) {
      throw new Error(`Sample ${i} failed (${cmd} exit ${r.status}): ${r.stdout}\n${r.stderr}`);
    }
    runs.push(r);
  }

  const collect = (fn) => runs.map(fn).filter((v) => v !== null && Number.isFinite(v));
  const swapsVals = collect((r) => r.timeMetrics.swaps);
  return {
    warmup,
    sampleCount: samplesCount,
    profiler: runs[0]?.timeMetrics.profiler || "none",
    wallMs: computeStats(collect((r) => r.wallMs), 2),
    userMs: computeStats(collect((r) => r.timeMetrics.userMs), 2),
    sysMs: computeStats(collect((r) => r.timeMetrics.sysMs), 2),
    maxRssBytes: computeStats(collect((r) => r.timeMetrics.maxRssBytes), 0),
    maxRssMiB: computeStats(collect((r) => r.timeMetrics.maxRssMiB), 2),
    peakFootprintBytes: computeStats(collect((r) => r.timeMetrics.peakFootprintBytes), 0),
    peakFootprintMiB: computeStats(collect((r) => r.timeMetrics.peakFootprintMiB), 2),
    instructionsRetired: computeStats(collect((r) => r.timeMetrics.instructionsRetired), 0),
    cyclesElapsed: computeStats(collect((r) => r.timeMetrics.cyclesElapsed), 0),
    swapsMax: swapsVals.length > 0 ? Math.max(...swapsVals) : null,
    lastExitCode: runs[runs.length - 1]?.status ?? -1,
    lastStdout: runs[runs.length - 1]?.stdout ?? ""
  };
}

function isExecutable(p) {
  try {
    fs.accessSync(p, fs.constants.X_OK);
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

export function resolveAlienToolchain(rootDir = process.cwd()) {
  const home = os.homedir();
  let alienBin = "";
  const candidates = [];
  if (process.env.ALIEN) candidates.push(process.env.ALIEN);
  try {
    const found = execFileSync("which", ["alien"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    if (found) candidates.push(found);
  } catch {
    // not in PATH
  }
  candidates.push(
    path.join(home, ".alien", "bin", "alien"),
    path.join(home, ".cache", "alien-src", "build", "alien"),
    path.resolve(rootDir, "..", "alien", "build", "alien")
  );
  for (const c of candidates) {
    if (c && isExecutable(c)) {
      alienBin = c;
      break;
    }
  }
  if (!alienBin) return { alienBin: null, stdlibDir: null };

  let realBin = alienBin;
  try {
    realBin = fs.realpathSync(alienBin);
  } catch {
    // keep alienBin
  }
  const realDir = path.dirname(realBin);
  const libCandidates = [
    process.env.ALIEN_STDLIB || "",
    path.resolve(realDir, "..", "lib"),
    path.join(home, ".alien", "current", "lib"),
    path.join(home, ".alien", "lib"),
    path.join(home, ".cache", "alien-src", "lib")
  ];
  let stdlibDir = null;
  for (const d of libCandidates) {
    if (d && fs.existsSync(d) && fs.statSync(d).isDirectory()) {
      stdlibDir = d;
      break;
    }
  }
  return { alienBin, stdlibDir };
}

function parseCli(argv) {
  const opts = { warmup: 1, samples: 5, sizes: [], cmd: null, args: [] };
  let i = 0;
  while (i < argv.length) {
    const a = argv[i];
    if (a === "--") {
      opts.cmd = argv[i + 1] || null;
      opts.args = argv.slice(i + 2);
      break;
    } else if (a === "--warmup") {
      opts.warmup = Math.max(0, Number.parseInt(argv[++i], 10) || 0);
    } else if (a === "--samples") {
      opts.samples = Math.max(1, Number.parseInt(argv[++i], 10) || 1);
    } else if (a === "--sizes") {
      opts.sizes = argv.slice(i + 1);
      break;
    } else if (a === "--help" || a === "-h") {
      opts.help = true;
      break;
    } else {
      opts.cmd = a;
      opts.args = argv.slice(i + 1);
      break;
    }
    i++;
  }
  return opts;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const opts = parseCli(process.argv.slice(2));
  if (opts.help || (!opts.cmd && opts.sizes.length === 0)) {
    console.log("Usage:");
    console.log("  node tools/bench_mem_rss.mjs [--warmup 1] [--samples 5] -- <cmd> [args...]");
    console.log("  node tools/bench_mem_rss.mjs --sizes <file1> [file2...]");
    process.exit(opts.help ? 0 : 2);
  }
  if (opts.sizes.length > 0) {
    const out = opts.sizes.map((f) => measureFileSizes(f));
    console.log(JSON.stringify(out, null, 2));
  } else {
    const res = measureSubprocessStats(opts.cmd, opts.args, { warmup: opts.warmup, samples: opts.samples });
    const { lastStdout, ...summary } = res;
    console.log(JSON.stringify(summary, null, 2));
  }
}
