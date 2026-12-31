/** Storage keys and draft helpers shared by the operation modules of the production service. */
import { fail, id } from "./guard.mjs";
import * as lib from "./series_library.mjs";

export const KEY = {
  manuscript: (x) => `studio/manuscripts/${id(x, "manuscriptId")}/state.json`,
  source: (x) => `studio/manuscripts/${id(x, "manuscriptId")}/source.txt`,
  library: (x) => `studio/series/${id(x, "seriesSlug")}/library.json`,
  story: (x) => `studio/stories/${id(x, "graphId")}.json`,
  canvas: (x) => `studio/canvases/${id(x, "canvasId")}.json`
};

/** Draft writing over the episode port. Existing episodes are kept unless overwrite is true. */
export function draftWriter(episodes) {
  return async function writeDraft(episode, overwrite) {
    const old = await episodes.get(episode.episodeId);
    if (old && !overwrite) throw fail(`Episode '${episode.episodeId}' already exists`, 409);
    if (old?.status === "published") throw fail(`Episode '${episode.episodeId}' is published and will not be replaced`, 409);
    return old ? episodes.put({ ...episode, lww: old.lww, createdAt: old.createdAt }) : episodes.create(episode);
  }
}

export const castEntry = ({ characterId, name, aliases, role, primaryHex, secondaryHex, outfit, voiceAnchor, lore }) => ({ characterId, name, aliases, role, primaryHex, secondaryHex, outfit, voiceAnchor, lore });

/** Pins every recognised character of a draft to the library version it came from. */
export function pinCast(library, episode) {
  const ids = new Map(library.characters.map((c) => [c.characterId, c]));
  return { ...episode, panels: episode.panels.map((p) => { const cid = p.layers.character.characterId; return ids.has(cid) ? lib.attach(library, episode, p, { characterId: cid }) : p; }) };
}
