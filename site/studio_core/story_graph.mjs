/**
 * story.graph.v1: branching stories the READER steers (not A/B/C production options).
 * Validation, the packet for the Pure-Alien checker, and the play-test interpreter. Pure functions only.
 */
import { fail, id, int, list, obj, oneOf, str, unique } from "./guard.mjs";

export const STORY_LIMITS = Object.freeze({
  segments: 200, choices: 600, variables: 16, endings: 64, slots: 4, value: 1_000_000, states: 20_000, routes: 200, routeSteps: 20_000, routeDepth: 1000, panels: 5000
});
const COMPARE = ["==", "!=", "<", "<=", ">", ">="];
const CHANGE = ["set", "add"];
const MISSING = 65535;

const words = (raw, max, name) => {
  const o = raw === undefined || raw === null ? {} : obj(raw, name);
  return { vi: str(o.vi, max, `${name}.vi`), en: str(o.en, max, `${name}.en`) };
};

function slots(raw, ops, vars, name) {
  return list(raw, STORY_LIMITS.slots, name).map((s, i) => {
    obj(s, `${name}[${i}]`);
    if (!vars.has(s.var)) throw fail(`${name}[${i}] uses unknown variable '${String(s.var).slice(0, 40)}'`);
    return { var: s.var, op: oneOf(s.op, ops, `${name}[${i}].op`), value: int(s.value, -STORY_LIMITS.value, STORY_LIMITS.value, `${name}[${i}].value`) };
  });
}

function variable(raw, i) {
  const at = `variables[${i}]`;
  obj(raw, at);
  const min = int(raw.min ?? 0, -STORY_LIMITS.value, STORY_LIMITS.value, `${at}.min`);
  const max = int(raw.max ?? 100, min, STORY_LIMITS.value, `${at}.max`);
  return { id: id(raw.id, `${at}.id`), label: words(raw.label, 80, `${at}.label`), min, max, initial: int(raw.initial ?? min, min, max, `${at}.initial`) };
}

function segment(raw, i) {
  const at = `segments[${i}]`;
  obj(raw, at);
  const panels = list(raw.panels, 24, `${at}.panels`).map((r, j) => {
    obj(r, `${at}.panels[${j}]`);
    const from = int(r.from, 1, 24, `${at}.panels[${j}].from`);
    return { episodeId: id(r.episodeId, `${at}.panels[${j}].episodeId`), from, to: int(r.to, from, 24, `${at}.panels[${j}].to`) };
  });
  return {
    id: id(raw.id, `${at}.id`), title: words(raw.title, 160, `${at}.title`), script: str(raw.script, 20_000, `${at}.script`),
    panels, plannedPanels: int(raw.plannedPanels ?? 1, 0, STORY_LIMITS.panels, `${at}.plannedPanels`)
  };
}

function choice(raw, i, segs, vars) {
  const at = `choices[${i}]`;
  obj(raw, at);
  if (!segs.has(raw.from)) throw fail(`${at}.from points at unknown segment '${String(raw.from).slice(0, 40)}'`);
  const auto = raw.auto === true;
  const text = words(raw.text, 200, `${at}.text`);
  if (!auto && !text.vi && !text.en) throw fail(`${at}.text needs Vietnamese or English wording`);
  return {
    // "to" may name a missing segment: that is a story error the checker reports.
    id: id(raw.id, `${at}.id`), from: raw.from, to: str(raw.to, 64, `${at}.to`), text, auto,
    whenLocked: raw.whenLocked === "hide" ? "hide" : "show",
    condition: slots(raw.condition, COMPARE, vars, `${at}.condition`), effects: slots(raw.effects, CHANGE, vars, `${at}.effects`)
  };
}

