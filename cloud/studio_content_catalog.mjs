/**
 * Cloudflare R2-backed Content Types, Provider Types & Publishing Channels Catalog.
 * Stored at `studio/content-catalog.json`. Zero raw cookies/tokens/API keys allowed.
 */

import { httpError, sanitizeObject, stripBidiAndControls } from "./studio_validators.mjs";

const CONTENT_CATALOG_KEY = "studio/content-catalog.json";
/** wired: Studio can call it. experimental: runs, but not for real output. not-wired: listed for planning only. */
const PROVIDER_STAGES = new Set(["wired", "experimental", "not-wired"]);
const SECRET_KEYS = new Set([
  "apikey", "api_key", "byokey", "byo_key", "secret", "token", "password",
  "authorization", "cookie", "cookies", "cookieheader", "storagestate", "sessiontoken"
]);

function cleanStr(raw, maxLen, fallback = "") {
  if (raw === undefined || raw === null) return fallback;
  return stripBidiAndControls(String(raw)).trim().slice(0, maxLen);
}

function cleanSlug(raw, fallback = "") {
  const s = cleanStr(raw, 64, fallback).toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return s || fallback;
}

function cleanSlugList(raw, maxItems = 12, fallback = []) {
  if (!Array.isArray(raw)) return [...fallback];
  const seen = new Set();
  const out = [];
  for (const x of raw) {
    const slug = cleanSlug(x, "");
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
    if (out.length >= maxItems) break;
  }
  return out;
}

function cleanStrList(raw, maxItems = 12, maxLen = 64, fallback = []) {
  if (!Array.isArray(raw)) return [...fallback];
  const out = [];
  for (const x of raw) {
    const s = cleanStr(x, maxLen, "");
    if (!s) continue;
    out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

function cleanSafeUrl(raw, fallback = "") {
  const s = cleanStr(raw, 512, fallback);
  if (!s) return "";
  if (s.startsWith("./") || s.startsWith("/")) return s.includes("..") ? "" : s;
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    if (u.username || u.password) return "";
    return s.replace(/\/+$/, "");
  } catch {
    return "";
  }
}

function clampInt(raw, min, max, fallback) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function stripCatalogSecretsDeep(value) {
  if (Array.isArray(value)) return value.map(stripCatalogSecretsDeep);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SECRET_KEYS.has(k.toLowerCase())) continue;
    out[k] = stripCatalogSecretsDeep(v);
  }
  return out;
}

