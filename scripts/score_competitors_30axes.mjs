#!/usr/bin/env node
/**
 * Deterministic 10-Competitor x 30 Multi-Level Weighted Axes Scorer & Validator.
 *
 * Exact integer math (matches Pure-Alien comic_weighted_scorer.aln):
 *   weightedSum          = sum_{i=1..30}(score_i * weight_bps_i)   // 0..1,000,000
 *   total_x100           = Math.floor(weightedSum / 100)           // 0..10,000 (0.00..100.00)
 *   level_score_x100     = Math.floor((levelWeightedSum * 100) / levelWeightBps)
 *   level_contrib_x100   = Math.floor(levelWeightedSum / 100)
 *
 * Flags:
 *   --json                  Print ranked JSON report
 *   --markdown              Print Markdown leaderboard + per-level + gaps table
 *   --refresh-evidence      Audit live repo metrics against AIKit-WORLD SI baseline
 *   --parity-wasm <path>    Parity-check against Pure-Alien comic_weighted_scorer WASM (when present)
 *   --sync-js               Inject validated matrix JSON between markers in site/benchmarks.js
 *   --check-sync            Fail closed if site/benchmarks.js embedded matrix drifts from JSON
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const MATRIX_PATH = path.join(ROOT, "benchmarks", "competitor_matrix_30axes.json");
const SITE_JS_PATH = path.join(ROOT, "site", "benchmarks.js");
const MARK_START = "/* MATRIX_DATA_START */";
const MARK_END = "/* MATRIX_DATA_END */";

const ARGS = process.argv.slice(2);
const FLAG_JSON = ARGS.includes("--json");
const FLAG_MD = ARGS.includes("--markdown");
const FLAG_REFRESH = ARGS.includes("--refresh-evidence");
const FLAG_SYNC_JS = ARGS.includes("--sync-js");
const FLAG_CHECK_SYNC = ARGS.includes("--check-sync");
const PARITY_IDX = ARGS.indexOf("--parity-wasm");
const PARITY_WASM = PARITY_IDX >= 0 ? ARGS[PARITY_IDX + 1] : null;

const USER_PATH_RE = /\/Users\/[A-Za-z0-9._-]+/;
const BAD_URL_RE = /(vertexaisearch\.cloud\.google\.com|localhost|127\.0\.0\.1)/i;

function fmtX100(val) {
  const neg = val < 0;
  const abs = Math.abs(val);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${neg ? "-" : ""}${whole}.${frac}`;
}

function validateUrl(urlStr, ctx, errors) {
  if (typeof urlStr !== "string" || !urlStr.startsWith("https://")) {
    errors.push(`${ctx}: invalid URL "${urlStr}" (must start with https://)`);
    return;
  }
  let parsed;
  try {
    parsed = new URL(urlStr);
  } catch {
    errors.push(`${ctx}: unparseable URL "${urlStr}"`);
    return;
  }
  if (!parsed.hostname || !parsed.hostname.includes(".")) {
    errors.push(`${ctx}: URL hostname invalid "${urlStr}"`);
  }
  if (BAD_URL_RE.test(urlStr)) {
    errors.push(`${ctx}: disallowed redirect/local URL "${urlStr}"`);
  }
}

