/**
 * Pure-Alien (.aln -> 0-import wasm32 ABI v3) + AlienDB-on-R2 Edge Kernel Runtime.
 * Zero module-level mutable request state; HTTP routing lives in cloud/studio_http_router.mjs.
 */

import { listInitializedAlienDbManifests } from "./studio_store.mjs";
import { routeWorldRequest } from "./studio_http_router.mjs";
import { SUPPORTED_MCP_VERSIONS } from "./studio_mcp_server.mjs";
import {
  assertSafeClockMs,
  assertSafeHlcCounter,
  assertSafeId,
  httpError
} from "./studio_validators.mjs";

export { SUPPORTED_MCP_VERSIONS };

const TE = new TextEncoder();
const TD = new TextDecoder("utf-8", { fatal: true });

const REQUIRED_EXPORTS = Object.freeze([
  "memory", "alien_lib_init", "alien_wasm_alloc", "alien_wasm_free",
  "world_wasm_abi_version", "world_wasm_downstream_stale_mask", "world_wasm_weighted_ooda_bps",
  "world_wasm_release_eligible", "world_wasm_select_compute_tier", "world_wasm_run_case_study_json",
  "world_wasm_r2_object_count", "world_wasm_export_r2_object_key", "world_wasm_export_r2_object_bytes",
  "world_wasm_verify_r2_adbw", "world_wasm_resolve_lww_3way", "world_wasm_apply_lww_stage_switch",
  "world_wasm_search_in_memory"
]);

const SCRATCH_CAP = 262144;
const JSON_OUT_CAP = 32768;
const ADBW_OUT_CAP = 98304;
const MAX_ADBW_BYTES = 2 * 1024 * 1024;
const MAX_ADBW_BASE64_CHARS = Math.ceil(MAX_ADBW_BYTES / 3) * 4 + 4;
const ADBW_SCHEMA_ID = 20261228;

