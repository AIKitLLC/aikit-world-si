/**
 * Latest Stateless Dual-Era MCP 2026-07-28 Server for AIKit-WORLD SI Comic Studio.
 * - `2026-07-28` first in supportedVersions; zero Mcp-Session-Id state (`stateless: true`).
 * - Per-request `_meta` negotiation, `-32022` on unknown versions, `ping` removed in 2026-07-28 (-32601).
 * - Rich `instructions` in `initialize` & `server/discover`, dynamic R2 resources + guides,
 *   parameter-substituted prompts, compact JSON wire payloads, strict size/JSON/batch hardening.
 */

import { MCP_TOOLS } from "./studio_mcp_schemas.mjs";
import {
  DISCOVER_RECOMMENDED_SEQUENCE,
  DISCOVER_WORKFLOW_STEPS,
  MCP_PROMPTS,
  MCP_SERVER_INSTRUCTIONS,
  MCP_STATIC_RESOURCES,
  readGuideResource,
  renderPrompt
} from "./studio_mcp_prompts.mjs";
import { assertSafeId, MAX_JSON_BODY_BYTES, projectFields, redactSecrets, safeJsonParse } from "./studio_validators.mjs";

export { MCP_PROMPTS, MCP_TOOLS };

const lazyMod = (loader) => {
  let pending = null;
  return () => {
    if (!pending) pending = loader().catch((err) => { pending = null; throw err; });
    return pending;
  };
};
const loadStudioStore = lazyMod(() => import("./studio_store.mjs"));
const loadMcpTools = lazyMod(() => import("./studio_mcp_tools.mjs"));
const TD_UTF8 = new TextDecoder("utf-8", { fatal: false });

let _toolsListResultJson = null;
let _promptsListResultJson = null;
const _discoverResultJsonByVer = new Map();

function getToolsListResultJson() {
  if (_toolsListResultJson === null) {
    _toolsListResultJson = JSON.stringify({
      resultType: "complete",
      cacheScope: "public",
      ttlMs: 60000,
      _meta: { serverInfo: MCP_SERVER_INFO },
      tools: MCP_TOOLS
    });
  }
  return _toolsListResultJson;
}

function getPromptsListResultJson() {
  if (_promptsListResultJson === null) {
    _promptsListResultJson = JSON.stringify({
      resultType: "complete",
      cacheScope: "public",
      ttlMs: 60000,
      prompts: MCP_PROMPTS
    });
  }
  return _promptsListResultJson;
}

let _discoverToolsSummary = null;
function getDiscoverResultJson(version) {
  let cached = _discoverResultJsonByVer.get(version);
  if (cached === undefined) {
    if (!_discoverToolsSummary) {
      _discoverToolsSummary = MCP_TOOLS.map((t) => ({
        name: t.name, title: t.title, description: t.description, annotations: t.annotations
      }));
    }
    cached = JSON.stringify({
      resultType: "complete",
      cacheScope: "public",
      ttlMs: 60000,
      protocolVersion: version,
      instructions: MCP_SERVER_INSTRUCTIONS,
      workflowSteps: DISCOVER_WORKFLOW_STEPS,
      recommendedSequence: DISCOVER_RECOMMENDED_SEQUENCE,
      _meta: { serverInfo: MCP_SERVER_INFO },
      capabilities: {
        tools: { listChanged: false },
        resources: { listChanged: false, subscribe: false },
        prompts: { listChanged: false }
      },
      tools: _discoverToolsSummary,
      resources: MCP_STATIC_RESOURCES,
      prompts: MCP_PROMPTS
    });
    _discoverResultJsonByVer.set(version, cached);
  }
  return cached;
}

export const SUPPORTED_MCP_VERSIONS = Object.freeze([
  "2026-07-28",
  "2025-11-25",
  "2025-06-18",
  "2025-03-26"
]);

export const MCP_SERVER_INFO = Object.freeze({
  name: "aikit-world-si-mcp",
  title: "AIKit-WORLD SI — Pure-Alien Comic Studio MCP",
  version: "1.1.0-mcp-2026-07-28"
});

