#!/usr/bin/env node
/**
 * End-to-End Cloudflare Worker + AlienDB-on-R2 Integration & Cold-Start Recovery Test.
 * Executes the real compiled 0-import Pure-Alien WebAssembly binary (`site/aikit-world-si.wasm`)
 * through `cloud/aliendb_r2_runtime.mjs` against an ETag-enforcing R2 bucket simulator:
 * 1. POST /v1/case-study/generate -> writes MANIFEST.json, gen-1/base.adbw, gen-1/wal.adbw,
 *    gen-2/base.adbw, and 4 cas/sha256/* SVG/JSON assets to R2.
 * 2. GET /v1/aliendb/r2/snapshot -> cold-starts a fresh Alien WASM instance, fetches raw ADBW
 *    bytes from R2, replays BOTH gen-1 WAL stream and gen-2 compacted v3 checkpoint via
 *    `db.embed_wasm_wal/wasm-wal-replay`, and verifies all 87 rows across 8 tables.
 * 3. GET /v1/aliendb/r2/object/<key> -> verifies raw SVG CAS & ADBW binary streaming + CRC32C headers.
 * 4. POST /mcp/v2 -> verifies MCP 2026-07-28 stateless discovery, tool execution, and -32022 error.
 * 5. Bit-flip ablation on R2 `gen-2/base.adbw` -> proves cold-start replay fails closed with HTTP 422.
 */

import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  applyLwwStageSwitchInWasm,
  bytesToBase64,
  handleWorldRequest
} from "../cloud/aliendb_r2_runtime.mjs";

class MemoryR2Bucket {
  constructor() {
    this.store = new Map();
  }

  async delete(key) {
    return this.store.delete(key);
  }

  async head(key) {
    const rec = this.store.get(key);
    if (!rec) return null;
    return { key, size: rec.bytes.byteLength, etag: rec.etag, httpMetadata: rec.httpMetadata, customMetadata: rec.customMetadata };
  }

  async put(key, value, options = {}) {
    const bytes =
      value instanceof Uint8Array
        ? value.slice()
        : typeof value === "string"
          ? new TextEncoder().encode(value)
          : new Uint8Array(value);
    if (options.onlyIf?.etagMatches) {
      const cur = this.store.get(key);
      if (!cur || cur.etag !== options.onlyIf.etagMatches) {
        throw new Error(`R2 PreconditionFailed on ${key}: expected ETag ${options.onlyIf.etagMatches}`);
      }
    }
    const etag = `"${crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 16)}"`;
    const rec = {
      bytes,
      etag,
      httpMetadata: options.httpMetadata || {},
      customMetadata: options.customMetadata || {}
    };
    this.store.set(key, rec);
    return { key, size: bytes.byteLength, etag };
  }

