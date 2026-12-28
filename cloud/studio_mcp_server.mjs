/**
 * Latest Stateless Dual-Era MCP 2026-07-28 Server for AIKit-WORLD SI Comic Studio.
 * - `2026-07-28` first in supportedVersions; zero required Mcp-Session-Id state (`stateless: true`).
 * - Per-request `_meta` negotiation (`io.modelcontextprotocol/protocolVersion`, `clientCapabilities`).
 * - `-32022` UnsupportedProtocolVersionError on unknown declared versions.
 * - `MCP-Protocol-Version` response header on every JSON-RPC response.
 * - `ttlMs` / `cacheScope: "public"`, `resultType: "complete"`, `_meta.serverInfo`, `outputSchema`, `annotations`.
 * - `ping` removed in 2026-07-28 era (-32601); keeps `initialize` as dual-era fallback for 2025-* clients.
 * - All 16 tools execute real mutations/queries against Cloudflare R2, Durable Objects, and Pure-Alien WASM.
 */

import {
  evaluateEpisodeQc,
  exportEpisode,
  searchEpisodeContent,
  STUDIO_LOCALES
} from "./studio_schema.mjs";
import {
  createStudioEpisode,
  deleteStudioEpisode,
  getStudioEpisode,
  listStudioEpisodes,
  publishEpisodeRelease,
  putStudioEpisodeLww,
  selectStageOptionWithWasm
} from "./studio_store.mjs";

export const SUPPORTED_MCP_VERSIONS = Object.freeze([
  "2026-07-28",
  "2025-11-25",
  "2025-06-18",
  "2025-03-26"
]);

export const MCP_SERVER_INFO = Object.freeze({
  name: "aikit-world-si-mcp",
  title: "AIKit-WORLD SI — Pure-Alien Comic Studio MCP",
  version: "1.0.0-mcp-2026-07-28"
});

