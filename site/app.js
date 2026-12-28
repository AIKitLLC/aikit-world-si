(function () {
  "use strict";

  const FALLBACK_SCORECARD = {
    repository: "AIKitLLC/aikit-world-si",
    language: "alien (.aln)",
    arcade_version: "0.7.0",
    verdict: "PASS",
    errors: 0,
    warnings: 0,
    num_entities: 116,
    unmapped_entities: 0,
    spec_coverage: 1.0,
    smells_total: 0,
    cohesion_family: 0.8169,
    metrics: {
      BalancedArchitectureScore: 0.8796,
      PrincipleAlignmentScore: 0.9175,
      SmellDiscipline: 1.0,
      RCI: 0.8186,
      TurboMQ: 6.5273,
      BasicMQ: 0.8159,
      IntraConnectivity: 0.1081,
      InterConnectivity: 0.0189,
      TwoWayPairRatio: 0.0,
      DependencyHealth: 0.9896,
      ComponentBalance: 0.8707,
      BoundaryClarity: 0.9464
    }
  };

  // Live Zero-Import Pure-Alien WebAssembly Kernel (./aikit-world-si.wasm)
  let alienWasmExports = null;

  fetch("./aikit-world-si.wasm")
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("HTTP " + r.status))))
    .then((bytes) => WebAssembly.instantiate(bytes, {}))
    .then((res) => {
      alienWasmExports = res.instance.exports;
      const abi = alienWasmExports.world_wasm_abi_version();
      const ooda = alienWasmExports.world_wasm_weighted_ooda_bps(9420, 9100, 9200, 9300);
      const pill = document.getElementById("header-wasm-pill");
      pill.className = "pill pill-pass mono";
      pill.textContent = `Alien WASM v${abi} · 0 imports · OODA ${ooda} bps`;
      appendLog(`Loaded 0-import Pure-Alien kernel aikit-world-si.wasm (ABI v${abi}, sample OODA=${ooda} bps).`);
      updateComputeRouterSim();
    })
    .catch(() => {
      const pill = document.getElementById("header-wasm-pill");
      pill.textContent = "Alien WASM: JS fallback (offline file://)";
    });

  // Theme management
  const rootEl = document.documentElement;
  const savedTheme = localStorage.getItem("aikit-world-theme");
  if (savedTheme === "light" || savedTheme === "dark") {
    rootEl.setAttribute("data-theme", savedTheme);
  }
  document.getElementById("theme-toggle").addEventListener("click", () => {
    const next = rootEl.getAttribute("data-theme") === "dark" ? "light" : "dark";
    rootEl.setAttribute("data-theme", next);
    localStorage.setItem("aikit-world-theme", next);
  });

  // Level navigation + URL hash sync
  const tabs = Array.from(document.querySelectorAll(".level-tab"));
  const panels = Array.from(document.querySelectorAll(".level-panel"));

  function activateLevel(lvl) {
    const target = String(lvl);
    tabs.forEach((t) => t.classList.toggle("active", t.dataset.level === target));
    panels.forEach((p, idx) => p.classList.toggle("active", String(idx) === target));
    history.replaceState(null, "", "#level-" + target);
  }

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => activateLevel(tab.dataset.level));
  });
  document.querySelectorAll("[data-jump-level]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      activateLevel(btn.dataset.jumpLevel);
    });
  });
  const hashMatch = (location.hash || "").match(/^#level-([0-4])$/);
  if (hashMatch) {
    activateLevel(hashMatch[1]);
  }

  // LEVEL 0: 5-Tier Sovereign Pure-Alien Stack Data
  const TIERS = [
    {
      id: "L0",
      name: "Governance, Identity & Hard Gates",
      module: "src/world/governance_gates.aln (--caps none --strict-types)",
      bus: "Control / MCP Bus Guard",
      summary: "Web2-smooth Passkey/WebAuthn principals, numeric RBAC ranks, Reverse-Gas Cycles quota reservation with formal `requires`/`ensures` conservation contract, Kill-Switch, Plugin License/Sandbox audit gate, and Owner sign-off gate."
    },
    {
      id: "L1",
      name: "MCP-First Control Plane & Durable Execution",
      module: "src/world/hot_api_mcp_plane.aln + src/world/comic_pipeline.aln",
      bus: "Control / MCP Bus <-> State Bus",
      summary: "Stateless Dual-Era MCP `2026-07-28` (`/mcp/v2`, `-32022` version guard, `sessionManagement: none`), progressive tool discovery (~92% prompt token reduction), OpenAPI 3.1 -> AGUL/A2UI v0.8 surfaces, and durable `IntentPacket` leases."
    },
    {
      id: "L2",
      name: "7 Content Domains, Canonical UCG & Git-Everywhere",
      module: "src/world/ucg_ip_graph.aln + src/world/dag_state_core.aln",
      bus: "State / Consensus Bus",
      summary: "Wraps open standards (Git/Tree-sitter, Markdown, Comic Layered SVG/CBZ, Fountain/FDX, DAWproject/Stems, OpenTimelineIO/SRT, OpenUSD/glTF) under `ucg://<project>/<domain>/<node>#<anchor>`, paired with FastCDC R2 CAS chunk manifests and O(1) Multi-Option branching."
    },
    {
      id: "L3",
      name: "Hybrid Coprocessor Fleet & Multi-Worker Media Split",
      module: "src/world/media_render_workers.aln + src/world/typesetting_export_worker.aln",
      bus: "Compute / Media Receipt Bus",
      summary: "Decouples heavy rendering from Hot API (-1.4 MiB split): 3-tier routing (`0-LLM Alien Script -> Tier 1 Warm Metal/CUDA -> Tier 2 Attested TEE -> Tier 3 Cloud`), `org_private` IP isolation, 10% deterministic spot-check, 4-layer panel assets, and vector `VI/EN/JP/KR` typesetting."
    },
    {
      id: "L4",
      name: "OODA Evals, Hybrid Attribution & Distribution Engine",
      module: "src/world/attribution_evals.aln (--caps none --strict-types)",
      bus: "Compute Receipt Bus -> Release Ledger",
      summary: "Automated Stage-7 character consistency & OODA continuity scorecard, `calc_receipt_v2` SHA-256 + Ed25519 receipts, integer `actor-royalty-share-bps` anti-farming ledger, Phase 3 Merkle anchoring, and multi-format publishing."
    }
  ];

  const tierListEl = document.getElementById("tier-stack-list");
  const tierDetailEl = document.getElementById("tier-detail-body");

  function renderTierDetail(idx) {
    const t = TIERS[idx];
    Array.from(tierListEl.children).forEach((el, i) => el.classList.toggle("selected", i === idx));
    tierDetailEl.innerHTML = `
      <div style="margin-bottom:0.55rem;"><span class="pill pill-pass mono">${t.id}</span> <span class="pill mono">${t.bus}</span></div>
      <h3 style="margin:0.35rem 0;">${t.name}</h3>
      <p style="margin-bottom:0.65rem;">${t.summary}</p>
      <div class="kpi-box"><div class="kpi-label">Owned Pure-Alien Module(s)</div><div class="mono" style="font-size:0.84rem;margin-top:0.2rem;color:var(--accent);">${t.module}</div></div>
    `;
  }

  TIERS.forEach((t, idx) => {
    const row = document.createElement("div");
    row.className = "tier-row" + (idx === 0 ? " selected" : "");
    row.innerHTML = `<div><strong>${t.name}</strong><div class="mono" style="font-size:0.75rem;color:var(--text-muted);">${t.module}</div></div><span class="tier-badge">${t.id}</span>`;
    row.addEventListener("click", () => renderTierDetail(idx));
    tierListEl.appendChild(row);
  });
  renderTierDetail(0);

  // LEVEL 1: 7-Stage Async Multi-Option Comic Studio Simulator
  const comicStages = [
    {
      step: 1,
      name: "World & Character Bible (IP Core)",
      status: "ready",
      selected: "A",
      staleFrom: null,
      options: {
        A: { label: "Option A: Cyber-Lotus Pilot (#0F766E jacket)", score: "96.4%" },
        B: { label: "Option B: Stealth Recon Coat (#1E293B trim)", score: "94.8%" },
        C: { label: "Option C: Ceremonial Solar Armor (#D97706)", score: "93.9%" }
      }
    },
    {
      step: 2,
      name: "Story Arc & Episode Outline",
      status: "ready",
      selected: "A",
      staleFrom: null,
      options: {
        A: { label: "Option A: Silent Orbital Breach (Slow-burn cliffhanger)", score: "93.5%" },
        B: { label: "Option B: Dual-Timeline Flashback Reveal", score: "95.1%" },
        C: { label: "Option C: High-Velocity Rooftop Pursuit", score: "91.8%" }
      }
    },
    {
      step: 3,
      name: "Scene & Panel Script",
      status: "ready",
      selected: "A",
      staleFrom: null,
      options: {
        A: { label: "Option A: 35mm anamorphic tactical dialogue + minimal monologue", score: "94.0%" },
        B: { label: "Option B: Inner-monologue noir voiceover + kinetic SFX tags", score: "92.7%" },
        C: { label: "Option C: Rapid cross-cut radio banter (6 panels)", score: "93.2%" }
      }
    },
    {
      step: 4,
      name: "Storyboard & Page / Webtoon Layout",
      status: "ready",
      selected: "A",
      staleFrom: null,
      options: {
        A: { label: "Option A: Webtoon 9:16 Vertical Pacing Strip", score: "95.6%" },
        B: { label: "Option B: Print Manga 5-Panel Asymmetric Grid", score: "94.1%" },
        C: { label: "Option C: Widescreen Double-Spread Splash", score: "92.9%" }
      }
    },
    {
      step: 5,
      name: "Async Panel Rendering & Layered Assets",
      status: "ready",
      selected: "A",
      staleFrom: null,
      options: {
        A: { label: "Option A: Nano Banana 3 (4 SVG/Raster layers, Metal Tier-1)", score: "94.2%" },
        B: { label: "Option B: Qwen-Image Layered Inpaint (TEE Tier-2)", score: "93.8%" },
        C: { label: "Option C: Veo3 + Keyframe Stylized Cel Pass", score: "92.4%" }
      }
    },
    {
      step: 6,
      name: "Vector Speech Bubbles, Typesetting & SFX",
      status: "ready",
      selected: "A",
      staleFrom: null,
      options: {
        A: { label: "Option A: Crisp Ellipse Vector + Kinetic Brush SFX", score: "96.0%" },
        B: { label: "Option B: Minimalist Borderless Webtoon Typography", score: "94.7%" },
        C: { label: "Option C: Dual-Locale Subtitled Overlay Branch", score: "93.5%" }
      }
    },
    {
      step: 7,
      name: "Continuity QC, Preview & Multi-Format Publish",
      status: "ready",
      selected: "A",
      staleFrom: null,
      options: {
        A: { label: "Option A: Webtoon + CBZ + Layered SVG (OODA 9140 bps)", score: "91.4%" },
        B: { label: "Option B: Print PDF CMYK + 9:16 OTIO Video Teaser", score: "90.8%" },
        C: { label: "Option C: Full Archival FastCDC Bundle", score: "92.1%" }
      }
    }
  ];

  const stageListEl = document.getElementById("comic-stage-list");
  const logEl = document.getElementById("dag-event-log");

  function appendLog(msg) {
    const line = document.createElement("div");
    line.className = "event-line";
    const ts = new Date().toISOString().slice(11, 19);
    line.textContent = `[${ts}] ${msg}`;
    logEl.prepend(line);
  }

  function statusPillHtml(st) {
    if (st === "ready") return '<span class="pill pill-pass mono">READY</span>';
    if (st === "upstream_changed") return '<span class="pill pill-amber mono">UPSTREAM_CHANGED</span>';
    return `<span class="pill mono">${st.toUpperCase()}</span>`;
  }

  function selectStageOption(stageIdx, optKey) {
    const st = comicStages[stageIdx];
    const prev = st.selected;
    if (prev === optKey && st.status === "ready") return;
    st.selected = optKey;
    st.status = "ready";
    st.staleFrom = null;

    // Compute downstream stale bitmask via real compiled Alien WASM when loaded
    let readyMask = 0;
    for (let i = 0; i < comicStages.length; i++) {
      if (comicStages[i].selected) readyMask |= (1 << i);
    }
    const staleMask = alienWasmExports
      ? alienWasmExports.world_wasm_downstream_stale_mask(st.step, readyMask)
      : (readyMask & ~((1 << st.step) - 1));

    const impacted = [];
    for (let i = stageIdx + 1; i < comicStages.length; i++) {
      if ((staleMask & (1 << i)) !== 0) {
        if (!comicStages[i].staleFrom) {
          comicStages[i].staleFrom = `Step ${st.step} Option ${prev}`;
        }
        comicStages[i].status = "upstream_changed";
        impacted.push("S" + comicStages[i].step);
      }
    }
    const engineTag = alienWasmExports ? "Alien-WASM mask=" + staleMask : "JS-sim";
    appendLog(
      `O(1) switch Step ${st.step}: Option ${prev} -> Option ${optKey} [${engineTag}; 3/3 branches kept; marked ${impacted.join(", ") || "none"} upstream_changed]`
    );
    renderComicStages();
    renderSvgPanel();
  }

  function reconcileStage(stageIdx, mode) {
    const st = comicStages[stageIdx];
    if (mode === "keep") {
      st.status = "ready";
      st.staleFrom = null;
      appendLog(`Reconciled Step ${st.step}: keep_current -> READY (0 GPU cycles spent)`);
      renderComicStages();
      return;
    }
    st.status = "queued";
    renderComicStages();
    appendLog(`Async lease enqueued for Step ${st.step} (${mode}) -> isolated worker queue...`);
    setTimeout(() => {
      st.status = "running";
      renderComicStages();
    }, 260);
    setTimeout(() => {
      st.status = "ready";
      st.staleFrom = null;
      const rcpt = Math.random().toString(16).slice(2, 10);
      appendLog(`Worker completed Step ${st.step} -> READY (calc_receipt_v2 sha256:${rcpt}...)`);
      renderComicStages();
    }, 620);
  }

  function renderComicStages() {
    stageListEl.innerHTML = "";
    comicStages.forEach((st, idx) => {
      const card = document.createElement("div");
      card.className = `stage-card status-${st.status}`;
      const activeInfo = st.options[st.selected];
      let buttonsHtml = "";
      ["A", "B", "C"].forEach((k) => {
        const cls = st.selected === k ? "opt-btn active" : "opt-btn";
        buttonsHtml += `<button type="button" class="${cls}" data-opt="${k}">Option ${k} (${st.options[k].score})</button>`;
      });

      let staleHtml = "";
      if (st.status === "upstream_changed") {
        staleHtml = `
          <div class="stale-banner">
            <span>Parent lineage changed (snapshot: <code>${st.staleFrom}</code>). Sibling branches intact.</span>
            <span style="display:flex;gap:0.35rem;">
              <button type="button" class="btn btn-sm" data-reconcile="keep">Keep Current</button>
              <button type="button" class="btn btn-primary btn-sm" data-reconcile="resync">Selective Re-Sync</button>
            </span>
          </div>
        `;
      }

      card.innerHTML = `
        <div class="stage-top">
          <div class="stage-title">Step ${st.step} &mdash; ${st.name}</div>
          <div>${statusPillHtml(st.status)}</div>
        </div>
        <div style="font-size:0.82rem;color:var(--text-muted);">${activeInfo.label} &middot; <span class="mono">3 branches preserved</span></div>
        <div class="option-buttons">${buttonsHtml}</div>
        ${staleHtml}
      `;

      card.querySelectorAll("[data-opt]").forEach((btn) => {
        btn.addEventListener("click", () => selectStageOption(idx, btn.dataset.opt));
      });
      card.querySelectorAll("[data-reconcile]").forEach((btn) => {
        btn.addEventListener("click", () => reconcileStage(idx, btn.dataset.reconcile));
      });
      stageListEl.appendChild(card);
    });
  }

  // Layered SVG Panel & Multi-Locale Bubble Preview
  const layerState = { bg: true, char: true, fx: true, bubble: true };
  let activeLocale = "vi-VN";
  const LOCALE_LINES = {
    "vi-VN": ["Tín hiệu từ tầng L3 đã khóa!", "Nhân Alien WASM O(1) không mất nhánh."],
    "en-US": ["L3 coprocessor signal locked!", "Pure-Alien WASM O(1) branch active."],
    "ja-JP": ["L3信号ロック完了！", "Pure-Alien WASM O(1)無破壊切替。"],
    "ko-KR": ["L3 코프로세서 신호 잠금!", "Pure-Alien WASM O(1) 무손실 전환."]
  };

  function renderSvgPanel() {
    const bibleOpt = comicStages[0].selected;
    const jacketColor = bibleOpt === "A" ? "#0f766e" : bibleOpt === "B" ? "#334155" : "#d97706";
    const lines = LOCALE_LINES[activeLocale];
    const svgEl = document.getElementById("svg-panel-preview");

    svgEl.innerHTML = `
      <svg viewBox="0 0 420 250" width="100%" height="auto" role="img" aria-label="Layered Comic Panel Preview">
        <rect x="0" y="0" width="420" height="250" rx="8" fill="#091014" stroke="#2c3e49" stroke-width="2" />
        ${
          layerState.bg
            ? `<g id="layer-bg">
                <rect x="8" y="8" width="404" height="234" fill="#102027" />
                <line x1="8" y1="175" x2="412" y2="175" stroke="#1f3a44" stroke-width="2" />
                <rect x="34" y="48" width="58" height="127" fill="#162c36" />
                <rect x="108" y="28" width="74" height="147" fill="#19333e" />
                <rect x="310" y="56" width="68" height="119" fill="#152a33" />
              </g>`
            : ""
        }
        ${
          layerState.char
            ? `<g id="layer-char">
                <circle cx="222" cy="108" r="24" fill="#e2e8f0" />
                <path d="M180 238 L194 138 L250 138 L266 238 Z" fill="${jacketColor}" stroke="#ecf3f6" stroke-width="2" />
                <rect x="206" y="101" width="34" height="9" rx="4" fill="#14b8a6" />
              </g>`
            : ""
        }
        ${
          layerState.fx
            ? `<g id="layer-fx">
                <circle cx="332" cy="96" r="18" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-dasharray="5 3" />
                <line x1="258" y1="145" x2="316" y2="104" stroke="#14b8a6" stroke-width="2" />
              </g>`
            : ""
        }
        ${
          layerState.bubble
            ? `<g id="layer-bubble">
                <rect x="18" y="18" width="205" height="46" rx="14" fill="#ffffff" stroke="#0f172a" stroke-width="2" />
                <polygon points="168,64 196,88 184,64" fill="#ffffff" />
                <text x="28" y="45" fill="#0f172a" font-size="11.5" font-weight="700" font-family="sans-serif">${lines[0]}</text>
                <rect x="196" y="184" width="208" height="44" rx="12" fill="#fef3c7" stroke="#b45309" stroke-width="2" />
                <text x="206" y="210" fill="#1c1917" font-size="11" font-weight="600" font-family="sans-serif">${lines[1]}</text>
              </g>`
            : ""
        }
      </svg>
    `;
  }

  document.querySelectorAll("[data-layer]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.layer;
      layerState[key] = !layerState[key];
      btn.classList.toggle("btn-primary", layerState[key]);
      renderSvgPanel();
    });
  });

  document.querySelectorAll("[data-locale]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeLocale = btn.dataset.locale;
      document.getElementById("preview-locale-pill").textContent = "Locale: " + activeLocale;
      appendLog(`Switched Stage-6 non-destructive locale option branch -> ${activeLocale}`);
      renderSvgPanel();
    });
  });

  document.getElementById("send-suggestion-btn").addEventListener("click", () => {
    const val = document.getElementById("anchor-suggestion-input").value.trim();
    if (!val) return;
    appendLog(`ucg.suggest -> ucg://cyber-lotus/comic/ep01-p04#bubble-1 ("${val}") -> surgical patch queued on Step 6`);
    reconcileStage(5, "surgical-patch");
  });

  renderComicStages();
  renderSvgPanel();
  appendLog("Initialized Pure-Alien EpisodeOptionDag (7 stages, O(1) multi-option pointers ready).");

  // LEVEL 2: L3 Compute Router Simulator (delegates to Alien WASM world_wasm_select_compute_tier when loaded)
  function updateComputeRouterSim() {
    const tier = document.getElementById("sim-sec-tier").value;
    const warm = document.getElementById("sim-warm-local").checked ? 1 : 0;
    const tee = document.getElementById("sim-tee-pool").checked ? 1 : 0;
    const cloud = document.getElementById("sim-cloud-spot").checked ? 1 : 0;
    const secCode = tier === "OrgPrivate" ? 0 : tier === "TeeAttested" ? 1 : 2;
    const out = document.getElementById("route-sim-output");

    const routeCode = alienWasmExports
      ? alienWasmExports.world_wasm_select_compute_tier(secCode, warm, tee, cloud)
      : warm
      ? 1
      : secCode === 0
      ? -1
      : secCode === 1
      ? tee ? 2 : -1
      : tee ? 2 : cloud ? 3 : -1;

    let decision = "";
    const ok = routeCode > 0;
    if (routeCode === 1) {
      decision = "Tier1WarmLocalMetalCuda (Apple Silicon Metal/AMX or Org CUDA — 0 external egress)";
    } else if (routeCode === 2) {
      decision = "Tier2AttestedGpuPool (Hardware TEE quote + 10% deterministic spot-check)";
    } else if (routeCode === 3) {
      decision = "Tier3CloudFailover (10% deterministic spot-check active)";
    } else if (secCode === 0) {
      decision = "BLOCKED (NoEligibleComputeTier): org_private IP never fails over to public or external pools.";
    } else if (secCode === 1) {
      decision = "BLOCKED (NoEligibleComputeTier): tee_attested workload rejected unattested cloud spot.";
    } else {
      decision = "BLOCKED: All fleet tiers offline.";
    }
    const tag = alienWasmExports ? "verified via world_wasm_select_compute_tier" : "JS fallback";
    out.innerHTML = `
      <div class="kpi-label">Selected Route (${tier} &middot; ${tag})</div>
      <div class="mono" style="margin-top:0.25rem;font-weight:700;color:${ok ? "var(--green)" : "var(--red)"};">${decision}</div>
    `;
  }
  ["sim-sec-tier", "sim-warm-local", "sim-tee-pool", "sim-cloud-spot"].forEach((id) => {
    document.getElementById(id).addEventListener("change", updateComputeRouterSim);
  });
  updateComputeRouterSim();

  // LEVEL 3: Interactive 8-Module Alien Graph, ARCADE Metrics & preview_impact Guard
  const MODULES = [
    { id: "hot-api-mcp-plane", file: "hot_api_mcp_plane.aln", layer: "presentation", x: 290, y: 24, entities: 19 },
    { id: "media-render-workers", file: "media_render_workers.aln", layer: "infrastructure", x: 70, y: 102, entities: 11 },
    { id: "typesetting-export-worker", file: "typesetting_export_worker.aln", layer: "infrastructure", x: 505, y: 102, entities: 9 },
    { id: "comic-pipeline", file: "comic_pipeline.aln", layer: "application", x: 290, y: 102, entities: 13 },
    { id: "attribution-evals", file: "attribution_evals.aln", layer: "domain", x: 145, y: 186, entities: 17 },
    { id: "dag-state-core", file: "dag_state_core.aln", layer: "domain", x: 375, y: 186, entities: 18 },
    { id: "governance-gates", file: "governance_gates.aln", layer: "foundation", x: 145, y: 268, entities: 13 },
    { id: "ucg-ip-graph", file: "ucg_ip_graph.aln", layer: "foundation", x: 375, y: 268, entities: 16 }
  ];

  const ALLOWED_EDGES = [
    ["hot-api-mcp-plane", "comic-pipeline"],
    ["comic-pipeline", "dag-state-core"],
    ["comic-pipeline", "attribution-evals"],
    ["comic-pipeline", "governance-gates"],
    ["media-render-workers", "dag-state-core"],
    ["media-render-workers", "attribution-evals"],
    ["typesetting-export-worker", "dag-state-core"],
    ["typesetting-export-worker", "ucg-ip-graph"],
    ["dag-state-core", "ucg-ip-graph"],
    ["attribution-evals", "ucg-ip-graph"]
  ];

  let selectedModId = "dag-state-core";

  function renderModuleGraph() {
    const byId = Object.fromEntries(MODULES.map((c) => [c.id, c]));
    let edgesSvg = "";
    ALLOWED_EDGES.forEach(([src, dst]) => {
      const a = byId[src];
      const b = byId[dst];
      const highlight = src === selectedModId || dst === selectedModId;
      const stroke = highlight ? "var(--accent)" : "var(--border-strong)";
      const width = highlight ? "2.6" : "1.5";
      edgesSvg += `<line x1="${a.x + 82}" y1="${a.y + 38}" x2="${b.x + 82}" y2="${b.y}" stroke="${stroke}" stroke-width="${width}" />`;
    });

    let nodesSvg = "";
    MODULES.forEach((c) => {
      const active = c.id === selectedModId;
      const fill = active ? "var(--accent-soft)" : "var(--bg-card)";
      const stroke = active ? "var(--accent)" : "var(--border-strong)";
      nodesSvg += `
        <g class="crate-node" data-mod="${c.id}" style="cursor:pointer;">
          <rect x="${c.x}" y="${c.y}" width="164" height="38" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${active ? 2.4 : 1.3}" />
          <text x="${c.x + 82}" y="${c.y + 17}" text-anchor="middle" fill="var(--text)" font-size="10.2" font-weight="700" font-family="monospace">${c.id}</text>
          <text x="${c.x + 82}" y="${c.y + 30}" text-anchor="middle" fill="var(--text-muted)" font-size="8.8" font-family="sans-serif">${c.layer} (${c.entities} .aln)</text>
        </g>
      `;
    });

    const container = document.getElementById("crate-graph-container");
    container.innerHTML = `<svg class="dep-svg" viewBox="0 0 700 322" role="img" aria-label="8-Module Pure-Alien Architecture Graph">${edgesSvg}${nodesSvg}</svg>`;
    container.querySelectorAll("[data-mod]").forEach((el) => {
      el.addEventListener("click", () => {
        selectedModId = el.dataset.mod;
        renderModuleGraph();
      });
    });

    const c = byId[selectedModId];
    const outgoing = ALLOWED_EDGES.filter(([s]) => s === c.id).map(([, d]) => d);
    const incoming = ALLOWED_EDGES.filter(([, d]) => d === c.id).map(([s]) => s);
    document.getElementById("crate-inspector-box").innerHTML = `
      <div class="kpi-label">Selected Pure-Alien Component &middot; Layer: ${c.layer}</div>
      <div class="mono" style="font-size:0.95rem;font-weight:700;color:var(--accent);margin:0.2rem 0;">src/world/${c.file}</div>
      <div style="font-size:0.8rem;color:var(--text-muted);">
        Entities: <strong>${c.entities}</strong> (cap &le; 20, <code>--caps none --strict-types</code>) &middot;
        Imports (Ce=${outgoing.length}): <code>${outgoing.join(", ") || "none (pure leaf)"}</code> &middot;
        Imported by (Ca=${incoming.length}): <code>${incoming.join(", ") || "entrypoint"}</code>
      </div>
    `;
  }
  renderModuleGraph();

  const fromSel = document.getElementById("preview-from");
  const toSel = document.getElementById("preview-to");
  MODULES.forEach((c) => {
    fromSel.add(new Option(c.id, c.id));
    toSel.add(new Option(c.id, c.id));
  });
  fromSel.value = "hot-api-mcp-plane";
  toSel.value = "media-render-workers";

  function evaluatePreviewImpact() {
    const src = fromSel.value;
    const dst = toSel.value;
    const box = document.getElementById("preview-result-box");
    if (src === dst) {
      box.innerHTML = '<div class="mono" style="color:var(--text-muted);">Same Alien module (internal cohesion edge — always allowed).</div>';
      return;
    }
    const isAllowed = ALLOWED_EDGES.some(([a, b]) => a === src && b === dst);
    if (isAllowed) {
      box.innerHTML = `<div class="mono" style="color:var(--green);font-weight:700;">ALLOWED: ${src} &rarr; ${dst}</div><div style="font-size:0.78rem;color:var(--text-muted);">Explicitly permitted in architecture.spec.json and points strictly inward/downward.</div>`;
    } else {
      let reason = "Violates architecture.spec.json strict inward dependency allowlist / layer rank ordering.";
      if (src === "hot-api-mcp-plane" && (dst === "media-render-workers" || dst === "typesetting-export-worker")) {
        reason = "FORBIDDEN (-1.4 MiB 6-Worker split rule): Hot API/MCP plane must dispatch heavy synthesis via async queue leases.";
      } else if (
        (src === "media-render-workers" && dst === "typesetting-export-worker") ||
        (src === "typesetting-export-worker" && dst === "media-render-workers")
      ) {
        reason = "FORBIDDEN: Worker planes are independent queue consumers and must not couple laterally.";
      }
      box.innerHTML = `<div class="mono" style="color:var(--red);font-weight:700;">WOULD VIOLATE: ${src} &rarr; ${dst}</div><div style="font-size:0.78rem;color:var(--text-muted);">${reason}</div>`;
    }
  }
  document.getElementById("preview-check-btn").addEventListener("click", evaluatePreviewImpact);
  evaluatePreviewImpact();

  function renderScorecard(data) {
    const m = data.metrics;
    const bal = Number(m.BalancedArchitectureScore).toFixed(4);
    document.getElementById("kpi-balanced").textContent = bal;
    document.getElementById("header-arcade-pill").textContent =
      `ARCADE ${bal} · ${data.verdict} · ${data.smells_total} Smells`;

    const ordered = [
      ["BalancedArchitectureScore", bal],
      ["PrincipleAlignmentScore", Number(m.PrincipleAlignmentScore).toFixed(4)],
      ["SmellDiscipline", Number(m.SmellDiscipline).toFixed(4)],
      ["RCI (Cohesion)", Number(m.RCI).toFixed(4)],
      ["TurboMQ / BasicMQ", `${Number(m.TurboMQ).toFixed(2)} / ${Number(m.BasicMQ).toFixed(2)}`],
      ["IntraConnectivity", Number(m.IntraConnectivity).toFixed(4)],
      ["InterConnectivity", Number(m.InterConnectivity).toFixed(4)],
      ["TwoWayPairRatio", Number(m.TwoWayPairRatio).toFixed(4)],
      ["Spec Coverage", `${(data.spec_coverage * 100).toFixed(0)}% (${data.num_entities} .aln)`]
    ];
    const grid = document.getElementById("arcade-metric-tiles");
    grid.innerHTML = ordered
      .map(
        ([k, v]) =>
          `<div class="metric-tile"><div class="m-name">${k}</div><div class="m-val">${v}</div></div>`
      )
      .join("");
  }

  renderScorecard(FALLBACK_SCORECARD);
  fetch("./arcade/scorecard.json")
    .then((r) => (r.ok ? r.json() : FALLBACK_SCORECARD))
    .then(renderScorecard)
    .catch(() => {});
})();
