---
name: aikit-world-si-pose14
description: One-call physics-constrained 14-bone pose & secondary-motion solver (anatomical ROM clamps, 2-bone IK foot pinning, hip-led counter-rotation, damped pendulum prop lag, 4-check motion QA & bob-alien .pipe emission) via stateless MCP 2026-07-28, REST, or Pure-Alien (--caps none).
---

# AIKit-WORLD SI — 14-Bone Physics Pose Solver Skill (`pose14`)

> **Core Principles v1.0 (`AIKitLLC/lumilink-be#8033`)**: **WHY First** (prevent foot sliding, hyperextended joints, prop drift, and broken walk-loop seams deterministically with zero GPU weights) + **SKY** (*Sống thật / Không tô màu / Yên tâm khi sự thật lên tiếng* — every pose track returns raw 4-check audit metrics and a bit-exact SHA-256 digest; never suppress or fabricate `audit.pass`).

Compatible with **Antigravity**, **Claude Code**, **Codex**, **Gemini CLI**, and **Cursor** via stateless MCP `2026-07-28` (`POST /mcp/v2`), REST (`POST /v1/stage3d/pose-solve`), or native Pure-Alien leaf (`wasm/ops/pose14_solver.aln`).

---

## 1. One-Call MCP Invocation (`stage3d.pose14.solve`)

Invoke directly against `/mcp/v2` with header `MCP-Protocol-Version: 2026-07-28` (zero session state):

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "stage3d.pose14.solve",
    "arguments": {
      "preset": "lantern_swing",
      "scale": 1.0,
      "fps": 30,
      "duration_s": 2.0,
      "prop_length_m": 0.45,
      "loop": true,
      "summaryOnly": false
    }
  }
}
```

- Pass `"summaryOnly": true` to save tokens when you only need `audit`, `impact_frame`, `prop_peak_lag_frames`, `pipe_snippets`, and `digestSha256`.
- Supported presets:
  - `walk_cycle` — alternating planted-foot 2-bone IK (`sliding_feet_max_m <= 0.005 m`), hip-led chest counter-rotation, 3-frame arm delay, seamless loop (`loop_seam_delta_m <= 0.01 m`).
  - `lantern_swing` — wandering lantern carrier with damped pendulum lag (`prop_peak_lag_frames >= 2` after hand reversal).
  - `front_kick_impact` — support foot glued via 2-bone IK, exact `impact_frame` (`±0` frame) strike event + hanging prop whip lag.
  - `idle_breathe` — dual planted-foot idle cycle with subtle chest lift and pendulum settle.

---

## 2. One-Call REST Invocation (`POST /v1/stage3d/pose-solve`)

```bash
curl -sS -X POST "$WORLD_SI_ORIGIN/v1/stage3d/pose-solve" \
  -H "content-type: application/json" \
  -d '{"preset":"walk_cycle","scale":1.0,"fps":30,"duration_s":2.0,"loop":true}' | jq '{preset,frameCount,audit,digestSha256}'
```

### Edge Worker DoS Guards & Deterministic Error Codes

| Error Code | HTTP | Condition |
|---|---|---|
| `POSE14_INVALID_SPEC` | 400 | Request body is not a JSON object |
| `POSE14_UNKNOWN_PRESET` | 400 | `preset` not in `walk_cycle \| lantern_swing \| front_kick_impact \| idle_breathe` |
| `POSE14_INVALID_FPS` | 400 | `fps` not an integer in `1..60` |
| `POSE14_INVALID_FRAME_COUNT` | 400 | `frameCount` not an integer in `4..360` |
| `POSE14_INVALID_SCALE` | 400 | `scale` non-finite or outside `[0.4, 2.5]` |
| `POSE14_INVALID_PROP_LENGTH` | 400 | `prop_length_m` non-finite or outside `[0.1, 2.5]` |
| `POSE14_INVALID_DURATION` | 400 | `duration_s` non-finite or outside `(0, 12]` |
| `POSE14_INVALID_IMPACT_TIME` | 400 | `impact_t_s` non-finite or `< 0` |
| `POSE14_INVALID_IK` | 400 | Non-finite 3D IK vector or non-positive bone length |

---

## 3. Stage-3D `.pipe` & Safe-Bubble Integration

Pass the returned `poseTrack` (plus `frameIndex`) into `POST /v1/studio/episodes/:id/stage3d/compile`:
- `compileBobPipeScript` emits ROM-clamped `pose(...)` joint angles and hanging `prop_pendulum` geometry at frame `t`.
- `projectStageKeypoints2d` projects both actor bones and swinging `propBboxes`, penalizing speech-bubble overlap against both heads and swinging props.

---

## 4. Local Pure-Alien Leaf & Verification Commands

The zero-capability Pure-Alien leaf lives at `wasm/ops/pose14_solver.aln` (`--strict-types --caps none`, depends only on Alien stdlib `raster_math`):

```bash
# 1. Format & strict zero-capability typecheck
alien-fmt --check wasm/ops/pose14_solver.aln tests/pit_pose14_test.aln
alien --check-only --strict-types --caps none --lib-dir wasm --lib-dir "$ALIEN_STDLIB" --file wasm/ops/pose14_solver.aln

# 2. Native Pure-Alien test suite (default GC + 64 KiB constrained GC)
alien -O1 --strict-types --lib-dir wasm --lib-dir "$ALIEN_STDLIB" --file tests/pit_pose14_test.aln --bin build/pit-pose14-test
./build/pit-pose14-test
./build/pit-pose14-test --gc-size 65536

# 3. Worker / JS kinematics, audit fault-injection, MCP & Stage-3D integration tests
node tests/pose_kinematics_test.mjs

# 4. Single-Source 0-Import Edge WASM runtime (`wasm/aikit_edge_kernels.wasm`) + 10k soak
node tests/edge_wasm_runtime_test.mjs
```

### Single-Source Edge WASM Receipts (`#72` / `#8033`)

Every REST (`POST /v1/stage3d/pose-solve`) and MCP (`stage3d.pose14.solve`) call runs canonical walk-cycle audit verification directly inside the 0-import Pure-Alien WebAssembly binary `wasm/aikit_edge_kernels.wasm` (`cloud/edge_wasm_runtime.mjs`) and returns:
- `executionEngine: "pure-alien-wasm"` (`wasm_abi_version: 1`)
- `wasm_sha256` (exact 64-hex SHA-256 of the executed WASM binary)
- `receipt_hash` (16-hex dual-lane FNV-1a EK1 receipt) & `receipt_envelope` verifiable via `edge_wasm_receipt_verify`.
