/**
 * AIKit Comic Studio — Admin Console Controller
 * Manages Local Alien Stack health probes, Models Registry CRUD/presets/testing,
 * Step 1–7 pipeline configuration (with Skill assignments), Skills Studio CRUD & prompt preview,
 * Multi-Level Scorecard (3 Levels × 16 Axes) + Continuous OODA Refinement Loop,
 * and Cloudflare R2 (`studio/admin-config.json`, `studio/admin-skills.json`) + localStorage sync.
 */
(function () {
  "use strict";

  const R = window.AlienRuntimes;
  let SK = window.StudioSkills || null;
  let LOOP = window.StudioRefinementLoop || null;
  if (!R) return;

  const lazyScriptPromises = new Map();
  function loadScriptOnce(src) {
    const clean = String(src || "").trim();
    if (!clean || clean.includes("..") || !/^\.\/[a-zA-Z0-9._/-]+\.js$/.test(clean)) {
      return Promise.reject(new Error(`Disallowed lazy script path: ${clean}`));
    }
    if (lazyScriptPromises.has(clean)) return lazyScriptPromises.get(clean);
    const p = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = clean;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        lazyScriptPromises.delete(clean);
        s.remove();
        reject(new Error(`Failed to load ${clean}`));
      };
      document.head.appendChild(s);
    });
    lazyScriptPromises.set(clean, p);
    return p;
  }

  let skillsSyncPromise = null;
  function ensureSkillsLoaded() {
    if (SK && LOOP) return Promise.resolve({ SK, LOOP });
    if (skillsSyncPromise) return skillsSyncPromise;
    skillsSyncPromise = loadScriptOnce("./studio_skills_scorer.js").then(async () => {
      SK = window.StudioSkills || null;
      LOOP = window.StudioRefinementLoop || null;
      if (SK) {
        state.skills = SK.loadSkills();
        const syncedSkills = await SK.syncSkillsFromWorker().catch(() => ({ ok: false, skills: state.skills }));
        if (Array.isArray(syncedSkills.skills)) state.skills = syncedSkills.skills;
        const st = $("skills-sync-status");
        if (st) {
          st.className = syncedSkills.ok ? "pill mono pill-ok" : "pill mono pill-warn";
          st.textContent = syncedSkills.ok ? `R2: ${syncedSkills.source} (${state.skills.length})` : `Local only (${state.skills.length})`;
        }
        renderSkillsGrid();
        renderStepForm();
        renderSkillsPreview();
      }
      return { SK, LOOP };
    }).catch(() => {
      skillsSyncPromise = null;
      return { SK: null, LOOP: null };
    });
    return skillsSyncPromise;
  }

  function ensureCatalogBrowserLoaded() {
    if (window.AdminCatalogBrowser) return Promise.resolve(window.AdminCatalogBrowser);
    return loadScriptOnce("./admin_catalog_browser.js")
      .then(() => window.AdminCatalogBrowser || null)
      .catch(() => null);
  }

  const THEME_KEY = "aikit_comic_studio_theme";
  const EPISODES_KEY = "aikit_comic_studio_episodes_v2";
  const $ = (id) => document.getElementById(id);

  const state = {
    config: R.loadAdminConfig(),
    skills: SK ? SK.loadSkills() : [],
    activeStep: 1,
    editingModelId: null,
    editingSkillId: null,
    modelTierFilter: "all",
    episodes: [],
    activeEpisodeId: "",
    activeScorecard: null
  };

  function esc(raw) {
    return String(raw ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(msg, isErr = false) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.style.borderColor = isErr ? "var(--red)" : "var(--accent)";
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 3400);
  }

  function setBadge(text, cls = "pill mono") {
    const b = $("admin-sync-badge");
    if (!b) return;
    b.className = cls;
    b.textContent = text;
  }

  // ---- Theme ----
  function initTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === "light" || saved === "dark") {
        document.documentElement.setAttribute("data-theme", saved);
      }
    } catch { /* ignore */ }
    $("theme-toggle")?.addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", cur);
      try { localStorage.setItem(THEME_KEY, cur); } catch { /* ignore */ }
    });
  }

  // ---- Accessible ARIA Tabs ----
  function getTabs() {
    return Array.from(document.querySelectorAll('[role="tab"]'));
  }

  function activateTab(tabId, focusTab = false) {
    const tabs = getTabs();
    for (const tab of tabs) {
      const selected = tab.id === tabId;
      tab.setAttribute("aria-selected", selected ? "true" : "false");
      tab.setAttribute("tabindex", selected ? "0" : "-1");
      const panelId = tab.getAttribute("aria-controls");
      const panel = panelId ? $(panelId) : null;
      if (panel) panel.hidden = !selected;
      if (selected && focusTab) tab.focus();
    }
    if (tabId === "tab-json") {
      syncJsonEditor();
      void ensureCatalogBrowserLoaded();
    }
    if (tabId === "tab-skills") void ensureSkillsLoaded().then(() => renderSkillsPreview());
    if (tabId === "tab-steps") void ensureSkillsLoaded();
    if (tabId === "tab-catalog" || tabId === "tab-browser") void ensureCatalogBrowserLoaded();
    if (tabId === "tab-scoring") {
      void ensureSkillsLoaded().then(() => {
        if (!state.episodes.length) void loadEpisodesForScoring();
        else void evaluateActiveEpisode();
      });
    }
  }

  function wireTabs() {
    const tabs = getTabs();
    tabs.forEach((tab, idx) => {
      tab.addEventListener("click", () => activateTab(tab.id));
      tab.addEventListener("keydown", (ev) => {
        let next = -1;
        if (ev.key === "ArrowRight") next = (idx + 1) % tabs.length;
        else if (ev.key === "ArrowLeft") next = (idx - 1 + tabs.length) % tabs.length;
        else if (ev.key === "Home") next = 0;
        else if (ev.key === "End") next = tabs.length - 1;
        if (next >= 0) {
          ev.preventDefault();
          activateTab(tabs[next].id, true);
        }
      });
    });

    window.addEventListener("aikit:catalog-browser-updated", () => renderStepForm());
    // Deep-link support: #step-5, #catalog, #models, #skills, #scoring, #json
    const m = location.hash.match(/^#step-([1-7])$/);
    if (m) {
      state.activeStep = Number(m[1]);
      activateTab("tab-steps");
    } else if (location.hash === "#catalog") {
      activateTab("tab-catalog");
    } else if (location.hash === "#models") {
      activateTab("tab-models");
    } else if (location.hash === "#skills") {
      activateTab("tab-skills");
    } else if (location.hash === "#scoring") {
      activateTab("tab-scoring");
    } else if (location.hash === "#json") {
      activateTab("tab-json");
    }
  }

  // ---- Persistence ----
  async function persistAll(msg = "Saved config to R2 + localStorage.") {
    setBadge("Saving...", "pill mono pill-warn");
    const res = await R.saveAdminConfig(state.config, { syncWorker: true });
    state.config = res.config;
    syncJsonEditor();
    if (res.ok) {
      setBadge(`Synced: ${res.source}`, "pill mono pill-ok");
      showToast(msg);
    } else {
      setBadge("Saved local (R2 offline)", "pill mono pill-warn");
      showToast(`Saved locally; R2 warning: ${res.error}`, true);
    }
  }

  // ---- Tab 1: Local Alien Stack ----
  function fillStackForm() {
    const s = state.config.stack;
    for (const key of Object.keys(s)) {
      const el = $(`st-${key}`);
      if (el) el.value = s[key] || "";
    }
  }

  function stackCardHtml(it) {
    const pillCls = it.state === "ok" ? "pill-ok" : it.state === "warn" ? "pill-warn" : it.state === "err" ? "pill-err" : "";
    const pillTxt = it.state === "ok" ? "ONLINE" : it.state === "warn" ? "REACHABLE" : it.state === "err" ? "OFFLINE" : "IDLE";
    const openLink = /^https?:\/\//.test(it.url) ? `<a class="tiny mono" href="${esc(it.url)}" target="_blank" rel="noopener">Open &rarr;</a>` : "";
    return `<div class="stack-card">
      <div class="row-between">
        <strong style="font-size:0.86rem;">${esc(it.name)}</strong>
        <span class="pill mono ${pillCls}">${pillTxt}</span>
      </div>
      <div class="tiny mono" style="word-break:break-all;">${esc(it.url || "(not configured)")}</div>
      <div class="row-between" style="margin-block-start:auto;">
        <span class="tiny">${esc(it.note || "")}</span>
        ${openLink}
      </div>
    </div>`;
  }

  function renderStackCards(statuses = []) {
    const grid = $("stack-health-grid");
    if (!grid) return;
    if (!statuses.length) {
      const s = state.config.stack;
      const items = [
        { name: "aikit-world-si Worker (R2 + DO + MCP)", url: R.detectWorkerBase() || location.origin, state: "pending", note: "Click Check All Services" },
        { name: "bob-alien Multi-Pass Bridge (:8421)", url: s.bobBridgeUrl || "http://127.0.0.1:8421", state: "pending", note: "3D PNG + SVG lineart" },
        { name: "AlienBrowser Pure-Alien Bridge (:8422)", url: s.alienBrowserUrl || "http://127.0.0.1:8422", state: "pending", note: "Chrome 1P CookieJar" },
        { name: "alien-candle Native Metal 8B (:8081)", url: s.candleServerUrl, state: "pending", note: "Huihui-Qwen3-8B Uncensored Metal" },
        { name: "dllm-alien Native Metal 7B (:8082)", url: s.dllmServerUrl || "http://127.0.0.1:8082", state: "pending", note: "Fast-dLLM-v2-7B Metal" },
        { name: "alien-dllm Workers Swarm", url: s.alienDllmSwarmUrl, state: "pending", note: "DiLoCo + WASM swarm" },
        { name: "bob-alien 3D Showcase", url: s.bobLiveUrl, state: "pending", note: "WebGL2 + B-Rep" },
        { name: "dllm-alien Studio", url: s.dllmStudioUrl, state: "pending", note: "Block-Diffusion UI" },
        { name: "liteca-alien Studio", url: s.litecaStudioUrl, state: "pending", note: "DiT/MMDiT UI" },
        { name: "WASM: aikit-world-si.wasm", url: "./aikit-world-si.wasm", state: "pending", note: "0-import ABI v3" },
        { name: "WASM: alien_candle.wasm", url: s.candleWasmUrl, state: "pending", note: "0-import LLM" },
        { name: "WASM: dllm-alien.wasm", url: s.dllmWasmUrl, state: "pending", note: "0-import 61 KB" },
        { name: "WASM: liteca-alien.wasm", url: s.litecaWasmUrl, state: "pending", note: "0-import 325 KB" }
      ];
      grid.innerHTML = items.map(stackCardHtml).join("");
      return;
    }
    grid.innerHTML = statuses.map(stackCardHtml).join("");
  }

  async function probeJson(url) {
    const t0 = performance.now();
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    return { ms: Math.round(performance.now() - t0), json };
  }

  async function probeReachable(url) {
    const t0 = performance.now();
    await fetch(url, { mode: "no-cors", cache: "no-store" });
    return { ms: Math.round(performance.now() - t0) };
  }

  async function probeWasm(url) {
    const t0 = performance.now();
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    const mod = await WebAssembly.compile(buf);
    return {
      ms: Math.round(performance.now() - t0),
      bytes: buf.byteLength,
      imports: WebAssembly.Module.imports(mod).length
    };
  }

  async function probeAllServices() {
    const s = state.config.stack;
    const wb = R.detectWorkerBase() || location.origin;
    const targets = [
      {
        name: "aikit-world-si Worker (R2 + DO + MCP)",
        url: wb,
        run: async () => {
          const r = await probeJson(`${wb}/v1/studio/episodes`);
          return { state: "ok", note: `${r.json.count ?? 0} episodes · ${r.ms} ms` };
        }
      },
      {
        name: "bob-alien Multi-Pass Bridge (:8421)",
        url: s.bobBridgeUrl || "http://127.0.0.1:8421",
        run: async () => {
          const base = String(s.bobBridgeUrl || "http://127.0.0.1:8421").replace(/\/+$/, "");
          const r = await probeJson(`${base}/health`);
          return {
            state: r.json.bobBinReady ? "ok" : "warn",
            note: `bobBinReady=${Boolean(r.json.bobBinReady)} · ${r.ms} ms`
          };
        }
      },
      {
        name: "AlienBrowser Pure-Alien Bridge (:8422)",
        url: s.alienBrowserUrl || "http://127.0.0.1:8422",
        run: async () => {
          const base = String(s.alienBrowserUrl || "http://127.0.0.1:8422").replace(/\/+$/, "");
          const r = await probeJson(`${base}/health`);
          return {
            state: r.json.alienBrowserBinReady ? "ok" : "warn",
            note: `bin=${Boolean(r.json.alienBrowserBinReady)} · ${r.json.sessionsCount ?? 0} sessions · ${r.ms} ms`
          };
        }
      },
      {
        name: "alien-candle Native Metal 7B (:8081)",
        url: s.candleServerUrl,
        run: async () => {
          const r = await probeJson(`${s.candleServerUrl}/health`);
          const tag = r.json.backend ? `${r.json.model || "ok"} (${r.json.backend} ${r.json.quant || ""})`.trim() : (r.json.model || r.json.status || "ok");
          return { state: r.json.status === "ok" || !r.json.status ? "ok" : "warn", note: `${tag} · ${r.ms} ms` };
        }
      },
      {
        name: "dllm-alien Native Metal 7B (:8082)",
        url: s.dllmServerUrl,
        run: async () => {
          const base = String(s.dllmServerUrl || "").replace(/\/+$/, "");
          const r = await probeJson(`${base}/health`);
          const model = r.json.model_id || r.json.model || "Fast-dLLM-v2-7B";
          const backend = r.json.backend || "metal";
          return { state: "ok", note: `${model} (${backend}) · ${r.ms} ms` };
        }
      },
      {
        name: "alien-dllm Workers Swarm",
        url: s.alienDllmSwarmUrl,
        run: async () => {
          const r = await probeReachable(s.alienDllmSwarmUrl);
          return { state: "ok", note: `Swarm up · ${r.ms} ms` };
        }
      },
      {
        name: "bob-alien 3D Showcase",
        url: s.bobLiveUrl,
        run: async () => {
          const r = await probeReachable(s.bobLiveUrl);
          return { state: "ok", note: `Live · ${r.ms} ms` };
        }
      },
      {
        name: "dllm-alien Studio",
        url: s.dllmStudioUrl,
        run: async () => {
          const r = await probeReachable(s.dllmStudioUrl);
          return { state: "ok", note: `Live · ${r.ms} ms` };
        }
      },
      {
        name: "liteca-alien Studio",
        url: s.litecaStudioUrl,
        run: async () => {
          const r = await probeReachable(s.litecaStudioUrl);
          return { state: "ok", note: `Live · ${r.ms} ms` };
        }
      },
      {
        name: "WASM: aikit-world-si.wasm",
        url: "./aikit-world-si.wasm",
        run: async () => {
          const r = await probeWasm("./aikit-world-si.wasm");
          return { state: "ok", note: `${(r.bytes / 1024).toFixed(1)} KB · ${r.imports} imports · ${r.ms} ms` };
        }
      },
      {
        name: "WASM: alien_candle.wasm",
        url: s.candleWasmUrl,
        run: async () => {
          const r = await probeWasm(s.candleWasmUrl);
          return { state: "ok", note: `${(r.bytes / 1024).toFixed(1)} KB · ${r.imports} imports · ${r.ms} ms` };
        }
      },
      {
        name: "WASM: dllm-alien.wasm",
        url: s.dllmWasmUrl,
        run: async () => {
          const r = await probeWasm(s.dllmWasmUrl);
          return { state: "ok", note: `${(r.bytes / 1024).toFixed(1)} KB · ${r.imports} imports · ${r.ms} ms` };
        }
      },
      {
        name: "WASM: liteca-alien.wasm",
        url: s.litecaWasmUrl,
        run: async () => {
          const r = await probeWasm(s.litecaWasmUrl);
          return { state: "ok", note: `${(r.bytes / 1024).toFixed(1)} KB · ${r.imports} imports · ${r.ms} ms` };
        }
      }
    ];

    const results = await Promise.all(
      targets.map(async (t) => {
        if (!t.url) return { name: t.name, url: "", state: "warn", note: "Not configured" };
        try {
          const info = await t.run();
          return { name: t.name, url: t.url, ...info };
        } catch (err) {
          return { name: t.name, url: t.url, state: "err", note: String(err.message || err) };
        }
      })
    );
    renderStackCards(results);
    const okCount = results.filter((r) => r.state === "ok").length;
    showToast(`Stack probe complete: ${okCount}/${results.length} online.`);
  }

  function fillEnhancerForm() {
    const e = state.config.enhancer || (R.createDefaultEnhancerConfig ? R.createDefaultEnhancerConfig() : {});
    if ($("enh-backend")) $("enh-backend").value = e.backend || "liteca-wasm";
    if ($("enh-targetStyle")) {
      const want = e.targetStyle || "cyberpunk-webtoon-cel";
      const sel = $("enh-targetStyle");
      if (!Array.from(sel.options).some((o) => o.value === want)) {
        const opt = document.createElement("option");
        opt.value = want;
        opt.textContent = want;
        sel.appendChild(opt);
      }
      sel.value = want;
    }
    if ($("enh-denoiseStrength")) $("enh-denoiseStrength").value = String(e.denoiseStrength ?? 0.55);
    if ($("enh-controlnetDepthWeight")) $("enh-controlnetDepthWeight").value = String(e.controlnetDepthWeight ?? 0.85);
    if ($("enh-controlnetLineartWeight")) $("enh-controlnetLineartWeight").value = String(e.controlnetLineartWeight ?? 0.7);
    if ($("enh-ipAdapterFaceWeight")) $("enh-ipAdapterFaceWeight").value = String(e.ipAdapterFaceWeight ?? 0.8);
    if ($("enh-outputWidth")) $("enh-outputWidth").value = String(e.outputWidth ?? 768);
    if ($("enh-outputHeight")) $("enh-outputHeight").value = String(e.outputHeight ?? 1024);
    if ($("enh-enableFaceDetailer")) $("enh-enableFaceDetailer").checked = e.enableFaceDetailer !== false;
    if ($("enh-enableLiblitecaCache")) $("enh-enableLiblitecaCache").checked = e.enableLiblitecaCache !== false;
  }

  function renderAdxQuickstart() {
    const el = $("adx-quickstart-curl");
    if (!el) return;
    const wb = R.detectWorkerBase() || "http://127.0.0.1:8787";
    const bridge = String(state.config.stack?.bobBridgeUrl || "http://127.0.0.1:8421").replace(/\/+$/, "");
    el.textContent = [
      `# 1. Inspect full Agentic DX schema (Stage-3D, Enhancer, Bridge, MCP 26 tools)`,
      `curl -s ${wb}/v1/studio/adx/schema | jq '.version, .routes | keys'`,
      ``,
      `# 2. Fetch Stage-3D Scene IR and compile Panel 1 -> keypoints2d + bob-alien .pipe`,
      `curl -s ${wb}/v1/studio/episodes/cyber-lotus-ep01/stage3d | jq '.stage3d.lightingPreset, .stage3d.camera'`,
      `curl -s -X POST ${wb}/v1/studio/episodes/cyber-lotus-ep01/stage3d/compile -H 'content-type: application/json' -d '{"panelIndex":1}' | jq '.safeBubbleBands, .enhancePlan.pass1GlobalEnhance'`,
      ``,
      `# 3. Render real 3D PNG + SVG lineart via bob-alien Multi-Pass Bridge`,
      `curl -s ${bridge}/health | jq`,
      `curl -s -X POST ${bridge}/v1/render-passes -H 'content-type: application/json' -d '{"panelIndex":1,"width":640,"height":360}' | jq '.ok, .ms, .visibility'`
    ].join("\n");
  }

  function wireStackForm() {
    $("btn-probe-stack")?.addEventListener("click", () => void probeAllServices());
    $("btn-restore-local-stack")?.addEventListener("click", async () => {
      state.config.stack = R.createDefaultAdminConfig().stack;
      fillStackForm();
      renderAdxQuickstart();
      await persistAll("Restored 100% local stack defaults.");
      void probeAllServices();
    });
    $("form-stack-config")?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const form = ev.currentTarget;
      const firstInvalid = form.querySelector(":invalid");
      if (firstInvalid) {
        firstInvalid.setAttribute("aria-invalid", "true");
        firstInvalid.focus();
        return;
      }
      for (const key of Object.keys(state.config.stack)) {
        const el = $(`st-${key}`);
        if (el) state.config.stack[key] = el.value.trim();
      }
      renderAdxQuickstart();
      await persistAll("Stack endpoints saved to R2 + localStorage.");
      void probeAllServices();
    });
    $("form-enhancer-config")?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const rawEnh = {
        backend: $("enh-backend").value,
        targetStyle: $("enh-targetStyle").value,
        denoiseStrength: Number($("enh-denoiseStrength").value),
        controlnetDepthWeight: Number($("enh-controlnetDepthWeight").value),
        controlnetLineartWeight: Number($("enh-controlnetLineartWeight").value),
        ipAdapterFaceWeight: Number($("enh-ipAdapterFaceWeight").value),
        outputWidth: Number($("enh-outputWidth").value),
        outputHeight: Number($("enh-outputHeight").value),
        enableFaceDetailer: $("enh-enableFaceDetailer").checked,
        enableLiblitecaCache: $("enh-enableLiblitecaCache").checked
      };
      state.config.enhancer = R.normalizeEnhancerConfig ? R.normalizeEnhancerConfig(rawEnh) : rawEnh;
      fillEnhancerForm();
      await persistAll("Diffusion Enhancer defaults saved to R2 + localStorage.");
    });
    $("btn-copy-adx-curl")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText($("adx-quickstart-curl").textContent);
        showToast("Copied ADX curl quickstart.");
      } catch {
        showToast("Copy failed.", true);
      }
    });
  }

  // ---- Tab 2: Models Registry & Presets ----
  function formatCtx(n) {
    const v = Number(n) || 0;
    if (v <= 0) return "—";
    if (v >= 1000000) return `${(v / 1000000).toFixed(v % 1000000 === 0 ? 0 : 1)}M`;
    if (v >= 1000) return `${Math.round(v / 1024)}K`;
    return String(v);
  }

  function renderModelsTable() {
    const tbody = $("models-tbody");
    if (!tbody) return;
    const filter = state.modelTierFilter;
    const rows = state.config.models.filter((m) => filter === "all" || (m.tier || "small") === filter);
    tbody.innerHTML = rows.length
      ? rows.map((m) => {
          const tier = m.tier || "small";
          const caps = Array.isArray(m.capabilities) ? m.capabilities : [];
          return `<tr>
            <td>
              <div class="mono" style="font-weight:700;font-size:0.8rem;">${esc(m.id)}</div>
              <div class="tiny">${esc(m.label)}</div>
              <div class="row" style="gap:0.25rem;margin-block-start:0.25rem;">
                <span class="pill mono tier-badge-${esc(tier)}" style="padding:0.06rem 0.38rem;font-size:0.66rem;">${esc(tier)}</span>
                ${m.sizeLabel ? `<span class="pill mono" style="padding:0.06rem 0.38rem;font-size:0.66rem;">${esc(m.sizeLabel)}</span>` : ""}
                ${m.quant ? `<span class="pill mono" style="padding:0.06rem 0.38rem;font-size:0.66rem;">${esc(m.quant)}</span>` : ""}
                ${Number(m.contextWindow) > 0 ? `<span class="pill mono" style="padding:0.06rem 0.38rem;font-size:0.66rem;">ctx ${esc(formatCtx(m.contextWindow))}</span>` : ""}
              </div>
              ${caps.length ? `<div class="tiny mono" style="margin-block-start:0.18rem;color:var(--text-muted);">${esc(caps.join(" · "))}</div>` : ""}
            </td>
            <td>
              <span class="pill mono pill-accent">${esc(m.provider)}</span>
              <div class="tiny mono" style="margin-block-start:0.2rem;">${esc(m.role)}</div>
            </td>
            <td class="mono tiny" style="max-width:220px;word-break:break-all;">${esc(m.endpoint || "—")}<div class="tiny">model: ${esc(m.modelId)}</div></td>
            <td class="mono tiny">T=${esc(m.temperature)}<br/>max=${esc(m.maxTokens)}</td>
            <td>
              <label class="admin-check-row" style="margin:0;">
                <input type="checkbox" data-toggle-model="${esc(m.id)}" ${m.enabled !== false ? "checked" : ""} aria-label="Enable ${esc(m.label)}" />
                <span class="tiny">${m.enabled !== false ? "On" : "Off"}</span>
              </label>
            </td>
            <td>
              <div class="row" style="gap:0.3rem;">
                <button class="btn btn-sm btn-primary" type="button" data-test-model="${esc(m.id)}">Test</button>
                <button class="btn btn-sm" type="button" data-edit-model="${esc(m.id)}">Edit</button>
                <button class="btn btn-sm" type="button" data-del-model="${esc(m.id)}">Del</button>
              </div>
            </td>
          </tr>`;
        }).join("")
      : `<tr><td colspan="6" class="tiny">No models match tier "${esc(filter)}".</td></tr>`;

    tbody.querySelectorAll("[data-toggle-model]").forEach((cb) => {
      cb.addEventListener("change", async () => {
        const m = state.config.models.find((x) => x.id === cb.dataset.toggleModel);
        if (!m) return;
        m.enabled = cb.checked;
        renderModelsTable();
        renderStepForm();
        await persistAll(`Model ${m.id} ${m.enabled ? "enabled" : "disabled"}.`);
      });
    });

    tbody.querySelectorAll("[data-test-model]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.testModel;
        const log = $("model-test-log");
        log.textContent = `Testing ${id}...`;
        try {
          const res = await R.testModel(id);
          log.textContent = `[PASS] ${id} (${res.ms} ms)\n${res.detail}`;
          showToast(`Model ${id} passed (${res.ms} ms).`);
        } catch (err) {
          log.textContent = `[FAIL] ${id}\n${err.message}`;
          showToast(`Model ${id} failed: ${err.message}`, true);
        }
      });
    });

    tbody.querySelectorAll("[data-edit-model]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = state.config.models.find((x) => x.id === btn.dataset.editModel);
        if (!m) return;
        state.editingModelId = m.id;
        $("md-id").value = m.id;
        $("md-label").value = m.label;
        $("md-provider").value = m.provider;
        $("md-role").value = m.role;
        $("md-endpoint").value = m.endpoint || "";
        $("md-modelId").value = m.modelId || "";
        $("md-temp").value = String(m.temperature ?? 0.7);
        $("md-maxTokens").value = String(m.maxTokens ?? 256);
        $("md-sizeLabel").value = m.sizeLabel || "";
        $("md-quant").value = m.quant || "";
        $("md-contextWindow").value = String(m.contextWindow ?? 0);
        $("md-tier").value = m.tier || "small";
        $("md-capabilities").value = (m.capabilities || []).join(", ");
        $("md-enabled").checked = m.enabled !== false;
        $("md-id").focus();
      });
    });

    tbody.querySelectorAll("[data-del-model]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.delModel;
        if (state.config.models.length <= 1) {
          showToast("Keep at least 1 model entry.", true);
          return;
        }
        state.config.models = state.config.models.filter((x) => x.id !== id);
        renderModelsTable();
        renderPresetGallery();
        renderStepForm();
        await persistAll(`Deleted model ${id}.`);
      });
    });
  }

  function renderPresetGallery() {
    const host = $("model-preset-gallery");
    if (!host) return;
    const presets = Array.isArray(R.MODEL_PRESETS) ? R.MODEL_PRESETS : [];
    const badge = $("preset-count-badge");
    if (badge) badge.textContent = `${presets.length} presets`;
    const existingIds = new Set(state.config.models.map((m) => m.id));
    host.innerHTML = presets.map((p) => {
      const added = existingIds.has(p.id);
      return `<div class="preset-card">
        <div class="row-between" style="gap:0.35rem;">
          <strong style="font-size:0.82rem;">${esc(p.label)}</strong>
          <span class="pill mono tier-badge-${esc(p.tier)}" style="padding:0.06rem 0.36rem;font-size:0.65rem;">${esc(p.tier)}</span>
        </div>
        <div class="tiny mono">${esc(p.sizeLabel)} · ${esc(p.quant)} · ctx ${esc(formatCtx(p.contextWindow))}</div>
        <div class="tiny mono" style="color:var(--text-muted);">${esc(p.provider)} · ${esc(p.role)}</div>
        <div class="row-between" style="margin-block-start:auto;padding-block-start:0.25rem;">
          <span class="tiny">${esc((p.capabilities || []).slice(0, 3).join(", "))}</span>
          <button class="btn btn-sm ${added ? "" : "btn-primary"}" type="button" data-add-preset="${esc(p.id)}">${added ? "Re-sync" : "+ Add"}</button>
        </div>
      </div>`;
    }).join("");

    host.querySelectorAll("[data-add-preset]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const preset = presets.find((x) => x.id === btn.dataset.addPreset);
        if (!preset) return;
        const copy = { ...preset, capabilities: [...(preset.capabilities || [])] };
        const idx = state.config.models.findIndex((x) => x.id === copy.id);
        if (idx >= 0) state.config.models[idx] = copy;
        else state.config.models.push(copy);
        renderModelsTable();
        renderPresetGallery();
        renderStepForm();
        await persistAll(`Added preset "${copy.label}".`);
      });
    });
  }

  function clearModelForm() {
    state.editingModelId = null;
    $("form-model-edit")?.reset();
    $("md-enabled").checked = true;
    $("md-tier").value = "small";
    $("md-contextWindow").value = "8192";
    $("md-id-err").textContent = "";
    $("md-id").removeAttribute("aria-invalid");
  }

  function wireModelsForms() {
    document.querySelectorAll("[data-tier-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.modelTierFilter = btn.dataset.tierFilter || "all";
        document.querySelectorAll("[data-tier-filter]").forEach((b) => {
          b.setAttribute("aria-pressed", b === btn ? "true" : "false");
        });
        renderModelsTable();
      });
    });

    $("btn-model-new")?.addEventListener("click", () => {
      clearModelForm();
      $("md-id").focus();
    });
    $("btn-model-clear")?.addEventListener("click", clearModelForm);
    $("md-id")?.addEventListener("input", () => {
      $("md-id-err").textContent = "";
      $("md-id").removeAttribute("aria-invalid");
    });

    $("form-model-edit")?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const rawId = $("md-id").value.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
      if (!rawId) {
        $("md-id-err").textContent = "Model Registry ID is required.";
        $("md-id").setAttribute("aria-invalid", "true");
        $("md-id").focus();
        return;
      }
      const caps = $("md-capabilities").value.split(",").map((x) => x.trim()).filter(Boolean);
      const entry = {
        id: rawId,
        label: $("md-label").value.trim() || rawId,
        provider: $("md-provider").value,
        role: $("md-role").value,
        endpoint: $("md-endpoint").value.trim(),
        modelId: $("md-modelId").value.trim() || rawId,
        temperature: Number($("md-temp").value) || 0,
        maxTokens: Math.trunc(Number($("md-maxTokens").value) || 0),
        sizeLabel: $("md-sizeLabel").value.trim(),
        quant: $("md-quant").value.trim(),
        contextWindow: Math.max(0, Math.trunc(Number($("md-contextWindow").value) || 0)),
        tier: $("md-tier").value || "small",
        capabilities: caps,
        enabled: $("md-enabled").checked
      };
      const idx = state.config.models.findIndex((x) => x.id === (state.editingModelId || rawId));
      if (idx >= 0) state.config.models[idx] = entry;
      else state.config.models.push(entry);
      clearModelForm();
      renderModelsTable();
      renderPresetGallery();
      renderStepForm();
      await persistAll(`Saved model "${entry.id}".`);
    });

    const secCfg = R.loadCfg();
    $("sec-byo-url").value = secCfg.byoUrl || "";
    $("sec-byo-model").value = secCfg.byoModel || "";
    $("sec-byo-key").value = secCfg.byoKey || "";
    $("sec-prefer").value = secCfg.preferEngine || "auto";

    $("form-local-secret")?.addEventListener("submit", (ev) => {
      ev.preventDefault();
      R.saveCfg({
        byoUrl: $("sec-byo-url").value.trim().replace(/\/+$/, ""),
        byoModel: $("sec-byo-model").value.trim(),
        byoKey: $("sec-byo-key").value.trim(),
        preferEngine: $("sec-prefer").value
      });
      showToast("Saved browser-only BYO credentials (localStorage only).");
    });
  }

  // ---- Tab 3: Step 1-7 Configs ----
  function renderStepPills() {
    const host = $("admin-step-pills");
    if (!host) return;
    host.innerHTML = ["1", "2", "3", "4", "5", "6", "7"].map((k) => {
      const sc = state.config.steps[k];
      const active = Number(k) === state.activeStep;
      const skCount = Array.isArray(sc.skillIds) ? sc.skillIds.length : 0;
      return `<button type="button" class="step-pill-btn" data-admin-step="${k}" aria-pressed="${active ? "true" : "false"}">Step ${k}: ${esc(sc.name)} <span class="tiny mono">(${skCount})</span></button>`;
    }).join("");
    host.querySelectorAll("[data-admin-step]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeStep = Number(btn.dataset.adminStep);
        renderStepPills();
        renderStepForm();
      });
    });
  }

  function modelOptionsHtml(selectedId, allowEmpty = false) {
    const opts = allowEmpty ? [`<option value="">(None)</option>`] : [];
    for (const m of state.config.models) {
      opts.push(`<option value="${esc(m.id)}" ${m.id === selectedId ? "selected" : ""}>${esc(m.label)} [${esc(m.provider)}]</option>`);
    }
    return opts.join("");
  }

  function renderStepSpecificFields(k, sc) {
    if (k === "1") {
      return `<div class="grid-3" style="gap:0.65rem;">
        <div class="admin-field">
          <label for="sp-defaultLocale">Default Locale</label>
          <select id="sp-defaultLocale" class="mono">
            ${["vi-VN", "en-US", "ja-JP", "ko-KR"].map((l) => `<option value="${l}" ${sc.defaultLocale === l ? "selected" : ""}>${l}</option>`).join("")}
          </select>
        </div>
        <div class="admin-field">
          <label for="sp-defaultSecurityTier">Security Tier</label>
          <select id="sp-defaultSecurityTier" class="mono">
            ${["org_private", "tee_attested", "public_spot"].map((t) => `<option value="${t}" ${sc.defaultSecurityTier === t ? "selected" : ""}>${t}</option>`).join("")}
          </select>
        </div>
        <label class="admin-check-row" for="sp-originality6GramGate" style="align-self:center;margin-block-start:1rem;">
          <input type="checkbox" id="sp-originality6GramGate" ${sc.originality6GramGate ? "checked" : ""} />
          <span>Enable 6-Gram Originality Gate</span>
        </label>
      </div>`;
    }
    if (k === "2") {
      return `<div class="grid-2" style="gap:0.65rem;">
        <div class="admin-field">
          <label for="sp-branchOptionCount">Branch Option Count</label>
          <input type="number" id="sp-branchOptionCount" min="1" max="6" value="${esc(sc.branchOptionCount)}" />
        </div>
        <div class="admin-field">
          <label for="sp-defaultTensionCurve">Default Tension Curve (comma-sep 0..100)</label>
          <input type="text" id="sp-defaultTensionCurve" class="mono" value="${esc((sc.defaultTensionCurve || []).join(", "))}" />
        </div>
      </div>`;
    }
    if (k === "3") {
      return `<div class="grid-4" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:0.65rem;">
        <div class="admin-field">
          <label for="sp-defaultPanelCount">Default Panels</label>
          <input type="number" id="sp-defaultPanelCount" min="1" max="24" value="${esc(sc.defaultPanelCount)}" />
        </div>
        <div class="admin-field">
          <label for="sp-defaultLens">Default Lens</label>
          <input type="text" id="sp-defaultLens" class="mono" value="${esc(sc.defaultLens)}" />
        </div>
        <div class="admin-field">
          <label for="sp-defaultExpression">Default Expression</label>
          <input type="text" id="sp-defaultExpression" class="mono" value="${esc(sc.defaultExpression)}" />
        </div>
        <div class="admin-field">
          <label for="sp-infillMaxTokens">Infill Max Tokens</label>
          <input type="number" id="sp-infillMaxTokens" min="8" max="512" value="${esc(sc.infillMaxTokens)}" />
        </div>
      </div>`;
    }
    if (k === "4") {
      return `<div class="grid-2" style="gap:0.65rem;">
        <div class="admin-field">
          <label for="sp-defaultLayoutMode">Default Layout Mode</label>
          <select id="sp-defaultLayoutMode" class="mono">
            ${["webtoon", "page", "widescreen", "diagonal"].map((m) => `<option value="${m}" ${sc.defaultLayoutMode === m ? "selected" : ""}>${m}</option>`).join("")}
          </select>
        </div>
        <div class="admin-field">
          <label for="sp-gutterPx">Gutter (px)</label>
          <input type="number" id="sp-gutterPx" min="0" max="64" value="${esc(sc.gutterPx)}" />
        </div>
        <div class="admin-field">
          <label for="sp-defaultAspectRatio">Default Aspect Ratio</label>
          <input type="text" id="sp-defaultAspectRatio" class="mono" value="${esc(sc.defaultAspectRatio)}" />
        </div>
        <div class="admin-field">
          <label for="sp-bobExportSchema">bob-alien Export Schema</label>
          <input type="text" id="sp-bobExportSchema" class="mono" value="${esc(sc.bobExportSchema)}" />
        </div>
      </div>
      <label class="admin-check-row" for="sp-showSafeZones">
        <input type="checkbox" id="sp-showSafeZones" ${sc.showSafeZones ? "checked" : ""} />
        <span>Show speech-bubble safe zones by default</span>
      </label>`;
    }
    if (k === "5") {
      return `<div class="grid-3" style="gap:0.65rem;">
        <div class="admin-field">
          <label for="sp-defaultBackend">Default Render Backend</label>
          <select id="sp-defaultBackend" class="mono">
            ${["svg-vector-native", "nano-banana-3-layered", "qwen-image-layered", "veo3-9x16-teaser", "kling-motion"].map((b) => `<option value="${b}" ${sc.defaultBackend === b ? "selected" : ""}>${b}</option>`).join("")}
          </select>
        </div>
        <div class="admin-field">
          <label for="sp-litecaScene">LiteCa Default Scene</label>
          <select id="sp-litecaScene" class="mono">
            ${["synthwave", "sunset", "aurora", "lighthouse", "galaxy"].map((s) => `<option value="${s}" ${sc.litecaScene === s ? "selected" : ""}>${s}</option>`).join("")}
          </select>
        </div>
        <div class="admin-field">
          <label for="sp-litecaMode">LiteCa Mode</label>
          <select id="sp-litecaMode" class="mono">
            ${["ab_k1_ttc", "liteca_k3_ttc", "seacache", "baseline"].map((m) => `<option value="${m}" ${sc.litecaMode === m ? "selected" : ""}>${m}</option>`).join("")}
          </select>
        </div>
        <div class="admin-field">
          <label for="sp-litecaAttn">LiteCa Attention</label>
          <select id="sp-litecaAttn" class="mono">
            <option value="relu" ${sc.litecaAttn === "relu" ? "selected" : ""}>SANA ReLU</option>
            <option value="elu" ${sc.litecaAttn === "elu" ? "selected" : ""}>ELU+1</option>
          </select>
        </div>
        <div class="admin-field">
          <label for="sp-litecaSteps">LiteCa Steps (1–32)</label>
          <input type="number" id="sp-litecaSteps" min="1" max="32" value="${esc(sc.litecaSteps)}" />
        </div>
        <div class="admin-field">
          <label for="sp-promptPreset">Diffusion Prompt Preset</label>
          <select id="sp-promptPreset" class="mono">
            ${["flux", "sana_sprint", "qwen_image"].map((p) => `<option value="${p}" ${sc.promptPreset === p ? "selected" : ""}>${p}</option>`).join("")}
          </select>
        </div>
        <div class="admin-field">
          <label for="sp-defaultBackdropStyle">Default Backdrop Style</label>
          <input type="text" id="sp-defaultBackdropStyle" class="mono" value="${esc(sc.defaultBackdropStyle)}" />
        </div>
        <div class="admin-field">
          <label for="sp-defaultLut">Default Color-Grading LUT</label>
          <input type="text" id="sp-defaultLut" class="mono" value="${esc(sc.defaultLut)}" />
        </div>
        <label class="admin-check-row" for="sp-uploadToR2Cas" style="align-self:center;margin-block-start:1rem;">
          <input type="checkbox" id="sp-uploadToR2Cas" ${sc.uploadToR2Cas ? "checked" : ""} />
          <span>Upload LiteCa PNG to R2 CAS</span>
        </label>
      </div>`;
    }
    if (k === "6") {
      return `<div class="grid-3" style="gap:0.65rem;">
        <div class="admin-field">
          <label for="sp-targetLocales">Target Locales (comma-sep)</label>
          <input type="text" id="sp-targetLocales" class="mono" value="${esc((sc.targetLocales || []).join(", "))}" />
        </div>
        <div class="admin-field">
          <label for="sp-defaultBubbleStyle">Default Bubble Style</label>
          <select id="sp-defaultBubbleStyle" class="mono">
            ${["ellipse", "shout", "thought", "caption", "tech"].map((b) => `<option value="${b}" ${sc.defaultBubbleStyle === b ? "selected" : ""}>${b}</option>`).join("")}
          </select>
        </div>
        <div class="admin-field">
          <label for="sp-maxBubblesPerLocale">Max Bubbles per Locale</label>
          <input type="number" id="sp-maxBubblesPerLocale" min="1" max="24" value="${esc(sc.maxBubblesPerLocale)}" />
        </div>
      </div>`;
    }
    return `<div class="grid-3" style="gap:0.65rem;">
      <div class="admin-field">
        <label for="sp-minOodaScoreBps">Min OODA Score (bps)</label>
        <input type="number" id="sp-minOodaScoreBps" min="5000" max="10000" value="${esc(sc.minOodaScoreBps)}" />
      </div>
      <div class="admin-field">
        <label for="sp-royaltySplitBps">Royalty Split bps (3 comma-sep)</label>
        <input type="text" id="sp-royaltySplitBps" class="mono" value="${esc((sc.royaltySplitBps || [5000, 3000, 2000]).join(", "))}" />
      </div>
      <div class="admin-field">
        <label for="sp-defaultExportFormat">Default Export Format</label>
        <select id="sp-defaultExportFormat" class="mono">
          ${["webtoon_scroll", "layered_svg", "cbz", "print_pdf", "otio_9x16_teaser"].map((f) => `<option value="${f}" ${sc.defaultExportFormat === f ? "selected" : ""}>${f}</option>`).join("")}
        </select>
      </div>
      <div class="admin-field">
        <label for="sp-pngExportWidthPx">PNG Export Width (px)</label>
        <input type="number" id="sp-pngExportWidthPx" min="360" max="2160" value="${esc(sc.pngExportWidthPx)}" />
      </div>
      <label class="admin-check-row" for="sp-requireOwnerApproval" style="align-self:center;margin-block-start:1rem;">
        <input type="checkbox" id="sp-requireOwnerApproval" ${sc.requireOwnerApproval ? "checked" : ""} />
        <span>Require Owner Approval gate</span>
      </label>
    </div>`;
  }

  function renderStepForm() {
    const form = $("form-step-config");
    if (!form) return;
    const k = String(state.activeStep);
    const sc = state.config.steps[k];
    const assigned = new Set(Array.isArray(sc.skillIds) ? sc.skillIds : []);
    const skillsChecksHtml = state.skills.map((s) => `<label class="admin-check-row" style="margin:0;">
      <input type="checkbox" data-step-skill="${esc(s.id)}" ${assigned.has(s.id) ? "checked" : ""} />
      <span><strong>${esc(s.name)}</strong> <code class="tiny">${esc(s.id)}</code></span>
    </label>`).join("");

    const cat = window.AdminCatalogBrowser?.getCatalog?.() || R.loadContentCatalog?.() || null;
    const sessList = window.AdminCatalogBrowser?.getSessions?.() || [];
    const ctOpts = [`<option value="">(All / Default)</option>`].concat((cat?.contentTypes || []).map((c) => `<option value="${esc(c.id)}" ${sc.contentTypeId === c.id ? "selected" : ""}>${esc(c.label)}</option>`)).join("");
    const chOpts = [`<option value="">(All / Default)</option>`].concat((cat?.channels || []).map((c) => `<option value="${esc(c.id)}" ${sc.channelId === c.id ? "selected" : ""}>${esc(c.label)}</option>`)).join("");
    const ssOpts = [`<option value="">(None / Local LLM)</option>`].concat(sessList.map((s) => `<option value="${esc(s.sessionId)}" ${sc.browserSessionId === s.sessionId ? "selected" : ""}>${esc(s.label)} [${esc(s.origin)}]</option>`)).join("");

    form.innerHTML = `<fieldset class="admin-fieldset" style="margin:0;">
      <legend id="step-form-heading">Step ${k}: ${esc(sc.name)}</legend>
      <label class="admin-check-row" for="sp-enabled">
        <input type="checkbox" id="sp-enabled" ${sc.enabled !== false ? "checked" : ""} />
        <span>Step enabled in Wizard Copilot</span>
      </label>
      <div class="grid-3" style="gap:0.65rem;margin-block-end:0.65rem;">
        <div class="admin-field">
          <label for="sp-contentTypeId">Content Type</label>
          <select id="sp-contentTypeId" class="mono">${ctOpts}</select>
        </div>
        <div class="admin-field">
          <label for="sp-channelId">Target Channel</label>
          <select id="sp-channelId" class="mono">${chOpts}</select>
        </div>
        <div class="admin-field">
          <label for="sp-browserSessionId">Chrome Session (AlienBrowser)</label>
          <select id="sp-browserSessionId" class="mono">${ssOpts}</select>
        </div>
        <div class="admin-field">
          <label for="sp-scriptMode">Browser Scripting Mode</label>
          <select id="sp-scriptMode" class="mono">
            <option value="review" ${(sc.scriptMode || "review") === "review" ? "selected" : ""}>Review in Scripting Window first</option>
            <option value="auto" ${sc.scriptMode === "auto" ? "selected" : ""}>Auto-run in visible Scripting Window</option>
          </select>
        </div>
      </div>
      <div class="row" style="justify-content:flex-end;margin-block-end:0.65rem;">
        <button class="btn btn-sm" type="button" id="btn-step-open-scripting">Open Scripting Window</button>
      </div>
      <div class="grid-2" style="gap:0.75rem;">
        <div class="admin-field">
          <label for="sp-modelId">Primary Model / Runtime</label>
          <select id="sp-modelId" class="mono">${modelOptionsHtml(sc.modelId, false)}</select>
        </div>
        <div class="admin-field">
          <label for="sp-fallbackModelId">Fallback Model / Runtime</label>
          <select id="sp-fallbackModelId" class="mono">${modelOptionsHtml(sc.fallbackModelId, true)}</select>
        </div>
        <div class="admin-field">
          <label for="sp-temperature">Temperature (0–2)</label>
          <input type="number" id="sp-temperature" min="0" max="2" step="0.05" value="${esc(sc.temperature)}" />
        </div>
        <div class="admin-field">
          <label for="sp-maxTokens">Max Tokens (0–8192)</label>
          <input type="number" id="sp-maxTokens" min="0" max="8192" step="16" value="${esc(sc.maxTokens)}" />
        </div>
      </div>
      <div class="admin-field">
        <label for="sp-systemPrompt">System Prompt (for LLM steps)</label>
        <textarea id="sp-systemPrompt" style="min-height:86px;">${esc(sc.systemPrompt || "")}</textarea>
      </div>
      <div class="admin-field">
        <div class="row-between">
          <label style="margin:0;">Assigned Studio Skills (injected automatically into Step ${k} prompt)</label>
          <button class="btn btn-sm" type="button" id="btn-step-open-skills">Edit Skills &rarr;</button>
        </div>
        <div class="card-subtle checkbox-grid" style="margin-block-start:0.35rem;padding:0.65rem;">${skillsChecksHtml || `<span class="tiny">No skills loaded.</span>`}</div>
      </div>
      <hr style="border:0;border-top:1px solid var(--border);margin:0.85rem 0;" />
      ${renderStepSpecificFields(k, sc)}
      <div class="row" style="justify-content:flex-end;margin-block-start:0.85rem;">
        <button class="btn btn-primary" type="submit">Save Step ${k} Config</button>
      </div>
    </fieldset>`;

    $("btn-step-open-skills")?.addEventListener("click", () => activateTab("tab-skills"));
    $("btn-step-open-scripting")?.addEventListener("click", async () => {
      const base = String(cfg.stack?.alienBrowserUrl || "http://127.0.0.1:8422").replace(/\/+$/, "");
      const mode = $("sp-scriptMode")?.value || "review";
      const modelId = $("sp-modelId")?.value || "";
      const m = (cfg.models || []).find((x) => x.id === modelId);
      const preset = m?.provider === "alien-browser-session" && m.modelId !== "alien-browser-v1" ? m.modelId : "chatgpt-web";
      try {
        const res = await fetch(`${base}/v1/browser/script-run`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            servicePreset: preset,
            sessionId: $("sp-browserSessionId")?.value || "",
            contentTypeId: $("sp-contentTypeId")?.value || "",
            stepTitle: `Step ${k}: ${sc.name}`,
            systemPrompt: $("sp-systemPrompt")?.value || "",
            userPrompt: `Test scripting window for Step ${k} (${sc.name}).`,
            mode
          })
        });
        const j = await res.json();
        toast(res.ok ? `Scripting Window opened (${j.run?.runId || "ok"})` : (j.error || `HTTP ${res.status}`), !res.ok);
      } catch (e) {
        toast(`AlienBrowser bridge unreachable: ${e.message}`, true);
      }
    });

    form.onsubmit = async (ev) => {
      ev.preventDefault();
      sc.enabled = $("sp-enabled").checked;
      sc.modelId = $("sp-modelId").value;
      sc.fallbackModelId = $("sp-fallbackModelId").value;
      sc.contentTypeId = $("sp-contentTypeId")?.value || "";
      sc.channelId = $("sp-channelId")?.value || "";
      sc.browserSessionId = $("sp-browserSessionId")?.value || "";
      sc.scriptMode = $("sp-scriptMode")?.value || "review";
      sc.temperature = Number($("sp-temperature").value) || 0;
      sc.maxTokens = Math.trunc(Number($("sp-maxTokens").value) || 0);
      sc.systemPrompt = $("sp-systemPrompt").value;
      sc.skillIds = Array.from(form.querySelectorAll("[data-step-skill]:checked")).map((cb) => cb.dataset.stepSkill).slice(0, 8);
      if (k === "1") {
        sc.defaultLocale = $("sp-defaultLocale").value;
        sc.defaultSecurityTier = $("sp-defaultSecurityTier").value;
        sc.originality6GramGate = $("sp-originality6GramGate").checked;
      } else if (k === "2") {
        sc.branchOptionCount = Math.trunc(Number($("sp-branchOptionCount").value) || 3);
        sc.defaultTensionCurve = $("sp-defaultTensionCurve").value.split(",").map((x) => Number(x.trim())).filter((n) => Number.isFinite(n));
      } else if (k === "3") {
        sc.defaultPanelCount = Math.trunc(Number($("sp-defaultPanelCount").value) || 6);
        sc.defaultLens = $("sp-defaultLens").value.trim();
        sc.defaultExpression = $("sp-defaultExpression").value.trim();
        sc.infillMaxTokens = Math.trunc(Number($("sp-infillMaxTokens").value) || 48);
      } else if (k === "4") {
        sc.defaultLayoutMode = $("sp-defaultLayoutMode").value;
        sc.gutterPx = Math.trunc(Number($("sp-gutterPx").value) || 16);
        sc.defaultAspectRatio = $("sp-defaultAspectRatio").value.trim();
        sc.bobExportSchema = $("sp-bobExportSchema").value.trim();
        sc.showSafeZones = $("sp-showSafeZones").checked;
      } else if (k === "5") {
        sc.defaultBackend = $("sp-defaultBackend").value;
        sc.litecaScene = $("sp-litecaScene").value;
        sc.litecaMode = $("sp-litecaMode").value;
        sc.litecaAttn = $("sp-litecaAttn").value;
        sc.litecaSteps = Math.trunc(Number($("sp-litecaSteps").value) || 8);
        sc.promptPreset = $("sp-promptPreset").value;
        sc.defaultBackdropStyle = $("sp-defaultBackdropStyle").value.trim();
        sc.defaultLut = $("sp-defaultLut").value.trim();
        sc.uploadToR2Cas = $("sp-uploadToR2Cas").checked;
      } else if (k === "6") {
        sc.targetLocales = $("sp-targetLocales").value.split(",").map((x) => x.trim()).filter(Boolean);
        sc.defaultBubbleStyle = $("sp-defaultBubbleStyle").value;
        sc.maxBubblesPerLocale = Math.trunc(Number($("sp-maxBubblesPerLocale").value) || 12);
      } else if (k === "7") {
        sc.minOodaScoreBps = Math.trunc(Number($("sp-minOodaScoreBps").value) || 8400);
        sc.royaltySplitBps = $("sp-royaltySplitBps").value.split(",").map((x) => Math.trunc(Number(x.trim()) || 0)).slice(0, 3);
        sc.defaultExportFormat = $("sp-defaultExportFormat").value;
        sc.pngExportWidthPx = Math.trunc(Number($("sp-pngExportWidthPx").value) || 1080);
        sc.requireOwnerApproval = $("sp-requireOwnerApproval").checked;
      }
      renderStepPills();
      renderSkillsPreview();
      await persistAll(`Saved Step ${k} (${sc.name}) config to R2 + localStorage.`);
    };
  }

  // ---- Tab 4: Skills Studio ----
  function renderSkillStepChecks(selectedSteps = [1]) {
    const host = $("sk-steps-checks");
    if (!host) return;
    const set = new Set(selectedSteps.map(Number));
    host.innerHTML = [1, 2, 3, 4, 5, 6, 7].map((s) => `<label class="admin-check-row" style="margin:0;">
      <input type="checkbox" data-sk-step="${s}" ${set.has(s) ? "checked" : ""} />
      <span>Step ${s}</span>
    </label>`).join("");
  }

  function renderSkillsGrid() {
    const grid = $("skills-list-grid");
    if (!grid) return;
    grid.innerHTML = state.skills.map((s) => `<div class="skill-card ${state.editingSkillId === s.id ? "active" : ""}">
      <div class="row-between" style="gap:0.35rem;">
        <strong style="font-size:0.84rem;">${esc(s.name)}</strong>
        <label class="admin-check-row" style="margin:0;">
          <input type="checkbox" data-toggle-skill="${esc(s.id)}" ${s.enabled !== false ? "checked" : ""} aria-label="Toggle ${esc(s.name)}" />
          <span class="tiny">${s.enabled !== false ? "On" : "Off"}</span>
        </label>
      </div>
      <div class="row" style="gap:0.25rem;">
        <span class="pill mono pill-accent" style="padding:0.06rem 0.38rem;font-size:0.65rem;">${esc(s.category)}</span>
        <span class="pill mono" style="padding:0.06rem 0.38rem;font-size:0.65rem;">p=${esc(s.priority)}</span>
        <span class="pill mono" style="padding:0.06rem 0.38rem;font-size:0.65rem;">S${esc((s.steps || []).join(","))}</span>
        <span class="tiny mono">v${esc(s.version)}</span>
      </div>
      <div class="tiny" style="color:var(--text-muted);">${esc(s.description)}</div>
      <div class="row-between" style="margin-block-start:auto;padding-block-start:0.25rem;">
        <code class="tiny">${esc(s.id)}</code>
        <button class="btn btn-sm" type="button" data-edit-skill="${esc(s.id)}">Edit</button>
      </div>
    </div>`).join("");

    grid.querySelectorAll("[data-toggle-skill]").forEach((cb) => {
      cb.addEventListener("change", async () => {
        const s = state.skills.find((x) => x.id === cb.dataset.toggleSkill);
        if (!s) return;
        s.enabled = cb.checked;
        await persistSkills(`Skill ${s.id} ${s.enabled ? "enabled" : "disabled"}.`);
      });
    });
    grid.querySelectorAll("[data-edit-skill]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const s = state.skills.find((x) => x.id === btn.dataset.editSkill);
        if (!s) return;
        fillSkillForm(s);
        renderSkillsGrid();
      });
    });
  }

  function fillSkillForm(s) {
    state.editingSkillId = s.id;
    $("sk-id").value = s.id;
    $("sk-name").value = s.name;
    $("sk-category").value = s.category || "general";
    $("sk-version").value = s.version || "1.0.0";
    $("sk-priority").value = String(s.priority ?? 50);
    $("sk-enabled").checked = s.enabled !== false;
    $("sk-description").value = s.description || "";
    $("sk-systemDirectives").value = s.systemDirectives || "";
    $("sk-rubric").value = (s.rubric || []).join("\n");
    $("sk-constraints").value = (s.constraints || []).join("\n");
    $("sk-outputFormat").value = s.outputFormat || "";
    renderSkillStepChecks(s.steps || [1]);
    $("sk-id-err").textContent = "";
    $("sk-id").removeAttribute("aria-invalid");
  }

  function clearSkillForm() {
    state.editingSkillId = null;
    $("form-skill-edit")?.reset();
    $("sk-version").value = "1.0.0";
    $("sk-priority").value = "80";
    $("sk-enabled").checked = true;
    renderSkillStepChecks([1]);
    $("sk-id-err").textContent = "";
    $("sk-id").removeAttribute("aria-invalid");
  }

  function renderSkillsPreview() {
    const out = $("sk-compiled-preview");
    const sel = $("sk-preview-step");
    if (!out || !sel || !SK) return;
    const stepNum = Number(sel.value) || 1;
    const stepCfg = state.config.steps[String(stepNum)] || {};
    const compiled = SK.compileStepSkillsPrompt(stepNum, stepCfg.skillIds, state.skills);
    out.textContent = compiled || `(No enabled skills assigned to Step ${stepNum}. Assign skills in Tab 3 or enable a skill above.)`;
  }

  async function persistSkills(msg) {
    if (!SK) return;
    const st = $("skills-sync-status");
    if (st) { st.className = "pill mono pill-warn"; st.textContent = "Saving..."; }
    const res = await SK.saveSkills(state.skills, { syncWorker: true });
    state.skills = res.skills;
    renderSkillsGrid();
    renderStepForm();
    renderSkillsPreview();
    if (res.ok) {
      if (st) { st.className = "pill mono pill-ok"; st.textContent = `Synced: ${res.source} (${state.skills.length})`; }
      showToast(msg || "Skills saved to R2 + localStorage.");
    } else {
      if (st) { st.className = "pill mono pill-warn"; st.textContent = `Local only (${state.skills.length})`; }
      showToast(`Skills saved locally; R2 warning: ${res.error}`, true);
    }
  }

  function wireSkillsStudio() {
    renderSkillStepChecks([1]);
    $("sk-preview-step")?.addEventListener("change", renderSkillsPreview);
    $("btn-skill-new")?.addEventListener("click", () => { clearSkillForm(); renderSkillsGrid(); $("sk-id").focus(); });
    $("btn-skill-clear")?.addEventListener("click", () => { clearSkillForm(); renderSkillsGrid(); });
    $("sk-id")?.addEventListener("input", () => {
      $("sk-id-err").textContent = "";
      $("sk-id").removeAttribute("aria-invalid");
    });

    $("btn-skills-pull")?.addEventListener("click", async () => {
      if (!SK) return;
      const res = await SK.syncSkillsFromWorker();
      state.skills = res.skills;
      renderSkillsGrid();
      renderStepForm();
      renderSkillsPreview();
      const st = $("skills-sync-status");
      if (st) {
        st.className = res.ok ? "pill mono pill-ok" : "pill mono pill-warn";
        st.textContent = res.ok ? `R2: ${res.source} (${state.skills.length})` : `Local only (${state.skills.length})`;
      }
      showToast(res.ok ? `Synced ${state.skills.length} skills from ${res.source}.` : `Offline fallback: ${res.error}`, !res.ok);
    });

    $("btn-skills-reset")?.addEventListener("click", async () => {
      if (!SK) return;
      const res = await SK.resetSkills();
      state.skills = res.skills;
      clearSkillForm();
      renderSkillsGrid();
      renderStepForm();
      renderSkillsPreview();
      showToast(`Reset ${state.skills.length} default skills (${res.source}).`);
    });

    $("btn-skill-delete")?.addEventListener("click", async () => {
      const id = state.editingSkillId || $("sk-id").value.trim();
      if (!id) return;
      if (state.skills.length <= 1) {
        showToast("Keep at least 1 skill.", true);
        return;
      }
      state.skills = state.skills.filter((x) => x.id !== id);
      clearSkillForm();
      await persistSkills(`Deleted skill "${id}".`);
    });

    $("form-skill-edit")?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (!SK) return;
      const rawId = $("sk-id").value.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
      if (!rawId) {
        $("sk-id-err").textContent = "Skill Slug ID is required.";
        $("sk-id").setAttribute("aria-invalid", "true");
        $("sk-id").focus();
        return;
      }
      const steps = Array.from(document.querySelectorAll("[data-sk-step]:checked")).map((cb) => Number(cb.dataset.skStep));
      const entry = SK.normalizeSkill({
        id: rawId,
        name: $("sk-name").value.trim() || rawId,
        category: $("sk-category").value,
        version: $("sk-version").value.trim() || "1.0.0",
        priority: Number($("sk-priority").value) || 50,
        enabled: $("sk-enabled").checked,
        steps: steps.length ? steps : [1],
        description: $("sk-description").value.trim(),
        systemDirectives: $("sk-systemDirectives").value.trim(),
        rubric: $("sk-rubric").value,
        constraints: $("sk-constraints").value,
        outputFormat: $("sk-outputFormat").value.trim()
      });
      const idx = state.skills.findIndex((x) => x.id === (state.editingSkillId || rawId));
      if (idx >= 0) state.skills[idx] = entry;
      else state.skills.push(entry);
      state.editingSkillId = entry.id;
      await persistSkills(`Saved skill "${entry.id}".`);
    });
  }

  // ---- Tab 5: Scoring & Continuous Loop ----
  function fillLoopConfigForm() {
    const lp = state.config.loop || R.createDefaultLoopConfig();
    if ($("lp-targetScoreBps")) $("lp-targetScoreBps").value = String(lp.targetScoreBps ?? 9400);
    if ($("lp-maxIterations")) $("lp-maxIterations").value = String(lp.maxIterations ?? 10);
    if ($("lp-intervalMs")) $("lp-intervalMs").value = String(lp.intervalMs ?? 1500);
    if ($("lp-continuous")) $("lp-continuous").checked = Boolean(lp.continuous);
    if ($("lp-strictRatchet")) $("lp-strictRatchet").checked = lp.strictRatchet !== false;
    if ($("lp-autoApplyLlm")) $("lp-autoApplyLlm").checked = lp.autoApplyLlm !== false;
    if ($("lp-autoRenderLiteCa")) $("lp-autoRenderLiteCa").checked = lp.autoRenderLiteCa !== false;
  }

  function readLoopFormConfig() {
    return {
      targetScoreBps: Math.max(5000, Math.min(10000, Math.trunc(Number($("lp-targetScoreBps").value) || 9400))),
      maxIterations: Math.max(1, Math.min(100, Math.trunc(Number($("lp-maxIterations").value) || 10))),
      intervalMs: Math.max(300, Math.min(60000, Math.trunc(Number($("lp-intervalMs").value) || 1500))),
      continuous: $("lp-continuous").checked,
      strictRatchet: $("lp-strictRatchet").checked,
      autoApplyLlm: $("lp-autoApplyLlm").checked,
      autoRenderLiteCa: $("lp-autoRenderLiteCa").checked
    };
  }

  async function loadEpisodesForScoring() {
    const sel = $("sc-episode-select");
    if (!sel) return;
    let eps = [];
    const wb = R.detectWorkerBase();
    if (wb) {
      try {
        const res = await fetch(`${wb}/v1/studio/episodes`, { cache: "no-store" });
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json.episodes)) eps = json.episodes;
        }
      } catch { /* fallback below */ }
    }
    if (!eps.length) {
      try {
        const local = JSON.parse(localStorage.getItem(EPISODES_KEY) || "[]");
        if (Array.isArray(local)) eps = local;
      } catch { /* ignore */ }
    }
    state.episodes = eps;
    sel.innerHTML = eps.length
      ? eps.map((e) => `<option value="${esc(e.episodeId)}">${esc(e.title || e.episodeId)} (${esc(e.episodeId)})</option>`).join("")
      : `<option value="">(No episodes found)</option>`;
    if (eps.length && (!state.activeEpisodeId || !eps.some((e) => e.episodeId === state.activeEpisodeId))) {
      state.activeEpisodeId = eps[0].episodeId;
    }
    if (state.activeEpisodeId) sel.value = state.activeEpisodeId;
    if (state.activeEpisodeId) await evaluateActiveEpisode();
  }

  async function evaluateActiveEpisode() {
    if (!SK) return;
    const epId = $("sc-episode-select")?.value || state.activeEpisodeId;
    if (!epId) {
      $("sc-scorecard-host").innerHTML = SK.renderScorecardHtml(null);
      return;
    }
    state.activeEpisodeId = epId;
    const localEp = state.episodes.find((e) => e.episodeId === epId) || null;
    try {
      const sc = await SK.fetchScorecard(epId, localEp);
      state.activeScorecard = sc;
      $("sc-scorecard-host").innerHTML = SK.renderScorecardHtml(sc);
    } catch (err) {
      $("sc-scorecard-host").innerHTML = `<div class="card-subtle tiny" style="color:var(--red);">Scorecard error: ${esc(err.message)}</div>`;
    }
  }

  function renderLoopHistory(snap) {
    const pill = $("lp-status-pill");
    if (pill) {
      const st = (snap.status || "idle").toUpperCase();
      pill.textContent = `${st} · #${snap.iteration || 0}`;
      pill.className = "pill mono " + (
        snap.status === "running" || snap.status === "monitoring" ? "pill-accent"
          : snap.status === "completed" ? "pill-ok"
            : snap.status === "paused" ? "pill-warn"
              : ""
      );
    }
    if (snap.lastScorecard && SK) {
      state.activeScorecard = snap.lastScorecard;
      $("sc-scorecard-host").innerHTML = SK.renderScorecardHtml(snap.lastScorecard);
    }
    const tbody = $("lp-history-tbody");
    if (!tbody) return;
    const hist = snap.history || [];
    tbody.innerHTML = hist.length
      ? hist.map((h) => {
          const deltaTxt = `${h.deltaBps >= 0 ? "+" : ""}${h.deltaBps}`;
          const deltaColor = h.deltaBps > 0 ? "var(--green)" : h.deltaBps < 0 ? "var(--red)" : "var(--text-muted)";
          return `<tr>
            <td class="mono">#${esc(h.iter)}</td>
            <td class="mono tiny">${esc(h.time)}</td>
            <td class="mono tiny">${esc(h.targetAxis)}</td>
            <td class="mono">${esc(h.beforeBps)}</td>
            <td class="mono">${esc(h.afterBps)}</td>
            <td class="mono" style="color:${deltaColor};font-weight:700;">${esc(deltaTxt)}</td>
            <td><span class="pill mono ${h.accepted ? "pill-ok" : "pill-warn"}" style="padding:0.06rem 0.4rem;font-size:0.66rem;">${h.accepted ? "ACCEPTED" : "REJECTED"}</span> <span class="tiny">${esc(h.reason)}</span></td>
            <td class="tiny">${esc((h.changes || []).join("; ") || "—")}</td>
          </tr>`;
        }).join("")
      : `<tr><td colspan="8" class="tiny">No loop iterations run yet.</td></tr>`;
  }

  function wireScoringAndLoop() {
    fillLoopConfigForm();
    $("sc-episode-select")?.addEventListener("change", () => void evaluateActiveEpisode());
    $("btn-sc-refresh-eps")?.addEventListener("click", () => void loadEpisodesForScoring());
    $("btn-sc-evaluate")?.addEventListener("click", () => void evaluateActiveEpisode());

    $("form-loop-config")?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      state.config.loop = readLoopFormConfig();
      await persistAll("Loop settings saved to R2 + localStorage.");
    });

    $("btn-lp-start")?.addEventListener("click", () => {
      if (!LOOP) return;
      const epId = $("sc-episode-select")?.value || state.activeEpisodeId;
      if (!epId) { showToast("Select an episode first.", true); return; }
      const cfg = readLoopFormConfig();
      state.config.loop = cfg;
      LOOP.start({
        episodeId: epId,
        ...cfg,
        initialScorecard: state.activeScorecard,
        onUpdate: (snap) => {
          renderLoopHistory(snap);
          if (snap.error) showToast(`Loop error: ${snap.error}`, true);
        },
        onComplete: (snap) => {
          renderLoopHistory(snap);
          showToast(`Refinement loop finished (${snap.lastScorecard?.compositeBps ?? "—"} bps).`);
        }
      });
    });

    $("btn-lp-pause")?.addEventListener("click", () => { if (LOOP) renderLoopHistory(LOOP.pause()); });
    $("btn-lp-resume")?.addEventListener("click", () => { if (LOOP) renderLoopHistory(LOOP.resume()); });
    $("btn-lp-stop")?.addEventListener("click", () => { if (LOOP) renderLoopHistory(LOOP.stop()); });
    $("btn-lp-clear")?.addEventListener("click", () => { if (LOOP) renderLoopHistory(LOOP.clearHistory()); });

    $("btn-lp-step-once")?.addEventListener("click", async () => {
      if (!LOOP) return;
      const epId = $("sc-episode-select")?.value || state.activeEpisodeId;
      if (!epId) { showToast("Select an episode first.", true); return; }
      const targetAxis = $("lp-targetAxis")?.value || undefined;
      try {
        const res = await LOOP.stepOnce({
          episodeId: epId,
          targetAxis,
          strictRatchet: $("lp-strictRatchet").checked
        });
        renderLoopHistory(LOOP.getState());
        showToast(`Step ${res.accepted ? "accepted" : "rejected"}: ${res.deltaBps >= 0 ? "+" : ""}${res.deltaBps} bps (${res.reason}).`, !res.accepted);
      } catch (err) {
        showToast(`Step once failed: ${err.message}`, true);
      }
    });
  }

  // ---- Tab 6: JSON & R2 Sync ----
  function syncJsonEditor() {
    const ed = $("admin-json-editor");
    if (ed) ed.value = JSON.stringify(state.config, null, 2);
  }

  function wireJsonControls() {
    $("btn-json-pull")?.addEventListener("click", async () => {
      const res = await R.syncAdminConfigFromWorker();
      state.config = res.config;
      refreshAll();
      $("json-sync-status").textContent = res.ok ? `Synced from ${res.source} at ${new Date().toLocaleTimeString()}` : `Offline fallback: ${res.error}`;
      showToast(res.ok ? `Synced config from ${res.source}.` : `Sync failed: ${res.error}`, !res.ok);
    });
    $("btn-json-push")?.addEventListener("click", async () => {
      try {
        const parsed = JSON.parse($("admin-json-editor").value);
        state.config = parsed;
        await persistAll("Applied JSON and pushed to R2.");
        refreshAll();
        $("json-sync-status").textContent = `Pushed at ${new Date().toLocaleTimeString()}`;
      } catch (err) {
        $("json-sync-status").textContent = `Invalid JSON: ${err.message}`;
        showToast(`Invalid JSON: ${err.message}`, true);
      }
    });
    $("btn-json-export")?.addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(state.config, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "aikit-studio-admin-config.json";
      a.click();
      URL.revokeObjectURL(url);
      showToast("Exported admin config JSON.");
    });
    $("json-import-file")?.addEventListener("change", async (ev) => {
      const file = ev.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        state.config = parsed;
        await persistAll("Imported JSON config and synced to R2.");
        refreshAll();
      } catch (err) {
        showToast(`Import failed: ${err.message}`, true);
      } finally {
        ev.target.value = "";
      }
    });
  }

  function refreshAll() {
    fillStackForm();
    fillEnhancerForm();
    renderAdxQuickstart();
    renderModelsTable();
    renderPresetGallery();
    renderStepPills();
    renderStepForm();
    renderSkillsGrid();
    renderSkillsPreview();
    fillLoopConfigForm();
    syncJsonEditor();
  }

  async function boot() {
    initTheme();
    wireTabs();
    wireStackForm();
    wireModelsForms();
    wireSkillsStudio();
    wireScoringAndLoop();
    wireJsonControls();

    $("btn-admin-save-all")?.addEventListener("click", () => void persistAll("All admin settings saved to R2 + localStorage."));
    $("btn-admin-reset-all")?.addEventListener("click", async () => {
      const res = await R.resetAdminConfig();
      state.config = res.config;
      refreshAll();
      setBadge(`Reset: ${res.source}`, "pill mono pill-accent");
      showToast("Reset admin config to local Alien defaults.");
    });

    renderStackCards();
    refreshAll();
    const synced = await R.syncAdminConfigFromWorker();
    state.config = synced.config;
    refreshAll();
    setBadge(synced.ok ? `R2: ${synced.source}` : "Local only", synced.ok ? "pill mono pill-ok" : "pill mono pill-warn");
    void probeAllServices();
    if (location.hash === "#scoring") void ensureSkillsLoaded().then(() => loadEpisodesForScoring());
    const warmLazy = () => {
      void ensureCatalogBrowserLoaded();
      void ensureSkillsLoaded();
    };
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(warmLazy, { timeout: 2000 });
    } else {
      setTimeout(warmLazy, 50);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
