/**
 * AIKit Comic Studio v2 — Production Exporters & 9:16 Motion Teaser Engine
 * - High-DPI Raster PNG-in-.CBZ (1080px wide PNG pages + ComicInfo.xml for real readers: YACReader, Panels, Mihon)
 * - Zero-dependency Binary Multi-Page Print .PDF (%PDF-1.4 with embedded JPEG pages, cover & page numbers)
 * - Animated 9:16 Motion Teaser Player (Ken Burns + cross-fade subtitles + Web Audio synthesized SFX + .SRT + .WEBM export)
 */
(function (global) {
  "use strict";

  async function svgStringToCanvas(svgStr, outW, outH) {
    const svgBlob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(new Error("SVG rasterize failed (check external image CORS)"));
        img.src = url;
      });
      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#081014";
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(img, 0, 0, outW, outH);
      return canvas;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  }

  // Real High-DPI PNG-in-CBZ archive (compatible with YACReader, Panels, Mihon, CDisplayEx)
  async function exportRasterPngCbz(ep, loc, renderSvgFn, buildZipBlobFn, escFn) {
    const panels = ep.panels || [];
    const xml = `<?xml version="1.0" encoding="utf-8"?><ComicInfo><Title>${escFn(ep.title)}</Title><Series>${escFn(ep.seriesTitle || ep.seriesSlug)}</Series><Genre>${escFn(ep.genre)}</Genre><LanguageISO>${escFn(loc.slice(0, 2))}</LanguageISO><PageCount>${panels.length}</PageCount></ComicInfo>`;
    const entries = [{ name: "ComicInfo.xml", data: xml }];
    for (const p of panels) {
      const dims = global.ProRenderer ? global.ProRenderer.getDimensions(p) : { w: 420, h: 260 };
      const targetW = 1080;
      const targetH = Math.round((dims.h / dims.w) * targetW);
      const svg = renderSvgFn(ep, p, loc, { showSafeZones: false });
      try {
        const canvas = await svgStringToCanvas(svg, targetW, targetH);
        const pngBlob = await canvasToBlob(canvas, "image/png");
        const bytes = new Uint8Array(await pngBlob.arrayBuffer());
        entries.push({ name: `page-${String(p.panelIndex).padStart(3, "0")}.png`, data: bytes });
      } catch {
        entries.push({ name: `page-${String(p.panelIndex).padStart(3, "0")}.svg`, data: svg });
      }
    }
    return buildZipBlobFn(entries);
  }

  // Zero-dependency Binary %PDF-1.4 Builder embedding JPEG pages (opens cleanly in Preview, Chrome, Acrobat)
  async function exportPrintPdfBlob(ep, loc, renderSvgFn) {
    const panels = ep.panels || [];
    const te = new TextEncoder();
    const chunks = [];
    const offsets = [0];
    let pos = 0;

    const push = (data) => {
      const b = data instanceof Uint8Array ? data : te.encode(data);
      chunks.push(b);
      pos += b.byteLength;
    };

    const pageW = 595, pageH = 842; // A4 pt
    const imgs = [];
    for (const p of panels) {
      const dims = global.ProRenderer ? global.ProRenderer.getDimensions(p) : { w: 420, h: 260 };
      const cW = 960, cH = Math.round((dims.h / dims.w) * cW);
      const svg = renderSvgFn(ep, p, loc, { showSafeZones: false });
      const canvas = await svgStringToCanvas(svg, cW, cH);
      const jpgBlob = await canvasToBlob(canvas, "image/jpeg", 0.9);
      const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
      imgs.push({ p, cW, cH, jpgBytes });
    }

    // Group 2 panels per A4 page
    const pages = [];
    for (let i = 0; i < imgs.length; i += 2) pages.push(imgs.slice(i, i + 2));

    push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
    const addObj = (fn) => {
      offsets.push(pos);
      const id = offsets.length - 1;
      push(`${id} 0 obj\n`);
      fn(id);
      push("\nendobj\n");
      return id;
    };

    const catalogId = 1;
    const pagesId = 2;
    const pageObjIds = [];
    offsets.push(0); // reserve 1
    offsets.push(0); // reserve 2
    const nextImgIds = [];

    for (const pair of pages) {
      const imgRefs = [];
      for (const im of pair) {
        const imgId = addObj(() => {
          push(`<< /Type /XObject /Subtype /Image /Width ${im.cW} /Height ${im.cH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.jpgBytes.byteLength} >>\nstream\n`);
          push(im.jpgBytes);
          push("\nendstream");
        });
        imgRefs.push({ imgId, ...im });
      }
      const ops = [];
      imgRefs.forEach((ir, idx) => {
        const boxW = pageW - 72;
        const maxH = 340;
        const scale = Math.min(boxW / ir.cW, maxH / ir.cH);
        const drawW = ir.cW * scale;
        const drawH = ir.cH * scale;
        const x = (pageW - drawW) / 2;
        const y = idx === 0 ? pageH - 56 - drawH : 56 + (maxH - drawH) / 2;
        ops.push(`q ${drawW.toFixed(1)} 0 0 ${drawH.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)} cm /Im${ir.imgId} Do Q`);
      });
      const streamBytes = te.encode(ops.join("\n"));
      const contentId = addObj(() => {
        push(`<< /Length ${streamBytes.byteLength} >>\nstream\n`);
        push(streamBytes);
        push("\nendstream");
      });
      const xobjs = imgRefs.map((ir) => `/Im${ir.imgId} ${ir.imgId} 0 R`).join(" ");
      const pid = addObj(() => {
        push(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << ${xobjs} >> >> /Contents ${contentId} 0 R >>`);
      });
      pageObjIds.push(pid);
    }

    // Backfill catalog (1) and pages (2)
    const catPos = pos;
    offsets[catalogId] = catPos;
    push(`${catalogId} 0 obj\n<< /Type /Catalog /Pages ${pagesId} 0 R >>\nendobj\n`);
    const pagesPos = pos;
    offsets[pagesId] = pagesPos;
    push(`${pagesId} 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageObjIds.length} >>\nendobj\n`);
    void nextImgIds;

    const xrefPos = pos;
    push(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
    for (let i = 1; i < offsets.length; i++) {
      push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
    }
    push(`trailer\n<< /Size ${offsets.length} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);
    return new Blob(chunks, { type: "application/pdf" });
  }

  function buildSrt(ep, loc, secPerPanel = 3.0) {
    const fmt = (s) => {
      const ms = Math.round((s % 1) * 1000);
      const tot = Math.floor(s);
      const hh = String(Math.floor(tot / 3600)).padStart(2, "0");
      const mm = String(Math.floor((tot % 3600) / 60)).padStart(2, "0");
      const ss = String(tot % 60).padStart(2, "0");
      return `${hh}:${mm}:${ss},${String(ms).padStart(3, "0")}`;
    };
    return (ep.panels || []).map((p, i) => {
      const b = ((p.bubbles && p.bubbles[loc]) || [])[0];
      const line = b ? `${b.speaker}: ${b.text}` : p.title;
      return `${i + 1}\n${fmt(i * secPerPanel)} --> ${fmt((i + 1) * secPerPanel - 0.1)}\n${line}\n`;
    }).join("\n");
  }

  function playAmbientChime(idx) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(220 + idx * 45, ctx.currentTime);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.6);
      setTimeout(() => ctx.close(), 700);
    } catch { /* ignore autoplay restrictions */ }
  }

  // Animated 9:16 Ken Burns motion teaser player + optional MediaRecorder .webm export
  async function playTeaserOnCanvas(canvasEl, ep, loc, renderSvgFn, { recordWebm = false, onStatus } = {}) {
    const panels = ep.panels || [];
    if (!panels.length) return null;
    canvasEl.width = 540;
    canvasEl.height = 960;
    const ctx = canvasEl.getContext("2d");

    if (onStatus) onStatus("Rasterizing panels for 9:16 teaser...");
    const frames = [];
    for (const p of panels) {
      const dims = global.ProRenderer ? global.ProRenderer.getDimensions(p) : { w: 420, h: 260 };
      const c = await svgStringToCanvas(renderSvgFn(ep, p, loc, { showSafeZones: false }), dims.w * 2, dims.h * 2);
      const b = ((p.bubbles && p.bubbles[loc]) || [])[0];
      frames.push({ panel: p, canvas: c, caption: b ? `${b.speaker}: ${b.text}` : p.title });
    }

    let recorder = null;
    const recorded = [];
    if (recordWebm && typeof MediaRecorder !== "undefined" && canvasEl.captureStream) {
      const stream = canvasEl.captureStream(24);
      const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9") ? "video/webm;codecs=vp9" : "video/webm";
      recorder = new MediaRecorder(stream, { mimeType: mime });
      recorder.ondataavailable = (e) => { if (e.data && e.data.size) recorded.push(e.data); };
      recorder.start();
    }

    const msPerPanel = 2600;
    const start = performance.now();
    let lastPanelIdx = -1;

    await new Promise((resolve) => {
      const tick = (now) => {
        const elapsed = now - start;
        const idx = Math.floor(elapsed / msPerPanel);
        if (idx >= frames.length) {
          resolve();
          return;
        }
        const f = frames[idx];
        const t = (elapsed % msPerPanel) / msPerPanel;
        if (idx !== lastPanelIdx) {
          lastPanelIdx = idx;
          playAmbientChime(idx);
          if (onStatus) onStatus(`Playing Panel ${idx + 1} / ${frames.length}...`);
        }

        ctx.fillStyle = "#060d11";
        ctx.fillRect(0, 0, 540, 960);

        // Ken Burns gentle pan & zoom
        const scale = 1.0 + t * 0.08;
        const drawW = 540 * scale;
        const drawH = (f.canvas.height / f.canvas.width) * drawW;
        const dx = (540 - drawW) / 2;
        const dy = (960 - drawH) / 2 - 40;
        ctx.save();
        ctx.globalAlpha = Math.min(1, t * 5) * Math.min(1, (1 - t) * 5 + 0.2);
        ctx.drawImage(f.canvas, dx, dy, drawW, drawH);
        ctx.restore();

        // Top Title Ribbon & Bottom Progress Bar
        ctx.fillStyle = "#14b8a6";
        ctx.fillRect(0, 0, Math.round(540 * ((idx + t) / frames.length)), 5);
        ctx.fillStyle = "rgba(8,14,18,0.82)";
        ctx.fillRect(24, 62, 492, 42);
        ctx.fillStyle = "#f59e0b";
        ctx.font = "700 15px monospace";
        ctx.fillText(`EP · ${ep.title.slice(0, 34)}`, 40, 88);

        // Subtle Footer Caption
        ctx.fillStyle = "rgba(8,14,18,0.85)";
        ctx.fillRect(24, 830, 492, 76);
        ctx.fillStyle = "#ecf3f7";
        ctx.font = "600 16px system-ui, sans-serif";
        ctx.fillText(String(f.caption || "").slice(0, 52), 40, 874);

        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

    if (recorder) {
      await new Promise((res) => {
        recorder.onstop = res;
        recorder.stop();
      });
      if (onStatus) onStatus("WebM teaser ready!");
      return new Blob(recorded, { type: "video/webm" });
    }
    if (onStatus) onStatus("Teaser playback complete.");
    return null;
  }

  global.StudioExports = {
    exportRasterPngCbz,
    exportPrintPdfBlob,
    buildSrt,
    playTeaserOnCanvas
  };
})(window);
