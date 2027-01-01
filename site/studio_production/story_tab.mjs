/** Branching story tab: outline, segment scripts, check, play-test and export. */
import { slugify } from "../studio_core/guard.mjs";
import * as story from "../studio_core/story_graph.mjs";
import { api, area, askText, busy, button, check, confirmBox, download, el, field, fill, host, input, pickFile, select, T, textEngine, toast, words } from "./kit.mjs";
import { COMPARE, play, showReport } from "./story_play.mjs";

const CHANGE = () => [["add", T("add")], ["set", T("set to")]];
const blankWords = () => ({ vi: "", en: "" });

async function startPage(root, seriesSlug, open) {
  const { graphIds } = await api("GET", "story-graphs");
  const saved = (await Promise.all(graphIds.map((g) => api("GET", `story-graphs/${g}`).catch(() => null)))).filter((g) => g?.graph.seriesSlug === seriesSlug);
  const idea = area("", { rows: 4, placeholder: T("A lost child must cross a bridge at night…") });
  const segments = input(7, { type: "number", min: 2, max: 40 }), endings = input(2, { type: "number", min: 1, max: 10 });
  fill(root, el("div", { class: "pw-cols" },
    el("section", { class: "card" }, el("h2", {}, T("New branching story")),
      el("p", { class: "muted" }, T("Readers choose where the story goes. The options A/B/C in the 7 steps are your own drafts, not reader choices.")),
      field(T("Idea"), idea), el("div", { class: "grid-2" }, field(T("Segments"), segments), field(T("Endings"), endings)),
      el("div", { class: "row" },
        button(T("Outline with AI"), (e) => busy(e, async () => {
          const p = story.outlinePrompt(idea.value, { segments: Number(segments.value), endings: Number(endings.value) });
          if (!await confirmBox(T("Send the text to the AI engine?"), el("p", {}, T("The idea will be sent to: {engine}", { engine: textEngine() })), T("Send"))) return;
          const made = story.parseGraphReply((await askText(p)).text);
          open({ ...made, seriesSlug, graphId: `${slugify(made.title.vi || made.title.en, "story")}-${Date.now().toString(36)}` }, 0);
        }), "btn-primary"),
        button(T("Open the sample"), () => open({ ...story.sampleGraph(seriesSlug), graphId: `lantern-bridge-${Date.now().toString(36)}` }, 0)),
        button(T("Start empty"), () => open(story.normalizeGraph({ graphId: `story-${Date.now().toString(36)}`, seriesSlug, start: "s1", segments: [{ id: "s1" }] }), 0)),
        button(T("Open a file"), (e) => busy(e, async () => { const f = await pickFile(".json,application/json"); if (f) open({ ...story.normalizeGraph(JSON.parse(await f.text())), seriesSlug }, 0); })))),
    el("section", { class: "card" }, el("h2", {}, T("Saved stories")),
      saved.length ? el("ul", { class: "pw-list" }, saved.map((s) => el("li", {}, button(words(s.graph.title) || s.graph.graphId, () => open(s.graph, s.revision)), " ", el("span", { class: "tiny" }, T("{n} segments", { n: s.graph.segments.length })))))
        : el("p", { class: "muted" }, T("Nothing here yet.")))));
}

