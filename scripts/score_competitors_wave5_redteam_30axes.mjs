#!/usr/bin/env node
/**
 * Wave 5 BRUTAL RED-TEAM 10-Competitor x 30 Multi-Level Weighted Axes Scorer & Validator.
 * Ref: https://github.com/AIKitLLC/lumilink-be/issues/8033
 *
 * Enforces:
 *   1. Exact 6 levels x 5 axes = 30 axes summing to 10,000 bps (default + secondary preset).
 *   2. Exact 11 systems: AIKit-WORLD SI + 10 brand-new Wave 5 competitors (zero overlap with Waves 3-4).
 *   3. Exact 30 structured add-ons (3 per competitor), scored with exact integer I*C*100/E.
 *   4. MANDATORY RED-TEAM ANTI-INFLATION ASSERTION: AIKit MUST NOT rank #1 under default
 *      "Adversarial Production Buyer" preset (aiKitRank > 1).
 *   5. Zero /Users/<name>/ local path leaks and valid https:// citations on all entries.
 *   6. Bit-exact integer parity vs compiled Pure-Alien wasm/ops/cost_budget_gate.aln
 *      via ./build/cost-budget-cli (unless --no-alien-parity is explicitly passed).
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const MATRIX_PATH = path.join(ROOT, "benchmarks", "competitor_matrix_wave5_redteam_30axes.json");
const CLI_PATH = path.join(ROOT, "build", "cost-budget-cli");
const PACKET_PATH = path.join(ROOT, "build", "redteam_packet.txt");

const ARGS = process.argv.slice(2);
const FLAG_STRICT = ARGS.includes("--strict");
const FLAG_JSON = ARGS.includes("--json");
const FLAG_MD = ARGS.includes("--markdown");
const FLAG_NO_PARITY = ARGS.includes("--no-alien-parity");

const USER_PATH_RE = /\/Users\/[A-Za-z0-9._-]+/;
const BAD_URL_RE = /(vertexaisearch\.cloud\.google\.com|localhost|127\.0\.0\.1)/i;

// Known Wave 3 & Wave 4 IDs (must have zero overlap with Wave 5 competitor IDs).
const FORBIDDEN_OVERLAP_IDS = new Set([
  // Wave 3 (10 comic tools)
  "clip-studio-paint-ex",
  "adobe-photoshop-firefly",
  "comfyui",
  "invokeai",
  "krita-ai-diffusion",
  "midjourney-web",
  "dashtoon-studio",
  "llamagen-ai",
  "medibang-paint-pro",
  "leonardo-ai",
  // Wave 4 (10 next-gen creative/AI/agentic tools)
  "google-flow-pillowfort",
  "runway-gen4-act-two",
  "kling-ai-4",
  "capcut-jianying-pro",
  "descript",
  "figma-design-make-buzz",
  "blender-grease-pencil-mcp",
  "canva-magic-studio",
  "cursor-claude-code-mcp",
  "rive-spline-3d",
]);

function fmtX100(val) {
  const neg = val < 0;
  const abs = Math.abs(val);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${neg ? "-" : ""}${whole}.${frac}`;
}

function validateUrl(urlStr, ctx, errors) {
  if (typeof urlStr !== "string" || !urlStr.startsWith("https://")) {
    errors.push(`${ctx}: URL must start with https:// (got "${urlStr}")`);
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
    errors.push(`${ctx}: invalid hostname "${urlStr}"`);
  }
  if (BAD_URL_RE.test(urlStr)) {
    errors.push(`${ctx}: disallowed local/redirect URL "${urlStr}"`);
  }
}

export function validateMatrix(rawText, matrix) {
  const errors = [];
  if (USER_PATH_RE.test(rawText)) {
    errors.push("Matrix leaks a local /Users/<name>/ path");
  }
  if (!matrix || typeof matrix !== "object") {
    return ["Matrix root must be an object"];
  }
  if (!Array.isArray(matrix.levels) || matrix.levels.length !== 6) {
    errors.push(`Expected 6 levels, got ${matrix.levels?.length}`);
  }
  if (!Array.isArray(matrix.axes) || matrix.axes.length !== 30) {
    errors.push(`Expected 30 axes, got ${matrix.axes?.length}`);
  }
  if (!Array.isArray(matrix.competitors) || matrix.competitors.length !== 11) {
    errors.push(`Expected 11 systems (AIKit + 10 competitors), got ${matrix.competitors?.length}`);
  }
  if (!Array.isArray(matrix.addons) || matrix.addons.length !== 30) {
    errors.push(`Expected 30 add-ons (3/competitor), got ${matrix.addons?.length}`);
  }
  if (errors.length > 0) return errors;

  // Validate levels & weights
  const levelMap = new Map();
  let lvSum = 0;
  for (const lv of matrix.levels) {
    if (!lv.id || levelMap.has(lv.id)) errors.push(`Duplicate/missing level id: ${lv.id}`);
    if (!Number.isInteger(lv.weightBps) || lv.weightBps <= 0) {
      errors.push(`Level ${lv.id}: weightBps must be positive integer`);
    }
    lvSum += lv.weightBps;
    levelMap.set(lv.id, { ...lv, axisCount: 0, axisWeightSum: 0 });
  }
  if (lvSum !== 10000) errors.push(`Level weightBps sum must be 10000, got ${lvSum}`);

  // Validate axes
  const axisIds = new Set();
  let axSum = 0;
  for (const ax of matrix.axes) {
    if (!ax.id || axisIds.has(ax.id)) errors.push(`Duplicate/missing axis id: ${ax.id}`);
    axisIds.add(ax.id);
    const lv = levelMap.get(ax.levelId);
    if (!lv) {
      errors.push(`Axis ${ax.id}: unknown levelId ${ax.levelId}`);
    } else {
      lv.axisCount += 1;
      lv.axisWeightSum += ax.weightBps;
    }
    if (!Number.isInteger(ax.weightBps) || ax.weightBps <= 0) {
      errors.push(`Axis ${ax.id}: invalid weightBps ${ax.weightBps}`);
    }
    axSum += ax.weightBps;
  }
  if (axSum !== 10000) errors.push(`Axis weightBps sum must be 10000, got ${axSum}`);
  for (const [id, lv] of levelMap.entries()) {
    if (lv.axisCount !== 5) errors.push(`Level ${id}: expected 5 axes, got ${lv.axisCount}`);
    if (lv.axisWeightSum !== lv.weightBps) {
      errors.push(`Level ${id}: axis weights (${lv.axisWeightSum}) != level weightBps (${lv.weightBps})`);
    }
  }

  // Validate secondary presets
  if (!matrix.presets || !matrix.presets["governance-edge-first"]) {
    errors.push("Missing secondary preset governance-edge-first");
  } else {
    const pSum = Object.values(matrix.presets["governance-edge-first"].levelWeightsBps).reduce((a, b) => a + b, 0);
    if (pSum !== 10000) errors.push(`governance-edge-first preset sum must be 10000, got ${pSum}`);
  }

  // Validate systems
  const compIds = new Set();
  const nonSelfIds = new Set();
  let selfCount = 0;
  for (const c of matrix.competitors) {
    if (!c.id || compIds.has(c.id)) errors.push(`Duplicate/missing competitor id: ${c.id}`);
    compIds.add(c.id);
    if (FORBIDDEN_OVERLAP_IDS.has(c.id)) {
      errors.push(`Competitor id "${c.id}" overlaps with Wave 3/4!`);
    }
    if (c.isSelf) selfCount += 1;
    else nonSelfIds.add(c.id);
    if (!Array.isArray(c.sources) || c.sources.length === 0) {
      errors.push(`${c.id}: missing source URLs`);
    } else {
      c.sources.forEach((u) => validateUrl(u, `${c.id}.sources`, errors));
    }
    if (!c.scores || Object.keys(c.scores).length !== 30) {
      errors.push(`${c.id}: must have exactly 30 scores`);
      continue;
    }
    for (const axId of axisIds) {
      const e = c.scores[axId];
      if (!e || !Number.isInteger(e.score) || e.score < 0 || e.score > 100) {
        errors.push(`${c.id}.${axId}: score must be integer 0..100`);
      }
      if (!e || typeof e.rationale !== "string" || e.rationale.trim().length < 15) {
        errors.push(`${c.id}.${axId}: rationale too short`);
      }
      validateUrl(e?.url, `${c.id}.${axId}`, errors);
    }
  }
  if (selfCount !== 1) errors.push(`Expected 1 isSelf=true system, got ${selfCount}`);

  // Validate 30 add-ons (exact 3 per competitor)
  const addonPerComp = new Map();
  const addonIds = new Set();
  for (const a of matrix.addons) {
    if (!a.id || addonIds.has(a.id)) errors.push(`Duplicate/missing addon id: ${a.id}`);
    addonIds.add(a.id);
    if (!nonSelfIds.has(a.competitorId)) {
      errors.push(`Addon ${a.id}: unknown or self competitorId "${a.competitorId}"`);
    }
    addonPerComp.set(a.competitorId, (addonPerComp.get(a.competitorId) || 0) + 1);
    for (const k of ["impact", "confidence", "effort"]) {
      if (!Number.isInteger(a[k]) || a[k] < 1 || a[k] > 5) {
        errors.push(`Addon ${a.id}: ${k} must be integer 1..5`);
      }
    }
    const expIceX100 = Math.floor((a.impact * a.confidence * 100) / a.effort);
    if (a.iceScoreX100 !== expIceX100) {
      errors.push(`Addon ${a.id}: iceScoreX100=${a.iceScoreX100} != expected ${expIceX100}`);
    }
    if (!a.targetRepo || !a.targetLeaf) {
      errors.push(`Addon ${a.id}: missing targetRepo or targetLeaf`);
    }
    validateUrl(a.sourceUrl, `addon.${a.id}`, errors);
  }
  for (const id of nonSelfIds) {
    const cnt = addonPerComp.get(id) || 0;
    if (cnt !== 3) errors.push(`Competitor ${id}: expected exactly 3 add-ons, got ${cnt}`);
  }

  return errors;
}

function buildWeightsForPreset(matrix, levelWeightsBps) {
  const counts = new Map();
  for (const ax of matrix.axes) {
    counts.set(ax.levelId, (counts.get(ax.levelId) || 0) + 1);
  }
  const seen = new Map();
  return matrix.axes.map((ax) => {
    const lvW = levelWeightsBps[ax.levelId];
    const cnt = counts.get(ax.levelId);
    const base = Math.floor(lvW / cnt);
    const rem = lvW - base * cnt;
    const idx = seen.get(ax.levelId) || 0;
    seen.set(ax.levelId, idx + 1);
    return base + (idx < rem ? 1 : 0);
  });
}

export function scoreWithWeights(matrix, weightsBps) {
  const levelIdxById = new Map(matrix.levels.map((lv, i) => [lv.id, i]));
  const rows = matrix.competitors.map((comp) => {
    let weightedSum = 0;
    const lvSums = [0, 0, 0, 0, 0, 0];
    const lvWeights = [0, 0, 0, 0, 0, 0];
    matrix.axes.forEach((ax, i) => {
      const li = levelIdxById.get(ax.levelId);
      const sc = comp.scores[ax.id].score;
      const w = weightsBps[i];
      weightedSum += sc * w;
      lvSums[li] += sc * w;
      lvWeights[li] += w;
    });
    const levelsX100 = lvSums.map((s, li) => Math.floor((s * 100) / lvWeights[li]));
    return {
      id: comp.id,
      name: comp.name,
      status: comp.status,
      isSelf: Boolean(comp.isSelf),
      weightedSum,
      totalX100: Math.floor(weightedSum / 100),
      levelsX100,
    };
  });
  rows.sort((a, b) => {
    if (b.totalX100 !== a.totalX100) return b.totalX100 - a.totalX100;
    if (b.weightedSum !== a.weightedSum) return b.weightedSum - a.weightedSum;
    return a.id.localeCompare(b.id);
  });
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });
  const selfRow = rows.find((r) => r.isSelf);
  return {
    rows,
    aiKitRank: selfRow.rank,
    aiKitTotalX100: selfRow.totalX100,
    leader: rows[0],
    gapToLeaderX100: selfRow.totalX100 - rows[0].totalX100,
  };
}

function verifyAlienParity(matrix, defaultWeights, defaultScored) {
  if (!fs.existsSync(CLI_PATH)) {
    throw new Error(`Missing Pure-Alien parity CLI: ${CLI_PATH}. Compile tests/cost_budget_cli.aln first.`);
  }
  const levelIdxById = new Map(matrix.levels.map((lv, i) => [lv.id, i]));
  // Put AIKit first (index 0) as required by cost_budget_cli.aln.
  const ordered = [
    matrix.competitors.find((c) => c.isSelf),
    ...matrix.competitors.filter((c) => !c.isSelf),
  ];
  const lines = [
    defaultWeights.join(" "),
    matrix.axes.map((ax) => levelIdxById.get(ax.levelId)).join(" "),
    String(ordered.length),
    ...ordered.map((c) => matrix.axes.map((ax) => c.scores[ax.id].score).join(" ")),
    String(matrix.addons.length),
    ...matrix.addons.map((a) => `${a.impact} ${a.confidence} ${a.effort}`),
  ];
  fs.mkdirSync(path.dirname(PACKET_PATH), { recursive: true });
  fs.writeFileSync(PACKET_PATH, lines.join("\n") + "\n", "utf8");
  const out = execFileSync(CLI_PATH, [], { cwd: ROOT, encoding: "utf8" }).trim();
  const alien = JSON.parse(out);

  let totalsOk = 0;
  let levelsOk = 0;
  ordered.forEach((comp, idx) => {
    const jsRow = defaultScored.rows.find((r) => r.id === comp.id);
    const alRow = alien.systems[idx];
    if (alRow.total_x100 !== jsRow.totalX100) {
      throw new Error(`PARITY FAIL total on ${comp.id}: Alien=${alRow.total_x100} JS=${jsRow.totalX100}`);
    }
    totalsOk += 1;
    for (let li = 0; li < 6; li++) {
      if (alRow.levels[li] !== jsRow.levelsX100[li]) {
        throw new Error(`PARITY FAIL level L${li} on ${comp.id}: Alien=${alRow.levels[li]} JS=${jsRow.levelsX100[li]}`);
      }
      levelsOk += 1;
    }
  });
  let addonsOk = 0;
  matrix.addons.forEach((a, i) => {
    if (alien.addons_ice_x100[i] !== a.iceScoreX100) {
      throw new Error(`PARITY FAIL addon ${a.id}: Alien=${alien.addons_ice_x100[i]} JS=${a.iceScoreX100}`);
    }
    addonsOk += 1;
  });
  if (alien.aikit_rank_gt_1 !== true) {
    throw new Error(`RED-TEAM ANTI-INFLATION FAIL in Pure-Alien leaf: aikit_rank_gt_1=${alien.aikit_rank_gt_1}`);
  }
  return { totalsOk, levelsOk, addonsOk, aikitRankGt1: alien.aikit_rank_gt_1 };
}

function renderMdTable(scored, title) {
  const lines = [`### ${title}`, "", "| Rank | System | Status | L0 | L1 | L2 | L3 | L4 | L5 | Total | vs #1 |", "| ---: | :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"];
  const top = scored.leader.totalX100;
  for (const r of scored.rows) {
    const nm = r.isSelf ? `**${r.name}**` : r.name;
    const tot = r.isSelf ? `**${fmtX100(r.totalX100)}**` : fmtX100(r.totalX100);
    const diff = r.totalX100 - top;
    lines.push(
      `| ${r.rank} | ${nm} | ${r.status} | ${r.levelsX100.map(fmtX100).join(" | ")} | ${tot} | ${diff === 0 ? "0.00" : fmtX100(diff)} |`
    );
  }
  return lines.join("\n");
}

function main() {
  const raw = fs.readFileSync(MATRIX_PATH, "utf8");
  const matrix = JSON.parse(raw);
  const errors = validateMatrix(raw, matrix);
  if (errors.length > 0) {
    console.error(`[FAIL] Matrix validation errors (${errors.length}):`);
    for (const e of errors) console.error("  -", e);
    process.exit(1);
  }

  const defaultWeights = matrix.axes.map((ax) => ax.weightBps);
  const defaultScored = scoreWithWeights(matrix, defaultWeights);

  // MANDATORY RED-TEAM ANTI-INFLATION ASSERTION (#8033)
  if (defaultScored.aiKitRank <= 1) {
    console.error(`[FAIL] RED-TEAM ANTI-INFLATION VIOLATION: AIKit ranked #${defaultScored.aiKitRank} under Adversarial Production Buyer preset! Must be > 1.`);
    process.exit(1);
  }

  const govWeights = buildWeightsForPreset(matrix, matrix.presets["governance-edge-first"].levelWeightsBps);
  const govScored = scoreWithWeights(matrix, govWeights);

  let parity = null;
  if (!FLAG_NO_PARITY) {
    parity = verifyAlienParity(matrix, defaultWeights, defaultScored);
  }

  if (FLAG_JSON) {
    console.log(JSON.stringify({ defaultScored, govScored, parity }, null, 2));
    return;
  }
  if (FLAG_MD) {
    console.log(renderMdTable(defaultScored, "Adversarial Production Buyer (Default — 10,000 bps)"));
    console.log("");
    console.log(renderMdTable(govScored, "Governance / Edge-First (Secondary — 10,000 bps)"));
    return;
  }

  console.log(`[PASS] Wave 5 Red-Team Matrix | 6 levels, 30 axes (10000 bps), 11 systems (0 Wave 3-4 overlap), 30 add-ons`);
  console.log(`[RED-TEAM] Adversarial Production Buyer: AIKit rank #${defaultScored.aiKitRank}/11 (${fmtX100(defaultScored.aiKitTotalX100)}/100) vs #1 ${defaultScored.leader.name} (${fmtX100(defaultScored.leader.totalX100)}/100), gap ${fmtX100(defaultScored.gapToLeaderX100)}`);
  console.log(`[SECONDARY] Governance / Edge-First: AIKit rank #${govScored.aiKitRank}/11 (${fmtX100(govScored.aiKitTotalX100)}/100) vs #1 ${govScored.leader.name} (${fmtX100(govScored.leader.totalX100)}/100)`);
  if (parity) {
    console.log(`[PARITY] PASS | ${parity.totalsOk}/11 totals, ${parity.levelsOk}/66 levels, ${parity.addonsOk}/30 I*C/E add-ons bit-exact vs Pure-Alien cost_budget_gate.aln (rank>1=${parity.aikitRankGt1})`);
  } else if (FLAG_STRICT) {
    throw new Error("--strict forbids --no-alien-parity");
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
