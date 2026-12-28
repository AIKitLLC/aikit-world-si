/**
 * Pure-Alien (.aln -> 0-import wasm32 ABI v3) + Comic Studio Manager + 3-Tier LWW AlienDB-on-R2 Edge Runtime.
 * Exposes:
 *   - Latest Stateless Dual-Era MCP 2026-07-28 (`/mcp/v2`, `/mcp`, `/.well-known/mcp/server-card.json`)
 *   - Full Comic Studio REST API (`/v1/studio/episodes*`, `/v1/studio/assets*`) backed by R2 + DO + LWW
 *   - AlienDB ADBW v3 & 3-Tier LWW endpoints (`/v1/aliendb/r2/*`, `/v1/case-study/generate`)
 * Zero module-level mutable request state.
 */

import { exportEpisode, evaluateEpisodeQc, searchEpisodeContent } from "./studio_schema.mjs";
import {
  createStudioEpisode,
  deleteStudioEpisode,
  getStudioAsset,
  getStudioEpisode,
  listStudioEpisodes,
  publishEpisodeRelease,
  putStudioAsset,
  putStudioEpisodeLww,
  selectStageOptionWithWasm
} from "./studio_store.mjs";
import { buildServerCard, handleMcpRequest, SUPPORTED_MCP_VERSIONS } from "./studio_mcp_server.mjs";

export { SUPPORTED_MCP_VERSIONS };

const TE = new TextEncoder();
const TD = new TextDecoder("utf-8", { fatal: true });

const REQUIRED_EXPORTS = Object.freeze([
  "memory",
  "alien_lib_init",
  "alien_wasm_alloc",
  "alien_wasm_free",
  "world_wasm_abi_version",
  "world_wasm_downstream_stale_mask",
  "world_wasm_weighted_ooda_bps",
  "world_wasm_release_eligible",
  "world_wasm_select_compute_tier",
  "world_wasm_run_case_study_json",
  "world_wasm_r2_object_count",
  "world_wasm_export_r2_object_key",
  "world_wasm_export_r2_object_bytes",
  "world_wasm_verify_r2_adbw",
  "world_wasm_resolve_lww_3way",
  "world_wasm_apply_lww_stage_switch",
  "world_wasm_search_in_memory"
]);

const SCRATCH_CAP = 262144;
const JSON_OUT_CAP = 32768;
const ADBW_OUT_CAP = 98304;
const MAX_JSON_BODY_BYTES = 5 * 1024 * 1024;