export function validateMatrix(rawText, matrix) {
  const errors = [];
  if (USER_PATH_RE.test(rawText)) {
    errors.push("Matrix file leaks a local /Users/<name> path");
  }
  if (!matrix || typeof matrix !== "object") {
    return ["Matrix root must be a JSON object"];
  }
  if (!Array.isArray(matrix.levels) || matrix.levels.length !== 6) {
    errors.push(`Expected exactly 6 levels, got ${Array.isArray(matrix.levels) ? matrix.levels.length : "non-array"}`);
  }
  if (!Array.isArray(matrix.axes) || matrix.axes.length !== 30) {
    errors.push(`Expected exactly 30 axes, got ${Array.isArray(matrix.axes) ? matrix.axes.length : "non-array"}`);
  }
  if (!Array.isArray(matrix.competitors) || matrix.competitors.length !== 11) {
    errors.push(`Expected exactly 11 systems (10 competitors + AIKit-WORLD SI), got ${Array.isArray(matrix.competitors) ? matrix.competitors.length : "non-array"}`);
  }
  if (errors.length > 0) return errors;

  const levelMap = new Map();
  let levelWeightTotal = 0;
  for (const lv of matrix.levels) {
    if (!lv.id || levelMap.has(lv.id)) {
      errors.push(`Duplicate or missing level id: ${lv.id}`);
    }
    if (!Number.isInteger(lv.weightBps) || lv.weightBps <= 0) {
      errors.push(`Level ${lv.id}: weightBps must be a positive integer`);
    }
    if (!lv.nameEn || !lv.nameVi) {
      errors.push(`Level ${lv.id}: missing bilingual nameEn/nameVi`);
    }
    levelWeightTotal += lv.weightBps;
    levelMap.set(lv.id, { ...lv, axisCount: 0, axisWeightSum: 0 });
  }
  if (levelWeightTotal !== 10000) {
    errors.push(`Level weights must sum to 10000 bps, got ${levelWeightTotal}`);
  }

  const axisIds = new Set();
  let axisWeightTotal = 0;
  for (const ax of matrix.axes) {
    if (!ax.id || axisIds.has(ax.id)) {
      errors.push(`Duplicate or missing axis id: ${ax.id}`);
    }
    axisIds.add(ax.id);
    if (!levelMap.has(ax.levelId)) {
      errors.push(`Axis ${ax.id}: unknown levelId "${ax.levelId}"`);
    } else {
      const lv = levelMap.get(ax.levelId);
      lv.axisCount += 1;
      lv.axisWeightSum += ax.weightBps;
    }
    if (!Number.isInteger(ax.weightBps) || ax.weightBps <= 0) {
      errors.push(`Axis ${ax.id}: weightBps must be a positive integer`);
    }
    if (!ax.nameEn || !ax.nameVi || !ax.rubricEn || !ax.rubricVi) {
      errors.push(`Axis ${ax.id}: missing bilingual name/rubric`);
    }
    axisWeightTotal += ax.weightBps;
  }
  if (axisWeightTotal !== 10000) {
    errors.push(`Axis weights must sum to 10000 bps, got ${axisWeightTotal}`);
  }
  for (const [id, lv] of levelMap.entries()) {
    if (lv.axisCount !== 5) {
      errors.push(`Level ${id}: expected 5 axes, got ${lv.axisCount}`);
    }
    if (lv.axisWeightSum !== lv.weightBps) {
      errors.push(`Level ${id}: axis weights (${lv.axisWeightSum}) != level weightBps (${lv.weightBps})`);
    }
  }

  const compIds = new Set();
  let selfCount = 0;
  for (const comp of matrix.competitors) {
    if (!comp.id || compIds.has(comp.id)) {
      errors.push(`Duplicate or missing competitor id: ${comp.id}`);
    }
    compIds.add(comp.id);
    if (comp.isSelf === true) selfCount += 1;
    if (!comp.name || !comp.vendor || !comp.license || !comp.pricingSummary || !comp.status) {
      errors.push(`Competitor ${comp.id}: missing core metadata`);
    }
    if (!Array.isArray(comp.sources) || comp.sources.length === 0) {
      errors.push(`Competitor ${comp.id}: must have at least 1 source URL`);
    } else {
      for (const s of comp.sources) validateUrl(s, `${comp.id}.sources`, errors);
    }
    if (!comp.scores || typeof comp.scores !== "object") {
      errors.push(`Competitor ${comp.id}: missing scores object`);
      continue;
    }
    const keys = Object.keys(comp.scores);
    if (keys.length !== 30) {
      errors.push(`Competitor ${comp.id}: expected 30 axis scores, got ${keys.length}`);
    }
    for (const k of keys) {
      if (!axisIds.has(k)) {
        errors.push(`Competitor ${comp.id}: unknown axis key "${k}"`);
      }
    }
    for (const axId of axisIds) {
      const entry = comp.scores[axId];
      if (!entry || typeof entry !== "object") {
        errors.push(`Competitor ${comp.id} axis ${axId}: missing entry`);
        continue;
      }
      if (!Number.isInteger(entry.score) || entry.score < 0 || entry.score > 100) {
        errors.push(`Competitor ${comp.id} axis ${axId}: score must be integer 0..100, got ${entry.score}`);
      }
      if (typeof entry.rationale !== "string" || entry.rationale.trim().length < 12) {
        errors.push(`Competitor ${comp.id} axis ${axId}: rationale too short or missing`);
      }
      validateUrl(entry.url, `${comp.id}.${axId}`, errors);
    }
  }
  if (selfCount !== 1) {
    errors.push(`Expected exactly 1 system with isSelf=true, got ${selfCount}`);
  }
  return errors;
}