export const MCP_TOOLS = Object.freeze([
  {
    name: "studio.projects.list",
    title: "List Comic Episodes",
    description: "List all comic series and episodes persisted in Cloudflare R2 with LWW timestamps and stage status.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    outputSchema: { type: "object", properties: { episodes: { type: "array" }, count: { type: "integer" } } }
  },
  {
    name: "studio.episode.create",
    title: "Create Comic Episode",
    description: "Create a brand-new blank comic episode or clone the Cyber-Lotus Ep.01 starter template directly in R2.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    inputSchema: {
      type: "object",
      properties: {
        episodeId: { type: "string" },
        seriesSlug: { type: "string" },
        title: { type: "string" },
        genre: { type: "string" },
        locale: { type: "string", enum: STUDIO_LOCALES },
        securityTier: { type: "string", enum: ["org_private", "tee_attested", "public_spot"] },
        panelCount: { type: "integer", minimum: 1, maximum: 24 },
        template: { type: "string", enum: ["blank", "cyber-lotus"] }
      }
    },
    outputSchema: { type: "object", properties: { episode: { type: "object" } } }
  },
  {
    name: "studio.episode.get",
    title: "Get Comic Episode",
    description: "Fetch the complete structured comic episode state (bible, characters, arc, script, layout, panels, bubbles, releases, LWW clock).",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: { type: "object", required: ["episodeId"], properties: { episodeId: { type: "string" } } },
    outputSchema: { type: "object", properties: { episode: { type: "object" } } }
  },
  {
    name: "studio.episode.delete",
    title: "Delete Comic Episode",
    description: "Delete an episode from R2 storage. Requires confirm=true.",
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      required: ["episodeId", "confirm"],
      properties: { episodeId: { type: "string" }, confirm: { type: "boolean" } }
    },
    outputSchema: { type: "object", properties: { deleted: { type: "boolean" }, episodeId: { type: "string" } } }
  },
  {
    name: "studio.bible.upsert",
    title: "Upsert World & Character Bible",
    description: "Update Step-1 World setting/palette and add or update Character Bible IP entries (model-agnostic #RRGGBB anchors).",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      required: ["episodeId"],
      properties: {
        episodeId: { type: "string" },
        world: { type: "object" },
        characters: { type: "array" }
      }
    },
    outputSchema: { type: "object", properties: { episodeId: { type: "string" }, characterCount: { type: "integer" } } }
  },
  {
    name: "studio.stage.option.upsert",
    title: "Add/Update Multi-Option Branch",
    description: "Create or update a non-destructive OptionCandidate (A/B/C/...) on Step 1..7 without overwriting sibling branches.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      required: ["episodeId", "step", "optionId", "summary"],
      properties: {
        episodeId: { type: "string" },
        step: { type: "integer", minimum: 1, maximum: 7 },
        optionId: { type: "string" },
        label: { type: "string" },
        summary: { type: "string" },
        qualityBps: { type: "integer", minimum: 0, maximum: 10000 },
        autoSelect: { type: "boolean" }
      }
    },
    outputSchema: { type: "object", properties: { step: { type: "integer" }, optionCount: { type: "integer" }, selectedOptionId: { type: "string" } } }
  },
  {
    name: "studio.stage.option.select",
    title: "Switch Active Option (O(1))",
    description: "Switch selectedOptionId at Step 1..7 using Pure-Alien WASM stale bitmask propagation while preserving all sibling branches.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      required: ["episodeId", "step", "optionId"],
      properties: {
        episodeId: { type: "string" },
        step: { type: "integer", minimum: 1, maximum: 7 },
        optionId: { type: "string" }
      }
    },
    outputSchema: { type: "object", properties: { step: { type: "integer" }, selectedOptionId: { type: "string" }, impactedSteps: { type: "array" } } }
  },
  {
    name: "studio.stage.reconcile",
    title: "Reconcile Stale Downstream Stage",
    description: "Resolve an upstream_changed stage using keep_current, selective_resync, or branch_new_candidate.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      required: ["episodeId", "step", "action"],
      properties: {
        episodeId: { type: "string" },
        step: { type: "integer", minimum: 1, maximum: 7 },
        action: { type: "string", enum: ["keep_current", "selective_resync", "branch_new_candidate"] }
      }
    },
    outputSchema: { type: "object", properties: { step: { type: "integer" }, status: { type: "string" } } }
  },
  {
    name: "studio.panel.upsert",
    title: "Create/Surgically Update Panel",
    description: "Create or update one comic panel (camera, lens, description, backendSlug, or any individual layer among background/character/prop/fx without touching sibling layers).",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      required: ["episodeId", "panelIndex"],
      properties: {
        episodeId: { type: "string" },
        panelIndex: { type: "integer", minimum: 1, maximum: 24 },
        title: { type: "string" },
        camera: { type: "string" },
        lens: { type: "string" },
        description: { type: "string" },
        blocking: { type: "string" },
        backendSlug: { type: "string" },
        consistencyBps: { type: "integer", minimum: 0, maximum: 10000 },
        layers: { type: "object" }
      }
    },
    outputSchema: { type: "object", properties: { panelIndex: { type: "integer" }, panelCount: { type: "integer" } } }
  },
  {
    name: "studio.bubble.upsert",
    title: "Upsert Vector Speech Bubble",
    description: "Add or edit a vector speech bubble and SFX cue for a panel inside a parallel locale branch (vi-VN, en-US, ja-JP, ko-KR).",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      required: ["episodeId", "panelIndex", "locale", "text"],
      properties: {
        episodeId: { type: "string" },
        panelIndex: { type: "integer", minimum: 1, maximum: 24 },
        locale: { type: "string", enum: STUDIO_LOCALES },
        bubbleId: { type: "string" },
        speaker: { type: "string" },
        style: { type: "string", enum: ["ellipse", "shout", "thought", "caption", "tech"] },
        text: { type: "string" },
        sfx: { type: "string" },
        x: { type: "number" },
        y: { type: "number" },
        width: { type: "number" },
        readingOrder: { type: "integer" }
      }
    },
    outputSchema: { type: "object", properties: { panelIndex: { type: "integer" }, locale: { type: "string" }, bubbleCount: { type: "integer" } } }
  },
  {
    name: "studio.qc.evaluate",
    title: "Evaluate Continuity QC (WASM)",
    description: "Run 4-axis Continuity QC and weighted OODA bps scoring through the compiled 0-import Pure-Alien WASM kernel.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: { type: "object", required: ["episodeId"], properties: { episodeId: { type: "string" } } },
    outputSchema: { type: "object", properties: { weightedOodaBps: { type: "integer" }, eligibleToPublish: { type: "boolean" }, issues: { type: "array" } } }
  },
  {
    name: "studio.episode.export",
    title: "Export Episode Bundle",
    description: "Render an episode directly into webtoon_html, print_html, layered_svg_json, comicinfo_xml, otio_9x16, or markdown_script.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      required: ["episodeId", "format"],
      properties: {
        episodeId: { type: "string" },
        format: { type: "string", enum: ["webtoon_html", "print_html", "layered_svg_json", "comicinfo_xml", "otio_9x16", "markdown_script"] },
        locale: { type: "string", enum: STUDIO_LOCALES }
      }
    },
    outputSchema: { type: "object", properties: { filename: { type: "string" }, contentType: { type: "string" }, body: { type: "string" } } }
  },
  {
    name: "studio.episode.publish",
    title: "Publish Verified Release",
    description: "Publish an episode release snapshot to Cloudflare R2 behind L0 Owner approval and L4 OODA >= 8400 bps WASM gates.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      required: ["episodeId"],
      properties: {
        episodeId: { type: "string" },
        ownerApproved: { type: "boolean" },
        note: { type: "string" }
      }
    },
    outputSchema: { type: "object", properties: { published: { type: "boolean" }, release: { type: "object" }, qc: { type: "object" } } }
  },
  {
    name: "comic.search",
    title: "Search Studio Content",
    description: "Search characters, panel descriptions, speech bubbles, and SFX across one episode or all studio episodes.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      required: ["query"],
      properties: { query: { type: "string" }, episodeId: { type: "string" } }
    },
    outputSchema: { type: "object", properties: { hits: { type: "array" }, count: { type: "integer" } } }
  },
  {
    name: "aliendb.r2.snapshot",
    title: "Verify AlienDB ADBW on R2",
    description: "Cold-replay verify AlienDB ADBW v3 binary checkpoints and Castagnoli CRC32C checksums stored on Cloudflare R2.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      properties: { series: { type: "string" }, episode: { type: "string" } }
    },
    outputSchema: { type: "object", properties: { valid: { type: "boolean" }, recovered_rows_gen2_checkpoint: { type: "integer" } } }
  },
  {
    name: "aliendb.lww.sync",
    title: "3-Tier LWW Sync (RAM + Local + R2)",
    description: "Run deterministic 60-bit HLC Last-Write-Wins convergence across In-Memory, LocalStorage, and Server R2 via Pure-Alien WASM.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      properties: {
        seriesSlug: { type: "string" },
        episodeId: { type: "string" },
        nowMs: { type: "integer" },
        inMemory: { type: "object" },
        localStorage: { type: "object" }
      }
    },
    outputSchema: { type: "object", properties: { action: { type: "string" }, outcome: { type: "object" } } }
  }
]);

