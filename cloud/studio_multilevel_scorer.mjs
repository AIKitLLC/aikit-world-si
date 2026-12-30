/**
 * Multi-Level (3 Levels x 16 Axes) Comic Studio Quality Scorecard & Strict Monotone
 * Auto-Refinement Ratchet. Imports `computeBubbleLayout` directly from `studio_svg.mjs`
 * (avoiding eager `studio_schema`/`studio_starter` heap cost) and supports optional
 * Pure-Alien WASM `world_wasm_weighted_ooda_bps` kernel scoring.
 */

import { computeBubbleLayout } from "./studio_svg.mjs";
import { LAYER_KEYS, LAYOUT_MODES, safeHex, sanitizeObject, stripBidiAndControls, STUDIO_LOCALES } from "./studio_validators.mjs";

const DEFAULT_ARC_LOGLINE = "Summarize the episode conflict in one compelling sentence.";
const LENS_ROTATION = ["24mm", "35mm", "50mm", "85mm", "28mm", "18mm"];
const DEFAULT_PALETTE = ["#0f766e", "#d97706", "#0e1c24", "#ecf3f6"];
const SFX_ROTATION = ["WHOOSH!", "CRACK!", "ZAP!", "BOOM!", "SNAP!", "HUMMM"];
const DEFAULT_LAYER_NOTES = {
  background: "Environment backdrop and atmospheric depth",
  character: "Primary character silhouette and pose",
  prop: "Key foreground storytelling prop",
  fx: "Lighting accent and kinetic FX"
};
const NON_IMPROVABLE_AXES = new Set(["owner_approval", "originality_uniqueness", "schema_provenance"]);
const REFINABLE_AXES = new Set([
  "logline_hook", "tension_curve", "branch_diversity", "cliffhanger_payoff",
  "camera_lens_variety", "layer_decomposition", "color_palette_integrity",
  "dialogue_coverage", "bubble_safe_zones", "multilocale_parity",
  "sfx_readability", "character_consistency", "wasm_ooda_gate"
]);
const SECRET_KEYS = new Set(["apikey", "api_key", "byokey", "byo_key", "secret", "token", "password", "authorization"]);
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const PILLAR_DEFS = Object.freeze([
  ["narrative", "Narrative & Dramatic Craft", 25],
  ["visual", "Visual, Camera & Spatial Continuity", 30],
  ["localization", "Localization, Lettering & Accessibility", 25],
  ["governance", "Production Governance & Provenance", 20]
]);
const BRANCH_DEFAULTS = [
  ["s2-opt-a", "Option A - Direct Push", "Confront the core threat head-on with high immediate cost.", 9100],
  ["s2-opt-b", "Option B - Stealth Reversal", "Infiltrate beneath detection and expose the hidden motive.", 9300],
  ["s2-opt-c", "Option C - Tactical Sacrifice", "Divert the signal to save the crew at the risk of losing the trail.", 9200]
];

const safeClockInt = (v) => { const n = Number(v ?? 0); return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : 0; };
function advanceLwwClock(prevLww, writerTier = 3, nowMs = Date.now()) {
  const safeNow = safeClockInt(nowMs) || Date.now(), pMs = safeClockInt(prevLww?.writeMs), pCnt = safeClockInt(prevLww?.hlcCounter);
  return safeNow > pMs
    ? { writeMs: safeNow, hlcCounter: 0, writerTier, updatedAt: new Date(safeNow).toISOString() }
    : { writeMs: pMs, hlcCounter: pCnt + 1, writerTier, updatedAt: new Date(pMs).toISOString() };
}

function cloneJson(v) {
  if (v === null || typeof v !== "object") return v;
  if (Array.isArray(v)) { const out = new Array(v.length); for (let i = 0; i < v.length; i++) out[i] = v[i] === undefined ? null : cloneJson(v[i]); return out; }
  const out = {}, keys = Object.keys(v);
  for (let i = 0; i < keys.length; i++) { const k = keys[i]; if (v[k] !== undefined) out[k] = cloneJson(v[k]); }
  return out;
}

export function scoreToGrade(bps) {
  const v = Number(bps) || 0;
  return v >= 9500 ? "S" : v >= 9000 ? "A+" : v >= 8500 ? "A" : v >= 8000 ? "B" : v >= 7000 ? "C" : v >= 6000 ? "D" : "F";
}

const clampBps = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(10000, Math.round(v))) : 0);
const statusFromBps = (bps) => (bps >= 8500 ? "pass" : bps >= 7000 ? "warn" : "fail");
const hasNonEmptyText = (list) => Array.isArray(list) && list.some((b) => String(b?.text || "").trim().length > 0);
const isPlaceholderLogline = (text) => { const s = String(text || "").trim(); return !s || s === DEFAULT_ARC_LOGLINE || s.length < 18 || /^summarize the episode/i.test(s); };
const isPlaceholderCliffhanger = (text) => { const s = String(text || "").trim(); return !s || s.length < 12 || /^end on an unanswered question/i.test(s); };

function makeAxis(id, pillarId, label, scoreBps, weight, evidence, remediation, targetStep, recommendedSkillId) {
  const score = clampBps(scoreBps);
  return { id, pillarId, label, scoreBps: score, weight, grade: scoreToGrade(score), status: statusFromBps(score), evidence, remediation, targetStep, recommendedSkillId };
}

