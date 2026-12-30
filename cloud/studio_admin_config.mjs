/**
 * Cloudflare R2-backed Admin Configuration Store for AIKit Comic Studio.
 * Stores local Alien stack endpoints, Models Registry (NO secret API keys!),
 * per-step pipeline defaults for Steps 1..7, and continuous loop settings
 * at `studio/admin-config.json`.
 */

import { httpError, sanitizeObject, stripBidiAndControls } from "./studio_validators.mjs";

const ADMIN_CONFIG_KEY = "studio/admin-config.json";
const ALLOWED_PROVIDERS = new Set([
  "alien-candle-http",
  "alien-candle-wasm",
  "dllm-alien-wasm",
  "dllm-alien-http",
  "liteca-alien-wasm",
  "bob-alien-live",
  "aikit-world-si-wasm",
  "alien-browser-session",
  "byo-openai"
]);
const ALLOWED_ROLES = new Set([
  "text-llm",
  "infill-llm",
  "image-diffusion",
  "3d-blocking",
  "qc-kernel",
  "browser-session"
]);
const ALLOWED_TIERS = new Set(["small", "medium", "large", "frontier"]);
const ALLOWED_ENHANCER_BACKENDS = new Set(["liteca-wasm", "liteca-http", "comfyui-flux", "byo-diffusion"]);
const SECRET_KEYS = new Set([
  "apikey", "api_key", "byokey", "byo_key", "secret", "token", "password",
  "authorization", "cookie", "cookies", "cookieheader", "storagestate", "sessiontoken"
]);

function cleanStr(raw, maxLen, fallback = "") {
  if (raw === undefined || raw === null) return fallback;
  return stripBidiAndControls(String(raw)).trim().slice(0, maxLen);
}

function cleanSlug(raw, maxLen = 64) {
  return cleanStr(raw, maxLen, "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
}

function cleanSlugList(raw, maxItems, maxLen, fallback) {
  if (!Array.isArray(raw)) return [...fallback];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const slug = cleanSlug(item, maxLen);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
    if (out.length >= maxItems) break;
  }
  return out;
}

function cleanUrl(raw, fieldName, fallback = "") {
  if (raw === undefined || raw === null) return fallback;
  const s = stripBidiAndControls(String(raw)).trim();
  if (!s) return "";
  if (s.length > 512) throw httpError(`Invalid ${fieldName}: URL exceeds 512 characters`, 400);
  if (/[\u0000-\u001f\u007f\s]/.test(s)) throw httpError(`Invalid ${fieldName}: whitespace/control chars rejected`, 400);
  if (s.startsWith("./") || s.startsWith("/")) {
    if (s.includes("..") || s.includes("\\")) throw httpError(`Invalid ${fieldName}: path traversal rejected`, 400);
    return s;
  }
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") {
      throw httpError(`Invalid ${fieldName}: only http:, https:, or relative paths allowed`, 400);
    }
    if (u.username || u.password) throw httpError(`Invalid ${fieldName}: embedded credentials rejected`, 400);
    return s.replace(/\/+$/, "");
  } catch (err) {
    if (err?.status) throw err;
    throw httpError(`Invalid ${fieldName}: malformed URL`, 400);
  }
}

function cleanModelKey(raw, fallback) {
  const s = cleanStr(raw, 64, fallback).toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return s || fallback;
}

function clampNum(raw, min, max, fallback) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function clampInt(raw, min, max, fallback) {
  return Math.round(clampNum(raw, min, max, fallback));
}

function stripSecretsDeep(value) {
  if (Array.isArray(value)) return value.map(stripSecretsDeep);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SECRET_KEYS.has(k.toLowerCase())) continue;
    out[k] = stripSecretsDeep(v);
  }
  return out;
}

function m(id, label, provider, role, endpoint, modelId, temperature, maxTokens, enabled, sizeLabel, quant, contextWindow, tier, capabilities) {
  return {
    id, label, provider, role, endpoint, modelId, temperature, maxTokens, enabled,
    sizeLabel, quant, contextWindow, tier, capabilities
  };
}

