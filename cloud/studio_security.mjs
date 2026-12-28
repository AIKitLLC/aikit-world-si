/**
 * Security primitives for Comic Studio & MCP 2026-07-28:
 * XSS escaping, arbitrarily zero-padded XML/CSS entity decoding, SVG XSS firewall,
 * traversal guards, prototype-pollution stripping, secret redaction, and safe dot-path projection.
 */

export const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);
export const REDACTED_KEYS = new Set([
  "password", "secret", "token", "apikey", "api_key", "authorization",
  "privatekey", "private_key", "cookie", "set-cookie", "setcookie"
]);

export const MAX_JSON_DEPTH = 32;
export const MAX_JSON_BODY_BYTES = 5 * 1024 * 1024;
export const BIDI_AND_CTRL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200e-\u200f\u2028-\u2029\u202a-\u202e\u2066-\u2069]/g;
export const BIDI_TEST_RE = /[\u0000-\u001f\u007f\u200e-\u200f\u2028-\u2029\u202a-\u202e\u2066-\u2069]/;
const TE = new TextEncoder();

export function stripBidiAndControls(raw) {
  return String(raw ?? "").replace(BIDI_AND_CTRL_RE, "");
}

export function httpError(message, status = 400, code = undefined) {
  const err = new Error(message);
  err.status = status;
  if (code !== undefined) err.code = code;
  return err;
}

export function escapeXml(raw) {
  return stripBidiAndControls(raw)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function escapeMarkdownText(raw) {
  return stripBidiAndControls(raw)
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/(javascript|vbscript|data\s*:\s*text\/html)\s*:/gi, "[blocked-scheme]:");
}

export function slugifyId(raw, fallback = "comic") {
  const s = String(raw ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return s || fallback;
}

export function safeHex(raw, fallback = "#0f766e") {
  return /^#[0-9a-fA-F]{6}$/.test(String(raw ?? "")) ? String(raw) : fallback;
}

export function assertSafeHex(raw, fieldName = "color") {
  const s = String(raw ?? "");
  if (!/^#[0-9a-fA-F]{6}$/.test(s)) {
    throw httpError(`Invalid ${fieldName}: expected #RRGGBB hex color, got '${s.slice(0, 32)}'`, 400);
  }
  return s.toLowerCase();
}

export function hasTraversalSequence(raw) {
  const s = String(raw ?? "");
  if (s.includes("\0") || s.includes("\\")) return true;
  if (/(?:^|[/?#])\.{2}(?:[/?#]|$)/.test(s) || s.includes("..")) return true;
  if (/%2e|%2f|%5c|%00/i.test(s)) return true;
  return false;
}

export function assertSafeId(raw, fieldName = "id", { allowEmpty = false } = {}) {
  if (raw === undefined || raw === null || raw === "") {
    if (allowEmpty) return "";
    throw httpError(`Missing required ${fieldName}`, 400);
  }
  if (typeof raw !== "string") throw httpError(`Invalid ${fieldName}: expected string`, 400);
  if (raw.length > 96) throw httpError(`Invalid ${fieldName}: exceeds 96 characters`, 400);
  if (hasTraversalSequence(raw) || raw.includes("/") || BIDI_TEST_RE.test(raw)) {
    throw httpError(`Invalid ${fieldName}: illegal path or control character`, 400);
  }
  try {
    const decoded = decodeURIComponent(raw);
    if (hasTraversalSequence(decoded) || decoded.includes("/") || BIDI_TEST_RE.test(decoded)) {
      throw httpError(`Invalid ${fieldName}: encoded path traversal rejected`, 400);
    }
  } catch (err) {
    if (err?.status === 400) throw err;
    throw httpError(`Invalid ${fieldName}: malformed percent encoding`, 400);
  }
  const slug = slugifyId(raw, "");
  if (!slug) throw httpError(`Invalid ${fieldName}: must contain alphanumeric characters`, 400);
  return slug;
}

export function assertSafeSubId(raw, fieldName = "subId") {
  if (typeof raw !== "string" || !raw.trim()) throw httpError(`Missing required ${fieldName}`, 400);
  if (raw.length > 64) throw httpError(`Invalid ${fieldName}: exceeds 64 characters`, 400);
  if (hasTraversalSequence(raw) || raw.includes("/") || BIDI_TEST_RE.test(raw)) {
    throw httpError(`Invalid ${fieldName}: illegal path or control character`, 400);
  }
  if (!/^[A-Za-z0-9._-]+$/.test(raw)) {
    throw httpError(`Invalid ${fieldName}: only alphanumeric, '.', '_', '-' allowed`, 400);
  }
  return raw;
}

export function assertSafeR2ObjectKey(rawKey) {
  if (typeof rawKey !== "string" || !rawKey) throw httpError("Missing R2 object key", 400);
  if (rawKey.length > 256 || rawKey.startsWith("/") || rawKey.includes("//")) {
    throw httpError("Invalid R2 object key", 400);
  }
  if (hasTraversalSequence(rawKey) || BIDI_TEST_RE.test(rawKey)) {
    throw httpError("Invalid R2 object key: path traversal rejected", 400);
  }
  if (!/^(aliendb|cas)\/[A-Za-z0-9._\-/]+$/.test(rawKey)) {
    throw httpError("Invalid R2 object key: must live under aliendb/ or cas/ prefix", 400);
  }
  return rawKey;
}

const ID_FIELD_KEYS = new Set(["episodeId", "seriesSlug", "series", "episode", "characterId", "bubbleId", "optionId", "releaseId", "r2Key"]);

export function sanitizeObject(value, depth = 0, parentKey = "") {
  if (depth > MAX_JSON_DEPTH) throw httpError(`JSON nesting depth exceeds maximum (${MAX_JSON_DEPTH})`, 400);
  if (value === null || value === undefined) return value;
  const t = typeof value;
  if (t === "string") return ID_FIELD_KEYS.has(parentKey) ? value : stripBidiAndControls(value);
  if (t === "boolean") return value;
  if (t === "number") return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) return value.map((item) => sanitizeObject(item, depth + 1, parentKey));
  if (t === "object") {
    const out = {};
    for (const key of Object.keys(value)) {
      if (DANGEROUS_KEYS.has(key)) continue;
      out[key] = sanitizeObject(value[key], depth + 1, key);
    }
    return out;
  }
  return undefined;
}

export function assertJsonNestingDepth(text, maxDepth = MAX_JSON_DEPTH) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === 92) {
        escaped = true;
      } else if (ch === 34) {
        inString = false;
      }
      continue;
    }
    if (ch === 34) {
      inString = true;
    } else if (ch === 123 || ch === 91) {
      depth++;
      if (depth > maxDepth) throw httpError(`JSON nesting depth exceeds maximum (${maxDepth})`, 400);
    } else if (ch === 125 || ch === 93) {
      if (depth > 0) depth--;
    }
  }
}