function computeTensionScore(curve, panelCount) {
  if (!Array.isArray(curve) || curve.length < 2) return { score: 4500, evidence: "Missing or single-point tensionCurve" };
  let min = Infinity, max = -Infinity, rising = 0, prev = 0, peak = 0;
  for (let i = 0; i < curve.length; i++) {
    const v = Math.max(0, Math.min(100, Number(curve[i]) || 0));
    if (v < min) min = v;
    if (v > max) max = v;
    if (i > 0 && v >= prev) rising++;
    prev = v; peak = v;
  }
  const span = max - min, riseRatio = rising / Math.max(1, curve.length - 1);
  const score = clampBps(
    (span >= 40 ? 3500 : Math.round((span / 40) * 3500)) +
    (peak >= 85 ? 2500 : Math.round((peak / 85) * 2500)) +
    Math.round(riseRatio * 2600) + (curve.length >= Math.min(panelCount || 1, 3) ? 1000 : 0)
  );
  return { score, evidence: `${curve.length} beats, range ${min}-${max}, end=${peak}` };
}

function add6Grams(text, seen, st) {
  const cleaned = String(text).toLowerCase().replace(/[^a-z0-9\u00c0-\u024f]+/g, " ").trim();
  if (!cleaned) return;
  const w = cleaned.split(/\s+/);
  for (let i = 0; i + 6 <= w.length; i++) {
    const g = `${w[i]} ${w[i + 1]} ${w[i + 2]} ${w[i + 3]} ${w[i + 4]} ${w[i + 5]}`;
    st.total++;
    if (seen.has(g)) st.dupes++;
    else seen.add(g);
  }
}

function compute6GramUniqueness(episode) {
  const seen = new Set(), st = { total: 0, dupes: 0 };
  if (episode.arc?.logline) add6Grams(episode.arc.logline, seen, st);
  if (episode.arc?.cliffhanger) add6Grams(episode.arc.cliffhanger, seen, st);
  const panels = episode.panels || [];
  for (let pi = 0; pi < panels.length; pi++) {
    const p = panels[pi];
    if (p.description) add6Grams(p.description, seen, st);
    const bubbles = p.bubbles;
    if (!bubbles || typeof bubbles !== "object") continue;
    const locs = Object.keys(bubbles);
    for (let li = 0; li < locs.length; li++) {
      const list = bubbles[locs[li]];
      if (!Array.isArray(list)) continue;
      for (let bi = 0; bi < list.length; bi++) if (list[bi]?.text) add6Grams(list[bi].text, seen, st);
    }
  }
  if (st.total === 0) return { score: 8600, evidence: "No 6-gram sequences to collide" };
  return { score: clampBps(9800 - Math.round((st.dupes / st.total) * 6000)), evidence: `${st.dupes} repeated 6-gram(s) across ${st.total} total` };
}

function stripSecretsDeep(value) {
  if (Array.isArray(value)) return value.map(stripSecretsDeep);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) if (!SECRET_KEYS.has(k.toLowerCase())) out[k] = stripSecretsDeep(v);
  return out;
}

function getStage3dHeadCollisions(panel, layoutBoxes = []) {
  const actors = panel?.stage3d?.keypoints2d?.actors;
  if (!Array.isArray(actors) || actors.length === 0 || !Array.isArray(layoutBoxes)) return [];
  const hits = [];
  for (const box of layoutBoxes) {
    if (!box || box.height <= 0) continue;
    for (const actor of actors) {
      const hb = actor?.headBbox;
      if (!hb) continue;
      const hx = Number(hb.x || 0), hy = Number(hb.y || 0), hw = Number(hb.w ?? hb.width ?? 0), hh = Number(hb.h ?? hb.height ?? 0);
      if (hw > 0 && hh > 0 && box.x < hx + hw && box.x + box.width > hx && box.y < hy + hh && box.y + box.height > hy) {
        hits.push({ bubbleId: box.bubbleId, actor: actor.name || actor.characterId || "actor" });
      }
    }
  }
  return hits;
}

