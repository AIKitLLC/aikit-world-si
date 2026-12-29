#!/usr/bin/env node
/**
 * Bilingual VI <-> EN Verification & Coverage Gate for AIKit Comic Studio.
 * Zero external dependencies (Node built-ins only: fs, path, vm).
 *
 * Usage:
 *   node tests/i18n_bilingual_test.mjs
 *   node tests/i18n_bilingual_test.mjs --live http://127.0.0.1:8787
 *   node tests/i18n_bilingual_test.mjs --verbose
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.cwd();
const SITE_DIR = path.join(ROOT, "site");
const HTML_PAGES = ["index.html", "admin.html", "mcp.html", "architecture.html"];
const I18N_PATH = path.join(SITE_DIR, "studio_i18n.js");
const PRO_ADDONS_PATH = path.join(SITE_DIR, "studio_pro_addons.js");
const SELF_PATH = path.join(ROOT, "tests", "i18n_bilingual_test.mjs");

const MIN_CHROME_COVERAGE = 0.95;

// Construct pattern dynamically so this test file contains zero literal home-dir path prefixes.
const HOME_LEAK_PREFIX = "/" + "Users/";
const HOME_LEAK_RE = new RegExp(HOME_LEAK_PREFIX);

// CLI flags
const args = process.argv.slice(2);
const verbose = args.includes("--verbose");
let liveBaseUrl = "";
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--live" && args[i + 1]) {
    liveBaseUrl = args[i + 1].replace(/\/+$/, "");
    i++;
  } else if (args[i].startsWith("--live=")) {
    liveBaseUrl = args[i].slice("--live=".length).replace(/\/+$/, "");
  }
}

const failures = [];
function fail(gate, msg) {
  failures.push(`[${gate}] ${msg}`);
}

// ---------------------------------------------------------------------------
// Minimal DOM shim for running site/studio_i18n.js inside Node vm
// ---------------------------------------------------------------------------
function createMiniDom() {
  class MiniEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  }

  class MiniClassList {
    constructor() {
      this._set = new Set();
    }
    toggle(cls, force) {
      if (force === undefined) {
        if (this._set.has(cls)) {
          this._set.delete(cls);
          return false;
        }
        this._set.add(cls);
        return true;
      }
      if (force) this._set.add(cls);
      else this._set.delete(cls);
      return Boolean(force);
    }
    contains(cls) {
      return this._set.has(cls);
    }
  }

  class MiniNode {
    constructor(nodeType) {
      this.nodeType = nodeType;
      this.parentNode = null;
      this.childNodes = [];
    }
    get parentElement() {
      return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null;
    }
    get firstChild() {
      return this.childNodes[0] || null;
    }
    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 && idx + 1 < this.parentNode.childNodes.length
        ? this.parentNode.childNodes[idx + 1]
        : null;
    }
    appendChild(child) {
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }
  }

  class MiniText extends MiniNode {
    constructor(val) {
      super(3);
      this.nodeValue = String(val ?? "");
    }
  }

  class MiniElement extends MiniNode {
    constructor(tagName, attrs = {}) {
      super(1);
      this.tagName = String(tagName).toUpperCase();
      this._attrs = new Map();
      this.dataset = {};
      this.classList = new MiniClassList();
      this._listeners = new Map();
      for (const [k, v] of Object.entries(attrs)) {
        this.setAttribute(k, v);
      }
    }
    get id() {
      return this._attrs.get("id") || "";
    }
    set id(v) {
      this._attrs.set("id", String(v));
    }
    get value() {
      return this._attrs.get("value") ?? "";
    }
    set value(v) {
      this._attrs.set("value", String(v));
    }
    get textContent() {
      return this.childNodes
        .map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent))
        .join("");
    }
    set textContent(v) {
      this.childNodes = [];
      if (v !== undefined && v !== null && String(v) !== "") {
        this.appendChild(new MiniText(String(v)));
      }
    }
    get innerHTML() {
      if (this._innerHTML !== undefined) return this._innerHTML;
      return this.textContent;
    }
    set innerHTML(v) {
      this._innerHTML = String(v ?? "");
      this.childNodes = [new MiniText(this._innerHTML.replace(/<[^>]+>/g, ""))];
    }
    hasAttribute(name) {
      return this._attrs.has(name);
    }
    getAttribute(name) {
      return this._attrs.has(name) ? this._attrs.get(name) : null;
    }
    setAttribute(name, val) {
      const s = String(val);
      this._attrs.set(name, s);
      if (name.startsWith("data-")) {
        const camel = name
          .slice(5)
          .replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        this.dataset[camel] = s;
      }
    }
    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, []);
      this._listeners.get(type).push(fn);
    }
    querySelectorAll(selector) {
      const results = [];
      const walk = (el) => {
        for (const c of el.childNodes) {
          if (c.nodeType !== 1) continue;
          if (selector === "[data-i18n-html]" && c.hasAttribute("data-i18n-html")) {
            results.push(c);
          } else if (selector === "[data-i18n]" && c.hasAttribute("data-i18n")) {
            results.push(c);
          } else if (selector === "option" && c.tagName === "OPTION") {
            results.push(c);
          }
          walk(c);
        }
      };
      walk(this);
      return results;
    }
  }

  const body = new MiniElement("body");
  const langToggle = new MiniElement("button", { id: "lang-toggle", type: "button" });
  body.appendChild(langToggle);

  const elementsById = new Map([["lang-toggle", langToggle]]);
  const store = new Map();

  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };

  const document = {
    readyState: "complete",
    documentElement: { lang: "en" },
    body,
    getElementById: (id) => {
      if (elementsById.has(id)) return elementsById.get(id);
      const found = findById(body, id);
      return found;
    },
    querySelectorAll: (selector) => body.querySelectorAll(selector),
    addEventListener: () => {}
  };

  function findById(node, id) {
    if (node.nodeType === 1 && node.id === id) return node;
    for (const c of node.childNodes || []) {
      const hit = findById(c, id);
      if (hit) return hit;
    }
    return null;
  }

  const window = {
    location: { search: "" },
    localStorage,
    document,
    dispatchEvent: () => {},
    addEventListener: () => {},
    CustomEvent: MiniEvent,
    URLSearchParams,
    setTimeout,
    clearTimeout
  };
  window.window = window;

  return { window, document, body, MiniElement, MiniText, langToggle, localStorage };
}

function loadStudioI18n() {
  const code = fs.readFileSync(I18N_PATH, "utf8");
  const dom = createMiniDom();
  const ctx = vm.createContext({
    window: dom.window,
    document: dom.document,
    localStorage: dom.localStorage,
    location: dom.window.location,
    URLSearchParams,
    CustomEvent: dom.window.CustomEvent,
    setTimeout,
    clearTimeout,
    console
  });
  vm.runInContext(code, ctx, { filename: "site/studio_i18n.js" });
  assert.ok(dom.window.StudioI18n, "StudioI18n global not exposed by site/studio_i18n.js");
  return { i18n: dom.window.StudioI18n, dom, source: code };
}

// ---------------------------------------------------------------------------
// HTML parsing helpers (zero deps)
// ---------------------------------------------------------------------------
function decodeEntities(str) {
  return String(str ?? "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&larr;/gi, "←")
    .replace(/&rarr;/gi, "→")
    .replace(/&middot;/gi, "·")
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&times;/gi, "×")
    .replace(/&ge;/gi, "≥")
    .replace(/&le;/gi, "≤")
    .replace(/&hellip;/gi, "…")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)));
}

function stripNoiseBlocks(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, "");
}

function parseAttr(attrStr, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const m = attrStr.match(re);
  if (!m) return null;
  return m[1] ?? m[2] ?? m[3] ?? "";
}

function extractElements(html, tagNames) {
  const cleaned = stripNoiseBlocks(html);
  const tagSet = new Set(tagNames.map((t) => t.toLowerCase()));
  const results = [];
  const tokenRe = /<\/?([a-zA-Z][a-zA-Z0-9-]*)(\s[^>]*?)?(\/?)>/g;
  const stack = [];
  let m;
  while ((m = tokenRe.exec(cleaned)) !== null) {
    const raw = m[0];
    const isClose = raw.startsWith("</");
    const tag = m[1].toLowerCase();
    const attrs = m[2] || "";
    const selfClose = m[3] === "/" || ["input", "br", "hr", "img", "meta", "link"].includes(tag);

    if (!isClose) {
      const role = parseAttr(attrs, "role");
      const want = tagSet.has(tag) || (role && role.toLowerCase() === "tab");
      if (selfClose) {
        if (want) {
          results.push({ tag, attrs, innerHtml: "" });
        }
      } else {
        stack.push({ tag, attrs, contentStart: m.index + raw.length, want });
      }
    } else {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tag === tag) {
          const open = stack[i];
          stack.splice(i);
          if (open.want) {
            results.push({
              tag: open.tag,
              attrs: open.attrs,
              innerHtml: cleaned.slice(open.contentStart, m.index)
            });
          }
          break;
        }
      }
    }
  }
  return results;
}

function normalizeText(s) {
  return decodeEntities(s).replace(/\s+/g, " ").trim();
}

const BRAND_AND_TECH_ALLOWLIST = new Set([
  "aikit comic studio",
  "aikit comic studio mcp",
  "aikit-world si",
  "aikit-world si · aliendb-on-r2",
  "aikit comic studio admin",
  "mcp",
  "r2",
  "aliendb",
  "lww",
  "bob-alien",
  "liteca-alien",
  "dllm-alien",
  "alien-candle",
  "alien-dllm",
  "vi / en",
  "vi · en",
  "en · vi",
  "vi",
  "en",
  "jp",
  "kr",
  "cs",
  "ad",
  "aln",
  "id",
  "json",
  "adbw",
  "crc32c",
  "hlc",
  "wasm",
  "llm",
  "adx",
  "arcade",
  "openapi 3.1",
  "a2ui v0.8",
  "agul",
  "fx",
  "ok",
  "iter",
  "lut"
]);

function isIgnoredTechnicalToken(raw) {
  const s = normalizeText(raw);
  if (!s) return true;
  const lower = s.toLowerCase();

  // Exact brand / acronym allowlist
  if (BRAND_AND_TECH_ALLOWLIST.has(lower)) return true;

  // Strip leading/trailing symbols, bullets, arrows, colons, asterisks, parens
  const core = s.replace(/^[\s×*•·→←↔\-–—:+/\\|()[\]{}<>.,;!?0-9#"'`]+|[\s×*•·→←↔\-–—:+/\\|()[\]{}<>.,;!?0-9#"'`]+$/g, "");
  if (!core) return true;

  // Pure URLs / endpoints / paths
  if (/^(https?:\/\/|\/[a-z0-9._-]+|ws:\/\/)/i.test(s)) return true;

  // Pure HTTP verbs
  if (/^(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS)(\s*\/\s*(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS))*$/.test(s)) return true;

  // Pure file names (e.g. openapi.yaml, server-card.json, aikit-world-si.wasm)
  if (/^[a-z0-9._/-]+\.(json|yaml|yml|txt|md|wasm|svg|html|js|mjs|css|aln|adbw|png|jpg|jpeg|webp|pdf|srt|cbz|webm|gguf|xml)$/i.test(s)) return true;

  // Pure slug / identifier tokens (e.g. cyber-lotus, comic.bible.upsert, mcp-2026-07-28)
  if (/^[a-z0-9_]+(\.[a-z0-9_]+){1,}$/i.test(s)) return true;

  // Pure brand words or tech combos (e.g. "viewBox 360x220", "LEVEL 0", "CLI")
  if (BRAND_AND_TECH_ALLOWLIST.has(core.toLowerCase())) return true;
  if (/^(cli|api|url|http|sse|png|svg|pdf|srt|cbz|webm|opfs|gguf|utf-8|ram|r2|lww|mcp)$/i.test(core)) return true;
  if (/^(aliendb|bob-alien|liteca-alien|dllm-alien|alien-candle)$/i.test(core)) return true;

  // Pure version / date / dimension / numeric badge
  if (/^v?\d+(\.\d+)*([x×]\d+)*$/i.test(core)) return true;
  if (/^\d{4}-\d{2}-\d{2}$/.test(core)) return true;

  // Standalone asterisk or close glyph
  if (/^[*×&xX+−–—\-•·→←]+$/.test(s)) return true;

  return false;
}

function isOnlyCodeOrControl(innerHtml) {
  const withoutControls = innerHtml
    .replace(/<input\b[^>]*>/gi, "")
    .replace(/<select\b[^>]*>[\s\S]*?<\/select>/gi, "")
    .replace(/<textarea\b[^>]*>[\s\S]*?<\/textarea>/gi, "")
    .replace(/<span\b[^>]*aria-hidden\s*=\s*["']true["'][^>]*>[\s\S]*?<\/span>/gi, "")
    .trim();
  if (!withoutControls) return true;
  // Strictly <code>...</code> (with optional surrounding punctuation/symbols/whitespace)
  const strippedCode = withoutControls.replace(/<code\b[^>]*>[\s\S]*?<\/code>/gi, " ");
  const rem = normalizeText(strippedCode.replace(/<[^>]+>/g, " "));
  if (!rem) return true;
  return isIgnoredTechnicalToken(rem);
}

function extractTranslatableSegments(innerHtml) {
  // Remove code blocks, form controls, and aria-hidden decorations so we inspect
  // the exact text nodes studio_i18n.js actually translates at runtime.
  const cleaned = innerHtml
    .replace(/<code\b[^>]*>[\s\S]*?<\/code>/gi, "\n")
    .replace(/<input\b[^>]*>/gi, "\n")
    .replace(/<select\b[^>]*>[\s\S]*?<\/select>/gi, "\n")
    .replace(/<textarea\b[^>]*>[\s\S]*?<\/textarea>/gi, "\n")
    .replace(/<span\b[^>]*aria-hidden\s*=\s*["']true["'][^>]*>[\s\S]*?<\/span>/gi, "\n")
    .replace(/<[^>]+>/g, "\n");
  return cleaned
    .split("\n")
    .map((s) => normalizeText(s))
    .filter((s) => s.length > 0 && !isIgnoredTechnicalToken(s));
}

function extractFullVisibleText(innerHtml) {
  const cleaned = innerHtml
    .replace(/<input\b[^>]*>/gi, " ")
    .replace(/<select\b[^>]*>[\s\S]*?<\/select>/gi, " ")
    .replace(/<textarea\b[^>]*>[\s\S]*?<\/textarea>/gi, " ")
    .replace(/<span\b[^>]*aria-hidden\s*=\s*["']true["'][^>]*>[\s\S]*?<\/span>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  return normalizeText(cleaned);
}

function isSegmentTranslated(seg, enToVi, translateFn) {
  if (Object.prototype.hasOwnProperty.call(enToVi, seg)) return true;
  if (translateFn(seg) !== seg) return true;
  // Also tolerate trailing colon or leading/trailing arrow if base phrase is translated
  const stripped = seg.replace(/^[←→\s]+|[:\s←→*]+$/g, "");
  if (stripped && stripped !== seg) {
    if (Object.prototype.hasOwnProperty.call(enToVi, stripped)) return true;
    if (translateFn(stripped) !== stripped) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Load studio_i18n.js & HTML sources
// ---------------------------------------------------------------------------
const { i18n, dom, source: i18nSource } = loadStudioI18n();
const EN_TO_VI = i18n.EN_TO_VI || {};
const HTML_EN_TO_VI = i18n.HTML_EN_TO_VI || {};
i18n.setLang("vi");
const translateVi = (s) => i18n.t(s);

const htmlContents = new Map();
for (const page of HTML_PAGES) {
  htmlContents.set(page, fs.readFileSync(path.join(SITE_DIR, page), "utf8"));
}

// ---------------------------------------------------------------------------
// GATE 1: All 4 HTML pages include id="lang-toggle" & ./studio_i18n.js
// ---------------------------------------------------------------------------
console.log("== Gate 1: #lang-toggle & studio_i18n.js script tag on all 4 pages ==");
let gate1Ok = true;
for (const page of HTML_PAGES) {
  const html = htmlContents.get(page);
  const hasToggle = /\bid\s*=\s*["']lang-toggle["']/i.test(html);
  const hasScript = /<script\b[^>]*\bsrc\s*=\s*["']\.\/studio_i18n\.js["'][^>]*>\s*<\/script>/i.test(html);
  if (!hasToggle) {
    fail("Gate 1", `${page} is missing id="lang-toggle"`);
    gate1Ok = false;
  }
  if (!hasScript) {
    fail("Gate 1", `${page} is missing <script src="./studio_i18n.js"></script>`);
    gate1Ok = false;
  }
  console.log(`  ${hasToggle && hasScript ? "PASS" : "FAIL"}  ${page} (toggle=${hasToggle}, script=${hasScript})`);
}

// ---------------------------------------------------------------------------
// GATE 2: Every data-i18n & data-i18n-html key exists with non-empty VI text
// ---------------------------------------------------------------------------
console.log("\n== Gate 2: data-i18n & data-i18n-html key integrity ==");
let dataI18nCount = 0;
let dataI18nHtmlCount = 0;
const missingKeys = [];

for (const page of HTML_PAGES) {
  const html = stripNoiseBlocks(htmlContents.get(page));
  for (const m of html.matchAll(/\bdata-i18n\s*=\s*(?:"([^"]+)"|'([^']+)')/gi)) {
    const key = decodeEntities(m[1] ?? m[2]);
    dataI18nCount++;
    const val = Object.prototype.hasOwnProperty.call(EN_TO_VI, key) ? EN_TO_VI[key] : null;
    if (typeof val !== "string" || val.trim().length === 0) {
      missingKeys.push(`${page}: data-i18n="${key}"`);
    }
  }
  for (const m of html.matchAll(/\bdata-i18n-html\s*=\s*(?:"([^"]+)"|'([^']+)')/gi)) {
    const key = decodeEntities(m[1] ?? m[2]);
    dataI18nHtmlCount++;
    const val = Object.prototype.hasOwnProperty.call(HTML_EN_TO_VI, key) ? HTML_EN_TO_VI[key] : null;
    if (typeof val !== "string" || val.trim().length === 0) {
      missingKeys.push(`${page}: data-i18n-html="${key}"`);
    }
  }
}

if (missingKeys.length > 0) {
  for (const k of missingKeys) fail("Gate 2", `Missing or empty Vietnamese entry for ${k}`);
  console.log(`  FAIL  ${missingKeys.length} missing/empty key(s)`);
} else {
  console.log(`  PASS  data-i18n refs=${dataI18nCount}, data-i18n-html refs=${dataI18nHtmlCount} (EN_TO_VI=${Object.keys(EN_TO_VI).length}, HTML_EN_TO_VI=${Object.keys(HTML_EN_TO_VI).length})`);
}

// ---------------------------------------------------------------------------
// GATE 3: Static UI chrome coverage (>= 95%) across all 4 HTML pages
// ---------------------------------------------------------------------------
console.log("\n== Gate 3: Static UI chrome coverage (h1,h2,h3,button,legend,th,label,role=tab) ==");
const CHROME_TAGS = ["h1", "h2", "h3", "button", "legend", "th", "label"];
let totalChrome = 0;
let coveredChrome = 0;
const missingByPage = new Map();
const uniqueSeen = new Set();
const uniqueCovered = new Set();

for (const page of HTML_PAGES) {
  const html = htmlContents.get(page);
  const els = extractElements(html, CHROME_TAGS);
  let pTotal = 0;
  let pCovered = 0;
  const pMissing = [];

  for (const el of els) {
    if (/\bdata-no-i18n\b/i.test(el.attrs)) continue;
    if (parseAttr(el.attrs, "id") === "lang-toggle") continue;

    const di18n = parseAttr(el.attrs, "data-i18n");
    const di18nHtml = parseAttr(el.attrs, "data-i18n-html");
    const fullText = extractFullVisibleText(el.innerHtml);

    if (di18n !== null) {
      pTotal++;
      const ok =
        Object.prototype.hasOwnProperty.call(EN_TO_VI, decodeEntities(di18n)) &&
        String(EN_TO_VI[decodeEntities(di18n)]).trim().length > 0;
      uniqueSeen.add(`${page}::data-i18n:${di18n}`);
      if (ok) {
        pCovered++;
        uniqueCovered.add(`${page}::data-i18n:${di18n}`);
      } else {
        pMissing.push({ tag: el.tag, text: `[data-i18n="${di18n}"] ${fullText}` });
      }
      continue;
    }

    if (di18nHtml !== null) {
      pTotal++;
      const ok =
        Object.prototype.hasOwnProperty.call(HTML_EN_TO_VI, decodeEntities(di18nHtml)) &&
        String(HTML_EN_TO_VI[decodeEntities(di18nHtml)]).trim().length > 0;
      uniqueSeen.add(`${page}::data-i18n-html:${di18nHtml}`);
      if (ok) {
        pCovered++;
        uniqueCovered.add(`${page}::data-i18n-html:${di18nHtml}`);
      } else {
        pMissing.push({ tag: el.tag, text: `[data-i18n-html="${di18nHtml}"] ${fullText}` });
      }
      continue;
    }

    if (isOnlyCodeOrControl(el.innerHtml)) continue;
    if (!fullText || isIgnoredTechnicalToken(fullText)) continue;

    const segments = extractTranslatableSegments(el.innerHtml);
    if (segments.length === 0) continue;

    pTotal++;
    const labelKey = fullText.toLowerCase();
    uniqueSeen.add(labelKey);

    const fullOk = isSegmentTranslated(fullText, EN_TO_VI, translateVi);
    const allSegsOk = segments.every((seg) => isSegmentTranslated(seg, EN_TO_VI, translateVi));

    if (fullOk || allSegsOk) {
      pCovered++;
      uniqueCovered.add(labelKey);
    } else {
      const missingSegs = segments.filter((seg) => !isSegmentTranslated(seg, EN_TO_VI, translateVi));
      pMissing.push({ tag: el.tag, text: fullText, missingSegs });
    }
  }

  totalChrome += pTotal;
  coveredChrome += pCovered;
  missingByPage.set(page, pMissing);
  const pct = pTotal === 0 ? 100 : (pCovered / pTotal) * 100;
  console.log(`  ${pct >= MIN_CHROME_COVERAGE * 100 ? "PASS" : "WARN"}  ${page}: ${pCovered}/${pTotal} (${pct.toFixed(1)}%) — missing: ${pMissing.length}`);
  if (pMissing.length > 0 && (verbose || pct < MIN_CHROME_COVERAGE * 100)) {
    for (const item of pMissing) {
      const detail =
        item.missingSegs && item.missingSegs.length > 0 && item.missingSegs.join(" | ") !== item.text
          ? `  [missing segments: ${item.missingSegs.map((s) => JSON.stringify(s)).join(", ")}]`
          : "";
      console.log(`        <${item.tag}> ${JSON.stringify(item.text)}${detail}`);
    }
  }
}

const overallPct = totalChrome === 0 ? 1 : coveredChrome / totalChrome;
const uniquePct = uniqueSeen.size === 0 ? 1 : uniqueCovered.size / uniqueSeen.size;
console.log(
  `  TOTAL: ${coveredChrome}/${totalChrome} (${(overallPct * 100).toFixed(2)}%) | unique: ${uniqueCovered.size}/${uniqueSeen.size} (${(uniquePct * 100).toFixed(2)}%) | threshold: ${(MIN_CHROME_COVERAGE * 100).toFixed(0)}%`
);

if (overallPct < MIN_CHROME_COVERAGE) {
  const flatMissing = [];
  for (const [page, list] of missingByPage.entries()) {
    for (const m of list) flatMissing.push(`${page} <${m.tag}> ${JSON.stringify(m.text)}`);
  }
  fail(
    "Gate 3",
    `Coverage ${(overallPct * 100).toFixed(2)}% is below ${(MIN_CHROME_COVERAGE * 100).toFixed(0)}% (${coveredChrome}/${totalChrome}). ${flatMissing.length} missing string(s).`
  );
}

// ---------------------------------------------------------------------------
// GATE 4: Lossless VI -> EN -> VI round-trip in Node VM + getActiveStepNum()
// ---------------------------------------------------------------------------
console.log("\n== Gate 4: Lossless VI -> EN -> VI round-trip & getActiveStepNum() ==");
let gate4Issues = 0;

function checkRoundTripText(samples, label) {
  const { MiniElement, MiniText } = dom;
  dom.body.childNodes = [dom.langToggle];
  const nodes = samples.map((orig) => {
    const el = new MiniElement("span");
    const txt = new MiniText(orig);
    el.appendChild(txt);
    dom.body.appendChild(el);
    return { orig, txt };
  });

  // Start in EN baseline so original English is cached cleanly
  i18n.setLang("en");
  const vi1 = [];
  i18n.setLang("vi");
  for (const n of nodes) vi1.push(n.txt.nodeValue);

  // Toggle back to EN and assert exact original string
  i18n.setLang("en");
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].txt.nodeValue !== nodes[i].orig) {
      fail("Gate 4", `${label} EN restore mismatch: orig=${JSON.stringify(nodes[i].orig)} got=${JSON.stringify(nodes[i].txt.nodeValue)}`);
      gate4Issues++;
    }
  }

  // Toggle back to VI and assert exact same Vietnamese string
  i18n.setLang("vi");
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].txt.nodeValue !== vi1[i]) {
      fail("Gate 4", `${label} VI round-trip mismatch: vi1=${JSON.stringify(vi1[i])} vi2=${JSON.stringify(nodes[i].txt.nodeValue)}`);
      gate4Issues++;
    }
  }
  return vi1;
}

// 4a. Dictionary entries
const dictKeys = Object.keys(EN_TO_VI);
for (const k of dictKeys) {
  if (typeof EN_TO_VI[k] !== "string" || EN_TO_VI[k].trim().length === 0) {
    fail("Gate 4", `Empty EN_TO_VI entry for ${JSON.stringify(k)}`);
    gate4Issues++;
  }
}
checkRoundTripText(dictKeys, "EN_TO_VI");

// 4b. data-i18n-html entries (if exported)
const htmlKeys = Object.keys(HTML_EN_TO_VI);
if (htmlKeys.length > 0) {
  const { MiniElement } = dom;
  dom.body.childNodes = [dom.langToggle];
  const els = htmlKeys.map((key) => {
    const origHtml = `<strong>${key}</strong>`;
    const el = new MiniElement("p", { "data-i18n-html": key });
    el.innerHTML = origHtml;
    dom.body.appendChild(el);
    return { key, el, origHtml };
  });

  i18n.setLang("en");
  i18n.setLang("vi");
  const viHtmls = els.map((x) => x.el.innerHTML);
  for (let i = 0; i < els.length; i++) {
    if (!viHtmls[i] || !viHtmls[i].trim()) {
      fail("Gate 4", `HTML_EN_TO_VI["${els[i].key}"] produced empty HTML`);
      gate4Issues++;
    }
  }
  i18n.setLang("en");
  for (const x of els) {
    if (x.el.innerHTML !== x.origHtml) {
      fail("Gate 4", `HTML_EN_TO_VI["${x.key}"] EN restore mismatch`);
      gate4Issues++;
    }
  }
  i18n.setLang("vi");
  for (let i = 0; i < els.length; i++) {
    if (els[i].el.innerHTML !== viHtmls[i]) {
      fail("Gate 4", `HTML_EN_TO_VI["${els[i].key}"] VI round-trip mismatch`);
      gate4Issues++;
    }
  }
}

// 4c. Dynamic regex templates
const REGEX_CASES = [
  { en: "Step 4 / 7", mustChange: true },
  { en: "Step 5 Config", mustChange: true },
  { en: "Save Step 7 Config", mustChange: true },
  { en: "Panel 3", mustChange: true },
  { en: "Capture Keyframe → Panel 3", mustChange: true },
  { en: "Apply Enhanced to Panel 2", mustChange: true },
  { en: "Apply to P2 Background", mustChange: true },
  { en: "Skills: 2", mustChange: true },
  { en: "6 episodes", mustChange: true },
  { en: "LWW: RAM+Local+R2 (3)", mustChange: true },
  { en: "LWW: RAM+Local (2)", mustChange: true },
  { en: "LWW: Offline (1)", mustChange: true },
  { en: "Step 3: Panel Script", mustChange: true }
];
const regexVi = checkRoundTripText(REGEX_CASES.map((c) => c.en), "REGEX");
for (let i = 0; i < REGEX_CASES.length; i++) {
  if (REGEX_CASES[i].mustChange && regexVi[i] === REGEX_CASES[i].en) {
    fail("Gate 4", `Dynamic regex did not translate: ${JSON.stringify(REGEX_CASES[i].en)}`);
    gate4Issues++;
  }
}

// 4d. Skipped nodes & option.value preservation
{
  const { MiniElement, MiniText } = dom;
  dom.body.childNodes = [dom.langToggle];
  const codeEl = new MiniElement("code");
  codeEl.appendChild(new MiniText("Library"));
  const epTitleEl = new MiniElement("strong", { id: "wiz-ep-title" });
  epTitleEl.appendChild(new MiniText("Admin"));
  const noI18nEl = new MiniElement("span", { "data-no-i18n": "" });
  noI18nEl.appendChild(new MiniText("Delete"));
  const optEl = new MiniElement("option", { value: "draft" });
  optEl.appendChild(new MiniText("Draft"));
  const inputEl = new MiniElement("input", { placeholder: "Search episodes, series, or genres...", title: "Library" });

  dom.body.appendChild(codeEl);
  dom.body.appendChild(epTitleEl);
  dom.body.appendChild(noI18nEl);
  dom.body.appendChild(optEl);
  dom.body.appendChild(inputEl);

  i18n.setLang("en");
  i18n.setLang("vi");
  if (codeEl.textContent !== "Library") { fail("Gate 4", "<code> was mutated during VI translation"); gate4Issues++; }
  if (epTitleEl.textContent !== "Admin") { fail("Gate 4", "#wiz-ep-title was mutated during VI translation"); gate4Issues++; }
  if (noI18nEl.textContent !== "Delete") { fail("Gate 4", "[data-no-i18n] was mutated during VI translation"); gate4Issues++; }
  if (optEl.value !== "draft") { fail("Gate 4", `<option value="draft"> mutated to ${JSON.stringify(optEl.value)}`); gate4Issues++; }
  if (inputEl.getAttribute("placeholder") === "Search episodes, series, or genres...") {
    fail("Gate 4", "input placeholder was not translated to VI");
    gate4Issues++;
  }
  i18n.setLang("en");
  if (inputEl.getAttribute("placeholder") !== "Search episodes, series, or genres...") {
    fail("Gate 4", "input placeholder did not restore losslessly to EN");
    gate4Issues++;
  }
  if (optEl.textContent !== "Draft" || optEl.value !== "draft") {
    fail("Gate 4", "<option> did not restore losslessly to EN");
    gate4Issues++;
  }
}

// 4e. Verify site/studio_pro_addons.js getActiveStepNum() matches both "Step" and "Bước"
const proAddonsSrc = fs.readFileSync(PRO_ADDONS_PATH, "utf8");
const fnMatch = proAddonsSrc.match(/function\s+getActiveStepNum\s*\(\s*\)\s*\{[\s\S]*?\n\s*\}/);
if (!fnMatch) {
  fail("Gate 4", "Could not find getActiveStepNum() in site/studio_pro_addons.js");
  gate4Issues++;
} else {
  const fnSrc = fnMatch[0];
  let mockText = "";
  const sandbox = { $: () => ({ textContent: mockText }) };
  vm.createContext(sandbox);
  vm.runInContext(fnSrc, sandbox);
  for (const [label, expected] of [
    ["Step 1 / 7", 1],
    ["Step 4 / 7", 4],
    ["Step 5 / 7", 5],
    ["Bước 1 / 7", 1],
    ["Bước 4 / 7", 4],
    ["Bước 7 / 7", 7]
  ]) {
    mockText = label;
    const got = sandbox.getActiveStepNum();
    if (got !== expected) {
      fail("Gate 4", `getActiveStepNum(${JSON.stringify(label)}) returned ${got}, expected ${expected}`);
      gate4Issues++;
    }
  }
}

console.log(
  `  ${gate4Issues === 0 ? "PASS" : "FAIL"}  EN_TO_VI=${dictKeys.length}, HTML_EN_TO_VI=${htmlKeys.length}, regexCases=${REGEX_CASES.length}, getActiveStepNum(Step/Bước)=OK`
);

// ---------------------------------------------------------------------------
// GATE 5: Zero home-directory path leaks in studio_i18n.js & this test file
// ---------------------------------------------------------------------------
console.log("\n== Gate 5: Zero local home-directory path leaks ==");
let gate5Ok = true;
for (const [label, content] of [
  ["site/studio_i18n.js", i18nSource],
  ["tests/i18n_bilingual_test.mjs", fs.readFileSync(SELF_PATH, "utf8")]
]) {
  const leaked = HOME_LEAK_RE.test(content);
  if (leaked) {
    fail("Gate 5", `${label} contains a forbidden ${HOME_LEAK_PREFIX} path leak`);
    gate5Ok = false;
  }
  console.log(`  ${!leaked ? "PASS" : "FAIL"}  ${label}`);
}

// ---------------------------------------------------------------------------
// GATE 6 (optional): --live <baseUrl>
// ---------------------------------------------------------------------------
if (liveBaseUrl) {
  console.log(`\n== Gate 6: Live HTTP check (${liveBaseUrl}) ==`);
  const targets = [
    { path: "/", isHtml: true },
    { path: "/admin", isHtml: true },
    { path: "/mcp", isHtml: true },
    { path: "/architecture", isHtml: true },
    { path: "/studio_i18n.js", isHtml: false }
  ];
  for (const t of targets) {
    const url = `${liveBaseUrl}${t.path}`;
    try {
      const res = await fetch(url);
      const bodyText = await res.text();
      if (res.status !== 200) {
        fail("Gate 6", `${url} returned HTTP ${res.status}`);
        console.log(`  FAIL  ${t.path} (HTTP ${res.status})`);
        continue;
      }
      if (t.isHtml) {
        const hasToggle = /\bid\s*=\s*["']lang-toggle["']/i.test(bodyText);
        const hasScript = /studio_i18n\.js/i.test(bodyText);
        if (!hasToggle || !hasScript) {
          fail("Gate 6", `${url} missing lang-toggle=${hasToggle} or studio_i18n.js=${hasScript}`);
          console.log(`  FAIL  ${t.path} (toggle=${hasToggle}, script=${hasScript})`);
        } else {
          console.log(`  PASS  ${t.path} (200 OK, ${bodyText.length} B, toggle+script OK)`);
        }
      } else {
        const hasExport = bodyText.includes("StudioI18n");
        if (!hasExport) {
          fail("Gate 6", `${url} does not expose StudioI18n`);
          console.log(`  FAIL  ${t.path} (StudioI18n missing)`);
        } else {
          console.log(`  PASS  ${t.path} (200 OK, ${bodyText.length} B, StudioI18n OK)`);
        }
      }
    } catch (err) {
      fail("Gate 6", `${url} fetch error: ${err.message}`);
      console.log(`  FAIL  ${t.path} (${err.message})`);
    }
  }
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
console.log("\n" + "=".repeat(64));
if (failures.length > 0) {
  console.error(`[I18N] FAIL (${failures.length} issue(s)):`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(
  `[I18N] PASS | 4/4 pages wired | coverage=${coveredChrome}/${totalChrome} (${(overallPct * 100).toFixed(2)}%) | EN_TO_VI=${dictKeys.length} | HTML_EN_TO_VI=${htmlKeys.length} | leaks=0${liveBaseUrl ? " | live=OK" : ""}`
);
