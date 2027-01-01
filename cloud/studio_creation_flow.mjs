/**
 * Pure zero-import creation-flow leaf for AIKit Comic Studio (Wave 3):
 * Starter Template Gallery, O(N) Story-to-Panel Script Splitter, Midjourney/ComfyUI
 * Recipe Composer + FNV-1a Remix Diff, Non-Destructive Layer Stack, and Quick-Create Builder.
 */

export const MAX_SCRIPT_BYTES = 32 * 1024;
export const MAX_PANELS = 24;
export const ALLOWED_ASPECT_RATIOS = Object.freeze(["1:1", "4:5", "9:16", "16:9", "2:3"]);
export const TEMPLATE_LAYOUTS = Object.freeze(["webtoon_vertical", "four_koma", "grid_2x2", "grid_3x2", "shonen_diagonal", "splash_hero"]);
export const LAYER_KINDS = Object.freeze(["background", "character", "fx", "ink_line", "mask", "speech_bubbles"]);
export const BLEND_MODES = Object.freeze(["normal", "multiply", "screen", "overlay"]);

const VALID_LOCALES = new Set(["vi-VN", "en-US", "ja-JP", "ko-KR"]);
const VALID_SEC_TIERS = new Set(["org_private", "tee_attested", "public_spot"]);
const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const BIDI_CTRL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200e-\u200f\u2028-\u2029\u202a-\u202e\u2066-\u2069]/g;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const STAGE_SLUGS = Object.freeze([
  "", "world_character_bible", "story_arc_outline", "scene_panel_script",
  "storyboard_layout", "layered_panel_artwork", "speech_bubbles_locales", "continuity_qc_publish"
]);
const LAYER_MAP = Object.freeze({
  webtoon_vertical: { mode: "webtoon", columns: 1, gutterPx: 18, webtoonWidth: 800, pageWidth: 960 },
  four_koma: { mode: "page", columns: 1, gutterPx: 12, webtoonWidth: 720, pageWidth: 760 },
  grid_2x2: { mode: "page", columns: 2, gutterPx: 14, webtoonWidth: 800, pageWidth: 1120 },
  grid_3x2: { mode: "page", columns: 3, gutterPx: 12, webtoonWidth: 840, pageWidth: 1280 },
  shonen_diagonal: { mode: "diagonal", columns: 2, gutterPx: 10, webtoonWidth: 800, pageWidth: 1160 },
  splash_hero: { mode: "widescreen", columns: 2, gutterPx: 12, webtoonWidth: 860, pageWidth: 1280 }
});
const TE = new TextEncoder();

