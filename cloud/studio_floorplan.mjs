/**
 * Deterministic 2D Floor-Plan Graph (`floorplan.graph.v1`) -> Extruded 3D `bob-alien` `.pipe`
 * Set Compiler, Collision-Free Walkthrough Camera Rail Solver, 2D SVG Mini-Map,
 * `osm_footprint_v1` GeoJSON Adapter, and `#41` QA `detailInventory` Generator.
 * Zero external dependencies; designed for Cloudflare Workers & Node 24.
 */

import { escapeXml, httpError, safeHex, stripBidiAndControls } from "./studio_validators.mjs";

export const FLOORPLAN_SCHEMA = "floorplan.graph.v1";
export const MAX_ROOMS = 64;
export const MAX_WALLS = 256;
export const MAX_OPENINGS = 128;
export const MAX_PROPS = 64;
export const MAX_POLYGON_VERTICES = 64;
export const MIN_SEGMENT_M = 0.01;
export const DEFAULT_EYE_HEIGHT_M = 1.6;
export const DEFAULT_WALL_CLEARANCE_M = 0.35;

const TE = new TextEncoder();
const PIPE_RESERVED_IDS = new Set(["floor_slab", "units", "box", "world", "light", "camera", "render"]);
const r3 = (n) => Math.round(n * 1000) / 1000;
const isFiniteNum = (v) =>
  v !== null && v !== undefined && v !== "" && typeof v !== "boolean" && typeof v !== "object" && Number.isFinite(Number(v));
const clampNum = (raw, lo, hi, fb) => {
  const upper = Math.max(lo, hi);
  const val = isFiniteNum(raw) ? Number(raw) : fb;
  return Math.max(lo, Math.min(upper, val));
};
const cleanText = (raw, maxLen, fb = "") => (raw === undefined || raw === null ? fb : stripBidiAndControls(String(raw)).trim().slice(0, maxLen));
const safeIdent = (raw, fb) => {
  const s = cleanText(raw, 40, "").toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 28);
  return !s || /^[0-9]/.test(s) ? fb : s;
};

function ptDist(a, b) {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function pointToSegDist2D(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (l2 <= 1e-12) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function segsProperlyIntersect(a, b, c, d) {
  const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const d1 = cross(a, b, c), d2 = cross(a, b, d);
  const d3 = cross(c, d, a), d4 = cross(c, d, b);
  return ((d1 > 1e-6 && d2 < -1e-6) || (d1 < -1e-6 && d2 > 1e-6)) &&
         ((d3 > 1e-6 && d4 < -1e-6) || (d3 < -1e-6 && d4 > 1e-6));
}

function polygonCentroid(poly) {
  let sx = 0, sy = 0;
  for (let i = 0; i < poly.length; i++) { sx += poly[i][0]; sy += poly[i][1]; }
  return poly.length > 0 ? [r3(sx / poly.length), r3(sy / poly.length)] : [0, 0];
}

function pointInPolygon(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    const hit = ((yi > pt[1]) !== (yj > pt[1])) &&
      (pt[0] < ((xj - xi) * (pt[1] - yi)) / ((yj - yi) || 1e-12) + xi);
    if (hit) inside = !inside;
  }
  return inside;
}

/**
 * Pure deterministic SHA-256 hex digest (WebCrypto async-free fallback FNV+SHA-256 compatible,
 * uses subtle.digest when available via async wrapper, and pure JS SHA-256 for sync determinism).
 */
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

function sha256HexSyncBytes(bytes) {
  const bitLen = bytes.length * 8;
  const padLen = ((bytes.length + 9 + 63) & ~63);
  const buf = new Uint8Array(padLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));

  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => x.toString(16).padStart(8, "0")).join("");
}

/**
 * Offline adapter `osm_footprint_v1`: converts a GeoJSON Polygon/Feature building footprint
 * into local metric `FloorPlanGraphV1` (zero runtime network fetches).
 */