export function buildServerCard(origin = "") {
  const base = origin ? origin.replace(/\/+$/, "") : "";
  return {
    name: MCP_SERVER_INFO.name,
    title: MCP_SERVER_INFO.title,
    version: MCP_SERVER_INFO.version,
    instructions: MCP_SERVER_INSTRUCTIONS,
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
    discovery: { method: "server/discover", cacheScope: "public", ttlMs: 60000 },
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

async function listDynamicResources(r2Bucket) {
  const dynamic = [];
  try {
    const { listStudioEpisodes } = await loadStudioStore();
    const eps = await listStudioEpisodes(r2Bucket, { seedIfEmpty: true });
    for (const ep of eps) {
      dynamic.push({
        uri: `comic://episodes/${ep.episodeId}`,
        name: `${ep.title} (${ep.episodeId})`,
        mimeType: "application/json",
        description: `${ep.panelCount} panels, ${ep.characterCount} chars, status=${ep.status}, locale=${ep.defaultLocale}`
      });
    }
  } catch {
    // Serve static resources even if R2 listing is unavailable
  }
  return [...MCP_STATIC_RESOURCES, ...dynamic];
}

function jsonRpcHeaders(version, traceId, corsHeaders) {
  return {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "MCP-Protocol-Version": version,
    "x-trace-id": traceId,
    ...corsHeaders
  };
}

async function handleSingleRpc(request, body, deps) {
  if (!body || typeof body !== "object" || Array.isArray(body) || body.jsonrpc !== "2.0" || typeof body.method !== "string" || !body.method) {
    return {
      version: "2026-07-28",
      payload: { jsonrpc: "2.0", id: body?.id ?? null, error: { code: -32600, message: "Invalid Request: expected JSON-RPC 2.0 object with method" } }
    };
  }
  const id = body.id ?? null;
  const method = body.method;
  const neg = negotiateVersion(request, body);
  if (!neg.ok) {
    return {
      version: "2026-07-28",
      payload: {
        jsonrpc: "2.0",
        id,
        error: { code: -32022, message: `UnsupportedProtocolVersionError: ${neg.declared}`, data: { supportedVersions: SUPPORTED_MCP_VERSIONS } }
      }
    };
  }
  const version = neg.version;

  if (method === "ping" && version === "2026-07-28") {
    return {
      version,
      payload: { jsonrpc: "2.0", id, error: { code: -32601, message: "Method 'ping' was removed in stateless MCP 2026-07-28; use 'server/discover'." } }
    };
  }

  if (method === "server/discover") {
    return {
      version,
      rawJson: `{"jsonrpc":"2.0","id":${JSON.stringify(id)},"result":${getDiscoverResultJson(version)}}`
    };
  }

  if (method === "initialize") {
    return {
      version,
      payload: {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: version,
          serverInfo: MCP_SERVER_INFO,
          instructions: MCP_SERVER_INSTRUCTIONS,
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
      rawJson: `{"jsonrpc":"2.0","id":${JSON.stringify(id)},"result":${getToolsListResultJson()}}`
    };
  }

  if (method === "tools/call") {
    const toolName = body?.params?.name;
    const args = body?.params?.arguments || {};
    const compact = body?.params?.compact === true || body?.params?._meta?.compact === true;
    const rawFields = body?.params?.fields ?? body?.params?._meta?.fields;
    try {
      const { executeStudioTool } = await loadMcpTools();
      const rawOut = await executeStudioTool(toolName, args, { ...deps, _sanitized: true });
      const redacted = redactSecrets(rawOut);
      const out = rawFields !== undefined ? projectFields(redacted, rawFields) : redacted;
      const contentText = compact
        ? `ok: ${toolName}${Array.isArray(rawFields) ? ` (${rawFields.join(",")})` : ""}`
        : JSON.stringify(out);
      return {
        version,
        payload: {
          jsonrpc: "2.0",
          id,
          result: {
            resultType: "complete",
            _meta: { serverInfo: MCP_SERVER_INFO, ...(compact ? { compact: true } : {}) },
            isError: false,
            structuredContent: out,
            content: [{ type: "text", text: contentText }]
          }
        }
      };
    } catch (err) {
      const rawMsg = err instanceof TypeError || err instanceof ReferenceError
        ? "Tool execution failed due to invalid input shape. Check tools/list inputSchema for required fields and types."
        : String(err?.message || err);
      const hint = /not found|missing|invalid|unknown|refusing|requires/i.test(rawMsg)
        ? ""
        : " Inspect tools/list or call server/discover for valid parameters and workflow steps.";
      return {
        version,
        payload: {
          jsonrpc: "2.0",
          id,
          result: {
            resultType: "complete",
            _meta: { serverInfo: MCP_SERVER_INFO },
            isError: true,
            content: [{ type: "text", text: `${rawMsg}${hint}` }]
          }
        }
      };
    }
  }

  if (method === "resources/list") {
    const resources = await listDynamicResources(deps.env.ALIENDB_R2);
    return {
      version,
      payload: {
        jsonrpc: "2.0",
        id,
        result: { resultType: "complete", cacheScope: "public", ttlMs: 30000, _meta: { serverInfo: MCP_SERVER_INFO }, resources }
      }
    };
  }

  if (method === "resources/read") {
    const uri = String(body?.params?.uri || "");
    const guide = readGuideResource(uri);
    if (guide) {
      return { version, payload: { jsonrpc: "2.0", id, result: { contents: [guide] } } };
    }
    if (uri === "comic://projects") {
      const { listStudioEpisodes } = await loadStudioStore();
      const eps = await listStudioEpisodes(deps.env.ALIENDB_R2);
      return {
        version,
        payload: { jsonrpc: "2.0", id, result: { contents: [{ uri, mimeType: "application/json", text: JSON.stringify({ episodes: eps }) }] } }
      };
    }
    const epMatch = uri.match(/^comic:\/\/episodes\/([^/]+)$/);
    if (epMatch) {
      let cleanId;
      try {
        cleanId = assertSafeId(epMatch[1], "episodeId");
      } catch (err) {
        return { version, payload: { jsonrpc: "2.0", id, error: { code: -32602, message: String(err?.message || err) } } };
      }
      const { getStudioEpisode } = await loadStudioStore();
      const ep = await getStudioEpisode(deps.env.ALIENDB_R2, cleanId);
      if (!ep) {
        return { version, payload: { jsonrpc: "2.0", id, error: { code: -32002, message: `Resource not found: ${uri}` } } };
      }
      return {
        version,
        payload: { jsonrpc: "2.0", id, result: { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(ep) }] } }
      };
    }
    if (uri === "aliendb://cyber-lotus/ep01/manifest") {
      const snap = await deps.verifyR2Fn("cyber-lotus", "ep01");
      return {
        version,
        payload: { jsonrpc: "2.0", id, result: { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(snap) }] } }
      };
    }
    return { version, payload: { jsonrpc: "2.0", id, error: { code: -32002, message: `Unknown resource URI: ${uri}` } } };
  }

  if (method === "prompts/list") {
    return {
      version,
      rawJson: `{"jsonrpc":"2.0","id":${JSON.stringify(id)},"result":${getPromptsListResultJson()}}`
    };
  }

  if (method === "prompts/get") {
    const pName = body?.params?.name;
    const pArgs = body?.params?.arguments || {};
    const prompt = MCP_PROMPTS.find((p) => p.name === pName);
    const rendered = prompt ? renderPrompt(pName, pArgs) : null;
    if (!prompt || !rendered) {
      return { version, payload: { jsonrpc: "2.0", id, error: { code: -32602, message: `Unknown prompt: ${pName}` } } };
    }
    return {
      version,
      payload: {
        jsonrpc: "2.0",
        id,
        result: {
          description: prompt.description,
          messages: [{ role: "user", content: { type: "text", text: rendered } }]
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
  let rawBody;
  try {
    const lenHdr = Number(request.headers.get("content-length") || 0);
    if (Number.isFinite(lenHdr) && lenHdr > MAX_JSON_BODY_BYTES) {
      return new Response(
        JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Payload exceeds 5 MiB limit" } }),
        { status: 413, headers: jsonRpcHeaders("2026-07-28", traceId, corsHeaders) }
      );
    }
    let text;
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
          if (total > MAX_JSON_BODY_BYTES) {
            await reader.cancel().catch(() => {});
            return new Response(
              JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Payload exceeds 5 MiB limit" } }),
              { status: 413, headers: jsonRpcHeaders("2026-07-28", traceId, corsHeaders) }
            );
          }
          chunks.push(part);
        }
      } catch (readErr) {
        await reader.cancel().catch(() => {});
        throw readErr;
      }
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const part of chunks) { merged.set(part, offset); offset += part.byteLength; }
      text = TD_UTF8.decode(merged);
    } else {
      text = await request.text();
    }
    rawBody = safeJsonParse(text, MAX_JSON_BODY_BYTES);
  } catch (err) {
    const status = Number(err?.status) || 400;
    return new Response(
      JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: String(err?.message || "Invalid JSON") } }),
      { status, headers: jsonRpcHeaders("2026-07-28", traceId, corsHeaders) }
    );
  }

  if (Array.isArray(rawBody)) {
    if (rawBody.length === 0 || rawBody.length > 20) {
      return new Response(
        JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Batch must contain 1..20 requests" } }),
        { status: 400, headers: jsonRpcHeaders("2026-07-28", traceId, corsHeaders) }
      );
    }
    const parts = [];
    let version = "2026-07-28";
    for (const item of rawBody) {
      const r = await handleSingleRpc(request, item, deps);
      version = r.version;
      if (r.rawJson !== undefined) parts.push(r.rawJson);
      else if (r.payload !== null) parts.push(JSON.stringify(r.payload));
    }
    return new Response(`[${parts.join(",")}]`, { status: 200, headers: jsonRpcHeaders(version, traceId, corsHeaders) });
  }

  const single = await handleSingleRpc(request, rawBody, deps);
  if (single.rawJson !== undefined) {
    return new Response(single.rawJson, { status: 200, headers: jsonRpcHeaders(single.version, traceId, corsHeaders) });
  }
  if (single.payload === null) {
    return new Response(null, { status: 202, headers: { "MCP-Protocol-Version": single.version, "x-trace-id": traceId, ...corsHeaders } });
  }
  return new Response(JSON.stringify(single.payload), { status: 200, headers: jsonRpcHeaders(single.version, traceId, corsHeaders) });
}