function computePanelMetrics(ep, panels, chars, qcLoc, loc, wasmExports, reuseLayouts) {
  let allValidPrimary = chars.length > 0, allValidCharColors = chars.length > 0;
  for (let ci = 0; ci < chars.length; ci++) {
    const c = chars[ci];
    if (!HEX_RE.test(String(c.primaryHex || ""))) { allValidPrimary = false; allValidCharColors = false; }
    else if (!HEX_RE.test(String(c.secondaryHex || ""))) allValidCharColors = false;
  }
  const worldPal = Array.isArray(ep.world?.palette) ? ep.world.palette : [];
  let validPaletteCount = 0;
  for (let wi = 0; wi < worldPal.length; wi++) if (HEX_RE.test(String(worldPal[wi] || ""))) validPaletteCount++;

  const distinctLenses = new Set(), locCovered = new Array(STUDIO_LOCALES.length).fill(0);
  const l3Panels = new Array(panels.length), panelLayouts = new Array(panels.length);
  let prevLens = "", hasPrevLens = false, panelConsSum = 0, hasDescCount = 0, filledQcBubbles = 0;
  let adjacentRepeats = 0, completeLayerPanels = 0, totalLayerPoints = 0, totalWarnings = 0, sfxPanels = 0;

  for (let pi = 0; pi < panels.length; pi++) {
    const p = panels[pi], pCons = clampBps(Number(p.consistencyBps ?? 9000));
    panelConsSum += pCons;
    const hasDesc = String(p.description || "").trim().length >= 8;
    if (hasDesc) hasDescCount++;
    const lens = String(p.lens || "").trim();
    if (lens) {
      distinctLenses.add(lens);
      if (hasPrevLens && lens === prevLens) adjacentRepeats++;
      prevLens = lens; hasPrevLens = true;
    }
    const ls = p.layers || {};
    let layersComplete = 0;
    for (let li = 0; li < LAYER_KEYS.length; li++) {
      const lObj = ls[LAYER_KEYS[li]];
      if (lObj && typeof lObj === "object" && lObj.visible !== false) {
        layersComplete++;
        if (String(lObj.note || "").trim().length >= 4) totalLayerPoints += 0.25;
      }
    }
    if (layersComplete === LAYER_KEYS.length) completeLayerPanels++;

    const bubbles = p.bubbles;
    if (bubbles && hasNonEmptyText(bubbles[qcLoc])) filledQcBubbles++;
    for (let ti = 0; ti < STUDIO_LOCALES.length; ti++) if (bubbles && hasNonEmptyText(bubbles[STUDIO_LOCALES[ti]])) locCovered[ti]++;

    const layout = reuseLayouts ? reuseLayouts[pi] : computeBubbleLayout(ep, p, loc);
    panelLayouts[pi] = layout;
    const s3dHits = getStage3dHeadCollisions(p, layout.boxes), wCount = layout.warnings.length + s3dHits.length;
    totalWarnings += wCount;

    const rawBs = (bubbles && bubbles[loc]) || [];
    let dialogueCount = 0, hasSfx = false;
    for (let bi = 0; bi < rawBs.length; bi++) {
      const b = rawBs[bi];
      if (!b) continue;
      if (String(b.text || "").trim().length > 0) dialogueCount++;
      if (!hasSfx && String(b.sfx || "").trim().length > 0) hasSfx = true;
    }
    if (hasSfx) sfxPanels++;

    const issues = [];
    if (!hasDesc) issues.push("Panel description is missing or too short (<8 chars).");
    if (layersComplete < 4) issues.push(`Only ${layersComplete}/4 artwork layers visible.`);
    if (dialogueCount === 0) issues.push(`No dialogue bubble in locale ${loc}.`);
    if (layout.warnings.length > 0) issues.push(`${layout.warnings.length} bubble layout warning(s) detected.`);
    if (s3dHits.length > 0) issues.push(`${s3dHits.length} bubble(s) collide with projected Stage-3D headBbox.`);
    const pScore = clampBps(
      Math.round(pCons * 0.35) + Math.round((hasDesc ? 9600 : 4000) * 0.2) +
      Math.round((layersComplete / 4) * 9600 * 0.2) + Math.round((dialogueCount > 0 ? 9600 : 3800) * 0.15) +
      Math.round(Math.max(4000, 9600 - wCount * 1600) * 0.1)
    );
    l3Panels[pi] = {
      panelIndex: p.panelIndex, title: p.title || `Panel ${p.panelIndex}`, consistencyBps: pCons,
      hasDescription: hasDesc, camera: p.camera || "", lens: p.lens || "",
      layersComplete, dialogueCount, layoutWarnings: wCount,
      compositeBps: pScore, grade: scoreToGrade(pScore), issues
    };
  }

  let localeCoverageSum = 0;
  if (panels.length > 0) for (let ti = 0; ti < STUDIO_LOCALES.length; ti++) localeCoverageSum += locCovered[ti] / panels.length;
  const panelConsistency = panels.length ? Math.round(panelConsSum / panels.length) : 0;
  const consistencyBps = allValidPrimary ? Math.min(9900, panelConsistency) : Math.min(7900, panelConsistency);
  const spatialBps = panels.length ? Math.round((hasDescCount / panels.length) * 9500) : 0;
  const dialogueBps = panels.length ? Math.round((filledQcBubbles / panels.length) * 9600) : 0;
  const layoutBps = (LAYOUT_MODES.includes(ep.layout?.mode) && panels.length >= 1) ? 9460 : 7200;
  const weightedOodaBps = wasmExports
    ? wasmExports.world_wasm_weighted_ooda_bps(consistencyBps, spatialBps, dialogueBps, layoutBps)
    : Math.floor((consistencyBps * 35 + spatialBps * 25 + dialogueBps * 20 + layoutBps * 20) / 100);
  const eligibleToPublish = wasmExports
    ? wasmExports.world_wasm_release_eligible(consistencyBps, spatialBps, dialogueBps, layoutBps, ep.ownerApproved ? 1 : 0) === 1
    : Boolean(ep.ownerApproved && consistencyBps >= 8500 && weightedOodaBps >= 8400);

  return {
    consistencyBps, spatialBps, dialogueBps, layoutBps, weightedOodaBps, eligibleToPublish,
    completeLayerPanels, totalLayerPoints, distinctLensesCount: distinctLenses.size, adjacentRepeats,
    localeCoverageSum, totalWarnings, sfxPanels, l3Panels, panelLayouts, allValidCharColors, validPaletteCount
  };
}