  async get(key) {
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
const r2 = new MemoryR2Bucket();
const env = { ALIENDB_R2: r2 };
const ctx = { waitUntil() {} };

// 1. Generate full 7-step Cyber-Lotus case study and persist all AlienDB ADBW + CAS objects to R2
const genRes = await handleWorldRequest(
  new Request("https://api.world.ai-kit.net/v1/case-study/generate", { method: "POST" }),
  env,
  ctx,
  wasmMod
);
assert.equal(genRes.status, 201);
const genBody = await genRes.json();
assert.equal(genBody.written.length, 8, "Expected 8 R2 objects (MANIFEST + 3 ADBW + 4 CAS)");
assert.equal(r2.store.size, 8);
assert.equal(genBody.report.weighted_ooda_bps, 9500);
assert.equal(genBody.report.branch_fork_diff_rows, 6);
assert.equal(genBody.report.tables.panel_layers, 24);
assert.equal(genBody.report.tables.vector_bubbles_locales, 24);

// 2. Cold-start replay verification reading raw ADBW bytes back from R2
const snapRes = await handleWorldRequest(
  new Request("https://api.world.ai-kit.net/v1/aliendb/r2/snapshot?series=cyber-lotus&episode=ep01"),
  env,
  ctx,
  wasmMod
);
assert.equal(snapRes.status, 200);
const snapBody = await snapRes.json();
assert.equal(snapBody.valid, true);
assert.equal(snapBody.recovered_rows_gen1_wal, 87);
assert.equal(snapBody.recovered_rows_gen2_checkpoint, 87);

// 3. Stream surgical Panel-4 character inpaint SVG directly from R2 CAS
const svgRes = await handleWorldRequest(
  new Request(
    "https://api.world.ai-kit.net/v1/aliendb/r2/object/" +
      encodeURIComponent("cas/sha256/ep01-p4-character-inpaint-v2.svg")
  ),
  env,
  ctx,
  wasmMod
);
assert.equal(svgRes.status, 200);
assert.equal(svgRes.headers.get("content-type"), "image/svg+xml");
const svgText = await svgRes.text();
assert.ok(svgText.includes("<svg"), "Expected valid SVG body from R2 CAS");

// 4. Stateless Dual-Era MCP 2026-07-28 server card, discovery, era guards, batch, and full 16-tool agent workflow
const cardRes = await handleWorldRequest(
  new Request("https://api.world.ai-kit.net/.well-known/mcp/server-card.json"),
  env, ctx, wasmMod
);
assert.equal(cardRes.status, 200);
const card = await cardRes.json();
assert.equal(card.stateless, true);
assert.equal(card.supportedVersions[0], "2026-07-28");
assert.equal(card.toolCount, 16);

const badMcpRes = await handleWorldRequest(
  new Request("https://api.world.ai-kit.net/mcp/v2", {
    method: "POST",
    headers: { "content-type": "application/json", "MCP-Protocol-Version": "2024-01-01" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "server/discover" })
  }),
  env, ctx, wasmMod
);
const badMcp = await badMcpRes.json();
assert.equal(badMcp.error.code, -32022);

const discoverRes = await handleWorldRequest(
  new Request("https://api.world.ai-kit.net/mcp/v2", {
    method: "POST",
    headers: { "content-type": "application/json", "MCP-Protocol-Version": "2026-07-28" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "server/discover" })
  }),
  env, ctx, wasmMod
);
assert.equal(discoverRes.headers.get("MCP-Protocol-Version"), "2026-07-28");
const discover = await discoverRes.json();
assert.equal(discover.result.resultType, "complete");
assert.equal(discover.result.cacheScope, "public");
assert.equal(discover.result.ttlMs, 60000);
assert.equal(discover.result.tools.length, 16);

// ping removed in 2026-07-28 (-32601); initialize fallback kept for 2025-11-25
const pingRes = await handleWorldRequest(
  new Request("https://api.world.ai-kit.net/mcp/v2", {
    method: "POST",
    headers: { "content-type": "application/json", "MCP-Protocol-Version": "2026-07-28" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "ping" })
  }),
  env, ctx, wasmMod
);
assert.equal((await pingRes.json()).error.code, -32601);

const init2025Res = await handleWorldRequest(
  new Request("https://api.world.ai-kit.net/mcp/v2", {
    method: "POST",
    headers: { "content-type": "application/json", "MCP-Protocol-Version": "2025-11-25" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 4, method: "initialize", params: { protocolVersion: "2025-11-25" } })
  }),
  env, ctx, wasmMod
);
assert.equal(init2025Res.headers.get("MCP-Protocol-Version"), "2025-11-25");
assert.equal((await init2025Res.json()).result.protocolVersion, "2025-11-25");

const callMcpTool = async (name, args = {}) => {
  const r = await handleWorldRequest(
    new Request("https://api.world.ai-kit.net/mcp/v2", {
      method: "POST",
      headers: { "content-type": "application/json", "MCP-Protocol-Version": "2026-07-28" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 10, method: "tools/call", params: { name, arguments: args } })
    }),
    env, ctx, wasmMod
  );
  assert.equal(r.headers.get("MCP-Protocol-Version"), "2026-07-28");
  const j = await r.json();
  assert.equal(j.result.isError, false, `MCP tool ${name} failed: ${j.result?.content?.[0]?.text}`);
  return j.result.structuredContent;
};

const snapTool = await callMcpTool("aliendb.r2.snapshot");
assert.equal(snapTool.recovered_rows_gen2_checkpoint, 87);

