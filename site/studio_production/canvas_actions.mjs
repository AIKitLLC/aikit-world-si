/** What a canvas card can do: go into an episode, be drawn, be varied. Each step that costs or changes something asks first. */
import * as canvas from "../studio_core/canvas_doc.mjs";
import { api, area, askText, confirmBox, drawPicture, el, episodesOf, field, input, panelImage, pictureEngine, savePictureEngine, select, T, textEngine, toast } from "./kit.mjs";

export const KIND = { note: () => T("Note"), image: () => T("Picture"), panel: () => T("Panel"), scene3d: () => T("3D scene") };
export const STATE = { planned: () => T("Waiting for your go-ahead"), proposed: () => T("Suggested by the assistant"), running: () => T("Drawing…"), failed: () => T("Failed") };
export const now = () => new Date().toISOString();

export function canvasActions(ctx) {
  async function commit(c) {
    const eps = episodesOf(ctx.seriesSlug);
    if (!eps.length) throw new Error("This series has no episodes yet.");
    const ep = select(c.data.episodeId, eps.map((e) => [e.episodeId, e.title]));
    const index = input(c.data.panelIndex || 1, { type: "number", min: 1, max: 24, class: "pw-num" });
    const layer = select("background", [["background", T("Background")], ["character", T("Character")], ["prop", T("Prop")], ["fx", T("Effects")]]);
    if (!await confirmBox(T("Put this card into an episode"), el("div", {}, field(T("Episode"), ep), field(T("Panel"), index), (c.kind === "image" || c.kind === "scene3d") && field(T("Layer"), layer)), T("Compare"))) return;
    await ctx.settle();
    const target = { cardId: c.cardId, episodeId: ep.value, panelIndex: Number(index.value), layer: layer.value };
    const p = await api("POST", `canvases/${ctx.doc.canvasId}/preview`, target);
    const episode = eps.find((e) => e.episodeId === ep.value);
    const shot = (label, panel) => el("figure", {}, el("figcaption", {}, label), panelImage(episode, panel, label), el("p", { class: "tiny" }, panel.description));
    if (!await confirmBox(T("Change panel {n} of {title}?", { n: target.panelIndex, title: episode.title }),
      el("div", {}, el("div", { class: "grid-2" }, shot(T("Before"), p.before), shot(T("After"), p.after)), el("p", { class: "muted" }, T("Only this panel changes. The old version is kept with it."))), T("Put it in"))) return;
    ctx.adopt((await api("POST", `canvases/${ctx.doc.canvasId}/commit`, { ...target, token: p.token })).canvas);
    toast(T("Panel {n} was changed.", { n: target.panelIndex }));
  }
  async function undoCommit(m) {
    await ctx.settle();
    ctx.adopt((await api("POST", `canvases/${ctx.doc.canvasId}/undo`, { commitId: m.commitId })).canvas);
    toast(T("The panel is back to its old version."));
  }

  async function engineBox(cards) {
    const e = pictureEngine();
    const url = input(e.url, { type: "url", placeholder: "http://127.0.0.1:8000" }), model = input(e.model);
    const refs = cards.reduce((n, c) => n + referencesOf(c).length, 0);
    const ok = await confirmBox(T("Draw {n} pictures?", { n: cards.length }), el("div", {},
      el("p", {}, T("The prompts and {n} reference pictures go to this engine. It may charge for them.", { n: refs })),
      field(T("Picture engine address (OpenAI-compatible)"), url), field(T("Model"), model),
      el("ul", { class: "pw-list pw-scroll" }, cards.map((c) => el("li", {}, c.data.recipe.prompt)))), T("Draw"));
    if (ok) savePictureEngine({ url: url.value.trim(), model: model.value.trim() });
    return ok;
  }
  const sourcesOf = (c) => ctx.doc.edges.filter((e) => e.to === c.cardId && e.kind === "reference").map((e) => ctx.cardOf(e.from)).filter(Boolean);
  const pictureOf = (c) => c.data.assetUrl || Object.values(c.data.panel?.layers || {}).find((l) => l?.assetUrl)?.assetUrl || "";
  const referencesOf = (c) => sourcesOf(c).map(pictureOf).filter(Boolean);

  async function run(cards) {
    const todo = cards.filter((c) => c.kind === "image" && c.status !== "ready" && c.status !== "running");
    if (!todo.length || !await engineBox(todo)) return;
    for (const { cardId } of todo) {
      if (ctx.stopped) return;
      const c = ctx.cardOf(cardId);
      if (!c) continue;
      ctx.setCard(cardId, { status: "running" }, false);
      let patch;
      try {
        const assetUrl = await drawPicture({ ...c.data.recipe, references: referencesOf(c) });
        const { model } = pictureEngine();
        patch = { status: "ready", data: { ...c.data, assetUrl, recipe: { ...c.data.recipe, engine: model.slice(0, 64) } }, history: canvas.logged(c, now(), "drawn", `${model} · seed ${c.data.recipe.seed}`.slice(0, 300)).history };
      } catch (err) {
        patch = { status: "failed", history: canvas.logged(c, now(), "failed", String(err.message).slice(0, 300)).history };
      }
      if (ctx.cardOf(cardId)) ctx.setCard(cardId, patch, false);
    }
  }

  function variants(c) {
    const seeds = [...crypto.getRandomValues(new Uint32Array(3))];
    const made = canvas.planVariants(c, { count: 3, seeds, taken: new Set(ctx.doc.cards.map((x) => x.cardId)), nowIso: now() });
    ctx.add(made.cards, made.edges);
  }

  async function assistant() {
    const ask = area("", { rows: 4 });
    if (!await confirmBox(T("Ask the assistant for a plan"), el("div", {}, field(T("What do you want to try?"), ask), el("p", { class: "tiny" }, T("The idea will be sent to: {engine}", { engine: textEngine() }))), T("Send"))) return;
    const reply = await askText(canvas.chainPrompt(ask.value), 1500);
    const made = canvas.parseChain(reply.text, { origin: ctx.centre(), prefix: ctx.freshId("plan"), seed: crypto.getRandomValues(new Uint32Array(1))[0], nowIso: now() });
    ctx.add(made.cards, made.edges);
    toast(T("The plan is on the canvas. Nothing runs until you say so."));
  }

  return { commit, undoCommit, run, variants, assistant, sourcesOf };
}