export function createDefaultContentCatalog() {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    contentTypes: [
      {
        id: "comic-webtoon",
        label: "Comic / Webtoon Episode",
        description: "7-step 4-layer story episode with 3D blocking, DiT enhancement, multi-locale bubbles, .CBZ/.PDF & 9:16 WebM.",
        aspectRatios: ["9:16", "3:2", "16:9"],
        defaultAspectRatio: "9:16",
        mediaType: "multi-panel-comic",
        structureFields: ["bible", "arc", "panels", "layers", "bubbles", "sfx", "scorecard"],
        defaultProviderType: "alien-candle-http",
        defaultChannels: ["webtoon-portal", "youtube-shorts"],
        exportFormats: ["cbz", "pdf", "webtoon_html", "webm"],
        enabled: true
      },
      {
        id: "x-tech-news-card",
        label: "X Tech News Brief & Brand Card",
        description: "Modeled on @imrsinghh AI release posts: crisp headline hook, bulleted highlights, benchmark callouts, minimalist 3:2 brand card graphic, and self-reply source link.",
        aspectRatios: ["3:2", "16:9"],
        defaultAspectRatio: "3:2",
        mediaType: "single-image-post",
        structureFields: ["headline", "bullets", "benchmarks", "brandCardTitle", "brandCardBgHex", "brandCardAccentHex", "sourceUrl", "selfReplyText"],
        defaultProviderType: "alien-browser-session",
        defaultChannels: ["x-twitter", "linkedin-feed", "telegram-newsletter"],
        exportFormats: ["png", "aml", "markdown", "json"],
        sampleReferenceUrl: "https://x.com/imrsinghh/status/2137611997781041569",
        enabled: true
      },
      {
        id: "social-carousel-infographic",
        label: "Multi-Slide Infographic Carousel",
        description: "4 to 8 high-contrast educational or product-launch slides optimized for Instagram, Threads, and LinkedIn swipes.",
        aspectRatios: ["4:5", "1:1"],
        defaultAspectRatio: "4:5",
        mediaType: "carousel-slides",
        structureFields: ["coverHook", "slides", "ctaSlide", "paletteHex"],
        defaultProviderType: "alien-candle-http",
        defaultChannels: ["threads-ig", "linkedin-feed"],
        exportFormats: ["png_zip", "pdf", "json"],
        enabled: true
      },
      {
        id: "short-motion-reel",
        label: "9:16 Short Motion Reel / Teaser",
        description: "Vertical 9:16 animated teaser with Ken Burns keyframes, synthesized SFX, burned-in .SRT captions, and .WEBM video.",
        aspectRatios: ["9:16"],
        defaultAspectRatio: "9:16",
        mediaType: "vertical-video",
        structureFields: ["hook3s", "scenes", "voiceover", "srtCaptions", "sfxCues"],
        defaultProviderType: "liteca-alien-wasm",
        defaultChannels: ["youtube-shorts", "x-twitter"],
        exportFormats: ["webm", "srt", "otio_json"],
        enabled: true
      },
      {
        id: "deep-dive-thread",
        label: "Long-Form Tech Thread / Newsletter",
        description: "Structured multi-post technical breakdown with benchmark comparisons, diagrams, and verified citations.",
        aspectRatios: ["16:9", "3:2"],
        defaultAspectRatio: "16:9",
        mediaType: "text-thread",
        structureFields: ["leadTweet", "threadItems", "citations", "takeaway"],
        defaultProviderType: "alien-candle-http",
        defaultChannels: ["x-twitter", "linkedin-feed", "telegram-newsletter"],
        exportFormats: ["markdown", "html", "json"],
        enabled: true
      },
      {
        id: "cinetic-motion-film",
        label: "Cinetic Motion Film (MP4)",
        description: "12 to 40 second kinetic-type launch film or explainer. The macOS desktop app renders the storyboard to a silent H.264 MP4 with an engine written in Alien.",
        aspectRatios: ["9:16", "16:9", "1:1"],
        defaultAspectRatio: "9:16",
        mediaType: "motion-film",
        structureFields: ["idea", "lines", "shots", "brandMark"],
        defaultProviderType: "alien-candle-http",
        defaultChannels: ["youtube-shorts", "x-twitter", "linkedin-feed"],
        exportFormats: ["mp4", "json"],
        enabled: true
      }
    ],
    providerTypes: [
      {
        id: "alien-candle-http",
        label: "alien-candle Native Metal 4 LLM (:8081)",
        category: "text-llm",
        authMode: "local-loopback",
        endpoint: "http://127.0.0.1:8081",
        supportsStreaming: true,
        supportsVision: false,
        uncensoredReady: true,
        description: "Runs latest uncensored Qwen3-8B-abliterated-v2 Q4_0 locally on Apple Silicon Metal 4.",
        stage: "wired"
      },
      {
        id: "dllm-alien-http",
        label: "dllm-alien Native Metal Block-Diffusion (:8082)",
        category: "infill-llm",
        authMode: "local-loopback",
        endpoint: "http://127.0.0.1:8082",
        supportsStreaming: false,
        supportsVision: false,
        uncensoredReady: false,
        description: "Fast-dLLM-v2-7B surgical prefix/suffix infill on Apple M5 Pro. Text only: block diffusion over tokens, it cannot draw pictures.",
        stage: "wired"
      },
      {
        id: "alien-browser-session",
        label: "AlienBrowser Chrome Session (:8422)",
        category: "subscription-web",
        authMode: "chrome-session-1p-jar",
        endpoint: "http://127.0.0.1:8422",
        supportsStreaming: false,
        supportsVision: true,
        uncensoredReady: false,
        description: "Uses Pure-Alien AlienBrowser 1P CookieJar with sanctioned local Chrome-imported sessions for ChatGPT, Claude, Gemini, Midjourney, or X.",
        stage: "wired"
      },
      {
        id: "byo-openai",
        label: "BYO OpenAI-Compatible API",
        category: "cloud-api",
        authMode: "browser-local-key",
        endpoint: "https://api.openai.com/v1",
        supportsStreaming: true,
        supportsVision: true,
        uncensoredReady: false,
        description: "Bring-your-own API endpoint with keys stored strictly in browser localStorage.",
        stage: "wired"
      },
      {
        id: "liteca-alien-wasm",
        label: "LiteCa-DiT (experimental demo)",
        category: "image-diffusion",
        authMode: "local-wasm",
        endpoint: "./runtimes/liteca/liteca-alien.wasm",
        supportsStreaming: false,
        supportsVision: false,
        uncensoredReady: true,
        description: "Pure-Alien DiT/MMDiT WASM demo. The denoiser runs on synthetic weights and does not read prompts, so it cannot draw a described scene yet.",
        stage: "experimental"
      },
      {
        id: "flux-klein-local",
        label: "FLUX.2 klein 4B on this Mac (mflux)",
        category: "image-diffusion",
        authMode: "local-cli",
        endpoint: "",
        supportsStreaming: false,
        supportsVision: true,
        uncensoredReady: false,
        description: "Free local picture engine with reference images, run from the mflux command line on Apple Silicon. No HTTP endpoint, so Studio cannot start it yet.",
        stage: "not-wired"
      },
      {
        id: "gemini-image",
        label: "Google Gemini Image (own key)",
        category: "image-diffusion",
        authMode: "user-api-key",
        endpoint: "https://generativelanguage.googleapis.com",
        supportsStreaming: false,
        supportsVision: true,
        uncensoredReady: false,
        description: "Paid per picture with your own Google key. Studio does not call it yet; draw outside and import the file.",
        stage: "not-wired"
      },
      {
        id: "openai-image",
        label: "OpenAI GPT Image (own key)",
        category: "image-diffusion",
        authMode: "user-api-key",
        endpoint: "https://api.openai.com/v1",
        supportsStreaming: false,
        supportsVision: true,
        uncensoredReady: false,
        description: "Paid per picture with your own OpenAI key. Studio does not call it yet; draw outside and import the file.",
        stage: "not-wired"
      },
      {
        id: "bob-alien-live",
        label: "bob-alien 3D B-Rep & Camera Blocking (:8421)",
        category: "3d-blocking",
        authMode: "local-loopback",
        endpoint: "http://127.0.0.1:8421",
        supportsStreaming: false,
        supportsVision: false,
        uncensoredReady: true,
        description: "Headless 3D PNG + SVG lineart multi-pass bridge and WebGL2 showcase.",
        stage: "wired"
      },
      {
        id: "aikit-world-si-wasm",
        label: "aikit-world-si Pure-Alien WASM & Leaf Ops",
        category: "qc-kernel",
        authMode: "local-wasm",
        endpoint: "./aikit-world-si.wasm",
        supportsStreaming: false,
        supportsVision: false,
        uncensoredReady: true,
        description: "Zero-import AlienDB LWW, OODA QC scorecard, PDF/PNG/WAV/ZIP/3D leaf ops.",
        stage: "wired"
      }
    ],
    channels: [
      {
        id: "x-twitter",
        label: "X (Twitter)",
        handle: "@yourhandle",
        platform: "x",
        aspectRatio: "3:2",
        maxChars: 280,
        supportsSelfReplyLink: true,
        contentTypeIds: ["x-tech-news-card", "deep-dive-thread", "short-motion-reel", "cinetic-motion-film"],
        providerType: "alien-browser-session",
        defaultServicePreset: "x-twitter-web",
        browserSessionId: "",
        publishMode: "draft-or-session",
        endpointUrl: "https://x.com",
        enabled: true
      },
      {
        id: "webtoon-portal",
        label: "Webtoon / Comic Portal",
        handle: "aikit-comics",
        platform: "webtoon",
        aspectRatio: "9:16",
        maxChars: 2000,
        supportsSelfReplyLink: false,
        contentTypeIds: ["comic-webtoon"],
        providerType: "aikit-world-si-wasm",
        defaultServicePreset: "",
        browserSessionId: "",
        publishMode: "r2-release",
        endpointUrl: "",
        enabled: true
      },
      {
        id: "youtube-shorts",
        label: "YouTube Shorts / TikTok / Reels",
        handle: "@aikitshorts",
        platform: "short-video",
        aspectRatio: "9:16",
        maxChars: 150,
        supportsSelfReplyLink: false,
        contentTypeIds: ["short-motion-reel", "comic-webtoon", "cinetic-motion-film"],
        providerType: "liteca-alien-wasm",
        defaultServicePreset: "",
        browserSessionId: "",
        publishMode: "export-webm",
        endpointUrl: "",
        enabled: true
      },
      {
        id: "linkedin-feed",
        label: "LinkedIn Tech Feed",
        handle: "company/aikit",
        platform: "linkedin",
        aspectRatio: "3:2",
        maxChars: 3000,
        supportsSelfReplyLink: true,
        contentTypeIds: ["x-tech-news-card", "social-carousel-infographic", "deep-dive-thread", "cinetic-motion-film"],
        providerType: "alien-browser-session",
        defaultServicePreset: "custom-web",
        browserSessionId: "",
        publishMode: "draft-or-session",
        endpointUrl: "https://www.linkedin.com",
        enabled: true
      },
      {
        id: "threads-ig",
        label: "Threads / Instagram",
        handle: "@aikitstudio",
        platform: "instagram",
        aspectRatio: "4:5",
        maxChars: 2200,
        supportsSelfReplyLink: true,
        contentTypeIds: ["social-carousel-infographic", "x-tech-news-card"],
        providerType: "alien-browser-session",
        defaultServicePreset: "custom-web",
        browserSessionId: "",
        publishMode: "draft-or-session",
        endpointUrl: "https://www.threads.net",
        enabled: true
      },
      {
        id: "telegram-newsletter",
        label: "Telegram / Substack / Blog",
        handle: "@aikitnews",
        platform: "newsletter",
        aspectRatio: "16:9",
        maxChars: 4096,
        supportsSelfReplyLink: false,
        contentTypeIds: ["x-tech-news-card", "deep-dive-thread"],
        providerType: "byo-openai",
        defaultServicePreset: "",
        browserSessionId: "",
        publishMode: "markdown-export",
        endpointUrl: "",
        enabled: true
      }
    ]
  };
}

