import assert from "node:assert/strict";
import crypto from "node:crypto";
import { performance } from "node:perf_hooks";
import {
  compileFloorPlanToPipe,
  FLOORPLAN_SCHEMA,
  fromOsmFootprint,
  splitWallByOpenings
} from "../cloud/studio_floorplan.mjs";
import { hasActiveSvgXss } from "../cloud/studio_security.mjs";
import { handleWorldRequest } from "../cloud/aliendb_r2_runtime.mjs";

// 1. Canonical 5-room, 6-door, 4-window architectural fixture (no degenerate walls, exact portals)
function makeFiveRoomFixture() {
  // 2x2 rooms + 1 central corridor along y in [4, 6]
  // Top rooms: r1 (0..5, 6..10), r2 (5..10, 6..10)
  // Corridor:  r3 (0..10, 4..6)
  // Bottom:    r4 (0..5, 0..4), r5 (5..10, 0..4)
  return {
    schema: FLOORPLAN_SCHEMA,
    units: "m",
    rooms: [
      { roomId: "living", label: "Living", polygon: [[0, 6], [5, 6], [5, 10], [0, 10]], ceiling_m: 3.0 },
      { roomId: "kitchen", label: "Kitchen", polygon: [[5, 6], [10, 6], [10, 10], [5, 10]], ceiling_m: 3.0 },
      { roomId: "hall", label: "Hallway", polygon: [[0, 4], [10, 4], [10, 6], [0, 6]], ceiling_m: 2.8 },
      { roomId: "study", label: "Study", polygon: [[0, 0], [5, 0], [5, 4], [0, 4]], ceiling_m: 3.0 },
      { roomId: "bedroom", label: "Bedroom", polygon: [[5, 0], [10, 0], [10, 4], [5, 4]], ceiling_m: 3.0 }
    ],
    walls: [
      { wallId: "w_north", a: [0, 10], b: [10, 10], thickness_m: 0.2, height_m: 3.0 },
      { wallId: "w_south", a: [0, 0], b: [10, 0], thickness_m: 0.2, height_m: 3.0 },
      { wallId: "w_west", a: [0, 0], b: [0, 10], thickness_m: 0.2, height_m: 3.0 },
      { wallId: "w_east", a: [10, 0], b: [10, 10], thickness_m: 0.2, height_m: 3.0 },
      { wallId: "w_hall_n", a: [0, 6], b: [10, 6], thickness_m: 0.16, height_m: 3.0 },
      { wallId: "w_hall_s", a: [0, 4], b: [10, 4], thickness_m: 0.16, height_m: 3.0 },
      { wallId: "w_top_div", a: [5, 6], b: [5, 10], thickness_m: 0.16, height_m: 3.0 },
      { wallId: "w_bot_div", a: [5, 0], b: [5, 4], thickness_m: 0.16, height_m: 3.0 }
    ],
    openings: [
      // 6 doors
      { openingId: "d_entry", wallId: "w_west", kind: "door", offset_m: 4.5, width_m: 1.0, sill_m: 0, head_m: 2.15 },
      { openingId: "d_living", wallId: "w_hall_n", kind: "door", offset_m: 2.0, width_m: 1.0, sill_m: 0, head_m: 2.15 },
      { openingId: "d_kitchen", wallId: "w_hall_n", kind: "door", offset_m: 7.0, width_m: 1.0, sill_m: 0, head_m: 2.15 },
      { openingId: "d_study", wallId: "w_hall_s", kind: "door", offset_m: 2.0, width_m: 1.0, sill_m: 0, head_m: 2.15 },
      { openingId: "d_bedroom", wallId: "w_hall_s", kind: "door", offset_m: 7.0, width_m: 1.0, sill_m: 0, head_m: 2.15 },
      { openingId: "d_liv_kit", wallId: "w_top_div", kind: "door", offset_m: 1.5, width_m: 1.0, sill_m: 0, head_m: 2.15 },
      // 4 windows
      { openingId: "win_living", wallId: "w_north", kind: "window", offset_m: 1.8, width_m: 1.4, sill_m: 0.9, head_m: 2.2 },
      { openingId: "win_kitchen", wallId: "w_north", kind: "window", offset_m: 6.8, width_m: 1.4, sill_m: 0.9, head_m: 2.2 },
      { openingId: "win_study", wallId: "w_south", kind: "window", offset_m: 1.8, width_m: 1.4, sill_m: 0.9, head_m: 2.2 },
      { openingId: "win_bed", wallId: "w_south", kind: "window", offset_m: 6.8, width_m: 1.4, sill_m: 0.9, head_m: 2.2 }
    ],
    props: [
      { propId: "sofa_1", kind: "sofa", pos: [2.5, 8.5, 0], size: [2.1, 0.9, 0.85], yawDeg: 0, hex: "#334155" }
    ],
    room_sequence: ["living", "hall", "kitchen", "bedroom", "study"]
  };
}

