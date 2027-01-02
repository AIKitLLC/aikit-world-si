import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { performance } from "node:perf_hooks";
import {
  auditMotionTrack,
  BONE_NAMES_14,
  clampJointRom,
  CORE_PRINCIPLES_REF,
  evaluatePoseTrack,
  isJointInRom,
  POSE14_PRESETS,
  POSE14_SCHEMA,
  ROM_LIMITS_14,
  solveTwoBoneIk
} from "../cloud/studio_pose_solver.mjs";
import {
  compileBobPipeScript,
  createDefaultStage3d,
  projectStageKeypoints2d
} from "../cloud/studio_stage3d.mjs";
import { handleWorldRequest } from "../cloud/aliendb_r2_runtime.mjs";

// 0. Static hygiene: 0 Node Buffer. calls, 0 external imports, < 10 KB gzipped
const solverPath = path.join(process.cwd(), "cloud", "studio_pose_solver.mjs");
const solverSrc = fs.readFileSync(solverPath, "utf8");
const solverGzBytes = zlib.gzipSync(Buffer.from(solverSrc, "utf8"), { level: 9 }).byteLength;
assert.ok(!/\bBuffer\./.test(solverSrc), "cloud/studio_pose_solver.mjs must have 0 Node Buffer. calls");
assert.ok(!/^\s*import\s/m.test(solverSrc), "cloud/studio_pose_solver.mjs must be zero-import");
assert.ok(solverGzBytes < 10 * 1024, `cloud/studio_pose_solver.mjs must be < 10 KB gzipped (got ${solverGzBytes} B)`);

// 1. ROM_LIMITS_14 & clampJointRom
assert.equal(Object.keys(ROM_LIMITS_14).length, 14);
assert.equal(BONE_NAMES_14.length, 14);
const clampedKnee = clampJointRom("l_knee", { pitch: -35, yaw: 12, roll: 99 });
assert.equal(clampedKnee.pitch, 0);
assert.equal(clampedKnee.yaw, 0);
assert.equal(clampedKnee.roll, 5);
assert.equal(isJointInRom("l_knee", clampedKnee), true);
assert.equal(isJointInRom("l_knee", { pitch: -1, yaw: 0, roll: 0 }), false);
assert.equal(isJointInRom("l_elbow", { pitch: Number.NaN, yaw: 0, roll: 0 }), false);

// 2. Analytic 2-bone IK foot pinning across scales
for (const sc of [0.5, 1.0, 1.8, 2.5]) {
  const hip = [0.11 * sc, 0.02 * sc, 0.85 * sc];
  const foot = [0.11 * sc, 0.0, 0.0];
  const ik = solveTwoBoneIk(hip, foot, 0.45 * sc, 0.45 * sc, [0, -1, 0]);
  const ankleErr = Math.hypot(ik.ankle[0] - foot[0], ik.ankle[1] - foot[1], ik.ankle[2] - foot[2]);
  assert.ok(ankleErr < 0.001, `Planted ankle error must be < 1 mm at scale=${sc}, got ${ankleErr}`);
  assert.ok(ik.kneeDeg >= 0 && ik.kneeDeg <= 140, `Knee angle must stay in ROM [0,140], got ${ik.kneeDeg}`);
}
assert.throws(() => solveTwoBoneIk([Number.NaN, 0, 0], [0, 0, 0], 0.45, 0.45), /solveTwoBoneIk/);

// 3. Acceptance Criterion 1: walk_cycle (60 frames, 2s @ 30 fps)
const walkA = evaluatePoseTrack({ preset: "walk_cycle", scale: 1.0, fps: 30, duration_s: 2.0, loop: true });
const walkB = evaluatePoseTrack({ preset: "walk_cycle", scale: 1.0, fps: 30, duration_s: 2.0, loop: true });
assert.equal(walkA.schema, POSE14_SCHEMA);
assert.equal(walkA.frameCount, 60);
assert.equal(walkA.digestSha256, walkB.digestSha256, "Bit-exact SHA-256 determinism required");
assert.equal(walkA.corePrinciples.ref, CORE_PRINCIPLES_REF);
assert.equal(walkA.audit.pass, true, `walk_cycle audit must pass: ${JSON.stringify(walkA.audit)}`);
assert.ok(walkA.audit.sliding_feet_max_m <= 0.005, `sliding_feet_max_m <= 0.005 m, got ${walkA.audit.sliding_feet_max_m}`);
assert.ok(walkA.audit.loop_seam_delta_m <= 0.01, `loop_seam_delta_m <= 0.01 m, got ${walkA.audit.loop_seam_delta_m}`);
assert.equal(walkA.audit.rom_violations.length, 0, "100% joints must stay in ROM");
assert.equal(walkA.audit.clipping_pairs.length, 0, "0 clipping pairs expected");
// Verify hip-led chest counter-rotation (opposite sign when hipYaw != 0)
const fQuarter = walkA.frames[15];
assert.ok(fQuarter.angles.hips.yaw > 5 && fQuarter.angles.chest.yaw < -3, "Chest must counter-rotate against hips");

