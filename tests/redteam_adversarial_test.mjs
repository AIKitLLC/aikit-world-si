#!/usr/bin/env node
/**
 * Independent Red-Team Adversarial Test Suite for AIKit-WORLD SI (Pure-Alien WASM + Cloudflare R2 + MCP 2026-07-28).
 *
 * Doctrine:
 * - Paired planted-failure + clean-control fixtures for every attack class.
 * - Independent isolated MemoryR2Bucket instances per test group, executed concurrently via Promise.allSettled.
 * - Never mutates production code; fails loudly (exit 1) with exact expected vs actual reproduction details.
 */

import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import vm from "node:vm";
import {
  applyLwwStageSwitchInWasm,
  bytesToBase64,
  handleWorldRequest,
  instantiateAlienDbKernel
} from "../cloud/aliendb_r2_runtime.mjs";
import { createStarterCyberLotusEpisode, evaluateEpisodeQc } from "../cloud/studio_schema.mjs";
import { previewPanelSvg } from "../cloud/studio_svg.mjs";
import { BUBBLE_STYLES, isSafeAssetUrl, RENDER_BACKENDS, STUDIO_LOCALES } from "../cloud/studio_validators.mjs";

const ORIGIN = "https://api.world.ai-kit.net";
const JSON_MODE = process.argv.includes("--json");

class MemoryR2Bucket {
  constructor(opts = {}) {
    this.store = new Map();
    this.accessedKeys = [];
    this.returnNullOnPrecondition = Boolean(opts.returnNullOnPrecondition);
  }

  async delete(key) {
    this.accessedKeys.push({ op: "delete", key });
    return this.store.delete(key);
  }

  async head(key) {
    this.accessedKeys.push({ op: "head", key });
    const rec = this.store.get(key);
    if (!rec) return null;
    return {
      key,
      size: rec.bytes.byteLength,
      etag: rec.etag,
      httpMetadata: rec.httpMetadata,
      customMetadata: rec.customMetadata
    };
  }

  async put(key, value, options = {}) {
    this.accessedKeys.push({ op: "put", key });
    const bytes =
      value instanceof Uint8Array
        ? value.slice()
        : typeof value === "string"
          ? new TextEncoder().encode(value)
          : new Uint8Array(value);
    if (options.onlyIf?.etagMatches) {
      const cur = this.store.get(key);
      if (!cur || cur.etag !== options.onlyIf.etagMatches) {
        if (this.returnNullOnPrecondition) return null;
        throw new Error(`R2 PreconditionFailed on ${key}: expected ETag ${options.onlyIf.etagMatches}`);
      }
    }
    if (options.onlyIf?.etagDoesNotMatch === "*") {
      if (this.store.has(key)) {
        if (this.returnNullOnPrecondition) return null;
        throw new Error(`R2 PreconditionFailed on ${key}: expected absent key`);
      }
    }
    const etag = `"${crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 16)}"`;
    this.store.set(key, {
      bytes,
      etag,
      httpMetadata: options.httpMetadata || {},
      customMetadata: options.customMetadata || {}
    });
    return { key, size: bytes.byteLength, etag };
  }

  async get(key) {
    this.accessedKeys.push({ op: "get", key });
    const rec = this.store.get(key);
    if (!rec) return null;
    const copy = rec.bytes.slice();
    return {
      key,
      etag: rec.etag,
      size: copy.byteLength,
      body: copy,
      httpMetadata: rec.httpMetadata,
      customMetadata: rec.customMetadata,
      async arrayBuffer() {
        return copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength);
      },
      async text() {
        return new TextDecoder().decode(copy);
      }
    };
  }
}

const wasmBytes = fs.readFileSync(path.join(process.cwd(), "site", "aikit-world-si.wasm"));
const wasmMod = new WebAssembly.Module(wasmBytes);

function makeHarness(r2Opts = {}) {
  const r2 = new MemoryR2Bucket(r2Opts);
  const env = { ALIENDB_R2: r2 };
  const ctx = { waitUntil() {} };

  const req = (pathname, init = {}) =>
    handleWorldRequest(new Request(`${ORIGIN}${pathname}`, init), env, ctx, wasmMod);

  const mcpRaw = (rawBody, version = "2026-07-28", extraHeaders = {}) =>
    req("/mcp/v2", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(version ? { "MCP-Protocol-Version": version } : {}),
        ...extraHeaders
      },
      body: typeof rawBody === "string" ? rawBody : JSON.stringify(rawBody)
    });

  const mcpTool = async (name, args = {}, version = "2026-07-28") => {
    const res = await mcpRaw(
      { jsonrpc: "2.0", id: `${name}-1`, method: "tools/call", params: { name, arguments: args } },
      version
    );
    const json = await res.json();
    return { res, json, result: json?.result, data: json?.result?.structuredContent };
  };

  return { r2, env, ctx, req, mcpRaw, mcpTool };
}

function makeSuiteRecorder(suiteName) {
  const cases = [];
  const runCase = async (id, kind, title, fn) => {
    const t0 = performance.now();
    try {
      await fn();
      cases.push({ suite: suiteName, id, kind, title, status: "PASS", ms: +(performance.now() - t0).toFixed(2) });
    } catch (err) {
      cases.push({
        suite: suiteName,
        id,
        kind,
        title,
        status: "FAIL",
        ms: +(performance.now() - t0).toFixed(2),
        error: String(err?.message || err)
      });
    }
  };
  return { suiteName, cases, runCase };
}