const fx = makeFiveRoomFixture();
const resA = compileFloorPlanToPipe(fx, { aspectRatio: "9:16" });
const resB = compileFloorPlanToPipe(fx, { aspectRatio: "9:16" });

// Determinism (identical SHA-256)
assert.equal(resA.digestSha256, resB.digestSha256, "Two compiles must produce identical SHA-256");
assert.equal(resA.pipe_dsl, resB.pipe_dsl, "Two compiles must produce byte-identical .pipe DSL");
assert.ok(resA.pipe_dsl.includes('units("m")'), "pipe_dsl must declare units('m')");
assert.ok(resA.stats.minSegmentLen_m > 0.01, "No degenerate wall segment <= 0.01 m");

// Opening precision < 1 mm (0.001 m)
const splitN = splitWallByOpenings(
  fx.walls[4],
  fx.openings.filter((o) => o.wallId === "w_hall_n")
);
assert.equal(splitN.openingWorld.length, 2);
assert.ok(Math.abs(splitN.openingWorld[0].center[0] - 2.5) < 0.001, "Door center precision < 1mm");
assert.ok(Math.abs(splitN.openingWorld[0].center[1] - 6.0) < 0.001, "Door Y precision < 1mm");
assert.ok(Math.abs(splitN.openingWorld[1].center[0] - 7.5) < 0.001, "Second door center precision < 1mm");

// Walkthrough collision clearance >= 0.30 m across dense 0.05 m polyline samples
assert.ok(resA.camera_rail.collisionFree, `Walkthrough must be collision-free, min clearance=${resA.camera_rail.minWallClearance_m}`);
assert.ok(resA.camera_rail.minWallClearance_m >= 0.30, `Min wall clearance must be >= 0.30m, got ${resA.camera_rail.minWallClearance_m}`);
assert.ok(resA.camera_rail.keyframes.length >= 10, "Walkthrough should emit portal keyframes across rooms");

// #41 detailInventory & 2D SVG preview
assert.equal(resA.detailInventory.rooms.length, 5);
assert.equal(resA.detailInventory.doors.length, 6);
assert.equal(resA.detailInventory.windows.length, 4);
assert.equal(resA.detailInventory.props.length, 1);
assert.ok(resA.preview_svg.startsWith("<svg ") && resA.preview_svg.includes("</svg>"));

// 2. OSM GeoJSON footprint adapter (zero network fetch)
const osmGraph = fromOsmFootprint({
  type: "Feature",
  properties: { name: "Studio Block A", height: 4.0 },
  geometry: {
    type: "Polygon",
    coordinates: [[
      [-97.7431, 30.2672],
      [-97.7429, 30.2672],
      [-97.7429, 30.2674],
      [-97.7431, 30.2674],
      [-97.7431, 30.2672]
    ]]
  }
});
const osmCompiled = compileFloorPlanToPipe(osmGraph);
assert.equal(osmCompiled.detailInventory.rooms.length, 1);
assert.equal(osmCompiled.detailInventory.doors.length, 1);
assert.ok(osmCompiled.pipe_dsl.includes("osm_w_1"));

// 3. Edge limits rejection
assert.throws(() => compileFloorPlanToPipe({ units: "ft", rooms: [], walls: [] }), /units must be 'm'/);
assert.throws(() => compileFloorPlanToPipe({
  units: "m",
  rooms: [{ roomId: "r1", polygon: [[0, 0], [4, 0], [4, 4], [0, 4]] }],
  walls: [
    { wallId: "w1", a: [0, 0], b: [4, 4] },
    { wallId: "w2", a: [0, 4], b: [4, 0] }
  ]
}), /self-intersection/i);

