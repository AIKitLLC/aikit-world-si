/**
 * canvas.v1: a free board for trying ideas beside the 7-step flow. The board never writes to an
 * episode by itself; commitCard builds the change and undoCommit reverses it. Pure functions only.
 */
import { assetUrl, canonical, clone, fail, id, int, list, num, obj, oneOf, sha256, str, unique } from "./guard.mjs";

export const CANVAS_LIMITS = Object.freeze({ cards: 500, edges: 1000, groups: 60, history: 40, commits: 100, alternates: 8, chain: 12 });
export const CARD_KINDS = Object.freeze(["note", "image", "panel", "scene3d"]);
export const CARD_STATES = Object.freeze(["ready", "planned", "proposed", "running", "failed"]);
export const EDGE_KINDS = Object.freeze(["link", "reference", "option"]);
const FAR = 200_000;
export const CARD_SIZE = Object.freeze({ w: 240, h: 200 });

const imageOrNone = (v, name) => (v ? assetUrl(v, name) : "");
const recipeOf = (raw, name) => {
  if (!raw) return undefined;
  obj(raw, name);
  return { prompt: str(raw.prompt, 1000, `${name}.prompt`), seed: int(raw.seed ?? 0, 0, 0xffffffff, `${name}.seed`), engine: str(raw.engine, 64, `${name}.engine`) };
};
const panelOf = (raw, name) => {
  obj(raw, name);
  if (JSON.stringify(raw).length > 900_000) throw fail(`${name} is too large`, 413);
  return clone(raw);
};
const DATA = {
  note: (d, at) => ({ text: str(d.text, 4000, `${at}.text`) }),
  image: (d, at) => ({ assetUrl: imageOrNone(d.assetUrl, `${at}.assetUrl`), alt: str(d.alt, 300, `${at}.alt`), recipe: recipeOf(d.recipe, `${at}.recipe`) }),
  panel: (d, at) => ({ episodeId: id(d.episodeId, `${at}.episodeId`), panelIndex: int(d.panelIndex, 1, 24, `${at}.panelIndex`), panel: panelOf(d.panel, `${at}.panel`), altId: str(d.altId, 64, `${at}.altId`), recipe: recipeOf(d.recipe, `${at}.recipe`) }),
  scene3d: (d, at) => ({ episodeId: id(d.episodeId, `${at}.episodeId`), assetUrl: imageOrNone(d.assetUrl, `${at}.assetUrl`), note: str(d.note, 1000, `${at}.note`) })
};

function card(raw, i) {
  const at = `cards[${i}]`;
  obj(raw, at);
  const kind = oneOf(raw.kind, CARD_KINDS, `${at}.kind`);
  return {
    cardId: id(raw.cardId, `${at}.cardId`), kind, title: str(raw.title, 160, `${at}.title`),
    x: num(raw.x, -FAR, FAR, `${at}.x`), y: num(raw.y, -FAR, FAR, `${at}.y`),
    w: num(raw.w ?? CARD_SIZE.w, 80, 1200, `${at}.w`), h: num(raw.h ?? CARD_SIZE.h, 60, 1200, `${at}.h`),
    status: oneOf(raw.status ?? "ready", CARD_STATES, `${at}.status`), data: DATA[kind](obj(raw.data ?? {}, `${at}.data`), `${at}.data`),
    history: list(raw.history, CANVAS_LIMITS.history, `${at}.history`).map((h, j) => ({
      at: str(obj(h, `${at}.history[${j}]`).at, 40, `${at}.history[${j}].at`), action: str(h.action, 60, `${at}.history[${j}].action`), detail: str(h.detail, 300, `${at}.history[${j}].detail`)
    }))
  };
}

export function normalizeCanvas(raw) {
  obj(raw, "canvas");
  const cards = list(raw.cards, CANVAS_LIMITS.cards, "cards").map(card);
  const ids = unique(cards.map((c) => c.cardId), "Card");
  const known = (v, name) => { if (!ids.has(v)) throw fail(`${name} points at unknown card '${String(v).slice(0, 40)}'`); return v; };
  const edges = list(raw.edges, CANVAS_LIMITS.edges, "edges").map((e, i) => {
    obj(e, `edges[${i}]`);
    if (e.from === e.to) throw fail(`edges[${i}] connects a card to itself`);
    return { edgeId: id(e.edgeId, `edges[${i}].edgeId`), from: known(e.from, `edges[${i}].from`), to: known(e.to, `edges[${i}].to`), kind: oneOf(e.kind ?? "link", EDGE_KINDS, `edges[${i}].kind`) };
  });
  unique(edges.map((e) => e.edgeId), "Edge");
  const groups = list(raw.groups, CANVAS_LIMITS.groups, "groups").map((g, i) => ({
    groupId: id(obj(g, `groups[${i}]`).groupId, `groups[${i}].groupId`), title: str(g.title, 120, `groups[${i}].title`),
    cardIds: [...unique(list(g.cardIds, CANVAS_LIMITS.cards, `groups[${i}].cardIds`).map((c) => known(c, `groups[${i}]`)), "Grouped card")]
  }));
  unique(groups.map((g) => g.groupId), "Group");
  const v = obj(raw.view ?? { x: 0, y: 0, zoom: 1 }, "view");
  return {
    schema: "canvas.v1", canvasId: id(raw.canvasId, "canvasId"), seriesSlug: id(raw.seriesSlug ?? "my-series", "seriesSlug"), title: str(raw.title, 160, "title"),
    cards, edges, groups, view: { x: num(v.x, -FAR * 4, FAR * 4, "view.x"), y: num(v.y, -FAR * 4, FAR * 4, "view.y"), zoom: num(v.zoom, 0.1, 4, "view.zoom") }
  };
}