export const STARTER_TEMPLATES = Object.freeze([
  Object.freeze({
    id: "action-shonen", name: "Action Shonen Impact", genre: "Action / Shonen",
    layout: "shonen_diagonal", aspectRatio: "2:3", rtl: false, speedlines: true, screentone: "dot-coarse",
    styleId: "dynamic-ink-cel", swatches: Object.freeze(["#dc2626", "#f59e0b", "#0f172a", "#f8fafc"]),
    lighting: "High-contrast sunset rim light", setting: "Fractured skybridge above District 4",
    sampleBeats: Object.freeze([
      "Wide establishing shot across the collapsing skybridge as sirens rise.",
      "HERO: I only get one jump before the lock snaps! [SFX: CRACK!]",
      "Close-up charge, energy flaring across the gauntlet as debris lifts.",
      "Impact splash landing squarely ahead of the rival silhouette. [SFX: BOOM!]"
    ])
  }),
  Object.freeze({
    id: "slice-of-life-4koma", name: "Slice-of-Life 4-Koma", genre: "Slice of Life / Comedy",
    layout: "four_koma", aspectRatio: "4:5", rtl: false, speedlines: false, screentone: "paper-soft",
    styleId: "warm-editorial", swatches: Object.freeze(["#0d9488", "#fbbf24", "#fff7ed", "#334155"]),
    lighting: "Soft morning cafe window bounce", setting: "Corner bakery beside the tram stop",
    sampleBeats: Object.freeze([
      "Setup: morning rush at the bakery counter with fresh steam rising.",
      "BARISTA: Remember, decaf for the captain today. [SFX: POUR]",
      "Twist: the sleepy captain swaps the mugs without blinking.",
      "Punchline: double espresso hits and the timetable flies off the desk. [SFX: PING!]"
    ])
  }),
  Object.freeze({
    id: "cyberpunk-webtoon", name: "Cyberpunk Vertical Webtoon", genre: "Hard Sci-Fi / Cyberpunk",
    layout: "webtoon_vertical", aspectRatio: "9:16", rtl: false, speedlines: true, screentone: "halftone-cyan",
    styleId: "neon-webtoon-cel", swatches: Object.freeze(["#0f766e", "#f59e0b", "#0e1c24", "#ecf3f6"]),
    lighting: "Rain-soaked teal & amber neon contrast", setting: "Neon overpass overlooking Sector 9 relay towers",
    sampleBeats: Object.freeze([
      "Establishing rain sweep over Sector 9 towers flashing an unauthorized beacon.",
      "LINH: That carrier frequency vanished three years ago. [SFX: BEEP]",
      "Close-up visor reflection decoding the encrypted relay coordinates.",
      "Cliffhanger: a shadow silhouette answers back from the rooftop edge. [SFX: HUMMM]"
    ])
  }),
  Object.freeze({
    id: "mystery-noir-ltr", name: "Mystery Noir 2x2", genre: "Mystery / Noir",
    layout: "grid_2x2", aspectRatio: "4:5", rtl: false, speedlines: false, screentone: "noir-hatch",
    styleId: "ink-noir-amber", swatches: Object.freeze(["#f59e0b", "#64748b", "#090d16", "#e2e8f0"]),
    lighting: "Low-key Venetian blind shadow bands", setting: "Late-night archive room beneath Central Station",
    sampleBeats: Object.freeze([
      "Wide shot of the wet archive floor lit by a single brass desk lamp.",
      "DETECTIVE: Stamp date predates the fire by twelve hours. [SFX: RUSTLE]",
      "Close-up magnifying glass resting on a torn transit stub.",
      "Doorway silhouette clicking off the stairwell switch. [SFX: CLICK]"
    ])
  }),
  Object.freeze({
    id: "kids-adventure", name: "Kids Explorer Grid 3x2", genre: "Adventure / Family",
    layout: "grid_3x2", aspectRatio: "16:9", rtl: false, speedlines: true, screentone: "none",
    styleId: "bright-storybook", swatches: Object.freeze(["#0284c7", "#16a34a", "#facc15", "#fef9c3"]),
    lighting: "Sunlit meadow daylight with crisp skies", setting: "Floating treehouse observatory above Cloud Valley",
    sampleBeats: Object.freeze([
      "Wide view of the painted treehouse kite drifting over green hills.",
      "MAYA: The compass needle is spinning straight at the cloud arch!",
      "Friends pack the lantern map and rope ladder in excitement.",
      "Crossing the bouncy vine bridge with birds soaring below. [SFX: WHOOSH!]",
      "Close-up discovering a glowing star-shaped seed inside a hollow log.",
      "Celebration splash watching the map draw a brand-new island path. [SFX: SPARKLE]"
    ])
  }),
  Object.freeze({
    id: "manga-rtl-hero", name: "Manga RTL Hero Splash", genre: "Manga / Dramatic",
    layout: "splash_hero", aspectRatio: "1:1", rtl: true, speedlines: true, screentone: "g-pen-dense",
    styleId: "mono-screentone", swatches: Object.freeze(["#111827", "#e11d48", "#f1f5f9", "#475569"]),
    lighting: "Stark monochrome spot with crimson accent", setting: "Rainy courtyard of the old clocktower",
    sampleBeats: Object.freeze([
      "Silent wide frame: clock hands lock at midnight in falling rain.",
      "RONIN: Wait for the final chime before moving.",
      "Low-angle focus on rainwater dripping off the katana guard. [SFX: DRIP]",
      "Dramatic RTL hero splash slicing diagonally across the courtyard. [SFX: SLASH!]"
    ])
  })
]);

const TEMPLATE_BY_ID = new Map(STARTER_TEMPLATES.map((t) => [t.id, t]));

