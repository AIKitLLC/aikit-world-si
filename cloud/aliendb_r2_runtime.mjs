/**
 * Pure-Alien (.aln -> 0-import wasm32) + AlienDB-on-R2 Edge Runtime.
 * Shared between Cloudflare Workers (`cloud/entry.mjs`) and deterministic Node R2 verification
 * (`tests/cloudflare_r2_worker_test.mjs`) with zero module-level mutable request state.
 */

const TE = new TextEncoder();
const TD = new TextDecoder("utf-8", { fatal: true });

export const SUPPORTED_MCP_VERSIONS = Object.freeze([
  "2026-07-28",
  "2025-11-25",
  "2025-06-18",
  "2025-03-26"
]);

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
  "world_wasm_verify_r2_adbw"
]);

const SCRATCH_CAP = 131072;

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
  if (abi !== 2) {
    throw new Error(`Unsupported world_wasm ABI version: ${abi} (expected 2)`);
  }
  return { mod, instance, exports: e };
}

function withWasmBuffer(kernel, cap, fn) {
  const e = kernel.exports;
  const ptr = Number(e.alien_wasm_alloc(cap)) >>> 0;
  if (!ptr || ptr + cap > e.memory.buffer.byteLength) {
    throw new Error(`WASM linear-memory allocation failed for ${cap} bytes`);
  }
  try {
    return fn(e, ptr);
  } finally {
    try {
      new Uint8Array(e.memory.buffer, ptr, cap).fill(0);
      e.alien_wasm_free(ptr, cap);
    } catch {
      // Ignore cleanup trap after runtime exception
    }
  }
}

export function runAlienCaseStudyBundle(wasmSource) {
  const kernel = instantiateAlienDbKernel(wasmSource);
  return withWasmBuffer(kernel, SCRATCH_CAP, (e, ptr) => {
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

export async function persistCaseStudyToR2(wasmSource, r2Bucket) {
  const { report, objects } = runAlienCaseStudyBundle(wasmSource);
  const manifestObj = objects[0];
  const existingManifest = await r2Bucket.head?.(manifestObj.key);
  const written = [];

  // Write immutable generation ADBW checkpoints, WAL frames, and FastCDC CAS assets first; publish MANIFEST.json last.
  for (let i = 1; i < objects.length; i++) {
    const obj = objects[i];
    const putRes = await r2Bucket.put(obj.key, obj.body, {
      httpMetadata: { contentType: obj.contentType },
      customMetadata: {
        engine: "aliendb-adbw-v3",
        schema_id: String(report.schema_id),
        crc32c: String(obj.crc32c)
      }
    });
    written.push({ key: obj.key, bytes: obj.bytes, crc32c: obj.crc32c, etag: putRes?.etag ?? null });
  }

  const putOpts = {
    httpMetadata: { contentType: manifestObj.contentType },
    customMetadata: {
      engine: "aliendb-adbw-v3",
      schema_id: String(report.schema_id),
      crc32c: String(manifestObj.crc32c),
      head_lsn: String(report.head_lsn)
    }
  };
  if (existingManifest?.etag) {
    putOpts.onlyIf = { etagMatches: existingManifest.etag };
  }
  const manRes = await r2Bucket.put(manifestObj.key, manifestObj.body, putOpts);
  written.unshift({
    key: manifestObj.key,
    bytes: manifestObj.bytes,
    crc32c: manifestObj.crc32c,
    etag: manRes?.etag ?? null
  });

  return { report, written };
}

export async function verifyColdStartReplayFromR2(wasmSource, r2Bucket, seriesSlug = "cyber-lotus", episodeId = "ep01") {
  const prefix = `aliendb/${seriesSlug}/${episodeId}/`;
  const manifestItem = await r2Bucket.get(`${prefix}MANIFEST.json`);
  if (!manifestItem) {
    return { found: false, reason: "MANIFEST.json not yet initialized in R2" };
  }
  const manifest = JSON.parse(await manifestItem.text());
  const [b1Item, w1Item, c2Item] = await Promise.all([
    r2Bucket.get(manifest.gen1_base_key),
    r2Bucket.get(manifest.gen1_wal_key),
    r2Bucket.get(manifest.gen2_checkpoint_key)
  ]);
  if (!b1Item || !w1Item || !c2Item) {
    return { found: false, reason: "Missing ADBW base/WAL objects referenced by MANIFEST.json" };
  }

  const [b1Buf, w1Buf, c2Buf] = await Promise.all([
    b1Item.arrayBuffer(),
    w1Item.arrayBuffer(),
    c2Item.arrayBuffer()
  ]);
  const b1Bytes = new Uint8Array(b1Buf);
  const w1Bytes = new Uint8Array(w1Buf);
  const gen1Stream = new Uint8Array(b1Bytes.byteLength + w1Bytes.byteLength);
  gen1Stream.set(b1Bytes, 0);
  gen1Stream.set(w1Bytes, b1Bytes.byteLength);
  const gen2Bytes = new Uint8Array(c2Buf);

  // Cold-start brand-new 0-import Alien WASM instance replaying raw R2 ADBW bytes.
  const coldKernel = instantiateAlienDbKernel(wasmSource);
  return withWasmBuffer(coldKernel, SCRATCH_CAP, (e, ptr) => {
    new Uint8Array(e.memory.buffer, ptr, gen1Stream.byteLength).set(gen1Stream);
    const gen1Rows = e.world_wasm_verify_r2_adbw(1, ptr, gen1Stream.byteLength);

    new Uint8Array(e.memory.buffer, ptr, gen2Bytes.byteLength).set(gen2Bytes);
    const gen2Rows = e.world_wasm_verify_r2_adbw(2, ptr, gen2Bytes.byteLength);

    const valid = gen1Rows > 0 && gen1Rows === gen2Rows;
    return {
      found: true,
      valid,
      manifest,
      recovered_rows_gen1_wal: gen1Rows,
      recovered_rows_gen2_checkpoint: gen2Rows,
      r2_etags: {
        manifest: manifestItem.etag ?? null,
        gen1_wal: w1Item.etag ?? null,
        gen2_checkpoint: c2Item.etag ?? null
      }
    };
  });
}

function negotiateMcpVersion(request, body) {
  const headerVer = request.headers.get("MCP-Protocol-Version") || "";
  const metaVer = body?.params?._meta?.["io.modelcontextprotocol/protocolVersion"] || "";
  const declared = metaVer || headerVer || "2026-07-28";
  if (!SUPPORTED_MCP_VERSIONS.includes(declared)) {
    return { ok: false, declared };
  }
  return { ok: true, version: declared };
}

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload, null, 2), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders
    }
  });
}

