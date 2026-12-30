/**
 * Shared domain enums and boundary validators for Comic Studio & MCP 2026-07-28.
 * Security/escaping/XSS/redaction primitives live in cloud/studio_security.mjs and are re-exported here.
 */

import {
  assertSafeAssetUrl,
  assertSafeHex,
  assertSafeId,
  assertSafeSubId,
  httpError,
  stripBidiAndControls
} from "./studio_security.mjs";

export * from "./studio_security.mjs";

export const STUDIO_LOCALES = Object.freeze(["vi-VN", "en-US", "ja-JP", "ko-KR"]);
export const BUBBLE_STYLES = Object.freeze(["ellipse", "shout", "thought", "caption", "tech"]);
export const LAYOUT_MODES = Object.freeze(["webtoon", "page", "widescreen", "diagonal"]);
export const SECURITY_TIERS = Object.freeze(["org_private", "tee_attested", "public_spot"]);
export const EXPORT_FORMATS = Object.freeze([
  "webtoon_html",
  "print_html",
  "comic_dialogue_html",
  "layered_svg_json",
  "comicinfo_xml",
  "otio_9x16",
  "markdown_script"
]);
export const RENDER_BACKENDS = Object.freeze([
  "svg-vector-native",
  "nano-banana-3-layered",
  "qwen-image-layered",
  "veo3-9x16-teaser",
  "kling-motion"
]);
export const LAYER_KEYS = Object.freeze(["background", "character", "prop", "fx"]);
export const PROP_TYPES = Object.freeze(["tower", "console", "oscilloscope", "rail", "none"]);
export const FX_TYPES = Object.freeze(["rain", "beacon", "burst", "glow", "scanline", "none"]);
export const POSE_TYPES = Object.freeze(["standing", "distant", "duo", "hands", "closeup-visor", "action"]);

export const MAX_FUTURE_SKEW_MS = 24 * 60 * 60 * 1000;
export const SVG_VIEWBOX_W = 360;
export const SVG_VIEWBOX_H = 220;

export function assertStringCap(raw, maxLen, fieldName, { allowEmpty = true } = {}) {
  if (raw === undefined || raw === null) {
    if (allowEmpty) return "";
    throw httpError(`Missing required ${fieldName}`, 400);
  }
  if (typeof raw !== "string") throw httpError(`Invalid ${fieldName}: expected string`, 400);
  const clean = stripBidiAndControls(raw);
  if (!allowEmpty && clean.trim().length === 0) throw httpError(`Invalid ${fieldName}: cannot be empty`, 400);
  if (clean.length > maxLen) throw httpError(`Invalid ${fieldName}: exceeds ${maxLen} characters`, 400);
  return clean;
}

export function assertIntInRange(raw, min, max, fieldName) {
  if (typeof raw === "boolean" || raw === null || raw === undefined || raw === "") {
    throw httpError(`Invalid ${fieldName}: expected integer in ${min}..${max}`, 400);
  }
  if (typeof raw === "string" && !/^-?\d+$/.test(raw.trim())) {
    throw httpError(`Invalid ${fieldName}: expected integer in ${min}..${max}`, 400);
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) {
    throw httpError(`Invalid ${fieldName}: must be an integer between ${min} and ${max}`, 400);
  }
  return n;
}

export function assertFiniteNumber(raw, min, max, fieldName, { clamp = false } = {}) {
  if (typeof raw === "boolean" || raw === null || raw === undefined || raw === "") {
    throw httpError(`Invalid ${fieldName}: expected finite number`, 400);
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) throw httpError(`Invalid ${fieldName}: must be a finite number`, 400);
  if (clamp) return Math.max(min, Math.min(max, n));
  if (n < min || n > max) throw httpError(`Invalid ${fieldName}: must be between ${min} and ${max}`, 400);
  return n;
}

export function assertEnum(raw, allowed, fieldName) {
  const s = String(raw ?? "");
  if (!allowed.includes(s)) throw httpError(`Invalid ${fieldName}: '${s.slice(0, 48)}' not in [${allowed.join(", ")}]`, 400);
  return s;
}

export function assertSafeClockMs(raw, fieldName = "write_ms", referenceNowMs = Date.now()) {
  if (raw === undefined || raw === null) return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
    throw httpError(`Invalid ${fieldName}: must be a non-negative integer timestamp`, 400);
  }
  const maxAllowed = Math.max(Date.now(), Math.trunc(Number(referenceNowMs) || Date.now())) + MAX_FUTURE_SKEW_MS;
  if (n > maxAllowed) throw httpError(`Invalid ${fieldName}: future clock skew exceeds 24h guard`, 400);
  return n;
}

export function assertSafeHlcCounter(raw, fieldName = "hlc_counter") {
  if (raw === undefined || raw === null) return 0;
  return assertIntInRange(raw, 0, 1000000, fieldName);
}