const httpErr = (msg, status = 400) => Object.assign(new Error(msg), { status });
const clampInt = (raw, min, max, fb) => { const n = Number(raw); return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fb; };
const clampNum = (raw, min, max, fb) => { const n = Number(raw); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb; };
const stripCtrl = (raw, maxLen, keepNl = false) => {
  let s = String(raw ?? "").replace(BIDI_CTRL_RE, "");
  if (!keepNl) s = s.replace(/[\r\n\t]+/g, " ");
  return s.trim().slice(0, maxLen);
};
const safeHex = (raw, fb) => (HEX_RE.test(String(raw ?? "")) ? String(raw) : fb);
const slug = (raw, fb) => {
  const s = String(raw ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
  return s || fb;
};
const utf8Bytes = (s) => TE.encode(s).byteLength;

function cleanPlainObj(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {};
  for (const k of Object.keys(raw)) if (!DANGEROUS_KEYS.has(k)) out[k] = raw[k];
  return out;
}

export function fnv1a32(str) {
  let h = 0x811c9dc5;
  const s = String(str ?? "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

function splitmix32(seed) {
  let z = (seed + 0x9e3779b9) >>> 0;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
  return (z ^ (z >>> 16)) >>> 0;
}

export function getTemplatesPayload() {
  return {
    templates: STARTER_TEMPLATES,
    aspects: ALLOWED_ASPECT_RATIOS,
    layouts: TEMPLATE_LAYOUTS,
    count: STARTER_TEMPLATES.length
  };
}

function inferCameraAndPose(chunk, idx, total) {
  const low = chunk.toLowerCase();
  if (low.includes("close-up") || low.includes("closeup") || low.includes("visor")) return { camera: "closeup-visor", lens: "85mm", pose: "closeup-visor" };
  if (low.includes("splash") || low.includes("impact") || low.includes("slam") || low.includes("jump")) return { camera: "dramatic-splash", lens: "18mm", pose: "action" };
  if (low.includes("wide") || low.includes("establishing") || idx === 0) return { camera: "wide-establishing", lens: "24mm", pose: "distant" };
  if (low.includes("low-angle") || low.includes("shadow") || low.includes("silhouette")) return { camera: "low-angle-hero", lens: "28mm", pose: "standing" };
  if (low.includes("friends") || low.includes("duo") || low.includes("rival")) return { camera: "medium-two-shot", lens: "35mm", pose: "duo" };
  if (idx === total - 1) return { camera: "cliffhanger-push", lens: "50mm", pose: "standing" };
  return { camera: "medium-shot", lens: idx % 2 ? "50mm" : "35mm", pose: "standing" };
}

function extractBeatFields(rawBeat) {
  let sfx = "";
  let text = rawBeat;
  const bracketIdx = text.indexOf("[SFX:");
  if (bracketIdx >= 0) {
    const endIdx = text.indexOf("]", bracketIdx);
    if (endIdx > bracketIdx) {
      sfx = stripCtrl(text.slice(bracketIdx + 5, endIdx), 16);
      text = `${text.slice(0, bracketIdx)} ${text.slice(endIdx + 1)}`.trim();
    }
  }
  let speaker = "";
  let dialogue = "";
  const colonIdx = text.indexOf(":");
  if (colonIdx > 0 && colonIdx <= 24) {
    const head = text.slice(0, colonIdx).trim();
    const isSpeaker = /^[\p{Lu}\p{M}0-9_ -]{2,22}$/u.test(head.normalize("NFC")) && !/^(SETUP|TWIST|PUNCHLINE|PANEL|BEAT|SCENE|CLIFFHANGER|KHUNG)$/i.test(head);
    if (isSpeaker) {
      speaker = head.slice(0, 20);
      dialogue = stripCtrl(text.slice(colonIdx + 1), 240);
    }
  }
  if (!dialogue) {
    const q0 = text.indexOf("\"");
    if (q0 >= 0) {
      const q1 = text.indexOf("\"", q0 + 1);
      if (q1 > q0 + 1) dialogue = stripCtrl(text.slice(q0 + 1, q1), 240);
    }
  }
  return { action: stripCtrl(text, 500), speaker, dialogue, sfx };
}

function splitRawBeats(clean) {
  const norm = clean.replace(/\r\n?/g, "\n");
  const lines = norm.split("\n");
  const isMarker = (line) => /^(?:panel|beat|scene|khung)\s*\d+\s*[:.-]/i.test(line) || /^\d{1,2}[.)]\s+/.test(line) || /^#+\s+/.test(line);
  const grouped = /\n[ \t]*\n/.test(norm) || lines.some((l) => isMarker(l.trim()));
  const blocks = [];
  let cur = [];
  const flush = () => { if (cur.length) { const j = cur.join(" ").trim(); if (j) blocks.push(j); cur = []; } };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) { flush(); continue; }
    if (isMarker(line)) {
      flush();
      cur.push(line.replace(/^(?:(?:panel|beat|scene|khung)\s*\d+\s*[:.-]|\d{1,2}[.)]|#+)\s*/i, ""));
    } else if (grouped) {
      cur.push(line);
    } else {
      flush();
      cur.push(line);
    }
  }
  flush();
  if (blocks.length === 1 && blocks[0].length > 90) {
    const sents = [];
    let start = 0;
    const src = blocks[0];
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if ((ch === "." || ch === "!" || ch === "?") && (i + 1 === src.length || src[i + 1] === " ")) {
        const piece = src.slice(start, i + 1).trim();
        if (piece) sents.push(piece);
        start = i + 1;
      }
    }
    const tail = src.slice(start).trim();
    if (tail) sents.push(tail);
    if (sents.length > 1) return sents;
  }
  return blocks;
}

export function splitStoryToPanels(text, opts = {}) {
  if (typeof text !== "string") throw httpErr("script text must be a string", 400);
  const bytes = utf8Bytes(text);
  if (bytes > MAX_SCRIPT_BYTES) throw httpErr(`script exceeds ${MAX_SCRIPT_BYTES} byte limit`, 413);
  const clean = text.replace(BIDI_CTRL_RE, "").trim();
  if (!clean) throw httpErr("script text cannot be empty", 400);
  const maxPanels = clampInt(opts.maxPanels, 1, MAX_PANELS, 6);
  const rawBeats = splitRawBeats(clean);
  if (rawBeats.length === 0) throw httpErr("script produced zero usable panel beats", 400);
  const truncated = rawBeats.length > maxPanels;
  const chosen = rawBeats.slice(0, maxPanels);
  const total = chosen.length;
  const panels = new Array(total);
  for (let i = 0; i < total; i++) {
    const fields = extractBeatFields(chosen[i]);
    const cam = inferCameraAndPose(chosen[i], i, total);
    const pacing = i === 0 ? "hook" : i === total - 1 ? "climax" : i === Math.floor(total / 2) ? "turn" : "build";
    const tension = total === 1 ? 88 : Math.min(98, 34 + Math.round((i / (total - 1)) * 60));
    panels[i] = {
      panelIndex: i + 1,
      title: `Panel ${i + 1}`,
      action: fields.action,
      speaker: fields.speaker,
      dialogue: fields.dialogue,
      sfx: fields.sfx,
      camera: cam.camera,
      lens: cam.lens,
      pose: cam.pose,
      pacing,
      tension
    };
  }
  return { panels, panelCount: total, truncated, sourceBytes: bytes };
}

export function compactAndDedupePrompt(rawPrompt, maxChars = 480) {
  const src = stripCtrl(rawPrompt, 4096);
  if (!src) return { text: "", inputChars: 0, outputChars: 0, removedDuplicates: 0, truncated: false };
  const cap = clampInt(maxChars, 32, 2000, 480);
  const parts = src.split(/[,;]+/);
  const seen = new Set();
  const kept = [];
  let removedDuplicates = 0;
  for (let i = 0; i < parts.length; i++) {
    const tok = parts[i].replace(/\s+/g, " ").trim();
    if (!tok) continue;
    const key = tok.toLowerCase();
    if (seen.has(key)) { removedDuplicates++; continue; }
    seen.add(key);
    kept.push(tok);
  }
  let joined = kept.join(", ");
  let truncated = false;
  if (joined.length > cap) {
    truncated = true;
    const slice = joined.slice(0, cap);
    const lastComma = slice.lastIndexOf(",");
    joined = (lastComma >= 24 ? slice.slice(0, lastComma) : slice).trim();
  }
  return { text: joined, inputChars: src.length, outputChars: joined.length, removedDuplicates, truncated };
}

export function parseComposerFlags(rawPrompt) {
  const clean = stripCtrl(rawPrompt, 4096);
  const tokens = clean ? clean.split(/\s+/) : [];
  const promptToks = [];
  const flagsFound = [];
  let aspectRatio = null, seed = null, chaos = null, cref = "", sref = "", styleId = "", negativePrompt = "", steps = null, cfg = null;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok.startsWith("--")) { promptToks.push(tok); continue; }
    const flag = tok.slice(2).toLowerCase();
    const next = i + 1 < tokens.length ? tokens[i + 1] : "";
    if (!next || next.startsWith("--")) continue;
    if (flag === "ar" || flag === "aspect") {
      if (!ALLOWED_ASPECT_RATIOS.includes(next)) throw httpErr(`Invalid --${flag}: '${next.slice(0, 16)}' not in [${ALLOWED_ASPECT_RATIOS.join(", ")}]`, 400);
      aspectRatio = next; flagsFound.push("ar"); i++;
    } else if (flag === "seed") {
      if (!/^\d+$/.test(next)) throw httpErr("Invalid --seed: expected non-negative integer", 400);
      const n = Number(next);
      if (!Number.isSafeInteger(n) || n > 0xffffffff) throw httpErr("Invalid --seed: must fit uint32 (0..4294967295)", 400);
      seed = n >>> 0; flagsFound.push("seed"); i++;
    } else if (flag === "chaos") {
      if (!/^\d+$/.test(next)) throw httpErr("Invalid --chaos: expected integer 0..100", 400);
      chaos = clampInt(next, 0, 100, 0); flagsFound.push("chaos"); i++;
    } else if (flag === "steps") {
      steps = clampInt(next, 1, 150, 24); flagsFound.push("steps"); i++;
    } else if (flag === "cfg") {
      cfg = Math.round(clampNum(next, 1, 30, 7) * 10) / 10; flagsFound.push("cfg"); i++;
    } else if (flag === "cref") {
      if (next.includes("..")) throw httpErr("Invalid --cref: traversal rejected", 400);
      cref = stripCtrl(next, 128); flagsFound.push("cref"); i++;
    } else if (flag === "sref") {
      if (next.includes("..")) throw httpErr("Invalid --sref: traversal rejected", 400);
      sref = stripCtrl(next, 128); flagsFound.push("sref"); i++;
    } else if (flag === "style") {
      styleId = slug(next, "default"); flagsFound.push("style"); i++;
    } else if (flag === "no") {
      const negToks = [];
      i++;
      while (i < tokens.length && !tokens[i].startsWith("--")) { negToks.push(tokens[i]); i++; }
      i--;
      negativePrompt = stripCtrl(negToks.join(" "), 400); flagsFound.push("no");
    }
  }
  return { prompt: promptToks.join(" ").trim(), negativePrompt, aspectRatio, seed, chaos, cref, sref, styleId, steps, cfg, flagsFound };
}

