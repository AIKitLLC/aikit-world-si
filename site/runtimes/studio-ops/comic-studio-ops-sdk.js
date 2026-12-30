/**
 * Zero-dependency Browser SDK for Pure-Alien `comic-studio-ops.wasm` (ABI v4, 0 host imports).
 * Wraps 13 focused `--caps none --strict-types` leaf libraries:
 *   - ops.comic_text_qc         (6-gram originality, reading pacing, UTF-8/CJK word-boundary wrap)
 *   - ops.comic_pdf_booklet     (%PDF-1.7 script booklet + JPEG-embedded comic book PDF)
 *   - ops.comic_audio_wav       (RIFF/WAVE 16-bit PCM panel chime synthesizer)
 *   - ops.comic_zip_guard       (anti-CVE PKZIP / Zip-Slip / Zip-Bomb .CBZ validator)
 *   - ops.comic_camera_3d       (bob-alien style 3D mannequin pinhole camera projection)
 *   - ops.comic_weighted_scorer (multi-level 30-axis / 6-level integer bps weighted scorer & comparator)
 *   - ops.comic_color_contrast  (WCAG 2.1 integer-LUT sRGB contrast & bubble legibility gate)
 *   - ops.comic_panel_qc        (panel bounds/bleed, overlap, aspect, LTR/RTL/Webtoon order & bubble containment)
 *   - ops.comic_prompt_budget   (FNV-1a 32-bit dedupe hash, UTF-8 rune/word/token estimator & compaction)
 *   - ops.comic_brush_stroke    (moving-average stroke stabilizer, pressure taper & quadratic SVG path)
 *   - ops.comic_panel_templates (6 parametric comic/webtoon/manga templates, RTL flip & reflow map)
 *   - ops.comic_recipe_graph    (AI recipe validator, canonical JSON, FNV-1a fp, variant seed & remix diff)
 *   - ops.comic_layer_stack     (non-destructive 16-layer validator, PSD manifest & flatten draw plan)
 */