export function storyTab(root, { seriesSlug, close }) {
  let graph = null;
  let revision = 0;
  let report = null;
  let changed = false;
  const result = el("section", { class: "card", "aria-live": "polite" });
  const player = el("section", { class: "card" });
  const start = () => startPage(root, seriesSlug, open).then(() => { graph = null; changed = false; });
  const open = (g, rev) => { graph = g; revision = rev; report = null; changed = rev === 0; draw(); };
  const drawReport = () => showReport(result, graph, report, jump);
  const touch = () => { changed = true; };

  // --- Editing ---

  const bind = (o, key, attrs = {}, make = input) => make(o[key], { ...attrs, oninput: (e) => { o[key] = attrs.type === "number" ? Number(e.target.value) : e.target.value; touch(); } });
  const both = (o, label) => el("div", { class: "grid-2" }, bind(o, "vi", { "aria-label": `${label} (VI)`, placeholder: `${label} (VI)` }), bind(o, "en", { "aria-label": `${label} (EN)`, placeholder: `${label} (EN)` }));
  const freshId = (prefix, rows) => { let n = rows.length + 1; while (rows.some((r) => r.id === `${prefix}${n}`)) n++; return `${prefix}${n}`; };
  const segmentOptions = () => graph.segments.map((s) => [s.id, words(s.title) || s.id]);
  const redraw = () => { touch(); draw(); };

  function slotRows(rows, ops, title) {
    const vars = graph.variables.map((v) => [v.id, words(v.label) || v.id]);
    return el("div", {}, el("span", { class: "tiny" }, title), rows.map((s, i) => el("div", { class: "row" },
      select(s.var, vars, { "aria-label": T("Value"), onchange: (e) => { s.var = e.target.value; touch(); } }), select(s.op, ops, { "aria-label": T("Rule"), onchange: (e) => { s.op = e.target.value; touch(); } }),
      bind(s, "value", { type: "number", "aria-label": T("Number"), class: "pw-num" }), button("×", () => { rows.splice(i, 1); redraw(); }, "", T("Remove")))),
    vars.length > 0 && rows.length < 4 && button("+", () => { rows.push({ var: vars[0][0], op: ops[0][0], value: 1 }); redraw(); }, "", T("Add a rule")));
  }

  function choiceForm(c) {
    return el("div", { class: "card-subtle", id: `pw-choice-${c.id}` },
      check(T("Goes on by itself, without a choice"), c.auto, (on) => { c.auto = on; redraw(); }),
      !c.auto && both(c.text, T("Choice")),
      field(T("Leads to"), select(c.to, [["", T("Choose a segment")], ...segmentOptions()], { onchange: (e) => { c.to = e.target.value; touch(); } })),
      slotRows(c.condition, COMPARE, T("Only when")), slotRows(c.effects, CHANGE(), T("Then")),
      !c.auto && c.condition.length > 0 && check(T("Show it locked, with the reason"), c.whenLocked === "show", (on) => { c.whenLocked = on ? "show" : "hide"; touch(); }),
      button(T("Remove choice"), () => { graph.choices.splice(graph.choices.indexOf(c), 1); redraw(); }, "btn-danger"));
  }

  function segmentForm(s) {
    const ending = graph.endings.find((e) => e.segmentId === s.id);
    const mine = graph.choices.filter((c) => c.from === s.id);
    return el("details", { class: "card", id: `pw-seg-${s.id}`, open: graph.segments.length <= 3 },
      el("summary", {}, el("strong", {}, words(s.title) || s.id), " ", graph.start === s.id && el("span", { class: "pill pill-ok" }, T("Start")), ending && el("span", { class: "pill pill-accent" }, T("Ending")), " ",
        el("span", { class: "tiny" }, T("{n} panels", { n: story.panelsIn(s) }), " · ", T("{n} ways out", { n: mine.length }))),
      both(s.title, T("Title")), field(T("Script"), bind(s, "script", { rows: 5 }, area)),
      s.panels.length === 0 && field(T("Planned panels"), bind(s, "plannedPanels", { type: "number", min: 0, max: 96, class: "pw-num" })),
      el("div", { class: "row" },
        button(T("Write the script with AI"), (e) => busy(e, () => writeScript(s))),
        button(s.panels.length ? T("Make the draft episode again") : T("Make a draft episode"), (e) => busy(e, () => draftSegment(s))),
        s.panels.map((r) => button(r.episodeId, async () => { if (await close()) host().openEpisode(r.episodeId, 3); }))),
      el("div", { class: "row" }, check(T("This is an ending"), Boolean(ending), (on) => {
        graph.endings = on ? [...graph.endings, { id: freshId("e", graph.endings), segmentId: s.id, title: blankWords() }] : graph.endings.filter((x) => x !== ending);
        redraw();
      }), graph.start !== s.id && button(T("Start here"), () => { graph.start = s.id; redraw(); }),
      graph.segments.length > 1 && button(T("Remove segment"), () => {
        graph.segments = graph.segments.filter((x) => x !== s); graph.choices = graph.choices.filter((c) => c.from !== s.id); graph.endings = graph.endings.filter((x) => x.segmentId !== s.id); redraw();
      }, "btn-danger")),
      ending && both(ending.title, T("Ending title")),
      !ending && [mine.map(choiceForm), button(T("Add a way out"), () => { graph.choices.push({ id: freshId("c", graph.choices), from: s.id, to: "", text: blankWords(), auto: false, whenLocked: "show", condition: [], effects: [] }); redraw(); })]);
  }

  function variableCard() {
    return el("details", { class: "card" }, el("summary", {}, T("Values the story remembers"), ` (${graph.variables.length})`),
      graph.variables.map((v) => el("div", { class: "row" }, el("code", {}, v.id), both(v.label, T("Name")),
        ...[["min", T("Lowest")], ["max", T("Highest")], ["initial", T("At the start")]].map(([k, l]) => field(l, bind(v, k, { type: "number", class: "pw-num" }))),
        button(T("Remove"), () => {
          graph.variables = graph.variables.filter((x) => x !== v);
          for (const c of graph.choices) { c.condition = c.condition.filter((s) => s.var !== v.id); c.effects = c.effects.filter((s) => s.var !== v.id); }
          redraw();
        }, "btn-danger"))),
      graph.variables.length < story.STORY_LIMITS.variables && button(T("Add a value"), () => { graph.variables.push({ id: freshId("v", graph.variables), label: blankWords(), min: 0, max: 10, initial: 0 }); redraw(); }));
  }

  // --- Saving, scripts, drafts ---

  async function save() {
    const v = await api("PUT", `story-graphs/${graph.graphId}`, { graph, revision });
    graph = v.graph; revision = v.revision; changed = false;
  }

  async function writeScript(s) {
    const before = graph.choices.filter((c) => c.to === s.id).map((c) => graph.segments.find((x) => x.id === c.from)).filter(Boolean).map((x) => x.script || words(x.title));
    const out = graph.choices.filter((c) => c.from === s.id && !c.auto).map((c) => words(c.text));
    if (!await confirmBox(T("Send the text to the AI engine?"), el("p", {}, T("The idea will be sent to: {engine}", { engine: textEngine() })), T("Send"))) return;
    const r = await askText({
      system: "You write comic scripts in Vietnamese. Reply with the script only.",
      user: `Write ${s.plannedPanels} short beats, one per paragraph. Dialogue as "NAME: words".\nSegment: ${words(s.title)}\nEarlier: ${before.join("\n---\n").slice(-3000)}\nThe reader then chooses between: ${out.join(" / ") || "(no choice)"}`
    });
    s.script = r.text.trim().slice(0, 20000);
    redraw();
  }

  async function draftSegment(s) {
    if (changed) await save();
    const redo = s.panels.length > 0;
    if (redo && !await confirmBox(T("Replace the existing drafts?"), el("p", {}, s.panels.map((p) => p.episodeId).join(", ")), T("Replace"))) return;
    const v = await api("POST", `story-graphs/${graph.graphId}/segments/${s.id}/draft`, { revision, overwrite: redo });
    graph = v.graph; revision = v.revision;
    draw();
    toast(v.issues.length ? T("Draft written. {n} panels need a speaker.", { n: v.issues.length }) : T("Draft written."));
  }

  function jump(x) {
    const at = x.segmentId || graph.choices.find((c) => c.id === x.choiceId)?.from || "";
    const seg = root.querySelector(`#pw-seg-${CSS.escape(at)}`);
    if (seg) { seg.open = true; seg.scrollIntoView({ block: "start" }); seg.querySelector("summary").focus(); }
  }

  async function runCheck() {
    const clean = story.normalizeGraph(graph);
    report = (await api("POST", "story-graphs/check", { graph: clean })).report;
    drawReport();
  }

  function draw() {
    drawReport();
    const segs = el("div", {}, graph.segments.map(segmentForm), button(T("Add a segment"), () => { graph.segments.push({ id: freshId("s", graph.segments), title: blankWords(), script: "", panels: [], plannedPanels: 4 }); redraw(); }));
    if (!player.childNodes.length) fill(player, el("h3", {}, T("Play-test")), el("p", { class: "muted" }, T("Walk through the story with text only, before anything is drawn.")), button(T("Play"), () => play(player, graph), "btn-primary"));
    const at = root.scrollTop;
    const opened = new Set([...root.querySelectorAll("details[open][id]")].map((d) => d.id));
    fill(root, 
      el("div", { class: "row-between" }, el("h2", {}, words(graph.title) || graph.graphId), el("div", { class: "row" },
        button(T("Approve and save"), (e) => busy(e, async () => { await save(); await runCheck(); toast(T("Story saved.")); }), "btn-primary"), button(T("Check"), (e) => busy(e, runCheck)),
        button(T("Export for readers"), (e) => busy(e, async () => { if (changed) await save(); download("story_graph.json", await api("GET", `story-graphs/${graph.graphId}/export`)); })),
        button(T("All stories"), async (e) => { const b = e.currentTarget; if (!changed || await confirmBox(T("Leave without saving?"), el("p", {}, T("Your last changes are not saved.")), T("Leave"))) await busy(b, start); }))),
      both(graph.title, T("Title")),
      el("div", { class: "pw-cols" }, el("div", {}, variableCard(), segs), el("div", { class: "pw-side" }, result, player)));
    for (const id of opened) { const d = root.querySelector(`#${CSS.escape(id)}`); if (d) d.open = true; }
    root.scrollTop = at;
  }

  void busy(null, start);
  return Object.assign(() => {}, { unsaved: () => graph !== null && changed });
}
