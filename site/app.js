/**
 * AIKit Comic Studio — Production Manager, 7-Step Creation Wizard, 3-Tier LWW Sync,
 * Pure-Alien WASM (0-import ABI v3) QC/Branching Engine, and Live Stateless MCP 2026-07-28 Console.
 */
(function () {
  "use strict";

  const L = window.StudioLib;
  const esc = L.esc;
  const STORAGE_EPS_KEY = "aikit_comic_studio_episodes_v2";
  const STORAGE_WORKER_KEY = "aikit_comic_studio_worker_url";
  const STORAGE_THEME_KEY = "aikit_comic_studio_theme";
  const STORAGE_LAST_DRAFT_KEY = "aikit_comic_studio_last_draft_v1";

  const FALLBACK_MCP_TOOLS = [
    { name: "studio.projects.list", readOnly: true, description: "List all comic series and episodes persisted on R2.", sample: {} },
    { name: "studio.episode.create", readOnly: false, description: "Create a new blank comic episode or clone Cyber-Lotus starter.", sample: { title: "Neon Rain Ep.01", seriesSlug: "neon-rain", genre: "Sci-Fi", locale: "vi-VN", panelCount: 4 } },
    { name: "studio.episode.get", readOnly: true, description: "Fetch complete episode state, layers, bubbles, and LWW clock.", sample: { episodeId: "cyber-lotus-ep01" } },
    { name: "studio.episode.delete", readOnly: false, description: "Delete an episode from R2 (requires confirm: true).", sample: { episodeId: "temp-ep", confirm: true } },
    { name: "studio.bible.upsert", readOnly: false, description: "Update Step-1 World setting and Character Bible anchors (#RRGGBB).", sample: { episodeId: "cyber-lotus-ep01", world: { lighting: "Storm amber rim light" } } },
    { name: "studio.character.delete", readOnly: false, description: "Remove one character by explicit characterId.", sample: { episodeId: "cyber-lotus-ep01", characterId: "char-extra" } },
    { name: "studio.arc.upsert", readOnly: false, description: "Update Step-2 story arc, logline, and tensionCurve (0..100).", sample: { episodeId: "cyber-lotus-ep01", logline: "A dormant orbital relay broadcasts Linh's passkey at 02:14 AM.", tensionCurve: [35, 52, 68, 84, 91, 97] } },
    { name: "studio.layout.upsert", readOnly: false, description: "Update Step-4 layout config (mode, gutterPx, columns, widths, safe zones).", sample: { episodeId: "cyber-lotus-ep01", mode: "webtoon", gutterPx: 16, showSafeZones: true } },
    { name: "studio.stage.option.upsert", readOnly: false, description: "Add/update A/B/C branch option on Step 1..7 non-destructively.", sample: { episodeId: "cyber-lotus-ep01", step: 2, optionId: "arc-opt-d", label: "Option D", summary: "Time-loop twist" } },
    { name: "studio.stage.option.select", readOnly: false, description: "O(1) branch switch with Pure-Alien WASM stale bitmask propagation.", sample: { episodeId: "cyber-lotus-ep01", step: 2, optionId: "arc-opt-b" } },
    { name: "studio.stage.reconcile", readOnly: false, description: "Resolve upstream_changed stage (keep_current / selective_resync).", sample: { episodeId: "cyber-lotus-ep01", step: 3, action: "keep_current" } },
    { name: "studio.panel.upsert", readOnly: false, description: "Create or surgically update one panel or single SVG/image layer.", sample: { episodeId: "cyber-lotus-ep01", panelIndex: 4, layers: { character: { pose: "action" } } } },
    { name: "studio.panel.batch_upsert", readOnly: false, description: "Atomically create or update 1..24 panels in one round-trip.", sample: { episodeId: "cyber-lotus-ep01", panels: [{ panelIndex: 1, lens: "24mm" }, { panelIndex: 2, lens: "35mm" }] } },
    { name: "studio.bubble.upsert", readOnly: false, description: "Upsert vector speech bubble & SFX in vi-VN/en-US/ja-JP/ko-KR.", sample: { episodeId: "cyber-lotus-ep01", panelIndex: 1, locale: "en-US", speaker: "LINH", style: "caption", text: "Sector 9 live uplink.", sfx: "SHHH" } },
    { name: "studio.bubble.delete", readOnly: false, description: "Remove one bubble by explicit (panelIndex, locale, bubbleId).", sample: { episodeId: "cyber-lotus-ep01", panelIndex: 1, locale: "en-US", bubbleId: "p1-b1-en-US" } },
    { name: "studio.episode.translate_batch", readOnly: false, description: "Atomically upsert 1..96 speech bubbles across panels and locales.", sample: { episodeId: "cyber-lotus-ep01", entries: [{ panelIndex: 1, locale: "en-US", speaker: "NARRATOR", style: "caption", text: "Sector 9 — 02:14 AM." }] } },
    { name: "studio.episode.preview_svg", readOnly: true, description: "Render XSS-safe 360x220 SVG preview with collision warnings.", sample: { episodeId: "cyber-lotus-ep01", panelIndex: 1, locale: "vi-VN", showSafeZones: true } },
    { name: "studio.qc.evaluate", readOnly: true, description: "Compute 4-axis OODA Continuity QC via Pure-Alien WASM.", sample: { episodeId: "cyber-lotus-ep01" } },
    { name: "studio.episode.export", readOnly: true, description: "Export Webtoon HTML, Print HTML, Layered SVG, ComicInfo, OTIO, MD.", sample: { episodeId: "cyber-lotus-ep01", format: "comicinfo_xml", locale: "vi-VN" } },
    { name: "studio.episode.publish", readOnly: false, description: "Publish verified release behind L0 Owner + L4 OODA WASM gates.", sample: { episodeId: "cyber-lotus-ep01", ownerApproved: true, note: "Verified by agent" } },
    { name: "comic.search", readOnly: true, description: "Search arc loglines, characters, panels, bubbles, and SFX.", sample: { query: "Relay-09" } },
    { name: "aliendb.r2.snapshot", readOnly: true, description: "Verify AlienDB ADBW v3 binary checkpoints & CRC32C on R2.", sample: { series: "cyber-lotus", episode: "ep01" } },
    { name: "aliendb.lww.sync", readOnly: false, description: "Run 3-tier HLC LWW convergence (RAM + LocalStorage + R2).", sample: { seriesSlug: "cyber-lotus", episodeId: "ep01" } }
  ];

  // Runtime state
  const state = {
    episodes: new Map(), // Tier 1: In-Memory
    activeEpisodeId: null,
    activeStep: 1,
    activePanelIdx: 1,
    readerMode: "page",
    readerDialogueOnly: false,
    view: "library",
    wasm: null,
    wasmInfo: "loading",
    workerUrl: detectDefaultWorkerUrl(),
    syncMeta: { mode: "local", lastSyncAt: "", lastError: "", remoteCount: 0 },
    mcpTools: FALLBACK_MCP_TOOLS.slice(),
    saveTimer: null,
    syncBusy: false
  };

  const $ = (id) => document.getElementById(id);

  function detectDefaultWorkerUrl() {
    try {
      const saved = localStorage.getItem(STORAGE_WORKER_KEY);
      if (saved && /^https?:\/\//.test(saved)) return saved.replace(/\/+$/, "");
    } catch { /* ignore */ }
    const host = location.hostname || "";
    if (location.protocol.startsWith("http") && !host.endsWith("github.io") && host !== "") {
      return location.origin.replace(/\/+$/, "");
    }
    return "";
  }

  function showToast(msg, isErr = false) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.style.borderColor = isErr ? "var(--red)" : "var(--accent)";
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 3200);
  }

  // ---- Shared cached same-origin lazy <script> loader (CSP 'self', zero eval/CDN) ----
  const lazyScriptPromises = new Map();
  function loadScriptOnce(src) {
    const clean = String(src || "").trim();
    if (!clean || clean.includes("..") || !/^\.\/[a-zA-Z0-9._/-]+\.js$/.test(clean)) {
      return Promise.reject(new Error(`Disallowed lazy script path: ${clean}`));
    }
    if (lazyScriptPromises.has(clean)) return lazyScriptPromises.get(clean);
    const p = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${clean}"]`);
      if (existing && existing.dataset.loaded === "1") return resolve();
      const s = existing || document.createElement("script");
      if (existing) {
        existing.addEventListener("load", () => { existing.dataset.loaded = "1"; resolve(); }, { once: true });
        existing.addEventListener("error", () => { lazyScriptPromises.delete(clean); reject(new Error(`Failed to load ${clean}`)); }, { once: true });
        return;
      }
      s.src = clean;
      s.async = true;
      s.onload = () => { s.dataset.loaded = "1"; resolve(); };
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

  // ---- Pure-Alien WASM Loader (0-import ABI v3, deferred until idle or demand) ----
  let wasmInitPromise = null;
  function ensureWasm() {
    if (state.wasm) return Promise.resolve(state.wasm);
    if (wasmInitPromise) return wasmInitPromise;
    wasmInitPromise = (async () => {
      try {
        const res = await fetch("./aikit-world-si.wasm");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        const mod = await WebAssembly.compile(buf);
        const inst = await WebAssembly.instantiate(mod, {});
        const e = inst.exports;
        if (typeof e.alien_lib_init === "function") e.alien_lib_init();
        state.wasm = e;
        state.wasmInfo = `ABI v${e.world_wasm_abi_version?.() ?? "?"} (0 imports)`;
        if (state.view === "wizard" && state.activeStep === 7) renderWizard();
      } catch (err) {
        state.wasm = null;
        state.wasmInfo = `JS fallback (${err.message})`;
        wasmInitPromise = null;
      }
      return state.wasm;
    })();
    return wasmInitPromise;
  }

  function scheduleIdleWasm() {
    if (scheduleIdleWasm._done || state.wasm || wasmInitPromise) return;
    scheduleIdleWasm._done = true;
    const kick = () => { void ensureWasm(); };
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(kick, { timeout: 2500 });
    } else {
      setTimeout(kick, 1200);
    }
  }

  const lazyCssPromises = new Map();
  function loadCssOnce(href) {
    const clean = String(href || "").trim();
    if (!clean || clean.includes("..") || !/^\.\/[a-zA-Z0-9._/-]+\.css$/.test(clean)) {
      return Promise.reject(new Error(`Disallowed lazy stylesheet path: ${clean}`));
    }
    if (lazyCssPromises.has(clean)) return lazyCssPromises.get(clean);
    const p = new Promise((resolve, reject) => {
      const existing = document.querySelector(`link[rel="stylesheet"][href="${clean}"]`);
      if (existing) return resolve();
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = clean;
      link.onload = () => resolve();
      link.onerror = () => {
        lazyCssPromises.delete(clean);
        link.remove();
        reject(new Error(`Failed to load ${clean}`));
      };
      document.head.appendChild(link);
    });
    lazyCssPromises.set(clean, p);
    return p;
  }

  window.StudioLoader = Object.freeze({
    loadScript: loadScriptOnce,
    loadCss: loadCssOnce,
    ensureStage3D: () => (window.StudioStage3D
      ? Promise.resolve(window.StudioStage3D)
      : loadScriptOnce("./studio_stage3d.js").then(() => window.StudioStage3D)),
    ensureSkillsScorer: () => (window.StudioSkills && window.StudioRefinementLoop
      ? Promise.resolve({ StudioSkills: window.StudioSkills, StudioRefinementLoop: window.StudioRefinementLoop })
      : loadScriptOnce("./studio_skills_scorer.js").then(() => ({ StudioSkills: window.StudioSkills, StudioRefinementLoop: window.StudioRefinementLoop }))),
    ensureQuickCreate: () => (window.StudioQuickCreate
      ? Promise.resolve(window.StudioQuickCreate)
      : Promise.all([loadCssOnce("./studio_quick_create.css"), loadScriptOnce("./studio_quick_create.js")]).then(() => window.StudioQuickCreate)),
    ensureProduction: () => Promise.all([loadCssOnce("./studio_production.css"), import("./studio_production.mjs")]).then(([, m]) => m),
    ensureStudioOps: () => (window.StudioOpsWasm
      ? Promise.resolve(window.StudioOpsWasm)
      : loadScriptOnce("./runtimes/studio-ops/comic-studio-ops-sdk.js").then(() => window.StudioOpsWasm)),
    ensureRaster: () => (window.ComicRasterWasm
      ? Promise.resolve(window.ComicRasterWasm)
      : loadScriptOnce("./runtimes/raster/comic-raster-sdk.js").then(() => window.ComicRasterWasm)),
    ensureRulbShowcase: () => loadScriptOnce("./rulb_showcase.js"),
    ensureWasm
  });

  function saveLastDraft(ep) {
    if (!ep?.episodeId) return;
    try {
      localStorage.setItem(STORAGE_LAST_DRAFT_KEY, JSON.stringify({
        episodeId: ep.episodeId,
        title: ep.title || ep.episodeId,
        step: state.activeStep || 1,
        panelIdx: state.activePanelIdx || 1,
        savedAt: Date.now()
      }));
    } catch { /* ignore */ }
  }

  function loadLastDraft() {
    try {
      const d = JSON.parse(localStorage.getItem(STORAGE_LAST_DRAFT_KEY) || "null");
      if (!d?.episodeId || !state.episodes.has(d.episodeId)) return null;
      return d;
    } catch {
      return null;
    }
  }

  function exportAllBackupJson() {
    const eps = Array.from(state.episodes.values());
    const payload = {
      schema: "aikit-comic-studio-backup.v2",
      exportedAt: new Date().toISOString(),
      episodeCount: eps.length,
      episodes: eps
    };
    const stamp = new Date().toISOString().slice(0, 10);
    L.downloadBlob(`aikit-studio-backup-${stamp}.json`, new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    showToast(`Exported portable backup (${eps.length} episode${eps.length === 1 ? "" : "s"}).`);
  }

  function openEpisodeAt(id, step = 1, panelIdx = 1) {
    if (!state.episodes.has(id)) return false;
    state.activeEpisodeId = id;
    state.activeStep = Math.max(1, Math.min(7, Math.trunc(Number(step) || 1)));
    state.activePanelIdx = Math.max(1, Math.trunc(Number(panelIdx) || 1));
    saveLastDraft(state.episodes.get(id));
    switchView("wizard");
    return true;
  }

  window.StudioHost = Object.freeze({
    getEpisodes: () => Array.from(state.episodes.values()),
    getActiveEpisode: () => getActiveEpisode(),
    getActiveStep: () => state.activeStep,
    getActivePanelIdx: () => state.activePanelIdx,
    setActivePanelIdx: (n) => { state.activePanelIdx = Math.max(1, Math.trunc(Number(n) || 1)); },
    getView: () => state.view,
    getWorkerUrl: () => state.workerUrl,
    setView: (v) => switchView(v),
    openEpisode: openEpisodeAt,
    createAndOpenEpisode: async (ep) => {
      if (!ep?.episodeId) return null;
      ep.lww = L.advanceLww(ep.lww || null, 2, Date.now());
      state.episodes.set(ep.episodeId, ep);
      state.activeEpisodeId = ep.episodeId;
      state.activeStep = 1;
      state.activePanelIdx = 1;
      persistLocalStorageTier();
      saveLastDraft(ep);
      updateSyncPill();
      if (state.workerUrl) void pushEpisodeToR2(ep, true);
      showToast(`Created "${ep.title}"`);
      switchView("wizard");
      return ep;
    },
    persist: () => persistLocalStorageTier(),
    /** Undoes a save that did not fit: the episode as it was, or none when it was new. */
    putBack: (id, ep) => { if (ep) state.episodes.set(id, ep); else state.episodes.delete(id); },
    saveEpisode: (ep, immediateRemote = false, rerender = false) => {
      if (!ep?.episodeId) return;
      markDirtyAndSave(ep, immediateRemote);
      if (rerender && state.view === "wizard" && state.activeEpisodeId === ep.episodeId) renderWizard();
      if (rerender && state.view === "library") renderLibrary();
    },
    /** Sends a waiting local edit now, so the server does not work on an older copy. */
    flush: async () => {
      const ep = getActiveEpisode();
      if (!state.workerUrl || !state.saveTimer || !ep) return;
      clearTimeout(state.saveTimer);
      state.saveTimer = 0;
      await pushEpisodeToR2(ep, true);
      if (state.syncMeta.lastError) throw new Error(`R2 sync failed: ${state.syncMeta.lastError}`);
    },
    /** Takes the server's copy of these episodes. */
    pull: async (ids) => {
      for (const id of ids) {
        const res = await fetch(`${state.workerUrl}/v1/studio/episodes/${encodeURIComponent(id)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const { episode } = await res.json();
        state.episodes.set(id, episode);
      }
      if (ids.length) persistLocalStorageTier();
    },
    refresh: () => {
      if (state.view === "library") renderLibrary();
      else if (state.view === "wizard") renderWizard();
    },
    selectBranch: (ep, step, optId) => selectOptionBranch(ep, step, optId),
    exportAllBackup: exportAllBackupJson,
    toggleTheme: () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem(STORAGE_THEME_KEY, next); } catch { /* ignore */ }
    },
    showToast
  });

  // ---- 3-Tier LWW Persistence (In-Memory + LocalStorage + Cloudflare R2) ----
  function loadLocalStorageTier() {
    try {
      const raw = localStorage.getItem(STORAGE_EPS_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function persistLocalStorageTier() {
    try {
      const list = Array.from(state.episodes.values());
      localStorage.setItem(STORAGE_EPS_KEY, JSON.stringify(list));
      return true;
    } catch (err) {
      console.warn("localStorage persist skipped:", err);
      return false;
    }
  }

  function mergeEpisodeLww(ep) {
    if (!ep || !ep.episodeId) return false;
    const prev = state.episodes.get(ep.episodeId);
    if (!prev || L.compareLww(ep.lww, prev.lww) > 0) {
      state.episodes.set(ep.episodeId, ep);
      return true;
    }
    return false;
  }

  function updateSyncPill() {
    const pill = $("sync-status-pill");
    if (!pill) return;
    if (state.syncBusy) {
      pill.className = "pill pill-warn mono";
      pill.textContent = "LWW: Syncing...";
      return;
    }
    if (state.workerUrl && !state.syncMeta.lastError) {
      pill.className = "pill pill-ok mono";
      pill.textContent = `LWW: RAM+Local+R2 (${state.episodes.size})`;
    } else if (state.syncMeta.lastError) {
      pill.className = "pill pill-warn mono";
      pill.textContent = `LWW: Offline (${state.episodes.size})`;
    } else {
      pill.className = "pill pill-accent mono";
      pill.textContent = `LWW: RAM+Local (${state.episodes.size})`;
    }
  }

  function markDirtyAndSave(ep, immediateRemote = false) {
    if (!ep) return;
    ep.lww = L.advanceLww(ep.lww, 2, Date.now());
    state.episodes.set(ep.episodeId, ep);
    persistLocalStorageTier();
    saveLastDraft(ep);
    const ind = $("wiz-save-indicator");
    if (ind) ind.textContent = "Saving...";
    clearTimeout(state.saveTimer);
    if (immediateRemote) {
      void pushEpisodeToR2(ep);
    } else {
      state.saveTimer = setTimeout(() => {
        state.saveTimer = 0;
        if (ind) ind.textContent = `Saved local ${new Date(ep.lww.writeMs).toLocaleTimeString()}`;
        if (state.workerUrl) void pushEpisodeToR2(ep, true);
      }, 650);
    }
  }

  async function pushEpisodeToR2(ep, quiet = false) {
    const ind = $("wiz-save-indicator");
    if (!state.workerUrl) {
      if (ind) ind.textContent = "Saved (RAM + LocalStorage)";
      updateSyncPill();
      return;
    }
    try {
      const res = await fetch(`${state.workerUrl}/v1/studio/episodes/${encodeURIComponent(ep.episodeId)}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(ep)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.action === "server_r2_kept_newer" && data.episode) {
        state.episodes.set(data.episode.episodeId, data.episode);
        persistLocalStorageTier();
        if (!quiet) showToast("Server R2 held a newer write (LWW winner applied).");
        if (state.view === "wizard" && state.activeEpisodeId === ep.episodeId) renderWizard();
      } else if (data.episode) {
        state.episodes.set(data.episode.episodeId, data.episode);
        persistLocalStorageTier();
        if (!quiet) showToast("Synced to Cloudflare R2 (LWW).");
      }
      state.syncMeta.lastSyncAt = new Date().toISOString();
      state.syncMeta.lastError = "";
      if (ind) ind.textContent = `Synced R2 ${new Date().toLocaleTimeString()}`;
    } catch (err) {
      state.syncMeta.lastError = String(err.message || err);
      if (ind) ind.textContent = "Saved local (R2 offline)";
      if (!quiet) showToast(`R2 sync failed: ${err.message}`, true);
    }
    updateSyncPill();
  }

  async function syncAllThreeTiers(quiet = false) {
    state.syncBusy = true;
    updateSyncPill();
    try {
      // Tier 2 -> Tier 1
      for (const ep of loadLocalStorageTier()) mergeEpisodeLww(ep);

      // Tier 3 (Cloudflare R2) <-> Tier 1+2
      if (state.workerUrl) {
        const listRes = await fetch(`${state.workerUrl}/v1/studio/episodes`);
        if (!listRes.ok) throw new Error(`HTTP ${listRes.status}`);
        const listData = await listRes.json();
        const remoteList = Array.isArray(listData.episodes) ? listData.episodes : [];
        state.syncMeta.remoteCount = remoteList.length;

        // Pull any newer remote episodes
        await Promise.all(
          remoteList.map(async (sum) => {
            const loc = state.episodes.get(sum.episodeId);
            if (!loc || L.compareLww(sum.lww, loc.lww) > 0) {
              const epRes = await fetch(`${state.workerUrl}/v1/studio/episodes/${encodeURIComponent(sum.episodeId)}`);
              if (epRes.ok) {
                const epJson = await epRes.json();
                if (epJson.episode) mergeEpisodeLww(epJson.episode);
              }
            }
          })
        );

        // Push any newer local episodes back to R2
        const remoteById = new Map(remoteList.map((r) => [r.episodeId, r]));
        for (const ep of state.episodes.values()) {
          const r = remoteById.get(ep.episodeId);
          if (!r || L.compareLww(ep.lww, r.lww) > 0) {
            await pushEpisodeToR2(ep, true);
          }
        }
        state.syncMeta.lastSyncAt = new Date().toISOString();
        state.syncMeta.lastError = "";
        if (!quiet) showToast(`LWW Sync complete (${state.episodes.size} episodes converged).`);
      }
    } catch (err) {
      state.syncMeta.lastError = String(err.message || err);
      if (!quiet) showToast(`Sync offline fallback: ${err.message}`, true);
    } finally {
      if (state.episodes.size === 0) {
        const starter = L.createStarterCyberLotus();
        state.episodes.set(starter.episodeId, starter);
      }
      persistLocalStorageTier();
      state.syncBusy = false;
      updateSyncPill();
      renderLibrary();
      if (state.view === "wizard") renderWizard();
    }
  }

  // ---- Navigation ----
  function switchView(viewName) {
    state.view = viewName;
    document.querySelectorAll(".nav-tab").forEach((b) => {
      const isAct = b.dataset.view === viewName;
      b.classList.toggle("active", isAct);
      if (isAct) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
    ["library", "wizard", "mcp"].forEach((v) => {
      const sec = $(`view-${v}`);
      if (sec) sec.classList.toggle("active", v === viewName);
    });
    if (viewName === "library") renderLibrary();
    if (viewName === "wizard") {
      void ensureWasm();
      if (!state.activeEpisodeId || !state.episodes.has(state.activeEpisodeId)) {
        state.activeEpisodeId = state.episodes.keys().next().value || null;
      }
      renderWizard();
    }
    if (viewName === "mcp") initMcpConsole();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function getActiveEpisode() {
    if (!state.activeEpisodeId) return null;
    return state.episodes.get(state.activeEpisodeId) || null;
  }

  function renderResumeBanner() {
    const slot = $("resume-draft-slot");
    if (!slot) return;
    while (slot.firstChild) slot.removeChild(slot.firstChild);
    const draft = loadLastDraft();
    if (!draft) return;
    const bar = document.createElement("div");
    bar.className = "card-subtle row-between";
    bar.style.borderColor = "var(--accent)";
    bar.style.background = "var(--accent-soft)";
    bar.style.padding = "0.55rem 0.8rem";
    const info = document.createElement("div");
    info.style.fontSize = "0.82rem";
    const strong = document.createElement("strong");
    strong.textContent = "Resume Last Draft: ";
    const meta = document.createElement("span");
    meta.textContent = `${draft.title} · Step ${draft.step} · P${draft.panelIdx}`;
    info.appendChild(strong);
    info.appendChild(meta);
    const actions = document.createElement("div");
    actions.className = "row";
    const btnOpen = document.createElement("button");
    btnOpen.type = "button";
    btnOpen.className = "btn btn-sm btn-primary";
    btnOpen.textContent = "Resume";
    btnOpen.addEventListener("click", () => openEpisodeAt(draft.episodeId, draft.step, draft.panelIdx));
    const btnBk = document.createElement("button");
    btnBk.type = "button";
    btnBk.className = "btn btn-sm";
    btnBk.textContent = "Backup JSON";
    btnBk.addEventListener("click", exportAllBackupJson);
    actions.appendChild(btnOpen);
    actions.appendChild(btnBk);
    bar.appendChild(info);
    bar.appendChild(actions);
    slot.appendChild(bar);
  }

  // ---- VIEW 1: LIBRARY ----
  function renderLibrary() {
    const grid = $("lib-grid");
    if (!grid) return;
    renderResumeBanner();
    const q = ($("lib-search")?.value || "").trim().toLowerCase();
    const statusFilter = $("lib-filter-status")?.value || "all";

    const list = Array.from(state.episodes.values())
      .filter((ep) => {
        if (statusFilter !== "all" && (ep.status || "draft") !== statusFilter) return false;
        if (!q) return true;
        return [ep.title, ep.seriesTitle, ep.seriesSlug, ep.genre, ep.episodeId]
          .join(" ")
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => Number(b?.lww?.writeMs ?? 0) - Number(a?.lww?.writeMs ?? 0));

    if ($("lib-count-pill")) $("lib-count-pill").textContent = `${list.length} episode${list.length === 1 ? "" : "s"}`;

    if (list.length === 0) {
      grid.innerHTML = `<div class="card" style="grid-column:1/-1;text-align:center;padding:2rem;">
        <h3>No matching episodes</h3>
        <p class="muted">Create a new comic episode or clear your search filter.</p>
      </div>`;
      return;
    }

    grid.innerHTML = list.map((ep) => {
      const p0 = (ep.panels || [])[0];
      const cover = p0 ? L.renderPanelSvg(ep, p0, ep.activeLocale || ep.defaultLocale) : "";
      const qc = L.evaluateQc(ep, state.wasm);
      const badgeCls = ep.status === "published" ? "pill-ok" : "pill-accent";
      const updated = ep.lww?.writeMs ? new Date(ep.lww.writeMs).toLocaleString() : "—";
      return `<article class="ep-card" data-ep-id="${esc(ep.episodeId)}">
        <div class="ep-cover">${cover}</div>
        <div class="ep-body">
          <div class="row-between">
            <span class="pill mono ${badgeCls}">${esc((ep.status || "draft").toUpperCase())}</span>
            <span class="tiny mono">${(ep.panels || []).length} panels &middot; ${(ep.characters || []).length} chars</span>
          </div>
          <div class="ep-title">${esc(ep.title)}</div>
          <div class="tiny">${esc(ep.genre || "Comic")} &middot; ${esc(ep.defaultLocale || "vi-VN")} &middot; OODA ${qc.weightedOodaBps} bps</div>
          <div class="tiny mono">LWW: ${esc(updated)}</div>
          <div class="ep-actions">
            <button class="btn btn-primary btn-sm" type="button" data-action="open" data-id="${esc(ep.episodeId)}">Open Wizard</button>
            <button class="btn btn-sm" type="button" data-action="preview" data-id="${esc(ep.episodeId)}">Export</button>
            <button class="btn btn-sm" type="button" data-action="dup" data-id="${esc(ep.episodeId)}">Duplicate</button>
            <button class="btn btn-sm btn-danger" type="button" data-action="del" data-id="${esc(ep.episodeId)}">Delete</button>
          </div>
        </div>
      </article>`;
    }).join("");

    grid.querySelectorAll("button[data-action]").forEach((btn) => {
      btn.addEventListener("click", () => handleLibraryAction(btn.dataset.action, btn.dataset.id));
    });
  }

  async function handleLibraryAction(action, id) {
    const ep = state.episodes.get(id);
    if (!ep) return;
    if (action === "open") {
      state.activeEpisodeId = id;
      state.activeStep = 1;
      state.activePanelIdx = 1;
      switchView("wizard");
    } else if (action === "preview") {
      state.activeEpisodeId = id;
      state.activeStep = 7;
      switchView("wizard");
    } else if (action === "dup") {
      const copy = JSON.parse(JSON.stringify(ep));
      copy.episodeId = L.slugify(`${ep.episodeId}-copy-${String(Date.now()).slice(-4)}`);
      copy.title = `${ep.title} (Copy)`;
      copy.status = "draft";
      copy.ownerApproved = false;
      copy.releases = [];
      copy.lww = L.advanceLww(null, 2, Date.now());
      state.episodes.set(copy.episodeId, copy);
      persistLocalStorageTier();
      if (state.workerUrl) await pushEpisodeToR2(copy, true);
      showToast(`Duplicated as ${copy.episodeId}`);
      renderLibrary();
    } else if (action === "del") {
      if (!window.confirm(`Delete episode "${ep.title}"?`)) return;
      state.episodes.delete(id);
      persistLocalStorageTier();
      if (state.activeEpisodeId === id) state.activeEpisodeId = state.episodes.keys().next().value || null;
      if (state.workerUrl) {
        try {
          await fetch(`${state.workerUrl}/v1/studio/episodes/${encodeURIComponent(id)}`, { method: "DELETE" });
        } catch { /* ignore remote error */ }
      }
      updateSyncPill();
      renderLibrary();
      showToast("Episode deleted.");
    }
  }

  // ---- VIEW 2: 7-STEP WIZARD ----
  function renderWizard() {
    const ep = getActiveEpisode();
    if (!ep) {
      $("wiz-body").innerHTML = `<div class="card"><h3>No episode selected</h3><p class="muted">Return to Library to create or open an episode.</p><button class="btn btn-primary btn-sm" id="wiz-empty-back" type="button">&larr; Go to Library</button></div>`;
      $("wiz-empty-back")?.addEventListener("click", () => switchView("library"));
      return;
    }
    ep.stages = Array.isArray(ep.stages) && ep.stages.length === 7 ? ep.stages : L.createBlankEpisode().stages;
    ep.panels = Array.isArray(ep.panels) && ep.panels.length ? ep.panels : L.createBlankEpisode({ panelCount: 1 }).panels;
    if (state.activePanelIdx < 1 || state.activePanelIdx > ep.panels.length) state.activePanelIdx = 1;

    $("wiz-ep-title").textContent = ep.title;
    $("wiz-ep-badge").textContent = (ep.status || "draft").toUpperCase();
    $("wiz-ep-badge").className = `pill mono ${ep.status === "published" ? "pill-ok" : "pill-accent"}`;
    $("wiz-step-meta").textContent = `Step ${state.activeStep} / 7 — ${L.STAGE_NAMES[state.activeStep]}`;
    $("wiz-prev").disabled = state.activeStep <= 1;
    $("wiz-next").disabled = state.activeStep >= 7;

    // Stepper
    $("wiz-stepper").innerHTML = ep.stages.map((st) => {
      const isAct = st.step === state.activeStep;
      const isStale = st.status === "upstream_changed";
      return `<button type="button" class="step-btn ${isAct ? "active" : ""} ${isStale ? "stale" : ""}" data-step="${st.step}">
        <div class="step-num"><span>STEP ${st.step}</span><span>${isStale ? "STALE" : `${(st.options || []).length} OPT`}</span></div>
        <div class="step-name">${esc(L.STAGE_NAMES[st.step])}</div>
      </button>`;
    }).join("");
    $("wiz-stepper").querySelectorAll(".step-btn").forEach((b) => {
      b.addEventListener("click", () => {
        state.activeStep = Number(b.dataset.step);
        renderWizard();
      });
    });

    // Multi-option Branch Bar (O(1) non-destructive switch via Pure-Alien WASM)
    const curStage = ep.stages.find((s) => s.step === state.activeStep) || ep.stages[0];
    const selOpt = (curStage.options || []).find((o) => o.optionId === curStage.selectedOptionId) || curStage.options[0];
    $("wiz-branch-bar").innerHTML = `
      <div class="row">
        <span class="tiny mono">BRANCHES:</span>
        ${(curStage.options || []).map((o) =>
          `<button type="button" class="branch-chip ${o.optionId === curStage.selectedOptionId ? "active" : ""}" data-opt-id="${esc(o.optionId)}" title="${esc(o.summary || "")}">${esc(o.label || o.optionId)}</button>`
        ).join("")}
        <button type="button" class="btn btn-sm" id="btn-add-branch">+ New Option</button>
      </div>
      <div class="tiny" style="flex:1;min-width:180px;text-align:right;">
        <strong>${esc(selOpt?.label || "")}:</strong> ${esc(selOpt?.summary || "")}
      </div>`;

    $("wiz-branch-bar").querySelectorAll(".branch-chip").forEach((btn) => {
      btn.addEventListener("click", () => selectOptionBranch(ep, curStage.step, btn.dataset.optId));
    });
    $("btn-add-branch")?.addEventListener("click", () => {
      const nextLetter = String.fromCharCode(65 + (curStage.options || []).length);
      const summary = window.prompt(`Summary for Step ${curStage.step} Option ${nextLetter}:`, `Alternative ${L.STAGE_NAMES[curStage.step]} branch`);
      if (!summary) return;
      const optId = `s${curStage.step}-opt-${nextLetter.toLowerCase()}-${String(Date.now()).slice(-3)}`;
      curStage.options.push({ optionId: optId, label: `Option ${nextLetter}`, summary, qualityBps: 9350, createdBy: "studio-creator", createdAt: new Date().toISOString() });
      selectOptionBranch(ep, curStage.step, optId);
    });

    // Stale Banner
    if (curStage.status === "upstream_changed") {
      $("wiz-stale-banner").innerHTML = `<div class="stale-alert">
        <span><strong>Upstream changed!</strong> Previous branch snapshot: <code>${esc(curStage.upstreamSnapshot || "prior")}</code>. Your edits remain preserved — choose how to reconcile.</span>
        <div class="row">
          <button class="btn btn-sm" id="btn-keep-cur" type="button">Keep Current</button>
          <button class="btn btn-sm btn-primary" id="btn-resync-cur" type="button">Selective Re-Sync</button>
        </div>
      </div>`;
      $("btn-keep-cur")?.addEventListener("click", () => {
        curStage.status = "ready";
        curStage.upstreamSnapshot = "";
        markDirtyAndSave(ep);
        renderWizard();
      });
      $("btn-resync-cur")?.addEventListener("click", () => {
        curStage.status = "ready";
        curStage.upstreamSnapshot = "";
        markDirtyAndSave(ep);
        showToast(`Step ${curStage.step} selectively re-synced.`);
        renderWizard();
      });
    } else {
      $("wiz-stale-banner").innerHTML = "";
    }

    // Active step body
    const body = $("wiz-body");
    if (state.activeStep === 1) renderStep1Bible(body, ep);
    else if (state.activeStep === 2) renderStep2Arc(body, ep);
    else if (state.activeStep === 3) renderStep3Script(body, ep);
    else if (state.activeStep === 4) renderStep4Layout(body, ep);
    else if (state.activeStep === 5) renderStep5Layers(body, ep);
    else if (state.activeStep === 6) renderStep6Bubbles(body, ep);
    else renderStep7QcExport(body, ep);
  }

  function selectOptionBranch(ep, step, optionId) {
    const stNode = ep.stages.find((s) => s.step === step);
    if (!stNode || stNode.selectedOptionId === optionId) return;
    const prev = stNode.selectedOptionId;
    stNode.selectedOptionId = optionId;
    stNode.status = "ready";
    stNode.upstreamSnapshot = "";

    let readyMask = 0;
    for (const s of ep.stages) if (s.selectedOptionId) readyMask |= 1 << (s.step - 1);
    const staleMask = state.wasm
      ? state.wasm.world_wasm_downstream_stale_mask(step, readyMask)
      : readyMask & ~((1 << step) - 1);
    const impacted = [];
    for (const s of ep.stages) {
      if (s.step > step && (staleMask & (1 << (s.step - 1))) !== 0) {
        if (!s.upstreamSnapshot) s.upstreamSnapshot = prev;
        s.status = "upstream_changed";
        impacted.push(s.step);
      }
    }
    markDirtyAndSave(ep);
    showToast(`Switched Step ${step} -> ${optionId} (${impacted.length ? `steps ${impacted.join(",")} marked stale` : "leaf stage"}).`);
    renderWizard();
  }

  // Step 1: World & Character Bible
  function renderStep1Bible(root, ep) {
    const w = ep.world || (ep.world = {});
    root.innerHTML = `<div class="wizard-split">
      <div class="card">
        <h3>Step 1 — World &amp; Character Bible (IP Core)</h3>
        <p class="muted">Creator-owned setting, palette, and character anchors. Render models are swappable adapters.</p>
        <div class="grid-2" style="gap:0.65rem;">
          <div class="field"><label class="field-label">Episode Title</label><input type="text" id="s1-title" value="${esc(ep.title)}" /></div>
          <div class="field"><label class="field-label">Series Title</label><input type="text" id="s1-series" value="${esc(ep.seriesTitle || ep.seriesSlug)}" /></div>
        </div>
        <div class="grid-3" style="gap:0.65rem;">
          <div class="field"><label class="field-label">Genre</label><input type="text" id="s1-genre" value="${esc(ep.genre)}" /></div>
          <div class="field"><label class="field-label">Primary Locale</label>
            <select id="s1-locale">${L.LOCALES.map((loc) => `<option value="${loc}" ${ep.defaultLocale === loc ? "selected" : ""}>${loc}</option>`).join("")}</select>
          </div>
          <div class="field"><label class="field-label">IP Security Tier</label>
            <select id="s1-sec">
              ${L.SECURITY_TIERS.map((t) => `<option value="${t}" ${ep.securityTier === t ? "selected" : ""}>${t}</option>`).join("")}
            </select>
          </div>
        </div>
        <div class="field"><label class="field-label">World Setting &amp; Era</label><textarea id="s1-setting">${esc(w.setting || "")}</textarea></div>
        <div class="grid-2" style="gap:0.65rem;">
          <div class="field"><label class="field-label">Lighting &amp; Mood</label><input type="text" id="s1-lighting" value="${esc(w.lighting || "")}" /></div>
          <div class="field"><label class="field-label">Art Style</label><input type="text" id="s1-style" value="${esc(w.artStyle || "")}" /></div>
        </div>
      </div>

      <div class="card">
        <div class="row-between" style="margin-bottom:0.65rem;">
          <h3 style="margin:0;">Characters (${(ep.characters || []).length})</h3>
          <button class="btn btn-sm btn-primary" id="btn-add-char" type="button">+ Add Character</button>
        </div>
        <div id="s1-chars"></div>
      </div>
    </div>`;

    const bind = (id, fn) => $(id)?.addEventListener("input", (e) => { fn(e.target.value); markDirtyAndSave(ep); });
    bind("s1-title", (v) => { ep.title = v; $("wiz-ep-title").textContent = v; });
    bind("s1-series", (v) => { ep.seriesTitle = v; ep.seriesSlug = L.slugify(v, "comic"); });
    bind("s1-genre", (v) => { ep.genre = v; });
    bind("s1-locale", (v) => { ep.defaultLocale = v; ep.activeLocale = v; });
    bind("s1-sec", (v) => { ep.securityTier = v; });
    bind("s1-setting", (v) => { w.setting = v; });
    bind("s1-lighting", (v) => { w.lighting = v; });
    bind("s1-style", (v) => { w.artStyle = v; });

    const charBox = $("s1-chars");
    charBox.innerHTML = (ep.characters || []).map((c, idx) => `<div class="char-card" data-cidx="${idx}">
      <div class="char-avatar">${L.renderCharacterCardSvg(c)}</div>
      <div>
        <div class="char-header-row">
          <input type="text" data-cf="name" value="${esc(c.name)}" placeholder="Name" style="font-weight:700;" />
          <input type="text" data-cf="role" value="${esc(c.role || "")}" placeholder="Role" />
          <button class="btn btn-sm btn-danger" type="button" data-cdel="${idx}" aria-label="Delete character ${esc(c.name)}" style="flex:0 0 auto;">&times;</button>
        </div>
        <div class="grid-2" style="gap:0.45rem;margin-bottom:0.4rem;">
          <label class="tiny color-chip-field"><span>Primary</span><input type="color" data-cf="primaryHex" value="${L.safeHex(c.primaryHex, "#0f766e")}" /><code class="hex-readout">${L.safeHex(c.primaryHex, "#0f766e").toUpperCase()}</code></label>
          <label class="tiny color-chip-field"><span>Secondary</span><input type="color" data-cf="secondaryHex" value="${L.safeHex(c.secondaryHex, "#ccfbf1")}" /><code class="hex-readout">${L.safeHex(c.secondaryHex, "#ccfbf1").toUpperCase()}</code></label>
        </div>
        <textarea data-cf="outfit" placeholder="Signature outfit" style="min-height:44px;margin-bottom:0.35rem;">${esc(c.outfit || "")}</textarea>
        <textarea data-cf="voiceAnchor" placeholder="Voice / tone anchor" style="min-height:44px;margin-bottom:0.35rem;">${esc(c.voiceAnchor || "")}</textarea>
        <textarea data-cf="lore" placeholder="Character backstory..." style="min-height:68px;">${esc(c.lore || "")}</textarea>
      </div>
    </div>`).join("");

    charBox.querySelectorAll(".char-card").forEach((card) => {
      const idx = Number(card.dataset.cidx);
      const c = ep.characters[idx];
      card.querySelectorAll("[data-cf]").forEach((inp) => {
        inp.addEventListener("input", (e) => {
          c[inp.dataset.cf] = e.target.value;
          if (inp.dataset.cf === "primaryHex" || inp.dataset.cf === "secondaryHex") {
            card.querySelector(".char-avatar").innerHTML = L.renderCharacterCardSvg(c);
            const codeEl = inp.parentElement?.querySelector(".hex-readout");
            if (codeEl) codeEl.textContent = String(e.target.value).toUpperCase();
          }
          markDirtyAndSave(ep);
        });
      });
      card.querySelector("[data-cdel]")?.addEventListener("click", () => {
        if (ep.characters.length <= 1) return showToast("Keep at least 1 character.", true);
        ep.characters.splice(idx, 1);
        markDirtyAndSave(ep);
        renderStep1Bible(root, ep);
      });
    });

    $("btn-add-char")?.addEventListener("click", () => {
      ep.characters.push({
        characterId: `char-${String(Date.now()).slice(-4)}`,
        name: `Character ${ep.characters.length + 1}`,
        role: "Supporting",
        primaryHex: "#d97706",
        secondaryHex: "#fef3c7",
        outfit: "Distinct silhouette",
        voiceAnchor: "Direct",
        lore: ""
      });
      markDirtyAndSave(ep);
      renderStep1Bible(root, ep);
    });
  }

  // Step 2: Story Arc & Tension Curve
  function renderStep2Arc(root, ep) {
    ep.arc = ep.arc || {};
    const panels = ep.panels || [];
    if (!Array.isArray(ep.arc.tensionCurve) || ep.arc.tensionCurve.length !== panels.length) {
      ep.arc.tensionCurve = panels.map((_, i) => Math.min(98, 30 + Math.round((i / Math.max(1, panels.length - 1)) * 65)));
    }
    const drawCurve = () => {
      const vals = ep.arc.tensionCurve;
      const w = 420, h = 150, pad = 22;
      const pts = vals.map((v, i) => {
        const x = vals.length === 1 ? w / 2 : pad + (i / (vals.length - 1)) * (w - pad * 2);
        const y = h - pad - ((Math.max(0, Math.min(100, v)) / 100) * (h - pad * 2));
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(" ");
      return `<svg viewBox="0 0 ${w} ${h}" width="100%" style="background:var(--bg);border:1px solid var(--border);border-radius:8px;">
        <polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="3" />
        ${vals.map((v, i) => {
          const x = vals.length === 1 ? w / 2 : pad + (i / (vals.length - 1)) * (w - pad * 2);
          const y = h - pad - ((Math.max(0, Math.min(100, v)) / 100) * (h - pad * 2));
          return `<circle cx="${x}" cy="${y}" r="5" fill="var(--amber)" /><text x="${x}" y="${h - 6}" text-anchor="middle" fill="var(--text-muted)" font-size="10" font-family="monospace">P${i + 1}</text>`;
        }).join("")}
      </svg>`;
    };

    root.innerHTML = `<div class="wizard-split">
      <div class="card">
        <div class="row-between" style="margin-bottom:0.35rem;">
          <h3 style="margin:0;">Step 2 — Story Arc &amp; Episode Outline</h3>
          <button class="btn btn-sm" id="s2-save-arc" type="button">Save Arc</button>
        </div>
        <p class="tiny" style="margin:0 0 0.65rem;">Syncs via <code>PUT /v1/studio/episodes/:id/arc</code>; <code>logline</code> feeds <code>ComicInfo.xml</code> &amp; <code>markdown_script</code>.</p>
        <div class="field"><label class="field-label" for="s2-logline">Logline</label><textarea id="s2-logline">${esc(ep.arc.logline || "")}</textarea></div>
        <div class="field"><label class="field-label" for="s2-act1">Act 1 — Setup &amp; Hook</label><textarea id="s2-act1">${esc(ep.arc.act1 || "")}</textarea></div>
        <div class="field"><label class="field-label" for="s2-act2">Act 2 — Escalation &amp; Twist</label><textarea id="s2-act2">${esc(ep.arc.act2 || "")}</textarea></div>
        <div class="field"><label class="field-label" for="s2-act3">Act 3 — Climax &amp; Payoff</label><textarea id="s2-act3">${esc(ep.arc.act3 || "")}</textarea></div>
        <div class="field"><label class="field-label" for="s2-cliff">Cliffhanger / Next Episode Hook</label><input type="text" id="s2-cliff" value="${esc(ep.arc.cliffhanger || "")}" /></div>
      </div>
      <div class="card sticky-preview">
        <h3>Pacing &amp; Tension Curve</h3>
        <div id="s2-curve-box" style="margin-bottom:0.85rem;">${drawCurve()}</div>
        ${ep.arc.tensionCurve.map((v, i) => `<div class="row-between" style="margin-bottom:0.35rem;">
          <span class="tiny mono">P${i + 1} (${v}%)</span>
          <input type="range" min="10" max="100" value="${v}" data-tidx="${i}" style="max-width:220px;" />
        </div>`).join("")}
      </div>
    </div>`;

    ["logline", "act1", "act2", "act3"].forEach((k) => {
      $(`s2-${k}`)?.addEventListener("input", (e) => { ep.arc[k] = e.target.value; markDirtyAndSave(ep); });
    });
    $("s2-cliff")?.addEventListener("input", (e) => { ep.arc.cliffhanger = e.target.value; markDirtyAndSave(ep); });
    $("s2-save-arc")?.addEventListener("click", async () => {
      if (!state.workerUrl) return markDirtyAndSave(ep, true);
      try {
        const res = await fetch(`${state.workerUrl}/v1/studio/episodes/${encodeURIComponent(ep.episodeId)}/arc`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(ep.arc)
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (data.lww) ep.lww = data.lww;
        persistLocalStorageTier();
        showToast("Arc saved via PUT /arc.");
      } catch (err) {
        showToast(`Arc sync failed: ${err.message}`, true);
      }
    });
    root.querySelectorAll("input[data-tidx]").forEach((rng) => {
      rng.addEventListener("input", (e) => {
        const i = Number(rng.dataset.tidx);
        ep.arc.tensionCurve[i] = Number(e.target.value);
        rng.previousElementSibling.textContent = `P${i + 1} (${e.target.value}%)`;
        $("s2-curve-box").innerHTML = drawCurve();
        markDirtyAndSave(ep);
      });
    });
  }

  // Step 3: Panel Script CRUD
  function reindexPanels(ep) {
    ep.panels.forEach((p, i) => { p.panelIndex = i + 1; });
  }

  function renderStep3Script(root, ep) {
    root.innerHTML = `<div class="card">
      <div class="row-between" style="margin-bottom:0.75rem;">
        <div>
          <h3 style="margin:0;">Step 3 — Scene &amp; Panel Script (${ep.panels.length} Panels)</h3>
          <p class="muted" style="margin:0.15rem 0 0;">Direct every camera angle, lens, blocking note, and action beat before layout &amp; rendering.</p>
        </div>
        <button class="btn btn-primary btn-sm" id="btn-add-panel" type="button">+ Add Panel</button>
      </div>
      <div id="s3-panels"></div>
    </div>`;

    $("s3-panels").innerHTML = ep.panels.map((p, idx) => `<div class="panel-item" data-pidx="${idx}">
      <div class="row-between" style="margin-bottom:0.45rem;">
        <div class="row" style="flex-wrap:nowrap;flex:1;min-width:220px;">
          <span class="pill pill-accent mono" style="flex:0 0 auto;">P${p.panelIndex}</span>
          <input type="text" data-pf="title" value="${esc(p.title)}" style="font-weight:700;min-width:0;flex:1;" />
        </div>
        <div class="row">
          <button class="btn btn-sm" type="button" data-pact="up" data-i="${idx}" aria-label="Move panel ${p.panelIndex} up" ${idx === 0 ? "disabled" : ""}>&uarr;</button>
          <button class="btn btn-sm" type="button" data-pact="down" data-i="${idx}" aria-label="Move panel ${p.panelIndex} down" ${idx === ep.panels.length - 1 ? "disabled" : ""}>&darr;</button>
          <button class="btn btn-sm" type="button" data-pact="dup" data-i="${idx}">Dup</button>
          <button class="btn btn-sm btn-danger" type="button" data-pact="del" data-i="${idx}">Del</button>
        </div>
      </div>
      <div class="grid-3" style="gap:0.5rem;margin-bottom:0.45rem;">
        <label class="tiny">Camera <input type="text" data-pf="camera" value="${esc(p.camera || "")}" /></label>
        <label class="tiny">Lens <input type="text" data-pf="lens" value="${esc(p.lens || "")}" /></label>
        <label class="tiny">Blocking <input type="text" data-pf="blocking" value="${esc(p.blocking || "")}" /></label>
      </div>
      <label class="tiny">Visual Action Description <textarea data-pf="description" style="min-height:52px;">${esc(p.description || "")}</textarea></label>
      <label class="tiny" style="display:block;margin-top:0.35rem;">Inner Monologue / Note <input type="text" data-pf="innerMonologue" value="${esc(p.innerMonologue || "")}" /></label>
    </div>`).join("");

    $("s3-panels").querySelectorAll(".panel-item").forEach((el) => {
      const idx = Number(el.dataset.pidx);
      const p = ep.panels[idx];
      el.querySelectorAll("[data-pf]").forEach((inp) => {
        inp.addEventListener("input", (e) => { p[inp.dataset.pf] = e.target.value; markDirtyAndSave(ep); });
      });
    });
    $("s3-panels").querySelectorAll("button[data-pact]").forEach((b) => {
      b.addEventListener("click", () => {
        const i = Number(b.dataset.i);
        const act = b.dataset.pact;
        if (act === "up" && i > 0) [ep.panels[i - 1], ep.panels[i]] = [ep.panels[i], ep.panels[i - 1]];
        else if (act === "down" && i < ep.panels.length - 1) [ep.panels[i + 1], ep.panels[i]] = [ep.panels[i], ep.panels[i + 1]];
        else if (act === "dup") ep.panels.splice(i + 1, 0, JSON.parse(JSON.stringify(ep.panels[i])));
        else if (act === "del") {
          if (ep.panels.length <= 1) return showToast("Episode must keep at least 1 panel.", true);
          ep.panels.splice(i, 1);
        }
        reindexPanels(ep);
        markDirtyAndSave(ep);
        renderStep3Script(root, ep);
      });
    });
    $("btn-add-panel")?.addEventListener("click", () => {
      if (ep.panels.length >= 24) return showToast("Max 24 panels per episode.", true);
      const n = ep.panels.length + 1;
      const charId = ep.characters?.[0]?.characterId || "";
      ep.panels.push({
        panelIndex: n, title: `Panel ${n}`, camera: "medium-shot", lens: "35mm",
        description: `Action beat for Panel ${n}.`, blocking: "Center", innerMonologue: "",
        backendSlug: "svg-vector-native", consistencyBps: 9300,
        layers: {
          background: { visible: true, kind: "svg", assetUrl: "", skyColor: "#0c1921", groundColor: "#12242e" },
          character: { visible: true, kind: "svg", assetUrl: "", characterId: charId, pose: "standing" },
          prop: { visible: true, kind: "svg", assetUrl: "", propType: "rail" },
          fx: { visible: true, kind: "svg", assetUrl: "", fxType: "rain" }
        },
        bubbles: Object.fromEntries(L.LOCALES.map((loc) => [loc, []]))
      });
      markDirtyAndSave(ep);
      renderStep3Script(root, ep);
    });
  }

  // Step 4: Layout Wireframe
  function renderStep4Layout(root, ep) {
    ep.layout = ep.layout || { mode: "page", gutterPx: 14, columns: 2, pageWidth: 1200, webtoonWidth: 800, showSafeZones: false };
    const modes = [
      ["page", "Manga Z-Page (2-col)", "Print & tablet double-column reading flow."],
      ["webtoon", "Webtoon Vertical Scroll", "9:16 mobile vertical gutter cadence."],
      ["widescreen", "Widescreen 2.39:1 Stack", "Cinematic establishing-frame cadence."],
      ["diagonal", "Dynamic Grid", "Adaptive responsive masonry grid."]
    ];
    const renderWire = () => {
      const cols = Math.max(1, Math.min(4, Number(ep.layout.columns || 2)));
      const colStyle = ep.layout.mode === "page" ? `grid-template-columns:repeat(${cols},minmax(0,1fr));` : "";
      return `<div class="reader-grid mode-${esc(ep.layout.mode)}" style="${colStyle}gap:${Number(ep.layout.gutterPx ?? 14)}px;">
      ${ep.panels.map((p) => `<div class="card-subtle" style="min-height:92px;display:flex;flex-direction:column;justify-content:space-between;${ep.layout.showSafeZones ? "outline:1px dashed var(--amber);" : ""}">
        <span class="pill pill-accent mono" style="width:fit-content;">P${p.panelIndex} &middot; ${esc(p.lens)}</span>
        <span class="tiny">${esc(p.title)}</span>
      </div>`).join("")}
    </div>`;
    };

    root.innerHTML = `<div class="wizard-split">
      <div class="card">
        <div class="row-between" style="margin-bottom:0.35rem;">
          <h3 style="margin:0;">Step 4 — Storyboard &amp; Page/Webtoon Layout</h3>
          <button class="btn btn-sm" id="s4-save-layout" type="button">Save Layout</button>
        </div>
        <p class="tiny" style="margin:0 0 0.65rem;">Syncs via <code>PUT /v1/studio/episodes/:id/layout</code>.</p>
        <div class="grid-2" style="gap:0.65rem;margin-bottom:0.85rem;">
          ${modes.map(([id, title, desc]) => `<button type="button" class="layout-choice ${ep.layout.mode === id ? "active" : ""}" data-lmode="${id}">
            <div style="font-weight:700;font-size:0.88rem;">${esc(title)}</div>
            <div class="tiny">${esc(desc)}</div>
          </button>`).join("")}
        </div>
        <div class="field">
          <label class="field-label" for="s4-gutter">Gutter Spacing: <strong id="s4-gutter-val">${Number(ep.layout.gutterPx ?? 14)}px</strong></label>
          <input type="range" id="s4-gutter" min="0" max="64" value="${Number(ep.layout.gutterPx ?? 14)}" />
        </div>
        <div class="grid-3" style="gap:0.55rem;margin-bottom:0.75rem;">
          <div class="field" style="margin-bottom:0;"><label class="field-label" for="s4-cols">Columns (1..4)</label><input type="number" id="s4-cols" min="1" max="4" value="${Number(ep.layout.columns ?? 2)}" /></div>
          <div class="field" style="margin-bottom:0;"><label class="field-label" for="s4-pagew">Page Width (px)</label><input type="number" id="s4-pagew" min="320" max="2400" value="${Number(ep.layout.pageWidth ?? 1200)}" /></div>
          <div class="field" style="margin-bottom:0;"><label class="field-label" for="s4-webw">Webtoon Width (px)</label><input type="number" id="s4-webw" min="320" max="1600" value="${Number(ep.layout.webtoonWidth ?? 800)}" /></div>
        </div>
        <label class="row" style="cursor:pointer;">
          <input type="checkbox" id="s4-safe" ${ep.layout.showSafeZones ? "checked" : ""} />
          <span class="muted">Show dialogue safe-zone overlays</span>
        </label>
      </div>
      <div class="card sticky-preview">
        <h3>Live Wireframe Preview</h3>
        <div id="s4-wire">${renderWire()}</div>
      </div>
    </div>`;

    root.querySelectorAll("[data-lmode]").forEach((b) => {
      b.addEventListener("click", () => {
        ep.layout.mode = b.dataset.lmode;
        markDirtyAndSave(ep);
        renderStep4Layout(root, ep);
      });
    });
    $("s4-gutter")?.addEventListener("input", (e) => {
      ep.layout.gutterPx = Number(e.target.value);
      $("s4-gutter-val").textContent = `${e.target.value}px`;
      $("s4-wire").innerHTML = renderWire();
      markDirtyAndSave(ep);
    });
    $("s4-cols")?.addEventListener("input", (e) => {
      ep.layout.columns = Math.max(1, Math.min(4, Math.trunc(Number(e.target.value) || 2)));
      $("s4-wire").innerHTML = renderWire();
      markDirtyAndSave(ep);
    });
    $("s4-pagew")?.addEventListener("input", (e) => {
      ep.layout.pageWidth = Math.max(320, Math.min(2400, Math.trunc(Number(e.target.value) || 1200)));
      markDirtyAndSave(ep);
    });
    $("s4-webw")?.addEventListener("input", (e) => {
      ep.layout.webtoonWidth = Math.max(320, Math.min(1600, Math.trunc(Number(e.target.value) || 800)));
      markDirtyAndSave(ep);
    });
    $("s4-safe")?.addEventListener("change", (e) => {
      ep.layout.showSafeZones = e.target.checked;
      $("s4-wire").innerHTML = renderWire();
      markDirtyAndSave(ep);
    });
    $("s4-save-layout")?.addEventListener("click", async () => {
      if (!state.workerUrl) return markDirtyAndSave(ep, true);
      try {
        const res = await fetch(`${state.workerUrl}/v1/studio/episodes/${encodeURIComponent(ep.episodeId)}/layout`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(ep.layout)
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (data.lww) ep.lww = data.lww;
        persistLocalStorageTier();
        showToast("Layout saved via PUT /layout.");
      } catch (err) {
        showToast(`Layout sync failed: ${err.message}`, true);
      }
    });
  }

  // Step 5: 4-Layer Artwork & R2 Asset Upload
  function renderStep5Layers(root, ep) {
    const p = ep.panels[state.activePanelIdx - 1] || ep.panels[0];
    p.layers = p.layers || { background: {}, character: {}, prop: {}, fx: {} };
    const layerDefs = [
      ["background", "Background Layer"],
      ["character", "Character Layer"],
      ["prop", "Foreground Prop Layer"],
      ["fx", "Atmospheric FX Layer"]
    ];

    root.innerHTML = `<div class="card" style="margin-bottom:1rem;">
      <div class="panel-tabs">
        ${ep.panels.map((x) => `<button type="button" class="btn btn-sm ${x.panelIndex === p.panelIndex ? "btn-primary" : ""}" data-selp="${x.panelIndex}">P${x.panelIndex}</button>`).join("")}
      </div>
      <div class="wizard-split">
        <div>
          <h3>Step 5 — Panel ${p.panelIndex} Layered Artwork</h3>
          <div class="grid-2" style="gap:0.65rem;margin-bottom:0.75rem;">
            <div class="field"><label class="field-label">Render Adapter Backend</label>
              <select id="s5-backend">${L.BACKENDS.map((b) => `<option value="${b}" ${p.backendSlug === b ? "selected" : ""}>${b}</option>`).join("")}</select>
            </div>
            <div class="field"><label class="field-label">Consistency Score (bps, min 8500)</label>
              <input type="number" id="s5-cbps" min="0" max="10000" value="${Number(p.consistencyBps ?? 9300)}" />
            </div>
          </div>
          ${layerDefs.map(([key, label]) => {
            const ly = p.layers[key] || (p.layers[key] = { visible: true });
            let extra = "";
            if (key === "background") {
              extra = `<div class="grid-2" style="gap:0.45rem;margin-top:0.35rem;">
                <label class="tiny">Sky <input type="color" data-lk="${key}" data-lf="skyColor" value="${L.safeHex(ly.skyColor, "#0c1921")}" /></label>
                <label class="tiny">Ground <input type="color" data-lk="${key}" data-lf="groundColor" value="${L.safeHex(ly.groundColor, "#12242e")}" /></label>
              </div>`;
            } else if (key === "character") {
              extra = `<div class="grid-2" style="gap:0.45rem;margin-top:0.35rem;">
                <label class="tiny">Character <select data-lk="${key}" data-lf="characterId">
                  ${(ep.characters || []).map((c) => `<option value="${esc(c.characterId)}" ${ly.characterId === c.characterId ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
                </select></label>
                <label class="tiny">Pose <select data-lk="${key}" data-lf="pose">
                  ${L.POSE_TYPES.map((ps) => `<option value="${ps}" ${ly.pose === ps ? "selected" : ""}>${ps}</option>`).join("")}
                </select></label>
              </div>`;
            } else if (key === "prop") {
              extra = `<label class="tiny" style="display:block;margin-top:0.35rem;">Prop <select data-lk="${key}" data-lf="propType">
                ${L.PROP_TYPES.map((pr) => `<option value="${pr}" ${ly.propType === pr ? "selected" : ""}>${pr}</option>`).join("")}
              </select></label>`;
            } else if (key === "fx") {
              extra = `<label class="tiny" style="display:block;margin-top:0.35rem;">FX <select data-lk="${key}" data-lf="fxType">
                ${L.FX_TYPES.map((fx) => `<option value="${fx}" ${ly.fxType === fx ? "selected" : ""}>${fx}</option>`).join("")}
              </select></label>`;
            }
            return `<div class="layer-row">
              <div class="row-between">
                <label class="row" style="cursor:pointer;font-weight:600;font-size:0.82rem;">
                  <input type="checkbox" data-lvis="${key}" ${ly.visible !== false ? "checked" : ""} /> ${label}
                </label>
                <div class="row">
                  <label class="btn btn-sm" style="margin:0;">Upload Art
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" data-lup="${key}" style="display:none;" />
                  </label>
                  ${ly.assetUrl ? `<button type="button" class="btn btn-sm btn-danger" data-lclr="${key}">Reset SVG</button>` : ""}
                </div>
              </div>
              ${ly.assetUrl ? `<div class="tiny mono" style="margin-top:0.25rem;color:var(--green);">Custom asset: ${esc(ly.assetUrl.slice(0, 48))}${ly.assetUrl.length > 48 ? "..." : ""}</div>` : ""}
              ${extra}
            </div>`;
          }).join("")}
        </div>
        <div class="sticky-preview">
          <div class="row-between" style="margin-bottom:0.35rem;">
            <span class="tiny mono">Live Composite Preview — Panel ${p.panelIndex}</span>
            <div class="row">
              <label class="tiny row" style="cursor:pointer;gap:0.25rem;"><input type="checkbox" id="s5-safe-zones" ${ep.layout?.showSafeZones ? "checked" : ""} /> Safe Zones</label>
              <button type="button" class="btn btn-sm" id="s5-server-preview">preview.svg Check</button>
            </div>
          </div>
          <div id="s5-preview" style="border:1px solid var(--border-strong);border-radius:10px;overflow:hidden;background:#081014;">
            ${L.renderPanelSvg(ep, p, ep.activeLocale || ep.defaultLocale, { showSafeZones: ep.layout?.showSafeZones })}
          </div>
          <div id="s5-collision-report" class="card-subtle tiny mono" role="status" aria-live="polite" style="margin-top:0.55rem;"></div>
          <p class="tiny" style="margin-top:0.5rem;">Uploading artwork sends bytes to Cloudflare R2 CAS (<code>POST /v1/studio/assets</code>) when connected, or embeds a safe inline data URL offline.</p>
        </div>
      </div>
    </div>`;

    const paintCollision = (rep, sourceLabel) => {
      const box = $("s5-collision-report");
      if (!box) return;
      if (rep.ok) {
        box.innerHTML = `<span class="pill pill-ok">0 collisions</span> <span style="margin-left:0.35rem;">${esc(sourceLabel)} &middot; ${rep.bubbles.length} bubble(s), ${rep.headZones.length} head zone(s)</span>`;
      } else {
        const items = rep.warnings.map((w, idx) => {
          if (typeof w === "string") return `<li>${esc(w)}</li>`;
          const msg = w.message || w.code || "Collision warning";
          const fix = w.suggestedFix;
          const fixBtn = fix && w.bubbleId
            ? ` <button type="button" class="btn btn-sm" style="margin-left:0.35rem;" data-apply-fix="${idx}" aria-label="Apply suggested fix for ${esc(w.bubbleId)}">Apply Suggested Fix (${Math.round(fix.x)},${Math.round(fix.y)},${Math.round(fix.width)})</button>`
            : "";
          return `<li>${esc(msg)}${fixBtn}</li>`;
        }).join("");
        box.innerHTML = `<span class="pill pill-warn">${rep.warningCount} warning(s)</span> <span style="margin-left:0.35rem;">${esc(sourceLabel)}</span><ul style="margin:0.35rem 0 0 1.1rem;color:var(--amber);line-height:1.9;">${items}</ul>`;
        box.querySelectorAll("[data-apply-fix]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const w = rep.warnings[Number(btn.dataset.applyFix)];
            const fix = w?.suggestedFix;
            const loc = ep.activeLocale || ep.defaultLocale;
            const target = ((p.bubbles && p.bubbles[loc]) || []).find((b) => b.bubbleId === w?.bubbleId);
            if (!fix || !target) return showToast("Could not locate target bubble for suggestedFix.", true);
            target.x = Math.max(6, Math.min(228, Math.round(Number(fix.x))));
            target.y = Math.max(6, Math.min(166, Math.round(Number(fix.y))));
            target.width = Math.max(120, Math.min(348 - target.x, Math.round(Number(fix.width))));
            markDirtyAndSave(ep);
            refresh();
            showToast(`Applied suggestedFix to ${target.bubbleId} (${target.x},${target.y},${target.width}).`);
          });
        });
      }
    };
    const refresh = () => {
      const showSafe = Boolean($("s5-safe-zones")?.checked);
      const loc = ep.activeLocale || ep.defaultLocale;
      $("s5-preview").innerHTML = L.renderPanelSvg(ep, p, loc, { showSafeZones: showSafe });
      paintCollision(L.analyzePanelLayout(ep, p, loc), "Local 360x220");
    };
    paintCollision(L.analyzePanelLayout(ep, p, ep.activeLocale || ep.defaultLocale), "Local 360x220");
    $("s5-safe-zones")?.addEventListener("change", (e) => {
      ep.layout = ep.layout || { mode: "page", gutterPx: 14 };
      ep.layout.showSafeZones = e.target.checked;
      markDirtyAndSave(ep);
      refresh();
    });
    $("s5-server-preview")?.addEventListener("click", async () => {
      if (!state.workerUrl) return showToast("Connect Worker R2 to run server preview.svg check (local check is live).", true);
      try {
        const loc = ep.activeLocale || ep.defaultLocale;
        const safe = Boolean($("s5-safe-zones")?.checked);
        const res = await fetch(`${state.workerUrl}/v1/studio/episodes/${encodeURIComponent(ep.episodeId)}/panels/${p.panelIndex}/preview.svg?locale=${encodeURIComponent(loc)}&safeZones=${safe}&format=json`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        paintCollision({
          ok: Boolean(data.ok),
          warningCount: Number(data.warningCount || 0),
          warnings: Array.isArray(data.warnings) ? data.warnings : [],
          bubbles: Array.isArray(data.bubbles) ? data.bubbles : [],
          headZones: Array.isArray(data.headZones) ? data.headZones : []
        }, "Server preview.svg");
      } catch (err) {
        showToast(`preview.svg failed: ${err.message}`, true);
      }
    });
    root.querySelectorAll("[data-selp]").forEach((b) => b.addEventListener("click", () => { state.activePanelIdx = Number(b.dataset.selp); renderStep5Layers(root, ep); }));
    $("s5-backend")?.addEventListener("change", (e) => { p.backendSlug = e.target.value; markDirtyAndSave(ep); });
    $("s5-cbps")?.addEventListener("input", (e) => { p.consistencyBps = Math.max(0, Math.min(10000, Number(e.target.value) || 0)); markDirtyAndSave(ep); });
    root.querySelectorAll("[data-lvis]").forEach((cb) => cb.addEventListener("change", (e) => { p.layers[cb.dataset.lvis].visible = e.target.checked; markDirtyAndSave(ep); refresh(); }));
    root.querySelectorAll("[data-lk]").forEach((inp) => inp.addEventListener("input", (e) => {
      p.layers[inp.dataset.lk][inp.dataset.lf] = e.target.value;
      markDirtyAndSave(ep);
      refresh();
    }));
    root.querySelectorAll("[data-lclr]").forEach((b) => b.addEventListener("click", () => {
      p.layers[b.dataset.lclr].assetUrl = "";
      markDirtyAndSave(ep);
      renderStep5Layers(root, ep);
    }));
    root.querySelectorAll("input[data-lup]").forEach((inp) => inp.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const key = inp.dataset.lup;
      if (state.workerUrl) {
        try {
          const res = await fetch(`${state.workerUrl}/v1/studio/assets`, {
            method: "POST",
            headers: { "content-type": file.type || "application/octet-stream" },
            body: await file.arrayBuffer()
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          p.layers[key].assetUrl = (state.workerUrl.startsWith("https://") && state.workerUrl !== location.origin) ? `${state.workerUrl}${data.asset.url}` : data.asset.url;
          markDirtyAndSave(ep);
          showToast(`Uploaded ${key} layer to Cloudflare R2 CAS.`);
          renderStep5Layers(root, ep);
          return;
        } catch (err) {
          showToast(`R2 upload failed (${err.message}), embedding locally.`, true);
        }
      }
      if (file.type === "image/svg+xml") return showToast("SVG uploads require Worker R2 CAS (sandboxed serving). Connect R2 or upload PNG/JPEG/WEBP offline.", true);
      if (file.size > 512 * 1024) return showToast("Offline embed limit is 512 KiB; connect Worker R2 for larger assets.", true);
      const reader = new FileReader();
      reader.onload = () => {
        p.layers[key].assetUrl = String(reader.result || "");
        markDirtyAndSave(ep);
        renderStep5Layers(root, ep);
      };
      reader.readAsDataURL(file);
    }));
  }

  // Step 6: Multi-Locale Speech Bubbles
  function renderStep6Bubbles(root, ep) {
    const loc = L.LOCALES.includes(ep.activeLocale) ? ep.activeLocale : (ep.defaultLocale || "vi-VN");
    ep.activeLocale = loc;
    const p = ep.panels[state.activePanelIdx - 1] || ep.panels[0];
    p.bubbles = p.bubbles || {};
    if (!Array.isArray(p.bubbles[loc])) p.bubbles[loc] = [];
    const list = p.bubbles[loc];

    root.innerHTML = `<div class="card">
      <div class="row-between" style="margin-bottom:0.65rem;">
        <div class="row">
          <span class="tiny mono">LOCALE:</span>
          ${L.LOCALES.map((l) => `<button type="button" class="btn btn-sm ${l === loc ? "btn-primary" : ""}" data-loc="${l}">${l}</button>`).join("")}
        </div>
        <div class="panel-tabs" style="margin:0;">
          ${ep.panels.map((x) => `<button type="button" class="btn btn-sm ${x.panelIndex === p.panelIndex ? "btn-primary" : ""}" data-selp="${x.panelIndex}">P${x.panelIndex}</button>`).join("")}
        </div>
      </div>

      <div class="wizard-split">
        <div>
          <div class="row-between" style="margin-bottom:0.5rem;">
            <h3 style="margin:0;">Step 6 — Bubbles (${loc}) — Panel ${p.panelIndex}</h3>
            <button class="btn btn-sm btn-primary" id="btn-add-bub" type="button">+ Add Bubble</button>
          </div>
          ${list.length === 0 ? `<div class="card-subtle muted">No bubbles in ${loc} yet. Click "+ Add Bubble".</div>` : ""}
          ${list.map((b, i) => `<div class="layer-row" data-bi="${i}">
            <div class="row-between" style="margin-bottom:0.4rem;">
              <input type="text" data-bf="speaker" value="${esc(b.speaker || "")}" placeholder="SPEAKER" style="max-width:130px;font-weight:700;" />
              <select data-bf="style" style="max-width:120px;">
                ${L.BUBBLE_STYLES.map((st) => `<option value="${st}" ${b.style === st ? "selected" : ""}>${st}</option>`).join("")}
              </select>
              <input type="text" data-bf="sfx" value="${esc(b.sfx || "")}" placeholder="SFX" style="max-width:105px;" />
              <button type="button" class="btn btn-sm btn-danger" data-bdel="${i}" aria-label="Delete bubble ${i + 1}">&times;</button>
            </div>
            <textarea data-bf="text" style="min-height:50px;margin-bottom:0.4rem;" placeholder="Dialogue text...">${esc(b.text || "")}</textarea>
            <div class="grid-3" style="gap:0.45rem;">
              <label class="tiny"><span data-blbl="x">X (${b.x ?? 14})</span> <input type="range" min="6" max="228" value="${Number(b.x ?? 14)}" data-bf="x" /></label>
              <label class="tiny"><span data-blbl="y">Y (${b.y ?? 12})</span> <input type="range" min="6" max="166" value="${Number(b.y ?? 12)}" data-bf="y" /></label>
              <label class="tiny"><span data-blbl="width">W (${b.width ?? 260})</span> <input type="range" min="120" max="342" value="${Number(b.width ?? 260)}" data-bf="width" /></label>
            </div>
          </div>`).join("")}
        </div>
        <div class="sticky-preview">
          <div class="tiny mono" style="margin-bottom:0.35rem;">Live Vector Overlay (${loc})</div>
          <div id="s6-preview" style="border:1px solid var(--border-strong);border-radius:10px;overflow:hidden;background:#081014;">
            ${L.renderPanelSvg(ep, p, loc, { showSafeZones: true })}
          </div>
        </div>
      </div>
    </div>`;

    const refresh = () => {
      $("s6-preview").innerHTML = L.renderPanelSvg(ep, p, loc, { showSafeZones: true });
    };
    root.querySelectorAll("[data-loc]").forEach((b) => b.addEventListener("click", () => { ep.activeLocale = b.dataset.loc; persistLocalStorageTier(); renderStep6Bubbles(root, ep); }));
    root.querySelectorAll("[data-selp]").forEach((b) => b.addEventListener("click", () => { state.activePanelIdx = Number(b.dataset.selp); renderStep6Bubbles(root, ep); }));
    $("btn-add-bub")?.addEventListener("click", () => {
      list.push({
        bubbleId: `p${p.panelIndex}-b${list.length + 1}-${loc}`,
        speaker: ep.characters?.[0]?.name?.toUpperCase() || "CHAR",
        style: "ellipse",
        text: "",
        sfx: "",
        x: 16, y: 12 + (list.length % 3) * 48, width: 260,
        readingOrder: list.length + 1
      });
      markDirtyAndSave(ep);
      renderStep6Bubbles(root, ep);
    });
    root.querySelectorAll("[data-bi]").forEach((row) => {
      const i = Number(row.dataset.bi);
      const b = list[i];
      row.querySelectorAll("[data-bf]").forEach((inp) => {
        inp.addEventListener("input", (e) => {
          const f = inp.dataset.bf;
          b[f] = (f === "x" || f === "y" || f === "width") ? Number(e.target.value) : e.target.value;
          if (f === "x" || f === "y" || f === "width") {
            const lbl = inp.parentElement?.querySelector(`[data-blbl="${f}"]`);
            if (lbl) lbl.textContent = `${f === "width" ? "W" : f.toUpperCase()} (${b[f]})`;
          }
          markDirtyAndSave(ep);
          refresh();
        });
      });
      row.querySelector("[data-bdel]")?.addEventListener("click", () => {
        list.splice(i, 1);
        markDirtyAndSave(ep);
        renderStep6Bubbles(root, ep);
      });
    });
  }

  // Step 7: Continuity QC, Reader & Real Exports
  function renderStep7QcExport(root, ep) {
    const qc = L.evaluateQc(ep, state.wasm);
    const loc = ep.activeLocale || ep.defaultLocale || "vi-VN";

    root.innerHTML = `<div class="wizard-split" style="margin-bottom:1rem;">
      <div class="card">
        <h3>Step 7 — Continuity QC &amp; Release Gate</h3>
        <p class="muted">Scored directly by <strong>Pure-Alien WASM</strong> (<code>${esc(state.wasmInfo)}</code>).</p>
        <div class="grid-4" style="margin-bottom:0.8rem;">
          <div class="metric-box"><div class="m-label">Weighted OODA</div><div class="m-val">${qc.weightedOodaBps}</div></div>
          <div class="metric-box"><div class="m-label">Consistency</div><div class="m-val">${qc.consistencyBps}</div></div>
          <div class="metric-box"><div class="m-label">Spatial</div><div class="m-val">${qc.spatialBps}</div></div>
          <div class="metric-box"><div class="m-label">Dialogue</div><div class="m-val">${qc.dialogueBps}</div></div>
        </div>
        ${qc.remediation && qc.remediation.length
          ? `<div class="card-subtle" style="margin-bottom:0.75rem;" role="status" aria-live="polite"><div class="tiny mono" style="margin-bottom:0.35rem;"><strong>QC Remediation Hints (${qc.remediation.length})</strong></div>${qc.remediation.map((r) => `<div class="tiny" style="margin-bottom:0.25rem;"><span class="pill ${r.severity === "blocking" ? "pill-err" : "pill-warn"}" style="margin-right:0.35rem;">${esc(r.severity)}</span><code>${esc(r.tool)}</code> &mdash; ${esc(r.hint)}</div>`).join("")}</div>`
          : `<div class="pill pill-ok" style="margin-bottom:0.75rem;">All Continuity, Layout &amp; OODA Gates PASS</div>`}
        <label class="row" style="cursor:pointer;margin-bottom:0.85rem;">
          <input type="checkbox" id="s7-owner" ${ep.ownerApproved ? "checked" : ""} />
          <span><strong>L0 Owner Approval</strong> — Authorize verified release &amp; publication</span>
        </label>
        <button class="btn btn-primary" id="btn-publish-r2" type="button" ${qc.eligibleToPublish ? "" : "disabled"}>
          Publish Verified Release ${state.workerUrl ? "to R2" : "(Local Receipt)"}
        </button>
      </div>

      <div class="card">
        <h3>Real Production Exports</h3>
        <p class="muted">Zero-dependency downloads generated live from your edited episode (or streamed from Worker R2).</p>
        <div class="row" style="margin-bottom:0.75rem;">
          <button class="btn btn-primary btn-sm" type="button" data-exp="cbz">Download .CBZ Archive</button>
          <button class="btn btn-sm" type="button" data-exp="webtoon">Webtoon .HTML</button>
          <button class="btn btn-sm" type="button" data-exp="comic_dialogue">Comic .HTML (Dialogue-Only)</button>
          <button class="btn btn-sm" type="button" data-exp="print">Print .HTML</button>
          <button class="btn btn-sm" type="button" data-exp="layered">Layered SVG .JSON</button>
          <button class="btn btn-sm" type="button" data-exp="otio">OTIO 9:16 .JSON</button>
          <button class="btn btn-sm" type="button" data-exp="md">Script .MD</button>
          <button class="btn btn-sm" type="button" data-exp="json">Backup .JSON</button>
          <button class="btn btn-sm" type="button" data-exp="adbw">AlienDB ADBW .adbw</button>
        </div>
        <div class="tiny mono">Published Releases: ${(ep.releases || []).length}</div>
        ${(ep.releases || []).slice(-3).map((r) => `<div class="tiny mono" style="margin-top:0.25rem;color:var(--green);">&check; ${esc(r.releaseId)} &middot; sha256:${esc((r.receipt?.digest?.hex || "").slice(0, 12))}...</div>`).join("")}
      </div>
    </div>

    <div class="card">
      <div class="row-between" style="margin-bottom:0.75rem;">
        <h3 style="margin:0;">Reader Preview (${esc(loc)})</h3>
        <div class="row">
          <select id="s7-loc" style="width:auto;">${L.LOCALES.map((l) => `<option value="${l}" ${l === loc ? "selected" : ""}>${l}</option>`).join("")}</select>
          <button class="btn btn-sm ${state.readerMode === "page" ? "btn-primary" : ""}" data-rmode="page" type="button">Page Mode</button>
          <button class="btn btn-sm ${state.readerMode === "webtoon" ? "btn-primary" : ""}" data-rmode="webtoon" type="button">Webtoon Scroll</button>
          <button class="btn btn-sm ${state.readerDialogueOnly ? "btn-primary" : ""}" id="btn-s7-dialogue-only" type="button">${state.readerDialogueOnly ? "Comic (Dialogue-Only)" : "Picture Book (Narrator)"}</button>
        </div>
      </div>
      <div class="reader-grid mode-${state.readerMode}">
        ${ep.panels.map((p) => `<figure class="reader-panel" style="margin:0;">
          ${state.readerDialogueOnly ? "" : `<figcaption><span>P${p.panelIndex} &middot; ${esc(p.title)}</span><span>${esc(p.lens)}</span></figcaption>`}
          ${L.renderPanelSvg(ep, p, loc, { dialogueOnly: state.readerDialogueOnly })}
        </figure>`).join("")}
      </div>
    </div>`;

    $("s7-owner")?.addEventListener("change", (e) => {
      const cur = getActiveEpisode() || ep;
      cur.ownerApproved = e.target.checked;
      markDirtyAndSave(cur);
      renderStep7QcExport(root, cur);
    });
    $("s7-loc")?.addEventListener("change", (e) => {
      const cur = getActiveEpisode() || ep;
      cur.activeLocale = e.target.value;
      persistLocalStorageTier();
      renderStep7QcExport(root, cur);
    });
    root.querySelectorAll("[data-rmode]").forEach((b) => b.addEventListener("click", () => {
      const cur = getActiveEpisode() || ep;
      state.readerMode = b.dataset.rmode;
      renderStep7QcExport(root, cur);
    }));
    $("btn-s7-dialogue-only")?.addEventListener("click", () => {
      const cur = getActiveEpisode() || ep;
      state.readerDialogueOnly = !state.readerDialogueOnly;
      renderStep7QcExport(root, cur);
    });

    $("btn-publish-r2")?.addEventListener("click", async () => {
      const cur = getActiveEpisode() || ep;
      if (state.workerUrl) {
        try {
          await pushEpisodeToR2(cur, true);
          const res = await fetch(`${state.workerUrl}/v1/studio/episodes/${encodeURIComponent(cur.episodeId)}/publish`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ ownerApproved: cur.ownerApproved, note: "Published from Comic Studio UI" })
          });
          const data = await res.json();
          if (!res.ok || !data.published) throw new Error(data.error || "QC gate rejected release");
          state.episodes.set(data.episode.episodeId, data.episode);
          persistLocalStorageTier();
          showToast(`Published ${data.release.releaseId} to Cloudflare R2!`);
          renderStep7QcExport(root, data.episode);
          return;
        } catch (err) {
          return showToast(`Publish failed: ${err.message}`, true);
        }
      }
      const relId = `rel-${cur.episodeId}-v${(cur.releases || []).length + 1}`;
      cur.status = "published";
      cur.releases = [...(cur.releases || []), { releaseId: relId, publishedAt: new Date().toISOString(), qc, receipt: { schema: "calc_receipt_v2", digest: { alg: "sha256", hex: "local-offline" } } }];
      markDirtyAndSave(cur);
      showToast(`Published ${relId} locally.`);
      renderStep7QcExport(root, cur);
    });

    root.querySelectorAll("[data-exp]").forEach((btn) => {
      btn.addEventListener("click", () => handleExport(getActiveEpisode() || ep, btn.dataset.exp, loc));
    });
  }

  async function handleExport(ep, fmt, loc) {
    const base = L.slugify(ep.episodeId);
    if (fmt === "cbz") {
      const xml = `<?xml version="1.0" encoding="utf-8"?><ComicInfo><Title>${esc(ep.title)}</Title><Series>${esc(ep.seriesTitle || ep.seriesSlug)}</Series><Summary>${esc(ep.arc?.logline || "")}</Summary><Genre>${esc(ep.genre)}</Genre><LanguageISO>${esc(loc.slice(0, 2))}</LanguageISO><PageCount>${ep.panels.length}</PageCount></ComicInfo>`;
      const entries = [{ name: "ComicInfo.xml", data: xml }];
      ep.panels.forEach((p) => entries.push({ name: `panel-${String(p.panelIndex).padStart(2, "0")}.svg`, data: L.renderPanelSvg(ep, p, loc) }));
      L.downloadBlob(`${base}-${loc}.cbz`, L.buildZipBlob(entries));
      showToast(`Downloaded ${base}-${loc}.cbz (${entries.length} entries).`);
    } else if (fmt === "webtoon") {
      L.downloadBlob(`${base}-webtoon-${loc}.html`, new Blob([L.buildExportHtml(ep, false, loc)], { type: "text/html" }));
    } else if (fmt === "comic_dialogue") {
      L.downloadBlob(`${base}-comic-dialogue-${loc}.html`, new Blob([L.buildExportHtml(ep, false, loc, { dialogueOnly: true })], { type: "text/html" }));
      showToast(`Downloaded ${base}-comic-dialogue-${loc}.html (dialogue-only).`);
    } else if (fmt === "print") {
      L.downloadBlob(`${base}-print-${loc}.html`, new Blob([L.buildExportHtml(ep, true, loc)], { type: "text/html" }));
    } else if (fmt === "layered") {
      const payload = { episodeId: ep.episodeId, locale: loc, panels: ep.panels.map((p) => ({ panelIndex: p.panelIndex, title: p.title, layers: p.layers, compositeSvg: L.renderPanelSvg(ep, p, loc) })) };
      L.downloadBlob(`${base}-layered.json`, new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    } else if (fmt === "otio") {
      const otio = { OTIO_SCHEMA: "Timeline.1", name: ep.title, tracks: { children: [{ name: "Panels 9:16", children: ep.panels.map((p) => ({ OTIO_SCHEMA: "Clip.1", name: `P${p.panelIndex}-${p.title}`, source_range: { duration: { rate: 24, value: 96 } } })) }] } };
      L.downloadBlob(`${base}-9x16.otio.json`, new Blob([JSON.stringify(otio, null, 2)], { type: "application/json" }));
    } else if (fmt === "md") {
      const mdSafe = (s) => esc(String(s ?? "")).replace(/javascript:/gi, "blocked:");
      const md = `# ${mdSafe(ep.title)}\n\n${mdSafe(ep.arc?.logline || "")}\n\n` + ep.panels.map((p) => `## Panel ${Number(p.panelIndex) || 1}: ${mdSafe(p.title)} (${mdSafe(p.lens)}, ${mdSafe(p.camera)})\n${mdSafe(p.description)}\n` + ((p.bubbles?.[loc] || []).map((b) => `- **${mdSafe(b.speaker)}** (${mdSafe(b.style)}): ${mdSafe(b.text)}`).join("\n"))).join("\n\n");
      L.downloadBlob(`${base}-${loc}.md`, new Blob([md], { type: "text/markdown" }));
    } else if (fmt === "json") {
      L.downloadBlob(`${base}.json`, new Blob([JSON.stringify(ep, null, 2)], { type: "application/json" }));
    } else if (fmt === "adbw") {
      const wasm = state.wasm || (await ensureWasm());
      if (!wasm) return showToast("Alien WASM kernel unavailable.", true);
      const cap = 65536;
      const ptr = wasm.alien_wasm_alloc(cap) >>> 0;
      if (!ptr) return showToast("WASM allocation failed.", true);
      try {
        wasm.world_wasm_run_case_study_json(ptr, cap);
        const len = wasm.world_wasm_export_r2_object_bytes(3, ptr, cap);
        if (len <= 0) return showToast("Failed to export ADBW checkpoint bytes.", true);
        const bytes = new Uint8Array(wasm.memory.buffer, ptr, len).slice();
        L.downloadBlob(`cyber-lotus-ep01-gen2.adbw`, new Blob([bytes], { type: "application/octet-stream" }));
        showToast(`Exported AlienDB ADBW v3 checkpoint (${len} B).`);
      } finally {
        wasm.alien_wasm_free(ptr, cap);
      }
    }
  }

  // ---- VIEW 3: STATELESS MCP 2026-07-28 CONSOLE ----
  function initMcpConsole() {
    const epUrl = `${state.workerUrl || "https://aikit-world-si.tony-6ab.workers.dev"}/mcp/v2`;
    $("mcp-endpoint-url").value = epUrl;
    const renderSnippets = (u) => {
      $("mcp-snippet-claude").textContent = `claude mcp add --transport http aikit-comic-studio "${u}"`;
      $("mcp-snippet-json").textContent = JSON.stringify({ mcpServers: { "aikit-comic-studio": { type: "http", url: u, headers: { "MCP-Protocol-Version": "2026-07-28" } } } }, null, 2);
    };
    renderSnippets(epUrl);
    $("mcp-endpoint-url").oninput = (e) => renderSnippets(e.target.value.trim());

    const renderTools = () => {
      const sel = $("mcp-tool-sel");
      const tbody = $("mcp-tools-tbody");
      const heading = $("mcp-tools-heading");
      if (heading) heading.textContent = `${state.mcpTools.length} Executable Studio & AlienDB Tools`;
      sel.innerHTML = state.mcpTools.map((t) => `<option value="${esc(t.name)}">${esc(t.name)}</option>`).join("");
      tbody.innerHTML = state.mcpTools.map((t) => `<tr><td class="mono">${esc(t.name)}</td><td><span class="pill ${t.readOnly ? "pill-ok" : "pill-warn"}">${t.readOnly ? "read" : "write"}</span></td><td class="muted">${esc(t.description)}</td></tr>`).join("");
      sel.onchange = () => {
        const found = FALLBACK_MCP_TOOLS.find((x) => x.name === sel.value);
        $("mcp-args-input").value = JSON.stringify(found?.sample || {}, null, 2);
      };
    };
    const methodSel = $("mcp-method-sel");
    if (methodSel) {
      methodSel.onchange = () => {
        if (methodSel.value === "resources/read") $("mcp-args-input").value = JSON.stringify({ uri: "comic://guide/workflow" }, null, 2);
        else if (methodSel.value === "prompts/get") $("mcp-args-input").value = JSON.stringify({ name: "create_episode", arguments: { seriesSlug: "cyber-lotus", title: "Ep.02" } }, null, 2);
        else if (methodSel.value === "tools/call") {
          const found = FALLBACK_MCP_TOOLS.find((x) => x.name === $("mcp-tool-sel").value);
          $("mcp-args-input").value = JSON.stringify(found?.sample || {}, null, 2);
        } else $("mcp-args-input").value = "{}";
      };
    }
    renderTools();

    if (state.workerUrl && !initMcpConsole._loaded) {
      initMcpConsole._loaded = true;
      fetch(`${state.workerUrl}/mcp/v2`, {
        method: "POST",
        headers: { "content-type": "application/json", "MCP-Protocol-Version": "2026-07-28" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
      }).then((r) => r.json()).then((d) => {
        if (Array.isArray(d?.result?.tools) && d.result.tools.length) {
          state.mcpTools = d.result.tools.map((t) => ({ name: t.name, readOnly: Boolean(t.annotations?.readOnlyHint), description: t.description }));
          renderTools();
        }
      }).catch((err) => {
        $("mcp-resp-meta").textContent = `Offline catalog (${err?.message || "unreachable"})`;
      });
    }
  }

  async function runLiveMcp() {
    const url = ($("mcp-endpoint-url").value || "").trim();
    const method = $("mcp-method-sel").value;
    const tool = $("mcp-tool-sel").value;
    let args = {};
    try {
      args = JSON.parse($("mcp-args-input").value || "{}");
    } catch (err) {
      return showToast(`Invalid JSON args: ${err.message}`, true);
    }
    const compact = Boolean($("mcp-compact-toggle")?.checked);
    const fieldsRaw = ($("mcp-fields-input")?.value || "").trim();
    const fields = fieldsRaw ? fieldsRaw.split(",").map((s) => s.trim()).filter(Boolean) : [];
    const callParams = { name: tool, arguments: args };
    if (compact) callParams.compact = true;
    if (fields.length) callParams.fields = fields;
    const payload = method === "tools/call"
      ? { jsonrpc: "2.0", id: Date.now(), method, params: callParams }
      : (method === "resources/read" || method === "prompts/get")
        ? { jsonrpc: "2.0", id: Date.now(), method, params: args }
        : { jsonrpc: "2.0", id: Date.now(), method };
    $("mcp-resp-meta").textContent = "Calling...";
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", "MCP-Protocol-Version": "2026-07-28" },
        body: JSON.stringify(payload)
      });
      const negVer = res.headers.get("MCP-Protocol-Version") || "—";
      const json = await res.json();
      $("mcp-resp-meta").className = `pill mono ${res.ok && !json.error ? "pill-ok" : "pill-err"}`;
      $("mcp-resp-meta").textContent = `HTTP ${res.status} · MCP ${negVer}`;
      $("mcp-response-out").textContent = JSON.stringify(json, null, 2);
      const metaTool = state.mcpTools.find((t) => t.name === tool);
      if (method === "tools/call" && tool.startsWith("studio.") && !metaTool?.readOnly && !json.error) {
        void syncAllThreeTiers(true);
      }
    } catch (err) {
      $("mcp-resp-meta").className = "pill mono pill-err";
      $("mcp-resp-meta").textContent = "Network Error";
      $("mcp-response-out").textContent = `Failed to reach ${url}: ${err.message}`;
    }
  }

  // ---- Modals & Global Listeners ----
  function openModal(id) { $(id)?.classList.add("open"); }
  function closeModal(id) { $(id)?.classList.remove("open"); }

  function renderSyncModal() {
    const paint = () => {
      $("settings-sync-report").textContent = [
        `WASM Kernel: ${state.wasmInfo}`,
        `Tier 1 (In-Memory): ${state.episodes.size} episodes`,
        `Tier 2 (LocalStorage): ${loadLocalStorageTier().length} episodes`,
        `Tier 3 (Cloudflare R2): ${state.workerUrl || "(not configured)"}`,
        `Last Sync: ${state.syncMeta.lastSyncAt || "—"}`,
        state.syncMeta.lastError ? `Last Error: ${state.syncMeta.lastError}` : "Status: OK"
      ].join("\n");
    };
    $("settings-worker-url").value = state.workerUrl;
    paint();
    openModal("modal-sync-settings");
    if (!state.wasm) {
      void ensureWasm().then(() => {
        if ($("modal-sync-settings")?.classList.contains("open")) paint();
      });
    }
  }

  function wireProduction() {
    $("btn-production")?.addEventListener("click", () => {
      void window.StudioLoader.ensureProduction()
        .then((P) => P.open())
        .catch((err) => showToast(`Production workspace load failed: ${err.message}`, true));
    });
  }

  function wireEvents() {
    $("brand-home")?.addEventListener("click", () => switchView("library"));
    document.querySelectorAll(".nav-tab").forEach((b) => b.addEventListener("click", () => switchView(b.dataset.view)));
    $("theme-toggle")?.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem(STORAGE_THEME_KEY, next); } catch { /* ignore */ }
    });
    $("sync-status-pill")?.addEventListener("click", renderSyncModal);
    $("btn-quick-create")?.addEventListener("click", () => {
      void window.StudioLoader.ensureQuickCreate()
        .then((Q) => Q?.open("create"))
        .catch((err) => showToast(`Quick Create load failed: ${err.message}`, true));
    });
    $("btn-cmd-palette")?.addEventListener("click", () => {
      void window.StudioLoader.ensureQuickCreate()
        .then((Q) => Q?.openPalette())
        .catch((err) => showToast(`Command Palette load failed: ${err.message}`, true));
    });
    $("btn-new-comic")?.addEventListener("click", () => openModal("modal-new-comic"));
    $("btn-sync-now")?.addEventListener("click", () => void syncAllThreeTiers(false));
    $("lib-search")?.addEventListener("input", renderLibrary);
    $("lib-filter-status")?.addEventListener("change", renderLibrary);
    $("import-json-input")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const rawText = await file.text();
        if (rawText.length > 4 * 1024 * 1024) throw new Error("JSON exceeds 4 MiB limit");
        const ep = JSON.parse(rawText, (k, v) => (k === "__proto__" || k === "constructor" || k === "prototype" ? undefined : v));
        if (!ep || typeof ep !== "object" || !ep.episodeId || !Array.isArray(ep.panels)) throw new Error("Invalid episode JSON");
        ep.lww = L.advanceLww(ep.lww, 2, Date.now());
        state.episodes.set(ep.episodeId, ep);
        persistLocalStorageTier();
        if (state.workerUrl) await pushEpisodeToR2(ep, true);
        renderLibrary();
        showToast(`Imported ${ep.title}.`);
      } catch (err) {
        showToast(`Import failed: ${err.message}`, true);
      }
      e.target.value = "";
    });

    $("wiz-back-lib")?.addEventListener("click", () => switchView("library"));
    $("wiz-prev")?.addEventListener("click", () => { if (state.activeStep > 1) { state.activeStep--; renderWizard(); } });
    $("wiz-next")?.addEventListener("click", () => { if (state.activeStep < 7) { state.activeStep++; renderWizard(); } });
    $("wiz-save-sync")?.addEventListener("click", () => markDirtyAndSave(getActiveEpisode(), true));

    $("nc-submit")?.addEventListener("click", async () => {
      const tmpl = $("nc-template").value;
      const series = ($("nc-series").value || "my-comic").trim();
      const title = ($("nc-title").value || "").trim();
      const ep = tmpl === "cyber-lotus"
        ? L.createStarterCyberLotus()
        : L.createBlankEpisode({
            seriesSlug: series, seriesTitle: series, title: title || `${series} — Ep.01`,
            genre: $("nc-genre").value, locale: $("nc-locale").value,
            panelCount: Number($("nc-panels").value || 4), securityTier: $("nc-sec").value
          });
      if (tmpl === "cyber-lotus" && title) ep.title = title;
      if (tmpl === "cyber-lotus") ep.episodeId = L.slugify(`cyber-lotus-${String(Date.now()).slice(-5)}`);
      ep.lww = L.advanceLww(null, 2, Date.now());
      state.episodes.set(ep.episodeId, ep);
      state.activeEpisodeId = ep.episodeId;
      state.activeStep = 1;
      persistLocalStorageTier();
      closeModal("modal-new-comic");
      if (state.workerUrl) await pushEpisodeToR2(ep, true);
      showToast(`Created "${ep.title}"`);
      switchView("wizard");
    });

    $("btn-settings-save")?.addEventListener("click", () => {
      const nextUrl = ($("settings-worker-url").value || "").trim().replace(/\/+$/, "");
      state.workerUrl = nextUrl;
      try { localStorage.setItem(STORAGE_WORKER_KEY, nextUrl); } catch { /* ignore */ }
      closeModal("modal-sync-settings");
      void syncAllThreeTiers(false);
    });
    $("btn-settings-test-r2")?.addEventListener("click", async () => {
      const u = ($("settings-worker-url").value || "").trim().replace(/\/+$/, "");
      if (!u) return showToast("Enter a Cloudflare Worker URL first.", true);
      try {
        const res = await fetch(`${u}/v1/aliendb/r2/snapshot?series=cyber-lotus&episode=ep01`);
        const json = await res.json();
        $("settings-sync-report").textContent = JSON.stringify(json, null, 2);
      } catch (err) {
        $("settings-sync-report").textContent = `R2 test failed: ${err.message}`;
      }
    });

    $("mcp-run-btn")?.addEventListener("click", () => void runLiveMcp());
    document.querySelectorAll("[data-close-modal]").forEach((b) => b.addEventListener("click", () => closeModal(b.dataset.closeModal)));
    document.querySelectorAll(".modal-backdrop").forEach((bd) => bd.addEventListener("click", (e) => {
      if (e.target === bd) bd.classList.remove("open");
    }));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        document.querySelectorAll(".modal-backdrop.open").forEach((bd) => bd.classList.remove("open"));
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        void window.StudioLoader.ensureQuickCreate()
          .then((Q) => Q?.togglePalette())
          .catch((err) => showToast(`Command Palette load failed: ${err.message}`, true));
        return;
      }
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === "n" && !document.querySelector(".qc-backdrop:not([hidden])")) {
        e.preventDefault();
        void window.StudioLoader.ensureQuickCreate()
          .then((Q) => Q?.open("create"))
          .catch((err) => showToast(`Quick Create load failed: ${err.message}`, true));
      } else if (e.key === "?") {
        e.preventDefault();
        void window.StudioLoader.ensureQuickCreate()
          .then((Q) => Q?.openHelp())
          .catch((err) => showToast(`Help load failed: ${err.message}`, true));
      }
    });
    document.querySelectorAll("[data-copy-target]").forEach((b) => b.addEventListener("click", async () => {
      const txt = $(b.dataset.copyTarget)?.textContent || "";
      try { await navigator.clipboard.writeText(txt); showToast("Copied to clipboard."); } catch { showToast("Copy failed.", true); }
    }));
    window.AIKitStudioImportEpisode = (ep) => {
      if (!ep?.episodeId) return;
      state.episodes.set(ep.episodeId, ep);
      state.activeEpisodeId = ep.episodeId;
      state.activeStep = 1;
      persistLocalStorageTier();
      updateSyncPill();
      showToast(`Imported "${ep.title}" into 7-Step Wizard.`);
      switchView("wizard");
    };
    window.addEventListener("aikit:episode-updated", (ev) => {
      const updated = ev?.detail?.episode;
      if (!updated?.episodeId) return;
      state.episodes.set(updated.episodeId, updated);
      persistLocalStorageTier();
      if (ev?.detail?.rerender && state.activeEpisodeId === updated.episodeId && state.activeView === "wizard") {
        renderWizard();
      }
    });
  }

  async function boot() {
    try {
      const savedTheme = localStorage.getItem(STORAGE_THEME_KEY);
      if (savedTheme === "light" || savedTheme === "dark") document.documentElement.dataset.theme = savedTheme;
    } catch { /* ignore */ }
    wireEvents();
    wireProduction();
    await syncAllThreeTiers(true);
    scheduleIdleWasm();
    const loadShowcase = () => { void window.StudioLoader.ensureRulbShowcase().catch(() => {}); };
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(loadShowcase, { timeout: 1500 });
    } else {
      setTimeout(loadShowcase, 0);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
