/**
 * series.library.v1: characters with looks, scenes and props shared by every episode of a series.
 * Panels pin the version they were drawn from, so a library edit never changes a panel by itself. Pure functions only.
 */
import { assetUrl, canonical, clone, fail, hex, id, int, list, nameKey, obj, oneOf, str, unique } from "./guard.mjs";

export const LIBRARY_LIMITS = Object.freeze({ characters: 200, looks: 24, scenes: 200, props: 300, images: 8, aliases: 24 });
export const KINDS = Object.freeze({ character: "characters", scene: "scenes", prop: "props" });
const ID_FIELD = Object.freeze({ character: "characterId", scene: "sceneId", prop: "propId" });
/** Fields that change a drawing. Names, roles and lore do not, so editing them affects no panel. */
const DRAWN = Object.freeze({
  character: ["outfit", "face", "primaryHex", "secondaryHex", "refImages"],
  scene: ["setting", "lighting", "palette", "refImages"],
  prop: ["description", "refImages"]
});
export const APPLY_MODES = Object.freeze(["draft_panels", "from_episode"]);

export const emptyLibrary = (seriesSlug) => ({ schema: "series.library.v1", seriesSlug: id(seriesSlug, "seriesSlug"), revision: 0, characters: [], scenes: [], props: [] });

const images = (raw, name) => list(raw, LIBRARY_LIMITS.images, name).map((u, i) => assetUrl(u, `${name}[${i}]`));
const optional = (raw, read) => (raw === undefined || raw === null || raw === "" ? undefined : read(raw));
const compact = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

function look(raw, i) {
  const at = `looks[${i}]`;
  obj(raw, at);
  const range = optional(raw.episodeRange, (r) => {
    const from = int(obj(r, `${at}.episodeRange`).from, 1, 9999, `${at}.episodeRange.from`);
    return { from, to: int(r.to, from, 9999, `${at}.episodeRange.to`) };
  });
  return compact({
    lookId: id(raw.lookId, `${at}.lookId`), name: str(raw.name, 80, `${at}.name`, { required: true }),
    outfit: optional(raw.outfit, (v) => str(v, 240, `${at}.outfit`)), face: optional(raw.face, (v) => str(v, 240, `${at}.face`)),
    primaryHex: optional(raw.primaryHex, (v) => hex(v, `${at}.primaryHex`)), secondaryHex: optional(raw.secondaryHex, (v) => hex(v, `${at}.secondaryHex`)),
    refImages: raw.refImages?.length ? images(raw.refImages, `${at}.refImages`) : undefined, episodeRange: range
  });
}

const READ = {
  character: (raw) => {
    const looks = list(raw.looks, LIBRARY_LIMITS.looks, "looks").map(look);
    unique(looks.map((l) => l.lookId), "Look");
    return {
      characterId: id(raw.characterId, "characterId"), name: str(raw.name, 80, "name", { required: true }),
      aliases: list(raw.aliases, LIBRARY_LIMITS.aliases, "aliases").map((a, i) => str(a, 80, `aliases[${i}]`, { required: true })),
      role: str(raw.role, 80, "role"), outfit: str(raw.outfit, 240, "outfit"), face: str(raw.face, 240, "face"),
      primaryHex: hex(raw.primaryHex ?? "#0f766e", "primaryHex"), secondaryHex: hex(raw.secondaryHex ?? "#ccfbf1", "secondaryHex"),
      voiceAnchor: str(raw.voiceAnchor, 180, "voiceAnchor"), lore: str(raw.lore, 600, "lore"), refImages: images(raw.refImages, "refImages"), looks
    };
  },
  scene: (raw) => ({
    sceneId: id(raw.sceneId, "sceneId"), name: str(raw.name, 80, "name", { required: true }), setting: str(raw.setting, 600, "setting"),
    lighting: str(raw.lighting, 300, "lighting"), palette: list(raw.palette, 8, "palette").map((c, i) => hex(c, `palette[${i}]`)), refImages: images(raw.refImages, "refImages")
  }),
  prop: (raw) => ({
    propId: id(raw.propId, "propId"), name: str(raw.name, 80, "name", { required: true }), description: str(raw.description, 400, "description"), refImages: images(raw.refImages, "refImages")
  })
};

