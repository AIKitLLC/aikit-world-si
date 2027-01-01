/** Manuscript tab: import, chapters, extraction, review with source quotes, write to library and episodes. */
import { api, area, askText, busy, button, confirmBox, el, field, fill, host, input, pickFile, T, textEngine, toast } from "./kit.mjs";

const KIND = { character: () => T("Character"), scene: () => T("Scene"), prop: () => T("Prop") };

async function startPage(root, seriesSlug, open) {
  const { manuscriptIds } = await api("GET", "manuscripts");
  const rows = (await Promise.all(manuscriptIds.map((m) => api("GET", `manuscripts/${m}`).catch(() => null)))).filter((m) => m?.manuscript.seriesSlug === seriesSlug);
  const paste = area("", { rows: 8 });
  const title = input("");
  const send = (bytes, name) => api("POST", "manuscripts", bytes, { seriesSlug, title: title.value || name || T("Pasted text") }).then((v) => {
    if (v.alreadyImported) toast(T("This text was imported before. Opening it."));
    open(v);
  });
  fill(root, el("div", { class: "pw-cols" },
    el("section", { class: "card" }, el("h2", {}, T("Import a manuscript")),
      el("p", { class: "muted" }, T("Plain text or Markdown in UTF-8, up to 2 MB. The original is kept unchanged.")),
      field(T("Title"), title), field(T("Paste text"), paste),
      el("div", { class: "row" },
        button(T("Import text"), (e) => busy(e, () => send(new TextEncoder().encode(paste.value), "")), "btn-primary"),
        button(T("Choose a file"), async (e) => { const b = e.currentTarget; const f = await pickFile(".txt,.md,text/plain"); if (f) await busy(b, async () => send(new Uint8Array(await f.arrayBuffer()), f.name)); }))),
    el("section", { class: "card" }, el("h2", {}, T("Imported manuscripts")),
      rows.length ? el("ul", { class: "pw-list" }, rows.map((r) => el("li", {}, button(r.manuscript.title, () => open(r)), " ",
        el("span", { class: "tiny" }, T("{n} chapters", { n: r.manuscript.chapters.length }))))) : el("p", { class: "muted" }, T("Nothing here yet.")))));
}

/** Items the engine named that the text does not support. */
function droppedList(chunks) {
  const dropped = chunks.flatMap((c) => c.dropped || []);
  return dropped.length > 0 && el("details", {}, el("summary", {}, T("{n} items dropped because the text does not support them", { n: dropped.length })),
    el("ul", { class: "pw-list" }, dropped.slice(0, 100).map((d) => el("li", {}, `${d.name} · ${T(d.reason)}`))));
}

/**
 * Writes every part of a chapter and returns the speaker issues, or null when the user says no.
 * Asks before drafts are replaced, also when they come from an earlier split of the chapters.
 */
async function draftChapter(path, done) {
  const write = async (overwrite) => {
    const issues = [];
    for (let part = 1, parts = 1; part <= parts; part++) {
      const r = await api("POST", path, { part, overwrite });
      parts = r.parts;
      issues.push(...r.issues);
    }
    return issues;
  };
  const replace = async (ids) => (await confirmBox(T("Replace the existing drafts?"), el("p", {}, ids), T("Replace")) ? write(true) : null);
  if (done) return replace(done.ids.join(", "));
  try { return await write(false); } catch (err) {
    if (err.status !== 409 || !/already exists/.test(err.message)) throw err;
    return replace(/'([^']+)'/.exec(err.message)?.[1] ?? "");
  }
}