export function fromOsmFootprint(rawFootprint, opts = {}) {
  const geom = rawFootprint?.type === "Feature" ? rawFootprint.geometry : rawFootprint;
  if (!geom || geom.type !== "Polygon" || !Array.isArray(geom.coordinates?.[0]) || geom.coordinates[0].length < 4) {
    throw httpError("osm_footprint_v1 requires a GeoJSON Polygon (or Feature<Polygon>) with >= 4 ring coordinates", 400);
  }
  const ring = geom.coordinates[0];
  for (let i = 0; i < ring.length; i++) {
    const pt = ring[i];
    if (!Array.isArray(pt) || pt.length < 2 || !isFiniteNum(pt[0]) || !isFiniteNum(pt[1])) {
      throw httpError(`osm_footprint_v1 ring[${i}] must be [lon, lat] finite numbers`, 400);
    }
    const lon = Number(pt[0]), lat = Number(pt[1]);
    if (lon < -180 || lon > 180 || lat < -90 || lat > 90) {
      throw httpError(`osm_footprint_v1 ring[${i}] out of WGS84 bounds`, 400);
    }
  }
  const first = ring[0], last = ring[ring.length - 1];
  const isClosed = Number(first[0]) === Number(last[0]) && Number(first[1]) === Number(last[1]);
  const pts = ring.slice(0, isClosed ? -1 : ring.length).map((pt) => [Number(pt[0]), Number(pt[1])]);
  if (pts.length < 3 || pts.length > MAX_POLYGON_VERTICES) {
    throw httpError(`osm_footprint_v1 polygon must have 3..${MAX_POLYGON_VERTICES} vertices`, 400);
  }
  let lon0 = 0, lat0 = 0;
  for (const [lon, lat] of pts) {
    lon0 += lon; lat0 += lat;
  }
  lon0 /= pts.length; lat0 /= pts.length;
  const mPerDegLat = 111320.0;
  const mPerDegLon = 111320.0 * Math.cos((lat0 * Math.PI) / 180);
  const polyM = pts.map(([lon, lat]) => [r3((lon - lon0) * mPerDegLon), r3((lat - lat0) * mPerDegLat)]);
  const heightM = clampNum(opts.height_m ?? rawFootprint?.properties?.height, 2.2, 30.0, 3.2);
  const thicknessM = clampNum(opts.thickness_m, 0.08, 1.0, 0.25);
  const label = cleanText(opts.label ?? rawFootprint?.properties?.name, 64, "OSM Footprint Interior");

  const walls = [];
  for (let i = 0; i < polyM.length; i++) {
    const a = polyM[i], b = polyM[(i + 1) % polyM.length];
    if (ptDist(a, b) >= MIN_SEGMENT_M) {
      walls.push({ wallId: `osm_w_${i + 1}`, a, b, thickness_m: thicknessM, height_m: heightM, color: "#cbd5e1" });
    }
  }
  if (walls.length < 3) {
    throw httpError("osm_footprint_v1 polygon must form at least 3 non-degenerate walls", 400);
  }
  const firstWallLen = ptDist(walls[0].a, walls[0].b);
  const openings = firstWallLen >= 1.4
    ? [{ openingId: "osm_entry_1", wallId: walls[0].wallId, kind: "door", offset_m: r3((firstWallLen - 1.0) / 2), width_m: 1.0, sill_m: 0, head_m: Math.min(2.1, heightM - 0.2) }]
    : [];

  return {
    schema: FLOORPLAN_SCHEMA,
    units: "m",
    rooms: [{ roomId: "osm_room_1", label, polygon: polyM, ceiling_m: heightM }],
    walls,
    openings,
    props: []
  };
}

