/**
 * Input guards shared by every studio_core module. Pure: no DOM, no network, no storage.
 */

export const LOCALES = Object.freeze(["vi-VN", "en-US", "ja-JP", "ko-KR"]);
const HEX = /^#[0-9a-f]{6}$/i;
const SUB_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const ASSET = /^(?:\/v1\/studio\/assets\/[0-9a-f]{64}|data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+|https:\/\/[A-Za-z0-9.-]+(?::\d+)?\/[^\s"'<>\\@]*)$/i;
const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

export function fail(message, status = 400, extra) {
  return Object.assign(new Error(message), { status }, extra ? { details: extra } : null);
}

export function obj(raw, name) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw fail(`${name} must be an object`);
  return raw;
}

export function list(raw, max, name) {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw fail(`${name} must be an array`);
  if (raw.length > max) throw fail(`${name} has ${raw.length} entries; the limit is ${max}`, 413);
  return raw;
}

export function str(raw, max, name, { required = false } = {}) {
  if (raw === undefined || raw === null) raw = "";
  if (typeof raw !== "string") throw fail(`${name} must be a string`);
  const clean = raw.replace(HIDDEN, "").trim();
  if (required && !clean) throw fail(`${name} cannot be empty`);
  if (clean.length > max) throw fail(`${name} has ${clean.length} characters; the limit is ${max}`);
  return clean;
}

export function int(raw, min, max, name) {
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < min || raw > max) {
    throw fail(`${name} must be a whole number between ${min} and ${max}`);
  }
  return raw;
}

export function num(raw, min, max, name) {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < min || raw > max) {
    throw fail(`${name} must be a number between ${min} and ${max}`);
  }
  return raw;
}

export function id(raw, name) {
  if (typeof raw !== "string" || !SUB_ID.test(raw) || raw.includes("..")) {
    throw fail(`${name} must be 1 to 64 letters, digits, '.', '_' or '-'`);
  }
  return raw;
}

export function oneOf(raw, allowed, name) {
  if (!allowed.includes(raw)) throw fail(`${name} must be one of: ${allowed.join(", ")}`);
  return raw;
}

export function hex(raw, name) {
  if (typeof raw !== "string" || !HEX.test(raw)) throw fail(`${name} must be a #RRGGBB color`);
  return raw.toLowerCase();
}

export function assetUrl(raw, name) {
  if (typeof raw !== "string" || raw.length > 700_000 || !ASSET.test(raw) || /(?:^|\/)\.\.(?:\/|$)/.test(raw)) {
    throw fail(`${name} must be an uploaded asset, a PNG/JPEG/WebP data URL, or an https:// link`);
  }
  return raw;
}

export function unique(values, name) {
  const seen = new Set();
  for (const v of values) {
    if (seen.has(v)) throw fail(`${name} '${v}' is used twice`);
    seen.add(v);
  }
  return seen;
}

const isLetter = (ch) => ch !== undefined && /[\p{L}\p{M}\p{N}]/u.test(ch);
/** Chinese, Japanese and Korean join the next word to a name, so there is no word edge to look for. */
const JOINED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/** True when hay[at, end) is a whole word, or a name in a script that does not separate words. */
export const isWord = (hay, at, end) => JOINED.test(hay.slice(at, end)) || (!isLetter(hay[at - 1]) && !isLetter(hay[end]));

/** True when needle stands in hay as whole words. Both are name keys. */
export function hasWords(hay, needle) {
  for (let at = needle ? hay.indexOf(needle) : -1; at >= 0; at = hay.indexOf(needle, at + 1)) {
    if (isWord(hay, at, at + needle.length)) return true;
  }
  return false;
}

/** Lower-case ASCII id made from any title; empty input gives the fallback. */
export function slugify(raw, fallback) {
  const s = String(raw ?? "").replace(/[đĐ]/g, "d").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/, "");
  return s || fallback;
}

/**
 * Id the episode store keeps unchanged: it lowers the case, allows only a-z, 0-9 and "-", and cuts at 48.
 * A raw id that would be altered gets a short hash, so two different ids never become one.
 */
export function storeId(raw, max = 48) {
  const clean = String(raw).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (clean === raw && clean.length <= max) return clean;
  let h = 0xcbf29ce484222325n;
  for (const b of new TextEncoder().encode(String(raw))) h = BigInt.asUintN(64, (h ^ BigInt(b)) * 0x100000001b3n);
  const tail = h.toString(36).padStart(13, "0");
  return `${clean.slice(0, max - tail.length - 1).replace(/-+$/, "") || "ep"}-${tail}`;
}

/** Comparison key for names: Unicode form, case and spacing do not matter. */
export const nameKey = (raw) => String(raw ?? "").normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

export const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** JSON with sorted keys, so equal content always gives equal text. */
export function canonical(v) {
  if (Array.isArray(v)) return `[${v.map((x) => canonical(x ?? null)).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

export async function sha256(input) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  const buf = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}