function evidence(raw) {
  if (!raw) return undefined;
  obj(raw, "evidence");
  return { manuscriptId: id(raw.manuscriptId, "evidence.manuscriptId"), quote: str(raw.quote, 400, "evidence.quote"), start: int(raw.start, 0, 1e9, "evidence.start"), end: int(raw.end, 0, 1e9, "evidence.end") };
}

export function normalizeItem(kind, raw) {
  oneOf(kind, Object.keys(KINDS), "kind");
  return compact({ ...READ[kind](obj(raw, kind)), evidence: evidence(raw.evidence) });
}

export const itemId = (kind, item) => item[ID_FIELD[kind]];
export const findItem = (library, kind, wanted) => library[KINDS[kind]].find((x) => itemId(kind, x) === wanted) || null;

const drawnFields = (kind, item) => Object.fromEntries(DRAWN[kind].map((k) => [k, item[k]]));

/** The drawing facts of one reference: base character with the look laid over it. */
export function resolve(kind, item, lookId) {
  const base = { [ID_FIELD[kind]]: itemId(kind, item), name: item.name, ...drawnFields(kind, item) };
  if (kind !== "character" || !lookId) return base;
  const over = item.looks.find((l) => l.lookId === lookId);
  if (!over) throw fail(`Character '${item.name}' has no look '${lookId}'`, 409);
  return { ...base, lookId, ...compact(drawnFields(kind, over)) };
}

/** Look whose episode range covers the episode, when the user did not pick one. */
export const lookFor = (character, episodeNo) =>
  character.looks.find((l) => l.episodeRange && episodeNo >= l.episodeRange.from && episodeNo <= l.episodeRange.to)?.lookId || "";

export function episodeNumber(ep) {
  if (Number.isInteger(ep.episodeNo)) return ep.episodeNo;
  const m = /(\d{1,4})(?!.*\d)/.exec(ep.episodeId || "");
  return m ? Number(m[1]) : 0;
}

const byOrder = (a, b) => episodeNumber(a) - episodeNumber(b) || (a.episodePart || 0) - (b.episodePart || 0) || (a.episodeId < b.episodeId ? -1 : 1);

/**
 * Panel with the picked references pinned to the current library versions. Every other reference keeps
 * the version it was drawn from. fresh(kind, id) says which ones to take from the library again.
 */
export function attach(library, episode, panel, pick, fresh = pickedBy(pick)) {
  const old = panel.libraryRefs || {};
  const refs = { characterId: pick.characterId ?? old.characterId ?? "", sceneId: pick.sceneId ?? old.sceneId ?? "", propIds: pick.propIds ?? old.propIds ?? [] };
  const need = (kind, wanted) => { const it = findItem(library, kind, wanted); if (!it) throw fail(`The library has no ${kind} '${wanted}'`, 404); return it; };
  const versions = {}, resolved = {};
  const pin = (kind, wanted, lookOf = () => "") => {
    const kept = old.resolved && usesItem(old, kind, wanted) && !fresh(kind, wanted) ? pinnedPart(old, kind, wanted) : null;
    if (kept) return { version: kind === "prop" ? old.versions.props[wanted] : old.versions[kind], part: kept };
    const item = need(kind, wanted);
    return { version: item.version, part: resolve(kind, item, lookOf(item)) };
  };
  if (refs.characterId) {
    const sameCharacter = old.characterId === refs.characterId;
    const { version, part } = pin("character", refs.characterId, (c) => pick.lookId ?? (sameCharacter ? old.lookId || "" : lookFor(c, episodeNumber(episode))));
    versions.character = version;
    resolved.character = part;
  }
  refs.lookId = resolved.character?.lookId || "";
  if (refs.sceneId) { const s = pin("scene", refs.sceneId); versions.scene = s.version; resolved.scene = s.part; }
  refs.propIds = [...unique(list(refs.propIds, 8, "propIds"), "Prop")];
  const props = refs.propIds.map((p) => pin("prop", p));
  versions.props = Object.fromEntries(props.map((p) => [p.part.propId, p.version]));
  resolved.props = props.map((p) => p.part);
  const layers = { ...panel.layers };
  if (pick.characterId !== undefined) layers.character = { ...layers.character, characterId: refs.characterId, visible: Boolean(refs.characterId) };
  const next = { ...panel, layers, libraryRefs: { ...refs, versions, resolved } };
  if (refs.characterId) delete next.speakerIssue;
  return next;
}