// 4. Performance & payload budget: 20 rooms / 80 walls -> p95 <= 8 ms, payload <= 128 KB
function make20RoomGrid() {
  const rooms = [], walls = [], openings = [];
  let wi = 0, oi = 0;
  for (let gx = 0; gx < 5; gx++) {
    for (let gy = 0; gy < 4; gy++) {
      const x0 = gx * 4, y0 = gy * 4;
      rooms.push({ roomId: `r_${gx}_${gy}`, label: `R${gx}${gy}`, polygon: [[x0, y0], [x0 + 4, y0], [x0 + 4, y0 + 4], [x0, y0 + 4]], ceiling_m: 3.0 });
      const w1 = `w_${++wi}`, w2 = `w_${++wi}`, w3 = `w_${++wi}`, w4 = `w_${++wi}`;
      walls.push({ wallId: w1, a: [x0, y0], b: [x0 + 4, y0], height_m: 3.0 });
      walls.push({ wallId: w2, a: [x0 + 4, y0], b: [x0 + 4, y0 + 4], height_m: 3.0 });
      walls.push({ wallId: w3, a: [x0 + 4, y0 + 4], b: [x0, y0 + 4], height_m: 3.0 });
      walls.push({ wallId: w4, a: [x0, y0 + 4], b: [x0, y0], height_m: 3.0 });
      if (gx < 4) openings.push({ openingId: `d_${++oi}`, wallId: w2, kind: "door", offset_m: 1.5, width_m: 1.0 });
    }
  }
  return { schema: FLOORPLAN_SCHEMA, units: "m", rooms, walls, openings, rejectSelfIntersections: false };
}
const grid20 = make20RoomGrid();
assert.equal(grid20.rooms.length, 20);
assert.equal(grid20.walls.length, 80);
// Warmup V8 JIT before measuring steady-state edge Worker compile CPU
for (let w = 0; w < 5; w++) compileFloorPlanToPipe(grid20);
const times = [];
let lastOut = null;
for (let i = 0; i < 25; i++) {
  const t0 = performance.now();
  lastOut = compileFloorPlanToPipe(grid20);
  times.push(performance.now() - t0);
}
times.sort((a, b) => a - b);
const p95Ms = times[Math.floor(times.length * 0.95)];
const payloadBytes = Buffer.byteLength(JSON.stringify(lastOut), "utf8");
assert.ok(p95Ms <= 8.0, `20-room/80-wall compile p95 must be <= 8 ms, got ${p95Ms.toFixed(2)} ms`);
assert.ok(payloadBytes <= 128 * 1024, `Payload must be <= 128 KB, got ${payloadBytes} B`);

// 5. HTTP Route E2E through Cloudflare Worker runtime handler
const req = new Request("https://aikit.local/v1/stage3d/floorplan-compile", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(fx)
});
const resp = await handleWorldRequest(req, {}, {}, null);
assert.equal(resp.status, 200);
const httpJson = await resp.json();
assert.equal(httpJson.digestSha256, resA.digestSha256);
assert.equal(httpJson.detailInventory.rooms.length, 5);
assert.equal(httpJson.camera_rail.collisionFree, true);

// 6. Verify 405 on GET, 400 on invalid input, malformed JSON, and prototype pollution safety
const badMethod = await handleWorldRequest(new Request("https://aikit.local/v1/stage3d/floorplan-compile", { method: "GET" }), {}, {}, null);
assert.equal(badMethod.status, 405);
const badBody = await handleWorldRequest(new Request("https://aikit.local/v1/stage3d/floorplan-compile", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ units: "ft", rooms: [], walls: [] })
}), {}, {}, null);
assert.equal(badBody.status, 400);
const malformedJson = await handleWorldRequest(new Request("https://aikit.local/v1/stage3d/floorplan-compile", {
  method: "POST", headers: { "content-type": "application/json" }, body: "{not valid json"
}), {}, {}, null);
assert.equal(malformedJson.status, 400);

// 7. Adversarial regression tests: Cloudflare Workers (no Buffer), SHA-256 parity, XSS, OSM, openings, clamping
// 7a. Cloudflare Workers edge compatibility: must run with globalThis.Buffer === undefined
const savedBuffer = globalThis.Buffer;
try {
  globalThis.Buffer = undefined;
  const workerEdgeOut = compileFloorPlanToPipe(fx, { aspectRatio: "9:16" });
  assert.equal(workerEdgeOut.digestSha256, resA.digestSha256);
  assert.equal(workerEdgeOut.stats.pipeBytes, new TextEncoder().encode(workerEdgeOut.pipe_dsl).byteLength);
} finally {
  globalThis.Buffer = savedBuffer;
}

// 7b. Sync SHA-256 parity with Node crypto
const nodeSha = crypto.createHash("sha256").update(resA.pipe_dsl, "utf8").digest("hex");
assert.equal(resA.digestSha256, nodeSha, "sha256HexSyncBytes must match FIPS 180-4 SHA-256");