export function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(b64) {
  if (!b64 || typeof b64 !== "string") return new Uint8Array(0);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function instantiateAlienDbKernel(wasmSource) {
  const mod = wasmSource instanceof WebAssembly.Module ? wasmSource : new WebAssembly.Module(wasmSource);
  const imports = WebAssembly.Module.imports(mod);
  if (imports.length !== 0) {
    throw new Error(`Expected 0-import Pure-Alien WASM module, found ${imports.length} imports`);
  }
  const instance = new WebAssembly.Instance(mod, {});
  const e = instance.exports;
  for (const name of REQUIRED_EXPORTS) {
    if (!(name in e)) {
      throw new Error(`Missing required Pure-Alien WASM export: ${name}`);
    }
  }
  const rc = Number(e.alien_lib_init());
  if (rc !== 0) {
    throw new Error(`alien_lib_init failed with status ${rc}`);
  }
  const abi = Number(e.world_wasm_abi_version());
  if (abi !== 3) {
    throw new Error(`Unsupported world_wasm ABI version: ${abi} (expected 3)`);
  }
  return { mod, instance, exports: e };
}

function withWasmSpans(kernel, caps, fn) {
  const e = kernel.exports;
  const ptrs = [];
  try {
    for (const cap of caps) {
      const p = Number(e.alien_wasm_alloc(cap)) >>> 0;
      if (!p || p + cap > e.memory.buffer.byteLength) {
        throw new Error(`WASM linear-memory allocation failed for ${cap} bytes`);
      }
      ptrs.push([p, cap]);
    }
    return fn(e, ...ptrs.map(([p]) => p));
  } finally {
    for (let i = ptrs.length - 1; i >= 0; i--) {
      const [p, cap] = ptrs[i];
      try {
        new Uint8Array(e.memory.buffer, p, cap).fill(0);
        e.alien_wasm_free(p, cap);
      } catch {
        // Ignore cleanup failure after trap
      }
    }
  }
}

export function resolveThreeTierLwwInWasm(wasmSource, { nowMs, inMemory, localStorage, serverR2 }) {
  const kernel = instantiateAlienDbKernel(wasmSource);
  const memBytes = inMemory?.bytes ?? new Uint8Array(0);
  const locBytes = localStorage?.bytes ?? new Uint8Array(0);
  const r2Bytes = serverR2?.bytes ?? new Uint8Array(0);
  const pktLen = 56 + memBytes.byteLength + locBytes.byteLength + r2Bytes.byteLength;

  return withWasmSpans(kernel, [Math.max(SCRATCH_CAP, pktLen), JSON_OUT_CAP, ADBW_OUT_CAP], (e, pIn, pJson, pAdbw) => {
    const pkt = new Uint8Array(pktLen);
    const dv = new DataView(pkt.buffer);
    dv.setBigUint64(0, BigInt(Math.max(0, Math.trunc(nowMs))), true);
    dv.setBigUint64(8, BigInt(Math.max(0, Math.trunc(inMemory?.writeMs ?? 0))), true);
    dv.setUint32(16, (inMemory?.hlcCounter ?? 0) >>> 0, true);
    dv.setUint32(20, memBytes.byteLength >>> 0, true);
    dv.setBigUint64(24, BigInt(Math.max(0, Math.trunc(localStorage?.writeMs ?? 0))), true);
    dv.setUint32(32, (localStorage?.hlcCounter ?? 0) >>> 0, true);
    dv.setUint32(36, locBytes.byteLength >>> 0, true);
    dv.setBigUint64(40, BigInt(Math.max(0, Math.trunc(serverR2?.writeMs ?? 0))), true);
    dv.setUint32(48, (serverR2?.hlcCounter ?? 0) >>> 0, true);
    dv.setUint32(52, r2Bytes.byteLength >>> 0, true);
    pkt.set(memBytes, 56);
    pkt.set(locBytes, 56 + memBytes.byteLength);
    pkt.set(r2Bytes, 56 + memBytes.byteLength + locBytes.byteLength);

    new Uint8Array(e.memory.buffer, pIn, pktLen).set(pkt);
    const jsonLen = e.world_wasm_resolve_lww_3way(pIn, pktLen, pJson, JSON_OUT_CAP, pAdbw, ADBW_OUT_CAP);
    if (jsonLen <= 0) {
      throw new Error("Pure-Alien 3-way LWW resolution failed (all replicas empty or invalid)");
    }
    const outcome = JSON.parse(TD.decode(new Uint8Array(e.memory.buffer, pJson, jsonLen)));
    const winningBytes = new Uint8Array(e.memory.buffer, pAdbw, outcome.adbw_bytes).slice();
    return { outcome, winningBytes };
  });
}

export function applyLwwStageSwitchInWasm(
  wasmSource,
  { writerTierId = 1, baseWriteMs, baseHlcCounter = 0, nowMs, step, optionId, baseBytes }
) {
  const kernel = instantiateAlienDbKernel(wasmSource);
  const optUtf8 = TE.encode(String(optionId));
  const pktLen = 28 + optUtf8.byteLength + baseBytes.byteLength;

  return withWasmSpans(kernel, [Math.max(SCRATCH_CAP, pktLen), JSON_OUT_CAP, ADBW_OUT_CAP], (e, pIn, pJson, pAdbw) => {
    const pkt = new Uint8Array(pktLen);
    const dv = new DataView(pkt.buffer);
    dv.setBigUint64(0, BigInt(Math.max(0, Math.trunc(baseWriteMs))), true);
    dv.setBigUint64(8, BigInt(Math.max(0, Math.trunc(nowMs))), true);
    dv.setUint32(16, baseHlcCounter >>> 0, true);
    dv.setUint32(20, optUtf8.byteLength >>> 0, true);
    dv.setUint32(24, baseBytes.byteLength >>> 0, true);
    pkt.set(optUtf8, 28);
    pkt.set(baseBytes, 28 + optUtf8.byteLength);

    new Uint8Array(e.memory.buffer, pIn, pktLen).set(pkt);
    const jsonLen = e.world_wasm_apply_lww_stage_switch(
      writerTierId,
      step,
      pIn,
      pktLen,
      pJson,
      JSON_OUT_CAP,
      pAdbw,
      ADBW_OUT_CAP
    );
    if (jsonLen <= 0) {
      throw new Error(`Pure-Alien LWW stage switch failed for step=${step}, optionId=${optionId}`);
    }
    const outcome = JSON.parse(TD.decode(new Uint8Array(e.memory.buffer, pJson, jsonLen)));
    const nextBytes = new Uint8Array(e.memory.buffer, pAdbw, outcome.adbw_bytes).slice();
    return { outcome, nextBytes };
  });
}

export function runAlienCaseStudyBundle(wasmSource) {
  const kernel = instantiateAlienDbKernel(wasmSource);
  return withWasmSpans(kernel, [SCRATCH_CAP], (e, ptr) => {
    const jsonLen = e.world_wasm_run_case_study_json(ptr, SCRATCH_CAP);
    if (jsonLen <= 0) {
      throw new Error("Pure-Alien case study execution failed inside WASM");
    }
    const report = JSON.parse(TD.decode(new Uint8Array(e.memory.buffer, ptr, jsonLen)));
    const count = e.world_wasm_r2_object_count();
    if (count !== report.r2_objects.length) {
      throw new Error(`R2 object count mismatch: ${count} vs ${report.r2_objects.length}`);
    }
    const objects = [];
    for (let i = 0; i < count; i++) {
      const kLen = e.world_wasm_export_r2_object_key(i, ptr, SCRATCH_CAP);
      if (kLen <= 0) throw new Error(`Failed exporting R2 key at index ${i}`);
      const key = TD.decode(new Uint8Array(e.memory.buffer, ptr, kLen));
      const bLen = e.world_wasm_export_r2_object_bytes(i, ptr, SCRATCH_CAP);
      if (bLen < 0) throw new Error(`Failed exporting R2 payload at index ${i}`);
      const body = new Uint8Array(e.memory.buffer, ptr, bLen).slice();
      const meta = report.r2_objects[i];
      objects.push({
        index: i,
        key,
        contentType: meta.content_type,
        bytes: bLen,
        crc32c: meta.crc32c,
        body
      });
    }
    return { report, objects };
  });
}

export async function persistCaseStudyToR2(wasmSource, r2Bucket, writeMs = Date.now()) {
  const { report, objects } = runAlienCaseStudyBundle(wasmSource);
  const manifestObj = objects[0];
  const existingManifest = await r2Bucket.head?.(manifestObj.key);
  const written = [];

  for (let i = 1; i < objects.length; i++) {
    const obj = objects[i];
    const putRes = await r2Bucket.put(obj.key, obj.body, {
      httpMetadata: { contentType: obj.contentType },
      customMetadata: {
        engine: "aliendb-adbw-v3",
        schema_id: String(report.schema_id),
        crc32c: String(obj.crc32c),
        write_ms: String(writeMs),
        hlc_counter: "0"
      }
    });
    written.push({ key: obj.key, bytes: obj.bytes, crc32c: obj.crc32c, etag: putRes?.etag ?? null });
  }

  const enrichedManifest = {
    ...JSON.parse(TD.decode(manifestObj.body)),
    lww_write_ms: writeMs,
    lww_hlc_counter: 0,
    lww_replica_tier: "server-r2"
  };
  const manBytes = TE.encode(JSON.stringify(enrichedManifest));

  const putOpts = {
    httpMetadata: { contentType: manifestObj.contentType },
    customMetadata: {
      engine: "aliendb-adbw-v3",
      schema_id: String(report.schema_id),
      head_lsn: String(report.head_lsn),
      write_ms: String(writeMs),
      hlc_counter: "0"
    }
  };
  if (existingManifest?.etag) {
    putOpts.onlyIf = { etagMatches: existingManifest.etag };
  }
  const manRes = await r2Bucket.put(manifestObj.key, manBytes, putOpts);
  written.unshift({
    key: manifestObj.key,
    bytes: manBytes.byteLength,
    crc32c: manifestObj.crc32c,
    etag: manRes?.etag ?? null
  });

  return { report, write_ms: writeMs, hlc_counter: 0, written };
}

export async function syncLwwReplicaWithR2(
  wasmSource,
  r2Bucket,
  { seriesSlug = "cyber-lotus", episodeId = "ep01", inMemory = null, localStorage = null, nowMs = Date.now() }
) {
  const prefix = `aliendb/${seriesSlug}/${episodeId}/`;
  const manifestKey = `${prefix}MANIFEST.json`;
  const manifestItem = await r2Bucket.get(manifestKey);
  let r2State = { writeMs: 0, hlcCounter: 0, bytes: new Uint8Array(0) };
  let prevManifest = null;

  if (manifestItem) {
    try {
      prevManifest = JSON.parse(await manifestItem.text());
      const ckptKey = prevManifest.active_checkpoint_key || prevManifest.gen2_checkpoint_key;
      const ckptItem = ckptKey ? await r2Bucket.get(ckptKey) : null;
      if (ckptItem) {
        r2State = {
          writeMs: Number(prevManifest.lww_write_ms ?? 0),
          hlcCounter: Number(prevManifest.lww_hlc_counter ?? 0),
          bytes: new Uint8Array(await ckptItem.arrayBuffer())
        };
      }
    } catch {
      // Corrupt manifest gets repaired by valid LWW winner
    }
  }

  const { outcome, winningBytes } = resolveThreeTierLwwInWasm(wasmSource, {
    nowMs,
    inMemory: inMemory
      ? {
          writeMs: Number(inMemory.write_ms ?? 0),
          hlcCounter: Number(inMemory.hlc_counter ?? 0),
          bytes: inMemory.bytes ?? base64ToBytes(inMemory.adbw_base64)
        }
      : null,
    localStorage: localStorage
      ? {
          writeMs: Number(localStorage.write_ms ?? 0),
          hlcCounter: Number(localStorage.hlc_counter ?? 0),
          bytes: localStorage.bytes ?? base64ToBytes(localStorage.adbw_base64)
        }
      : null,
    serverR2: r2State
  });

  const r2NeedsRepair = (outcome.repair_mask & 4) !== 0;
  let action = "already_converged";

  if (r2NeedsRepair) {
    const ckptKey = `${prefix}gen-${outcome.generation}/base.adbw`;
    await r2Bucket.put(ckptKey, winningBytes, {
      httpMetadata: { contentType: "application/vnd.aliendb.adbw" },
      customMetadata: {
        engine: "aliendb-adbw-v3",
        crc32c: String(outcome.crc32c),
        write_ms: String(outcome.write_ms),
        hlc_counter: String(outcome.hlc_counter)
      }
    });

    const nextManifest = {
      ...(prevManifest || {}),
      engine: "aliendb-r2-adbw-v3",
      schema_id: 20261228,
      series_slug: seriesSlug,
      episode_id: episodeId,
      active_generation: outcome.generation,
      head_lsn: outcome.lsn,
      active_checkpoint_key: ckptKey,
      gen2_checkpoint_key: prevManifest?.gen2_checkpoint_key || ckptKey,
      gen2_checkpoint_bytes: winningBytes.byteLength,
      gen2_crc32c: outcome.crc32c,
      lww_write_ms: outcome.write_ms,
      lww_hlc_counter: outcome.hlc_counter,
      lww_packed_hlc_str: outcome.packed_hlc_str,
      lww_winner_tier: outcome.winner_tier
    };
    const putOpts = {
      httpMetadata: { contentType: "application/json" },
      customMetadata: {
        write_ms: String(outcome.write_ms),
        hlc_counter: String(outcome.hlc_counter),
        winner_tier: outcome.winner_tier
      }
    };
    if (manifestItem?.etag) {
      putOpts.onlyIf = { etagMatches: manifestItem.etag };
    }
    await r2Bucket.put(manifestKey, TE.encode(JSON.stringify(nextManifest)), putOpts);
    action = "server_r2_repaired_by_lww_winner";
  } else if ((outcome.repair_mask & 3) !== 0) {
    action = "client_tiers_repaired_from_server_r2";
  }

  return {
    action,
    outcome,
    winning_adbw_base64: bytesToBase64(winningBytes)
  };
}

export async function verifyColdStartReplayFromR2(wasmSource, r2Bucket, seriesSlug = "cyber-lotus", episodeId = "ep01") {
  const prefix = `aliendb/${seriesSlug}/${episodeId}/`;
  const manifestItem = await r2Bucket.get(`${prefix}MANIFEST.json`);
  if (!manifestItem) {
    return { found: false, reason: "MANIFEST.json not yet initialized in R2" };
  }
  const manifest = JSON.parse(await manifestItem.text());
  const activeCkptKey = manifest.active_checkpoint_key || manifest.gen2_checkpoint_key;
  const activeGen = Number(manifest.active_generation ?? 2);
  const c2Item = await r2Bucket.get(activeCkptKey);
  if (!c2Item) {
    return { found: false, reason: `Missing active ADBW checkpoint ${activeCkptKey}` };
  }
  const gen2Bytes = new Uint8Array(await c2Item.arrayBuffer());

  let gen1Rows = -1;
  if (manifest.gen1_base_key && manifest.gen1_wal_key) {
    const [b1Item, w1Item] = await Promise.all([
      r2Bucket.get(manifest.gen1_base_key),
      r2Bucket.get(manifest.gen1_wal_key)
    ]);
    if (b1Item && w1Item) {
      const b1Bytes = new Uint8Array(await b1Item.arrayBuffer());
      const w1Bytes = new Uint8Array(await w1Item.arrayBuffer());
      const gen1Stream = new Uint8Array(b1Bytes.byteLength + w1Bytes.byteLength);
      gen1Stream.set(b1Bytes, 0);
      gen1Stream.set(w1Bytes, b1Bytes.byteLength);
      const k1 = instantiateAlienDbKernel(wasmSource);
      gen1Rows = withWasmSpans(k1, [SCRATCH_CAP], (e, ptr) => {
        new Uint8Array(e.memory.buffer, ptr, gen1Stream.byteLength).set(gen1Stream);
        return e.world_wasm_verify_r2_adbw(1, ptr, gen1Stream.byteLength);
      });
    }
  }

  const coldKernel = instantiateAlienDbKernel(wasmSource);
  return withWasmSpans(coldKernel, [SCRATCH_CAP], (e, ptr) => {
    new Uint8Array(e.memory.buffer, ptr, gen2Bytes.byteLength).set(gen2Bytes);
    const activeRows = e.world_wasm_verify_r2_adbw(activeGen, ptr, gen2Bytes.byteLength);
    const valid = activeRows > 0 && (gen1Rows === -1 || gen1Rows === activeRows);
    return {
      found: true,
      valid,
      manifest,
      recovered_rows_gen1_wal: gen1Rows === -1 ? activeRows : gen1Rows,
      recovered_rows_gen2_checkpoint: activeRows,
      r2_etags: {
        manifest: manifestItem.etag ?? null,
        active_checkpoint: c2Item.etag ?? null
      }
    };
  });
}

const CORS_HEADERS = Object.freeze({
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS",
  "access-control-allow-headers": "content-type, idempotency-key, mcp-protocol-version"
});

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload, null, 2), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...CORS_HEADERS,
      ...extraHeaders
    }
  });
}

