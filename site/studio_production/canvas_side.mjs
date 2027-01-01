/** Side panel of the canvas: the chosen card, or what is waiting and what was changed. */
import { KIND, STATE } from "./canvas_actions.mjs";
import { area, busy, button, el, field, fill, host, input, panelImage, pickFile, storePicture, T, toast } from "./kit.mjs";

/** Fills one board card. */
export function renderCard({ card: c }, node) {
  const { data } = c;
  const ep = c.kind === "panel" ? host().getEpisodes().find((e) => e.episodeId === data.episodeId) : null;
  const picture = data.assetUrl ? el("img", { class: "pw-shot", src: data.assetUrl, alt: data.alt || "", loading: "lazy", draggable: "false" }) : ep ? panelImage(ep, data.panel, "") : null;
  node.append(el("div", { class: "pw-card-head" }, el("span", { class: "pill" }, c.kind === "panel" ? T("Panel {n}", { n: data.panelIndex }) : KIND[c.kind]()), " ", c.title),
    ...[STATE[c.status] && el("p", { class: `pill ${c.status === "failed" ? "pill-err" : "pill-warn"}` }, STATE[c.status]()), picture, (data.text || data.note || (!picture && data.recipe?.prompt)) && el("p", { class: "pw-card-text" }, data.text || data.note || data.recipe.prompt)].filter(Boolean));
}

/** Returns inspect(), which redraws the panel for the current selection. */
export function canvasSide(side, ctx, actions) {
  function inspect() {
    const chosen = ctx.selection();
    const waiting = ctx.doc.cards.filter((c) => c.kind === "image" && ["planned", "proposed", "failed"].includes(c.status));
    if (chosen.length === 1) { fill(side, ...inspectCard(chosen[0])); return; }
    fill(side, el("h3", {}, chosen.length ? T("{n} cards chosen", { n: chosen.length }) : T("Canvas")),
      el("p", { class: "tiny" }, T("Arrows move between cards, Alt+arrows move a card, C connects, Enter opens, Delete removes.")),
      waiting.length > 0 && button(T("Draw the {n} waiting cards", { n: waiting.length }), (e) => busy(e, () => actions.run(waiting)), "btn-primary"),
      el("h4", {}, T("Changes made to episodes")),
      ctx.doc.commits.length ? el("ul", { class: "pw-list" }, [...ctx.doc.commits].reverse().map((m) => el("li", {}, `${m.episodeId} · ${T("Panel {n}", { n: m.panelIndex })} · ${new Date(m.at).toLocaleString()} `,
        m.undone ? el("span", { class: "pill" }, T("undone")) : button(T("Undo"), (e) => busy(e, () => actions.undoCommit(m)))))) : el("p", { class: "muted" }, T("Nothing here yet.")));
  }

  function cardButtons(c) {
    const { data } = c;
    return el("div", { class: "row" },
        c.status === "ready" && (c.kind !== "scene3d" || data.assetUrl) && button(T("Put into an episode"), (e) => busy(e, () => actions.commit(c)), "btn-primary"),
        c.kind === "image" && c.status !== "ready" && c.status !== "running" && button(T("Draw this card"), (e) => busy(e, () => actions.run([c])), "btn-primary"),
        c.kind === "scene3d" && button(T("Open the 3D scene"), async () => { if (await ctx.close()) host().openEpisode(data.episodeId, 5); }),
        c.kind === "scene3d" && button(T("Add a snapshot"), (e) => busy(e, async () => { const f = await pickFile("image/png,image/jpeg,image/webp"); if (f) ctx.setCard(c.cardId, { data: { ...data, assetUrl: await storePicture(f) } }); })),
        c.status === "ready" && button(T("Plan 3 variants"), () => actions.variants(c)),
        button(T("Connect"), () => { ctx.board.startConnect(c.cardId); toast(T("Now choose the other card.")); }), button(T("Remove"), () => ctx.remove([c.cardId]), "btn-danger"));
  }

  function inspectCard(c) {
    const typed = (key, control, get) => { control.addEventListener("change", () => ctx.setCard(c.cardId, get(control.value))); return field(key, control); };
    const { data } = c;
    const sources = actions.sourcesOf(c);
    return [
      el("h3", {}, KIND[c.kind]()),
      typed(T("Title"), input(c.title), (title) => ({ title })),
      c.kind === "note" && typed(T("Text"), area(data.text, { rows: 6 }), (text) => ({ data: { ...data, text } })),
      c.kind === "scene3d" && typed(T("Note"), area(data.note), (note) => ({ data: { ...data, note } })),
      data.recipe && typed(T("Prompt"), area(data.recipe.prompt), (prompt) => ({ data: { ...data, recipe: { ...data.recipe, prompt } } })),
      sources.length > 0 && el("p", { class: "tiny" }, T("Made from: {names}", { names: sources.map((s) => s.title || s.cardId).join(", ") })),
      cardButtons(c),
      c.history.length > 0 && el("details", {}, el("summary", {}, T("History")), el("ol", { class: "pw-list" }, c.history.map((h) => el("li", { class: "tiny" }, `${new Date(h.at).toLocaleString()} · ${T(h.action)} ${h.detail}`))))
    ].filter(Boolean);
  }

  return inspect;
}