export const MCP_RESOURCES = Object.freeze([
  { uri: "comic://projects", name: "Studio Episode Catalog", mimeType: "application/json", description: "All series and episodes persisted on R2" },
  { uri: "comic://episodes/cyber-lotus-ep01", name: "Starter Episode (Cyber-Lotus Ep.01)", mimeType: "application/json", description: "Complete 6-panel 4-locale starter episode" },
  { uri: "aliendb://cyber-lotus/ep01/manifest", name: "AlienDB-on-R2 Manifest", mimeType: "application/json", description: "ADBW v3 binary checkpoint and WAL manifest on R2" }
]);

export const MCP_PROMPTS = Object.freeze([
  {
    name: "create-comic-episode",
    description: "Guided prompt instructing an agent to create a complete 7-step comic episode via MCP tools.",
    arguments: [
      { name: "title", description: "Episode title", required: true },
      { name: "genre", description: "Genre or visual style", required: false },
      { name: "locale", description: "Primary locale (vi-VN, en-US, ja-JP, ko-KR)", required: false }
    ]
  },
  {
    name: "translate-episode-locales",
    description: "Translate all panel speech bubbles of an episode into target locales without touching artwork layers.",
    arguments: [
      { name: "episodeId", description: "Target episode ID", required: true },
      { name: "targetLocale", description: "en-US, ja-JP, ko-KR, or vi-VN", required: true }
    ]
  },
  {
    name: "audit-continuity-qc",
    description: "Run 4-axis Continuity QC via Pure-Alien WASM and propose targeted fixes before publishing.",
    arguments: [{ name: "episodeId", description: "Target episode ID", required: true }]
  }
]);

