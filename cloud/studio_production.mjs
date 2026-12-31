/**
 * Worker side of the production workspace: the shared service in site/studio_core over R2 and the episode store.
 */
import { createStudioService } from "../site/studio_core/service.mjs";
import { MANUSCRIPT_LIMITS } from "../site/studio_core/manuscript.mjs";
import { getStudioEpisode, listStudioEpisodes, putStudioEpisodeLww } from "./studio_store.mjs";
import { httpError, sanitizeObject } from "./studio_validators.mjs";

const conflict = () => httpError("This was changed elsewhere. Reload and try again.", 409);

async function writeOnce(write) {
  // R2 returns null on a failed precondition; some stand-ins throw instead.
  let res = null;
  try { res = await write(); } catch (err) { if (!/precondition/i.test(String(err?.message))) throw err; }
  if (!res) throw conflict();
}

function r2Docs(bucket) {
  return {
    async get(key) {
      const item = await bucket.get(key);
      return item ? { value: JSON.parse(await item.text()), etag: item.etag } : null;
    },
    put: (key, value, etag) => writeOnce(() => bucket.put(key, JSON.stringify(value), {
      httpMetadata: { contentType: "application/json; charset=utf-8" },
      onlyIf: etag ? { etagMatches: etag } : { etagDoesNotMatch: "*" }
    })),
    async getBytes(key) {
      const item = await bucket.get(key);
      return item ? new Uint8Array(await item.arrayBuffer()) : null;
    },
    putBytes: (key, bytes) => bucket.put(key, bytes, { httpMetadata: { contentType: "text/plain; charset=utf-8" } }),
    async list(prefix) {
      if (typeof bucket.list !== "function") return [];
      const keys = [];
      for (let cursor; ;) {
        const page = await bucket.list({ prefix, cursor });
        keys.push(...page.objects.map((o) => o.key));
        if (!page.truncated) return keys;
        cursor = page.cursor;
      }
    }
  };
}

function r2Episodes(bucket) {
  const write = async (episode) => {
    const saved = await putStudioEpisodeLww(bucket, episode, { writerTier: 3 });
    if (saved.action === "server_r2_kept_newer") throw conflict();
    return saved.episode;
  };
  return {
    async list(seriesSlug) {
      const rows = (await listStudioEpisodes(bucket, { seedIfEmpty: false })).filter((e) => e.seriesSlug === seriesSlug);
      return (await Promise.all(rows.map((e) => getStudioEpisode(bucket, e.episodeId)))).filter(Boolean);
    },
    get: (id) => getStudioEpisode(bucket, id),
    put: write,
    create: write
  };
}

export async function handleProductionRoute(request, url, env, { readBytesBounded, readJsonBounded, loadWasm }) {
  const importing = request.method === "POST" && /^\/v1\/studio\/manuscripts\/?$/.test(url.pathname);
  const hasBody = request.method === "POST" || request.method === "PUT";
  const service = createStudioService({ docs: r2Docs(env.ALIENDB_R2), episodes: r2Episodes(env.ALIENDB_R2), wasm: loadWasm });
  return service({
    method: request.method === "HEAD" ? "GET" : request.method,
    path: url.pathname,
    query: Object.fromEntries(url.searchParams),
    bytes: importing ? await readBytesBounded(request, MANUSCRIPT_LIMITS.bytes, "The manuscript") : null,
    body: hasBody && !importing ? sanitizeObject(await readJsonBounded(request)) : {}
  });
}