export function normalizeGraph(raw) {
  obj(raw, "story graph");
  if (raw.schema !== undefined && raw.schema !== "story.graph.v1") throw fail("schema must be story.graph.v1");
  const variables = list(raw.variables, STORY_LIMITS.variables, "variables").map(variable);
  const vars = unique(variables.map((v) => v.id), "Variable");
  const segments = list(raw.segments, STORY_LIMITS.segments, "segments").map(segment);
  if (segments.length === 0) throw fail("A story needs at least one segment");
  const segs = unique(segments.map((s) => s.id), "Segment");
  const choices = list(raw.choices, STORY_LIMITS.choices, "choices").map((c, i) => choice(c, i, segs, vars));
  unique(choices.map((c) => c.id), "Choice");
  const endings = list(raw.endings, STORY_LIMITS.endings, "endings").map((e, i) => {
    obj(e, `endings[${i}]`);
    if (!segs.has(e.segmentId)) throw fail(`endings[${i}].segmentId points at unknown segment '${String(e.segmentId).slice(0, 40)}'`);
    return { id: id(e.id, `endings[${i}].id`), segmentId: e.segmentId, title: words(e.title, 160, `endings[${i}].title`) };
  });
  unique(endings.map((e) => e.id), "Ending");
  unique(endings.map((e) => e.segmentId), "Ending segment");
  return {
    schema: "story.graph.v1", graphId: id(raw.graphId ?? "story", "graphId"), seriesSlug: id(raw.seriesSlug ?? "my-series", "seriesSlug"),
    title: words(raw.title, 160, "title"), start: str(raw.start, 64, "start"), variables, segments, choices, endings
  };
}

export const panelsIn = (seg) => (seg.panels.length ? seg.panels.reduce((n, r) => n + r.to - r.from + 1, 0) : seg.plannedPanels);

/** Binary packet read by wasm/ops/comic_story_graph.aln. */
export function encodeGraph(graph, stateCap = STORY_LIMITS.states) {
  const segIndex = new Map(graph.segments.map((s, i) => [s.id, i]));
  const varIndex = new Map(graph.variables.map((v, i) => [v.id, i]));
  const ends = new Set(graph.endings.map((e) => e.segmentId));
  const { variables: vars, segments: segs, choices } = graph;
  const out = new DataView(new ArrayBuffer(12 + vars.length * 12 + segs.length * 4 + choices.length * 72));
  out.setUint8(0, 1);
  out.setUint8(1, vars.length);
  out.setUint16(2, segs.length, true);
  out.setUint16(4, choices.length, true);
  out.setUint16(6, segIndex.get(graph.start) ?? MISSING, true);
  out.setUint32(8, stateCap, true);
  let at = 12;
  for (const v of vars) { for (const n of [v.min, v.max, v.initial]) { out.setInt32(at, n, true); at += 4; } }
  for (const s of segs) { out.setUint8(at, ends.has(s.id) ? 1 : 0); out.setUint16(at + 2, panelsIn(s), true); at += 4; }
  const slot = (s, off, ops) => { out.setUint8(off, varIndex.get(s.var)); out.setUint8(off + 1, ops.indexOf(s.op)); out.setInt32(off + 4, s.value, true); };
  for (const c of choices) {
    out.setUint16(at, segIndex.get(c.from), true);
    out.setUint16(at + 2, segIndex.get(c.to) ?? MISSING, true);
    out.setUint8(at + 4, c.auto ? 1 : 0);
    out.setUint8(at + 5, c.condition.length);
    out.setUint8(at + 6, c.effects.length);
    c.condition.forEach((s, i) => slot(s, at + 8 + i * 8, COMPARE));
    c.effects.forEach((s, i) => slot(s, at + 40 + i * 8, CHANGE));
    at += 72;
  }
  return new Uint8Array(out.buffer);
}

/** Runs the Alien checker inside a loaded aikit-world-si.wasm instance. */
export function runChecker(wasm, packet) {
  if (typeof wasm?.world_wasm_story_graph_check_json !== "function") throw fail("The story checker is not loaded", 503);
  const cap = 262_144;
  const size = Math.max(16, packet.byteLength);
  const inPtr = Number(wasm.alien_wasm_alloc(size)) >>> 0;
  const outPtr = Number(wasm.alien_wasm_alloc(cap)) >>> 0;
  if (!inPtr || !outPtr) throw fail("Not enough memory for the story checker", 503);
  try {
    new Uint8Array(wasm.memory.buffer, inPtr, packet.byteLength).set(packet);
    const n = wasm.world_wasm_story_graph_check_json(inPtr, packet.byteLength, outPtr, cap);
    if (n <= 0) throw fail("The story checker failed", 500);
    return JSON.parse(new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, outPtr, n)));
  } finally {
    wasm.alien_wasm_free(inPtr, size);
    wasm.alien_wasm_free(outPtr, cap);
  }
}

