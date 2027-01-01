/** Canvas operations: save, preview, commit to an episode, undo. */
import * as canvas from "./canvas_doc.mjs";
import { fail, int, obj, str } from "./guard.mjs";
import { KEY } from "./service_shared.mjs";

export function canvasOps({ docs, episodes, load, save, episodeOf, iso }) {
  async function cardFor(canvasId, cardId) {
    const rec = await load(KEY.canvas(canvasId), "Canvas");
    const c = rec.value.cards.find((x) => x.cardId === cardId);
    if (!c) throw fail(`Card '${String(cardId).slice(0, 64)}' does not exist`, 404);
    return { rec, card: c };
  }

  /**
   * Saves the canvas first, then the episode. A canvas that changed meanwhile stops the change before the
   * episode is touched, and an episode that refuses takes the record back.
   */
  async function recordThenPut(canvasId, rec, next, episode, takeBack) {
    const key = KEY.canvas(canvasId);
    const saved = await save(key, rec, next);
    try { return { episode: await episodes.put(episode), canvas: saved }; } catch (err) {
      // The episode may be written although a later step failed. Then the record has to stay, or there is no way back.
      const there = await episodes.get(episode.episodeId).catch(() => null);
      if (there && JSON.stringify(there.panels) === JSON.stringify(episode.panels)) throw err;
      const now = await load(key, "Canvas");
      await save(key, now, takeBack(now.value));
      throw err;
    }
  }

  async function commitToEpisode(canvasId, body) {
    const { rec, card } = await cardFor(canvasId, body.cardId);
    if (rec.value.commits.length >= canvas.CANVAS_LIMITS.commits) throw fail(`A canvas keeps at most ${canvas.CANVAS_LIMITS.commits} changes. Start a new canvas.`, 409);
    const ep = await episodeOf(body.episodeId);
    const made = await canvas.commitCard(ep, card, { panelIndex: int(body.panelIndex, 1, 24, "panelIndex"), layer: body.layer, token: body.token, nowIso: iso() });
    const cards = rec.value.cards.map((c) => (c === card ? canvas.logged(c, iso(), "committed", `${ep.episodeId} #${body.panelIndex}`) : c));
    const next = { ...rec.value, cards, commits: [...rec.value.commits, made.commit] };
    const takeBack = (v) => ({ ...v, cards: v.cards.map((c) => (c.cardId === card.cardId ? { ...c, history: card.history } : c)), commits: v.commits.filter((c) => c.commitId !== made.commit.commitId) });
    return { commit: made.commit, ...await recordThenPut(canvasId, rec, next, made.episode, takeBack) };
  }

  async function undoInEpisode(canvasId, body) {
    const rec = await load(KEY.canvas(canvasId), "Canvas");
    const commit = rec.value.commits.find((c) => c.commitId === body.commitId);
    if (!commit) throw fail("That change does not exist", 404);
    const episode = await canvas.undoCommit(await episodeOf(commit.episodeId), commit);
    const mark = (v, undone) => ({ ...v, commits: v.commits.map((c) => (c.commitId === commit.commitId ? { ...c, undone } : c)) });
    return recordThenPut(canvasId, rec, mark(rec.value, true), episode, (v) => mark(v, false));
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

  return canvases;
}