function hasUnsafeAttributeOrTag(str) {
  return (
    /<script[\s>]/i.test(str) ||
    /<foreignObject[\s>]/i.test(str) ||
    /<[^>]*\bon(?:load|error|mouseover)\s*=/i.test(str) ||
    /\b(?:href|src|action)\s*=\s*["']\s*(?:javascript:|data\s*:\s*text\/html|data\s*:\s*image\/svg\+xml)/i.test(str) ||
    /\burl\(\s*javascript:/i.test(str)
  );
}

function hasUnsafeXmlOrHtmlMarkup(str) {
  return (
    /<script[\s>]/i.test(str) ||
    /<foreignObject[\s>]/i.test(str) ||
    /\b(?:onload|onerror|onmouseover)\s*=/i.test(str) ||
    /javascript\s*:/i.test(str) ||
    /data\s*:\s*text\/html/i.test(str)
  );
}

// ============================================================================
// 1. XSS / SVG / CSS / URL Injection (planted failures + clean control)
// ============================================================================
async function suiteXssAndInjection() {
  const rec = makeSuiteRecorder("xss-injection");
  const h = makeHarness();

  const xssScript = "<script>alert(1)</script>";
  const xssOnload = '<img src=x onload="alert(2)">';
  const xssForeign = '<foreignObject><body xmlns="http://www.w3.org/1999/xhtml"><script>alert(3)</script></body></foreignObject>';
  const xssJsUrl = "javascript:alert(4)";
  const xssDataHtml = "data:text/html,<script>alert(5)</script>";
  const badHex = "red;background:url(javascript:alert(6))";
  const badAssetTraversal = "/v1/studio/assets/../../secret";
  const badAssetSvgData = "data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+";

  await h.mcpTool("studio.episode.create", {
    episodeId: "xss-ep01",
    seriesSlug: "xss-sec",
    title: `Title ${xssScript}`,
    locale: "en-US",
    panelCount: 2
  });
  await h.mcpTool("studio.bible.upsert", {
    episodeId: "xss-ep01",
    world: { setting: `World ${xssOnload}`, artStyle: xssJsUrl },
    characters: [
      {
        characterId: "c-xss",
        name: `Hero ${xssScript}`,
        role: xssForeign,
        primaryHex: badHex,
        secondaryHex: "url(javascript:alert(7))",
        outfit: xssDataHtml,
        lore: xssOnload
      }
    ]
  });
  await h.mcpTool("studio.panel.upsert", {
    episodeId: "xss-ep01",
    panelIndex: 1,
    title: `P1 ${xssScript}`,
    description: `${xssOnload} ${xssForeign}`,
    layers: {
      background: { skyColor: badHex, groundColor: badHex, assetUrl: xssJsUrl },
      character: { characterId: "c-xss", assetUrl: xssDataHtml },
      prop: { assetUrl: badAssetTraversal },
      fx: { assetUrl: badAssetSvgData }
    }
  });
  await h.mcpTool("studio.bubble.upsert", {
    episodeId: "xss-ep01",
    panelIndex: 1,
    locale: "en-US",
    bubbleId: `b1" onmouseover="alert(8)`,
    speaker: `SPK${xssScript}`,
    style: "ellipse",
    text: `${xssScript} ${xssForeign} ${xssJsUrl}`,
    sfx: `BOOM${xssOnload}`
  });

  await rec.runCase("XSS-01", "planted", "webtoon_html escapes all XSS/SVG/CSS/URL payloads", async () => {
    const exp = await h.mcpTool("studio.episode.export", { episodeId: "xss-ep01", format: "webtoon_html", locale: "en-US" });
    assert.equal(exp.result.isError, false);
    const body = exp.data.body;
    assert.ok(!hasUnsafeAttributeOrTag(body), `Executable markup/URL leaked in webtoon_html: ${body.match(/.{0,25}(?:<script|<foreignObject|onload\s*=|onmouseover\s*=|href=["'](?:javascript:|data:)).{0,25}/i)?.[0]}`);
    assert.ok(!body.includes(badHex), "Invalid primaryHex leaked into webtoon_html");
    assert.ok(!body.includes(badAssetTraversal), "Traversal assetUrl leaked into webtoon_html SVG");
    assert.ok(!body.includes("data:image/svg+xml;base64,"), "Inline SVG data URI allowed in <image href> inside webtoon_html");
  });

  await rec.runCase("XSS-02", "planted", "print_html escapes all XSS/SVG/CSS/URL payloads", async () => {
    const exp = await h.mcpTool("studio.episode.export", { episodeId: "xss-ep01", format: "print_html", locale: "en-US" });
    assert.equal(exp.result.isError, false);
    const body = exp.data.body;
    assert.ok(!hasUnsafeAttributeOrTag(body), "Executable markup/URL leaked in print_html");
    assert.ok(!body.includes(badHex), "Invalid primaryHex leaked into print_html");
    assert.ok(!body.includes(badAssetTraversal), "Traversal assetUrl leaked into print_html SVG");
    assert.ok(!body.includes("data:image/svg+xml;base64,"), "Inline SVG data URI allowed in print_html");
  });

  await rec.runCase("XSS-03", "planted", "layered_svg_json blocks unsafe svg markup and strips/rejects malicious assetUrls", async () => {
    const exp = await h.mcpTool("studio.episode.export", { episodeId: "xss-ep01", format: "layered_svg_json", locale: "en-US" });
    assert.equal(exp.result.isError, false);
    const bundle = JSON.parse(exp.data.body);
    const p1 = bundle.panels[0];
    assert.ok(!hasUnsafeAttributeOrTag(p1.svg), "Executable markup/URL leaked in layered_svg_json panel SVG");
    assert.ok(!p1.svg.includes("data:image/svg+xml;base64,"), "Inline SVG data URI leaked in layered_svg_json SVG");
    assert.ok(!p1.svg.includes(badAssetTraversal), "Traversal assetUrl leaked into SVG href");
    for (const lk of ["background", "character", "prop", "fx"]) {
      const u = String(p1.layers?.[lk]?.assetUrl || "");
      assert.ok(
        u === "" || (/^\/v1\/studio\/assets\/[0-9a-f]{64}$/i.test(u)),
        `Malicious layer.${lk}.assetUrl persisted into layered_svg_json: ${u}`
      );
    }
  });

  await rec.runCase("XSS-04", "planted", "comicinfo_xml escapes XML payloads and strips illegal XML 1.0 control chars", async () => {
    const h2 = makeHarness();
    await h2.mcpTool("studio.episode.create", { episodeId: "xml-ctrl", seriesSlug: "xml", title: `Bad\x00\x07${xssScript}`, locale: "en-US", panelCount: 1 });
    const exp = await h2.mcpTool("studio.episode.export", { episodeId: "xml-ctrl", format: "comicinfo_xml", locale: "en-US" });
    assert.equal(exp.result.isError, false);
    assert.ok(!hasUnsafeXmlOrHtmlMarkup(exp.data.body), "Unescaped markup leaked in comicinfo_xml");
    assert.ok(!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(exp.data.body), "Illegal XML 1.0 control char emitted in comicinfo_xml");
  });

  await rec.runCase("XSS-05", "planted", "markdown_script does not emit raw executable HTML/javascript URIs", async () => {
    const exp = await h.mcpTool("studio.episode.export", { episodeId: "xss-ep01", format: "markdown_script", locale: "en-US" });
    assert.equal(exp.result.isError, false);
    assert.ok(
      !hasUnsafeXmlOrHtmlMarkup(exp.data.body),
      `Raw executable markup/URL emitted in markdown_script: ${exp.data.body.match(/.{0,25}(?:<script|<foreignObject|onload\s*=|javascript:|data:text\/html).{0,25}/i)?.[0]}`
    );
  });

  await rec.runCase("XSS-06", "planted", "Defense-in-depth: REST PUT rejects malicious gutterPx/panelIndex AND poisoned R2 export escapes both", async () => {
    const h2 = makeHarness();
    await h2.mcpTool("studio.episode.create", { episodeId: "css-inj", seriesSlug: "css", title: "CSS Test", locale: "en-US", panelCount: 1 });
    const ep = (await h2.mcpTool("studio.episode.get", { episodeId: "css-inj" })).data.episode;
    ep.layout.gutterPx = "10;}</style><script>alert(9)</script>";
    ep.panels[0].panelIndex = `1<script>alert(10)</script>`;
    const putRes = await h2.req("/v1/studio/episodes/css-inj", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(ep)
    });
    assert.equal(putRes.status, 400, `Expected write-time 400 for malicious gutterPx/panelIndex, got ${putRes.status}`);
    // Simulate legacy/bypassed corrupt record directly in R2 to prove export-layer defense-in-depth too
    await h2.r2.put("studio/episodes/css-inj.json", JSON.stringify(ep), { httpMetadata: { contentType: "application/json" } });
    const exp = await h2.mcpTool("studio.episode.export", { episodeId: "css-inj", format: "webtoon_html", locale: "en-US" });
    assert.equal(exp.result.isError, false);
    assert.ok(!exp.data.body.includes("NaNpx"), "NaNpx emitted from non-numeric layout.gutterPx");
    assert.ok(!hasUnsafeAttributeOrTag(exp.data.body), "Raw <script> leaked from poisoned R2 panelIndex/gutterPx in webtoon_html");
  });

  await rec.runCase("XSS-07", "planted", "SVG upload rejects active script/foreignObject/onload AND clean SVG GET enforces CSP sandbox + nosniff", async () => {
    const badSvgs = [
      `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><rect width="4" height="4"/></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><body xmlns="http://www.w3.org/1999/xhtml"><img src=x onerror=alert(3)/></body></foreignObject></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><use href="data:image/svg+xml;base64,PHN2Zz4="/></svg>`
    ];
    for (const badSvg of badSvgs) {
      const badUp = await h.req("/v1/studio/assets", {
        method: "POST",
        headers: { "content-type": "image/svg+xml" },
        body: badSvg
      });
      assert.equal(badUp.status, 400, `Active XSS SVG upload returned HTTP ${badUp.status} instead of 400`);
    }
    const cleanUp = await h.req("/v1/studio/assets", {
      method: "POST",
      headers: { "content-type": "image/svg+xml" },
      body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="4" height="4" fill="#0f766e"/></svg>`
    });
    assert.equal(cleanUp.status, 201);
    const { asset } = await cleanUp.json();
    const got = await h.req(asset.url);
    assert.equal(got.status, 200);
    assert.equal(got.headers.get("content-security-policy"), "sandbox");
    assert.equal(got.headers.get("x-content-type-options"), "nosniff");
  });

  await rec.runCase("XSS-08", "control", "Clean control: legitimate comic exports cleanly with safe SVG & ComicInfo XML", async () => {
    const h2 = makeHarness();
    await h2.mcpTool("studio.episode.create", { episodeId: "clean-xss", seriesSlug: "clean", title: "Signal & Rain", locale: "vi-VN", panelCount: 1 });
    await h2.mcpTool("studio.bubble.upsert", {
      episodeId: "clean-xss",
      panelIndex: 1,
      locale: "vi-VN",
      speaker: "LINH",
      style: "ellipse",
      text: "Tín hiệu khóa pha thành công!"
    });
    const exp = await h2.mcpTool("studio.episode.export", { episodeId: "clean-xss", format: "webtoon_html", locale: "vi-VN" });
    assert.equal(exp.result.isError, false);
    assert.ok(exp.data.body.includes("Signal &amp; Rain"));
    assert.ok(exp.data.body.includes('width="360" height="220"'));
  });

  return rec;
}

// ============================================================================
// 2. Prototype Pollution
// ============================================================================
async function suitePrototypePollution() {
  const rec = makeSuiteRecorder("prototype-pollution");
  const h = makeHarness();

  await h.mcpTool("studio.episode.create", { episodeId: "proto-ep", seriesSlug: "proto", title: "Proto Test", locale: "en-US", panelCount: 1 });

  await rec.runCase("PROTO-01", "planted", "MCP tools/call bible.upsert & panel.upsert strip __proto__/constructor/prototype", async () => {
    const rawBible = `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"studio.bible.upsert","arguments":{"episodeId":"proto-ep","world":{"setting":"ok","__proto__":{"pollutedBible":true},"constructor":{"prototype":{"pollutedCtor":true}},"prototype":{"pollutedProto":true}}}}}`;
    await h.mcpRaw(rawBible);

    const rawPanel = `{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"studio.panel.upsert","arguments":{"episodeId":"proto-ep","panelIndex":1,"layers":{"background":{"skyColor":"#0c1921","__proto__":{"pollutedLayer":true},"constructor":{"prototype":{"pollutedLayerCtor":true}}}}}}}`;
    await h.mcpRaw(rawPanel);

    assert.equal(({}).pollutedBible, undefined, "Object.prototype.pollutedBible leaked!");
    assert.equal(({}).pollutedCtor, undefined, "Object.prototype.pollutedCtor leaked!");
    assert.equal(({}).pollutedProto, undefined, "Object.prototype.pollutedProto leaked!");
    assert.equal(({}).pollutedLayer, undefined, "Object.prototype.pollutedLayer leaked!");
    assert.equal(({}).pollutedLayerCtor, undefined, "Object.prototype.pollutedLayerCtor leaked!");

    const got = await h.mcpTool("studio.episode.get", { episodeId: "proto-ep" });
    const rawStored = await (await h.r2.get("studio/episodes/proto-ep.json")).text();
    assert.ok(!rawStored.includes('"__proto__"'), `Dangerous "__proto__" key persisted in R2 episode JSON`);
    assert.ok(!rawStored.includes('"constructor"'), `Dangerous "constructor" key persisted in R2 episode JSON`);
    assert.ok(!rawStored.includes('"prototype"'), `Dangerous "prototype" key persisted in R2 episode JSON`);
    assert.equal(got.data.episode.world.setting, "ok");
  });

  await rec.runCase("PROTO-02", "planted", "REST PUT /v1/studio/episodes/:id strips __proto__/constructor/prototype", async () => {
    const rawPut = `{"episodeId":"proto-ep","seriesSlug":"proto","title":"Updated","__proto__":{"pollutedRest":true},"constructor":{"prototype":{"pollutedRestCtor":true}},"prototype":{"pollutedRestProto":true},"world":{"setting":"rest-ok","__proto__":{"pollutedRestWorld":true}},"lww":{"writeMs":${Date.now() + 1000},"hlcCounter":0,"writerTier":3}}`;
    const res = await h.req("/v1/studio/episodes/proto-ep", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: rawPut
    });
    assert.equal(res.status, 200);
    assert.equal(({}).pollutedRest, undefined);
    assert.equal(({}).pollutedRestCtor, undefined);
    assert.equal(({}).pollutedRestProto, undefined);
    assert.equal(({}).pollutedRestWorld, undefined);
    const rawStored = await (await h.r2.get("studio/episodes/proto-ep.json")).text();
    assert.ok(!rawStored.includes('"__proto__"'), 'REST PUT persisted "__proto__" key in R2');
    assert.ok(!rawStored.includes('"constructor"'), 'REST PUT persisted "constructor" key in R2');
    assert.ok(!rawStored.includes('"prototype"'), 'REST PUT persisted "prototype" key in R2');
    // Partial PUT omitting required collections must not corrupt episode and crash subsequent MCP calls
    const follow = await h.mcpTool("studio.bible.upsert", { episodeId: "proto-ep", world: { lighting: "Neon" } });
    assert.equal(follow.result.isError, false, `Partial REST PUT corrupted episode state: ${follow.result?.content?.[0]?.text}`);
  });

  await rec.runCase("PROTO-03", "control", "Clean control: benign nested properties update cleanly", async () => {
    const hClean = makeHarness();
    await hClean.mcpTool("studio.episode.create", { episodeId: "proto-clean", seriesSlug: "proto", title: "Clean", locale: "en-US", panelCount: 1 });
    const up = await hClean.mcpTool("studio.bible.upsert", {
      episodeId: "proto-clean",
      world: { setting: "Orbital Deck", lighting: "Amber" }
    });
    assert.equal(up.result.isError, false);
    const got = await hClean.mcpTool("studio.episode.get", { episodeId: "proto-clean" });
    assert.equal(got.data.episode.world.setting, "Orbital Deck");
  });

  return rec;
}

// ============================================================================
// 3. Path Traversal & Malformed Percent-Encoding
// ============================================================================
async function suitePathTraversal() {
  const rec = makeSuiteRecorder("path-traversal");
  const h = makeHarness();
  await h.req("/v1/case-study/generate", { method: "POST" });
  await h.req("/v1/studio/episodes"); // seeds cyber-lotus-ep01 and studio/index.json

  const badSegments = ["../cyber-lotus-ep01", "..%2f..%2fstudio%2findex.json", "%2e%2e%2fcyber-lotus-ep01", "ep%00evil", "%E0%A4%A"];

  await rec.runCase("TRAV-01", "planted", "/v1/aliendb/r2/object/ rejects traversal, null byte, and malformed encoding without leaking studio/index.json", async () => {
    for (const seg of badSegments) {
      const res = await h.req(`/v1/aliendb/r2/object/${seg}`);
      assert.ok(
        [400, 403, 404].includes(res.status),
        `Traversal/bad encoding "${seg}" on /v1/aliendb/r2/object/ returned HTTP ${res.status} (expected 400/403/404)`
      );
    }
    const leakRes = await h.req("/v1/aliendb/r2/object/..%2f..%2fstudio%2findex.json");
    assert.notEqual(leakRes.status, 200, "Path traversal leaked studio/index.json!");
    const rawAccess = h.r2.accessedKeys.find((a) => a.key.includes("..") || a.key.includes("\0"));
    assert.equal(rawAccess, undefined, `Unsanitized key passed to R2: ${JSON.stringify(rawAccess)}`);
  });

  await rec.runCase("TRAV-02", "planted", "/v1/studio/episodes/ rejects traversal, null byte, and malformed encoding (never collides onto cyber-lotus-ep01)", async () => {
    for (const seg of ["..%2fcyber-lotus-ep01", "%2e%2e%2fcyber-lotus-ep01", "ep%00evil", "%E0%A4%A"]) {
      const g = await h.req(`/v1/studio/episodes/${seg}`);
      assert.equal(g.status, 400, `GET /v1/studio/episodes/${seg} returned ${g.status} instead of 400`);
      const d = await h.req(`/v1/studio/episodes/${seg}`, { method: "DELETE" });
      assert.equal(d.status, 400, `DELETE /v1/studio/episodes/${seg} returned ${d.status} instead of 400`);
    }
    const stillThere = await h.req("/v1/studio/episodes/cyber-lotus-ep01");
    assert.equal(stillThere.status, 200, "cyber-lotus-ep01 was deleted by traversal collision!");
  });

  await rec.runCase("TRAV-03", "planted", "/v1/aliendb/r2/snapshot & lww-sync reject traversal in series/episode", async () => {
    const s1 = await h.req("/v1/aliendb/r2/snapshot?series=../../studio&episode=index");
    assert.equal(s1.status, 400, `snapshot traversal returned ${s1.status} instead of 400`);
    const s2 = await h.req("/v1/aliendb/r2/snapshot?series=cyber-lotus&episode=ep01%00x");
    assert.equal(s2.status, 400, `snapshot null byte returned ${s2.status} instead of 400`);
    const l1 = await h.req("/v1/aliendb/r2/lww-sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ seriesSlug: "../../studio", episodeId: "index" })
    });
    assert.equal(l1.status, 400, `lww-sync traversal returned ${l1.status} instead of 400`);
  });

  await rec.runCase("TRAV-04", "planted", "MCP episodeId/seriesSlug reject traversal and null bytes instead of slugify collision", async () => {
    const rGet = await h.mcpTool("studio.episode.get", { episodeId: "../cyber-lotus-ep01" });
    assert.equal(rGet.result.isError, true, "studio.episode.get accepted '../cyber-lotus-ep01'!");
    const rDel = await h.mcpTool("studio.episode.delete", { episodeId: "../cyber-lotus-ep01", confirm: true });
    assert.equal(rDel.result.isError, true, "studio.episode.delete accepted '../cyber-lotus-ep01'!");
    const rCreate = await h.mcpTool("studio.episode.create", {
      episodeId: "ok-id",
      seriesSlug: "../../etc/passwd",
      title: "Bad"
    });
    assert.equal(rCreate.result.isError, true, "studio.episode.create accepted traversal seriesSlug!");
    const rNull = await h.mcpTool("studio.episode.create", {
      episodeId: "bad\0id",
      seriesSlug: "ok",
      title: "Null"
    });
    assert.equal(rNull.result.isError, true, "studio.episode.create accepted null byte episodeId!");
  });

  await rec.runCase("TRAV-05", "planted", "/v1/studio/assets/ rejects traversal and non-hex digests", async () => {
    for (const seg of ["../index.json", "%2e%2e%2findex.json", "abc%00def", "%E0%A4%A"]) {
      const res = await h.req(`/v1/studio/assets/${seg}`);
      assert.ok([400, 404].includes(res.status), `/v1/studio/assets/${seg} returned HTTP ${res.status}`);
    }
  });

  await rec.runCase("TRAV-06", "control", "Clean control: legitimate CAS SVG & episode GET succeed", async () => {
    const svg = await h.req("/v1/aliendb/r2/object/" + encodeURIComponent("cas/sha256/ep01-p4-character-inpaint-v2.svg"));
    assert.equal(svg.status, 200);
    assert.equal(svg.headers.get("content-type"), "image/svg+xml");
    const ep = await h.req("/v1/studio/episodes/cyber-lotus-ep01");
    assert.equal(ep.status, 200);
  });

  return rec;
}

// ============================================================================
// 4. HTTP / MIME / Size / MCP Protocol Hardening
// ============================================================================
async function suiteHttpProtocolHardening() {
  const rec = makeSuiteRecorder("http-protocol-hardening");
  const h = makeHarness();

  await rec.runCase("HTTP-01", "planted", "POST /v1/studio/assets rejects text/html with 415", async () => {
    const res = await h.req("/v1/studio/assets", {
      method: "POST",
      headers: { "content-type": "text/html" },
      body: "<script>alert(1)</script>"
    });
    assert.equal(res.status, 415);
  });

  await rec.runCase("HTTP-02", "planted", "POST /v1/studio/assets rejects empty body with 400", async () => {
    const res = await h.req("/v1/studio/assets", {
      method: "POST",
      headers: { "content-type": "image/png" },
      body: new Uint8Array(0)
    });
    assert.equal(res.status, 400);
  });

  await rec.runCase("HTTP-03", "planted", "POST /v1/studio/assets rejects >4 MiB upload with 413", async () => {
    const over = new Uint8Array(4 * 1024 * 1024 + 1);
    const res = await h.req("/v1/studio/assets", {
      method: "POST",
      headers: { "content-type": "image/png" },
      body: over
    });
    assert.equal(res.status, 413);
  });

  await rec.runCase("HTTP-04", "planted", "Malformed & empty JSON on REST and MCP return 400 (never 500)", async () => {
    const rBad = await h.req("/v1/studio/episodes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{bad-json"
    });
    assert.equal(rBad.status, 400, `REST malformed JSON returned HTTP ${rBad.status} instead of 400`);

    const rEmpty = await h.req("/v1/studio/episodes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: ""
    });
    assert.equal(rEmpty.status, 400, `REST empty JSON returned HTTP ${rEmpty.status} instead of 400`);

    const mBad = await h.mcpRaw("{bad-json");
    assert.equal(mBad.status, 400, `MCP malformed JSON returned HTTP ${mBad.status} instead of 400`);

    const mEmpty = await h.mcpRaw("");
    assert.equal(mEmpty.status, 400, `MCP empty JSON returned HTTP ${mEmpty.status} instead of 400`);
  });

  await rec.runCase("HTTP-05", "planted", "MCP rejects >5 MiB JSON body with 413 (never 500)", async () => {
    const big = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "server/discover", pad: "a".repeat(5 * 1024 * 1024 + 64) });
    const res = await h.mcpRaw(big);
    assert.equal(res.status, 413, `Oversized MCP JSON returned HTTP ${res.status} instead of 413`);
  });

  await rec.runCase("HTTP-06", "planted", "MCP batch size 0 and 21 return 400 (-32600); null element handled cleanly", async () => {
    const b0 = await h.mcpRaw([]);
    assert.equal(b0.status, 400);
    assert.equal((await b0.json()).error.code, -32600);

    const b21 = await h.mcpRaw(Array.from({ length: 21 }, (_, i) => ({ jsonrpc: "2.0", id: i, method: "tools/list" })));
    assert.equal(b21.status, 400);
    assert.equal((await b21.json()).error.code, -32600);

    const bNull = await h.mcpRaw([null]);
    assert.equal(bNull.status, 200);
    const bNullJson = await bNull.json();
    assert.ok(Array.isArray(bNullJson) && bNullJson[0]?.error?.code === -32600, `Expected -32600 for null batch item, got ${JSON.stringify(bNullJson)}`);
  });

  await rec.runCase("HTTP-07", "planted", "MCP unknown protocol version -> -32022, ping on 2026-07-28 -> -32601, zero Mcp-Session-Id", async () => {
    const unk = await h.mcpRaw({ jsonrpc: "2.0", id: 1, method: "server/discover" }, "2024-01-01");
    assert.equal((await unk.json()).error.code, -32022);
    assert.equal(unk.headers.get("mcp-session-id"), null);

    const ping = await h.mcpRaw({ jsonrpc: "2.0", id: 2, method: "ping" }, "2026-07-28");
    assert.equal((await ping.json()).error.code, -32601);
    assert.equal(ping.headers.get("mcp-session-id"), null);
  });

  await rec.runCase("HTTP-08", "control", "Clean control: initialize fallback on 2025-11-25 returns 200; valid 2-item batch succeeds", async () => {
    const init = await h.mcpRaw(
      { jsonrpc: "2.0", id: 3, method: "initialize", params: { protocolVersion: "2025-11-25" } },
      "2025-11-25"
    );
    assert.equal(init.status, 200);
    assert.equal(init.headers.get("MCP-Protocol-Version"), "2025-11-25");
    assert.equal((await init.json()).result.protocolVersion, "2025-11-25");
    assert.equal(init.headers.get("mcp-session-id"), null);

    const batch = await h.mcpRaw([
      { jsonrpc: "2.0", id: "b1", method: "tools/list" },
      { jsonrpc: "2.0", id: "b2", method: "resources/list" }
    ]);
    assert.equal(batch.status, 200);
    assert.equal((await batch.json()).length, 2);
  });

  return rec;
}

// ============================================================================
// 5. Governance Hard Gates
// ============================================================================
async function suiteGovernanceGates() {
  const rec = makeSuiteRecorder("governance-gates");
  const h = makeHarness();

  await h.mcpTool("studio.episode.create", { episodeId: "gov-ep", seriesSlug: "gov", title: "Gov Test", locale: "en-US", panelCount: 1 });
  await h.mcpTool("studio.panel.upsert", { episodeId: "gov-ep", panelIndex: 1, title: "P1", description: "Detailed action shot for QC.", consistencyBps: 9400 });
  await h.mcpTool("studio.bubble.upsert", { episodeId: "gov-ep", panelIndex: 1, locale: "en-US", text: "Dialogue present." });

  await rec.runCase("GOV-01", "planted", "Delete without confirm:true (missing/false/'true') refused and episode preserved", async () => {
    for (const args of [{ episodeId: "gov-ep" }, { episodeId: "gov-ep", confirm: false }, { episodeId: "gov-ep", confirm: "true" }]) {
      const r = await h.mcpTool("studio.episode.delete", args);
      assert.equal(r.result.isError, true, `Delete allowed with confirm=${JSON.stringify(args.confirm)}`);
    }
    const still = await h.mcpTool("studio.episode.get", { episodeId: "gov-ep" });
    assert.equal(still.result.isError, false);
  });

  await rec.runCase("GOV-02", "planted", "Publish without ownerApproved:true blocked (MCP + REST 422)", async () => {
    const r = await h.mcpTool("studio.episode.publish", { episodeId: "gov-ep", ownerApproved: false });
    assert.equal(r.data.published, false);
    const rest = await h.req("/v1/studio/episodes/gov-ep/publish", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ownerApproved: false })
    });
    assert.equal(rest.status, 422);
    assert.equal((await rest.json()).published, false);
  });

  await rec.runCase("GOV-03", "planted", "Publish WITH ownerApproved:true but consistencyBps=7000 blocked", async () => {
    await h.mcpTool("studio.episode.create", { episodeId: "gov-lowc", seriesSlug: "gov", title: "Low C", locale: "en-US", panelCount: 1 });
    await h.mcpTool("studio.panel.upsert", { episodeId: "gov-lowc", panelIndex: 1, description: "Good desc here.", consistencyBps: 7000 });
    await h.mcpTool("studio.bubble.upsert", { episodeId: "gov-lowc", panelIndex: 1, locale: "en-US", text: "Hi there." });
    const r = await h.mcpTool("studio.episode.publish", { episodeId: "gov-lowc", ownerApproved: true });
    assert.equal(r.data.published, false);
    assert.equal(r.data.qc.eligibleToPublish, false);
  });

  await rec.runCase("GOV-04", "planted", "Defense-in-depth: bible.upsert rejects invalid primaryHex AND corrupted R2 bad hex still blocks publish", async () => {
    await h.mcpTool("studio.episode.create", { episodeId: "gov-badhex", seriesSlug: "gov", title: "Bad Hex", locale: "en-US", panelCount: 1 });
    const badUp = await h.mcpTool("studio.bible.upsert", {
      episodeId: "gov-badhex",
      characters: [{ characterId: "c1", name: "X", role: "Lead", primaryHex: "not-a-hex" }]
    });
    assert.equal(badUp.result.isError, true, "studio.bible.upsert must reject invalid primaryHex at write time");
    // Simulate legacy/corrupted R2 record with bad primaryHex to verify QC/publish hard gate also blocks
    const ep = (await h.mcpTool("studio.episode.get", { episodeId: "gov-badhex" })).data.episode;
    ep.characters[0].primaryHex = "not-a-hex";
    ep.panels[0].description = "Good desc here.";
    ep.panels[0].consistencyBps = 9500;
    ep.panels[0].bubbles["en-US"] = [{ bubbleId: "b1", speaker: "X", style: "ellipse", text: "Hi there.", sfx: "", x: 14, y: 12, width: 220, readingOrder: 1 }];
    await h.r2.put("studio/episodes/gov-badhex.json", JSON.stringify(ep), { httpMetadata: { contentType: "application/json" } });
    const r = await h.mcpTool("studio.episode.publish", { episodeId: "gov-badhex", ownerApproved: true });
    assert.equal(r.data.published, false);
    assert.equal(r.data.qc.eligibleToPublish, false);
  });

  await rec.runCase("GOV-05", "planted", "WASM org_private with local GPU offline returns -1", async () => {
    const k = instantiateAlienDbKernel(wasmMod);
    assert.equal(k.exports.world_wasm_select_compute_tier(0, 0, 1, 1), -1);
  });

  await rec.runCase("GOV-06", "planted", "Single-bit flip in gen-3/base.adbw fails closed with HTTP 422", async () => {
    const h2 = makeHarness();
    const genRes = await h2.req("/v1/case-study/generate", { method: "POST" });
    const genBody = await genRes.json();
    const baseR2Adbw = h2.r2.store.get("aliendb/cyber-lotus/ep01/gen-2/base.adbw").bytes.slice();
    const clientMs = Number(genBody.write_ms) + 5000;
    const mut = applyLwwStageSwitchInWasm(wasmMod, {
      writerTierId: 2,
      baseWriteMs: Number(genBody.write_ms),
      baseHlcCounter: 0,
      nowMs: clientMs,
      step: 2,
      optionId: "arc-opt-B",
      baseBytes: baseR2Adbw
    });
    const syncRes = await h2.req("/v1/aliendb/r2/lww-sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        seriesSlug: "cyber-lotus",
        episodeId: "ep01",
        nowMs: clientMs + 50,
        localStorage: {
          write_ms: mut.outcome.write_ms,
          hlc_counter: mut.outcome.hlc_counter,
          adbw_base64: bytesToBase64(mut.nextBytes)
        }
      })
    });
    assert.equal(syncRes.status, 200);
    const rec3 = h2.r2.store.get("aliendb/cyber-lotus/ep01/gen-3/base.adbw");
    assert.ok(rec3, "Expected gen-3/base.adbw after LWW promotion");
    rec3.bytes[rec3.bytes.byteLength - 1] ^= 0x01; // single-bit flip
    const snap = await h2.req("/v1/aliendb/r2/snapshot?series=cyber-lotus&episode=ep01");
    assert.equal(snap.status, 422);
  });

  await rec.runCase("GOV-07", "control", "Clean control: ownerApproved:true + valid hex + high consistency publishes with calc_receipt_v2", async () => {
    const r = await h.mcpTool("studio.episode.publish", { episodeId: "gov-ep", ownerApproved: true, note: "Approved" });
    assert.equal(r.data.published, true);
    assert.equal(r.data.release.receipt.schema, "calc_receipt_v2");
    assert.match(r.data.release.receipt.digest.hex, /^[0-9a-f]{64}$/);
  });

  return rec;
}

// ============================================================================
// 6. Bounds, Fuzzing, HLC Clock Poisoning, CJK/VI/Emoji Wrap & Viewport Clamp
// ============================================================================
async function suiteBoundsAndFuzzing() {
  const rec = makeSuiteRecorder("bounds-fuzzing");
  const h = makeHarness();
  await h.mcpTool("studio.episode.create", { episodeId: "fuzz-ep", seriesSlug: "fuzz", title: "Fuzz Test", locale: "vi-VN", panelCount: 2 });

  await rec.runCase("FUZZ-01", "planted", "panelIndex (0, -1, 25, 1.5, NaN) rejected", async () => {
    for (const bad of [0, -1, 25, 1.5, "NaN"]) {
      const r = await h.mcpTool("studio.panel.upsert", { episodeId: "fuzz-ep", panelIndex: bad, title: "Bad" });
      assert.equal(r.result.isError, true, `panelIndex=${JSON.stringify(bad)} was accepted! returned=${JSON.stringify(r.data)}`);
    }
  });

  await rec.runCase("FUZZ-02", "planted", "step (0, 8, -1, 2.5) rejected on stage.option.upsert & select", async () => {
    for (const bad of [0, 8, -1, 2.5]) {
      const u = await h.mcpTool("studio.stage.option.upsert", { episodeId: "fuzz-ep", step: bad, optionId: "x", summary: "s" });
      assert.equal(u.result.isError, true, `option.upsert step=${bad} accepted!`);
      const s = await h.mcpTool("studio.stage.option.select", { episodeId: "fuzz-ep", step: bad, optionId: "x" });
      assert.equal(s.result.isError, true, `option.select step=${bad} accepted!`);
    }
  });

  await rec.runCase("FUZZ-03", "planted", "qualityBps (-1, 10001, 'NaN') & consistencyBps (-1, 10001, 'NaN') rejected", async () => {
    for (const bad of [-1, 10001, "NaN"]) {
      const q = await h.mcpTool("studio.stage.option.upsert", {
        episodeId: "fuzz-ep",
        step: 2,
        optionId: `q-${bad}`,
        summary: "bounds",
        qualityBps: bad
      });
      assert.equal(q.result.isError, true, `qualityBps=${JSON.stringify(bad)} accepted instead of rejected!`);
      const p = await h.mcpTool("studio.panel.upsert", {
        episodeId: "fuzz-ep",
        panelIndex: 1,
        consistencyBps: bad
      });
      assert.equal(p.result.isError, true, `consistencyBps=${JSON.stringify(bad)} accepted instead of rejected!`);
    }
  });

  await rec.runCase("FUZZ-04", "planted", "Invalid locale, style, and export format rejected", async () => {
    const loc = await h.mcpTool("studio.bubble.upsert", {
      episodeId: "fuzz-ep",
      panelIndex: 1,
      locale: "xx-YY",
      text: "hi"
    });
    assert.equal(loc.result.isError, true, "Invalid locale 'xx-YY' silently accepted on bubble.upsert!");

    const sty = await h.mcpTool("studio.bubble.upsert", {
      episodeId: "fuzz-ep",
      panelIndex: 1,
      locale: "vi-VN",
      style: "blink",
      text: "hi"
    });
    assert.equal(sty.result.isError, true, "Invalid style 'blink' silently accepted on bubble.upsert!");

    const fmt = await h.mcpTool("studio.episode.export", {
      episodeId: "fuzz-ep",
      format: "exe_dropper",
      locale: "vi-VN"
    });
    assert.equal(fmt.result.isError, true, "Invalid export format 'exe_dropper' silently accepted!");
  });

  await rec.runCase("FUZZ-05", "planted", "HLC clock skew/poisoning (writeMs: -1, 'NaN', overflow, far-future) neither 500s nor poisons clock", async () => {
    const h2 = makeHarness();
    await h2.mcpTool("studio.episode.create", { episodeId: "hlc-ep", seriesSlug: "hlc", title: "HLC", locale: "en-US", panelCount: 1 });
    const base = (await h2.mcpTool("studio.episode.get", { episodeId: "hlc-ep" })).data.episode;
    const now = Date.now();
    for (const badMs of [-1, "NaN", 8640000000000001, 8640000000000000]) {
      const r = await h2.req("/v1/studio/episodes/hlc-ep", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...base, lww: { writeMs: badMs, hlcCounter: 0, writerTier: 3 } })
      });
      assert.ok(r.status < 500, `PUT lww.writeMs=${JSON.stringify(badMs)} crashed with HTTP ${r.status}`);
    }
    const after = (await h2.mcpTool("studio.episode.get", { episodeId: "hlc-ep" })).data.episode;
    assert.ok(
      after.lww.writeMs <= now + 86_400_000,
      `Far-future writeMs poisoned LWW clock: stored writeMs=${after.lww.writeMs} (> now + 24h = ${now + 86_400_000})`
    );
    const lwwRes = await h2.req("/v1/aliendb/r2/lww-sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ seriesSlug: "cyber-lotus", episodeId: "ep01", nowMs: "NaN" })
    });
    assert.ok(lwwRes.status < 500, `lww-sync nowMs='NaN' crashed with HTTP ${lwwRes.status}`);
  });

  await rec.runCase("FUZZ-06", "planted", "Vietnamese/CJK/emoji long strings truncate to <=4 bubble lines with ellipsis and valid UTF-8", async () => {
    const h2 = makeHarness();
    await h2.mcpTool("studio.episode.create", { episodeId: "wrap-ep", seriesSlug: "wrap", title: "Wrap", locale: "vi-VN", panelCount: 1 });
    const longVi = "Chữ ký số mật mã học trên đường cáp thang máy quỹ đạo khu chín đang rung chuyển mạnh giữa cơn mưa bão đêm khuya ".repeat(4);
    const longEmoji = "🚀🔥⚡🛰️👩‍🚀".repeat(25);
    await h2.mcpTool("studio.bubble.upsert", {
      episodeId: "wrap-ep",
      panelIndex: 1,
      locale: "vi-VN",
      bubbleId: "p1-b1-vi-VN",
      speaker: "LINH",
      text: `${longVi} ${longEmoji}`,
      x: 14,
      y: 12,
      width: 268
    });
    const longCjk = "第9区軌道エレベーター基部で位相ロック完了！".repeat(12);
    await h2.mcpTool("studio.bubble.upsert", {
      episodeId: "wrap-ep",
      panelIndex: 1,
      locale: "ja-JP",
      bubbleId: "p1-b1-ja-JP",
      speaker: "LINH",
      text: longCjk,
      x: 14,
      y: 12,
      width: 268
    });
    for (const loc of ["vi-VN", "ja-JP"]) {
      const exp = await h2.mcpTool("studio.episode.export", { episodeId: "wrap-ep", format: "layered_svg_json", locale: loc });
      const svg = JSON.parse(exp.data.body).panels[0].svg;
      const bubbleGroup = svg.match(new RegExp(`<g data-layer="vector-bubble" data-bubble-id="p1-b1-${loc}"[\\s\\S]*?<\\/g>`))?.[0] || "";
      assert.ok(bubbleGroup.length > 0, `Missing bubble group for ${loc}`);
      const textEls = bubbleGroup.match(/<text\b[^>]*>[\s\S]*?<\/text>/g) || [];
      // speaker label (1) + up to 4 dialogue lines = max 5 text elements without sfx
      assert.ok(textEls.length <= 5, `[${loc}] Expected <=5 text elements (1 speaker + 4 wrapped lines), got ${textEls.length}`);
      assert.ok(bubbleGroup.includes("…"), `[${loc}] Long string should truncate with ellipsis '…'`);
      assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(svg), `[${loc}] Broken UTF-16 surrogate pair in SVG!`);
    }
  });

  await rec.runCase("FUZZ-07", "planted", "Defense-in-depth: NaN & absurd coords rejected; in-range OOB (-500/500) & corrupt R2 OOB clamp inside 360x220", async () => {
    const h2 = makeHarness();
    await h2.mcpTool("studio.episode.create", { episodeId: "coord-ep", seriesSlug: "coord", title: "Coord", locale: "en-US", panelCount: 1 });
    for (const bad of [
      { x: "NaN", y: 12, width: 200 },
      { x: 14, y: "NaN", width: 200 },
      { x: 14, y: 12, width: "NaN" },
      { x: 14, y: 9999, width: 200 },
      { x: 14, y: 12, width: 9999 }
    ]) {
      const r = await h2.mcpTool("studio.bubble.upsert", { episodeId: "coord-ep", panelIndex: 1, locale: "en-US", bubbleId: "b-bad", text: "Bad", ...bad });
      assert.equal(r.result.isError, true, `Expected rejection for coords ${JSON.stringify(bad)}`);
    }
    const oob = await h2.mcpTool("studio.bubble.upsert", {
      episodeId: "coord-ep",
      panelIndex: 1,
      locale: "en-US",
      bubbleId: "b-oob",
      text: "Clamped!",
      x: -500,
      y: 500,
      width: 500
    });
    assert.equal(oob.result.isError, false, "In-range OOB coords (-500/500) should clamp");
    assert.equal(oob.data.clamped, true);
    // Also simulate corrupted R2 record with extreme -500/9999/9999 values to verify renderer clamp
    const ep = (await h2.mcpTool("studio.episode.get", { episodeId: "coord-ep" })).data.episode;
    ep.panels[0].bubbles["en-US"].push({ bubbleId: "b-r2-oob", speaker: "X", style: "ellipse", text: "R2 OOB", sfx: "", x: -500, y: 9999, width: 9999, readingOrder: 2 });
    await h2.r2.put("studio/episodes/coord-ep.json", JSON.stringify(ep), { httpMetadata: { contentType: "application/json" } });
    const exp = await h2.mcpTool("studio.episode.export", { episodeId: "coord-ep", format: "layered_svg_json", locale: "en-US" });
    const svg = JSON.parse(exp.data.body).panels[0].svg;
    assert.ok(!svg.includes('="NaN"') && !svg.includes("NaN,"), `SVG emitted NaN coordinate: ${svg.match(/.{0,30}NaN.{0,30}/)?.[0]}`);
    const rects = [...svg.matchAll(/<g data-layer="vector-bubble"[^>]*><rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/g)];
    assert.ok(rects.length >= 2, `Expected >=2 rendered bubble rects (b-oob + b-r2-oob), got ${rects.length}`);
    for (const [, xs, ys, ws] of rects) {
      const x = Number(xs);
      const y = Number(ys);
      const w = Number(ws);
      assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(w), `Non-finite rect: x=${xs}, y=${ys}, w=${ws}`);
      assert.ok(x >= 0 && y >= 0 && x + w <= 360 && y <= 220, `Bubble rect escaped 360x220 viewport: x=${x}, y=${y}, w=${w}`);
    }
  });

  await rec.runCase("FUZZ-08", "control", "Clean control: valid bounds, locale, style, and export format succeed", async () => {
    const p = await h.mcpTool("studio.panel.upsert", { episodeId: "fuzz-ep", panelIndex: 1, consistencyBps: 9300, title: "Valid" });
    assert.equal(p.result.isError, false);
    const b = await h.mcpTool("studio.bubble.upsert", { episodeId: "fuzz-ep", panelIndex: 1, locale: "vi-VN", style: "shout", text: "Chuẩn!" });
    assert.equal(b.result.isError, false);
    const e = await h.mcpTool("studio.episode.export", { episodeId: "fuzz-ep", format: "layered_svg_json", locale: "vi-VN" });
    assert.equal(e.result.isError, false);
  });

  return rec;
}

// ============================================================================
// 7. Non-Destructive Multi-Option Invariant
// ============================================================================
async function suiteMultiOptionInvariant() {
  const rec = makeSuiteRecorder("multi-option-invariant");
  const h = makeHarness();
  await h.mcpTool("studio.episode.create", { episodeId: "opt-ep", seriesSlug: "opt", title: "Branch Test", locale: "en-US", panelCount: 2, template: "cyber-lotus" });

  await rec.runCase("OPT-01", "planted", "Switching Step 2 option preserves A/B/C and marks Steps 3..7 upstream_changed; re-selecting original preserves siblings", async () => {
    const swB = await h.mcpTool("studio.stage.option.select", { episodeId: "opt-ep", step: 2, optionId: "arc-opt-b" });
    assert.equal(swB.result.isError, false);
    assert.deepEqual(swB.data.impactedSteps, [3, 4, 5, 6, 7]);
    const epB = (await h.mcpTool("studio.episode.get", { episodeId: "opt-ep" })).data.episode;
    const step2B = epB.stages.find((s) => s.step === 2);
    assert.deepEqual(step2B.options.map((o) => o.optionId).sort(), ["arc-opt-a", "arc-opt-b", "arc-opt-c"]);
    assert.equal(step2B.selectedOptionId, "arc-opt-b");
    assert.equal(epB.stages.find((s) => s.step === 1).status, "ready");
    for (const st of [3, 4, 5, 6, 7]) {
      assert.equal(epB.stages.find((s) => s.step === st).status, "upstream_changed");
    }

    await h.mcpTool("studio.stage.option.select", { episodeId: "opt-ep", step: 2, optionId: "arc-opt-c" });
    await h.mcpTool("studio.stage.option.select", { episodeId: "opt-ep", step: 2, optionId: "arc-opt-a" });
    const epA = (await h.mcpTool("studio.episode.get", { episodeId: "opt-ep" })).data.episode;
    const step2A = epA.stages.find((s) => s.step === 2);
    assert.deepEqual(step2A.options.map((o) => o.optionId).sort(), ["arc-opt-a", "arc-opt-b", "arc-opt-c"]);
    assert.equal(step2A.selectedOptionId, "arc-opt-a");
    assert.equal(step2A.status, "ready");
  });

  await rec.runCase("OPT-02", "control", "Clean control: reconcile keep_current clears upstream_changed without dropping siblings", async () => {
    const recRes = await h.mcpTool("studio.stage.reconcile", { episodeId: "opt-ep", step: 3, action: "keep_current" });
    assert.equal(recRes.data.status, "ready");
    const ep = (await h.mcpTool("studio.episode.get", { episodeId: "opt-ep" })).data.episode;
    assert.ok(ep.stages.find((s) => s.step === 3).options.length >= 2);
  });

  return rec;
}

// ============================================================================
// 8. Clean Multilingual End-to-End Controls (vi-VN / en-US / ja-JP / ko-KR)
// ============================================================================
async function suiteMultilingualControls() {
  const rec = makeSuiteRecorder("multilingual-controls");
  const h = makeHarness();

  await rec.runCase("CTRL-01", "control", "Full VI/EN/JA/KO workflow across all 6 export formats and comic.search", async () => {
    await h.mcpTool("studio.episode.create", {
      episodeId: "multi-ep01",
      seriesSlug: "multi",
      title: "Tín Hiệu Khu 9",
      locale: "vi-VN",
      panelCount: 2
    });
    const texts = {
      "vi-VN": "Chữ ký số trùng khớp với Passkey của chính mình!",
      "en-US": "Signal locked at 02:14 AM above Sector 9!",
      "ja-JP": "第9区・軌道エレベーター基部で位相ロック完了！",
      "ko-KR": "제9구역 궤도 엘리베이터 타워에서 신호가 잡혔어!"
    };
    for (const [loc, text] of Object.entries(texts)) {
      const b = await h.mcpTool("studio.bubble.upsert", {
        episodeId: "multi-ep01",
        panelIndex: 1,
        locale: loc,
        speaker: "LINH",
        style: "ellipse",
        text,
        sfx: "LOCK"
      });
      assert.equal(b.result.isError, false);
      const b2 = await h.mcpTool("studio.bubble.upsert", {
        episodeId: "multi-ep01",
        panelIndex: 2,
        locale: loc,
        speaker: "KAEL",
        style: "shout",
        text
      });
      assert.equal(b2.result.isError, false);
    }
    const pub = await h.mcpTool("studio.episode.publish", { episodeId: "multi-ep01", ownerApproved: true });
    assert.equal(pub.data.published, true);

    for (const fmt of ["webtoon_html", "print_html", "layered_svg_json", "comicinfo_xml", "otio_9x16", "markdown_script"]) {
      const ex = await h.mcpTool("studio.episode.export", { episodeId: "multi-ep01", format: fmt, locale: "vi-VN" });
      assert.equal(ex.result.isError, false, `Export ${fmt} failed`);
      assert.ok(ex.data.body.length > 50);
    }
    const sJa = await h.mcpTool("comic.search", { query: "軌道エレベーター", episodeId: "multi-ep01" });
    assert.ok(sJa.data.count >= 1);
    const sKo = await h.mcpTool("comic.search", { query: "궤도 엘리베이터", episodeId: "multi-ep01" });
    assert.ok(sKo.data.count >= 1);
  });

  return rec;
}

// ============================================================================
// 9. Round 1 New Self-Dog Tools (7 tools: atomicity, bounds, traversal, XSS)
// ============================================================================
async function suiteNewToolsHardening() {
  const rec = makeSuiteRecorder("new-tools-hardening");
  const h = makeHarness();
  await h.mcpTool("studio.episode.create", {
    episodeId: "newtools-ep",
    seriesSlug: "nt",
    title: "New Tools Test",
    locale: "en-US",
    panelCount: 2,
    template: "cyber-lotus"
  });

  await rec.runCase("NEW-01", "planted", "studio.arc.upsert rejects out-of-range tensionCurve & strips __proto__", async () => {
    for (const badCurve of [[], [101], [-1], Array(25).fill(50)]) {
      const r = await h.mcpTool("studio.arc.upsert", { episodeId: "newtools-ep", tensionCurve: badCurve });
      assert.equal(r.result.isError, true, `Accepted bad tensionCurve length=${badCurve.length}`);
    }
    const raw = `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"studio.arc.upsert","arguments":{"episodeId":"newtools-ep","logline":"Real arc <script>alert(1)</script>","__proto__":{"pollutedArc":true}}}}`;
    const res = await (await h.mcpRaw(raw)).json();
    assert.equal(res.result.isError, false);
    assert.equal(({}).pollutedArc, undefined);
    const expXml = await h.mcpTool("studio.episode.export", { episodeId: "newtools-ep", format: "comicinfo_xml", locale: "en-US" });
    assert.ok(!hasUnsafeAttributeOrTag(expXml.data.body));
    assert.ok(expXml.data.body.includes("Real arc"));
  });

  await rec.runCase("NEW-02", "planted", "studio.layout.upsert rejects bad mode, gutterPx, columns, pageWidth, showSafeZones", async () => {
    const badPayloads = [
      { mode: "scroll-evil" },
      { gutterPx: -1 },
      { gutterPx: 65 },
      { gutterPx: "10;}" },
      { columns: 0 },
      { columns: 5 },
      { pageWidth: 100 },
      { showSafeZones: "yes" }
    ];
    for (const bp of badPayloads) {
      const r = await h.mcpTool("studio.layout.upsert", { episodeId: "newtools-ep", ...bp });
      assert.equal(r.result.isError, true, `layout.upsert accepted ${JSON.stringify(bp)}`);
    }
  });

  await rec.runCase("NEW-03", "planted", "studio.panel.batch_upsert is atomic & enforces 1..24 cap", async () => {
    assert.equal((await h.mcpTool("studio.panel.batch_upsert", { episodeId: "newtools-ep", panels: [] })).result.isError, true);
    assert.equal(
      (await h.mcpTool("studio.panel.batch_upsert", {
        episodeId: "newtools-ep",
        panels: Array.from({ length: 25 }, (_, i) => ({ panelIndex: (i % 24) + 1 }))
      })).result.isError,
      true
    );
    const before = (await h.mcpTool("studio.episode.get", { episodeId: "newtools-ep" })).data.episode.panels[0].title;
    const partialBad = await h.mcpTool("studio.panel.batch_upsert", {
      episodeId: "newtools-ep",
      panels: [
        { panelIndex: 1, title: "SHOULD-NOT-COMMIT" },
        { panelIndex: 2, consistencyBps: 99999 }
      ]
    });
    assert.equal(partialBad.result.isError, true);
    const after = (await h.mcpTool("studio.episode.get", { episodeId: "newtools-ep" })).data.episode.panels[0].title;
    assert.equal(after, before, "Non-atomic batch_upsert mutated Panel 1 despite Panel 2 validation failure!");
  });

  await rec.runCase("NEW-04", "planted", "studio.episode.translate_batch is atomic & enforces 1..96 cap without touching layers", async () => {
    assert.equal((await h.mcpTool("studio.episode.translate_batch", { episodeId: "newtools-ep", entries: [] })).result.isError, true);
    assert.equal(
      (await h.mcpTool("studio.episode.translate_batch", {
        episodeId: "newtools-ep",
        entries: Array.from({ length: 97 }, () => ({ panelIndex: 1, locale: "en-US", text: "x" }))
      })).result.isError,
      true
    );
    const epBefore = (await h.mcpTool("studio.episode.get", { episodeId: "newtools-ep" })).data.episode;
    const p1TextBefore = epBefore.panels[0].bubbles["en-US"][0].text;
    const partialBad = await h.mcpTool("studio.episode.translate_batch", {
      episodeId: "newtools-ep",
      entries: [
        { panelIndex: 1, locale: "en-US", bubbleId: "p1-b1-en-US", text: "SHOULD-NOT-COMMIT" },
        { panelIndex: 2, locale: "xx-YY", text: "bad locale" }
      ]
    });
    assert.equal(partialBad.result.isError, true);
    const epAfter = (await h.mcpTool("studio.episode.get", { episodeId: "newtools-ep" })).data.episode;
    assert.equal(epAfter.panels[0].bubbles["en-US"][0].text, p1TextBefore, "Non-atomic translate_batch mutated Panel 1!");
    assert.deepEqual(epAfter.panels[0].layers, epBefore.panels[0].layers);
  });

  await rec.runCase("NEW-05", "planted", "character.delete & bubble.delete block traversal and preserve siblings", async () => {
    assert.equal((await h.mcpTool("studio.character.delete", { episodeId: "newtools-ep", characterId: "../char-linh" })).result.isError, true);
    assert.equal((await h.mcpTool("studio.bubble.delete", { episodeId: "newtools-ep", panelIndex: 0, locale: "en-US", bubbleId: "b1" })).result.isError, true);
    assert.equal((await h.mcpTool("studio.bubble.delete", { episodeId: "newtools-ep", panelIndex: 1, locale: "en-US", bubbleId: "../b1" })).result.isError, true);
    await h.mcpTool("studio.bubble.upsert", { episodeId: "newtools-ep", panelIndex: 1, locale: "en-US", bubbleId: "temp-b2", text: "Delete me" });
    const delB = await h.mcpTool("studio.bubble.delete", { episodeId: "newtools-ep", panelIndex: 1, locale: "en-US", bubbleId: "temp-b2" });
    assert.equal(delB.data.deleted, true);
    assert.equal(delB.data.bubbleCount, 1, "Deleting temp-b2 must preserve sibling p1-b1-en-US");
    const delC = await h.mcpTool("studio.character.delete", { episodeId: "newtools-ep", characterId: "char-kael" });
    assert.equal(delC.data.deleted, true);
    assert.equal(delC.data.characterCount, 1);
  });

  await rec.runCase("NEW-06", "planted", "studio.episode.preview_svg & REST reject bad panelIndex/locale and detect head/SFX overlap", async () => {
    assert.equal((await h.mcpTool("studio.episode.preview_svg", { episodeId: "newtools-ep", panelIndex: 0 })).result.isError, true);
    assert.equal((await h.mcpTool("studio.episode.preview_svg", { episodeId: "newtools-ep", panelIndex: 1, locale: "xx-YY" })).result.isError, true);
    const restBad = await h.req("/v1/studio/episodes/newtools-ep/panels/99/preview.svg");
    assert.equal(restBad.status, 400);
    await h.mcpTool("studio.bubble.upsert", {
      episodeId: "newtools-ep",
      panelIndex: 4,
      locale: "en-US",
      bubbleId: "collide-b",
      text: "Colliding straight into visor and SFX box!",
      sfx: "CRASH",
      x: 120,
      y: 110,
      width: 220
    });
    const prev = await h.mcpTool("studio.episode.preview_svg", { episodeId: "newtools-ep", panelIndex: 4, locale: "en-US" });
    assert.equal(prev.result.isError, false);
    assert.ok(prev.data.warnings.some((w) => w.code === "head_collision"), "Expected head_collision warning on Panel 4 visor overlap");
    const svgRest = await h.req("/v1/studio/episodes/newtools-ep/panels/4/preview.svg?format=svg");
    assert.equal(svgRest.status, 200);
    assert.equal(svgRest.headers.get("content-security-policy"), "sandbox");
    assert.equal(svgRest.headers.get("x-content-type-options"), "nosniff");
  });

  await rec.runCase("NEW-07", "control", "Clean control: aliendb.r2.snapshot uninitialized hint & aliendb.lww.sync missing-replica 400 guidance", async () => {
    const snap = await h.mcpTool("aliendb.r2.snapshot", { series: "nonexistent", episode: "ep99" });
    assert.equal(snap.result.isError, false);
    assert.equal(snap.data.found, false);
    assert.ok(typeof snap.data.hint === "string" && snap.data.hint.length > 10);
    const lww = await h.req("/v1/aliendb/r2/lww-sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ seriesSlug: "cyber-lotus", episodeId: "ep01" })
    });
    assert.equal(lww.status, 400);
    const lj = await lww.json();
    assert.equal(lj.error, "MissingReplicas");
  });

  return rec;
}

// ============================================================================
// 10. Round 2 Hardening (Stream 413, Entity/Animate SVG XSS, Concurrency, Arc/Batch/Compact/Fields)
// ============================================================================
async function suiteRound2Hardening() {
  const rec = makeSuiteRecorder("round2-hardening");
  const h = makeHarness();

  await rec.runCase("R2-01", "planted", "Chunked/missing & spoofed-small content-length >4 MiB asset upload stream-caps to 413", async () => {
    const makeStream = (chunksTotal, chunkBytes) => {
      const state = { pulled: 0 };
      const stream = new ReadableStream({
        pull(controller) {
          if (state.pulled >= chunksTotal) {
            controller.close();
            return;
          }
          state.pulled += 1;
          controller.enqueue(new Uint8Array(chunkBytes));
        }
      });
      return { stream, state };
    };
    const s1 = makeStream(10, 1024 * 1024); // 10 MiB, no content-length
    const r1 = await h.req("/v1/studio/assets", {
      method: "POST",
      headers: { "content-type": "image/png" },
      body: s1.stream,
      duplex: "half"
    });
    assert.equal(r1.status, 413, `Missing content-length 10 MiB stream returned ${r1.status} instead of 413`);
    assert.ok(s1.state.pulled <= 6, `Server buffered ${s1.state.pulled} MiB instead of aborting stream immediately past 4 MiB!`);

    const s2 = makeStream(10, 1024 * 1024); // 10 MiB, spoofed content-length: 12
    const r2 = await h.req("/v1/studio/assets", {
      method: "POST",
      headers: { "content-type": "image/png", "content-length": "12" },
      body: s2.stream,
      duplex: "half"
    });
    assert.equal(r2.status, 413, `Spoofed-small content-length 10 MiB stream returned ${r2.status} instead of 413`);
    assert.ok(s2.state.pulled <= 6, `Server buffered ${s2.state.pulled} MiB on spoofed content-length!`);

    const okRes = await h.req("/v1/studio/assets", {
      method: "POST",
      headers: { "content-type": "image/svg+xml" },
      body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle cx="4" cy="4" r="3" fill="#0f766e"/></svg>`
    });
    assert.equal(okRes.status, 201);
  });

  await rec.runCase("R2-02", "planted", "Entity-encoded, double-encoded, animate/set href, and style @import SVG XSS rejected (400)", async () => {
    const payloads = [
      `<svg xmlns="http://www.w3.org/2000/svg"><a href="&#x6a;avascript:alert(1)"><rect width="4" height="4"/></a></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><a href="&#106;avascript:alert(2)"><rect width="4" height="4"/></a></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><a href="&#x26;#x6a;avascript:alert(3)"><rect width="4" height="4"/></a></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><animate attributeName="href" values="javascript:alert(4)"/></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><set attributeName="xlink:href" to="data:image/svg+xml;base64,PHN2Zz4="/></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><style>@import url(https://evil.example/x.css);</style><rect width="4" height="4"/></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><animateTransform attributeName="transform" type="rotate" values="0;360"/></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><a href="&#x76;bscript:msgbox(1)"><rect width="4" height="4"/></a></svg>`
    ];
    for (const p of payloads) {
      const res = await h.req("/v1/studio/assets", {
        method: "POST",
        headers: { "content-type": "image/svg+xml" },
        body: p
      });
      assert.equal(res.status, 400, `SVG XSS payload slipped through with HTTP ${res.status}: ${p.slice(0, 90)}`);
    }
    const clean = await h.req("/v1/studio/assets", {
      method: "POST",
      headers: { "content-type": "image/svg+xml" },
      body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="g"><stop offset="0%" stop-color="#0f766e"/></linearGradient></defs><rect width="10" height="10" fill="url(#g)"/></svg>`
    });
    assert.equal(clean.status, 201, "Clean gradient SVG should be accepted");
  });

  await rec.runCase("R2-03", "planted", "studio.panel.batch_upsert rolls back atomically on panel #3 bad assetUrl & commits cleanly when valid", async () => {
    const h2 = makeHarness();
    await h2.mcpTool("studio.episode.create", { episodeId: "r2-batch", seriesSlug: "r2", title: "Batch", locale: "en-US", panelCount: 3 });
    const beforeJson = JSON.stringify((await h2.mcpTool("studio.episode.get", { episodeId: "r2-batch" })).data.episode.panels);
    const bad = await h2.mcpTool("studio.panel.batch_upsert", {
      episodeId: "r2-batch",
      panels: [
        { panelIndex: 1, title: "Updated 1" },
        { panelIndex: 2, title: "Updated 2" },
        { panelIndex: 3, layers: { background: { assetUrl: "javascript:alert(1)" } } }
      ]
    });
    assert.equal(bad.result.isError, true);
    const afterBadJson = JSON.stringify((await h2.mcpTool("studio.episode.get", { episodeId: "r2-batch" })).data.episode.panels);
    assert.equal(afterBadJson, beforeJson, "Non-atomic batch_upsert altered panels when panel #3 failed!");

    const ok = await h2.mcpTool("studio.panel.batch_upsert", {
      episodeId: "r2-batch",
      panels: [
        { panelIndex: 1, title: "Committed 1" },
        { panelIndex: 2, title: "Committed 2" },
        { panelIndex: 3, title: "Committed 3" }
      ]
    });
    assert.equal(ok.result.isError, false);
    assert.deepEqual(ok.data.updatedPanels, [1, 2, 3]);
  });

  await rec.runCase("R2-04", "planted", "studio.episode.translate_batch preserves artwork layers byte-for-byte across all locales", async () => {
    const h2 = makeHarness();
    await h2.mcpTool("studio.episode.create", { episodeId: "r2-tr", seriesSlug: "r2", title: "Trans", locale: "vi-VN", panelCount: 2, template: "cyber-lotus" });
    const beforeLayers = JSON.stringify((await h2.mcpTool("studio.episode.get", { episodeId: "r2-tr" })).data.episode.panels.map((p) => p.layers));
    const res = await h2.mcpTool("studio.episode.translate_batch", {
      episodeId: "r2-tr",
      entries: [
        { panelIndex: 1, locale: "en-US", bubbleId: "p1-b1-en-US", text: "Translated P1 EN" },
        { panelIndex: 1, locale: "ja-JP", bubbleId: "p1-b1-ja-JP", text: "翻訳テスト1" },
        { panelIndex: 2, locale: "ko-KR", bubbleId: "p2-b1-ko-KR", text: "번역 테스트 2" }
      ]
    });
    assert.equal(res.result.isError, false);
    assert.equal(res.data.updatedCount, 3);
    const afterEp = (await h2.mcpTool("studio.episode.get", { episodeId: "r2-tr" })).data.episode;
    assert.equal(JSON.stringify(afterEp.panels.map((p) => p.layers)), beforeLayers, "translate_batch mutated artwork layers!");
    assert.equal(afterEp.panels[0].bubbles["en-US"][0].text, "Translated P1 EN");
  });

  await rec.runCase("R2-05", "planted", "studio.arc.upsert updates both comicinfo_xml <Summary> and markdown_script Logline", async () => {
    const h2 = makeHarness();
    await h2.mcpTool("studio.episode.create", { episodeId: "r2-arc", seriesSlug: "r2", title: "Arc Ep", locale: "en-US", panelCount: 2 });
    const logline = "A rogue beacon forces Linh to break her own passkey vault before dawn.";
    const up = await h2.mcpTool("studio.arc.upsert", { episodeId: "r2-arc", logline, act1: "Discovery", tensionCurve: [40, 88] });
    assert.equal(up.result.isError, false);
    const xml = await h2.mcpTool("studio.episode.export", { episodeId: "r2-arc", format: "comicinfo_xml", locale: "en-US" });
    assert.ok(xml.data.body.includes(`<Summary>${logline}</Summary>`), `comicinfo_xml <Summary> did not update: ${xml.data.body}`);
    assert.ok(!xml.data.body.includes("Summarize the episode conflict in one compelling sentence."));
    const md = await h2.mcpTool("studio.episode.export", { episodeId: "r2-arc", format: "markdown_script", locale: "en-US" });
    assert.ok(md.data.body.includes(`Logline:** ${logline}`), `markdown_script Logline did not update: ${md.data.body}`);
  });

  await rec.runCase("R2-06", "planted", "character.delete & bubble.delete handle missing IDs cleanly, preserve siblings, and warn on last char", async () => {
    const h2 = makeHarness();
    await h2.mcpTool("studio.episode.create", { episodeId: "r2-del", seriesSlug: "r2", title: "Del", locale: "en-US", panelCount: 1, template: "cyber-lotus" });
    const missC = await h2.mcpTool("studio.character.delete", { episodeId: "r2-del", characterId: "does-not-exist" });
    assert.equal(missC.result.isError, false);
    assert.equal(missC.data.deleted, false);
    const missB = await h2.mcpTool("studio.bubble.delete", { episodeId: "r2-del", panelIndex: 1, locale: "en-US", bubbleId: "missing-b" });
    assert.equal(missB.result.isError, false);
    assert.equal(missB.data.deleted, false);
    const del1 = await h2.mcpTool("studio.character.delete", { episodeId: "r2-del", characterId: "char-kael" });
    assert.equal(del1.data.deleted, true);
    assert.equal(del1.data.characterCount, 1);
    const delLast = await h2.mcpTool("studio.character.delete", { episodeId: "r2-del", characterId: "char-linh" });
    assert.equal(delLast.data.deleted, true);
    assert.equal(delLast.data.characterCount, 0);
    assert.ok(typeof delLast.data.warning === "string" && delLast.data.warning.length > 0);
    const qc = await h2.mcpTool("studio.qc.evaluate", { episodeId: "r2-del" });
    assert.equal(qc.data.eligibleToPublish, false);
  });

  await rec.runCase("R2-07", "planted", "Concurrent Promise.all writes stay valid JSON with monotonic HLC and intact episode index", async () => {
    const h2 = makeHarness();
    const creates = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        h2.mcpTool("studio.episode.create", {
          episodeId: `conc-ep-${i}`,
          seriesSlug: "conc",
          title: `Concurrent ${i}`,
          locale: "en-US",
          panelCount: 1
        })
      )
    );
    for (const c of creates) assert.equal(c.result.isError, false);
    const list = await h2.mcpTool("studio.projects.list", {});
    for (let i = 0; i < 8; i++) {
      assert.ok(list.data.episodes.some((e) => e.episodeId === `conc-ep-${i}`), `Index lost conc-ep-${i} under concurrent creates!`);
    }
    const baseMs = (await h2.mcpTool("studio.episode.get", { episodeId: "conc-ep-0" })).data.episode.lww.writeMs;
    const updates = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        h2.mcpTool("studio.panel.upsert", { episodeId: "conc-ep-0", panelIndex: 1, title: `Race ${i}` })
      )
    );
    for (const u of updates) {
      assert.equal(u.result.isError, false);
      assert.ok(u.data.lww.writeMs >= baseMs, `HLC regressed under concurrency: ${u.data.lww.writeMs} < ${baseMs}`);
    }
    const finalEp = await h2.mcpTool("studio.episode.get", { episodeId: "conc-ep-0" });
    assert.equal(finalEp.result.isError, false);
  });

  await rec.runCase("R2-08", "planted", "MCP tools/call supports compact:true (no duplicate content text) and fields projection without leaking __proto__", async () => {
    const h2 = makeHarness();
    await h2.mcpTool("studio.episode.create", { episodeId: "r2-proj", seriesSlug: "r2", title: "Proj", locale: "en-US", panelCount: 2 });
    const fullRes = await h2.mcpRaw({
      jsonrpc: "2.0",
      id: "full",
      method: "tools/call",
      params: { name: "studio.episode.get", arguments: { episodeId: "r2-proj" } }
    });
    const fullBytes = Buffer.byteLength(await fullRes.text(), "utf8");

    const compactRes = await h2.mcpRaw({
      jsonrpc: "2.0",
      id: "cmp",
      method: "tools/call",
      params: { name: "studio.episode.get", arguments: { episodeId: "r2-proj" }, compact: true }
    });
    const compactText = await compactRes.text();
    const compactBytes = Buffer.byteLength(compactText, "utf8");
    const compactJson = JSON.parse(compactText);
    assert.equal(compactJson.result.isError, false);
    assert.ok(compactJson.result.structuredContent?.episode?.episodeId === "r2-proj");
    assert.ok(compactBytes < fullBytes, `Expected compact:true (${compactBytes}B) < full (${fullBytes}B)`);

    const projRes = await h2.mcpRaw({
      jsonrpc: "2.0",
      id: "prj",
      method: "tools/call",
      params: {
        name: "studio.qc.evaluate",
        arguments: { episodeId: "r2-proj" },
        compact: true,
        fields: ["weightedOodaBps", "eligibleToPublish", "__proto__", "constructor"]
      }
    });
    const projJson = await projRes.json();
    assert.equal(projJson.result.isError, false);
    const sc = projJson.result.structuredContent;
    assert.ok("weightedOodaBps" in sc && "eligibleToPublish" in sc, `Missing projected keys: ${JSON.stringify(sc)}`);
    assert.ok(!("issues" in sc), `Unrequested key 'issues' leaked in fields projection: ${JSON.stringify(sc)}`);
    assert.ok(!Object.prototype.hasOwnProperty.call(sc, "__proto__") && !Object.prototype.hasOwnProperty.call(sc, "constructor"));
  });

  return rec;
}

// ============================================================================
// 11. Round 3 Real-R2 CAS Null Mode, Zero-Padded Entity/CSS XSS, suggestedFix & 4x6 Matrix
// ============================================================================
async function suiteRound3Hardening() {
  const rec = makeSuiteRecorder("round3-hardening");

  await rec.runCase("R3-01", "planted", "Real Cloudflare R2 return-null CAS mode: 12 concurrent creates, mixed deletes/creates & stale-vs-newer PUT", async () => {
    const h = makeHarness({ returnNullOnPrecondition: true });
    const creates = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        h.mcpTool("studio.episode.create", {
          episodeId: `nullcas-${i}`,
          seriesSlug: "cas",
          title: `NullCAS ${i}`,
          locale: "en-US",
          panelCount: 1
        })
      )
    );
    for (const c of creates) assert.equal(c.result.isError, false);
    const list1 = await h.mcpTool("studio.projects.list", {});
    for (let i = 0; i < 12; i++) {
      assert.ok(list1.data.episodes.some((e) => e.episodeId === `nullcas-${i}`), `return-null R2 CAS lost nullcas-${i} from studio/index.json!`);
    }

    // Concurrent deletes (0..5) + new creates (12..15)
    const mixed = await Promise.all([
      ...Array.from({ length: 6 }, (_, i) => h.mcpTool("studio.episode.delete", { episodeId: `nullcas-${i}`, confirm: true })),
      ...Array.from({ length: 4 }, (_, i) => h.mcpTool("studio.episode.create", { episodeId: `nullcas-${12 + i}`, seriesSlug: "cas", title: `New ${i}`, locale: "en-US", panelCount: 1 }))
    ]);
    for (const m of mixed) assert.equal(m.result.isError, false);
    const list2 = await h.mcpTool("studio.projects.list", {});
    const ids2 = new Set(list2.data.episodes.map((e) => e.episodeId));
    for (let i = 0; i < 6; i++) assert.ok(!ids2.has(`nullcas-${i}`), `Deleted nullcas-${i} resurrected in index!`);
    for (let i = 6; i < 16; i++) assert.ok(ids2.has(`nullcas-${i}`), `Concurrent mixed op lost nullcas-${i} from index!`);

    // Stale-vs-newer concurrent REST PUT race on nullcas-6
    const ep6 = (await h.mcpTool("studio.episode.get", { episodeId: "nullcas-6" })).data.episode;
    const baseMs = Date.now();
    await Promise.all([
      h.req("/v1/studio/episodes/nullcas-6", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...ep6, title: "NEWER", lww: { writeMs: baseMs + 5000, hlcCounter: 0, writerTier: 3 } })
      }),
      h.req("/v1/studio/episodes/nullcas-6", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...ep6, title: "STALE", lww: { writeMs: baseMs - 5000, hlcCounter: 0, writerTier: 3 } })
      })
    ]);
    const final6 = (await h.mcpTool("studio.episode.get", { episodeId: "nullcas-6" })).data.episode;
    assert.equal(final6.title, "NEWER", `Stale PUT overwrote newer title: got '${final6.title}'`);
  });

  await rec.runCase("R3-02", "planted", "Zero-padded hex/decimal entity, CSS hex escape, mixed-case AnImAtE & foreignObject iframe srcdoc blocked (400)", async () => {
    const h = makeHarness();
    const payloads = [
      `<svg xmlns="http://www.w3.org/2000/svg"><a href="&#x000006a;avascript:alert(1)"><rect width="4" height="4"/></a></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><a href="&#0000106;avascript:alert(2)"><rect width="4" height="4"/></a></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><a href="&#x0000000006A;avascript:alert(3)"><rect width="4" height="4"/></a></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><style>a{background:url(\\6a avascript:alert(4))}</style><rect width="4" height="4"/></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><AnImAtE attributeName="HREF" values="javascript:alert(5)"/></svg>`,
      `<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><iframe srcdoc="<script>alert(6)</script>"></iframe></foreignObject></svg>`
    ];
    for (const p of payloads) {
      const r = await h.req("/v1/studio/assets", {
        method: "POST",
        headers: { "content-type": "image/svg+xml" },
        body: p
      });
      assert.equal(r.status, 400, `R3 SVG XSS slipped through with HTTP ${r.status}: ${p.slice(0, 90)}`);
    }
    // Invalid/surrogate entities must not throw HTTP 500
    for (const edge of [
      `<svg xmlns="http://www.w3.org/2000/svg"><text>&#xD800;&#x110000;</text></svg>`
    ]) {
      const r = await h.req("/v1/studio/assets", {
        method: "POST",
        headers: { "content-type": "image/svg+xml" },
        body: edge
      });
      assert.ok(r.status < 500, `Surrogate/overflow entity crashed server with HTTP ${r.status}`);
    }
    const clean = await h.req("/v1/studio/assets", {
      method: "POST",
      headers: { "content-type": "image/svg+xml" },
      body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 12H22" stroke="#0f766e"/><circle cx="12" cy="12" r="4" fill="#d97706"/><text x="2" y="20">Sector 9</text></svg>`
    });
    assert.equal(clean.status, 201, "Clean SVG control should return 201");
  });

  await rec.runCase("R3-03", "planted", "preview_svg emits actionable suggestedFix on P4 head/SFX collision and applying it clears warning", async () => {
    const h = makeHarness();
    await h.mcpTool("studio.episode.create", {
      episodeId: "r3-fix",
      seriesSlug: "r3",
      title: "Fix Loop",
      locale: "en-US",
      panelCount: 6,
      template: "cyber-lotus"
    });
    // Replace Panel 4 bubble to collide straight with visor (146..214, 78..142) and SFX box (242..348, 184..208)
    await h.mcpTool("studio.bubble.upsert", {
      episodeId: "r3-fix",
      panelIndex: 4,
      locale: "en-US",
      bubbleId: "p4-b1-en-US",
      speaker: "LINH",
      style: "thought",
      text: "Colliding with visor and SFX!",
      sfx: "THUMP",
      x: 130,
      y: 120,
      width: 215
    });
    const prev1 = await h.mcpTool("studio.episode.preview_svg", { episodeId: "r3-fix", panelIndex: 4, locale: "en-US" });
    assert.equal(prev1.result.isError, false);
    const colWarn = prev1.data.warnings.find((w) => (w.code === "head_collision" || w.code === "sfx_overlap") && w.suggestedFix);
    assert.ok(colWarn, `Expected head_collision/sfx_overlap warning with suggestedFix, got: ${JSON.stringify(prev1.data.warnings)}`);
    const fix = colWarn.suggestedFix;
    assert.ok(
      Number.isFinite(fix.x) && Number.isFinite(fix.y) && Number.isFinite(fix.width) &&
      fix.x >= 0 && fix.y >= 0 && fix.x + fix.width <= 360 && fix.y <= 220,
      `Invalid suggestedFix geometry: ${JSON.stringify(fix)}`
    );
    await h.mcpTool("studio.bubble.upsert", {
      episodeId: "r3-fix",
      panelIndex: 4,
      locale: "en-US",
      bubbleId: colWarn.bubbleId || "p4-b1-en-US",
      speaker: "LINH",
      style: "thought",
      text: "Colliding with visor and SFX!",
      sfx: "THUMP",
      x: fix.x,
      y: fix.y,
      width: fix.width
    });
    const prev2 = await h.mcpTool("studio.episode.preview_svg", { episodeId: "r3-fix", panelIndex: 4, locale: "en-US" });
    assert.equal(prev2.result.isError, false);
    assert.ok(
      !prev2.data.warnings.some((w) => w.code === "head_collision" || w.code === "sfx_overlap"),
      `Collision warning persisted after applying suggestedFix ${JSON.stringify(fix)}: ${JSON.stringify(prev2.data.warnings)}`
    );
  });

  await rec.runCase("R3-04", "control", "Full 4-locale x 6-format export sanity matrix (24 exports, zero NaN/undefined/raw script)", async () => {
    const h = makeHarness();
    await h.mcpTool("studio.episode.create", {
      episodeId: "r3-matrix",
      seriesSlug: "r3",
      title: "Matrix Ep",
      locale: "vi-VN",
      panelCount: 6,
      template: "cyber-lotus"
    });
    const locales = ["vi-VN", "en-US", "ja-JP", "ko-KR"];
    const formats = ["webtoon_html", "print_html", "layered_svg_json", "comicinfo_xml", "otio_9x16", "markdown_script"];
    for (const loc of locales) {
      for (const fmt of formats) {
        const exp = await h.mcpTool("studio.episode.export", { episodeId: "r3-matrix", format: fmt, locale: loc });
        assert.equal(exp.result.isError, false, `Export ${loc}/${fmt} failed`);
        const body = exp.data.body;
        assert.ok(typeof body === "string" && body.length > 80, `Empty/short body for ${loc}/${fmt}`);
        assert.ok(!hasUnsafeAttributeOrTag(body), `Unsafe markup in ${loc}/${fmt}`);
        assert.ok(!/\bNaN(?:px)?\b/.test(body), `NaN leaked in ${loc}/${fmt}`);
        assert.ok(!/\bundefined\b/.test(body), `undefined leaked in ${loc}/${fmt}`);
        assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(body), `Broken surrogate in ${loc}/${fmt}`);
        if (fmt === "comicinfo_xml") {
          assert.ok(body.includes("<ComicInfo>") && body.includes("</ComicInfo>"));
          assert.ok(body.includes(`<LanguageISO>${loc.slice(0, 2)}</LanguageISO>`));
        } else if (fmt === "layered_svg_json") {
          const parsed = JSON.parse(body);
          assert.equal(parsed.panels.length, 6);
          assert.ok(parsed.panels.every((p) => p.svg.includes('width="360" height="220"')));
        } else if (fmt === "otio_9x16") {
          const parsed = JSON.parse(body);
          assert.equal(parsed.OTIO_SCHEMA, "Timeline.1");
        } else if (fmt === "webtoon_html" || fmt === "print_html") {
          assert.ok(body.startsWith("<!DOCTYPE html>") && body.includes('width="360" height="220"'));
        } else if (fmt === "markdown_script") {
          assert.ok(body.includes("# Matrix Ep") && body.includes("Logline:"));
        }
      }
    }
  });

  await rec.runCase("R3-05", "planted", "REST GET preview.svg?format=svg sends CSP sandbox, nosniff, and valid 360x220 SVG", async () => {
    const h = makeHarness();
    await h.mcpTool("studio.episode.create", {
      episodeId: "r3-prev",
      seriesSlug: "r3",
      title: "Prev Ep",
      locale: "en-US",
      panelCount: 6,
      template: "cyber-lotus"
    });
    const res = await h.req("/v1/studio/episodes/r3-prev/panels/4/preview.svg?format=svg&locale=en-US");
    assert.equal(res.status, 200);
    assert.ok((res.headers.get("content-type") || "").includes("image/svg+xml"));
    assert.equal(res.headers.get("content-security-policy"), "sandbox");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    const svg = await res.text();
    assert.ok(svg.startsWith("<svg ") && svg.includes('width="360" height="220"'));
  });

  return rec;
}

