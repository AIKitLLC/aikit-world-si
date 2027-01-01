/**
 * Prose or script to draft episodes. Every panel records the source range it came from and
 * names a character only when the text says who it is. Pure functions only.
 */
import { LOCALES, isWord, nameKey, storeId } from "./guard.mjs";
import { bodyRange, lines } from "./manuscript.mjs";

export const PANELS_PER_EPISODE = 24;
const BEAT_CHARS = 480;
const MERGE_CHARS = 280;
const SAYS = /(?<![\p{L}\p{M}])(?:nói|hỏi|đáp|bảo|quát|kêu|thưa|gọi|hét|than|thì thầm|trả lời|rằng|said|says|asked|asks|replied|shouted|whispered|cried)(?![\p{L}\p{M}])/iu;
/** Words that make the following name a listener or a place, not the speaker. */
const NOT_SUBJECT = /(?<![\p{L}\p{M}])(?:với|(?<!cuối )cùng|cạnh|bên|sau|trước|lưng|của|cho|về|gần|to|with|behind|beside|near|of|at|for|from)\s+$/iu;
/** "…," said An. Not "a stranger asked An": nobody may stand before the verb. */
const SAID_BEFORE = /^\s*(?:said|says|asked|asks|replied|shouted|whispered|cried)\s+$/iu;
/** The next name is the one heard: "An nghe Bình hỏi". */
const HEARD = /(?<![\p{L}\p{M}])(?:nghe|nghe thấy|nghe tiếng|heard)\s+$/iu;
/** All that may stand before the one who speaks: "Hắn nhìn An nói" and "Mẹ An nói" are about someone else. */
const OPENING = /^\s*(?:(?:rồi|thì|và|nhưng|lúc này|bấy giờ|khi đó|bỗng|bỗng nhiên|đột nhiên|cuối cùng|ông|bà|cô|chú|anh|chị|then|and|but|so|suddenly|finally|mr\.?|mrs\.?|ms\.?)\s+)*$/iu;
/** Between the name and the verb, these turn it round: "An không nói", "An bị hắn quát", "An's mother said". */
const TURNED = /^['’]s(?!\p{L})|(?<![\p{L}\p{M}])(?:không|chẳng|chưa|bị|được|nghe|thấy|để|đợi|chờ|nhớ|định|was|were|not|never|heard|saw|watched|waited|while|as)(?![\p{L}\p{M}])/iu;
const CLAUSE = /[,.;:!?]/;
const LABEL_ONLY = /^(?:setup|twist|punchline|panel|beat|scene|cliffhanger|khung|cảnh|action|narrator|người dẫn|sfx)$/iu;
const QUOTED = /[“"«]([^”"»]+)[”"»]/u;
const DASHED = /^[-–—]\s*(.+)$/su;

/** Names and aliases that point at exactly one character; shared ones map to null. */
export function makeCast(characters) {
  const cast = new Map();
  for (const c of characters) {
    for (const n of [c.name, ...(c.aliases || [])]) {
      const k = nameKey(n);
      if (k) cast.set(k, cast.has(k) && cast.get(k) !== c.characterId ? null : c.characterId);
    }
  }
  return new Map([...cast].sort((a, b) => b[0].length - a[0].length));
}

/** Known names in reading order. A longer name hides the shorter one inside it. */
export function mentions(text, cast) {
  const key = nameKey(text);
  const used = new Uint8Array(key.length);
  const found = [];
  for (const [name, characterId] of cast) {
    for (let at = key.indexOf(name); at >= 0; at = key.indexOf(name, at + name.length)) {
      const end = at + name.length;
      if (used[at] || !isWord(key, at, end)) continue;
      used.fill(1, at, end);
      found.push({ at, end, name, characterId });
    }
  }
  return { key, found: found.sort((a, b) => a.at - b.at) };
}

/** Who speaks in a narration fragment such as "Ngộ Không nói với sư phụ". Null unless the text says so. */
function speakerIn(fragment, cast) {
  const { key, found } = mentions(fragment, cast);
  const ids = new Set();
  found.forEach((m, i) => {
    const before = key.slice(0, m.at).split(CLAUSE).at(-1);
    // Up to the next name: in "Đường Tăng nghe Ngộ Không hỏi" the verb belongs to the second one.
    const after = key.slice(m.end, Math.min(m.end + 24, found[i + 1]?.at ?? key.length)).split(CLAUSE)[0];
    if (SAID_BEFORE.test(before)) ids.add(m.characterId);
    const verb = SAYS.exec(after);
    if (!verb || NOT_SUBJECT.test(before)) return;
    const named = i > 0 && !CLAUSE.test(key.slice(found[i - 1].end, m.at));
    const heard = HEARD.test(before);
    if (heard && !named) return;
    // "An nhìn Bình hỏi" can be either of them, and in "An nghe Bình gọi liền đáp" it is An after all: nobody is named.
    const clear = named ? heard && !SAYS.test(after.slice(verb.index + verb[0].length)) : OPENING.test(before);
    ids.add(clear && !TURNED.test(after.slice(0, verb.index)) ? m.characterId : null);
  });
  return ids.size === 1 && !ids.has(null) ? [...ids][0] : null;
}

const PROPER_NAME = /^\p{Lu}[\p{L}\p{M}]*(?: \p{Lu}[\p{L}\p{M}]*){0,3}$/u;
const said = (speaker, dialogue, characterId) => ({ speaker, dialogue: dialogue.trim(), characterId: characterId || "", reason: characterId ? "" : "unknown_speaker" });

/** "NAME: words". Null when the part before the colon is not a speaker. */
function labelledBeat(text, cast) {
  const m = /^([^:“"«\n]{1,60}):\s*(\S[\s\S]*)$/u.exec(text);
  if (!m) return null;
  const head = m[1].trim();
  if (LABEL_ONLY.test(head)) return { speaker: "", dialogue: "", characterId: "", reason: "" };
  const known = cast.get(nameKey(head));
  if (known === undefined && !SAYS.test(head) && head !== head.toUpperCase() && !PROPER_NAME.test(head)) return null;
  const who = known === undefined ? speakerIn(head, cast) : known;
  return said(head, QUOTED.exec(m[2])?.[1] ?? m[2].replace(/^[-–—]\s*/, ""), who);
}

/** Speech in quotes or after a dash, with the speaker named around it. */
function spokenBeat(text, cast) {
  const quoted = QUOTED.exec(text);
  if (quoted) return said("", quoted[1], speakerIn(text.replace(quoted[0], " . "), cast));
  const dashed = DASHED.exec(text);
  if (!dashed) return null;
  const [words, ...rest] = dashed[1].split(/\s[-–—]\s/);
  return said("", words, speakerIn(rest.join(" "), cast));
}

/** Splits one beat into who, what they say, and why the speaker is unknown when it is. */
export function readBeat(text, cast) {
  const spoken = labelledBeat(text, cast) || spokenBeat(text, cast);
  if (spoken) return spoken;
  const ids = new Set(mentions(text, cast).found.map((m) => m.characterId));
  return { speaker: "", dialogue: "", characterId: ids.size === 1 && !ids.has(null) ? [...ids][0] : "", reason: "" };
}

function* paragraphs(text, start, end) {
  const spaced = /\n[ \t]*\r?\n/.test(text.slice(start, end));
  let cur = null;
  for (const l of lines(text, start, end)) {
    if (!l.text.trim()) { if (cur) yield cur; cur = null; continue; }
    if (cur && spaced) cur.end = l.end;
    else { if (cur) yield cur; cur = { start: l.start, end: l.end }; }
  }
  if (cur) yield cur;
}

function* sentences(text, p) {
  for (let start = p.start; start < p.end;) {
    let end = Math.min(p.end, start + BEAT_CHARS);
    if (end < p.end) {
      const cut = [...text.slice(start, end).matchAll(/[.!?…”"]\s/g)].pop();
      const space = text.lastIndexOf(" ", end);
      end = cut && cut.index > 80 ? start + cut.index + 2 : space > start + 80 ? space + 1 : end;
    }
    yield { start, end };
    start = end;
  }
}

/** Beats covering all prose in the range; short narration is joined, dialogue stays separate. */
export function beatsOf(text, start, end, cast) {
  const out = [];
  for (const p of paragraphs(text, start, end)) {
    for (const s of sentences(text, p)) {
      const raw = text.slice(s.start, s.end).replace(/\s+/g, " ").trim();
      if (!raw) continue;
      const beat = { ...s, text: raw, ...readBeat(raw, cast) };
      const last = out[out.length - 1];
      const joinable = last && !last.dialogue && !beat.dialogue && last.text.length + raw.length < MERGE_CHARS
        && (!last.characterId || !beat.characterId || last.characterId === beat.characterId);
      if (joinable) Object.assign(last, { end: s.end, text: `${last.text} ${raw}`, characterId: last.characterId || beat.characterId });
      else out.push(beat);
    }
  }
  return out;
}

function draftPanel(beat, panelIndex, locale, names) {
  const known = Boolean(beat.characterId);
  const speaker = beat.dialogue ? (names.get(beat.characterId) || beat.speaker || "?").toUpperCase().slice(0, 40) : "";
  const bubbles = Object.fromEntries(LOCALES.map((l) => [l, []]));
  if (beat.dialogue) {
    bubbles[locale] = [{ bubbleId: `p${panelIndex}-b1-${locale}`, speaker, style: "ellipse", text: beat.dialogue, sfx: "", x: 14, y: 10, width: 248, readingOrder: 1 }];
  }
  const layer = (extra) => ({ visible: true, kind: "svg", content: "", assetUrl: "", ...extra });
  return {
    panelIndex, title: `Panel ${panelIndex}`, camera: panelIndex === 1 ? "wide-establishing" : "medium-shot", lens: panelIndex === 1 ? "24mm" : "35mm",
    description: beat.text, blocking: "", innerMonologue: "", backendSlug: "svg-vector-native", consistencyBps: 9000,
    layers: {
      background: layer({ skyColor: "#0e1c24", groundColor: "#142934", note: "" }),
      character: { ...layer({ characterId: beat.characterId, pose: "standing", note: "" }), visible: known },
      prop: layer({ propType: "none", note: "" }),
      fx: layer({ fxType: "none", note: "" })
    },
    bubbles, sourceRange: { start: beat.start, end: beat.end }, ...(beat.reason ? { speakerIssue: beat.reason } : {})
  };
}

const STAGES = ["world_character_bible", "story_arc_outline", "scene_panel_script", "storyboard_layout", "layered_panel_artwork", "speech_bubbles_locales", "continuity_qc_publish"];
const stagesFor = (nowIso) => STAGES.map((slug, i) => ({
  step: i + 1, slug, status: "ready", selectedOptionId: `s${i + 1}-opt-a`, upstreamSnapshot: "",
  options: [{ optionId: `s${i + 1}-opt-a`, label: "Option A", summary: "Draft from source text", qualityBps: 9000, createdBy: "studio-draft", createdAt: nowIso }]
}));

/** Draft episodes for one stretch of text; as many as needed, 24 panels each. */
export function draftEpisodes({ text, start = 0, end = text.length, episodeId: wantedId, episodeNo, seriesSlug, title, characters, locale = "vi-VN", nowMs = Date.now() }) {
  const episodeId = storeId(wantedId, 48 - "-p9999".length);
  const cast = makeCast(characters);
  const names = new Map(characters.map((c) => [c.characterId, c.name]));
  const body = bodyRange(text, start, end);
  const beats = beatsOf(text, body.start, end, cast);
  const nowIso = new Date(nowMs).toISOString();
  const parts = Math.ceil(beats.length / PANELS_PER_EPISODE);
  const episodes = [];
  for (let p = 0; p < parts; p++) {
    const mine = beats.slice(p * PANELS_PER_EPISODE, (p + 1) * PANELS_PER_EPISODE);
    const panels = mine.map((b, i) => draftPanel(b, i + 1, locale, names));
    const used = new Set(panels.map((x) => x.layers.character.characterId).filter(Boolean));
    const name = parts > 1 ? `${title} (${p + 1}/${parts})` : title;
    episodes.push({
      schemaVersion: "2.0", episodeId: parts > 1 ? `${episodeId}-p${p + 1}` : episodeId, episodeNo, episodePart: p + 1, seriesSlug,
      seriesTitle: seriesSlug, title: name.slice(0, 160), genre: "", defaultLocale: locale, activeLocale: locale,
      securityTier: "org_private", ownerApproved: false, status: "draft",
      world: { setting: "", lighting: "", artStyle: "", palette: [] },
      characters: characters.filter((c) => used.has(c.characterId)).slice(0, 24).map(({ aliases, ...c }) => c),
      arc: { logline: "", act1: "", act2: "", act3: "", cliffhanger: "", tensionCurve: panels.map(() => 50) },
      layout: { mode: "page", gutterPx: 14, columns: 2, pageWidth: 1200, webtoonWidth: 800, showSafeZones: true },
      stages: stagesFor(nowIso), panels, releases: [],
      lww: { writeMs: nowMs, hlcCounter: 0, writerTier: 3, updatedAt: nowIso }, createdAt: nowIso
    });
  }
  const issues = episodes.flatMap((e) => e.panels.filter((x) => x.speakerIssue).map((x) => ({
    episodeId: e.episodeId, panelIndex: x.panelIndex, reason: x.speakerIssue, text: x.description.slice(0, 120)
  })));
  return { episodes, issues, panelCount: beats.length };
}