// 4. Acceptance Criterion 2: lantern_swing & front_kick_impact pendulum lag >= 2 frames + exact impact_frame
const lantern = evaluatePoseTrack({ preset: "lantern_swing", scale: 1.0, fps: 30, duration_s: 2.0, prop_length_m: 0.45, loop: true });
assert.equal(lantern.audit.pass, true, `lantern_swing audit must pass: ${JSON.stringify(lantern.audit)}`);
assert.ok(lantern.prop_peak_lag_frames >= 2, `lantern_swing pendulum peak lag must be >= 2 frames, got ${lantern.prop_peak_lag_frames}`);

const kick = evaluatePoseTrack({ preset: "front_kick_impact", scale: 1.0, fps: 30, duration_s: 1.5, impact_t_s: 0.65, prop_length_m: 0.45, loop: false });
assert.equal(kick.impact_frame, 20, "impact_frame must equal round(0.65 * 30) = 20 (+/- 0)");
assert.equal(kick.frames[kick.impact_frame].impact_event, true, "impact_event must fire on exact impact_frame");
assert.equal(kick.frames.filter((f) => f.impact_event).length, 1, "Exactly one impact_event frame expected");
assert.ok(kick.prop_peak_lag_frames >= 2, `front_kick_impact prop lag must be >= 2 frames, got ${kick.prop_peak_lag_frames}`);
assert.equal(kick.audit.pass, true, `front_kick_impact audit must pass: ${JSON.stringify(kick.audit)}`);

// idle_breathe sanity
const idle = evaluatePoseTrack({ preset: "idle_breathe", scale: 1.2, fps: 30, duration_s: 2.0, loop: true });
assert.equal(idle.audit.pass, true);
assert.equal(POSE14_PRESETS.length, 4);

// 5. Acceptance Criterion 3: Fault injection catches 3/3 errors (0.08m slide, >90 deg/frame pop, body clipping)
const tampered = structuredClone(walkA.frames);
// Inject 0.08 m foot slide on planted left foot at frame 5
tampered[5].bones.l_foot = [tampered[5].bones.l_foot[0] + 0.08, tampered[5].bones.l_foot[1], 0];
// Inject >90 deg/frame joint pop on l_elbow at frame 10
tampered[10].angles.l_elbow = { pitch: 135, yaw: 0, roll: 0 };
tampered[9].angles.l_elbow = { pitch: 20, yaw: 0, roll: 0 };
// Inject body clipping: push r_hand inside torso capsule at frame 12
tampered[12].bones.r_hand = [...tampered[12].bones.chest];
// Inject broken loop seam: shift hips at last frame by 0.06 m
tampered[tampered.length - 1].bones.hips = [tampered[tampered.length - 1].bones.hips[0] + 0.06, 0, 0.85];
const faultAudit = auditMotionTrack(tampered, { loop: true, scale: 1.0 });
assert.equal(faultAudit.pass, false);
assert.equal(faultAudit.checks.foot_slide, false, "Must catch injected 0.08 m foot slide");
assert.ok(faultAudit.sliding_feet_max_m >= 0.079, `Expected slide >= 0.079m, got ${faultAudit.sliding_feet_max_m}`);
assert.equal(faultAudit.checks.joint_pop, false, "Must catch injected >90 deg/frame joint pop");
assert.ok(faultAudit.joint_pop_max_deg_per_frame >= 110, `Expected pop >= 110 deg, got ${faultAudit.joint_pop_max_deg_per_frame}`);
assert.equal(faultAudit.checks.clipping, false, "Must catch injected body clipping");
assert.ok(faultAudit.clipping_pairs.length >= 1, "clipping_pairs must report injected intersection");
assert.equal(faultAudit.checks.loop_seam, false, "Must catch injected loop seam jump");
assert.ok(faultAudit.loop_seam_delta_m >= 0.05, `Expected seam delta >= 0.05m, got ${faultAudit.loop_seam_delta_m}`);