// ============================================================================
// 12. Round 4 LWW/ADBW Fuzz, R2 Object Headers, WASM C-ABI Fuzz, Client/Server Parity & Error Hints
// ============================================================================
async function suiteRound4Hardening() {
  const rec = makeSuiteRecorder("round4-hardening");

  await rec.runCase("R4-01", "planted", "lww-sync rejects malformed/oversized/truncated/corrupt/poisoned-clock ADBW (400/404/422, zero 500)", async () => {
    const h = makeHarness();
    const genRes = await h.req("/v1/case-study/generate", { method: "POST" });
    const genBody = await genRes.json();
    const validBytes = h.r2.store.get("aliendb/cyber-lotus/ep01/gen-2/base.adbw").bytes.slice();
    const initMs = Number(genBody.write_ms);

    const flipped = validBytes.slice();
    flipped[flipped.byteLength - 1] ^= 0x01;

    const badPayloads = [
      ["malformed-base64", { seriesSlug: "cyber-lotus", episodeId: "ep01", localStorage: { write_ms: initMs + 1000, hlc_counter: 0, adbw_base64: "!!!not-base64!!!" } }],
      ["oversized-2MiB", { seriesSlug: "cyber-lotus", episodeId: "ep01", localStorage: { write_ms: initMs + 1000, hlc_counter: 0, adbw_base64: bytesToBase64(new Uint8Array(2 * 1024 * 1024 + 16)) } }],
      ["truncated-3B", { seriesSlug: "cyber-lotus", episodeId: "ep01", localStorage: { write_ms: initMs + 1000, hlc_counter: 0, adbw_base64: bytesToBase64(new Uint8Array([1, 2, 3])) } }],
      ["corrupt-crc32c", { seriesSlug: "cyber-lotus", episodeId: "ep01", localStorage: { write_ms: initMs + 5000, hlc_counter: 0, adbw_base64: bytesToBase64(flipped) } }],
      ["negative-write-ms", { seriesSlug: "cyber-lotus", episodeId: "ep01", localStorage: { write_ms: -5, hlc_counter: 0, adbw_base64: bytesToBase64(validBytes) } }],
      ["negative-hlc", { seriesSlug: "cyber-lotus", episodeId: "ep01", localStorage: { write_ms: initMs + 1000, hlc_counter: -1, adbw_base64: bytesToBase64(validBytes) } }],
      ["nan-now-ms", { seriesSlug: "cyber-lotus", episodeId: "ep01", nowMs: "NaN", localStorage: { write_ms: initMs + 1000, hlc_counter: 0, adbw_base64: bytesToBase64(validBytes) } }],
      ["far-future-write-ms", { seriesSlug: "cyber-lotus", episodeId: "ep01", localStorage: { write_ms: initMs + 10 * 86_400_000, hlc_counter: 0, adbw_base64: bytesToBase64(validBytes) } }]
    ];

    for (const [label, body] of badPayloads) {
      const r = await h.req("/v1/aliendb/r2/lww-sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body)
      });
      assert.ok(
        [400, 404, 422].includes(r.status),
        `lww-sync '${label}' returned HTTP ${r.status} (expected 400/404/422, never 500/200): ${await r.text()}`
      );
    }

    // Missing MANIFEST.json with valid replica must not 500
    const missRes = await h.req("/v1/aliendb/r2/lww-sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        seriesSlug: "uninit-s",
        episodeId: "ep99",
        localStorage: { write_ms: initMs + 1000, hlc_counter: 0, adbw_base64: bytesToBase64(validBytes) }
      })
    });
    assert.ok(missRes.status < 500, `lww-sync missing MANIFEST crashed with HTTP ${missRes.status}`);

    // Clean control: valid client mutation still converges 200
    const mut = applyLwwStageSwitchInWasm(wasmMod, {
      writerTierId: 2,
      baseWriteMs: initMs,
      baseHlcCounter: 0,
      nowMs: initMs + 5000,
      step: 2,
      optionId: "arc-opt-B",
      baseBytes: validBytes
    });
    const okRes = await h.req("/v1/aliendb/r2/lww-sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        seriesSlug: "cyber-lotus",
        episodeId: "ep01",
        nowMs: initMs + 5050,
        localStorage: {
          write_ms: mut.outcome.write_ms,
          hlc_counter: mut.outcome.hlc_counter,
          adbw_base64: bytesToBase64(mut.nextBytes)
        }
      })
    });
    assert.equal(okRes.status, 200);
    assert.equal((await okRes.json()).action, "server_r2_repaired_by_lww_winner");
  });

  await rec.runCase("R4-02", "planted", "GET /v1/aliendb/r2/object/* enforces CSP sandbox and nosniff on SVG and binary objects", async () => {
    const h = makeHarness();
    await h.req("/v1/case-study/generate", { method: "POST" });
    for (const key of [
      "cas/sha256/ep01-p4-character-inpaint-v2.svg",
      "aliendb/cyber-lotus/ep01/MANIFEST.json",
      "aliendb/cyber-lotus/ep01/gen-2/base.adbw"
    ]) {
      const r = await h.req(`/v1/aliendb/r2/object/${encodeURIComponent(key)}`);
      assert.equal(r.status, 200, `Missing R2 object ${key}`);
      assert.equal(r.headers.get("content-security-policy"), "sandbox", `Missing CSP sandbox on ${key}`);
      assert.equal(r.headers.get("x-content-type-options"), "nosniff", `Missing nosniff on ${key}`);
    }
  });

  await rec.runCase("R4-03", "planted", "Direct WASM C-ABI boundary fuzz (ptr=0, cap=0/tiny, len=3, step=0/8, bps=-1/10001, tier=-1/9)", async () => {
    const k = instantiateAlienDbKernel(wasmMod);
    const e = k.exports;
    const cap = 65536;
    const p1 = Number(e.alien_wasm_alloc(cap)) >>> 0;
    const p2 = Number(e.alien_wasm_alloc(4096)) >>> 0;
    const p3 = Number(e.alien_wasm_alloc(4096)) >>> 0;
    assert.ok(p1 > 0 && p2 > 0 && p3 > 0);
    try {
      // No traps or NaN on degenerate scalar inputs
      assert.ok(Number.isInteger(e.world_wasm_downstream_stale_mask(0, 127)));
      assert.ok(Number.isInteger(e.world_wasm_downstream_stale_mask(8, 127)));
      assert.ok(Number.isInteger(e.world_wasm_downstream_stale_mask(-1, 127)));
      assert.ok(Number.isInteger(e.world_wasm_downstream_stale_mask(2, -1)));
      assert.ok(Number.isInteger(e.world_wasm_weighted_ooda_bps(-1, -1, -1, -1)));
      assert.ok(Number.isInteger(e.world_wasm_weighted_ooda_bps(10001, 10001, 10001, 10001)));
      assert.equal(e.world_wasm_release_eligible(7000, 9500, 9500, 9500, 1), 0);
      assert.equal(e.world_wasm_release_eligible(-1, 9500, 9500, 9500, 1), 0);
      assert.equal(e.world_wasm_release_eligible(10001, 9500, 9500, 9500, 1), 0, "Out-of-range bps=10001 must not pass release_eligible!");
      assert.equal(e.world_wasm_select_compute_tier(0, 0, 1, 1), -1);
      assert.ok(Number.isInteger(e.world_wasm_select_compute_tier(-1, 0, 1, 1)));
      assert.ok(Number.isInteger(e.world_wasm_select_compute_tier(9, 1, 1, 1)));

      // Pointer/length boundary checks: must fail gracefully (<= 0), never trap
      assert.ok(e.world_wasm_run_case_study_json(0, 0) <= 0);
      assert.ok(e.world_wasm_run_case_study_json(0, cap) <= 0);
      assert.ok(e.world_wasm_run_case_study_json(p1, 10) <= 0);
      assert.ok(e.world_wasm_export_r2_object_key(-1, p1, cap) <= 0);
      assert.ok(e.world_wasm_export_r2_object_key(99, p1, cap) <= 0);
      assert.ok(e.world_wasm_export_r2_object_key(0, 0, 0) <= 0);
      assert.ok(e.world_wasm_export_r2_object_key(0, p1, 4) <= 0);
      assert.ok(e.world_wasm_export_r2_object_bytes(-1, p1, cap) <= 0);
      assert.ok(e.world_wasm_export_r2_object_bytes(99, p1, cap) <= 0);
      assert.ok(e.world_wasm_export_r2_object_bytes(3, 0, 0) <= 0);
      assert.ok(e.world_wasm_export_r2_object_bytes(3, p1, 10) <= 0);
      assert.ok(e.world_wasm_verify_r2_adbw(2, 0, 0) <= 0);
      assert.ok(e.world_wasm_verify_r2_adbw(2, p1, 3) <= 0);
      assert.ok(e.world_wasm_verify_r2_adbw(99, p1, 100) <= 0);
      assert.ok(e.world_wasm_resolve_lww_3way(0, 0, 0, 0, 0, 0) <= 0);
      assert.ok(e.world_wasm_resolve_lww_3way(p1, 3, p2, 4096, p3, 4096) <= 0);
      assert.ok(e.world_wasm_apply_lww_stage_switch(1, 2, 0, 0, 0, 0, 0, 0) <= 0);
      assert.ok(e.world_wasm_apply_lww_stage_switch(1, 0, p1, 3, p2, 4096, p3, 4096) <= 0);
      assert.ok(e.world_wasm_apply_lww_stage_switch(1, 8, p1, 3, p2, 4096, p3, 4096) <= 0);
      assert.ok(e.world_wasm_search_in_memory(0, 0, 0, 0, 0, 0) <= 0);

      // Clean control: valid case-study + ADBW v3 replay still recovers 87 rows
      assert.ok(e.world_wasm_run_case_study_json(p1, cap) > 400);
      const ckptLen = e.world_wasm_export_r2_object_bytes(3, p1, cap);
      assert.ok(ckptLen > 2000);
      assert.equal(e.world_wasm_verify_r2_adbw(2, p1, ckptLen), 87);
    } finally {
      e.alien_wasm_free(p3, 4096);
      e.alien_wasm_free(p2, 4096);
      e.alien_wasm_free(p1, cap);
    }
  });

  await rec.runCase("R4-04", "planted", "Cross-codebase parity: site/studio_client_lib.js matches cloud/ schemas, safeAssetUrl, QC & layout", async () => {
    const src = fs.readFileSync(path.join(process.cwd(), "site", "studio_client_lib.js"), "utf8");
    class SandboxURL extends URL {
      static createObjectURL() { return ""; }
      static revokeObjectURL() {}
    }
    const sandbox = {
      window: {},
      console,
      Blob: class {},
      URL: SandboxURL,
      document: { createElement: () => ({ click() {}, remove() {}, setAttribute() {} }) }
    };
    vm.runInNewContext(src, sandbox, { filename: "site/studio_client_lib.js" });
    const StudioLib = sandbox.window.StudioLib;
    assert.ok(StudioLib, "Expected window.StudioLib export");

    assert.deepEqual(Array.from(StudioLib.LOCALES), Array.from(STUDIO_LOCALES), "LOCALES drift");
    assert.deepEqual(Array.from(StudioLib.BUBBLE_STYLES), Array.from(BUBBLE_STYLES), "BUBBLE_STYLES drift");
    assert.deepEqual(Array.from(StudioLib.BACKENDS), Array.from(RENDER_BACKENDS), "BACKENDS drift");

    // safeAssetUrl parity vs server isSafeAssetUrl
    const urlCases = [
      "/v1/studio/assets/" + "a".repeat(64),
      "/v1/studio/assets/..",
      "https://user:pass@evil.example/img.png",
      "data:image/svg+xml;base64,PHN2Zz4=",
      "javascript:alert(1)",
      "https://cdn.example.com/panel.png"
    ];
    for (const u of urlCases) {
      const clientOk = StudioLib.safeAssetUrl(u) !== "";
      const serverOk = isSafeAssetUrl(u);
      assert.equal(clientOk, serverOk, `safeAssetUrl drift on '${u}': client=${clientOk} vs server=${serverOk}`);
    }

    // QC scoring parity with live WASM kernel
    const starter = createStarterCyberLotusEpisode(1700000000000);
    const k = instantiateAlienDbKernel(wasmMod);
    const serverQc = evaluateEpisodeQc(starter, k.exports);
    const clientQc = StudioLib.evaluateQc(starter, k.exports);
    for (const key of ["consistencyBps", "spatialBps", "dialogueBps", "layoutBps", "weightedOodaBps", "eligibleToPublish"]) {
      assert.equal(clientQc[key], serverQc[key], `QC parity drift on '${key}': client=${clientQc[key]} vs server=${serverQc[key]}`);
    }

    // Layout collision parity on Panel 4 visor overlap
    const p4 = structuredClone(starter);
    p4.panels[3].bubbles["en-US"][0] = {
      bubbleId: "p4-b1-en-US",
      speaker: "LINH",
      style: "thought",
      text: "Visor overlap test!",
      sfx: "",
      x: 130,
      y: 120,
      width: 215,
      readingOrder: 1
    };
    const srvPrev = previewPanelSvg(p4, 4, "en-US");
    const cliPrev = StudioLib.analyzePanelLayout(p4, p4.panels[3], "en-US");
    const cliHasHeadOverlap = Boolean(
      cliPrev?.warnings?.some((w) => (typeof w === "object" ? w?.code === "head_collision" : /overlaps\s+primary-head-visor/i.test(String(w))))
    );
    const srvHasHeadOverlap = Boolean(srvPrev?.warnings?.some((w) => w?.code === "head_collision"));
    assert.equal(cliHasHeadOverlap, srvHasHeadOverlap, "analyzePanelLayout head_collision parity drift vs server previewPanelSvg");
    assert.equal(cliPrev.warningCount, srvPrev.warningCount, `warningCount drift: client=${cliPrev.warningCount} vs server=${srvPrev.warningCount}`);
    assert.equal(cliPrev.ok, srvPrev.ok, `ok verdict drift: client=${cliPrev.ok} vs server=${srvPrev.ok}`);
  });

  await rec.runCase("R4-05", "planted", "MCP error-hint audit: validation/missing/gate errors emit actionable hints (zero raw JS errors)", async () => {
    const h = makeHarness();
    await h.mcpTool("studio.episode.create", { episodeId: "hint-ep", seriesSlug: "hint", title: "Hints", locale: "en-US", panelCount: 1 });
    const checks = [
      ["bad-format", "studio.episode.export", { episodeId: "hint-ep", format: "bogus" }],
      ["bad-panel", "studio.panel.upsert", { episodeId: "hint-ep", panelIndex: 99 }],
      ["missing-ep", "studio.episode.get", { episodeId: "does-not-exist" }],
      ["missing-panel", "studio.bubble.upsert", { episodeId: "hint-ep", panelIndex: 5, locale: "en-US", text: "Hi" }],
      ["blocked-delete", "studio.episode.delete", { episodeId: "hint-ep" }],
      ["unknown-tool", "studio.nonexistent.tool", {}],
      ["lww-no-replicas", "aliendb.lww.sync", { seriesSlug: "cyber-lotus", episodeId: "ep01" }]
    ];
    for (const [label, tool, args] of checks) {
      const r = await h.mcpTool(tool, args);
      assert.equal(r.result.isError, true, `${label} should return isError:true`);
      const msg = String(r.result.content?.[0]?.text || "");
      assert.ok(msg.length >= 18, `Error message for ${label} too terse: '${msg}'`);
      assert.ok(
        !/\b(?:TypeError|ReferenceError|SyntaxError|RangeError|at Object\.|at async)\b/.test(msg),
        `Raw JS error/stack leaked for ${label}: '${msg}'`
      );
    }
  });

  return rec;
}