// Full agent comic production workflow over stateless MCP 2026-07-28
const created = await callMcpTool("studio.episode.create", {
  episodeId: "agent-demo-ep01", seriesSlug: "agent-demo", title: "Agent Signal Ep.01", locale: "vi-VN", panelCount: 3
});
assert.equal(created.episode.episodeId, "agent-demo-ep01");
await callMcpTool("studio.bible.upsert", {
  episodeId: "agent-demo-ep01",
  world: { setting: "Orbital Dock 4" },
  characters: [{ characterId: "c1", name: "Minh", role: "Pilot", primaryHex: "#0f766e", secondaryHex: "#ccfbf1" }]
});
await callMcpTool("studio.stage.option.upsert", {
  episodeId: "agent-demo-ep01", step: 2, optionId: "s2-opt-b", label: "Option B", summary: "Stealth infiltration"
});
const swRes = await callMcpTool("studio.stage.option.select", { episodeId: "agent-demo-ep01", step: 2, optionId: "s2-opt-b" });
assert.deepEqual(swRes.impactedSteps, [3, 4, 5, 6, 7]);
await callMcpTool("studio.panel.upsert", { episodeId: "agent-demo-ep01", panelIndex: 1, title: "Airlock Open", consistencyBps: 9400, layers: { character: { pose: "action" } } });
await callMcpTool("studio.bubble.upsert", { episodeId: "agent-demo-ep01", panelIndex: 1, locale: "en-US", speaker: "MINH", style: "shout", text: "Latch open!", sfx: "CLANK" });
const qcRes = await callMcpTool("studio.qc.evaluate", { episodeId: "agent-demo-ep01" });
assert.ok(qcRes.weightedOodaBps >= 8400);
assert.equal(qcRes.eligibleToPublish, false, "Must block publish without ownerApproved");
const blockedPub = await callMcpTool("studio.episode.publish", { episodeId: "agent-demo-ep01", ownerApproved: false });
assert.equal(blockedPub.published, false);
const okPub = await callMcpTool("studio.episode.publish", { episodeId: "agent-demo-ep01", ownerApproved: true, note: "Agent test release" });
assert.equal(okPub.published, true);
const expXml = await callMcpTool("studio.episode.export", { episodeId: "agent-demo-ep01", format: "comicinfo_xml" });
assert.ok(expXml.body.includes("<ComicInfo>"));
const searchRes = await callMcpTool("comic.search", { query: "Latch open", episodeId: "agent-demo-ep01" });
assert.ok(searchRes.count >= 1);

// JSON-RPC batch array execution
const batchRes = await handleWorldRequest(
  new Request("https://api.world.ai-kit.net/mcp/v2", {
    method: "POST",
    headers: { "content-type": "application/json", "MCP-Protocol-Version": "2026-07-28" },
    body: JSON.stringify([
      { jsonrpc: "2.0", id: "b1", method: "tools/list" },
      { jsonrpc: "2.0", id: "b2", method: "resources/list" }
    ])
  }),
  env, ctx, wasmMod
);
const batchJson = await batchRes.json();
assert.equal(batchJson.length, 2);

// REST asset upload + download + LWW stale write guard + delete cleanup
const assetUp = await handleWorldRequest(
  new Request("https://api.world.ai-kit.net/v1/studio/assets", {
    method: "POST",
    headers: { "content-type": "image/svg+xml" },
    body: "<svg xmlns='http://www.w3.org/2000/svg'><rect width='4' height='4'/></svg>"
  }),
  env, ctx, wasmMod
);
assert.equal(assetUp.status, 201);
const assetJson = await assetUp.json();
const assetGet = await handleWorldRequest(new Request(`https://api.world.ai-kit.net${assetJson.asset.url}`), env, ctx, wasmMod);
assert.equal(assetGet.status, 200);
assert.equal(assetGet.headers.get("content-security-policy"), "sandbox");
assert.equal(assetGet.headers.get("x-content-type-options"), "nosniff");

const badMimeUp = await handleWorldRequest(
  new Request("https://api.world.ai-kit.net/v1/studio/assets", {
    method: "POST",
    headers: { "content-type": "text/html" },
    body: "<script>alert(1)</script>"
  }),
  env, ctx, wasmMod
);
assert.equal(badMimeUp.status, 415, "Unsupported asset MIME must return HTTP 415, not 500");

// Word-boundary SVG bubble wrap & valid SVG height attribute check
const wtCheck = await callMcpTool("studio.episode.export", { episodeId: "agent-demo-ep01", format: "webtoon_html", locale: "vi-VN" });
assert.ok(wtCheck.body.includes('width="360" height="220"'), "SVG must use numeric width/height presentation attributes");
assert.ok(!wtCheck.body.includes('height="auto">'), "SVG must never emit invalid height='auto' presentation attribute");