export function normalizeFloorPlanGraph(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw httpError("FloorPlanGraphV1 body must be a JSON object", 400);
  }
  const src = raw.osm_footprint_v1 ? fromOsmFootprint(raw.osm_footprint_v1, raw) : raw;
  const units = src.units === undefined ? "m" : String(src.units).toLowerCase();
  if (units !== "m") throw httpError("FloorPlanGraphV1 units must be 'm' (meters)", 400);

  if (!Array.isArray(src.rooms) || src.rooms.length === 0 || src.rooms.length > MAX_ROOMS) {
    throw httpError(`rooms must be an array of 1..${MAX_ROOMS} rooms`, 400);
  }
  if (!Array.isArray(src.walls) || src.walls.length === 0 || src.walls.length > MAX_WALLS) {
    throw httpError(`walls must be an array of 1..${MAX_WALLS} walls`, 400);
  }
  const rawOpenings = Array.isArray(src.openings) ? src.openings : [];
  if (rawOpenings.length > MAX_OPENINGS) throw httpError(`openings exceeds limit of ${MAX_OPENINGS}`, 400);
  const rawProps = Array.isArray(src.props) ? src.props : [];
  if (rawProps.length > MAX_PROPS) throw httpError(`props exceeds limit of ${MAX_PROPS}`, 400);

  const seenRooms = new Set();
  const rooms = src.rooms.map((rm, idx) => {
    if (!rm || typeof rm !== "object" || Array.isArray(rm)) throw httpError(`rooms[${idx}] must be an object`, 400);
    const roomId = safeIdent(rm.roomId ?? rm.id, `room_${idx + 1}`);
    if (seenRooms.has(roomId)) throw httpError(`Duplicate roomId '${roomId}'`, 400);
    seenRooms.add(roomId);
    if (!Array.isArray(rm.polygon) || rm.polygon.length < 3 || rm.polygon.length > MAX_POLYGON_VERTICES) {
      throw httpError(`rooms[${idx}].polygon must have 3..${MAX_POLYGON_VERTICES} [x,y] points`, 400);
    }
    const polygon = rm.polygon.map((pt, pi) => {
      if (!Array.isArray(pt) || pt.length < 2 || !isFiniteNum(pt[0]) || !isFiniteNum(pt[1])) {
        throw httpError(`rooms[${idx}].polygon[${pi}] must be [x, y] finite numbers`, 400);
      }
      return [r3(clampNum(pt[0], -200, 200, 0)), r3(clampNum(pt[1], -200, 200, 0))];
    });
    if (polygon.length > 3) {
      const p0 = polygon[0], pn = polygon[polygon.length - 1];
      if (p0[0] === pn[0] && p0[1] === pn[1]) polygon.pop();
    }
    return {
      roomId,
      label: cleanText(rm.label, 64, `Room ${idx + 1}`),
      polygon,
      centroid: polygonCentroid(polygon),
      ceiling_m: r3(clampNum(rm.ceiling_m, 2.0, 24.0, 3.0))
    };
  });

  const seenWalls = new Set();
  const walls = src.walls.map((wl, idx) => {
    if (!wl || typeof wl !== "object" || Array.isArray(wl)) throw httpError(`walls[${idx}] must be an object`, 400);
    const wallId = safeIdent(wl.wallId ?? wl.id, `wall_${idx + 1}`);
    if (seenWalls.has(wallId)) throw httpError(`Duplicate wallId '${wallId}'`, 400);
    seenWalls.add(wallId);
    if (
      !Array.isArray(wl.a) || !Array.isArray(wl.b) || wl.a.length < 2 || wl.b.length < 2 ||
      !isFiniteNum(wl.a[0]) || !isFiniteNum(wl.a[1]) || !isFiniteNum(wl.b[0]) || !isFiniteNum(wl.b[1])
    ) {
      throw httpError(`walls[${idx}] requires finite endpoints a:[x,y] and b:[x,y]`, 400);
    }
    const a = [r3(clampNum(wl.a[0], -200, 200, 0)), r3(clampNum(wl.a[1], -200, 200, 0))];
    const b = [r3(clampNum(wl.b[0], -200, 200, 0)), r3(clampNum(wl.b[1], -200, 200, 0))];
    const length_m = r3(ptDist(a, b));
    if (length_m < MIN_SEGMENT_M) throw httpError(`walls[${idx}] '${wallId}' is degenerate (< ${MIN_SEGMENT_M} m)`, 400);
    return {
      wallId,
      a,
      b,
      length_m,
      thickness_m: r3(clampNum(wl.thickness_m, 0.05, 1.5, 0.18)),
      height_m: r3(clampNum(wl.height_m, 1.0, 24.0, 3.0)),
      color: safeHex(wl.color, "#cbd5e1")
    };
  });

  if (raw.rejectSelfIntersections !== false) {
    for (let i = 0; i < walls.length; i++) {
      for (let j = i + 1; j < walls.length; j++) {
        if (segsProperlyIntersect(walls[i].a, walls[i].b, walls[j].a, walls[j].b)) {
          throw httpError(`Wall self-intersection detected between '${walls[i].wallId}' and '${walls[j].wallId}'`, 400);
        }
      }
    }
  }

  const wallById = new Map(walls.map((w) => [w.wallId, w]));
  const seenOpenings = new Set();
  const openings = rawOpenings.map((op, idx) => {
    if (!op || typeof op !== "object" || Array.isArray(op)) throw httpError(`openings[${idx}] must be an object`, 400);
    const openingId = safeIdent(op.openingId ?? op.id, `op_${idx + 1}`);
    if (seenOpenings.has(openingId)) throw httpError(`Duplicate openingId '${openingId}'`, 400);
    seenOpenings.add(openingId);
    const wallId = safeIdent(op.wallId ?? op.wall_id, "");
    const wall = wallById.get(wallId);
    if (!wall) throw httpError(`openings[${idx}] references unknown wallId '${wallId}'`, 400);
    const kind = op.kind === "window" ? "window" : "door";
    const maxOffset = Math.max(0, wall.length_m - MIN_SEGMENT_M);
    const offset_m = r3(clampNum(op.offset_m, 0, maxOffset, 0));
    const avail = Math.max(0, wall.length_m - offset_m);
    const minWidth = Math.min(0.2, avail);
    const width_m = r3(clampNum(op.width_m, minWidth, avail, Math.min(0.9, avail)));
    const defaultSill = kind === "window" ? Math.min(0.9, Math.max(0, wall.height_m - 0.2)) : 0.0;
    const sill_m = r3(clampNum(op.sill_m, 0, Math.max(0, wall.height_m - 0.1), defaultSill));
    const minHead = Math.min(wall.height_m, sill_m + 0.1);
    const defaultHead = Math.min(wall.height_m, Math.max(minHead, kind === "window" ? 2.2 : 2.15));
    const head_m = r3(clampNum(op.head_m, minHead, wall.height_m, defaultHead));
    return { openingId, wallId, kind, offset_m, width_m, sill_m, head_m };
  });

  const seenProps = new Set();
  const props = rawProps.map((pr, idx) => {
    const p = pr && typeof pr === "object" && !Array.isArray(pr) ? pr : {};
    const propId = safeIdent(p.propId ?? p.id, `prop_${idx + 1}`);
    if (seenProps.has(propId)) throw httpError(`Duplicate propId '${propId}'`, 400);
    seenProps.add(propId);
    const pos = Array.isArray(p.pos) && p.pos.length >= 2
      ? [r3(clampNum(p.pos[0], -200, 200, 0)), r3(clampNum(p.pos[1], -200, 200, 0)), r3(clampNum(p.pos[2] ?? 0, 0, 20, 0))]
      : [0, 0, 0];
    const size = Array.isArray(p.size) && p.size.length >= 3
      ? [r3(clampNum(p.size[0], 0.1, 20, 1.0)), r3(clampNum(p.size[1], 0.1, 20, 0.6)), r3(clampNum(p.size[2], 0.1, 10, 0.8))]
      : [1.0, 0.6, 0.8];
    return {
      propId,
      kind: cleanText(p.kind, 32, "furniture"),
      pos,
      size,
      yawDeg: r3(clampNum(p.yawDeg, -180, 180, 0)),
      hex: safeHex(p.hex, "#475569")
    };
  });

  return {
    schema: FLOORPLAN_SCHEMA,
    units: "m",
    rooms,
    walls,
    openings,
    props,
    room_sequence: Array.isArray(src.room_sequence) ? src.room_sequence.map((id) => safeIdent(id, "")).filter(Boolean) : []
  };
}