async function readJsonBounded(request) {
  const lenHeader = Number(request.headers.get("content-length") || 0);
  if (lenHeader > MAX_JSON_BODY_BYTES) {
    throw Object.assign(new Error("Payload exceeds 5 MiB limit"), { status: 413 });
  }
  const text = await request.text();
  if (text.length > MAX_JSON_BODY_BYTES) {
    throw Object.assign(new Error("Payload exceeds 5 MiB limit"), { status: 413 });
  }
  return JSON.parse(text);
}

export async function handleWorldRequest(request, env, ctx, wasmSource) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(request.url);
  const traceId = crypto.randomUUID();

  try {
    // 1. Stateless Dual-Era MCP 2026-07-28 Discovery & Execution
    if (url.pathname === "/.well-known/mcp/server-card.json" && request.method === "GET") {
      return jsonResponse(buildServerCard(url.origin), 200, { "x-trace-id": traceId });
    }

    if ((url.pathname === "/mcp/v2" || url.pathname === "/mcp") && request.method === "GET") {
      return jsonResponse(buildServerCard(url.origin), 200, {
        "MCP-Protocol-Version": "2026-07-28",
        "x-trace-id": traceId
      });
    }

    if ((url.pathname === "/mcp/v2" || url.pathname === "/mcp") && request.method === "POST") {
      const kernel = instantiateAlienDbKernel(wasmSource);
      const syncLwwFn = (args) =>
        env.EPISODE_DB_COORDINATOR
          ? env.EPISODE_DB_COORDINATOR.getByName(`${args.seriesSlug || "cyber-lotus"}:${args.episodeId || "ep01"}`).syncLwwReplica(args)
          : syncLwwReplicaWithR2(wasmSource, env.ALIENDB_R2, args);
      const verifyR2Fn = (series, episode) =>
        verifyColdStartReplayFromR2(wasmSource, env.ALIENDB_R2, series, episode);

      return handleMcpRequest(
        request,
        { env, wasmExports: kernel.exports, syncLwwFn, verifyR2Fn },
        { corsHeaders: CORS_HEADERS, traceId }
      );
    }

    // 2. Comic Studio Manager & 7-Step Wizard REST API (R2 + LWW + Pure-Alien WASM)
    if (url.pathname === "/v1/studio/episodes" && request.method === "GET") {
      const episodes = await listStudioEpisodes(env.ALIENDB_R2);
      return jsonResponse({ traceId, episodes, count: episodes.length }, 200, { "x-trace-id": traceId });
    }

    if (url.pathname === "/v1/studio/episodes" && request.method === "POST") {
      const body = await readJsonBounded(request);
      const episode = await createStudioEpisode(env.ALIENDB_R2, body);
      console.log(JSON.stringify({ level: "info", event: "studio_episode_created", traceId, episodeId: episode.episodeId }));
      return jsonResponse({ traceId, episode }, 201, { "x-trace-id": traceId });
    }

    const epSearchMatch = url.pathname.match(/^\/v1\/studio\/search$/);
    if (epSearchMatch && request.method === "GET") {
      const q = url.searchParams.get("q") || "";
      const epId = url.searchParams.get("episodeId") || "";
      const hits = [];
      if (epId) {
        const ep = await getStudioEpisode(env.ALIENDB_R2, epId);
        if (ep) hits.push(...searchEpisodeContent(ep, q));
      } else {
        const list = await listStudioEpisodes(env.ALIENDB_R2);
        for (const s of list) {
          const ep = await getStudioEpisode(env.ALIENDB_R2, s.episodeId);
          if (ep) hits.push(...searchEpisodeContent(ep, q));
        }
      }
      return jsonResponse({ traceId, hits, count: hits.length }, 200, { "x-trace-id": traceId });
    }

    const epPublishMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/publish$/);
    if (epPublishMatch && request.method === "POST") {
      const body = await readJsonBounded(request);
      const kernel = instantiateAlienDbKernel(wasmSource);
      const res = await publishEpisodeRelease(env.ALIENDB_R2, kernel.exports, epPublishMatch[1], body);
      if (!res.found) return jsonResponse({ traceId, error: "NotFound" }, 404, { "x-trace-id": traceId });
      return jsonResponse({ traceId, ...res }, res.published ? 200 : 422, { "x-trace-id": traceId });
    }

    const epExportMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/export\/([^/]+)$/);
    if (epExportMatch && request.method === "GET") {
      const ep = await getStudioEpisode(env.ALIENDB_R2, epExportMatch[1]);
      if (!ep) return jsonResponse({ traceId, error: "NotFound" }, 404, { "x-trace-id": traceId });
      const loc = url.searchParams.get("locale") || ep.activeLocale || ep.defaultLocale;
      const out = exportEpisode(ep, epExportMatch[2], loc);
      return new Response(out.body, {
        status: 200,
        headers: {
          "content-type": out.contentType,
          "content-disposition": `attachment; filename="${out.filename}"`,
          "x-trace-id": traceId,
          ...CORS_HEADERS
        }
      });
    }

    const epQcMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/qc$/);
    if (epQcMatch && request.method === "GET") {
      const ep = await getStudioEpisode(env.ALIENDB_R2, epQcMatch[1]);
      if (!ep) return jsonResponse({ traceId, error: "NotFound" }, 404, { "x-trace-id": traceId });
      const kernel = instantiateAlienDbKernel(wasmSource);
      return jsonResponse({ traceId, qc: evaluateEpisodeQc(ep, kernel.exports) }, 200, { "x-trace-id": traceId });
    }

    const epSelectMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)\/stages\/([1-7])\/select$/);
    if (epSelectMatch && request.method === "POST") {
      const body = await readJsonBounded(request);
      const kernel = instantiateAlienDbKernel(wasmSource);
      const res = await selectStageOptionWithWasm(
        env.ALIENDB_R2,
        kernel.exports,
        epSelectMatch[1],
        Number(epSelectMatch[2]),
        String(body.optionId || "")
      );
      if (!res.found) return jsonResponse({ traceId, error: "NotFound" }, 404, { "x-trace-id": traceId });
      return jsonResponse({ traceId, ...res }, 200, { "x-trace-id": traceId });
    }

    const epItemMatch = url.pathname.match(/^\/v1\/studio\/episodes\/([^/]+)$/);
    if (epItemMatch) {
      const epId = decodeURIComponent(epItemMatch[1]);
      if (request.method === "GET") {
        const ep = await getStudioEpisode(env.ALIENDB_R2, epId);
        if (!ep) return jsonResponse({ traceId, error: "NotFound" }, 404, { "x-trace-id": traceId });
        return jsonResponse({ traceId, episode: ep }, 200, { "x-trace-id": traceId });
      }
      if (request.method === "PUT") {
        const body = await readJsonBounded(request);
        const saved = await putStudioEpisodeLww(env.ALIENDB_R2, { ...body, episodeId: epId }, { writerTier: 3 });
        console.log(JSON.stringify({ level: "info", event: "studio_episode_put_lww", traceId, epId, action: saved.action }));
        return jsonResponse({ traceId, ...saved }, 200, { "x-trace-id": traceId });
      }
      if (request.method === "DELETE") {
        const del = await deleteStudioEpisode(env.ALIENDB_R2, epId);
        return jsonResponse({ traceId, ...del }, del.deleted ? 200 : 404, { "x-trace-id": traceId });
      }
    }

    if (url.pathname === "/v1/studio/assets" && request.method === "POST") {
      const buf = new Uint8Array(await request.arrayBuffer());
      const asset = await putStudioAsset(env.ALIENDB_R2, buf, request.headers.get("content-type") || "application/octet-stream");
      return jsonResponse({ traceId, asset }, 201, { "x-trace-id": traceId });
    }

    const assetGetMatch = url.pathname.match(/^\/v1\/studio\/assets\/([0-9a-f]{64})$/i);
    if (assetGetMatch && request.method === "GET") {
      const item = await getStudioAsset(env.ALIENDB_R2, assetGetMatch[1]);
      if (!item) return jsonResponse({ traceId, error: "AssetNotFound" }, 404, { "x-trace-id": traceId });
      return new Response(item.body, {
        status: 200,
        headers: {
          "content-type": item.httpMetadata?.contentType || "application/octet-stream",
          "cache-control": "public, max-age=31536000, immutable",
          "content-security-policy": "sandbox",
          "x-content-type-options": "nosniff",
          "x-trace-id": traceId,
          ...CORS_HEADERS
        }
      });
    }

    // 3. AlienDB ADBW v3 & 3-Tier LWW Sync Endpoints
    if (url.pathname === "/v1/aliendb/r2/lww-sync" && request.method === "POST") {
      const payload = await readJsonBounded(request);
      const episodeKey = `${payload.seriesSlug || "cyber-lotus"}:${payload.episodeId || "ep01"}`;
      const synced = env.EPISODE_DB_COORDINATOR
        ? await env.EPISODE_DB_COORDINATOR.getByName(episodeKey).syncLwwReplica(payload)
        : await syncLwwReplicaWithR2(wasmSource, env.ALIENDB_R2, payload);
      return jsonResponse({ traceId, ...synced }, 200, { "x-trace-id": traceId });
    }

    if (url.pathname === "/v1/case-study/generate" && request.method === "POST") {
      const persisted = env.EPISODE_DB_COORDINATOR
        ? await env.EPISODE_DB_COORDINATOR.getByName("cyber-lotus:ep01").generateAndPersistCaseStudy()
        : await persistCaseStudyToR2(wasmSource, env.ALIENDB_R2);
      return jsonResponse({ traceId, ...persisted }, 201, { "x-trace-id": traceId });
    }

    if (url.pathname === "/v1/aliendb/r2/snapshot" && request.method === "GET") {
      const series = url.searchParams.get("series") || "cyber-lotus";
      const episode = url.searchParams.get("episode") || "ep01";
      const verification = await verifyColdStartReplayFromR2(wasmSource, env.ALIENDB_R2, series, episode);
      if (!verification.found) {
        return jsonResponse({ traceId, error: "NotFound", detail: verification.reason }, 404, { "x-trace-id": traceId });
      }
      if (!verification.valid) {
        return jsonResponse(
          { traceId, error: "CorruptAlienDbCheckpoint", detail: "Castagnoli CRC32C or ADBW row verification failed" },
          422,
          { "x-trace-id": traceId }
        );
      }
      return jsonResponse({ traceId, ...verification }, 200, { "x-trace-id": traceId });
    }

    if (url.pathname.startsWith("/v1/aliendb/r2/object/") && request.method === "GET") {
      const r2Key = decodeURIComponent(url.pathname.slice("/v1/aliendb/r2/object/".length));
      const item = await env.ALIENDB_R2.get(r2Key);
      if (!item) {
        return jsonResponse({ traceId, error: "R2ObjectNotFound", key: r2Key }, 404, { "x-trace-id": traceId });
      }
      return new Response(item.body, {
        status: 200,
        headers: {
          "content-type": item.httpMetadata?.contentType || "application/octet-stream",
          "x-aliendb-crc32c": item.customMetadata?.crc32c || "",
          "content-security-policy": "sandbox",
          "x-content-type-options": "nosniff",
          "x-trace-id": traceId,
          ...CORS_HEADERS
        }
      });
    }

    const switchMatch = url.pathname.match(/^\/v1\/episodes\/([^/]+)\/stages\/([1-7])\/select$/);
    if (switchMatch && request.method === "POST") {
      const body = await readJsonBounded(request);
      const step = Number(switchMatch[2]);
      const readyMask = Number(body?.readyMask ?? 127);
      const kernel = instantiateAlienDbKernel(wasmSource);
      const staleMask = kernel.exports.world_wasm_downstream_stale_mask(step, readyMask);
      const impactedSteps = [];
      for (let s = 1; s <= 7; s++) {
        if ((staleMask & (1 << (s - 1))) !== 0) impactedSteps.push(s);
      }
      if (ctx && typeof ctx.waitUntil === "function") {
        ctx.waitUntil(Promise.resolve());
      }
      return jsonResponse({
        traceId,
        episodeId: switchMatch[1],
        step,
        selectedOptionId: String(body?.optionId || "opt-B"),
        staleBitmask: staleMask,
        impactedDownstreamSteps: impactedSteps
      });
    }

    if (env.ASSETS && typeof env.ASSETS.fetch === "function") {
      return env.ASSETS.fetch(request);
    }
    return jsonResponse({ error: "NotFound", path: url.pathname }, 404, { "x-trace-id": traceId });
  } catch (err) {
    const status = Number(err?.status) || 500;
    console.log(JSON.stringify({ level: "error", traceId, path: url.pathname, error: String(err?.message || err) }));
    return jsonResponse({ traceId, error: String(err?.message || err) }, status, { "x-trace-id": traceId });
  }
}