function evaluateScorecardCore(episode, wasmExports = null, options = {}, reuse = null) {
  const ep = episode && typeof episode === "object" ? episode : {};
  const panels = Array.isArray(ep.panels) ? ep.panels : [];
  const chars = Array.isArray(ep.characters) ? ep.characters : [];
  const stages = Array.isArray(ep.stages) ? ep.stages : [];
  const qcLoc = STUDIO_LOCALES.includes(ep.activeLocale) ? ep.activeLocale : (STUDIO_LOCALES.includes(ep.defaultLocale) ? ep.defaultLocale : "vi-VN");
  const loc = STUDIO_LOCALES.includes(options.locale) ? options.locale : qcLoc;
  const pm = reuse?.reusePanels ? reuse.meta : computePanelMetrics(ep, panels, chars, qcLoc, loc, wasmExports, reuse?.reuseLayouts ? reuse.meta.panelLayouts : null);

  const logline = String(ep.arc?.logline || "").trim(), loglineBad = isPlaceholderLogline(logline);
  const loglineScore = loglineBad ? 4800 : (logline.length >= 40 && logline.length <= 240 ? 9600 : (logline.length >= 24 ? 8800 : 7600));
  const tension = reuse?.reuseTension ? reuse.meta.tension : computeTensionScore(ep.arc?.tensionCurve, panels.length);
  const s2Opts = Array.isArray(stages.find((s) => Number(s.step) === 2)?.options) ? stages.find((s) => Number(s.step) === 2).options : [];
  const uniqueOpts = new Set();
  for (let i = 0; i < s2Opts.length; i++) { const s = String(s2Opts[i]?.summary || s2Opts[i]?.label || "").trim().toLowerCase(); if (s) uniqueOpts.add(s); }
  const branchScore = uniqueOpts.size >= 3 ? 9600 : uniqueOpts.size === 2 ? 7800 : uniqueOpts.size === 1 ? 6000 : 4000;
  const cliff = String(ep.arc?.cliffhanger || "").trim();
  const cliffScore = isPlaceholderCliffhanger(cliff) ? 5000 : (cliff.length >= 28 ? 9500 : 8400);

  const paletteScore = clampBps((pm.allValidCharColors ? 5200 : (chars.length ? 2600 : 0)) + Math.min(4, pm.validPaletteCount) * 1150);
  const targetVariety = Math.min(Math.max(1, panels.length), 4);
  const lensScore = panels.length === 0 ? 0 : clampBps(Math.round((Math.min(pm.distinctLensesCount, targetVariety) / targetVariety) * 9000) + 800 - pm.adjacentRepeats * 800);
  const layerScore = panels.length === 0 ? 0 : clampBps(Math.round((pm.completeLayerPanels / panels.length) * 8000) + Math.round((pm.totalLayerPoints / panels.length) * 1600));
  const parityScore = panels.length === 0 ? 0 : clampBps(Math.round((pm.localeCoverageSum / STUDIO_LOCALES.length) * 9700));
  const safeZoneScore = panels.length === 0 ? 0 : clampBps(9600 - pm.totalWarnings * 1200);
  const sfxScore = panels.length === 0 ? 0 : clampBps(Math.min(9600, Math.round((pm.sfxPanels / Math.max(1, Math.ceil(panels.length / 2))) * 9400)));
  const uniqueness = reuse?.reuseText ? reuse.meta.uniqueness : compute6GramUniqueness(ep);
  const schemaPassed = (ep.schemaVersion ? 1 : 0) + (ep.episodeId ? 1 : 0) + (ep.seriesSlug ? 1 : 0) +
    (ep.lww && Number.isFinite(Number(ep.lww.writeMs)) ? 1 : 0) + (stages.length === 7 ? 1 : 0) + (LAYOUT_MODES.includes(ep.layout?.mode) ? 1 : 0);
  const provenanceScore = clampBps(Math.round((schemaPassed / 6) * 9700));
  const ownerScore = ep.ownerApproved ? 10000 : 4000;

  const l2Axes = [
    makeAxis("logline_hook", "narrative", "Logline Hook", loglineScore, 25, loglineBad ? "Default or short placeholder logline" : `${logline.length} chars`, "Replace placeholder logline with protagonist, conflict, and stakes.", 2, "three-act-tension-planner"),
    makeAxis("tension_curve", "narrative", "3-Act Tension Curve", tension.score, 25, tension.evidence, "Shape an escalating tensionCurve ending >= 85 toward climax.", 2, "three-act-tension-planner"),
    makeAxis("branch_diversity", "narrative", "Branch Diversity (A/B/C)", branchScore, 25, `${uniqueOpts.size} distinct Step 2 option(s)`, "Provide at least 3 distinct story branches (A/B/C) in Step 2.", 2, "three-act-tension-planner"),
    makeAxis("cliffhanger_payoff", "narrative", "Cliffhanger Payoff", cliffScore, 25, isPlaceholderCliffhanger(cliff) ? "Placeholder or missing cliffhanger" : `${cliff.length} chars`, "Write a sharp unanswered cliffhanger hook tied to the final panel.", 2, "three-act-tension-planner"),
    makeAxis("character_consistency", "visual", "Character Consistency", pm.consistencyBps, 25, `Mean ${pm.consistencyBps} bps across ${panels.length} panel(s)`, "Align character outfits, anchors, and panel consistencyBps >= 8500.", 1, "comic-world-bible-architect"),
    makeAxis("color_palette_integrity", "visual", "Color Palette Integrity", paletteScore, 25, `${pm.validPaletteCount} valid world swatch(es), cast hex valid=${pm.allValidCharColors}`, "Normalize #RRGGBB character anchors and maintain >= 4 palette swatches.", 1, "comic-world-bible-architect"),
    makeAxis("camera_lens_variety", "visual", "Camera & Lens Variety", lensScore, 25, `${pm.distinctLensesCount} unique lens(es), ${pm.adjacentRepeats} adjacent repeat(s)`, "Rotate focal lengths across 18mm-85mm so consecutive panels feel cinematic.", 3, "cinematic-camera-director"),
    makeAxis("layer_decomposition", "visual", "4-Layer Decomposition", layerScore, 25, `${pm.completeLayerPanels}/${panels.length} panels have all 4 visible layers`, "Ensure background, character, prop, and fx layers are visible and annotated.", 5, "liteca-dit-art-director"),
    makeAxis("dialogue_coverage", "localization", "Dialogue Coverage", pm.dialogueBps, 25, `Active locale ${loc} coverage score ${pm.dialogueBps} bps`, `Fill crisp dialogue beats for every panel missing ${loc} bubbles.`, 6, "multilocale-comic-transcreator"),
    makeAxis("bubble_safe_zones", "localization", "Bubble Safe Zones", safeZoneScore, 25, `${pm.totalWarnings} SVG layout warning(s) in ${loc}`, "Move colliding bubbles to computeBubbleLayout safe coordinates.", 6, "multilocale-comic-transcreator"),
    makeAxis("multilocale_parity", "localization", "Multi-Locale Parity", parityScore, 25, `4-locale mean coverage ${Math.round((pm.localeCoverageSum / STUDIO_LOCALES.length) * 100)}%`, "Populate vi-VN, en-US, ja-JP, and ko-KR bubble tracks for all panels.", 6, "multilocale-comic-transcreator"),
    makeAxis("sfx_readability", "localization", "SFX Readability", sfxScore, 25, `${pm.sfxPanels}/${panels.length} panel(s) carry kinetic SFX`, "Add concise kinetic SFX (<= 14 chars) to peak/action panels.", 6, "multilocale-comic-transcreator"),
    makeAxis("wasm_ooda_gate", "governance", "WASM OODA Kernel Gate", pm.weightedOodaBps, 25, `weightedOodaBps=${pm.weightedOodaBps}`, "Lift consistency, spatial description, dialogue, and layout scores >= 8400 bps.", 7, "ooda-continuity-auditor"),
    makeAxis("owner_approval", "governance", "Owner Approval Gate", ownerScore, 25, ep.ownerApproved ? "Explicitly approved" : "Pending owner approval", "Obtain explicit human Owner Approval before publishing.", 7, "ooda-continuity-auditor"),
    makeAxis("originality_uniqueness", "governance", "Originality & 6-Gram Guard", uniqueness.score, 25, uniqueness.evidence, "Rewrite repeated 6-gram text sequences for transformative originality.", 1, "originality-6gram-guard"),
    makeAxis("schema_provenance", "governance", "Schema & LWW Provenance", provenanceScore, 25, `${schemaPassed}/6 provenance invariants met`, "Ensure schemaVersion, episodeId, seriesSlug, 7 stages, and LWW clock are intact.", 7, "ooda-continuity-auditor")
  ];

  const l1Pillars = PILLAR_DEFS.map(([id, label, weight], pi) => {
    const start = pi * 4;
    let wSum = 0, totalW = 0;
    const axisIds = new Array(4);
    for (let j = 0; j < 4; j++) { const a = l2Axes[start + j]; wSum += a.scoreBps * a.weight; totalW += a.weight; axisIds[j] = a.id; }
    const scoreBps = clampBps(wSum / (totalW || 1));
    return { id, label, weight, scoreBps, grade: scoreToGrade(scoreBps), status: statusFromBps(scoreBps), axisIds };
  });
  const compositeBps = clampBps((l1Pillars[0].scoreBps * 25 + l1Pillars[1].scoreBps * 30 + l1Pillars[2].scoreBps * 25 + l1Pillars[3].scoreBps * 20) / 100);
  const grade = scoreToGrade(compositeBps);

  const l3Steps = new Array(7);
  for (let step = 1; step <= 7; step++) {
    let sum = 0, cnt = 0;
    const axisIds = [], issues = [];
    for (let ai = 0; ai < l2Axes.length; ai++) {
      const a = l2Axes[ai];
      if (a.targetStep !== step) continue;
      sum += a.scoreBps; cnt++; axisIds.push(a.id);
      if (a.status !== "pass") issues.push(a.remediation);
    }
    const avg = cnt ? clampBps(sum / cnt) : (step === 4 ? pm.layoutBps : compositeBps);
    l3Steps[step - 1] = { step, scoreBps: avg, grade: scoreToGrade(avg), status: statusFromBps(avg), axisIds, issues };
  }
  const weakestAxes = [...l2Axes].sort((a, b) => a.scoreBps - b.scoreBps).slice(0, 5)
    .map(({ id, pillarId, label, scoreBps, grade: g, status, remediation, targetStep, recommendedSkillId }) => ({ id, pillarId, label, scoreBps, grade: g, status, remediation, targetStep, recommendedSkillId }));
  const remediation = weakestAxes.filter((a) => a.scoreBps < 9000).map((a) => ({
    axisId: a.id, severity: a.scoreBps < 7000 ? "blocking" : "advisory",
    targetStep: a.targetStep, recommendedSkillId: a.recommendedSkillId, hint: a.remediation
  }));

  return {
    scorecard: {
      version: "2.0", locale: loc, compositeBps, grade, releaseEligible: pm.eligibleToPublish, wasmOodaBps: pm.weightedOodaBps,
      levels: { l1Pillars, l2Axes, l3Steps, l3Panels: pm.l3Panels }, weakestAxes, remediation,
      summary: `Score ${compositeBps} bps (${grade}) | WASM OODA ${pm.weightedOodaBps} bps | ${panels.length} panels | ${pm.totalWarnings} layout warning(s) | ${pm.eligibleToPublish ? "Release eligible" : "Not yet eligible"}`
    },
    meta: { ...pm, tension, uniqueness }
  };
}