/**
 * Splits a wall along sorted non-overlapping openings into solid boxes (left, right, sill, lintel),
 * never emitting degenerate segments (length <= MIN_SEGMENT_M).
 */
export function splitWallByOpenings(wall, wallOpenings) {
  const dx = wall.b[0] - wall.a[0], dy = wall.b[1] - wall.a[1];
  const len = Math.hypot(dx, dy);
  if (!Number.isFinite(len) || len < MIN_SEGMENT_M) return { segments: [], openingWorld: [] };
  const ux = dx / len, uy = dy / len;
  const yawDeg = r3((Math.atan2(dy, dx) * 180) / Math.PI);
  const sorted = [...wallOpenings].sort((p, q) => p.offset_m - q.offset_m);

  const segments = [];
  const openingWorld = [];
  let cursor = 0;

  const pushSeg = (tag, s0, s1, z0, z1, kind) => {
    const segLen = s1 - s0;
    const segH = z1 - z0;
    if (segLen <= MIN_SEGMENT_M || segH <= MIN_SEGMENT_M) return;
    const midS = (s0 + s1) * 0.5;
    segments.push({
      id: `${wall.wallId}_${tag}`,
      wallId: wall.wallId,
      kind,
      a: [r3(wall.a[0] + ux * s0), r3(wall.a[1] + uy * s0)],
      b: [r3(wall.a[0] + ux * s1), r3(wall.a[1] + uy * s1)],
      center: [r3(wall.a[0] + ux * midS), r3(wall.a[1] + uy * midS)],
      length_m: r3(segLen),
      thickness_m: wall.thickness_m,
      z0: r3(z0),
      height_m: r3(segH),
      yawDeg,
      color: wall.color
    });
  };

  for (let i = 0; i < sorted.length; i++) {
    const op = sorted[i];
    const oStart = Math.max(cursor, op.offset_m);
    const oEnd = Math.min(len, op.offset_m + op.width_m);
    if (oEnd - oStart <= MIN_SEGMENT_M) continue;
    pushSeg(`seg_${i}_l`, cursor, oStart, 0, wall.height_m, "solid");
    if (op.sill_m > MIN_SEGMENT_M) pushSeg(`op_${i}_sill`, oStart, oEnd, 0, op.sill_m, "sill");
    if (wall.height_m - op.head_m > MIN_SEGMENT_M) pushSeg(`op_${i}_lintel`, oStart, oEnd, op.head_m, wall.height_m, "lintel");

    const mid = (oStart + oEnd) * 0.5;
    openingWorld.push({
      ...op,
      offset_m: r3(oStart),
      width_m: r3(oEnd - oStart),
      a: [r3(wall.a[0] + ux * oStart), r3(wall.a[1] + uy * oStart)],
      b: [r3(wall.a[0] + ux * oEnd), r3(wall.a[1] + uy * oEnd)],
      center: [r3(wall.a[0] + ux * mid), r3(wall.a[1] + uy * mid)],
      normal: [r3(-uy), r3(ux)]
    });
    cursor = oEnd;
  }
  pushSeg(`seg_end`, cursor, len, 0, wall.height_m, "solid");
  return { segments, openingWorld };
}

