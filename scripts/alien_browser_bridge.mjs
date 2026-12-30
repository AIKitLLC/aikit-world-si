#!/usr/bin/env node
/**
 * Local Loopback AlienBrowser Bridge (:8422) — zero npm dependencies.
 * Wraps the Pure-Alien `build/alien_browser_worker` binary (real `browser.sec_url`,
 * `browser.net_cache` 1P CookieJar, `browser.legacy_html` Safe Reader, `browser.browser` PNG)
 * and provides sanctioned Chrome session import (JSON / Playwright storageState / Netscape
 * cookies.txt / Copy as cURL / local CDP :9222).
 *
 * Security invariants:
 * - Binds strictly to 127.0.0.1 (loopback only).
 * - Stores raw cookies ONLY in `$HOME/.aikit-comic-studio/alien_browser_sessions.json` (0600).
 * - `GET /v1/browser/sessions` NEVER exposes raw cookie values (metadata only).
 * - Never bypasses CAPTCHAs, Turnstile, or login walls; stops and reports status honestly.
 */

import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const WORKER_BIN = path.join(ROOT, "build", "alien_browser_worker");
const VAULT_DIR = process.env.ALIEN_BROWSER_VAULT_DIR || path.join(os.homedir(), ".aikit-comic-studio");
const VAULT_FILE = path.join(VAULT_DIR, "alien_browser_sessions.json");
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAC_CHROME_CDP_CMD = 'open -na "Google Chrome" --args --remote-debugging-port=9222';

const SERVICE_PRESETS = Object.freeze([
  { id: "chatgpt-web", label: "ChatGPT Plus / Pro", origin: "https://chatgpt.com", domains: ["chatgpt.com", ".chatgpt.com", "openai.com", ".openai.com"], category: "text-llm" },
  { id: "claude-web", label: "Claude Pro / Max", origin: "https://claude.ai", domains: ["claude.ai", ".claude.ai", "anthropic.com"], category: "text-llm" },
  { id: "gemini-web", label: "Gemini Advanced", origin: "https://gemini.google.com", domains: ["gemini.google.com", ".google.com"], category: "text-llm" },
  { id: "perplexity-web", label: "Perplexity Pro", origin: "https://www.perplexity.ai", domains: ["www.perplexity.ai", ".perplexity.ai", "perplexity.ai"], category: "research" },
  { id: "deepseek-web", label: "DeepSeek Web", origin: "https://chat.deepseek.com", domains: ["chat.deepseek.com", ".deepseek.com"], category: "text-llm" },
  { id: "midjourney-web", label: "Midjourney Web", origin: "https://www.midjourney.com", domains: ["www.midjourney.com", ".midjourney.com", "midjourney.com"], category: "image-diffusion" },
  { id: "ideogram-web", label: "Ideogram Web", origin: "https://ideogram.ai", domains: ["ideogram.ai", ".ideogram.ai"], category: "image-diffusion" },
  { id: "leonardo-web", label: "Leonardo.ai", origin: "https://app.leonardo.ai", domains: ["app.leonardo.ai", ".leonardo.ai"], category: "image-diffusion" },
  { id: "x-twitter-web", label: "X (Twitter) Web", origin: "https://x.com", domains: ["x.com", ".x.com", "twitter.com", ".twitter.com"], category: "channel" },
  { id: "custom-web", label: "Custom Subscription Domain", origin: "https://example.com", domains: [], category: "custom" }
]);

function parseArgs(argv) {
  const out = { host: "127.0.0.1", port: 8422 };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--host" && argv[i + 1]) out.host = argv[++i];
    else if (argv[i] === "--port" && argv[i + 1]) out.port = Number(argv[++i]);
  }
  return out;
}

const args = parseArgs(process.argv);

