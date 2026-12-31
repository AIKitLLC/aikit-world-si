/**
 * AIKit Comic Studio v2 — High-Craft Graphic-Novel SVG Illustration Engine
 * - Multi-depth perspective backdrops (parallax skylines, lit windows, vanishing grid, cables, rain, reflections)
 * - Stylized graphic-novel character rigs (hair, face/jaw, expressive eyes/brows/mouth, visor, jacket/collar/arms, cel-shade + rim light)
 * - Multi-view 4-angle Character Turnaround Sheet (FRONT / 3-4 / SIDE / BACK) + Expression Strip
 * - Ben-Day halftone screentone, cross-hatching, radial speed lines, and color-grading LUT presets
 * - 5 authentic comic balloon shapes (ellipse, spiky shout starburst, thought cloud, cut-corner tech HUD, caption plate) + stroked SFX
 * - Dynamic per-panel aspect ratios, reading-flow arrow overlay, and 6-gram copy-overlap originality gate (book-to-music-pipeline).
 * 100% XSS-safe (strict esc/safeHex), valid numeric SVG width/height (0 console errors).
 */
(function (global) {
  "use strict";

  const LUT_PRESETS = Object.freeze([
    { id: "neo-noir-teal", label: "Neo-Noir Teal", tint: "#0d9488", opacity: 0.12, filter: "" },
    { id: "cyber-amber", label: "Cyber Amber", tint: "#d97706", opacity: 0.13, filter: "" },
    { id: "sumi-ink-mono", label: "Sumi-Ink Mono", tint: "#0f172a", opacity: 0.08, filter: "saturate(0.12) contrast(1.18)" },
    { id: "sunset-magenta", label: "Sunset Rim", tint: "#db2777", opacity: 0.14, filter: "contrast(1.06)" },
    { id: "warm-editorial", label: "Warm Print", tint: "#b45309", opacity: 0.09, filter: "sepia(0.18) contrast(1.05)" },
    { id: "raw", label: "Raw (No LUT)", tint: "#000000", opacity: 0, filter: "" }
  ]);

  const EXPRESSIONS = Object.freeze(["determined", "neutral", "shocked", "smirk"]);
  const ASPECT_RATIOS = Object.freeze([
    { id: "cinema-16:9", label: "16:9 Wide", w: 480, h: 270 },
    { id: "standard-3:2", label: "3:2 Comic", w: 420, h: 280 },
    { id: "square-1:1", label: "1:1 Square", w: 360, h: 360 },
    { id: "portrait-4:5", label: "4:5 Print", w: 320, h: 400 },
    { id: "tall-9:16", label: "9:16 Splash", w: 288, h: 512 }
  ]);
  const BACKDROP_STYLES = Object.freeze([
    { id: "cyber-skyline", label: "Cyber Skyline" },
    { id: "rooftop-bridge", label: "Rooftop / Tether" },
    { id: "control-deck", label: "Control Deck Interior" },
    { id: "canal-alley", label: "Rain Canal Alley" },
    { id: "orbital-horizon", label: "Orbital Horizon" }
  ]);

  function esc(raw) {
    return String(raw ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeHex(raw, fb) {
    return /^#[0-9a-fA-F]{6}$/.test(String(raw ?? "")) ? String(raw) : fb;
  }

  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    const s = String(str || "seed");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function seededRand(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shadeHex(hex, delta) {
    const clean = safeHex(hex, "#0f766e").slice(1);
    const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
    const r = clamp(parseInt(clean.slice(0, 2), 16) + delta);
    const g = clamp(parseInt(clean.slice(2, 4), 16) + delta);
    const b = clamp(parseInt(clean.slice(4, 6), 16) + delta);
    return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
  }

  function getDimensions(panel) {
    const preset = ASPECT_RATIOS.find((a) => a.id === panel?.aspectRatio);
    return preset ? { w: preset.w, h: preset.h } : { w: 420, h: 260 };
  }

  function wrapBubbleLines(text, maxWidthPx) {
    const clean = String(text || "").trim().replace(/\s+/g, " ");
    if (!clean) return [];
    const maxUnits = Math.max(15, (maxWidthPx - 30) / 6.75);
    const charW = (ch) => {
      const code = ch.codePointAt(0) || 0;
      if (
        (code >= 0x1100 && code <= 0x11ff) ||
        (code >= 0x2e80 && code <= 0x9fff) ||
        (code >= 0xac00 && code <= 0xd7af) ||
        (code >= 0xf900 && code <= 0xfaff) ||
        (code >= 0xff00 && code <= 0xff60)
      ) return 1.72;
      if (/[A-ZMWĐ]/.test(ch)) return 1.18;
      if (/[iljt.,:'!;|()\[\] ]/.test(ch)) return 0.56;
      return 0.96;
    };
    const strW = (s) => Array.from(s).reduce((a, ch) => a + charW(ch), 0);
    const tokens = clean.match(/\S+\s*/g) || [clean];
    const lines = [];
    let cur = "";
    for (const tok of tokens) {
      if (strW(cur + tok) <= maxUnits) cur += tok;
      else {
        if (cur.trim()) lines.push(cur.trim());
        cur = "";
        if (strW(tok.trim()) <= maxUnits) cur = tok;
        else {
          let chunk = "";
          for (const ch of Array.from(tok)) {
            if (strW(chunk + ch) > maxUnits && chunk.trim()) { lines.push(chunk.trim()); chunk = ch; }
            else chunk += ch;
          }
          cur = chunk;
        }
      }
    }
    if (cur.trim()) lines.push(cur.trim());
    if (lines.length > 4) {
      const keep = lines.slice(0, 4);
      keep[3] = keep[3].replace(/[.,;:!?…]*$/, "") + "…";
      return keep;
    }
    return lines;
  }

  // Stylized graphic-novel bust/figure with hair, jawline, eyes, expression, visor option, jacket collar & rim lighting
  function drawCharacterFigure(opts) {
    const cx = opts.cx, cy = opts.cy, scale = opts.scale || 1;
    const angle = opts.angle || "front"; // front | three-quarter | side | back | closeup
    const expr = opts.expression || "determined";
    const c1 = safeHex(opts.primaryHex, "#0f766e");
    const c1Dark = shadeHex(c1, -38);
    const c1Light = shadeHex(c1, 46);
    const c2 = safeHex(opts.secondaryHex, "#ccfbf1");
    const rim = safeHex(opts.rimHex, "#5eead4");
    const isAlt = Boolean(opts.isAlt);
    const hasVisor = opts.hasVisor === true;
    const hairCol = isAlt ? "#291b14" : "#111b24";
    const hairHi = isAlt ? "#78350f" : "#334155";
    const skin = isAlt ? "#e7c3a8" : "#f0d3be";
    const skinShade = isAlt ? "#c99b7c" : "#d4ae94";
    const eyeCol = c1Light;
    const dir = angle === "side" ? 1 : angle === "three-quarter" ? 0.55 : 0;

    // Expression eye/brow/mouth geometry
    const eyeY = -12;
    const browShift = expr === "determined" ? 2.2 : expr === "shocked" ? -3.2 : expr === "smirk" ? 0.8 : 0;
    const mouthPath = expr === "shocked"
      ? `M ${-4 + dir * 4} 2 Q ${dir * 4} 8 ${4 + dir * 4} 2 Q ${dir * 4} -1 ${-4 + dir * 4} 2 Z`
      : expr === "smirk"
        ? `M ${-5 + dir * 4} 2 Q ${1 + dir * 4} 4 ${6 + dir * 4} -1`
        : expr === "neutral"
          ? `M ${-4 + dir * 4} 2 L ${4 + dir * 4} 2`
          : `M ${-5 + dir * 4} 3 Q ${dir * 4} 0.5 ${5 + dir * 4} 2`;

    const bodyPath = angle === "side"
      ? `M -18 18 L 16 18 L 22 92 L -20 92 Z`
      : `M -42 26 Q -28 10 -12 10 L 12 10 Q 28 10 42 26 L 48 92 L -48 92 Z`;

    const lapelPath = angle === "back"
      ? `M -18 12 L 0 28 L 18 12 M -26 42 L 26 42 M 0 28 L 0 92`
      : angle === "side"
        ? `M 4 18 L 16 42 L 10 92 M -6 22 L 14 28`
        : `M -16 10 L -24 38 L 0 56 L 24 38 L 16 10`;

    const hairBack = angle === "back"
      ? `<path d="M -21 -12 Q -25 -38 0 -41 Q 25 -38 21 -12 L 22 8 Q 0 14 -22 8 Z" fill="${hairCol}" stroke="${rim}" stroke-width="0.9" stroke-opacity="0.55"/>
         <path d="M -12 -32 Q 0 -36 12 -30" fill="none" stroke="${hairHi}" stroke-width="2" stroke-linecap="round"/>`
      : `<path d="M -22 -10 Q -26 -38 0 -41 Q 26 -38 22 -10 L 24 4 L 16 -2 L -16 -2 L -24 4 Z" fill="${hairCol}" />`;

    const facePart = angle === "back" ? "" : angle === "side"
      ? `<path d="M -8 -24 Q 14 -26 16 -10 L 19 -3 L 14 -1 L 14 5 Q 6 12 -6 10 Q -15 6 -15 -8 Z" fill="${skin}" stroke="#090f14" stroke-width="1.3"/>
         <path d="M -14 -8 Q -15 6 -6 10 Q 4 11 10 7 L 4 3 L -8 2 Z" fill="${skinShade}" opacity="0.55"/>
         <path d="M 6 -14 L 13 -13" stroke="#090f14" stroke-width="1.8" stroke-linecap="round"/>
         <ellipse cx="10" cy="-9" rx="2.6" ry="${expr === "shocked" ? 3.5 : 2.2}" fill="${eyeCol}" stroke="#090f14" stroke-width="1"/>
         <circle cx="10.8" cy="-9" r="1.1" fill="#090f14"/>
         <path d="${mouthPath}" fill="${expr === "shocked" ? "#4a1c1c" : "none"}" stroke="#090f14" stroke-width="1.3" stroke-linecap="round"/>`
      : `<path d="M -16 -24 Q 0 -30 16 -24 L 17 -6 Q 15 9 ${dir * 3} 14 Q -15 9 -17 -6 Z" fill="${skin}" stroke="#090f14" stroke-width="1.3"/>
         <path d="M -17 -6 Q -15 9 ${dir * 3} 14 Q 6 11 11 6 Q -2 9 -12 -4 Z" fill="${skinShade}" opacity="0.45"/>
         <!-- Ears -->
         <ellipse cx="${-17.5 + dir * 2}" cy="-8" rx="3" ry="5" fill="${skin}" stroke="#090f14" stroke-width="1.1"/>
         <ellipse cx="${17.5 + dir * 2}" cy="-8" rx="3" ry="5" fill="${skin}" stroke="#090f14" stroke-width="1.1"/>
         <!-- Eyes & Brows -->
         <g transform="translate(${dir * 4}, 0)">
           <path d="M -13 ${eyeY - 5 - (expr === "shocked" ? 2 : 0)} L -4 ${eyeY - 5 + browShift}" stroke="#090f14" stroke-width="2" stroke-linecap="round"/>
           <path d="M 13 ${eyeY - 5 - (expr === "shocked" ? 2 : 0)} L 4 ${eyeY - 5 + browShift}" stroke="#090f14" stroke-width="2" stroke-linecap="round"/>
           <ellipse cx="-8" cy="${eyeY + 1}" rx="3.4" ry="${expr === "shocked" ? 4.2 : 2.9}" fill="#ffffff" stroke="#090f14" stroke-width="1"/>
           <ellipse cx="8" cy="${eyeY + 1}" rx="3.4" ry="${expr === "shocked" ? 4.2 : 2.9}" fill="#ffffff" stroke="#090f14" stroke-width="1"/>
           <circle cx="-7.6" cy="${eyeY + 1.2}" r="1.9" fill="${eyeCol}"/>
           <circle cx="8.4" cy="${eyeY + 1.2}" r="1.9" fill="${eyeCol}"/>
           <circle cx="-7.6" cy="${eyeY + 1.2}" r="0.9" fill="#080d12"/>
           <circle cx="8.4" cy="${eyeY + 1.2}" r="0.9" fill="#080d12"/>
           <circle cx="-8.6" cy="${eyeY + 0.1}" r="0.8" fill="#ffffff"/>
           <circle cx="7.4" cy="${eyeY + 0.1}" r="0.8" fill="#ffffff"/>
         </g>
         <!-- Nose & Mouth -->
         <path d="M ${dir * 4} -7 L ${-1.5 + dir * 4} -2 L ${1.8 + dir * 4} -2" fill="none" stroke="${skinShade}" stroke-width="1.3" stroke-linecap="round"/>
         <path d="${mouthPath}" fill="${expr === "shocked" ? "#4a1c1c" : "none"}" stroke="#090f14" stroke-width="1.4" stroke-linecap="round"/>`;

    const hairFront = angle === "back" ? "" : angle === "side"
      ? `<path d="M -20 -12 Q -18 -36 2 -39 Q 16 -36 16 -22 L 6 -21 Q -4 -18 -6 -6 L -19 -2 Z" fill="${hairCol}" stroke="#090f14" stroke-width="0.9"/>
         <path d="M -10 -29 Q 0 -33 10 -26" fill="none" stroke="${hairHi}" stroke-width="1.6" stroke-linecap="round"/>`
      : isAlt
      ? `<path d="M -21 -14 L -17 -32 L -4 -22 L 4 -34 L 14 -21 L 21 -30 L 22 -12 L 13 -19 L 4 -17 L -8 -20 L -16 -12 Z" fill="${hairCol}" stroke="#090f14" stroke-width="0.9"/>
         <path d="M -11 -27 L -3 -24 M 6 -27 L 12 -24" stroke="${hairHi}" stroke-width="1.8" stroke-linecap="round"/>`
      : `<path d="M -21 -12 Q -22 -36 0 -38 Q 22 -36 21 -12 Q 16 -24 6 -20 L 2 -11 L -5 -22 Q -14 -23 -21 -12 Z" fill="${hairCol}" stroke="#090f14" stroke-width="0.9"/>
         <path d="M -12 -28 Q 0 -33 12 -27" fill="none" stroke="${c2}" stroke-width="1.4" stroke-opacity="0.45" stroke-linecap="round"/>`;

    const visor = hasVisor && angle !== "back"
      ? `<g>
           <rect x="-18" y="-17" width="36" height="11" rx="4.5" fill="#071820" fill-opacity="0.86" stroke="${rim}" stroke-width="1.8"/>
           <line x1="-13" y1="-14" x2="-4" y2="-9" stroke="#ccfbf1" stroke-width="1.5" stroke-opacity="0.7" stroke-linecap="round"/>
           <line x1="6" y1="-12" x2="13" y2="-12" stroke="${c2}" stroke-width="1.2" stroke-opacity="0.8" stroke-dasharray="2 2"/>
         </g>`
      : "";

    const actionArms = opts.pose === "action"
      ? `<path d="M -38 24 L -56 58 L -40 66 L -24 38 Z" fill="${c1Dark}" stroke="#070c10" stroke-width="1.8" stroke-linejoin="round"/>
         <path d="M 38 24 L 62 46 L 48 56 L 26 36 Z" fill="${c1}" stroke="${rim}" stroke-width="1.6" stroke-linejoin="round"/>`
      : "";

    return `<g transform="translate(${cx},${cy}) scale(${scale})">
      <!-- Neck -->
      <rect x="-7" y="4" width="14" height="14" fill="${skinShade}" stroke="#090f14" stroke-width="1.1"/>
      <!-- Jacket Torso with Cel Shading & Rim Light -->
      ${actionArms}
      <path d="${bodyPath}" fill="${c1}" stroke="#070c10" stroke-width="2"/>
      <path d="M -42 26 Q -26 11 -14 11 L -8 92 L -48 92 Z" fill="${c1Dark}" opacity="0.55"/>
      <path d="M 16 11 Q 29 12 42 26 L 47 92 L 38 92 L 34 29 Q 25 18 16 11 Z" fill="${rim}" opacity="0.48"/>
      <!-- High Collar & Lapel Details -->
      ${angle === "back" || angle === "side" ? "" : `<polygon points="-14,10 0,34 14,10 10,8 0,20 -10,8" fill="#0b151a"/>`}
      <path d="${lapelPath}" fill="none" stroke="${c2}" stroke-width="2.1" stroke-linejoin="round" opacity="0.92"/>
      ${angle === "back" || angle === "side" ? "" : `<rect x="-26" y="54" width="14" height="5" rx="2" fill="${c2}" opacity="0.65"/><rect x="12" y="54" width="14" height="5" rx="2" fill="${c2}" opacity="0.65"/><circle cx="0" cy="44" r="3" fill="${rim}" stroke="#090f14" stroke-width="1"/>`}
      ${hairBack}
      ${facePart}
      ${hairFront}
      ${visor}
    </g>`;
  }

  // Draws multi-layer perspective backdrop with skyline, vanishing grid, windows, cables & reflections
  function drawBackdrop(w, h, bgLayer, fxType, uid, seedNum) {
    const style = bgLayer.backdropStyle || (fxType === "beacon" ? "rooftop-bridge" : "cyber-skyline");
    const sky = safeHex(bgLayer.skyColor, "#08141c");
    const skyMid = shadeHex(sky, 22);
    const ground = safeHex(bgLayer.groundColor, "#0d222c");
    const rand = seededRand(seedNum);
    const horizonY = Math.round(h * 0.64);
    const vpX = Math.round(w * (0.46 + (rand() - 0.5) * 0.12));

    let buildings = "";
    const count = 13;
    for (let i = 0; i < count; i++) {
      const bx = Math.round((i / count) * w - 6 + rand() * 8);
      const bw = Math.round(24 + rand() * 34);
      const bh = Math.round(40 + rand() * (horizonY - 34));
      const depthCol = i % 3 === 0 ? shadeHex(sky, 8) : i % 3 === 1 ? shadeHex(sky, 16) : shadeHex(sky, 24);
      buildings += `<rect x="${bx}" y="${horizonY - bh}" width="${bw}" height="${bh + 10}" fill="${depthCol}" stroke="#04090d" stroke-width="0.9"/>`;
      // Lit micro-windows
      const winCol = rand() > 0.42 ? "#2dd4bf" : "#f59e0b";
      for (let wy = horizonY - bh + 8; wy < horizonY - 6; wy += 9) {
        for (let wx = bx + 4; wx < bx + bw - 6; wx += 8) {
          if (rand() > 0.62) {
            buildings += `<rect x="${wx}" y="${wy}" width="4" height="3" fill="${winCol}" opacity="${(0.28 + rand() * 0.55).toFixed(2)}"/>`;
          }
        }
      }
      if (rand() > 0.7) {
        buildings += `<line x1="${bx + bw / 2}" y1="${horizonY - bh}" x2="${bx + bw / 2}" y2="${horizonY - bh - 18}" stroke="#5eead4" stroke-opacity="0.45" stroke-width="1"/>
          <circle cx="${bx + bw / 2}" cy="${horizonY - bh - 18}" r="1.6" fill="#f59e0b"/>`;
      }
    }

    let grid = "";
    for (let gx = -2; gx <= 10; gx++) {
      const bx = Math.round((gx / 8) * w);
      grid += `<line x1="${vpX}" y1="${horizonY}" x2="${bx}" y2="${h}" stroke="#14b8a6" stroke-opacity="0.16" stroke-width="0.9"/>`;
    }
    for (let r = 1; r <= 5; r++) {
      const ry = horizonY + Math.round(Math.pow(r / 5, 1.55) * (h - horizonY));
      grid += `<line x1="0" y1="${ry}" x2="${w}" y2="${ry}" stroke="#14b8a6" stroke-opacity="0.13" stroke-width="0.8"/>`;
    }

    const stars = Array.from({ length: 18 }, () =>
      `<circle cx="${(rand() * w).toFixed(0)}" cy="${(rand() * horizonY * 0.72).toFixed(0)}" r="${(0.7 + rand() * 1.1).toFixed(1)}" fill="#e2f8f5" opacity="${(0.25 + rand() * 0.55).toFixed(2)}"/>`
    ).join("");

    const focalSun = style === "orbital-horizon" || fxType === "beacon" || fxType === "glow"
      ? `<circle cx="${vpX}" cy="${horizonY - 12}" r="${Math.round(h * 0.24)}" fill="url(#rad-${uid})"/>`
      : "";
    const tether = style === "rooftop-bridge" || style === "orbital-horizon"
      ? `<rect x="${vpX - 3}" y="0" width="6" height="${horizonY}" fill="#14b8a6" opacity="0.55"/><line x1="${vpX}" y1="0" x2="${vpX}" y2="${horizonY}" stroke="#ccfbf1" stroke-width="1.4" opacity="0.8"/>`
      : "";
    const interior = style === "control-deck"
      ? `<rect x="18" y="${Math.round(h * 0.22)}" width="${w - 36}" height="${horizonY - Math.round(h * 0.22)}" rx="8" fill="none" stroke="#1e3a46" stroke-width="6"/>
         <line x1="0" y1="0" x2="${w * 0.22}" y2="${h * 0.22}" stroke="#1e3a46" stroke-width="3"/>
         <line x1="${w}" y1="0" x2="${w * 0.78}" y2="${h * 0.22}" stroke="#1e3a46" stroke-width="3"/>`
      : "";

    return `<g data-layer="background">
      <rect x="0" y="0" width="${w}" height="${h}" fill="url(#sky-${uid})"/>
      ${stars}
      ${focalSun}
      <g opacity="0.92">${buildings}</g>
      ${tether}
      ${interior}
      <rect x="0" y="${horizonY}" width="${w}" height="${h - horizonY}" fill="${ground}"/>
      <rect x="0" y="${horizonY}" width="${w}" height="18" fill="${shadeHex(skyMid, 12)}" opacity="0.45"/>
      ${grid}
      <rect x="0" y="0" width="${w}" height="${h}" fill="url(#tone-${uid})" opacity="0.28"/>
    </g>`;
  }

  function drawBalloonShape(style, bx, by, bw, bh, fill, stroke, tailRight, tailX) {
    if (style === "caption") {
      return `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="3" fill="${fill}" stroke="${stroke}" stroke-width="2.2"/>
              <rect x="${bx + 3}" y="${by + 3}" width="3" height="${bh - 6}" fill="${stroke}"/>`;
    }
    if (style === "shout") {
      const spikes = [];
      const pad = 6;
      const pts = [
        [bx - pad, by + bh * 0.2], [bx + bw * 0.08, by - pad * 0.6], [bx + bw * 0.22, by + 2],
        [bx + bw * 0.36, by - pad], [bx + bw * 0.52, by + 1], [bx + bw * 0.68, by - pad * 0.8],
        [bx + bw * 0.84, by + 2], [bx + bw + pad, by - 2], [bx + bw - 1, by + bh * 0.35],
        [bx + bw + pad * 1.1, by + bh * 0.62], [bx + bw - 2, by + bh * 0.84], [bx + bw + pad * 0.7, by + bh + 4],
        [bx + bw * 0.76, by + bh - 1], [bx + bw * 0.6, by + bh + pad], [bx + bw * 0.44, by + bh - 1],
        [bx + bw * 0.24, by + bh + pad * 0.8], [bx + bw * 0.1, by + bh - 1], [bx - pad, by + bh + 2],
        [bx + 2, by + bh * 0.68], [bx - pad * 0.9, by + bh * 0.44]
      ];
      for (const [px, py] of pts) spikes.push(`${px.toFixed(1)},${py.toFixed(1)}`);
      return `<polygon points="${spikes.join(" ")}" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="miter"/>`;
    }
    if (style === "tech") {
      const c = 8;
      const p = `${bx + c},${by} ${bx + bw - c},${by} ${bx + bw},${by + c} ${bx + bw},${by + bh - c} ${bx + bw - c},${by + bh} ${bx + c},${by + bh} ${bx},${by + bh - c} ${bx},${by + c}`;
      const tx = tailX;
      return `<polygon points="${p}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
              <polygon points="${tx},${by + bh} ${tx + 12},${by + bh + 12} ${tx + 16},${by + bh}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>
              <line x1="${tx + 1}" y1="${by + bh}" x2="${tx + 15}" y2="${by + bh}" stroke="${fill}" stroke-width="2.5"/>`;
    }
    if (style === "thought") {
      return `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="${Math.round(bh * 0.45)}" fill="${fill}" stroke="${stroke}" stroke-width="2" stroke-dasharray="10 4"/>
              <circle cx="${tailX + (tailRight ? 8 : 6)}" cy="${by + bh + 9}" r="4.5" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>
              <circle cx="${tailX + (tailRight ? 16 : -2)}" cy="${by + bh + 19}" r="2.7" fill="${fill}" stroke="${stroke}" stroke-width="1.3"/>`;
    }
    // Smooth organic ellipse-pill speech balloon with tapered tail
    const tx = tailX;
    return `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="15" fill="${fill}" stroke="${stroke}" stroke-width="2.2"/>
            <path d="M ${tx} ${by + bh - 1} Q ${tx + (tailRight ? 10 : -4)} ${by + bh + 13} ${tx + (tailRight ? 18 : -10)} ${by + bh + 16} Q ${tx + 14} ${by + bh + 6} ${tx + 15} ${by + bh - 1} Z" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
            <line x1="${tx + 1}" y1="${by + bh - 0.5}" x2="${tx + 14}" y2="${by + bh - 0.5}" stroke="${fill}" stroke-width="3.2"/>`;
  }

  /** Colours of the library look this panel is pinned to, over the episode's own cast entry. */
  function withPinnedLook(panel, character) {
    const look = panel.libraryRefs?.resolved?.character;
    if (!look || look.characterId !== panel.layers?.character?.characterId) return character;
    const own = character.characterId === look.characterId ? character : { characterId: look.characterId, name: look.name };
    return { ...own, primaryHex: look.primaryHex || character.primaryHex, secondaryHex: look.secondaryHex || character.secondaryHex };
  }

  function renderProPanelSvg(ep, panel, locale, opts) {
    const o = opts || {};
    const { w, h } = getDimensions(panel);
    const uid = `p${panel.panelIndex || 1}-${(hashSeed(`${ep.episodeId || "ep"}-${panel.panelIndex || 1}`) % 99999)}`;
    const loc = locale || ep.activeLocale || ep.defaultLocale || "vi-VN";
    const chars = ep.characters || [];
    const primary = withPinnedLook(panel, chars.find((c) => c.characterId === panel.layers?.character?.characterId) || chars[0] || { primaryHex: "#0f766e", secondaryHex: "#ccfbf1", name: "Lead" });
    const secondary = chars.find((c) => c.characterId !== primary.characterId) || { primaryHex: "#d97706", secondaryHex: "#fef3c7", name: "Partner" };
    const c1 = safeHex(primary.primaryHex, "#0f766e");
    const c2 = safeHex(secondary.primaryHex, "#d97706");
    const bg = panel.layers?.background || { visible: true };
    const ch = panel.layers?.character || { visible: true };
    const pr = panel.layers?.prop || { visible: true };
    const fx = panel.layers?.fx || { visible: true };
    const lut = LUT_PRESETS.find((l) => l.id === (panel.lut || ep.lut || "neo-noir-teal")) || LUT_PRESETS[0];
    const seedNum = hashSeed(`${ep.episodeId || "ep"}-${panel.panelIndex || 1}-${panel.title || ""}`);
    const rand = seededRand(seedNum + 17);
    const expr = panel.expression || ch.expression || "determined";

    const skyCol = safeHex(bg.skyColor, "#08141c");
    const defs = `<defs>
      <linearGradient id="sky-${uid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${shadeHex(skyCol, -10)}"/>
        <stop offset="68%" stop-color="${shadeHex(skyCol, 28)}"/>
        <stop offset="100%" stop-color="${c1}" stop-opacity="0.45"/>
      </linearGradient>
      <radialGradient id="rad-${uid}" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${c2}" stop-opacity="0.72"/>
        <stop offset="48%" stop-color="${c1}" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="${skyCol}" stop-opacity="0"/>
      </radialGradient>
      <pattern id="tone-${uid}" width="6" height="6" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="2" r="0.85" fill="#99f6e4" fill-opacity="0.34"/>
      </pattern>
      <pattern id="hatch-${uid}" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
        <line x1="0" y1="0" x2="0" y2="7" stroke="#020617" stroke-opacity="0.25" stroke-width="1.2"/>
      </pattern>
      <clipPath id="clip-${uid}"><rect x="4" y="4" width="${w - 8}" height="${h - 8}" rx="4"/></clipPath>
    </defs>`;

    const imgOr = (layer, fb) => {
      if (!layer || layer.visible === false) return "";
      if (layer.assetUrl && /^(\/v1\/studio\/assets\/|data:image\/(png|jpeg|webp|svg\+xml);base64,|https:\/\/)/.test(layer.assetUrl)) {
        return `<image href="${esc(layer.assetUrl)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" />`;
      }
      return fb;
    };

    const bgSvg = drawBackdrop(w, h, bg, fx.fxType, uid, seedNum);

    // Foreground Props (rich console / oscilloscope / rooftop parapet)
    const propSvg = pr.propType === "none" ? "" : (pr.propType === "oscilloscope" || pr.propType === "console")
      ? `<g data-layer="prop">
          <path d="M ${Math.round(w * 0.08)} ${h} L ${Math.round(w * 0.14)} ${Math.round(h * 0.68)} L ${Math.round(w * 0.86)} ${Math.round(h * 0.68)} L ${Math.round(w * 0.92)} ${h} Z" fill="#101c24" stroke="${c1}" stroke-width="2"/>
          <rect x="${Math.round(w * 0.17)}" y="${Math.round(h * 0.72)}" width="${Math.round(w * 0.66)}" height="${Math.round(h * 0.21)}" rx="6" fill="#071218" stroke="#1e3c47" stroke-width="1.5"/>
          <polyline points="${Math.round(w * 0.2)},${Math.round(h * 0.83)} ${Math.round(w * 0.28)},${Math.round(h * 0.83)} ${Math.round(w * 0.32)},${Math.round(h * 0.76)} ${Math.round(w * 0.37)},${Math.round(h * 0.89)} ${Math.round(w * 0.43)},${Math.round(h * 0.78)} ${Math.round(w * 0.5)},${Math.round(h * 0.84)} ${Math.round(w * 0.58)},${Math.round(h * 0.84)} ${Math.round(w * 0.63)},${Math.round(h * 0.75)} ${Math.round(w * 0.69)},${Math.round(h * 0.88)} ${Math.round(w * 0.76)},${Math.round(h * 0.83)} ${Math.round(w * 0.8)},${Math.round(h * 0.83)}" fill="none" stroke="#2dd4bf" stroke-width="2.2"/>
          <circle cx="${Math.round(w * 0.22)}" cy="${Math.round(h * 0.76)}" r="2.6" fill="#f59e0b"/>
          <circle cx="${Math.round(w * 0.25)}" cy="${Math.round(h * 0.76)}" r="2.6" fill="#22c55e"/>
        </g>`
      : `<g data-layer="prop"><rect x="0" y="${Math.round(h * 0.86)}" width="${w}" height="${Math.round(h * 0.14)}" fill="#0d1920" stroke="#29404d" stroke-width="2"/><line x1="0" y1="${Math.round(h * 0.89)}" x2="${w}" y2="${Math.round(h * 0.89)}" stroke="${c1}" stroke-opacity="0.45" stroke-width="1.5"/></g>`;

    // Characters (keep consistent character hair/skin identity across solo & duo poses!)
    const primaryIsAlt = chars.length > 1 && primary.characterId !== chars[0].characterId;
    let charSvg = "";
    const sc = Math.min(w / 420, h / 260);
    if (ch.pose === "closeup-visor") {
      charSvg = drawCharacterFigure({ cx: w * 0.5, cy: h * 0.58, scale: sc * 1.48, angle: "front", expression: expr, primaryHex: primary.primaryHex, secondaryHex: primary.secondaryHex, rimHex: c2, isAlt: primaryIsAlt, hasVisor: true });
    } else if (ch.pose === "duo") {
      charSvg = drawCharacterFigure({ cx: w * 0.31, cy: h * 0.66, scale: sc * 0.96, angle: "three-quarter", expression: expr, primaryHex: primary.primaryHex, secondaryHex: primary.secondaryHex, rimHex: "#5eead4", isAlt: primaryIsAlt, hasVisor: false })
        + drawCharacterFigure({ cx: w * 0.69, cy: h * 0.64, scale: sc * 0.98, angle: "front", expression: expr === "determined" ? "smirk" : expr, primaryHex: secondary.primaryHex, secondaryHex: secondary.secondaryHex, rimHex: "#fef08a", isAlt: !primaryIsAlt, hasVisor: false });
    } else if (ch.pose === "action") {
      charSvg = drawCharacterFigure({ cx: w * 0.52, cy: h * 0.62, scale: sc * 1.06, angle: "three-quarter", pose: "action", expression: "determined", primaryHex: primary.primaryHex, secondaryHex: primary.secondaryHex, rimHex: "#f59e0b", isAlt: primaryIsAlt, hasVisor: false });
    } else {
      charSvg = drawCharacterFigure({ cx: w * 0.5, cy: h * 0.65, scale: sc * 1.0, angle: ch.pose === "distant" ? "back" : "three-quarter", expression: expr, primaryHex: primary.primaryHex, secondaryHex: primary.secondaryHex, rimHex: "#5eead4", isAlt: primaryIsAlt, hasVisor: ch.pose === "hands" });
    }

    // Manga FX: speedlines, rain, bloom, bursts
    let fxInner = "";
    if (fx.fxType === "rain" || fx.fxType === "beacon") {
      for (let i = 0; i < 22; i++) {
        const rx = Math.round(rand() * w);
        const ry = Math.round(rand() * h * 0.85);
        const rl = Math.round(18 + rand() * 34);
        fxInner += `<line x1="${rx}" y1="${ry}" x2="${rx - 9}" y2="${ry + rl}" stroke="#a7f3d0" stroke-opacity="${(0.16 + rand() * 0.24).toFixed(2)}" stroke-width="1.15"/>`;
      }
    }
    if (fx.fxType === "burst" || ch.pose === "action") {
      const cx = w * 0.5, cy = h * 0.5;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const r1 = Math.min(w, h) * 0.42;
        const r2 = Math.max(w, h) * 0.72;
        fxInner += `<line x1="${(cx + Math.cos(a) * r1).toFixed(1)}" y1="${(cy + Math.sin(a) * r1).toFixed(1)}" x2="${(cx + Math.cos(a) * r2).toFixed(1)}" y2="${(cy + Math.sin(a) * r2).toFixed(1)}" stroke="#f8fafc" stroke-opacity="0.22" stroke-width="${(i % 2 === 0 ? 1.8 : 0.9)}"/>`;
      }
    }
    if (fx.fxType === "glow") {
      fxInner += `<circle cx="${w * 0.5}" cy="${h * 0.48}" r="${Math.min(w, h) * 0.36}" fill="url(#rad-${uid})" opacity="0.72"/>`;
    }
    if (fx.fxType === "scanline") {
      fxInner += `<rect x="0" y="0" width="${w}" height="${h}" fill="url(#hatch-${uid})"/>`;
    }

    const lutOverlay = lut.opacity > 0
      ? `<rect x="0" y="0" width="${w}" height="${h}" fill="${lut.tint}" opacity="${lut.opacity}" style="mix-blend-mode:screen;"/>`
      : "";
    const safeSvg = o.showSafeZones
      ? `<rect x="12" y="12" width="${w - 24}" height="${Math.round(h * 0.3)}" rx="6" fill="none" stroke="#f59e0b" stroke-width="1.2" stroke-dasharray="5 4" opacity="0.7"/>`
      : "";
    const flowSvg = o.showReadingFlow
      ? `<path d="M ${w - 30} 26 Q ${w * 0.5} 44 36 ${h - 32}" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-dasharray="6 4" opacity="0.82"/>
         <circle cx="36" cy="${h - 32}" r="5" fill="#f59e0b"/>`
      : "";

    // Inpaint mask overlay preview if present
    const maskImg = o.showMask && panel.inpaintMaskUrl
      ? `<image href="${esc(panel.inpaintMaskUrl)}" x="0" y="0" width="${w}" height="${h}" opacity="0.58"/>`
      : "";

    // Speech Bubbles & Kinetic SFX (dialogueOnly hides narrator/caption boxes)
    const bs = ((panel.bubbles && panel.bubbles[loc]) || [])
      .filter((b) => (b.text && String(b.text).trim()) || (b.sfx && String(b.sfx).trim()))
      .filter((b) => !o.dialogueOnly || (String(b.style || "").toLowerCase() !== "caption" && String(b.speaker || "").trim().toUpperCase() !== "NARRATOR"))
      .slice()
      .sort((a, b) => Number(a.readingOrder || 1) - Number(b.readingOrder || 1));
    const secFirst = (secondary.name || "").toUpperCase().split(" ")[0];
    const bubblesSvg = bs.map((b, bi) => {
      const bx = Math.max(8, Math.min(w - 150, Number(b.x ?? 14)));
      const by = Math.max(8, Math.min(h - 56, Number(b.y ?? 12)));
      const bw = Math.max(130, Math.min(w - bx - 12, Number(b.width ?? Math.min(300, w - 36))));
      const isShout = b.style === "shout", isTech = b.style === "tech", isCap = b.style === "caption";
      const fill = isShout ? "#fef3c7" : isTech ? "#ecfeff" : isCap ? "#091318" : "#f8fafc";
      const stroke = isShout ? "#b45309" : isTech ? "#0e7490" : isCap ? "#f59e0b" : "#0b151a";
      const tFill = isCap ? "#f8fafc" : "#0b151a";
      const lines = wrapBubbleLines(b.text, bw);
      const bh = Math.max(40, 24 + lines.length * 14.5);
      const spkUp = String(b.speaker || "").toUpperCase();
      const tailRight = ch.pose === "duo" && secFirst && spkUp.includes(secFirst);
      const tailX = tailRight ? Math.min(bx + bw - 48, Math.max(bx + 150, Math.round(w * 0.61))) : bx + 54;
      const shape = drawBalloonShape(b.style || "ellipse", bx, by, bw, bh, fill, stroke, tailRight, tailX);
      const textEls = lines.map((ln, idx) => `<text x="${bx + 12}" y="${by + 28 + idx * 14}" fill="${tFill}" font-size="9.4" font-weight="700" font-family="system-ui,-apple-system,sans-serif">${esc(ln)}</text>`).join("");
      const txtSvg = lines.length
        ? `<g class="draggable-bubble" data-bidx="${bi}" style="${o.interactive ? "cursor:grab;" : ""}">
             ${shape}
             <text x="${bx + 12}" y="${by + 15}" fill="${isCap ? "#f59e0b" : "#0f766e"}" font-size="8.2" font-weight="800" font-family="monospace">${esc(String(b.speaker || "").slice(0, 24))}</text>
             ${textEls}
           </g>`
        : "";
      const sfxSvg = b.sfx && String(b.sfx).trim()
        ? `<g transform="translate(${w - 64},${h - 24}) rotate(-7)">
             <text x="0" y="0" text-anchor="middle" fill="#f59e0b" stroke="#080e12" stroke-width="4" paint-order="stroke" font-size="15" font-weight="900" font-style="italic" font-family="monospace">${esc(String(b.sfx).slice(0, 14))}</text>
           </g>`
        : "";
      return `<g data-layer="vector-bubble">${txtSvg}${sfxSvg}</g>`;
    }).join("");

    const styleAttr = `width:100%;height:auto;display:block;${lut.filter ? `filter:${lut.filter};` : ""}`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="${styleAttr}" role="img" aria-label="${esc(panel.title || `Panel ${panel.panelIndex}`)}">
      ${defs}
      <rect x="0" y="0" width="${w}" height="${h}" fill="#050b0e"/>
      <g clip-path="url(#clip-${uid})">
        ${imgOr(bg, bgSvg)}
        ${imgOr(pr, propSvg)}
        ${imgOr(ch, charSvg)}
        ${imgOr(fx, `<g data-layer="fx">${fxInner}</g>`)}
        ${lutOverlay}
        ${maskImg}
        ${safeSvg}
        ${flowSvg}
        ${bubblesSvg}
      </g>
      <rect x="4" y="4" width="${w - 8}" height="${h - 8}" rx="4" fill="none" stroke="#dce7ed" stroke-opacity="0.85" stroke-width="3"/>
    </svg>`;
  }

  function renderTurnaroundSheetSvg(c) {
    const views = [
      ["FRONT", "front"],
      ["3/4", "three-quarter"],
      ["SIDE", "side"],
      ["BACK", "back"]
    ];
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 148" width="420" height="148" style="width:100%;height:auto;display:block;background:#081014;border-radius:8px;border:1px solid #253440;">
      <rect width="420" height="148" fill="#081014"/>
      <line x1="0" y1="30" x2="420" y2="30" stroke="#1e313d" stroke-dasharray="3 3"/>
      <line x1="0" y1="78" x2="420" y2="78" stroke="#1e313d" stroke-dasharray="3 3"/>
      <line x1="0" y1="128" x2="420" y2="128" stroke="#1e313d" stroke-dasharray="3 3"/>
      ${views.map(([label, ang], i) => {
        const cx = 54 + i * 104;
        return drawCharacterFigure({ cx, cy: 62, scale: 0.72, angle: ang, expression: "determined", primaryHex: c.primaryHex, secondaryHex: c.secondaryHex, rimHex: "#5eead4", hasVisor: false })
          + `<text x="${cx}" y="140" text-anchor="middle" fill="#93a7b4" font-size="9" font-family="monospace" font-weight="700">${label}</text>`;
      }).join("")}
    </svg>`;
  }

  function renderExpressionStripSvg(c) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 96" width="420" height="96" style="width:100%;height:auto;display:block;background:#091217;border-radius:8px;border:1px solid #253440;margin-top:0.35rem;">
      ${EXPRESSIONS.map((ex, i) => {
        const cx = 54 + i * 104;
        return `<g>${drawCharacterFigure({ cx, cy: 48, scale: 0.62, angle: "front", expression: ex, primaryHex: c.primaryHex, secondaryHex: c.secondaryHex, rimHex: "#f59e0b" })}</g>`;
      }).join("")}
      <rect x="0" y="74" width="420" height="22" fill="#060c10" opacity="0.94"/>
      <line x1="0" y1="74" x2="420" y2="74" stroke="#253440" stroke-width="1"/>
      ${EXPRESSIONS.map((ex, i) => {
        const cx = 54 + i * 104;
        return `<text x="${cx}" y="89" text-anchor="middle" fill="#ecf3f7" font-size="8.5" font-weight="700" font-family="monospace">${ex.toUpperCase()}</text>`;
      }).join("")}
    </svg>`;
  }

  // Exact 6-word n-gram copy-overlap gate (adapted from AIKitLLC/book-to-music-pipeline)
  function computeOriginalityOverlap(sourceText, targetText) {
    const tok = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").match(/[a-z0-9]+/g) || [];
    const src = tok(sourceText);
    const dst = tok(targetText);
    if (src.length < 6 || dst.length < 6) return { checked: false, sharedCount: 0, samples: [] };
    const srcSet = new Set();
    for (let i = 0; i <= src.length - 6; i++) srcSet.add(src.slice(i, i + 6).join(" "));
    const matches = [];
    for (let i = 0; i <= dst.length - 6; i++) {
      const g = dst.slice(i, i + 6).join(" ");
      if (srcSet.has(g) && !matches.includes(g)) matches.push(g);
    }
    return { checked: true, sharedCount: matches.length, samples: matches.slice(0, 5) };
  }

  function renderHeroPortraitSvg(c) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 112 112" width="112" height="112" style="width:100%;height:100%;display:block;background:#081014;">
      <rect width="112" height="112" fill="#081014"/>
      ${drawCharacterFigure({ cx: 56, cy: 62, scale: 0.96, angle: "three-quarter", expression: "determined", primaryHex: c.primaryHex, secondaryHex: c.secondaryHex, rimHex: "#5eead4" })}
      <rect x="6" y="6" width="14" height="14" rx="3" fill="${safeHex(c.primaryHex, "#0f766e")}" stroke="#fff" stroke-opacity="0.45"/>
      <rect x="23" y="6" width="14" height="14" rx="3" fill="${safeHex(c.secondaryHex, "#ccfbf1")}" stroke="#000" stroke-opacity="0.3"/>
    </svg>`;
  }

  global.ProRenderer = {
    LUT_PRESETS,
    EXPRESSIONS,
    ASPECT_RATIOS,
    BACKDROP_STYLES,
    getDimensions,
    renderProPanelSvg,
    renderHeroPortraitSvg,
    renderTurnaroundSheetSvg,
    renderExpressionStripSvg,
    computeOriginalityOverlap
  };
})(window);