function makeVariantSeeds(seed, chaos) {
  const base = (seed ^ Math.imul(chaos + 1, 0x27d4eb2d)) >>> 0;
  return [
    splitmix32(base ^ 0x11111111),
    splitmix32(base ^ 0x22222222),
    splitmix32(base ^ 0x33333333),
    splitmix32(base ^ 0x44444444)
  ];
}

export function buildRecipe(rawInput = {}) {
  const inp = cleanPlainObj(rawInput) || {};
  const parsed = parseComposerFlags(inp.prompt || "");
  const dedupe = compactAndDedupePrompt(parsed.prompt || inp.prompt || "", 480);
  const negRaw = inp.negativePrompt !== undefined ? String(inp.negativePrompt) : (parsed.negativePrompt || "blurry, watermark, baked text");
  const negativePrompt = compactAndDedupePrompt(negRaw, 320).text;
  const aspectRatio = inp.aspectRatio !== undefined
    ? (ALLOWED_ASPECT_RATIOS.includes(String(inp.aspectRatio)) ? String(inp.aspectRatio) : (() => { throw httpErr(`Invalid aspectRatio: ${String(inp.aspectRatio).slice(0, 16)}`, 400); })())
    : (parsed.aspectRatio || "9:16");
  const seed = inp.seed !== undefined
    ? ((typeof inp.seed === "number" || (typeof inp.seed === "string" && /^\d+$/.test(inp.seed.trim()))) && Number.isInteger(Number(inp.seed)) && Number(inp.seed) >= 0 && Number(inp.seed) <= 0xffffffff
      ? (Number(inp.seed) >>> 0)
      : (() => { throw httpErr("Invalid seed: expected uint32", 400); })())
    : (parsed.seed ?? fnv1a32(dedupe.text || "aikit-comic"));
  const chaos = inp.chaos !== undefined ? clampInt(inp.chaos, 0, 100, 0) : (parsed.chaos ?? 12);
  const steps = inp.steps !== undefined ? clampInt(inp.steps, 1, 150, 24) : (parsed.steps ?? 24);
  const cfg = inp.cfg !== undefined ? Math.round(clampNum(inp.cfg, 1, 30, 7) * 10) / 10 : (parsed.cfg ?? 7);
  const cref = inp.cref !== undefined ? stripCtrl(inp.cref, 128) : parsed.cref;
  const sref = inp.sref !== undefined ? stripCtrl(inp.sref, 128) : parsed.sref;
  if (cref.includes("..") || sref.includes("..")) throw httpErr("Invalid cref/sref: traversal rejected", 400);
  const templateId = inp.templateId ? slug(inp.templateId, "cyberpunk-webtoon") : "cyberpunk-webtoon";
  const styleId = inp.styleId ? slug(inp.styleId, "neon-webtoon-cel") : (parsed.styleId || TEMPLATE_BY_ID.get(templateId)?.styleId || "neon-webtoon-cel");

  const canonical = `${templateId}|${styleId}|${aspectRatio}|${seed}|${chaos}|${steps}|${cfg}|${cref}|${sref}|${dedupe.text}|${negativePrompt}`;
  const fpU32 = fnv1a32(canonical);
  return {
    schema: "aikit.recipe.v1", prompt: dedupe.text, negativePrompt, aspectRatio, styleId, templateId,
    seed, chaos, cfg, steps, cref, sref,
    fingerprint: fpU32.toString(16).padStart(8, "0"),
    fingerprintU32: fpU32, fingerprintI32: fpU32 | 0,
    variantSeeds: makeVariantSeeds(seed, chaos),
    dedupe: { inputChars: dedupe.inputChars, outputChars: dedupe.outputChars, removedDuplicates: dedupe.removedDuplicates, truncated: dedupe.truncated }
  };
}

