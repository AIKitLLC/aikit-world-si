/**
 * Cloudflare R2-backed Comic Studio Episode Store with Last-Write-Wins (LWW) HLC reconciliation,
 * strict boundary hardening, and Content-Addressed asset storage (`studio/assets/<sha256>`).
 */

import {
  advanceLwwClock,
  compareLww,
  createBlankEpisode,
  createStarterCyberLotusEpisode,
  evaluateEpisodeQc,
  STUDIO_LOCALES
} from "./studio_schema.mjs";
import {
  assertEnum,
  assertIntInRange,
  assertSafeAssetUrl,
  assertSafeClockMs,
  assertSafeHlcCounter,
  assertSafeId,
  assertStringCap,
  httpError,
  LAYER_KEYS,
  sanitizeObject,
  SECURITY_TIERS,
  validateLayoutPatch,
  verifyAssetMagicBytes
} from "./studio_validators.mjs";

const INDEX_KEY = "studio/index.json";
const epKey = (id) => `studio/episodes/${assertSafeId(id, "episodeId")}.json`;
const releaseKey = (epId, relId) =>
  `studio/releases/${assertSafeId(epId, "episodeId")}/${assertSafeId(relId, "releaseId")}.json`;

async function sha256Hex(bytes) {
  const buf = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function summarizeEpisode(ep) {
  return {
    episodeId: ep.episodeId,
    seriesSlug: ep.seriesSlug,
    seriesTitle: ep.seriesTitle || ep.seriesSlug,
    title: ep.title,
    genre: ep.genre,
    defaultLocale: ep.defaultLocale,
    securityTier: ep.securityTier,
    status: ep.status || "draft",
    ownerApproved: Boolean(ep.ownerApproved),
    layoutMode: ep.layout?.mode || "page",
    logline: String(ep.arc?.logline || "").slice(0, 200),
    panelCount: (ep.panels || []).length,
    characterCount: (ep.characters || []).length,
    releaseCount: (ep.releases || []).length,
    lww: ep.lww
  };
}

async function readIndex(r2Bucket) {
  const item = await r2Bucket.get(INDEX_KEY);
  if (!item) return { episodes: [], etag: null };
  try {
    const parsed = JSON.parse(await item.text());
    return { episodes: Array.isArray(parsed.episodes) ? parsed.episodes : [], etag: item.etag ?? null };
  } catch {
    return { episodes: [], etag: null };
  }
}

async function upsertIndexEntry(r2Bucket, summary) {
  const MAX_RETRIES = 32;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const idx = await readIndex(r2Bucket);
    const map = new Map();
    for (const ep of idx.episodes) {
      if (ep?.episodeId) map.set(ep.episodeId, ep);
    }
    const existing = map.get(summary.episodeId);
    if (!existing || compareLww(summary.lww, existing.lww) >= 0) {
      map.set(summary.episodeId, summary);
    }
    const sorted = [...map.values()].sort((a, b) => Number(b?.lww?.writeMs ?? 0) - Number(a?.lww?.writeMs ?? 0));
    const payload = JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), episodes: sorted });
    // Real Cloudflare R2 returns null (does not throw) when onlyIf preconditions fail!
    const opts = {
      httpMetadata: { contentType: "application/json; charset=utf-8" },
      onlyIf: idx.etag ? { etagMatches: idx.etag } : { etagDoesNotMatch: "*" }
    };
    try {
      const putRes = await r2Bucket.put(INDEX_KEY, payload, opts);
      if (!putRes) continue;
      if (!idx.etag) {
        const verify = await readIndex(r2Bucket);
        if (verify.episodes.some((e) => e.episodeId === summary.episodeId)) return verify.episodes;
        continue;
      }
      return sorted;
    } catch {
      // Throwing R2 mock precondition mismatch — re-read and re-merge
    }
  }
  throw httpError("Concurrent index update contention exceeded retries", 409);
}

async function removeIndexEntry(r2Bucket, episodeId) {
  const MAX_RETRIES = 32;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const idx = await readIndex(r2Bucket);
    const filtered = idx.episodes.filter((e) => e.episodeId !== episodeId);
    const payload = JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), episodes: filtered });
    const opts = {
      httpMetadata: { contentType: "application/json; charset=utf-8" },
      onlyIf: idx.etag ? { etagMatches: idx.etag } : { etagDoesNotMatch: "*" }
    };
    try {
      const putRes = await r2Bucket.put(INDEX_KEY, payload, opts);
      if (!putRes) continue;
      return filtered;
    } catch {
      // Throwing R2 mock precondition mismatch — re-read and retry
    }
  }
  throw httpError("Concurrent index delete contention exceeded retries", 409);
}