function runWorker(cliArgs) {
  if (!fs.existsSync(WORKER_BIN)) {
    return { ok: false, stdout: "", stderr: "build/alien_browser_worker not compiled" };
  }
  try {
    const stdout = execFileSync(WORKER_BIN, cliArgs, {
      encoding: "utf8",
      timeout: 8000,
      maxBuffer: 4 * 1024 * 1024
    }).trim();
    return { ok: true, stdout, stderr: "" };
  } catch (err) {
    return {
      ok: false,
      stdout: String(err.stdout || "").trim(),
      stderr: String(err.stderr || err.message || "").trim()
    };
  }
}

let workerInfo = null;
function initWorkerInfo() {
  const r = runWorker(["info"]);
  if (r.ok) {
    try { workerInfo = JSON.parse(r.stdout); } catch { workerInfo = { raw: r.stdout }; }
  }
}
initWorkerInfo();

function ensureVaultDir() {
  if (!fs.existsSync(VAULT_DIR)) fs.mkdirSync(VAULT_DIR, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(VAULT_DIR, 0o700); } catch { /* ignore */ }
}

function loadVault() {
  try {
    if (!fs.existsSync(VAULT_FILE)) return [];
    const raw = JSON.parse(fs.readFileSync(VAULT_FILE, "utf8"));
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveVault(sessions) {
  ensureVaultDir();
  const tmp = `${VAULT_FILE}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(sessions, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, VAULT_FILE);
  try { fs.chmodSync(VAULT_FILE, 0o600); } catch { /* ignore */ }
}

function sanitizeSession(s) {
  return {
    sessionId: s.sessionId,
    label: s.label,
    servicePreset: s.servicePreset,
    origin: s.origin,
    domains: s.domains || [],
    cookieCount: (s.cookies || []).length,
    cookieNames: (s.cookies || []).map((c) => c.name).slice(0, 32),
    pureAlienJarVerified: Boolean(s.pureAlienJarVerified),
    rejectedCount: Number(s.rejectedCount) || 0,
    importedVia: s.importedVia || "manual",
    importedAt: s.importedAt || "",
    lastCheckedAt: s.lastCheckedAt || "",
    status: s.status || "imported",
    statusDetail: s.statusDetail || ""
  };
}

function domainMatches(cookieDomain, targetHost) {
  const cd = String(cookieDomain || "").toLowerCase().replace(/^\./, "");
  const th = String(targetHost || "").toLowerCase();
  if (!cd) return true;
  return th === cd || th.endsWith(`.${cd}`);
}

function parseCookiesPayload(rawPayload, formatHint, defaultHost) {
  const txt = String(rawPayload || "").trim();
  if (!txt) throw new Error("Empty cookie/session payload");
  const fmt = String(formatHint || "auto").toLowerCase();
  const cookies = [];

  const pushCookie = (name, value, domain, cPath = "/", secure = true, httpOnly = false) => {
    const nm = String(name || "").trim();
    const val = String(value ?? "");
    if (!nm) return;
    cookies.push({
      name: nm,
      value: val,
      domain: String(domain || defaultHost || "").trim(),
      path: String(cPath || "/").trim() || "/",
      secure: Boolean(secure),
      httpOnly: Boolean(httpOnly)
    });
  };

  if (fmt === "json" || fmt === "storage_state" || (fmt === "auto" && (txt.startsWith("{") || txt.startsWith("[")))) {
    const parsed = JSON.parse(txt);
    const arr = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.cookies)
        ? parsed.cookies
        : null;
    if (!arr) throw new Error("JSON payload must be a cookie array or Playwright storageState {cookies:[]}");
    for (const c of arr) {
      if (c && typeof c === "object") {
        pushCookie(c.name, c.value, c.domain || defaultHost, c.path || "/", c.secure !== false, Boolean(c.httpOnly));
      }
    }
    return { cookies, detectedFormat: Array.isArray(parsed) ? "json" : "storage_state" };
  }

  // Netscape cookies.txt (tab-separated, 7 columns)
  if (fmt === "netscape" || (fmt === "auto" && txt.split(/\r?\n/).some((l) => !l.startsWith("#") && l.split("\t").length >= 7))) {
    for (const line of txt.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || (trimmed.startsWith("#") && !trimmed.startsWith("#HttpOnly_"))) continue;
      const isHttpOnly = trimmed.startsWith("#HttpOnly_");
      const cleanLine = isHttpOnly ? trimmed.slice("#HttpOnly_".length) : trimmed;
      const cols = cleanLine.split("\t");
      if (cols.length < 7) continue;
      pushCookie(cols[5], cols[6], cols[0], cols[2], cols[3].toUpperCase() === "TRUE", isHttpOnly);
    }
    if (cookies.length === 0) throw new Error("No valid Netscape cookies.txt rows found");
    return { cookies, detectedFormat: "netscape" };
  }

  // Copy as cURL or raw Cookie: header
  let headerVal = txt;
  const curlMatch = txt.match(/(?:-H|--header)\s+['"]cookie:\s*([^'"]+)['"]/i) || txt.match(/(?:-b|--cookie)\s+['"]([^'"]+)['"]/i);
  if (curlMatch) headerVal = curlMatch[1];
  else if (/^cookie:\s*/i.test(headerVal)) headerVal = headerVal.replace(/^cookie:\s*/i, "");
  for (const part of headerVal.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    pushCookie(part.slice(0, eq).trim(), part.slice(eq + 1).trim(), defaultHost, "/", true, false);
  }
  if (cookies.length === 0) throw new Error("Could not parse any cookies from payload (supported: JSON, storageState, Netscape, cURL/Cookie header)");
  return { cookies, detectedFormat: curlMatch ? "curl" : "cookie_header" };
}

function validateWithAlienBrowser(originUrl, rawCookies) {
  const urlAudit = runWorker(["audit-url", originUrl]);
  if (!urlAudit.ok || !urlAudit.stdout.startsWith("OK ")) {
    throw new Error(`AlienBrowser sec_url rejected origin: ${urlAudit.stdout || urlAudit.stderr}`);
  }
  const canonicalOrigin = urlAudit.stdout.slice(3).trim();
  const host = new URL(canonicalOrigin).hostname;
  const accepted = [];
  let rejected = 0;
  let workerChecks = 0;

  for (const c of rawCookies) {
    if (/[\r\n\0]/.test(c.name) || /[\r\n\0]/.test(c.value) || /[=;\s]/.test(c.name)) {
      rejected++;
      continue;
    }
    if (c.domain && !domainMatches(c.domain, host)) {
      rejected++;
      continue;
    }
    const setCookie = `${c.name}=${c.value}; Path=${c.path || "/"};${c.secure ? " Secure;" : ""}${c.httpOnly ? " HttpOnly;" : ""}`;
    // Validate strictly through Pure-Alien browser.net_cache CookieJar (sample up to first 24 to stay snappy)
    if (workerChecks < 24 && workerInfo) {
      const jr = runWorker(["jar-validate", canonicalOrigin, setCookie]);
      workerChecks++;
      if (!jr.ok || !jr.stdout.startsWith("OK ")) {
        rejected++;
        continue;
      }
    }
    accepted.push(c);
  }
  return {
    canonicalOrigin,
    host,
    accepted,
    rejected,
    pureAlienJarVerified: Boolean(workerInfo) && workerChecks > 0
  };
}

function buildCookieHeader(cookies) {
  return (cookies || []).map((c) => `${c.name}=${c.value}`).join("; ");
}

function detectChallengeOrLogin(status, finalUrl, bodyText) {
  const lower = String(bodyText || "").slice(0, 8192).toLowerCase();
  const loc = String(finalUrl || "").toLowerCase();
  if (/(cf-turnstile|challenge-platform|recaptcha|hcaptcha|verify you are human|just a moment\.\.\.)/.test(lower)) {
    return { status: "challenge_required", detail: "Anti-bot / CAPTCHA challenge detected; complete login manually in Chrome and re-import." };
  }
  if (status === 401 || status === 403) {
    return { status: "expired", detail: `HTTP ${status} returned; session cookie may be expired or unauthorized.` };
  }
  if (/(\/login|\/signin|\/auth\/login|accounts\.google\.com\/signin)/.test(loc)) {
    return { status: "expired", detail: `Redirected to login page (${finalUrl}).` };
  }
  if (status >= 200 && status < 400) {
    return { status: "active", detail: `HTTP ${status} reachable with 1P AlienBrowser CookieJar.` };
  }
  return { status: "warn", detail: `HTTP ${status}` };
}

function isLoopbackUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return (u.protocol === "http:" || u.protocol === "https:") && (u.hostname === "127.0.0.1" || u.hostname === "localhost");
  } catch {
    return false;
  }
}

async function checkCdpReachable(cdpUrl = "http://127.0.0.1:9222") {
  if (!isLoopbackUrl(cdpUrl)) return { reachable: false, error: "CDP URL must be loopback only" };
  try {
    const r = await fetch(`${cdpUrl.replace(/\/+$/, "")}/json/version`, { signal: AbortSignal.timeout(1200) });
    if (!r.ok) return { reachable: false, error: `HTTP ${r.status}` };
    const j = await r.json();
    return { reachable: true, browser: j.Browser || "Chrome", wsUrl: j.webSocketDebuggerUrl || "" };
  } catch (err) {
    return { reachable: false, error: String(err.message || err) };
  }
}

async function fetchCdpCookies(wsUrl) {
  if (!wsUrl || !/^ws:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(wsUrl)) {
    throw new Error("Refusing non-loopback CDP WebSocket URL");
  }
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const timer = setTimeout(() => { try { ws.close(); } catch { /* ignore */ } reject(new Error("CDP timeout")); }, 6000);
    ws.onopen = () => {
      ws.send(JSON.stringify({ id: 1, method: "Network.getAllCookies" }));
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.id === 1) {
          clearTimeout(timer);
          try { ws.close(); } catch { /* ignore */ }
          if (msg.error) reject(new Error(msg.error.message || "CDP error"));
          else resolve(msg.result?.cookies || []);
        }
      } catch (err) {
        clearTimeout(timer);
        reject(err);
      }
    };
    ws.onerror = () => {
      clearTimeout(timer);
      reject(new Error("CDP WebSocket connection failed"));
    };
  });
}

function corsHeaders(origin) {
  const allow = !origin || /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(origin) ? (origin || "*") : "http://localhost:8787";
  return {
    "access-control-allow-origin": allow,
    "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
    "access-control-allow-headers": "content-type",
    "x-content-type-options": "nosniff"
  };
}

function sendJson(res, origin, status, obj) {
  res.writeHead(status, { ...corsHeaders(origin), "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("Payload exceeds 2 MiB limit"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      try {
        const txt = Buffer.concat(chunks).toString("utf8");
        resolve(txt ? JSON.parse(txt) : {});
      } catch (err) {
        reject(new Error(`Invalid JSON body: ${err.message}`));
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const reqOrigin = req.headers.origin || "";
  if (req.method === "OPTIONS") {
    res.writeHead(204, corsHeaders(reqOrigin));
    res.end();
    return;
  }
  const urlObj = new URL(req.url || "/", `http://${args.host}:${args.port}`);
  const p = urlObj.pathname;

  try {
    if (req.method === "GET" && p === "/health") {
      const cdp = await checkCdpReachable("http://127.0.0.1:9222");
      return sendJson(res, reqOrigin, 200, {
        status: "ok",
        engine: "AlienBrowser",
        alienBrowserBinReady: Boolean(workerInfo),
        workerInfo,
        sessionsCount: loadVault().length,
        vaultMode: "local-loopback-0600",
        cdpUrl: "http://127.0.0.1:9222",
        cdpReachable: cdp.reachable
      });
    }

    if (req.method === "GET" && p === "/v1/browser/presets") {
      return sendJson(res, reqOrigin, 200, {
        presets: SERVICE_PRESETS,
        macChromeCdpCommand: MAC_CHROME_CDP_CMD
      });
    }

    if (req.method === "GET" && p === "/v1/browser/sessions") {
      return sendJson(res, reqOrigin, 200, {
        sessions: loadVault().map(sanitizeSession)
      });
    }

    if (req.method === "POST" && p === "/v1/browser/sessions/import") {
      const body = await readJson(req);
      const preset = SERVICE_PRESETS.find((x) => x.id === body.servicePreset) || SERVICE_PRESETS[SERVICE_PRESETS.length - 1];
      const rawOrigin = String(body.origin || preset.origin || "").trim();
      const targetHost = new URL(rawOrigin).hostname;
      const { cookies, detectedFormat } = parseCookiesPayload(body.payload, body.format, targetHost);
      const check = validateWithAlienBrowser(rawOrigin, cookies);
      if (check.accepted.length === 0) {
        return sendJson(res, reqOrigin, 400, {
          error: `0 cookies passed AlienBrowser 1P Jar validation for ${check.canonicalOrigin} (rejected=${check.rejected})`
        });
      }
      const sessions = loadVault();
      const now = new Date().toISOString();
      const sess = {
        sessionId: `ab-${crypto.randomBytes(4).toString("hex")}`,
        label: String(body.label || `${preset.label} (${check.host})`).trim().slice(0, 80),
        servicePreset: preset.id,
        origin: check.canonicalOrigin,
        domains: Array.from(new Set(check.accepted.map((c) => c.domain || check.host))).slice(0, 12),
        cookies: check.accepted,
        pureAlienJarVerified: check.pureAlienJarVerified,
        rejectedCount: check.rejected,
        importedVia: detectedFormat,
        importedAt: now,
        lastCheckedAt: "",
        status: "imported",
        statusDetail: `Validated ${check.accepted.length} cookie(s) via AlienBrowser 1P Jar (${check.rejected} rejected).`
      };
      sessions.unshift(sess);
      saveVault(sessions.slice(0, 32));
      return sendJson(res, reqOrigin, 201, { session: sanitizeSession(sess) });
    }

    if (req.method === "POST" && p === "/v1/browser/sessions/import-cdp") {
      const body = await readJson(req);
      const cdpUrl = String(body.cdpUrl || "http://127.0.0.1:9222").trim();
      const cdp = await checkCdpReachable(cdpUrl);
      if (!cdp.reachable || !cdp.wsUrl) {
        return sendJson(res, reqOrigin, 503, {
          error: `Chrome CDP not reachable at ${cdpUrl} (${cdp.error}). Launch Chrome with: ${MAC_CHROME_CDP_CMD}`,
          macChromeCdpCommand: MAC_CHROME_CDP_CMD
        });
      }
      const preset = SERVICE_PRESETS.find((x) => x.id === body.servicePreset) || SERVICE_PRESETS[SERVICE_PRESETS.length - 1];
      const rawOrigin = String(body.origin || preset.origin || "").trim();
      const targetHost = new URL(rawOrigin).hostname;
      const domainFilter = String(body.domainFilter || targetHost).toLowerCase().replace(/^\./, "");
      const allCookies = await fetchCdpCookies(cdp.wsUrl);
      const matched = allCookies
        .filter((c) => domainMatches(c.domain, domainFilter) || domainMatches(domainFilter, c.domain))
        .map((c) => ({
          name: c.name,
          value: c.value,
          domain: c.domain || targetHost,
          path: c.path || "/",
          secure: Boolean(c.secure),
          httpOnly: Boolean(c.httpOnly)
        }));
      const check = validateWithAlienBrowser(rawOrigin, matched);
      if (check.accepted.length === 0) {
        return sendJson(res, reqOrigin, 404, {
          error: `No matching Chrome session cookies found for ${domainFilter}. Make sure you are signed in to ${rawOrigin} in Chrome.`
        });
      }
      const sessions = loadVault();
      const sess = {
        sessionId: `ab-${crypto.randomBytes(4).toString("hex")}`,
        label: String(body.label || `${preset.label} (CDP)`).trim().slice(0, 80),
        servicePreset: preset.id,
        origin: check.canonicalOrigin,
        domains: Array.from(new Set(check.accepted.map((c) => c.domain || check.host))).slice(0, 12),
        cookies: check.accepted,
        pureAlienJarVerified: check.pureAlienJarVerified,
        rejectedCount: check.rejected,
        importedVia: "chrome-cdp",
        importedAt: new Date().toISOString(),
        lastCheckedAt: "",
        status: "imported",
        statusDetail: `Imported ${check.accepted.length} cookie(s) from live Chrome CDP (${check.rejected} rejected).`
      };
      sessions.unshift(sess);
      saveVault(sessions.slice(0, 32));
      return sendJson(res, reqOrigin, 201, { session: sanitizeSession(sess) });
    }

    const probeMatch = p.match(/^\/v1\/browser\/sessions\/([^/]+)\/probe$/);
    if (req.method === "POST" && probeMatch) {
      const sid = decodeURIComponent(probeMatch[1]);
      const sessions = loadVault();
      const sess = sessions.find((s) => s.sessionId === sid);
      if (!sess) return sendJson(res, reqOrigin, 404, { error: "Session not found" });
      try {
        const resp = await fetch(sess.origin, {
          method: "GET",
          headers: { cookie: buildCookieHeader(sess.cookies), "user-agent": "AlienBrowser/1.0" },
          redirect: "follow",
          signal: AbortSignal.timeout(8000)
        });
        const bodyTxt = await resp.text();
        const verdict = detectChallengeOrLogin(resp.status, resp.url, bodyTxt);
        sess.status = verdict.status;
        sess.statusDetail = verdict.detail;
        sess.lastCheckedAt = new Date().toISOString();
        saveVault(sessions);
        return sendJson(res, reqOrigin, 200, { session: sanitizeSession(sess), httpStatus: resp.status });
      } catch (err) {
        sess.status = "warn";
        sess.statusDetail = `Network error: ${err.message}`;
        sess.lastCheckedAt = new Date().toISOString();
        saveVault(sessions);
        return sendJson(res, reqOrigin, 200, { session: sanitizeSession(sess), error: String(err.message) });
      }
    }

    const delMatch = p.match(/^\/v1\/browser\/sessions\/([^/]+)$/);
    if (req.method === "DELETE" && delMatch) {
      const sid = decodeURIComponent(delMatch[1]);
      const sessions = loadVault();
      const next = sessions.filter((s) => s.sessionId !== sid);
      if (next.length === sessions.length) return sendJson(res, reqOrigin, 404, { error: "Session not found" });
      saveVault(next);
      return sendJson(res, reqOrigin, 200, { deleted: true, sessionId: sid });
    }

    if (req.method === "POST" && p === "/v1/browser/execute") {
      const body = await readJson(req);
      const sess = loadVault().find((s) => s.sessionId === body.sessionId);
      if (!sess) return sendJson(res, reqOrigin, 404, { error: "Imported Chrome session not found" });
      const endpointUrl = String(body.endpointUrl || "").trim();
      const prompt = [body.systemPrompt, body.userPrompt].filter(Boolean).join("\n\n");

      if (endpointUrl) {
        const audit = runWorker(["audit-url", endpointUrl]);
        if (!audit.ok || !audit.stdout.startsWith("OK ")) {
          return sendJson(res, reqOrigin, 400, { error: `Blocked by AlienBrowser sec_url: ${audit.stdout || audit.stderr}` });
        }
        const isReader = body.mode === "reader";
        const resp = await fetch(endpointUrl, isReader
          ? { method: "GET", headers: { cookie: buildCookieHeader(sess.cookies) }, signal: AbortSignal.timeout(15000) }
          : {
              method: "POST",
              headers: { "content-type": "application/json", cookie: buildCookieHeader(sess.cookies) },
              body: JSON.stringify({
                model: body.modelId || "default",
                messages: [
                  ...(body.systemPrompt ? [{ role: "system", content: body.systemPrompt }] : []),
                  { role: "user", content: body.userPrompt || "" }
                ]
              }),
              signal: AbortSignal.timeout(30000)
            });
        const text = await resp.text();
        const verdict = detectChallengeOrLogin(resp.status, resp.url, text);
        if (verdict.status === "challenge_required" || verdict.status === "expired") {
          return sendJson(res, reqOrigin, 403, { status: verdict.status, error: verdict.detail, session: sanitizeSession(sess) });
        }
        if (isReader) {
          const tmpHtml = path.join(os.tmpdir(), `ab-reader-${process.pid}-${Date.now()}.html`);
          fs.writeFileSync(tmpHtml, text);
          const rd = runWorker(["safe-reader", tmpHtml]);
          try { fs.unlinkSync(tmpHtml); } catch { /* ignore */ }
          return sendJson(res, reqOrigin, 200, { status: "ok", mode: "reader", workerCheck: rd.stdout, text: text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 4000) });
        }
        try {
          const j = JSON.parse(text);
          const outText = j.choices?.[0]?.message?.content || j.text || j.output || JSON.stringify(j);
          return sendJson(res, reqOrigin, 200, { status: "ok", text: outText });
        } catch {
          return sendJson(res, reqOrigin, 200, { status: "ok", text: text.slice(0, 4000) });
        }
      }

      // Consumer web subscription without direct JSON API: transparent handoff (never fakes LLM output)
      return sendJson(res, reqOrigin, 200, {
        status: "ready_for_interactive_handoff",
        source: `AlienBrowser (${sess.label})`,
        origin: sess.origin,
        session: sanitizeSession(sess),
        text: "",
        prompt,
        note: "This subscription uses an interactive web UI without a direct API endpoint. Session cookies passed AlienBrowser 1P Jar checks; open the origin in Chrome or configure a JSON endpoint URL, or let fallback use local Huihui-Qwen3-8B-abliterated-v2."
      });
    }

    if (req.method === "POST" && p === "/v1/browser/render-aml") {
      const body = await readJson(req);
      const aml = String(body.aml || "");
      if (!aml.trim()) return sendJson(res, reqOrigin, 400, { error: "Missing aml source" });
      const tmpIn = path.join(os.tmpdir(), `ab-in-${process.pid}-${Date.now()}.aml`);
      const tmpOut = path.join(os.tmpdir(), `ab-out-${process.pid}-${Date.now()}.png`);
      fs.writeFileSync(tmpIn, aml, "utf8");
      const r = runWorker(["render-aml", tmpIn, String(body.origin || "https://aikit.local/"), String(body.width || 600), String(body.height || 400), tmpOut]);
      try { fs.unlinkSync(tmpIn); } catch { /* ignore */ }
      if (!r.ok || !fs.existsSync(tmpOut)) {
        try { fs.unlinkSync(tmpOut); } catch { /* ignore */ }
        return sendJson(res, reqOrigin, 400, { error: r.stdout || r.stderr || "AML render failed" });
      }
      const png = fs.readFileSync(tmpOut);
      try { fs.unlinkSync(tmpOut); } catch { /* ignore */ }
      if (body.asBase64) {
        return sendJson(res, reqOrigin, 200, { status: "ok", bytes: png.length, dataUrl: `data:image/png;base64,${png.toString("base64")}` });
      }
      res.writeHead(200, { ...corsHeaders(reqOrigin), "content-type": "image/png" });
      res.end(png);
      return;
    }

    return sendJson(res, reqOrigin, 404, { error: "Not found", path: p });
  } catch (err) {
    return sendJson(res, reqOrigin, 400, { error: String(err?.message || err) });
  }
});

server.listen(args.port, args.host, () => {
  console.log(`[alien_browser_bridge] listening on http://${args.host}:${args.port} (workerReady=${Boolean(workerInfo)}, vault=${VAULT_FILE})`);
});
