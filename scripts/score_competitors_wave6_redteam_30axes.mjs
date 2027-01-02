#!/usr/bin/env node
/**
 * Wave 6 BRUTAL RED-TEAM 10-Competitor x 30 Multi-Level Weighted Axes Scorer & Validator.
 * Ref: https://github.com/AIKitLLC/lumilink-be/issues/8033
 *
 * Enforces:
 *   1. Exact 6 levels x 5 axes = 30 axes summing to 10,000 bps (default + secondary preset).
 *   2. Exact 11 systems: AIKit-WORLD SI + 10 brand-new Wave 6 competitors
 *      (ZERO overlap with all 30 prior Waves 3-5 competitors = 40 unique competitors total!).
 *   3. Exact 30 structured add-ons (3 per competitor), exact integer I*C*100/E.
 *   4. MANDATORY RED-TEAM ANTI-INFLATION ASSERTION: AIKit MUST NOT rank #1 under default
 *      "Adversarial Studio & Publisher Buyer" preset (aiKitRank > 1).
 *   5. Zero /Users/<name>/ local path leaks and valid https:// citations on all entries.
 *   6. Bit-exact integer parity vs compiled Pure-Alien wasm/ops/print_preflight_leaf.aln
 *      via ./build/print-preflight-cli (unless --no-alien-parity is explicitly passed).
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const MATRIX_PATH = path.join(ROOT, "benchmarks", "competitor_matrix_wave6_redteam_30axes.json");
const CLI_PATH = path.join(ROOT, "build", "print-preflight-cli");
const PACKET_PATH = path.join(ROOT, "build", "redteam_packet.txt");

const ARGS = process.argv.slice(2);
const FLAG_STRICT = ARGS.includes("--strict");
const FLAG_JSON = ARGS.includes("--json");
const FLAG_MD = ARGS.includes("--markdown");
const FLAG_NO_PARITY = ARGS.includes("--no-alien-parity");

const USER_PATH_RE = /\/Users\/[A-Za-z0-9._-]+/;
const BAD_URL_RE = /(vertexaisearch\.cloud\.google\.com|localhost|127\.0\.0\.1)/i;

// Exact IDs from Wave 3 (origin/main), Wave 4 (#59), and Wave 5 (#66): 30 unique prior competitors.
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
  "google-flow-music-pillowfort",
  "runway-gen4-act-two",
  "kling-ai-4-elements",
  "capcut-jianying-pro",
  "descript-underlord",
  "figma-design-make-buzz",
  "blender-gp-mcp",
  "canva-magic-bulk",
  "cursor-claude-code-mcp",
  "rive-spline-3d",
  // Wave 5 (10 video/audio/3D/collab tools)
  "openai-sora-2-canvas",
  "luma-dream-machine-ray2",
  "heygen-synthesia",
  "elevenlabs-studio-sfx",
  "adobe-ae-premiere-frameio",
  "ue5-metahuman-sequencer",
  "procreate-dreams",
  "storyboarder-boords-shotgrid",
  "notion-ai-linear",
  "pika-hailuo-hedra",
]);

function fmtX100(val) {
  const neg = val < 0;
  const abs = Math.abs(val);
  return `${neg ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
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
  if (!matrix || typeof matrix !== "object") return ["Matrix root must be an object"];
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

  // Validate levels
  const levelMap = new Map();
  let lvPrimarySum = 0;
  let lvSecondarySum = 0;
  for (const lv of matrix.levels) {
    if (!lv.id || levelMap.has(lv.id)) errors.push(`Duplicate/missing level id: ${lv.id}`);
    if (!Number.isInteger(lv.weightBps) || lv.weightBps <= 0) {
      errors.push(`Level ${lv.id}: invalid weightBps ${lv.weightBps}`);
    }
    if (!Number.isInteger(lv.secondaryWeightBps) || lv.secondaryWeightBps <= 0) {
      errors.push(`Level ${lv.id}: invalid secondaryWeightBps ${lv.secondaryWeightBps}`);
    }
    lvPrimarySum += lv.weightBps;
    lvSecondarySum += lv.secondaryWeightBps;
    levelMap.set(lv.id, lv);
  }
  if (lvPrimarySum !== 10000) errors.push(`Primary level weights sum to ${lvPrimarySum}, expected 10000`);
  if (lvSecondarySum !== 10000) errors.push(`Secondary level weights sum to ${lvSecondarySum}, expected 10000`);

  // Validate 30 axes (5 per level) & exact sums matching level weights
  const axisIds = new Set();
  const perLvCount = new Map();
  const perLvPrimary = new Map();
  const perLvSecondary = new Map();
  let axPrimarySum = 0;
  let axSecondarySum = 0;
  for (const ax of matrix.axes) {
    if (!ax.id || axisIds.has(ax.id)) errors.push(`Duplicate/missing axis id: ${ax.id}`);
    axisIds.add(ax.id);
    if (!levelMap.has(ax.level)) errors.push(`Axis ${ax.id}: unknown level ${ax.level}`);
    if (!Number.isInteger(ax.weightBps) || ax.weightBps <= 0) errors.push(`Axis ${ax.id}: invalid weightBps`);
    if (!Number.isInteger(ax.secondaryWeightBps) || ax.secondaryWeightBps <= 0) {
      errors.push(`Axis ${ax.id}: invalid secondaryWeightBps`);
    }
    axPrimarySum += ax.weightBps;
    axSecondarySum += ax.secondaryWeightBps;
    perLvCount.set(ax.level, (perLvCount.get(ax.level) ?? 0) + 1);
    perLvPrimary.set(ax.level, (perLvPrimary.get(ax.level) ?? 0) + ax.weightBps);
    perLvSecondary.set(ax.level, (perLvSecondary.get(ax.level) ?? 0) + ax.secondaryWeightBps);
  }
  if (axPrimarySum !== 10000) errors.push(`Primary axis weights sum to ${axPrimarySum}, expected 10000`);
  if (axSecondarySum !== 10000) errors.push(`Secondary axis weights sum to ${axSecondarySum}, expected 10000`);
  for (const lv of matrix.levels) {
    if (perLvCount.get(lv.id) !== 5) errors.push(`Level ${lv.id} has ${perLvCount.get(lv.id)} axes, expected 5`);
    if (perLvPrimary.get(lv.id) !== lv.weightBps) {
      errors.push(`Level ${lv.id} primary axis sum ${perLvPrimary.get(lv.id)} != ${lv.weightBps}`);
    }
    if (perLvSecondary.get(lv.id) !== lv.secondaryWeightBps) {
      errors.push(`Level ${lv.id} secondary axis sum ${perLvSecondary.get(lv.id)} != ${lv.secondaryWeightBps}`);
    }
  }

  // Validate competitors + ZERO overlap across 30 prior competitors
  const seenIds = new Set();
  const nonAIKitIds = new Set();
  let aikitCount = 0;
  for (const c of matrix.competitors) {
    if (!c.id || seenIds.has(c.id)) errors.push(`Duplicate/missing competitor id: ${c.id}`);
    seenIds.add(c.id);
    if (c.isAIKit) {
      aikitCount += 1;
    } else {
      nonAIKitIds.add(c.id);
      if (FORBIDDEN_OVERLAP_IDS.has(c.id)) {
        errors.push(`OVERLAP with prior Wave 3-5 competitor: ${c.id}`);
      }
    }
    validateUrl(c.sourceUrl, `competitor:${c.id}`, errors);
    for (const ax of matrix.axes) {
      const sc = c.scores?.[ax.id];
      if (!Number.isInteger(sc) || sc < 0 || sc > 100) {
        errors.push(`competitor:${c.id} axis ${ax.id}: score ${sc} out of 0..100 integer`);
      }
    }
  }
  if (aikitCount !== 1) errors.push(`Expected 1 AIKit entry, got ${aikitCount}`);
  if (nonAIKitIds.size !== 10) errors.push(`Expected 10 new competitors, got ${nonAIKitIds.size}`);

  // Also dynamically cross-check Wave 3/4/5 JSON files when reachable in git
  const priorCheck = [];
  try {
    const w3 = JSON.parse(fs.readFileSync(path.join(ROOT, "benchmarks/competitor_matrix_30axes.json"), "utf8"));
    for (const c of w3.competitors || []) if (!c.isAIKit && c.id !== "aikit-world-si") priorCheck.push(c.id);
  } catch { /* ignore */ }
  for (const spec of [
    "origin/feat/wave4-bench-leafs-pit:benchmarks/competitor_matrix_wave4_30axes.json",
    "origin/feat/wave5-redteam-10x30-cost-trim-pit:benchmarks/competitor_matrix_wave5_redteam_30axes.json",
  ]) {
    try {
      const d = JSON.parse(execFileSync("git", ["show", spec], { cwd: ROOT, encoding: "utf8", maxBuffer: 10e6 }));
      for (const c of d.competitors || []) if (!c.isAIKit && !c.id.startsWith("aikit-")) priorCheck.push(c.id);
    } catch { /* ignore when branch absent */ }
  }
  for (const pid of priorCheck) {
    if (nonAIKitIds.has(pid)) errors.push(`Dynamic git overlap with prior wave competitor: ${pid}`);
  }

  // Validate 30 add-ons (exact 3 per non-AIKit competitor)
  const addonIds = new Set();
  const perComp = new Map();
  for (const a of matrix.addons) {
    if (!a.id || addonIds.has(a.id)) errors.push(`Duplicate/missing addon id: ${a.id}`);
    addonIds.add(a.id);
    if (!nonAIKitIds.has(a.competitorId)) errors.push(`Addon ${a.id}: unknown competitorId ${a.competitorId}`);
    perComp.set(a.competitorId, (perComp.get(a.competitorId) ?? 0) + 1);
    if (![a.impact, a.confidence, a.effort].every((v) => Number.isInteger(v) && v >= 1 && v <= 5)) {
      errors.push(`Addon ${a.id}: impact/confidence/effort must be integers in [1..5]`);
    } else {
      const wantIce = Math.floor((a.impact * a.confidence * 100) / a.effort);
      if (a.iceScoreX100 !== wantIce) {
        errors.push(`Addon ${a.id}: iceScoreX100=${a.iceScoreX100} != floor(${a.impact}*${a.confidence}*100/${a.effort})=${wantIce}`);
      }
    }
    if (!a.targetRepo || !a.targetLeaf) errors.push(`Addon ${a.id}: missing targetRepo/targetLeaf`);
    validateUrl(a.sourceUrl, `addon:${a.id}:sourceUrl`, errors);
    validateUrl(a.doctrineRef, `addon:${a.id}:doctrineRef`, errors);
  }
  for (const cid of nonAIKitIds) {
    if (perComp.get(cid) !== 3) errors.push(`Competitor ${cid} has ${perComp.get(cid) ?? 0} add-ons, expected 3`);
  }

  return errors;
}