export function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(b64) {
  if (b64 === undefined || b64 === null || b64 === "") return new Uint8Array(0);
  if (typeof b64 !== "string") throw httpError("adbw_base64 must be a base64 string", 400);
  const compact = b64.replace(/\s+/g, "");
  if (compact.length > MAX_ADBW_BASE64_CHARS) {
    throw httpError("Decoded ADBW payload exceeds 2 MiB limit", 400);
  }
  if (!compact || compact.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(compact)) {
    throw httpError("Malformed adbw_base64 payload; expected canonical RFC 4648 base64.", 400);
  }
  try {
    const bin = atob(compact);
    if (bin.length > MAX_ADBW_BYTES) throw httpError("Decoded ADBW payload exceeds 2 MiB limit", 400);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch (err) {
    if (err?.status) throw err;
    throw httpError("Malformed adbw_base64 payload; expected canonical RFC 4648 base64.", 400);
  }
}

function assertValidClientAdbw(wasmSource, bytes, label) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
    throw httpError(`Client replica '${label}' has empty adbw_base64. Provide a valid ADBW v3 snapshot.`, 400);
  }
  if (bytes.byteLength > MAX_ADBW_BYTES || bytes.byteLength > ADBW_OUT_CAP) {
    throw httpError(`Client replica '${label}' ADBW payload (${bytes.byteLength} B) exceeds allowed ${ADBW_OUT_CAP} B kernel bound.`, 400);
  }
  if (bytes.byteLength < 16) {
    throw httpError(`Client replica '${label}' ADBW payload is truncated (${bytes.byteLength} B < 16 B header). Seed via POST /v1/case-study/generate.`, 400);
  }
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magicOk = bytes[0] === 0x41 && bytes[1] === 0x44 && bytes[2] === 0x42 && bytes[3] === 0x57;
  const ver = dv.getUint32(4, true);
  const schemaId = dv.getUint32(8, true);
  const gen = dv.getUint32(12, true);
  if (!magicOk || ver !== 3 || schemaId !== ADBW_SCHEMA_ID || gen < 1) {
    throw httpError(`Client replica '${label}' has invalid ADBW v3 header (expected magic=ADBW, ver=3, schema=${ADBW_SCHEMA_ID}, gen>=1).`, 400);
  }
  const kernel = instantiateAlienDbKernel(wasmSource);
  const rows = withWasmSpans(kernel, [SCRATCH_CAP], (e, ptr) => {
    new Uint8Array(e.memory.buffer, ptr, bytes.byteLength).set(bytes);
    return Number(e.world_wasm_verify_r2_adbw(gen, ptr, bytes.byteLength));
  });
  if (rows <= 0) {
    throw httpError(
      `Client replica '${label}' failed ADBW v3 Castagnoli CRC32C or row verification (gen=${gen}). Re-sync from GET /v1/aliendb/r2/snapshot.`,
      422
    );
  }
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
  if (rc !== 0) throw new Error(`alien_lib_init failed with status ${rc}`);
  const abi = Number(e.world_wasm_abi_version());
  if (abi !== 3) throw new Error(`Unsupported world_wasm ABI version: ${abi} (expected 3)`);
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
  const safeNowMs = assertSafeClockMs(nowMs, "nowMs") ?? Date.now();
  const memMs = inMemory ? (assertSafeClockMs(inMemory.writeMs, "inMemory.write_ms", safeNowMs) ?? 0) : 0;
  const memCnt = inMemory ? assertSafeHlcCounter(inMemory.hlcCounter, "inMemory.hlc_counter") : 0;
  const locMs = localStorage ? (assertSafeClockMs(localStorage.writeMs, "localStorage.write_ms", safeNowMs) ?? 0) : 0;
  const locCnt = localStorage ? assertSafeHlcCounter(localStorage.hlcCounter, "localStorage.hlc_counter") : 0;
  const r2Ms = serverR2 ? (assertSafeClockMs(serverR2.writeMs, "serverR2.write_ms", safeNowMs) ?? 0) : 0;
  const r2Cnt = serverR2 ? assertSafeHlcCounter(serverR2.hlcCounter, "serverR2.hlc_counter") : 0;

  const kernel = instantiateAlienDbKernel(wasmSource);
  const memBytes = inMemory?.bytes ?? new Uint8Array(0);
  const locBytes = localStorage?.bytes ?? new Uint8Array(0);
  const r2Bytes = serverR2?.bytes ?? new Uint8Array(0);
  const pktLen = 56 + memBytes.byteLength + locBytes.byteLength + r2Bytes.byteLength;

  return withWasmSpans(kernel, [Math.max(SCRATCH_CAP, pktLen), JSON_OUT_CAP, ADBW_OUT_CAP], (e, pIn, pJson, pAdbw) => {
    const pkt = new Uint8Array(pktLen);
    const dv = new DataView(pkt.buffer);
    dv.setBigUint64(0, BigInt(safeNowMs), true);
    dv.setBigUint64(8, BigInt(memMs), true);
    dv.setUint32(16, memCnt >>> 0, true);
    dv.setUint32(20, memBytes.byteLength >>> 0, true);
    dv.setBigUint64(24, BigInt(locMs), true);
    dv.setUint32(32, locCnt >>> 0, true);
    dv.setUint32(36, locBytes.byteLength >>> 0, true);
    dv.setBigUint64(40, BigInt(r2Ms), true);
    dv.setUint32(48, r2Cnt >>> 0, true);
    dv.setUint32(52, r2Bytes.byteLength >>> 0, true);
    pkt.set(memBytes, 56);
    pkt.set(locBytes, 56 + memBytes.byteLength);
    pkt.set(r2Bytes, 56 + memBytes.byteLength + locBytes.byteLength);

    new Uint8Array(e.memory.buffer, pIn, pktLen).set(pkt);
    const jsonLen = e.world_wasm_resolve_lww_3way(pIn, pktLen, pJson, JSON_OUT_CAP, pAdbw, ADBW_OUT_CAP);
    if (jsonLen <= 0) {
      throw httpError("Pure-Alien 3-way LWW resolution failed (all replicas empty or invalid)", 400);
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
  const safeBaseMs = assertSafeClockMs(baseWriteMs, "baseWriteMs") ?? 0;
  const safeNowMs = assertSafeClockMs(nowMs, "nowMs") ?? Date.now();
  const safeCnt = assertSafeHlcCounter(baseHlcCounter, "baseHlcCounter");
  const kernel = instantiateAlienDbKernel(wasmSource);
  const optUtf8 = TE.encode(String(optionId));
  const pktLen = 28 + optUtf8.byteLength + baseBytes.byteLength;

  return withWasmSpans(kernel, [Math.max(SCRATCH_CAP, pktLen), JSON_OUT_CAP, ADBW_OUT_CAP], (e, pIn, pJson, pAdbw) => {
    const pkt = new Uint8Array(pktLen);
    const dv = new DataView(pkt.buffer);
    dv.setBigUint64(0, BigInt(safeBaseMs), true);
    dv.setBigUint64(8, BigInt(safeNowMs), true);
    dv.setUint32(16, safeCnt >>> 0, true);
    dv.setUint32(20, optUtf8.byteLength >>> 0, true);
    dv.setUint32(24, baseBytes.byteLength >>> 0, true);
    pkt.set(optUtf8, 28);
    pkt.set(baseBytes, 28 + optUtf8.byteLength);

    new Uint8Array(e.memory.buffer, pIn, pktLen).set(pkt);
    const jsonLen = e.world_wasm_apply_lww_stage_switch(writerTierId, step, pIn, pktLen, pJson, JSON_OUT_CAP, pAdbw, ADBW_OUT_CAP);
    if (jsonLen <= 0) {
      throw httpError(`Pure-Alien LWW stage switch failed for step=${step}, optionId=${optionId}`, 400);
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
    if (jsonLen <= 0) throw new Error("Pure-Alien case study execution failed inside WASM");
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
      objects.push({ index: i, key, contentType: meta.content_type, bytes: bLen, crc32c: meta.crc32c, body });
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
  let manRes = null;
  for (let attempt = 0; attempt < 8; attempt++) {
    const head = attempt === 0 ? existingManifest : await r2Bucket.head?.(manifestObj.key);
    const putOpts = {
      httpMetadata: { contentType: manifestObj.contentType },
      customMetadata: { engine: "aliendb-adbw-v3", schema_id: String(report.schema_id), head_lsn: String(report.head_lsn), write_ms: String(writeMs), hlc_counter: "0" },
      onlyIf: head?.etag ? { etagMatches: head.etag } : { etagDoesNotMatch: "*" }
    };
    try {
      manRes = await r2Bucket.put(manifestObj.key, manBytes, putOpts);
      if (manRes) break;
    } catch {
      // Precondition mismatch — retry against latest ETag
    }
  }
  if (!manRes) throw httpError("Concurrent MANIFEST.json write contention; retry POST /v1/case-study/generate.", 409);
  written.unshift({ key: manifestObj.key, bytes: manBytes.byteLength, crc32c: manifestObj.crc32c, etag: manRes?.etag ?? null });
  return { report, write_ms: writeMs, hlc_counter: 0, written };
}

export async function syncLwwReplicaWithR2(
  wasmSource,
  r2Bucket,
  { seriesSlug = "cyber-lotus", episodeId = "ep01", inMemory = null, localStorage = null, nowMs = Date.now() }
) {
  const safeSeries = assertSafeId(seriesSlug, "seriesSlug");
  const safeEpisode = assertSafeId(episodeId, "episodeId");
  if (!inMemory && !localStorage) {
    throw httpError("Missing client replicas: provide 'inMemory' or 'localStorage' ({ write_ms, hlc_counter, adbw_base64 }).", 400);
  }
  const safeNowMs = assertSafeClockMs(nowMs, "nowMs") ?? Date.now();
  const normalizeReplica = (rep, label) => {
    if (!rep) return null;
    if (typeof rep !== "object" || Array.isArray(rep)) throw httpError(`${label} must be an object`, 400);
    const writeMs = assertSafeClockMs(rep.write_ms, `${label}.write_ms`, safeNowMs) ?? 0;
    const hlcCounter = assertSafeHlcCounter(rep.hlc_counter, `${label}.hlc_counter`);
    const bytes = rep.bytes instanceof Uint8Array ? rep.bytes : base64ToBytes(rep.adbw_base64);
    assertValidClientAdbw(wasmSource, bytes, label);
    return { writeMs, hlcCounter, bytes };
  };
  const normMem = normalizeReplica(inMemory, "inMemory");
  const normLoc = normalizeReplica(localStorage, "localStorage");

  const prefix = `aliendb/${safeSeries}/${safeEpisode}/`;
  const manifestKey = `${prefix}MANIFEST.json`;
  for (let attempt = 0; attempt < 8; attempt++) {
    const manifestItem = await r2Bucket.get(manifestKey);
    let r2State = { writeMs: 0, hlcCounter: 0, bytes: new Uint8Array(0) };
    let prevManifest = null;
    if (manifestItem) {
      try {
        prevManifest = JSON.parse(await manifestItem.text());
        const ckptKey = prevManifest.active_checkpoint_key || prevManifest.gen2_checkpoint_key;
        const ckptItem = ckptKey ? await r2Bucket.get(ckptKey) : null;
        if (ckptItem) {
          r2State = { writeMs: Number(prevManifest.lww_write_ms ?? 0), hlcCounter: Number(prevManifest.lww_hlc_counter ?? 0), bytes: new Uint8Array(await ckptItem.arrayBuffer()) };
        }
      } catch {
        // Corrupt manifest repaired by verified LWW winner
      }
    }
    const { outcome, winningBytes } = resolveThreeTierLwwInWasm(wasmSource, { nowMs: safeNowMs, inMemory: normMem, localStorage: normLoc, serverR2: r2State });
    const r2NeedsRepair = (outcome.repair_mask & 4) !== 0;
    let action = "already_converged";
    if (r2NeedsRepair) {
      const ckptKey = `${prefix}gen-${outcome.generation}/base.adbw`;
      await r2Bucket.put(ckptKey, winningBytes, {
        httpMetadata: { contentType: "application/vnd.aliendb.adbw" },
        customMetadata: { engine: "aliendb-adbw-v3", crc32c: String(outcome.crc32c), write_ms: String(outcome.write_ms), hlc_counter: String(outcome.hlc_counter) }
      });
      const nextManifest = {
        ...(prevManifest || {}),
        engine: "aliendb-r2-adbw-v3", schema_id: ADBW_SCHEMA_ID, series_slug: safeSeries, episode_id: safeEpisode,
        active_generation: outcome.generation, head_lsn: outcome.lsn, active_checkpoint_key: ckptKey,
        gen2_checkpoint_key: prevManifest?.gen2_checkpoint_key || ckptKey, gen2_checkpoint_bytes: winningBytes.byteLength,
        gen2_crc32c: outcome.crc32c, lww_write_ms: outcome.write_ms, lww_hlc_counter: outcome.hlc_counter,
        lww_packed_hlc_str: outcome.packed_hlc_str, lww_winner_tier: outcome.winner_tier
      };
      const putOpts = {
        httpMetadata: { contentType: "application/json" },
        customMetadata: { write_ms: String(outcome.write_ms), hlc_counter: String(outcome.hlc_counter), winner_tier: outcome.winner_tier },
        onlyIf: manifestItem?.etag ? { etagMatches: manifestItem.etag } : { etagDoesNotMatch: "*" }
      };
      try {
        const manRes = await r2Bucket.put(manifestKey, TE.encode(JSON.stringify(nextManifest)), putOpts);
        if (!manRes) continue;
      } catch {
        continue;
      }
      action = "server_r2_repaired_by_lww_winner";
    } else if ((outcome.repair_mask & 3) !== 0) {
      action = "client_tiers_repaired_from_server_r2";
    }
    return { action, outcome, winning_adbw_base64: bytesToBase64(winningBytes) };
  }
  throw httpError("Concurrent MANIFEST.json write contention; retry POST /v1/aliendb/r2/lww-sync with latest replica.", 409);
}

export async function verifyColdStartReplayFromR2(wasmSource, r2Bucket, seriesSlug = "cyber-lotus", episodeId = "ep01") {
  const safeSeries = assertSafeId(seriesSlug, "series");
  const safeEpisode = assertSafeId(episodeId, "episode");
  const prefix = `aliendb/${safeSeries}/${safeEpisode}/`;
  const manifestItem = await r2Bucket.get(`${prefix}MANIFEST.json`);
  if (!manifestItem) {
    const availableManifests = await listInitializedAlienDbManifests(r2Bucket);
    return {
      found: false,
      valid: false,
      status: "uninitialized",
      series: safeSeries,
      episode: safeEpisode,
      reason: `MANIFEST.json not yet initialized in R2 for '${safeSeries}/${safeEpisode}'.`,
      availableManifests,
      hint: availableManifests.length
        ? `Initialized ADBW manifests found: ${availableManifests.join(", ")}. To initialize the canonical starter snapshot, run POST /v1/case-study/generate.`
        : "No AlienDB ADBW manifests are initialized in R2 yet. Seed the starter snapshot via POST /v1/case-study/generate first.",
      nextAction: "POST /v1/case-study/generate"
    };
  }
  const manifest = JSON.parse(await manifestItem.text());
  const activeCkptKey = manifest.active_checkpoint_key || manifest.gen2_checkpoint_key;
  const activeGen = Number(manifest.active_generation ?? 2);
  const c2Item = await r2Bucket.get(activeCkptKey);
  if (!c2Item) {
    return { found: false, valid: false, status: "missing_checkpoint", reason: `Missing active ADBW checkpoint ${activeCkptKey}` };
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
      status: valid ? "verified" : "corrupt",
      manifest,
      recovered_rows_gen1_wal: gen1Rows === -1 ? activeRows : gen1Rows,
      recovered_rows_gen2_checkpoint: activeRows,
      r2_etags: { manifest: manifestItem.etag ?? null, active_checkpoint: c2Item.etag ?? null }
    };
  });
}

export async function handleWorldRequest(request, env, ctx, wasmSource) {
  return routeWorldRequest(request, env, ctx, wasmSource, {
    instantiateAlienDbKernel,
    persistCaseStudyToR2,
    syncLwwReplicaWithR2,
    verifyColdStartReplayFromR2
  });
}
