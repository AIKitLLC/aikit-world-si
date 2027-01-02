#!/usr/bin/env node
/**
 * Deterministic Wave 4 10-Competitor x 30 Multi-Level Weighted Axes Scorer & Validator.
 * Anchored to AIKitLLC/lumilink-be#8033 Core Principles v1.0.
 *
 * Exact integer math (matches Pure-Alien wasm/ops/core_doctrine_gate.aln):
 *   weightedSum          = sum_{i=1..30}(score_i * weight_bps_i)   // 0..1,000,000
 *   total_x100           = Math.floor(weightedSum / 100)           // 0..10,000 (0.00..100.00)
 *   level_score_x100     = Math.floor((levelWeightedSum * 100) / levelWeightBps)
 *   ice_x100             = Math.floor((impact * confidence * 100) / effort)
 *
 * Flags:
 *   --json                  Print full structured JSON report
 *   --markdown              Print Markdown leaderboards (Balanced + Craft-Heavy) + 30 Add-Ons
 *   --parity-bin <path>     Path to compiled build/core-doctrine-cli binary
 *   --strict                Fail closed if parity binary missing or any parity/anti-inflation check fails
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const MATRIX_PATH = path.join(ROOT, "benchmarks", "competitor_matrix_wave4_30axes.json");
const WAVE3_PATH = path.join(ROOT, "benchmarks", "competitor_matrix_30axes.json");
const DEFAULT_PARITY_BIN = path.join(ROOT, "build", "core-doctrine-cli");

const ARGS = process.argv.slice(2);
const FLAG_JSON = ARGS.includes("--json");
const FLAG_MD = ARGS.includes("--markdown");
const FLAG_STRICT = ARGS.includes("--strict");
const PARITY_IDX = ARGS.indexOf("--parity-bin");
const PARITY_BIN = PARITY_IDX >= 0 ? path.resolve(ARGS[PARITY_IDX + 1]) : DEFAULT_PARITY_BIN;

const LEAK_RE = /(\/Users\/[A-Za-z0-9._-]+|ghp_[A-Za-z0-9]+|github_pat_[A-Za-z0-9_]+|sk-[A-Za-z0-9_-]{16,}|AIza[A-Za-z0-9_-]{20,})/;
const BAD_URL_RE = /(vertexaisearch\.cloud\.google\.com|localhost|127\.0\.0\.1)/i;

// Craft-Heavy preset: L4=55%, L5=25%, L0..L3=5% each (exact sum = 10000 bps).
export const CRAFT_HEAVY_LEVEL_WEIGHTS_BPS = {
  L0: 500,
  L1: 500,
  L2: 500,
  L3: 500,
  L4: 5500,
  L5: 2500
};

function fmtX100(val) {
  const neg = val < 0;
  const abs = Math.abs(val);
  return `${neg ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

function validateUrl(urlStr, ctx, errors) {
  if (typeof urlStr !== "string" || !urlStr.startsWith("https://")) {
    errors.push(`${ctx}: invalid URL "${urlStr}" (must start with https://)`);
    return;
  }
  try {
    const parsed = new URL(urlStr);
    if (!parsed.hostname || !parsed.hostname.includes(".")) {
      errors.push(`${ctx}: invalid URL hostname "${urlStr}"`);
    }
  } catch {
    errors.push(`${ctx}: unparseable URL "${urlStr}"`);
    return;
  }
  if (BAD_URL_RE.test(urlStr)) {
    errors.push(`${ctx}: disallowed redirect/local URL "${urlStr}"`);
  }
}

export function validateWave4Matrix(rawText, matrix, wave3Ids = new Set()) {
  const errors = [];
  if (LEAK_RE.test(rawText)) {
    errors.push("Matrix file leaks a local /Users/<name> path or token prefix");
  }
  if (!matrix || typeof matrix !== "object") {
    return ["Matrix root must be a JSON object"];
  }
  if (!String(matrix.doctrineRef || "").includes("8033")) {
    errors.push("doctrineRef must reference AIKitLLC/lumilink-be#8033");
  }
  if (!Array.isArray(matrix.levels) || matrix.levels.length !== 6) {
    errors.push(`Expected 6 levels, got ${Array.isArray(matrix.levels) ? matrix.levels.length : "non-array"}`);
  }
  if (!Array.isArray(matrix.axes) || matrix.axes.length !== 30) {
    errors.push(`Expected 30 axes, got ${Array.isArray(matrix.axes) ? matrix.axes.length : "non-array"}`);
  }
  if (!Array.isArray(matrix.competitors) || matrix.competitors.length !== 11) {
    errors.push(`Expected 11 systems (10 new competitors + AIKit), got ${Array.isArray(matrix.competitors) ? matrix.competitors.length : "non-array"}`);
  }
  if (!Array.isArray(matrix.addons) || matrix.addons.length !== 30) {
    errors.push(`Expected exactly 30 add-ons (3 per competitor), got ${Array.isArray(matrix.addons) ? matrix.addons.length : "non-array"}`);
  }
  if (errors.length > 0) return errors;

  const levelMap = new Map();
  let levelWeightTotal = 0;
  for (const lv of matrix.levels) {
    if (!lv.id || levelMap.has(lv.id)) errors.push(`Duplicate or missing level id: ${lv.id}`);
    if (!Number.isInteger(lv.weightBps) || lv.weightBps <= 0) errors.push(`Level ${lv.id}: weightBps must be positive integer`);
    if (!lv.nameEn || !lv.nameVi) errors.push(`Level ${lv.id}: missing bilingual nameEn/nameVi`);
    levelWeightTotal += lv.weightBps;
    levelMap.set(lv.id, { ...lv, axisCount: 0, axisWeightSum: 0 });
  }
  if (levelWeightTotal !== 10000) {
    errors.push(`Level weights must sum to 10000 bps, got ${levelWeightTotal}`);
  }

  const axisIds = new Set();
  let axisWeightTotal = 0;
  for (const ax of matrix.axes) {
    if (!ax.id || axisIds.has(ax.id)) errors.push(`Duplicate or missing axis id: ${ax.id}`);
    axisIds.add(ax.id);
    if (!levelMap.has(ax.levelId)) {
      errors.push(`Axis ${ax.id}: unknown levelId "${ax.levelId}"`);
    } else {
      const lv = levelMap.get(ax.levelId);
      lv.axisCount += 1;
      lv.axisWeightSum += ax.weightBps;
    }
    if (!Number.isInteger(ax.weightBps) || ax.weightBps <= 0) errors.push(`Axis ${ax.id}: weightBps must be positive integer`);
    if (!ax.nameEn || !ax.nameVi || !ax.rubricEn || !ax.rubricVi) errors.push(`Axis ${ax.id}: missing bilingual name/rubric`);
    axisWeightTotal += ax.weightBps;
  }
  if (axisWeightTotal !== 10000) {
    errors.push(`Axis weights must sum to 10000 bps, got ${axisWeightTotal}`);
  }
  for (const [id, lv] of levelMap.entries()) {
    if (lv.axisCount !== 5) errors.push(`Level ${id}: expected 5 axes, got ${lv.axisCount}`);
    if (lv.axisWeightSum !== lv.weightBps) errors.push(`Level ${id}: axis weights (${lv.axisWeightSum}) != level weightBps (${lv.weightBps})`);
  }

  const compIds = new Set();
  const nonSelfIds = new Set();
  let selfCount = 0;
  for (const comp of matrix.competitors) {
    if (!comp.id || compIds.has(comp.id)) errors.push(`Duplicate or missing competitor id: ${comp.id}`);
    compIds.add(comp.id);
    if (comp.isSelf === true) {
      selfCount += 1;
    } else {
      nonSelfIds.add(comp.id);
      if (wave3Ids.has(comp.id)) {
        errors.push(`Competitor ${comp.id} duplicates a Wave 3 competitor; Wave 4 must be 10 NEW competitors`);
      }
    }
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
    if (keys.length !== 30) errors.push(`Competitor ${comp.id}: expected 30 scores, got ${keys.length}`);
    for (const k of keys) {
      if (!axisIds.has(k)) errors.push(`Competitor ${comp.id}: unknown axis key "${k}"`);
    }
    for (const axId of axisIds) {
      const entry = comp.scores[axId];
      if (!entry || typeof entry !== "object") {
        errors.push(`Competitor ${comp.id}.${axId}: missing entry`);
        continue;
      }
      if (!Number.isInteger(entry.score) || entry.score < 0 || entry.score > 100) {
        errors.push(`Competitor ${comp.id}.${axId}: score must be integer 0..100, got ${entry.score}`);
      }
      if (typeof entry.rationale !== "string" || entry.rationale.trim().length < 12) {
        errors.push(`Competitor ${comp.id}.${axId}: rationale too short`);
      }
      validateUrl(entry.url, `${comp.id}.${axId}`, errors);
    }
  }
  if (selfCount !== 1) errors.push(`Expected exactly 1 isSelf=true system, got ${selfCount}`);

  // Validate exactly 30 add-ons (3 per non-self competitor)
  const addonIds = new Set();
  const addonCountByComp = new Map();
  for (const id of nonSelfIds) addonCountByComp.set(id, 0);
  for (const ad of matrix.addons) {
    if (!ad.id || addonIds.has(ad.id)) errors.push(`Duplicate or missing addon id: ${ad.id}`);
    addonIds.add(ad.id);
    if (!nonSelfIds.has(ad.competitorId)) {
      errors.push(`Addon ${ad.id}: unknown or self competitorId "${ad.competitorId}"`);
    } else {
      addonCountByComp.set(ad.competitorId, addonCountByComp.get(ad.competitorId) + 1);
    }
    for (const k of ["impact", "confidence", "effort"]) {
      if (!Number.isInteger(ad[k]) || ad[k] < 1 || ad[k] > 5) {
        errors.push(`Addon ${ad.id}: ${k} must be integer 1..5, got ${ad[k]}`);
      }
    }
    if (Number.isInteger(ad.impact) && Number.isInteger(ad.confidence) && Number.isInteger(ad.effort)) {
      const expectedIce = Math.floor((ad.impact * ad.confidence * 100) / ad.effort);
      if (ad.iceX100 !== expectedIce) {
        errors.push(`Addon ${ad.id}: iceX100 (${ad.iceX100}) != floor(${ad.impact}*${ad.confidence}*100/${ad.effort}) = ${expectedIce}`);
      }
    }
    if (!ad.titleEn || !ad.titleVi || !ad.targetRepo || !ad.targetModule || !ad.whyEn) {
      errors.push(`Addon ${ad.id}: missing required blueprint fields`);
    }
    validateUrl(ad.sourceUrl, `addon.${ad.id}`, errors);
  }
  for (const [cid, count] of addonCountByComp.entries()) {
    if (count !== 3) errors.push(`Competitor ${cid}: expected exactly 3 add-ons, got ${count}`);
  }
  return errors;
}

function buildCraftHeavyWeights(matrix) {
  const weights = {};
  const byLv = new Map();
  for (const ax of matrix.axes) {
    if (!byLv.has(ax.levelId)) byLv.set(ax.levelId, []);
    byLv.get(ax.levelId).push(ax);
  }
  let total = 0;
  for (const lv of matrix.levels) {
    const target = CRAFT_HEAVY_LEVEL_WEIGHTS_BPS[lv.id];
    const axs = byLv.get(lv.id);
    const each = Math.floor(target / axs.length);
    let rem = target - each * axs.length;
    for (const ax of axs) {
      const w = each + (rem > 0 ? 1 : 0);
      if (rem > 0) rem -= 1;
      weights[ax.id] = w;
      total += w;
    }
  }
  if (total !== 10000) throw new Error(`Craft-Heavy weights summed to ${total}, expected 10000`);
  return weights;
}

export function scoreMatrixWithWeights(matrix, weightByAxisId) {
  const axesByLevel = new Map();
  for (const lv of matrix.levels) axesByLevel.set(lv.id, []);
  for (const ax of matrix.axes) axesByLevel.get(ax.levelId).push(ax);

  const results = matrix.competitors.map((comp) => {
    let weightedSum = 0;
    const levels = {};
    for (const lv of matrix.levels) {
      let lvSum = 0;
      let lvWeight = 0;
      for (const ax of axesByLevel.get(lv.id)) {
        const w = weightByAxisId[ax.id];
        lvSum += comp.scores[ax.id].score * w;
        lvWeight += w;
      }
      weightedSum += lvSum;
      levels[lv.id] = {
        weightBps: lvWeight,
        weightedSum: lvSum,
        scoreX100: Math.floor((lvSum * 100) / lvWeight),
        contribX100: Math.floor(lvSum / 100)
      };
    }
    return {
      id: comp.id,
      name: comp.name,
      vendor: comp.vendor,
      category: comp.category,
      status: comp.status,
      license: comp.license,
      isSelf: Boolean(comp.isSelf),
      weightedSum,
      totalX100: Math.floor(weightedSum / 100),
      levels
    };
  });

  results.sort((a, b) => {
    if (b.totalX100 !== a.totalX100) return b.totalX100 - a.totalX100;
    if (b.weightedSum !== a.weightedSum) return b.weightedSum - a.weightedSum;
    return a.id.localeCompare(b.id);
  });
  results.forEach((r, idx) => { r.rank = idx + 1; });
  return results;
}

function encodePacketHex(matrix, comp, weightByAxisId) {
  const lvIdx = new Map(matrix.levels.map((lv, i) => [lv.id, i]));
  const buf = Buffer.alloc(4 + matrix.axes.length * 4);
  buf.writeUInt8(matrix.axes.length, 0);
  buf.writeUInt8(matrix.levels.length, 1);
  buf.writeUInt16LE(0, 2);
  matrix.axes.forEach((ax, i) => {
    const off = 4 + i * 4;
    buf.writeUInt8(comp.scores[ax.id].score, off);
    buf.writeUInt8(lvIdx.get(ax.levelId), off + 1);
    buf.writeUInt16LE(weightByAxisId[ax.id], off + 2);
  });
  return buf.toString("hex");
}

function runAlienParity(binPath, matrix, balancedRows, balancedWeights) {
  if (!fs.existsSync(binPath)) {
    throw new Error(`Parity binary not found: ${binPath}`);
  }
  let systemsChecked = 0;
  let levelsChecked = 0;
  for (const row of balancedRows) {
    const comp = matrix.competitors.find((c) => c.id === row.id);
    const hex = encodePacketHex(matrix, comp, balancedWeights);
    const out = execFileSync(binPath, ["packet", hex], { encoding: "utf8" }).trim();
    const parsed = JSON.parse(out);
    if (!parsed.valid) throw new Error(`Alien parity rejected valid packet for ${row.id}: ${out}`);
    if (parsed.total_x100 !== row.totalX100) {
      throw new Error(`TOTAL PARITY MISMATCH on ${row.id}: alien=${parsed.total_x100} js=${row.totalX100}`);
    }
    if (parsed.weighted_sum !== row.weightedSum) {
      throw new Error(`WEIGHTED SUM MISMATCH on ${row.id}: alien=${parsed.weighted_sum} js=${row.weightedSum}`);
    }
    for (let li = 0; li < matrix.levels.length; li++) {
      const lvId = matrix.levels[li].id;
      if (parsed.levels[li].score_x100 !== row.levels[lvId].scoreX100) {
        throw new Error(`LEVEL PARITY MISMATCH on ${row.id}.${lvId}: alien=${parsed.levels[li].score_x100} js=${row.levels[lvId].scoreX100}`);
      }
      levelsChecked += 1;
    }
    systemsChecked += 1;
  }

  let iceChecked = 0;
  for (const ad of matrix.addons) {
    const out = execFileSync(binPath, ["ice", String(ad.impact), String(ad.confidence), String(ad.effort)], { encoding: "utf8" }).trim();
    if (Number(out) !== ad.iceX100) {
      throw new Error(`ICE PARITY MISMATCH on ${ad.id}: alien=${out} js=${ad.iceX100}`);
    }
    iceChecked += 1;
  }

  // Negative packet test: corrupt weight sum by +1 -> must return error_code -5
  const badBuf = Buffer.from(encodePacketHex(matrix, matrix.competitors[0], balancedWeights), "hex");
  badBuf.writeUInt16LE(badBuf.readUInt16LE(6) + 1, 6);
  const badOut = JSON.parse(execFileSync(binPath, ["packet", badBuf.toString("hex")], { encoding: "utf8" }).trim());
  if (badOut.valid !== false || badOut.error_code !== -5) {
    throw new Error(`Expected alien error_code -5 on bad weights, got ${JSON.stringify(badOut)}`);
  }

  // Anti-inflation check via Pure-Alien binary
  const selfRow = balancedRows.find((r) => r.isSelf);
  const bestPeerL4 = Math.max(...balancedRows.filter((r) => !r.isSelf).map((r) => r.levels.L4.scoreX100));
  const aiOk = execFileSync(
    binPath,
    ["anti-inflation", String(selfRow.levels.L4.scoreX100), String(bestPeerL4), String(selfRow.totalX100)],
    { encoding: "utf8" }
  ).trim();
  if (aiOk !== "true") {
    throw new Error(`Anti-inflation check failed: self L4=${selfRow.levels.L4.scoreX100}, bestPeer L4=${bestPeerL4}`);
  }

  return { matched: true, systemsChecked, levelsChecked, iceChecked, negErrorCode: badOut.error_code, antiInflationOk: true };
}

function renderMarkdownTable(rows, weightLabel) {
  const lines = [];
  lines.push(`| Rank | System | Category | L0 | L1 | L2 | L3 | L4 (Craft) | L5 | Total / 100 | Delta vs #1 |`);
  lines.push(`| ---: | :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |`);
  const top = rows[0].totalX100;
  for (const r of rows) {
    const nm = r.isSelf ? `**${r.name}**` : r.name;
    const tot = r.isSelf ? `**${fmtX100(r.totalX100)}**` : fmtX100(r.totalX100);
    const d = r.totalX100 - top;
    lines.push(
      `| ${r.rank} | ${nm} | ${r.category} | ${fmtX100(r.levels.L0.scoreX100)} | ${fmtX100(r.levels.L1.scoreX100)} | ${fmtX100(r.levels.L2.scoreX100)} | ${fmtX100(r.levels.L3.scoreX100)} | ${fmtX100(r.levels.L4.scoreX100)} | ${fmtX100(r.levels.L5.scoreX100)} | ${tot} | ${d === 0 ? "0.00" : fmtX100(d)} |`
    );
  }
  lines.push(`\n*Preset: ${weightLabel}*`);
  return lines.join("\n");
}

function renderAddonsMarkdown(matrix) {
  const compById = new Map(matrix.competitors.map((c) => [c.id, c.name]));
  const sorted = [...matrix.addons].sort((a, b) => b.iceX100 - a.iceX100 || a.id.localeCompare(b.id));
  const lines = [
    "| # | ID | Competitor | Feature Add-On (EN / VI) | I | C | E | Score (I×C/E) | Target Repo & Pure-Alien Module |",
    "| ---: | :--- | :--- | :--- | ---: | ---: | ---: | ---: | :--- |"
  ];
  sorted.forEach((ad, i) => {
    lines.push(
      `| ${i + 1} | \`${ad.id}\` | ${compById.get(ad.competitorId)} | **${ad.titleEn}**<br>${ad.titleVi} | ${ad.impact} | ${ad.confidence} | ${ad.effort} | **${fmtX100(ad.iceX100)}** | \`${ad.targetRepo}\` · \`${ad.targetModule}\` |`
    );
  });
  return lines.join("\n");
}

function main() {
  const rawText = fs.readFileSync(MATRIX_PATH, "utf8");
  const matrix = JSON.parse(rawText);
  let wave3Ids = new Set();
  if (fs.existsSync(WAVE3_PATH)) {
    const w3 = JSON.parse(fs.readFileSync(WAVE3_PATH, "utf8"));
    wave3Ids = new Set((w3.competitors || []).filter((c) => !c.isSelf).map((c) => c.id));
  }

  const errors = validateWave4Matrix(rawText, matrix, wave3Ids);
  if (errors.length > 0) {
    console.error(`[FAIL] Wave 4 matrix invariant violations (${errors.length}):`);
    for (const e of errors) console.error("  -", e);
    process.exit(1);
  }

  const balancedWeights = Object.fromEntries(matrix.axes.map((ax) => [ax.id, ax.weightBps]));
  const craftHeavyWeights = buildCraftHeavyWeights(matrix);
  const balanced = scoreMatrixWithWeights(matrix, balancedWeights);
  const craftHeavy = scoreMatrixWithWeights(matrix, craftHeavyWeights);

  // SKY anti-inflation invariant: self MUST NOT be #1 under Craft-Heavy
  const selfCraftRank = craftHeavy.find((r) => r.isSelf).rank;
  if (selfCraftRank === 1) {
    console.error("[FAIL] Anti-inflation breach: AIKit cannot be #1 under Craft-Heavy weights!");
    process.exit(1);
  }

  let parity = null;
  if (fs.existsSync(PARITY_BIN)) {
    parity = runAlienParity(PARITY_BIN, matrix, balanced, balancedWeights);
  } else if (FLAG_STRICT) {
    console.error(`[FAIL] --strict requires Pure-Alien parity binary at ${PARITY_BIN}`);
    process.exit(1);
  }

  const sortedAddons = [...matrix.addons].sort((a, b) => b.iceX100 - a.iceX100 || a.id.localeCompare(b.id));
  const report = {
    schemaVersion: matrix.schemaVersion,
    doctrineRef: matrix.doctrineRef,
    verifiedDate: matrix.verifiedDate,
    totalWeightBps: 10000,
    axesCount: matrix.axes.length,
    competitorCount: matrix.competitors.filter((c) => !c.isSelf).length,
    addonCount: matrix.addons.length,
    selfCraftHeavyRank: selfCraftRank,
    balanced,
    craftHeavy,
    topAddons: sortedAddons.slice(0, 10),
    parity
  };

  if (FLAG_JSON) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  if (FLAG_MD) {
    console.log("### Balanced Weights (10,000 bps)\n");
    console.log(renderMarkdownTable(balanced, "L0=16% (#8033), L1=15%, L2=16%, L3=17%, L4=21%, L5=15%"));
    console.log("\n### Craft-Heavy Weights (10,000 bps — SKY Anti-Inflation Check)\n");
    console.log(renderMarkdownTable(craftHeavy, "L4=55%, L5=25%, L0..L3=5% each"));
    console.log("\n### 30 Add-Ons Blueprint (Ranked by #8033 I × C ÷ E)\n");
    console.log(renderAddonsMarkdown(matrix));
    return;
  }

  console.log(`Wave 4 10x30 Benchmark (#8033) | axes=30 | weight_sum=10000 bps | systems=11 (10 NEW + AIKit) | addons=30`);
  if (parity) {
    console.log(`[PARITY] PASS | ${parity.systemsChecked}/11 totals + ${parity.levelsChecked}/66 levels + ${parity.iceChecked}/30 I*C/E bit-exact vs Pure-Alien core_doctrine_gate.aln (neg rc=${parity.negErrorCode}, antiInflation=${parity.antiInflationOk})`);
  } else {
    console.log(`[PARITY] SKIP (build/core-doctrine-cli not found)`);
  }
  console.log("\n[BALANCED]");
  for (const r of balanced) {
    console.log(`  #${String(r.rank).padStart(2)} ${r.name.padEnd(42)} Total=${fmtX100(r.totalX100).padStart(6)} | L0=${fmtX100(r.levels.L0.scoreX100)} L1=${fmtX100(r.levels.L1.scoreX100)} L2=${fmtX100(r.levels.L2.scoreX100)} L3=${fmtX100(r.levels.L3.scoreX100)} L4=${fmtX100(r.levels.L4.scoreX100)} L5=${fmtX100(r.levels.L5.scoreX100)}`);
  }
  console.log(`\n[CRAFT-HEAVY] (AIKit rank=#${selfCraftRank} — honest anti-inflation PASS)`);
  for (const r of craftHeavy.slice(0, 6)) {
    console.log(`  #${String(r.rank).padStart(2)} ${r.name.padEnd(42)} Total=${fmtX100(r.totalX100).padStart(6)} | L4=${fmtX100(r.levels.L4.scoreX100)} L5=${fmtX100(r.levels.L5.scoreX100)}`);
  }
  console.log("\n[TOP 5 ADD-ONS BY #8033 I*C/E]");
  for (const ad of sortedAddons.slice(0, 5)) {
    console.log(`  - ${ad.id} (${fmtX100(ad.iceX100)}, I${ad.impact}xC${ad.confidence}/E${ad.effort}): ${ad.titleEn} -> ${ad.targetRepo}:${ad.targetModule}`);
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
  main();
}