async function getStudioEpisodeWithEtag(r2Bucket, episodeId) {
  const item = await r2Bucket.get(epKey(episodeId));
  if (!item) return { episode: null, etag: null };
  try {
    return { episode: sanitizeObject(JSON.parse(await item.text())), etag: item.etag ?? null };
  } catch {
    return { episode: null, etag: null };
  }
}

export async function listStudioEpisodes(r2Bucket, { seedIfEmpty = true } = {}) {
  const idx = await readIndex(r2Bucket);
  if (idx.episodes.length === 0 && seedIfEmpty) {
    const starter = createStarterCyberLotusEpisode(Date.now());
    await putStudioEpisodeLww(r2Bucket, starter, { writerTier: 3 });
    return [summarizeEpisode(starter)];
  }
  return idx.episodes;
}

export async function getStudioEpisode(r2Bucket, episodeId) {
  const item = await r2Bucket.get(epKey(episodeId));
  if (!item) return null;
  try {
    return sanitizeObject(JSON.parse(await item.text()));
  } catch {
    return null;
  }
}

export async function putStudioEpisodeLww(r2Bucket, rawIncoming, { writerTier = 3, force = false } = {}) {
  if (!rawIncoming || typeof rawIncoming !== "object" || Array.isArray(rawIncoming)) {
    throw httpError("Episode payload must be a JSON object", 400);
  }
  const incoming = sanitizeObject(rawIncoming);
  const id = assertSafeId(incoming.episodeId || incoming.title || "ep-01", "episodeId");

  if (incoming.lww !== undefined && incoming.lww !== null) {
    if (typeof incoming.lww !== "object" || Array.isArray(incoming.lww)) {
      throw httpError("lww must be an object", 400);
    }
    if (incoming.lww.writeMs !== undefined) assertSafeClockMs(incoming.lww.writeMs, "lww.writeMs");
    if (incoming.lww.hlcCounter !== undefined) assertSafeHlcCounter(incoming.lww.hlcCounter, "lww.hlcCounter");
  }
  if (incoming.panels !== undefined) {
    if (!Array.isArray(incoming.panels)) throw httpError("panels must be an array", 400);
    if (incoming.panels.length > 24) throw httpError("panels exceeds maximum of 24", 400);
    for (let i = 0; i < incoming.panels.length; i++) {
      const p = incoming.panels[i];
      if (!p || typeof p !== "object" || Array.isArray(p)) throw httpError(`panels[${i}] must be an object`, 400);
      p.panelIndex = assertIntInRange(p.panelIndex, 1, 24, `panels[${i}].panelIndex`);
      if (p.layers && typeof p.layers === "object") {
        for (const lk of LAYER_KEYS) {
          if (p.layers[lk]?.assetUrl !== undefined) {
            p.layers[lk].assetUrl = assertSafeAssetUrl(p.layers[lk].assetUrl, `panels[${i}].layers.${lk}.assetUrl`);
          }
        }
      }
      if (p.bubbles && typeof p.bubbles === "object") {
        for (const [loc, list] of Object.entries(p.bubbles)) {
          if (Array.isArray(list) && list.length > 24) {
            throw httpError(`panels[${i}].bubbles.${loc} exceeds maximum 24 bubbles`, 400);
          }
        }
      }
    }
  }
  if (incoming.characters !== undefined && !Array.isArray(incoming.characters)) {
    throw httpError("characters must be an array", 400);
  }
  if (incoming.stages !== undefined && !Array.isArray(incoming.stages)) {
    throw httpError("stages must be an array", 400);
  }

  const MAX_RETRIES = 24;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const { episode: existing, etag: existingEtag } = await getStudioEpisodeWithEtag(r2Bucket, id);

    if (!force && existing && incoming.lww && compareLww(incoming.lww, existing.lww) < 0) {
      return { action: "server_r2_kept_newer", episode: existing };
    }

    const layoutPatch = incoming.layout !== undefined && incoming.layout !== null
      ? { ...(existing?.layout || {}), ...validateLayoutPatch(incoming.layout) }
      : (existing?.layout || { mode: "page", gutterPx: 14, columns: 2, pageWidth: 1200, webtoonWidth: 800, showSafeZones: true });

    const nextLww = incoming.lww && compareLww(incoming.lww, existing?.lww) > 0
      ? {
          writeMs: Math.trunc(Number(incoming.lww.writeMs)),
          hlcCounter: assertSafeHlcCounter(incoming.lww.hlcCounter, "lww.hlcCounter"),
          writerTier: Math.max(0, Math.min(9, Math.trunc(Number(incoming.lww.writerTier ?? writerTier) || writerTier))),
          updatedAt: new Date(Math.trunc(Number(incoming.lww.writeMs))).toISOString()
        }
      : advanceLwwClock(existing?.lww, writerTier);

    const seriesSlug = incoming.seriesSlug !== undefined
      ? assertSafeId(incoming.seriesSlug, "seriesSlug")
      : (existing?.seriesSlug || "my-series");

    const normalized = {
      ...(existing || {}),
      ...incoming,
      episodeId: id,
      seriesSlug,
      world: incoming.world ? { ...(existing?.world || {}), ...incoming.world } : (existing?.world || {}),
      arc: incoming.arc ? { ...(existing?.arc || {}), ...incoming.arc } : (existing?.arc || {}),
      layout: layoutPatch,
      characters: incoming.characters ?? (existing?.characters || []),
      stages: incoming.stages ?? (existing?.stages || []),
      panels: incoming.panels ?? (existing?.panels || []),
      releases: incoming.releases ?? (existing?.releases || []),
      createdAt: existing?.createdAt || incoming.createdAt || nextLww.updatedAt,
      lww: nextLww
    };

    const opts = {
      httpMetadata: { contentType: "application/json; charset=utf-8" },
      customMetadata: {
        write_ms: String(nextLww.writeMs),
        hlc_counter: String(nextLww.hlcCounter),
        series: normalized.seriesSlug
      }
    };
    if (!force) {
      opts.onlyIf = existingEtag ? { etagMatches: existingEtag } : { etagDoesNotMatch: "*" };
    }
    try {
      const putRes = await r2Bucket.put(epKey(id), JSON.stringify(normalized), opts);
      if (!putRes && !force) continue;
    } catch {
      if (!force) continue;
      throw httpError("Episode write failed", 500);
    }

    await upsertIndexEntry(r2Bucket, summarizeEpisode(normalized));
    return { action: existing ? "updated_r2_lww" : "created_r2", episode: normalized };
  }
  throw httpError("Concurrent episode write contention exceeded retries", 409);
}