export function remixRecipe(baseInput, patchInput = {}) {
  const base = buildRecipe(baseInput);
  const patch = cleanPlainObj(patchInput) || {};
  let nextSeed = patch.seed !== undefined ? patch.seed : base.seed;
  if (patch.variant !== undefined) {
    const m = /^V?([1-4])$/i.exec(String(patch.variant).trim());
    if (!m) throw httpErr("variant must be V1..V4 (or 1..4)", 400);
    nextSeed = base.variantSeeds[Number(m[1]) - 1];
  }
  const merged = buildRecipe({
    prompt: patch.prompt !== undefined ? patch.prompt : base.prompt,
    negativePrompt: patch.negativePrompt !== undefined ? patch.negativePrompt : base.negativePrompt,
    aspectRatio: patch.aspectRatio !== undefined ? patch.aspectRatio : base.aspectRatio,
    styleId: patch.styleId !== undefined ? patch.styleId : base.styleId,
    templateId: patch.templateId !== undefined ? patch.templateId : base.templateId,
    seed: nextSeed,
    chaos: patch.chaos !== undefined ? patch.chaos : base.chaos,
    cfg: patch.cfg !== undefined ? patch.cfg : base.cfg,
    steps: patch.steps !== undefined ? patch.steps : base.steps,
    cref: patch.cref !== undefined ? patch.cref : base.cref,
    sref: patch.sref !== undefined ? patch.sref : base.sref
  });
  const changedFields = [];
  for (const k of ["prompt", "negativePrompt", "aspectRatio", "styleId", "templateId", "seed", "chaos", "cfg", "steps", "cref", "sref"]) {
    if (base[k] !== merged[k]) changedFields.push(k);
  }
  return {
    parentFingerprint: base.fingerprint,
    recipe: merged,
    changedFields,
    changedCount: changedFields.length,
    variantSeeds: merged.variantSeeds
  };
}