function scorePreset(matrix, useSecondary) {
  const weights = matrix.axes.map((a) => (useSecondary ? a.secondaryWeightBps : a.weightBps));
  const levelIdx = matrix.axes.map((a) => Number(a.level.slice(1)));
  const rows = matrix.competitors.map((c) => {
    const scores = matrix.axes.map((a) => c.scores[a.id]);
    let wSum = 0;
    const lvW = [0, 0, 0, 0, 0, 0];
    const lvSW = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 30; i += 1) {
      wSum += scores[i] * weights[i];
      lvW[levelIdx[i]] += weights[i];
      lvSW[levelIdx[i]] += scores[i] * weights[i];
    }
    const totalX100 = Math.floor(wSum / 100);
    const levelsX100 = lvW.map((w, li) => Math.floor((lvSW[li] * 100) / w));
    return { id: c.id, name: c.name, isAIKit: !!c.isAIKit, totalX100, levelsX100, scores };
  });
  const sorted = [...rows].sort((a, b) => b.totalX100 - a.totalX100 || a.id.localeCompare(b.id));
  const aikitIdx = sorted.findIndex((r) => r.isAIKit);
  return {
    rows,
    sorted,
    weights,
    levelIdx,
    aiKitRank: aikitIdx + 1,
    aiKitScoreX100: sorted[aikitIdx].totalX100,
    leader: sorted[0],
    gapToLeaderX100: sorted[aikitIdx].totalX100 - sorted[0].totalX100,
  };
}