// ============================================================================
// 13. Round 5 JSON Bomb, Multi-Bubble Convergence, Structured Parity, HTTP Hygiene & 7-Step Self-Dog
// ============================================================================
async function suiteRound5Hardening() {
  const rec = makeSuiteRecorder("round5-hardening");

  await rec.runCase("R5-01", "planted", "5000-deep JSON nesting bomb (object & array) on MCP & REST returns 400 (zero stack overflow/500)", async () => {
    const h = makeHarness();
    await h.mcpTool("studio.episode.create", { episodeId: "bomb-ep", seriesSlug: "b", title: "Bomb", locale: "en-US", panelCount: 1 });
    const objBomb = '{"a":'.repeat(5000) + "1" + "}".repeat(5000);
    const arrBomb = "[".repeat(5000) + "1" + "]".repeat(5000);
    for (const [label, body] of [["mcp-obj-5000", objBomb], ["mcp-arr-5000", arrBomb]]) {
      const r = await h.mcpRaw(body);
      assert.equal(r.status, 400, `${label} returned HTTP ${r.status} instead of 400`);
    }
    for (const [label, body] of [["rest-obj-5000", objBomb], ["rest-arr-5000", arrBomb]]) {
      const r = await h.req("/v1/studio/episodes/bomb-ep", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body
      });
      assert.equal(r.status, 400, `${label} returned HTTP ${r.status} instead of 400`);
    }
    const ok = await h.mcpRaw({ jsonrpc: "2.0", id: "ok3", method: "tools/call", params: { name: "studio.episode.get", arguments: { episodeId: "bomb-ep" } } });
    assert.equal(ok.status, 200);
  });

  await rec.runCase("R5-02", "planted", "Multi-bubble suggestedFix convergence: 3 simultaneously colliding bubbles resolve to 0 collisions", async () => {
    const h = makeHarness();
    await h.mcpTool("studio.episode.create", { episodeId: "r5-multi", seriesSlug: "r5", title: "Multi", locale: "en-US", panelCount: 1 });
    await h.mcpTool("studio.panel.upsert", {
      episodeId: "r5-multi",
      panelIndex: 1,
      layers: { character: { pose: "standing" } }
    });
    for (const [id, ord, text, sfx] of [
      ["p1-b1-en-US", 1, "First line overlapping center!", ""],
      ["p1-b2-en-US", 2, "Second overlapping line!", ""],
      ["p1-b3-en-US", 3, "Third overlapping line!", "BEEP"]
    ]) {
      await h.mcpTool("studio.bubble.upsert", {
        episodeId: "r5-multi",
        panelIndex: 1,
        locale: "en-US",
        bubbleId: id,
        speaker: "LINH",
        text,
        sfx,
        x: 120,
        y: 100,
        width: 200,
        readingOrder: ord
      });
    }
    const prev1 = await h.mcpTool("studio.episode.preview_svg", { episodeId: "r5-multi", panelIndex: 1, locale: "en-US" });
    assert.ok(prev1.data.warnings.length > 0, "Expected collision warnings for 3 stacked bubbles");
    const fixesByBubble = new Map();
    for (const w of prev1.data.warnings) {
      if (w.bubbleId && w.suggestedFix && !fixesByBubble.has(w.bubbleId)) {
        fixesByBubble.set(w.bubbleId, w.suggestedFix);
      }
    }
    assert.ok(fixesByBubble.size >= 2, `Expected sequential suggestedFix slots for >=2 bubbles, got ${JSON.stringify(prev1.data.warnings)}`);
    const meta = {
      "p1-b1-en-US": { ord: 1, text: "First line overlapping center!", sfx: "" },
      "p1-b2-en-US": { ord: 2, text: "Second overlapping line!", sfx: "" },
      "p1-b3-en-US": { ord: 3, text: "Third overlapping line!", sfx: "BEEP" }
    };
    for (const [bId, fix] of fixesByBubble.entries()) {
      await h.mcpTool("studio.bubble.upsert", {
        episodeId: "r5-multi",
        panelIndex: 1,
        locale: "en-US",
        bubbleId: bId,
        speaker: "LINH",
        text: meta[bId].text,
        sfx: meta[bId].sfx,
        x: fix.x,
        y: fix.y,
        width: fix.width,
        readingOrder: meta[bId].ord
      });
    }
    const prev2 = await h.mcpTool("studio.episode.preview_svg", { episodeId: "r5-multi", panelIndex: 1, locale: "en-US" });
    const leftCols = prev2.data.warnings.filter((w) => ["bubble_overlap", "head_collision", "sfx_overlap"].includes(w.code));
    assert.equal(leftCols.length, 0, `Expected 0 collisions after applying all suggestedFix slots, left: ${JSON.stringify(leftCols)}`);
  });

  await rec.runCase("R5-03", "planted", "Client StudioLib.analyzePanelLayout matches server structured {code,bubbleId,target,message,suggestedFix}", async () => {
    const src = fs.readFileSync(path.join(process.cwd(), "site", "studio_client_lib.js"), "utf8");
    class SandboxURL extends URL {
      static createObjectURL() { return ""; }
      static revokeObjectURL() {}
    }
    const sandbox = {
      window: {},
      console,
      Blob: class {},
      URL: SandboxURL,
      document: { createElement: () => ({ click() {}, remove() {}, setAttribute() {} }) }
    };
    vm.runInNewContext(src, sandbox, { filename: "site/studio_client_lib.js" });
    const p4 = createStarterCyberLotusEpisode(1700000000000);
    p4.panels[3].bubbles["en-US"][0] = {
      bubbleId: "p4-b1-en-US",
      speaker: "LINH",
      style: "thought",
      text: "Visor collision check!",
      sfx: "THUMP",
      x: 130,
      y: 120,
      width: 215,
      readingOrder: 1
    };
    const srvPrev = previewPanelSvg(p4, 4, "en-US");
    const cliPrev = sandbox.window.StudioLib.analyzePanelLayout(p4, p4.panels[3], "en-US");
    assert.ok(cliPrev.warnings.length > 0 && typeof cliPrev.warnings[0] === "object", `Client analyzePanelLayout must return structured objects, got ${JSON.stringify(cliPrev.warnings)}`);
    const cw = cliPrev.warnings.find((w) => w.code === "head_collision");
    const sw = srvPrev.warnings.find((w) => w.code === "head_collision");
    assert.ok(cw && sw, "Expected head_collision on both client and server");
    assert.equal(cw.bubbleId, sw.bubbleId);
    assert.equal(cw.target, sw.target);
    assert.ok(cw.suggestedFix && Number.isFinite(cw.suggestedFix.x) && Number.isFinite(cw.suggestedFix.y) && Number.isFinite(cw.suggestedFix.width));
  });

  await rec.runCase("R5-04", "planted", "HTTP/CORS method hygiene: OPTIONS 204, HEAD 200, DELETE /mcp/v2 -> 405+Allow, nosniff & referrer-policy", async () => {
    const h = makeHarness();
    const opt = await h.req("/mcp/v2", { method: "OPTIONS" });
    assert.equal(opt.status, 204);
    assert.ok(opt.headers.get("access-control-allow-origin"));

    const hCard = await h.req("/.well-known/mcp/server-card.json", { method: "HEAD" });
    assert.equal(hCard.status, 200, `HEAD server-card returned ${hCard.status}`);
    assert.equal((await hCard.text()).length, 0, "HEAD response must have empty body");

    const hEps = await h.req("/v1/studio/episodes", { method: "HEAD" });
    assert.equal(hEps.status, 200, `HEAD /v1/studio/episodes returned ${hEps.status}`);

    const badMcpMethod = await h.req("/mcp/v2", { method: "DELETE" });
    assert.equal(badMcpMethod.status, 405, `DELETE /mcp/v2 returned ${badMcpMethod.status} instead of 405`);
    assert.ok(badMcpMethod.headers.get("allow"), "405 on /mcp/v2 missing Allow header");

    const badEpMethod = await h.req("/v1/studio/episodes/cyber-lotus-ep01", { method: "POST" });
    assert.equal(badEpMethod.status, 405, `POST /v1/studio/episodes/:id returned ${badEpMethod.status} instead of 405`);
    assert.ok(badEpMethod.headers.get("allow"), "405 on /v1/studio/episodes/:id missing Allow header");

    const jsonRes = await h.req("/v1/studio/episodes");
    assert.equal(jsonRes.headers.get("x-content-type-options"), "nosniff", "JSON response missing nosniff");
    assert.equal(jsonRes.headers.get("referrer-policy"), "no-referrer", "JSON response missing referrer-policy: no-referrer");

    const expRes = await h.req("/v1/studio/episodes/cyber-lotus-ep01/export/webtoon_html?locale=vi-VN");
    assert.equal(expRes.headers.get("x-content-type-options"), "nosniff", "HTML export missing nosniff");
    assert.equal(expRes.headers.get("referrer-policy"), "no-referrer", "HTML export missing referrer-policy: no-referrer");
  });

  await rec.runCase("R5-05", "control", "Full 7-step Vietnamese Cyberpunk self-dog episode (saigon-mua-tim-ep02) end-to-end", async () => {
    const h = makeHarness();
    const epId = "saigon-mua-tim-ep02";
    const cr = await h.mcpTool("studio.episode.create", {
      episodeId: epId,
      seriesSlug: "saigon-mua-tim",
      title: "Sài Gòn Mưa Tím — Tập 02: Trạm Phát Cuối Cùng",
      genre: "Cyberpunk Noir",
      locale: "vi-VN",
      panelCount: 6
    });
    assert.equal(cr.result.isError, false);

    const bi = await h.mcpTool("studio.bible.upsert", {
      episodeId: epId,
      world: {
        setting: "Sài Gòn năm 2099 — cầu kính vượt sông dưới cơn mưa neon tím.",
        lighting: "Tím điện (#7c3aed) và xanh ngọc bích (#0f766e).",
        artStyle: "Cyberpunk Graphic Novel"
      },
      characters: [
        { characterId: "char-vy", name: "Vy Nguyễn", role: "Kỹ sư sóng", primaryHex: "#0f766e", secondaryHex: "#ccfbf1", outfit: "Áo khoác mưa chống nhiễu" },
        { characterId: "char-nam", name: "Nam Trần", role: "Trinh sát", primaryHex: "#7c3aed", secondaryHex: "#ede9fe", outfit: "Áo choàng sợi quang" }
      ]
    });
    assert.equal(bi.result.isError, false);

    const logline = "Vy và Nam giải mã tín hiệu cầu cứu phát từ trạm phát sóng đã chìm 12 năm trước.";
    const ar = await h.mcpTool("studio.arc.upsert", {
      episodeId: epId,
      logline,
      act1: "Thu được sóng mang tím lạ giữa cơn mưa đêm.",
      act2: "Xâm nhập buồng lái trạm cũ và đối mặt AI canh giữ.",
      act3: "Kích hoạt ăng-ten khẩn cấp trước khi mực nước dâng.",
      cliffhanger: "Tín hiệu thực ra được gửi từ tương lai 48 giờ sau.",
      tensionCurve: [30, 48, 66, 80, 92, 98]
    });
    assert.equal(ar.result.isError, false);

    const ly = await h.mcpTool("studio.layout.upsert", {
      episodeId: epId,
      mode: "webtoon",
      gutterPx: 14,
      columns: 1,
      showSafeZones: true
    });
    assert.equal(ly.result.isError, false);

    const panelsSpec = [
      { panelIndex: 1, title: "Mưa Tím Trên Cầu", camera: "high-crane", lens: "24mm", description: "Toàn cảnh Sài Gòn mưa tím nhìn từ cầu kính.", consistencyBps: 9400, layers: { character: { characterId: "char-vy", pose: "distant" }, prop: { propType: "tower" }, fx: { fxType: "rain" } } },
      { panelIndex: 2, title: "Bắt Sóng", camera: "two-shot", lens: "35mm", description: "Vy và Nam kiểm tra máy dò tín hiệu.", consistencyBps: 9450, layers: { character: { characterId: "char-vy", pose: "duo" }, prop: { propType: "console" }, fx: { fxType: "glow" } } },
      { panelIndex: 3, title: "Dao Động Ký", camera: "macro-insert", lens: "85mm", description: "Màn hình dao động ký khóa tần số tím.", consistencyBps: 9500, layers: { character: { characterId: "char-vy", pose: "hands" }, prop: { propType: "oscilloscope" }, fx: { fxType: "scanline" } } },
      { panelIndex: 4, title: "Chữ Ký Của Vy", camera: "dutch-closeup", lens: "50mm", description: "Cận cảnh kính quang học phản chiếu mã khóa.", consistencyBps: 9600, layers: { character: { characterId: "char-vy", pose: "closeup-visor" }, prop: { propType: "none" }, fx: { fxType: "glow" } } },
      { panelIndex: 5, title: "Trên Lan Can Thép", camera: "low-angle", lens: "28mm", description: "Nam cảnh giới trên lan can thép giữa giông bão.", consistencyBps: 9480, layers: { character: { characterId: "char-nam", pose: "action" }, prop: { propType: "rail" }, fx: { fxType: "rain" } } },
      { panelIndex: 6, title: "Cột Sáng Bùng Nổ", camera: "vertical-splash", lens: "18mm", description: "Trạm phát sóng bùng sáng xuyên mây tím.", consistencyBps: 9550, layers: { character: { characterId: "char-vy", pose: "duo" }, prop: { propType: "tower" }, fx: { fxType: "burst" } } }
    ];
    const bp = await h.mcpTool("studio.panel.batch_upsert", { episodeId: epId, panels: panelsSpec });
    assert.equal(bp.result.isError, false);
    assert.deepEqual(bp.data.updatedPanels, [1, 2, 3, 4, 5, 6]);

    const lines = [
      ["Đêm mưa tím ở trạm phát cuối cùng.", "Purple rain over the last tower.", "紫の雨が降る最後の送信塔。", "보랏빛 비가 내리는 마지막 송신탑."],
      ["Tần số này không thể tồn tại!", "This frequency cannot exist!", "この周波数は存在しないはず！", "이 주파수는 존재할 수 없어!"],
      ["Khóa pha hoàn tất rồi.", "Phase lock complete.", "位相ロック完了。", "위상 잠금 완료."],
      ["Đó là mã hóa của chính tôi!", "That is my own cipher!", "私自身の暗号鍵よ！", "내 자신의 암호 키잖아!"],
      ["Rút ngay, drone đang tới!", "Move, drones incoming!", "撤収だ、ドローンが来る！", "움직여, 드론이 오고 있어!"],
      ["Trạm phát vừa bật lên!", "The relay just ignited!", "中継塔が点火した！", "중계탑이 점화됐어!"]
    ];
    const locList = ["vi-VN", "en-US", "ja-JP", "ko-KR"];
    const entries = [];
    for (let p = 0; p < 6; p++) {
      for (let li = 0; li < 4; li++) {
        entries.push({
          panelIndex: p + 1,
          locale: locList[li],
          bubbleId: `p${p + 1}-b1-${locList[li]}`,
          speaker: p === 4 ? "NAM" : "VY",
          style: p === 0 ? "caption" : p === 3 ? "thought" : p >= 4 ? "shout" : "ellipse",
          text: lines[p][li],
          sfx: p === 5 ? "ẦM!" : "",
          x: 14,
          y: 10,
          width: 248,
          readingOrder: 1
        });
      }
    }
    const tr = await h.mcpTool("studio.episode.translate_batch", { episodeId: epId, entries });
    assert.equal(tr.result.isError, false);
    assert.equal(tr.data.updatedCount, 24);

    // Check preview_svg on all 6 panels; apply suggestedFix if any warning occurs
    for (let p = 1; p <= 6; p++) {
      const prev = await h.mcpTool("studio.episode.preview_svg", { episodeId: epId, panelIndex: p, locale: "vi-VN" });
      assert.equal(prev.result.isError, false);
      const cols = prev.data.warnings.filter((w) => ["bubble_overlap", "head_collision", "sfx_overlap"].includes(w.code));
      if (cols.length > 0 && cols[0].suggestedFix) {
        const f = cols[0].suggestedFix;
        await h.mcpTool("studio.bubble.upsert", {
          episodeId: epId,
          panelIndex: p,
          locale: "vi-VN",
          bubbleId: `p${p}-b1-vi-VN`,
          speaker: p === 5 ? "NAM" : "VY",
          text: lines[p - 1][0],
          sfx: p === 6 ? "ẦM!" : "",
          x: f.x,
          y: f.y,
          width: f.width
        });
        const re = await h.mcpTool("studio.episode.preview_svg", { episodeId: epId, panelIndex: p, locale: "vi-VN" });
        assert.equal(re.data.warnings.filter((w) => ["bubble_overlap", "head_collision", "sfx_overlap"].includes(w.code)).length, 0);
      }
    }

    const qc = await h.mcpTool("studio.qc.evaluate", { episodeId: epId });
    assert.ok(qc.data.weightedOodaBps >= 8400);
    assert.equal(qc.data.eligibleToPublish, false);
    assert.equal((await h.mcpTool("studio.episode.publish", { episodeId: epId, ownerApproved: false })).data.published, false);
    const pub = await h.mcpTool("studio.episode.publish", { episodeId: epId, ownerApproved: true, note: "R5 showcase release" });
    assert.equal(pub.data.published, true);
    assert.equal(pub.data.release.receipt.schema, "calc_receipt_v2");

    for (const fmt of ["webtoon_html", "print_html", "layered_svg_json", "comicinfo_xml", "otio_9x16", "markdown_script"]) {
      const exp = await h.mcpTool("studio.episode.export", { episodeId: epId, format: fmt, locale: "vi-VN" });
      assert.equal(exp.result.isError, false, `Export ${fmt} failed`);
      const body = exp.data.body;
      assert.ok(!body.includes("Summarize the episode conflict in one compelling sentence."), `Placeholder left in ${fmt}`);
      assert.ok(!hasUnsafeAttributeOrTag(body));
      assert.ok(!/\bNaN(?:px)?\b/.test(body) && !/\bundefined\b/.test(body));
      if (fmt === "comicinfo_xml") assert.ok(body.includes(`<Summary>${logline}</Summary>`));
      if (fmt === "layered_svg_json") assert.equal(JSON.parse(body).panels.length, 6);
      if (fmt === "otio_9x16") assert.equal(JSON.parse(body).OTIO_SCHEMA, "Timeline.1");
      if (fmt === "webtoon_html" || fmt === "print_html") assert.ok(body.includes('width="360" height="220"'));
    }
  });

  return rec;
}