export async function handleWorldRequest(request, env, ctx, wasmSource) {
  const url = new URL(request.url);
  const traceId = crypto.randomUUID();

  if (url.pathname === "/.well-known/mcp/server-card.json" && request.method === "GET") {
    return jsonResponse({
      name: "aikit-world-si-mcp",
      version: "0.2.0-aliendb-r2",
      endpoint: "/mcp/v2",
      stateless: true,
      sessionManagement: "none",
      supportedVersions: SUPPORTED_MCP_VERSIONS,
      storageEngine: "AlienDB ADBW v3 on Cloudflare R2"
    });
  }

  if (url.pathname === "/mcp/v2" && request.method === "POST") {
    const body = await request.json();
    const neg = negotiateMcpVersion(request, body);
    if (!neg.ok) {
      return jsonResponse(
        {
          jsonrpc: "2.0",
          id: body?.id ?? null,
          error: {
            code: -32022,
            message: `UnsupportedProtocolVersionError: ${neg.declared}`,
            data: { supportedVersions: SUPPORTED_MCP_VERSIONS }
          }
        },
        200,
        { "MCP-Protocol-Version": "2026-07-28", "x-trace-id": traceId }
      );
    }

    if (body.method === "server/discover") {
      return jsonResponse(
        {
          jsonrpc: "2.0",
          id: body.id ?? null,
          result: {
            resultType: "complete",
            cacheScope: "public",
            ttlMs: 60000,
            _meta: { serverInfo: { name: "aikit-world-si-mcp", storage: "aliendb-r2" } },
            tools: [
              { name: "comic.casestudy.generate", operationId: "generateComicCaseStudyOnR2", readOnly: false },
              { name: "aliendb.r2.snapshot", operationId: "getAlienDbR2Snapshot", readOnly: true },
              { name: "comic.option.select", operationId: "selectStageOptionBranch", readOnly: false },
              { name: "ucg.suggest", operationId: "createAnchorSuggestion", readOnly: false }
            ]
          }
        },
        200,
        { "MCP-Protocol-Version": neg.version, "x-trace-id": traceId }
      );
    }

    if (body.method === "tools/call" && body.params?.name === "comic.casestudy.generate") {
      const persisted = env.EPISODE_DB_COORDINATOR
        ? await env.EPISODE_DB_COORDINATOR.getByName("cyber-lotus:ep01").generateAndPersistCaseStudy()
        : await persistCaseStudyToR2(wasmSource, env.ALIENDB_R2);
      return jsonResponse(
        { jsonrpc: "2.0", id: body.id ?? null, result: { resultType: "complete", ...persisted } },
        200,
        { "MCP-Protocol-Version": neg.version, "x-trace-id": traceId }
      );
    }

    if (body.method === "tools/call" && body.params?.name === "aliendb.r2.snapshot") {
      const verification = await verifyColdStartReplayFromR2(wasmSource, env.ALIENDB_R2, "cyber-lotus", "ep01");
      return jsonResponse(
        { jsonrpc: "2.0", id: body.id ?? null, result: { resultType: "complete", ...verification } },
        200,
        { "MCP-Protocol-Version": neg.version, "x-trace-id": traceId }
      );
    }
  }

  if (url.pathname === "/v1/case-study/generate" && request.method === "POST") {
    const persisted = env.EPISODE_DB_COORDINATOR
      ? await env.EPISODE_DB_COORDINATOR.getByName("cyber-lotus:ep01").generateAndPersistCaseStudy()
      : await persistCaseStudyToR2(wasmSource, env.ALIENDB_R2);
    console.log(JSON.stringify({ level: "info", event: "aliendb_r2_persisted", traceId, objects: persisted.written.length }));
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
        "x-trace-id": traceId
      }
    });
  }

  const switchMatch = url.pathname.match(/^\/v1\/episodes\/([^/]+)\/stages\/([1-7])\/select$/);
  if (switchMatch && request.method === "POST") {
    const body = await request.json();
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
}