(function (global) {
  "use strict";

  const TE = new TextEncoder();
  const TD = new TextDecoder("utf-8", { ignoreBOM: true });
  let _inst = null;
  let _bytesLen = 0;

  async function init(wasmUrl) {
    if (_inst) return { abi: Number(_inst.studio_ops_abi_version()), bytes: _bytesLen };
    const res = await fetch(wasmUrl || "./runtimes/studio-ops/comic-studio-ops.wasm");
    if (!res.ok) throw new Error(`Failed loading comic-studio-ops.wasm (HTTP ${res.status})`);
    const raw = await res.arrayBuffer();
    _bytesLen = raw.byteLength;
    const mod = await WebAssembly.compile(raw);
    if (WebAssembly.Module.imports(mod).length !== 0) {
      throw new Error("comic-studio-ops.wasm must have 0 host imports");
    }
    const e = (await WebAssembly.instantiate(mod, {})).exports;
    if (Number(e.alien_lib_init()) !== 0) throw new Error("alien_lib_init failed");
    _inst = e;
    return { abi: Number(e.studio_ops_abi_version()), bytes: _bytesLen };
  }

  function withIn(e, input, fn) {
    const b = input instanceof Uint8Array ? input : TE.encode(String(input || ""));
    const cap = Math.max(16, b.byteLength);
    const p = Number(e.alien_wasm_alloc(cap)) >>> 0;
    if (!p) throw new Error("WASM alloc failed");
    try {
      new Uint8Array(e.memory.buffer, p, b.byteLength).set(b);
      return fn(p, b.byteLength);
    } finally {
      e.alien_wasm_free(p, cap);
    }
  }

  function withOut(e, cap, fn) {
    const p = Number(e.alien_wasm_alloc(cap)) >>> 0;
    if (!p) throw new Error("WASM out alloc failed");
    try { return fn(p, cap); } finally { e.alien_wasm_free(p, cap); }
  }

  function encodeWeightedPacket(entries, levelCount) {
    const pkt = new Uint8Array(4 + entries.length * 4);
    const dv = new DataView(pkt.buffer);
    dv.setUint8(0, entries.length);
    dv.setUint8(1, levelCount);
    dv.setUint16(2, 0, true);
    for (let i = 0; i < entries.length; i++) {
      const off = 4 + i * 4;
      dv.setUint8(off, entries[i].score);
      dv.setUint8(off + 1, entries[i].level);
      dv.setUint16(off + 2, entries[i].weightBps, true);
    }
    return pkt;
  }

  function encodePanelQcPacket(cfg, panels) {
    const pkt = new Uint8Array(12 + panels.length * 12);
    const dv = new DataView(pkt.buffer);
    dv.setUint16(0, cfg.canvasW, true);
    dv.setUint16(2, cfg.canvasH, true);
    dv.setUint8(4, cfg.readingMode || 0);
    dv.setUint8(5, panels.length);
    dv.setUint16(6, cfg.safeMarginPx || 0, true);
    dv.setUint16(8, cfg.bleedPx || 0, true);
    dv.setUint16(10, cfg.rowTolPx ?? 16, true);
    for (let i = 0; i < panels.length; i++) {
      const off = 12 + i * 12;
      dv.setInt16(off, panels[i].x, true);
      dv.setInt16(off + 2, panels[i].y, true);
      dv.setInt16(off + 4, panels[i].w, true);
      dv.setInt16(off + 6, panels[i].h, true);
      dv.setUint16(off + 8, panels[i].readingOrder, true);
      dv.setUint16(off + 10, panels[i].allowBleed ? 1 : 0, true);
    }
    return pkt;
  }

  async function sixGramOverlap(src, dst) {
    await init();
    return withIn(_inst, src, (p1, l1) =>
      withIn(_inst, dst, (p2, l2) => Number(_inst.studio_ops_six_gram_overlap(p1, l1, p2, l2)))
    );
  }

  async function measurePacing(text, panelCount) {
    await init();
    return withIn(_inst, text, (p, l) =>
      withOut(_inst, 4096, (po, co) => {
        const n = Number(_inst.studio_ops_reading_pacing_json(p, l, Math.max(1, panelCount || 1), po, co));
        if (n <= 0) throw new Error(`pacing failed (${n})`);
        return JSON.parse(TD.decode(new Uint8Array(_inst.memory.buffer, po, n)));
      })
    );
  }

  async function wrapBubble(text, maxWidthPx) {
    await init();
    return withIn(_inst, text, (p, l) =>
      withOut(_inst, 8192, (po, co) => {
        const n = Number(_inst.studio_ops_wrap_bubble_json(p, l, Math.trunc(maxWidthPx || 260), po, co));
        if (n <= 0) throw new Error(`wrap failed (${n})`);
        return JSON.parse(TD.decode(new Uint8Array(_inst.memory.buffer, po, n)));
      })
    );
  }

  async function renderScriptPdf(title, bodyText) {
    await init();
    return withIn(_inst, title, (pt, lt) =>
      withIn(_inst, bodyText, (pb, lb) =>
        withOut(_inst, 262144, (po, co) => {
          const n = Number(_inst.studio_ops_render_script_pdf(pt, lt, pb, lb, po, co));
          if (n <= 0) throw new Error(`pdf_write failed (${n})`);
          return new Blob([new Uint8Array(_inst.memory.buffer, po, n).slice()], { type: "application/pdf" });
        })
      )
    );
  }

  // Pack format: [count:u32le] followed by count * ([w:u16le][h:u16le][jlen:u32le][jpegBytes])
  async function renderComicJpegPdf(title, jpegPanels) {
    await init();
    const totalLen = 4 + jpegPanels.reduce((a, p) => a + 8 + p.bytes.byteLength, 0);
    const pack = new Uint8Array(totalLen);
    const dv = new DataView(pack.buffer);
    dv.setUint32(0, jpegPanels.length, true);
    let off = 4;
    for (const jp of jpegPanels) {
      dv.setUint16(off, jp.width, true);
      dv.setUint16(off + 2, jp.height, true);
      dv.setUint32(off + 4, jp.bytes.byteLength, true);
      pack.set(jp.bytes, off + 8);
      off += 8 + jp.bytes.byteLength;
    }
    const outCap = Math.max(524288, totalLen + 65536);
    return withIn(_inst, title, (pt, lt) =>
      withIn(_inst, pack, (pp, lp) =>
        withOut(_inst, outCap, (po, co) => {
          const n = Number(_inst.studio_ops_render_comic_jpeg_pdf(pt, lt, pp, lp, po, co));
          if (n <= 0) throw new Error(`comic_pdf_booklet failed (${n})`);
          return new Blob([new Uint8Array(_inst.memory.buffer, po, n).slice()], { type: "application/pdf" });
        })
      )
    );
  }

  async function synthChimeWav(panelIdx) {
    await init();
    return withOut(_inst, 65536, (po, co) => {
      const n = Number(_inst.studio_ops_synth_chime_wav(Math.trunc(panelIdx || 1), po, co));
      if (n <= 0) throw new Error(`wav synth failed (${n})`);
      return new Blob([new Uint8Array(_inst.memory.buffer, po, n).slice()], { type: "audio/wav" });
    });
  }

  async function validateCbzZip(blobOrBytes) {
    await init();
    const bytes = blobOrBytes instanceof Uint8Array
      ? blobOrBytes
      : new Uint8Array(await blobOrBytes.arrayBuffer());
    return withIn(_inst, bytes, (p, l) => Number(_inst.studio_ops_validate_cbz_zip(p, l)) === 1);
  }

  async function projectCameraRig(yawDeg, pitchDeg, focalMm, subjectOffsetX) {
    await init();
    return withOut(_inst, 4096, (po, co) => {
      const n = Number(_inst.studio_ops_project_camera_rig(
        Math.trunc(yawDeg || 0),
        Math.trunc(pitchDeg || 0),
        Math.trunc(focalMm || 35),
        Math.trunc(subjectOffsetX || 0),
        po,
        co
      ));
      if (n <= 0) throw new Error(`camera_3d failed (${n})`);
      return JSON.parse(TD.decode(new Uint8Array(_inst.memory.buffer, po, n)));
    });
  }

  async function scoreWeighted(entries, levelCount) {
    await init();
    const pkt = entries instanceof Uint8Array ? entries : encodeWeightedPacket(entries, levelCount);
    return withIn(_inst, pkt, (p, l) =>
      withOut(_inst, 4096, (po, co) => {
        const n = Number(_inst.studio_ops_weighted_score_json(p, l, po, co));
        if (n <= 0) throw new Error(`weighted_score failed (${n})`);
        return JSON.parse(TD.decode(new Uint8Array(_inst.memory.buffer, po, n)));
      })
    );
  }

  async function compareWeighted(baseEntries, candEntries, levelCount) {
    await init();
    const bp = baseEntries instanceof Uint8Array ? baseEntries : encodeWeightedPacket(baseEntries, levelCount);
    const cp = candEntries instanceof Uint8Array ? candEntries : encodeWeightedPacket(candEntries, levelCount);
    return withIn(_inst, bp, (p1, l1) =>
      withIn(_inst, cp, (p2, l2) =>
        withOut(_inst, 4096, (po, co) => {
          const n = Number(_inst.studio_ops_weighted_score_compare_json(p1, l1, p2, l2, po, co));
          if (n <= 0) throw new Error(`weighted_score_compare failed (${n})`);
          return JSON.parse(TD.decode(new Uint8Array(_inst.memory.buffer, po, n)));
        })
      )
    );
  }

  async function contrastHex(fgHex, bgHex) {
    await init();
    return withIn(_inst, fgHex, (p1, l1) =>
      withIn(_inst, bgHex, (p2, l2) =>
        withOut(_inst, 1024, (po, co) => {
          const n = Number(_inst.studio_ops_contrast_hex_json(p1, l1, p2, l2, po, co));
          if (n <= 0) throw new Error(`contrast_hex failed (${n})`);
          return JSON.parse(TD.decode(new Uint8Array(_inst.memory.buffer, po, n)));
        })
      )
    );
  }

  async function checkPanelQc(cfg, panels) {
    await init();
    const pkt = cfg instanceof Uint8Array ? cfg : encodePanelQcPacket(cfg, panels);
    return withIn(_inst, pkt, (p, l) =>
      withOut(_inst, 1024, (po, co) => {
        const n = Number(_inst.studio_ops_panel_qc_json(p, l, po, co));
        if (n <= 0) throw new Error(`panel_qc failed (${n})`);
        return JSON.parse(TD.decode(new Uint8Array(_inst.memory.buffer, po, n)));
      })
    );
  }

  async function promptMetrics(text, maxTokens) {
    await init();
    return withIn(_inst, text, (p, l) =>
      withOut(_inst, 1024, (po, co) => {
        const n = Number(_inst.studio_ops_prompt_metrics_json(p, l, Math.trunc(maxTokens || 0), po, co));
        if (n <= 0) throw new Error(`prompt_metrics failed (${n})`);
        return JSON.parse(TD.decode(new Uint8Array(_inst.memory.buffer, po, n)));
      })
    );
  }

  function encodeBrushStrokePacket(points, windowSize = 3, taperPct = 15) {
    const pkt = new Uint8Array(4 + points.length * 6);
    const dv = new DataView(pkt.buffer);
    dv.setUint16(0, points.length, true);
    dv.setUint8(2, windowSize);
    dv.setUint8(3, taperPct);
    for (let i = 0; i < points.length; i++) {
      const off = 4 + i * 6;
      const pt = points[i];
      dv.setUint16(off, Math.max(0, Math.min(16384, Math.round(pt.x))), true);
      dv.setUint16(off + 2, Math.max(0, Math.min(16384, Math.round(pt.y))), true);
      dv.setUint16(off + 4, Math.max(0, Math.min(1000, Math.round(pt.pressure ?? 500))), true);
    }
    return pkt;
  }

  function encodeRecipePacket(recipe) {
    const pr = TE.encode(String(recipe.prompt || ""));
    const ng = TE.encode(String(recipe.negative || ""));
    const pkt = new Uint8Array(24 + pr.byteLength + ng.byteLength);
    const dv = new DataView(pkt.buffer);
    dv.setUint32(0, (Number(recipe.seed) || 0) >>> 0, true);
    dv.setUint16(4, Math.round((Number(recipe.cfg) || 7) * 10), true);
    dv.setUint16(6, Math.trunc(Number(recipe.steps) || 24), true);
    dv.setUint8(8, Math.trunc(Number(recipe.aspectId) || 0));
    dv.setUint8(9, Math.trunc(Number(recipe.styleId) || 0));
    dv.setUint8(10, Math.trunc(Number(recipe.chaos) || 0));
    dv.setUint8(11, 0);
    dv.setUint32(12, (Number(recipe.crefHash) || 0) >>> 0, true);
    dv.setUint32(16, (Number(recipe.srefHash) || 0) >>> 0, true);
    dv.setUint16(20, pr.byteLength, true);
    dv.setUint16(22, ng.byteLength, true);
    pkt.set(pr, 24);
    pkt.set(ng, 24 + pr.byteLength);
    return pkt;
  }

  function encodeLayerStackPacket(canvasW, canvasH, layers, strictBounds = false) {
    const pkt = new Uint8Array(8 + layers.length * 13);
    const dv = new DataView(pkt.buffer);
    dv.setUint16(0, Math.trunc(canvasW), true);
    dv.setUint16(2, Math.trunc(canvasH), true);
    dv.setUint8(4, layers.length);
    dv.setUint8(5, 0);
    dv.setUint16(6, strictBounds ? 1 : 0, true);
    for (let i = 0; i < layers.length; i++) {
      const off = 8 + i * 13;
      const ly = layers[i];
      const flags = (ly.visible !== false ? 1 : 0) | (ly.locked ? 2 : 0) | (ly.alphaLock ? 4 : 0) | (ly.hasMask ? 8 : 0);
      dv.setUint8(off, ly.id & 255);
      dv.setUint8(off + 1, ly.kind & 255);
      dv.setUint8(off + 2, (ly.blend || 0) & 255);
      dv.setUint8(off + 3, Math.trunc(ly.opacity ?? 100));
      dv.setUint8(off + 4, flags);
      dv.setUint16(off + 5, Math.trunc(ly.x || 0), true);
      dv.setUint16(off + 7, Math.trunc(ly.y || 0), true);
      dv.setUint16(off + 9, Math.trunc(ly.w || canvasW), true);
      dv.setUint16(off + 11, Math.trunc(ly.h || canvasH), true);
    }
    return pkt;
  }

  async function stabilizeBrushStroke(points, windowSize = 3, taperPct = 15) {
    await init();
    const pkt = points instanceof Uint8Array ? points : encodeBrushStrokePacket(points, windowSize, taperPct);
    return withIn(_inst, pkt, (p, l) =>
      withOut(_inst, 16384, (po, co) => {
        const n = Number(_inst.studio_ops_brush_stroke_json(p, l, po, co));
        if (n <= 0) throw new Error(`brush_stroke failed (${n})`);
        return JSON.parse(TD.decode(new Uint8Array(_inst.memory.buffer, po, n)));
      })
    );
  }

  async function brushStrokeSvgPath(points, windowSize = 3, taperPct = 15) {
    await init();
    const pkt = points instanceof Uint8Array ? points : encodeBrushStrokePacket(points, windowSize, taperPct);
    return withIn(_inst, pkt, (p, l) =>
      withOut(_inst, 8192, (po, co) => {
        const n = Number(_inst.studio_ops_brush_stroke_svg_path(p, l, po, co));
        if (n < 0) throw new Error(`brush_stroke_svg failed (${n})`);
        return TD.decode(new Uint8Array(_inst.memory.buffer, po, n));
      })
    );
  }

  async function getTemplateLayout(templateId, canvasW, canvasH, gutter = 12, margin = 16, rtl = false) {
    await init();
    return withOut(_inst, 4096, (po, co) => {
      const n = Number(_inst.studio_ops_template_layout_json(
        Math.trunc(templateId), Math.trunc(canvasW), Math.trunc(canvasH),
        Math.trunc(gutter), Math.trunc(margin), rtl ? 1 : 0, po, co
      ));
      if (n <= 0) throw new Error(`template_layout failed (${n})`);
      return JSON.parse(TD.decode(new Uint8Array(_inst.memory.buffer, po, n)));
    });
  }

  async function reflowTemplate(srcCount, dstTemplateId) {
    await init();
    return withOut(_inst, 4096, (po, co) => {
      const n = Number(_inst.studio_ops_template_reflow_json(
        Math.trunc(srcCount), Math.trunc(dstTemplateId), po, co
      ));
      if (n <= 0) throw new Error(`template_reflow failed (${n})`);
      return JSON.parse(TD.decode(new Uint8Array(_inst.memory.buffer, po, n)));
    });
  }

  async function serializeRecipe(recipe) {
    await init();
    const pkt = recipe instanceof Uint8Array ? recipe : encodeRecipePacket(recipe);
    return withIn(_inst, pkt, (p, l) =>
      withOut(_inst, 8192, (po, co) => {
        const n = Number(_inst.studio_ops_recipe_json(p, l, po, co));
        if (n <= 0) throw new Error(`recipe_json failed (${n})`);
        return JSON.parse(TD.decode(new Uint8Array(_inst.memory.buffer, po, n)));
      })
    );
  }

  async function deriveVariantSeed(baseSeed, variantIdx, chaos) {
    await init();
    return Number(_inst.studio_ops_recipe_variant_seed_i32(
      (Number(baseSeed) || 0) | 0, Math.trunc(variantIdx), Math.trunc(chaos)
    )) >>> 0;
  }

  async function remixRecipeDiff(baseRecipe, candRecipe) {
    await init();
    const bp = baseRecipe instanceof Uint8Array ? baseRecipe : encodeRecipePacket(baseRecipe);
    const cp = candRecipe instanceof Uint8Array ? candRecipe : encodeRecipePacket(candRecipe);
    return withIn(_inst, bp, (p1, l1) =>
      withIn(_inst, cp, (p2, l2) =>
        withOut(_inst, 2048, (po, co) => {
          const n = Number(_inst.studio_ops_recipe_remix_diff_json(p1, l1, p2, l2, po, co));
          if (n <= 0) throw new Error(`recipe_remix_diff failed (${n})`);
          return JSON.parse(TD.decode(new Uint8Array(_inst.memory.buffer, po, n)));
        })
      )
    );
  }

  async function flattenLayerStack(canvasW, canvasH, layers, strictBounds = false) {
    await init();
    const pkt = canvasW instanceof Uint8Array ? canvasW : encodeLayerStackPacket(canvasW, canvasH, layers, strictBounds);
    return withIn(_inst, pkt, (p, l) =>
      withOut(_inst, 8192, (po, co) => {
        const n = Number(_inst.studio_ops_layer_stack_flatten_json(p, l, po, co));
        if (n <= 0) throw new Error(`layer_stack_flatten failed (${n})`);
        return JSON.parse(TD.decode(new Uint8Array(_inst.memory.buffer, po, n)));
      })
    );
  }

  global.StudioOpsWasm = {
    init,
    encodeWeightedPacket,
    encodePanelQcPacket,
    encodeBrushStrokePacket,
    encodeRecipePacket,
    encodeLayerStackPacket,
    sixGramOverlap,
    measurePacing,
    wrapBubble,
    renderScriptPdf,
    renderComicJpegPdf,
    synthChimeWav,
    validateCbzZip,
    projectCameraRig,
    scoreWeighted,
    compareWeighted,
    contrastHex,
    checkPanelQc,
    promptMetrics,
    stabilizeBrushStroke,
    brushStrokeSvgPath,
    getTemplateLayout,
    reflowTemplate,
    serializeRecipe,
    deriveVariantSeed,
    remixRecipeDiff,
    flattenLayerStack
  };
})(window);