export function normalizeContentCatalog(raw) {
  const def = createDefaultContentCatalog();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw httpError("Content catalog body must be a JSON object", 400);
  }
  const clean = stripCatalogSecretsDeep(sanitizeObject(raw));

  const normContentTypes = (list) => {
    if (!Array.isArray(list) || list.length === 0) return def.contentTypes;
    if (list.length > 32) throw httpError("contentTypes exceeds maximum of 32 entries", 400);
    const seen = new Set();
    return list.map((item, idx) => {
      if (!item || typeof item !== "object") throw httpError(`contentTypes[${idx}] must be an object`, 400);
      const id = cleanSlug(item.id, `content-${idx + 1}`);
      if (seen.has(id)) throw httpError(`Duplicate contentType id: ${id}`, 400);
      seen.add(id);
      return {
        id,
        label: cleanStr(item.label, 80, id),
        description: cleanStr(item.description, 400, ""),
        aspectRatios: cleanStrList(item.aspectRatios, 6, 16, ["3:2"]),
        defaultAspectRatio: cleanStr(item.defaultAspectRatio, 16, "3:2"),
        mediaType: cleanSlug(item.mediaType, "single-image-post"),
        structureFields: cleanStrList(item.structureFields, 16, 40, []),
        defaultProviderType: cleanSlug(item.defaultProviderType, "alien-candle-http"),
        defaultChannels: cleanSlugList(item.defaultChannels, 12, []),
        exportFormats: cleanSlugList(item.exportFormats, 8, ["json"]),
        sampleReferenceUrl: cleanSafeUrl(item.sampleReferenceUrl, ""),
        enabled: item.enabled !== false
      };
    });
  };

  const defaultStage = new Map(def.providerTypes.map((p) => [p.id, p.stage]));
  const normProviderTypes = (list) => {
    if (!Array.isArray(list) || list.length === 0) list = def.providerTypes;
    if (list.length > 24) throw httpError("providerTypes exceeds maximum of 24 entries", 400);
    const seen = new Set();
    return list.map((item, idx) => {
      if (!item || typeof item !== "object") throw httpError(`providerTypes[${idx}] must be an object`, 400);
      const id = cleanSlug(item.id, `provider-${idx + 1}`);
      if (seen.has(id)) throw httpError(`Duplicate providerType id: ${id}`, 400);
      seen.add(id);
      return {
        id,
        label: cleanStr(item.label, 80, id),
        category: cleanSlug(item.category, "text-llm"),
        authMode: cleanSlug(item.authMode, "local-loopback"),
        endpoint: cleanSafeUrl(item.endpoint, ""),
        supportsStreaming: Boolean(item.supportsStreaming),
        supportsVision: Boolean(item.supportsVision),
        uncensoredReady: Boolean(item.uncensoredReady),
        description: cleanStr(item.description, 320, ""),
        stage: PROVIDER_STAGES.has(item.stage) ? item.stage : (defaultStage.get(id) || "wired")
      };
    });
  };

  const normChannels = (list) => {
    if (!Array.isArray(list) || list.length === 0) return def.channels;
    if (list.length > 32) throw httpError("channels exceeds maximum of 32 entries", 400);
    const seen = new Set();
    return list.map((item, idx) => {
      if (!item || typeof item !== "object") throw httpError(`channels[${idx}] must be an object`, 400);
      const id = cleanSlug(item.id, `channel-${idx + 1}`);
      if (seen.has(id)) throw httpError(`Duplicate channel id: ${id}`, 400);
      seen.add(id);
      return {
        id,
        label: cleanStr(item.label, 80, id),
        handle: cleanStr(item.handle, 64, ""),
        platform: cleanSlug(item.platform, "custom"),
        aspectRatio: cleanStr(item.aspectRatio, 16, "3:2"),
        maxChars: clampInt(item.maxChars, 1, 100000, 280),
        supportsSelfReplyLink: Boolean(item.supportsSelfReplyLink),
        contentTypeIds: cleanSlugList(item.contentTypeIds, 16, []),
        providerType: cleanSlug(item.providerType, "alien-browser-session"),
        defaultServicePreset: cleanSlug(item.defaultServicePreset, ""),
        browserSessionId: cleanStr(item.browserSessionId, 64, ""),
        publishMode: cleanSlug(item.publishMode, "draft-or-session"),
        endpointUrl: cleanSafeUrl(item.endpointUrl, ""),
        enabled: item.enabled !== false
      };
    });
  };

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    contentTypes: normContentTypes(clean.contentTypes),
    providerTypes: normProviderTypes(clean.providerTypes),
    channels: normChannels(clean.channels)
  };
}