const DEFAULT_HARDWARE_PROFILE = Object.freeze({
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

export function createDefaultAdminConfig() {
  return {
    version: 7,
    updatedAt: new Date().toISOString(),
    hardwareProfile: { ...DEFAULT_HARDWARE_PROFILE },
    uncensoredPolicy: { ...DEFAULT_UNCENSORED_POLICY },
    stack: {
      workerUrl: "",
      candleServerUrl: "http://127.0.0.1:8081",
      candleSdkUrl: "./runtimes/candle/sdk/alien_candle_sdk.js",
      candleWasmUrl: "./runtimes/candle/alien_candle.wasm",
      candleModelUrl: "./runtimes/candle/samples/mini_llama_q8.gguf",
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
    enhancer: {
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
    },
    loop: {
      targetScoreBps: 9400,
      maxIterations: 10,
      continuous: false,
      intervalMs: 1500,
      autoApplyLlm: true,
      autoRenderLiteCa: true,
      strictRatchet: true
    },
    models: [
      m("alien-candle-wasm", "alien-candle Browser WASM (mini_llama_q8.gguf)", "alien-candle-wasm", "text-llm", "./runtimes/candle/samples/mini_llama_q8.gguf", "mini_llama_q8.gguf", 0.65, 180, true, "99 KB", "Q8_0", 2048, "small", ["chat", "story"]),
      m("dllm-alien-wasm", "dllm-alien v1.2 WASM (61 KB Block-Diffusion)", "dllm-alien-wasm", "infill-llm", "./runtimes/dllm/dllm-alien.wasm", "dllm-v1.2-wasm", 0.3, 64, true, "61 KB", "WASM", 2048, "small", ["infill", "chat"]),
      m("liteca-alien-wasm", "LiteCa-DiT v4.0 WASM (325 KB DiT/MMDiT)", "liteca-alien-wasm", "image-diffusion", "./runtimes/liteca/liteca-alien.wasm", "liteca-v4-dit", 0.5, 0, true, "325 KB", "WASM", 0, "small", ["diffusion"]),
      m("bob-alien-live", "bob-alien v1.3 3D Showcase & Blocking", "bob-alien-live", "3d-blocking", "http://127.0.0.1:8420", "bob-v1.3-brep", 0, 0, true, "Local", "B-Rep", 0, "small", ["3d"]),
      m("aikit-world-si-wasm", "aikit-world-si WASM (AlienDB ADBW v3 & QC)", "aikit-world-si-wasm", "qc-kernel", "./aikit-world-si.wasm", "aliendb-adbw-v3", 0, 0, true, "WASM", "ADBW", 0, "small", ["qc"]),
      m("alien-browser-local", "AlienBrowser Pure-Alien Bridge (:8422)", "alien-browser-session", "browser-session", "http://127.0.0.1:8422", "alien-browser-v1", 0.5, 1024, true, "Local", "1P-Jar", 0, "small", ["browser", "session", "reader", "aml"]),
      m("sub-chatgpt-plus", "ChatGPT Plus / Pro (Chrome Session)", "alien-browser-session", "browser-session", "http://127.0.0.1:8422", "chatgpt-web", 0.6, 1536, false, "Sub", "Chrome", 128000, "frontier", ["chat", "story", "subscription"]),
      m("sub-claude-pro", "Claude Pro / Max (Chrome Session)", "alien-browser-session", "browser-session", "http://127.0.0.1:8422", "claude-web", 0.6, 1536, false, "Sub", "Chrome", 200000, "frontier", ["chat", "story", "subscription"]),
      m("sub-gemini-adv", "Gemini Advanced (Chrome Session)", "alien-browser-session", "browser-session", "http://127.0.0.1:8422", "gemini-web", 0.6, 1536, false, "Sub", "Chrome", 1000000, "frontier", ["chat", "story", "subscription"]),
      m("sub-midjourney-web", "Midjourney Web (Chrome Session)", "alien-browser-session", "browser-session", "http://127.0.0.1:8422", "midjourney-web", 0.5, 0, false, "Sub", "Chrome", 0, "frontier", ["diffusion", "subscription"]),
      m("huihui-qwen3-4b-2507-abliterated", "Huihui-Qwen3-4B-Instruct-2507-abliterated (Uncensored Fast)", "alien-candle-http", "text-llm", "http://127.0.0.1:8081", "huihui-ai/Huihui-Qwen3-4B-Instruct-2507-abliterated", 0.6, 1024, false, "2.5 GB", "Q4_0", 40960, "medium", ["chat", "json-schema", "story", "translation", "uncensored"]),
      m("huihui-qwen3-8b-abliterated-v2", "Huihui-Qwen3-8B-abliterated-v2 (Uncensored Metal 4 Q4_0)", "alien-candle-http", "text-llm", "http://127.0.0.1:8081", "Huihui-Qwen3-8B-abliterated-v2", 0.6, 1024, true, "4.9 GB", "Q4_0", 40960, "large", ["chat", "json-schema", "story", "translation", "qc", "uncensored"]),
      m("huihui-qwen3-14b-abliterated-v2", "Huihui-Qwen3-14B-abliterated-v2 (Uncensored Metal 4 Q4_0)", "alien-candle-http", "text-llm", "http://127.0.0.1:8081", "huihui-ai/Huihui-Qwen3-14B-abliterated-v2", 0.55, 2048, false, "8.6 GB", "Q4_0", 40960, "large", ["chat", "json-schema", "story", "translation", "qc", "uncensored"]),
      m("dolphin3-llama3.1-8b", "Dolphin3.0-Llama3.1-8B (Uncensored · 2026-11)", "alien-candle-http", "text-llm", "http://127.0.0.1:8081", "dphn/Dolphin3.0-Llama3.1-8B", 0.65, 1024, false, "4.9 GB", "Q4_0", 131072, "large", ["chat", "json-schema", "story", "translation", "uncensored"]),
      m("deepseek-r1-distill-7b-abliterated", "DeepSeek-R1-Distill-Qwen-7B-abliterated (Uncensored Reasoning)", "alien-candle-http", "text-llm", "http://127.0.0.1:8081", "huihui-ai/DeepSeek-R1-Distill-Qwen-7B-abliterated", 0.5, 2048, false, "4.7 GB", "Q4_0", 32768, "large", ["chat", "json-schema", "story", "qc", "uncensored"]),
      m("huihui-qwen3.8-27b-abliterated", "Huihui-Qwen3.8-27B-abliterated (Uncensored 2026-08 · 48GB)", "byo-openai", "text-llm", "http://127.0.0.1:11434", "huihui-ai/Huihui-Qwen3.8-27B-abliterated", 0.6, 2048, false, "16 GB", "Q4_K_M", 32768, "frontier", ["chat", "json-schema", "story", "translation", "qc", "uncensored"]),
      m("huihui-qwen4-35b-a3b-abliterated", "Huihui-Qwen4-35B-A3B-abliterated (Latest 2026-12 MoE Flagship)", "byo-openai", "text-llm", "http://127.0.0.1:11434", "huihui-ai/Huihui-Qwen4-35B-A3B-abliterated", 0.6, 2048, false, "18 GB", "Q4_K_M", 262144, "frontier", ["chat", "json-schema", "story", "translation", "qc", "uncensored"]),
      m("fast-dllm-v2-7b", "Fast-dLLM-v2-7B (dllm-alien Native Metal Q4_0)", "dllm-alien-http", "infill-llm", "http://127.0.0.1:8082", "Fast-dLLM-v2-7B", 0.3, 512, true, "4.66 GB", "Q4_0", 16384, "large", ["infill", "chat", "story", "json-schema"]),
      m("flux-1-dev", "Flux.1-dev (BYO OpenAI-Compatible Image)", "byo-openai", "image-diffusion", "https://api.openai.com/v1", "black-forest-labs/FLUX.1-dev", 0.5, 0, false, "24 GB", "FP16", 0, "frontier", ["diffusion"]),
      m("qwen-image-layered", "Qwen-Image-Layered (Layer-Decomposed Art)", "byo-openai", "image-diffusion", "https://api.openai.com/v1", "Qwen/Qwen-Image-Layered", 0.45, 0, false, "12 GB", "BF16", 0, "large", ["diffusion", "3d"]),
      m("gemini-2.5-pro", "Gemini 2.5 Pro (Frontier Multimodal BYO)", "byo-openai", "text-llm", "https://generativelanguage.googleapis.com/v1beta/openai", "gemini-2.5-pro", 0.6, 4096, false, "Cloud", "API", 1048576, "frontier", ["chat", "json-schema", "story", "translation", "qc"]),
      m("claude-sonnet-4-5", "Claude Sonnet 4.5 (Frontier BYO)", "byo-openai", "text-llm", "https://api.anthropic.com/v1", "claude-sonnet-4-5", 0.6, 4096, false, "Cloud", "API", 200000, "frontier", ["chat", "json-schema", "story", "translation", "qc"]),
      m("gpt-4o", "GPT-4o (Frontier Multimodal BYO)", "byo-openai", "text-llm", "https://api.openai.com/v1", "gpt-4o", 0.6, 4096, false, "Cloud", "API", 128000, "frontier", ["chat", "json-schema", "story", "translation", "qc"])
    ],
    steps: {
      "1": {
        name: "World & Cast",
        enabled: true,
        modelId: "huihui-qwen3-8b-abliterated-v2",
        fallbackModelId: "fast-dllm-v2-7b",
        skillIds: ["comic-world-bible-architect", "originality-6gram-guard"],
        temperature: 0.65,
        maxTokens: 640,
        systemPrompt: "You are a comic IP bible architect. Reply concisely with JSON {setting, characters:[{name,role,primaryHex,secondaryHex,outfit,voiceAnchor,lore}]}.",
        defaultLocale: "vi-VN",
        defaultSecurityTier: "org_private",
        originality6GramGate: true
      },
      "2": {
        name: "Story Arc",
        enabled: true,
        modelId: "huihui-qwen3-8b-abliterated-v2",
        fallbackModelId: "fast-dllm-v2-7b",
        skillIds: ["three-act-tension-planner"],
        temperature: 0.75,
        maxTokens: 768,
        systemPrompt: "You are a comic story editor. Propose 3 crisp alternative story arc twists (Option A, B, C) with cliffhangers.",
        branchOptionCount: 3,
        defaultTensionCurve: [35, 52, 68, 84, 91, 97]
      },
      "3": {
        name: "Panel Script",
        enabled: true,
        modelId: "huihui-qwen3-8b-abliterated-v2",
        fallbackModelId: "fast-dllm-v2-7b",
        skillIds: ["cinematic-camera-director", "dllm-surgical-infill"],
        temperature: 0.35,
        maxTokens: 512,
        systemPrompt: "You are a comic script writer. Keep dialogue sharp, cinematic, and locked cleanly between adjacent panels.",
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
        skillIds: ["bob-alien-3d-blocking"],
        temperature: 0,
        maxTokens: 0,
        systemPrompt: "",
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
        skillIds: ["liteca-dit-art-director"],
        temperature: 0.5,
        maxTokens: 0,
        systemPrompt: "",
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
        skillIds: ["multilocale-comic-transcreator"],
        temperature: 0.35,
        maxTokens: 640,
        systemPrompt: "Translate comic dialogue lines accurately keeping character voice, concise punchy pacing, and SFX onomatopoeia.",
        targetLocales: ["vi-VN", "en-US", "ja-JP", "ko-KR"],
        defaultBubbleStyle: "ellipse",
        maxBubblesPerLocale: 12
      },
      "7": {
        name: "QC & Export",
        enabled: true,
        modelId: "aikit-world-si-wasm",
        fallbackModelId: "",
        skillIds: ["ooda-continuity-auditor"],
        temperature: 0,
        maxTokens: 0,
        systemPrompt: "",
        minOodaScoreBps: 8400,
        requireOwnerApproval: true,
        royaltySplitBps: [5000, 3000, 2000],
        defaultExportFormat: "webtoon_scroll",
        pngExportWidthPx: 1080
      }
    }
  };
}

export function normalizeAdminConfig(raw) {
  const def = createDefaultAdminConfig();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw httpError("Admin config body must be a JSON object", 400);
  }
  const clean = stripSecretsDeep(sanitizeObject(raw));
  const rawStack = clean.stack && typeof clean.stack === "object" ? clean.stack : {};
  const stack = {
    workerUrl: cleanUrl(rawStack.workerUrl, "stack.workerUrl", def.stack.workerUrl),
    candleServerUrl: cleanUrl(rawStack.candleServerUrl, "stack.candleServerUrl", def.stack.candleServerUrl),
    candleSdkUrl: cleanUrl(rawStack.candleSdkUrl, "stack.candleSdkUrl", def.stack.candleSdkUrl),
    candleWasmUrl: cleanUrl(rawStack.candleWasmUrl, "stack.candleWasmUrl", def.stack.candleWasmUrl),
    candleModelUrl: cleanUrl(rawStack.candleModelUrl, "stack.candleModelUrl", def.stack.candleModelUrl),
    dllmServerUrl: cleanUrl(rawStack.dllmServerUrl, "stack.dllmServerUrl", def.stack.dllmServerUrl),
    dllmStudioUrl: cleanUrl(rawStack.dllmStudioUrl, "stack.dllmStudioUrl", def.stack.dllmStudioUrl),
    dllmWasmUrl: cleanUrl(rawStack.dllmWasmUrl, "stack.dllmWasmUrl", def.stack.dllmWasmUrl),
    litecaStudioUrl: cleanUrl(rawStack.litecaStudioUrl, "stack.litecaStudioUrl", def.stack.litecaStudioUrl),
    litecaWasmUrl: cleanUrl(rawStack.litecaWasmUrl, "stack.litecaWasmUrl", def.stack.litecaWasmUrl),
    bobLiveUrl: cleanUrl(rawStack.bobLiveUrl, "stack.bobLiveUrl", def.stack.bobLiveUrl),
    bobBridgeUrl: cleanUrl(rawStack.bobBridgeUrl, "stack.bobBridgeUrl", def.stack.bobBridgeUrl),
    alienBrowserUrl: cleanUrl(rawStack.alienBrowserUrl, "stack.alienBrowserUrl", def.stack.alienBrowserUrl),
    diffusionServerUrl: cleanUrl(rawStack.diffusionServerUrl, "stack.diffusionServerUrl", def.stack.diffusionServerUrl),
    alienDllmSwarmUrl: cleanUrl(rawStack.alienDllmSwarmUrl, "stack.alienDllmSwarmUrl", def.stack.alienDllmSwarmUrl)
  };

  const rawEnh = clean.enhancer && typeof clean.enhancer === "object" && !Array.isArray(clean.enhancer) ? clean.enhancer : {};
  const enhancer = {
    backend: ALLOWED_ENHANCER_BACKENDS.has(rawEnh.backend) ? rawEnh.backend : def.enhancer.backend,
    denoiseStrength: clampNum(rawEnh.denoiseStrength, 0.05, 1, def.enhancer.denoiseStrength),
    controlnetDepthWeight: clampNum(rawEnh.controlnetDepthWeight, 0, 2, def.enhancer.controlnetDepthWeight),
    controlnetLineartWeight: clampNum(rawEnh.controlnetLineartWeight, 0, 2, def.enhancer.controlnetLineartWeight),
    ipAdapterFaceWeight: clampNum(rawEnh.ipAdapterFaceWeight, 0, 2, def.enhancer.ipAdapterFaceWeight),
    enableFaceDetailer: rawEnh.enableFaceDetailer !== undefined ? Boolean(rawEnh.enableFaceDetailer) : def.enhancer.enableFaceDetailer,
    enableLiblitecaCache: rawEnh.enableLiblitecaCache !== undefined ? Boolean(rawEnh.enableLiblitecaCache) : def.enhancer.enableLiblitecaCache,
    targetStyle: cleanStr(rawEnh.targetStyle, 64, def.enhancer.targetStyle) || def.enhancer.targetStyle,
    outputWidth: clampInt(rawEnh.outputWidth, 256, 2048, def.enhancer.outputWidth),
    outputHeight: clampInt(rawEnh.outputHeight, 256, 2048, def.enhancer.outputHeight)
  };

  const rawLoop = clean.loop && typeof clean.loop === "object" && !Array.isArray(clean.loop) ? clean.loop : {};
  const loop = {
    targetScoreBps: clampInt(rawLoop.targetScoreBps, 5000, 10000, def.loop.targetScoreBps),
    maxIterations: clampInt(rawLoop.maxIterations, 1, 100, def.loop.maxIterations),
    continuous: rawLoop.continuous !== undefined ? Boolean(rawLoop.continuous) : def.loop.continuous,
    intervalMs: clampInt(rawLoop.intervalMs, 250, 60000, def.loop.intervalMs),
    autoApplyLlm: rawLoop.autoApplyLlm !== undefined ? Boolean(rawLoop.autoApplyLlm) : def.loop.autoApplyLlm,
    autoRenderLiteCa: rawLoop.autoRenderLiteCa !== undefined ? Boolean(rawLoop.autoRenderLiteCa) : def.loop.autoRenderLiteCa,
    strictRatchet: rawLoop.strictRatchet !== undefined ? Boolean(rawLoop.strictRatchet) : def.loop.strictRatchet
  };

  let models = def.models;
  const rawVersion = clean.version !== undefined ? Number(clean.version) : 0;
  const isLegacyV5 = rawVersion < 6;
  const isLegacyV6 = rawVersion < 7;
  const isLegacyV1 = rawVersion < 2;
  const defModelById = new Map(def.models.map((entry) => [entry.id, entry]));
  if (isLegacyV5) {
    models = def.models.map((entry) => ({ ...entry, capabilities: [...entry.capabilities] }));
  } else if (Array.isArray(clean.models)) {
    if (clean.models.length > 32) throw httpError("models array exceeds maximum of 32 entries", 400);
    const seen = new Set();
    models = clean.models.map((item, idx) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw httpError(`models[${idx}] must be an object`, 400);
      }
      const id = cleanModelKey(item.id, `model-${idx + 1}`);
      if (seen.has(id)) throw httpError(`Duplicate model id: ${id}`, 400);
      seen.add(id);
      const baseModel = defModelById.get(id);
      const provider = ALLOWED_PROVIDERS.has(item.provider) ? item.provider : (baseModel?.provider || "byo-openai");
      const role = ALLOWED_ROLES.has(item.role) ? item.role : (baseModel?.role || "text-llm");
      const tier = ALLOWED_TIERS.has(item.tier) ? item.tier : (baseModel?.tier || "small");
      let modelId = cleanStr(item.modelId, 120, baseModel?.modelId || id);
      let label = cleanStr(item.label, 120, baseModel?.label || id);
      if (isLegacyV1 && id === "alien-candle-local-http" && (!modelId || modelId === "mini_llama_q8")) {
        modelId = baseModel.modelId;
        if (!label || /mini_llama_q8/i.test(label)) label = baseModel.label;
      }
      const rawCtx = Number(item.contextWindow);
      const contextWindow = Number.isFinite(rawCtx) && rawCtx > 0
        ? clampInt(rawCtx, 0, 2000000, 0)
        : (baseModel?.contextWindow ?? 0);
      const hasCaps = Array.isArray(item.capabilities) && item.capabilities.length > 0;
      const capabilities = hasCaps
        ? cleanSlugList(item.capabilities, 12, 32, [])
        : (baseModel ? [...baseModel.capabilities] : []);
      return {
        id,
        label,
        provider,
        role,
        endpoint: cleanUrl(item.endpoint, `models[${idx}].endpoint`, baseModel?.endpoint || ""),
        modelId,
        temperature: clampNum(item.temperature, 0, 2, baseModel?.temperature ?? 0.7),
        maxTokens: clampInt(item.maxTokens, 0, 8192, baseModel?.maxTokens ?? 256),
        enabled: item.enabled !== false,
        sizeLabel: cleanStr(item.sizeLabel, 32, "") || baseModel?.sizeLabel || "",
        quant: cleanStr(item.quant, 32, "") || baseModel?.quant || "",
        contextWindow,
        tier,
        capabilities
      };
    });
    if (isLegacyV6) {
      for (const bm of def.models) {
        if (models.length >= 32 || seen.has(bm.id)) continue;
        if (bm.provider === "alien-browser-session") {
          seen.add(bm.id);
          models.push({ ...bm, capabilities: [...bm.capabilities] });
        }
      }
    }
  }

  const rawHw = !isLegacyV5 && clean.hardwareProfile && typeof clean.hardwareProfile === "object" && !Array.isArray(clean.hardwareProfile)
    ? clean.hardwareProfile
    : {};
  const hardwareProfile = {
    chip: cleanStr(rawHw.chip, 64, DEFAULT_HARDWARE_PROFILE.chip) || DEFAULT_HARDWARE_PROFILE.chip,
    gpuCores: clampInt(rawHw.gpuCores, 1, 512, DEFAULT_HARDWARE_PROFILE.gpuCores),
    metalVersion: cleanStr(rawHw.metalVersion, 32, DEFAULT_HARDWARE_PROFILE.metalVersion) || DEFAULT_HARDWARE_PROFILE.metalVersion,
    ramGb: clampInt(rawHw.ramGb, 4, 2048, DEFAULT_HARDWARE_PROFILE.ramGb),
    recommendedTier: cleanStr(rawHw.recommendedTier, 32, DEFAULT_HARDWARE_PROFILE.recommendedTier) || DEFAULT_HARDWARE_PROFILE.recommendedTier,
    optimalLocalModel: cleanStr(rawHw.optimalLocalModel, 120, DEFAULT_HARDWARE_PROFILE.optimalLocalModel) || DEFAULT_HARDWARE_PROFILE.optimalLocalModel,
    optimalFastModel: cleanStr(rawHw.optimalFastModel, 120, DEFAULT_HARDWARE_PROFILE.optimalFastModel) || DEFAULT_HARDWARE_PROFILE.optimalFastModel,
    wasmMemoryCeilingNote: cleanStr(rawHw.wasmMemoryCeilingNote, 280, DEFAULT_HARDWARE_PROFILE.wasmMemoryCeilingNote) || DEFAULT_HARDWARE_PROFILE.wasmMemoryCeilingNote
  };

  const rawSteps = clean.steps && typeof clean.steps === "object" ? clean.steps : {};
  const steps = {};
  for (const k of ["1", "2", "3", "4", "5", "6", "7"]) {
    const base = def.steps[k];
    const src = rawSteps[k] && typeof rawSteps[k] === "object" ? rawSteps[k] : {};
    const rawModelId = cleanStr(src.modelId, 64, base.modelId);
    const merged = {
      ...base,
      name: cleanStr(src.name, 80, base.name),
      enabled: src.enabled !== undefined ? Boolean(src.enabled) : base.enabled,
      modelId: (isLegacyV5 && LEGACY_TEXT_MODEL_IDS.has(rawModelId)) ? "huihui-qwen3-8b-abliterated-v2" : rawModelId,
      fallbackModelId: cleanStr(src.fallbackModelId, 64, base.fallbackModelId),
      skillIds: cleanSlugList(src.skillIds, 8, 64, base.skillIds),
      temperature: clampNum(src.temperature, 0, 2, base.temperature),
      maxTokens: clampInt(src.maxTokens, 0, 8192, base.maxTokens),
      systemPrompt: cleanStr(src.systemPrompt, 1200, base.systemPrompt),
      browserSessionId: cleanStr(src.browserSessionId, 64, ""),
      contentTypeId: cleanSlug(src.contentTypeId || "", 64),
      channelId: cleanSlug(src.channelId || "", 64)
    };
    if (k === "1") {
      merged.defaultLocale = cleanStr(src.defaultLocale, 16, base.defaultLocale);
      merged.defaultSecurityTier = cleanStr(src.defaultSecurityTier, 32, base.defaultSecurityTier);
      merged.originality6GramGate = src.originality6GramGate !== undefined ? Boolean(src.originality6GramGate) : base.originality6GramGate;
    } else if (k === "2") {
      merged.branchOptionCount = clampInt(src.branchOptionCount, 1, 6, base.branchOptionCount);
      merged.defaultTensionCurve = Array.isArray(src.defaultTensionCurve)
        ? src.defaultTensionCurve.slice(0, 24).map((v) => clampInt(v, 0, 100, 50))
        : base.defaultTensionCurve;
    } else if (k === "3") {
      merged.defaultPanelCount = clampInt(src.defaultPanelCount, 1, 24, base.defaultPanelCount);
      merged.defaultLens = cleanStr(src.defaultLens, 24, base.defaultLens);
      merged.defaultExpression = cleanStr(src.defaultExpression, 32, base.defaultExpression);
      merged.infillMaxTokens = clampInt(src.infillMaxTokens, 8, 512, base.infillMaxTokens);
    } else if (k === "4") {
      merged.defaultLayoutMode = cleanStr(src.defaultLayoutMode, 24, base.defaultLayoutMode);
      merged.gutterPx = clampInt(src.gutterPx, 0, 64, base.gutterPx);
      merged.showSafeZones = src.showSafeZones !== undefined ? Boolean(src.showSafeZones) : base.showSafeZones;
      merged.defaultAspectRatio = cleanStr(src.defaultAspectRatio, 32, base.defaultAspectRatio);
      merged.bobExportSchema = cleanStr(src.bobExportSchema, 64, base.bobExportSchema);
    } else if (k === "5") {
      merged.defaultBackend = cleanStr(src.defaultBackend, 48, base.defaultBackend);
      merged.litecaScene = cleanStr(src.litecaScene, 32, base.litecaScene);
      merged.litecaMode = cleanStr(src.litecaMode, 32, base.litecaMode);
      merged.litecaAttn = cleanStr(src.litecaAttn, 16, base.litecaAttn);
      merged.litecaSteps = clampInt(src.litecaSteps, 1, 32, base.litecaSteps);
      merged.defaultBackdropStyle = cleanStr(src.defaultBackdropStyle, 48, base.defaultBackdropStyle);
      merged.defaultLut = cleanStr(src.defaultLut, 48, base.defaultLut);
      merged.promptPreset = cleanStr(src.promptPreset, 32, base.promptPreset);
      merged.uploadToR2Cas = src.uploadToR2Cas !== undefined ? Boolean(src.uploadToR2Cas) : base.uploadToR2Cas;
    } else if (k === "6") {
      merged.targetLocales = Array.isArray(src.targetLocales)
        ? src.targetLocales.slice(0, 8).map((l) => cleanStr(l, 16, "en-US")).filter(Boolean)
        : base.targetLocales;
      merged.defaultBubbleStyle = cleanStr(src.defaultBubbleStyle, 24, base.defaultBubbleStyle);
      merged.maxBubblesPerLocale = clampInt(src.maxBubblesPerLocale, 1, 24, base.maxBubblesPerLocale);
    } else if (k === "7") {
      merged.minOodaScoreBps = clampInt(src.minOodaScoreBps, 5000, 10000, base.minOodaScoreBps);
      merged.requireOwnerApproval = src.requireOwnerApproval !== undefined ? Boolean(src.requireOwnerApproval) : base.requireOwnerApproval;
      merged.royaltySplitBps = Array.isArray(src.royaltySplitBps) && src.royaltySplitBps.length === 3
        ? src.royaltySplitBps.map((v) => clampInt(v, 0, 10000, 0))
        : base.royaltySplitBps;
      merged.defaultExportFormat = cleanStr(src.defaultExportFormat, 48, base.defaultExportFormat);
      merged.pngExportWidthPx = clampInt(src.pngExportWidthPx, 360, 2160, base.pngExportWidthPx);
    }
    steps[k] = merged;
  }

  return {
    version: 7,
    updatedAt: new Date().toISOString(),
    hardwareProfile,
    uncensoredPolicy: { ...DEFAULT_UNCENSORED_POLICY },
    stack,
    enhancer,
    loop,
    models,
    steps
  };
}