// ============================================================================
// 14. Round 6 String-Escape Depth Fuzz, ETag/304, QC Remediation & Token Efficiency
// ============================================================================
async function suiteRound6Hardening() {
  const rec = makeSuiteRecorder("round6-hardening");

  await rec.runCase("R6-01", "planted", "assertJsonNestingDepth handles escaped quotes, trailing backslashes, multibyte UTF-8 & literal braces", async () => {
    const h = makeHarness();
    await h.mcpTool("studio.episode.create", { episodeId: "r6-esc", seriesSlug: "r6", title: "Esc", locale: "en-US", panelCount: 1 });
    // 5000 literal '{' inside a JSON string MUST be accepted (200, NOT false-positive 400!)
    const litBraces = JSON.stringify({
      jsonrpc: "2.0",
      id: "lit",
      method: "tools/call",
      params: { name: "studio.arc.upsert", arguments: { episodeId: "r6-esc", logline: "{".repeat(300) + " tiếng Việt 🚀" } }
    });
    const rLit = await h.mcpRaw(litBraces);
    assert.equal(rLit.status, 200, `Literal braces inside string falsely rejected: HTTP ${rLit.status}`);
    assert.equal((await rLit.json()).result.isError, false);

    // Escaped quote followed by braces inside string -> valid 200
    const escQuote = `{"jsonrpc":"2.0","id":"eq","method":"tools/call","params":{"name":"studio.arc.upsert","arguments":{"episodeId":"r6-esc","logline":"\\"{{{{[[[["}}}`;
    const rEq = await h.mcpRaw(escQuote);
    assert.equal(rEq.status, 200, `Escaped quote string falsely rejected: HTTP ${rEq.status}`);
    assert.equal((await rEq.json()).result.isError, false);

    // Trailing escaped backslash (closed string!) followed by 40-deep bomb -> MUST reject 400!
    const trailBsBomb = `{"s":"\\\\\\\\","x":` + `{"a":`.repeat(40) + `1` + `}`.repeat(40) + `}`;
    const rBs = await h.mcpRaw(trailBsBomb);
    assert.equal(rBs.status, 400, `Trailing escaped backslash fooled depth guard: HTTP ${rBs.status}`);
    const rBsRest = await h.req("/v1/studio/episodes/r6-esc", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: trailBsBomb
    });
    assert.equal(rBsRest.status, 400, `REST trailing escaped backslash fooled depth guard: HTTP ${rBsRest.status}`);

    // Pure string of 5000 literal '{' on REST PUT description/setting -> valid depth <= 4 (must NOT 400 on depth!)
    const ep = (await h.mcpTool("studio.episode.get", { episodeId: "r6-esc" })).data.episode;
    ep.world.setting = "{".repeat(500);
    const r500 = await h.req("/v1/studio/episodes/r6-esc", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(ep)
    });
    assert.equal(r500.status, 200, `500 literal braces in world.setting falsely rejected: HTTP ${r500.status}`);
  });

  await rec.runCase("R6-02", "planted", "ETag + If-None-Match -> 304 Not Modified on /v1/studio/assets and cas/ R2 objects with CSP+nosniff+immutable", async () => {
    const h = makeHarness();
    await h.req("/v1/case-study/generate", { method: "POST" });
    const up = await h.req("/v1/studio/assets", {
      method: "POST",
      headers: { "content-type": "image/svg+xml" },
      body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#0f766e"/></svg>`
    });
    assert.equal(up.status, 201);
    const { asset } = await up.json();

    const g1 = await h.req(asset.url);
    assert.equal(g1.status, 200);
    const etag = g1.headers.get("etag");
    assert.ok(etag, "Missing ETag on GET /v1/studio/assets/:sha256");
    assert.ok((g1.headers.get("cache-control") || "").includes("immutable"), "Missing immutable Cache-Control on asset");
    assert.equal(g1.headers.get("content-security-policy"), "sandbox");
    assert.equal(g1.headers.get("x-content-type-options"), "nosniff");

    const g304 = await h.req(asset.url, { headers: { "if-none-match": etag } });
    assert.equal(g304.status, 304, `Expected 304 Not Modified for matching ETag ${etag}, got ${g304.status}`);
    assert.equal(g304.headers.get("content-security-policy"), "sandbox");
    assert.equal(g304.headers.get("x-content-type-options"), "nosniff");

    const casPath = "/v1/aliendb/r2/object/" + encodeURIComponent("cas/sha256/ep01-p4-character-inpaint-v2.svg");
    const c1 = await h.req(casPath);
    assert.equal(c1.status, 200);
    const cEtag = c1.headers.get("etag");
    assert.ok(cEtag, "Missing ETag on GET /v1/aliendb/r2/object/cas/...");
    assert.ok((c1.headers.get("cache-control") || "").includes("immutable"), "Missing immutable Cache-Control on cas/ object");
    assert.equal(c1.headers.get("content-security-policy"), "sandbox");
    assert.equal(c1.headers.get("x-content-type-options"), "nosniff");

    const c304 = await h.req(casPath, { headers: { "if-none-match": cEtag } });
    assert.equal(c304.status, 304, `Expected 304 on cas/ object for matching ETag ${cEtag}, got ${c304.status}`);
  });

  await rec.runCase("R6-03", "planted", "studio.qc.evaluate emits structured remediation[] referencing real MCP tools", async () => {
    const h = makeHarness();
    const listRes = await (await h.mcpRaw({ jsonrpc: "2.0", id: "tl", method: "tools/list" })).json();
    const validTools = new Set(listRes.result.tools.map((t) => t.name));

    await h.mcpTool("studio.episode.create", { episodeId: "r6-qc", seriesSlug: "r6", title: "QC", locale: "en-US", panelCount: 1 });
    const ep = (await h.mcpTool("studio.episode.get", { episodeId: "r6-qc" })).data.episode;
    ep.characters[0].primaryHex = "bad-hex";
    ep.panels[0].consistencyBps = 7200;
    ep.panels[0].bubbles["en-US"] = [];
    ep.ownerApproved = false;
    await h.r2.put("studio/episodes/r6-qc.json", JSON.stringify(ep), { httpMetadata: { contentType: "application/json" } });

    const qc = await h.mcpTool("studio.qc.evaluate", { episodeId: "r6-qc" });
    assert.equal(qc.result.isError, false);
    assert.equal(qc.data.eligibleToPublish, false);
    assert.ok(Array.isArray(qc.data.remediation) && qc.data.remediation.length >= 3, `Expected >=3 remediation items, got ${JSON.stringify(qc.data.remediation)}`);
    for (const rem of qc.data.remediation) {
      assert.ok(validTools.has(rem.tool), `remediation references unknown MCP tool: '${rem.tool}'`);
      assert.ok(typeof rem.hint === "string" && rem.hint.length >= 10, `remediation hint too terse: ${JSON.stringify(rem)}`);
    }
  });

  await rec.runCase("R6-04", "control", "MCP discovery token-efficiency budgets: server/discover <16KB & tools/list <28KB", async () => {
    const h = makeHarness();
    const discText = await (await h.mcpRaw({ jsonrpc: "2.0", id: "d", method: "server/discover" })).text();
    const listText = await (await h.mcpRaw({ jsonrpc: "2.0", id: "l", method: "tools/list" })).text();
    const discBytes = Buffer.byteLength(discText, "utf8");
    const listBytes = Buffer.byteLength(listText, "utf8");
    assert.ok(discBytes < 16000, `server/discover ${discBytes}B >= 16000B`);
    assert.ok(listBytes < 28000, `tools/list ${listBytes}B >= 28000B`);
  });

  return rec;
}