export async function createStudioEpisode(r2Bucket, rawParams = {}) {
  const params = sanitizeObject(rawParams || {});
  if (typeof params !== "object" || Array.isArray(params)) {
    throw httpError("Episode creation params must be an object", 400);
  }
  if (params.locale !== undefined) assertEnum(params.locale, STUDIO_LOCALES, "locale");
  if (params.securityTier !== undefined) assertEnum(params.securityTier, SECURITY_TIERS, "securityTier");
  if (params.panelCount !== undefined) assertIntInRange(params.panelCount, 1, 24, "panelCount");
  if (params.template !== undefined) assertEnum(params.template, ["blank", "cyber-lotus"], "template");
  const episodeId = params.episodeId !== undefined ? assertSafeId(params.episodeId, "episodeId") : undefined;
  const seriesSlug = params.seriesSlug !== undefined ? assertSafeId(params.seriesSlug, "seriesSlug") : undefined;
  const title = params.title !== undefined ? assertStringCap(params.title, 160, "title", { allowEmpty: false }) : undefined;
  const genre = params.genre !== undefined ? assertStringCap(params.genre, 80, "genre") : undefined;

  const ep = params.template === "cyber-lotus"
    ? createStarterCyberLotusEpisode(Date.now())
    : createBlankEpisode({
        episodeId,
        seriesSlug: seriesSlug || "my-series",
        title: title || "Untitled Comic Episode",
        genre: genre || "Sci-Fi",
        locale: params.locale || "vi-VN",
        securityTier: params.securityTier || "org_private",
        panelCount: params.panelCount ?? 4
      });
  if (episodeId) ep.episodeId = episodeId;
  if (title) ep.title = title;
  if (seriesSlug) ep.seriesSlug = seriesSlug;
  if (genre) ep.genre = genre;
  const res = await putStudioEpisodeLww(r2Bucket, ep, { writerTier: 3, force: true });
  return res.episode;
}

export async function deleteStudioEpisode(r2Bucket, episodeId) {
  const id = assertSafeId(episodeId, "episodeId");
  const existing = await getStudioEpisode(r2Bucket, id);
  if (!existing) return { deleted: false, episodeId: id };
  await r2Bucket.delete?.(epKey(id));
  await removeIndexEntry(r2Bucket, id);
  return { deleted: true, episodeId: id };
}

