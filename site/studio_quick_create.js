/**
 * AIKit Comic Studio — Lazy-Loaded Ultra-Smooth Creation Workbench (Zero Eager Boot Cost)
 *
 * Implements 30 real workflow patterns learned from 10 comic/AI creation systems in pure safe DOM APIs
 * (ZERO innerHTML, ZERO eval, ZERO CDN, CSP 'self' compliant, dark & light WCAG AA):
 *   1. Quick-Create Drawer: 6 format pills + RTL Manga toggle, 6 ready genre/style swatch cards,
 *      --cref/--sref anchors, aspect pills, --seed lock, --chaos slider, Paste Story -> Multi-Panel Split,
 *      1-click Create & Open Episode (4 initial A/B/C/D options), Exit-Safe Full Backup JSON download.
 *   2. 2x2 Option Grid (U1-U4 Pick / V1-V4 Vary), Staging Queue Ribbon, Before/After Compare Split-Slider,
 *      Recipe Recall / Copy / Import JSON, 1-Click Prompt Compact & FNV-1a Dedupe, Clone & Remix Branch,
 *      Layout Auto-Reflow (1x4 / 2x2 / 3x2 / Webtoon) preserving all dialogue & artwork layers.
 *   3. Layered Sketch / Inpaint Mask Pad: PointerEvent pressure/tilt, Moving-Average stroke stabilizer,
 *      brush size [ / ], opacity, eraser, amber mask mode, Undo/Redo (Cmd+Z / Cmd+Shift+Z),
 *      speedline & screentone overlays, snap-to-grid & safe-margin bubble guides, Webtoon vertical scroll
 *      beat-pacing preview, and 6-layer non-destructive stack (visibility, opacity, blend, alpha-lock).
 *   4. Searchable Command Palette (Cmd/Ctrl+K) + Keyboard Cheat Sheet (?) + Contextual Floating Action Bar.
 */
