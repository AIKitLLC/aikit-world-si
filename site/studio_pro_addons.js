/**
 * AIKit Comic Studio v2 — Modular Pro Add-ons & Per-Step Alien WASM / LLM Copilot UI
 * Non-destructively augments Steps 1–7, Runtimes Hub Modal, AI Output Modal, and High-DPI Exports
 * while preserving 100% of existing app.js collision-check, /arc, /layout, and LWW logic.
 */
(function () {
  "use strict";

  const L = window.StudioLib;
  const P = window.ProRenderer;
  const R = window.AlienRuntimes;
  const E = window.StudioExports;
  if (!L || !P || !R || !E) return;

  const esc = L.esc;
  const $ = (id) => document.getElementById(id);

  function notify(msg, isErr) {
    const t = $("toast");
    if (!t) return;
    t.textContent = msg;
    t.style.borderColor = isErr ? "var(--red)" : "var(--accent)";
    t.classList.add("show");
    clearTimeout(notify._t);
    notify._t = setTimeout(() => t.classList.remove("show"), 3400);
  }

  // Safely locates the active episode from localStorage-synced state (stays synced with app.js!)
  function getActiveEp() {
    const titleEl = $("wiz-ep-title");
    const wantTitle = titleEl ? titleEl.textContent.trim() : "";
    try {
      const list = JSON.parse(localStorage.getItem("aikit_comic_studio_episodes_v2") || "[]");
      if (!Array.isArray(list) || !list.length) return null;
      return list.find((e) => e.title === wantTitle) || list[0];
    } catch {
      return null;
    }
  }

  function saveActiveEp(ep) {
    if (!ep) return;
    ep.lww = L.advanceLww(ep.lww, 2, Date.now());
    try {
      const list = JSON.parse(localStorage.getItem("aikit_comic_studio_episodes_v2") || "[]");
      const next = list.filter((x) => x.episodeId !== ep.episodeId);
      next.unshift(ep);
      localStorage.setItem("aikit_comic_studio_episodes_v2", JSON.stringify(next));
    } catch { /* ignore */ }
    // Push directly to Worker R2 if on Worker origin
    const savedWorker = localStorage.getItem("aikit_comic_studio_worker_url") || "";
    const base = savedWorker || (location.protocol.startsWith("http") && !location.hostname.endsWith("github.io") ? location.origin : "");
    if (base) {
      fetch(`${base}/v1/studio/episodes/${encodeURIComponent(ep.episodeId)}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(ep)
      }).catch(() => {});
    }
  }

  function getWorkerBase() {
    const savedWorker = localStorage.getItem("aikit_comic_studio_worker_url") || "";
    return savedWorker || (location.protocol.startsWith("http") && !location.hostname.endsWith("github.io") ? location.origin : "");
  }

  function getActiveStepNum() {
    const m = ($("wiz-step-meta")?.textContent || "").match(/Step\s+(\d)/i);
    return m ? Number(m[1]) : 1;
  }

  function showAiModal(heading, sourceLabel, text, onApply) {
    $("ai-out-heading").textContent = heading;
    $("ai-out-source").textContent = sourceLabel;
    $("ai-out-text").value = text;
    const applyBtn = $("btn-ai-apply");
    if (onApply) {
      applyBtn.style.display = "inline-flex";
      applyBtn.onclick = () => {
        onApply($("ai-out-text").value);
        $("modal-ai-output").classList.remove("open");
      };
    } else {
      applyBtn.style.display = "none";
      applyBtn.onclick = null;
    }
    $("modal-ai-output").classList.add("open");
  }

  function wireRuntimesModal() {
    const btn = $("btn-runtimes");
    const modal = $("modal-runtimes");
    if (!btn || !modal) return;
    btn.addEventListener("click", () => {
      const cfg = R.loadCfg();
      $("rt-dllm-server").value = cfg.dllmServerUrl;
      $("rt-byo-url").value = cfg.byoUrl;
      $("rt-byo-model").value = cfg.byoModel;
      $("rt-byo-key").value = cfg.byoKey;
      $("rt-prefer-engine").value = cfg.preferEngine;
      $("rt-candle-info").textContent = R.state.candle.info;
      $("rt-dllm-info").textContent = R.state.dllm.info;
      $("rt-liteca-info").textContent = R.state.liteca.info;
      modal.classList.add("open");
    });

    $("btn-rt-save")?.addEventListener("click", () => {
      R.saveCfg({
        dllmServerUrl: ($("rt-dllm-server").value || "").trim().replace(/\/+$/, ""),
        byoUrl: ($("rt-byo-url").value || "").trim().replace(/\/+$/, ""),
        byoModel: ($("rt-byo-model").value || "").trim(),
        byoKey: ($("rt-byo-key").value || "").trim(),
        preferEngine: $("rt-prefer-engine").value
      });
      modal.classList.remove("open");
      notify("Runtime config saved locally.");
    });

    $("btn-test-dllm")?.addEventListener("click", async () => {
      $("rt-log-out").textContent = "Loading dllm-alien.wasm (61 KB, 0 imports)...";
      try {
        const res = await R.runDllmSelfCheck();
        $("rt-dllm-info").textContent = R.state.dllm.info;
        $("rt-log-out").textContent = JSON.stringify({
          invariants_passed: res.invariants.passed,
          invariants_total: res.invariants.total,
          block_tpf: res.blockDemo.tpf,
          block_speedup: res.blockDemo.speedup,
          cache_reduction_pct: res.blockDemo.cache_reduction_pct,
          q8_0: res.quantDemo.q8_0,
          q4_0: res.quantDemo.q4_0,
          wasm_ms: res.invariants.elapsed_ms
        }, null, 2);
        notify("dllm-alien WASM verified cleanly!");
      } catch (err) {
        $("rt-log-out").textContent = `dllm-alien error: ${err.message}`;
        notify(`dllm-alien failed: ${err.message}`, true);
      }
    });

    const loadCandle = async (which) => {
      $("rt-candle-pill").textContent = "loading";
      $("rt-log-out").textContent = `Loading alien-candle v0.3.0 (${which})...`;
      try {
        await R.loadAlienCandle(which, (ev) => {
          $("rt-candle-info").textContent = R.state.candle.info;
          $("rt-log-out").textContent = `alien-candle ${ev.phase}: ${ev.pct ?? 0}% (${ev.loaded}/${ev.total} B)`;
        });
        $("rt-candle-pill").className = "pill mono pill-ok";
        $("rt-candle-pill").textContent = "live";
        $("rt-candle-info").textContent = R.state.candle.info;
        $("rt-log-out").textContent = `Ready! ${R.state.candle.info}`;
        notify(`alien-candle (${which}) live in browser!`);
      } catch (err) {
        $("rt-candle-pill").className = "pill mono pill-err";
        $("rt-candle-pill").textContent = "error";
        $("rt-log-out").textContent = `alien-candle load failed: ${err.message}`;
        notify(`alien-candle failed: ${err.message}`, true);
      }
    };
    $("btn-load-candle-mini")?.addEventListener("click", () => void loadCandle("mini"));
    $("btn-load-candle-smol")?.addEventListener("click", () => void loadCandle("smollm2"));

    $("btn-ai-copy")?.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText($("ai-out-text").value); notify("Copied to clipboard."); }
      catch { notify("Copy failed.", true); }
    });
  }

  function injectProAddons() {
    const body = $("wiz-body");
    if (!body || body.querySelector("[data-pro-addon]")) return;
    const ep = getActiveEp();
    if (!ep) return;
    const step = getActiveStepNum();
    const loc = ep.activeLocale || ep.defaultLocale || "vi-VN";

    const box = document.createElement("div");
    box.setAttribute("data-pro-addon", String(step));
    box.style.marginTop = "1rem";

    if (step === 1) {
      box.innerHTML = `<div class="card">
        <div class="row-between" style="margin-bottom:0.6rem;">
          <div>
            <h3 style="margin:0;">Pro Step 1 — Multi-View Turnaround Sheets, Expressions &amp; 6-Gram Originality Gate</h3>
            <p class="tiny" style="margin:0.15rem 0 0;">Model-agnostic IP sheets (FRONT / 3-4 / SIDE / BACK + 4 Expressions) &amp; <code>book-to-music-pipeline</code> zero-copy check.</p>
          </div>
          <div class="row">
            <button class="btn btn-sm btn-primary" id="pro-ai-bible" type="button">AI Brainstorm Cast (WASM / LLM)</button>
          </div>
        </div>
        ${(ep.characters || []).map((c) => `<div style="margin-bottom:0.85rem;">
          <div class="tiny mono" style="margin-bottom:0.25rem;"><strong>${esc(c.name)}</strong> (${esc(c.role)}) — <code>${esc(c.primaryHex)}</code> / <code>${esc(c.secondaryHex)}</code></div>
          ${P.renderTurnaroundSheetSvg(c)}
          ${P.renderExpressionStripSvg(c)}
        </div>`).join("")}
        <div class="card-subtle" style="margin-top:0.65rem;">
          <label class="field-label" for="pro-orig-src">Originality / Copy-Overlap Check (optional source chapter/reference text)</label>
          <div class="row" style="gap:0.5rem;">
            <input type="text" id="pro-orig-src" placeholder="Paste reference text to verify 0 shared 6-word sequences..." style="flex:1;" />
            <button class="btn btn-sm" id="pro-orig-btn" type="button">Check 6-Gram Overlap</button>
          </div>
          <div class="tiny mono" id="pro-orig-res" style="margin-top:0.35rem;"></div>
        </div>
      </div>`;
      body.appendChild(box);

      $("pro-ai-bible")?.addEventListener("click", async () => {
        const res = await R.generateText(
          "You are a comic IP bible architect. Reply concisely with JSON {setting, characters:[{name,role,primaryHex,secondaryHex,outfit,voiceAnchor,lore}]}.",
          `Series: ${ep.title}. Genre: ${ep.genre}. Primary locale: ${ep.defaultLocale}. Create 1 compelling rival character matching our visual world.`,
          { maxTokens: 280 }
        );
        showAiModal(
          "Step 1 — Alien WASM / LLM Bible Assist",
          res.source === "no-llm-connected" ? "No LLM connected — Copy Prompt or open Runtimes" : res.source,
          res.text || res.prompt
        );
      });
      $("pro-orig-btn")?.addEventListener("click", () => {
        const src = $("pro-orig-src").value;
        const corpus = [ep.arc?.logline || "", ...(ep.panels || []).flatMap((p) => [p.description || "", ...((p.bubbles?.[loc] || []).map((b) => b.text || ""))])].join(" ");
        const ov = P.computeOriginalityOverlap(src, corpus);
        $("pro-orig-res").innerHTML = !ov.checked
          ? "Enter at least 6 words of reference text."
          : ov.sharedCount === 0
            ? `<span class="pill pill-ok">0 shared 6-grams — Original!</span>`
            : `<span class="pill pill-err">${ov.sharedCount} shared 6-gram(s):</span> ${esc(ov.samples.join(" | "))}`;
      });
    } else if (step === 2) {
      const words = (ep.panels || []).reduce((acc, p) => acc + ((p.bubbles?.[loc] || []).map((b) => b.text || "").join(" ").split(/\s+/).filter(Boolean).length), 0);
      const readSec = Math.max(8, Math.round(words * 0.42 + (ep.panels || []).length * 2.5));
      box.innerHTML = `<div class="card">
        <div class="row-between">
          <div>
            <h3 style="margin:0;">Pro Step 2 — Pacing Metrics &amp; AI Arc Options</h3>
            <div class="tiny mono" style="margin-top:0.2rem;">Dialogue Words (${esc(loc)}): <strong>${words}</strong> &middot; Est. Read Time: <strong>${readSec}s</strong> &middot; Panels: <strong>${(ep.panels || []).length}</strong></div>
          </div>
          <button class="btn btn-sm btn-primary" id="pro-ai-arc" type="button">AI Brainstorm Options A/B/C</button>
        </div>
      </div>`;
      body.appendChild(box);
      $("pro-ai-arc")?.addEventListener("click", async () => {
        const res = await R.generateText(
          "You are a comic story editor. Propose 3 crisp alternative story arc twists (Option A, B, C) with cliffhangers.",
          `Title: ${ep.title}. Logline: ${ep.arc?.logline || ""}. Characters: ${(ep.characters || []).map((c) => c.name).join(", ")}.`,
          { maxTokens: 320 }
        );
        showAiModal("Step 2 — AI Arc Branch Generator", res.source === "no-llm-connected" ? "No LLM connected — Copy Prompt or open Runtimes" : res.source, res.text || res.prompt);
      });
    } else if (step === 3) {
      box.innerHTML = `<div class="card">
        <div class="row-between" style="margin-bottom:0.55rem;">
          <div>
            <h3 style="margin:0;">Pro Step 3 — Character Expression &amp; <code>dllm-alien /v1/infill</code> Dialogue Copilot</h3>
            <p class="tiny" style="margin:0.15rem 0 0;">Lock Panel N-1 &amp; Panel N+1 and infill Panel N surgically via Block-Diffusion LLM, or set panel facial expressions.</p>
          </div>
          <button class="btn btn-sm btn-primary" id="pro-dllm-infill" type="button">Run dllm-alien /v1/infill (P2)</button>
        </div>
        <div class="grid-3" style="gap:0.5rem;">
          ${(ep.panels || []).map((p, idx) => `<label class="tiny card-subtle" style="padding:0.45rem 0.6rem;">
            <strong>P${p.panelIndex}</strong> Expression
            <select data-pexpr="${idx}" style="margin-top:0.2rem;">
              ${P.EXPRESSIONS.map((ex) => `<option value="${ex}" ${(p.expression || "determined") === ex ? "selected" : ""}>${ex}</option>`).join("")}
            </select>
          </label>`).join("")}
        </div>
      </div>`;
      body.appendChild(box);
      box.querySelectorAll("[data-pexpr]").forEach((sel) => sel.addEventListener("change", (e) => {
        const p = ep.panels[Number(sel.dataset.pexpr)];
        p.expression = e.target.value;
        saveActiveEp(ep);
        notify(`Panel ${p.panelIndex} expression -> ${e.target.value}`);
      }));
      $("pro-dllm-infill")?.addEventListener("click", async () => {
        const p1 = ep.panels?.[0]?.bubbles?.[loc]?.[0]?.text || "";
        const p3 = ep.panels?.[2]?.bubbles?.[loc]?.[0]?.text || "";
        try {
          const out = await R.runDllmInfill(`Panel 1: ${p1}\nPanel 2: `, `\nPanel 3: ${p3}`);
          showAiModal("Step 3 — dllm-alien /v1/infill Result", out.source, out.text);
        } catch (err) {
          showAiModal("Step 3 — dllm-alien /v1/infill Prompt", "Local dllm-alien server not configured (open Runtimes)", `PREFIX:\nPanel 1: ${p1}\nPanel 2: \n\nSUFFIX:\nPanel 3: ${p3}\n\nNote: ${err.message}`);
        }
      });
    } else if (step === 4) {
      box.innerHTML = `<div class="card">
        <div class="row-between" style="margin-bottom:0.55rem;">
          <div>
            <h3 style="margin:0;">Pro Step 4 — Dynamic Aspect Ratios &amp; <code>bob-alien</code> 3D Camera Blocking</h3>
            <p class="tiny" style="margin:0.15rem 0 0;">Give splash panels taller vertical framing (<code>9:16</code>) or wide cinema shots (<code>16:9</code>), and export 3D blocking JSON.</p>
          </div>
          <button class="btn btn-sm" id="pro-bob-export" type="button">Export bob-alien 3D Blocking JSON</button>
        </div>
        <div class="grid-3" style="gap:0.5rem;">
          ${(ep.panels || []).map((p, idx) => `<label class="tiny card-subtle" style="padding:0.45rem 0.6rem;">
            <strong>P${p.panelIndex}</strong> Aspect Ratio
            <select data-paspect="${idx}" style="margin-top:0.2rem;">
              ${P.ASPECT_RATIOS.map((a) => `<option value="${a.id}" ${(p.aspectRatio || "standard-3:2") === a.id ? "selected" : ""}>${a.label}</option>`).join("")}
            </select>
          </label>`).join("")}
        </div>
      </div>`;
      body.appendChild(box);
      box.querySelectorAll("[data-paspect]").forEach((sel) => sel.addEventListener("change", (e) => {
        ep.panels[Number(sel.dataset.paspect)].aspectRatio = e.target.value;
        saveActiveEp(ep);
        notify(`Panel ${Number(sel.dataset.paspect) + 1} aspect -> ${e.target.value}`);
      }));
      $("pro-bob-export")?.addEventListener("click", () => {
        const blocks = (ep.panels || []).map((p) => R.buildBobAlienBlockingJson(ep, p));
        L.downloadBlob(`${L.slugify(ep.episodeId)}-bob-alien-blocking.json`, new Blob([JSON.stringify(blocks, null, 2)], { type: "application/json" }));
        notify("Downloaded bob-alien 3D camera blocking JSON.");
      });
    } else if (step === 5) {
      const actBtn = body.querySelector(".panel-tabs .btn-primary");
      const pIdx = actBtn ? Number(actBtn.dataset.selp || 1) : 1;
      const panel = ep.panels[pIdx - 1] || ep.panels[0];
      box.innerHTML = `<div class="card">
        <div class="row-between" style="margin-bottom:0.65rem;">
          <div>
            <h3 style="margin:0;">Pro Step 5 — <code>liteca-alien</code> DiT/MMDiT WASM Diffusion + LUT + Inpaint Mask (Panel ${panel.panelIndex})</h3>
            <p class="tiny" style="margin:0.15rem 0 0;">Generate <strong>real 192×192 RGBA artwork directly inside <code>liteca-alien.wasm</code></strong> (0 imports, 325 KB) and upload to Cloudflare R2 CAS in 1 click!</p>
          </div>
        </div>
        <div class="grid-3" style="gap:0.65rem;margin-bottom:0.75rem;">
          <label class="tiny">Backdrop Style
            <select id="pro-bg-style">${P.BACKDROP_STYLES.map((b) => `<option value="${b.id}" ${(panel.layers?.background?.backdropStyle || "cyber-skyline") === b.id ? "selected" : ""}>${b.label}</option>`).join("")}</select>
          </label>
          <label class="tiny">Color-Grading LUT
            <select id="pro-lut">${P.LUT_PRESETS.map((l) => `<option value="${l.id}" ${(panel.lut || ep.lut || "neo-noir-teal") === l.id ? "selected" : ""}>${l.label}</option>`).join("")}</select>
          </label>
          <label class="tiny">Expression
            <select id="pro-s5-expr">${P.EXPRESSIONS.map((ex) => `<option value="${ex}" ${(panel.expression || "determined") === ex ? "selected" : ""}>${ex}</option>`).join("")}</select>
          </label>
        </div>

        <div class="grid-2" style="gap:1rem;">
          <div class="card-subtle">
            <div class="row-between" style="margin-bottom:0.45rem;"><strong>Real <code>liteca-alien.wasm</code> Generator</strong><span class="pill pill-accent mono" id="pro-liteca-stat">idle</span></div>
            <div class="grid-3" style="gap:0.4rem;margin-bottom:0.45rem;">
              <select id="pro-lc-scene" class="mono">
                <option value="synthwave">synthwave</option>
                <option value="sunset">sunset</option>
                <option value="aurora">aurora</option>
                <option value="lighthouse">lighthouse</option>
                <option value="galaxy">galaxy</option>
              </select>
              <select id="pro-lc-mode" class="mono">
                <option value="ab_k1_ttc">ab_k1_ttc</option>
                <option value="liteca_k3_ttc">liteca_k3_ttc</option>
                <option value="seacache">seacache</option>
                <option value="baseline">baseline</option>
              </select>
              <select id="pro-lc-attn" class="mono">
                <option value="relu">SANA ReLU</option>
                <option value="elu">ELU+1</option>
              </select>
            </div>
            <div class="row" style="gap:0.65rem;align-items:center;">
              <canvas id="pro-lc-canvas" width="192" height="192" style="width:144px;height:144px;border-radius:8px;border:1px solid var(--border-strong);background:#060c10;"></canvas>
              <div style="display:flex;flex-direction:column;gap:0.4rem;flex:1;">
                <button class="btn btn-sm btn-primary" id="pro-lc-run" type="button">Run DiT WASM Render</button>
                <button class="btn btn-sm" id="pro-lc-apply" type="button">Apply to P${panel.panelIndex} Background</button>
                <button class="btn btn-sm" id="pro-prompt-btn" type="button">Build Flux / Qwen Prompt</button>
              </div>
            </div>
          </div>

          <div class="card-subtle">
            <div class="row-between" style="margin-bottom:0.45rem;"><strong>Canvas2D Inpaint Mask Painter</strong><button class="btn btn-sm" id="pro-mask-clear" type="button">Clear</button></div>
            <canvas id="pro-mask-canvas" width="320" height="180" style="width:100%;height:144px;border-radius:8px;border:1px dashed var(--amber);background:#081014;cursor:crosshair;touch-action:none;"></canvas>
            <div class="row" style="margin-top:0.45rem;">
              <button class="btn btn-sm btn-primary" id="pro-mask-save" type="button">Save Mask PNG</button>
              <span class="tiny">Paint amber region to mark surgical Layer-2 regen area.</span>
            </div>
          </div>
        </div>
      </div>`;
      body.appendChild(box);

      const liveRefresh = () => {
        const preview = $("s5-preview");
        if (preview) preview.innerHTML = P.renderProPanelSvg(ep, panel, loc, { showSafeZones: ep.layout?.showSafeZones, showMask: true });
      };
      $("pro-bg-style")?.addEventListener("change", (e) => { panel.layers.background.backdropStyle = e.target.value; saveActiveEp(ep); liveRefresh(); });
      $("pro-lut")?.addEventListener("change", (e) => { panel.lut = e.target.value; saveActiveEp(ep); liveRefresh(); });
      $("pro-s5-expr")?.addEventListener("change", (e) => { panel.expression = e.target.value; saveActiveEp(ep); liveRefresh(); });

      $("pro-lc-run")?.addEventListener("click", async () => {
        const statEl = $("pro-liteca-stat");
        if (statEl) statEl.textContent = "rendering...";
        try {
          const t0 = performance.now();
          await R.runLiteCaToCanvas($("pro-lc-canvas"), {
            scene: $("pro-lc-scene").value,
            mode: $("pro-lc-mode").value,
            attn: $("pro-lc-attn").value,
            steps: 8,
            seed: 42 + panel.panelIndex * 7
          });
          if (statEl) statEl.textContent = `${Math.round(performance.now() - t0)} ms`;
          notify("liteca-alien.wasm rendered real 192×192 RGBA artwork!");
        } catch (err) {
          if (statEl) statEl.textContent = "error";
          notify(`liteca-alien error: ${err.message}`, true);
        }
      });

      $("pro-lc-apply")?.addEventListener("click", async () => {
        const c = $("pro-lc-canvas");
        const blob = await new Promise((res) => c.toBlob(res, "image/png"));
        if (!blob) return;
        const wb = getWorkerBase();
        if (wb) {
          try {
            const up = await fetch(`${wb}/v1/studio/assets`, { method: "POST", headers: { "content-type": "image/png" }, body: await blob.arrayBuffer() });
            if (up.ok) {
              const j = await up.json();
              panel.layers.background.assetUrl = `${wb}${j.asset.url}`;
              saveActiveEp(ep);
              liveRefresh();
              notify(`Uploaded liteca-alien PNG to R2 CAS & applied to P${panel.panelIndex}!`);
              return;
            }
          } catch { /* fallback to dataURL */ }
        }
        panel.layers.background.assetUrl = c.toDataURL("image/png");
        saveActiveEp(ep);
        liveRefresh();
        notify(`Applied liteca-alien PNG to P${panel.panelIndex} locally!`);
      });

      $("pro-prompt-btn")?.addEventListener("click", () => {
        const pr = R.buildDiffusionPrompt(ep, panel, "flux");
        showAiModal(`Step 5 — Diffusion Prompt (Panel ${panel.panelIndex})`, "Ready for liteca-alien / Flux / Qwen-Image", JSON.stringify(pr, null, 2));
      });

      // Freehand Mask Painter
      const mc = $("pro-mask-canvas");
      if (mc) {
        const mctx = mc.getContext("2d");
        let drawing = false;
        const paint = (ev) => {
          if (!drawing) return;
          const r = mc.getBoundingClientRect();
          const x = ((ev.clientX - r.left) / r.width) * mc.width;
          const y = ((ev.clientY - r.top) / r.height) * mc.height;
          mctx.fillStyle = "rgba(245, 158, 11, 0.72)";
          mctx.beginPath();
          mctx.arc(x, y, 12, 0, Math.PI * 2);
          mctx.fill();
        };
        mc.addEventListener("pointerdown", (e) => { drawing = true; paint(e); });
        mc.addEventListener("pointermove", paint);
        window.addEventListener("pointerup", () => { drawing = false; });
        $("pro-mask-clear")?.addEventListener("click", () => { mctx.clearRect(0, 0, mc.width, mc.height); panel.inpaintMaskUrl = ""; saveActiveEp(ep); liveRefresh(); });
        $("pro-mask-save")?.addEventListener("click", () => {
          panel.inpaintMaskUrl = mc.toDataURL("image/png");
          saveActiveEp(ep);
          liveRefresh();
          notify(`Saved inpaint mask for Panel ${panel.panelIndex}.`);
        });
      }
    } else if (step === 6) {
      box.innerHTML = `<div class="card">
        <div class="row-between">
          <div>
            <h3 style="margin:0;">Pro Step 6 — AI Translation &amp; Balloon Styling</h3>
            <p class="tiny" style="margin:0.15rem 0 0;">Now supports <strong>spiky Shout starbursts</strong>, <strong>Thought clouds</strong>, <strong>cut-corner Tech HUD</strong>, and <strong>stroked SFX</strong>! Drag sliders above or translate via LLM/WASM.</p>
          </div>
          <button class="btn btn-sm btn-primary" id="pro-ai-trans" type="button">AI Translate Panel (${esc(loc)})</button>
        </div>
      </div>`;
      body.appendChild(box);
      $("pro-ai-trans")?.addEventListener("click", async () => {
        const lines = (ep.panels || []).map((p) => `P${p.panelIndex}: ${(p.bubbles?.[loc] || []).map((b) => `${b.speaker}: ${b.text}`).join(" | ")}`).join("\n");
        const res = await R.generateText(
          "Translate comic dialogue lines accurately keeping character voice, concise punchy pacing, and SFX onomatopoeia.",
          `Source (${loc}):\n${lines}\n\nProvide crisp translations into English (en-US), Japanese (ja-JP), and Korean (ko-KR).`,
          { maxTokens: 420 }
        );
        showAiModal("Step 6 — Multi-Locale Translation Copilot", res.source === "no-llm-connected" ? "No LLM connected — Copy Prompt or open Runtimes" : res.source, res.text || res.prompt);
      });
    } else if (step === 7) {
      box.innerHTML = `<div class="card">
        <div class="row-between" style="margin-bottom:0.75rem;">
          <div>
            <h3 style="margin:0;">Pro Step 7 — High-DPI PNG <code>.CBZ</code>, Print <code>.PDF</code> &amp; <code>9:16</code> Animated Motion Teaser</h3>
            <p class="tiny" style="margin:0.15rem 0 0;">Real reader-ready rasterized PNG comic archives, binary <code>%PDF-1.4</code> print pages, Web Audio SFX teaser playback, <code>.SRT</code>, and <code>.WEBM</code> video recording (<code>book-to-music-pipeline</code> style).</p>
          </div>
        </div>
        <div class="row" style="margin-bottom:0.85rem;">
          <button class="btn btn-sm btn-primary" id="pro-exp-png-cbz" type="button">High-DPI PNG .CBZ (1080px)</button>
          <button class="btn btn-sm btn-primary" id="pro-exp-pdf" type="button">Real Print .PDF (A4)</button>
          <button class="btn btn-sm" id="pro-exp-srt" type="button">Download .SRT Subtitles</button>
          <button class="btn btn-sm" id="pro-play-teaser" type="button">Play 9:16 Teaser + SFX</button>
          <button class="btn btn-sm" id="pro-rec-webm" type="button">Record .WEBM Video</button>
        </div>
        <div class="row" style="gap:1rem;align-items:flex-start;">
          <canvas id="pro-teaser-canvas" width="270" height="480" style="width:200px;height:356px;border-radius:10px;border:1px solid var(--border-strong);background:#060d11;"></canvas>
          <div class="card-subtle" style="flex:1;min-width:220px;">
            <div class="tiny mono" id="pro-teaser-status">Teaser idle — click Play or Record .WEBM</div>
            <p class="tiny" style="margin:0.5rem 0 0;">Uses Canvas2D Ken Burns animation + Web Audio synthesized chimes + browser <code>MediaRecorder</code> VP9/WebM encoding completely client-side with zero cloud render bills.</p>
          </div>
        </div>
      </div>`;
      body.appendChild(box);

      $("pro-exp-png-cbz")?.addEventListener("click", async () => {
        notify("Rasterizing 1080px PNG pages for .CBZ...");
        try {
          const blob = await E.exportRasterPngCbz(ep, loc, P.renderProPanelSvg, L.buildZipBlob, esc);
          L.downloadBlob(`${L.slugify(ep.episodeId)}-${loc}-hq-png.cbz`, blob);
          notify("Downloaded High-DPI PNG .CBZ!");
        } catch (err) {
          notify(`PNG .CBZ error: ${err.message}`, true);
        }
      });
      $("pro-exp-pdf")?.addEventListener("click", async () => {
        notify("Building binary A4 Print .PDF...");
        try {
          const blob = await E.exportPrintPdfBlob(ep, loc, P.renderProPanelSvg);
          L.downloadBlob(`${L.slugify(ep.episodeId)}-${loc}-print.pdf`, blob);
          notify("Downloaded binary Print .PDF!");
        } catch (err) {
          notify(`PDF export error: ${err.message}`, true);
        }
      });
      $("pro-exp-srt")?.addEventListener("click", () => {
        L.downloadBlob(`${L.slugify(ep.episodeId)}-${loc}.srt`, new Blob([E.buildSrt(ep, loc)], { type: "text/plain" }));
        notify("Downloaded .SRT subtitles.");
      });
      $("pro-play-teaser")?.addEventListener("click", () => {
        void E.playTeaserOnCanvas($("pro-teaser-canvas"), ep, loc, P.renderProPanelSvg, {
          recordWebm: false,
          onStatus: (m) => { $("pro-teaser-status").textContent = m; }
        });
      });
      $("pro-rec-webm")?.addEventListener("click", async () => {
        try {
          const blob = await E.playTeaserOnCanvas($("pro-teaser-canvas"), ep, loc, P.renderProPanelSvg, {
            recordWebm: true,
            onStatus: (m) => { $("pro-teaser-status").textContent = m; }
          });
          if (blob) {
            L.downloadBlob(`${L.slugify(ep.episodeId)}-${loc}-9x16.webm`, blob);
            notify("Downloaded 9:16 .WEBM motion teaser!");
          }
        } catch (err) {
          notify(`WebM recording error: ${err.message}`, true);
        }
      });
    }
  }

  function bootAddons() {
    wireRuntimesModal();
    const body = $("wiz-body");
    if (body) {
      const obs = new MutationObserver(() => injectProAddons());
      obs.observe(body, { childList: true });
      injectProAddons();
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootAddons);
  else bootAddons();
})();