export async function selectStageOptionWithWasm(r2Bucket, wasmExports, episodeId, stepNum, optionId) {
  const step = assertIntInRange(stepNum, 1, 7, "step");
  const optId = assertStringCap(optionId, 64, "optionId", { allowEmpty: false });
  const ep = await getStudioEpisode(r2Bucket, episodeId);
  if (!ep) return { found: false };
  const stNode = ep.stages.find((s) => s.step === step);
  if (!stNode) throw httpError(`Stage ${step} not found`, 404);
  const exists = (stNode.options || []).some((o) => o.optionId === optId);
  if (!exists) throw httpError(`Option '${optId}' does not exist on Step ${step}`, 400);

  const prevSel = stNode.selectedOptionId;
  stNode.selectedOptionId = optId;
  stNode.status = "ready";
  stNode.upstreamSnapshot = "";

  const impactedSteps = [];
  if (prevSel !== optId) {
    let readyMask = 0;
    for (const s of ep.stages) {
      if (s.selectedOptionId) readyMask |= 1 << (s.step - 1);
    }
    const staleMask = wasmExports
      ? wasmExports.world_wasm_downstream_stale_mask(step, readyMask)
      : readyMask & ~((1 << step) - 1);
    for (const s of ep.stages) {
      if (s.step > step && (staleMask & (1 << (s.step - 1))) !== 0) {
        if (!s.upstreamSnapshot) s.upstreamSnapshot = prevSel;
        s.status = "upstream_changed";
        impactedSteps.push(s.step);
      }
    }
  }
  const saved = await putStudioEpisodeLww(r2Bucket, ep, { writerTier: 3, force: true });
  return { found: true, episode: saved.episode, impactedSteps };
}

export async function publishEpisodeRelease(r2Bucket, wasmExports, episodeId, { ownerApproved, note = "" } = {}) {
  const ep = await getStudioEpisode(r2Bucket, episodeId);
  if (!ep) return { found: false };
  if (ownerApproved !== undefined) {
    if (typeof ownerApproved !== "boolean") throw httpError("ownerApproved must be a boolean", 400);
    ep.ownerApproved = ownerApproved;
  }
  const cleanNote = assertStringCap(note, 280, "note");
  const qc = evaluateEpisodeQc(ep, wasmExports);
  if (!qc.eligibleToPublish) {
    return { found: true, published: false, qc, episode: ep };
  }
  const digestInput = JSON.stringify({
    panels: ep.panels,
    arc: ep.arc,
    characters: ep.characters,
    world: ep.world,
    layout: ep.layout
  });
  const digestHex = await sha256Hex(new TextEncoder().encode(digestInput));
  const releases = ep.releases || [];
  const latest = releases[releases.length - 1];
  if (latest && latest.receipt?.digest?.hex === digestHex && (latest.note || "") === cleanNote) {
    return { found: true, published: true, idempotentReplay: true, release: latest, qc, episode: ep };
  }
  const relId = `rel-${ep.episodeId}-v${releases.length + 1}`;
  const releaseRec = {
    releaseId: relId,
    episodeId: ep.episodeId,
    publishedAt: new Date().toISOString(),
    note: cleanNote,
    qc,
    receipt: { schema: "calc_receipt_v2", digest: { alg: "sha256", hex: digestHex } }
  };
  await r2Bucket.put(releaseKey(ep.episodeId, relId), JSON.stringify(releaseRec), {
    httpMetadata: { contentType: "application/json; charset=utf-8" }
  });
  ep.status = "published";
  ep.releases = [...releases, releaseRec];
  const saved = await putStudioEpisodeLww(r2Bucket, ep, { writerTier: 3, force: true });
  return { found: true, published: true, idempotentReplay: false, release: releaseRec, qc, episode: saved.episode };
}

export async function putStudioAsset(r2Bucket, bytes, contentType = "application/octet-stream") {
  const ALLOWED = new Set(["image/png", "image/jpeg", "image/webp", "image/svg+xml", "application/json", "text/plain"]);
  const mime = String(contentType || "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED.has(mime)) {
    throw httpError(`Unsupported asset content-type: ${mime}`, 415);
  }
  if (bytes.byteLength === 0) {
    throw httpError("Asset body cannot be empty", 400);
  }
  if (bytes.byteLength > 4 * 1024 * 1024) {
    throw httpError("Asset size exceeds 4 MiB limit", 413);
  }
  verifyAssetMagicBytes(bytes, mime);
  const hex = await sha256Hex(bytes);
  const key = `studio/assets/${hex}`;
  await r2Bucket.put(key, bytes, { httpMetadata: { contentType: mime }, customMetadata: { sha256: hex } });
  return { sha256: hex, key, contentType: mime, bytes: bytes.byteLength, url: `/v1/studio/assets/${hex}` };
}

export async function getStudioAsset(r2Bucket, digest) {
  const clean = String(digest || "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean)) return null;
  return r2Bucket.get(`studio/assets/${clean}`);
}

export async function listInitializedAlienDbManifests(r2Bucket) {
  const keys = [];
  if (typeof r2Bucket.list === "function") {
    const res = await r2Bucket.list({ prefix: "aliendb/" });
    for (const obj of res?.objects || []) {
      if (String(obj.key || "").endsWith("/MANIFEST.json")) keys.push(obj.key);
    }
  } else if (r2Bucket.store instanceof Map) {
    for (const k of r2Bucket.store.keys()) {
      if (String(k).startsWith("aliendb/") && String(k).endsWith("/MANIFEST.json")) keys.push(k);
    }
  }
  return keys.sort();
}