export function validateCharactersArray(chars) {
  if (!Array.isArray(chars)) throw httpError("characters must be an array", 400);
  if (chars.length > 24) throw httpError("characters array exceeds maximum of 24 entries", 400);
  return chars.map((c, idx) => {
    if (!c || typeof c !== "object") throw httpError(`characters[${idx}] must be an object`, 400);
    const characterId = c.characterId
      ? assertSafeSubId(c.characterId, `characters[${idx}].characterId`)
      : assertSafeId(c.name || `char-${idx + 1}`, `characters[${idx}].characterId`);
    return {
      characterId,
      name: assertStringCap(c.name ?? characterId, 80, `characters[${idx}].name`, { allowEmpty: false }),
      role: assertStringCap(c.role ?? "Supporting", 80, `characters[${idx}].role`),
      primaryHex: assertSafeHex(c.primaryHex, `characters[${idx}].primaryHex`),
      secondaryHex: c.secondaryHex !== undefined ? assertSafeHex(c.secondaryHex, `characters[${idx}].secondaryHex`) : "#ccfbf1",
      outfit: assertStringCap(c.outfit ?? "", 240, `characters[${idx}].outfit`),
      voiceAnchor: assertStringCap(c.voiceAnchor ?? "", 180, `characters[${idx}].voiceAnchor`),
      lore: assertStringCap(c.lore ?? "", 600, `characters[${idx}].lore`)
    };
  });
}

export function validateWorldPatch(world) {
  if (!world || typeof world !== "object" || Array.isArray(world)) throw httpError("world must be an object", 400);
  const out = {};
  if (world.setting !== undefined) out.setting = assertStringCap(world.setting, 600, "world.setting");
  if (world.lighting !== undefined) out.lighting = assertStringCap(world.lighting, 300, "world.lighting");
  if (world.artStyle !== undefined) out.artStyle = assertStringCap(world.artStyle, 180, "world.artStyle");
  if (world.palette !== undefined) {
    if (!Array.isArray(world.palette) || world.palette.length > 8) {
      throw httpError("world.palette must be an array of up to 8 #RRGGBB colors", 400);
    }
    out.palette = world.palette.map((c, i) => assertSafeHex(c, `world.palette[${i}]`));
  }
  return out;
}

export function validateArcPatch(arc, panelCount = 24) {
  if (!arc || typeof arc !== "object" || Array.isArray(arc)) throw httpError("arc must be an object", 400);
  const out = {};
  for (const [k, cap] of [["logline", 400], ["act1", 400], ["act2", 400], ["act3", 400], ["cliffhanger", 300]]) {
    if (arc[k] !== undefined) out[k] = assertStringCap(arc[k], cap, `arc.${k}`);
  }
  if (arc.tensionCurve !== undefined) {
    if (!Array.isArray(arc.tensionCurve) || arc.tensionCurve.length === 0 || arc.tensionCurve.length > Math.max(24, panelCount)) {
      throw httpError("arc.tensionCurve must contain 1..24 integers (0..100)", 400);
    }
    out.tensionCurve = arc.tensionCurve.map((v, i) => assertIntInRange(v, 0, 100, `arc.tensionCurve[${i}]`));
  }
  return out;
}

export function validateLayoutPatch(layout) {
  if (!layout || typeof layout !== "object" || Array.isArray(layout)) throw httpError("layout must be an object", 400);
  const out = {};
  if (layout.mode !== undefined) out.mode = assertEnum(layout.mode, LAYOUT_MODES, "layout.mode");
  if (layout.gutterPx !== undefined) out.gutterPx = assertIntInRange(layout.gutterPx, 0, 64, "layout.gutterPx");
  if (layout.columns !== undefined) out.columns = assertIntInRange(layout.columns, 1, 4, "layout.columns");
  if (layout.pageWidth !== undefined) out.pageWidth = assertIntInRange(layout.pageWidth, 320, 2400, "layout.pageWidth");
  if (layout.webtoonWidth !== undefined) out.webtoonWidth = assertIntInRange(layout.webtoonWidth, 320, 1600, "layout.webtoonWidth");
  if (layout.showSafeZones !== undefined) {
    if (typeof layout.showSafeZones !== "boolean") throw httpError("layout.showSafeZones must be a boolean", 400);
    out.showSafeZones = layout.showSafeZones;
  }
  return out;
}