export function evaluateMultiLevelScorecard(episode, wasmExports = null, options = {}) {
  return evaluateScorecardCore(episode, wasmExports, options, null).scorecard;
}

function applyExternalPatch(candidate, rawPatch, changes) {
  if (!rawPatch || typeof rawPatch !== "object" || Array.isArray(rawPatch)) return;
  const patch = stripSecretsDeep(sanitizeObject(rawPatch));
  if (patch.arc && typeof patch.arc === "object") {
    candidate.arc = candidate.arc || {};
    for (const k of ["logline", "act1", "act2", "act3", "cliffhanger"]) {
      if (typeof patch.arc[k] === "string" && patch.arc[k].trim()) {
        candidate.arc[k] = stripBidiAndControls(patch.arc[k]).trim().slice(0, 400);
        changes.push(`Applied externalPatch.arc.${k}`);
      }
    }
    if (Array.isArray(patch.arc.tensionCurve) && patch.arc.tensionCurve.length > 0) {
      candidate.arc.tensionCurve = patch.arc.tensionCurve.slice(0, 24).map((v) => Math.max(0, Math.min(100, Math.round(Number(v) || 50))));
      changes.push("Applied externalPatch.arc.tensionCurve");
    }
  }
  if (patch.world && typeof patch.world === "object") {
    candidate.world = candidate.world || {};
    for (const k of ["setting", "lighting", "artStyle"]) {
      if (typeof patch.world[k] === "string" && patch.world[k].trim()) {
        candidate.world[k] = stripBidiAndControls(patch.world[k]).trim().slice(0, 400);
        changes.push(`Applied externalPatch.world.${k}`);
      }
    }
  }
  if (Array.isArray(patch.panels) && Array.isArray(candidate.panels)) {
    for (const pp of patch.panels.slice(0, 24)) {
      if (!pp || typeof pp !== "object") continue;
      const target = candidate.panels.find((p) => Number(p.panelIndex) === Number(pp.panelIndex));
      if (!target) continue;
      for (const k of ["title", "description", "camera", "lens", "innerMonologue", "blocking"]) {
        if (typeof pp[k] === "string" && pp[k].trim()) {
          target[k] = stripBidiAndControls(pp[k]).trim().slice(0, 600);
          changes.push(`Updated panel ${target.panelIndex}.${k} from externalPatch`);
        }
      }
    }
  }
}

