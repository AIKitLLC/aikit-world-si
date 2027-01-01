/**
 * Production workspace: manuscripts, series library, branching stories and the idea canvas.
 * Loaded on demand; the 7-step flow does not depend on it.
 */
import { canvasTab } from "./studio_production/canvas_tab.mjs";
import { button, confirmBox, el, episodesOf, host, input, T } from "./studio_production/kit.mjs";
import { libraryTab } from "./studio_production/library_tab.mjs";
import { manuscriptTab } from "./studio_production/manuscript_tab.mjs";
import { storyTab } from "./studio_production/story_tab.mjs";
import { slugify } from "./studio_core/guard.mjs";

const TABS = [
  ["manuscript", () => T("Manuscript"), manuscriptTab],
  ["library", () => T("Series library"), libraryTab],
  ["story", () => T("Branching story"), storyTab],
  ["canvas", () => T("Canvas"), canvasTab]
];
const SERIES_KEY = "aikit_studio_production_series";

let dialog = null;
let active = "manuscript";
let leave = null;

function currentSeries() {
  return localStorage.getItem(SERIES_KEY) || host().getActiveEpisode()?.seriesSlug || episodesOf()[0]?.seriesSlug || "my-series";
}

/** A tab may offer leave.unsaved(); the user decides before those edits are dropped. */
async function mayLeave() {
  if (!leave?.unsaved?.()) return true;
  return confirmBox(T("Leave without saving?"), el("p", {}, T("Your last changes are not saved.")), T("Leave"));
}
async function close() {
  if (!await mayLeave()) return false;
  dialog.close();
  return true;
}

function render() {
  leave?.();
  leave = null;
  const slug = currentSeries();
  const body = el("div", { class: "pw-body", role: "tabpanel", id: "pw-panel", "aria-labelledby": `pw-tab-${active}`, tabindex: "-1" });
  const tabs = el("div", { class: "pw-tabs", role: "tablist", "aria-label": T("Production workspace") }, TABS.map(([key, label]) => el("button", {
    type: "button", role: "tab", class: "nav-tab", id: `pw-tab-${key}`, "aria-selected": String(key === active), "aria-controls": "pw-panel", tabindex: key === active ? "0" : "-1",
    onclick: () => show(key), onkeydown: (e) => moveTab(e, key)
  }, label())));
  const series = input(slug, { list: "pw-series-list", "aria-label": T("Series"), onchange: async (e) => { if (!await mayLeave()) { e.target.value = slug; return; } localStorage.setItem(SERIES_KEY, slugify(e.target.value, "my-series")); render(); } });
  dialog.replaceChildren(
    el("header", { class: "pw-head" }, tabs, el("div", { class: "row" }, el("span", { class: "tiny" }, T("Series")), series,
      el("datalist", { id: "pw-series-list" }, [...new Set(episodesOf().map((e) => e.seriesSlug))].map((s) => el("option", { value: s }))),
      button(T("Close"), close))),
    body
  );
  leave = TABS.find(([key]) => key === active)[2](body, { seriesSlug: slug, close }) || null;
}

async function show(key) {
  if (key !== active) {
    if (!await mayLeave()) return;
    active = key;
    render();
  }
  dialog.querySelector(`#pw-tab-${key}`).focus();
}

function moveTab(e, key) {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  const at = TABS.findIndex(([k]) => k === key);
  show(TABS[(at + step + TABS.length) % TABS.length][0]);
}

export function open(tab) {
  if (tab) active = tab;
  if (!dialog) {
    dialog = el("dialog", { class: "pw", "aria-label": T("Production workspace"), "data-no-i18n": true });
    // The event can arrive after the workspace was opened again.
    dialog.addEventListener("close", () => { if (dialog.open) return; leave?.(); leave = null; dialog.replaceChildren(); host().refresh(); });
    dialog.addEventListener("cancel", (e) => { if (e.target === dialog && leave?.unsaved?.()) { e.preventDefault(); void close(); } });
    document.body.append(dialog);
    window.addEventListener("studio-lang-change", () => { if (dialog.open && !leave?.unsaved?.()) render(); });
  }
  if (!dialog.open) dialog.showModal();
  render();
}
