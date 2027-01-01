/** Idea canvas tab, drawn with the AGUL board. Nothing here changes an episode until a commit is confirmed. */
import * as canvas from "../studio_core/canvas_doc.mjs";
import { createBoard } from "../vendor/agul-canvas.js";
import { canvasActions, KIND, now } from "./canvas_actions.mjs";
import { canvasSide, renderCard } from "./canvas_side.mjs";
import { api, busy, button, el, episodesOf, fill, host, pickFile, select, storePicture, T, toast } from "./kit.mjs";

const SAVE_MS = 700;
const UNDO_STEPS = 60;

export function canvasTab(root, { seriesSlug, close }) {
  let doc = null;
  let board = null;
  let timer = 0;
  let saving = Promise.resolve();
  let stopped = false;
  const undo = [];
  const side = el("aside", { class: "card pw-inspect", "aria-live": "polite" });
  const saved = el("span", { class: "tiny", role: "status" });
  const cardOf = (cardId) => doc.cards.find((c) => c.cardId === cardId);
  const adopt = (next) => { doc = next; show(); };
  const selection = () => board.getSelection().map(cardOf).filter(Boolean);

  // --- Saving ---

  function saveSoon() {
    saved.textContent = T("Saving…");
    clearTimeout(timer);
    timer = setTimeout(() => void saveNow().catch((err) => { saved.textContent = T("Not saved"); toast(T(err.message), true); }), SAVE_MS);
  }
  /** One save at a time, always of the newest document. */
  function saveNow() {
    clearTimeout(timer);
    timer = 0;
    saving = saving.catch(() => {}).then(async () => {
      const { commits, revision, updatedAt, ...body } = doc;
      const r = await api("PUT", `canvases/${doc.canvasId}`, { canvas: body, revision });
      doc.revision = r.canvas.revision;
      if (!stopped) saved.textContent = T("Saved");
    });
    return saving;
  }
  const settle = () => (timer ? saveNow() : saving);

  /** Every edit goes through here, so it can be undone and is saved. */
  function change(next, keepUndo = true) {
    if (keepUndo) { undo.push({ cards: doc.cards, edges: doc.edges, groups: doc.groups }); if (undo.length > UNDO_STEPS) undo.shift(); }
    doc = { ...doc, ...next };
    show();
    saveSoon();
  }
  const setCard = (cardId, patch, keepUndo) => change({ cards: doc.cards.map((c) => (c.cardId === cardId ? { ...c, ...patch } : c)) }, keepUndo);
  const add = (cards, edges = []) => change({ cards: [...doc.cards, ...cards], edges: [...doc.edges, ...edges] });

  const shown = new WeakMap();
  function show() {
    // The board redraws a card only when its object is new, so unchanged cards keep theirs.
    const cards = doc.cards.map((c) => {
      if (!shown.has(c)) shown.set(c, { id: c.cardId, label: `${KIND[c.kind]()}: ${c.title || c.data.text?.slice(0, 60) || ""}`, x: c.x, y: c.y, w: c.w, h: c.h, card: c });
      return shown.get(c);
    });
    board.setData({ cards, edges: doc.edges.map((e) => ({ id: e.edgeId, from: e.from, to: e.to, kind: e.kind })), groups: doc.groups.map((g) => ({ id: g.groupId, title: g.title, cardIds: g.cardIds })) });
    inspect();
  }

  // --- Adding ---

  const freshId = (prefix) => `${prefix}-${crypto.randomUUID().slice(0, 13)}`;
  function centre() {
    const v = board.getView(), r = board.element;
    return { x: Math.round((r.clientWidth / 2 - v.x) / v.zoom - 120), y: Math.round((r.clientHeight / 2 - v.y) / v.zoom - 100) };
  }
  const make = (kind, title, data) => ({ cardId: freshId(kind), kind, title, ...centre(), ...canvas.CARD_SIZE, status: "ready", data, history: [{ at: now(), action: "created", detail: "" }] });
  function addOne(card) { add([card]); board.select([card.cardId], true); }

  async function addPicture() {
    const f = await pickFile("image/png,image/jpeg,image/webp");
    if (f) addOne(make("image", f.name.slice(0, 160), { assetUrl: await storePicture(f), alt: "" }));
  }

  function openEpisode(epId) {
    const ep = host().getEpisodes().find((e) => e.episodeId === epId);
    if (!ep) return;
    const right = doc.cards.reduce((x, c) => Math.max(x, c.x + c.w + 80), 0);
    const made = canvas.episodeCards(ep, now(), { x: right, y: 0 });
    // Opening the same episode again gives new cards beside the old ones.
    const taken = new Set(doc.cards.map((c) => c.cardId));
    const names = new Map(made.cards.map((c) => [c.cardId, taken.has(c.cardId) ? freshId("panel") : c.cardId]));
    add(made.cards.map((c) => ({ ...c, cardId: names.get(c.cardId) })), made.edges.map((e) => ({ ...e, edgeId: freshId("e"), from: names.get(e.from), to: names.get(e.to) })));
    board.fit();
  }

  function connect(from, to) {
    if (doc.edges.some((e) => e.from === from && e.to === to)) return;
    change({ edges: [...doc.edges, { edgeId: freshId("e"), from, to, kind: "link" }] });
  }
  function remove(ids) {
    const gone = new Set(ids);
    change({
      cards: doc.cards.filter((c) => !gone.has(c.cardId)), edges: doc.edges.filter((e) => !gone.has(e.from) && !gone.has(e.to)),
      groups: doc.groups.map((g) => ({ ...g, cardIds: g.cardIds.filter((c) => !gone.has(c)) })).filter((g) => g.cardIds.length)
    });
  }
  function group() {
    const ids = board.getSelection();
    if (ids.length < 2) return toast(T("Choose at least two cards. Hold Shift to choose more."));
    const inside = doc.groups.find((g) => ids.every((x) => g.cardIds.includes(x)));
    if (inside) return change({ groups: doc.groups.filter((g) => g !== inside) });
    return change({ groups: [...doc.groups, { groupId: freshId("g"), title: T("Group {n}", { n: doc.groups.length + 1 }), cardIds: [...ids] }] });
  }
  function undoEdit() {
    const last = undo.pop();
    if (last) change(last, false); else toast(T("Nothing to undo."));
  }

  const ctx = {
    seriesSlug, close, cardOf, settle, setCard, add, remove, adopt, selection, centre, freshId,
    get doc() { return doc; }, get board() { return board; }, get stopped() { return stopped; }
  };
  const actions = canvasActions(ctx);
  const inspect = canvasSide(side, ctx, actions);

  // --- Shell ---

  async function openCanvas(canvasId) {
    try { doc = (await api("GET", `canvases/${canvasId}`)).canvas; } catch (err) { if (err.status !== 404) throw err; doc = canvas.emptyCanvas(canvasId, seriesSlug); }
    undo.length = 0;
    // Drawing stops with the page, so a card still marked as running was interrupted.
    doc = { ...doc, cards: doc.cards.map((c) => (c.status === "running" ? { ...canvas.logged(c, now(), "interrupted", ""), status: "failed" } : c)) };
    const eps = episodesOf(seriesSlug);
    const { canvasIds } = await api("GET", "canvases");
    const mine = [...new Set([canvasId, ...canvasIds.filter((x) => x.startsWith(`${seriesSlug.slice(0, 40)}-board`))])];
    const pickEp = select("", [["", T("Open an episode here")], ...eps.map((e) => [e.episodeId, e.title])], { "aria-label": T("Open an episode here"), onchange: (e) => { openEpisode(e.target.value); e.target.value = ""; } });
    const mode = select("auto", [["auto", T("Fit to screen size")], ["board", T("Board")], ["list", T("List")]], { "aria-label": T("View"), onchange: (e) => board.setMode(e.target.value) });
    const stage = el("div", { class: "pw-stage" });
    board?.destroy();
    fill(root, el("div", { class: "row pw-tools", role: "toolbar", "aria-label": T("Canvas") },
      select(canvasId, mine.map((x) => [x, x]), { "aria-label": T("Canvas"), onchange: (e) => { const next = e.target.value; void busy(null, async () => { await settle(); await openCanvas(next); }); } }),
      button(T("New canvas"), (e) => busy(e, async () => { await settle(); await openCanvas(`${seriesSlug.slice(0, 40)}-board-${Date.now().toString(36)}`); })),
      button(T("Note"), () => addOne(make("note", "", { text: "" }))), button(T("Picture"), (e) => busy(e, addPicture)),
      button(T("3D scene"), () => { const ep = host().getActiveEpisode() || eps[0]; if (ep) addOne(make("scene3d", ep.title, { episodeId: ep.episodeId, note: "" })); }), eps.length > 0 && pickEp,
      button(T("Group"), group), button(T("Undo"), undoEdit), button(T("Ask the assistant"), (e) => busy(e, actions.assistant)),
      button("−", () => board.zoomBy(0.8), "", T("Zoom out")), button("+", () => board.zoomBy(1.25), "", T("Zoom in")), button(T("Show all"), () => board.fit()), mode, saved),
    el("div", { class: "pw-canvas" }, stage, side));
    board = createBoard(stage, {
      label: T("Canvas"), view: doc.view, renderCard, onSelect: inspect, onConnect: connect, onDelete: remove,
      onOpen: () => side.querySelector("input,textarea")?.focus(), onView: (view) => { doc = { ...doc, view }; saveSoon(); },
      onMove: (moved) => { const at = new Map(moved.map((m) => [m.id, m])); change({ cards: doc.cards.map((c) => { const m = at.get(c.cardId); return m ? { ...c, x: m.x, y: m.y } : c; }) }); },
      say: { connecting: (label) => T("Connecting from {label}. Choose another card.", { label }), cancelled: T("Connecting cancelled."), connected: (labels) => T("Connected to {labels}", { labels: labels.join(", ") }) }
    });
    show();
  }

  root.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key === "z" && !e.target.closest("input,textarea")) { e.preventDefault(); undoEdit(); } });
  void busy(null, () => openCanvas(`${seriesSlug.slice(0, 40)}-board`));
  return () => { stopped = true; if (timer) void saveNow().catch((err) => toast(T(err.message), true)); board?.destroy(); };
}