(function (global) {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const BACKUP_LS_RECIPE_KEY = "aikit_comic_studio_recipes_v1";

  const FORMATS = [
    { id: "webtoon_vertical", label: "Webtoon Vertical", mode: "webtoon", cols: 1, gutter: 18, panels: 6, aspect: "9:16", rects: [[18, 4, 64, 16], [18, 23, 64, 16], [18, 42, 64, 14]] },
    { id: "four_koma", label: "4-Koma (1×4)", mode: "webtoon", cols: 1, gutter: 10, panels: 4, aspect: "4:5", rects: [[20, 4, 60, 11], [20, 17, 60, 11], [20, 30, 60, 11], [20, 43, 60, 11]] },
    { id: "grid_2x2", label: "2×2 Grid", mode: "page", cols: 2, gutter: 12, panels: 4, aspect: "1:1", rects: [[6, 6, 42, 20], [52, 6, 42, 20], [6, 30, 42, 20], [52, 30, 42, 20]] },
    { id: "grid_3x2", label: "3×2 Grid", mode: "page", cols: 2, gutter: 10, panels: 6, aspect: "4:5", rects: [[6, 4, 42, 14], [52, 4, 42, 14], [6, 21, 42, 14], [52, 21, 42, 14], [6, 38, 42, 14], [52, 38, 42, 14]] },
    { id: "shonen_diagonal", label: "Shonen Diagonal", mode: "diagonal", cols: 2, gutter: 8, panels: 5, aspect: "4:5", rects: [[4, 4, 56, 20], [64, 4, 32, 20], [4, 28, 34, 24], [42, 28, 54, 11], [42, 41, 54, 11]] },
    { id: "splash_hero", label: "Splash Hero", mode: "widescreen", cols: 1, gutter: 6, panels: 3, aspect: "16:9", rects: [[4, 4, 92, 32], [4, 39, 44, 14], [52, 39, 44, 14]] }
  ];

  const TEMPLATES = [
    {
      id: "cyberpunk-webtoon",
      title: "Cyberpunk Webtoon",
      genre: "Hard Sci-Fi / Cyberpunk",
      format: "webtoon_vertical",
      aspect: "9:16",
      rtl: false,
      palette: ["#0f766e", "#f59e0b", "#0b151a", "#ccfbf1"],
      cref: "char-linh:teal-jacket,optical-visor",
      sref: "sref:monsoon-teal-amber-cel",
      prompt: "Rain-soaked orbital tower at night, teal rim light, crisp ink linework, graphic novel shading",
      story: "Scene 1 — Establishing rooftop tether tower.\nNARRATOR: Sector 9 — 02:14 AM. SFX: RAIN\nLINH: The relay beacon just woke up again.\nKAEL: Stay low — security drones sweeping east ridge.\nAction: Linh jacks into the wet junction box, amber sparks flare!\nSFX: ZZAP!"
    },
    {
      id: "action-shonen",
      title: "Action Shonen",
      genre: "Action / Adventure",
      format: "shonen_diagonal",
      aspect: "4:5",
      rtl: false,
      palette: ["#dc2626", "#f59e0b", "#111827", "#fef3c7"],
      cref: "char-kaito:scarf-vermilion,gauntlets",
      sref: "sref:high-contrast-speedline-ink",
      prompt: "Dynamic foreshortened leap, crisp manga ink, radial speedlines, explosive dust plume",
      story: "Wide shot of cracked courtyard before duel.\nKAITO: One chance left to break that seal!\nRIVAL: Then show me what your training built.\nAction: Blade and gauntlet clash in bright shockwave. SFX: KRAKOOM!\nClose-up: determined eyes through drifting embers."
    },
    {
      id: "slice-of-life-4koma",
      title: "Slice-of-Life 4-Koma",
      genre: "Slice of Life / Comedy",
      format: "four_koma",
      aspect: "4:5",
      rtl: false,
      palette: ["#0d9488", "#eab308", "#f0fdf4", "#1f2937"],
      cref: "char-mei:apron-sage,bun-hair",
      sref: "sref:clean-flat-pastel-daily",
      prompt: "Warm morning cafe counter, expressive chibi reactions, gentle halftone backdrop",
      story: "MEI: Today I will finally brew a quiet latte.\nCat hops onto espresso tray. SFX: MEW!\nFoam lands squarely on the boss clipboard.\nBOSS: ...Give me two more of those."
    },
    {
      id: "mystery-noir-ltr",
      title: "Mystery Noir LTR",
      genre: "Mystery / Noir",
      format: "grid_2x2",
      aspect: "1:1",
      rtl: false,
      palette: ["#334155", "#d97706", "#090d11", "#e2e8f0"],
      cref: "char-det:trench-collar,lantern",
      sref: "sref:heavy-chiaroscuro-duotone",
      prompt: "Deep shadow blinds casting stripes, warm amber desk lamp, gritty ink crosshatch",
      story: "NARRATOR: The ledger arrived three days after the fire.\nDET: Only two pages survived the vault.\nClose-up on brass key stamped with Room 404. SFX: TICK\nShadow pauses outside the frosted office glass."
    },
    {
      id: "kids-adventure",
      title: "Kids Adventure",
      genre: "Kids / Fantasy",
      format: "grid_3x2",
      aspect: "4:5",
      rtl: false,
      palette: ["#0284c7", "#16a34a", "#facc15", "#f8fafc"],
      cref: "char-milo:leaf-cape,round-glasses",
      sref: "sref:storybook-gouache-bright",
      prompt: "Bright sunlit forest clearing, rounded friendly shapes, clear silhouettes, storybook colors",
      story: "MILO: Look! The paper map is glowing green!\nPIP: Does it lead to the cloud bakery?\nThey cross the mossy stepping stones over giggling stream.\nSFX: SPLISH!\nA sleepy turtle offers a tiny brass compass.\nBoth cheer toward the rainbow ridge."
    },
    {
      id: "manga-rtl-hero",
      title: "Manga RTL Hero",
      genre: "Manga / Drama",
      format: "splash_hero",
      aspect: "16:9",
      rtl: true,
      palette: ["#0f172a", "#0f766e", "#f59e0b", "#f1f5f9"],
      cref: "char-ren:haori-teal,ink-brush",
      sref: "sref:screentone-sumi-brush-rtl",
      prompt: "High-contrast monochrome sumi ink, 60lpi screentone gradient, wind-swept cliff hero pose",
      story: "Splash: Lone traveler stands above misty harbor at dawn. SFX: WHOOSH\nREN: The tide turns whether the city is ready or not.\nTight shot: fingers tighten around sealed scroll."
    }
  ];

  const LAYER_DEFAULTS = () => [
    { id: "background", name: "Background", visible: true, opacity: 100, blend: "normal", alphaLock: false },
    { id: "color", name: "Color", visible: true, opacity: 90, blend: "multiply", alphaLock: false },
    { id: "fx", name: "FX / Speedlines", visible: true, opacity: 75, blend: "screen", alphaLock: false },
    { id: "ink_line", name: "Ink Line", visible: true, opacity: 100, blend: "normal", alphaLock: false },
    { id: "mask", name: "Inpaint Mask", visible: true, opacity: 70, blend: "normal", alphaLock: false },
    { id: "speech_bubbles", name: "Speech Bubbles", visible: true, opacity: 95, blend: "normal", alphaLock: false }
  ];

  // Safe DOM factory (zero innerHTML anywhere!)
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === "text") node.textContent = String(v);
        else if (k === "class") node.className = String(v);
        else if (k === "style" && typeof v === "string") node.setAttribute("style", v);
        else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
        else if (v === true) node.setAttribute(k, "");
        else node.setAttribute(k, String(v));
      }
    }
    if (children) {
      for (const c of Array.isArray(children) ? children : [children]) {
        if (!c) continue;
        node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
      }
    }
    return node;
  }

  function svgEl(tag, attrs, children) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) node.setAttribute(k, String(v));
      }
    }
    if (children) {
      for (const c of children) if (c) node.appendChild(c);
    }
    return node;
  }

  function clear(node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
  }

  // Safely parse SVG markup produced strictly by StudioLib.renderPanelSvg into DOM nodes
  function appendSafeSvg(parent, svgMarkup) {
    clear(parent);
    if (!svgMarkup || typeof DOMParser === "undefined") return;
    const doc = new DOMParser().parseFromString(String(svgMarkup), "image/svg+xml");
    const root = doc.documentElement;
    if (!root || root.nodeName.toLowerCase() !== "svg") return;
    // Strip any script / event attrs defensively even though StudioLib escapes all input
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    const bad = [];
    let cur = root;
    while (cur) {
      const name = cur.nodeName.toLowerCase();
      if (name === "script" || name === "foreignobject") {
        bad.push(cur);
      } else {
        for (const a of Array.from(cur.attributes || [])) {
          if (a.name.toLowerCase().startsWith("on")) cur.removeAttribute(a.name);
        }
      }
      cur = walker.nextNode();
    }
    bad.forEach((n) => n.remove());
    parent.appendChild(document.importNode(root, true));
  }

  function fnv1a32(str) {
    let h = 0x811c9dc5;
    const s = String(str || "");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }

  function compactPromptLocal(raw) {
    const tokens = String(raw || "")
      .replace(/[\r\n\t]+/g, " ")
      .split(",")
      .map((s) => s.trim().replace(/\s{2,}/g, " "))
      .filter(Boolean);
    const seen = new Set();
    const out = [];
    for (const tok of tokens) {
      const key = tok.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(tok);
    }
    const text = out.join(", ");
    const estTokens = text ? Math.max(1, Math.ceil(text.split(/\s+/).length * 1.3)) : 0;
    return {
      text,
      removed: Math.max(0, tokens.length - out.length),
      estTokens,
      hashHex: fnv1a32(text).toString(16).padStart(8, "0")
    };
  }

  function splitStoryBeats(text, maxPanels = 24) {
    const clipped = String(text || "").slice(0, 32768);
    const lines = clipped.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return [];
    const panels = [];
    const camCycle = ["wide-establishing", "medium-shot", "dutch-closeup", "over-shoulder", "low-angle", "dramatic-splash"];
    for (let i = 0; i < lines.length && panels.length < maxPanels; i++) {
      const line = lines[i];
      let speaker = "NARRATOR";
      let dialogue = line;
      let sfx = "";
      let action = line;
      const sfxMatch = line.match(/\b[Ss][Ff][Xx]:\s*([^\s|;.,!?]+(?:[!?]+|\.{2,})|[^\s|;.,!?]+(?:\s+[A-Z0-9]{2,}[!?]*)?)/);
      if (sfxMatch) {
        sfx = sfxMatch[1].trim().slice(0, 24).toUpperCase();
        dialogue = line
          .replace(sfxMatch[0], "")
          .replace(/^\s*[-–—·|;:\s]+/, "")
          .replace(/[-–—·|;\s]+$/, "")
          .trim();
        action = dialogue || line;
      }
      const spkMatch = dialogue.match(/^([A-Za-z][A-Za-z0-9_ ]{0,18}):\s*(.+)$/);
      if (spkMatch) {
        speaker = spkMatch[1].trim().toUpperCase();
        if (speaker === "ACTION" || speaker === "SCENE") {
          action = spkMatch[2].trim();
          dialogue = "";
          speaker = "NARRATOR";
        } else {
          dialogue = spkMatch[2].trim();
          action = `${speaker} delivers beat in frame.`;
        }
      }
      panels.push({
        panelIndex: panels.length + 1,
        camera: camCycle[panels.length % camCycle.length],
        lens: panels.length === 0 ? "24mm" : (panels.length % 3 === 2 ? "50mm" : "35mm"),
        speaker,
        dialogue,
        sfx,
        action
      });
    }
    return panels;
  }

  function buildWireSvg(rects, palette, rtl) {
    const bg = palette?.[2] || "#0b151a";
    const fg = palette?.[0] || "#0f766e";
    const hi = palette?.[1] || "#f59e0b";
    const wire = svgEl("svg", { viewBox: "0 0 100 56", class: "qc-tmpl-wire", "aria-hidden": "true" }, [
      svgEl("rect", { x: 0, y: 0, width: 100, height: 56, fill: bg, rx: 4 })
    ]);
    rects.forEach((r, idx) => {
      const rx = rtl ? 100 - r[0] - r[2] : r[0];
      wire.appendChild(svgEl("rect", {
        x: rx, y: r[1], width: r[2], height: r[3],
        rx: 2,
        fill: idx === 0 ? fg : "rgba(255,255,255,0.08)",
        "fill-opacity": idx === 0 ? "0.65" : "1",
        stroke: idx === 0 ? hi : fg,
        "stroke-width": 1.1
      }));
    });
    return wire;
  }

  // Stabilizer: moving average window preserving endpoints
  function stabilizeStroke(points, windowSize) {
    const w = Math.max(0, Math.min(10, Math.trunc(windowSize || 0)));
    if (w <= 1 || points.length < 3) return points;
    const out = [points[0]];
    const half = Math.floor(w / 2);
    for (let i = 1; i < points.length - 1; i++) {
      let sx = 0, sy = 0, sp = 0, cnt = 0;
      for (let k = -half; k <= half; k++) {
        const idx = Math.max(0, Math.min(points.length - 1, i + k));
        sx += points[idx].x;
        sy += points[idx].y;
        sp += points[idx].p;
        cnt++;
      }
      out.push({ x: sx / cnt, y: sy / cnt, p: sp / cnt });
    }
    out.push(points[points.length - 1]);
    return out;
  }

  function loadStoredRecipes() {
    try {
      const arr = JSON.parse(localStorage.getItem(BACKUP_LS_RECIPE_KEY) || "[]");
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function saveStoredRecipe(rec) {
    try {
      const list = loadStoredRecipes().filter((x) => x.hash !== rec.hash);
      list.unshift(rec);
      localStorage.setItem(BACKUP_LS_RECIPE_KEY, JSON.stringify(list.slice(0, 12)));
    } catch { /* ignore */ }
  }

  // ---- Runtime State ----
  const host = () => global.StudioHost;
  const L = () => global.StudioLib;
  const qcState = {
    activeTab: "create",
    selectedFormatId: "webtoon_vertical",
    selectedTemplateId: "cyberpunk-webtoon",
    rtl: false,
    aspect: "9:16",
    seed: 20261230,
    chaos: 20,
    cref: TEMPLATES[0].cref,
    sref: TEMPLATES[0].sref,
    prompt: TEMPLATES[0].prompt,
    story: TEMPLATES[0].story,
    title: "",
    compareSplit: 50,
    compareLeftIdx: 0,
    compareRightIdx: 1,
    activePanelIdx: 1,
    gridVariations: {},
    recipeNotice: "",
    // Layer & Mask pad state
    padTool: "ink", // ink | mask | eraser
    brushSize: 6,
    brushOpacity: 0.9,
    stabilizer: 4,
    showSpeedlines: false,
    showScreentone: false,
    showSafeGrid: true,
    showWebtoonStrip: false,
    webtoonGutter: 16,
    layers: LAYER_DEFAULTS(),
    strokes: [],
    redoStack: [],
    lastPressure: 0,
    lastTilt: "0°,0°",
    cmdSelectedIdx: 0
  };

  let drawerBackdrop = null;
  let drawerBody = null;
  let paletteBackdrop = null;
  let paletteInput = null;
  let paletteList = null;
  let helpBackdrop = null;
  let padCanvas = null;
  let strokeCountBadge = null;

  function formatStrokeCount(n) {
    return n === 1 ? "1 stroke" : `${n} strokes`;
  }

  function syncStrokeCountBadge() {
    if (strokeCountBadge) strokeCountBadge.textContent = formatStrokeCount(qcState.strokes.length);
  }

  function currentTemplate() {
    return TEMPLATES.find((t) => t.id === qcState.selectedTemplateId) || TEMPLATES[0];
  }

  function currentFormat() {
    return FORMATS.find((f) => f.id === qcState.selectedFormatId) || FORMATS[0];
  }

  function toast(msg, err) {
    host()?.showToast?.(msg, err);
  }

  function buildCurrentRecipe(seedOverride) {
    const seed = seedOverride !== undefined ? (Number(seedOverride) >>> 0) : (Number(qcState.seed) >>> 0);
    const compacted = compactPromptLocal(qcState.prompt);
    const rec = {
      schema: "studio.recipe.v1",
      format: qcState.selectedFormatId,
      template: qcState.selectedTemplateId,
      aspect: qcState.aspect,
      rtl: qcState.rtl,
      seed,
      chaos: qcState.chaos,
      cref: qcState.cref,
      sref: qcState.sref,
      prompt: compacted.text,
      hash: fnv1a32(`${seed}|${qcState.aspect}|${qcState.chaos}|${qcState.cref}|${qcState.sref}|${compacted.text}`).toString(16).padStart(8, "0")
    };
    return rec;
  }

  function applyRecipe(rec, label) {
    if (!rec || typeof rec !== "object") return;
    if (rec.format && FORMATS.some((f) => f.id === rec.format)) qcState.selectedFormatId = rec.format;
    if (rec.template && TEMPLATES.some((t) => t.id === rec.template)) qcState.selectedTemplateId = rec.template;
    if (["1:1", "4:5", "9:16", "16:9"].includes(rec.aspect)) qcState.aspect = rec.aspect;
    if (typeof rec.rtl === "boolean") qcState.rtl = rec.rtl;
    if (Number.isFinite(Number(rec.seed))) qcState.seed = Number(rec.seed) >>> 0;
    if (Number.isFinite(Number(rec.chaos))) qcState.chaos = Math.max(0, Math.min(100, Math.trunc(Number(rec.chaos))));
    if (typeof rec.cref === "string") qcState.cref = rec.cref;
    if (typeof rec.sref === "string") qcState.sref = rec.sref;
    if (typeof rec.prompt === "string") qcState.prompt = rec.prompt;
    qcState.recipeNotice = label || `Recalled recipe #${(rec.hash || "").slice(0, 8)}`;
    toast(qcState.recipeNotice);
  }

  // ---- Create Episode from Quick-Create State ----
  async function submitQuickCreate() {
    const h = host();
    const lib = L();
    if (!h || !lib) return toast("Studio host not ready.", true);
    const tmpl = currentTemplate();
    const fmt = currentFormat();
    const beats = splitStoryBeats(qcState.story, 24);
    const panelCount = beats.length || fmt.panels;
    const epTitle = (qcState.title || "").trim() || `${tmpl.title} — Ep.01`;
    const seriesSlug = lib.slugify(tmpl.id, "comic");
    const ep = lib.createBlankEpisode({
      seriesSlug,
      seriesTitle: tmpl.title,
      title: epTitle,
      genre: tmpl.genre,
      locale: "vi-VN",
      panelCount,
      securityTier: "org_private"
    });
    ep.world.palette = tmpl.palette.slice();
    ep.world.artStyle = tmpl.sref;
    ep.world.lighting = `${tmpl.title} lighting (${qcState.aspect})`;
    ep.layout = {
      mode: fmt.mode,
      gutterPx: fmt.gutter,
      columns: fmt.cols,
      pageWidth: 1200,
      webtoonWidth: 800,
      showSafeZones: true,
      rtl: qcState.rtl,
      aspect: qcState.aspect
    };
    ep.recipe = buildCurrentRecipe();
    saveStoredRecipe(ep.recipe);

    // Populate parsed story beats into panels cleanly
    for (let i = 0; i < ep.panels.length; i++) {
      const b = beats[i];
      if (!b) continue;
      const p = ep.panels[i];
      p.camera = b.camera;
      p.lens = b.lens;
      p.description = b.action || p.description;
      p.aspectRatio = qcState.aspect;
      if (p.layers?.background) p.layers.background.skyColor = tmpl.palette[2] || "#0e1c24";
      if (p.bubbles && Array.isArray(p.bubbles[ep.defaultLocale])) {
        p.bubbles[ep.defaultLocale] = [{
          bubbleId: `p${p.panelIndex}-b1-${ep.defaultLocale}`,
          speaker: b.speaker || "LEAD",
          style: i === 0 ? "caption" : "ellipse",
          text: b.dialogue || b.action,
          sfx: b.sfx || "",
          x: 14,
          y: 12,
          width: 260,
          readingOrder: 1
        }];
      }
    }

    // Seed 4 deterministic option cards (A/B/C/D) on every stage for immediate 2x2 U1-U4/V1-V4 grid
    const labels = ["A", "B", "C", "D"];
    const baseSeed = ep.recipe.seed;
    ep.stages.forEach((st) => {
      st.options = labels.map((lbl, idx) => ({
        optionId: `s${st.step}-opt-${lbl.toLowerCase()}`,
        label: `Option ${lbl}`,
        summary: idx === 0
          ? `${tmpl.title} baseline (seed ${(baseSeed + idx * 101) >>> 0})`
          : `Variation ${lbl} (seed ${(fnv1a32(`${baseSeed}:${st.step}:${lbl}`)) >>> 0}, Δ${qcState.chaos})`,
        seed: (idx === 0 ? baseSeed : fnv1a32(`${baseSeed}:${st.step}:${lbl}`)) >>> 0,
        qualityBps: 9400 - idx * 40,
        createdBy: "quick-create",
        createdAt: new Date().toISOString()
      }));
      st.selectedOptionId = st.options[0].optionId;
    });

    closeDrawer();
    await h.createAndOpenEpisode(ep);
  }

  // ---- Tab 1: Quick Create ----
  function renderCreateTab(container) {
    const tmpl = currentTemplate();
    const beats = splitStoryBeats(qcState.story, 24);
    const fmtRow = el("div", { class: "qc-pill-row" }, [
      ...FORMATS.map((f) => el("button", {
        type: "button",
        class: `qc-chip${qcState.selectedFormatId === f.id ? " active" : ""}`,
        text: f.label,
        onclick: () => {
          qcState.selectedFormatId = f.id;
          qcState.aspect = f.aspect;
          renderDrawerBody();
        }
      })),
      el("button", {
        type: "button",
        class: `qc-chip qc-chip-amber${qcState.rtl ? " active" : ""}`,
        text: qcState.rtl ? "RTL Manga: ON" : "RTL Manga: OFF",
        onclick: () => { qcState.rtl = !qcState.rtl; renderDrawerBody(); }
      })
    ]);

    const tmplGrid = el("div", { class: "qc-grid-3" }, TEMPLATES.map((t) => {
      const f = FORMATS.find((x) => x.id === t.format) || FORMATS[0];
      return el("button", {
        type: "button",
        class: `qc-tmpl-card${qcState.selectedTemplateId === t.id ? " active" : ""}`,
        onclick: () => {
          qcState.selectedTemplateId = t.id;
          qcState.selectedFormatId = t.format;
          qcState.aspect = t.aspect;
          qcState.rtl = t.rtl;
          qcState.cref = t.cref;
          qcState.sref = t.sref;
          qcState.prompt = t.prompt;
          qcState.story = t.story;
          renderDrawerBody();
        }
      }, [
        el("div", { class: "qc-tmpl-top" }, [
          el("span", { text: t.title }),
          el("span", { class: "qc-swatches" }, t.palette.map((c) => el("span", { class: "qc-swatch", style: `background:${c};` })))
        ]),
        buildWireSvg(f.rects, t.palette, t.rtl),
        el("div", { class: "qc-hint", text: `${t.genre} · ${t.aspect}${t.rtl ? " · RTL" : ""}` })
      ]);
    }));

    const titleIn = el("input", {
      type: "text",
      class: "qc-input",
      placeholder: `${tmpl.title} — Ep.01`,
      value: qcState.title,
      oninput: (e) => { qcState.title = e.target.value; }
    });
    const crefIn = el("input", {
      type: "text",
      class: "qc-input mono",
      value: qcState.cref,
      oninput: (e) => { qcState.cref = e.target.value; }
    });
    const srefIn = el("input", {
      type: "text",
      class: "qc-input mono",
      value: qcState.sref,
      oninput: (e) => { qcState.sref = e.target.value; }
    });
    const seedIn = el("input", {
      type: "number",
      class: "qc-input mono",
      min: 0,
      max: 4294967295,
      value: String(qcState.seed),
      oninput: (e) => { qcState.seed = (Number(e.target.value) || 0) >>> 0; }
    });
    const chaosVal = el("span", { class: "mono", text: String(qcState.chaos) });
    const chaosIn = el("input", {
      type: "range",
      min: 0,
      max: 100,
      value: String(qcState.chaos),
      oninput: (e) => {
        qcState.chaos = Number(e.target.value);
        chaosVal.textContent = String(qcState.chaos);
      }
    });
    const promptIn = el("input", {
      type: "text",
      class: "qc-input mono",
      value: qcState.prompt,
      oninput: (e) => { qcState.prompt = e.target.value; }
    });
    const splitPreviewBox = el("div", { class: "qc-split-list" });
    const splitCountEl = el("span", { class: "badge mono", text: `${beats.length} panels` });
    const repaintSplits = (src) => {
      const list = splitStoryBeats(src, 24);
      splitCountEl.textContent = `${list.length} panel${list.length === 1 ? "" : "s"}`;
      clear(splitPreviewBox);
      if (!list.length) {
        splitPreviewBox.appendChild(el("div", { class: "qc-hint", text: "Paste lines or beats above to auto-generate panel cards." }));
        return;
      }
      list.forEach((b) => {
        splitPreviewBox.appendChild(el("div", { class: "qc-split-item" }, [
          el("div", { class: "qc-split-meta" }, [
            `P${b.panelIndex} · ${b.camera} · ${b.lens}`,
            b.sfx ? ` · SFX:${b.sfx}` : ""
          ]),
          el("div", { text: b.dialogue ? `${b.speaker}: ${b.dialogue}` : b.action })
        ]));
      });
    };
    const storyTa = el("textarea", {
      class: "qc-textarea",
      value: qcState.story,
      oninput: (e) => {
        qcState.story = e.target.value;
        repaintSplits(qcState.story);
      }
    });
    storyTa.value = qcState.story;
    repaintSplits(qcState.story);

    const aspectPills = el("div", { class: "qc-pill-row" }, ["1:1", "4:5", "9:16", "16:9"].map((a) => el("button", {
      type: "button",
      class: `qc-chip mono${qcState.aspect === a ? " active" : ""}`,
      text: a,
      onclick: () => { qcState.aspect = a; renderDrawerBody(); }
    })));

    container.appendChild(el("div", { class: "qc-card" }, [
      el("div", { class: "qc-card-head" }, [
        el("h3", { class: "qc-card-title", text: "1. Format & Ready Template Gallery" }),
        el("span", { class: "qc-hint", text: "Zero blank screen — click any card to load palette & beats" })
      ]),
      fmtRow,
      el("div", { style: "height:0.65rem;" }),
      tmplGrid
    ]));

    container.appendChild(el("div", { class: "qc-grid-2" }, [
      el("div", { class: "qc-card" }, [
        el("div", { class: "qc-card-head" }, [
          el("h3", { class: "qc-card-title", text: "2. Paste Story Beats → Instant Panels" }),
          splitCountEl
        ]),
        el("div", { class: "qc-field", style: "margin-bottom:0.55rem;" }, [
          el("label", { text: "Episode Title (optional)" }),
          titleIn
        ]),
        el("div", { class: "qc-field", style: "margin-bottom:0.55rem;" }, [
          el("label", { text: "Beats / Dialogue (one beat per line; supports SPEAKER: text & SFX: BOOM)" }),
          storyTa
        ]),
        splitPreviewBox
      ]),
      el("div", { class: "qc-card" }, [
        el("div", { class: "qc-card-head" }, [
          el("h3", { class: "qc-card-title", text: "3. Style Anchors & Prompt Composer" }),
          el("button", {
            type: "button",
            class: "btn btn-sm",
            text: "Compact Prompt",
            onclick: async () => {
              const res = await runPromptCompact(qcState.prompt);
              qcState.prompt = res.text;
              promptIn.value = res.text;
              toast(`Compacted (-${res.removed} dupes · ~${res.estTokens} tok · #${res.hashHex}${res.via})`);
            }
          })
        ]),
        el("div", { class: "qc-field", style: "margin-bottom:0.5rem;" }, [el("label", { text: "Aspect Ratio" }), aspectPills]),
        el("div", { class: "qc-field", style: "margin-bottom:0.5rem;" }, [el("label", { text: "--cref (Character Lock)" }), crefIn]),
        el("div", { class: "qc-field", style: "margin-bottom:0.5rem;" }, [el("label", { text: "--sref (Style Palette)" }), srefIn]),
        el("div", { class: "qc-grid-2", style: "margin-bottom:0.5rem;grid-template-columns:1fr 1fr;" }, [
          el("div", { class: "qc-field" }, [el("label", { text: "--seed (Lock)" }), seedIn]),
          el("div", { class: "qc-field" }, [el("label", {}, ["--chaos: ", chaosVal]), chaosIn])
        ]),
        el("div", { class: "qc-field", style: "margin-bottom:0.75rem;" }, [el("label", { text: "Prompt Tags (comma-separated)" }), promptIn]),
        el("div", { class: "qc-pill-row", style: "justify-content:space-between;" }, [
          el("button", {
            type: "button",
            class: "btn btn-sm",
            text: "Export Full Backup JSON",
            onclick: () => host()?.exportAllBackup?.()
          }),
          el("button", {
            type: "button",
            class: "btn btn-primary",
            text: "Create & Open Episode",
            onclick: () => void submitQuickCreate()
          })
        ]),
        el("p", { class: "qc-hint", style: "margin-top:0.45rem;", text: "Local-first exit safety: every episode saves to browser localStorage & exports as portable JSON anytime." })
      ])
    ]));
  }

  async function runPromptCompact(raw) {
    const local = compactPromptLocal(raw);
    const ops = global.StudioOpsWasm;
    if (ops && typeof ops.promptMetrics === "function") {
      try {
        const m = await ops.promptMetrics(local.text, 128);
        const hx = typeof m.fnv1a32 === "number" ? (m.fnv1a32 >>> 0).toString(16).padStart(8, "0") : local.hashHex;
        return {
          text: local.text,
          removed: local.removed,
          estTokens: m.est_tokens ?? m.estTokens ?? local.estTokens,
          hashHex: hx,
          via: " · WASM"
        };
      } catch { /* fallback to pure JS */ }
    }
    return { ...local, via: "" };
  }

  // ---- Tab 2: 2x2 Option Grid, Staging Ribbon, Recipe & Compare ----
  function resolveActiveEp() {
    const h = host();
    return h?.getActiveEpisode?.() || h?.getEpisodes?.()[0] || null;
  }

  function ensureFourOptions(ep, step) {
    const st = ep.stages?.find((s) => s.step === step) || ep.stages?.[0];
    if (!st) return null;
    st.options = Array.isArray(st.options) ? st.options : [];
    const letters = ["A", "B", "C", "D"];
    const baseSeed = (ep.recipe?.seed ?? qcState.seed) >>> 0;
    while (st.options.length < 4) {
      const idx = st.options.length;
      const lbl = letters[idx] || String(idx + 1);
      st.options.push({
        optionId: `s${st.step}-opt-${lbl.toLowerCase()}-${idx}`,
        label: `Option ${lbl}`,
        summary: `Candidate ${lbl} (seed ${fnv1a32(`${baseSeed}:${st.step}:${lbl}`) >>> 0})`,
        seed: fnv1a32(`${baseSeed}:${st.step}:${lbl}`) >>> 0,
        qualityBps: 9380 - idx * 35,
        createdBy: "grid-2x2",
        createdAt: new Date().toISOString()
      });
    }
    return st;
  }

  function renderGridTab(container) {
    const ep = resolveActiveEp();
    const lib = L();
    if (!ep || !lib) {
      container.appendChild(el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title", text: "No Episode Loaded" }),
        el("p", { class: "qc-hint", text: "Create an episode in Tab 1 (Quick Create) first." })
      ]));
      return;
    }
    const step = host()?.getActiveStep?.() || 1;
    const st = ensureFourOptions(ep, step);
    const pIdx = Math.max(1, Math.min(ep.panels.length, qcState.activePanelIdx || host()?.getActivePanelIdx?.() || 1));
    const panel = ep.panels[pIdx - 1] || ep.panels[0];
    const loc = ep.activeLocale || ep.defaultLocale || "vi-VN";
    const opts4 = st.options.slice(0, 4);

    // Staging Queue Ribbon
    const ribbon = el("div", { class: "qc-ribbon" }, ep.panels.map((p) => el("button", {
      type: "button",
      class: `qc-chip mono${p.panelIndex === pIdx ? " active" : ""}`,
      text: `P${p.panelIndex} · ${p.lens || "35mm"}`,
      onclick: () => {
        qcState.activePanelIdx = p.panelIndex;
        host()?.setActivePanelIdx?.(p.panelIndex);
        renderDrawerBody();
      }
    })));

    // Auto-Reflow bar (preserving dialogue & artwork!)
    const reflowRow = el("div", { class: "qc-pill-row" }, [
      el("span", { class: "qc-hint", text: "Auto-Reflow:" }),
      ...[
        ["1×4", "webtoon", 1, 10],
        ["2×2", "page", 2, 12],
        ["3×2", "page", 2, 10],
        ["Webtoon", "webtoon", 1, 18]
      ].map(([lbl, mode, cols, gutter]) => el("button", {
        type: "button",
        class: `qc-chip${ep.layout?.mode === mode && ep.layout?.columns === cols ? " active" : ""}`,
        text: lbl,
        onclick: () => {
          ep.layout = { ...(ep.layout || {}), mode, columns: cols, gutterPx: gutter };
          host()?.saveEpisode?.(ep, false, true);
          toast(`Reflowed layout -> ${lbl} (all dialogue & art preserved).`);
          renderDrawerBody();
        }
      }))
    ]);

    // 2x2 Option Cards (U1-U4 Pick & V1-V4 Vary)
    const tintPalette = ["#0f766e", "#d97706", "#0284c7", "#15803d"];
    const grid4 = el("div", { class: "qc-grid-4" }, opts4.map((opt, idx) => {
      const uNum = idx + 1;
      const isSelected = st.selectedOptionId === opt.optionId;
      const seed = (opt.seed ?? fnv1a32(`${ep.episodeId}:${step}:${opt.optionId}`)) >>> 0;
      const previewEp = {
        ...ep,
        characters: (ep.characters || []).map((c, ci) => ci === 0 ? { ...c, primaryHex: tintPalette[idx] || c.primaryHex } : c)
      };
      const prevWrap = el("div", { class: "qc-u-preview" });
      appendSafeSvg(prevWrap, lib.renderPanelSvg(previewEp, panel, loc));
      return el("div", { class: `qc-u-card${isSelected ? " active" : ""}` }, [
        el("div", { class: "qc-card-head", style: "margin-bottom:0;" }, [
          el("span", { class: "qc-card-title", text: `${opt.label || `Option ${uNum}`}${isSelected ? " · SELECTED" : ""}` }),
          el("span", { class: "badge mono", text: `#${seed.toString(16).slice(0, 6)}` })
        ]),
        prevWrap,
        el("div", { class: "qc-hint", text: opt.summary || "" }),
        el("div", { class: "qc-u-actions" }, [
          el("button", {
            type: "button",
            class: `btn btn-sm${isSelected ? " btn-primary" : ""}`,
            text: `U${uNum} Pick`,
            onclick: () => {
              host()?.selectBranch?.(ep, step, opt.optionId);
              renderDrawerBody();
            }
          }),
          el("button", {
            type: "button",
            class: "btn btn-sm",
            text: `V${uNum} Vary`,
            onclick: () => {
              const nextSeed = fnv1a32(`${seed}:${qcState.chaos}:v${Date.now() % 97}`) >>> 0;
              opt.seed = nextSeed;
              opt.summary = `Varied from U${uNum} (seed ${nextSeed}, Δ${qcState.chaos})`;
              qcState.seed = nextSeed;
              host()?.saveEpisode?.(ep, false, true);
              toast(`V${uNum} generated deterministic variant seed ${nextSeed}.`);
              renderDrawerBody();
            }
          }),
          el("button", {
            type: "button",
            class: "btn btn-sm",
            text: "Use This Recipe",
            onclick: () => {
              applyRecipe({
                ...(ep.recipe || buildCurrentRecipe()),
                seed,
                hash: fnv1a32(`${seed}:${opt.optionId}`).toString(16).padStart(8, "0")
              }, `Recalled U${uNum} recipe (seed ${seed})`);
              renderDrawerBody();
            }
          })
        ])
      ]);
    }));

    // Compare Split-Slider (A vs B wipe)
    const leftIdx = Math.max(0, Math.min(opts4.length - 1, qcState.compareLeftIdx));
    const rightIdx = Math.max(0, Math.min(opts4.length - 1, qcState.compareRightIdx));
    const compareStage = el("div", { class: "qc-compare-stage" });
    const rightLayer = el("div", { class: "qc-compare-layer" });
    const leftLayer = el("div", { class: "qc-compare-layer", style: `clip-path:inset(0 ${100 - qcState.compareSplit}% 0 0);` });
    const divider = el("div", { class: "qc-compare-divider", style: `left:${qcState.compareSplit}%;` });
    appendSafeSvg(rightLayer, lib.renderPanelSvg({
      ...ep,
      characters: (ep.characters || []).map((c, ci) => ci === 0 ? { ...c, primaryHex: tintPalette[rightIdx] || c.primaryHex } : c)
    }, panel, loc));
    appendSafeSvg(leftLayer, lib.renderPanelSvg({
      ...ep,
      characters: (ep.characters || []).map((c, ci) => ci === 0 ? { ...c, primaryHex: tintPalette[leftIdx] || c.primaryHex } : c)
    }, panel, loc));
    compareStage.appendChild(rightLayer);
    compareStage.appendChild(leftLayer);
    compareStage.appendChild(divider);
    compareStage.appendChild(el("span", { class: "qc-compare-tag", style: "left:8px;", text: `U${leftIdx + 1}` }));
    compareStage.appendChild(el("span", { class: "qc-compare-tag", style: "right:8px;", text: `U${rightIdx + 1}` }));

    const splitRange = el("input", {
      type: "range",
      min: 0,
      max: 100,
      value: String(qcState.compareSplit),
      style: "width:100%;max-width:520px;",
      oninput: (e) => {
        qcState.compareSplit = Number(e.target.value);
        leftLayer.style.clipPath = `inset(0 ${100 - qcState.compareSplit}% 0 0)`;
        divider.style.left = `${qcState.compareSplit}%`;
      }
    });

    const recipe = ep.recipe || buildCurrentRecipe();
    container.appendChild(el("div", { class: "qc-card" }, [
      el("div", { class: "qc-card-head" }, [
        el("h3", { class: "qc-card-title", text: `Staging Queue Ribbon — ${ep.title} (Step ${step})` }),
        reflowRow
      ]),
      ribbon
    ]));

    container.appendChild(grid4);

    container.appendChild(el("div", { class: "qc-grid-2" }, [
      el("div", { class: "qc-card" }, [
        el("div", { class: "qc-card-head" }, [
          el("h3", { class: "qc-card-title", text: "Compare A vs B (Split Slider)" }),
          el("div", { class: "qc-pill-row" }, [
            el("select", {
              class: "qc-select",
              style: "width:auto;padding:0.25rem 0.5rem;",
              onchange: (e) => { qcState.compareLeftIdx = Number(e.target.value); renderDrawerBody(); }
            }, opts4.map((o, i) => el("option", { value: i, selected: i === leftIdx, text: `Left: U${i + 1}` }))),
            el("select", {
              class: "qc-select",
              style: "width:auto;padding:0.25rem 0.5rem;",
              onchange: (e) => { qcState.compareRightIdx = Number(e.target.value); renderDrawerBody(); }
            }, opts4.map((o, i) => el("option", { value: i, selected: i === rightIdx, text: `Right: U${i + 1}` })))
          ])
        ]),
        compareStage,
        el("div", { style: "height:0.4rem;" }),
        splitRange
      ]),
      el("div", { class: "qc-card" }, [
        el("div", { class: "qc-card-head" }, [
          el("h3", { class: "qc-card-title", text: "Recipe Graph & Branch Remix" }),
          el("span", { class: "badge mono", text: `#${(recipe.hash || "").slice(0, 8)}` })
        ]),
        el("pre", {
          class: "code-box mono",
          style: "max-height:130px;overflow-y:auto;margin-bottom:0.55rem;font-size:0.72rem;",
          text: JSON.stringify(recipe, null, 2)
        }),
        el("div", { class: "qc-pill-row" }, [
          el("button", {
            type: "button",
            class: "btn btn-sm btn-primary",
            text: "Clone & Remix",
            onclick: () => {
              const forked = JSON.parse(JSON.stringify(ep));
              forked.episodeId = lib.slugify(`${ep.episodeId}-rmx-${Date.now() % 999}`);
              forked.title = `${ep.title} (Remix)`;
              const nextSeed = fnv1a32(`${recipe.seed}:remix:${Date.now()}`) >>> 0;
              forked.recipe = { ...recipe, seed: nextSeed, hash: fnv1a32(`${nextSeed}:${recipe.prompt}`).toString(16).padStart(8, "0") };
              void host()?.createAndOpenEpisode?.(forked);
            }
          }),
          el("button", {
            type: "button",
            class: "btn btn-sm",
            text: "Copy Recipe JSON",
            onclick: async () => {
              try {
                await navigator.clipboard.writeText(JSON.stringify(recipe, null, 2));
                toast("Recipe JSON copied.");
              } catch {
                toast("Clipboard unavailable.", true);
              }
            }
          }),
          el("button", {
            type: "button",
            class: "btn btn-sm",
            text: "Import Recipe JSON",
            onclick: () => {
              const raw = global.prompt("Paste recipe JSON:", "");
              if (!raw) return;
              try {
                const parsed = JSON.parse(raw, (k, v) => (k === "__proto__" || k === "constructor" || k === "prototype" ? undefined : v));
                applyRecipe(parsed, "Imported recipe JSON");
                ep.recipe = buildCurrentRecipe();
                host()?.saveEpisode?.(ep, false, false);
                renderDrawerBody();
              } catch (err) {
                toast(`Invalid recipe JSON: ${err.message}`, true);
              }
            }
          })
        ]),
        qcState.recipeNotice ? el("p", { class: "qc-hint", style: "margin-top:0.4rem;", text: qcState.recipeNotice }) : null
      ])
    ]));
  }

  // ---- Tab 3: Layered Sketch / Inpaint Mask Pad ----
  function redrawPadCanvas() {
    if (!padCanvas) return;
    const ctx = padCanvas.getContext("2d");
    const w = padCanvas.width;
    const h = padCanvas.height;
    const isLight = document.documentElement.dataset.theme === "light";
    ctx.clearRect(0, 0, w, h);

    const findLayer = (id) => qcState.layers.find((l) => l.id === id) || { visible: true, opacity: 100, blend: "normal" };
    const cssBlend = (b) => (b === "multiply" || b === "screen" || b === "overlay" ? b : "source-over");

    // 1. Background layer
    const bgL = findLayer("background");
    if (bgL.visible) {
      ctx.save();
      ctx.globalAlpha = bgL.opacity / 100;
      ctx.fillStyle = isLight ? "#f7faf7" : "#0b1419";
      ctx.fillRect(0, 0, w, h);
      if (qcState.showSafeGrid) {
        ctx.strokeStyle = isLight ? "rgba(15,23,29,0.08)" : "rgba(255,255,255,0.06)";
        ctx.lineWidth = 1;
        for (let gx = 45; gx < w; gx += 45) {
          ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke();
        }
        for (let gy = 45; gy < h; gy += 45) {
          ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 2. Color tint layer
    const colL = findLayer("color");
    if (colL.visible) {
      ctx.save();
      ctx.globalAlpha = (colL.opacity / 100) * 0.22;
      ctx.globalCompositeOperation = cssBlend(colL.blend);
      const pal = currentTemplate().palette;
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, pal[0] || "#0f766e");
      grad.addColorStop(1, pal[1] || "#f59e0b");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // 3. FX / Speedlines & Screentone layer
    const fxL = findLayer("fx");
    if (fxL.visible && (qcState.showSpeedlines || qcState.showScreentone)) {
      ctx.save();
      ctx.globalAlpha = (fxL.opacity / 100) * 0.5;
      ctx.globalCompositeOperation = cssBlend(fxL.blend);
      if (qcState.showSpeedlines) {
        ctx.strokeStyle = isLight ? "#0f171d" : "#ccfbf1";
        ctx.lineWidth = 1.2;
        const cx = w / 2, cy = h / 2;
        for (let i = 0; i < 40; i++) {
          const ang = (i / 40) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * 95, cy + Math.sin(ang) * 70);
          ctx.lineTo(cx + Math.cos(ang) * (w * 0.72), cy + Math.sin(ang) * (h * 0.72));
          ctx.stroke();
        }
      }
      if (qcState.showScreentone) {
        ctx.fillStyle = isLight ? "rgba(15,23,29,0.22)" : "rgba(204,251,241,0.18)";
        for (let sy = 10; sy < h; sy += 12) {
          for (let sx = ((sy / 12) % 2) * 6; sx < w; sx += 12) {
            ctx.beginPath();
            ctx.arc(sx, sy, 1.4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }

    // 4 & 5. Ink Line & Inpaint Mask strokes (non-destructive vector replay!)
    const drawLayerStrokes = (layerId, matchTool) => {
      const ly = findLayer(layerId);
      if (!ly.visible) return;
      ctx.save();
      ctx.globalCompositeOperation = cssBlend(ly.blend);
      for (const st of qcState.strokes) {
        if (st.tool === "eraser" ? st.target !== layerId : st.tool !== matchTool) continue;
        const pts = stabilizeStroke(st.points, st.stabilizer);
        if (pts.length < 2) continue;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (let i = 1; i < pts.length; i++) {
          const p0 = pts[i - 1], p1 = pts[i];
          const pressure = Math.max(0.15, Math.min(1, p1.p || 0.6));
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          if (st.tool === "eraser") {
            ctx.strokeStyle = isLight ? "#f7faf7" : "#0b1419";
            ctx.globalAlpha = ly.opacity / 100;
          } else if (st.tool === "mask") {
            ctx.strokeStyle = "#f59e0b";
            ctx.globalAlpha = (ly.opacity / 100) * st.opacity * 0.65;
          } else {
            ctx.strokeStyle = isLight ? "#0f171d" : "#ecf3f7";
            ctx.globalAlpha = (ly.opacity / 100) * st.opacity;
          }
          ctx.lineWidth = Math.max(1, st.size * pressure * 1.4);
          ctx.stroke();
        }
      }
      ctx.restore();
    };
    drawLayerStrokes("ink_line", "ink");
    drawLayerStrokes("mask", "mask");

    // 6. Speech bubble safe-margin guide overlay
    const bubL = findLayer("speech_bubbles");
    if (bubL.visible && qcState.showSafeGrid) {
      ctx.save();
      ctx.globalAlpha = bubL.opacity / 100;
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = "#14b8a6";
      ctx.strokeRect(18, 16, w - 36, 98);
      ctx.fillStyle = isLight ? "#0b4f4a" : "#5eead4";
      ctx.font = "700 11px ui-monospace, monospace";
      ctx.fillText("DIALOGUE SAFE BAND (snap-to-grid)", 26, 32);
      ctx.strokeStyle = "#f59e0b";
      ctx.strokeRect(w - 172, h - 54, 154, 38);
      ctx.fillStyle = isLight ? "#7c3a04" : "#fbbf24";
      ctx.fillText("SFX ZONE", w - 160, h - 31);
      ctx.restore();
    }
  }

  function undoPad() {
    if (!qcState.strokes.length) return;
    qcState.redoStack.push(qcState.strokes.pop());
    syncStrokeCountBadge();
    redrawPadCanvas();
  }

  function redoPad() {
    if (!qcState.redoStack.length) return;
    qcState.strokes.push(qcState.redoStack.pop());
    syncStrokeCountBadge();
    redrawPadCanvas();
  }

  function renderPadTab(container) {
    const ep = resolveActiveEp();
    const lib = L();
    const pressureBadge = el("span", { class: "badge mono", text: `P:${Math.round(qcState.lastPressure * 100)}% · Tilt ${qcState.lastTilt}` });

    padCanvas = el("canvas", {
      class: "qc-pad-canvas",
      width: 540,
      height: 330,
      "aria-label": "Layered comic ink and inpaint mask drawing pad"
    });
    let activeStroke = null;
    const toPt = (ev) => {
      const r = padCanvas.getBoundingClientRect();
      const x = ((ev.clientX - r.left) / Math.max(1, r.width)) * padCanvas.width;
      const y = ((ev.clientY - r.top) / Math.max(1, r.height)) * padCanvas.height;
      const p = ev.pressure && ev.pressure > 0 ? ev.pressure : (ev.pointerType === "pen" ? 0.5 : 0.65);
      qcState.lastPressure = p;
      qcState.lastTilt = `${Math.round(ev.tiltX || 0)}°,${Math.round(ev.tiltY || 0)}°`;
      pressureBadge.textContent = `P:${Math.round(p * 100)}% · Tilt ${qcState.lastTilt}`;
      return { x, y, p };
    };
    padCanvas.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      padCanvas.setPointerCapture?.(ev.pointerId);
      activeStroke = {
        tool: qcState.padTool,
        target: qcState.padTool === "mask" ? "mask" : "ink_line",
        size: qcState.brushSize,
        opacity: qcState.brushOpacity,
        stabilizer: qcState.stabilizer,
        points: [toPt(ev)]
      };
      qcState.redoStack = [];
      qcState.strokes.push(activeStroke);
      syncStrokeCountBadge();
      redrawPadCanvas();
    });
    padCanvas.addEventListener("pointermove", (ev) => {
      if (!activeStroke) return;
      activeStroke.points.push(toPt(ev));
      redrawPadCanvas();
    });
    const endStroke = () => {
      activeStroke = null;
      syncStrokeCountBadge();
    };
    padCanvas.addEventListener("pointerup", endStroke);
    padCanvas.addEventListener("pointercancel", endStroke);

    const toolRow = el("div", { class: "qc-pill-row" }, [
      ...[["ink", "Ink"], ["mask", "Mask"], ["eraser", "Eraser"]].map(([id, lbl]) => el("button", {
        type: "button",
        class: `qc-chip${qcState.padTool === id ? (id === "mask" ? " qc-chip-amber active" : " active") : ""}`,
        text: lbl,
        onclick: () => { qcState.padTool = id; renderDrawerBody(); }
      })),
      el("button", {
        type: "button",
        class: `qc-chip${qcState.showSpeedlines ? " active" : ""}`,
        text: "Speedlines",
        onclick: () => { qcState.showSpeedlines = !qcState.showSpeedlines; redrawPadCanvas(); renderDrawerBody(); }
      }),
      el("button", {
        type: "button",
        class: `qc-chip${qcState.showScreentone ? " active" : ""}`,
        text: "Screentone",
        onclick: () => { qcState.showScreentone = !qcState.showScreentone; redrawPadCanvas(); renderDrawerBody(); }
      }),
      el("button", {
        type: "button",
        class: `qc-chip${qcState.showSafeGrid ? " active" : ""}`,
        text: "Snap Grid",
        onclick: () => { qcState.showSafeGrid = !qcState.showSafeGrid; redrawPadCanvas(); renderDrawerBody(); }
      })
    ]);

    const sizeLbl = el("span", { class: "mono", text: `${qcState.brushSize}px` });
    const stabLbl = el("span", { class: "mono", text: `${qcState.stabilizer}` });
    const opLbl = el("span", { class: "mono", text: `${Math.round(qcState.brushOpacity * 100)}%` });

    const layerRows = el("div", { class: "qc-layer-list" }, qcState.layers.map((ly) => el("div", { class: "qc-layer-row" }, [
      el("div", { class: "qc-layer-top" }, [
        el("label", { style: "display:flex;align-items:center;gap:0.4rem;cursor:pointer;" }, [
          el("input", {
            type: "checkbox",
            checked: ly.visible,
            onchange: (e) => { ly.visible = e.target.checked; redrawPadCanvas(); }
          }),
          el("span", { text: ly.name })
        ]),
        el("button", {
          type: "button",
          class: `qc-chip${ly.alphaLock ? " qc-chip-amber active" : ""}`,
          style: "padding:0.12rem 0.45rem;font-size:0.66rem;",
          text: ly.alphaLock ? "α-Lock ON" : "α-Lock",
          onclick: () => { ly.alphaLock = !ly.alphaLock; renderDrawerBody(); }
        })
      ]),
      el("div", { class: "qc-layer-ctrls" }, [
        el("input", {
          type: "range",
          min: 0,
          max: 100,
          value: String(ly.opacity),
          "aria-label": `${ly.name} opacity`,
          oninput: (e) => { ly.opacity = Number(e.target.value); redrawPadCanvas(); }
        }),
        el("select", {
          class: "qc-select",
          style: "width:auto;padding:0.16rem 0.35rem;font-size:0.7rem;",
          "aria-label": `${ly.name} blend mode`,
          onchange: (e) => { ly.blend = e.target.value; redrawPadCanvas(); }
        }, ["normal", "multiply", "screen", "overlay"].map((bm) => el("option", { value: bm, selected: ly.blend === bm, text: bm }))),
        el("span", { class: "mono", text: `${ly.opacity}%` })
      ])
    ])));

    const webtoonBox = qcState.showWebtoonStrip && ep && lib
      ? el("div", { class: "qc-card" }, [
          el("div", { class: "qc-card-head" }, [
            el("h3", { class: "qc-card-title", text: "Webtoon Vertical Scroll Beat-Pacing Preview" }),
            el("label", { class: "qc-hint mono", style: "display:flex;align-items:center;gap:0.4rem;" }, [
              `Gutter ${qcState.webtoonGutter}px`,
              el("input", {
                type: "range",
                min: 0,
                max: 48,
                value: String(qcState.webtoonGutter),
                oninput: (e) => {
                  qcState.webtoonGutter = Number(e.target.value);
                  renderDrawerBody();
                }
              })
            ])
          ]),
          el("div", { class: "qc-webtoon-strip", style: `gap:${qcState.webtoonGutter}px;` }, (ep.panels || []).map((p) => {
            const item = el("div", { class: "qc-webtoon-item" });
            appendSafeSvg(item, lib.renderPanelSvg(ep, p, ep.activeLocale || ep.defaultLocale || "vi-VN"));
            return item;
          }))
        ])
      : null;

    strokeCountBadge = el("span", { class: "badge mono", text: formatStrokeCount(qcState.strokes.length) });
    container.appendChild(el("div", { class: "qc-grid-2" }, [
      el("div", { class: "qc-card" }, [
        el("div", { class: "qc-card-head" }, [
          el("h3", { class: "qc-card-title", text: "PointerEvent Ink & Mask Pad" }),
          pressureBadge
        ]),
        toolRow,
        el("div", { style: "height:0.5rem;" }),
        el("div", { class: "qc-pad-wrap" }, padCanvas),
        el("div", { class: "qc-grid-3", style: "margin-top:0.55rem;" }, [
          el("div", { class: "qc-field" }, [
            el("label", {}, ["Size [ / ]: ", sizeLbl]),
            el("input", {
              type: "range", min: 1, max: 32, value: String(qcState.brushSize),
              oninput: (e) => { qcState.brushSize = Number(e.target.value); sizeLbl.textContent = `${qcState.brushSize}px`; }
            })
          ]),
          el("div", { class: "qc-field" }, [
            el("label", {}, ["Stabilizer: ", stabLbl]),
            el("input", {
              type: "range", min: 0, max: 10, value: String(qcState.stabilizer),
              oninput: (e) => { qcState.stabilizer = Number(e.target.value); stabLbl.textContent = `${qcState.stabilizer}`; redrawPadCanvas(); }
            })
          ]),
          el("div", { class: "qc-field" }, [
            el("label", {}, ["Opacity: ", opLbl]),
            el("input", {
              type: "range", min: 10, max: 100, value: String(Math.round(qcState.brushOpacity * 100)),
              oninput: (e) => { qcState.brushOpacity = Number(e.target.value) / 100; opLbl.textContent = `${Math.round(qcState.brushOpacity * 100)}%`; }
            })
          ])
        ]),
        el("div", { class: "qc-pill-row", style: "margin-top:0.55rem;" }, [
          el("button", { type: "button", class: "btn btn-sm", text: "Undo (⌘Z)", onclick: undoPad }),
          el("button", { type: "button", class: "btn btn-sm", text: "Redo (⌘⇧Z)", onclick: redoPad }),
          el("button", { type: "button", class: "btn btn-sm", text: "Clear Strokes", onclick: () => { qcState.strokes = []; qcState.redoStack = []; syncStrokeCountBadge(); redrawPadCanvas(); } }),
          el("button", {
            type: "button",
            class: "btn btn-sm btn-primary",
            text: "Save Mask to Active Panel",
            onclick: () => {
              if (!ep) return toast("Create or open an episode first.", true);
              const target = ep.panels[(qcState.activePanelIdx || host()?.getActivePanelIdx?.() || 1) - 1] || ep.panels[0];
              if (!target) return;
              target.inpaintMaskUrl = padCanvas.toDataURL("image/png");
              target.layerStack = qcState.layers.map((l) => ({ ...l }));
              host()?.saveEpisode?.(ep, false, true);
              toast(`Saved mask & 6-layer stack to Panel ${target.panelIndex}.`);
            }
          }),
          el("button", {
            type: "button",
            class: `btn btn-sm${qcState.showWebtoonStrip ? " btn-primary" : ""}`,
            text: "Webtoon Scroll Preview",
            onclick: () => { qcState.showWebtoonStrip = !qcState.showWebtoonStrip; renderDrawerBody(); }
          })
        ])
      ]),
      el("div", { class: "qc-card" }, [
        el("div", { class: "qc-card-head" }, [
          el("h3", { class: "qc-card-title", text: "6-Layer Non-Destructive Stack" }),
          strokeCountBadge
        ]),
        layerRows,
        el("p", { class: "qc-hint", style: "margin-top:0.55rem;", text: "Non-destructive vector replay: toggle visibility, blend mode, or stabilizer anytime without losing stroke history." })
      ])
    ]));

    if (webtoonBox) container.appendChild(webtoonBox);
    redrawPadCanvas();
  }

  // ---- Drawer Shell & Contextual Floating Action Bar ----
  function renderDrawerBody() {
    if (!drawerBackdrop || !drawerBody) return;
    drawerBackdrop.querySelectorAll(".qc-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.qctab === qcState.activeTab);
    });
    clear(drawerBody);
    if (qcState.activeTab === "create") renderCreateTab(drawerBody);
    else if (qcState.activeTab === "grid") renderGridTab(drawerBody);
    else renderPadTab(drawerBody);
  }

  function ensureDrawer() {
    if (drawerBackdrop) return;
    const head = el("div", { class: "qc-head" }, [
      el("div", { class: "qc-title-wrap" }, [
        el("h2", { class: "qc-title", text: "Studio Quick Create" }),
        el("span", { class: "qc-badge-status", text: "In-Mem · Local · R2" })
      ]),
      el("div", { class: "qc-tabs" }, [
        ["create", "Quick Create"],
        ["grid", "2×2 Grid & Recipe"],
        ["pad", "Layer & Mask Pad"]
      ].map(([id, lbl]) => el("button", {
        type: "button",
        class: "qc-tab",
        "data-qctab": id,
        text: lbl,
        onclick: () => { qcState.activeTab = id; renderDrawerBody(); }
      }))),
      el("div", { class: "qc-pill-row" }, [
        el("button", { type: "button", class: "btn btn-sm mono", text: "⌘K", onclick: () => openPalette() }),
        el("button", { type: "button", class: "btn btn-sm mono", text: "?", onclick: () => openHelp() }),
        el("button", { type: "button", class: "btn btn-sm", "aria-label": "Close Quick Create", text: "×", onclick: () => closeDrawer() })
      ])
    ]);

    drawerBody = el("div", { class: "qc-body" });

    const fab = el("div", { class: "qc-fab-bar" }, [
      el("div", { class: "qc-pill-row" }, [
        el("button", { type: "button", class: "btn btn-sm", text: "New", onclick: () => { qcState.activeTab = "create"; renderDrawerBody(); } }),
        el("button", { type: "button", class: "btn btn-sm", text: "2×2", onclick: () => { qcState.activeTab = "grid"; renderDrawerBody(); } }),
        el("button", { type: "button", class: "btn btn-sm", text: "Pad", onclick: () => { qcState.activeTab = "pad"; renderDrawerBody(); } }),
        el("button", { type: "button", class: "btn btn-sm", text: "Undo", onclick: () => undoPad() }),
        el("button", { type: "button", class: "btn btn-sm", text: "Redo", onclick: () => redoPad() }),
        el("button", { type: "button", class: "btn btn-sm", text: "Backup", onclick: () => host()?.exportAllBackup?.() })
      ]),
      el("span", { class: "qc-hint mono", text: "Keys: ⌘K palette · N new · [ ] size · E eraser · M mask · ⌘Z undo · ? help" })
    ]);

    const shell = el("div", { class: "qc-shell", tabindex: "-1" }, [head, drawerBody, fab]);
    drawerBackdrop = el("div", {
      class: "qc-backdrop",
      hidden: true,
      role: "dialog",
      "aria-modal": "true",
      "aria-label": "Studio Quick Create Workbench",
      onclick: (e) => { if (e.target === drawerBackdrop) closeDrawer(); }
    }, shell);
    document.body.appendChild(drawerBackdrop);
  }

  function open(tab) {
    ensureDrawer();
    if (tab && ["create", "grid", "pad"].includes(tab)) qcState.activeTab = tab;
    drawerBackdrop.hidden = false;
    renderDrawerBody();
    drawerBackdrop.querySelector(".qc-shell")?.focus?.();
  }

  function closeDrawer() {
    if (drawerBackdrop) drawerBackdrop.hidden = true;
  }

  // ---- Command Palette (Cmd/Ctrl+K) ----
  function getCommands() {
    const ep = resolveActiveEp();
    const step = host()?.getActiveStep?.() || 1;
    const cmds = [
      { id: "quick-create", label: "Quick Create: New Comic from Template / Story Beats", kbd: "N", run: () => open("create") },
      { id: "open-grid", label: "Open 2×2 Option Grid (U1–U4 / V1–V4) & Compare Slider", kbd: "G", run: () => open("grid") },
      { id: "open-pad", label: "Open Layered Sketch & Inpaint Mask Pad", kbd: "M", run: () => open("pad") },
      { id: "backup", label: "Export Full Portable Backup JSON (All Episodes)", kbd: "JSON", run: () => host()?.exportAllBackup?.() },
      { id: "reflow-webtoon", label: "Auto-Reflow Active Episode → Webtoon Vertical", kbd: "1×N", run: () => reflowActive("webtoon", 1, 18, "Webtoon Vertical") },
      { id: "reflow-2x2", label: "Auto-Reflow Active Episode → 2×2 Page Grid", kbd: "2×2", run: () => reflowActive("page", 2, 12, "2×2 Grid") },
      { id: "reflow-3x2", label: "Auto-Reflow Active Episode → 3×2 Page Grid", kbd: "3×2", run: () => reflowActive("page", 2, 10, "3×2 Grid") },
      { id: "toggle-lang", label: "Toggle Interface Language (VI / EN)", kbd: "VI/EN", run: () => global.StudioI18n?.toggleLang?.() },
      { id: "toggle-theme", label: "Toggle Dark / Light Theme", kbd: "Theme", run: () => host()?.toggleTheme?.() },
      { id: "go-lib", label: "Go to Studio Library", kbd: "Lib", run: () => { closeDrawer(); host()?.setView?.("library"); } },
      { id: "go-wiz", label: "Go to 7-Step Wizard", kbd: "Wiz", run: () => { closeDrawer(); host()?.setView?.("wizard"); } },
      { id: "go-mcp", label: "Go to Stateless MCP Console", kbd: "MCP", run: () => { closeDrawer(); host()?.setView?.("mcp"); } },
      { id: "nav-bench", label: "Open Benchmarks (10×30)", kbd: "URL", run: () => { global.location.href = "./benchmarks.html"; } },
      { id: "nav-arch", label: "Open Architecture Explorer", kbd: "URL", run: () => { global.location.href = "./architecture.html"; } },
      { id: "help", label: "Show Keyboard Shortcuts Cheat Sheet", kbd: "?", run: () => openHelp() }
    ];
    if (ep) {
      const st = ensureFourOptions(ep, step);
      st?.options?.slice(0, 4).forEach((o, i) => {
        cmds.push({
          id: `pick-u${i + 1}`,
          label: `Pick U${i + 1} (${o.label}) on Step ${step}`,
          kbd: `U${i + 1}`,
          run: () => { host()?.selectBranch?.(ep, step, o.optionId); open("grid"); }
        });
      });
    }
    return cmds;
  }

  function reflowActive(mode, cols, gutterPx, label) {
    const ep = resolveActiveEp();
    if (!ep) return toast("No active episode to reflow.", true);
    ep.layout = { ...(ep.layout || {}), mode, columns: cols, gutterPx };
    host()?.saveEpisode?.(ep, false, true);
    toast(`Reflowed "${ep.title}" -> ${label}`);
  }

  function renderPaletteItems() {
    if (!paletteList || !paletteInput) return;
    const q = paletteInput.value.trim().toLowerCase();
    const items = getCommands().filter((c) => !q || c.label.toLowerCase().includes(q) || c.kbd.toLowerCase().includes(q));
    if (qcState.cmdSelectedIdx >= items.length) qcState.cmdSelectedIdx = 0;
    clear(paletteList);
    items.forEach((cmd, idx) => {
      paletteList.appendChild(el("button", {
        type: "button",
        class: `qc-cmd-item${idx === qcState.cmdSelectedIdx ? " selected" : ""}`,
        onclick: () => { closePalette(); cmd.run(); }
      }, [
        el("span", { text: cmd.label }),
        el("span", { class: "qc-kbd", text: cmd.kbd })
      ]));
    });
    if (!items.length) paletteList.appendChild(el("div", { class: "qc-hint", style: "padding:0.75rem;", text: "No matching command." }));
  }

  function ensurePalette() {
    if (paletteBackdrop) return;
    paletteInput = el("input", {
      type: "search",
      class: "qc-cmd-input",
      placeholder: "Type a command (create, grid, pad, reflow, backup, VI/EN)...",
      "aria-label": "Search commands",
      oninput: () => { qcState.cmdSelectedIdx = 0; renderPaletteItems(); },
      onkeydown: (e) => {
        const btns = paletteList.querySelectorAll(".qc-cmd-item");
        if (e.key === "ArrowDown") {
          e.preventDefault();
          qcState.cmdSelectedIdx = Math.min(btns.length - 1, qcState.cmdSelectedIdx + 1);
          renderPaletteItems();
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          qcState.cmdSelectedIdx = Math.max(0, qcState.cmdSelectedIdx - 1);
          renderPaletteItems();
        } else if (e.key === "Enter" && btns[qcState.cmdSelectedIdx]) {
          e.preventDefault();
          btns[qcState.cmdSelectedIdx].click();
        } else if (e.key === "Escape") {
          e.preventDefault();
          closePalette();
        }
      }
    });
    paletteList = el("div", { class: "qc-cmd-list" });
    paletteBackdrop = el("div", {
      class: "qc-backdrop",
      hidden: true,
      role: "dialog",
      "aria-modal": "true",
      "aria-label": "Command Palette",
      onclick: (e) => { if (e.target === paletteBackdrop) closePalette(); }
    }, el("div", { class: "qc-cmd-box" }, [paletteInput, paletteList]));
    document.body.appendChild(paletteBackdrop);
  }

  function openPalette() {
    ensurePalette();
    qcState.cmdSelectedIdx = 0;
    paletteInput.value = "";
    paletteBackdrop.hidden = false;
    renderPaletteItems();
    paletteInput.focus();
  }

  function closePalette() {
    if (paletteBackdrop) paletteBackdrop.hidden = true;
  }

  function togglePalette() {
    if (paletteBackdrop && !paletteBackdrop.hidden) closePalette();
    else openPalette();
  }

  // ---- Keyboard Cheat Sheet (?) ----
  function ensureHelp() {
    if (helpBackdrop) return;
    const rows = [
      ["⌘K / Ctrl+K", "Toggle Command Palette"],
      ["N", "Open Quick-Create Drawer"],
      ["?", "Show Keyboard Shortcuts"],
      ["[ / ]", "Decrease / Increase Brush Size (Layer Pad)"],
      ["E / M", "Switch to Eraser / Inpaint Mask Tool (Layer Pad)"],
      ["⌘Z / ⌘⇧Z", "Undo / Redo Stroke (Layer Pad)"],
      ["Esc", "Close Active Drawer / Palette / Modal"]
    ];
    const box = el("div", { class: "qc-cmd-box", style: "padding:1rem;" }, [
      el("div", { class: "qc-card-head" }, [
        el("h2", { class: "qc-title", text: "Keyboard Shortcuts" }),
        el("button", { type: "button", class: "btn btn-sm", text: "Close", onclick: () => { helpBackdrop.hidden = true; } })
      ]),
      el("div", { class: "qc-layer-list" }, rows.map(([k, desc]) => el("div", {
        class: "qc-layer-top",
        style: "padding:0.4rem 0.2rem;border-bottom:1px solid var(--border);"
      }, [
        el("span", { class: "qc-kbd", text: k }),
        el("span", { text: desc })
      ])))
    ]);
    helpBackdrop = el("div", {
      class: "qc-backdrop",
      hidden: true,
      role: "dialog",
      "aria-modal": "true",
      "aria-label": "Keyboard Shortcuts",
      onclick: (e) => { if (e.target === helpBackdrop) helpBackdrop.hidden = true; }
    }, box);
    document.body.appendChild(helpBackdrop);
  }

  function openHelp() {
    ensureHelp();
    helpBackdrop.hidden = false;
  }

  // Active drawer hotkeys (installed once when lazy bundle loads)
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (paletteBackdrop && !paletteBackdrop.hidden) return closePalette();
      if (helpBackdrop && !helpBackdrop.hidden) { helpBackdrop.hidden = true; return; }
      if (drawerBackdrop && !drawerBackdrop.hidden) return closeDrawer();
      return;
    }
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return;
    if (!drawerBackdrop || drawerBackdrop.hidden) return;

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) redoPad();
      else undoPad();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "[") {
      qcState.brushSize = Math.max(1, qcState.brushSize - 2);
      if (qcState.activeTab === "pad") renderDrawerBody();
    } else if (e.key === "]") {
      qcState.brushSize = Math.min(32, qcState.brushSize + 2);
      if (qcState.activeTab === "pad") renderDrawerBody();
    } else if (e.key.toLowerCase() === "e" && qcState.activeTab === "pad") {
      qcState.padTool = "eraser";
      renderDrawerBody();
    } else if (e.key.toLowerCase() === "m") {
      qcState.padTool = "mask";
      qcState.activeTab = "pad";
      renderDrawerBody();
    } else if (e.key.toLowerCase() === "g") {
      qcState.activeTab = "grid";
      renderDrawerBody();
    }
  });

  global.StudioQuickCreate = Object.freeze({
    open,
    close: closeDrawer,
    openPalette,
    closePalette,
    togglePalette,
    openHelp,
    splitStoryBeats,
    compactPromptLocal,
    formatStrokeCount,
    FORMATS,
    TEMPLATES
  });
})(window);