export function normalizeLayerStack(rawStack) {
  const src = Array.isArray(rawStack) ? rawStack.slice(0, 16) : null;
  if (!src || src.length === 0) {
    return LAYER_KINDS.map((kind, idx) => ({
      id: `layer-${kind}`, kind, blend: kind === "ink_line" ? "multiply" : kind === "fx" ? "screen" : "normal",
      opacity: kind === "fx" ? 85 : 100, visible: true, locked: false, alphaLock: kind === "character",
      hasMask: kind === "mask", order: idx,
      bounds: kind === "speech_bubbles" ? { x: 10, y: 8, w: 340, h: 66 } : { x: 0, y: 0, w: 360, h: 220 }
    }));
  }
  const seen = new Set();
  const out = [];
  for (let i = 0; i < src.length; i++) {
    const l = cleanPlainObj(src[i]);
    if (!l) throw httpErr(`layers[${i}] must be an object`, 400);
    const kind = LAYER_KINDS.includes(l.kind) ? l.kind : "background";
    const id = slug(l.id || `layer-${kind}-${i}`, `layer-${i}`);
    if (seen.has(id)) throw httpErr(`Duplicate layer id: ${id}`, 400);
    seen.add(id);
    const b = cleanPlainObj(l.bounds) || {};
    const x = clampInt(b.x, 0, 359, 0), y = clampInt(b.y, 0, 219, 0);
    out.push({
      id, kind, blend: BLEND_MODES.includes(l.blend) ? l.blend : "normal",
      opacity: clampInt(l.opacity, 0, 100, 100), visible: l.visible !== false,
      locked: l.locked === true, alphaLock: l.alphaLock === true, hasMask: l.hasMask === true || kind === "mask",
      order: clampInt(l.order, 0, 15, i),
      bounds: { x, y, w: clampInt(b.w, 1, 360 - x, 360 - x), h: clampInt(b.h, 1, 220 - y, 220 - y) }
    });
  }
  return out;
}

