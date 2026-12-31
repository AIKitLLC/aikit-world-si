#!/usr/bin/env node
/**
 * Automated Tests for AlienBrowser Integration, Chrome Session Import,
 * Content Types / Provider Types / Publishing Channels Catalog, and Secret Hygiene.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { createDefaultAdminConfig, normalizeAdminConfig } from "../cloud/studio_admin_config.mjs";
import { createDefaultContentCatalog, normalizeContentCatalog } from "../cloud/studio_content_catalog.mjs";
import { compileStepSkillsPrompt, createDefaultSkills, normalizeSkillsList } from "../cloud/studio_skills.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const WORKER_BIN = path.join(ROOT, "build", "alien_browser_worker");

// 1. Pure-Alien AlienBrowser binary verification
assert.ok(fs.existsSync(WORKER_BIN), "build/alien_browser_worker must be compiled");

const info = JSON.parse(execFileSync(WORKER_BIN, ["info"], { encoding: "utf8" }));
assert.equal(info.engine, "AlienBrowser");
assert.equal(info.pure_alien, true);
assert.ok(info.modules.includes("browser.net_cache"));
assert.ok(info.modules.includes("browser.sec_url"));

const okUrl = execFileSync(WORKER_BIN, ["audit-url", "https://x.com/home"], { encoding: "utf8" }).trim();
assert.equal(okUrl, "OK https://x.com");

assert.throws(() => execFileSync(WORKER_BIN, ["audit-url", "file:///etc/passwd"], { stdio: "pipe" }), "file:// must be rejected");

const okJar = execFileSync(WORKER_BIN, ["jar-validate", "https://chatgpt.com/", "session=abc123; Path=/; Secure; HttpOnly"], { encoding: "utf8" }).trim();
assert.match(okJar, /^OK count=1 /);

assert.throws(
  () => execFileSync(WORKER_BIN, ["jar-validate", "https://chatgpt.com/", "bad=1\r\nX-Inject: evil"], { stdio: "pipe" }),
  "CRLF cookie smuggling must be rejected"
);

// AML v1 -> real PNG render check
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ab-test-"));
try {
  const amlIn = path.join(tmpDir, "card.aml");
  const pngOut = path.join(tmpDir, "card.png");
  fs.writeFileSync(amlIn, '(aml 1 (head (title "Test Card") (caps (clipboard-w))) (view (vstack :bg #1877F2 :pad 40 (text :fg #FFFFFF "Meta"))))');
  const ren = execFileSync(WORKER_BIN, ["render-aml", amlIn, "https://aikit.local/", "300", "200", pngOut], { encoding: "utf8" }).trim();
  assert.match(ren, /^OK bytes=\d+/);
  const pngBuf = fs.readFileSync(pngOut);
  assert.deepEqual([...pngBuf.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], "Output must start with PNG magic bytes");

  // 2. Cloud Content Catalog & Admin Config v7 hygiene + migration
  const cat = createDefaultContentCatalog();
  assert.ok(cat.contentTypes.some((c) => c.id === "x-tech-news-card"), "x-tech-news-card must exist");
  assert.ok(cat.contentTypes.some((c) => c.id === "comic-webtoon"), "comic-webtoon must exist");
  const film = cat.contentTypes.find((c) => c.id === "cinetic-motion-film");
  assert.ok(film, "cinetic-motion-film must exist");
  for (const id of film.defaultChannels) {
    assert.ok(cat.channels.find((ch) => ch.id === id)?.contentTypeIds.includes(film.id), `${id} must accept ${film.id}`);
  }
  assert.deepEqual(normalizeSkillsList(createDefaultSkills()), createDefaultSkills(), "default skills must survive normalization unchanged");
  assert.match(compileStepSkillsPrompt(createDefaultSkills(), 7), /cinetic-motion-director/);
  assert.ok(cat.providerTypes.some((p) => p.id === "alien-browser-session"), "alien-browser-session provider must exist");
  const stageOf = (c, id) => c.providerTypes.find((p) => p.id === id)?.stage;
  assert.equal(stageOf(cat, "alien-candle-http"), "wired");
  assert.equal(stageOf(cat, "liteca-alien-wasm"), "experimental", "LiteCa runs synthetic weights and must not look production ready");
  for (const id of ["flux-klein-local", "gemini-image", "openai-image"]) assert.equal(stageOf(cat, id), "not-wired", `${id} has no Studio call path yet`);
  assert.deepEqual(normalizeContentCatalog({}).providerTypes, cat.providerTypes, "defaults must survive normalization");
  const saved = normalizeContentCatalog({ providerTypes: [{ id: "liteca-alien-wasm", label: "Old" }, { id: "custom", label: "Mine", stage: "bogus" }] });
  assert.equal(stageOf(saved, "liteca-alien-wasm"), "experimental", "catalogs saved before stages keep the honest stage");
  assert.equal(stageOf(saved, "custom"), "wired");
  assert.ok(cat.channels.some((ch) => ch.id === "x-twitter"), "x-twitter channel must exist");

  const taintedCat = normalizeContentCatalog({
    ...cat,
    cookies: [{ name: "secret", value: "top-secret-cookie" }],
    storageState: { leak: true },
    channels: cat.channels.map((ch) => ({ ...ch, cookieHeader: "sid=leaked" }))
  });
  const catJson = JSON.stringify(taintedCat);
  assert.ok(!catJson.includes("top-secret-cookie"), "Raw cookie must be stripped from catalog");
  assert.ok(!catJson.includes("sid=leaked"), "cookieHeader must be stripped from catalog");

  const defCfg = createDefaultAdminConfig();
  assert.equal(defCfg.version, 7);
  assert.equal(defCfg.stack.alienBrowserUrl, "http://127.0.0.1:8422");
  assert.ok(defCfg.models.some((m) => m.id === "alien-browser-local"));

  const migratedV6 = normalizeAdminConfig({
    version: 6,
    cookies: "raw=secret123",
    models: defCfg.models.filter((m) => m.provider !== "alien-browser-session"),
    steps: { "1": { modelId: "huihui-qwen3-8b-abliterated-v2" } }
  });
  assert.equal(migratedV6.version, 7);
  assert.equal(migratedV6.steps["1"].modelId, "huihui-qwen3-8b-abliterated-v2");
  assert.ok(migratedV6.models.some((m) => m.provider === "alien-browser-session"), "v6->v7 migration must inject AlienBrowser models");
  assert.ok(!JSON.stringify(migratedV6).includes("raw=secret123"), "Raw cookie must be stripped from admin config");

  // 3. Bridge HTTP server smoke test on ephemeral port with temp 0600 vault
  const vaultDir = path.join(tmpDir, "vault");
  const port = 18422 + Math.floor(Math.random() * 500);
  const child = spawn(process.execPath, [path.join(ROOT, "scripts/alien_browser_bridge.mjs"), "--host", "127.0.0.1", "--port", String(port)], {
    env: { ...process.env, ALIEN_BROWSER_VAULT_DIR: vaultDir },
    stdio: ["ignore", "pipe", "pipe"]
  });
  try {
    const base = `http://127.0.0.1:${port}`;
    let ready = false;
    for (let i = 0; i < 30; i++) {
      try {
        const r = await fetch(`${base}/health`);
        if (r.ok) { ready = true; break; }
      } catch { /* wait */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(ready, "alien_browser_bridge must become healthy");

    // Import JSON cookies
    const rJson = await fetch(`${base}/v1/browser/sessions/import`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        servicePreset: "chatgpt-web",
        label: "Test JSON",
        origin: "https://chatgpt.com",
        format: "json",
        payload: JSON.stringify([
          { name: "cf_session", value: "SUPER_SECRET_VALUE_JSON", domain: ".chatgpt.com", path: "/", secure: true, httpOnly: true },
          { name: "evil_3p", value: "DROP_ME", domain: ".tracker.evil", path: "/", secure: true, httpOnly: false }
        ])
      })
    });
    assert.equal(rJson.status, 201);
    const jSess = await rJson.json();
    assert.equal(jSess.session.cookieCount, 1);
    assert.equal(jSess.session.rejectedCount, 1);
    assert.equal(jSess.session.pureAlienJarVerified, true);
    assert.ok(!JSON.stringify(jSess).includes("SUPER_SECRET_VALUE_JSON"), "Import response must NEVER leak raw cookie value");

    // Import Netscape cookies.txt
    const rNet = await fetch(`${base}/v1/browser/sessions/import`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        servicePreset: "x-twitter-web",
        label: "Test Netscape",
        origin: "https://x.com",
        format: "netscape",
        payload: "#HttpOnly_.x.com\tTRUE\t/\tTRUE\t2000000000\tauth_token\tSECRET_NETSCAPE_VAL"
      })
    });
    assert.equal(rNet.status, 201);

    // Import Playwright storageState
    const rSt = await fetch(`${base}/v1/browser/sessions/import`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        servicePreset: "claude-web",
        label: "Test StorageState",
        origin: "https://claude.ai",
        format: "storage_state",
        payload: JSON.stringify({ cookies: [{ name: "sessionKey", value: "SECRET_CLAUDE_KEY", domain: ".claude.ai", path: "/", secure: true, httpOnly: true }], origins: [] })
      })
    });
    assert.equal(rSt.status, 201);

    // Import Copy as cURL
    const rCurl = await fetch(`${base}/v1/browser/sessions/import`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        servicePreset: "gemini-web",
        label: "Test cURL",
        origin: "https://gemini.google.com",
        format: "curl",
        payload: "curl 'https://gemini.google.com/' -H 'cookie: SID=SECRET_GEMINI_SID; HSID=H1'"
      })
    });
    assert.equal(rCurl.status, 201);

    // Verify GET /v1/browser/sessions exposes ZERO raw values
    const listText = await (await fetch(`${base}/v1/browser/sessions`)).text();
    for (const secret of ["SUPER_SECRET_VALUE_JSON", "SECRET_NETSCAPE_VAL", "SECRET_CLAUDE_KEY", "SECRET_GEMINI_SID"]) {
      assert.ok(!listText.includes(secret), `GET /v1/browser/sessions leaked ${secret}`);
    }
    const listJson = JSON.parse(listText);
    assert.equal(listJson.sessions.length, 4);

    // Verify DELETE
    const delRes = await fetch(`${base}/v1/browser/sessions/${jSess.session.sessionId}`, { method: "DELETE" });
    assert.equal(delRes.status, 200);
    const afterDel = await (await fetch(`${base}/v1/browser/sessions`)).json();
    assert.equal(afterDel.sessions.length, 3);
  } finally {
    child.kill("SIGTERM");
  }
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log("[ALIEN-BROWSER] PASS | pure-alien worker (sec_url, 1P CookieJar, CRLF reject, AML->PNG) | 4 Chrome import formats | 0 raw cookie leaks | catalog+v7 config OK");