export function scoreMatrix(matrix) {
  const axesByLevel = new Map();
  for (const lv of matrix.levels) axesByLevel.set(lv.id, []);
  for (const ax of matrix.axes) axesByLevel.get(ax.levelId).push(ax);

  const results = matrix.competitors.map((comp) => {
    let weightedSum = 0;
    const levelResults = {};
    for (const lv of matrix.levels) {
      let lvSum = 0;
      for (const ax of axesByLevel.get(lv.id)) {
        const s = comp.scores[ax.id].score;
        lvSum += s * ax.weightBps;
      }
      weightedSum += lvSum;
      levelResults[lv.id] = {
        weightBps: lv.weightBps,
        weightedSum: lvSum,
        scoreX100: Math.floor((lvSum * 100) / lv.weightBps),
        contribX100: Math.floor(lvSum / 100)
      };
    }
    return {
      id: comp.id,
      name: comp.name,
      vendor: comp.vendor,
      status: comp.status,
      license: comp.license,
      isSelf: Boolean(comp.isSelf),
      weightedSum,
      totalX100: Math.floor(weightedSum / 100),
      levels: levelResults
    };
  });

  results.sort((a, b) => {
    if (b.totalX100 !== a.totalX100) return b.totalX100 - a.totalX100;
    if (b.weightedSum !== a.weightedSum) return b.weightedSum - a.weightedSum;
    return a.id.localeCompare(b.id);
  });

  results.forEach((r, idx) => {
    r.rank = idx + 1;
  });

  const self = matrix.competitors.find((c) => c.isSelf);
  const topOther = results.find((r) => !r.isSelf);
  const topOtherComp = matrix.competitors.find((c) => c.id === topOther.id);

  const deltasVsTop = matrix.axes.map((ax) => {
    const selfScore = self.scores[ax.id].score;
    const peerScore = topOtherComp.scores[ax.id].score;
    const diff = selfScore - peerScore;
    return {
      axisId: ax.id,
      levelId: ax.levelId,
      nameEn: ax.nameEn,
      weightBps: ax.weightBps,
      selfScore,
      peerScore,
      diff,
      weightedImpactX100: Math.trunc((diff * ax.weightBps) / 100)
    };
  });

  // Also compute largest absolute gaps vs best score achieved by any competitor per axis
  const gapsVsBestInClass = matrix.axes.map((ax) => {
    let bestScore = -1;
    let bestHolder = "";
    for (const c of matrix.competitors) {
      if (c.isSelf) continue;
      if (c.scores[ax.id].score > bestScore) {
        bestScore = c.scores[ax.id].score;
        bestHolder = c.name;
      }
    }
    const selfScore = self.scores[ax.id].score;
    const gap = bestScore - selfScore;
    return {
      axisId: ax.id,
      levelId: ax.levelId,
      nameEn: ax.nameEn,
      weightBps: ax.weightBps,
      selfScore,
      bestScore,
      bestHolder,
      gap,
      weightedUpsideBps: gap > 0 ? gap * ax.weightBps : 0
    };
  }).sort((a, b) => b.weightedUpsideBps - a.weightedUpsideBps);

  return {
    schemaVersion: matrix.schemaVersion,
    repoCommit: matrix.repoCommit,
    verifiedDate: matrix.verifiedDate,
    roundingRule: matrix.roundingRule,
    totalWeightBps: matrix.totalWeightBps,
    leaderboard: results,
    topCompetitor: topOther,
    topStrengthsVsTop: [...deltasVsTop].sort((a, b) => b.weightedImpactX100 - a.weightedImpactX100).slice(0, 6),
    topGapsVsTop: [...deltasVsTop].sort((a, b) => a.weightedImpactX100 - b.weightedImpactX100).slice(0, 6),
    topGapsVsBestInClass: gapsVsBestInClass.slice(0, 8)
  };
}