export const emptyCanvas = (canvasId, seriesSlug, title = "") => ({ ...normalizeCanvas({ canvasId, seriesSlug, title }), revision: 0, commits: [] });

const event = (nowIso, action, detail = "") => ({ at: nowIso, action, detail });
export const logged = (c, nowIso, action, detail) => ({ ...c, history: [...c.history, event(nowIso, action, detail)].slice(-CANVAS_LIMITS.history) });

const bare = (panel) => { const { alternates, ...rest } = clone(panel); return rest; };

/** An episode as cards: one per panel, its kept versions below it, and the step 5 options in a row on top. */
export function episodeCards(ep, nowIso, origin = { x: 0, y: 0 }) {
  const stepX = CARD_SIZE.w + 40, stepY = CARD_SIZE.h + 60;
  const cards = [], edges = [];
  const add = (cardId, kind, title, col, row, data, history) => {
    cards.push({ cardId, kind, title, x: origin.x + col * stepX, y: origin.y + row * stepY, ...CARD_SIZE, status: "ready", data, history: [event(nowIso, history, ep.episodeId)] });
    return cardId;
  };
  const key = ep.episodeId.slice(0, 40).replace(/[^A-Za-z0-9._-]/g, "-");
  const stage = (ep.stages || []).find((s) => s.step === 5);
  (stage?.options || []).slice(0, 8).forEach((o, i) => add(`${key}-o${i + 1}`, "note", o.label || o.optionId, i, 0, { text: `${o.optionId === stage.selectedOptionId ? "✓ " : ""}${o.summary || o.label || ""}` }, "option"));
  ep.panels.forEach((p, i) => {
    const row = 1 + Math.floor(i / 6) * 2;
    const main = add(`${key}-p${p.panelIndex}`, "panel", p.title || `Panel ${p.panelIndex}`, i % 6, row, { episodeId: ep.episodeId, panelIndex: p.panelIndex, panel: bare(p), altId: "" }, "opened");
    (p.alternates || []).forEach((a, j) => {
      const alt = add(`${key}-p${p.panelIndex}-v${j + 1}`, "panel", a.label, i % 6, row + 1, { episodeId: ep.episodeId, panelIndex: p.panelIndex, panel: bare(a.panel), altId: a.altId }, "kept version");
      cards[cards.length - 1].x += j * 24; cards[cards.length - 1].y += j * 24;
      edges.push({ edgeId: `e-${alt}`, from: main, to: alt, kind: "option" });
    });
  });
  return { cards, edges };
}

function panelFromCard(c, old, layer) {
  if (c.kind === "panel") return { ...bare(c.data.panel), panelIndex: old.panelIndex };
  if (c.kind === "note") return { ...bare(old), description: str(c.data.text, 800, "The note", { required: true }) };
  if (!c.data.assetUrl) throw fail("This card has no picture yet", 409);
  const key = oneOf(layer ?? "background", ["background", "character", "prop", "fx"], "layer");
  const panel = bare(old);
  return { ...panel, layers: { ...panel.layers, [key]: { ...panel.layers?.[key], visible: true, kind: "raster", assetUrl: c.data.assetUrl } } };
}

/** The panel before and after, with a token that ties a commit to this exact preview. */
export async function previewCommit(ep, c, panelIndex, layer) {
  if (!["ready"].includes(c.status)) throw fail("Only a finished card can go into an episode", 409);
  const old = ep.panels.find((p) => p.panelIndex === panelIndex);
  if (!old) throw fail(`Panel ${panelIndex} does not exist`, 404);
  const after = panelFromCard(c, old, layer);
  if (canonical(bare(old)) === canonical(after)) throw fail("The card and the panel are already the same", 409);
  return { before: bare(old), after, token: await sha256(canonical([ep.episodeId, old, after])) };
}