export function buildServerCard(origin = "") {
  const base = origin ? origin.replace(/\/+$/, "") : "";
  return {
    name: MCP_SERVER_INFO.name,
    title: MCP_SERVER_INFO.title,
    version: MCP_SERVER_INFO.version,
    endpoint: base ? `${base}/mcp/v2` : "/mcp/v2",
    transport: "streamable-http",
    stateless: true,
    sessionManagement: "none",
    supportedVersions: SUPPORTED_MCP_VERSIONS,
    capabilities: {
      tools: { listChanged: false },
      resources: { listChanged: false, subscribe: false },
      prompts: { listChanged: false }
    },
    discovery: {
      method: "server/discover",
      cacheScope: "public",
      ttlMs: 60000
    },
    toolCount: MCP_TOOLS.length,
    storageEngine: "AlienDB ADBW v3 + R2 LWW (In-Memory, LocalStorage, Server R2)"
  };
}

function negotiateVersion(request, body) {
  const headerVer = request.headers.get("MCP-Protocol-Version") || "";
  const metaVer = body?.params?._meta?.["io.modelcontextprotocol/protocolVersion"] || "";
  const paramVer = body?.method === "initialize" ? body?.params?.protocolVersion || "" : "";
  const declared = metaVer || paramVer || headerVer || "2026-07-28";
  if (!SUPPORTED_MCP_VERSIONS.includes(declared)) {
    return { ok: false, declared };
  }
  return { ok: true, version: declared };
}

