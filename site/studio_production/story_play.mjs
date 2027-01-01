/** Check report and play-test of a branching story. */
import * as story from "../studio_core/story_graph.mjs";
import { button, el, fill, host, panelImage, T, words } from "./kit.mjs";

export const COMPARE = [["==", "="], ["!=", "≠"], ["<", "<"], ["<=", "≤"], [">", ">"], [">=", "≥"]];

const WHY = {
  dead_end: () => T("The reader can get stuck here"), missing_target: () => T("A choice leads nowhere"), auto_loop: () => T("The story repeats here forever"),
  unreachable_segment: () => T("No route reaches this segment"), unreachable_ending: () => T("No route reaches this ending"), no_ending: () => T("No route reaches any ending"), choice_never_shown: () => T("This choice can never be taken")
};
const VERDICT = { pass: ["pill-ok", () => T("Ready to export")], fail: ["pill-err", () => T("Needs fixing")], incomplete: ["pill-warn", () => T("Too many possibilities to check them all")] };

/** Verdict, faults and drawing workload. jump({segmentId, choiceId}) takes the user to a fault. */
export function showReport(result, graph, report, jump) {
  if (!report) { fill(result, el("h3", {}, T("Check")), el("p", { class: "muted" }, T("Not checked yet."))); return; }
  const [cls, label] = VERDICT[report.verdict];
  const row = (x, bad) => el("li", {}, el("span", { class: `pill ${bad ? "pill-err" : "pill-warn"}` }, WHY[x.code]()), " ", (x.segmentId || x.choiceId) && button(x.segmentId || x.choiceId, () => jump(x)));
  const { workload } = report;
  fill(result, el("h3", {}, T("Check"), " ", el("span", { class: `pill ${cls}` }, label())),
    el("ul", { class: "pw-list" }, report.errors.map((x) => row(x, true)), report.warnings.map((x) => row(x, false))),
    el("p", {}, T("{n} panels to draw in all.", { n: workload.totalPanels })),
    el("details", {}, el("summary", {}, workload.routesComplete ? T("{n} routes", { n: workload.routes.length }) : T("First {n} routes", { n: workload.routes.length })),
      el("ul", { class: "pw-list pw-scroll" }, workload.routes.map((r) => el("li", {}, `${words(graph.endings.find((e) => e.id === r.endingId)?.title) || r.endingId} · ${T("{n} panels", { n: r.panels })}`)))));
}

function choiceRow(graph, { choice, open, unmet }, step) {
  const need = (s) => `${words(graph.variables.find((x) => x.id === s.var)?.label) || s.var} ${COMPARE.find(([op]) => op === s.op)[1]} ${s.value}`;
  return el("div", {}, el("button", { type: "button", class: "btn", disabled: !open, onclick: () => step(choice) }, words(choice.text)),
    !open && el("span", { class: "tiny" }, ` ${T("Needs")} ${unmet.map(need).join(", ")}`));
}

/** The drawn panels of a segment, in story order. */
function picturesOf(segment) {
  return (segment?.panels || []).flatMap((r) => {
    const ep = host().getEpisodes().find((e) => e.episodeId === r.episodeId);
    return ep ? ep.panels.filter((p) => p.panelIndex >= r.from && p.panelIndex <= r.to).map((p) => panelImage(ep, p, p.description || p.title)) : [];
  });
}

/** What to tell the tester when the story stops here. */
function notice(v) {
  if (v.missing) return el("p", { class: "pill pill-err" }, T("A choice leads nowhere"));
  if (v.ending) return el("p", { class: "pill pill-ok" }, T("Ending"), ": ", words(v.ending.title) || v.ending.id);
  if (!v.auto && !v.choices.some((c) => c.open)) return el("p", { class: "pill pill-err" }, T("The reader can get stuck here"));
  return null;
}

/** Walks through the story with pictures where they exist and the script where they do not. */
export function play(player, graph, state = story.startState(graph), trail = []) {
  const v = story.view(graph, state);
  const step = (c) => play(player, graph, story.take(graph, state, c.id), [...trail, state]);
  const pictures = picturesOf(v.segment);
  fill(player, el("h3", { tabindex: "-1" }, T("Play-test"), v.segment ? `: ${words(v.segment.title) || v.segment.id}` : ""),
    pictures.length ? el("div", { class: "pw-strip" }, pictures) : el("p", { class: "pw-placeholder" }, v.segment?.script || T("No script yet. {n} panels planned.", { n: v.segment?.plannedPanels ?? 0 })),
    notice(v),
    v.auto && button(T("Continue"), () => step(v.auto), "btn-primary"),
    el("div", { class: "pw-choices" }, v.choices.map((c) => choiceRow(graph, c, step))),
    el("p", { class: "tiny" }, graph.variables.map((x) => `${words(x.label) || x.id}: ${state.vars[x.id]}`).join(" · ")),
    el("div", { class: "row" }, trail.length > 0 && button(T("Undo last choice"), () => play(player, graph, trail.at(-1), trail.slice(0, -1))), button(T("Start again"), () => play(player, graph))));
  player.querySelector("h3").focus({ preventScroll: true });
}
