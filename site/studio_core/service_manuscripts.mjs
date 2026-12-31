/** Manuscript operations: import, chapters, extraction, review, writing to library and episodes. */
import { draftEpisodes } from "./drafts.mjs";
import { fail, id, int, sha256 } from "./guard.mjs";
import * as ms from "./manuscript.mjs";
import * as lib from "./series_library.mjs";
import { castEntry, draftWriter, KEY, pinCast } from "./service_shared.mjs";

const COLORS = ["#0f766e", "#d97706", "#7c3aed", "#0284c7", "#be123c", "#4d7c0f", "#a16207", "#475569"];

export function manuscriptOps({ docs, episodes, load, save, libraryRec, iso, now }) {
  const writeDraft = draftWriter(episodes);

  async function sourceText(state) {
    const bytes = await docs.getBytes(KEY.source(state.manuscriptId));
    if (!bytes || await sha256(bytes) !== state.sha256) throw fail("The stored manuscript is missing or damaged", 500);
    return ms.decodeManuscript(bytes);
  }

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
    return { chunkId, ...prompt, scan: ms.scanNames(text.slice(c.start, c.end), text) };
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

  return manuscripts;
}