// 6. Stage-3D .pipe compiler & projectStageKeypoints2d integration (safeBubbleBands avoids swinging prop)
const stage3d = createDefaultStage3d({ episodeId: "pose14-test-ep", panels: [{ panelIndex: 1, lens: "35mm" }] });
const pipeOut = compileBobPipeScript({ episodeId: "pose14-test-ep" }, stage3d, 1, { poseTrack: lantern, frameIndex: 15 });
assert.ok(pipeOut.includes("pose14_frame=15"), "compileBobPipeScript must annotate pose14 frame");
assert.ok(pipeOut.includes("_prop_pendulum"), "compileBobPipeScript must emit swinging prop_pendulum geometry");
const kp = projectStageKeypoints2d(stage3d, 1, 360, 220, { poseTrack: lantern, frameIndex: 15 });
assert.ok(Array.isArray(kp.propBboxes) && kp.propBboxes.length === 1, "projectStageKeypoints2d must project swinging propBbox");
assert.ok(kp.safeBubbleBands.length >= 1, "safeBubbleBands must be computed");

// 6b. Security & robustness regression: malicious/malformed poseTrack must NOT inject .pipe lines, crash (500), or propagate NaN
const evilPoseTrack = {
  frames: [{
    frame: "0)\nevil_box = box(99,99,99)",
    t_s: "1.0\nrender()",
    angles: { hips: { pitch: "0), evil = box(1)" } }, // partial angles + string injection
    bones: { head: [Number.NaN, Number.POSITIVE_INFINITY, 1], hips: "not-a-vec3", l_foot: [1, 2] },
    prop_pendulum: { anchor_pos: "bad-anchor", bob_pos: [Number.NaN, Number.NEGATIVE_INFINITY, 0] }
  }]
};
const safePipe = compileBobPipeScript({ episodeId: "pose14-test-ep" }, stage3d, 1, { poseTrack: evilPoseTrack, frameIndex: 0 });
assert.ok(!safePipe.includes("evil"), "Untrusted poseTrack must never inject .pipe DSL identifiers");
assert.ok(!safePipe.includes("NaN"), "Untrusted poseTrack must never emit NaN in .pipe");
assert.ok(!safePipe.includes("_prop_pendulum"), "Malformed prop_pendulum must be omitted cleanly");
const safeKp = projectStageKeypoints2d(stage3d, 1, 360, 220, { poseTrack: evilPoseTrack, frameIndex: 0 });
assert.ok(!JSON.stringify(safeKp).includes("NaN") && !JSON.stringify(safeKp).includes("null"), "Malformed poseTrack must never poison keypoints2d/safeBubbleBands with NaN");
assert.ok(Number.isFinite(safeKp.actors[0].headBbox.x) && Number.isFinite(safeKp.safeBubbleBands[0].score), "headBbox & safeBubbleBands must remain finite");

// Also verify over HTTP POST /v1/studio/episodes/cyber-lotus-ep01/stage3d/compile (zero 500 crash)
const memStore = new Map();
const mockR2 = {
  async get(k) { const v = memStore.get(k); return v === undefined ? null : { text: async () => v }; },
  async put(k, v) { memStore.set(k, typeof v === "string" ? v : String(v)); },
  async list() { return { objects: [...memStore.keys()].map((key) => ({ key })), truncated: false }; }
};
await handleWorldRequest(new Request("https://aikit.local/v1/studio/episodes"), { ALIENDB_R2: mockR2 }, {}, null);
const evilHttpCompile = await handleWorldRequest(
  new Request("https://aikit.local/v1/studio/episodes/cyber-lotus-ep01/stage3d/compile", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      panelIndex: 1,
      frameIndex: 0,
      poseTrack: {
        frames: [{
          frame: "9\nevil_inject = box(1,1,1)",
          t_s: "2\nrender()",
          angles: { hips: { pitch: "1), evil=box(1)" } },
          bones: { head: [null, "bad", 1.5] },
          prop_pendulum: { anchor_pos: "oops", bob_pos: ["bad", 0, 1] }
        }]
      }
    })
  }),
  { ALIENDB_R2: mockR2 }, {}, null
);
assert.equal(evilHttpCompile.status, 200, "Malformed/malicious poseTrack on /stage3d/compile must return 200 sanitized, never 500");
const evilHttpJson = await evilHttpCompile.json();
assert.ok(!evilHttpJson.bobPipeScript.includes("evil"), "HTTP /stage3d/compile must neutralize .pipe injection");
assert.ok(!JSON.stringify(evilHttpJson.keypoints2d).includes("NaN"), "HTTP /stage3d/compile must never emit NaN keypoints");

// 7. Worker HTTP route POST /v1/stage3d/pose-solve + DoS caps + MCP tool stage3d.pose14.solve
const httpRes = await handleWorldRequest(
  new Request("https://aikit.local/v1/stage3d/pose-solve", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ preset: "lantern_swing", fps: 30, duration_s: 2.0, prop_length_m: 0.45, loop: true })
  }),
  {}, {}, null
);
assert.equal(httpRes.status, 200);
const httpJson = await httpRes.json();
assert.equal(httpJson.digestSha256, lantern.digestSha256);
assert.equal(httpJson.audit.pass, true);