export async function getAdminConfig(r2Bucket) {
  const item = r2Bucket ? await r2Bucket.get(ADMIN_CONFIG_KEY) : null;
  if (!item) {
    return { source: "defaults", key: ADMIN_CONFIG_KEY, config: createDefaultAdminConfig() };
  }
  try {
    const parsed = JSON.parse(await item.text());
    return { source: "r2", key: ADMIN_CONFIG_KEY, config: normalizeAdminConfig(parsed) };
  } catch {
    return { source: "defaults_recovered", key: ADMIN_CONFIG_KEY, config: createDefaultAdminConfig() };
  }
}

export async function putAdminConfig(r2Bucket, body) {
  const config = normalizeAdminConfig(body);
  if (r2Bucket) {
    await r2Bucket.put(ADMIN_CONFIG_KEY, JSON.stringify(config, null, 2), {
      httpMetadata: { contentType: "application/json; charset=utf-8" }
    });
  }
  return { source: r2Bucket ? "r2" : "memory", key: ADMIN_CONFIG_KEY, config };
}

export async function resetAdminConfig(r2Bucket) {
  const config = createDefaultAdminConfig();
  if (r2Bucket) {
    await r2Bucket.put(ADMIN_CONFIG_KEY, JSON.stringify(config, null, 2), {
      httpMetadata: { contentType: "application/json; charset=utf-8" }
    });
  }
  return { source: "reset", key: ADMIN_CONFIG_KEY, config };
}
