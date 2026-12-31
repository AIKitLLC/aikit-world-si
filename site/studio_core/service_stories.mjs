/** Branching story operations: save, check, export, draft a segment. */
import { draftEpisodes } from "./drafts.mjs";
import { fail, int, obj } from "./guard.mjs";
import { castEntry, draftWriter, KEY, pinCast } from "./service_shared.mjs";
import * as story from "./story_graph.mjs";

export function storyOps({ docs, episodes, load, save, libraryRec, wasm, now }) {
  const writeDraft = draftWriter(episodes);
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

  async function put(graphId, body) {
    const key = KEY.story(graphId);
    const graph = story.normalizeGraph({ ...obj(body.graph, "graph"), graphId });
    return save(key, await docs.get(key), { graph }, int(body.revision ?? 0, 0, 1e9, "revision"));
  }

  async function exported(graphId) {
    const { graph } = (await load(KEY.story(graphId), "Story")).value;
    return story.exportGraph(graph, await checked(graph));
  }

  async function stories({ method, parts, body }) {
    const [graphId, sub, arg, verb] = parts;
    const fixed = { "GET ": async () => ({ graphIds: (await docs.list("studio/stories/")).map((k) => k.slice(15, -5)) }),
      "GET sample": () => ({ graph: story.sampleGraph(), revision: 0 }),
      "POST check": async () => ({ report: await checked(story.normalizeGraph(body.graph)) }) }[`${method} ${parts.join("/")}`];
    if (fixed) return fixed();
    if (!graphId) return null;
    switch (`${method} ${sub || ""}${verb ? `/${verb}` : ""}`) {
      case "PUT ": return put(graphId, body);
      case "GET ": return (await load(KEY.story(graphId), "Story")).value;
      case "GET export": return exported(graphId);
      case "POST segments/draft": return draftSegment(graphId, arg, body);
      default: return null;
    }
  }

  return stories;
}