function pickWeakestImprovableAxis(l2Axes, targetStep) {
  const stepFilter = targetStep ? Number(targetStep) : 0;
  let best = null;
  for (let i = 0; i < l2Axes.length; i++) {
    const a = l2Axes[i];
    if (NON_IMPROVABLE_AXES.has(a.id) || a.scoreBps >= 9600 || (stepFilter && a.targetStep !== stepFilter)) continue;
    if (!best || a.scoreBps < best.scoreBps) best = a;
  }
  return best?.id || null;
}

function canAxisChange(episode, axis, loc, layouts) {
  if (!axis || !REFINABLE_AXES.has(axis)) return false;
  const panels = Array.isArray(episode.panels) ? episode.panels : [];
  if (axis === "camera_lens_variety") return panels.some((p, i) => p.lens !== LENS_ROTATION[i % LENS_ROTATION.length]);
  if (axis === "branch_diversity") {
    const opts = (Array.isArray(episode.stages) ? episode.stages : []).find((s) => Number(s.step) === 2)?.options || [];
    return BRANCH_DEFAULTS.some(([id]) => !opts.some((o) => o.optionId === id));
  }
  if (axis === "dialogue_coverage") return panels.some((p) => !hasNonEmptyText(p.bubbles?.[loc]));
  if (axis === "multilocale_parity") return panels.some((p) => hasNonEmptyText(p.bubbles?.[loc]) && STUDIO_LOCALES.some((t) => !hasNonEmptyText(p.bubbles?.[t])));
  if (axis === "sfx_readability") return panels.some((p) => { const l = p.bubbles?.[loc]; return Array.isArray(l) && l.length > 0 && !l.some((b) => String(b?.sfx || "").trim()); });
  if (axis === "character_consistency" || axis === "wasm_ooda_gate") {
    const chars = episode.characters || [];
    const validCast = chars.length > 0 && chars.every((c) => HEX_RE.test(String(c.primaryHex || "")) && String(c.outfit || "").trim().length >= 4);
    return panels.some((p) => String(p.description || "").trim().length < 12 || (validCast && Number(p.consistencyBps ?? 0) < 9200 && Math.min(9400, Math.max(8800, Number(p.consistencyBps ?? 8600) + 250)) > Number(p.consistencyBps ?? 0)));
  }
  if (axis === "bubble_safe_zones") {
    return panels.some((p, i) => {
      const l = layouts[i], bands = p.stage3d?.keypoints2d?.safeBubbleBands;
      return (getStage3dHeadCollisions(p, l.boxes).length > 0 && Array.isArray(bands) && bands.length > 0) || l.warnings.some((w) => w.suggestedFix);
    });
  }
  return true;
}

