/** Series library operations: preview, apply, attach. */
import { fail, obj, sha256 } from "./guard.mjs";
import * as lib from "./series_library.mjs";
import { KEY } from "./service_shared.mjs";

export function libraryOps({ episodes, save, libraryRec, episodeOf, iso }) {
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
    const changed = lib.changeLibrary(rec.value, result.change);
    // A deleted item goes last, and only when every panel has let go of it, so the change can be repeated.
    const last = result.change.remove;
    let library = last ? rec.value : await save(KEY.library(slug), rec, changed);
    const byEpisode = Map.groupBy(chosen, (p) => p.episodeId);
    const failed = [];
    for (const [epId, rows] of byEpisode) {
      try {
        await episodes.put(lib.applyToEpisode(library, result.change, eps.find((e) => e.episodeId === epId), rows.map((r) => r.panelIndex), iso()));
      } catch (err) { failed.push({ episodeId: epId, error: err.message }); }
    }
    if (last && !failed.length) library = await save(KEY.library(slug), rec, changed);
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

  return series;
}