export async function commitCard(ep, c, { panelIndex, layer, token, nowIso }) {
  const p = await previewCommit(ep, c, panelIndex, layer);
  if (p.token !== token) throw fail("The panel or the card changed after the preview. Look at the preview again.", 409);
  const old = ep.panels.find((x) => x.panelIndex === panelIndex);
  const kept = old.alternates || [];
  if (kept.length >= CANVAS_LIMITS.alternates) throw fail(`Panel ${panelIndex} already keeps ${kept.length} versions. Remove one first.`, 409);
  const mark = (await sha256(canonical([token, nowIso]))).slice(0, 12);
  const next = { ...p.after, alternates: [...kept, { altId: `alt-${mark}`, label: `Version ${kept.length + 1}`, savedAt: nowIso, panel: p.before }] };
  return {
    episode: { ...ep, panels: ep.panels.map((x) => (x.panelIndex === panelIndex ? next : x)) },
    commit: { commitId: `cm-${mark}`, episodeId: ep.episodeId, panelIndex, cardId: c.cardId, at: nowIso, before: clone(old), afterHash: await sha256(canonical(next)), undone: false }
  };
}

export async function undoCommit(ep, commit) {
  if (commit.undone) throw fail("This change was already undone", 409);
  const now = ep.panels.find((p) => p.panelIndex === commit.panelIndex);
  if (!now || await sha256(canonical(now)) !== commit.afterHash) {
    throw fail("The panel was edited after this change, so it cannot be undone automatically. The old version is still kept with the panel.", 409);
  }
  return { ...ep, panels: ep.panels.map((p) => (p === now ? clone(commit.before) : p)) };
}

export function dropAlternate(ep, panelIndex, altId) {
  return { ...ep, panels: ep.panels.map((p) => (p.panelIndex === panelIndex ? { ...p, alternates: (p.alternates || []).filter((a) => a.altId !== altId) } : p)) };
}

/** Cards that describe variants of a card. They wait as "planned" until the user runs them. */
export function planVariants(source, { count = 3, prompt = "", engine = "", seeds, taken, nowIso }) {
  int(count, 1, 6, "count");
  const recipe = source.data.recipe || {};
  const base = str(prompt, 1000, "prompt") || recipe.prompt || source.data.panel?.description || source.data.text || source.title;
  const cards = [], edges = [];
  for (let i = 0; i < count; i++) {
    let n = i + 1;
    while (taken.has(`${source.cardId.slice(0, 50)}-r${n}`)) n++;
    const cardId = `${source.cardId.slice(0, 50)}-r${n}`;
    taken.add(cardId);
    cards.push({
      cardId, kind: "image", title: `${source.title || source.cardId} · ${n}`.slice(0, 160), x: source.x + source.w + 60, y: source.y + i * (CARD_SIZE.h + 24), ...CARD_SIZE,
      status: "planned", data: { assetUrl: "", alt: "", recipe: { prompt: base.slice(0, 1000), seed: seeds[i] >>> 0, engine } }, history: [event(nowIso, "planned", `from ${source.cardId}`)]
    });
    edges.push({ edgeId: `e-${cardId}`.slice(0, 64), from: source.cardId, to: cardId, kind: "reference" });
  }
  return { cards, edges };
}

export function chainPrompt(request) {
  return {
    system: "You plan picture experiments for a comic. Reply with one JSON object only.",
    user: [
      `Request: ${str(request, 1000, "request", { required: true })}`,
      `Return {"steps":[{"title":"","kind":"note|image","prompt":"","from":[0]}]} with 1 to ${CANVAS_LIMITS.chain} steps. "from" lists earlier step numbers used as references.`
    ].join("\n")
  };
}

/** Assistant plan as "proposed" cards. Bad references are refused, not guessed. */
export function parseChain(reply, { origin, prefix, engine = "", seed = 1, nowIso }) {
  const s = String(reply ?? "");
  let steps = null;
  try { steps = JSON.parse(s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1)).steps; } catch { /* reported below */ }
  if (!Array.isArray(steps) || steps.length === 0) throw fail("The assistant did not return a plan", 422);
  if (steps.length > CANVAS_LIMITS.chain) throw fail(`The plan has ${steps.length} steps; the limit is ${CANVAS_LIMITS.chain}`, 422);
  const cards = [], edges = [];
  steps.forEach((raw, i) => {
    const at = `steps[${i}]`;
    obj(raw, at);
    const kind = oneOf(raw.kind, ["note", "image"], `${at}.kind`);
    const prompt = str(raw.prompt, 1000, `${at}.prompt`, { required: true });
    cards.push({
      cardId: `${prefix}-${i + 1}`, kind, title: str(raw.title, 160, `${at}.title`) || `Step ${i + 1}`, x: origin.x + i * (CARD_SIZE.w + 60), y: origin.y, ...CARD_SIZE, status: "proposed",
      data: kind === "note" ? { text: prompt } : { assetUrl: "", alt: "", recipe: { prompt, seed: (seed + i) >>> 0, engine } }, history: [event(nowIso, "proposed")]
    });
    for (const f of list(raw.from, CANVAS_LIMITS.chain, `${at}.from`)) {
      edges.push({ edgeId: `e-${prefix}-${i + 1}-${int(f, 0, i - 1, `${at}.from`)}`, from: `${prefix}-${f + 1}`, to: `${prefix}-${i + 1}`, kind: "reference" });
    }
  });
  return { cards, edges };
}
