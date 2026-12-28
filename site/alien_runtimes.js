/**
 * AIKit Comic Studio v2 — Real Multi-Runtime Pure-Alien Web WASM & LLM Orchestrator
 * Unifies the user's real Alien ecosystem runtimes directly inside the browser:
 *   1. `alien-candle` v0.3.0 (0-import WebGPU/WASM GGUF LLM + 3-Layer Constrained Decoding)
 *   2. `dllm-alien` v1.2.0 (0-import 61 KB Block-Diffusion LLM WASM + local `/v1/infill`)
 *   3. `liteca-alien` v4.0.0 (0-import 325 KB DiT/MMDiT Diffusion WASM -> real 192x192 RGBA artwork -> R2 CAS!)
 *   4. Universal BYO OpenAI-Compatible LLM endpoint (alien-candle-mlx, Ollama, LM Studio, OpenAI, Gemini)
 *      API keys remain strictly in browser `localStorage` and are never transmitted to our Worker.
 */
(function (global) {
  "use strict";

  const CFG_KEY = "aikit_comic_studio_runtime_cfg_v1";
  const ALIEN_CANDLE_SDK_URL = "https://aikitllc.github.io/alien-candle-demo/sdk/alien_candle_sdk.js";
  const ALIEN_CANDLE_WASM_URL = "https://aikitllc.github.io/alien-candle-demo/alien_candle.wasm";
  const ALIEN_CANDLE_SAMPLE_GGUF = "https://aikitllc.github.io/alien-candle-demo/samples/mini_llama_q8.gguf";
  const SMOLLM2_GGUF_HF = "https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/main/SmolLM2-135M-Instruct-Q4_0.gguf";

  function loadCfg() {
    try {
      const saved = JSON.parse(localStorage.getItem(CFG_KEY) || "{}");
      return {
        byoUrl: saved.byoUrl || "",
        byoModel: saved.byoModel || "",
        byoKey: saved.byoKey || "",
        dllmServerUrl: saved.dllmServerUrl || "",
        preferEngine: saved.preferEngine || "auto"
      };
    } catch {
      return { byoUrl: "", byoModel: "", byoKey: "", dllmServerUrl: "", preferEngine: "auto" };
    }
  }

  function saveCfg(next) {
    const merged = { ...loadCfg(), ...next };
    try { localStorage.setItem(CFG_KEY, JSON.stringify(merged)); } catch { /* ignore */ }
    return merged;
  }

  const state = {
    candle: { status: "idle", engine: null, modelName: "", info: "Not loaded (client-side WebGPU/WASM GGUF)" },
    dllm: { status: "idle", sdk: null, info: "Ready (61 KB 0-import WASM bundled locally)" },
    liteca: { status: "idle", sdk: null, info: "Ready (325 KB 0-import DiT/MMDiT WASM bundled locally)" },
    hasWebGpu: typeof navigator !== "undefined" && Boolean(navigator.gpu)
  };

  async function ensureDllm() {
    if (state.dllm.sdk) return state.dllm.sdk;
    state.dllm.status = "loading";
    const sdk = await import("./runtimes/dllm/dllm-sdk.mjs");
    const info = await sdk.initDllm("./runtimes/dllm/dllm-alien.wasm");
    state.dllm.sdk = sdk;
    state.dllm.status = "ready";
    state.dllm.info = `Loaded · ABI v${info.abiVersion} · ${info.imports} imports · ${(info.wasmBytes / 1024).toFixed(1)} KB`;
    return sdk;
  }

  async function ensureLiteCa() {
    if (state.liteca.sdk) return state.liteca.sdk;
    state.liteca.status = "loading";
    const sdk = await import("./runtimes/liteca/liteca-sdk.mjs");
    const info = await sdk.initLiteCa("./runtimes/liteca/liteca-alien.wasm");
    state.liteca.sdk = sdk;
    state.liteca.status = "ready";
    state.liteca.info = `Loaded · ABI v${info.abiVersion} · ${info.imports} imports · ${(info.wasmBytes / 1024).toFixed(0)} KB`;
    return sdk;
  }

  async function loadAlienCandle(whichModel = "mini", onProgress) {
    state.candle.status = "loading";
    state.candle.info = "Importing alien-candle SDK & WASM...";
    const mod = await import(ALIEN_CANDLE_SDK_URL);
    const factory = mod.AlienCandle || mod.default?.AlienCandle || mod.default;
    const engine = await factory.create({
      wasmUrl: ALIEN_CANDLE_WASM_URL,
      backend: state.hasWebGpu ? "auto" : "wasm",
      cache: true
    });
    const url = whichModel === "smollm2" ? SMOLLM2_GGUF_HF : ALIEN_CANDLE_SAMPLE_GGUF;
    await engine.loadGguf(url, {
      quantMode: "auto",
      onProgress: (ev) => {
        state.candle.info = `Loading ${whichModel}: ${ev.pct ?? 0}% (${ev.phase})`;
        if (onProgress) onProgress(ev);
      }
    });
    state.candle.engine = engine;
    state.candle.modelName = whichModel === "smollm2" ? "SmolLM2-135M-Instruct-Q4_0" : "mini_llama_q8.gguf";
    state.candle.status = "ready";
    state.candle.info = `Live · ${state.candle.modelName} (${state.hasWebGpu ? "WebGPU/WASM" : "WASM v128"})`;
    return engine;
  }

  async function runLiteCaToCanvas(canvasEl, opts = {}) {
    const sdk = await ensureLiteCa();
    const res = sdk.runSceneCached({
      scene: opts.scene || "synthwave",
      mode: opts.mode || "ab_k1_ttc",
      attn: opts.attn || "relu",
      steps: Number(opts.steps ?? 8),
      seed: Number(opts.seed ?? 42)
    });
    canvasEl.width = sdk.SCENE_WIDTH;
    canvasEl.height = sdk.SCENE_HEIGHT;
    const ctx = canvasEl.getContext("2d");
    const rgba = res.rgba || res.pixels || res.image;
    const imgData = new ImageData(new Uint8ClampedArray(rgba), sdk.SCENE_WIDTH, sdk.SCENE_HEIGHT);
    ctx.putImageData(imgData, 0, 0);
    return res;
  }

  async function runDllmSelfCheck() {
    const sdk = await ensureDllm();
    const inv = sdk.verifyInvariants();
    const blk = sdk.runBlockDemo({ blockSize: 16, numBlocks: 2, thresholdPct: 65, seed: 42 });
    const q = sdk.runQ8Q4Demo({ rows: 32, cols: 64, seed: 42 });
    return { invariants: inv, blockDemo: blk, quantDemo: q };
  }

  async function runDllmInfill(prefix, suffix, maxTokens = 48) {
    const cfg = loadCfg();
    if (!cfg.dllmServerUrl) {
      throw new Error("Configure local dllm-alien server URL (e.g. http://localhost:8080) in Runtimes.");
    }
    const base = cfg.dllmServerUrl.replace(/\/+$/, "");
    const res = await fetch(`${base}/v1/infill`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prefix, suffix, max_tokens: maxTokens })
    });
    if (!res.ok) throw new Error(`dllm-alien /v1/infill HTTP ${res.status}`);
    const json = await res.json();
    return { source: "dllm-alien /v1/infill", text: json.text || json.choices?.[0]?.text || JSON.stringify(json) };
  }

  async function generateText(systemPrompt, userPrompt, opts = {}) {
    const cfg = loadCfg();
    // 1. Prefer BYO OpenAI-Compatible LLM when explicitly configured
    if (cfg.byoUrl && (cfg.preferEngine === "byo" || cfg.preferEngine === "auto")) {
      const endpoint = cfg.byoUrl.replace(/\/+$/, "") + (cfg.byoUrl.endsWith("/chat/completions") ? "" : "/v1/chat/completions");
      const headers = { "content-type": "application/json" };
      if (cfg.byoKey) headers.authorization = `Bearer ${cfg.byoKey}`;
      const body = {
        model: cfg.byoModel || "default",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt }
        ],
        temperature: opts.temperature ?? 0.7,
        max_tokens: opts.maxTokens ?? 512
      };
      if (opts.jsonSchema) body.response_format = { type: "json_schema", json_schema: { name: "studio_out", schema: opts.jsonSchema } };
      const res = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify(body) });
      if (!res.ok) throw new Error(`BYO LLM HTTP ${res.status}`);
      const json = await res.json();
      return { source: `BYO LLM (${cfg.byoModel || endpoint})`, text: json.choices?.[0]?.message?.content || "" };
    }
    // 2. Client-side alien-candle WebGPU/WASM GGUF LLM
    if (state.candle.engine && (cfg.preferEngine === "candle" || cfg.preferEngine === "auto")) {
      const out = await state.candle.engine.generate(
        `${systemPrompt}\n\n${userPrompt}\n`,
        {
          maxTokens: opts.maxTokens ?? 180,
          temperature: opts.temperature ?? 0.65,
          responseFormat: opts.jsonSchema ? { type: "json_schema", json_schema: { schema: opts.jsonSchema } } : undefined
        }
      );
      return { source: `alien-candle WASM (${state.candle.modelName})`, text: typeof out === "string" ? out : (out.text || JSON.stringify(out)) };
    }
    // 3. Honest fallback prompt (never fakes LLM output!)
    return {
      source: "no-llm-connected",
      text: "",
      prompt: `SYSTEM:\n${systemPrompt}\n\nUSER:\n${userPrompt}`
    };
  }

  function buildBobAlienBlockingJson(ep, panel) {
    return {
      schema: "bob-alien.camera-blocking.v1",
      episodeId: ep.episodeId,
      panelIndex: panel.panelIndex,
      lens: panel.lens || "35mm",
      camera: panel.camera || "medium-shot",
      aspectRatio: panel.aspectRatio || "standard-3:2",
      subjects: (ep.characters || []).map((c, idx) => ({
        id: c.characterId,
        name: c.name,
        position_m: [idx === 0 ? -0.9 : 0.9, 0, 2.8],
        yaw_deg: idx === 0 ? 18 : -12,
        pose: panel.layers?.character?.pose || "standing",
        expression: panel.expression || "determined"
      })),
      lighting: { key: "#14b8a6", rim: "#f59e0b", ambient: ep.world?.lighting || "night" }
    };
  }

  function buildDiffusionPrompt(ep, panel, preset = "flux") {
    const ch = (ep.characters || []).find((c) => c.characterId === panel.layers?.character?.characterId) || ep.characters?.[0];
    return {
      engine: preset,
      seed: 42 + (panel.panelIndex || 1) * 17,
      steps: preset === "sana_sprint" ? 4 : 24,
      cfg: preset === "flux" ? 3.5 : 5.0,
      positive: [
        ep.world?.artStyle || "Graphic novel ink & cel-shading",
        panel.lens ? `${panel.lens} ${panel.camera || ""}` : "",
        panel.description || "",
        ch ? `${ch.name}, ${ch.outfit}, palette ${ch.primaryHex} & ${ch.secondaryHex}, expression ${panel.expression || "determined"}` : "",
        ep.world?.lighting || "",
        "crisp linework, Ben-Day halftone shadows, cinematic framing, no speech bubbles, no text"
      ].filter(Boolean).join(", "),
      negative: "text, speech bubble, watermark, blurry, extra limbs, distorted face, low contrast"
    };
  }

  global.AlienRuntimes = {
    state,
    loadCfg,
    saveCfg,
    ensureDllm,
    ensureLiteCa,
    loadAlienCandle,
    runLiteCaToCanvas,
    runDllmSelfCheck,
    runDllmInfill,
    generateText,
    buildBobAlienBlockingJson,
    buildDiffusionPrompt
  };
})(window);