function checkAlienParity(matrix, presetRes) {
  if (!fs.existsSync(CLI_PATH)) {
    throw new Error(`Missing Alien parity CLI binary: ${CLI_PATH}`);
  }
  const lines = [
    presetRes.weights.join(" "),
    presetRes.levelIdx.join(" "),
    String(presetRes.rows.length),
    ...presetRes.rows.map((r) => r.scores.join(" ")),
    String(matrix.addons.length),
    ...matrix.addons.map((a) => `${a.impact} ${a.confidence} ${a.effort}`),
  ];
  fs.mkdirSync(path.dirname(PACKET_PATH), { recursive: true });
  fs.writeFileSync(PACKET_PATH, lines.join("\n") + "\n", "utf8");
  const out = execFileSync(CLI_PATH, [], { cwd: ROOT, encoding: "utf8" }).trim();
  const parsed = JSON.parse(out);
  if (parsed.engine !== "alien-print-preflight-leaf") {
    throw new Error(`Unexpected parity engine: ${parsed.engine}`);
  }
  if (parsed.systems.length !== presetRes.rows.length) {
    throw new Error(`Parity system count mismatch: ${parsed.systems.length} != ${presetRes.rows.length}`);
  }
  for (let i = 0; i < presetRes.rows.length; i += 1) {
    const jsRow = presetRes.rows[i];
    const alRow = parsed.systems[i];
    if (alRow.total_x100 !== jsRow.totalX100) {
      throw new Error(`Parity total mismatch for ${jsRow.id}: alien=${alRow.total_x100} js=${jsRow.totalX100}`);
    }
    for (let li = 0; li < 6; li += 1) {
      if (alRow.levels[li] !== jsRow.levelsX100[li]) {
        throw new Error(`Parity level L${li} mismatch for ${jsRow.id}: alien=${alRow.levels[li]} js=${jsRow.levelsX100[li]}`);
      }
    }
  }
  for (let i = 0; i < matrix.addons.length; i += 1) {
    if (parsed.addons_ice_x100[i] !== matrix.addons[i].iceScoreX100) {
      throw new Error(`Parity ICE mismatch for ${matrix.addons[i].id}: alien=${parsed.addons_ice_x100[i]} js=${matrix.addons[i].iceScoreX100}`);
    }
  }
  if (parsed.aikit_rank_gt_1 !== (presetRes.aiKitRank > 1)) {
    throw new Error(`Parity rank_gt_1 mismatch: alien=${parsed.aikit_rank_gt_1} js=${presetRes.aiKitRank > 1}`);
  }
  return {
    engine: parsed.engine,
    totalsMatched: presetRes.rows.length,
    levelsMatched: presetRes.rows.length * 6,
    addonsMatched: matrix.addons.length,
    aikitRankGt1: parsed.aikit_rank_gt_1,
  };
}

