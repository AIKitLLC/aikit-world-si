/**
 * Operation table for manuscripts, series libraries, story graphs and canvases.
 * Runs unchanged in the Worker (ports over R2) and in the browser (ports over IndexedDB).
 *
 * docs:     get(key) -> {value, etag} | null    put(key, value, etag | null)   getBytes(key)   putBytes(key, bytes)   list(prefix) -> keys
 * episodes: list(seriesSlug) -> episodes        get(id) -> episode | null      put(episode)    create(episode)
 * wasm:     () -> exports of aikit-world-si.wasm
 */
import { fail, id } from "./guard.mjs";
import * as lib from "./series_library.mjs";
import { canvasOps } from "./service_canvases.mjs";
import { libraryOps } from "./service_library.mjs";
import { manuscriptOps } from "./service_manuscripts.mjs";
import { KEY } from "./service_shared.mjs";
import { storyOps } from "./service_stories.mjs";

export const ROUTE = /^\/v1\/studio\/(manuscripts|series|story-graphs|canvases)(?:\/(.*))?$/;

function plain(part) {
  try { return decodeURIComponent(part); } catch { throw fail("The address is not valid"); }
}

export function createStudioService({ docs, episodes, wasm, now = () => Date.now() }) {
  const iso = () => new Date(now()).toISOString();

  async function load(key, what) {
    const rec = await docs.get(key);
    if (!rec) throw fail(`${what} not found`, 404);
    return rec;
  }

  /** Saves next as the following revision; the caller must have seen the current one. */
  async function save(key, rec, next, seen) {
    const current = rec?.value.revision ?? 0;
    if (seen !== undefined && seen !== current) throw fail(`This was changed elsewhere (revision ${current}). Reload and try again.`, 409);
    const value = { ...next, revision: current + 1, updatedAt: iso() };
    await docs.put(key, value, rec?.etag ?? null);
    return value;
  }

  async function episodeOf(epId) {
    const ep = await episodes.get(id(epId, "episodeId"));
    if (!ep) throw fail(`Episode '${epId}' not found`, 404);
    return ep;
  }

  const libraryRec = async (slug) => (await docs.get(KEY.library(slug))) || { value: lib.emptyLibrary(slug), etag: null };

  const ctx = { docs, episodes, wasm, now, iso, load, save, episodeOf, libraryRec };
  const TABLE = { manuscripts: manuscriptOps(ctx), series: libraryOps(ctx), "story-graphs": storyOps(ctx), canvases: canvasOps(ctx) };

  /** Answers one request, or null when the path is not ours. */
  return async function handle({ method, path, query = {}, body = {}, bytes = null }) {
    const m = ROUTE.exec(path);
    if (!m) return null;
    const parts = (m[2] || "").split("/").filter(Boolean).map(plain);
    const out = await TABLE[m[1]]({ method, parts, query, body, bytes });
    if (!out) throw fail("No such operation", 404);
    return typeof out.status === "number" && out.body ? out : { status: 200, body: out };
  };
}
