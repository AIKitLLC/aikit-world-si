#!/usr/bin/env node
/**
 * Production workspace (#45 manuscripts, #46 series library, #47 story graphs, #48 canvas), end to end
 * through the real Worker router, the real Alien WASM and an R2 stand-in that enforces preconditions.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import { handleWorldRequest } from "../cloud/aliendb_r2_runtime.mjs";
import { buildQuickCreateEpisode } from "../cloud/studio_creation_flow.mjs";
import * as canvas from "../site/studio_core/canvas_doc.mjs";
import { beatsOf, makeCast, readBeat } from "../site/studio_core/drafts.mjs";
import { hasWords, storeId } from "../site/studio_core/guard.mjs";
import * as ms from "../site/studio_core/manuscript.mjs";
import * as story from "../site/studio_core/story_graph.mjs";

const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");

class Bucket {
  store = new Map();
  async put(key, value, { onlyIf, ...meta } = {}) {
    const cur = this.store.get(key);
    if (onlyIf?.etagMatches && cur?.etag !== onlyIf.etagMatches) return null;
    if (onlyIf?.etagDoesNotMatch === "*" && cur) return null;
    const bytes = typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value);
    this.store.set(key, { bytes, etag: `"${sha(bytes).slice(0, 16)}"`, ...meta });
    return { key };
  }
  async get(key) {
    const r = this.store.get(key);
    return r ? { ...r, key, body: r.bytes, text: async () => new TextDecoder("utf-8", { ignoreBOM: true }).decode(r.bytes), arrayBuffer: async () => r.bytes.slice().buffer } : null;
  }
  async delete(key) { this.store.delete(key); }
  async list({ prefix }) { return { objects: [...this.store.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; }
}

const wasmModule = new WebAssembly.Module(fs.readFileSync("site/aikit-world-si.wasm"));
const wasm = new WebAssembly.Instance(wasmModule, {}).exports;
wasm.alien_lib_init();
const env = { ALIENDB_R2: new Bucket() };
const quiet = console.log;

async function call(method, path, body, headers = { "content-type": "application/json" }) {
  const raw = body instanceof Uint8Array ? body : body === undefined ? undefined : JSON.stringify(body);
  console.log = () => {};
  try {
    const res = await handleWorldRequest(new Request(`https://studio.test/v1/studio/${path}`, { method, body: raw, headers: raw ? headers : {} }), env, { waitUntil() {} }, wasmModule);
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  } finally { console.log = quiet; }
}
async function ok(method, path, body, headers) {
  const r = await call(method, path, body, headers);
  assert.ok(r.status < 300, `${method} ${path} -> ${r.status} ${r.body?.error}`);
  return r.body;
}
async function refused(status, pattern, method, path, body, headers) {
  const r = await call(method, path, body, headers);
  assert.equal(r.status, status, `${method} ${path} -> ${r.status} ${r.body?.error}`);
  assert.match(r.body.error, pattern);
  return r.body;
}
const getEpisode = async (epId) => (await ok("GET", `episodes/${epId}`)).episode;

// ---------------------------------------------------------------------------------------------
// #45 Manuscripts
// ---------------------------------------------------------------------------------------------
const chapterText = (n) => [
  n % 2 ? `Chương ${n}: Đường xa thứ ${n}` : `Hồi thứ ${n}`, "",
  "Tôn Ngộ Không nhảy lên mây. Hồi năm ngoái chàng cũng từng đi qua đây.", "",
  "“Sư phụ đợi con một chút!” Tôn Ngộ Không nói.", "",
  "Đường Tăng: Con đi cẩn thận 🐒.", "",
  "“Ai ở ngoài kia?” Một giọng lạ vang lên.", "",
  `Quán trọ Gió Lành nằm cuối đường, ngọn đèn số ${n} còn sáng.`, ""
].join(n === 3 ? "\r\n" : "\n");
const manuscript = "\ufeffLời tựa của người chép.\n\n" + Array.from({ length: 12 }, (_, i) => chapterText(i + 1)).join("\n");
const bytes = new TextEncoder().encode(manuscript);
const plain = { "content-type": "text/plain" };

let m = await ok("POST", "manuscripts?seriesSlug=tay-du&title=B%E1%BA%A3n%20m%E1%BA%ABu", bytes, plain);
const mid = m.manuscript.manuscriptId;
assert.equal(m.manuscript.sha256, sha(bytes));
assert.equal(m.manuscript.chapters.length, 13, "front matter plus 12 chapters; prose starting with 'Hồi năm ngoái' is not a heading");
assert.equal(sha(m.manuscript.chapters.map((c) => manuscript.slice(c.start, c.end)).join("")), sha(bytes), "chapters join into the original");
assert.equal(sha(env.ALIENDB_R2.store.get(`studio/manuscripts/${mid}/source.txt`).bytes), sha(bytes), "the stored original is untouched");
assert.equal((await ok("POST", "manuscripts?seriesSlug=tay-du", bytes, plain)).alreadyImported, true);

for (const [line, title] of [
  ["Chương 5", "Chương 5"], ["CHƯƠNG XII - Bão", "CHƯƠNG XII - Bão"], ["## Chapter 3: Rain", "Chapter 3: Rain"], ["Hồi thứ hai mươi mốt", "Hồi thứ hai mươi mốt"], ["Chương 7 Quán trọ", "Chương 7 Quán trọ"], ["第十二回 大闹", "第十二回 大闹"],
  ["Chương 1 – Mở đầu!", "Chương 1 – Mở đầu!"], ["CHƯƠNG 3 Ai là người đến?", "CHƯƠNG 3 Ai là người đến?"], ["Chapter Twenty-One", "Chapter Twenty-One"],
  ["Hồi năm ngoái tôi ở đây", ""], ["Hồi 5 tuổi, tôi sống ở quê.", ""], ["Chương trình bắt đầu", ""], ["Phần lớn mọi người", ""]
]) assert.equal(ms.headingTitle(line), title, line);
for (const line of ["Hồi 5 - 6 tuổi tôi ở quê.", "Phần 2 ai sẽ trả đây?"]) assert.equal(ms.headingTitle(line), "", line);
for (const line of ["Hồi 5 - Trận chiến", "Phần 2 Ai là thủ phạm?", "Chương 3 - 12 con giáp", "Chương 3: 12 năm sau.", "Chapter 4: 1945."]) assert.equal(ms.headingTitle(line), line);
assert.equal(ms.headingTitle("Chương 5: Mưa".normalize("NFD")), "Chương 5: Mưa", "decomposed Vietnamese works too");

await refused(413, /2097152 byte limit/, "POST", "manuscripts", new Uint8Array(2 * 1024 * 1024 + 1).fill(97), plain);
await refused(415, /UTF-8/, "POST", "manuscripts", new Uint8Array([0xc3, 0x28, 0x61]), plain);
await refused(400, /empty/, "POST", "manuscripts", new TextEncoder().encode(" \n "), plain);

// The user moves a boundary; the text is still whole and untouched chunks keep their id.
const marks = m.manuscript.chapters.map(({ start, title }) => ({ start, title }));
const keepId = m.manuscript.chunks[2].chunkId;
const moved = await ok("PUT", `manuscripts/${mid}/chapters`, { revision: m.manuscript.revision, chapters: marks.slice(0, -1) });
assert.equal(moved.manuscript.chapters.length, 12);
assert.ok(moved.manuscript.chunks.some((c) => c.chunkId === keepId));
await refused(409, /revision/, "PUT", `manuscripts/${mid}/chapters`, { revision: 1, chapters: marks });
await refused(400, /must start at 0/, "PUT", `manuscripts/${mid}/chapters`, { chapters: marks.slice(1) });
const monkey = manuscript.indexOf("🐒");
await refused(400, /inside a character/, "PUT", `manuscripts/${mid}/chapters`, { chapters: [{ start: 0 }, { start: monkey + 1 }] });
m = await ok("PUT", `manuscripts/${mid}/chapters`, { chapters: marks });

// Extraction: real quotes stay, invented ones go, wrong offsets are corrected, one failure is retried alone.
const reply = (src) => JSON.stringify({ items: [
  { kind: "character", name: "Tôn Ngộ Không", aliases: ["Không Có Trong Truyện"], quote: "Tôn Ngộ Không nhảy lên mây.", start: 0, end: 5 },
  { kind: "character", name: "Đường Tăng", aliases: [], quote: "Đường Tăng: Con đi cẩn thận", start: src.indexOf("Đường Tăng"), end: 0 },
  { kind: "scene", name: "Quán trọ Gió Lành", aliases: [], quote: "Quán trọ Gió Lành nằm cuối đường".normalize("NFD"), start: 0, end: 0 },
  { kind: "character", name: "Trư Bát Giới", aliases: [], quote: "Trư Bát Giới ăn hết mâm cỗ.", start: 0, end: 0 },
  { kind: "prop", name: "Gậy sắt", aliases: [], quote: "ngọn đèn số", start: 0, end: 0 }
] });
const story1 = m.manuscript.chunks.filter((c) => manuscript.slice(c.start, c.end).includes("Tôn Ngộ Không"));
assert.equal(story1.length, 12);
for (const c of m.manuscript.chunks) {
  const src = manuscript.slice(c.start, c.end);
  const prompt = await ok("GET", `manuscripts/${mid}/chunks/${c.chunkId}`);
  assert.ok(prompt.user.includes(src));
  if (c === story1[4]) await ok("POST", `manuscripts/${mid}/chunks/${c.chunkId}/result`, { error: "engine timeout" });
  else await ok("POST", `manuscripts/${mid}/chunks/${c.chunkId}/result`, { raw: story1.includes(c) ? "```json\n" + reply(src) + "\n```" : "[]", engine: "test" });
}
m = await ok("GET", `manuscripts/${mid}`);
assert.deepEqual(m.manuscript.chunks.filter((c) => c.status === "failed").map((c) => c.chunkId), [story1[4].chunkId]);
await refused(409, /not been extracted/, "POST", `manuscripts/${mid}/commit-library`, {});
await ok("POST", `manuscripts/${mid}/chunks/${story1[4].chunkId}/result`, { raw: { items: Array(61).fill({}) } });
m = await ok("GET", `manuscripts/${mid}`);
assert.match(m.manuscript.chunks.find((c) => c.chunkId === story1[4].chunkId).error, /limit is 60/, "too many items is an error, not a cut");
m = await ok("POST", `manuscripts/${mid}/chunks/${story1[4].chunkId}/result`, { raw: reply(manuscript.slice(story1[4].start, story1[4].end)) });
const stored = m.groups.flatMap((g) => g.items);
assert.equal(stored.length, 36);
for (const it of stored) assert.equal(manuscript.slice(it.start, it.end), it.quote, "every stored quote is at its stored place");
assert.deepEqual([...new Set(m.manuscript.chunks.flatMap((c) => c.dropped.map((d) => `${d.name}:${d.reason}`)))].sort(), ["Gậy sắt:quote_lacks_name", "Trư Bát Giới:quote_not_in_source"]);
assert.ok(m.groups.every((g) => g.aliases.length === 0), "an alias that is not in the text is dropped");
assert.equal(m.groups.length, 3, "equal names merged by themselves");

// "Ngộ Không" may be "Tôn Ngộ Không": the user decides.
const last = story1.at(-1);
const extra = JSON.parse(reply(manuscript.slice(last.start, last.end)));
extra.items.push({ kind: "character", name: "Ngộ Không", aliases: [], quote: "Tôn Ngộ Không nói", start: 0, end: 0 });
m = await ok("POST", `manuscripts/${mid}/chunks/${last.chunkId}/result`, { raw: extra });
assert.equal(m.questions.length, 1);
assert.equal(m.questions[0].reason, "name_inside_name");
await refused(409, /name question/, "POST", `manuscripts/${mid}/commit-library`, {});
m = await ok("POST", `manuscripts/${mid}/merge`, { a: m.questions[0].a, b: m.questions[0].b, same: true });
assert.equal(m.questions.length, 0);
await refused(409, /waiting for review/, "POST", `manuscripts/${mid}/commit-library`, {});
assert.equal((await call("GET", "series/tay-du/library")).body.library.characters.length, 0, "nothing is written before review");
m = await ok("POST", `manuscripts/${mid}/review`, { decisions: Object.fromEntries(m.groups.map((g) => [g.groupId, "accepted"])) });
const wrote = await ok("POST", `manuscripts/${mid}/commit-library`, {});
assert.deepEqual(wrote.library.characters.map((c) => c.characterId), ["ton-ngo-khong", "duong-tang"]);
assert.deepEqual(wrote.library.characters[0].aliases, ["Ngộ Không"]);
assert.equal(wrote.library.scenes[0].evidence.manuscriptId, mid);
assert.equal((await ok("POST", `manuscripts/${mid}/commit-library`, {})).added.length, 0, "writing twice adds nothing");

const ch = await ok("POST", `manuscripts/${mid}/chapters/2/commit`, {});
assert.equal(ch.parts, 1);
const speakers = ch.episode.panels.map((p) => [p.bubbles["vi-VN"][0]?.text || "", p.layers.character.characterId]);
assert.deepEqual(speakers.filter(([t]) => t), [["Sư phụ đợi con một chút!", "ton-ngo-khong"], ["Con đi cẩn thận 🐒.", "duong-tang"], ["Ai ở ngoài kia?", ""]]);
assert.deepEqual(ch.issues.map((i) => i.reason), ["unknown_speaker"], "an unknown speaker is left blank and reported");
await refused(409, /already exists/, "POST", `manuscripts/${mid}/chapters/2/commit`, {});
await ok("POST", `manuscripts/${mid}/chapters/2/commit`, { overwrite: true });

// A chapter that did not move keeps its draft; one that moved can still be replaced on request.
const draftIds = (await ok("GET", `manuscripts/${mid}`)).manuscript.episodes["2"].ids;
const sameMarks = m.manuscript.chapters.map(({ start, title }) => ({ start, title }));
const split = await ok("PUT", `manuscripts/${mid}/chapters`, { chapters: sameMarks });
assert.deepEqual(split.manuscript.episodes["2"].ids, draftIds);

// Long names: each chapter keeps its own draft, whatever the episode store does to ids.
{
  const slug = "a-very-long-series-name-that-fills-the-whole-id-x";
  const book = await ok("POST", `manuscripts?seriesSlug=${slug}`, new TextEncoder().encode("Chương 1\n\nMưa rơi.\n\nChương 2\n\nNắng lên.\n"), plain);
  for (const c of book.manuscript.chunks) await ok("POST", `manuscripts/${book.manuscript.manuscriptId}/chunks/${c.chunkId}/result`, { raw: "[]", engine: "test" });
  const made = [];
  for (const n of [1, 2]) made.push((await ok("POST", `manuscripts/${book.manuscript.manuscriptId}/chapters/${n}/commit`, {})).episode.episodeId);
  assert.equal(new Set(made).size, 2);
  for (const e of made) { assert.ok(e.length <= 48); assert.equal((await getEpisode(e)).episodeId, e); }
}
assert.equal(storeId("tay-du-ch001"), "tay-du-ch001", "short ids stay as they are");
assert.notEqual(storeId("Tap_1"), storeId("tap-1"));
assert.equal(storeId("x".repeat(60), 42).length, 42);
assert.equal(hasWords("gió thổi quanh nhà", "an"), false);
assert.equal(hasWords("chàng an nói", "an"), true);
for (const [text, name] of [["孫悟空跳上雲端。", "孫悟空"], ["太郎は走った。", "太郎"], ["지수는 웃었다.", "지수"]]) assert.equal(hasWords(text, name), true);

const cast = makeCast([{ characterId: "a", name: "An", aliases: ["Bé"] }, { characterId: "b", name: "Bình", aliases: ["Bé"] }]);
for (const [text, who, reason] of [
  ["An nói với Bình: Đi thôi!", "a", ""], ["Bé: Chào!", "", "unknown_speaker"], ["LÍNH GÁC: Đứng lại!", "", "unknown_speaker"], ["- Đi thôi - Bình đáp.", "b", ""],
  ["“Nhìn kìa, Bình!” An kêu lên.", "a", ""], ["Trời: xanh ngắt.", "", "unknown_speaker"], ["An và Bình cùng im lặng.", "", ""],
  // Who is spoken to, or who listens, is never taken for the speaker.
  ["“Chào ngươi.” Một giọng lạ nói với An.", "", "unknown_speaker"], ["“Cứu tôi với!” Một tiếng hét vang lên sau lưng An.", "", "unknown_speaker"], ["“Ngươi là ai?” Bình nghe An hỏi.", "a", ""], ["“Come in,” said An.", "a", ""], ["An toàn là trên hết.", "a", ""],
  // Two people before one verb: it can be either, so it is left to the user.
  ...["An nhìn Bình hỏi.", "An quay sang Bình nói.", "An nắm tay Bình nói.", "An hỏi rồi Bình đáp.", "Hắn nhìn An nói.", "Mẹ An nói.", "An không nói gì.", "An bị hắn quát.", "An nghe Bình gọi liền đáp.", "An để hắn nói.", "An đợi lão nói xong.", "An định nói nhưng thôi.", "An watched as he said.", "An's mother said.", "An was asked by the guard."].map((t) => [`“Đi thôi.” ${t}`, "", "unknown_speaker"]),
  ["“Where?” a stranger asked An.", "", "unknown_speaker"], ["“Đi.” Nghe Bình nói xong, hắn bỏ đi.", "", "unknown_speaker"], ["“Đi.” Nhìn Bình, An nói.", "a", ""], ["“Đi.” Nghe Bình hỏi, An đáp.", "a", ""], ["“Đi.” Rồi An khẽ nói.", "a", ""], ["“Đi.” Ông An nói.", "a", ""], ["“Đi.” Cuối cùng An nói.", "a", ""], ["“Go.” Suddenly An cried.", "a", ""], ["“Đi.” An quát hỏi.", "a", ""]
]) { const r = readBeat(text, cast); assert.deepEqual([r.characterId, r.reason], [who, reason], text); }

// Long chapter: everything reaches a panel; nothing is cut.
const long = Array.from({ length: 90 }, (_, i) => `“Câu số ${i}.” An nói. ${"Gió thổi qua cánh đồng dài. ".repeat(i % 25)}`).join("\n\n");
const beats = beatsOf(long, 0, long.length, cast);
const squash = (s) => s.replace(/\s+/g, "");
assert.equal(squash(beats.map((b) => long.slice(b.start, b.end)).join("")), squash(long));
assert.ok(beats.length > 72);

// Quick Create used to give every panel to the first character.
const quick = buildQuickCreateEpisode({ script: "LINH: Mở cửa!\n\nKAEL: Không được.\n\nBÓNG LẠ: Ta đây.\n\nMưa rơi.", panelCount: 4, characters: [{ name: "Linh" }, { name: "Kael" }] }, 1_800_000_000_000);
assert.deepEqual(quick.panels.map((p) => p.layers.character.characterId), ["linh", "kael", "", "linh"]);
assert.deepEqual(quick.unresolvedSpeakers, [{ panelIndex: 3, speaker: "BÓNG LẠ" }]);

// ---------------------------------------------------------------------------------------------
// #46 Series library
// ---------------------------------------------------------------------------------------------
const lib = async (verb, body) => ok("POST", `series/tay-du/library/${verb}`, body);
const change = async (change_, extraBody = {}) => {
  const p = await lib("preview", { change: change_ });
  return { preview: p, result: await lib("apply", { change: change_, token: p.token, mode: "draft_panels", ...extraBody }) };
};
const strip = (e) => { const { lww, ...rest } = e; return rest; };
const monk = { characterId: "duong-tang", name: "Đường Tăng", outfit: "Cà sa đỏ", primaryHex: "#aa0000", looks: [{ lookId: "monk", name: "Nhà sư", outfit: "Áo nâu" }, { lookId: "emperor", name: "Hoàng đế", outfit: "Long bào", primaryHex: "#ffcc00", episodeRange: { from: 5, to: 9 } }] };
// The draft from chapter 2 already draws this character, so the new outfit reaches it.
const first = await change({ kind: "character", item: monk });
assert.deepEqual(first.preview.panels.map((p) => p.episodeId), ["tay-du-ch002"]);
await change({ kind: "scene", item: { sceneId: "temple", name: "Chùa", setting: "Sân chùa" } });
await change({ kind: "prop", item: { propId: "staff", name: "Tích trượng" } });
await change({ kind: "prop", item: { propId: "bowl", name: "Bình bát" } });
for (const n of [1, 5, 7]) await ok("POST", "episodes", { episodeId: `tay-du-ep0${n}`, seriesSlug: "tay-du", title: `Tập ${n}`, panelCount: 4 });
await ok("POST", "episodes", { episodeId: "tay-du-ep08", seriesSlug: "tay-du", title: "Tập 8", template: "cyber-lotus" });
const attach = (episodeId, panelIndexes, refs) => lib("attach", { episodeId, panelIndexes, refs });
await attach("tay-du-ep01", [1, 2], { characterId: "duong-tang", lookId: "monk", sceneId: "temple", propIds: ["staff"] });
const byRange = await attach("tay-du-ep05", [1, 2, 3], { characterId: "duong-tang" });
assert.equal(byRange.episode.panels[0].libraryRefs.lookId, "emperor", "the episode range picks the look");
assert.equal(byRange.episode.panels[0].libraryRefs.resolved.character.primaryHex, "#ffcc00");
await attach("tay-du-ep07", [4], { characterId: "duong-tang", lookId: "" });
await attach("tay-du-ep08", [2], { characterId: "duong-tang", lookId: "emperor" });
const published = await ok("POST", "episodes/tay-du-ep08/publish", { ownerApproved: true });
assert.equal(published.published, true);

const panelsMarked = async () => {
  const out = [];
  for (const e of (await ok("GET", "episodes")).episodes) for (const p of (await getEpisode(e.episodeId)).panels) if (p.libraryStatus) out.push(`${e.episodeId}#${p.panelIndex}`);
  return out.sort();
};
for (const e of ["tay-du-ch002"]) await lib("acknowledge", { episodeId: e, panelIndexes: [1, 2, 3, 4, 5, 6] });
assert.deepEqual(await panelsMarked(), []);

// Editing look "emperor" leaves the "monk" panels alone; the preview equals the marks; published stays pinned.
const before01 = await getEpisode("tay-du-ep01"), before08 = await getEpisode("tay-du-ep08");
const emperor2 = structuredClone(monk); emperor2.looks[1].outfit = "Long bào xanh";
const edit = await change({ kind: "character", item: emperor2 });
const listed = edit.preview.panels.filter((p) => !p.published).map((p) => `${p.episodeId}#${p.panelIndex}`).sort();
assert.deepEqual(listed, ["tay-du-ep05#1", "tay-du-ep05#2", "tay-du-ep05#3"]);
assert.deepEqual(await panelsMarked(), listed, "preview and marks are the same set");
assert.deepEqual(edit.preview.panels.filter((p) => p.published).map((p) => p.episodeId), ["tay-du-ep08"]);
assert.deepEqual(await getEpisode("tay-du-ep01"), before01);
assert.deepEqual(await getEpisode("tay-du-ep08"), before08);
const again = await ok("POST", "episodes/tay-du-ep08/publish", {});
assert.equal(again.idempotentReplay, true);
assert.equal(again.release.receipt.digest.hex, published.release.receipt.digest.hex, "the published hash did not move");
const ep05 = await getEpisode("tay-du-ep05");
assert.equal(ep05.panels[0].libraryRefs.resolved.character.outfit, "Long bào xanh");
assert.equal(ep05.stages.find((s) => s.step === 5).status, "upstream_changed");

// A base change skips looks that override it; a rename touches nothing; "from this episode" is respected.
const base2 = structuredClone(emperor2); base2.outfit = "Cà sa vàng";
assert.deepEqual((await lib("preview", { change: { kind: "character", item: base2 } })).panels.map((p) => p.episodeId), ["tay-du-ch002", "tay-du-ep07"]);
const renamed = structuredClone(emperor2); renamed.name = "Trần Huyền Trang";
assert.deepEqual((await change({ kind: "character", item: renamed })).preview.panels, []);
const from = await change({ kind: "character", item: { ...renamed, outfit: "Cà sa vàng" } }, { mode: "from_episode", fromEpisodeId: "tay-du-ep05" });
assert.deepEqual(from.result.changed.map((p) => p.episodeId), ["tay-du-ep07"]);
assert.equal((await getEpisode("tay-du-ch002")).panels.find((p) => p.libraryRefs?.characterId === "duong-tang").libraryRefs.resolved.character.outfit, "Cà sa đỏ", "earlier episodes keep the old version");

// An edit to one item leaves the other pins of the same panel on the version they were drawn from.
const staff2 = { propId: "staff", name: "Tích trượng", description: "Gỗ mun" };
const keep = (await getEpisode("tay-du-ep01")).panels[0].libraryRefs;
const staffEdit = await change({ kind: "prop", item: staff2 });
const repinned = (await getEpisode("tay-du-ep01")).panels[0].libraryRefs;
assert.deepEqual(staffEdit.preview.panels.map((p) => `${p.episodeId}#${p.panelIndex}`), ["tay-du-ep01#1", "tay-du-ep01#2"]);
assert.equal(repinned.resolved.props[0].description, "Gỗ mun");
assert.deepEqual([repinned.versions.character, repinned.resolved.character, repinned.versions.scene], [keep.versions.character, keep.resolved.character, keep.versions.scene]);
// Panels left on the old version are listed again when the item is saved once more.
assert.deepEqual((await change({ kind: "character", item: { ...renamed, outfit: "Cà sa vàng" } })).result.changed.map((p) => p.episodeId), ["tay-du-ch002"]);

// An episode that refuses the change is reported and can be tried again; a deleted item stays until then.
{
  await attach("tay-du-ep07", [3], { propIds: ["staff"] });
  const real = env.ALIENDB_R2.put;
  env.ALIENDB_R2.put = function (key, ...rest) { return /ep07/.test(key) ? null : real.call(this, key, ...rest); };
  const swap = { kind: "prop", deleteId: "staff", replaceWith: "bowl" };
  const p1 = await lib("preview", { change: swap });
  const r1 = await lib("apply", { change: swap, token: p1.token, mode: "draft_panels" });
  env.ALIENDB_R2.put = real;
  assert.deepEqual(r1.failed.map((f) => f.episodeId), ["tay-du-ep07"]);
  assert.ok(r1.library.props.some((x) => x.propId === "staff"));
  await refused(400, /every draft panel/, "POST", "series/tay-du/library/apply", { change: swap, token: (await lib("preview", { change: swap })).token, mode: "from_episode", fromEpisodeId: "tay-du-ep07" });
  await attach("tay-du-ep01", [1, 2], { propIds: ["staff"] });
}

// In use: no delete without a replacement.
const del = { kind: "prop", deleteId: "staff" };
const blocked = await lib("preview", { change: del });
assert.deepEqual(blocked.blockers.map((b) => b.panelIndex), [1, 2, 3]);
await refused(409, /replacement/, "POST", "series/tay-du/library/apply", { change: del, token: blocked.token, mode: "draft_panels" });
assert.equal((await change({ ...del, replaceWith: "bowl" })).result.library.props.some((x) => x.propId === "staff"), false);
assert.deepEqual((await getEpisode("tay-du-ep01")).panels[0].libraryRefs.propIds, ["bowl"]);
const noMonk = structuredClone(renamed); noMonk.looks = [renamed.looks[1]];
assert.equal((await lib("preview", { change: { kind: "character", item: noMonk } })).blockers[0].reason, "look_in_use");
await refused(409, /after the preview/, "POST", "series/tay-du/library/apply", { change: { kind: "character", item: base2 }, token: "stale", mode: "draft_panels" });

// Old episodes know nothing of the library and still work.
const old = await getEpisode("tay-du-ep07");
assert.equal(old.panels[0].libraryRefs, undefined);

// ---------------------------------------------------------------------------------------------
// #47 Story graphs
// ---------------------------------------------------------------------------------------------
const L = (en) => ({ vi: en, en });
const small = (over) => ({ schema: "story.graph.v1", start: "a", variables: [{ id: "v", min: 0, max: 3 }], segments: [{ id: "a" }, { id: "b" }], choices: [{ id: "go", from: "a", to: "b", text: L("go") }], endings: [{ id: "end", segmentId: "b" }], ...over });
const check = async (graph) => (await ok("POST", "story-graphs/check", { graph })).report;
assert.equal((await check(small())).verdict, "pass");
const FAULTS = {
  dead_end: [small({ endings: [] }), "error"],
  missing_target: [small({ choices: [...small().choices, { id: "bad", from: "a", to: "nowhere", text: L("x") }] }), "error"],
  auto_loop: [small({ segments: [{ id: "a" }, { id: "b" }, { id: "c" }], choices: [{ id: "go", from: "a", to: "b", text: L("go") }, { id: "in", from: "a", to: "c", text: L("in") }, { id: "x", from: "c", to: "c", auto: true, effects: [{ var: "v", op: "add", value: 1 }] }] }), "error"],
  unreachable_segment: [small({ segments: [...small().segments, { id: "c" }], choices: [...small().choices, { id: "c2", from: "c", to: "b", text: L("c") }] }), "warning"],
  unreachable_ending: [small({ segments: [...small().segments, { id: "c" }], endings: [...small().endings, { id: "end2", segmentId: "c" }] }), "warning"],
  no_ending: [small({ choices: [{ id: "stay", from: "a", to: "a", text: L("stay") }] }), "warning"],
  choice_never_shown: [small({ choices: [...small().choices, { id: "secret", from: "a", to: "b", text: L("s"), condition: [{ var: "v", op: ">", value: 2 }] }] }), "warning"]
};
for (const [code, [graph, level]] of Object.entries(FAULTS)) {
  const r = await check(graph);
  assert.ok(r[`${level}s`].some((x) => x.code === code), code);
  assert.equal(r.verdict, level === "error" ? "fail" : "pass", code);
}
const counting = small({ segments: [{ id: "a" }, { id: "c" }, { id: "b" }], choices: [{ id: "s", from: "a", to: "c", text: L("s") }, { id: "leave", from: "c", to: "b", auto: true, condition: [{ var: "v", op: ">=", value: 3 }] }, { id: "again", from: "c", to: "c", auto: true, effects: [{ var: "v", op: "add", value: 1 }] }] });
assert.equal((await check(counting)).verdict, "pass", "an automatic repeat that ends is not a loop");
assert.equal((await check(small({ start: "zz" }))).verdict, "fail");
const wide = small({ variables: [{ id: "v", min: 0, max: 900000 }], choices: [...small().choices, { id: "up", from: "a", to: "a", text: L("up"), effects: [{ var: "v", op: "add", value: 1 }] }] });
const bounded = await check(wide);
assert.deepEqual([bounded.verdict, bounded.complete, bounded.states], ["incomplete", false, 20000]);
const began = performance.now();
assert.equal(story.routes(story.normalizeGraph(small({ variables: [{ id: "v", min: 0, max: 1_000_000 }], choices: [{ id: "up", from: "a", to: "a", text: L("up"), effects: [{ var: "v", op: "add", value: 1 }] }, ...small().choices] }))).routesComplete, false);
assert.ok(performance.now() - began < 1500, "a story with a huge counter is cut short");

// The play-test interpreter and the Alien checker agree on random stories.
let seed = 7;
const rnd = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
function randomGraph() {
  const n = 2 + rnd(6);
  const segments = Array.from({ length: n }, (_, i) => ({ id: `s${i}`, plannedPanels: rnd(5) }));
  const cond = () => Array.from({ length: rnd(3) }, () => ({ var: `v${rnd(2)}`, op: ["==", "!=", "<", "<=", ">", ">="][rnd(6)], value: rnd(5) - 2 }));
  const effects = () => Array.from({ length: rnd(3) }, () => ({ var: `v${rnd(2)}`, op: ["set", "add"][rnd(2)], value: rnd(5) - 2 }));
  return story.normalizeGraph({
    start: "s0", variables: [{ id: "v0", min: -2, max: 2, initial: rnd(3) - 1 }, { id: "v1", min: 0, max: 3 }], segments,
    choices: Array.from({ length: rnd(12) }, (_, i) => ({ id: `c${i}`, from: `s${rnd(n)}`, to: rnd(12) ? `s${rnd(n)}` : "gone", text: L("t"), auto: rnd(4) === 0, condition: cond(), effects: effects() })),
    endings: [{ id: "e", segmentId: `s${n - 1}` }]
  });
}
function walkInJs(g) {
  const seen = new Map(), dead = new Set(), segs = new Set(), taken = new Set(), loops = new Set();
  const todo = [story.startState(g)];
  seen.set(JSON.stringify(todo[0]), 1);
  while (todo.length) {
    const s = todo.pop(), v = story.view(g, s);
    segs.add(s.segmentId);
    if (v.ending) continue;
    for (let cur = s, trail = new Set(); ;) {
      const k = JSON.stringify(cur), w = story.view(g, cur);
      if (!w.auto) break;
      if (trail.has(k)) { loops.add(cur.segmentId); break; }
      trail.add(k); cur = story.take(g, cur, w.auto.id);
    }
    const next = v.auto ? [v.auto] : v.choices.filter((c) => c.open).map((c) => c.choice);
    if (!next.length) dead.add(s.segmentId);
    for (const c of next) {
      taken.add(c.id);
      const t = story.take(g, s, c.id), k = JSON.stringify(t);
      if (g.segments.some((x) => x.id === t.segmentId) && !seen.has(k)) { seen.set(k, 1); todo.push(t); }
    }
  }
  return { states: seen.size, dead: [...dead].sort(), segs, taken, loops: loops.size > 0 };
}
let loopCount = 0, deadCount = 0;
for (let i = 0; i < 1500; i++) {
  const g = randomGraph(), r = story.checkGraph(g, wasm), js = walkInJs(g);
  const at = JSON.stringify(g);
  assert.equal(r.states, js.states, at);
  assert.deepEqual(r.errors.filter((e) => e.code === "dead_end").map((e) => e.segmentId).sort(), js.dead, at);
  assert.equal(r.errors.some((e) => e.code === "auto_loop"), js.loops, at);
  assert.deepEqual(new Set(r.warnings.filter((w) => w.code.startsWith("unreachable")).map((w) => w.segmentId)), new Set(g.segments.map((s) => s.id).filter((s) => !js.segs.has(s))), at);
  assert.deepEqual(new Set(r.warnings.filter((w) => w.code === "choice_never_shown").map((w) => w.choiceId)), new Set(g.choices.map((c) => c.id).filter((c) => !js.taken.has(c))), at);
  assert.equal(r.warnings.some((w) => w.code === "no_ending"), !js.segs.has(g.endings[0].segmentId), at);
  loopCount += js.loops; deadCount += js.dead.length > 0;
}
assert.ok(loopCount > 20 && deadCount > 200, `the random stories cover loops (${loopCount}) and dead ends (${deadCount})`);

// Native and WASM give the same bytes.
const NATIVE = "build/story-graph-cli";
let parity = "skipped (no Alien compiler)";
if (fs.existsSync(NATIVE)) {
  const packets = [...Object.values(FAULTS).map(([g]) => g), small(), counting, wide, story.sampleGraph()].map((g) => story.encodeGraph(story.normalizeGraph(g)));
  packets.push(packets[0].slice(0, -1), new Uint8Array([2]));
  packets.forEach((p, i) => {
    fs.writeFileSync("build/story.bin", p);
    assert.equal(execFileSync(NATIVE, [], { encoding: "utf8" }).trim(), JSON.stringify(story.runChecker(wasm, p)), `packet ${i}`);
  });
  parity = `${packets.length} packets`;
}

// Sample story: 7 segments, 2 choice points, 2 endings, playable with no pictures.
const { graph: sample } = await ok("GET", "story-graphs/sample");
assert.equal(sample.segments.length, 7);
await ok("PUT", "story-graphs/lantern", { graph: { ...sample, seriesSlug: "tay-du" }, revision: 0 });
await refused(409, /revision/, "PUT", "story-graphs/lantern", { graph: sample, revision: 0 });
const report = await check(sample);
assert.deepEqual([report.verdict, report.workload.totalPanels, report.workload.routes.length], ["pass", 24, 3]);
let s = story.startState(sample);
const trail = [];
for (;;) {
  const v = story.view(sample, s);
  trail.push(s.segmentId);
  if (v.ending) { assert.equal(v.ending.id, "end-dawn"); break; }
  s = story.take(sample, s, v.auto ? v.auto.id : v.choices.find((c) => c.open).choice.id);
}
assert.deepEqual(trail, ["gate", "help", "middle", "dark", "dawn"]);
{
  const gid = "a-branching-story-with-a-rather-long-name-1", seg = "the-first-segment";
  await ok("PUT", `story-graphs/${gid}`, { graph: { ...small({ start: `${seg}-1`, segments: [1, 2].map((n) => ({ id: `${seg}-${n}`, script: "Mưa rơi." })), choices: [{ id: "go", from: `${seg}-1`, to: `${seg}-2`, text: L("go") }], endings: [{ id: "end", segmentId: `${seg}-2` }] }), seriesSlug: "tay-du" }, revision: 0 });
  const ids = [];
  for (const n of [1, 2]) ids.push((await ok("POST", `story-graphs/${gid}/segments/${seg}-${n}/draft`, {})).graph.segments[n - 1].panels[0].episodeId);
  assert.notEqual(ids[0], ids[1]);
  for (const e of ids) assert.equal((await getEpisode(e)).episodeId, e);
}
const drafted = await ok("POST", "story-graphs/lantern/segments/gate/draft", {});
assert.deepEqual(drafted.graph.segments[0].panels, [{ episodeId: "lantern-gate", from: 1, to: 2 }]);
const exported = await ok("GET", "story-graphs/lantern/export");
assert.equal(JSON.stringify(exported).includes("script"), false, "scripts stay out of the reader's copy");
await ok("PUT", "story-graphs/broken", { graph: FAULTS.dead_end[0], revision: 0 });
await refused(422, /cannot be exported/, "GET", "story-graphs/broken/export");
await refused(400, /unknown variable/, "POST", "story-graphs/check", { graph: small({ choices: [{ id: "g", from: "a", to: "b", text: L("g"), condition: [{ var: "zz", op: "==", value: 1 }] }] }) });
assert.equal(story.parseGraphReply("Here:\n```json\n" + JSON.stringify(sample) + "\n```").segments.length, 7);

// ---------------------------------------------------------------------------------------------
// #48 Canvas
// ---------------------------------------------------------------------------------------------
await ok("POST", "episodes", { episodeId: "board-ep", seriesSlug: "tay-du", title: "Board", panelCount: 24 });
const start = await getEpisode("board-ep");
const laid = canvas.episodeCards(start, new Date().toISOString());
assert.equal(laid.cards.filter((c) => c.kind === "panel").length, 24);
const picture = `/v1/studio/assets/${"ab".repeat(32)}`;
const cards = [...laid.cards, { cardId: "pic", kind: "image", title: "New", x: 0, y: 0, status: "ready", data: { assetUrl: picture } }, { cardId: "plan", kind: "image", x: 0, y: 0, status: "planned", data: {} }];
let board = (await ok("PUT", "canvases/b1", { canvas: { seriesSlug: "tay-du", cards, edges: laid.edges, view: { x: 5, y: -7, zoom: 0.5 } }, revision: 0 })).canvas;
assert.deepEqual(await getEpisode("board-ep"), start, "saving the canvas does not touch the episode");
const target = { cardId: "pic", episodeId: "board-ep", panelIndex: 9 };
const seen = await ok("POST", "canvases/b1/preview", target);
assert.equal(seen.after.layers.background.assetUrl, picture);
assert.deepEqual(await getEpisode("board-ep"), start, "a preview does not touch the episode");
await refused(409, /preview/, "POST", "canvases/b1/commit", { ...target, token: "guess" });
await refused(409, /finished card/, "POST", "canvases/b1/preview", { ...target, cardId: "plan" });
const put = await ok("POST", "canvases/b1/commit", { ...target, token: seen.token });
const after = await getEpisode("board-ep");
assert.deepEqual(after.panels.filter((p) => p.panelIndex !== 9), start.panels.filter((p) => p.panelIndex !== 9), "the other 23 panels are unchanged");
assert.deepEqual(after.panels[8].alternates[0].panel, start.panels[8], "the old panel is kept as a version");
const undone = await ok("POST", "canvases/b1/undo", { commitId: put.commit.commitId });
assert.deepEqual(strip(await getEpisode("board-ep")).panels, start.panels);
await refused(409, /already undone/, "POST", "canvases/b1/undo", { commitId: put.commit.commitId });
const seen2 = await ok("POST", "canvases/b1/preview", target);
const put2 = await ok("POST", "canvases/b1/commit", { ...target, token: seen2.token });
await ok("POST", "episodes/board-ep/panels/batch", { panels: [{ panelIndex: 9, title: "Edited later" }] });
await refused(409, /edited after/, "POST", "canvases/b1/undo", { commitId: put2.commit.commitId });
// When the episode cannot be written, the canvas holds no record of a change that did not happen.
{
  const before = (await ok("GET", "canvases/b1")).canvas;
  const token = (await ok("POST", "canvases/b1/preview", { ...target, panelIndex: 3 })).token;
  const real = env.ALIENDB_R2.put;
  env.ALIENDB_R2.put = function (key, ...rest) { return /board-ep/.test(key) ? null : real.call(this, key, ...rest); };
  const r = await call("POST", "canvases/b1/commit", { ...target, panelIndex: 3, token });
  env.ALIENDB_R2.put = real;
  assert.ok(r.status >= 400, `refused: ${r.status}`);
  const { revision, updatedAt, ...after_ } = (await ok("GET", "canvases/b1")).canvas;
  const { revision: _r, updatedAt: _u, ...before_ } = before;
  assert.deepEqual(after_, before_);
}
board = (await ok("GET", "canvases/b1")).canvas;
assert.deepEqual([board.view, board.cards.length, board.cards.find((c) => c.cardId === "pic").history.length], [{ x: 5, y: -7, zoom: 0.5 }, cards.length, 2]);
assert.equal(undone.canvas.commits[0].undone, true);
await refused(409, /revision/, "PUT", "canvases/b1", { canvas: { cards: [] }, revision: 1 });
await refused(400, /unknown card/, "PUT", "canvases/b2", { canvas: { cards: [], edges: [{ edgeId: "e", from: "x", to: "y" }] }, revision: 0 });
const variants = canvas.planVariants(board.cards.find((c) => c.cardId === "pic"), { count: 3, prompt: "rain", seeds: [1, 2, 3], taken: new Set(board.cards.map((c) => c.cardId)), nowIso: "t" });
assert.deepEqual([variants.cards.map((c) => c.status), variants.edges.every((e) => e.kind === "reference")], [["planned", "planned", "planned"], true]);
const plan = canvas.parseChain('{"steps":[{"title":"Look","kind":"note","prompt":"mood"},{"kind":"image","prompt":"rain street","from":[0]}]}', { origin: { x: 0, y: 0 }, prefix: "as1", nowIso: "t" });
assert.deepEqual([plan.cards.map((c) => c.status), plan.edges.length], [["proposed", "proposed"], 1]);
assert.throws(() => canvas.parseChain('{"steps":[{"kind":"image","prompt":"x","from":[3]}]}', { origin: { x: 0, y: 0 }, prefix: "p", nowIso: "t" }));

// Unknown operations and hostile ids are refused.
await refused(400, /address is not valid/, "GET", "manuscripts/%E0%A4%A");
await refused(404, /No such operation/, "GET", "canvases/b1/nothing");
await refused(400, /must be 1 to 64/, "GET", "manuscripts/..%2F..%2Fsecret");
await refused(404, /not found/, "GET", "story-graphs/none");

// A name used once in this part but again elsewhere in the manuscript is still found.
{
  const { scanNames } = await import("../site/studio_core/manuscript.mjs");
  const part = "Tôn Ngộ Không nhảy lên mây.\n";
  assert.deepEqual(scanNames(part), []);
  assert.deepEqual(scanNames(part, part + part).map((x) => x.name), ["Tôn Ngộ Không"]);
}

// A pinned look colours only its own panel; panels without one keep the episode's cast colours.
{
  const { renderPanelSvg } = await import("../cloud/studio_svg.mjs");
  const cast = [{ characterId: "a", name: "A", primaryHex: "#112233", secondaryHex: "#ccfbf1" }];
  const panel = (libraryRefs) => ({ panelIndex: 1, layers: { character: { characterId: "a", visible: true } }, bubbles: {}, libraryRefs });
  const draw = (p) => renderPanelSvg({ episodeId: "e", characters: cast, panels: [p] }, p, "vi-VN");
  const pinned = draw(panel({ resolved: { character: { characterId: "a", primaryHex: "#aa5511", secondaryHex: "" } } }));
  assert.ok(pinned.includes("#aa5511") && !pinned.includes("#112233"), "pinned look colour");
  assert.ok(draw(panel(undefined)).includes("#112233"), "cast colour");
}

// Every wording in the workspace has a Vietnamese version, and none is left over.
const { VI } = await import("../site/studio_production/strings.mjs");
const code = ["site/studio_production.mjs", ...fs.readdirSync("site/studio_production").filter((f) => f !== "strings.mjs").map((f) => `site/studio_production/${f}`)].map((f) => fs.readFileSync(f, "utf8")).join("\n");
const used = new Set([...code.matchAll(/\bT\(("(?:[^"\\]|\\.)*")/g)].map((x) => JSON.parse(x[1])));
assert.deepEqual([...used].filter((x) => !VI[x]), [], "wording without Vietnamese");
const slots = (x) => [...x.matchAll(/\{\w+\}/g)].map((x_) => x_[0]).sort().join();
for (const [en, vi] of Object.entries(VI)) assert.equal(slots(vi), slots(en), en);

quiet(`[PRODUCTION WORKSPACE] PASS | manuscript=${bytes.length}B/13 chapters, 36 quotes verified | library preview=marks | story checker vs interpreter: 1500 random graphs (${loopCount} loops, ${deadCount} dead ends), native=wasm: ${parity} | canvas 1/24 panels changed, undo ok`);