/**
 * Finds the character of a panel. With a given cast, a named speaker is matched to it, and an unknown
 * one gives null so nobody is drawn in their place. Panels without a speaker show the lead.
 */
function panelCharacterFinder(chars, castGiven) {
  const key = (n) => String(n).normalize("NFC").toLowerCase().slice(0, 20).trim();
  return (speaker) => (!castGiven || !speaker ? chars[0] : chars.find((c) => key(c.name) === key(speaker)) || null);
}

function buildQuickPanels({ split, chars, castGiven, tpl, locale, layerStack, recipe }) {
  const whoIs = panelCharacterFinder(chars, castGiven);
  const unresolvedSpeakers = [];
  const panels = split.panels.map((sp, idx) => {
    const who = whoIs(sp.speaker);
    if (!who) unresolvedSpeakers.push({ panelIndex: sp.panelIndex, speaker: sp.speaker });
    const bubbles = { "vi-VN": [], "en-US": [], "ja-JP": [], "ko-KR": [] };
    bubbles[locale] = [{
      bubbleId: `p${sp.panelIndex}-b1-${locale}`,
      speaker: (sp.speaker || chars[0].name).toUpperCase().slice(0, 20),
      style: idx === 0 ? "caption" : "ellipse",
      text: sp.dialogue || sp.action.slice(0, 120),
      sfx: sp.sfx,
      x: 14, y: 10, width: 248, readingOrder: 1
    }];
    return {
      panelIndex: sp.panelIndex, title: sp.title, camera: sp.camera, lens: sp.lens,
      description: sp.action, blocking: `${who ? who.name : sp.speaker} ${sp.pose} (${sp.pacing})`,
      innerMonologue: "", backendSlug: "svg-vector-native", consistencyBps: 9200,
      layers: {
        background: { visible: true, kind: "svg", content: "", assetUrl: "", skyColor: tpl.swatches[2] || "#0e1c24", groundColor: "#142934", note: tpl.setting },
        character: { visible: Boolean(who), kind: "svg", content: "", assetUrl: "", characterId: who ? who.characterId : "", pose: sp.pose, note: `${who ? who.name : sp.speaker} (${sp.pose})` },
        prop: { visible: true, kind: "svg", content: "", assetUrl: "", propType: idx % 2 === 0 ? "console" : "tower", note: "Story prop anchor" },
        fx: { visible: true, kind: "svg", content: "", assetUrl: "", fxType: tpl.speedlines ? "burst" : "rain", note: tpl.screentone }
      },
      layerStack,
      bubbles,
      recipe: { fingerprint: recipe.fingerprint, seed: recipe.variantSeeds[idx % 4] }
    };
  });
  return { panels, unresolvedSpeakers };
}

