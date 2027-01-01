/**
 * XSS-safe parametric Cyberpunk / Graphic-Novel SVG renderer (`viewBox="0 0 360 220"`)
 * and deterministic bubble/SFX/head-collision layout analyzer for Comic Studio panels.
 */

import {
  escapeXml,
  isSafeAssetUrl,
  safeHex,
  SVG_VIEWBOX_H,
  SVG_VIEWBOX_W
} from "./studio_validators.mjs";

const SFX_BOX = Object.freeze({ x: 242, y: 184, width: 106, height: 24 });
const BUBBLE_SAFE_ZONE = Object.freeze({ x: 10, y: 10, width: 340, height: 64 });
const LINE_HEIGHT_PX = 14.5;

export function wrapBubbleLines(text, maxWidthPx) {
  const clean = String(text || "").trim().replace(/\s+/g, " ");
  if (!clean) return { lines: [], truncated: false };
  const maxUnits = Math.max(18, (maxWidthPx - 22) / 5.45);
  const charW = (ch) => {
    const code = ch.codePointAt(0) || 0;
    if (
      (code >= 0x1100 && code <= 0x11ff) ||
      (code >= 0x2e80 && code <= 0x9fff) ||
      (code >= 0xac00 && code <= 0xd7af) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xff00 && code <= 0xff60) ||
      code > 0x1f000
    ) {
      return 1.78;
    }
    if (/[A-ZMWĐƠƯĂÂÊÔ]/.test(ch)) return 1.18;
    if (/[iljt.,:'!;|()\[\] ]/.test(ch)) return 0.56;
    return 0.96;
  };
  const strW = (s) => Array.from(s).reduce((a, ch) => a + charW(ch), 0);
  const tokens = clean.match(/\S+\s*/g) || [clean];
  const lines = [];
  let cur = "";
  for (const tok of tokens) {
    if (strW(cur + tok) <= maxUnits) {
      cur += tok;
    } else {
      if (cur.trim()) lines.push(cur.trim());
      cur = "";
      if (strW(tok.trim()) <= maxUnits) {
        cur = tok;
      } else {
        let chunk = "";
        for (const ch of Array.from(tok)) {
          if (strW(chunk + ch) > maxUnits && chunk.trim()) {
            lines.push(chunk.trim());
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        cur = chunk;
      }
    }
  }
  if (cur.trim()) lines.push(cur.trim());
  if (lines.length > 4) {
    const keep = lines.slice(0, 4);
    keep[3] = keep[3].replace(/[.,;:!?…]*$/, "") + "…";
    return { lines: keep, truncated: true };
  }
  return { lines, truncated: false };
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

export function getHeadZonesForPose(pose) {
  switch (pose) {
    case "closeup-visor":
      return [{ label: "primary-head-visor", x: 146, y: 78, width: 68, height: 64 }];
    case "duo":
      return [
        { label: "left-actor-head", x: 98, y: 94, width: 42, height: 42 },
        { label: "right-actor-head", x: 220, y: 88, width: 44, height: 44 }
      ];
    case "action":
      return [{ label: "action-actor-head", x: 180, y: 82, width: 48, height: 48 }];
    case "distant":
    case "hands":
      return [{ label: "mid-actor-head", x: 164, y: 112, width: 32, height: 32 }];
    default:
      return [{ label: "lead-actor-head", x: 164, y: 110, width: 34, height: 34 }];
  }
}

function findSafeBubbleFix(rawText, prefWidth, headZones, sfxBox, occupiedRects) {
  const targetW = Math.max(120, Math.min(268, prefWidth));
  const widths = [...new Set([targetW, 224, 168, 136, 120])];
  const heightCache = new Map();
  const estHeight = (cw) => {
    let h = heightCache.get(cw);
    if (h === undefined) {
      h = Math.round(23 + Math.max(1, wrapBubbleLines(rawText, cw).lines.length) * LINE_HEIGHT_PX);
      heightCache.set(cw, h);
    }
    return h;
  };
  const xs = [6, 12, 120, 146, 184, 228];
  const ys = [6, 10, 46, 52, 92, 126, 160];
  const candidates = [
    { x: 14, y: 10, width: targetW },
    { x: 6, y: 6, width: 164 },
    { x: 180, y: 6, width: 168 },
    { x: 6, y: 6, width: 132 },
    { x: 218, y: 6, width: 130 },
    { x: 6, y: 10, width: 120 },
    { x: 228, y: 10, width: 120 }
  ];
  for (const prev of occupiedRects) {
    if (prev.height > 0) {
      candidates.push({ x: prev.x, y: prev.y + prev.height + 6, width: Math.min(targetW, prev.width) });
      candidates.push({ x: prev.x + prev.width + 6, y: prev.y, width: 132 });
    }
  }
  for (const cy of ys) {
    for (const cx of xs) {
      for (const cw of widths) candidates.push({ x: cx, y: cy, width: cw });
    }
  }
  const testCand = (c, allowHeadOverlap) => {
    const cx = Math.max(6, Math.min(228, Math.round(c.x)));
    const cy = Math.max(6, Math.min(166, Math.round(c.y)));
    const cw = Math.max(120, Math.min(SVG_VIEWBOX_W - 12 - cx, Math.round(c.width)));
    const ch = estHeight(cw);
    if (cy + ch > SVG_VIEWBOX_H - 6) return null;
    const rect = { x: cx, y: cy, width: cw, height: ch };
    if (sfxBox && rectsOverlap(rect, sfxBox)) return null;
    if (!allowHeadOverlap && headZones.some((hz) => rectsOverlap(rect, hz))) return null;
    if (occupiedRects.some((ob) => ob.height > 0 && rectsOverlap(rect, ob))) return null;
    return rect;
  };
  for (const c of candidates) {
    const hit = testCand(c, false);
    if (hit) return hit;
  }
  for (const c of candidates) {
    const hit = testCand(c, true);
    if (hit) return hit;
  }
  const fallback = { x: 6, y: 6, width: 120, height: Math.round(23 + LINE_HEIGHT_PX) };
  return fallback;
}

/** Colours of the library look this panel is pinned to, over the episode's own cast entry. */
function withPinnedLook(panel, character) {
  const look = panel.libraryRefs?.resolved?.character;
  if (!look || look.characterId !== panel.layers?.character?.characterId) return character;
  const own = character.characterId === look.characterId ? character : { characterId: look.characterId, name: look.name };
  return { ...own, primaryHex: look.primaryHex || character.primaryHex, secondaryHex: look.secondaryHex || character.secondaryHex };
}

export function computeBubbleLayout(episode, panel, locale, opts = {}) {
  const activeLoc = locale || episode.activeLocale || episode.defaultLocale || "vi-VN";
  const dialogueOnly = opts.dialogueOnly === true;
  const chars = episode.characters || [];
  const primaryChar = withPinnedLook(panel, chars.find((c) => c.characterId === panel.layers?.character?.characterId) || chars[0] || {
    characterId: "lead", name: "Lead", primaryHex: "#0f766e", secondaryHex: "#ccfbf1"
  });
  const altChar = chars.find((c) => c.characterId !== primaryChar.characterId) || {
    characterId: "alt", name: "", primaryHex: "#d97706", secondaryHex: "#fef3c7"
  };
  const pose = panel.layers?.character?.pose || "standing";
  const headZones = panel.layers?.character?.visible === false ? [] : getHeadZonesForPose(pose);
  const primToken = String(primaryChar.name || "").trim().toUpperCase().split(/\s+/)[0];
  const secToken = String(altChar.name || "").trim().toUpperCase().split(/\s+/)[0];

  const deduped = new Map();
  for (const b of (panel.bubbles && panel.bubbles[activeLoc]) || []) {
    if (!b || (!(b.text && String(b.text).trim()) && !(b.sfx && String(b.sfx).trim()))) continue;
    if (dialogueOnly && (String(b.style || "").toLowerCase() === "caption" || String(b.speaker || "").trim().toUpperCase() === "NARRATOR")) continue;
    const key = String(b.bubbleId || `anon-${deduped.size}`);
    deduped.set(key, b);
  }
  const sorted = [...deduped.values()]
    .slice(0, 24)
    .sort((a, b) => Number(a.readingOrder || 1) - Number(b.readingOrder || 1));

  const boxes = [];
  const reservedRects = [];
  const warnings = [];
  const panelSfx = sorted.find((b) => b.sfx && String(b.sfx).trim());
  let activeSfxBox = panelSfx ? { ...SFX_BOX, text: String(panelSfx.sfx).trim().slice(0, 14) } : null;

  for (const b of sorted) {
    const rawX = Number(b.x ?? 14);
    const rawY = Number(b.y ?? 12);
    const rawW = Number(b.width ?? 268);
    const bx = Math.max(6, Math.min(228, Number.isFinite(rawX) ? rawX : 14));
    const by = Math.max(6, Math.min(166, Number.isFinite(rawY) ? rawY : 12));
    const bw = Math.max(120, Math.min(SVG_VIEWBOX_W - 12 - bx, Number.isFinite(rawW) ? rawW : 268));
    if (bx !== rawX || by !== rawY || bw !== rawW) {
      warnings.push({ code: "bubble_clamped", bubbleId: b.bubbleId, message: `Bubble clamped to x=${bx}, y=${by}, width=${bw}` });
    }

    const { lines, truncated } = wrapBubbleLines(b.text, bw);
    const bh = lines.length ? Math.round(23 + lines.length * LINE_HEIGHT_PX) : 0;
    const speakerUp = String(b.speaker || "").trim().toUpperCase();
    let tailSide = "center";
    let tailX = Math.round(Math.min(bx + bw - 26, Math.max(bx + 20, bx + bw * 0.32)));
    if (pose === "duo") {
      if (secToken && speakerUp.includes(secToken)) {
        tailSide = "right";
        tailX = Math.round(Math.min(bx + bw - 28, Math.max(bx + 42, 226)));
      } else if (primToken && speakerUp.includes(primToken)) {
        tailSide = "left";
        tailX = Math.round(Math.min(bx + bw - 44, Math.max(bx + 24, 114)));
      }
    } else if (pose === "action") {
      tailSide = "right";
      tailX = Math.round(Math.min(bx + bw - 28, Math.max(bx + 24, 192)));
    } else {
      tailX = Math.round(Math.min(bx + bw - 28, Math.max(bx + 24, 168)));
    }

    const hasSfx = Boolean(b.sfx && String(b.sfx).trim());
    if (hasSfx) activeSfxBox = { ...SFX_BOX, text: String(b.sfx).trim().slice(0, 14) };

    const box = {
      bubbleId: b.bubbleId,
      speaker: String(b.speaker || "").slice(0, 22),
      style: b.style || "ellipse",
      x: bx,
      y: by,
      width: bw,
      height: bh,
      lines,
      lineCount: lines.length,
      truncated,
      tailSide,
      tailX,
      sfx: hasSfx ? String(b.sfx).trim().slice(0, 14) : "",
      readingOrder: Number(b.readingOrder || 1)
    };

    const bubbleWarnCountBefore = warnings.length;
    let allocatedFix = null;
    const getFix = () => {
      if (!allocatedFix) {
        const rect = findSafeBubbleFix(b.text, bw, headZones, activeSfxBox, reservedRects);
        allocatedFix = { x: rect.x, y: rect.y, width: rect.width };
        reservedRects.push(rect);
      }
      return allocatedFix;
    };
    if (truncated) {
      warnings.push({ code: "text_truncated", bubbleId: b.bubbleId, message: "Bubble exceeded 4 lines and was truncated with ellipsis" });
    }
    if (bh > 0 && by + bh > SVG_VIEWBOX_H - 6) {
      warnings.push({ code: "bubble_viewport_overflow", bubbleId: b.bubbleId, message: `Bubble bottom (${by + bh}px) exceeds safe viewport (${SVG_VIEWBOX_H - 6}px)`, suggestedFix: getFix() });
    }
    for (const hz of headZones) {
      if (bh > 0 && rectsOverlap(box, hz)) {
        warnings.push({ code: "head_collision", bubbleId: b.bubbleId, target: hz.label, message: `Bubble overlaps ${hz.label}`, suggestedFix: getFix() });
      }
    }
    if (bh > 0 && activeSfxBox && rectsOverlap(box, activeSfxBox)) {
      warnings.push({ code: "sfx_overlap", bubbleId: b.bubbleId, message: "Bubble overlaps bottom-right SFX safe zone (x:242..348, y:184..208)", suggestedFix: getFix() });
    }
    for (const prev of boxes) {
      if (bh > 0 && prev.height > 0 && rectsOverlap(box, prev)) {
        warnings.push({ code: "bubble_overlap", bubbleId: b.bubbleId, target: prev.bubbleId, message: `Bubble overlaps sibling bubble '${prev.bubbleId}'`, suggestedFix: getFix() });
      }
    }
    if (warnings.length === bubbleWarnCountBefore && bh > 0) {
      reservedRects.push({ x: bx, y: by, width: bw, height: bh });
    }
    boxes.push(box);
  }

  return { locale: activeLoc, primaryChar, altChar, pose, boxes, sfxBox: activeSfxBox, headZones, warnings };
}

function renderBackgroundLayer(bg, fx, pId, linhCol, altCol) {
  const sky = safeHex(bg.skyColor, "#0b1821");
  const ground = safeHex(bg.groundColor, "#10212b");
  const beam = fx.fxType === "beacon" || fx.fxType === "burst"
    ? `<path d="M168 0h24l26 176h-76z" fill="url(#${pId}-b)"/><path d="M180 0v176" stroke="#5eead4" stroke-width="2" opacity=".7"/>`
    : "";
  return `<g data-layer="background"><rect width="360" height="220" fill="url(#${pId}-s)"/><ellipse cx="180" cy="144" rx="190" ry="44" fill="${escapeXml(linhCol)}" opacity=".14"/><rect y="128" width="360" height="28" fill="url(#${pId}-h)"/><path d="M14 64h34v106H14zm38 24h26v82H52zm56 8h28v72h-28zm124-6h24v78h-24zm42-18h32v98h-32zm34-24h40v122h-40z" fill="#0d1d27" stroke="#183140"/><path d="M20 74h3v4h-3zm14 0h3v4h-3zm-7 9h3v4h-3zm-7 18h3v4h-3zm252-19h3v4h-3zm7 9h3v4h-3z" fill="#2dd4bf" opacity=".55"/><path d="M314 58h3v4h-3zm14 0h3v4h-3zm7 9h3v4h-3zm-21 18h3v4h-3zm14 9h3v4h-3z" fill="${escapeXml(altCol)}" opacity=".58"/>${beam}<path d="M0 166l86-20 90 12 96-20 88 14v68H0z" fill="${escapeXml(ground)}"/><path d="M0 168h360" stroke="${escapeXml(linhCol)}" opacity=".24"/><path d="M16 176h46v18H16zm130 2h68v14h-68z" fill="#5eead4" opacity=".12"/><path d="M284 175h44v16h-44z" fill="${escapeXml(altCol)}" opacity=".16"/><path d="M0 184h360M0 198h360" stroke="${escapeXml(sky)}" opacity=".28"/></g>`;
}

function renderPropLayer(propType, linhCol, altCol) {
  if (propType === "none") return "";
  if (propType === "tower") {
    return `<g data-layer="prop"><path d="M154 174L170 22h20l16 152z" fill="#11222c" stroke="#2f5266" stroke-width="1.4"/><path d="M180 8v14M166 48h28M162 78h36" stroke="#5eead4" opacity=".65"/><path d="M158 112h44" stroke="${escapeXml(altCol)}" opacity=".75"/><path d="M160 112l38-34m0 34l-36-34m-1 68l38-34" stroke="#2a4859"/><circle cx="180" cy="24" r="3" fill="${escapeXml(altCol)}"/><path d="M116 162h128v16H116z" fill="#0d1a22" stroke="#315061"/></g>`;
  }
  if (propType === "oscilloscope") {
    return `<g data-layer="prop"><rect x="30" y="114" width="300" height="90" rx="8" fill="#101d25" stroke="${escapeXml(linhCol)}" stroke-width="2"/><path d="M44 126h212v66H44z" fill="#071319" stroke="#1f4c54"/><path d="M44 148h212M44 170h212M86 126v66m42-66v66m42-66v66m42-66v66" stroke="#134e4a" opacity=".6"/><path d="M48 158h28l12-22 14 46 16-40 16 26 20-10h24l14-24 14 50 16-34 30 8" fill="none" stroke="#2dd4bf" stroke-width="2.4"/><circle cx="192" cy="134" r="5" fill="none" stroke="${escapeXml(altCol)}"/><circle cx="288" cy="142" r="10" fill="#192d38" stroke="#5eead4"/><path d="M288 142l6-6m-14-1l-2-2m18 2l2-2" stroke="${escapeXml(altCol)}" stroke-width="1.5"/><circle cx="288" cy="172" r="8" fill="#192d38" stroke="#486778"/><path d="M272 185h34v5h-34z" fill="${escapeXml(altCol)}" opacity=".8"/></g>`;
  }
  if (propType === "rail") {
    return `<g data-layer="prop"><path d="M0 116l136 42v12L0 144z" fill="${escapeXml(altCol)}" opacity=".09"/><path d="M360 114l-140 44v12l140-26z" fill="#5eead4" opacity=".09"/><path d="M0 168l360-6" stroke="#4b6b7d" stroke-width="3"/><path d="M0 184l360-6" stroke="#2c4350" stroke-width="2"/><path d="M28 166h5v54h-5zm88-1h5v55h-5zm126-2h5v57h-5zm86-1h5v58h-5zm-6 12l24 46m-110-46l22 46" fill="#233742" stroke="#182730"/></g>`;
  }
  return `<g data-layer="prop"><path d="M24 198l18-58h276l18 58z" fill="#111f28" stroke="${escapeXml(linhCol)}" stroke-width="1.8"/><path d="M52 148h114v32H52zm132 0h124v32H184z" fill="#071319" stroke="#2dd4bf" opacity=".75"/><path d="M60 166h18l8-12 10 20 12-16 14 10h36" fill="none" stroke="#2dd4bf" stroke-width="1.8"/><path d="M194 156h44v4h-44z" fill="${escapeXml(altCol)}" opacity=".8"/><path d="M194 165h72v3h-72zm-138 22h248" fill="#5eead4" opacity=".55" stroke="#1f3b48"/><circle cx="294" cy="162" r="4" fill="${escapeXml(altCol)}"/></g>`;
}

function renderCharacterLayer(pose, linhCol, primSec, altCol, altSec) {
  if (pose === "closeup-visor") {
    return `<g data-layer="character"><path d="M98 220l24-82h116l24 82z" fill="${escapeXml(linhCol)}" stroke="${escapeXml(altCol)}" stroke-width="2"/><path d="M138 138l26 18h32l26-18" fill="none" stroke="${escapeXml(primSec)}" opacity=".65"/><circle cx="152" cy="164" r="3" fill="${escapeXml(altCol)}"/><circle cx="208" cy="164" r="3" fill="${escapeXml(altCol)}"/><circle cx="180" cy="108" r="31" fill="#dbe6ec" stroke="${escapeXml(primSec)}"/><path d="M148 99c8-23 56-23 64 0V88c-12-20-52-20-64 0z" fill="#13222b"/><rect x="150" y="98" width="60" height="16" rx="6" fill="#071217" stroke="#5eead4" stroke-width="2"/><ellipse cx="166" cy="106" rx="7" ry="4" fill="#5eead4"/><ellipse cx="194" cy="106" rx="7" ry="4" fill="#5eead4"/></g>`;
  }
  if (pose === "duo") {
    return `<g data-layer="character"><path d="M78 220l16-84h48l16 84z" fill="${escapeXml(linhCol)}" stroke="${escapeXml(primSec)}"/><circle cx="118" cy="115" r="18" fill="#e2e8f0"/><rect x="103" y="110" width="30" height="8" rx="3" fill="#071217" stroke="#5eead4"/><path d="M200 220l16-90h52l16 90z" fill="${escapeXml(altCol)}" stroke="${escapeXml(altSec)}"/><circle cx="242" cy="109" r="19" fill="#e2e8f0"/><circle cx="249" cy="108" r="5" fill="#0f172a" stroke="#fef3c7"/><circle cx="249" cy="108" r="2" fill="${escapeXml(altCol)}"/></g>`;
  }
  if (pose === "action") {
    return `<g data-layer="character"><path d="M138 220l26-92 74-6 30 98z" fill="${escapeXml(linhCol)}" stroke="${escapeXml(altSec)}" stroke-width="2"/><path d="M162 128l-34 30 14 10 32-22z" fill="${escapeXml(altCol)}" opacity=".88"/><circle cx="204" cy="104" r="21" fill="#e2e8f0"/><circle cx="212" cy="103" r="5" fill="${escapeXml(altCol)}" stroke="#fef3c7"/></g>`;
  }
  return `<g data-layer="character"><path d="M150 220l14-78h34l14 78z" fill="${escapeXml(linhCol)}" stroke="${escapeXml(primSec)}"/><circle cx="181" cy="126" r="14" fill="#e2e8f0"/><path d="M170 122h22v5h-22z" fill="#0b151a" stroke="#5eead4"/></g>`;
}

function renderFxAndCamera(fxType, camera, altCol) {
  const rain = fxType === "rain" || fxType === "beacon"
    ? `<path d="M34 6L12 210M88 10L68 196M142 8l-24 204m108-206l-24 198m76-194l-24 202" stroke="#5eead4" opacity=".22"/>`
    : "";
  const burst = fxType === "burst"
    ? `<circle cx="180" cy="88" r="36" fill="none" stroke="${escapeXml(altCol)}" stroke-width="2.4" stroke-dasharray="7 4"/><circle cx="180" cy="88" r="54" fill="none" stroke="#5eead4" stroke-dasharray="4 6" opacity=".6"/>`
    : "";
  const glow = fxType === "glow" ? `<circle cx="180" cy="108" r="58" fill="#14b8a6" opacity=".14"/>` : "";
  const scanline = fxType === "scanline" ? `<path d="M0 44h360M0 88h360M0 132h360M0 176h360" stroke="#2dd4bf" opacity=".1"/>` : "";
  let frame = "";
  if (camera === "high-crane") frame = `<path d="M0 0l90 156M360 0l-90 156" stroke="#5eead4" opacity=".16"/>`;
  else if (camera === "low-angle") frame = `<path d="M0 220L128 0M360 220L232 0" stroke="${escapeXml(altCol)}" opacity=".2"/>`;
  else if (camera === "dutch-closeup") frame = `<path d="M8 22V8h14m316 0h14v14M8 198v14h14m316 0h14v-14M0 162L360 132" fill="none" stroke="${escapeXml(altCol)}" opacity=".45" stroke-width="1.3"/>`;
  else if (camera === "macro-insert") frame = `<path d="M8 22V8h14m316 0h14v14M8 198v14h14m316 0h14v-14" fill="none" stroke="#5eead4" opacity=".5" stroke-width="1.4"/><circle cx="180" cy="158" r="24" fill="none" stroke="${escapeXml(altCol)}" stroke-dasharray="3 4" opacity=".5"/>`;
  else if (camera === "vertical-splash") frame = `<path d="M0 30l42 48M0 100l36 22M360 26l-44 50M360 98l-36 22" stroke="${escapeXml(altCol)}" opacity=".38" stroke-width="1.4"/>`;
  return `<g data-layer="fx">${rain}${burst}${glow}${scanline}${frame}</g>`;
}

export function buildSharedSvgDefs(skyHex = "#0c1921", linhHex = "#0f766e", prefix = "sg") {
  const sky = escapeXml(safeHex(skyHex, "#0c1921"));
  const linh = escapeXml(safeHex(linhHex, "#0f766e"));
  return `<defs><linearGradient id="${prefix}-s" x2="0" y2="1"><stop offset="0" stop-color="#060e14"/><stop offset=".6" stop-color="${sky}"/><stop offset="1" stop-color="#122833"/></linearGradient><linearGradient id="${prefix}-h" x2="0" y2="1"><stop offset="0" stop-color="${linh}" stop-opacity="0"/><stop offset="1" stop-color="${linh}" stop-opacity=".22"/></linearGradient><linearGradient id="${prefix}-b" x2="0" y2="1"><stop offset="0" stop-color="#5eead4" stop-opacity=".34"/><stop offset="1" stop-color="#5eead4" stop-opacity="0"/></linearGradient></defs>`;
}

export function renderPanelSvg(episode, panel, locale, opts = {}) {
  const showSafeZones = opts.showSafeZones === true;
  const pId = opts.sharedDefsPrefix || `p${Math.max(0, Math.trunc(Number(panel.panelIndex) || 0))}`;
  const layout = computeBubbleLayout(episode, panel, locale, opts);
  const linhCol = safeHex(layout.primaryChar.primaryHex, "#0f766e");
  const primSec = safeHex(layout.primaryChar.secondaryHex, "#ccfbf1");
  const altCol = safeHex(layout.altChar.primaryHex, "#d97706");
  const altSec = safeHex(layout.altChar.secondaryHex, "#fef3c7");
  const bg = panel.layers?.background || { visible: true };
  const ch = panel.layers?.character || { visible: true };
  const pr = panel.layers?.prop || { visible: true };
  const fx = panel.layers?.fx || { visible: true };

  const renderLayerMedia = (layer, fallbackSvg) => {
    if (!layer || layer.visible === false) return "";
    if (layer.assetUrl && isSafeAssetUrl(layer.assetUrl)) {
      return `<image href="${escapeXml(layer.assetUrl)}" width="${SVG_VIEWBOX_W}" height="${SVG_VIEWBOX_H}" preserveAspectRatio="xMidYMid slice"/>`;
    }
    return fallbackSvg;
  };

  const defsSvg = opts.sharedDefsPrefix ? "" : buildSharedSvgDefs(bg.skyColor, linhCol, pId);
  const safeZoneSvg = showSafeZones
    ? `<rect x="${BUBBLE_SAFE_ZONE.x}" y="${BUBBLE_SAFE_ZONE.y}" width="${BUBBLE_SAFE_ZONE.width}" height="${BUBBLE_SAFE_ZONE.height}" rx="6" fill="none" stroke="#f59e0b" stroke-dasharray="4 4" opacity=".72"/><rect x="${SFX_BOX.x}" y="${SFX_BOX.y}" width="${SFX_BOX.width}" height="${SFX_BOX.height}" rx="6" fill="none" stroke="#2dd4bf" stroke-dasharray="3 3" opacity=".75"/>`
    : "";

  const bubblesSvg = layout.boxes
    .map((b) => {
      const isShout = b.style === "shout";
      const isTech = b.style === "tech";
      const isCaption = b.style === "caption";
      const isThought = b.style === "thought";
      const fill = isShout ? "#fef3c7" : isTech ? "#ecfeff" : isCaption ? "#0f172a" : "#f8fafc";
      const stroke = isShout ? "#b45309" : isTech ? "#0e7490" : isCaption ? "#f59e0b" : "#0f172a";
      const textFill = isCaption ? "#f8fafc" : "#0f172a";
      const dash = isThought ? ' stroke-dasharray="4 3"' : "";
      const tail = isCaption || b.height === 0
        ? ""
        : `<path d="M${b.tailX} ${b.y + b.height}l12 11 4-11z" fill="${fill}" stroke="${stroke}" stroke-width="1.3"/><path d="M${b.tailX + 1} ${b.y + b.height}h14" stroke="${fill}" stroke-width="2.6"/>`;
      const sfxSvg = b.sfx
        ? `<rect x="${SFX_BOX.x}" y="${SFX_BOX.y}" width="${SFX_BOX.width}" height="${SFX_BOX.height}" rx="6" fill="#0b1419" stroke="#f59e0b" stroke-width="1.4"/><text x="295" y="200" text-anchor="middle" fill="#f59e0b" font-size="9" font-weight="700" font-family="monospace">${escapeXml(b.sfx)}</text>`
        : "";
      const textEls = b.lines
        .map((ln, idx) => `<text x="${b.x + 11}" y="${b.y + 29 + idx * LINE_HEIGHT_PX}" fill="${textFill}" font-size="9.4" font-weight="700" font-family="sans-serif">${escapeXml(ln)}</text>`)
        .join("");
      const bodySvg = b.lines.length
        ? `<rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" rx="${isCaption ? 4 : isTech ? 6 : 12}" fill="${fill}" stroke="${stroke}" stroke-width="2"${dash}/>${tail}<text x="${b.x + 11}" y="${b.y + 14}" fill="${isCaption ? "#5eead4" : "#0d9488"}" font-size="8" font-weight="700" font-family="monospace">${escapeXml(b.speaker)}</text>${textEls}`
        : "";
      return `<g data-layer="vector-bubble" data-bubble-id="${escapeXml(b.bubbleId)}">${bodySvg}${sfxSvg}</g>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SVG_VIEWBOX_W} ${SVG_VIEWBOX_H}" width="${SVG_VIEWBOX_W}" height="${SVG_VIEWBOX_H}" style="width:100%;height:auto;display:block" role="img" aria-label="${escapeXml(panel.title || `Panel ${panel.panelIndex}`)}">${defsSvg}<rect width="${SVG_VIEWBOX_W}" height="${SVG_VIEWBOX_H}" rx="6" fill="#081014"/>${renderLayerMedia(bg, renderBackgroundLayer(bg, fx, pId, linhCol, altCol))}${renderLayerMedia(pr, renderPropLayer(pr.propType || "console", linhCol, altCol))}${renderLayerMedia(ch, renderCharacterLayer(layout.pose, linhCol, primSec, altCol, altSec))}${renderLayerMedia(fx, renderFxAndCamera(fx.fxType || "rain", panel.camera || "", altCol))}${safeZoneSvg}${bubblesSvg}</svg>`;
}

export function previewPanelSvg(episode, panelIndex, locale, opts = {}) {
  const pIdx = Math.trunc(Number(panelIndex));
  const panel = (episode.panels || []).find((p) => p.panelIndex === pIdx);
  if (!panel) return null;
  const layout = computeBubbleLayout(episode, panel, locale, opts);
  const svg = renderPanelSvg(episode, panel, layout.locale, { showSafeZones: opts.showSafeZones !== false });
  return {
    episodeId: episode.episodeId,
    panelIndex: panel.panelIndex,
    locale: layout.locale,
    viewBox: `0 0 ${SVG_VIEWBOX_W} ${SVG_VIEWBOX_H}`,
    svg,
    bubbles: layout.boxes,
    sfxBox: layout.sfxBox || SFX_BOX,
    headZones: layout.headZones,
    warnings: layout.warnings,
    warningCount: layout.warnings.length,
    ok: layout.warnings.length === 0
  };
}
