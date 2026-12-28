/**
 * Cloudflare R2-backed Comic Studio Episode Store with Last-Write-Wins (LWW) HLC reconciliation
 * and Content-Addressed asset storage (`studio/assets/<sha256>`).
 */

import {
  advanceLwwClock,
  compareLww,
  createBlankEpisode,
  createStarterCyberLotusEpisode,
  evaluateEpisodeQc,
  slugifyId
} from "./studio_schema.mjs";

const INDEX_KEY = "studio/index.json";
const epKey = (id) => `studio/episodes/${slugifyId(id)}.json`;
const releaseKey = (epId, relId) => `studio/releases/${slugifyId(epId)}/${slugifyId(relId)}.json`;

async function sha256Hex(bytes) {
  const buf = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

function summarizeEpisode(ep) {
  return {
    episodeId: ep.episodeId,
    seriesSlug: ep.seriesSlug,
    seriesTitle: ep.seriesTitle || ep.seriesSlug,
    title: ep.title,
    genre: ep.genre,
    defaultLocale: ep.defaultLocale,
    securityTier: ep.securityTier,
    status: ep.status || "draft",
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

async function writeIndex(r2Bucket, episodes, prevEtag = null) {
  const sorted = [...episodes].sort((a, b) => Number(b?.lww?.writeMs ?? 0) - Number(a?.lww?.writeMs ?? 0));
  const opts = { httpMetadata: { contentType: "application/json; charset=utf-8" } };
  if (prevEtag) opts.onlyIf = { etagMatches: prevEtag };
  try {
    await r2Bucket.put(INDEX_KEY, JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), episodes: sorted }), opts);
  } catch {
    // Retry once without stale ETag lock
    await r2Bucket.put(INDEX_KEY, JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), episodes: sorted }), {
      httpMetadata: { contentType: "application/json; charset=utf-8" }
    });
  }
  return sorted;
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
    return JSON.parse(await item.text());
  } catch {
    return null;
  }
}

export async function putStudioEpisodeLww(r2Bucket, incoming, { writerTier = 3, force = false } = {}) {
  const id = slugifyId(incoming?.episodeId || incoming?.title || "ep-01");
  const existing = await getStudioEpisode(r2Bucket, id);

  if (!force && existing && incoming?.lww && compareLww(incoming.lww, existing.lww) < 0) {
    return {
      action: "server_r2_kept_newer",
      episode: existing
    };
  }

  const nextLww = incoming?.lww && compareLww(incoming.lww, existing?.lww) > 0
    ? {
        writeMs: Math.trunc(Number(incoming.lww.writeMs)),
        hlcCounter: Math.max(0, Math.trunc(Number(incoming.lww.hlcCounter || 0))),
        writerTier: Number(incoming.lww.writerTier || writerTier),
        updatedAt: new Date(Math.trunc(Number(incoming.lww.writeMs))).toISOString()
      }
    : advanceLwwClock(existing?.lww, writerTier);

  const normalized = {
    ...incoming,
    episodeId: id,
    seriesSlug: slugifyId(incoming?.seriesSlug || existing?.seriesSlug || "my-series"),
    createdAt: existing?.createdAt || incoming?.createdAt || nextLww.updatedAt,
    lww: nextLww
  };

  await r2Bucket.put(epKey(id), JSON.stringify(normalized), {
    httpMetadata: { contentType: "application/json; charset=utf-8" },
    customMetadata: {
      write_ms: String(nextLww.writeMs),
      hlc_counter: String(nextLww.hlcCounter),
      series: normalized.seriesSlug
    }
  });

  const idx = await readIndex(r2Bucket);
  const filtered = idx.episodes.filter((e) => e.episodeId !== id);
  filtered.push(summarizeEpisode(normalized));
  await writeIndex(r2Bucket, filtered, idx.etag);

  return {
    action: existing ? "updated_r2_lww" : "created_r2",
    episode: normalized
  };
}

export async function createStudioEpisode(r2Bucket, params = {}) {
  const ep = params.template === "cyber-lotus"
    ? createStarterCyberLotusEpisode(Date.now())
    : createBlankEpisode(params);
  if (params.episodeId) ep.episodeId = slugifyId(params.episodeId);
  if (params.title) ep.title = String(params.title);
  if (params.seriesSlug) ep.seriesSlug = slugifyId(params.seriesSlug);
  const res = await putStudioEpisodeLww(r2Bucket, ep, { writerTier: 3, force: true });
  return res.episode;
}