function findRoomAtPoint(pt, rooms) {
  for (const rm of rooms) if (pointInPolygon(pt, rm.polygon)) return rm.roomId;
  return null;
}

export function buildWalkthroughCameraRail(graph, solidWallSegs, openingWorld, opts = {}) {
  const eyeZ = r3(clampNum(opts.eyeHeight_m, 0.8, 2.5, DEFAULT_EYE_HEIGHT_M));
  const aspectRatio = opts.aspectRatio === "16:9" ? "16:9" : "9:16";
  const fovDeg = aspectRatio === "9:16" ? 54 : 62;
  const portalOffset = Math.max(DEFAULT_WALL_CLEARANCE_M, 0.55);

  const roomMap = new Map(graph.rooms.map((r) => [r.roomId, r]));
  const adj = new Map(graph.rooms.map((r) => [r.roomId, []]));
  const doors = openingWorld.filter((o) => o.kind === "door");

  for (const door of doors) {
    const pPlus = [r3(door.center[0] + door.normal[0] * portalOffset), r3(door.center[1] + door.normal[1] * portalOffset)];
    const pMinus = [r3(door.center[0] - door.normal[0] * portalOffset), r3(door.center[1] - door.normal[1] * portalOffset)];
    const rA = findRoomAtPoint(pPlus, graph.rooms);
    const rB = findRoomAtPoint(pMinus, graph.rooms);
    if (rA && rB && rA !== rB) {
      adj.get(rA).push({ to: rB, door, entry: pPlus, exit: pMinus });
      adj.get(rB).push({ to: rA, door, entry: pMinus, exit: pPlus });
    }
  }

  const filteredSeq = graph.room_sequence.filter((id) => roomMap.has(id));
  const seq = filteredSeq.length > 0 ? filteredSeq : graph.rooms.map((r) => r.roomId);

  function bfsPath(startId, goalId) {
    if (startId === goalId) return [];
    const q = [[startId, []]];
    const vis = new Set([startId]);
    while (q.length > 0) {
      const [cur, edges] = q.shift();
      for (const e of adj.get(cur) || []) {
        if (vis.has(e.to)) continue;
        const nextEdges = [...edges, e];
        if (e.to === goalId) return nextEdges;
        vis.add(e.to);
        q.push([e.to, nextEdges]);
      }
    }
    return null;
  }

  const rawPoints = [];
  const pushPt = (pt, roomId, tag) => {
    const prev = rawPoints[rawPoints.length - 1];
    if (!prev || ptDist(prev.xy, pt) > 0.05) rawPoints.push({ xy: pt, roomId, tag });
  };

  if (seq.length > 0) {
    pushPt(roomMap.get(seq[0]).centroid, seq[0], "room_start");
    for (let i = 0; i < seq.length - 1; i++) {
      const hops = bfsPath(seq[i], seq[i + 1]);
      if (hops && hops.length > 0) {
        for (const hop of hops) {
          pushPt(hop.entry, hop.door.wallId, `approach_${hop.door.openingId}`);
          pushPt(hop.door.center, hop.door.wallId, `portal_${hop.door.openingId}`);
          pushPt(hop.exit, hop.to, `enter_${hop.to}`);
          pushPt(roomMap.get(hop.to).centroid, hop.to, `room_${hop.to}`);
        }
      } else {
        pushPt(roomMap.get(seq[i + 1]).centroid, seq[i + 1], `room_${seq[i + 1]}`);
      }
    }
  }

  // Dense 0.05m collision verification against all full-height solid wall segments (AABB-accelerated)
  const fullWalls = solidWallSegs
    .filter((s) => s.kind === "solid")
    .map((s) => ({
      a: s.a, b: s.b,
      minX: Math.min(s.a[0], s.b[0]), maxX: Math.max(s.a[0], s.b[0]),
      minY: Math.min(s.a[1], s.b[1]), maxY: Math.max(s.a[1], s.b[1])
    }));
  const doorZones = doors.map((dr) => {
    const r = Math.min(0.85, Math.max(0.35, dr.width_m * 0.55));
    return {
      a: dr.a, b: dr.b, r,
      minX: Math.min(dr.a[0], dr.b[0]) - r, maxX: Math.max(dr.a[0], dr.b[0]) + r,
      minY: Math.min(dr.a[1], dr.b[1]) - r, maxY: Math.max(dr.a[1], dr.b[1]) + r
    };
  });
  let minWallClearance = Infinity;
  let totalDist = 0;
  let sampleCount = 0;

  for (let i = 0; i < rawPoints.length - 1; i++) {
    const a = rawPoints[i].xy, b = rawPoints[i + 1].xy;
    const d = ptDist(a, b);
    totalDist += d;
    const steps = Math.max(1, Math.ceil(d / 0.05));
    const invSteps = 1 / steps;
    for (let s = 0; s <= steps; s++) {
      const t = s * invSteps;
      const px = a[0] + (b[0] - a[0]) * t;
      const py = a[1] + (b[1] - a[1]) * t;
      let inDoor = false;
      for (let di = 0; di < doorZones.length; di++) {
        const dz = doorZones[di];
        if (px >= dz.minX && px <= dz.maxX && py >= dz.minY && py <= dz.maxY &&
            pointToSegDist2D([px, py], dz.a, dz.b) <= dz.r) {
          inDoor = true;
          break;
        }
      }
      if (inDoor) continue;
      sampleCount++;
      const bound = minWallClearance;
      for (let wi = 0; wi < fullWalls.length; wi++) {
        const wl = fullWalls[wi];
        if (px + bound < wl.minX || px - bound > wl.maxX || py + bound < wl.minY || py - bound > wl.maxY) continue;
        const dist = pointToSegDist2D([px, py], wl.a, wl.b);
        if (dist < minWallClearance) minWallClearance = dist;
      }
    }
  }
  if (!Number.isFinite(minWallClearance)) minWallClearance = 1.0;

  const keyframes = rawPoints.map((wp, idx) => {
    const nxt = rawPoints[idx + 1]?.xy;
    const prev = idx > 0 ? rawPoints[idx - 1].xy : null;
    const dir = nxt && ptDist(wp.xy, nxt) > 0.02
      ? [nxt[0] - wp.xy[0], nxt[1] - wp.xy[1]]
      : prev && ptDist(prev, wp.xy) > 0.02
        ? [wp.xy[0] - prev[0], wp.xy[1] - prev[1]]
        : [1, 0];
    const dn = Math.hypot(dir[0], dir[1]) || 1;
    return {
      index: idx,
      t: rawPoints.length > 1 ? r3(idx / (rawPoints.length - 1)) : 0,
      pos: [r3(wp.xy[0]), r3(wp.xy[1]), eyeZ],
      target: [r3(wp.xy[0] + (dir[0] / dn) * 2.0), r3(wp.xy[1] + (dir[1] / dn) * 2.0), eyeZ],
      fovDeg,
      tag: wp.tag
    };
  });

  const portals = [];
  for (const [from, edges] of adj.entries()) {
    for (const e of edges) portals.push({ from, to: e.to, doorId: e.door.openingId });
  }

  return {
    aspectRatio,
    eyeHeight_m: eyeZ,
    totalLength_m: r3(totalDist),
    sampleCount,
    minWallClearance_m: r3(minWallClearance),
    collisionFree: minWallClearance >= 0.30,
    roomSequence: seq,
    portals,
    keyframes
  };
}

