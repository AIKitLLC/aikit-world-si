/**
 * Hardened HTTP REST & MCP 2026-07-28 router for Cloudflare Worker edge runtime.
 * Extracted from aliendb_r2_runtime.mjs to keep every module cleanly <= 600 LOC.
 */

import { evaluateEpisodeQc, exportEpisode, previewPanelSvg, searchEpisodeContent } from "./studio_schema.mjs";
import {
  createStudioEpisode, deleteStudioEpisode, getStudioAsset, getStudioEpisode,
  listStudioEpisodes, publishEpisodeRelease, putStudioAsset, putStudioEpisodeLww, selectStageOptionWithWasm
} from "./studio_store.mjs";
import {
  assertEnum, assertIntInRange, assertSafeId, assertSafeR2ObjectKey,
  httpError, MAX_JSON_BODY_BYTES, safeJsonParse, STUDIO_LOCALES
} from "./studio_validators.mjs";

const lazyMod = (loader) => {
  let pending = null;
  return () => {
    if (!pending) pending = loader().catch((err) => { pending = null; throw err; });
    return pending;
  };
};
const loadMcpTools = lazyMod(() => import("./studio_mcp_tools.mjs"));
const loadAdminConfig = lazyMod(() => import("./studio_admin_config.mjs"));
const loadContentCatalog = lazyMod(() => import("./studio_content_catalog.mjs"));
const loadSkills = lazyMod(() => import("./studio_skills.mjs"));
const loadScorer = lazyMod(() => import("./studio_multilevel_scorer.mjs"));
const loadMcpServer = lazyMod(() => import("./studio_mcp_server.mjs"));
const loadStage3d = lazyMod(() => import("./studio_stage3d.mjs"));
const loadFloorplan = lazyMod(() => import("./studio_floorplan.mjs"));
const loadPoseSolver = lazyMod(() => import("./studio_pose_solver.mjs"));
const loadSpringBridge = lazyMod(() => import("./studio_spring_bridge.mjs"));
const loadEdgeWasm = lazyMod(() => import("./edge_wasm_runtime.mjs"));
const loadCreationFlow = lazyMod(() => import("./studio_creation_flow.mjs"));
const loadProduction = lazyMod(() => import("./studio_production.mjs"));
const PRODUCTION_PATH = /^\/v1\/studio\/(?:manuscripts|series|story-graphs|canvases)(?:\/|$)/;
const TD_UTF8 = new TextDecoder("utf-8", { fatal: false });
const FLOW_ROUTE_LIMITS = Object.freeze({ split: 64 * 1024, remix: 32 * 1024, quickCreate: 128 * 1024 });

async function readFlowJson(request, maxBytes) {
  const ct = String(request.headers.get("content-type") || "").trim();
  if (ct && !/^application\/json(?:\s*;|$)/i.test(ct)) throw httpError(`Unsupported content-type '${ct.slice(0, 48)}'; expected application/json`, 415);
  const parsed = safeJsonParse(TD_UTF8.decode(await readBytesBounded(request, maxBytes, "Payload")), maxBytes);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw httpError("Request body must be a JSON object", 400);
  return parsed;
}

export const CORS_HEADERS = Object.freeze({
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, POST, PUT, DELETE, OPTIONS",
  "access-control-allow-headers": "content-type, idempotency-key, mcp-protocol-version"
});

const SEC_HEADERS = Object.freeze({
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer"
});

function jsonResponse(payload, status = 200, extraHeaders = {}, isHead = false) {
  return new Response(isHead ? null : JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...SEC_HEADERS,
      ...CORS_HEADERS,
      ...extraHeaders
    }
  });
}

function matchesIfNoneMatch(headerVal, etag) {
  if (!headerVal || !etag) return false;
  const norm = (t) => t.trim().replace(/^W\//i, "").replace(/^"|"$/g, "");
  const target = norm(etag);
  return String(headerVal)
    .split(",")
    .some((part) => {
      const p = part.trim();
      return p === "*" || norm(p) === target;
    });
}

function methodNotAllowed(allow, traceId) {
  return jsonResponse(
    { traceId, error: "MethodNotAllowed", allowed: allow.split(", ") },
    405,
    { allow, "x-trace-id": traceId }
  );
}

function safeDecodeSegment(raw, fieldName = "segment") {
  try {
    return decodeURIComponent(raw);
  } catch {
    throw httpError(`Invalid ${fieldName}: malformed percent encoding`, 400);
  }
}

export async function readBytesBounded(request, maxBytes, label = "Payload") {
  const lenHeader = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(lenHeader) && lenHeader > maxBytes) {
    throw httpError(`${label} exceeds ${maxBytes} byte limit`, 413);
  }
  if (request.body && typeof request.body.getReader === "function") {
    const reader = request.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const part = value instanceof Uint8Array ? value : new Uint8Array(value);
        total += part.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw httpError(`${label} exceeds ${maxBytes} byte limit`, 413);
        }
        chunks.push(part);
      }
    } catch (err) {
      await reader.cancel().catch(() => {});
      throw err;
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const part of chunks) {
      merged.set(part, offset);
      offset += part.byteLength;
    }
    return merged;
  }
  const buf = new Uint8Array(await request.arrayBuffer());
  if (buf.byteLength > maxBytes) {
    throw httpError(`${label} exceeds ${maxBytes} byte limit`, 413);
  }
  return buf;
}