export async function deleteStudioEpisode(r2Bucket, episodeId) {
  const id = slugifyId(episodeId);
  const existing = await getStudioEpisode(r2Bucket, id);
  if (!existing) return { deleted: false, episodeId: id };
  await r2Bucket.delete?.(epKey(id));
  const idx = await readIndex(r2Bucket);
  await writeIndex(r2Bucket, idx.episodes.filter((e) => e.episodeId !== id), idx.etag);
  return { deleted: true, episodeId: id };
}

export async function selectStageOptionWithWasm(r2Bucket, wasmExports, episodeId, stepNum, optionId) {
  const ep = await getStudioEpisode(r2Bucket, episodeId);
  if (!ep) return { found: false };
  const step = Math.trunc(Number(stepNum));
  if (step < 1 || step > 7) throw Object.assign(new Error("Stage step must be between 1 and 7"), { status: 400 });
  const stNode = ep.stages.find((s) => s.step === step);
  if (!stNode) throw Object.assign(new Error(`Stage ${step} not found`), { status: 404 });
  const exists = (stNode.options || []).some((o) => o.optionId === optionId);
  if (!exists) throw Object.assign(new Error(`Option '${optionId}' does not exist on Step ${step}`), { status: 400 });

  const prevSel = stNode.selectedOptionId;
  stNode.selectedOptionId = optionId;
  stNode.status = "ready";
  stNode.upstreamSnapshot = "";

  let impactedSteps = [];
  if (prevSel !== optionId) {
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
  if (typeof ownerApproved === "boolean") ep.ownerApproved = ownerApproved;
  const qc = evaluateEpisodeQc(ep, wasmExports);
  if (!qc.eligibleToPublish) {
    return { found: true, published: false, qc, episode: ep };
  }
  const relId = `rel-${ep.episodeId}-v${(ep.releases || []).length + 1}`;
  const digestHex = await sha256Hex(new TextEncoder().encode(JSON.stringify(ep.panels)));
  const releaseRec = {
    releaseId: relId,
    episodeId: ep.episodeId,
    publishedAt: new Date().toISOString(),
    note,
    qc,
    receipt: {
      schema: "calc_receipt_v2",
      digest: { alg: "sha256", hex: digestHex }
    }
  };
  await r2Bucket.put(releaseKey(ep.episodeId, relId), JSON.stringify(releaseRec), {
    httpMetadata: { contentType: "application/json; charset=utf-8" }
  });
  ep.status = "published";
  ep.releases = [...(ep.releases || []), releaseRec];
  const saved = await putStudioEpisodeLww(r2Bucket, ep, { writerTier: 3, force: true });
  return { found: true, published: true, release: releaseRec, qc, episode: saved.episode };
}

export async function putStudioAsset(r2Bucket, bytes, contentType = "application/octet-stream") {
  const ALLOWED = new Set([
    "image/png",
    "image/jpeg",
    "image/webp",
    "image/svg+xml",
    "application/json",
    "text/plain"
  ]);
  const mime = String(contentType || "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED.has(mime)) {
    throw Object.assign(new Error(`Unsupported asset content-type: ${mime}`), { status: 415 });
  }
  if (bytes.byteLength === 0) {
    throw Object.assign(new Error("Asset body cannot be empty"), { status: 400 });
  }
  if (bytes.byteLength > 4 * 1024 * 1024) {
    throw Object.assign(new Error("Asset size exceeds 4 MiB limit"), { status: 413 });
  }
  const hex = await sha256Hex(bytes);
  const key = `studio/assets/${hex}`;
  await r2Bucket.put(key, bytes, {
    httpMetadata: { contentType: mime },
    customMetadata: { sha256: hex }
  });
  return { sha256: hex, key, contentType: mime, bytes: bytes.byteLength, url: `/v1/studio/assets/${hex}` };
}

export async function getStudioAsset(r2Bucket, digest) {
  const clean = String(digest || "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean)) return null;
  return r2Bucket.get(`studio/assets/${clean}`);
}