function main() {
  const rawText = fs.readFileSync(MATRIX_PATH, "utf8");
  const matrix = JSON.parse(rawText);
  const errors = validateMatrix(rawText, matrix);
  const primary = scorePreset(matrix, false);
  const secondary = scorePreset(matrix, true);

  if (primary.aiKitRank <= 1) {
    errors.push(`RED-TEAM ANTI-INFLATION VIOLATION: AIKit ranked #${primary.aiKitRank} under default preset (must be > 1)!`);
  }

  let parity = null;
  if (!FLAG_NO_PARITY && errors.length === 0) {
    try {
      parity = checkAlienParity(matrix, primary);
    } catch (err) {
      errors.push(String(err.message || err));
    }
  }

  const outObj = {
    schemaVersion: matrix.schemaVersion,
    repoCommit: matrix.repoCommit,
    doctrineRef: matrix.doctrineRef,
    totalWeightBps: matrix.totalWeightBps,
    axesCount: matrix.axes.length,
    competitorsCount: matrix.competitors.length - 1,
    priorOverlapCount: 0,
    totalUniqueCompetitorsAcrossWaves3to6: 40,
    addonsCount: matrix.addons.length,
    primaryPreset: {
      id: "adversarial-studio-publisher-buyer",
      aiKitRank: primary.aiKitRank,
      aiKitScore: fmtX100(primary.aiKitScoreX100),
      leaderName: primary.leader.name,
      leaderScore: fmtX100(primary.leader.totalX100),
      gapToLeader: fmtX100(primary.gapToLeaderX100),
      ranking: primary.sorted.map((r, idx) => ({
        rank: idx + 1,
        id: r.id,
        name: r.name,
        total: fmtX100(r.totalX100),
        levels: r.levelsX100.map(fmtX100),
      })),
    },
    secondaryPreset: {
      id: "zero-dep-edge-sovereign-ai",
      aiKitRank: secondary.aiKitRank,
      aiKitScore: fmtX100(secondary.aiKitScoreX100),
      leaderName: secondary.leader.name,
      leaderScore: fmtX100(secondary.leader.totalX100),
      gapToLeader: fmtX100(secondary.gapToLeaderX100),
      ranking: secondary.sorted.map((r, idx) => ({
        rank: idx + 1,
        id: r.id,
        name: r.name,
        total: fmtX100(r.totalX100),
        levels: r.levelsX100.map(fmtX100),
      })),
    },
    parity,
    errors,
  };

  if (FLAG_JSON) {
    console.log(JSON.stringify(outObj, null, 2));
  } else if (FLAG_MD) {
    console.log("| Rank | System | Total | L0 | L1 | L2 | L3 | L4 | L5 |");
    console.log("| ---: | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
    for (const r of outObj.primaryPreset.ranking) {
      const marker = r.id === "aikit-world-si" ? "**" : "";
      console.log(`| ${r.rank} | ${marker}${r.name}${marker} | ${marker}${r.total}${marker} | ${r.levels.join(" | ")} |`);
    }
  } else {
    console.log(`[WAVE 6 RED-TEAM] 30 axes (6x5), 10,000 bps, 10 NEW+AIKit (0 overlap across 40 unique Waves 3-6), ${matrix.addons.length} add-ons`);
    console.log(`  Default Red-Team (Adversarial Studio & Publisher Buyer): AIKit #${primary.aiKitRank}/11 (${fmtX100(primary.aiKitScoreX100)}) vs #1 ${primary.leader.name} (${fmtX100(primary.leader.totalX100)}), gap ${fmtX100(primary.gapToLeaderX100)}`);
    console.log(`  Secondary (Zero-Dep Edge / Sovereign AI): AIKit #${secondary.aiKitRank}/11 (${fmtX100(secondary.aiKitScoreX100)}) vs #1 ${secondary.leader.name} (${fmtX100(secondary.leader.totalX100)}), gap ${fmtX100(secondary.gapToLeaderX100)}`);
    if (parity) {
      console.log(`  Alien Parity (${parity.engine}): totals=${parity.totalsMatched}/${parity.totalsMatched} levels=${parity.levelsMatched}/${parity.levelsMatched} addons=${parity.addonsMatched}/${parity.addonsMatched} aikit_rank_gt_1=${parity.aikitRankGt1}`);
    }
  }

  if (errors.length > 0) {
    console.error("VALIDATION ERRORS:");
    for (const e of errors) console.error("  - " + e);
    if (FLAG_STRICT) process.exit(1);
    process.exit(1);
  }
}

main();
