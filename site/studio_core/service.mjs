/**
 * Operation table for manuscripts, series libraries, story graphs and canvases.
 * Runs unchanged in the Worker (ports over R2) and in the browser (ports over IndexedDB).
 *
 * docs:     get(key) -> {value, etag} | null    put(key, value, etag | null)   getBytes(key)   putBytes(key, bytes)   list(prefix) -> keys
 * episodes: list(seriesSlug) -> episodes        get(id) -> episode | null      put(episode)    create(episode)
 * wasm:     () -> exports of aikit-world-si.wasm
 */
import * as canvas from "./canvas_doc.mjs";
import { draftEpisodes } from "./drafts.mjs";
import { fail, id, int, obj, sha256, str } from "./guard.mjs";
import * as lib from "./series_library.mjs";
import * as ms from "./manuscript.mjs";
import * as story from "./story_graph.mjs";

export const ROUTE = /^\/v1\/studio\/(manuscripts|series|story-graphs|canvases)(?:\/(.*))?$/;
const COLORS = ["#0f766e", "#d97706", "#7c3aed", "#0284c7", "#be123c", "#4d7c0f", "#a16207", "#475569"];

const KEY = {
  manuscript: (x) => `studio/manuscripts/${id(x, "manuscriptId")}/state.json`,
  source: (x) => `studio/manuscripts/${id(x, "manuscriptId")}/source.txt`,
  library: (x) => `studio/series/${id(x, "seriesSlug")}/library.json`,
  story: (x) => `studio/stories/${id(x, "graphId")}.json`,
  canvas: (x) => `studio/canvases/${id(x, "canvasId")}.json`
};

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

  async function sourceText(state) {
    const bytes = await docs.getBytes(KEY.source(state.manuscriptId));
    if (!bytes || await sha256(bytes) !== state.sha256) throw fail("The stored manuscript is missing or damaged", 500);
    return ms.decodeManuscript(bytes);
  }

  // --- Manuscripts ---

  function manuscriptView(state) {
    const { items, ...rest } = state;
    return { manuscript: { ...rest, itemCount: items.length }, ...ms.groupItems(state) };
  }

  async function changeManuscript(mid, body, change) {
    const key = KEY.manuscript(mid);
    const rec = await load(key, "Manuscript");
    const next = await change(rec.value);
    return manuscriptView(await save(key, rec, next, body.revision));
  }

  async function importManuscript({ bytes, query }) {
    const slug = id(query.seriesSlug || "my-series", "seriesSlug");
    const text = ms.decodeManuscript(bytes ?? new Uint8Array());
    const manuscriptId = `ms-${(await sha256(`${slug}\n${text}`)).slice(0, 20)}`;
    const key = KEY.manuscript(manuscriptId);
    const old = await docs.get(key);
    if (old) return { status: 200, body: { ...manuscriptView(old.value), alreadyImported: true } };
    const { state } = await ms.createManuscript({ bytes, manuscriptId, seriesSlug: slug, title: query.title, nowIso: iso() });
    await docs.putBytes(KEY.source(manuscriptId), bytes);
    await docs.put(key, state, null);
    return { status: 201, body: { ...manuscriptView(state), alreadyImported: false } };
  }

  async function readSource(mid, query) {
    const { value } = await load(KEY.manuscript(mid), "Manuscript");
    const text = await sourceText(value);
    const start = int(Number(query.start ?? 0), 0, text.length, "start");
    const end = int(Number(query.end ?? Math.min(text.length, start + 20_000)), start, text.length, "end");
    if (end - start > 20_000) throw fail("Ask for at most 20000 characters at a time", 413);
    return { start, end, length: text.length, text: text.slice(start, end) };
  }

  async function chunkPrompt(mid, chunkId) {
    const { value } = await load(KEY.manuscript(mid), "Manuscript");
    const text = await sourceText(value);
    const prompt = ms.extractionPrompt(value, text, chunkId);
    const c = value.chunks.find((x) => x.chunkId === chunkId);
    return { chunkId, ...prompt, scan: ms.scanNames(text.slice(c.start, c.end)) };
  }

  async function commitLibrary(mid, body) {
    const key = KEY.manuscript(mid);
    const rec = await load(key, "Manuscript");
    if (body.revision !== undefined && body.revision !== rec.value.revision) throw fail("The review changed. Reload and try again.", 409);
    const accepted = ms.acceptedGroups(rec.value);
    const libKey = KEY.library(rec.value.seriesSlug);
    const libRec = await libraryRec(rec.value.seriesSlug);
    let library = libRec.value;
    const links = {};
    const added = [];
    for (const g of accepted) {
      const known = lib.findItem(library, g.kind, rec.value.links[g.groupId]) || lib.findByName(library, g.kind, g.name);
      if (known) { links[g.groupId] = lib.itemId(g.kind, known); continue; }
      const field = lib.KINDS[g.kind];
      const newId = ms.libraryIdFor(g, new Set(library[field].map((x) => lib.itemId(g.kind, x))));
      const color = COLORS[library.characters.length % COLORS.length];
      const first = g.items[0];
      const item = lib.normalizeItem(g.kind, {
        [`${g.kind}Id`]: newId, name: g.name, aliases: g.aliases.slice(0, lib.LIBRARY_LIMITS.aliases), primaryHex: color,
        evidence: { manuscriptId: rec.value.manuscriptId, quote: first.quote, start: first.start, end: first.end }
      });
      library = lib.changeLibrary(library, { kind: g.kind, wanted: newId, before: null, after: { ...item, version: 1 }, remove: false });
      links[g.groupId] = newId;
      added.push({ kind: g.kind, id: newId, name: g.name });
    }
    const saved = added.length ? await save(libKey, libRec, library) : library;
    const state = await save(key, rec, { ...rec.value, links });
    return { ...manuscriptView(state), library: saved, added };
  }

  /** Writes one 24-panel part of one chapter. Existing episodes are kept unless overwrite is true. */
  async function commitChapter(mid, chapterIndex, body) {
    const key = KEY.manuscript(mid);
    const rec = await load(key, "Manuscript");
    const state = rec.value;
    const ch = state.chapters.find((c) => c.index === chapterIndex);
    if (!ch) throw fail(`Chapter ${chapterIndex} does not exist`, 404);
    const missing = ms.acceptedGroups(state).filter((g) => !state.links[g.groupId]).length;
    if (missing) throw fail("Write the reviewed items to the series library first", 409);
    const { value: library } = await libraryRec(state.seriesSlug);
    const wanted = new Set(Object.values(state.links));
    const made = draftEpisodes({
      text: await sourceText(state), start: ch.start, end: ch.end, episodeNo: chapterIndex, seriesSlug: state.seriesSlug,
      episodeId: `${state.seriesSlug.slice(0, 40)}-ch${String(chapterIndex).padStart(3, "0")}`, title: ch.title || `${state.title} ${chapterIndex}`,
      characters: library.characters.filter((c) => wanted.has(c.characterId)).map(castEntry), locale: body.locale || "vi-VN", nowMs: now()
    });
    if (!made.episodes.length) throw fail(`Chapter ${chapterIndex} has no text to draw`, 422);
    const part = int(body.part ?? 1, 1, made.episodes.length, "part");
    const episode = pinCast(library, made.episodes[part - 1]);
    const saved = await writeDraft(episode, body.overwrite === true);
    const before = state.episodes[chapterIndex]?.ids || [];
    const ids = [...new Set([...before, saved.episodeId])];
    await save(key, rec, { ...state, episodes: { ...state.episodes, [chapterIndex]: { parts: made.episodes.length, ids } } });
    return { episode: saved, part, parts: made.episodes.length, panelCount: made.panelCount, issues: made.issues.filter((i) => i.episodeId === saved.episodeId) };
  }

  async function writeDraft(episode, overwrite) {
    const old = await episodes.get(episode.episodeId);
    if (old && !overwrite) throw fail(`Episode '${episode.episodeId}' already exists`, 409);
    if (old?.status === "published") throw fail(`Episode '${episode.episodeId}' is published and will not be replaced`, 409);
    return old ? episodes.put({ ...episode, lww: old.lww, createdAt: old.createdAt }) : episodes.create(episode);
  }

  async function manuscripts({ method, parts, query, body, bytes }) {
    const [mid, sub, arg, verb] = parts;
    if (!mid) {
      if (method === "POST") return importManuscript({ bytes, query });
      return method === "GET" ? { manuscriptIds: (await docs.list("studio/manuscripts/")).filter((k) => k.endsWith("/state.json")).map((k) => k.split("/")[2]) } : null;
    }
    const act = `${method} ${sub || ""}${verb ? `/${verb}` : ""}`;
    switch (act) {
      case "GET ": return manuscriptView((await load(KEY.manuscript(mid), "Manuscript")).value);
      case "GET text": return readSource(mid, query);
      case "GET chunks": return chunkPrompt(mid, arg);
      case "PUT chapters": return changeManuscript(mid, body, async (s) => ms.setChapters(s, await sourceText(s), body.chapters));
      case "POST chunks/result": return changeManuscript(mid, body, async (s) => ms.applyChunk(s, await sourceText(s), arg, body));
      case "POST merge": return changeManuscript(mid, body, (s) => ms.answerMerge(s, body.a, body.b, body.same));
      case "POST review": return changeManuscript(mid, body, (s) => ms.reviewGroups(s, body.decisions));
      case "POST commit-library": return commitLibrary(mid, body);
      case "POST chapters/commit": return commitChapter(mid, Number(arg), body);
      default: return null;
    }
  }

  // --- Series library ---

  async function tokenFor(library, result) {
    return sha256(JSON.stringify([library.revision, result.change.kind, result.change.wanted, result.change.after, result.panels]));
  }

  async function previewChange(slug, change) {
    const rec = await libraryRec(slug);
    const eps = await episodes.list(slug);
    const result = lib.preview(rec.value, eps, change);
    return { rec, eps, result, token: await tokenFor(rec.value, result) };
  }

  async function applyChange(slug, body) {
    const { rec, eps, result, token } = await previewChange(slug, body.change);
    if (body.token !== token) throw fail("The library or an episode changed after the preview. Look at the preview again.", 409);
    if (result.blockers.length) throw fail("This item is still used by panels. Choose a replacement first.", 409, { blockers: result.blockers });
    const chosen = result.panels.length ? lib.selectPanels(result, eps, body.mode, body.fromEpisodeId) : [];
    const library = await save(KEY.library(slug), rec, lib.changeLibrary(rec.value, result.change));
    const byEpisode = Map.groupBy(chosen, (p) => p.episodeId);
    const failed = [];
    for (const [epId, rows] of byEpisode) {
      try {
        await episodes.put(lib.applyToEpisode(library, result.change, eps.find((e) => e.episodeId === epId), rows.map((r) => r.panelIndex), iso()));
      } catch (err) { failed.push({ episodeId: epId, error: err.message }); }
    }
    const bad = new Set(failed.map((f) => f.episodeId));
    return { library, changed: chosen.filter((p) => !bad.has(p.episodeId)), failed };
  }

  async function editPanels(slug, body, edit) {
    const ep = await episodeOf(body.episodeId);
    if (ep.seriesSlug !== slug) throw fail("The episode belongs to another series", 409);
    return { episode: await episodes.put(edit(ep)) };
  }

  async function series({ method, parts, body }) {
    const [slug, section, verb] = parts;
    if (section !== "library") return null;
    const act = `${method} ${verb || ""}`;
    if (act === "GET ") return { library: (await libraryRec(slug)).value };
    if (act === "POST preview") {
      const { result, token } = await previewChange(slug, body.change);
      return { panels: result.panels, blockers: result.blockers, isNew: !result.change.before, token };
    }
    if (act === "POST apply") return applyChange(slug, body);
    if (act === "POST attach") {
      const { value } = await libraryRec(slug);
      return editPanels(slug, body, (ep) => lib.attachPanels(value, ep, body.panelIndexes, obj(body.refs, "refs")));
    }
    if (act === "POST acknowledge") return editPanels(slug, body, (ep) => lib.acknowledge(ep, body.panelIndexes || []));
    return null;
  }

  // --- Story graphs ---

  const checked = async (graph) => story.checkGraph(graph, await wasm());

  async function draftSegment(graphId, segmentId, body) {
    const key = KEY.story(graphId);
    const rec = await load(key, "Story");
    const seg = rec.value.graph.segments.find((s) => s.id === segmentId);
    if (!seg) throw fail(`Segment '${segmentId}' does not exist`, 404);
    if (!seg.script) throw fail("Write the segment's script first", 409);
    const { seriesSlug } = rec.value.graph;
    const { value: library } = await libraryRec(seriesSlug);
    const made = draftEpisodes({
      text: seg.script, episodeId: `${graphId.slice(0, 40)}-${segmentId.slice(0, 40)}`, seriesSlug, title: seg.title.vi || seg.title.en || segmentId,
      characters: library.characters.map(castEntry), nowMs: now()
    });
    if (made.episodes.length > 4) throw fail(`The script needs ${made.panelCount} panels; a segment holds at most ${4 * 24}`, 413);
    const saved = [];
    for (const e of made.episodes) saved.push(await writeDraft(pinCast(library, e), body.overwrite === true));
    const panels = saved.map((e) => ({ episodeId: e.episodeId, from: 1, to: e.panels.length }));
    const graph = { ...rec.value.graph, segments: rec.value.graph.segments.map((s) => (s === seg ? { ...s, panels, plannedPanels: made.panelCount } : s)) };
    const next = await save(key, rec, { graph: story.normalizeGraph(graph) }, body.revision);
    return { ...next, episodes: saved.map((e) => e.episodeId), issues: made.issues };
  }

  async function stories({ method, parts, body }) {
    const [graphId, sub, arg, verb] = parts;
    if (!graphId) return method === "GET" ? { graphIds: (await docs.list("studio/stories/")).map((k) => k.slice(15, -5)) } : null;
    if (method === "GET" && graphId === "sample" && !sub) return { graph: story.sampleGraph(), revision: 0 };
    if (method === "POST" && graphId === "check") return { report: await checked(story.normalizeGraph(body.graph)) };
    const key = KEY.story(graphId);
    if (method === "PUT" && !sub) {
      const graph = story.normalizeGraph({ ...obj(body.graph, "graph"), graphId });
      return save(key, await docs.get(key), { graph }, int(body.revision ?? 0, 0, 1e9, "revision"));
    }
    if (method === "GET" && !sub) return (await load(key, "Story")).value;
    if (method === "GET" && sub === "export") { const { graph } = (await load(key, "Story")).value; return story.exportGraph(graph, await checked(graph)); }
    if (method === "POST" && sub === "segments" && verb === "draft") return draftSegment(graphId, arg, body);
    return null;
  }

  // --- Canvases ---

  async function cardFor(canvasId, cardId) {
    const rec = await load(KEY.canvas(canvasId), "Canvas");
    const c = rec.value.cards.find((x) => x.cardId === cardId);
    if (!c) throw fail(`Card '${String(cardId).slice(0, 64)}' does not exist`, 404);
    return { rec, card: c };
  }

  async function commitToEpisode(canvasId, body) {
    const { rec, card } = await cardFor(canvasId, body.cardId);
    if (rec.value.commits.length >= canvas.CANVAS_LIMITS.commits) throw fail(`A canvas keeps at most ${canvas.CANVAS_LIMITS.commits} changes. Start a new canvas.`, 409);
    const ep = await episodeOf(body.episodeId);
    const made = await canvas.commitCard(ep, card, { panelIndex: int(body.panelIndex, 1, 24, "panelIndex"), layer: body.layer, token: body.token, nowIso: iso() });
    const episode = await episodes.put(made.episode);
    const cards = rec.value.cards.map((c) => (c === card ? canvas.logged(c, iso(), "committed", `${ep.episodeId} #${body.panelIndex}`) : c));
    return { episode, commit: made.commit, canvas: await save(KEY.canvas(canvasId), rec, { ...rec.value, cards, commits: [...rec.value.commits, made.commit] }) };
  }

  async function undoInEpisode(canvasId, body) {
    const rec = await load(KEY.canvas(canvasId), "Canvas");
    const commit = rec.value.commits.find((c) => c.commitId === body.commitId);
    if (!commit) throw fail("That change does not exist", 404);
    const episode = await episodes.put(await canvas.undoCommit(await episodeOf(commit.episodeId), commit));
    const commits = rec.value.commits.map((c) => (c === commit ? { ...c, undone: true } : c));
    return { episode, canvas: await save(KEY.canvas(canvasId), rec, { ...rec.value, commits }) };
  }

  async function canvases({ method, parts, body }) {
    const [canvasId, verb] = parts;
    if (!canvasId) return method === "GET" ? { canvasIds: (await docs.list("studio/canvases/")).map((k) => k.slice(16, -5)) } : null;
    const key = KEY.canvas(canvasId);
    if (method === "GET" && !verb) return { canvas: (await load(key, "Canvas")).value };
    if (method === "PUT" && !verb) {
      const rec = await docs.get(key);
      const clean = canvas.normalizeCanvas({ ...obj(body.canvas, "canvas"), canvasId });
      return { canvas: await save(key, rec, { ...clean, commits: rec?.value.commits ?? [] }, int(body.revision ?? 0, 0, 1e9, "revision")) };
    }
    if (method !== "POST") return null;
    if (verb === "preview") {
      const { card } = await cardFor(canvasId, body.cardId);
      return canvas.previewCommit(await episodeOf(body.episodeId), card, int(body.panelIndex, 1, 24, "panelIndex"), body.layer);
    }
    if (verb === "commit") return commitToEpisode(canvasId, body);
    if (verb === "undo") return undoInEpisode(canvasId, body);
    if (verb === "drop-version") return { episode: await episodes.put(canvas.dropAlternate(await episodeOf(body.episodeId), int(body.panelIndex, 1, 24, "panelIndex"), str(body.altId, 64, "altId", { required: true }))) };
    return null;
  }

  const TABLE = { manuscripts, series, "story-graphs": stories, canvases };

  /** Answers one request, or null when the path is not ours. */
  return async function handle({ method, path, query = {}, body = {}, bytes = null }) {
    const m = ROUTE.exec(path);
    if (!m) return null;
    const parts = (m[2] || "").split("/").filter(Boolean).map(decodeURIComponent);
    const out = await TABLE[m[1]]({ method, parts, query, body, bytes });
    if (!out) throw fail("No such operation", 404);
    return typeof out.status === "number" && out.body ? out : { status: 200, body: out };
  };
}

const castEntry = ({ characterId, name, aliases, role, primaryHex, secondaryHex, outfit, voiceAnchor, lore }) => ({ characterId, name, aliases, role, primaryHex, secondaryHex, outfit, voiceAnchor, lore });

/** Pins every recognised character of a draft to the library version it came from. */
function pinCast(library, episode) {
  const ids = new Map(library.characters.map((c) => [c.characterId, c]));
  return { ...episode, panels: episode.panels.map((p) => { const cid = p.layers.character.characterId; return ids.has(cid) ? lib.attach(library, episode, p, { characterId: cid }) : p; }) };
}