export function safeJsonParse(text, maxBytes = MAX_JSON_BODY_BYTES) {
  if (typeof text !== "string" || text.trim().length === 0) {
    throw httpError("Request body cannot be empty JSON", 400);
  }
  if (text.length > maxBytes || (text.length * 3 > maxBytes && TE.encode(text).byteLength > maxBytes)) {
    throw httpError(`Payload exceeds ${maxBytes} byte limit`, 413);
  }
  assertJsonNestingDepth(text, MAX_JSON_DEPTH);
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw httpError("Malformed JSON request body", 400);
  }
  return sanitizeObject(parsed, 0);
}

export function isSafeAssetUrl(rawUrl) {
  const s = String(rawUrl ?? "").trim();
  if (!s) return true;
  if (s.length > 2048 || /[\u0000-\u001f\u007f\s]/.test(s)) return false;
  if (/^\/v1\/studio\/assets\/[0-9a-f]{64}$/i.test(s)) return true;
  if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(s)) return true;
  if (/^https:\/\/[A-Za-z0-9.-]+(?::\d+)?\/[^\s"'<>\\]*$/i.test(s)) {
    try {
      const u = new URL(s);
      return u.protocol === "https:" && !u.username && !u.password && !hasTraversalSequence(u.pathname);
    } catch {
      return false;
    }
  }
  return false;
}

export function assertSafeAssetUrl(rawUrl, fieldName = "assetUrl") {
  if (rawUrl === undefined || rawUrl === null || rawUrl === "") return "";
  if (typeof rawUrl !== "string" || !isSafeAssetUrl(rawUrl)) {
    throw httpError(
      `Invalid ${fieldName}: only /v1/studio/assets/<sha256>, data:image/(png|jpeg|webp);base64,..., or credential-free https:// URLs are allowed`,
      400
    );
  }
  return rawUrl.trim();
}

function safeCodePoint(cp) {
  if (!Number.isInteger(cp) || cp <= 0 || cp > 0x10ffff) return "";
  if (cp >= 0xd800 && cp <= 0xdfff) return "";
  return String.fromCodePoint(cp);
}