export function attachPanels(library, episode, panelIndexes, pick) {
  const wanted = unique(list(panelIndexes, 24, "panelIndexes").map((n, i) => int(n, 1, 24, `panelIndexes[${i}]`)), "Panel");
  if (wanted.size === 0) throw fail("Choose at least one panel");
  for (const n of wanted) if (!episode.panels.some((p) => p.panelIndex === n)) throw fail(`Panel ${n} does not exist`, 404);
  const next = { ...episode, panels: episode.panels.map((p) => (wanted.has(p.panelIndex) ? attach(library, episode, p, pick) : p)) };
  return withCast(library, next, pick.characterId);
}

/** Adds the library character to the episode cast when it is not there yet. */
function withCast(library, episode, characterId) {
  if (!characterId || episode.characters.some((c) => c.characterId === characterId)) return episode;
  if (episode.characters.length >= 24) throw fail("The episode already has 24 characters", 409);
  const { characterId: cid, name, role, primaryHex, secondaryHex, outfit, voiceAnchor, lore } = findItem(library, "character", characterId);
  return { ...episode, characters: [...episode.characters, { characterId: cid, name, role, primaryHex, secondaryHex, outfit, voiceAnchor, lore }] };
}

/** What the user picked by hand is taken as the library has it now. */
function pickedBy(pick) {
  const picked = { character: pick.characterId !== undefined || pick.lookId !== undefined, scene: pick.sceneId !== undefined, prop: pick.propIds !== undefined };
  return (kind) => picked[kind];
}

const usesItem = (refs, kind, wanted) => (kind === "prop" ? refs.propIds.includes(wanted) : refs[ID_FIELD[kind]] === wanted);
const pinnedPart = (refs, kind, wanted) => (kind === "prop" ? refs.resolved.props.find((p) => p.propId === wanted) : refs.resolved[kind]);
const drawnKey = (kind, part) => canonical([part.lookId || "", drawnFields(kind, part)]);

function parseChange(library, rawChange) {
  const { kind } = obj(rawChange, "change");
  oneOf(kind, Object.keys(KINDS), "change.kind");
  if (rawChange.deleteId !== undefined) {
    const target = findItem(library, kind, rawChange.deleteId);
    if (!target) throw fail(`The library has no ${kind} '${String(rawChange.deleteId).slice(0, 64)}'`, 404);
    const swap = rawChange.replaceWith ? findItem(library, kind, rawChange.replaceWith) : null;
    if (rawChange.replaceWith && (!swap || swap === target)) throw fail("The replacement must be another item of the same kind", 400);
    return { kind, wanted: rawChange.deleteId, before: target, after: swap, remove: true };
  }
  const item = normalizeItem(kind, rawChange.item);
  const before = findItem(library, kind, itemId(kind, item));
  const same = before && canonical({ ...before, version: 0 }) === canonical({ ...item, version: 0 });
  return { kind, wanted: itemId(kind, item), before, after: { ...item, version: same ? before.version : (before?.version || 0) + 1 }, remove: false };
}

const lookAfter = (change, refs) => (change.kind !== "character" ? "" : change.remove ? "" : refs.lookId);

/** True when this change alters the drawing facts and the panel does not already carry the new ones. */
function redraws(change, refs, lookId) {
  const { kind, before, after, wanted } = change;
  const next = drawnKey(kind, resolve(kind, after, lookId));
  // Saving an item again without a change lists the panels an earlier save left behind or could not reach.
  const repeated = before?.version === after.version && itemId(kind, before) === itemId(kind, after);
  const hadLook = before && (!lookId || before.looks.some((l) => l.lookId === lookId));
  const changed = repeated || !hadLook || drawnKey(kind, resolve(kind, before, lookId)) !== next;
  return changed && drawnKey(kind, pinnedPart(refs, kind, wanted)) !== next;
}