// ============================================================================
// 15. Round 7 MIME Magic-Byte Spoof, Unicode BiDi, summaryOnly, Client Remediation & 50x WASM Leak
// ============================================================================
async function suiteRound7Hardening() {
  const rec = makeSuiteRecorder("round7-hardening");

  await rec.runCase("R7-01", "planted", "Magic-byte MIME sniffing rejects spoofed PNG/JPEG/WEBP/JSON/SVG/text uploads & accepts valid controls", async () => {
    const h = makeHarness();
    const pngHdr = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
    const jpgHdr = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
    const webpHdr = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x04, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);

    const spoofs = [
      ["png-html", "image/png", new TextEncoder().encode("<html>fake</html>"), [400, 415]],
      ["jpeg-png", "image/jpeg", pngHdr, [400, 415]],
      ["webp-jpeg", "image/webp", jpgHdr, [400, 415]],
      ["json-bad", "application/json", new TextEncoder().encode("{bad-json"), [400, 415]],
      ["svg-plain", "image/svg+xml", new TextEncoder().encode("not an svg at all"), [400, 415]],
      ["txt-binary", "text/plain", new Uint8Array([0x41, 0x00, 0x42]), [400, 415]]
    ];
    for (const [label, ct, body, okStatuses] of spoofs) {
      const r = await h.req("/v1/studio/assets", { method: "POST", headers: { "content-type": ct }, body });
      assert.ok(okStatuses.includes(r.status), `MIME spoof '${label}' returned HTTP ${r.status} (expected ${okStatuses.join("/")})`);
    }

    const controls = [
      ["png-ok", "image/png", pngHdr],
      ["jpg-ok", "image/jpeg", jpgHdr],
      ["webp-ok", "image/webp", webpHdr],
      ["svg-ok", "image/svg+xml", new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="4" height="4"/></svg>`)],
      ["json-ok", "application/json", new TextEncoder().encode(`{"ok":true}`)],
      ["txt-ok", "text/plain", new TextEncoder().encode("Hello Sài Gòn!")]
    ];
    for (const [label, ct, body] of controls) {
      const r = await h.req("/v1/studio/assets", { method: "POST", headers: { "content-type": ct }, body });
      assert.equal(r.status, 201, `Valid control '${label}' rejected with HTTP ${r.status}`);
    }
  });

  await rec.runCase("R7-02", "planted", "Unicode BiDi / Trojan-Source controls stripped from content and rejected in IDs", async () => {
    const h = makeHarness();
    const badId = await h.mcpTool("studio.episode.create", { episodeId: "ep\u202Eevil", seriesSlug: "bidi", title: "Bad", locale: "en-US" });
    assert.equal(badId.result.isError, true, "BiDi RLO in episodeId must be rejected!");

    const bidi = "\u202E\u2066\u200E\u2028";
    const cr = await h.mcpTool("studio.episode.create", {
      episodeId: "r7-bidi",
      seriesSlug: "bidi",
      title: `Safe${bidi}Title`,
      locale: "en-US",
      panelCount: 1
    });
    assert.equal(cr.result.isError, false);
    await h.mcpTool("studio.bubble.upsert", {
      episodeId: "r7-bidi",
      panelIndex: 1,
      locale: "en-US",
      speaker: `LI${bidi}NH`,
      text: `Hello${bidi}World`,
      sfx: `BA${bidi}M`
    });
    for (const fmt of ["webtoon_html", "comicinfo_xml", "layered_svg_json", "markdown_script"]) {
      const exp = await h.mcpTool("studio.episode.export", { episodeId: "r7-bidi", format: fmt, locale: "en-US" });
      assert.equal(exp.result.isError, false);
      assert.ok(
        !/[\u202A-\u202E\u2066-\u2069\u200E-\u200F\u2028-\u2029]/.test(exp.data.body),
        `BiDi/invisible control leaked into ${fmt}!`
      );
    }
  });

  await rec.runCase("R7-03", "planted", "Opt-in summaryOnly:true returns <1,500B on studio.episode.create and studio.episode.get", async () => {
    const h = makeHarness();
    const crRaw = await (await h.mcpRaw({
      jsonrpc: "2.0",
      id: "cr",
      method: "tools/call",
      params: {
        name: "studio.episode.create",
        compact: true,
        arguments: { episodeId: "r7-sum", seriesSlug: "sum", title: "Summary Ep", locale: "en-US", panelCount: 4, summaryOnly: true }
      }
    })).text();
    assert.equal(JSON.parse(crRaw).result.isError, false);
    assert.ok(Buffer.byteLength(crRaw, "utf8") < 1500, `create summaryOnly=${Buffer.byteLength(crRaw, "utf8")}B (>=1500B)`);

    const getSumRaw = await (await h.mcpRaw({
      jsonrpc: "2.0",
      id: "gs",
      method: "tools/call",
      params: { name: "studio.episode.get", compact: true, arguments: { episodeId: "r7-sum", summaryOnly: true } }
    })).text();
    assert.equal(JSON.parse(getSumRaw).result.isError, false);
    assert.ok(Buffer.byteLength(getSumRaw, "utf8") < 1500, `get summaryOnly=${Buffer.byteLength(getSumRaw, "utf8")}B (>=1500B)`);

    const getFullRaw = await (await h.mcpRaw({
      jsonrpc: "2.0",
      id: "gf",
      method: "tools/call",
      params: { name: "studio.episode.get", arguments: { episodeId: "r7-sum" } }
    })).text();
    assert.ok(Buffer.byteLength(getFullRaw, "utf8") > 5000, "Default full get must remain backward-compatible");
  });

  await rec.runCase("R7-04", "planted", "Client StudioLib.evaluateQc remediation[] matches server evaluateEpisodeQc", async () => {
    const src = fs.readFileSync(path.join(process.cwd(), "site", "studio_client_lib.js"), "utf8");
    class SandboxURL extends URL { static createObjectURL() { return ""; } static revokeObjectURL() {} }
    const sandbox = { window: {}, console, Blob: class {}, URL: SandboxURL, document: { createElement: () => ({ click() {}, remove() {} }) } };
    vm.runInNewContext(src, sandbox, { filename: "site/studio_client_lib.js" });
    const ep = createStarterCyberLotusEpisode(1700000000000);
    ep.characters[0].primaryHex = "bad-hex";
    ep.panels[0].consistencyBps = 7200;
    ep.panels[0].bubbles["en-US"] = [];
    ep.activeLocale = "en-US";
    ep.ownerApproved = false;
    const k = instantiateAlienDbKernel(wasmMod);
    const srv = evaluateEpisodeQc(ep, k.exports);
    const cli = sandbox.window.StudioLib.evaluateQc(ep, k.exports);
    assert.ok(Array.isArray(cli.remediation) && cli.remediation.length > 0, `Client evaluateQc missing remediation[]`);
    const srvTools = new Set(srv.remediation.map((r) => `${r.severity}:${r.tool}`));
    const cliTools = new Set(cli.remediation.map((r) => `${r.severity}:${r.tool}`));
    assert.deepEqual([...cliTools].sort(), [...srvTools].sort(), `remediation[] mismatch client=${[...cliTools]} vs server=${[...srvTools]}`);
  });

  await rec.runCase("R7-05", "planted", "50x WASM alloc+run+export+verify+free has flat linear-memory byteLength (zero leak)", async () => {
    const k = instantiateAlienDbKernel(wasmMod);
    const e = k.exports;
    const cap = 65536;
    let baselineBytes = 0;
    for (let i = 0; i < 50; i++) {
      const ptr = Number(e.alien_wasm_alloc(cap)) >>> 0;
      assert.ok(ptr > 0, `alloc failed at iter ${i}`);
      const jlen = e.world_wasm_run_case_study_json(ptr, cap);
      assert.ok(jlen > 400);
      const clen = e.world_wasm_export_r2_object_bytes(3, ptr, cap);
      assert.ok(clen > 2000);
      assert.equal(e.world_wasm_verify_r2_adbw(2, ptr, clen), 87);
      e.alien_wasm_free(ptr, cap);
      if (i === 1) baselineBytes = e.memory.buffer.byteLength;
    }
    const finalBytes = e.memory.buffer.byteLength;
    assert.equal(finalBytes, baselineBytes, `WASM linear memory leaked over 50 iters: ${baselineBytes} -> ${finalBytes}`);
  });

  return rec;
}

// ============================================================================
// 16. Round 8 Max-Scale (24 panels x 4 locales = 96 bubbles), Duplicate IDs, 0-Panel & Oversized Fields
// ============================================================================
async function suiteRound8ScaleAndEdges() {
  const rec = makeSuiteRecorder("round8-scale-edges");

  await rec.runCase("R8-01", "control", "Max-scale 24-panel x 4-locale (96 bubbles) batch_upsert + translate_batch + QC + search + 6 exports", async () => {
    const h = makeHarness();
    const epId = "r8-max24";
    const cr = await h.mcpTool("studio.episode.create", {
      episodeId: epId,
      seriesSlug: "scale",
      title: "Max Scale 24-Panel Episode",
      locale: "vi-VN",
      panelCount: 24,
      summaryOnly: true
    });
    assert.equal(cr.result.isError, false);

    const panels24 = Array.from({ length: 24 }, (_, i) => ({
      panelIndex: i + 1,
      title: `Panel ${i + 1}`,
      camera: i % 2 === 0 ? "medium-shot" : "dutch-closeup",
      lens: "35mm",
      description: `Action framing and lighting beat for panel ${i + 1}.`,
      consistencyBps: 9400,
      layers: {
        character: { pose: i % 4 === 0 ? "duo" : i % 4 === 1 ? "closeup-visor" : i % 4 === 2 ? "action" : "distant" },
        prop: { propType: i % 3 === 0 ? "console" : i % 3 === 1 ? "oscilloscope" : "tower" },
        fx: { fxType: i % 2 === 0 ? "rain" : "glow" }
      }
    }));
    const bp = await h.mcpTool("studio.panel.batch_upsert", { episodeId: epId, panels: panels24 });
    assert.equal(bp.result.isError, false);
    assert.equal(bp.data.panelCount, 24);

    const locs = ["vi-VN", "en-US", "ja-JP", "ko-KR"];
    const entries96 = [];
    for (let p = 1; p <= 24; p++) {
      for (const loc of locs) {
        entries96.push({
          panelIndex: p,
          locale: loc,
          bubbleId: `p${p}-b1-${loc}`,
          speaker: "LINH",
          style: "ellipse",
          text: `${loc} panel ${p} dialogue signal locked.`,
          sfx: p === 24 ? "BOOM" : "",
          x: 14,
          y: 10,
          width: 248,
          readingOrder: 1
        });
      }
    }
    const tr = await h.mcpTool("studio.episode.translate_batch", { episodeId: epId, entries: entries96 });
    assert.equal(tr.result.isError, false);
    assert.equal(tr.data.updatedCount, 96);

    const qc = await h.mcpTool("studio.qc.evaluate", { episodeId: epId });
    assert.equal(qc.result.isError, false);
    assert.ok(qc.data.weightedOodaBps >= 8400);

    const srch = await h.mcpTool("comic.search", { episodeId: epId, query: "panel 24" });
    assert.equal(srch.result.isError, false);
    assert.ok(srch.data.count >= 4);

    for (const fmt of ["webtoon_html", "print_html", "layered_svg_json", "comicinfo_xml", "otio_9x16", "markdown_script"]) {
      const exp = await h.mcpTool("studio.episode.export", { episodeId: epId, format: fmt, locale: "vi-VN" });
      assert.equal(exp.result.isError, false, `24-panel export ${fmt} failed`);
      assert.ok(exp.data.body.length > 100);
      assert.ok(!/\bNaN(?:px)?\b/.test(exp.data.body), `NaN in 24-panel ${fmt}`);
      if (fmt === "layered_svg_json") assert.equal(JSON.parse(exp.data.body).panels.length, 24);
      if (fmt === "comicinfo_xml") assert.ok(exp.data.body.includes("<PageCount>24</PageCount>"));
    }
  });

  await rec.runCase("R8-02", "planted", "Duplicate bubbleId updates in place (no duplicate rows) & oversized speaker/SFX rejected", async () => {
    const h = makeHarness();
    await h.mcpTool("studio.episode.create", { episodeId: "r8-dup", seriesSlug: "r8", title: "Dup", locale: "en-US", panelCount: 1 });
    await h.mcpTool("studio.bubble.upsert", { episodeId: "r8-dup", panelIndex: 1, locale: "en-US", bubbleId: "p1-b1-en-US", text: "First" });
    const dup = await h.mcpTool("studio.bubble.upsert", { episodeId: "r8-dup", panelIndex: 1, locale: "en-US", bubbleId: "p1-b1-en-US", text: "Replaced" });
    assert.equal(dup.result.isError, false);
    assert.equal(dup.data.bubbleCount, 1, `Duplicate bubbleId created extra row: count=${dup.data.bubbleCount}`);

    const badSpeaker = await h.mcpTool("studio.bubble.upsert", {
      episodeId: "r8-dup",
      panelIndex: 1,
      locale: "en-US",
      speaker: "S".repeat(200),
      text: "Ok"
    });
    assert.equal(badSpeaker.result.isError, true, "Oversized speaker (200 chars) must be rejected!");

    const badSfx = await h.mcpTool("studio.bubble.upsert", {
      episodeId: "r8-dup",
      panelIndex: 1,
      locale: "en-US",
      sfx: "X".repeat(200),
      text: "Ok"
    });
    assert.equal(badSfx.result.isError, true, "Oversized SFX (200 chars) must be rejected!");
  });

  await rec.runCase("R8-03", "planted", "0-panel episode directly in R2 fails closed on QC/publish and exports cleanly without divide-by-zero/NaN", async () => {
    const h = makeHarness();
    await h.mcpTool("studio.episode.create", { episodeId: "r8-zero", seriesSlug: "r8", title: "Zero", locale: "en-US", panelCount: 1 });
    const ep = (await h.mcpTool("studio.episode.get", { episodeId: "r8-zero" })).data.episode;
    ep.panels = [];
    ep.ownerApproved = true;
    await h.r2.put("studio/episodes/r8-zero.json", JSON.stringify(ep), { httpMetadata: { contentType: "application/json" } });

    const qc = await h.mcpTool("studio.qc.evaluate", { episodeId: "r8-zero" });
    assert.equal(qc.result.isError, false);
    assert.equal(qc.data.eligibleToPublish, false, "0-panel episode must NOT be eligible to publish!");
    assert.ok(Number.isFinite(qc.data.weightedOodaBps) && !Number.isNaN(qc.data.weightedOodaBps));
    const pub = await h.mcpTool("studio.episode.publish", { episodeId: "r8-zero", ownerApproved: true });
    assert.equal(pub.data.published, false, "0-panel episode must NOT publish!");
    for (const fmt of ["webtoon_html", "print_html", "layered_svg_json", "comicinfo_xml", "otio_9x16", "markdown_script"]) {
      const exp = await h.mcpTool("studio.episode.export", { episodeId: "r8-zero", format: fmt, locale: "en-US" });
      assert.equal(exp.result.isError, false, `0-panel export ${fmt} crashed!`);
      assert.ok(!/\bNaN(?:px)?\b/.test(exp.data.body), `NaN leaked in 0-panel ${fmt}`);
    }
  });

  return rec;
}

// ============================================================================
// 17. Round 9 Idempotent Publish, 24x4 XSS/BiDi/Unicode Chaos & Direct WASM LWW Fuzz
// ============================================================================
async function suiteRound9Hardening() {
  const rec = makeSuiteRecorder("round9-hardening");

  await rec.runCase("R9-01", "planted", "Idempotent studio.episode.publish returns idempotentReplay:true on unchanged replay and v2 on mutation", async () => {
    const h = makeHarness();
    await h.mcpTool("studio.episode.create", { episodeId: "r9-pub", seriesSlug: "r9", title: "Idem Pub", locale: "en-US", panelCount: 1 });
    await h.mcpTool("studio.panel.upsert", { episodeId: "r9-pub", panelIndex: 1, description: "Clear opening scene.", consistencyBps: 9400 });
    await h.mcpTool("studio.bubble.upsert", { episodeId: "r9-pub", panelIndex: 1, locale: "en-US", bubbleId: "p1-b1-en-US", text: "Version 1 line." });

    const p1 = await h.mcpTool("studio.episode.publish", { episodeId: "r9-pub", ownerApproved: true, note: "R9 release" });
    assert.equal(p1.result.isError, false);
    assert.equal(p1.data.published, true);
    const rel1Id = p1.data.release.releaseId;
    const after1 = (await h.mcpTool("studio.episode.get", { episodeId: "r9-pub" })).data.episode;
    assert.equal(after1.releases.length, 1);

    const p1Replay = await h.mcpTool("studio.episode.publish", { episodeId: "r9-pub", ownerApproved: true, note: "R9 release" });
    assert.equal(p1Replay.result.isError, false);
    assert.equal(p1Replay.data.published, true);
    assert.equal(p1Replay.data.idempotentReplay, true, `Expected idempotentReplay:true on unchanged publish, got ${JSON.stringify(p1Replay.data)}`);
    assert.equal(p1Replay.data.release.releaseId, rel1Id);
    const afterReplay = (await h.mcpTool("studio.episode.get", { episodeId: "r9-pub" })).data.episode;
    assert.equal(afterReplay.releases.length, 1, `Duplicate release appended on idempotent replay: ${afterReplay.releases.length}`);

    await h.mcpTool("studio.bubble.upsert", { episodeId: "r9-pub", panelIndex: 1, locale: "en-US", bubbleId: "p1-b1-en-US", text: "Version 2 mutated line." });
    const p2 = await h.mcpTool("studio.episode.publish", { episodeId: "r9-pub", ownerApproved: true, note: "R9 release" });
    assert.equal(p2.result.isError, false);
    assert.equal(p2.data.published, true);
    assert.notEqual(p2.data.idempotentReplay, true, "Mutated episode must create a new release, not idempotentReplay");
    assert.notEqual(p2.data.release.releaseId, rel1Id);
    const after2 = (await h.mcpTool("studio.episode.get", { episodeId: "r9-pub" })).data.episode;
    assert.equal(after2.releases.length, 2);
  });

  await rec.runCase("R9-02", "planted", "24-panel x 4-locale (96 bubbles) XSS + BiDi + emoji + CJK + VI chaos across all 6 exports", async () => {
    const h = makeHarness();
    const epId = "r9-chaos24";
    await h.mcpTool("studio.episode.create", {
      episodeId: epId,
      seriesSlug: "chaos",
      title: "Chaos\u202E<script>alert(1)</script> Sài Gòn 🚀",
      locale: "vi-VN",
      panelCount: 24,
      summaryOnly: true
    });
    const locs = ["vi-VN", "en-US", "ja-JP", "ko-KR"];
    const samples = [
      "Tín hiệu\u202E khóa pha <img src=x onerror=alert(1)> 🚀",
      "Signal\u2066 <foreignObject><script>x</script></foreignObject> ⚡",
      "第9区\u200E・軌道エレベーター <a href='javascript:alert(2)'>x</a> 👩‍🚀",
      "제9구역\u2028 궤도 타워 data:text/html,<script>y</script> 🔥"
    ];
    const entries96 = [];
    for (let p = 1; p <= 24; p++) {
      for (let li = 0; li < 4; li++) {
        entries96.push({
          panelIndex: p,
          locale: locs[li],
          bubbleId: `p${p}-b1-${locs[li]}`,
          speaker: "LINH\u202E",
          style: p % 5 === 0 ? "shout" : "ellipse",
          text: `${samples[li]} #${p}`,
          sfx: p === 24 ? "ẦM\u202E!" : ""
        });
      }
    }
    const tr = await h.mcpTool("studio.episode.translate_batch", { episodeId: epId, entries: entries96 });
    assert.equal(tr.result.isError, false);
    assert.equal(tr.data.updatedCount, 96);

    for (const fmt of ["webtoon_html", "print_html", "layered_svg_json", "comicinfo_xml", "otio_9x16", "markdown_script"]) {
      const exp = await h.mcpTool("studio.episode.export", { episodeId: epId, format: fmt, locale: "vi-VN" });
      assert.equal(exp.result.isError, false, `Chaos export ${fmt} failed`);
      const body = exp.data.body;
      assert.ok(!/[\u202A-\u202E\u2066-\u2069\u200E-\u200F\u2028-\u2029]/.test(body), `BiDi control leaked in chaos ${fmt}`);
      assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(body), `Broken surrogate in chaos ${fmt}`);
      assert.ok(!/\bNaN(?:px)?\b/.test(body) && !/\bundefined\b/.test(body));
      if (fmt === "layered_svg_json") {
        const parsed = JSON.parse(body);
        assert.equal(parsed.panels.length, 24);
        for (const p of parsed.panels) {
          assert.ok(!hasUnsafeAttributeOrTag(p.svg), `Unsafe markup leaked in chaos layered_svg_json panel ${p.panelIndex} SVG`);
        }
      } else if (fmt === "otio_9x16") {
        assert.equal(JSON.parse(body).OTIO_SCHEMA, "Timeline.1");
      } else {
        assert.ok(!hasUnsafeAttributeOrTag(body), `Unsafe markup leaked in chaos ${fmt}`);
      }
    }
  });

  await rec.runCase("R9-03", "planted", "Direct WASM resolve_lww_3way & apply_lww_stage_switch fuzz (corrupt, tie-breaks, step bounds, JSON-inj optionId)", async () => {
    const h = makeHarness();
    const gen = await (await h.req("/v1/case-study/generate", { method: "POST" })).json();
    const baseBytes = h.r2.store.get("aliendb/cyber-lotus/ep01/gen-2/base.adbw").bytes.slice();
    const t0 = Number(gen.write_ms);
    const flipped = baseBytes.slice();
    flipped[flipped.byteLength - 1] ^= 0xff;

    // Helper invoking resolve_lww_3way directly
    const run3Way = (mem, loc, r2) => {
      const k = instantiateAlienDbKernel(wasmMod);
      const e = k.exports;
      const pktLen = 56 + mem.bytes.byteLength + loc.bytes.byteLength + r2.bytes.byteLength;
      const pIn = Number(e.alien_wasm_alloc(Math.max(262144, pktLen))) >>> 0;
      const pJson = Number(e.alien_wasm_alloc(32768)) >>> 0;
      const pAdbw = Number(e.alien_wasm_alloc(98304)) >>> 0;
      try {
        const pkt = new Uint8Array(pktLen);
        const dv = new DataView(pkt.buffer);
        dv.setBigUint64(0, BigInt(t0 + 100), true);
        dv.setBigUint64(8, BigInt(mem.ms), true); dv.setUint32(16, mem.cnt >>> 0, true); dv.setUint32(20, mem.bytes.byteLength, true);
        dv.setBigUint64(24, BigInt(loc.ms), true); dv.setUint32(32, loc.cnt >>> 0, true); dv.setUint32(36, loc.bytes.byteLength, true);
        dv.setBigUint64(40, BigInt(r2.ms), true); dv.setUint32(48, r2.cnt >>> 0, true); dv.setUint32(52, r2.bytes.byteLength, true);
        pkt.set(mem.bytes, 56);
        pkt.set(loc.bytes, 56 + mem.bytes.byteLength);
        pkt.set(r2.bytes, 56 + mem.bytes.byteLength + loc.bytes.byteLength);
        new Uint8Array(e.memory.buffer, pIn, pktLen).set(pkt);
        const n = e.world_wasm_resolve_lww_3way(pIn, pktLen, pJson, 32768, pAdbw, 98304);
        if (n <= 0) return { rc: n };
        return { rc: n, outcome: JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer, pJson, n))) };
      } finally {
        e.alien_wasm_free(pAdbw, 98304);
        e.alien_wasm_free(pJson, 32768);
        e.alien_wasm_free(pIn, Math.max(262144, pktLen));
      }
    };

    // All corrupt/truncated -> fails cleanly (<=0)
    const allBad = run3Way({ ms: t0, cnt: 0, bytes: flipped }, { ms: t0, cnt: 0, bytes: new Uint8Array([1, 2, 3]) }, { ms: t0, cnt: 0, bytes: new Uint8Array(0) });
    assert.ok(allBad.rc <= 0, `All-corrupt 3-way LWW must fail cleanly, got rc=${allBad.rc}`);

    // Equal writeMs & hlcCounter: tier 3 (server-r2) > tier 2 (local-storage) > tier 1 (in-memory)
    const tie3 = run3Way({ ms: t0, cnt: 5, bytes: baseBytes }, { ms: t0, cnt: 5, bytes: baseBytes }, { ms: t0, cnt: 5, bytes: baseBytes });
    assert.equal(tie3.outcome.winner_tier_id, 3, `Expected tie3 winner=3 (server-r2), got ${tie3.outcome.winner_tier_id}`);

    const tie2 = run3Way({ ms: t0, cnt: 5, bytes: baseBytes }, { ms: t0, cnt: 5, bytes: baseBytes }, { ms: 0, cnt: 0, bytes: new Uint8Array(0) });
    assert.equal(tie2.outcome.winner_tier_id, 2, `Expected tie2 winner=2 (local-storage), got ${tie2.outcome.winner_tier_id}`);

    // apply_lww_stage_switch rejects invalid step 0/8, corrupt bytes, and JSON-injection optionId
    for (const [label, opts] of [
      ["step-0", { step: 0, optionId: "arc-opt-B", baseBytes }],
      ["step-8", { step: 8, optionId: "arc-opt-B", baseBytes }],
      ["corrupt-base", { step: 2, optionId: "arc-opt-B", baseBytes: flipped }],
      ["json-inj-opt", { step: 2, optionId: 'arc-opt-B","x":1,"y":"\\', baseBytes }]
    ]) {
      let threw = false;
      try {
        applyLwwStageSwitchInWasm(wasmMod, { writerTierId: 2, baseWriteMs: t0, baseHlcCounter: 0, nowMs: t0 + 1000, ...opts });
      } catch (err) {
        threw = !/trap|unreachable|out of bounds/i.test(String(err?.message || err));
        assert.ok(threw, `${label} triggered WASM trap instead of clean error: ${err?.message}`);
      }
      assert.ok(threw, `${label} should have been rejected cleanly by WASM`);
    }
  });

  return rec;
}