export async function getContentCatalog(r2Bucket) {
  const item = r2Bucket ? await r2Bucket.get(CONTENT_CATALOG_KEY) : null;
  if (!item) return { source: "defaults", key: CONTENT_CATALOG_KEY, catalog: createDefaultContentCatalog() };
  try {
    const parsed = JSON.parse(await item.text());
    return { source: "r2", key: CONTENT_CATALOG_KEY, catalog: normalizeContentCatalog(parsed) };
  } catch {
    return { source: "defaults_recovered", key: CONTENT_CATALOG_KEY, catalog: createDefaultContentCatalog() };
  }
}

export async function putContentCatalog(r2Bucket, body) {
  const catalog = normalizeContentCatalog(body);
  if (r2Bucket) {
    await r2Bucket.put(CONTENT_CATALOG_KEY, JSON.stringify(catalog, null, 2), {
      httpMetadata: { contentType: "application/json; charset=utf-8" }
    });
  }
  return { source: r2Bucket ? "r2" : "memory", key: CONTENT_CATALOG_KEY, catalog };
}

export async function resetContentCatalog(r2Bucket) {
  const catalog = createDefaultContentCatalog();
  if (r2Bucket) {
    await r2Bucket.put(CONTENT_CATALOG_KEY, JSON.stringify(catalog, null, 2), {
      httpMetadata: { contentType: "application/json; charset=utf-8" }
    });
  }
  return { source: "reset", key: CONTENT_CATALOG_KEY, catalog };
}