export function manuscriptTab(root, { seriesSlug }) {
  let view = null;
  let running = false;
  const start = () => startPage(root, seriesSlug, (v) => { view = v; draw(); });
  const path = (rest = "") => `manuscripts/${view.manuscript.manuscriptId}${rest}`;
  const act = (btn, method, rest, body = {}) => busy(btn, async () => { view = await api(method, path(rest), { revision: view.manuscript.revision, ...body }); draw(); });

  // --- Extraction ---

  async function sendResult(chunkId, make) {
    let body;
    try { body = await make(); } catch (err) { body = { error: err.message }; }
    view = await api("POST", path(`/chunks/${chunkId}/result`), body);
  }

  async function extract(chunks, useAi) {
    if (useAi && !await confirmBox(T("Send the text to the AI engine?"), el("p", {}, T("{n} parts will be sent to: {engine}", { n: chunks.length, engine: textEngine() })), T("Send"))) return;
    running = true;
    draw();
    try {
      for (const c of chunks) {
        if (!running) break;
        await sendResult(c.chunkId, async () => {
          const p = await api("GET", path(`/chunks/${c.chunkId}`));
          if (!useAi) return { raw: { items: p.scan }, engine: "name-scan" };
          const out = await askText(p);
          return { raw: out.text, engine: String(out.source).slice(0, 80) };
        });
        draw();
      }
    } finally { running = false; draw(); }
  }

  function chunkCard() {
    const { chunks } = view.manuscript;
    const left = chunks.filter((c) => c.status !== "done");
    const failed = chunks.filter((c) => c.status === "failed");
    return el("section", { class: "card" }, el("h3", {}, T("2. Find characters, scenes and props")),
      el("progress", { max: chunks.length, value: chunks.length - left.length, "aria-label": T("Parts read") }), " ",
      el("span", { class: "tiny" }, T("{done} of {n} parts read", { done: chunks.length - left.length, n: chunks.length })),
      el("div", { class: "row" },
        running ? button(T("Stop after this part"), () => { running = false; }) : left.length > 0 && [
          button(T("Read with AI"), (e) => busy(e, () => extract(left, true)), "btn-primary"),
          button(T("Quick scan without AI"), (e) => busy(e, () => extract(left, false)))],
        !running && left.length === 0 && button(T("Read again with AI"), (e) => busy(e, () => extract(chunks, true)))),
      left.length > 0 && el("p", { class: "tiny" }, T("The quick scan only finds names that repeat. It does not find scenes or props.")),
      failed.length > 0 && el("ul", { class: "pw-list" }, failed.map((c) => el("li", {}, el("span", { class: "pill pill-err" }, T("Part {id} failed", { id: c.chunkId })), " ", c.error, " ",
        button(T("Retry this part"), (e) => busy(e, () => extract([c], true)))))),
      droppedList(chunks));
  }

  // --- Chapters ---

  function chapterCard() {
    const { chapters, detected } = view.manuscript;
    const marks = chapters.map(({ start, title }) => ({ start, title }));
    const save = (btn, next) => act(btn, "PUT", "/chapters", { chapters: next });
    return el("section", { class: "card" }, el("h3", {}, T("1. Check the chapters")),
      !detected && el("p", { class: "pill pill-warn" }, T("No chapter headings were found, so the text is one chapter.")),
      el("ol", { class: "pw-list pw-tall" }, chapters.map((c, i) => el("li", { class: "pw-chapter" },
        input(c.title, { "aria-label": T("Chapter title"), onchange: (e) => save(null, marks.map((m, j) => (j === i ? { ...m, title: e.target.value } : m))) }), " ",
        el("span", { class: "tiny" }, T("{n} characters", { n: c.end - c.start })), " ",
        i > 0 && button(T("Join with the one before"), (e) => save(e, marks.filter((_, j) => j !== i))), " ",
        button(T("Split"), (e) => busy(e, () => splitChapter(c, marks)))))));
  }

  async function splitChapter(c, marks) {
    const { text, start } = await api("GET", path("/text"), undefined, { start: c.start, end: Math.min(c.end, c.start + 20000) });
    const box = area(text, { rows: 14, readonly: true, "aria-label": T("Chapter text") });
    if (!await confirmBox(T("Put the cursor where the new chapter starts"), box, T("Split here"))) return;
    // A textarea counts CRLF as one character, so the place is found again in the original text.
    let at = 0;
    for (let seen = 0; seen < box.selectionStart; seen++) at += text.startsWith("\r\n", at) ? 2 : 1;
    if (at === 0) return;
    const next = [...marks, { start: start + at, title: "" }].sort((a, b) => a.start - b.start);
    view = await api("PUT", path("/chapters"), { revision: view.manuscript.revision, chapters: next });
    draw();
  }

  // --- Review ---

  async function showSource(it) {
    const from = Math.max(0, it.start - 300);
    const r = await api("GET", path("/text"), undefined, { start: from, end: Math.min(view.manuscript.length, it.end + 300) });
    await confirmBox(T("Source text"), el("p", { class: "pw-source" }, r.text.slice(0, it.start - from), el("mark", {}, it.quote), r.text.slice(it.end - from)), T("OK"));
  }

  function reviewCard() {
    const { groups, questions } = view;
    const decide = (btn, ids, value) => act(btn, "POST", "/review", { decisions: Object.fromEntries(ids.map((g) => [g, value])) });
    const pending = groups.filter((g) => g.decision === "pending").map((g) => g.groupId);
    return el("section", { class: "card" }, el("h3", {}, T("3. Review what was found")),
      questions.map((q) => el("p", { class: "card-subtle" }, T("Are \"{a}\" and \"{b}\" the same?", { a: q.nameA, b: q.nameB }), " ",
        button(T("Yes, same"), (e) => act(e, "POST", "/merge", { a: q.a, b: q.b, same: true })), " ", button(T("No, different"), (e) => act(e, "POST", "/merge", { a: q.a, b: q.b, same: false })))),
      pending.length > 1 && button(T("Accept all {n} waiting", { n: pending.length }), (e) => decide(e, pending, "accepted")),
      groups.length ? el("ul", { class: "pw-list pw-tall" }, groups.map((g) => el("li", {},
        el("div", { class: "row" }, el("strong", {}, g.name), el("span", { class: "pill" }, KIND[g.kind]()), g.aliases.length > 0 && el("span", { class: "tiny" }, T("also: {names}", { names: g.aliases.join(", ") })),
          el("span", { class: "tiny" }, T("{n} places", { n: g.items.length })),
          button(T("Accept"), (e) => decide(e, [g.groupId], "accepted"), g.decision === "accepted" ? "btn-primary" : ""),
          button(T("Reject"), (e) => decide(e, [g.groupId], "rejected"), g.decision === "rejected" ? "btn-danger" : "")),
        el("button", { type: "button", class: "pw-quote", onclick: (e) => busy(e, () => showSource(g.items[0])) }, `“${g.items[0].quote}”`)))) : el("p", { class: "muted" }, T("Nothing here yet.")));
  }

  // --- Writing ---

  async function writeChapter(c, done) {
    const issues = await draftChapter(path(`/chapters/${c.index}/commit`), done);
    if (!issues) return;
    view = await api("GET", path());
    draw();
    toast(issues.length ? T("Draft written. {n} panels need a speaker.", { n: issues.length }) : T("Draft written."));
  }

  function writeCard() {
    const { chapters, episodes, links } = view.manuscript;
    const ready = Object.keys(links).length > 0;
    return el("section", { class: "card" }, el("h3", {}, T("4. Write to the studio")),
      button(T("Write accepted items to the series library"), (e) => busy(e, async () => {
        const r = await api("POST", path("/commit-library"), {});
        view = r; draw(); toast(T("{n} items added to the library.", { n: r.added.length }));
      }), "btn-primary"),
      el("p", { class: "tiny" }, T("Then turn chapters into draft episodes. Panels with an unknown speaker are left blank and listed.")),
      el("ul", { class: "pw-list" }, chapters.map((c) => {
        const done = episodes[c.index];
        return el("li", {}, el("div", { class: "row" }, el("span", {}, c.title || T("Chapter {n}", { n: c.index })),
          el("button", { type: "button", class: "btn btn-sm", disabled: !ready, onclick: (e) => busy(e, () => writeChapter(c, done)) }, done ? T("Write again") : T("Make draft episodes")),
          (done?.ids || []).map((id) => button(id, () => { root.closest("dialog").close(); host().openEpisode(id, 3); }))));
      })));
  }

  function draw() {
    const m = view.manuscript;
    fill(root, 
      el("div", { class: "row-between" }, el("h2", {}, m.title), button(T("All manuscripts"), (e) => busy(e, start))),
      el("p", { class: "tiny mono" }, `SHA-256 ${m.sha256} · ${T("{n} characters", { n: m.length })}`),
      el("div", { class: "pw-cols" }, el("div", { class: "pw-stack" }, chapterCard(), chunkCard()), el("div", { class: "pw-stack" }, reviewCard(), writeCard())));
  }

  void busy(null, start);
  return () => { running = false; };
}