const tStart = performance.now();
const settled = await Promise.allSettled([
  suiteXssAndInjection(),
  suitePrototypePollution(),
  suitePathTraversal(),
  suiteHttpProtocolHardening(),
  suiteGovernanceGates(),
  suiteBoundsAndFuzzing(),
  suiteMultiOptionInvariant(),
  suiteMultilingualControls(),
  suiteNewToolsHardening(),
  suiteRound2Hardening(),
  suiteRound3Hardening(),
  suiteRound4Hardening(),
  suiteRound5Hardening(),
  suiteRound6Hardening(),
  suiteRound7Hardening(),
  suiteRound8ScaleAndEdges(),
  suiteRound9Hardening()
]);
const wallMs = +(performance.now() - tStart).toFixed(1);

const allCases = [];
const suiteCrashErrors = [];
for (const s of settled) {
  if (s.status === "fulfilled") {
    allCases.push(...s.value.cases);
  } else {
    suiteCrashErrors.push(String(s.reason?.stack || s.reason));
  }
}

const passed = allCases.filter((c) => c.status === "PASS");
const failed = allCases.filter((c) => c.status === "FAIL");
const controlsFailed = failed.filter((c) => c.kind === "control");
const plantedFailed = failed.filter((c) => c.kind === "planted");

if (JSON_MODE) {
  console.log(
    JSON.stringify(
      {
        wallMs,
        total: allCases.length,
        passed: passed.length,
        failed: failed.length,
        plantedFailed: plantedFailed.length,
        controlsFailed: controlsFailed.length,
        suiteCrashErrors,
        cases: allCases
      },
      null,
      2
    )
  );
} else {
  console.log(`[REDTEAM ADVERSARIAL] ${passed.length} PASS / ${failed.length} FAIL (${plantedFailed.length} planted, ${controlsFailed.length} control) | wall=${wallMs}ms`);
  for (const c of allCases) {
    const tag = c.status === "PASS" ? "PASS" : "FAIL";
    console.log(`  [${tag}] ${c.id} (${c.kind}) ${c.title} [${c.ms}ms]${c.error ? `\n         -> ${c.error}` : ""}`);
  }
  for (const ce of suiteCrashErrors) {
    console.log(`  [CRASH] ${ce}`);
  }
}

if (failed.length > 0 || suiteCrashErrors.length > 0) {
  process.exit(1);
}
