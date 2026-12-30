/**
 * AIKit Comic Studio v2 — Real Multi-Runtime Pure-Alien Web WASM & LLM Orchestrator
 * Unifies the local Alien ecosystem runtimes directly inside the browser & Admin Config:
 *   1. `alien-candle` (local OpenAI HTTP/SSE :8081 OR bundled 0-import WebGPU/WASM GGUF)
 *   2. `dllm-alien` v1.2.0 (0-import 61 KB Block-Diffusion LLM WASM + optional `/v1/infill`)
 *   3. `liteca-alien` v4.0.0 (0-import 325 KB DiT/MMDiT Diffusion WASM -> real 192x192 RGBA -> R2 CAS)
 *   4. `bob-alien` v1.3 (3D camera blocking JSON + local WebGL2 showcase :8420)
 *   5. Universal BYO OpenAI-Compatible LLM endpoint (API keys remain strictly in browser `localStorage`)
 */
(function (global) {
  "use strict";

  const CFG_KEY = "aikit_comic_studio_runtime_cfg_v1";
  const ADMIN_CFG_KEY = "aikit_comic_studio_admin_config_v1";
  const STORAGE_WORKER_KEY = "aikit_comic_studio_worker_url";

  const DEFAULT_CANDLE_SDK_URL = "./runtimes/candle/sdk/alien_candle_sdk.js";
  const DEFAULT_CANDLE_WASM_URL = "./runtimes/candle/alien_candle.wasm";
  const DEFAULT_CANDLE_SAMPLE_GGUF = "./runtimes/candle/samples/mini_llama_q8.gguf";
  const SMOLLM2_GGUF_HF = "https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/main/SmolLM2-135M-Instruct-Q4_0.gguf";
  const SECRET_KEY_RE = /(api[_-]?key|byo[_-]?key|authorization|bearer|secret|password|access[_-]?token|cookie|storage[_-]?state|session[_-]?token)/i;
  const CATALOG_KEY = "aikit_comic_studio_content_catalog_v1";

  const HARDWARE_PROFILE = Object.freeze({
    chip: "Apple M5 Pro",
    gpuCores: 20,
    metalVersion: "Metal 4",
    ramGb: 48,
    recommendedTier: "large",
    optimalLocalModel: "Huihui-Qwen3-8B-abliterated-v2 (Uncensored Native Metal 4 Q4_0)",
    optimalFastModel: "Fast-dLLM-v2-7B (Native Metal Q4_0 · Infill)",
    wasmMemoryCeilingNote: "100% Uncensored-Latest Native Metal 4: Huihui-Qwen3-8B-abliterated-v2 (:8081) + Fast-dLLM-v2-7B (:8082); Qwen4-35B-A3B-abliterated frontier catalog ready; alien_candle.wasm stays 256 MiB offline smoke fallback"
  });

  const DEFAULT_UNCENSORED_POLICY = Object.freeze({
    enforceLatestUncensored: true,
    verifiedAt: "2026-12-29",
    activeLocalModel: "huihui-ai/Huihui-Qwen3-8B-abliterated-v2",
    latestFrontierModel: "huihui-ai/Huihui-Qwen4-35B-A3B-abliterated",
    infillNote: "Fast-dLLM-v2-7B (:8082) has no uncensored HF checkpoint yet; Huihui-Qwen3-8B-abliterated-v2 acts as automatic uncensored fallback."
  });

  const LEGACY_TEXT_MODEL_IDS = new Set([
    "qwen2.5-7b-local",
    "qwen2.5-14b-local",
    "qwen2.5-1.5b-local",
    "alien-candle-local-http",
    "smollm2-135m-local",
    "smollm2-1.7b-local",
    "llama-3.2-1b-local",
    "llama-3.2-3b-local",
    "deepseek-r1-distill-7b"
  ]);

  const MODEL_PRESETS = [
    {
      id: "huihui-qwen3-4b-2507-abliterated",
      label: "Huihui-Qwen3-4B-Instruct-2507-abliterated (Uncensored Fast)",
      provider: "alien-candle-http",
      role: "text-llm",
      endpoint: "http://127.0.0.1:8081",
      modelId: "huihui-ai/Huihui-Qwen3-4B-Instruct-2507-abliterated",
      temperature: 0.6,
      maxTokens: 1024,
      sizeLabel: "4B (2.5 GB)",
      quant: "Q4_0",
      contextWindow: 40960,
      tier: "medium",
      capabilities: ["chat", "json-schema", "story", "translation", "uncensored"],
      enabled: false
    },
    {
      id: "huihui-qwen3-8b-abliterated-v2",
      label: "Huihui-Qwen3-8B-abliterated-v2 (Uncensored Metal 4 Q4_0)",
      provider: "alien-candle-http",
      role: "text-llm",
      endpoint: "http://127.0.0.1:8081",
      modelId: "Huihui-Qwen3-8B-abliterated-v2",
      temperature: 0.6,
      maxTokens: 1024,
      sizeLabel: "8B (4.9 GB)",
      quant: "Q4_0",
      contextWindow: 40960,
      tier: "large",
      capabilities: ["chat", "json-schema", "story", "translation", "qc", "uncensored"],
      enabled: true
    },
    {
      id: "huihui-qwen3-14b-abliterated-v2",
      label: "Huihui-Qwen3-14B-abliterated-v2 (Uncensored Metal 4 Q4_0)",
      provider: "alien-candle-http",
      role: "text-llm",
      endpoint: "http://127.0.0.1:8081",
      modelId: "huihui-ai/Huihui-Qwen3-14B-abliterated-v2",
      temperature: 0.55,
      maxTokens: 2048,
      sizeLabel: "14B (8.6 GB)",
      quant: "Q4_0",
      contextWindow: 40960,
      tier: "large",
      capabilities: ["chat", "json-schema", "story", "translation", "qc", "uncensored"],
      enabled: false
    },
    {
      id: "dolphin3-llama3.1-8b",
      label: "Dolphin3.0-Llama3.1-8B (Uncensored · 2026-11)",
      provider: "alien-candle-http",
      role: "text-llm",
      endpoint: "http://127.0.0.1:8081",
      modelId: "dphn/Dolphin3.0-Llama3.1-8B",
      temperature: 0.65,
      maxTokens: 1024,
      sizeLabel: "8B (4.9 GB)",
      quant: "Q4_0",
      contextWindow: 131072,
      tier: "large",
      capabilities: ["chat", "json-schema", "story", "translation", "uncensored"],
      enabled: false
    },
    {
      id: "deepseek-r1-distill-7b-abliterated",
      label: "DeepSeek-R1-Distill-Qwen-7B-abliterated (Uncensored Reasoning)",
      provider: "alien-candle-http",
      role: "text-llm",
      endpoint: "http://127.0.0.1:8081",
      modelId: "huihui-ai/DeepSeek-R1-Distill-Qwen-7B-abliterated",
      temperature: 0.5,
      maxTokens: 2048,
      sizeLabel: "7B (4.7 GB)",
      quant: "Q4_0",
      contextWindow: 32768,
      tier: "large",
      capabilities: ["chat", "json-schema", "story", "qc", "uncensored"],
      enabled: false
    },
    {
      id: "huihui-qwen3.8-27b-abliterated",
      label: "Huihui-Qwen3.8-27B-abliterated (Uncensored 2026-08 · 48GB)",
      provider: "byo-openai",
      role: "text-llm",
      endpoint: "http://127.0.0.1:11434",
      modelId: "huihui-ai/Huihui-Qwen3.8-27B-abliterated",
      temperature: 0.6,
      maxTokens: 2048,
      sizeLabel: "27B (16 GB)",
      quant: "Q4_K_M",
      contextWindow: 32768,
      tier: "frontier",
      capabilities: ["chat", "json-schema", "story", "translation", "qc", "uncensored"],
      enabled: false
    },
    {
      id: "huihui-qwen4-35b-a3b-abliterated",
      label: "Huihui-Qwen4-35B-A3B-abliterated (Latest 2026-12 MoE Flagship)",
      provider: "byo-openai",
      role: "text-llm",
      endpoint: "http://127.0.0.1:11434",
      modelId: "huihui-ai/Huihui-Qwen4-35B-A3B-abliterated",
      temperature: 0.6,
      maxTokens: 2048,
      sizeLabel: "35B-A3B (18 GB)",
      quant: "Q4_K_M",
      contextWindow: 262144,
      tier: "frontier",
      capabilities: ["chat", "json-schema", "story", "translation", "qc", "uncensored"],
      enabled: false
    },
    {
      id: "fast-dllm-v2-7b",
      label: "Fast-dLLM-v2-7B (dllm-alien Native Metal Q4_0)",
      provider: "dllm-alien-http",
      role: "infill-llm",
      endpoint: "http://127.0.0.1:8082",
      modelId: "Fast-dLLM-v2-7B",
      temperature: 0.3,
      maxTokens: 512,
      sizeLabel: "4.66 GB",
      quant: "Q4_0",
      contextWindow: 16384,
      tier: "large",
      capabilities: ["infill", "dialogue", "block-diffusion", "story", "json-schema"],
      enabled: true
    },
    {
      id: "flux-1-dev",
      label: "Flux.1-dev (DiT Artwork)",
      provider: "byo-openai",
      role: "image-diffusion",
      endpoint: "http://127.0.0.1:8188",
      modelId: "flux.1-dev",
      temperature: 0.5,
      maxTokens: 0,
      sizeLabel: "12B",
      quant: "FP8",
      contextWindow: 512,
      tier: "large",
      capabilities: ["diffusion", "high-res", "layer-art"],
      enabled: true
    },
    {
      id: "qwen-image-layered",
      label: "Qwen-Image-Layered (RGBA)",
      provider: "byo-openai",
      role: "image-diffusion",
      endpoint: "http://127.0.0.1:8188",
      modelId: "qwen-image-layered",
      temperature: 0.5,
      maxTokens: 0,
      sizeLabel: "7B",
      quant: "BF16",
      contextWindow: 1024,
      tier: "large",
      capabilities: ["diffusion", "rgba-layers", "editing"],
      enabled: true
    },
    {
      id: "gemini-2-5-pro",
      label: "Gemini 2.5 Pro",
      provider: "byo-openai",
      role: "text-llm",
      endpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
      modelId: "gemini-2.5-pro",
      temperature: 0.65,
      maxTokens: 2048,
      sizeLabel: "Frontier",
      quant: "Cloud",
      contextWindow: 1000000,
      tier: "frontier",
      capabilities: ["chat", "json-schema", "story", "translation", "qc", "vision"],
      enabled: true
    },
    {
      id: "claude-sonnet-4-5",
      label: "Claude Sonnet 4.5",
      provider: "byo-openai",
      role: "text-llm",
      endpoint: "https://api.anthropic.com/v1",
      modelId: "claude-sonnet-4-5",
      temperature: 0.65,
      maxTokens: 2048,
      sizeLabel: "Frontier",
      quant: "Cloud",
      contextWindow: 200000,
      tier: "frontier",
      capabilities: ["chat", "json-schema", "story", "translation", "qc"],
      enabled: true
    },
    {
      id: "gpt-4o",
      label: "GPT-4o",
      provider: "byo-openai",
      role: "text-llm",
      endpoint: "https://api.openai.com",
      modelId: "gpt-4o",
      temperature: 0.65,
      maxTokens: 2048,
      sizeLabel: "Frontier",
      quant: "Cloud",
      contextWindow: 128000,
      tier: "frontier",
      capabilities: ["chat", "json-schema", "story", "translation", "qc", "vision"],
      enabled: true
    }
  ];

  function createDefaultLoopConfig() {
    return {
      targetScoreBps: 9400,
      maxIterations: 10,
      continuous: false,
      intervalMs: 1500,
      autoApplyLlm: true,
      autoRenderLiteCa: true,
      strictRatchet: true
    };
  }

  function createDefaultEnhancerConfig() {
    return {
      backend: "liteca-wasm",
      denoiseStrength: 0.55,
      controlnetDepthWeight: 0.85,
      controlnetLineartWeight: 0.7,
      ipAdapterFaceWeight: 0.8,
      enableFaceDetailer: true,
      enableLiblitecaCache: true,
      targetStyle: "cyberpunk-webtoon-cel",
      outputWidth: 768,
      outputHeight: 1024
    };
  }

  function normalizeEnhancerConfig(raw) {
    const def = createDefaultEnhancerConfig();
    const r = raw && typeof raw === "object" ? raw : {};
    const clampNum = (val, min, max, fb) => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fb;
    };
    const allowedBackends = ["liteca-wasm", "liteca-http", "comfyui-flux", "byo-diffusion"];
    const cleanStyle = String(r.targetStyle || "").trim().slice(0, 64);
    return {
      backend: allowedBackends.includes(r.backend) ? r.backend : def.backend,
      denoiseStrength: Number(clampNum(r.denoiseStrength, 0.05, 1, def.denoiseStrength).toFixed(2)),
      controlnetDepthWeight: Number(clampNum(r.controlnetDepthWeight, 0, 2, def.controlnetDepthWeight).toFixed(2)),
      controlnetLineartWeight: Number(clampNum(r.controlnetLineartWeight, 0, 2, def.controlnetLineartWeight).toFixed(2)),
      ipAdapterFaceWeight: Number(clampNum(r.ipAdapterFaceWeight, 0, 2, def.ipAdapterFaceWeight).toFixed(2)),
      enableFaceDetailer: r.enableFaceDetailer !== false,
      enableLiblitecaCache: r.enableLiblitecaCache !== false,
      targetStyle: cleanStyle || def.targetStyle,
      outputWidth: Math.trunc(clampNum(r.outputWidth, 256, 2048, def.outputWidth)),
      outputHeight: Math.trunc(clampNum(r.outputHeight, 256, 2048, def.outputHeight))
    };
  }

  function stripSecretsDeep(obj) {
    if (!obj || typeof obj !== "object") return obj;
    if (Array.isArray(obj)) return obj.map(stripSecretsDeep);
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      if (SECRET_KEY_RE.test(k)) continue;
      out[k] = stripSecretsDeep(v);
    }
    return out;
  }

  function normalizeModelEntry(m) {
    const tier = ["small", "medium", "large", "frontier"].includes(m?.tier) ? m.tier : "small";
    const caps = Array.isArray(m?.capabilities)
      ? m.capabilities.map((c) => String(c || "").trim()).filter(Boolean).slice(0, 12)
      : [];
    return {
      id: String(m?.id || "").trim(),
      label: String(m?.label || m?.id || "").trim(),
      provider: String(m?.provider || "byo-openai").trim(),
      role: String(m?.role || "text-llm").trim(),
      endpoint: String(m?.endpoint || "").trim(),
      modelId: String(m?.modelId || m?.id || "").trim(),
      temperature: Number.isFinite(Number(m?.temperature)) ? Number(m.temperature) : 0.7,
      maxTokens: Math.max(0, Math.trunc(Number(m?.maxTokens) || 0)),
      sizeLabel: String(m?.sizeLabel || "").trim().slice(0, 32),
      quant: String(m?.quant || "").trim().slice(0, 20),
      contextWindow: Math.max(0, Math.trunc(Number(m?.contextWindow) || 0)),
      tier,
      capabilities: caps,
      enabled: m?.enabled !== false
    };
  }

  function normalizeLoopConfig(raw) {
    const def = createDefaultLoopConfig();
    const r = raw && typeof raw === "object" ? raw : {};
    return {
      targetScoreBps: Math.max(5000, Math.min(10000, Math.trunc(Number(r.targetScoreBps ?? def.targetScoreBps)))),
      maxIterations: Math.max(1, Math.min(100, Math.trunc(Number(r.maxIterations ?? def.maxIterations)))),
      continuous: Boolean(r.continuous ?? def.continuous),
      intervalMs: Math.max(300, Math.min(60000, Math.trunc(Number(r.intervalMs ?? def.intervalMs)))),
      autoApplyLlm: r.autoApplyLlm !== false,
      autoRenderLiteCa: r.autoRenderLiteCa !== false,
      strictRatchet: r.strictRatchet !== false
    };
  }

  function normalizeHardwareProfile(raw) {
    const r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    const str = (v, max, fb) => {
      const s = String(v ?? "").trim().slice(0, max);
      return s || fb;
    };
    const clampInt = (v, min, max, fb) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fb;
    };
    return {
      chip: str(r.chip, 64, HARDWARE_PROFILE.chip),
      gpuCores: clampInt(r.gpuCores, 1, 512, HARDWARE_PROFILE.gpuCores),
      metalVersion: str(r.metalVersion, 32, HARDWARE_PROFILE.metalVersion),
      ramGb: clampInt(r.ramGb, 4, 2048, HARDWARE_PROFILE.ramGb),
      recommendedTier: str(r.recommendedTier, 32, HARDWARE_PROFILE.recommendedTier),
      optimalLocalModel: str(r.optimalLocalModel, 120, HARDWARE_PROFILE.optimalLocalModel),
      optimalFastModel: str(r.optimalFastModel, 120, HARDWARE_PROFILE.optimalFastModel),
      wasmMemoryCeilingNote: str(r.wasmMemoryCeilingNote, 280, HARDWARE_PROFILE.wasmMemoryCeilingNote)
    };
  }

  function createDefaultAdminConfig() {
    return {
      version: 7,
      updatedAt: new Date().toISOString(),
      hardwareProfile: { ...HARDWARE_PROFILE },
      uncensoredPolicy: { ...DEFAULT_UNCENSORED_POLICY },
      stack: {
        workerUrl: "",
        candleServerUrl: "http://127.0.0.1:8081",
        candleSdkUrl: DEFAULT_CANDLE_SDK_URL,
        candleWasmUrl: DEFAULT_CANDLE_WASM_URL,
        candleModelUrl: DEFAULT_CANDLE_SAMPLE_GGUF,
        dllmServerUrl: "http://127.0.0.1:8082",
        dllmStudioUrl: "http://127.0.0.1:8790",
        dllmWasmUrl: "./runtimes/dllm/dllm-alien.wasm",
        litecaStudioUrl: "http://127.0.0.1:8791",
        litecaWasmUrl: "./runtimes/liteca/liteca-alien.wasm",
        bobLiveUrl: "http://127.0.0.1:8420",
        bobBridgeUrl: "http://127.0.0.1:8421",
        alienBrowserUrl: "http://127.0.0.1:8422",
        diffusionServerUrl: "",
        alienDllmSwarmUrl: "http://127.0.0.1:8789"
      },
      models: [
        {
          id: "huihui-qwen3-8b-abliterated-v2",
          label: "Huihui-Qwen3-8B-abliterated-v2 (Uncensored Metal 4 Q4_0)",
          provider: "alien-candle-http",
          role: "text-llm",
          endpoint: "http://127.0.0.1:8081",
          modelId: "Huihui-Qwen3-8B-abliterated-v2",
          temperature: 0.6,
          maxTokens: 1024,
          sizeLabel: "4.9 GB",
          quant: "Q4_0",
          contextWindow: 40960,
          tier: "large",
          capabilities: ["chat", "json-schema", "story", "translation", "qc", "uncensored"],
          enabled: true
        },
        {
          id: "huihui-qwen4-35b-a3b-abliterated",
          label: "Huihui-Qwen4-35B-A3B-abliterated (Latest 2026-12 MoE Flagship)",
          provider: "byo-openai",
          role: "text-llm",
          endpoint: "http://127.0.0.1:11434",
          modelId: "huihui-ai/Huihui-Qwen4-35B-A3B-abliterated",
          temperature: 0.6,
          maxTokens: 2048,
          sizeLabel: "18 GB",
          quant: "Q4_K_M",
          contextWindow: 262144,
          tier: "frontier",
          capabilities: ["chat", "json-schema", "story", "translation", "qc", "uncensored"],
          enabled: false
        },
        {
          id: "fast-dllm-v2-7b",
          label: "Fast-dLLM-v2-7B (dllm-alien Native Metal Q4_0)",
          provider: "dllm-alien-http",
          role: "infill-llm",
          endpoint: "http://127.0.0.1:8082",
          modelId: "Fast-dLLM-v2-7B",
          temperature: 0.3,
          maxTokens: 512,
          sizeLabel: "4.66 GB",
          quant: "Q4_0",
          contextWindow: 16384,
          tier: "large",
          capabilities: ["infill", "chat", "story", "json-schema"],
          enabled: true
        },
        {
          id: "alien-candle-wasm",
          label: "alien-candle Browser WASM (mini_llama_q8.gguf)",
          provider: "alien-candle-wasm",
          role: "text-llm",
          endpoint: DEFAULT_CANDLE_SAMPLE_GGUF,
          modelId: "mini_llama_q8.gguf",
          temperature: 0.65,
          maxTokens: 180,
          sizeLabel: "Tiny",
          quant: "Q8_0",
          contextWindow: 2048,
          tier: "small",
          capabilities: ["chat", "wasm-local"],
          enabled: true
        },
        {
          id: "dllm-alien-wasm",
          label: "dllm-alien v1.2 WASM (61 KB Block-Diffusion)",
          provider: "dllm-alien-wasm",
          role: "infill-llm",
          endpoint: "./runtimes/dllm/dllm-alien.wasm",
          modelId: "dllm-v1.2-wasm",
          temperature: 0.3,
          maxTokens: 64,
          sizeLabel: "61 KB",
          quant: "Q8/Q4",
          contextWindow: 2048,
          tier: "small",
          capabilities: ["infill", "wasm-local", "block-diffusion"],
          enabled: true
        },
        {
          id: "liteca-alien-wasm",
          label: "liteca-alien v4.0 WASM (325 KB DiT/MMDiT)",
          provider: "liteca-alien-wasm",
          role: "image-diffusion",
          endpoint: "./runtimes/liteca/liteca-alien.wasm",
          modelId: "liteca-v4-dit",
          temperature: 0.5,
          maxTokens: 0,
          sizeLabel: "325 KB",
          quant: "FP32",
          contextWindow: 0,
          tier: "small",
          capabilities: ["diffusion", "wasm-local"],
          enabled: true
        },
        {
          id: "bob-alien-live",
          label: "bob-alien v1.3 3D Showcase & Blocking",
          provider: "bob-alien-live",
          role: "3d-blocking",
          endpoint: "http://127.0.0.1:8420",
          modelId: "bob-v1.3-brep",
          temperature: 0,
          maxTokens: 0,
          sizeLabel: "WebGL2",
          quant: "N/A",
          contextWindow: 0,
          tier: "small",
          capabilities: ["3d", "camera-blocking"],
          enabled: true
        },
        {
          id: "aikit-world-si-wasm",
          label: "aikit-world-si WASM (AlienDB ADBW v3 & QC)",
          provider: "aikit-world-si-wasm",
          role: "qc-kernel",
          endpoint: "./aikit-world-si.wasm",
          modelId: "aliendb-adbw-v3",
          temperature: 0,
          maxTokens: 0,
          sizeLabel: "WASM",
          quant: "Int/Bps",
          contextWindow: 0,
          tier: "small",
          capabilities: ["qc", "ooda", "wasm-local"],
          enabled: true
        },
        {
          id: "alien-browser-local",
          label: "AlienBrowser Pure-Alien Bridge (:8422)",
          provider: "alien-browser-session",
          role: "browser-session",
          endpoint: "http://127.0.0.1:8422",
          modelId: "alien-browser-v1",
          temperature: 0.5,
          maxTokens: 1024,
          sizeLabel: "Local",
          quant: "1P-Jar",
          contextWindow: 0,
          tier: "small",
          capabilities: ["browser", "session", "reader", "aml"],
          enabled: true
        },
        {
          id: "sub-chatgpt-plus",
          label: "ChatGPT Plus / Pro (Chrome Session)",
          provider: "alien-browser-session",
          role: "browser-session",
          endpoint: "http://127.0.0.1:8422",
          modelId: "chatgpt-web",
          temperature: 0.6,
          maxTokens: 1536,
          sizeLabel: "Sub",
          quant: "Chrome",
          contextWindow: 128000,
          tier: "frontier",
          capabilities: ["chat", "story", "subscription"],
          enabled: false
        },
        {
          id: "sub-claude-pro",
          label: "Claude Pro / Max (Chrome Session)",
          provider: "alien-browser-session",
          role: "browser-session",
          endpoint: "http://127.0.0.1:8422",
          modelId: "claude-web",
          temperature: 0.6,
          maxTokens: 1536,
          sizeLabel: "Sub",
          quant: "Chrome",
          contextWindow: 200000,
          tier: "frontier",
          capabilities: ["chat", "story", "subscription"],
          enabled: false
        }
      ],
      steps: {
        "1": {
          name: "World & Cast",
          enabled: true,
          modelId: "huihui-qwen3-8b-abliterated-v2",
          fallbackModelId: "fast-dllm-v2-7b",
          temperature: 0.65,
          maxTokens: 640,
          systemPrompt: "You are a comic IP bible architect. Reply concisely with JSON {setting, characters:[{name,role,primaryHex,secondaryHex,outfit,voiceAnchor,lore}]}.",
          skillIds: ["comic-world-bible-architect", "originality-6gram-guard"],
          defaultLocale: "vi-VN",
          defaultSecurityTier: "org_private",
          originality6GramGate: true
        },
        "2": {
          name: "Story Arc",
          enabled: true,
          modelId: "huihui-qwen3-8b-abliterated-v2",
          fallbackModelId: "fast-dllm-v2-7b",
          temperature: 0.75,
          maxTokens: 768,
          systemPrompt: "You are a comic story editor. Propose 3 crisp alternative story arc twists (Option A, B, C) with cliffhangers.",
          skillIds: ["three-act-tension-planner"],
          branchOptionCount: 3,
          defaultTensionCurve: [35, 52, 68, 84, 91, 97]
        },
        "3": {
          name: "Panel Script",
          enabled: true,
          modelId: "huihui-qwen3-8b-abliterated-v2",
          fallbackModelId: "fast-dllm-v2-7b",
          temperature: 0.35,
          maxTokens: 512,
          systemPrompt: "You are a comic script writer. Keep dialogue sharp, cinematic, and locked cleanly between adjacent panels.",
          skillIds: ["cinematic-camera-director", "dllm-surgical-infill"],
          defaultPanelCount: 6,
          defaultLens: "35mm",
          defaultExpression: "determined",
          infillMaxTokens: 24
        },
        "4": {
          name: "Layout & 3D Blocking",
          enabled: true,
          modelId: "bob-alien-live",
          fallbackModelId: "",
          temperature: 0,
          maxTokens: 0,
          systemPrompt: "",
          skillIds: ["bob-alien-3d-blocking"],
          defaultLayoutMode: "webtoon",
          gutterPx: 16,
          showSafeZones: true,
          defaultAspectRatio: "standard-3:2",
          bobExportSchema: "bob-alien.camera-blocking.v1"
        },
        "5": {
          name: "Artwork Layers & DiT",
          enabled: true,
          modelId: "liteca-alien-wasm",
          fallbackModelId: "",
          temperature: 0.5,
          maxTokens: 0,
          systemPrompt: "",
          skillIds: ["liteca-dit-art-director"],
          defaultBackend: "svg-vector-native",
          litecaScene: "synthwave",
          litecaMode: "ab_k1_ttc",
          litecaAttn: "relu",
          litecaSteps: 8,
          defaultBackdropStyle: "cyber-skyline",
          defaultLut: "neo-noir-teal",
          promptPreset: "flux",
          uploadToR2Cas: true
        },
        "6": {
          name: "Bubbles & L10n",
          enabled: true,
          modelId: "huihui-qwen3-8b-abliterated-v2",
          fallbackModelId: "fast-dllm-v2-7b",
          temperature: 0.35,
          maxTokens: 640,
          systemPrompt: "Translate comic dialogue lines accurately keeping character voice, concise punchy pacing, and SFX onomatopoeia.",
          skillIds: ["multilocale-comic-transcreator"],
          targetLocales: ["vi-VN", "en-US", "ja-JP", "ko-KR"],
          defaultBubbleStyle: "ellipse",
          maxBubblesPerLocale: 12
        },
        "7": {
          name: "QC & Export",
          enabled: true,
          modelId: "aikit-world-si-wasm",
          fallbackModelId: "",
          temperature: 0,
          maxTokens: 0,
          systemPrompt: "",
          skillIds: ["ooda-continuity-auditor"],
          minOodaScoreBps: 8400,
          requireOwnerApproval: true,
          royaltySplitBps: [5000, 3000, 2000],
          defaultExportFormat: "webtoon_scroll",
          pngExportWidthPx: 1080
        }
      },
      loop: createDefaultLoopConfig(),
      enhancer: createDefaultEnhancerConfig()
    };
  }

  function mergeWithDefaults(raw) {
    const def = createDefaultAdminConfig();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return def;
    const isLegacyV5 = Number(raw.version || 0) < 6;
    const stack = { ...def.stack, ...(raw.stack && typeof raw.stack === "object" ? raw.stack : {}) };
    const models = (!isLegacyV5 && Array.isArray(raw.models) && raw.models.length > 0)
      ? raw.models.map((m) => normalizeModelEntry(stripSecretsDeep(m)))
      : def.models;
    const steps = {};
    for (const k of ["1", "2", "3", "4", "5", "6", "7"]) {
      const mergedStep = { ...def.steps[k], ...(raw.steps?.[k] && typeof raw.steps[k] === "object" ? raw.steps[k] : {}) };
      if (isLegacyV5 && LEGACY_TEXT_MODEL_IDS.has(String(mergedStep.modelId || ""))) {
        mergedStep.modelId = "huihui-qwen3-8b-abliterated-v2";
      }
      mergedStep.skillIds = Array.isArray(mergedStep.skillIds)
        ? Array.from(new Set(mergedStep.skillIds.map((s) => String(s || "").trim()).filter(Boolean))).slice(0, 8)
        : [...def.steps[k].skillIds];
      steps[k] = mergedStep;
    }
    const loop = normalizeLoopConfig(raw.loop);
    const enhancer = normalizeEnhancerConfig(raw.enhancer);
    const hardwareProfile = isLegacyV5 ? { ...HARDWARE_PROFILE } : normalizeHardwareProfile(raw.hardwareProfile);
    if (Number(raw.version || 0) < 7) {
      for (const bm of def.models) {
        if (bm.provider === "alien-browser-session" && !models.some((m) => m.id === bm.id)) models.push(bm);
      }
    }
    return {
      version: 7,
      updatedAt: raw.updatedAt || def.updatedAt,
      hardwareProfile,
      uncensoredPolicy: { ...DEFAULT_UNCENSORED_POLICY },
      stack,
      models,
      steps,
      loop,
      enhancer
    };
  }

  function detectWorkerBase() {
    try {
      const saved = localStorage.getItem(STORAGE_WORKER_KEY);
      if (saved && /^https?:\/\//.test(saved)) return saved.replace(/\/+$/, "");
    } catch { /* ignore */ }
    const cfg = loadAdminConfig();
    if (cfg.stack?.workerUrl && /^https?:\/\//.test(cfg.stack.workerUrl)) {
      return cfg.stack.workerUrl.replace(/\/+$/, "");
    }
    if (typeof location !== "undefined" && location.protocol.startsWith("http") && !location.hostname.endsWith("github.io")) {
      return location.origin.replace(/\/+$/, "");
    }
    return "";
  }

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

  function loadAdminConfig() {
    try {
      const raw = JSON.parse(localStorage.getItem(ADMIN_CFG_KEY) || "null");
      return mergeWithDefaults(raw);
    } catch {
      return createDefaultAdminConfig();
    }
  }

  async function saveAdminConfig(cfg, opts = {}) {
    const merged = stripSecretsDeep(mergeWithDefaults(cfg));
    merged.updatedAt = new Date().toISOString();
    try { localStorage.setItem(ADMIN_CFG_KEY, JSON.stringify(merged)); } catch { /* ignore */ }
    const syncWorker = opts.syncWorker !== false;
    if (!syncWorker) return { ok: true, source: "localStorage", config: merged };
    const wb = opts.workerBase ?? detectWorkerBase();
    if (!wb) return { ok: true, source: "localStorage", config: merged };
    try {
      const res = await fetch(`${wb}/v1/studio/admin/config`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(merged)
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        return { ok: false, source: "localStorage", error: `R2 save HTTP ${res.status}: ${errText}`, config: merged };
      }
      const json = await res.json();
      const saved = mergeWithDefaults(json.config || merged);
      try { localStorage.setItem(ADMIN_CFG_KEY, JSON.stringify(saved)); } catch { /* ignore */ }
      return { ok: true, source: json.source || "r2", config: saved };
    } catch (err) {
      return { ok: false, source: "localStorage", error: String(err.message || err), config: merged };
    }
  }

  async function syncAdminConfigFromWorker() {
    const wb = detectWorkerBase();
    if (!wb) return { ok: false, source: "localStorage", config: loadAdminConfig() };
    try {
      const res = await fetch(`${wb}/v1/studio/admin/config`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const merged = mergeWithDefaults(json.config);
      try { localStorage.setItem(ADMIN_CFG_KEY, JSON.stringify(merged)); } catch { /* ignore */ }
      return { ok: true, source: json.source || "r2", config: merged };
    } catch (err) {
      return { ok: false, source: "localStorage", error: String(err.message || err), config: loadAdminConfig() };
    }
  }

  async function resetAdminConfig() {
    const wb = detectWorkerBase();
    const def = createDefaultAdminConfig();
    try { localStorage.setItem(ADMIN_CFG_KEY, JSON.stringify(def)); } catch { /* ignore */ }
    if (!wb) return { ok: true, source: "localStorage", config: def };
    try {
      const res = await fetch(`${wb}/v1/studio/admin/config/reset`, { method: "POST" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const merged = mergeWithDefaults(json.config || def);
      try { localStorage.setItem(ADMIN_CFG_KEY, JSON.stringify(merged)); } catch { /* ignore */ }
      return { ok: true, source: json.source || "reset", config: merged };
    } catch (err) {
      return { ok: false, source: "localStorage", error: String(err.message || err), config: def };
    }
  }

  function getStepConfig(stepNum) {
    const k = String(stepNum || 1);
    const cfg = loadAdminConfig();
    return cfg.steps[k] || createDefaultAdminConfig().steps[k];
  }

  function getModelById(id) {
    if (!id) return null;
    const cfg = loadAdminConfig();
    return cfg.models.find((m) => m.id === id) || null;
  }

  function resolveModelForStep(stepNum) {
    const sc = getStepConfig(stepNum);
    const primary = getModelById(sc.modelId);
    if (primary && primary.enabled !== false) return primary;
    const fb = getModelById(sc.fallbackModelId);
    if (fb && fb.enabled !== false) return fb;
    return null;
  }

  const state = {
    candle: { status: "idle", engine: null, modelName: "", info: "Ready (local ./runtimes/candle/alien_candle.wasm)" },
    dllm: { status: "idle", sdk: null, info: "Ready (61 KB 0-import WASM bundled locally)" },
    liteca: { status: "idle", sdk: null, info: "Ready (325 KB 0-import DiT/MMDiT WASM bundled locally)" },
    hasWebGpu: typeof navigator !== "undefined" && Boolean(navigator.gpu)
  };

  async function ensureDllm() {
    if (state.dllm.sdk) return state.dllm.sdk;
    const cfg = loadAdminConfig();
    state.dllm.status = "loading";
    const sdk = await import("./runtimes/dllm/dllm-sdk.mjs");
    const info = await sdk.initDllm(cfg.stack.dllmWasmUrl || "./runtimes/dllm/dllm-alien.wasm");
    state.dllm.sdk = sdk;
    state.dllm.status = "ready";
    state.dllm.info = `Loaded · ABI v${info.abiVersion} · ${info.imports} imports · ${(info.wasmBytes / 1024).toFixed(1)} KB`;
    return sdk;
  }

  async function ensureLiteCa() {
    if (state.liteca.sdk) return state.liteca.sdk;
    const cfg = loadAdminConfig();
    state.liteca.status = "loading";
    const sdk = await import("./runtimes/liteca/liteca-sdk.mjs");
    const info = await sdk.initLiteCa(cfg.stack.litecaWasmUrl || "./runtimes/liteca/liteca-alien.wasm");
    state.liteca.sdk = sdk;
    state.liteca.status = "ready";
    state.liteca.info = `Loaded · ABI v${info.abiVersion} · ${info.imports} imports · ${(info.wasmBytes / 1024).toFixed(0)} KB`;
    return sdk;
  }

  async function loadAlienCandle(whichModel = "mini", onProgress) {
    const cfg = loadAdminConfig();
    const sdkUrl = cfg.stack.candleSdkUrl || DEFAULT_CANDLE_SDK_URL;
    const wasmUrl = cfg.stack.candleWasmUrl || DEFAULT_CANDLE_WASM_URL;
    const localModelUrl = cfg.stack.candleModelUrl || DEFAULT_CANDLE_SAMPLE_GGUF;
    state.candle.status = "loading";
    state.candle.info = `Importing local alien-candle SDK (${sdkUrl})...`;
    const mod = await import(sdkUrl);
    const factory = mod.AlienCandle || mod.default?.AlienCandle || mod.default;
    const engine = await factory.create({
      wasmUrl,
      backend: state.hasWebGpu ? "auto" : "wasm",
      cache: true
    });
    const url = whichModel === "smollm2" ? SMOLLM2_GGUF_HF : (whichModel.startsWith("http") || whichModel.startsWith("./") ? whichModel : localModelUrl);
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
    state.candle.info = `Live local · ${state.candle.modelName} (${state.hasWebGpu ? "WebGPU/WASM" : "WASM v128"})`;
    return engine;
  }

  async function runLiteCaToCanvas(canvasEl, opts = {}) {
    const sdk = await ensureLiteCa();
    const sc = getStepConfig(5);
    const res = sdk.runSceneCached({
      scene: opts.scene || sc.litecaScene || "synthwave",
      mode: opts.mode || sc.litecaMode || "ab_k1_ttc",
      attn: opts.attn || sc.litecaAttn || "relu",
      steps: Number(opts.steps ?? sc.litecaSteps ?? 8),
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

  async function runDllmInfill(prefix, suffix, maxTokens) {
    const cfg = loadCfg();
    const ac = loadAdminConfig();
    const sc = getStepConfig(3);
    const serverUrl = ac.stack.dllmServerUrl || cfg.dllmServerUrl;
    if (!serverUrl) {
      throw new Error("Configure local dllm-alien server URL (e.g. http://127.0.0.1:8082) in Admin -> Local Alien Stack.");
    }
    const base = serverUrl.replace(/\/+$/, "");
    const maskLen = Math.max(1, Math.min(256, Math.round(Number(maxTokens ?? sc.infillMaxTokens ?? 48))));
    const res = await fetch(`${base}/v1/infill`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prefix, suffix, mask_len: maskLen, remask_passes: 1 })
    });
    if (!res.ok) throw new Error(`dllm-alien /v1/infill HTTP ${res.status}`);
    const json = await res.json();
    const text = json.middle ?? json.infilled ?? json.text ?? json.choices?.[0]?.text ?? JSON.stringify(json);
    return { source: `dllm-alien /v1/infill (${base})`, text, metrics: json.dllm_metrics || { tok_per_s: json.tok_per_s, wall_ms: json.wall_ms } };
  }

  async function callOpenAiEndpoint(baseUrl, modelName, apiKey, systemPrompt, userPrompt, opts = {}) {
    const cleanBase = String(baseUrl || "").replace(/\/+$/, "");
    const endpoint = cleanBase.endsWith("/chat/completions") ? cleanBase : `${cleanBase}/v1/chat/completions`;
    const headers = { "content-type": "application/json" };
    if (apiKey) headers.authorization = `Bearer ${apiKey}`;
    const body = {
      model: modelName || "default",
      messages: [
        ...(systemPrompt ? [{ role: "system", content: systemPrompt }] : []),
        { role: "user", content: userPrompt }
      ],
      temperature: opts.temperature ?? 0.7,
      max_tokens: opts.maxTokens ?? 256
    };
    if (opts.jsonSchema) body.response_format = { type: "json_schema", json_schema: { name: "studio_out", schema: opts.jsonSchema } };
    const res = await fetch(endpoint, { method: "POST", headers, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    return {
      source: `${modelName || endpoint}`,
      text: json.choices?.[0]?.message?.content ?? json.choices?.[0]?.text ?? ""
    };
  }

  async function runModelEntry(model, systemPrompt, userPrompt, opts = {}) {
    if (!model || model.enabled === false) throw new Error("Model disabled");
    const cfg = loadCfg();
    const ac = loadAdminConfig();
    const temp = opts.temperature ?? model.temperature ?? 0.7;
    const maxTok = opts.maxTokens ?? model.maxTokens ?? 256;
    if (model.provider === "alien-candle-http") {
      const base = model.endpoint || ac.stack.candleServerUrl;
      const out = await callOpenAiEndpoint(base, model.modelId || "mini_llama_q8", "", systemPrompt, userPrompt, { ...opts, temperature: temp, maxTokens: maxTok });
      return { source: `alien-candle HTTP (${model.modelId})`, text: out.text };
    }
    if (model.provider === "byo-openai") {
      const base = model.endpoint || cfg.byoUrl;
      const out = await callOpenAiEndpoint(base, model.modelId || cfg.byoModel, cfg.byoKey, systemPrompt, userPrompt, { ...opts, temperature: temp, maxTokens: maxTok });
      return { source: `BYO LLM (${model.label || model.modelId})`, text: out.text };
    }
    if (model.provider === "dllm-alien-http") {
      const base = model.endpoint || ac.stack.dllmServerUrl || cfg.dllmServerUrl;
      const out = await callOpenAiEndpoint(base, model.modelId || "local", "", systemPrompt, userPrompt, { ...opts, temperature: temp, maxTokens: maxTok });
      return { source: `dllm-alien HTTP (${model.modelId})`, text: out.text };
    }
    if (model.provider === "alien-browser-session") {
      const base = String(ac.stack?.alienBrowserUrl || "http://127.0.0.1:8422").replace(/\/+$/, "");
      const sc = opts.step ? getStepConfig(opts.step) : {};
      const sessionId = opts.browserSessionId || sc.browserSessionId || "";
      const mode = opts.scriptMode || sc.scriptMode || "review";
      const presetId = model.modelId && model.modelId !== "alien-browser-v1" ? model.modelId : "chatgpt-web";
      const resp = await fetch(`${base}/v1/browser/script-run`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          servicePreset: presetId,
          sessionId,
          contentTypeId: opts.contentTypeId || sc.contentTypeId || "",
          stepTitle: opts.step ? `Step ${opts.step}: ${sc.name || ""}` : (model.label || presetId),
          systemPrompt,
          userPrompt,
          mode
        })
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || `AlienBrowser HTTP ${resp.status}`);
      const run = json.run || json;
      const runId = run.runId || json.runId;
      if (!runId) return { source: `AlienBrowser Scripting (${model.label || presetId})`, text: run.outputText || "" };
      // Poll until the user finishes/accepts or cancels inside the visible macOS Browser Scripting Window
      const deadline = Date.now() + 180000;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 1200));
        const pr = await fetch(`${base}/v1/browser/script-runs/${encodeURIComponent(runId)}`);
        if (!pr.ok) continue;
        const pjson = await pr.json();
        const cur = pjson.run || pjson;
        if (cur.status === "completed") {
          return { source: `AlienBrowser Scripting Window (${model.label || presetId})`, text: cur.outputText || "" };
        }
        if (cur.status === "cancelled" || cur.status === "error") {
          throw new Error(cur.statusMessage || `Scripting run ${cur.status}; falling back to next provider`);
        }
      }
      throw new Error("Browser Scripting Window timed out waiting for completion");
    }
    if (model.provider === "alien-candle-wasm") {
      if (!state.candle.engine) {
        await loadAlienCandle(model.endpoint || DEFAULT_CANDLE_SAMPLE_GGUF);
      }
      const out = await state.candle.engine.generate(
        `${systemPrompt}\n\n${userPrompt}\n`,
        {
          maxTokens: maxTok,
          temperature: temp,
          responseFormat: opts.jsonSchema ? { type: "json_schema", json_schema: { schema: opts.jsonSchema } } : undefined
        }
      );
      return { source: `alien-candle WASM (${state.candle.modelName})`, text: typeof out === "string" ? out : (out.text || JSON.stringify(out)) };
    }
    throw new Error(`Provider ${model.provider} does not run chat generation directly`);
  }

  async function generateText(systemPrompt, userPrompt, opts = {}) {
    const cfg = loadCfg();
    const errors = [];
    let compiledSkillsBlock = "";
    // 1. Admin Step-assigned primary & fallback models
    if (opts.step) {
      const sc = getStepConfig(opts.step);
      if (global.StudioSkills && typeof global.StudioSkills.compileStepSkillsPrompt === "function") {
        compiledSkillsBlock = global.StudioSkills.compileStepSkillsPrompt(opts.step, sc.skillIds);
      }
      const baseSys = opts.systemPrompt ?? sc.systemPrompt ?? systemPrompt;
      const effSys = compiledSkillsBlock ? `${baseSys}\n\n${compiledSkillsBlock}` : baseSys;
      const effOpts = {
        ...opts,
        temperature: opts.temperature ?? sc.temperature ?? 0.7,
        maxTokens: opts.maxTokens ?? sc.maxTokens ?? 256
      };
      const candidates = [getModelById(sc.modelId), getModelById(sc.fallbackModelId)].filter((m) => m && m.enabled !== false);
      for (const m of candidates) {
        if (m.provider === "dllm-alien-wasm" || m.provider === "liteca-alien-wasm" || m.provider === "bob-alien-live" || m.provider === "aikit-world-si-wasm") continue;
        try {
          return await runModelEntry(m, effSys, userPrompt, effOpts);
        } catch (err) {
          errors.push(`${m.id}: ${err.message}`);
        }
      }
    }
    const fallbackSys = compiledSkillsBlock ? `${systemPrompt}\n\n${compiledSkillsBlock}` : systemPrompt;
    // 2. Prefer legacy BYO OpenAI-Compatible LLM when explicitly configured
    if (cfg.byoUrl && (cfg.preferEngine === "byo" || cfg.preferEngine === "auto")) {
      try {
        const out = await callOpenAiEndpoint(cfg.byoUrl, cfg.byoModel || "default", cfg.byoKey, fallbackSys, userPrompt, opts);
        return { source: `BYO LLM (${cfg.byoModel || cfg.byoUrl})`, text: out.text };
      } catch (err) {
        errors.push(`byo: ${err.message}`);
      }
    }
    // 3. Client-side alien-candle WebGPU/WASM GGUF LLM if already loaded
    if (state.candle.engine && (cfg.preferEngine === "candle" || cfg.preferEngine === "auto")) {
      const out = await state.candle.engine.generate(
        `${fallbackSys}\n\n${userPrompt}\n`,
        {
          maxTokens: opts.maxTokens ?? 180,
          temperature: opts.temperature ?? 0.65,
          responseFormat: opts.jsonSchema ? { type: "json_schema", json_schema: { schema: opts.jsonSchema } } : undefined
        }
      );
      return { source: `alien-candle WASM (${state.candle.modelName})`, text: typeof out === "string" ? out : (out.text || JSON.stringify(out)) };
    }
    // 4. Honest fallback prompt (never fakes LLM output)
    return {
      source: "no-llm-connected",
      text: "",
      errors,
      prompt: `SYSTEM:\n${fallbackSys}\n\nUSER:\n${userPrompt}${errors.length ? `\n\n[Tried: ${errors.join("; ")}]` : ""}`
    };
  }

  async function testModel(modelId) {
    const model = getModelById(modelId);
    if (!model) throw new Error(`Model not found: ${modelId}`);
    const t0 = performance.now();
    if (model.provider === "dllm-alien-wasm") {
      const res = await runDllmSelfCheck();
      return { ok: true, ms: Math.round(performance.now() - t0), detail: `Invariants ${res.invariants.passed}/${res.invariants.total} · block_tpf=${res.blockDemo.tpf}` };
    }
    if (model.provider === "liteca-alien-wasm") {
      const sdk = await ensureLiteCa();
      return { ok: true, ms: Math.round(performance.now() - t0), detail: `DiT WASM ready (${sdk.SCENE_WIDTH}x${sdk.SCENE_HEIGHT} RGBA)` };
    }
    if (model.provider === "aikit-world-si-wasm") {
      const r = await fetch(model.endpoint || "./aikit-world-si.wasm");
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buf = await r.arrayBuffer();
      const mod = await WebAssembly.compile(buf);
      return { ok: true, ms: Math.round(performance.now() - t0), detail: `${buf.byteLength} B · ${WebAssembly.Module.imports(mod).length} imports` };
    }
    if (model.provider === "bob-alien-live") {
      await fetch(model.endpoint || loadAdminConfig().stack.bobLiveUrl, { mode: "no-cors" });
      return { ok: true, ms: Math.round(performance.now() - t0), detail: `Reachable at ${model.endpoint}` };
    }
    if (model.provider === "alien-browser-session") {
      const base = String(loadAdminConfig().stack?.alienBrowserUrl || "http://127.0.0.1:8422").replace(/\/+$/, "");
      const r = await fetch(`${base}/health`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      return { ok: true, ms: Math.round(performance.now() - t0), detail: `AlienBrowser ready (bin=${Boolean(j.alienBrowserBinReady)}, sessions=${j.sessionsCount ?? 0})` };
    }
    if (model.provider === "alien-candle-wasm") {
      await loadAlienCandle(model.endpoint || DEFAULT_CANDLE_SAMPLE_GGUF);
      return { ok: true, ms: Math.round(performance.now() - t0), detail: state.candle.info };
    }
    const out = await runModelEntry(model, "Reply concisely.", "Say OK.", { maxTokens: 16, temperature: 0 });
    return { ok: true, ms: Math.round(performance.now() - t0), detail: out.text.slice(0, 120) || "(empty response)" };
  }

  function buildBobAlienBlockingJson(ep, panel) {
    const sc = getStepConfig(4);
    return {
      schema: sc.bobExportSchema || "bob-alien.camera-blocking.v1",
      episodeId: ep.episodeId,
      panelIndex: panel.panelIndex,
      lens: panel.lens || "35mm",
      camera: panel.camera || "medium-shot",
      aspectRatio: panel.aspectRatio || sc.defaultAspectRatio || "standard-3:2",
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

  function buildDiffusionPrompt(ep, panel, preset) {
    const sc = getStepConfig(5);
    const effPreset = preset || sc.promptPreset || "flux";
    const ch = (ep.characters || []).find((c) => c.characterId === panel.layers?.character?.characterId) || ep.characters?.[0];
    return {
      engine: effPreset,
      seed: 42 + (panel.panelIndex || 1) * 17,
      steps: effPreset === "sana_sprint" ? 4 : 24,
      cfg: effPreset === "flux" ? 3.5 : 5.0,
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

  function getBrowserBridgeBase() {
    return String(loadAdminConfig().stack?.alienBrowserUrl || "http://127.0.0.1:8422").replace(/\/+$/, "");
  }

  async function listBrowserSessions() {
    const r = await fetch(`${getBrowserBridgeBase()}/v1/browser/sessions`);
    if (!r.ok) throw new Error(`AlienBrowser HTTP ${r.status}`);
    return r.json();
  }

  async function getBrowserPresets() {
    const r = await fetch(`${getBrowserBridgeBase()}/v1/browser/presets`);
    if (!r.ok) throw new Error(`AlienBrowser HTTP ${r.status}`);
    return r.json();
  }

  async function importBrowserSession(payload) {
    const r = await fetch(`${getBrowserBridgeBase()}/v1/browser/sessions/import`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    return j;
  }

  async function importBrowserSessionFromCdp(payload) {
    const r = await fetch(`${getBrowserBridgeBase()}/v1/browser/sessions/import-cdp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    return j;
  }

  async function probeBrowserSession(sessionId) {
    const r = await fetch(`${getBrowserBridgeBase()}/v1/browser/sessions/${encodeURIComponent(sessionId)}/probe`, { method: "POST" });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    return j;
  }

  async function deleteBrowserSession(sessionId) {
    const r = await fetch(`${getBrowserBridgeBase()}/v1/browser/sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE" });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    return j;
  }

  async function renderAlienBrowserAml(aml, width = 600, height = 400, origin = "https://aikit.local/") {
    const r = await fetch(`${getBrowserBridgeBase()}/v1/browser/render-aml`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ aml, width, height, origin, asBase64: true })
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    return j;
  }

  function loadContentCatalog() {
    try {
      const raw = JSON.parse(localStorage.getItem(CATALOG_KEY) || "null");
      if (raw && typeof raw === "object" && Array.isArray(raw.contentTypes)) return raw;
    } catch { /* ignore */ }
    return null;
  }

  async function syncContentCatalogFromWorker() {
    const wb = detectWorkerBase();
    if (!wb) return { ok: false, catalog: loadContentCatalog() };
    const r = await fetch(`${wb}/v1/studio/admin/catalog`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    try { localStorage.setItem(CATALOG_KEY, JSON.stringify(j.catalog)); } catch { /* ignore */ }
    return { ok: true, source: j.source, catalog: j.catalog };
  }

  async function saveContentCatalog(catalog) {
    const clean = stripSecretsDeep(catalog);
    try { localStorage.setItem(CATALOG_KEY, JSON.stringify(clean)); } catch { /* ignore */ }
    const wb = detectWorkerBase();
    if (!wb) return { ok: true, source: "localStorage", catalog: clean };
    const r = await fetch(`${wb}/v1/studio/admin/catalog`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(clean)
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    try { localStorage.setItem(CATALOG_KEY, JSON.stringify(j.catalog)); } catch { /* ignore */ }
    return { ok: true, source: j.source || "r2", catalog: j.catalog };
  }

  async function resetContentCatalog() {
    const wb = detectWorkerBase();
    if (!wb) throw new Error("Worker URL unavailable");
    const r = await fetch(`${wb}/v1/studio/admin/catalog/reset`, { method: "POST" });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    try { localStorage.setItem(CATALOG_KEY, JSON.stringify(j.catalog)); } catch { /* ignore */ }
    return { ok: true, source: j.source, catalog: j.catalog };
  }

  // Silently hydrate local cache from Cloudflare R2 Admin Config on startup
  void syncAdminConfigFromWorker();

  global.AlienRuntimes = {
    state,
    HARDWARE_PROFILE,
    MODEL_PRESETS,
    DEFAULT_CANDLE_SDK_URL,
    DEFAULT_CANDLE_WASM_URL,
    DEFAULT_CANDLE_SAMPLE_GGUF,
    createDefaultAdminConfig,
    createDefaultLoopConfig,
    createDefaultEnhancerConfig,
    normalizeEnhancerConfig,
    loadCfg,
    saveCfg,
    loadAdminConfig,
    saveAdminConfig,
    syncAdminConfigFromWorker,
    resetAdminConfig,
    getStepConfig,
    getModelById,
    resolveModelForStep,
    detectWorkerBase,
    ensureDllm,
    ensureLiteCa,
    loadAlienCandle,
    runLiteCaToCanvas,
    runDllmSelfCheck,
    runDllmInfill,
    callOpenAiEndpoint,
    generateText,
    testModel,
    listBrowserSessions,
    getBrowserPresets,
    importBrowserSession,
    importBrowserSessionFromCdp,
    probeBrowserSession,
    deleteBrowserSession,
    renderAlienBrowserAml,
    loadContentCatalog,
    syncContentCatalogFromWorker,
    saveContentCatalog,
    resetContentCatalog,
    buildBobAlienBlockingJson,
    buildDiffusionPrompt
  };
})(window);