async function executeStudioTool(name, args, { env, wasmExports, syncLwwFn, verifyR2Fn }) {
  const r2 = env.ALIENDB_R2;
  switch (name) {
    case "studio.projects.list": {
      const episodes = await listStudioEpisodes(r2);
      return { episodes, count: episodes.length };
    }
    case "studio.episode.create": {
      const episode = await createStudioEpisode(r2, args);
      return { episode };
    }
    case "studio.episode.get": {
      const episode = await getStudioEpisode(r2, args.episodeId);
      if (!episode) throw new Error(`Episode not found: ${args.episodeId}`);
      return { episode };
    }
    case "studio.episode.delete": {
      if (args.confirm !== true) throw new Error("Refusing destructive delete without confirm: true");
      return deleteStudioEpisode(r2, args.episodeId);
    }
    case "studio.bible.upsert": {
      const ep = await getStudioEpisode(r2, args.episodeId);
      if (!ep) throw new Error(`Episode not found: ${args.episodeId}`);
      if (args.world && typeof args.world === "object") {
        ep.world = { ...ep.world, ...args.world };
      }
      if (Array.isArray(args.characters)) {
        ep.characters = args.characters;
      }
      const saved = await putStudioEpisodeLww(r2, ep, { writerTier: 3, force: true });
      return { episodeId: saved.episode.episodeId, characterCount: saved.episode.characters.length, lww: saved.episode.lww };
    }
    case "studio.stage.option.upsert": {
      const ep = await getStudioEpisode(r2, args.episodeId);
      if (!ep) throw new Error(`Episode not found: ${args.episodeId}`);
      const stNode = ep.stages.find((s) => s.step === Number(args.step));
      if (!stNode) throw new Error(`Stage ${args.step} not found`);
      const entry = {
        optionId: String(args.optionId),
        label: String(args.label || args.optionId),
        summary: String(args.summary),
        qualityBps: Math.max(0, Math.min(10000, Number(args.qualityBps ?? 9200))),
        createdBy: "mcp-agent",
        createdAt: new Date().toISOString()
      };
      const existingIdx = stNode.options.findIndex((o) => o.optionId === entry.optionId);
      if (existingIdx >= 0) stNode.options[existingIdx] = entry;
      else stNode.options.push(entry);
      if (args.autoSelect) stNode.selectedOptionId = entry.optionId;
      stNode.status = "ready";
      const saved = await putStudioEpisodeLww(r2, ep, { writerTier: 3, force: true });
      return { step: stNode.step, optionCount: stNode.options.length, selectedOptionId: stNode.selectedOptionId, lww: saved.episode.lww };
    }
    case "studio.stage.option.select": {
      const res = await selectStageOptionWithWasm(r2, wasmExports, args.episodeId, args.step, args.optionId);
      if (!res.found) throw new Error(`Episode not found: ${args.episodeId}`);
      return {
        step: Number(args.step),
        selectedOptionId: args.optionId,
        impactedSteps: res.impactedSteps,
        lww: res.episode.lww
      };
    }
    case "studio.stage.reconcile": {
      const ep = await getStudioEpisode(r2, args.episodeId);
      if (!ep) throw new Error(`Episode not found: ${args.episodeId}`);
      const stNode = ep.stages.find((s) => s.step === Number(args.step));
      if (!stNode) throw new Error(`Stage ${args.step} not found`);
      stNode.status = args.action === "keep_current" ? "ready" : "queued";
      if (args.action === "keep_current") stNode.upstreamSnapshot = "";
      const saved = await putStudioEpisodeLww(r2, ep, { writerTier: 3, force: true });
      return { step: stNode.step, status: stNode.status, lww: saved.episode.lww };
    }
    case "studio.panel.upsert": {
      const ep = await getStudioEpisode(r2, args.episodeId);
      if (!ep) throw new Error(`Episode not found: ${args.episodeId}`);
      const pIdx = Math.trunc(Number(args.panelIndex));
      let panel = ep.panels.find((p) => p.panelIndex === pIdx);
      if (!panel) {
        panel = {
          panelIndex: pIdx,
          title: args.title || `Panel ${pIdx}`,
          camera: args.camera || "medium-shot",
          lens: args.lens || "35mm",
          description: args.description || "",
          blocking: args.blocking || "",
          innerMonologue: "",
          backendSlug: args.backendSlug || "svg-vector-native",
          consistencyBps: Number(args.consistencyBps ?? 9200),
          layers: {
            background: { visible: true, kind: "svg", content: "", assetUrl: "", skyColor: "#0c1921", groundColor: "#12242e" },
            character: { visible: true, kind: "svg", content: "", assetUrl: "", characterId: ep.characters?.[0]?.characterId || "", pose: "standing" },
            prop: { visible: true, kind: "svg", content: "", assetUrl: "", propType: "console" },
            fx: { visible: true, kind: "svg", content: "", assetUrl: "", fxType: "rain" }
          },
          bubbles: Object.fromEntries(STUDIO_LOCALES.map((l) => [l, []]))
        };
        ep.panels.push(panel);
        ep.panels.sort((a, b) => a.panelIndex - b.panelIndex);
      } else {
        for (const k of ["title", "camera", "lens", "description", "blocking", "backendSlug", "consistencyBps"]) {
          if (args[k] !== undefined) panel[k] = args[k];
        }
        if (args.layers && typeof args.layers === "object") {
          for (const lk of ["background", "character", "prop", "fx"]) {
            if (args.layers[lk] && typeof args.layers[lk] === "object") {
              panel.layers[lk] = { ...panel.layers[lk], ...args.layers[lk] };
            }
          }
        }
      }
      const saved = await putStudioEpisodeLww(r2, ep, { writerTier: 3, force: true });
      return { panelIndex: pIdx, panelCount: saved.episode.panels.length, lww: saved.episode.lww };
    }
    case "studio.bubble.upsert": {
      const ep = await getStudioEpisode(r2, args.episodeId);
      if (!ep) throw new Error(`Episode not found: ${args.episodeId}`);
      const pIdx = Math.trunc(Number(args.panelIndex));
      const panel = ep.panels.find((p) => p.panelIndex === pIdx);
      if (!panel) throw new Error(`Panel ${pIdx} not found`);
      const loc = STUDIO_LOCALES.includes(args.locale) ? args.locale : ep.defaultLocale;
      panel.bubbles = panel.bubbles || {};
      panel.bubbles[loc] = Array.isArray(panel.bubbles[loc]) ? panel.bubbles[loc] : [];
      const bId = args.bubbleId || `p${pIdx}-b${panel.bubbles[loc].length + 1}-${loc}`;
      const bubble = {
        bubbleId: bId,
        speaker: String(args.speaker || "CHAR"),
        style: String(args.style || "ellipse"),
        text: String(args.text),
        sfx: String(args.sfx || ""),
        x: Number(args.x ?? 14),
        y: Number(args.y ?? 12),
        width: Number(args.width ?? 264),
        readingOrder: Number(args.readingOrder ?? panel.bubbles[loc].length + 1)
      };
      const idx = panel.bubbles[loc].findIndex((b) => b.bubbleId === bId);
      if (idx >= 0) panel.bubbles[loc][idx] = bubble;
      else panel.bubbles[loc].push(bubble);
      const saved = await putStudioEpisodeLww(r2, ep, { writerTier: 3, force: true });
      return { panelIndex: pIdx, locale: loc, bubbleCount: panel.bubbles[loc].length, lww: saved.episode.lww };
    }
    case "studio.qc.evaluate": {
      const ep = await getStudioEpisode(r2, args.episodeId);
      if (!ep) throw new Error(`Episode not found: ${args.episodeId}`);
      return evaluateEpisodeQc(ep, wasmExports);
    }
    case "studio.episode.export": {
      const ep = await getStudioEpisode(r2, args.episodeId);
      if (!ep) throw new Error(`Episode not found: ${args.episodeId}`);
      return exportEpisode(ep, args.format, args.locale);
    }
    case "studio.episode.publish": {
      const res = await publishEpisodeRelease(r2, wasmExports, args.episodeId, {
        ownerApproved: args.ownerApproved,
        note: args.note || ""
      });
      if (!res.found) throw new Error(`Episode not found: ${args.episodeId}`);
      return { published: res.published, release: res.release || null, qc: res.qc };
    }
    case "comic.search": {
      const hits = [];
      if (args.episodeId) {
        const ep = await getStudioEpisode(r2, args.episodeId);
        if (!ep) throw new Error(`Episode not found: ${args.episodeId}`);
        hits.push(...searchEpisodeContent(ep, args.query));
      } else {
        const list = await listStudioEpisodes(r2);
        for (const summary of list) {
          const ep = await getStudioEpisode(r2, summary.episodeId);
          if (ep) hits.push(...searchEpisodeContent(ep, args.query));
        }
      }
      return { hits, count: hits.length };
    }
    case "aliendb.r2.snapshot": {
      return verifyR2Fn(args.series || "cyber-lotus", args.episode || "ep01");
    }
    case "aliendb.lww.sync": {
      return syncLwwFn(args);
    }
    default:
      throw Object.assign(new Error(`Unknown MCP tool: ${name}`), { code: -32601 });
  }
}