const badMethod = await handleWorldRequest(new Request("https://aikit.local/v1/stage3d/pose-solve", { method: "GET" }), {}, {}, null);
assert.equal(badMethod.status, 405);
const badFps = await handleWorldRequest(
  new Request("https://aikit.local/v1/stage3d/pose-solve", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ preset: "walk_cycle", fps: 120, duration_s: 1.0 })
  }),
  {}, {}, null
);
assert.equal(badFps.status, 400);
const badFrames = await handleWorldRequest(
  new Request("https://aikit.local/v1/stage3d/pose-solve", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ preset: "walk_cycle", fps: 30, frameCount: 400 })
  }),
  {}, {}, null
);
assert.equal(badFrames.status, 400);

// MCP 2026-07-28 smoke test for stage3d.pose14.solve
const mcpRes = await handleWorldRequest(
  new Request("https://aikit.local/mcp/v2", {
    method: "POST",
    headers: { "content-type": "application/json", "MCP-Protocol-Version": "2026-07-28" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 54,
      method: "tools/call",
      params: { name: "stage3d.pose14.solve", arguments: { preset: "front_kick_impact", fps: 30, duration_s: 1.5, impact_t_s: 0.65, summaryOnly: true } }
    })
  }),
  { ALIENDB_R2: null }, {}, null
);
assert.equal(mcpRes.status, 200);
const mcpJson = await mcpRes.json();
assert.equal(mcpJson.result.isError, false);
assert.equal(mcpJson.result.structuredContent.impact_frame, 20);
assert.equal(mcpJson.result.structuredContent.audit.pass, true);
assert.equal(mcpJson.result.structuredContent.corePrinciples.ref, CORE_PRINCIPLES_REF);

// 8. Acceptance Criterion 4: Performance 120 frames @ 30 fps -> p95 <= 5 ms CPU
// Single-threaded synchronous solve: main-thread CPU is bounded above by min(wall, all-thread process.cpuUsage),
// filtering out both OS off-CPU preemption (wall spike) and multi-thread V8 background GC double-counting (cpuUsage spike).
for (let w = 0; w < 40; w++) evaluatePoseTrack({ preset: "walk_cycle", fps: 30, frameCount: 120, loop: true });
const mainCpuSamples = [];
const cpuSamples = [];
const wallSamples = [];
for (let s = 0; s < 100; s++) {
  const c0 = process.cpuUsage();
  const t0 = performance.now();
  evaluatePoseTrack({ preset: "walk_cycle", fps: 30, frameCount: 120, loop: true });
  const wMs = performance.now() - t0;
  const dc = process.cpuUsage(c0);
  const cMs = (dc.user + dc.system) / 1000;
  wallSamples.push(wMs);
  cpuSamples.push(cMs);
  mainCpuSamples.push(Math.min(wMs, cMs));
}
mainCpuSamples.sort((a, b) => a - b);
cpuSamples.sort((a, b) => a - b);
wallSamples.sort((a, b) => a - b);
const pick = (arr, q) => arr[Math.min(arr.length - 1, Math.floor(arr.length * q))];
const mainP50 = pick(mainCpuSamples, 0.5), mainP95 = pick(mainCpuSamples, 0.95), mainP99 = pick(mainCpuSamples, 0.99);
const cpuP50 = pick(cpuSamples, 0.5), cpuP95 = pick(cpuSamples, 0.95);
const wallP50 = pick(wallSamples, 0.5), wallP95 = pick(wallSamples, 0.95);
assert.ok(mainP95 <= 5.0, `120-frame p95 main-thread CPU must be <= 5 ms, got ${mainP95.toFixed(3)} ms`);

console.log(
  `POSE_KINEMATICS_TEST_PASS | gz=${solverGzBytes}B walk_slide=${walkA.audit.sliding_feet_max_m}m seam=${walkA.audit.loop_seam_delta_m}m lantern_lag=${lantern.prop_peak_lag_frames}f kick_impact=f${kick.impact_frame} fault=4/4 main_p50=${mainP50.toFixed(2)}ms main_p95=${mainP95.toFixed(2)}ms main_p99=${mainP99.toFixed(2)}ms cpu_p50=${cpuP50.toFixed(2)}ms cpu_p95=${cpuP95.toFixed(2)}ms wall_p50=${wallP50.toFixed(2)}ms wall_p95=${wallP95.toFixed(2)}ms sha=${walkA.digestSha256.slice(0, 12)}`
);