// 7c. SVG XML escaping & XSS safety + prototype pollution immunity
const xssPayload = JSON.parse(
  `{"__proto__":{"polluted":true},"units":"m","rooms":[{"roomId":"r1","label":"<script>alert('xss')</script>&\\"ok\\"","polygon":[[0,0],[4,0],[4,4],[0,4]],"ceiling_m":null}],"walls":[{"wallId":"w1","a":[0,0],"b":[4,0],"height_m":1.0}],"openings":[{"openingId":"win1","wallId":"w1","kind":"window","offset_m":3.9,"width_m":1.0,"sill_m":null}],"props":[{"propId":"floor_slab","kind":"desk","pos":[2,2,0],"size":[1,1,1]}]}`
);
const xssOut = compileFloorPlanToPipe(xssPayload);
assert.equal(({}).polluted, undefined, "Prototype must not be polluted");
assert.equal(hasActiveSvgXss(resA.preview_svg), false, "Canonical preview SVG must pass active SVG XSS firewall");
assert.equal(xssOut.preview_svg.includes("<script"), false, "Preview SVG must not contain unescaped <script> tags");
assert.ok(xssOut.preview_svg.includes("&lt;script&gt;alert(&#39;xss&#39;)&lt;/script&gt;&amp;&quot;ok&quot;"), "XML escaping must escape <, >, ', &, and \"");
assert.equal(xssOut.room_graph.rooms[0].ceiling_m, 3.0, "null ceiling_m must fall back to 3.0 instead of coercing to 0");
assert.ok(xssOut.detailInventory.windows[0].head_m <= 1.0, "Window head_m must not exceed wall height_m");
assert.ok(xssOut.detailInventory.windows[0].width_m <= 0.1 + 1e-6, "Opening width_m must clamp to remaining wall length");
assert.ok(xssOut.pipe_dsl.includes("prop_1_floor_slab = box("), "Prop colliding with floor_slab must be disambiguated in .pipe");

// 7d. Overlapping / contained openings must not shift or create phantom cutouts
const overlapSplit = splitWallByOpenings(
  { wallId: "w_ov", a: [0, 0], b: [6, 0], thickness_m: 0.2, height_m: 3.0, color: "#cbd5e1" },
  [
    { openingId: "o1", wallId: "w_ov", kind: "door", offset_m: 1.0, width_m: 1.0, sill_m: 0, head_m: 2.1 },
    { openingId: "o2", wallId: "w_ov", kind: "door", offset_m: 1.2, width_m: 0.5, sill_m: 0, head_m: 2.1 },
    { openingId: "o3", wallId: "w_ov", kind: "door", offset_m: 1.5, width_m: 1.0, sill_m: 0, head_m: 2.1 }
  ]
);
assert.equal(overlapSplit.openingWorld.length, 2, "Fully contained opening must be skipped without phantom shift");
assert.equal(overlapSplit.openingWorld[1].offset_m, 2.0);
assert.equal(overlapSplit.openingWorld[1].width_m, 0.5);

// 7e. Full-wall door yields finite minSegmentLen_m (0, not Infinity/null)
const fullDoorOut = compileFloorPlanToPipe({
  units: "m",
  rooms: [{ roomId: "r1", polygon: [[0, 0], [1, 0], [1, 1], [0, 1]] }],
  walls: [{ wallId: "w1", a: [0, 0], b: [1, 0], height_m: 2.0 }],
  openings: [{ openingId: "d1", wallId: "w1", kind: "door", offset_m: 0, width_m: 1.0, sill_m: 0, head_m: 2.0 }]
});
assert.equal(fullDoorOut.stats.minSegmentLen_m, 0);
assert.equal(Number.isFinite(fullDoorOut.stats.minSegmentLen_m), true);

// 7f. OSM malformed ring elements, out-of-range WGS84, degenerate vertices, and invalid wall endpoints -> 400
assert.throws(() => fromOsmFootprint({ type: "Polygon", coordinates: [[null, [0, 0], [0, 1], [1, 0]]] }), (e) => e.status === 400);
assert.throws(() => fromOsmFootprint({ type: "Polygon", coordinates: [[[200, 0], [200.01, 0], [200.01, 0.01], [200, 0]]] }), (e) => e.status === 400);
assert.throws(() => fromOsmFootprint({ type: "Polygon", coordinates: [[[-97.7, 30.2], [-97.7, 30.2], [-97.7, 30.2], [-97.7, 30.2]]] }), (e) => e.status === 400);
assert.throws(() => compileFloorPlanToPipe({
  units: "m",
  rooms: [{ roomId: "r1", polygon: [[0, 0], [4, 0], [4, 4], [0, 4]] }],
  walls: [{ wallId: "w1", a: [null, 0], b: [4, 0] }]
}), (e) => e.status === 400);

console.log(`FLOORPLAN_COMPILER_TEST_PASS | rooms=5/20 doors=6 windows=4 clearance=${resA.camera_rail.minWallClearance_m}m p95=${p95Ms.toFixed(2)}ms payload=${payloadBytes}B sha=${resA.digestSha256.slice(0, 12)}`);