export function applySafeAutoRefinement(episode, opts = {}) {
  const { targetAxis = null, targetStep = null, strictRatchet = true, externalPatch = null, wasmExports = null } = opts;
  const beforeEval = evaluateScorecardCore(episode, wasmExports, {}, null);
  const before = beforeEval.scorecard, loc = before.locale;
  const chosenAxis = targetAxis ? String(targetAxis) : (!externalPatch ? pickWeakestImprovableAxis(before.levels.l2Axes, targetStep) : null);

  if (!externalPatch && !canAxisChange(episode, chosenAxis, loc, beforeEval.meta.panelLayouts)) {
    return {
      accepted: false, reason: chosenAxis ? "no_safe_change_available" : "all_improvable_axes_at_target",
      beforeBps: before.compositeBps, afterBps: before.compositeBps, deltaBps: 0,
      targetAxis: chosenAxis, appliedChanges: [], scorecard: before, episode
    };
  }

  const candidate = cloneJson(episode), appliedChanges = [];
  if (externalPatch) applyExternalPatch(candidate, externalPatch, appliedChanges);
  const panels = Array.isArray(candidate.panels) ? candidate.panels : [];
  const lead = candidate.characters?.[0]?.name || "the lead";
  const setting = String(candidate.world?.setting || "the neon frontier").replace(/\.$/, "");
  let reuse = null;

  if (chosenAxis === "logline_hook") {
    candidate.arc = candidate.arc || {};
    candidate.arc.logline = `In ${candidate.title || "this episode"}, ${lead} confronts an escalating crisis across ${setting.slice(0, 80)} before the signal collapses.`;
    appliedChanges.push("Upgraded placeholder logline using episode title, lead character, and setting");
    reuse = { reusePanels: true, reuseTension: true, reuseText: false, meta: beforeEval.meta };
  } else if (chosenAxis === "tension_curve") {
    candidate.arc = candidate.arc || {};
    const count = Math.max(4, panels.length || 6);
    candidate.arc.tensionCurve = Array.from({ length: count }, (_, i) => (i === count - 1 ? 96 : Math.min(92, 34 + Math.round((i / Math.max(1, count - 1)) * 58))));
    appliedChanges.push(`Shaped escalating ${count}-beat tension curve (34..96)`);
    reuse = { reusePanels: true, reuseTension: false, reuseText: true, meta: beforeEval.meta };
  } else if (chosenAxis === "branch_diversity") {
    candidate.stages = Array.isArray(candidate.stages) ? candidate.stages : [];
    let s2 = candidate.stages.find((s) => Number(s.step) === 2);
    if (!s2) { s2 = { step: 2, slug: "story_arc_outline", status: "ready", selectedOptionId: "s2-opt-a", upstreamSnapshot: "", options: [] }; candidate.stages.push(s2); }
    s2.options = Array.isArray(s2.options) ? s2.options : [];
    const nowIso = new Date().toISOString();
    for (const [optionId, label, summary, qualityBps] of BRANCH_DEFAULTS) {
      if (!s2.options.some((o) => o.optionId === optionId)) {
        s2.options.push({ optionId, label, summary, qualityBps, createdBy: "studio-refiner", createdAt: nowIso });
        appliedChanges.push(`Added Step 2 story branch ${optionId}`);
      }
    }
    reuse = { reusePanels: true, reuseTension: true, reuseText: true, meta: beforeEval.meta };
  } else if (chosenAxis === "cliffhanger_payoff") {
    const last = panels[panels.length - 1];
    candidate.arc = candidate.arc || {};
    candidate.arc.cliffhanger = `As ${last?.title || "the final frame"} fades, a second unknown beacon answers back—who sent it?`;
    appliedChanges.push("Drafted cliffhanger hook anchored to final panel");
    reuse = { reusePanels: true, reuseTension: true, reuseText: false, meta: beforeEval.meta };
  } else if (chosenAxis === "camera_lens_variety") {
    panels.forEach((p, idx) => { const nextLens = LENS_ROTATION[idx % LENS_ROTATION.length]; if (p.lens !== nextLens) { p.lens = nextLens; appliedChanges.push(`Panel ${p.panelIndex} lens -> ${nextLens}`); } });
    reuse = { reusePanels: false, reuseLayouts: true, reuseTension: true, reuseText: true, meta: beforeEval.meta };
  } else if (chosenAxis === "layer_decomposition") {
    for (const p of panels) {
      p.layers = p.layers && typeof p.layers === "object" ? p.layers : {};
      for (const lk of LAYER_KEYS) {
        const cur = p.layers[lk] && typeof p.layers[lk] === "object" ? p.layers[lk] : {};
        const updated = { kind: cur.kind || "svg", content: cur.content || "", assetUrl: cur.assetUrl || "", ...cur, visible: true };
        if (!String(updated.note || "").trim()) updated.note = DEFAULT_LAYER_NOTES[lk];
        if (lk === "background") { updated.skyColor = safeHex(updated.skyColor, "#0e1c24"); updated.groundColor = safeHex(updated.groundColor, "#142934"); }
        p.layers[lk] = updated;
      }
    }
    appliedChanges.push("Ensured all 4 layers (bg/char/prop/fx) exist, are visible, and carry concise notes");
    reuse = { reusePanels: false, reuseLayouts: true, reuseTension: true, reuseText: true, meta: beforeEval.meta };
  } else if (chosenAxis === "color_palette_integrity") {
    candidate.world = candidate.world || {};
    const cleanPal = (Array.isArray(candidate.world.palette) ? candidate.world.palette : []).filter((h) => HEX_RE.test(String(h || "")));
    for (const sw of DEFAULT_PALETTE) if (cleanPal.length < 4 && !cleanPal.includes(sw)) cleanPal.push(sw);
    candidate.world.palette = cleanPal;
    for (const c of candidate.characters || []) { c.primaryHex = safeHex(c.primaryHex, "#0f766e"); c.secondaryHex = safeHex(c.secondaryHex, "#ccfbf1"); }
    appliedChanges.push("Normalized #RRGGBB character anchors and expanded world palette to >= 4 swatches");
    reuse = { reusePanels: false, reuseLayouts: true, reuseTension: true, reuseText: true, meta: beforeEval.meta };
  } else if (chosenAxis === "dialogue_coverage") {
    for (const p of panels) {
      p.bubbles = p.bubbles && typeof p.bubbles === "object" ? p.bubbles : {};
      const list = Array.isArray(p.bubbles[loc]) ? p.bubbles[loc] : [];
      if (!hasNonEmptyText(list)) {
        list.push({
          bubbleId: `p${p.panelIndex}-b1-${loc}`, speaker: String(lead).toUpperCase().slice(0, 18),
          style: p.panelIndex === 1 ? "caption" : "ellipse",
          text: `${p.title || `Panel ${p.panelIndex}`}: holding position—stay sharp.`,
          sfx: "", x: 14, y: 10, width: 224, readingOrder: list.length + 1
        });
        p.bubbles[loc] = list;
        appliedChanges.push(`Added ${loc} dialogue beat on Panel ${p.panelIndex}`);
      }
    }
  } else if (chosenAxis === "bubble_safe_zones") {
    for (let pi = 0; pi < panels.length; pi++) {
      const p = panels[pi], layout = beforeEval.meta.panelLayouts[pi], list = (p.bubbles && p.bubbles[loc]) || [];
      const movedIds = new Set(), s3dHits = getStage3dHeadCollisions(p, layout.boxes);
      const bands = Array.isArray(p.stage3d?.keypoints2d?.safeBubbleBands) ? [...p.stage3d.keypoints2d.safeBubbleBands].sort((a, b) => Number(b.score || 0) - Number(a.score || 0)) : [];
      let bandCursor = 0;
      for (const hit of s3dHits) {
        if (movedIds.has(hit.bubbleId) || bands.length === 0) continue;
        const tb = list.find((b) => b.bubbleId === hit.bubbleId), band = bands[bandCursor++ % bands.length];
        if (tb && band) {
          tb.x = Math.max(6, Math.min(228, Math.round(band.x))); tb.y = Math.max(6, Math.min(166, Math.round(band.y)));
          tb.width = Math.max(120, Math.min(348 - tb.x, Math.round(band.w))); movedIds.add(hit.bubbleId);
          appliedChanges.push(`Shifted bubble ${tb.bubbleId} on Panel ${p.panelIndex} into Stage-3D safeBubbleBand`);
        }
      }
      for (const w of layout.warnings) {
        if (!w.suggestedFix || movedIds.has(w.bubbleId)) continue;
        const tb = list.find((b) => b.bubbleId === w.bubbleId);
        if (tb) { tb.x = w.suggestedFix.x; tb.y = w.suggestedFix.y; tb.width = w.suggestedFix.width; appliedChanges.push(`Adjusted bubble ${tb.bubbleId} on Panel ${p.panelIndex} to safe coords`); }
      }
    }
    reuse = { reusePanels: false, reuseLayouts: false, reuseTension: true, reuseText: true, meta: beforeEval.meta };
  } else if (chosenAxis === "multilocale_parity") {
    for (const p of panels) {
      p.bubbles = p.bubbles && typeof p.bubbles === "object" ? p.bubbles : {};
      const src = (p.bubbles[loc] || []).filter((b) => b && String(b.text || "").trim().length > 0);
      for (const tLoc of STUDIO_LOCALES) {
        if (!Array.isArray(p.bubbles[tLoc])) p.bubbles[tLoc] = [];
        if (hasNonEmptyText(p.bubbles[tLoc]) || src.length === 0) continue;
        const tag = tLoc.slice(0, 2).toUpperCase();
        p.bubbles[tLoc] = src.map((b, bi) => ({ ...b, bubbleId: `p${p.panelIndex}-b${bi + 1}-${tLoc}`, text: tLoc === loc ? b.text : `[${tag}] ${b.text}`.slice(0, 2000) }));
        appliedChanges.push(`Synced missing ${tLoc} bubble bucket on Panel ${p.panelIndex}`);
      }
    }
    reuse = { reusePanels: false, reuseLayouts: true, reuseTension: true, reuseText: false, meta: beforeEval.meta };
  } else if (chosenAxis === "sfx_readability") {
    panels.forEach((p, idx) => {
      p.bubbles = p.bubbles && typeof p.bubbles === "object" ? p.bubbles : {};
      const list = Array.isArray(p.bubbles[loc]) ? p.bubbles[loc] : [];
      if (list.length > 0 && !list.some((b) => String(b?.sfx || "").trim())) { list[0].sfx = SFX_ROTATION[idx % SFX_ROTATION.length]; appliedChanges.push(`Added SFX '${list[0].sfx}' on Panel ${p.panelIndex}`); }
    });
    reuse = { reusePanels: false, reuseLayouts: false, reuseTension: true, reuseText: true, meta: beforeEval.meta };
  } else if (chosenAxis === "character_consistency" || chosenAxis === "wasm_ooda_gate") {
    const validCast = (candidate.characters || []).length > 0 && candidate.characters.every((c) => HEX_RE.test(String(c.primaryHex || "")) && String(c.outfit || "").trim().length >= 4);
    for (const p of panels) {
      if (String(p.description || "").trim().length < 12) { p.description = `${p.title || `Panel ${p.panelIndex}`} framed in ${p.lens || "35mm"} ${p.camera || "medium shot"} featuring ${lead}.`; appliedChanges.push(`Enriched description on Panel ${p.panelIndex}`); }
      if (validCast && Number(p.consistencyBps ?? 0) < 9200) {
        const nextVal = Math.min(9400, Math.max(8800, Number(p.consistencyBps ?? 8600) + 250));
        if (nextVal > Number(p.consistencyBps ?? 0)) { p.consistencyBps = nextVal; appliedChanges.push(`Raised Panel ${p.panelIndex} consistencyBps -> ${nextVal} (verified cast hex & outfit)`); }
      }
    }
    reuse = { reusePanels: false, reuseLayouts: true, reuseTension: true, reuseText: false, meta: beforeEval.meta };
  }

  if (appliedChanges.length === 0) {
    return {
      accepted: false, reason: chosenAxis ? "no_safe_change_available" : "all_improvable_axes_at_target",
      beforeBps: before.compositeBps, afterBps: before.compositeBps, deltaBps: 0,
      targetAxis: chosenAxis, appliedChanges: [], scorecard: before, episode
    };
  }

  candidate.lww = advanceLwwClock(candidate.lww, 3);
  const after = evaluateScorecardCore(candidate, wasmExports, {}, externalPatch ? null : reuse).scorecard;
  const deltaBps = after.compositeBps - before.compositeBps;
  if (strictRatchet && after.compositeBps < before.compositeBps) {
    return { accepted: false, reason: "ratchet_rejected_regression", beforeBps: before.compositeBps, afterBps: after.compositeBps, deltaBps, targetAxis: chosenAxis, appliedChanges, scorecard: before, episode };
  }
  return { accepted: true, reason: deltaBps > 0 ? "improved" : "applied_neutral", beforeBps: before.compositeBps, afterBps: after.compositeBps, deltaBps, targetAxis: chosenAxis, appliedChanges, scorecard: after, episode: candidate };
}