async function readJsonBounded(request, { allowArray = false } = {}) {
  const bytes = await readBytesBounded(request, MAX_JSON_BODY_BYTES, "Payload");
  const text = TD_UTF8.decode(bytes);
  const parsed = safeJsonParse(text, MAX_JSON_BODY_BYTES);
  const isArr = Array.isArray(parsed);
  if (!parsed || typeof parsed !== "object" || (isArr && !allowArray)) {
    throw httpError(allowArray ? "Request body must be a JSON object or array" : "Request body must be a JSON object", 400);
  }
  return parsed;
}

export async function routeWorldRequest(request, env, ctx, wasmSource, helpers) {
  const { instantiateAlienDbKernel, persistCaseStudyToR2, syncLwwReplicaWithR2, verifyColdStartReplayFromR2 } = helpers;
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  const url = new URL(request.url);
  const traceId = crypto.randomUUID();
  const method = request.method;
  const isHead = method === "HEAD";
  const isGet = method === "GET" || isHead;
  const h = { "x-trace-id": traceId };

  try {
    // 1. Stateless Dual-Era MCP 2026-07-28 Discovery & Execution
    if (url.pathname === "/.well-known/mcp/server-card.json") {
      if (!isGet) return methodNotAllowed("GET, HEAD, OPTIONS", traceId);
      const { buildServerCard } = await loadMcpServer();
      return jsonResponse(buildServerCard(url.origin), 200, h, isHead);
    }
    if (url.pathname === "/mcp/v2" || url.pathname === "/mcp") {
      const { buildServerCard, handleMcpRequest } = await loadMcpServer();
      if (isGet) return jsonResponse(buildServerCard(url.origin), 200, { "MCP-Protocol-Version": "2026-07-28", ...h }, isHead);
      if (method !== "POST") return methodNotAllowed("GET, HEAD, POST, OPTIONS", traceId);
      let cachedWasmExports = null;
      const getWasmExports = () => {
        if (!cachedWasmExports) cachedWasmExports = instantiateAlienDbKernel(wasmSource).exports;
        return cachedWasmExports;
      };
      const syncLwwFn = (args) => {
        const s = assertSafeId(args.seriesSlug || "cyber-lotus", "seriesSlug");
        const e = assertSafeId(args.episodeId || "ep01", "episodeId");
        return env.EPISODE_DB_COORDINATOR
          ? env.EPISODE_DB_COORDINATOR.getByName(`${s}:${e}`).syncLwwReplica({ ...args, seriesSlug: s, episodeId: e })
          : syncLwwReplicaWithR2(wasmSource, env.ALIENDB_R2, { ...args, seriesSlug: s, episodeId: e });
      };
      const verifyR2Fn = (series, episode) =>
        verifyColdStartReplayFromR2(wasmSource, env.ALIENDB_R2, assertSafeId(series || "cyber-lotus", "series"), assertSafeId(episode || "ep01", "episode"));
      return handleMcpRequest(request, { env, getWasmExports, syncLwwFn, verifyR2Fn }, { corsHeaders: CORS_HEADERS, traceId });
    }

    // 2. Comic Studio Admin Config & Manager / 7-Step Wizard REST API
    if (url.pathname === "/v1/studio/admin/config") {
      const { getAdminConfig, putAdminConfig } = await loadAdminConfig();
      if (isGet) {
        const res = await getAdminConfig(env.ALIENDB_R2);
        return jsonResponse({ traceId, ...res }, 200, h, isHead);
      }
      if (method === "PUT") {
        const body = await readJsonBounded(request);
        const res = await putAdminConfig(env.ALIENDB_R2, body);
        console.log(JSON.stringify({ level: "info", event: "studio_admin_config_saved", traceId, models: res.config.models.length }));
        return jsonResponse({ traceId, ...res }, 200, h);
      }
      return methodNotAllowed("GET, HEAD, PUT, OPTIONS", traceId);
    }
    if (url.pathname === "/v1/studio/admin/config/reset") {
      if (method !== "POST") return methodNotAllowed("POST, OPTIONS", traceId);
      const { resetAdminConfig } = await loadAdminConfig();
      const res = await resetAdminConfig(env.ALIENDB_R2);
      console.log(JSON.stringify({ level: "info", event: "studio_admin_config_reset", traceId }));
      return jsonResponse({ traceId, ...res }, 200, h);
    }
    if (url.pathname === "/v1/studio/admin/catalog") {
      const { getContentCatalog, putContentCatalog } = await loadContentCatalog();
      if (isGet) {
        const res = await getContentCatalog(env.ALIENDB_R2);
        return jsonResponse({ traceId, ...res }, 200, h, isHead);
      }
      if (method === "PUT") {
        const body = await readJsonBounded(request);
        const res = await putContentCatalog(env.ALIENDB_R2, body);
        console.log(JSON.stringify({ level: "info", event: "studio_content_catalog_saved", traceId, types: res.catalog.contentTypes.length, channels: res.catalog.channels.length }));
        return jsonResponse({ traceId, ...res }, 200, h);
      }
      return methodNotAllowed("GET, HEAD, PUT, OPTIONS", traceId);
    }
    if (url.pathname === "/v1/studio/admin/catalog/reset") {
      if (method !== "POST") return methodNotAllowed("POST, OPTIONS", traceId);
      const { resetContentCatalog } = await loadContentCatalog();
      const res = await resetContentCatalog(env.ALIENDB_R2);
      return jsonResponse({ traceId, ...res }, 200, h);
    }
    if (url.pathname === "/v1/studio/admin/skills") {
      const { getAdminSkills, putAdminSkills } = await loadSkills();
      if (isGet) {
        const res = await getAdminSkills(env.ALIENDB_R2);
        return jsonResponse({ traceId, ...res }, 200, h, isHead);
      }
      if (method === "PUT") {
        const body = await readJsonBounded(request, { allowArray: true });
        const res = await putAdminSkills(env.ALIENDB_R2, body);
        console.log(JSON.stringify({ level: "info", event: "studio_admin_skills_saved", traceId, count: res.skills.length }));
        return jsonResponse({ traceId, ...res }, 200, h);
      }
      return methodNotAllowed("GET, HEAD, PUT, OPTIONS", traceId);
    }
    if (url.pathname === "/v1/studio/admin/skills/reset") {
      if (method !== "POST") return methodNotAllowed("POST, OPTIONS", traceId);
      const { resetAdminSkills } = await loadSkills();
      const res = await resetAdminSkills(env.ALIENDB_R2);
      console.log(JSON.stringify({ level: "info", event: "studio_admin_skills_reset", traceId }));
      return jsonResponse({ traceId, ...res }, 200, h);
    }

    // 2b. Stage-3D Scene IR, bob-alien compiler, Floor-Plan Compiler, Enhance Plan & ADX discovery
    if (url.pathname === "/v1/stage3d/floorplan-compile") {
      if (method !== "POST") return methodNotAllowed("POST, OPTIONS", traceId);
      const body = await readJsonBounded(request);
      const { compileFloorPlanToPipe } = await loadFloorplan();
      return jsonResponse({ traceId, ...compileFloorPlanToPipe(body, { aspectRatio: body.aspectRatio, eyeHeight_m: body.eyeHeight_m }) }, 200, h);
    }
    if (url.pathname === "/v1/stage3d/pose-solve") {
      if (method !== "POST") return methodNotAllowed("POST, OPTIONS", traceId);
      const body = await readJsonBounded(request);
      const [{ evaluatePoseTrack }, { auditPose14WalkInWasm }] = await Promise.all([loadPoseSolver(), loadEdgeWasm()]);
      const solved = evaluatePoseTrack(body);
      const wasmAudit = await auditPose14WalkInWasm({ scale: body.scale ?? 1.0, fps: solved.fps, frameCount: solved.frameCount });
      return jsonResponse({
        traceId,
        ...solved,
        executionEngine: wasmAudit.executionEngine,
        wasm_abi_version: wasmAudit.wasm_abi_version,
        wasm_sha256: wasmAudit.wasm_sha256,
        receipt_hash: wasmAudit.receipt_hash,
        receipt_envelope: wasmAudit.receipt_envelope,
        wasm_audit: {
          pass: wasmAudit.pass,
          slide_mm: wasmAudit.slide_mm,
          pop_deg: wasmAudit.pop_deg,
          clips: wasmAudit.clips,
          seam_mm: wasmAudit.seam_mm,
          rom_errs: wasmAudit.rom_errs
        }
      }, 200, h);
    }
    if (url.pathname === "/v1/stage3d/springpolicy/compile") {
      if (method !== "POST") return methodNotAllowed("POST, OPTIONS", traceId);
      const body = await readJsonBounded(request);
      const { compileSpringPolicyInWasm } = await loadEdgeWasm();
      const out = await compileSpringPolicyInWasm(body);
      if (body.summaryOnly !== true && body.includeTrajectory === true) {
        const { compileSpringPolicy } = await loadSpringBridge();
        out.trajectory = compileSpringPolicy(body).trajectory;
      }
      return jsonResponse({ traceId, ...out }, 200, h);
    }
    if (url.pathname === "/v1/stage3d/hybridbridge/verify") {
      if (method !== "POST") return methodNotAllowed("POST, OPTIONS", traceId);
      const body = await readJsonBounded(request);
      const { verifyHybridAssetInWasm } = await loadEdgeWasm();
      const verdict = await verifyHybridAssetInWasm(body);
      return jsonResponse({ traceId, ...verdict }, verdict.ok ? 200 : 400, h);
    }
    if (url.pathname === "/v1/stage3d/swept120/simulate") {
      if (method !== "POST") return methodNotAllowed("POST, OPTIONS", traceId);
      const rawBytes = await readBytesBounded(request, 16384, "swept120 payload");
      const body = safeJsonParse(TD_UTF8.decode(rawBytes), 16384);
      const { simulateSwept120InWasm } = await loadEdgeWasm();
      const out = await simulateSwept120InWasm(body);
      return jsonResponse({ traceId, ...out }, 200, h);
    }
    if (url.pathname === "/v1/studio/adx/schema" || url.pathname.includes("/stage3d")) {
      const { handleStage3dRoute } = await loadStage3d();
      const stage3dRes = await handleStage3dRoute(request, url, env, {
        jsonResponse, readJsonBounded, methodNotAllowed, traceId, isGet, isHead, wasmSource, instantiateAlienDbKernel
      });
      if (stage3dRes) return stage3dRes;
    }

    // 2c. Wave 3 Creation Flow (templates, script split, recipe remix, quick-create)
    if (url.pathname === "/v1/studio/templates") {
      if (!isGet) return methodNotAllowed("GET, HEAD, OPTIONS", traceId);
      return jsonResponse({ traceId, ...(await loadCreationFlow()).getTemplatesPayload() }, 200, h, isHead);
    }
    if (url.pathname === "/v1/studio/script-split") {
      if (method !== "POST") return methodNotAllowed("POST, OPTIONS", traceId);
      const body = await readFlowJson(request, FLOW_ROUTE_LIMITS.split);
      return jsonResponse({ traceId, ...(await loadCreationFlow()).splitStoryToPanels(body.text ?? body.script, body) }, 200, h);
    }
    if (url.pathname === "/v1/studio/recipe/remix") {
      if (method !== "POST") return methodNotAllowed("POST, OPTIONS", traceId);
      const body = await readFlowJson(request, FLOW_ROUTE_LIMITS.remix);
      const explicitPatch = body.patch && typeof body.patch === "object" && !Array.isArray(body.patch) ? body.patch : {};
      const patch = {};
      if (body.base !== undefined) {
        for (const k of Object.keys(body)) if (k !== "base" && k !== "patch" && k !== "__proto__" && k !== "constructor" && k !== "prototype") patch[k] = body[k];
      }
      for (const k of Object.keys(explicitPatch)) if (k !== "__proto__" && k !== "constructor" && k !== "prototype") patch[k] = explicitPatch[k];
      const res = body.base !== undefined ? (await loadCreationFlow()).remixRecipe(body.base, patch) : (await loadCreationFlow()).remixRecipe(body, body.patch ? patch : body);
      return jsonResponse({ traceId, ...res }, 200, h);
    }
    if (url.pathname === "/v1/studio/quick-create") {
      if (method !== "POST") return methodNotAllowed("POST, OPTIONS", traceId);
      const body = await readFlowJson(request, FLOW_ROUTE_LIMITS.quickCreate);
      const episode = (await loadCreationFlow()).buildQuickCreateEpisode(body);
      if (body.persist === true) {
        const saved = await putStudioEpisodeLww(env.ALIENDB_R2, episode, { writerTier: 3 });
        const persisted = saved.action !== "server_r2_kept_newer";
        return jsonResponse({ traceId, persisted, action: saved.action, episode: saved.episode }, persisted ? 201 : 200, h);
      }
      return jsonResponse({ traceId, persisted: false, episode }, 200, h);
    }

    // 2d. Production workspace (manuscripts, series library, story graphs, canvases)
    if (PRODUCTION_PATH.test(url.pathname)) {
      const { handleProductionRoute } = await loadProduction();
      const res = await handleProductionRoute(request, url, env, {
        readBytesBounded, readJsonBounded, loadWasm: () => instantiateAlienDbKernel(wasmSource).exports
      });
      return jsonResponse({ traceId, ...res.body }, res.status, h, isHead);
    }

    if (url.pathname === "/v1/studio/episodes") {
      if (isGet) {
        const episodes = await listStudioEpisodes(env.ALIENDB_R2);
        return jsonResponse({ traceId, episodes, count: episodes.length }, 200, h, isHead);
      }
      if (method === "POST") {
        const body = await readJsonBounded(request);
        const episode = await createStudioEpisode(env.ALIENDB_R2, body);
        console.log(JSON.stringify({ level: "info", event: "studio_episode_created", traceId, episodeId: episode.episodeId }));
        return jsonResponse({ traceId, episode }, 201, h);
      }
      return methodNotAllowed("GET, HEAD, POST, OPTIONS", traceId);
    }
    if (url.pathname === "/v1/studio/search" && request.method === "GET") {
      const q = (url.searchParams.get("q") || "").slice(0, 160);
      const rawEpId = url.searchParams.get("episodeId") || "";
      const hits = [];
      if (rawEpId) {
        const ep = await getStudioEpisode(env.ALIENDB_R2, assertSafeId(rawEpId, "episodeId"));
        if (ep) hits.push(...searchEpisodeContent(ep, q));
      } else {
        for (const s of await listStudioEpisodes(env.ALIENDB_R2)) {
          const ep = await getStudioEpisode(env.ALIENDB_R2, s.episodeId);
          if (ep) hits.push(...searchEpisodeContent(ep, q));
        }
      }
      return jsonResponse({ traceId, hits, count: hits.length }, 200, h);
    }

    const epArcMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/arc$/);
    if (epArcMatch && request.method === "PUT") {
      const { upsertArc } = await loadMcpTools();
      const res = await upsertArc(env.ALIENDB_R2, assertSafeId(epArcMatch[1], "episodeId"), await readJsonBounded(request));
      if (!res) return jsonResponse({ traceId, error: "NotFound" }, 404, h);
      return jsonResponse({ traceId, ...res }, 200, h);
    }
    const epLayoutMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/layout$/);
    if (epLayoutMatch && request.method === "PUT") {
      const { upsertLayout } = await loadMcpTools();
      const res = await upsertLayout(env.ALIENDB_R2, assertSafeId(epLayoutMatch[1], "episodeId"), await readJsonBounded(request));
      if (!res) return jsonResponse({ traceId, error: "NotFound" }, 404, h);
      return jsonResponse({ traceId, ...res }, 200, h);
    }
    const epCharDelMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/characters\/([^/]+)$/);
    if (epCharDelMatch && request.method === "DELETE") {
      const { deleteCharacterById } = await loadMcpTools();
      const res = await deleteCharacterById(env.ALIENDB_R2, assertSafeId(epCharDelMatch[1], "episodeId"), epCharDelMatch[2]);
      if (!res) return jsonResponse({ traceId, error: "NotFound" }, 404, h);
      return jsonResponse({ traceId, ...res }, res.deleted ? 200 : 404, h);
    }
    const epBubbleDelMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/panels\/([^/]+)\/bubbles\/([^/]+)\/([^/]+)$/);
    if (epBubbleDelMatch && request.method === "DELETE") {
      const { deleteBubbleById } = await loadMcpTools();
      const res = await deleteBubbleById(
        env.ALIENDB_R2,
        assertSafeId(epBubbleDelMatch[1], "episodeId"),
        epBubbleDelMatch[2],
        safeDecodeSegment(epBubbleDelMatch[3], "locale"),
        epBubbleDelMatch[4]
      );
      if (!res) return jsonResponse({ traceId, error: "NotFound" }, 404, h);
      return jsonResponse({ traceId, ...res }, res.deleted ? 200 : 404, h);
    }
    const epPanelsBatchMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/panels\/batch$/);
    if (epPanelsBatchMatch && request.method === "POST") {
      const { batchUpsertPanels } = await loadMcpTools();
      const body = await readJsonBounded(request);
      const res = await batchUpsertPanels(env.ALIENDB_R2, assertSafeId(epPanelsBatchMatch[1], "episodeId"), body.panels);
      if (!res) return jsonResponse({ traceId, error: "NotFound" }, 404, h);
      return jsonResponse({ traceId, ...res }, 200, h);
    }
    const epTranslateBatchMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/translate\/batch$/);
    if (epTranslateBatchMatch && request.method === "POST") {
      const { translateEpisodeBatch } = await loadMcpTools();
      const body = await readJsonBounded(request);
      const res = await translateEpisodeBatch(env.ALIENDB_R2, assertSafeId(epTranslateBatchMatch[1], "episodeId"), body.entries);
      if (!res) return jsonResponse({ traceId, error: "NotFound" }, 404, h);
      return jsonResponse({ traceId, ...res }, 200, h);
    }
    const epPreviewMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/panels\/([^/]+)\/preview\.svg$/);
    if (epPreviewMatch && request.method === "GET") {
      const epId = assertSafeId(epPreviewMatch[1], "episodeId");
      const pIdx = assertIntInRange(epPreviewMatch[2], 1, 24, "panelIndex");
      const ep = await getStudioEpisode(env.ALIENDB_R2, epId);
      if (!ep) return jsonResponse({ traceId, error: "NotFound" }, 404, h);
      const rawLoc = url.searchParams.get("locale");
      const loc = rawLoc ? assertEnum(rawLoc, STUDIO_LOCALES, "locale") : undefined;
      const showSafe = url.searchParams.get("safeZones") !== "false";
      const preview = previewPanelSvg(ep, pIdx, loc, { showSafeZones: showSafe });
      if (!preview) return jsonResponse({ traceId, error: "PanelNotFound" }, 404, h);
      if (url.searchParams.get("format") === "svg") {
        return new Response(preview.svg, {
          status: 200,
          headers: { "content-type": "image/svg+xml; charset=utf-8", "content-security-policy": "sandbox", "x-content-type-options": "nosniff", ...h, ...CORS_HEADERS }
        });
      }
      return jsonResponse({ traceId, ...preview }, 200, h);
    }

    const epPublishMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/publish$/);
    if (epPublishMatch && request.method === "POST") {
      const body = await readJsonBounded(request);
      const kernel = instantiateAlienDbKernel(wasmSource);
      const res = await publishEpisodeRelease(env.ALIENDB_R2, kernel.exports, assertSafeId(epPublishMatch[1], "episodeId"), body);
      if (!res.found) return jsonResponse({ traceId, error: "NotFound" }, 404, h);
      return jsonResponse({ traceId, ...res }, res.published ? 200 : 422, h);
    }
    const epExportMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/export\/([^/]+)$/);
    if (epExportMatch && request.method === "GET") {
      const ep = await getStudioEpisode(env.ALIENDB_R2, assertSafeId(epExportMatch[1], "episodeId"));
      if (!ep) return jsonResponse({ traceId, error: "NotFound" }, 404, h);
      const rawLoc = url.searchParams.get("locale");
      const out = exportEpisode(ep, safeDecodeSegment(epExportMatch[2], "format"), rawLoc || ep.activeLocale || ep.defaultLocale);
      return new Response(out.body, {
        status: 200,
        headers: {
          "content-type": out.contentType,
          "content-disposition": `attachment; filename="${out.filename}"`,
          ...SEC_HEADERS,
          ...h,
          ...CORS_HEADERS
        }
      });
    }
    const epQcMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/qc$/);
    if (epQcMatch && request.method === "GET") {
      const ep = await getStudioEpisode(env.ALIENDB_R2, assertSafeId(epQcMatch[1], "episodeId"));
      if (!ep) return jsonResponse({ traceId, error: "NotFound" }, 404, h);
      const kernel = instantiateAlienDbKernel(wasmSource);
      return jsonResponse({ traceId, qc: evaluateEpisodeQc(ep, kernel.exports) }, 200, h);
    }
    const epScoreMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/scorecard$/);
    if (epScoreMatch) {
      if (!isGet) return methodNotAllowed("GET, HEAD, OPTIONS", traceId);
      const epId = assertSafeId(epScoreMatch[1], "episodeId");
      const ep = await getStudioEpisode(env.ALIENDB_R2, epId);
      if (!ep) return jsonResponse({ traceId, error: "NotFound" }, 404, h, isHead);
      const rawLoc = url.searchParams.get("locale");
      const locale = rawLoc ? assertEnum(rawLoc, STUDIO_LOCALES, "locale") : undefined;
      const { evaluateMultiLevelScorecard } = await loadScorer();
      const kernel = instantiateAlienDbKernel(wasmSource);
      return jsonResponse({ traceId, episodeId: epId, scorecard: evaluateMultiLevelScorecard(ep, kernel.exports, { locale }) }, 200, h, isHead);
    }
    const epRefineMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/refine-step$/);
    if (epRefineMatch && method === "POST") {
      const epId = assertSafeId(epRefineMatch[1], "episodeId");
      const ep = await getStudioEpisode(env.ALIENDB_R2, epId);
      if (!ep) return jsonResponse({ traceId, error: "NotFound" }, 404, h);
      const body = await readJsonBounded(request);
      const { applySafeAutoRefinement } = await loadScorer();
      const kernel = instantiateAlienDbKernel(wasmSource);
      const result = applySafeAutoRefinement(ep, {
        targetAxis: body.targetAxis || null,
        targetStep: body.targetStep ?? null,
        strictRatchet: body.strictRatchet !== false,
        externalPatch: body.externalPatch || null,
        wasmExports: kernel.exports
      });
      if (result.accepted && (result.deltaBps > 0 || result.appliedChanges.length > 0)) {
        await putStudioEpisodeLww(env.ALIENDB_R2, result.episode, { writerTier: 3, force: true });
      }
      return jsonResponse({ traceId, episodeId: epId, ...result }, 200, h);
    }
    const epSelectMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/stages\/([^/]+)\/select$/);
    if (epSelectMatch && request.method === "POST") {
      const body = await readJsonBounded(request);
      const kernel = instantiateAlienDbKernel(wasmSource);
      const res = await selectStageOptionWithWasm(
        env.ALIENDB_R2,
        kernel.exports,
        assertSafeId(epSelectMatch[1], "episodeId"),
        epSelectMatch[2],
        String(body.optionId || "")
      );
      if (!res.found) return jsonResponse({ traceId, error: "NotFound" }, 404, h);
      return jsonResponse({ traceId, ...res }, 200, h);
    }
    const epItemMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)$/);
    if (epItemMatch) {
      const epId = assertSafeId(epItemMatch[1], "episodeId");
      if (isGet) {
        const ep = await getStudioEpisode(env.ALIENDB_R2, epId);
        if (!ep) return jsonResponse({ traceId, error: "NotFound" }, 404, h, isHead);
        return jsonResponse({ traceId, episode: ep }, 200, h, isHead);
      }
      if (method === "PUT") {
        const body = await readJsonBounded(request);
        const saved = await putStudioEpisodeLww(env.ALIENDB_R2, { ...body, episodeId: epId }, { writerTier: 3 });
        console.log(JSON.stringify({ level: "info", event: "studio_episode_put_lww", traceId, epId, action: saved.action }));
        return jsonResponse({ traceId, ...saved }, 200, h);
      }
      if (method === "DELETE") {
        const del = await deleteStudioEpisode(env.ALIENDB_R2, epId);
        return jsonResponse({ traceId, ...del }, del.deleted ? 200 : 404, h);
      }
      return methodNotAllowed("GET, HEAD, PUT, DELETE, OPTIONS", traceId);
    }
    if (url.pathname === "/v1/studio/assets") {
      if (method !== "POST") return methodNotAllowed("POST, OPTIONS", traceId);
      const buf = await readBytesBounded(request, 4 * 1024 * 1024, "Asset size");
      const asset = await putStudioAsset(env.ALIENDB_R2, buf, request.headers.get("content-type") || "application/octet-stream");
      return jsonResponse({ traceId, asset }, 201, h);
    }
    const assetGetMatch = url.pathname.match(/^\/v1\/studio\/assets\/([0-9a-f]{64})$/i);
    if (assetGetMatch) {
      if (!isGet) return methodNotAllowed("GET, HEAD, OPTIONS", traceId);
      const digest = assetGetMatch[1].toLowerCase();
      const item = await getStudioAsset(env.ALIENDB_R2, digest);
      if (!item) return jsonResponse({ traceId, error: "AssetNotFound" }, 404, h, isHead);
      const etag = item.etag || `"${digest}"`;
      const assetHeaders = {
        "content-type": item.httpMetadata?.contentType || "application/octet-stream",
        "cache-control": "public, max-age=31536000, immutable",
        etag,
        "content-security-policy": "sandbox",
        ...SEC_HEADERS,
        ...h,
        ...CORS_HEADERS
      };
      if (matchesIfNoneMatch(request.headers.get("if-none-match"), etag)) {
        return new Response(null, { status: 304, headers: assetHeaders });
      }
      return new Response(isHead ? null : item.body, { status: 200, headers: assetHeaders });
    }

    // 3. AlienDB ADBW v3 & 3-Tier LWW Sync Endpoints
    if (url.pathname === "/v1/aliendb/r2/lww-sync") {
      if (method !== "POST") return methodNotAllowed("POST, OPTIONS", traceId);
      const payload = await readJsonBounded(request);
      const seriesSlug = assertSafeId(payload.seriesSlug || "cyber-lotus", "seriesSlug");
      const episodeId = assertSafeId(payload.episodeId || "ep01", "episodeId");
      if (!payload.inMemory && !payload.localStorage) {
        return jsonResponse(
          {
            traceId,
            error: "MissingReplicas",
            message: "Provide at least one client replica ('inMemory' or 'localStorage') containing { write_ms, hlc_counter, adbw_base64 }.",
            hint: "If AlienDB R2 has not been initialized yet, call POST /v1/case-study/generate first."
          },
          400,
          h
        );
      }
      const cleanPayload = { ...payload, seriesSlug, episodeId };
      const synced = env.EPISODE_DB_COORDINATOR
        ? await env.EPISODE_DB_COORDINATOR.getByName(`${seriesSlug}:${episodeId}`).syncLwwReplica(cleanPayload)
        : await syncLwwReplicaWithR2(wasmSource, env.ALIENDB_R2, cleanPayload);
      return jsonResponse({ traceId, ...synced }, 200, h);
    }
    if (url.pathname === "/v1/case-study/generate") {
      if (method !== "POST") return methodNotAllowed("POST, OPTIONS", traceId);
      const persisted = env.EPISODE_DB_COORDINATOR
        ? await env.EPISODE_DB_COORDINATOR.getByName("cyber-lotus:ep01").generateAndPersistCaseStudy()
        : await persistCaseStudyToR2(wasmSource, env.ALIENDB_R2);
      return jsonResponse({ traceId, ...persisted }, 201, h);
    }
    if (url.pathname === "/v1/aliendb/r2/snapshot") {
      if (!isGet) return methodNotAllowed("GET, HEAD, OPTIONS", traceId);
      const series = assertSafeId(url.searchParams.get("series") || "cyber-lotus", "series");
      const episode = assertSafeId(url.searchParams.get("episode") || "ep01", "episode");
      const verification = await verifyColdStartReplayFromR2(wasmSource, env.ALIENDB_R2, series, episode);
      if (!verification.found) {
        return jsonResponse({ traceId, error: "NotFound", detail: verification.reason, ...verification }, 404, h, isHead);
      }
      if (!verification.valid) {
        return jsonResponse(
          { traceId, error: "CorruptAlienDbCheckpoint", detail: "Castagnoli CRC32C or ADBW row verification failed" },
          422,
          h,
          isHead
        );
      }
      return jsonResponse({ traceId, ...verification }, 200, h, isHead);
    }
    if (url.pathname.startsWith("/v1/aliendb/r2/object/")) {
      if (!isGet) return methodNotAllowed("GET, HEAD, OPTIONS", traceId);
      const r2Key = assertSafeR2ObjectKey(safeDecodeSegment(url.pathname.slice("/v1/aliendb/r2/object/".length), "r2Key"));
      const item = await env.ALIENDB_R2.get(r2Key);
      if (!item) return jsonResponse({ traceId, error: "R2ObjectNotFound", key: r2Key }, 404, h, isHead);
      const isCas = r2Key.startsWith("cas/");
      const etag = item.etag || (item.customMetadata?.crc32c ? `"crc32c-${item.customMetadata.crc32c}"` : "");
      const objHeaders = {
        "content-type": item.httpMetadata?.contentType || "application/octet-stream",
        "cache-control": isCas ? "public, max-age=31536000, immutable" : "no-store",
        ...(etag ? { etag } : {}),
        "x-aliendb-crc32c": item.customMetadata?.crc32c || "",
        "content-security-policy": "sandbox",
        ...SEC_HEADERS,
        ...h,
        ...CORS_HEADERS
      };
      if (isCas && etag && matchesIfNoneMatch(request.headers.get("if-none-match"), etag)) {
        return new Response(null, { status: 304, headers: objHeaders });
      }
      return new Response(isHead ? null : item.body, { status: 200, headers: objHeaders });
    }
    const switchMatch = url.pathname.match(/^\/v1\/episodes\/([^/]+)\/stages\/([^/]+)\/select$/);
    if (switchMatch && request.method === "POST") {
      const epId = assertSafeId(switchMatch[1], "episodeId");
      const step = assertIntInRange(switchMatch[2], 1, 7, "step");
      const body = await readJsonBounded(request);
      const readyMask = body?.readyMask !== undefined ? assertIntInRange(body.readyMask, 0, 127, "readyMask") : 127;
      const kernel = instantiateAlienDbKernel(wasmSource);
      const staleMask = kernel.exports.world_wasm_downstream_stale_mask(step, readyMask);
      const impactedSteps = [];
      for (let s = 1; s <= 7; s++) {
        if ((staleMask & (1 << (s - 1))) !== 0) impactedSteps.push(s);
      }
      if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(Promise.resolve());
      return jsonResponse({
        traceId,
        episodeId: epId,
        step,
        selectedOptionId: String(body?.optionId || "opt-B").slice(0, 64),
        staleBitmask: staleMask,
        impactedDownstreamSteps: impactedSteps
      }, 200, h);
    }

    if (env.ASSETS && typeof env.ASSETS.fetch === "function") {
      return env.ASSETS.fetch(request);
    }
    return jsonResponse({ error: "NotFound", path: url.pathname }, 404, h);
  } catch (err) {
    const status = Number(err?.status) || 500;
    console.log(JSON.stringify({ level: "error", traceId, path: url.pathname, error: String(err?.message || err) }));
    return jsonResponse({ traceId, error: String(err?.message || err), ...(err?.details ? { details: err.details } : {}) }, status, h);
  }
}