function collectLiveEvidence() {
  const out = {};
  const wasmPath = path.join(ROOT, "site", "aikit-world-si.wasm");
  if (fs.existsSync(wasmPath)) {
    const buf = fs.readFileSync(wasmPath);
    out.coreWasmRawBytes = buf.length;
    out.coreWasmGzip9Bytes = zlib.gzipSync(buf, { level: 9 }).length;
  }
  const candlePath = path.join(ROOT, "site", "runtimes", "candle", "alien_candle.wasm");
  if (fs.existsSync(candlePath)) {
    out.candleWasmRawBytes = fs.statSync(candlePath).size;
  }
  const opsPath = path.join(ROOT, "site", "runtimes", "studio-ops", "comic-studio-ops.wasm");
  if (fs.existsSync(opsPath)) {
    out.studioOpsWasmRawBytes = fs.statSync(opsPath).size;
  }
  const rasterPath = path.join(ROOT, "site", "runtimes", "raster", "comic-raster.wasm");
  if (fs.existsSync(rasterPath)) {
    out.rasterWasmRawBytes = fs.statSync(rasterPath).size;
  }
  const scorecardPath = path.join(ROOT, "site", "arcade", "scorecard.json");
  if (fs.existsSync(scorecardPath)) {
    const sc = JSON.parse(fs.readFileSync(scorecardPath, "utf8"));
    out.arcadeBalancedScore = sc.metrics?.BalancedArchitectureScore;
    out.arcadeSmells = sc.smells_total;
    out.arcadeCycles = sc.dependency_cycles;
    out.arcadeEntities = sc.num_entities;
  }
  const serverCardPath = path.join(ROOT, "site", ".well-known", "mcp", "server-card.json");
  if (fs.existsSync(serverCardPath)) {
    const card = JSON.parse(fs.readFileSync(serverCardPath, "utf8"));
    out.mcpToolCount = card.toolCount;
    out.mcpStateless = card.stateless;
  }
  const pitAfterPath = path.join(ROOT, "benchmarks", "pit_report_after.json");
  out.pitMutationReportPresent = fs.existsSync(pitAfterPath);
  if (out.pitMutationReportPresent) {
    const pit = JSON.parse(fs.readFileSync(pitAfterPath, "utf8"));
    out.pitMutationScore = pit.mutationScore ?? pit.summary?.mutationScore ?? null;
  }
  const benchDir = path.join(ROOT, "benchmarks");
  const perfFiles = fs.existsSync(benchDir) ? fs.readdirSync(benchDir).filter((f) => f.startsWith("perf_baseline_")) : [];
  out.perfBaselineFiles = perfFiles;
  const worldTestPath = path.join(ROOT, "tests", "world_test.aln");
  const opsTestPath = path.join(ROOT, "tests", "ops_leaf_test.aln");
  if (fs.existsSync(worldTestPath)) {
    out.worldTestChecks = (fs.readFileSync(worldTestPath, "utf8").match(/\(check\s+/g) || []).length;
  }
  if (fs.existsSync(opsTestPath)) {
    out.opsLeafTestChecks = (fs.readFileSync(opsTestPath, "utf8").match(/\(check\s+/g) || []).length;
  }
  return out;
}

function encodeWeightedPacket(matrix, comp) {
  const levelIdxById = new Map(matrix.levels.map((lv, i) => [lv.id, i]));
  const pkt = new Uint8Array(4 + matrix.axes.length * 4);
  const dv = new DataView(pkt.buffer);
  dv.setUint8(0, matrix.axes.length);
  dv.setUint8(1, matrix.levels.length);
  dv.setUint16(2, 0, true);
  matrix.axes.forEach((ax, i) => {
    const off = 4 + i * 4;
    dv.setUint8(off, comp.scores[ax.id].score);
    dv.setUint8(off + 1, levelIdxById.get(ax.levelId));
    dv.setUint16(off + 2, ax.weightBps, true);
  });
  return pkt;
}

async function runParityWasm(wasmPath, matrix, report) {
  if (!wasmPath || !fs.existsSync(wasmPath)) {
    throw new Error(`--parity-wasm file not found: ${wasmPath}`);
  }
  const bytes = fs.readFileSync(wasmPath);
  const mod = await WebAssembly.compile(bytes);
  const imports = WebAssembly.Module.imports(mod);
  if (imports.length !== 0) {
    throw new Error(`--parity-wasm requires 0-import WASM, got ${imports.length} imports`);
  }
  const { exports: e } = await WebAssembly.instantiate(mod, {});
  const totalFn = e.studio_ops_weighted_score_total_x100;
  const levelFn = e.studio_ops_weighted_score_level_x100;
  if (typeof totalFn !== "function" || typeof levelFn !== "function" || !e.memory) {
    throw new Error(`--parity-wasm missing studio_ops_weighted_score_{total,level}_x100 exports in ${wasmPath}`);
  }
  if (typeof e.alien_lib_init === "function" && Number(e.alien_lib_init()) !== 0) {
    throw new Error("alien_lib_init() returned non-zero");
  }
  const alloc = e.alien_wasm_alloc;
  const free = e.alien_wasm_free;
  if (typeof alloc !== "function" || typeof free !== "function") {
    throw new Error("--parity-wasm missing alien_wasm_alloc / alien_wasm_free");
  }

  let totalsChecked = 0;
  let levelsChecked = 0;
  for (const row of report.leaderboard) {
    const comp = matrix.competitors.find((c) => c.id === row.id);
    const pkt = encodeWeightedPacket(matrix, comp);
    const ptr = Number(alloc(pkt.byteLength)) >>> 0;
    if (!ptr) throw new Error("alien_wasm_alloc failed");
    try {
      new Uint8Array(e.memory.buffer, ptr, pkt.byteLength).set(pkt);
      const wasmTotal = Number(totalFn(ptr, pkt.byteLength));
      if (wasmTotal !== row.totalX100) {
        throw new Error(`TOTAL PARITY MISMATCH on ${row.id}: WASM=${wasmTotal} JS=${row.totalX100}`);
      }
      totalsChecked += 1;
      for (let li = 0; li < matrix.levels.length; li++) {
        const lvId = matrix.levels[li].id;
        const wasmLv = Number(levelFn(ptr, pkt.byteLength, li));
        const jsLv = row.levels[lvId].scoreX100;
        if (wasmLv !== jsLv) {
          throw new Error(`LEVEL PARITY MISMATCH on ${row.id}.${lvId}: WASM=${wasmLv} JS=${jsLv}`);
        }
        levelsChecked += 1;
      }
    } finally {
      free(ptr, pkt.byteLength);
    }
  }
  // Negative check: corrupt weight sum must return -5
  const badPkt = encodeWeightedPacket(matrix, matrix.competitors[0]);
  const badDv = new DataView(badPkt.buffer);
  badDv.setUint16(4 + 2, badDv.getUint16(4 + 2, true) + 1, true);
  const badPtr = Number(alloc(badPkt.byteLength)) >>> 0;
  let negRc = 0;
  try {
    new Uint8Array(e.memory.buffer, badPtr, badPkt.byteLength).set(badPkt);
    negRc = Number(totalFn(badPtr, badPkt.byteLength));
  } finally {
    free(badPtr, badPkt.byteLength);
  }
  if (negRc !== -5) {
    throw new Error(`Expected WASM error -5 for weight sum != 10000, got ${negRc}`);
  }
  console.log(`[PARITY] PASS | ${totalsChecked}/11 totals + ${levelsChecked}/66 levels bit-exact vs Pure-Alien WASM (0 imports, bad-weight rc=${negRc})`);
  return { matched: true, totalsChecked, levelsChecked, negRc };
}

function renderMarkdown(matrix, report) {
  const lines = [];
  lines.push("| Rank | System | Status | L0 (14%) | L1 (16%) | L2 (18%) | L3 (18%) | L4 (20%) | L5 (14%) | Total / 100 | Delta vs #1 |");
  lines.push("| ---: | :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
  const topTotal = report.leaderboard[0].totalX100;
  for (const r of report.leaderboard) {
    const delta = r.totalX100 - topTotal;
    const statusLabel = r.status === "sunset-pivoted" ? "Sunset Aug 2026" : "Active";
    const nameCell = r.isSelf ? `**${r.name}**` : r.name;
    const totalCell = r.isSelf ? `**${fmtX100(r.totalX100)}**` : fmtX100(r.totalX100);
    lines.push(
      `| ${r.rank} | ${nameCell} | ${statusLabel} | ${fmtX100(r.levels.L0.scoreX100)} | ${fmtX100(r.levels.L1.scoreX100)} | ${fmtX100(r.levels.L2.scoreX100)} | ${fmtX100(r.levels.L3.scoreX100)} | ${fmtX100(r.levels.L4.scoreX100)} | ${fmtX100(r.levels.L5.scoreX100)} | ${totalCell} | ${delta === 0 ? "0.00" : fmtX100(delta)} |`
    );
  }
  lines.push("");
  lines.push(`**Top strengths vs #1 competitor (${report.topCompetitor.name}):**`);
  for (const s of report.topStrengthsVsTop) {
    lines.push(`- \`${s.axisId}\` ${s.nameEn}: **${s.selfScore}** vs ${s.peerScore} (\`+${s.diff}\` pts, \`+${fmtX100(s.weightedImpactX100)}\` weighted)`);
  }
  lines.push("");
  lines.push(`**Top gaps vs #1 competitor (${report.topCompetitor.name}):**`);
  for (const g of report.topGapsVsTop) {
    lines.push(`- \`${g.axisId}\` ${g.nameEn}: **${g.selfScore}** vs ${g.peerScore} (\`${g.diff}\` pts, \`${fmtX100(g.weightedImpactX100)}\` weighted)`);
  }
  lines.push("");
  lines.push("**Highest weighted upside gaps vs best-in-class peer:**");
  for (const g of report.topGapsVsBestInClass.slice(0, 6)) {
    lines.push(`- \`${g.axisId}\` ${g.nameEn} (\`${g.weightBps} bps\`): **${g.selfScore}** vs ${g.bestScore} (${g.bestHolder}) — upside \`+${fmtX100(Math.floor(g.weightedUpsideBps / 100))}\` total pts`);
  }
  return lines.join("\n");
}

function renderTextTable(matrix, report) {
  const lines = [];
  lines.push(`AIKit-WORLD SI 10x30 Weighted Benchmark (${matrix.repoCommit}, verified ${matrix.verifiedDate})`);
  lines.push(`Formula: ${matrix.roundingRule} | Total Weight: ${matrix.totalWeightBps} bps (100.00%)`);
  lines.push("─".repeat(118));
  lines.push(
    "Rank  System                           Status        L0     L1     L2     L3     L4     L5    Total   vsTop"
  );
  lines.push("─".repeat(118));
  const top = report.leaderboard[0].totalX100;
  for (const r of report.leaderboard) {
    const pad = (s, n) => String(s).padEnd(n, " ");
    const rpad = (s, n) => String(s).padStart(n, " ");
    const st = r.status === "sunset-pivoted" ? "sunset-2026" : "active";
    const diff = r.totalX100 - top;
    lines.push(
      `${rpad(r.rank, 4)}  ${pad(r.name.slice(0, 31), 31)}  ${pad(st, 11)} ${rpad(fmtX100(r.levels.L0.scoreX100), 6)} ${rpad(fmtX100(r.levels.L1.scoreX100), 6)} ${rpad(fmtX100(r.levels.L2.scoreX100), 6)} ${rpad(fmtX100(r.levels.L3.scoreX100), 6)} ${rpad(fmtX100(r.levels.L4.scoreX100), 6)} ${rpad(fmtX100(r.levels.L5.scoreX100), 6)}  ${rpad(fmtX100(r.totalX100), 6)}  ${rpad(diff === 0 ? "0.00" : fmtX100(diff), 6)}`
    );
  }
  lines.push("─".repeat(118));
  lines.push(`Top Strengths vs #1 Competitor (${report.topCompetitor.name}):`);
  for (const s of report.topStrengthsVsTop.slice(0, 5)) {
    lines.push(`  + ${s.axisId} ${s.nameEn}: ${s.selfScore} vs ${s.peerScore} (${s.diff >= 0 ? "+" : ""}${s.diff} pts, weighted ${s.weightedImpactX100 >= 0 ? "+" : ""}${fmtX100(s.weightedImpactX100)})`);
  }
  lines.push(`Top Gaps vs #1 Competitor (${report.topCompetitor.name}):`);
  for (const g of report.topGapsVsTop.slice(0, 5)) {
    lines.push(`  - ${g.axisId} ${g.nameEn}: ${g.selfScore} vs ${g.peerScore} (${g.diff} pts, weighted ${fmtX100(g.weightedImpactX100)})`);
  }
  lines.push("Largest Weighted Upside vs Best-in-Class:");
  for (const g of report.topGapsVsBestInClass.slice(0, 5)) {
    lines.push(`  ! ${g.axisId} ${g.nameEn} (${g.weightBps} bps): ${g.selfScore} vs ${g.bestScore} (${g.bestHolder}) -> +${fmtX100(Math.floor(g.weightedUpsideBps / 100))} pts`);
  }
  return lines.join("\n");
}

function buildEmbeddedBlock(matrix) {
  return `${MARK_START}\nconst MATRIX_DATA = ${JSON.stringify(matrix)};\n${MARK_END}`;
}

function syncOrCheckSiteJs(matrix, writeMode) {
  if (!fs.existsSync(SITE_JS_PATH)) {
    throw new Error(`Missing ${SITE_JS_PATH}`);
  }
  const src = fs.readFileSync(SITE_JS_PATH, "utf8");
  const startIdx = src.indexOf(MARK_START);
  const endIdx = src.indexOf(MARK_END);
  if (startIdx < 0 || endIdx < 0 || endIdx <= startIdx) {
    throw new Error(`site/benchmarks.js missing ${MARK_START} ... ${MARK_END} markers`);
  }
  const expectedBlock = buildEmbeddedBlock(matrix);
  const currentBlock = src.slice(startIdx, endIdx + MARK_END.length);
  if (writeMode) {
    const updated = src.slice(0, startIdx) + expectedBlock + src.slice(endIdx + MARK_END.length);
    fs.writeFileSync(SITE_JS_PATH, updated, "utf8");
    console.log(`[SYNC] Updated embedded MATRIX_DATA in site/benchmarks.js (${expectedBlock.length} bytes)`);
    return true;
  }
  if (currentBlock !== expectedBlock) {
    console.error("[SYNC] FAIL: site/benchmarks.js embedded MATRIX_DATA drifted from benchmarks/competitor_matrix_30axes.json. Run: node scripts/score_competitors_30axes.mjs --sync-js");
    return false;
  }
  console.log("[SYNC] PASS | site/benchmarks.js matches benchmarks/competitor_matrix_30axes.json byte-exactly");
  return true;
}

async function main() {
  const rawText = fs.readFileSync(MATRIX_PATH, "utf8");
  const matrix = JSON.parse(rawText);
  const errors = validateMatrix(rawText, matrix);
  if (errors.length > 0) {
    console.error(`[FAIL] Matrix invariant violations (${errors.length}):`);
    for (const err of errors) console.error("  -", err);
    process.exit(1);
  }

  const report = scoreMatrix(matrix);

  if (FLAG_SYNC_JS) {
    syncOrCheckSiteJs(matrix, true);
  }
  if (FLAG_CHECK_SYNC) {
    if (!syncOrCheckSiteJs(matrix, false)) process.exit(1);
  }
  if (PARITY_WASM) {
    await runParityWasm(PARITY_WASM, matrix, report);
  }
  if (FLAG_REFRESH) {
    const evidence = collectLiveEvidence();
    console.log("[EVIDENCE] Live repo telemetry:", JSON.stringify(evidence, null, 2));
    if (evidence.pitMutationReportPresent) {
      console.log("[EVIDENCE] NOTE: benchmarks/pit_report_after.json detected — review L1-5 mutation testing score for upgrade!");
    } else {
      console.log("[EVIDENCE] NOTE: No pit_report_after.json present yet — L1-5 stays honestly anchored at bc1e5ca.");
    }
  }

  if (FLAG_JSON) {
    console.log(JSON.stringify(report, null, 2));
  } else if (FLAG_MD) {
    console.log(renderMarkdown(matrix, report));
  } else if (!FLAG_SYNC_JS && !FLAG_CHECK_SYNC) {
    console.log(renderTextTable(matrix, report));
  } else {
    console.log(`[PASS] Validated 6 levels, 30 axes (10000 bps), 11 systems, 330 cited entries. #1: ${report.leaderboard[0].name} (${fmtX100(report.leaderboard[0].totalX100)}/100)`);
  }
}

let isMain = false;
if (process.argv[1]) {
  try {
    isMain = fs.realpathSync(process.argv[1]) === fs.realpathSync(__filename);
  } catch {
    isMain = path.resolve(process.argv[1]) === __filename;
  }
}
if (isMain) {
  main().catch((err) => {
    console.error("[FATAL]", err.message || err);
    process.exit(1);
  });
}
