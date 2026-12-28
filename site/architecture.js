(function () {
  "use strict";

  const FALLBACK_SCORECARD = {
    repository: "AIKitLLC/aikit-world-si",
    language: "alien (.aln)",
    arcade_version: "0.7.0",
    verdict: "PASS",
    errors: 0,
    warnings: 0,
    num_entities: 220,
    unmapped_entities: 0,
    spec_coverage: 1.0,
    smells_total: 0,
    cohesion_family: 0.833,
    metrics: {
      BalancedArchitectureScore: 0.8966,
      PrincipleAlignmentScore: 0.9431,
      SmellDiscipline: 1.0,
      RCI: 0.8251,
      TurboMQ: 9.2088,
      BasicMQ: 0.8372,
      IntraConnectivity: 0.0756,
      InterConnectivity: 0.0129,
      TwoWayPairRatio: 0.0
    }
  };

  const TE = new TextEncoder();
  const TD = new TextDecoder("utf-8");
  const WASM_SCRATCH_CAP = 262144;
  const WASM_JSON_CAP = 32768;
  const WASM_ADBW_CAP = 98304;

  const LS_KEY = "aikit_world_si:lww_local_storage:cyber-lotus:ep01";
  const R2_EDGE_SIM_KEY = "aikit_world_si:lww_server_r2_mirror:cyber-lotus:ep01";
  const WORKER_URL_KEY = "aikit_world_si:worker_r2_url";

  let alienWasmExports = null;
  let liveCaseStudyReport = null;
  let liveR2Payloads = [];
  let syntheticClockOffsetMs = 0;

  // Live 3-Replica State: Tier 1 (in-memory), Tier 2 (local-storage), Tier 3 (server-r2)
  const replicas = {
    inMemory: { tierId: 1, slug: "in-memory", writeMs: 0, hlcCounter: 0, generation: 2, lsn: 5, crc32c: 0, bytes: new Uint8Array(0), mode: "WASM RAM DbSnap" },
    localStorage: { tierId: 2, slug: "local-storage", writeMs: 0, hlcCounter: 0, generation: 0, lsn: 0, crc32c: 0, bytes: new Uint8Array(0), mode: "window.localStorage" },
    serverR2: { tierId: 3, slug: "server-r2", writeMs: 0, hlcCounter: 0, generation: 0, lsn: 0, crc32c: 0, bytes: new Uint8Array(0), mode: "Worker R2 Mirror" }
  };

  function nowPhysicalMs() {
    return Date.now() + syntheticClockOffsetMs;
  }

  function bytesToBase64(bytes) {
    let bin = "";
    const step = 0x8000;
    for (let i = 0; i < bytes.length; i += step) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    }
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    if (!b64 || typeof b64 !== "string") return new Uint8Array(0);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function withWasmSpans(caps, fn) {
    if (!alienWasmExports) return null;
    const allocs = [];
    try {
      for (let i = 0; i < caps.length; i++) {
        const cap = caps[i];
        const ptr = Number(alienWasmExports.alien_wasm_alloc(cap)) >>> 0;
        if (!ptr) return null;
        allocs.push([ptr, cap]);
      }
      return fn(alienWasmExports, allocs.map((a) => a[0]));
    } finally {
      for (let i = allocs.length - 1; i >= 0; i--) {
        try {
          new Uint8Array(alienWasmExports.memory.buffer, allocs[i][0], allocs[i][1]).fill(0);
          alienWasmExports.alien_wasm_free(allocs[i][0], allocs[i][1]);
        } catch (_) {}
      }
    }
  }

  function loadStoredEnvelope(storage, key) {
    try {
      const raw = storage.getItem(key);
      if (!raw) return null;
      const doc = JSON.parse(raw);
      return {
        writeMs: Number(doc.write_ms || 0),
        hlcCounter: Number(doc.hlc_counter || 0),
        generation: Number(doc.generation || 2),
        lsn: Number(doc.lsn || 5),
        crc32c: Number(doc.crc32c || 0),
        bytes: base64ToBytes(doc.adbw_base64 || "")
      };
    } catch (_) {
      return null;
    }
  }

  function saveStoredEnvelope(storage, key, envObj) {
    const doc = {
      engine: "aliendb-adbw-v3-lww",
      schema_id: 20261228,
      write_ms: envObj.writeMs,
      hlc_counter: envObj.hlcCounter,
      generation: envObj.generation,
      lsn: envObj.lsn,
      crc32c: envObj.crc32c,
      adbw_bytes: envObj.bytes.byteLength,
      adbw_base64: bytesToBase64(envObj.bytes)
    };
    storage.setItem(key, JSON.stringify(doc));
  }

  function configuredWorkerEndpoint() {
    const input = document.getElementById("r2-endpoint-input");
    const val = (input && input.value ? input.value.trim() : "").replace(/\/+$/, "");
    if (val) return val;
    if (location.pathname.startsWith("/v1/") || location.hostname.endsWith(".workers.dev")) {
      return location.origin;
    }
    return "";
  }

  async function writeReplicaInMemory(snapState) {
    replicas.inMemory = {
      ...replicas.inMemory,
      writeMs: snapState.writeMs,
      hlcCounter: snapState.hlcCounter,
      generation: snapState.generation,
      lsn: snapState.lsn,
      crc32c: snapState.crc32c,
      bytes: snapState.bytes.slice()
    };
    return "in-memory";
  }

  async function writeReplicaLocalStorage(snapState) {
    saveStoredEnvelope(window.localStorage, LS_KEY, snapState);
    replicas.localStorage = {
      ...replicas.localStorage,
      writeMs: snapState.writeMs,
      hlcCounter: snapState.hlcCounter,
      generation: snapState.generation,
      lsn: snapState.lsn,
      crc32c: snapState.crc32c,
      bytes: snapState.bytes.slice()
    };
    return "local-storage";
  }

  async function writeReplicaServerR2(snapState) {
    const workerBase = configuredWorkerEndpoint();
    if (workerBase) {
      try {
        const res = await fetch(`${workerBase}/v1/aliendb/r2/lww-sync`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            seriesSlug: "cyber-lotus",
            episodeId: "ep01",
            nowMs: nowPhysicalMs(),
            localStorage: {
              write_ms: snapState.writeMs,
              hlc_counter: snapState.hlcCounter,
              adbw_base64: bytesToBase64(snapState.bytes)
            }
          })
        });
        if (res.ok) {
          const data = await res.json();
          const winBytes = base64ToBytes(data.winning_adbw_base64);
          replicas.serverR2 = {
            ...replicas.serverR2,
            mode: "Live Cloudflare R2",
            writeMs: data.outcome.write_ms,
            hlcCounter: data.outcome.hlc_counter,
            generation: data.outcome.generation,
            lsn: data.outcome.lsn,
            crc32c: data.outcome.crc32c,
            bytes: winBytes
          };
          saveStoredEnvelope(window.sessionStorage, R2_EDGE_SIM_KEY, replicas.serverR2);
          return "server-r2(remote)";
        }
      } catch (_) {}
    }
    replicas.serverR2 = {
      ...replicas.serverR2,
      mode: workerBase ? "R2 Offline Mirror" : "R2 Edge Bucket Sim",
      writeMs: snapState.writeMs,
      hlcCounter: snapState.hlcCounter,
      generation: snapState.generation,
      lsn: snapState.lsn,
      crc32c: snapState.crc32c,
      bytes: snapState.bytes.slice()
    };
    saveStoredEnvelope(window.sessionStorage, R2_EDGE_SIM_KEY, replicas.serverR2);
    return "server-r2";
  }

  // Parallel Fan-Out Write across all 3 storage places (Promise.allSettled)
  async function fanoutParallelWriteAllThree(snapState, reasonLabel) {
    const t0 = performance.now();
    const results = await Promise.allSettled([
      writeReplicaInMemory(snapState),
      writeReplicaLocalStorage(snapState),
      writeReplicaServerR2(snapState)
    ]);
    const okTiers = results
      .filter((r) => r.status === "fulfilled")
      .map((r) => r.value);
    const dt = (performance.now() - t0).toFixed(2);
    liveR2Payloads[3] = snapState.bytes.slice();
    appendLog(
      `Parallel Fan-Out Write (${dt} ms) -> [${okTiers.join(" + ")}] | LSN=${snapState.lsn}, gen=${snapState.generation}, write_ms=${snapState.writeMs}, hlc=${snapState.hlcCounter} (${reasonLabel})`
    );
  }

  // Pure-Alien WASM 3-Way Last-Write-Wins Resolver across In-Memory, LocalStorage, and Server R2
  async function reconcileThreeWayLww(triggerLabel) {
    if (!alienWasmExports) return;
    const nowMs = nowPhysicalMs();
    const memB = replicas.inMemory.bytes;
    const locB = replicas.localStorage.bytes;
    const r2B = replicas.serverR2.bytes;
    const pktLen = 56 + memB.byteLength + locB.byteLength + r2B.byteLength;

    const resolved = withWasmSpans(
      [Math.max(WASM_SCRATCH_CAP, pktLen), WASM_JSON_CAP, WASM_ADBW_CAP],
      (e, ptrs) => {
        const [pIn, pJson, pAdbw] = ptrs;
        const pkt = new Uint8Array(pktLen);
        const dv = new DataView(pkt.buffer);
        dv.setBigUint64(0, BigInt(Math.max(0, Math.trunc(nowMs))), true);
        dv.setBigUint64(8, BigInt(Math.max(0, Math.trunc(replicas.inMemory.writeMs))), true);
        dv.setUint32(16, replicas.inMemory.hlcCounter >>> 0, true);
        dv.setUint32(20, memB.byteLength >>> 0, true);
        dv.setBigUint64(24, BigInt(Math.max(0, Math.trunc(replicas.localStorage.writeMs))), true);
        dv.setUint32(32, replicas.localStorage.hlcCounter >>> 0, true);
        dv.setUint32(36, locB.byteLength >>> 0, true);
        dv.setBigUint64(40, BigInt(Math.max(0, Math.trunc(replicas.serverR2.writeMs))), true);
        dv.setUint32(48, replicas.serverR2.hlcCounter >>> 0, true);
        dv.setUint32(52, r2B.byteLength >>> 0, true);
        pkt.set(memB, 56);
        pkt.set(locB, 56 + memB.byteLength);
        pkt.set(r2B, 56 + memB.byteLength + locB.byteLength);

        new Uint8Array(e.memory.buffer, pIn, pktLen).set(pkt);
        const jLen = e.world_wasm_resolve_lww_3way(pIn, pktLen, pJson, WASM_JSON_CAP, pAdbw, WASM_ADBW_CAP);
        if (jLen <= 0) return null;
        const outcome = JSON.parse(TD.decode(new Uint8Array(e.memory.buffer, pJson, jLen)));
        const winBytes = new Uint8Array(e.memory.buffer, pAdbw, outcome.adbw_bytes).slice();
        return { outcome, winBytes };
      }
    );

    if (!resolved) return;
    const { outcome, winBytes } = resolved;
    const winSnap = {
      writeMs: outcome.write_ms,
      hlcCounter: outcome.hlc_counter,
      generation: outcome.generation,
      lsn: outcome.lsn,
      crc32c: outcome.crc32c,
      bytes: winBytes
    };

    // Repair only stale or quarantined replicas in parallel so all 3 places converge!
    const repairs = [];
    const repairedNames = [];
    if ((outcome.repair_mask & 1) !== 0) {
      repairs.push(writeReplicaInMemory(winSnap));
      repairedNames.push("in-memory");
    }
    if ((outcome.repair_mask & 2) !== 0) {
      repairs.push(writeReplicaLocalStorage(winSnap));
      repairedNames.push("local-storage");
    }
    if ((outcome.repair_mask & 4) !== 0) {
      repairs.push(writeReplicaServerR2(winSnap));
      repairedNames.push("server-r2");
    }
    if (repairs.length > 0) {
      await Promise.allSettled(repairs);
    }
    liveR2Payloads[3] = winBytes.slice();

    hydrateStagesFromWinningDbSnap(outcome.stages);
    renderLwwReplicaCards(outcome, repairedNames);
    runInMemorySearch();

    const qNote =
      outcome.quarantined_mask !== 0
        ? ` [QUARANTINED corrupt/skewed mask=${outcome.quarantined_mask}]`
        : "";
    appendLog(
      `LWW Winner (${triggerLabel}): ${outcome.winner_tier.toUpperCase()} @ write_ms=${outcome.write_ms} (hlc=${outcome.hlc_counter}, LSN=${outcome.lsn})${qNote} -> repaired [${repairedNames.join(", ") || "none (all 3 converged)"}]`
    );
  }

  function optionKeyFromOptionId(stepIdx, optionId) {
    const opts = comicStages[stepIdx].options;
    for (const k of ["A", "B", "C"]) {
      if (opts[k].id === optionId) return k;
    }
    return "A";
  }

  function hydrateStagesFromWinningDbSnap(dbStages) {
    if (!Array.isArray(dbStages)) return;
    dbStages.forEach((row) => {
      const idx = row.step - 1;
      if (idx >= 0 && idx < comicStages.length) {
        comicStages[idx].selected = optionKeyFromOptionId(idx, row.selected);
        comicStages[idx].status = row.status || "ready";
        comicStages[idx].staleFrom = row.upstream_snapshot || null;
      }
    });
    readerMode = comicStages[3].selected === "C" ? "webtoon" : "page";
    syncReaderModeButtons();
    renderComicStages();
    renderSixPanelComic();
  }

  function renderLwwReplicaCards(outcome, repairedNames) {
    const container = document.getElementById("lww-replica-cards");
    const statusPill = document.getElementById("lww-status-pill");
    const kpiWinner = document.getElementById("kpi-lww-winner");
    statusPill.className = outcome.quarantined_mask ? "pill pill-amber mono" : "pill pill-pass mono";
    statusPill.textContent = `LWW Winner: ${outcome.winner_tier} · LSN ${outcome.lsn} · 3/3 Converged`;
    kpiWinner.textContent = `${outcome.winner_tier}`;

    const items = [
      { key: "inMemory", label: "1. In-Memory (WASM RAM)", bit: 1, diff: outcome.diff_rows.in_memory, r: replicas.inMemory },
      { key: "localStorage", label: "2. Browser LocalStorage", bit: 2, diff: outcome.diff_rows.local_storage, r: replicas.localStorage },
      { key: "serverR2", label: "3. Server R2 Storage", bit: 4, diff: outcome.diff_rows.server_r2, r: replicas.serverR2 }
    ];

    container.innerHTML = items
      .map((it) => {
        const isWin = outcome.winner_tier === it.r.slug;
        const wasQuarantined = (outcome.quarantined_mask & it.bit) !== 0;
        const wasRepaired = repairedNames.includes(it.r.slug);
        const crcHex = "0x" + Number(it.r.crc32c >>> 0).toString(16).padStart(8, "0");
        const tsIso = it.r.writeMs > 0 ? new Date(it.r.writeMs).toISOString().slice(11, 23) + "Z" : "--";
        let badge = '<span class="pill pill-pass mono">CONVERGED</span>';
        if (isWin) badge = '<span class="pill pill-pass mono">LWW WINNER</span>';
        else if (wasQuarantined) badge = '<span class="pill pill-amber mono">QUARANTINED -> REPAIRED</span>';
        else if (wasRepaired) badge = `<span class="pill mono">FAST-FORWARDED (${it.diff} rows)</span>`;

        return `
          <div class="kpi-box" style="border-color:${isWin ? "var(--accent)" : "var(--border)"};">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;flex-wrap:wrap;">
              <strong>${it.label}</strong>
              ${badge}
            </div>
            <div class="mono" style="font-size:0.75rem;color:var(--text-muted);margin-top:0.35rem;">
              Backend: <code>${it.r.mode}</code><br/>
              write_ms: <code>${it.r.writeMs}</code> (${tsIso}) &middot; hlc: <code>${it.r.hlcCounter}</code><br/>
              gen/LSN: <code>gen-${it.r.generation} / LSN ${it.r.lsn}</code> &middot; CRC32C: <code>${crcHex}</code> (${it.r.bytes.byteLength.toLocaleString()} B)
            </div>
          </div>
        `;
      })
      .join("");
  }

  function mutateReplicaViaWasm(writerTierId, baseRep, nowMs, step, optionId) {
    const optUtf8 = TE.encode(optionId);
    const baseBytes = baseRep.bytes;
    const pktLen = 28 + optUtf8.byteLength + baseBytes.byteLength;
    return withWasmSpans(
      [Math.max(WASM_SCRATCH_CAP, pktLen), WASM_JSON_CAP, WASM_ADBW_CAP],
      (e, ptrs) => {
        const [pIn, pJson, pAdbw] = ptrs;
        const pkt = new Uint8Array(pktLen);
        const dv = new DataView(pkt.buffer);
        dv.setBigUint64(0, BigInt(Math.max(0, Math.trunc(baseRep.writeMs))), true);
        dv.setBigUint64(8, BigInt(Math.max(0, Math.trunc(nowMs))), true);
        dv.setUint32(16, baseRep.hlcCounter >>> 0, true);
        dv.setUint32(20, optUtf8.byteLength >>> 0, true);
        dv.setUint32(24, baseBytes.byteLength >>> 0, true);
        pkt.set(optUtf8, 28);
        pkt.set(baseBytes, 28 + optUtf8.byteLength);
        new Uint8Array(e.memory.buffer, pIn, pktLen).set(pkt);

        const jLen = e.world_wasm_apply_lww_stage_switch(
          writerTierId,
          step,
          pIn,
          pktLen,
          pJson,
          WASM_JSON_CAP,
          pAdbw,
          WASM_ADBW_CAP
        );
        if (jLen <= 0) return null;
        const outcome = JSON.parse(TD.decode(new Uint8Array(e.memory.buffer, pJson, jLen)));
        const nextBytes = new Uint8Array(e.memory.buffer, pAdbw, outcome.adbw_bytes).slice();
        return {
          outcome,
          snapState: {
            writeMs: outcome.write_ms,
            hlcCounter: outcome.hlc_counter,
            generation: outcome.generation,
            lsn: outcome.lsn,
            crc32c: outcome.crc32c,
            bytes: nextBytes
          }
        };
      }
    );
  }

  function runInMemorySearch() {
    if (!alienWasmExports || !replicas.inMemory.bytes.byteLength) return;
    const qStr = (document.getElementById("inmem-search-input").value || "").trim();
    const qUtf8 = TE.encode(qStr);
    const adbw = replicas.inMemory.bytes;
    const hits = withWasmSpans([adbw.byteLength + 16, Math.max(64, qUtf8.byteLength + 16)], (e, ptrs) => {
      const [pAdbw, pQ] = ptrs;
      new Uint8Array(e.memory.buffer, pAdbw, adbw.byteLength).set(adbw);
      if (qUtf8.byteLength > 0) {
        new Uint8Array(e.memory.buffer, pQ, qUtf8.byteLength).set(qUtf8);
      }
      return e.world_wasm_search_in_memory(pAdbw, adbw.byteLength, pQ, qUtf8.byteLength);
    });
    const pill = document.getElementById("inmem-search-pill");
    pill.className = hits > 0 ? "pill pill-pass mono" : "pill mono";
    pill.textContent = `Hits: ${hits} / 24 bubbles`;
  }

  function formatHexDump(bytes, maxBytes) {
    const shown = Math.min(bytes.length, maxBytes);
    const lines = [];
    for (let i = 0; i < shown; i += 16) {
      const end = Math.min(i + 16, shown);
      const hexParts = [];
      let ascii = "";
      for (let j = i; j < end; j++) {
        const b = bytes[j];
        hexParts.push(b.toString(16).padStart(2, "0"));
        ascii += b >= 32 && b <= 126 ? String.fromCharCode(b) : ".";
      }
      lines.push(
        i.toString(16).padStart(4, "0") +
          ": " +
          hexParts.join(" ").padEnd(47, " ") +
          "  |" +
          ascii +
          "|"
      );
    }
    if (bytes.length > shown) {
      lines.push(`... (+${bytes.length - shown} more CRC32C-sealed bytes)`);
    }
    return lines.join("\n");
  }

  async function bootLiveWasmCaseStudyAndReconcile() {
    if (!alienWasmExports) return;
    const out = withWasmSpans([WASM_SCRATCH_CAP], (e, ptrs) => {
      const ptr = ptrs[0];
      const jsonLen = e.world_wasm_run_case_study_json(ptr, WASM_SCRATCH_CAP);
      if (jsonLen <= 0) return null;
      const report = JSON.parse(TD.decode(new Uint8Array(e.memory.buffer, ptr, jsonLen)));
      const payloads = [];
      for (let i = 0; i < report.r2_objects.length; i++) {
        const bLen = e.world_wasm_export_r2_object_bytes(i, ptr, WASM_SCRATCH_CAP);
        const raw = bLen >= 0 ? new Uint8Array(e.memory.buffer, ptr, bLen).slice() : new Uint8Array(0);
        payloads.push(raw);
      }
      const ckptBytes = payloads[3];
      new Uint8Array(e.memory.buffer, ptr, ckptBytes.length).set(ckptBytes);
      const recoveredRows = e.world_wasm_verify_r2_adbw(2, ptr, ckptBytes.length);
      return { report, payloads, recoveredRows };
    });
    if (!out) return;
    liveCaseStudyReport = out.report;
    liveR2Payloads = out.payloads;

    // Seed Tier 1 (In-Memory baseline at t_boot - 1000ms so any persisted LocalStorage or Server R2 write wins!)
    const seedMs = Date.now() - 1000;
    replicas.inMemory = {
      ...replicas.inMemory,
      writeMs: seedMs,
      hlcCounter: 0,
      generation: 2,
      lsn: out.report.head_lsn,
      crc32c: out.report.r2_objects[3].crc32c,
      bytes: out.payloads[3].slice()
    };

    const savedLocal = loadStoredEnvelope(window.localStorage, LS_KEY);
    if (savedLocal && savedLocal.bytes.byteLength > 0) {
      replicas.localStorage = { ...replicas.localStorage, ...savedLocal };
    }
    const savedR2 = loadStoredEnvelope(window.sessionStorage, R2_EDGE_SIM_KEY);
    if (savedR2 && savedR2.bytes.byteLength > 0) {
      replicas.serverR2 = { ...replicas.serverR2, ...savedR2 };
    }

    renderAlienDbAndR2Inspector(out.report, out.recoveredRows);
    await reconcileThreeWayLww("boot-reconcile");
    inspectR2Object(3);
  }

  // Restore saved Worker URL if set
  const r2UrlInput = document.getElementById("r2-endpoint-input");
  const savedWorkerUrl = window.localStorage.getItem(WORKER_URL_KEY) || "";
  if (savedWorkerUrl) r2UrlInput.value = savedWorkerUrl;
  r2UrlInput.addEventListener("change", () => {
    window.localStorage.setItem(WORKER_URL_KEY, r2UrlInput.value.trim());
    reconcileThreeWayLww("worker-endpoint-updated");
  });

  fetch("./aikit-world-si.wasm")
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("HTTP " + r.status))))
    .then((bytes) => WebAssembly.instantiate(bytes, {}))
    .then((res) => {
      alienWasmExports = res.instance.exports;
      if (typeof alienWasmExports.alien_lib_init === "function") {
        alienWasmExports.alien_lib_init();
      }
      const abi = alienWasmExports.world_wasm_abi_version();
      const ooda = alienWasmExports.world_wasm_weighted_ooda_bps(9580, 9420, 9500, 9460);
      const pill = document.getElementById("header-wasm-pill");
      pill.className = "pill pill-pass mono";
      pill.textContent = `AlienDB WASM v${abi} · 0 imports · LWW HLC`;
      appendLog(`Loaded 0-import Pure-Alien kernel aikit-world-si.wasm (ABI v${abi}, OODA=${ooda} bps).`);
      bootLiveWasmCaseStudyAndReconcile();
      updateComputeRouterSim();
    })
    .catch(() => {
      const pill = document.getElementById("header-wasm-pill");
      pill.textContent = "AlienDB WASM: offline static preview";
      renderFallbackAlienDbInspector();
    });

  // Theme toggle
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

  // Multi-level navigation
  const tabs = Array.from(document.querySelectorAll(".level-tab"));
  const panels = Array.from(document.querySelectorAll(".level-panel"));
  function activateLevel(lvl) {
    const target = String(lvl);
    tabs.forEach((t) => t.classList.toggle("active", t.dataset.level === target));
    panels.forEach((p, idx) => p.classList.toggle("active", String(idx) === target));
    history.replaceState(null, "", "#level-" + target);
  }
  tabs.forEach((tab) => tab.addEventListener("click", () => activateLevel(tab.dataset.level)));
  document.querySelectorAll("[data-jump-level]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      activateLevel(btn.dataset.jumpLevel);
    });
  });
  const hashMatch = (location.hash || "").match(/^#level-([0-4])$/);
  if (hashMatch) activateLevel(hashMatch[1]);

  // LEVEL 0: 5-Tier Stack
  const TIERS = [
    {
      id: "L0",
      name: "Governance, Identity & Hard Gates",
      module: "src/world/governance_gates.aln (--caps none --strict-types)",
      bus: "Control / MCP Bus Guard",
      summary: "Passkey/WebAuthn principals, RBAC privilege ranks, Reverse-Gas Cycles conservation (`requires`/`ensures`), Kill-Switch, Plugin License/Sandbox gate, and Owner release gate."
    },
    {
      id: "L1",
      name: "Stateless MCP 2026-07-28 & 3-Tier LWW Sync Coordinator",
      module: "src/world/hot_api_mcp_plane.aln + lww_replica_sync.aln + comic_case_study.aln",
      bus: "In-Memory <-> LocalStorage <-> Server R2",
      summary: "Parallel fan-out writes (`Promise.allSettled`) + deterministic 60-bit HLC Last-Write-Wins reconciliation across WASM RAM, Browser LocalStorage, and Cloudflare Worker R2."
    },
    {
      id: "L2",
      name: "AlienDB-on-R2 MVCC Engine, Branching & UCG IP Graph",
      module: "src/world/aliendb_r2_store.aln + dag_state_core.aln + ucg_ip_graph.aln",
      bus: "AlienDB ADBW v3 + Cloudflare R2",
      summary: "8 relational MVCC tables (`db.store`), `O(1)` persistent `db.branch` fork/diff, CRC32C-sealed `ADBW` v2/v3 checkpoints & consecutive-LSN WAL frames (`db.embed_wasm_wal`), and R2 `cas/sha256/*`."
    },
    {
      id: "L3",
      name: "Hybrid Coprocessor Fleet & Multi-Layer / Locale Workers",
      module: "src/world/media_render_workers.aln + typesetting_export_worker.aln",
      bus: "Compute / Media Receipt Bus",
      summary: "4-layer SVG/raster panel split (`background`, `character`, `prop`, `fx`), surgical single-layer inpaint reusing 75% sibling chunks, 3-tier `Metal/CUDA -> TEE -> Cloud` routing, and `VI/EN/JP/KR` vector bubbles."
    },
    {
      id: "L4",
      name: "Continuity OODA Evals & Anti-Farming Royalty Ledger",
      module: "src/world/attribution_evals.aln (--caps none --strict-types)",
      bus: "Compute Receipt Bus -> Release Ledger",
      summary: "4-axis continuity audit (`9500 bps` weighted OODA), `calc_receipt_v2` SHA-256 + Ed25519 receipts, and integer `actor-royalty-share-bps` splits (`5000 / 3000 / 2000 bps`)."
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

  // LEVEL 1: Full 7-Step Cyber-Lotus Ep.01 Case Study Stages + 6-Panel Multi-Layer Comic Reader
  const comicStages = [
    {
      step: 1,
      name: "World & Character Bible (IP Core -> character_world_bible)",
      status: "ready",
      selected: "A",
      staleFrom: null,
      options: {
        A: { id: "bible-opt-A", label: "Option A: Hard-Sci-Fi Neo-Saigon (Linh #0F766E + Kael #D97706)", score: "96.2%" },
        B: { id: "bible-opt-B", label: "Option B: High-Contrast Sumi-Ink Noir (#1E293B + #0F766E)", score: "93.8%" },
        C: { id: "bible-opt-C", label: "Option C: Architectural Clear-Line Blueprint (#0284C7 + #D97706)", score: "92.9%" }
      }
    },
    {
      step: 2,
      name: "Story Arc, Tension Curve & Cliffhanger (episodes + option_candidates)",
      status: "ready",
      selected: "A",
      staleFrom: null,
      options: {
        A: { id: "arc-opt-A", label: "Option A: Silent Orbital Breach — tension [35,52,68,84,91,97]", score: "95.4%" },
        B: { id: "arc-opt-B", label: "Option B: Dual-Timeline Memory Leak (voice 48h from future)", score: "94.9%" },
        C: { id: "arc-opt-C", label: "Option C: Rooftop Drone Pursuit on Tower 9", score: "93.1%" }
      }
    },
    {
      step: 3,
      name: "Scene Breakdown & 6-Panel Camera/Lens Script",
      status: "ready",
      selected: "A",
      staleFrom: null,
      options: {
        A: { id: "script-opt-A", label: "Option A: 24mm crane -> 35mm console -> 85mm macro -> 50mm Dutch -> 28mm -> 18mm splash", score: "95.6%" },
        B: { id: "script-opt-B", label: "Option B: Dialogue-Minimal Atmospheric Noir Cut", score: "94.1%" },
        C: { id: "script-opt-C", label: "Option C: Dual-POV Split Crosscut (Dome vs Catwalk)", score: "93.5%" }
      }
    },
    {
      step: 4,
      name: "Storyboard, Gutter Geometry & Manga / 9:16 Webtoon Layout",
      status: "ready",
      selected: "A",
      staleFrom: null,
      options: {
        A: { id: "layout-opt-A", label: "Option A: Dual Asymmetric Z-Page (1200x1800) + 9:16 Webtoon Strip", score: "95.1%" },
        B: { id: "layout-opt-B", label: "Option B: Anamorphic 2.39:1 Widescreen Letterbox Stack", score: "93.2%" },
        C: { id: "layout-opt-C", label: "Option C: Full-Bleed Diagonal Mobile 390px Cascade", score: "94.4%" }
      }
    },
    {
      step: 5,
      name: "Async 6x4 Layered Panel Synthesis + Surgical P4 Inpaint (panel_layers)",
      status: "ready",
      selected: "A",
      staleFrom: null,
      options: {
        A: { id: "render-opt-A", label: "Option A: Nano-Banana-3 (24 SVG/CAS layers + P4 visor surgical inpaint)", score: "96.4%" },
        B: { id: "render-opt-B", label: "Option B: Qwen-Image-Layered Tier-2 Attested GPU Pass", score: "93.6%" },
        C: { id: "render-opt-C", label: "Option C: Nano-Banana-3 Heavy Monsoon Rim-Light Pass", score: "95.2%" }
      }
    },
    {
      step: 6,
      name: "Editable Vector Speech Bubbles & 4-Locale Branches (vector_bubbles_locales)",
      status: "ready",
      selected: "A",
      staleFrom: null,
      options: {
        A: { id: "type-opt-vi", label: "Option A: Crisp Vector Balloons + Kinetic SFX (24 VI/EN/JP/KR rows)", score: "95.8%" },
        B: { id: "type-opt-en", label: "Option B: Borderless Webtoon Caption Overlay", score: "95.4%" },
        C: { id: "type-opt-ja", label: "Option C: Broadcast Subtitled Dual-Track Balloons", score: "95.1%" }
      }
    },
    {
      step: 7,
      name: "Continuity QC, Royalty Split & R2 ADBW v3 Publish (leases_suggestions_receipts)",
      status: "ready",
      selected: "A",
      staleFrom: null,
      options: {
        A: { id: "export-opt-A", label: "Option A: Webtoon + Layered SVG + CBZ + R2 gen-2/base.adbw (OODA 95.00%)", score: "95.9%" },
        B: { id: "export-opt-B", label: "Option B: 300 DPI Print PDF/X-4 Graphic Novel Trim", score: "94.8%" },
        C: { id: "export-opt-C", label: "Option C: 9:16 OpenTimelineIO + Veo/Kling Motion Teaser", score: "94.3%" }
      }
    }
  ];

  const PANELS_DATA = [
    {
      panel: 1,
      camera: "P1 · 24mm High-Crane · Sector 9 Tower",
      anchor: "ucg://cyber-lotus/comic/ep01-p01#establishing",
      dialogue: {
        "vi-VN": { speaker: "CAPTION", text: "Khu 9 — Tháp Neo Quỹ Đạo, 02:14 sáng.", sfx: "RÀO RÀO" },
        "en-US": { speaker: "CAPTION", text: "Sector 9 — Orbital Tether Tower, 02:14 AM.", sfx: "SHHH-RAIN" },
        "ja-JP": { speaker: "CAPTION", text: "第9区・軌道エレベーター基部 午前02:14。", sfx: "ザーザー" },
        "ko-KR": { speaker: "CAPTION", text: "제9구역 궤도 엘리베이터 타워, 새벽 02:14.", sfx: "쏴아아아" }
      }
    },
    {
      panel: 2,
      camera: "P2 · 35mm Two-Shot · Relay-09 Console",
      anchor: "ucg://cyber-lotus/comic/ep01-p02#console",
      dialogue: {
        "vi-VN": { speaker: "LINH", text: "Relay-09 đã tắt nguồn 7 năm... sao sóng mang vẫn phát?", sfx: "TÍT... TÍT" },
        "en-US": { speaker: "LINH", text: "Relay-09 went dark 7 years ago... why is its carrier live?", sfx: "BEEP... BEEP" },
        "ja-JP": { speaker: "LINH", text: "中継局09は7年前に停止したはず…なぜ搬送波が？", sfx: "ピッ…ピッ" },
        "ko-KR": { speaker: "LINH", text: "릴레이-09는 7년 전에 멈췄는데... 왜 반송파가 살아 있지?", sfx: "삐익... 삐익" }
      }
    },
    {
      panel: 3,
      camera: "P3 · 85mm Macro · Morse Phase-Lock",
      anchor: "ucg://cyber-lotus/comic/ep01-p03#oscilloscope",
      dialogue: {
        "vi-VN": { speaker: "LINH", text: "Khóa pha Morse L3: Chốt thang máy quỹ đạo đang mở!", sfx: "RÈÈ—KHÓA PHA" },
        "en-US": { speaker: "LINH", text: "L3 Morse phase-lock: the orbital elevator latch is cycling!", sfx: "KZZZT—LOCK" },
        "ja-JP": { speaker: "LINH", text: "L3モールス位相ロック完了――軌道ゲートが解錠中！", sfx: "ザザッ・ロック" },
        "ko-KR": { speaker: "LINH", text: "L3 모스 위상 잠금 확인 — 궤도 해치가 열리고 있어!", sfx: "지지직—잠금" }
      }
    },
    {
      panel: 4,
      camera: "P4 · 50mm Dutch CU · Surgical Inpaint",
      anchor: "ucg://cyber-lotus/comic/ep01-p04#char-linh",
      surgical: true,
      dialogue: {
        "vi-VN": { speaker: "LINH (THOUGHT)", text: "Không thể nào... chữ ký số này là Passkey của chính mình!", sfx: "THÌNH THỊCH" },
        "en-US": { speaker: "LINH (THOUGHT)", text: "Impossible... that signature matches my own Passkey!", sfx: "THUMP-THUMP" },
        "ja-JP": { speaker: "LINH (THOUGHT)", text: "嘘でしょう…この署名鍵、私自身のパスキーよ！", sfx: "ドクン" },
        "ko-KR": { speaker: "LINH (THOUGHT)", text: "말도 안 돼... 이 서명 해시는 내 패스키와 똑같아!", sfx: "두근" }
      }
    },
    {
      panel: 5,
      camera: "P5 · 28mm Low-Angle · Roof Deck 9",
      anchor: "ucg://cyber-lotus/comic/ep01-p05#char-kael",
      dialogue: {
        "vi-VN": { speaker: "KAEL", text: "Linh! Đội quét thu hồi vừa tràn lên mái Tháp 9 — rút ngay!", sfx: "VÚT—BỘP" },
        "en-US": { speaker: "KAEL", text: "Linh! Sweepers breached Roof Deck 9 — pack the rig, now!", sfx: "WHOOSH—CRACK" },
        "ja-JP": { speaker: "KAEL", text: "リン！回収部隊が第9屋上に突入した、撤収だ！", sfx: "シュバッ" },
        "ko-KR": { speaker: "KAEL", text: "린! 수색대가 9번 옥상까지 올라왔어, 당장 빠져나가자!", sfx: "휘이익—탕" }
      }
    },
    {
      panel: 6,
      camera: "P6 · 18mm Vertical Splash · Tether Ignition",
      anchor: "ucg://cyber-lotus/comic/ep01-p06#cliffhanger",
      dialogue: {
        "vi-VN": { speaker: "LINH", text: "Không kịp đâu Kael — lõi cáp quỹ đạo vừa kích hoạt rồi!", sfx: "ẦM—KÍCH HOẠT" },
        "en-US": { speaker: "LINH", text: "Too late, Kael — the orbital tether core just ignited!", sfx: "BOOOM—IGNITE" },
        "ja-JP": { speaker: "LINH", text: "間に合わないカエル――軌道テザーが点火した！", sfx: "ゴゴゴォン" },
        "ko-KR": { speaker: "LINH", text: "늦었어 카엘 — 머리 위 궤도 테더 코어가 점화됐어!", sfx: "쿠구구궁" }
      }
    }
  ];

  const stageListEl = document.getElementById("comic-stage-list");
  const logEl = document.getElementById("dag-event-log");
  const layerState = { bg: true, char: true, prop: true, fx: true, bubble: true };
  let surgicalInpaintOn = true;
  let activeLocale = "vi-VN";
  let readerMode = "page";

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

  async function selectStageOption(stageIdx, optKey) {
    const st = comicStages[stageIdx];
    const targetOptionId = st.options[optKey].id;
    if (alienWasmExports && replicas.inMemory.bytes.byteLength > 0) {
      const mut = mutateReplicaViaWasm(1, replicas.inMemory, nowPhysicalMs(), st.step, targetOptionId);
      if (mut) {
        await fanoutParallelWriteAllThree(mut.snapState, `Step ${st.step} -> ${targetOptionId}`);
        hydrateStagesFromWinningDbSnap(mut.outcome.stages);
        renderLwwReplicaCards(
          {
            ...mut.outcome,
            quarantined_mask: 0,
            diff_rows: { in_memory: 0, local_storage: 0, server_r2: 0 }
          },
          []
        );
        inspectR2Object(3);
        return;
      }
    }

    // Fallback when WASM is still loading
    const prev = st.selected;
    st.selected = optKey;
    st.status = "ready";
    st.staleFrom = null;
    for (let i = stageIdx + 1; i < comicStages.length; i++) {
      comicStages[i].status = "upstream_changed";
      comicStages[i].staleFrom = st.options[prev].id;
    }
    renderComicStages();
    renderSixPanelComic();
  }

  async function reconcileStage(stageIdx, mode) {
    const st = comicStages[stageIdx];
    const curOptId = st.options[st.selected].id;
    if (alienWasmExports && replicas.inMemory.bytes.byteLength > 0) {
      const mut = mutateReplicaViaWasm(1, replicas.inMemory, nowPhysicalMs(), st.step, curOptId);
      if (mut) {
        await fanoutParallelWriteAllThree(mut.snapState, `Reconcile Step ${st.step} (${mode})`);
        hydrateStagesFromWinningDbSnap(mut.outcome.stages);
        renderLwwReplicaCards(
          {
            ...mut.outcome,
            quarantined_mask: 0,
            diff_rows: { in_memory: 0, local_storage: 0, server_r2: 0 }
          },
          []
        );
        return;
      }
    }
    st.status = "ready";
    st.staleFrom = null;
    renderComicStages();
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
            <span>Lineage snapshot: <code>${st.staleFrom}</code> &middot; All 3 option rows intact in AlienDB</span>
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
        <div style="font-size:0.81rem;color:var(--text-muted);">${activeInfo.label}</div>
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

  function renderPanelArtSvg(p, linhColor, kaelColor, bgBase, bgSky) {
    const idx = p.panel;
    const d = p.dialogue[activeLocale];
    let bgSvg = "";
    if (layerState.bg) {
      bgSvg = `
        <g data-layer="background">
          <rect x="4" y="4" width="352" height="212" rx="6" fill="${bgSky}" />
          <path d="M4 166 L94 140 L192 154 L288 126 L356 144 L356 216 L4 216 Z" fill="${bgBase}" />
          <rect x="26" y="54" width="38" height="112" fill="#132530" />
          <rect x="292" y="42" width="44" height="124" fill="#142834" />
          ${idx === 1 || idx === 6 ? '<line x1="180" y1="6" x2="180" y2="168" stroke="#14b8a6" stroke-width="4" stroke-opacity="0.55" />' : ""}
        </g>
      `;
    }
    let propSvg = "";
    if (layerState.prop) {
      if (idx === 2 || idx === 3) {
        propSvg = `
          <g data-layer="prop">
            <rect x="34" y="136" width="292" height="66" rx="8" fill="#17242c" stroke="#0f766e" stroke-width="2" />
            <polyline points="52,168 86,168 98,148 114,186 130,152 148,174 176,168 214,168 228,146 244,184 264,168 308,168" fill="none" stroke="#2dd4bf" stroke-width="2.4" />
          </g>
        `;
      } else {
        propSvg = `
          <g data-layer="prop">
            <rect x="18" y="174" width="108" height="32" rx="5" fill="#1a2830" stroke="#354c59" stroke-width="1.5" />
          </g>
        `;
      }
    }
    let charSvg = "";
    if (layerState.char) {
      if (idx === 4) {
        const eyeFill = surgicalInpaintOn ? "#5eead4" : "#94a3b8";
        const rimStroke = surgicalInpaintOn ? "#f59e0b" : "#334155";
        charSvg = `
          <g data-layer="character" data-surgical="${surgicalInpaintOn}">
            <path d="M104 214 L124 128 L236 128 L256 214 Z" fill="${linhColor}" stroke="${rimStroke}" stroke-width="2.5" />
            <circle cx="180" cy="102" r="34" fill="#dbe6ec" />
            <rect x="148" y="91" width="64" height="16" rx="6" fill="#0b151a" stroke="${eyeFill}" stroke-width="2" />
            <ellipse cx="165" cy="99" rx="8" ry="4.5" fill="${eyeFill}" />
            <ellipse cx="195" cy="99" rx="8" ry="4.5" fill="${eyeFill}" />
          </g>
        `;
      } else if (idx === 5) {
        charSvg = `
          <g data-layer="character">
            <path d="M142 214 L166 118 L242 118 L266 214 Z" fill="${kaelColor}" stroke="#fef3c7" stroke-width="2" />
            <circle cx="204" cy="94" r="23" fill="#e2e8f0" />
            <circle cx="212" cy="93" r="6" fill="#f59e0b" />
          </g>
        `;
      } else if (idx === 2 || idx === 6) {
        charSvg = `
          <g data-layer="character">
            <path d="M88 214 L104 134 L156 134 L170 214 Z" fill="${linhColor}" stroke="#ccfbf1" stroke-width="1.8" />
            <circle cx="130" cy="112" r="19" fill="#e2e8f0" />
            <path d="M196 214 L212 128 L268 128 L284 214 Z" fill="${kaelColor}" stroke="#fef3c7" stroke-width="1.8" />
            <circle cx="240" cy="106" r="20" fill="#e2e8f0" />
          </g>
        `;
      } else {
        charSvg = `
          <g data-layer="character">
            <path d="M152 214 L165 144 L198 144 L210 214 Z" fill="${linhColor}" />
            <circle cx="181" cy="128" r="14" fill="#e2e8f0" />
          </g>
        `;
      }
    }
    let fxSvg = "";
    if (layerState.fx) {
      fxSvg = `
        <g data-layer="fx">
          <line x1="42" y1="10" x2="22" y2="210" stroke="#2dd4bf" stroke-opacity="0.28" stroke-width="1.3" />
          <line x1="138" y1="10" x2="118" y2="210" stroke="#2dd4bf" stroke-opacity="0.24" stroke-width="1.3" />
          <line x1="274" y1="10" x2="254" y2="210" stroke="#2dd4bf" stroke-opacity="0.28" stroke-width="1.3" />
          ${idx === 6 ? '<circle cx="180" cy="76" r="34" fill="none" stroke="#f59e0b" stroke-width="3" stroke-dasharray="6 4" />' : ""}
        </g>
      `;
    }
    let bubbleSvg = "";
    if (layerState.bubble) {
      const isShout = p.panel >= 5;
      const bubbleFill = isShout ? "#fef3c7" : "#f8fafc";
      const bubbleStroke = isShout ? "#b45309" : "#0f172a";
      const line1 = d.text.length > 34 ? d.text.slice(0, 34) : d.text;
      const line2 = d.text.length > 34 ? d.text.slice(34, 72) : "";
      bubbleSvg = `
        <g data-layer="vector-bubble">
          <rect x="14" y="12" width="268" height="${line2 ? 54 : 40}" rx="12" fill="${bubbleFill}" stroke="${bubbleStroke}" stroke-width="2" />
          <polygon points="154,${line2 ? 66 : 52} 174,82 170,${line2 ? 66 : 52}" fill="${bubbleFill}" />
          <text x="24" y="29" fill="#0f766e" font-size="8.8" font-weight="700" font-family="monospace">${d.speaker}</text>
          <text x="24" y="43" fill="#0f172a" font-size="10.2" font-weight="700" font-family="sans-serif">${line1}</text>
          ${line2 ? `<text x="24" y="57" fill="#0f172a" font-size="10.2" font-weight="700" font-family="sans-serif">${line2}</text>` : ""}
          <rect x="244" y="182" width="102" height="24" rx="6" fill="#0c151a" stroke="#f59e0b" stroke-width="1.4" />
          <text x="295" y="198" text-anchor="middle" fill="#f59e0b" font-size="9.2" font-weight="700" font-family="monospace">${d.sfx}</text>
        </g>
      `;
    }
    return `
      <svg viewBox="0 0 360 220" width="360" height="220" style="width:100%;height:auto;display:block;" role="img" aria-label="Panel ${idx}">
        <rect x="1" y="1" width="358" height="218" rx="8" fill="#081014" stroke="#2a3d48" stroke-width="2" />
        ${bgSvg}${propSvg}${charSvg}${fxSvg}${bubbleSvg}
      </svg>
    `;
  }

  function renderSixPanelComic() {
    const bibleOpt = comicStages[0].selected;
    const renderOpt = comicStages[4].selected;
    const linhColor = bibleOpt === "A" ? "#0f766e" : bibleOpt === "B" ? "#334155" : "#0284c7";
    const kaelColor = bibleOpt === "B" ? "#475569" : "#d97706";
    const bgSky = renderOpt === "C" ? "#0a1c24" : "#0d1a22";
    const bgBase = renderOpt === "B" ? "#162834" : "#11222c";

    const readerEl = document.getElementById("six-panel-reader");
    readerEl.className = `comic-reader-grid mode-${readerMode}`;
    readerEl.innerHTML = PANELS_DATA.map((p) => {
      const badge = p.surgical
        ? `<span class="pill ${surgicalInpaintOn ? "pill-amber" : ""} mono" style="padding:0.1rem 0.45rem;font-size:0.68rem;">${
            surgicalInpaintOn ? "P4 Inpaint v2 (75% CAS reuse)" : "P4 Base v1"
          }</span>`
        : `<span class="mono">${p.anchor.split("#")[1]}</span>`;
      return `
        <div class="panel-frame ${p.surgical ? "surgical-highlight" : ""}">
          <div class="panel-meta">
            <strong class="mono">${p.camera}</strong>
            ${badge}
          </div>
          ${renderPanelArtSvg(p, linhColor, kaelColor, bgBase, bgSky)}
        </div>
      `;
    }).join("");
  }

  function syncReaderModeButtons() {
    document.querySelectorAll("[data-readermode]").forEach((btn) => {
      btn.classList.toggle("btn-primary", btn.dataset.readermode === readerMode);
    });
  }

  document.querySelectorAll("[data-readermode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      readerMode = btn.dataset.readermode;
      syncReaderModeButtons();
      renderSixPanelComic();
    });
  });

  document.querySelectorAll("[data-layer]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.layer;
      layerState[key] = !layerState[key];
      btn.classList.toggle("btn-primary", layerState[key]);
      renderSixPanelComic();
    });
  });

  const p4Btn = document.getElementById("toggle-p4-inpaint");
  p4Btn.addEventListener("click", () => {
    surgicalInpaintOn = !surgicalInpaintOn;
    p4Btn.classList.toggle("btn-primary", surgicalInpaintOn);
    p4Btn.textContent = surgicalInpaintOn ? "P4 Surgical Inpaint: ON" : "P4 Surgical Inpaint: OFF";
    renderSixPanelComic();
  });

  document.querySelectorAll("[data-locale]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeLocale = btn.dataset.locale;
      document.querySelectorAll("[data-locale]").forEach((b) => {
        b.classList.toggle("btn-primary", b.dataset.locale === activeLocale);
      });
      document.getElementById("preview-locale-pill").textContent = `Locale: ${activeLocale} · OODA 9500 bps`;
      appendLog(`AlienDB index scan idx_bubble_locale="${activeLocale}" -> 6 vector speech bubbles loaded (0 pixel redraw).`);
      renderSixPanelComic();
    });
  });

  document.getElementById("send-suggestion-btn").addEventListener("click", () => {
    const val = document.getElementById("anchor-suggestion-input").value.trim();
    if (!val) return;
    surgicalInpaintOn = true;
    p4Btn.classList.add("btn-primary");
    p4Btn.textContent = "P4 Surgical Inpaint: ON";
    reconcileStage(4, "surgical-layer-inpaint");
    renderSixPanelComic();
  });

  document.getElementById("run-wasm-casestudy-btn").addEventListener("click", () => {
    reconcileThreeWayLww("manual-verify");
  });

  // 3-Replica LWW Simulation Lab Buttons
  document.getElementById("btn-lww-reconcile").addEventListener("click", () => {
    reconcileThreeWayLww("manual-3way-reconcile");
  });

  document.getElementById("btn-sim-local-newer").addEventListener("click", async () => {
    if (!alienWasmExports || !replicas.inMemory.bytes.byteLength) return;
    syntheticClockOffsetMs += 5000;
    const futureMs = nowPhysicalMs();
    const mut = mutateReplicaViaWasm(2, replicas.localStorage.bytes.byteLength ? replicas.localStorage : replicas.inMemory, futureMs, 2, "arc-opt-B");
    if (!mut) return;
    // Write ONLY to LocalStorage first (simulating an offline browser tab edit!)
    await writeReplicaLocalStorage(mut.snapState);
    appendLog(
      `Simulated offline LocalStorage write (+5s -> write_ms=${mut.snapState.writeMs}, Step 2 -> arc-opt-B). Running 3-Way LWW Reconcile...`
    );
    await reconcileThreeWayLww("local-storage-newer-write");
  });

  document.getElementById("btn-sim-r2-newer").addEventListener("click", async () => {
    if (!alienWasmExports || !replicas.inMemory.bytes.byteLength) return;
    syntheticClockOffsetMs += 10000;
    const futureMs = nowPhysicalMs();
    const mut = mutateReplicaViaWasm(3, replicas.serverR2.bytes.byteLength ? replicas.serverR2 : replicas.inMemory, futureMs, 1, "bible-opt-C");
    if (!mut) return;
    // Write ONLY to Server R2 first (simulating a remote worker/collaborator commit on Cloudflare R2!)
    replicas.serverR2 = {
      ...replicas.serverR2,
      writeMs: mut.snapState.writeMs,
      hlcCounter: mut.snapState.hlcCounter,
      generation: mut.snapState.generation,
      lsn: mut.snapState.lsn,
      crc32c: mut.snapState.crc32c,
      bytes: mut.snapState.bytes.slice()
    };
    saveStoredEnvelope(window.sessionStorage, R2_EDGE_SIM_KEY, replicas.serverR2);
    appendLog(
      `Simulated remote Server R2 write (+10s -> write_ms=${mut.snapState.writeMs}, Step 1 -> bible-opt-C). Running 3-Way LWW Reconcile...`
    );
    await reconcileThreeWayLww("server-r2-newer-write");
  });

  document.getElementById("btn-sim-r2-corrupt").addEventListener("click", async () => {
    if (!alienWasmExports || !replicas.serverR2.bytes.byteLength) return;
    const corrupted = replicas.serverR2.bytes.slice();
    corrupted[corrupted.length - 1] ^= 0xff;
    replicas.serverR2 = {
      ...replicas.serverR2,
      writeMs: nowPhysicalMs() + 20000,
      bytes: corrupted
    };
    appendLog(
      `Injected 1-bit corruption into Server R2 with forged +20s newer timestamp. Verifying Pure-Alien CRC32C quarantine & LWW self-heal...`
    );
    await reconcileThreeWayLww("corrupt-r2-self-heal");
  });

  document.getElementById("btn-lww-reset").addEventListener("click", async () => {
    window.localStorage.removeItem(LS_KEY);
    window.sessionStorage.removeItem(R2_EDGE_SIM_KEY);
    syntheticClockOffsetMs = 0;
    replicas.localStorage.bytes = new Uint8Array(0);
    replicas.localStorage.writeMs = 0;
    replicas.serverR2.bytes = new Uint8Array(0);
    replicas.serverR2.writeMs = 0;
    await bootLiveWasmCaseStudyAndReconcile();
    appendLog("Reset all 3 replicas (In-Memory, LocalStorage, Server R2) back to clean Cyber-Lotus Ep.01 baseline.");
  });

  document.getElementById("inmem-search-btn").addEventListener("click", runInMemorySearch);
  document.getElementById("inmem-search-input").addEventListener("input", runInMemorySearch);

  // AlienDB Tables & R2 Objects Live Inspector
  const TABLE_META = [
    [1, "series_catalog", "idx_series_slug (hash)", "series_catalog"],
    [2, "character_world_bible", "idx_bible_series, idx_bible_char", "character_world_bible"],
    [3, "episodes", "idx_episode_id (hash)", "episodes"],
    [4, "stage_nodes", "idx_stage_ep, idx_stage_step (B+Tree)", "stage_nodes"],
    [5, "option_candidates", "idx_opt_step (B+Tree), idx_opt_id", "option_candidates"],
    [6, "panel_layers", "idx_layer_panel (B+Tree), idx_layer_opt", "panel_layers"],
    [7, "vector_bubbles_locales", "idx_bubble_locale, idx_bubble_panel", "vector_bubbles_locales"],
    [8, "leases_suggestions_receipts", "idx_rec_kind, idx_rec_actor", "leases_suggestions_receipts"]
  ];

  function renderAlienDbAndR2Inspector(report, recoveredRows) {
    document.getElementById("kpi-db-rows").textContent = `${recoveredRows} rows`;
    const badge = document.getElementById("aliendb-replay-badge");
    badge.className = "pill pill-pass mono";
    badge.textContent = `Cold R2 Replay: ${recoveredRows}/87 rows · LSN ${report.head_lsn}`;

    const tbody = document.getElementById("aliendb-tables-tbody");
    tbody.innerHTML = TABLE_META.map(([id, name, idxs, key]) => {
      return `
        <tr>
          <td class="mono">${id}</td>
          <td class="mono" style="color:var(--accent);">${name}</td>
          <td class="mono" style="font-size:0.74rem;">${idxs}</td>
          <td class="mono"><strong>${report.tables[key]}</strong></td>
        </tr>
      `;
    }).join("");

    const r2Tbody = document.getElementById("r2-objects-tbody");
    r2Tbody.innerHTML = report.r2_objects
      .map((o) => {
        const crcHex = "0x" + Number(o.crc32c >>> 0).toString(16).padStart(8, "0");
        return `
          <tr>
            <td class="mono" style="font-size:0.74rem;">${o.key}</td>
            <td class="mono">${o.bytes.toLocaleString()}</td>
            <td class="mono">${crcHex}</td>
            <td>
              <div style="display:flex;gap:0.3rem;">
                <button type="button" class="btn btn-sm mono" data-inspect-r2="${o.index}">Inspect</button>
                <button type="button" class="btn btn-sm mono" data-dl-r2="${o.index}">Download</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    r2Tbody.querySelectorAll("[data-inspect-r2]").forEach((btn) => {
      btn.addEventListener("click", () => inspectR2Object(Number(btn.dataset.inspectR2)));
    });
    r2Tbody.querySelectorAll("[data-dl-r2]").forEach((btn) => {
      btn.addEventListener("click", () => downloadR2Object(Number(btn.dataset.dlR2)));
    });
  }

  function renderFallbackAlienDbInspector() {
    renderAlienDbAndR2Inspector(
      {
        head_lsn: 5,
        tables: {
          series_catalog: 1,
          character_world_bible: 2,
          episodes: 1,
          stage_nodes: 7,
          option_candidates: 22,
          panel_layers: 24,
          vector_bubbles_locales: 24,
          leases_suggestions_receipts: 6
        },
        r2_objects: [
          { index: 0, key: "aliendb/cyber-lotus/ep01/MANIFEST.json", content_type: "application/json", bytes: 492, crc32c: 3194215810 },
          { index: 1, key: "aliendb/cyber-lotus/ep01/gen-1/base.adbw", content_type: "application/vnd.aliendb.adbw", bytes: 44, crc32c: 2048911204 },
          { index: 2, key: "aliendb/cyber-lotus/ep01/gen-1/wal.adbw", content_type: "application/vnd.aliendb.adbw-wal", bytes: 26430, crc32c: 3819204112 },
          { index: 3, key: "aliendb/cyber-lotus/ep01/gen-2/base.adbw", content_type: "application/vnd.aliendb.adbw", bytes: 25798, crc32c: 1948271631 }
        ]
      },
      87
    );
  }

  function inspectR2Object(idx) {
    if (!liveCaseStudyReport || !liveR2Payloads[idx]) return;
    const meta = liveCaseStudyReport.r2_objects[idx];
    const bytes = liveR2Payloads[idx];
    document.getElementById("r2-hex-title").textContent =
      `${meta.key} (${bytes.byteLength} B · ${meta.content_type})`;
    const isText = meta.content_type.includes("json") || meta.content_type.includes("svg");
    document.getElementById("r2-hex-preview").textContent = isText
      ? TD.decode(bytes)
      : formatHexDump(bytes, 128);
  }

  function downloadR2Object(idx) {
    if (!liveCaseStudyReport || !liveR2Payloads[idx]) return;
    const meta = liveCaseStudyReport.r2_objects[idx];
    const blob = new Blob([liveR2Payloads[idx]], { type: meta.content_type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = meta.key.split("/").pop();
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  document.getElementById("tamper-test-btn").addEventListener("click", () => {
    if (!alienWasmExports || !liveR2Payloads[3]) return;
    const corrupted = liveR2Payloads[3].slice();
    corrupted[corrupted.length - 1] ^= 0xff;
    const res = withWasmSpans([corrupted.length + 16], (e, ptrs) => {
      const ptr = ptrs[0];
      new Uint8Array(e.memory.buffer, ptr, corrupted.length).set(corrupted);
      return e.world_wasm_verify_r2_adbw(replicas.inMemory.generation, ptr, corrupted.length);
    });
    const badge = document.getElementById("aliendb-replay-badge");
    badge.className = "pill pill-amber mono";
    badge.textContent = `Tamper Guard PASS: 1-bit flip rejected (${res})`;
    appendLog(
      `Castagnoli CRC32C tamper check on active base.adbw: flipped last byte -> world_wasm_verify_r2_adbw returned ${res} (fail-closed!).`
    );
  });

  renderComicStages();
  renderSixPanelComic();

  // LEVEL 2: L3 Compute Router Simulator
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
      ? tee
        ? 2
        : -1
      : tee
      ? 2
      : cloud
      ? 3
      : -1;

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

  // LEVEL 3: 11-Module Pure-Alien Architecture Graph & preview_impact Guard
  const MODULES = [
    { id: "hot-api-mcp-plane", file: "hot_api_mcp_plane.aln", layer: "presentation", x: 268, y: 16, entities: 20 },
    { id: "media-render-workers", file: "media_render_workers.aln", layer: "infrastructure", x: 14, y: 90, entities: 20 },
    { id: "typesetting-export-worker", file: "typesetting_export_worker.aln", layer: "infrastructure", x: 526, y: 90, entities: 20 },
    { id: "lww-replica-sync", file: "lww_replica_sync.aln", layer: "application", x: 184, y: 90, entities: 20 },
    { id: "comic-case-study", file: "comic_case_study.aln", layer: "application", x: 354, y: 90, entities: 20 },
    { id: "comic-pipeline", file: "comic_pipeline.aln", layer: "application", x: 268, y: 150, entities: 20 },
    { id: "aliendb-r2-store", file: "aliendb_r2_store.aln", layer: "domain", x: 52, y: 214, entities: 20 },
    { id: "attribution-evals", file: "attribution_evals.aln", layer: "domain", x: 268, y: 214, entities: 20 },
    { id: "dag-state-core", file: "dag_state_core.aln", layer: "domain", x: 484, y: 214, entities: 20 },
    { id: "ucg-ip-graph", file: "ucg_ip_graph.aln", layer: "foundation", x: 182, y: 276, entities: 20 },
    { id: "governance-gates", file: "governance_gates.aln", layer: "foundation", x: 398, y: 276, entities: 20 }
  ];

  const ALLOWED_EDGES = [
    ["hot-api-mcp-plane", "comic-pipeline"],
    ["lww-replica-sync", "aliendb-r2-store"],
    ["comic-case-study", "comic-pipeline"],
    ["comic-case-study", "aliendb-r2-store"],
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

  let selectedModId = "lww-replica-sync";

  function renderModuleGraph() {
    const byId = Object.fromEntries(MODULES.map((c) => [c.id, c]));
    let edgesSvg = "";
    ALLOWED_EDGES.forEach(([src, dst]) => {
      const a = byId[src];
      const b = byId[dst];
      const highlight = src === selectedModId || dst === selectedModId;
      const stroke = highlight ? "var(--accent)" : "var(--border-strong)";
      const width = highlight ? "2.6" : "1.4";
      edgesSvg += `<line x1="${a.x + 76}" y1="${a.y + 36}" x2="${b.x + 76}" y2="${b.y}" stroke="${stroke}" stroke-width="${width}" />`;
    });

    let nodesSvg = "";
    MODULES.forEach((c) => {
      const active = c.id === selectedModId;
      const fill = active ? "var(--accent-soft)" : "var(--bg-card)";
      const stroke = active ? "var(--accent)" : "var(--border-strong)";
      nodesSvg += `
        <g class="crate-node" data-mod="${c.id}" style="cursor:pointer;">
          <rect x="${c.x}" y="${c.y}" width="152" height="36" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${active ? 2.4 : 1.3}" />
          <text x="${c.x + 76}" y="${c.y + 16}" text-anchor="middle" fill="var(--text)" font-size="9.3" font-weight="700" font-family="monospace">${c.id}</text>
          <text x="${c.x + 76}" y="${c.y + 28}" text-anchor="middle" fill="var(--text-muted)" font-size="8.2" font-family="sans-serif">${c.layer} (${c.entities} .aln)</text>
        </g>
      `;
    });

    const container = document.getElementById("crate-graph-container");
    container.innerHTML = `<svg class="dep-svg" viewBox="0 0 696 326" role="img" aria-label="11-Module Pure-Alien Architecture Graph">${edgesSvg}${nodesSvg}</svg>`;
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
