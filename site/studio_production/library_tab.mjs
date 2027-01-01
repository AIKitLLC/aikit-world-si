/** Series library tab: characters with looks, scenes and props, with the panels each change would touch. */
import { slugify } from "../studio_core/guard.mjs";
import { api, area, busy, button, check, confirmBox, el, episodesOf, field, fill, host, input, pickFile, select, storePicture, T, toast } from "./kit.mjs";

const KIND = {
  character: { list: "characters", id: "characterId", label: () => T("Characters"), add: () => T("Add character") },
  scene: { list: "scenes", id: "sceneId", label: () => T("Scenes"), add: () => T("Add scene") },
  prop: { list: "props", id: "propId", label: () => T("Props"), add: () => T("Add prop") }
};
const COLOR = /^#[0-9a-f]{6}$/i;

export function libraryTab(root, { seriesSlug, close }) {
  let library = null;
  let unsaved = () => false;
  const path = (verb = "") => `series/${seriesSlug}/library${verb}`;
  const list = el("section", { class: "card" });
  const editor = el("section", { class: "card", "aria-live": "polite" });
  const usage = el("section", { class: "card" });

  async function load() {
    ({ library } = await api("GET", path()));
    drawList(); drawUsage();
  }

  function drawList() {
    fill(list, ...Object.entries(KIND).map(([kind, k]) => el("div", {}, el("h3", {}, k.label()),
      el("ul", { class: "pw-list" }, library[k.list].map((it) => el("li", {}, el("button", { type: "button", class: "btn btn-sm", onclick: () => void openEditor(kind, it) },
        kind === "character" && el("span", { class: "pw-swatch", style: `background:${COLOR.test(it.primaryHex) ? it.primaryHex : "#888"}` }), it.name),
        el("span", { class: "tiny" }, ` v${it.version}${kind === "character" ? ` · ${T("{n} looks", { n: it.looks.length })}` : ""}`)))),
      button(k.add(), () => void openEditor(kind, null)))));
  }

  const imageRow = (urls, onchange) => {
    const box = el("div", { class: "row" });
    const draw = () => fill(box, ...urls.map((u, i) => el("figure", { class: "pw-ref" }, el("img", { src: u, alt: T("Reference picture {n}", { n: i + 1 }) }),
      button(T("Remove"), () => { urls.splice(i, 1); onchange(urls); draw(); }))),
      button(T("Add picture"), async (e) => { const b = e.currentTarget; const f = await pickFile("image/png,image/jpeg,image/webp"); if (f) await busy(b, async () => { urls.push(await storePicture(f)); onchange(urls); draw(); }); }));
    draw();
    return box;
  };

  // --- Editing ---

  const text = (o, key, label, make = input) => field(label, make(o[key], { oninput: (e) => { o[key] = e.target.value; } }));

  function lookForm(l, onRemove) {
    const range = l.episodeRange || {};
    const setRange = (k) => (e) => { const next = { ...l.episodeRange, [k]: Number(e.target.value) || undefined }; l.episodeRange = next.from || next.to ? { from: next.from || 1, to: next.to || 9999 } : undefined; };
    return el("fieldset", { class: "card-subtle" }, el("legend", {}, l.name || T("New look")), el("div", { class: "grid-2" },
      text(l, "name", T("Look name")), text(l, "outfit", T("Outfit (blank: as the character)")), text(l, "face", T("Face (blank: as the character)")),
      text(l, "primaryHex", T("Main colour (blank: as the character)")),
      field(T("From episode"), input(range.from, { type: "number", min: 1, onchange: setRange("from") })), field(T("To episode"), input(range.to, { type: "number", min: 1, onchange: setRange("to") }))),
      imageRow(l.refImages ||= [], (v) => { l.refImages = v; }), button(T("Remove this look"), onRemove, "btn-danger"));
  }

  function form(kind, it) {
    if (kind === "scene") return [text(it, "name", T("Name")), text(it, "setting", T("Setting"), area), text(it, "lighting", T("Lighting"))];
    if (kind === "prop") return [text(it, "name", T("Name")), text(it, "description", T("Description"), area)];
    const looks = el("div", {});
    const drawLooks = () => fill(looks, ...it.looks.map((l, i) => lookForm(l, () => { it.looks.splice(i, 1); drawLooks(); })),
      button(T("Add look"), () => { it.looks.push({ lookId: `look-${Date.now().toString(36)}`, name: "" }); drawLooks(); }));
    drawLooks();
    return [el("div", { class: "grid-2" }, text(it, "name", T("Name")), text(it, "role", T("Role")), text(it, "outfit", T("Outfit")), text(it, "face", T("Face")),
      field(T("Main colour"), input(it.primaryHex, { type: "color", oninput: (e) => { it.primaryHex = e.target.value; } })), field(T("Second colour"), input(it.secondaryHex, { type: "color", oninput: (e) => { it.secondaryHex = e.target.value; } })),
      text(it, "voiceAnchor", T("Voice"))), text(it, "lore", T("Life story"), area), el("h4", {}, T("Looks")), looks];
  }

  function edit(kind, original) {
    const k = KIND[kind];
    const it = original ? structuredClone(original) : { name: "", refImages: [], ...(kind === "character" ? { looks: [], aliases: [], primaryHex: "#0f766e", secondaryHex: "#ccfbf1" } : {}) };
    const result = el("div", {});
    const others = original ? library[k.list].filter((x) => x[k.id] !== original[k.id]) : [];
    const swap = select("", [["", T("Choose a replacement")], ...others.map((o) => [o[k.id], o.name])], { "aria-label": T("Replacement") });
    const save = (e) => busy(e, async () => {
      it[k.id] ||= uniqueId(slugify(it.name, kind), library[k.list].map((x) => x[k.id]));
      const { version, ...item } = it;
      await preview({ kind, item }, result);
    });
    fill(editor, el("h3", {}, original ? original.name : k.add()),
      it.evidence && el("blockquote", { class: "pw-source" }, `“${it.evidence.quote}”`), ...form(kind, it),
      el("h4", {}, T("Reference pictures")), imageRow(it.refImages, (v) => { it.refImages = v; }),
      el("div", { class: "row" }, button(T("Save and see what changes"), save, "btn-primary"),
        original && button(T("Delete"), (e) => busy(e, () => preview({ kind, deleteId: original[k.id], replaceWith: swap.value || undefined }, result)), "btn-danger"), original && swap), result);
    const opened = JSON.stringify(it);
    unsaved = () => JSON.stringify(it) !== opened;
  }
  async function openEditor(kind, it) {
    if (!unsaved() || await confirmBox(T("Leave without saving?"), el("p", {}, T("Your last changes are not saved.")), T("Leave"))) edit(kind, it);
  }

  // --- Preview, then apply ---

  async function preview(change, into) {
    const p = await api("POST", path("/preview"), { change });
    const drafts = p.panels.filter((x) => !x.published);
    const fixed = p.panels.length - drafts.length;
    const apply = (mode, fromEpisodeId) => (e) => busy(e, async () => {
      const r = await api("POST", path("/apply"), { change, token: p.token, mode, fromEpisodeId });
      library = r.library;
      unsaved = () => false;
      fill(editor, el("p", {}, T("Saved. {n} panels were marked for redrawing.", { n: r.changed.length })));
      if (r.failed.length) toast(T("{n} episodes were changed elsewhere and were not updated.", { n: r.failed.length }), true);
      drawList(); drawUsage();
    });
    if (p.blockers.length) {
      fill(into, el("p", { class: "pill pill-err" }, T("Still used by {n} panels. Choose a replacement first.", { n: p.blockers.length })), panelList(p.blockers));
      return;
    }
    if (!p.panels.length) { await apply("draft_panels")(null); return; }
    const from = select("", [...new Map(drafts.map((d) => [d.episodeId, d.episodeTitle]))], { "aria-label": T("First episode to change") });
    fill(into, el("h4", {}, T("{n} draft panels would change", { n: drafts.length })), panelList(drafts),
      fixed > 0 && el("p", { class: "muted" }, T("{n} published panels use this too. They stay as they are.", { n: fixed })),
      el("div", { class: "row" }, button(T("Change all draft panels"), apply("draft_panels"), "btn-primary"),
        drafts.length > 0 && !change.deleteId && [button(T("Change from this episode on"), (e) => apply("from_episode", from.value)(e)), from],
        button(T("Cancel"), () => fill(into))));
    into.scrollIntoView({ block: "nearest" });
  }

  const panelList = (rows) => el("ul", { class: "pw-list pw-scroll" }, rows.map((r) => el("li", {}, `${r.episodeTitle || r.episodeId} · ${T("Panel {n}", { n: r.panelIndex })}`)));

  // --- Use in panels ---

  function drawUsage(epId) {
    const eps = episodesOf(seriesSlug);
    if (!eps.length) { fill(usage, el("h3", {}, T("Use in panels")), el("p", { class: "muted" }, T("This series has no episodes yet."))); return; }
    const ep = eps.find((e) => e.episodeId === epId) || eps[0];
    const chosen = new Set();
    const none = ["", T("Leave as it is")];
    const refs = {};
    const lookBox = el("span", {});
    const drawLooks = () => {
      const c = library.characters.find((x) => x.characterId === refs.characterId);
      fill(lookBox, ...(c?.looks.length ? [select("", [["", T("By episode number")], ["-", T("Base look")], ...c.looks.map((l) => [l.lookId, l.name])], { "aria-label": T("Look"), onchange: (e) => { refs.lookId = e.target.value === "-" ? "" : e.target.value || undefined; } })] : []));
    };
    const pick = (key, items, idKey, label) => select("", [none, ...items.map((i) => [i[idKey], i.name])], { "aria-label": label, onchange: (e) => { refs[key] = e.target.value || undefined; if (key === "characterId") { refs.lookId = undefined; drawLooks(); } } });
    const props = new Set();
    const marked = ep.panels.filter((p) => p.libraryStatus);
    fill(usage, el("h3", {}, T("Use in panels")),
      select(ep.episodeId, eps.map((e) => [e.episodeId, e.title]), { "aria-label": T("Episode"), onchange: (e) => drawUsage(e.target.value) }),
      el("div", { class: "pw-panels" }, ep.panels.map((p) => check(`${p.panelIndex}${nameOf(p)}`, false, (on) => (on ? chosen.add(p.panelIndex) : chosen.delete(p.panelIndex))))),
      el("div", { class: "row" }, pick("characterId", library.characters, "characterId", T("Character")), lookBox, pick("sceneId", library.scenes, "sceneId", T("Scene"))),
      library.props.length > 0 && el("div", { class: "row" }, library.props.map((p) => check(p.name, false, (on) => { if (on) props.add(p.propId); else props.delete(p.propId); refs.propIds = [...props]; }))),
      button(T("Set for the chosen panels"), (e) => busy(e, async () => {
        await api("POST", path("/attach"), { episodeId: ep.episodeId, panelIndexes: [...chosen], refs });
        drawUsage(ep.episodeId); toast(T("Panels updated."));
      }), "btn-primary"),
      marked.length > 0 && el("div", {}, el("h4", {}, T("Marked for redrawing")), panelList(marked.map((p) => ({ episodeId: ep.episodeId, episodeTitle: ep.title, panelIndex: p.panelIndex }))),
        el("div", { class: "row" }, button(T("Open step 5"), async () => { if (await close()) host().openEpisode(ep.episodeId, 5, marked[0].panelIndex); }),
          button(T("Mark all as redrawn"), (e) => busy(e, async () => { await api("POST", path("/acknowledge"), { episodeId: ep.episodeId, panelIndexes: marked.map((p) => p.panelIndex) }); drawUsage(ep.episodeId); })))));
  }
  const nameOf = (p) => { const c = p.libraryRefs?.resolved?.character; return c ? ` · ${c.name}` : p.speakerIssue ? ` · ${T("speaker?")}` : ""; };

  editor.append(el("p", { class: "muted" }, T("Choose an item to edit, or add one.")));
  fill(root, el("div", { class: "pw-cols pw-cols-3" }, list, editor, usage));
  void busy(null, load);
  return Object.assign(() => {}, { unsaved: () => unsaved() });
}

function uniqueId(base, taken) {
  let out = base;
  for (let n = 2; taken.includes(out); n++) out = `${base}-${n}`;
  return out;
}