async function handleSingleRpc(request, body, deps) {
  const id = body?.id ?? null;
  const method = body?.method;
  const neg = negotiateVersion(request, body);
  if (!neg.ok) {
    return {
      version: "2026-07-28",
      payload: {
        jsonrpc: "2.0",
        id,
        error: {
          code: -32022,
          message: `UnsupportedProtocolVersionError: ${neg.declared}`,
          data: { supportedVersions: SUPPORTED_MCP_VERSIONS }
        }
      }
    };
  }

  const version = neg.version;
  // Modern 2026-07-28 era removes stateful `ping`
  if (method === "ping" && version === "2026-07-28") {
    return {
      version,
      payload: {
        jsonrpc: "2.0",
        id,
        error: {
          code: -32601,
          message: "Method 'ping' was removed in stateless MCP 2026-07-28; use 'server/discover'."
        }
      }
    };
  }

  if (method === "server/discover") {
    return {
      version,
      payload: {
        jsonrpc: "2.0",
        id,
        result: {
          resultType: "complete",
          cacheScope: "public",
          ttlMs: 60000,
          protocolVersion: version,
          _meta: { serverInfo: MCP_SERVER_INFO },
          capabilities: {
            tools: { listChanged: false },
            resources: { listChanged: false, subscribe: false },
            prompts: { listChanged: false }
          },
          tools: MCP_TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description, annotations: t.annotations })),
          resources: MCP_RESOURCES,
          prompts: MCP_PROMPTS
        }
      }
    };
  }

  // Backward-compatible 2025-era initialize fallback
  if (method === "initialize") {
    return {
      version,
      payload: {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: version,
          serverInfo: MCP_SERVER_INFO,
          capabilities: { tools: {}, resources: {}, prompts: {} }
        }
      }
    };
  }

  if (method === "notifications/initialized") {
    return { version, payload: null };
  }

  if (method === "tools/list") {
    return {
      version,
      payload: {
        jsonrpc: "2.0",
        id,
        result: {
          resultType: "complete",
          cacheScope: "public",
          ttlMs: 60000,
          _meta: { serverInfo: MCP_SERVER_INFO },
          tools: MCP_TOOLS
        }
      }
    };
  }

  if (method === "tools/call") {
    const toolName = body?.params?.name;
    const args = body?.params?.arguments || {};
    try {
      const out = await executeStudioTool(toolName, args, deps);
      return {
        version,
        payload: {
          jsonrpc: "2.0",
          id,
          result: {
            resultType: "complete",
            _meta: { serverInfo: MCP_SERVER_INFO },
            isError: false,
            structuredContent: out,
            content: [{ type: "text", text: JSON.stringify(out, null, 2) }]
          }
        }
      };
    } catch (err) {
      return {
        version,
        payload: {
          jsonrpc: "2.0",
          id,
          result: {
            resultType: "complete",
            _meta: { serverInfo: MCP_SERVER_INFO },
            isError: true,
            content: [{ type: "text", text: String(err?.message || err) }]
          }
        }
      };
    }
  }

  if (method === "resources/list") {
    return {
      version,
      payload: {
        jsonrpc: "2.0",
        id,
        result: {
          resultType: "complete",
          cacheScope: "public",
          ttlMs: 30000,
          _meta: { serverInfo: MCP_SERVER_INFO },
          resources: MCP_RESOURCES
        }
      }
    };
  }

  if (method === "resources/read") {
    const uri = String(body?.params?.uri || "");
    if (uri === "comic://projects") {
      const eps = await listStudioEpisodes(deps.env.ALIENDB_R2);
      return {
        version,
        payload: { jsonrpc: "2.0", id, result: { contents: [{ uri, mimeType: "application/json", text: JSON.stringify({ episodes: eps }, null, 2) }] } }
      };
    }
    const epMatch = uri.match(/^comic:\/\/episodes\/([^/]+)$/);
    if (epMatch) {
      const ep = await getStudioEpisode(deps.env.ALIENDB_R2, epMatch[1]);
      if (!ep) {
        return { version, payload: { jsonrpc: "2.0", id, error: { code: -32002, message: `Resource not found: ${uri}` } } };
      }
      return {
        version,
        payload: { jsonrpc: "2.0", id, result: { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(ep, null, 2) }] } }
      };
    }
    if (uri === "aliendb://cyber-lotus/ep01/manifest") {
      const snap = await deps.verifyR2Fn("cyber-lotus", "ep01");
      return {
        version,
        payload: { jsonrpc: "2.0", id, result: { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(snap, null, 2) }] } }
      };
    }
    return { version, payload: { jsonrpc: "2.0", id, error: { code: -32002, message: `Unknown resource URI: ${uri}` } } };
  }

  if (method === "prompts/list") {
    return {
      version,
      payload: { jsonrpc: "2.0", id, result: { resultType: "complete", cacheScope: "public", ttlMs: 60000, prompts: MCP_PROMPTS } }
    };
  }

  if (method === "prompts/get") {
    const pName = body?.params?.name;
    const pArgs = body?.params?.arguments || {};
    const prompt = MCP_PROMPTS.find((p) => p.name === pName);
    if (!prompt) {
      return { version, payload: { jsonrpc: "2.0", id, error: { code: -32602, message: `Unknown prompt: ${pName}` } } };
    }
    return {
      version,
      payload: {
        jsonrpc: "2.0",
        id,
        result: {
          description: prompt.description,
          messages: [
            {
              role: "user",
              content: {
                type: "text",
                text: `Execute MCP workflow '${pName}' with args ${JSON.stringify(pArgs)} using tools: ${MCP_TOOLS.map((t) => t.name).join(", ")}.`
              }
            }
          ]
        }
      }
    };
  }

  return {
    version,
    payload: { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } }
  };
}

export async function handleMcpRequest(request, deps, { corsHeaders, traceId }) {
  const rawBody = await request.json();
  if (Array.isArray(rawBody)) {
    if (rawBody.length === 0 || rawBody.length > 20) {
      return new Response(
        JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Batch must contain 1..20 requests" } }),
        { status: 400, headers: { "content-type": "application/json", "MCP-Protocol-Version": "2026-07-28", ...corsHeaders } }
      );
    }
    const results = [];
    let version = "2026-07-28";
    for (const item of rawBody) {
      const r = await handleSingleRpc(request, item, deps);
      version = r.version;
      if (r.payload !== null) results.push(r.payload);
    }
    return new Response(JSON.stringify(results), {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "MCP-Protocol-Version": version,
        "x-trace-id": traceId,
        ...corsHeaders
      }
    });
  }

  const single = await handleSingleRpc(request, rawBody, deps);
  if (single.payload === null) {
    return new Response(null, { status: 202, headers: { "MCP-Protocol-Version": single.version, "x-trace-id": traceId, ...corsHeaders } });
  }
  return new Response(JSON.stringify(single.payload, null, 2), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "MCP-Protocol-Version": single.version,
      "x-trace-id": traceId,
      ...corsHeaders
    }
  });
}