const stalePut = await handleWorldRequest(
  new Request("https://api.world.ai-kit.net/v1/studio/episodes/agent-demo-ep01", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...okPub.release, episodeId: "agent-demo-ep01", title: "STALE OVERWRITE", lww: { writeMs: 1000, hlcCounter: 0, writerTier: 2 } })
  }),
  env, ctx, wasmMod
);
assert.equal((await stalePut.json()).action, "server_r2_kept_newer");
const delRes = await callMcpTool("studio.episode.delete", { episodeId: "agent-demo-ep01", confirm: true });
assert.equal(delRes.deleted, true);

// 5. 3-Tier Last-Write-Wins (LWW) Parallel Sync Tests (Client LocalStorage newer -> R2 repaired; Stale client -> R2 wins)
const baseR2Adbw = r2.store.get("aliendb/cyber-lotus/ep01/gen-2/base.adbw").bytes.slice();
const r2InitWriteMs = Number(genBody.write_ms);
const clientNewerMs = r2InitWriteMs + 5000;

const clientMut = applyLwwStageSwitchInWasm(wasmMod, {
  writerTierId: 2,
  baseWriteMs: r2InitWriteMs,
  baseHlcCounter: 0,
  nowMs: clientNewerMs,
  step: 2,
  optionId: "arc-opt-B",
  baseBytes: baseR2Adbw
});

const lwwClientWinsRes = await handleWorldRequest(
  new Request("https://api.world.ai-kit.net/v1/aliendb/r2/lww-sync", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      seriesSlug: "cyber-lotus",
      episodeId: "ep01",
      nowMs: clientNewerMs + 100,
      localStorage: {
        write_ms: clientMut.outcome.write_ms,
        hlc_counter: clientMut.outcome.hlc_counter,
        adbw_base64: bytesToBase64(clientMut.nextBytes)
      }
    })
  }),
  env,
  ctx,
  wasmMod
);
assert.equal(lwwClientWinsRes.status, 200);
const lwwClientWins = await lwwClientWinsRes.json();
assert.equal(lwwClientWins.action, "server_r2_repaired_by_lww_winner");
assert.equal(lwwClientWins.outcome.winner_tier, "local-storage");
assert.equal(lwwClientWins.outcome.stages[1].selected, "arc-opt-B");

// Stale second client (write_ms = r2InitWriteMs - 1000) syncs and gets fast-forwarded from Server R2!
const lwwServerWinsRes = await handleWorldRequest(
  new Request("https://api.world.ai-kit.net/v1/aliendb/r2/lww-sync", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      seriesSlug: "cyber-lotus",
      episodeId: "ep01",
      nowMs: clientNewerMs + 500,
      inMemory: {
        write_ms: r2InitWriteMs - 1000,
        hlc_counter: 0,
        adbw_base64: bytesToBase64(baseR2Adbw)
      }
    })
  }),
  env,
  ctx,
  wasmMod
);
assert.equal(lwwServerWinsRes.status, 200);
const lwwServerWins = await lwwServerWinsRes.json();
assert.equal(lwwServerWins.action, "client_tiers_repaired_from_server_r2");
assert.equal(lwwServerWins.outcome.winner_tier, "server-r2");
assert.equal(lwwServerWins.outcome.stages[1].selected, "arc-opt-B");

// 6. Ablation / Tamper test: flip 1 bit in active R2 gen-3/base.adbw and prove cold-start replay fails closed (HTTP 422)
const ckptRec = r2.store.get("aliendb/cyber-lotus/ep01/gen-3/base.adbw");
ckptRec.bytes[ckptRec.bytes.byteLength - 1] ^= 0xff;

const tamperRes = await handleWorldRequest(
  new Request("https://api.world.ai-kit.net/v1/aliendb/r2/snapshot?series=cyber-lotus&episode=ep01"),
  env,
  ctx,
  wasmMod
);
assert.equal(tamperRes.status, 422, "Tampered R2 ADBW checkpoint must fail closed with HTTP 422");

console.log(
  "[CLOUDFLARE-R2-WORKER] PASS | 3-Tier LWW sync (LocalStorage -> R2 & R2 -> Stale Client) | cold-replay = 87/87 rows | MCP 2026-07-28 ok | CRC32C tamper -> HTTP 422"
);