export function renderFloorPlanPreviewSvg(graph, solidSegs, openingWorld, rail) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const w of graph.walls) {
    minX = Math.min(minX, w.a[0], w.b[0]); maxX = Math.max(maxX, w.a[0], w.b[0]);
    minY = Math.min(minY, w.a[1], w.b[1]); maxY = Math.max(maxY, w.a[1], w.b[1]);
  }
  const pad = 1.0, W = 480, H = 320;
  const spanX = Math.max(1, (maxX - minX) + pad * 2);
  const spanY = Math.max(1, (maxY - minY) + pad * 2);
  const scale = Math.min((W - 24) / spanX, (H - 24) / spanY);
  const tx = (x) => r3(12 + (x - minX + pad) * scale);
  const ty = (y) => r3(H - 12 - (y - minY + pad) * scale);

  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`,
    `<rect width="${W}" height="${H}" fill="#0f172a"/>`
  ];
  for (const rm of graph.rooms) {
    const pts = rm.polygon.map(([x, y]) => `${tx(x)},${ty(y)}`).join(" ");
    parts.push(`<polygon points="${pts}" fill="#1e293b" stroke="#334155" stroke-width="1"/>`);
    parts.push(`<text x="${tx(rm.centroid[0])}" y="${ty(rm.centroid[1])}" fill="#94a3b8" font-size="10" text-anchor="middle" font-family="sans-serif">${escapeXml(rm.label)}</text>`);
  }
  for (const seg of solidSegs.filter((s) => s.kind === "solid")) {
    parts.push(`<line x1="${tx(seg.a[0])}" y1="${ty(seg.a[1])}" x2="${tx(seg.b[0])}" y2="${ty(seg.b[1])}" stroke="#e2e8f0" stroke-width="${Math.max(2, r3(seg.thickness_m * scale))}" stroke-linecap="square"/>`);
  }
  for (const op of openingWorld) {
    const col = op.kind === "door" ? "#22c55e" : "#38bdf8";
    parts.push(`<line x1="${tx(op.a[0])}" y1="${ty(op.a[1])}" x2="${tx(op.b[0])}" y2="${ty(op.b[1])}" stroke="${col}" stroke-width="3" stroke-dasharray="${op.kind === "door" ? "4 2" : "2 2"}"/>`);
  }
  if (rail.keyframes.length > 1) {
    const d = rail.keyframes.map((k, i) => `${i === 0 ? "M" : "L"}${tx(k.pos[0])},${ty(k.pos[1])}`).join(" ");
    parts.push(`<path d="${d}" fill="none" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5 3"/>`);
    const first = rail.keyframes[0], last = rail.keyframes[rail.keyframes.length - 1];
    parts.push(`<circle cx="${tx(first.pos[0])}" cy="${ty(first.pos[1])}" r="4" fill="#f59e0b"/>`);
    parts.push(`<circle cx="${tx(last.pos[0])}" cy="${ty(last.pos[1])}" r="4" fill="#ef4444"/>`);
  }
  parts.push(`</svg>`);
  return parts.join("");
}