export function buildQuickCreateEpisode(rawInput = {}, nowMs = Date.now()) {
  const inp = cleanPlainObj(rawInput) || {};
  const tplId = inp.templateId !== undefined ? slug(inp.templateId, "") : "cyberpunk-webtoon";
  const tpl = TEMPLATE_BY_ID.get(tplId);
  if (!tpl) throw httpErr(`Unknown templateId: '${String(inp.templateId).slice(0, 48)}'`, 400);

  const locale = VALID_LOCALES.has(inp.locale) ? inp.locale : "vi-VN";
  const securityTier = VALID_SEC_TIERS.has(inp.securityTier) ? inp.securityTier : "org_private";
  const title = stripCtrl(inp.title || tpl.name, 140) || tpl.name;
  const seriesSlug = slug(inp.seriesSlug || tpl.id, tpl.id);
  const ts = Number.isFinite(Number(nowMs)) && Number(nowMs) >= 0 ? Math.trunc(Number(nowMs)) : Date.now();
  const nowIso = new Date(ts).toISOString();
  const episodeId = slug(inp.episodeId || `${seriesSlug}-${String(ts).slice(-5)}`, `${seriesSlug}-ep01`);

  if (inp.script !== undefined && typeof inp.script !== "string") throw httpErr("script must be a string", 400);
  const scriptText = inp.script && inp.script.trim()
    ? inp.script
    : (Array.isArray(inp.beats) && inp.beats.length ? inp.beats.slice(0, MAX_PANELS).map((b) => String(b)).join("\n\n") : tpl.sampleBeats.join("\n\n"));
  const split = splitStoryToPanels(scriptText, { maxPanels: clampInt(inp.panelCount, 1, MAX_PANELS, tpl.sampleBeats.length) });

  const recipe = buildRecipe({
    prompt: inp.prompt || `${tpl.styleId}, ${tpl.setting}, ${tpl.lighting}`,
    negativePrompt: inp.negativePrompt,
    aspectRatio: inp.aspectRatio || tpl.aspectRatio,
    styleId: inp.styleId || tpl.styleId,
    templateId: tpl.id,
    seed: inp.seed,
    chaos: inp.chaos,
    cref: inp.cref,
    sref: inp.sref !== undefined ? inp.sref : tpl.swatches.join(",")
  });

  const leadName = stripCtrl(inp.leadName || "Lead", 60) || "Lead";
  const chars = Array.isArray(inp.characters) && inp.characters.length > 0
    ? inp.characters.slice(0, 8).map((c, i) => {
        const co = cleanPlainObj(c) || {};
        return {
          characterId: slug(co.characterId || co.name || `char-${i + 1}`, `char-${i + 1}`),
          name: stripCtrl(co.name || `Actor ${i + 1}`, 80) || `Actor ${i + 1}`,
          role: stripCtrl(co.role || (i === 0 ? "Protagonist" : "Supporting"), 80),
          primaryHex: safeHex(co.primaryHex, tpl.swatches[i % tpl.swatches.length]),
          secondaryHex: safeHex(co.secondaryHex, tpl.swatches[(i + 2) % tpl.swatches.length]),
          outfit: stripCtrl(co.outfit || "Signature jacket with clean silhouette contrast", 200),
          voiceAnchor: stripCtrl(co.voiceAnchor || "Concise, expressive, grounded", 160),
          lore: stripCtrl(co.lore || `${tpl.genre} cast anchor`, 400)
        };
      })
    : [{
        characterId: "char-lead", name: leadName, role: "Protagonist",
        primaryHex: tpl.swatches[0], secondaryHex: tpl.swatches[3] || "#ecf3f6",
        outfit: "Signature jacket with high-contrast collar", voiceAnchor: "Sharp, determined, concise",
        lore: `Starter lead for ${tpl.name}`
      }];

  const layerStack = normalizeLayerStack(inp.layerStack);
  const layCfg = LAYER_MAP[tpl.layout] || LAYER_MAP.webtoon_vertical;
  const { panels, unresolvedSpeakers } = buildQuickPanels({ split, chars, castGiven: Array.isArray(inp.characters) && inp.characters.length > 0, tpl, locale, layerStack, recipe });

  const makeQuadOpts = (step) => ["A", "B", "C", "D"].map((slot, i) => ({
    optionId: `s${step}-opt-${slot.toLowerCase()}`,
    label: `U${i + 1} / V${i + 1} (${slot})`,
    summary: `Deterministic branch ${slot} (seed ${recipe.variantSeeds[i]})`,
    seed: recipe.variantSeeds[i],
    qualityBps: 9100 + i * 100,
    createdBy: "quick-create",
    createdAt: nowIso
  }));

  const stages = [1, 2, 3, 4, 5, 6, 7].map((step) => ({
    step, slug: STAGE_SLUGS[step], status: "ready", selectedOptionId: `s${step}-opt-a`, upstreamSnapshot: "",
    options: (step === 2 || step === 5) ? makeQuadOpts(step) : [makeQuadOpts(step)[0]]
  }));

  return {
    schemaVersion: "2.0", episodeId, seriesSlug, seriesTitle: title, title, genre: tpl.genre,
    defaultLocale: locale, activeLocale: locale, securityTier, ownerApproved: false, status: "draft",
    templateId: tpl.id, rtl: tpl.rtl, speedlines: tpl.speedlines, screentone: tpl.screentone, recipe,
    world: { setting: tpl.setting, lighting: tpl.lighting, artStyle: tpl.styleId, palette: [...tpl.swatches] },
    characters: chars,
    arc: {
      logline: `In ${title}, ${chars[0].name} faces a sudden turn across ${tpl.setting.slice(0, 72)}.`,
      act1: split.panels[0]?.action || "Opening hook",
      act2: split.panels[Math.min(1, split.panels.length - 1)]?.action || "Escalation",
      act3: split.panels[split.panels.length - 1]?.action || "Climax",
      cliffhanger: `As ${split.panels[split.panels.length - 1]?.title || "the final panel"} closes, an unknown signal answers back.`,
      tensionCurve: split.panels.map((p) => p.tension)
    },
    layout: { ...layCfg, showSafeZones: true },
    stages, panels, releases: [], ...(unresolvedSpeakers.length ? { unresolvedSpeakers } : {}),
    lww: { writeMs: ts, hlcCounter: 0, writerTier: 3, updatedAt: nowIso },
    createdAt: nowIso
  };
}