/** Checker report with ids in place of positions, plus the drawing workload. */
export function checkGraph(graph, wasm, stateCap) {
  const raw = runChecker(wasm, encodeGraph(graph, stateCap));
  if (!raw.valid) throw fail(`The story checker refused the graph (code ${raw.error_code})`, 500);
  const named = (x) => ({ code: x.code, segmentId: graph.segments[x.segment]?.id ?? "", choiceId: graph.choices[x.choice]?.id ?? "" });
  return {
    verdict: raw.verdict, complete: raw.complete, states: raw.states, errors: raw.errors.map(named), warnings: raw.warnings.map(named),
    workload: { totalPanels: raw.panels, ...routes(graph) }
  };
}

const HOLDS = { "==": (a, b) => a === b, "!=": (a, b) => a !== b, "<": (a, b) => a < b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, ">=": (a, b) => a >= b };
const holds = (c, vars) => c.condition.every((s) => HOLDS[s.op](vars[s.var], s.value));

export const startState = (graph) => ({ segmentId: graph.start, vars: Object.fromEntries(graph.variables.map((v) => [v.id, v.initial])) });

/** What the reader sees in a state: an ending, one automatic move, or a set of choices. */
export function view(graph, state) {
  const seg = graph.segments.find((s) => s.id === state.segmentId);
  if (!seg) return { missing: true, segment: null, ending: null, auto: null, choices: [] };
  const ending = graph.endings.find((e) => e.segmentId === seg.id) || null;
  if (ending) return { missing: false, segment: seg, ending, auto: null, choices: [] };
  const out = graph.choices.filter((c) => c.from === seg.id);
  const auto = out.find((c) => c.auto && holds(c, state.vars)) || null;
  const choices = auto ? [] : out.filter((c) => !c.auto).map((c) => {
    const open = holds(c, state.vars);
    return { choice: c, open, unmet: open ? [] : c.condition.filter((s) => !HOLDS[s.op](state.vars[s.var], s.value)) };
  }).filter((c) => c.open || c.choice.whenLocked === "show");
  return { missing: false, segment: seg, ending: null, auto, choices };
}

export function take(graph, state, choiceId) {
  const c = graph.choices.find((x) => x.id === choiceId && x.from === state.segmentId);
  if (!c || !holds(c, state.vars)) throw fail("That choice is not available here", 409);
  const vars = { ...state.vars };
  for (const e of c.effects) {
    const v = graph.variables.find((x) => x.id === e.var);
    vars[e.var] = Math.max(v.min, Math.min(v.max, e.op === "set" ? e.value : vars[e.var] + e.value));
  }
  return { segmentId: c.to, vars };
}

/** Moves open in a state, in reading order. */
const movesIn = (graph, state, v) => (v.auto ? [v.auto] : v.choices.filter((c) => c.open).map((c) => c.choice)).map((c) => ({ id: c.id, state: take(graph, state, c.id) }));

/**
 * Routes from the start to each ending, never repeating a state, with the panels each one needs.
 * Walks forward and back along one path, so the work grows with the steps and not with their depth.
 */
export function routes(graph) {
  const found = [];
  const size = new Map(graph.segments.map((s) => [s.id, panelsIn(s)]));
  const onPath = new Set();
  const trail = [];
  let steps = 0;
  let cut = false;
  const enter = (state, choiceId, panels) => {
    steps++;
    const key = JSON.stringify(state);
    const v = view(graph, state);
    if (v.missing || onPath.has(key)) return;
    const total = panels + size.get(state.segmentId);
    if (v.ending) { found.push({ endingId: v.ending.id, panels: total, choices: [...trail.slice(1).map((t) => t.choiceId), ...(choiceId ? [choiceId] : [])] }); return; }
    if (trail.length >= STORY_LIMITS.routeDepth) { cut = true; return; }
    onPath.add(key);
    trail.push({ key, choiceId, panels: total, moves: movesIn(graph, state, v), at: 0 });
  };
  enter(startState(graph), "", 0);
  while (trail.length) {
    const top = trail[trail.length - 1];
    if (top.at >= top.moves.length) { onPath.delete(top.key); trail.pop(); continue; }
    if (steps >= STORY_LIMITS.routeSteps || found.length >= STORY_LIMITS.routes) { cut = true; break; }
    const move = top.moves[top.at++];
    enter(move.state, move.id, top.panels);
  }
  return { routes: found, routesComplete: !cut };
}

/** The reader's copy: no scripts, no working notes. */
export function exportGraph(graph, report) {
  if (report.verdict !== "pass") throw fail(`This story cannot be exported yet: the check says '${report.verdict}'`, 422, report);
  return {
    schema: "story.graph.v1", graphId: graph.graphId, title: graph.title, start: graph.start, variables: graph.variables,
    segments: graph.segments.map(({ script, plannedPanels, ...s }) => ({ ...s, plannedPanels })), choices: graph.choices, endings: graph.endings
  };
}