/** Read-only: every panel whose drawing facts differ after the change, and what blocks the change. */
export function preview(library, episodes, rawChange) {
  const change = parseChange(library, rawChange);
  const panels = [], blockers = [];
  for (const ep of episodes.filter((e) => e.seriesSlug === library.seriesSlug).sort(byOrder)) {
    for (const p of ep.panels || []) {
      if (!p.libraryRefs || !usesItem(p.libraryRefs, change.kind, change.wanted)) continue;
      const row = { episodeId: ep.episodeId, episodeTitle: ep.title, panelIndex: p.panelIndex, published: ep.status === "published" };
      const lookId = lookAfter(change, p.libraryRefs);
      if (!change.after) blockers.push({ ...row, reason: "in_use" });
      else if (lookId && !change.after.looks.some((l) => l.lookId === lookId)) blockers.push({ ...row, reason: "look_in_use", lookId });
      else if (change.remove || redraws(change, p.libraryRefs, lookId)) panels.push(row);
    }
  }
  return { change, panels, blockers };
}

const swapIn = (change, refs) => {
  if (!change.remove) return {};
  if (change.kind === "prop") return { propIds: [...new Set(refs.propIds.map((p) => (p === change.wanted ? change.after.propId : p)))] };
  return change.kind === "character" ? { characterId: change.after.characterId, lookId: "" } : { sceneId: change.after.sceneId };
};

/** Library after a change. */
export function changeLibrary(library, change) {
  const field = KINDS[change.kind];
  const rest = library[field].filter((x) => itemId(change.kind, x) !== change.wanted);
  if (!change.remove && !change.before && rest.length >= LIBRARY_LIMITS[field]) throw fail(`The library already has ${rest.length} ${field}`, 413);
  const at = library[field].findIndex((x) => itemId(change.kind, x) === change.wanted);
  const items = change.remove ? rest : at < 0 ? [...rest, change.after] : library[field].map((x, i) => (i === at ? change.after : x));
  return { ...library, [field]: items };
}

/** Which previewed panels an apply will mark. Published episodes are never in the list. */
export function selectPanels(result, episodes, mode, fromEpisodeId) {
  oneOf(mode, APPLY_MODES, "mode");
  // Earlier panels would point at an item that is gone.
  if (mode === "from_episode" && result.change.remove) throw fail("A deleted item is replaced in every draft panel", 400);
  let allowed = result.panels.filter((p) => !p.published);
  if (mode === "from_episode") {
    const order = [...episodes].sort(byOrder).map((e) => e.episodeId);
    const first = order.indexOf(fromEpisodeId);
    if (first < 0) throw fail("Choose the first episode to change", 400);
    allowed = allowed.filter((p) => order.indexOf(p.episodeId) >= first);
  }
  return allowed;
}

/** Re-pins the chosen panels of one episode and marks them for redrawing. */
export function applyToEpisode(library, change, episode, panelIndexes, nowIso) {
  const chosen = new Set(panelIndexes);
  const changedId = change.remove ? itemId(change.kind, change.after) : change.wanted;
  const fresh = (kind, wanted) => kind === change.kind && wanted === changedId;
  let next = {
    ...episode,
    panels: episode.panels.map((p) => {
      if (!chosen.has(p.panelIndex)) return p;
      const before = clone(p.libraryRefs.versions);
      return { ...attach(library, episode, p, swapIn(change, p.libraryRefs), fresh), libraryStatus: "asset_changed", libraryChange: { from: before, at: nowIso } };
    }),
    // Same signal as an upstream option change: step 5 keeps its art and asks for a decision.
    stages: (episode.stages || []).map((s) => (s.step === 5 ? { ...s, status: "upstream_changed", upstreamSnapshot: s.upstreamSnapshot || s.selectedOptionId } : s))
  };
  if (change.remove && change.kind === "character") next = withCast(library, next, change.after.characterId);
  return next;
}

export function acknowledge(episode, panelIndexes) {
  const chosen = new Set(panelIndexes);
  return { ...episode, panels: episode.panels.map((p) => { if (!chosen.has(p.panelIndex)) return p; const { libraryStatus, libraryChange, ...rest } = p; return rest; }) };
}

export const findByName = (library, kind, name) => library[KINDS[kind]].find((x) => [x.name, ...(x.aliases || [])].some((n) => nameKey(n) === nameKey(name))) || null;