export function decodeXmlAndCssEscapes(raw, maxPasses = 4) {
  const NAMED = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&", colon: ":", tab: "\t", newline: "\n", nbsp: " " };
  let cur = String(raw ?? "");
  for (let pass = 0; pass < maxPasses; pass++) {
    const next = cur
      .replace(/&#[xX]0*([0-9a-fA-F]{1,8});?/g, (_, h) => safeCodePoint(parseInt(h, 16)))
      .replace(/&#0*([0-9]{1,10});?/g, (_, d) => safeCodePoint(parseInt(d, 10)))
      .replace(/\\0*([0-9a-fA-F]{1,6})[\t\n\f\r ]?/g, (_, h) => safeCodePoint(parseInt(h, 16)))
      .replace(/&([a-zA-Z]+);/g, (m, name) => NAMED[name.toLowerCase()] ?? m);
    if (next === cur) break;
    cur = next;
  }
  return cur;
}

export function hasActiveSvgXss(svgText) {
  const decoded = decodeXmlAndCssEscapes(svgText, 4);
  const collapsed = decoded.replace(/[\u0000-\u0020]+/g, "");
  return (
    /<\s*(?:script|foreignObject|iframe|object|embed|link|meta|style)\b/i.test(decoded) ||
    /<\s*(?:animate|set|animateTransform|animateMotion)\b[^>]*\b(?:xlink:)?(?:href|attributeName)\b/i.test(decoded) ||
    /\bon[a-z]+\s*=/i.test(decoded) ||
    /@import\b|expression\s*\(/i.test(decoded) ||
    /url\s*\(\s*["']?\s*(?!#)/i.test(decoded) ||
    /(?:javascript|vbscript):/i.test(collapsed) ||
    /data:(?:text\/html|image\/svg\+xml)/i.test(collapsed) ||
    /(?:xlink:)?href\s*=\s*(?:["']?\s*)(?:https?:|\/\/|data:|javascript:|vbscript:)/i.test(decoded) ||
    /(?:xlink:)?href\s*=\s*["']?(?:https?:|\/\/|data:|javascript:|vbscript:)/i.test(collapsed)
  );
}

export function verifyAssetMagicBytes(bytes, mime) {
  if (!(bytes instanceof Uint8Array)) throw httpError("Invalid asset byte buffer", 400);
  const b = bytes;
  if (mime === "image/png") {
    const ok = b.byteLength >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a;
    if (!ok) throw httpError("MIME spoof rejected: payload bytes do not match image/png signature", 415);
    return;
  }
  if (mime === "image/jpeg") {
    if (!(b.byteLength >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)) {
      throw httpError("MIME spoof rejected: payload bytes do not match image/jpeg signature", 415);
    }
    return;
  }
  if (mime === "image/webp") {
    const ok = b.byteLength >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50;
    if (!ok) throw httpError("MIME spoof rejected: payload bytes do not match image/webp signature", 415);
    return;
  }
  const text = new TextDecoder("utf-8", { fatal: false }).decode(b);
  if (mime === "image/svg+xml") {
    const stripped = text.replace(/^\ufeff/, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<\?xml[\s\S]*?\?>/gi, "").trimStart();
    if (!/^<svg[\s>]/i.test(stripped)) {
      throw httpError("MIME spoof rejected: image/svg+xml must have an <svg> root element", 415);
    }
    if (hasActiveSvgXss(text)) {
      throw httpError("Rejected unsafe SVG asset containing script, foreignObject, event handler, or external active href", 400);
    }
    return;
  }
  if (mime === "application/json") {
    safeJsonParse(text, 4 * 1024 * 1024);
    return;
  }
  if (mime === "text/plain") {
    if (b.some((x) => x === 0 || (x < 0x09) || x === 0x0b || x === 0x0c || (x >= 0x0e && x <= 0x1f))) {
      throw httpError("MIME spoof rejected: text/plain cannot contain binary or null bytes", 415);
    }
  }
}

export function redactSecrets(value, depth = 0) {
  if (depth > MAX_JSON_DEPTH || value === null || value === undefined || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => redactSecrets(item, depth + 1));
  const out = {};
  for (const key of Object.keys(value)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    out[key] = REDACTED_KEYS.has(key.toLowerCase()) ? "[REDACTED]" : redactSecrets(value[key], depth + 1);
  }
  return out;
}

export function projectFields(value, rawPaths) {
  if (!Array.isArray(rawPaths) || rawPaths.length === 0 || rawPaths.length > 32) {
    throw httpError("fields must be a non-empty array of 1..32 dot-path strings", 400, -32602);
  }
  if (value === null || value === undefined || typeof value !== "object") return value;
  const out = Array.isArray(value) ? [] : {};
  for (const rawPath of rawPaths) {
    if (typeof rawPath !== "string" || !rawPath.trim() || rawPath.length > 120) {
      throw httpError("Each entry in fields must be a non-empty string (<=120 chars)", 400, -32602);
    }
    const segs = rawPath.trim().split(".");
    if (segs.length > 6) throw httpError(`Field path too deep: '${rawPath}'`, 400, -32602);
    if (segs.some((seg) => !seg || DANGEROUS_KEYS.has(seg) || REDACTED_KEYS.has(seg.toLowerCase()))) continue;
    let src = value;
    let found = true;
    for (const seg of segs) {
      if (src === null || typeof src !== "object" || !Object.hasOwn(src, seg)) { found = false; break; }
      src = src[seg];
    }
    if (!found) continue;
    let dst = out;
    for (let i = 0; i < segs.length - 1; i++) {
      const seg = segs[i];
      if (!Object.hasOwn(dst, seg) || dst[seg] === null || typeof dst[seg] !== "object") dst[seg] = {};
      dst = dst[seg];
    }
    dst[segs[segs.length - 1]] = src;
  }
  return out;
}