export function outlinePrompt(idea, { segments = 7, endings = 2 } = {}) {
  return {
    system: "You plan branching comics. Reply with one JSON object only.",
    user: [
      `Idea: ${str(idea, 2000, "idea", { required: true })}`,
      `Plan about ${int(segments, 2, 40, "segments")} segments and ${int(endings, 1, 10, "endings")} endings.`,
      'Shape: {"schema":"story.graph.v1","title":{"vi":"","en":""},"start":"s1","variables":[{"id":"trust","label":{"vi":"","en":""},"min":0,"max":10,"initial":0}],',
      '"segments":[{"id":"s1","title":{"vi":"","en":""},"script":"","plannedPanels":4}],',
      '"choices":[{"id":"c1","from":"s1","to":"s2","text":{"vi":"","en":""},"condition":[{"var":"trust","op":">=","value":3}],"effects":[{"var":"trust","op":"add","value":1}]}],',
      '"endings":[{"id":"e1","segmentId":"s6","title":{"vi":"","en":""}}]}',
      "Every segment that is not an ending needs a way out. Use \"auto\":true for a move without a choice."
    ].join("\n")
  };
}

export function parseGraphReply(raw) {
  const s = String(raw ?? "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  let v = null;
  try { v = JSON.parse(s.slice(a, b + 1)); } catch { /* reported below */ }
  if (!v || a < 0) throw fail("The engine did not return a story outline", 422);
  return normalizeGraph(v);
}

/** Seven segments, two choice points, two endings. */
export function sampleGraph(seriesSlug = "my-series") {
  const w = (vi, en) => ({ vi, en });
  const seg = (sid, vi, en, script, plannedPanels) => ({ id: sid, title: w(vi, en), script, plannedPanels });
  return normalizeGraph({
    schema: "story.graph.v1", graphId: "lantern-bridge", seriesSlug, title: w("Cầu Đèn Lồng", "The Lantern Bridge"), start: "gate",
    variables: [{ id: "trust", label: w("Tin cậy", "Trust"), min: 0, max: 3, initial: 0 }],
    segments: [
      seg("gate", "Cổng làng", "The village gate", "AN: Có ai ở đó không?\n\nMột cụ già cầm đèn lồng bước ra từ màn sương.", 4),
      seg("help", "Đỡ cụ qua cầu", "Helping across", "AN: Để cháu dìu cụ.\n\nHai người bước chậm trên mặt cầu ướt.", 3),
      seg("rush", "Chạy một mình", "Running ahead", "An chạy vụt qua cầu, tiếng ván kêu răng rắc.", 3),
      seg("middle", "Giữa cầu", "Mid-bridge", "Gió nổi lên. Ngọn đèn chao đảo rồi vụt tắt.", 4),
      seg("dark", "Trong bóng tối", "In the dark", "AN: Phải chọn thôi.", 2),
      seg("dawn", "Bình minh", "Dawn", "Cụ già mỉm cười và trao chiếc đèn cho An.", 4),
      seg("fog", "Lạc trong sương", "Lost in the fog", "Cây cầu biến mất. Chỉ còn tiếng chuông xa.", 4)
    ],
    choices: [
      { id: "c-help", from: "gate", to: "help", text: w("Dìu cụ già", "Help the old man"), effects: [{ var: "trust", op: "add", value: 2 }] },
      { id: "c-rush", from: "gate", to: "rush", text: w("Chạy qua trước", "Run ahead") },
      { id: "a-help", from: "help", to: "middle", auto: true },
      { id: "a-rush", from: "rush", to: "middle", auto: true },
      { id: "a-dark", from: "middle", to: "dark", auto: true },
      { id: "c-follow", from: "dark", to: "dawn", text: w("Nắm tay cụ", "Take his hand"), condition: [{ var: "trust", op: ">=", value: 2 }] },
      { id: "c-alone", from: "dark", to: "fog", text: w("Tự dò đường", "Feel your way alone") }
    ],
    endings: [{ id: "end-dawn", segmentId: "dawn", title: w("Người giữ đèn", "The lantern keeper") }, { id: "end-fog", segmentId: "fog", title: w("Trong sương", "Into the fog") }]
  });
}