export function validateLayerPatch(layerKey, rawLayer) {
  if (!rawLayer || typeof rawLayer !== "object" || Array.isArray(rawLayer)) {
    throw httpError(`layers.${layerKey} must be an object`, 400);
  }
  const out = {};
  if (rawLayer.visible !== undefined) {
    if (typeof rawLayer.visible !== "boolean") throw httpError(`layers.${layerKey}.visible must be a boolean`, 400);
    out.visible = rawLayer.visible;
  }
  if (rawLayer.kind !== undefined) out.kind = assertEnum(rawLayer.kind, ["svg", "asset", "raster", "video"], `layers.${layerKey}.kind`);
  if (rawLayer.content !== undefined) out.content = assertStringCap(rawLayer.content, 500, `layers.${layerKey}.content`);
  if (rawLayer.assetUrl !== undefined) out.assetUrl = assertSafeAssetUrl(rawLayer.assetUrl, `layers.${layerKey}.assetUrl`);
  if (rawLayer.note !== undefined) out.note = assertStringCap(rawLayer.note, 240, `layers.${layerKey}.note`);
  if (layerKey === "background") {
    if (rawLayer.skyColor !== undefined) out.skyColor = assertSafeHex(rawLayer.skyColor, "layers.background.skyColor");
    if (rawLayer.groundColor !== undefined) out.groundColor = assertSafeHex(rawLayer.groundColor, "layers.background.groundColor");
  } else if (layerKey === "character") {
    if (rawLayer.characterId !== undefined && rawLayer.characterId !== "") {
      out.characterId = assertSafeSubId(rawLayer.characterId, "layers.character.characterId");
    }
    if (rawLayer.pose !== undefined) out.pose = assertEnum(rawLayer.pose, POSE_TYPES, "layers.character.pose");
  } else if (layerKey === "prop") {
    if (rawLayer.propType !== undefined) out.propType = assertEnum(rawLayer.propType, PROP_TYPES, "layers.prop.propType");
  } else if (layerKey === "fx") {
    if (rawLayer.fxType !== undefined) out.fxType = assertEnum(rawLayer.fxType, FX_TYPES, "layers.fx.fxType");
  }
  return out;
}

export function validatePanelPatch(args) {
  const out = {};
  if (args.title !== undefined) out.title = assertStringCap(args.title, 120, "title");
  if (args.camera !== undefined) out.camera = assertStringCap(args.camera, 64, "camera");
  if (args.lens !== undefined) out.lens = assertStringCap(args.lens, 32, "lens");
  if (args.description !== undefined) out.description = assertStringCap(args.description, 800, "description");
  if (args.blocking !== undefined) out.blocking = assertStringCap(args.blocking, 240, "blocking");
  if (args.innerMonologue !== undefined) out.innerMonologue = assertStringCap(args.innerMonologue, 400, "innerMonologue");
  if (args.backendSlug !== undefined) out.backendSlug = assertEnum(args.backendSlug, RENDER_BACKENDS, "backendSlug");
  if (args.consistencyBps !== undefined) out.consistencyBps = assertIntInRange(args.consistencyBps, 0, 10000, "consistencyBps");
  if (args.layers !== undefined) {
    if (!args.layers || typeof args.layers !== "object" || Array.isArray(args.layers)) throw httpError("layers must be an object", 400);
    out.layers = {};
    for (const lk of LAYER_KEYS) {
      if (args.layers[lk] !== undefined) out.layers[lk] = validateLayerPatch(lk, args.layers[lk]);
    }
  }
  return out;
}

export function validateBubbleInput(args, fallbackOrder = 1) {
  const locale = assertEnum(args.locale, STUDIO_LOCALES, "locale");
  const style = args.style !== undefined ? assertEnum(args.style, BUBBLE_STYLES, "style") : "ellipse";
  const text = assertStringCap(args.text, 2000, "text", { allowEmpty: false });
  const sfx = args.sfx !== undefined ? assertStringCap(args.sfx, 32, "sfx") : "";
  const speaker = args.speaker !== undefined ? assertStringCap(args.speaker, 40, "speaker") : "CHAR";
  const bubbleId = args.bubbleId !== undefined && args.bubbleId !== "" ? assertSafeSubId(args.bubbleId, "bubbleId") : "";
  const rawX = args.x !== undefined ? assertFiniteNumber(args.x, -1000, 1000, "x") : 14;
  const rawY = args.y !== undefined ? assertFiniteNumber(args.y, -1000, 1000, "y") : 12;
  const rawW = args.width !== undefined ? assertFiniteNumber(args.width, 40, 1000, "width") : 268;
  const x = Math.round(assertFiniteNumber(rawX, 6, 228, "x", { clamp: true }));
  const y = Math.round(assertFiniteNumber(rawY, 6, 166, "y", { clamp: true }));
  const width = Math.round(assertFiniteNumber(rawW, 120, SVG_VIEWBOX_W - 12 - x, "width", { clamp: true }));
  const readingOrder = args.readingOrder !== undefined ? assertIntInRange(args.readingOrder, 1, 32, "readingOrder") : fallbackOrder;
  return {
    locale,
    bubble: { bubbleId, speaker, style, text, sfx, x, y, width, readingOrder },
    clamped: x !== Math.round(rawX) || y !== Math.round(rawY) || width !== Math.round(rawW)
  };
}