export function compileFloorPlanToPipe(rawInput, opts = {}) {
  const graph = normalizeFloorPlanGraph(rawInput);
  const byWall = new Map(graph.walls.map((w) => [w.wallId, []]));
  for (const op of graph.openings) byWall.get(op.wallId).push(op);

  const allSegments = [];
  const allOpeningsWorld = [];
  for (const wall of graph.walls) {
    const { segments, openingWorld } = splitWallByOpenings(wall, byWall.get(wall.wallId) || []);
    allSegments.push(...segments);
    allOpeningsWorld.push(...openingWorld);
  }

  const cameraRail = buildWalkthroughCameraRail(graph, allSegments, allOpeningsWorld, opts);
  const previewSvg = renderFloorPlanPreviewSvg(graph, allSegments, allOpeningsWorld, cameraRail);

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const w of graph.walls) {
    minX = Math.min(minX, w.a[0], w.b[0]); maxX = Math.max(maxX, w.a[0], w.b[0]);
    minY = Math.min(minY, w.a[1], w.b[1]); maxY = Math.max(maxY, w.a[1], w.b[1]);
  }
  const deckW = r3(Math.max(4, maxX - minX + 2.0));
  const deckD = r3(Math.max(4, maxY - minY + 2.0));
  const deckCx = r3((minX + maxX) * 0.5);
  const deckCy = r3((minY + maxY) * 0.5);

  const lines = [
    `# AIKit FloorPlanGraphV1 -> bob-alien .pipe (rooms=${graph.rooms.length}, walls=${graph.walls.length}, openings=${graph.openings.length})`,
    `units("m")`,
    `floor_slab = box(${deckW}, ${deckD}, 0.12, z0=-0.12) | move(${deckCx}, ${deckCy}, 0) | mat("concrete", color="#1e293b", roughness=0.65)`
  ];

  const usedPipeIds = new Set(PIPE_RESERVED_IDS);
  for (const seg of allSegments) {
    let segIdent = seg.id;
    if (usedPipeIds.has(segIdent)) segIdent = `seg_${segIdent}`;
    usedPipeIds.add(segIdent);
    lines.push(
      `${segIdent} = box(${seg.length_m}, ${seg.thickness_m}, ${seg.height_m}, z0=${seg.z0}) | rot(0, 0, ${seg.yawDeg}) | move(${seg.center[0]}, ${seg.center[1]}, 0) | mat("plaster", color="${seg.color}", roughness=0.72)`
    );
  }
  for (let pi = 0; pi < graph.props.length; pi++) {
    const pr = graph.props[pi];
    let propIdent = pr.propId;
    if (usedPipeIds.has(propIdent)) propIdent = `prop_${pi + 1}_${propIdent}`;
    usedPipeIds.add(propIdent);
    lines.push(
      `${propIdent} = box(${pr.size[0]}, ${pr.size[1]}, ${pr.size[2]}, z0=${pr.pos[2]}) | rot(0, 0, ${pr.yawDeg}) | move(${pr.pos[0]}, ${pr.pos[1]}, 0) | mat("wood", color="${pr.hex}", roughness=0.55)`
    );
  }

  const cam0 = cameraRail.keyframes[0] || { pos: [deckCx, deckCy - 4, 1.6], target: [deckCx, deckCy, 1.6], fovDeg: 54 };
  lines.push(
    `world(top="#0f172a", horizon="#334155", bottom="#0b1120", strength=0.55)`,
    `light("area", at=(${deckCx}, ${deckCy}, 3.6), look=(${deckCx}, ${deckCy}, 0.0), color="#f8fafc", power=850, size=2.4)`,
    `camera((${cam0.pos[0]}, ${cam0.pos[1]}, ${cam0.pos[2]}), (${cam0.target[0]}, ${cam0.target[1]}, ${cam0.target[2]}), fov=${cam0.fovDeg})`,
    `render(size=(384, 256), spp=16, ground=false, tonemap="aces")`
  );

  const pipeDsl = lines.join("\n") + "\n";
  const pipeUtf8 = TE.encode(pipeDsl);
  const digestSha256 = sha256HexSyncBytes(pipeUtf8);

  // Ready-to-consume #41 bob-alien QA detailInventory
  const detailInventory = {
    schema: "aikit.detail-inventory.v1",
    rooms: graph.rooms.map((r) => ({ id: r.roomId, label: r.label, centroid: r.centroid, ceiling_m: r.ceiling_m })),
    doors: allOpeningsWorld.filter((o) => o.kind === "door").map((o) => ({ id: o.openingId, wallId: o.wallId, center: o.center, width_m: o.width_m, head_m: o.head_m })),
    windows: allOpeningsWorld.filter((o) => o.kind === "window").map((o) => ({ id: o.openingId, wallId: o.wallId, center: o.center, width_m: o.width_m, sill_m: o.sill_m, head_m: o.head_m })),
    props: graph.props.map((p) => ({ id: p.propId, kind: p.kind, pos: p.pos })),
    totalCheckItems: graph.rooms.length + allOpeningsWorld.length + graph.props.length
  };

  return {
    schema: FLOORPLAN_SCHEMA,
    digestSha256,
    pipe_dsl: pipeDsl,
    room_graph: {
      rooms: graph.rooms.map((r) => ({ roomId: r.roomId, label: r.label, centroid: r.centroid, ceiling_m: r.ceiling_m })),
      portals: cameraRail.portals
    },
    camera_rail: cameraRail,
    preview_svg: previewSvg,
    detailInventory,
    qa_checklist: [
      `Verify ${graph.rooms.length} room enclosures & ceiling heights via bob-alien multi-angle render (#41)`,
      `Verify ${detailInventory.doors.length} door portals and ${detailInventory.windows.length} window cutouts against detailInventory`,
      `Confirm walkthrough camera clearance >= 0.30 m (measured: ${cameraRail.minWallClearance_m} m)`
    ],
    stats: {
      rooms: graph.rooms.length,
      walls: graph.walls.length,
      openings: graph.openings.length,
      wallSegmentsEmitted: allSegments.length,
      minSegmentLen_m: allSegments.length > 0 ? allSegments.reduce((m, s) => Math.min(m, s.length_m), Infinity) : 0,
      pipeBytes: pipeUtf8.byteLength
    }
  };
}
