---
name: aikit-world-si-swept120
description: Run deterministic fixed-120 Hz swept-TOI continuous-collision physics & ghost replay (zero tunneling, contact debounce, non-zero-normalized xorshift32 PRNG, EK1 receipts) strictly inside 0-import Pure-Alien WASM (`wasm/aikit_edge_kernels.wasm`) via stateless MCP 2026-07-28 or REST (#75 / #8033).
---

# AIKit-WORLD SI — Swept-120 Hz Physics & Ghost Replay Skill (`#75` / `#8033`)

> **Core Principles v1.0 (`AIKitLLC/lumilink-be#8033`)**: **WHY First** (guarantee zero-tunneling fixed-120 Hz continuous collision, contact debounce, and bit-exact seed-preserved ghost replay across Native `-O2` and Cloudflare Workers with **zero duplicated JS physics math**) + **SKY** (*evidence-only, honest scope: headless physics-only timing is NOT comparable to GPU-rendered frame times*).

Compatible with **Antigravity**, **Claude Code**, **Codex**, **Gemini CLI**, and **Cursor** over stateless MCP `2026-07-28` (`POST /mcp/v2`), REST (`POST /v1/stage3d/swept120/simulate`), or Pure-Alien (`wasm/ops/swept120.aln`).

---

## 1. One-Call MCP Invocation (`stage3d.swept120.simulate`)

```json
{
  "jsonrpc": "2.0",
  "id": 75,
  "method": "tools/call",
  "params": {
    "name": "stage3d.swept120.simulate",
    "arguments": {
      "seed": 42,
      "ticks": 1200,
      "dt_us": 8333,
      "substeps": 2,
      "body": { "x_mm": 0, "y_mm": 0, "vx_mms": 60000, "vy_mms": 18000, "mass_g": 500, "radius_mm": 25, "rest_pm": 850 },
      "includeTrajectory": false,
      "summaryOnly": true
    }
  }
}
```

- **Hard DoS & Physics Bounds**: `ticks` in `1..1200`, `dt_us` in `1000..16667`, `substeps` in `1..8`, `bodies` in `1..16`, `obstacles.length <= 64` (strict `min < max`), `impulses.length <= 64`, `mass_g >= 1`, `radius_mm >= 1`, `rest_pm` in `0..1000`, `seed` in `0..4294967295` (`seed=0` normalized to `2463534242` avoiding the `xorshift32(0)` trap), HTTP payload `<= 16,384 B` (**HTTP 413** above cap).
- **Single-Source WASM Provenance**: Returns `executionEngine: "pure-alien-wasm"`, `wasm_sha256`, `receipt_hash` (`16`-hex EK1 receipt), `trajectory_receipt_u32`, `receipt_envelope`, and `untested_hardware_caveat`.

### Deterministic Error Codes

| Error Code | HTTP | Trigger |
|---|---|---|
| `SWEPT_DOS_CAP` | 400 | `ticks > 1200`, `substeps > 8`, `bodies > 16`, `obstacles > 64`, or `impulses > 64` |
| `SWEPT_INVALID_DT` | 400 | `dt_us` non-integer or outside `[1000, 16667]` (`dt <= 0` rejected) |
| `SWEPT_INVALID_BODY` | 400 | `mass_g <= 0`, `radius_mm <= 0`, `rest_pm` outside `[0, 1000]`, `NaN`/`±Inf`, or `i32` wraparound |
| `SWEPT_INVALID_AABB` | 400 | Inverted or degenerate AABB (`min_x >= max_x` or `min_y >= max_y`) |
| `SWEPT_INVALID_SEED` | 400 | `seed` non-integer or outside `[0, 4294967295]` |
| `SWEPT_UNSAFE_STRING` | 400 | `label` contains quotes, backslashes, `\r`/`\n`, control bytes, `\|`, `:`, or Unicode BiDi controls |
| `HTTP 413` | 413 | Raw HTTP JSON body exceeds `16,384 B` limit |

---

## 2. One-Call REST Invocation & Ghost Replay Verification

```bash
curl -sS -X POST "$WORLD_SI_ORIGIN/v1/stage3d/swept120/simulate" \
  -H "content-type: application/json" \
  -d '{"seed":42,"ticks":1200,"dt_us":8333,"substeps":2}' \
  | jq '{valid,ticks_run,hits_count,damage_events,final_state,trajectory_receipt_u32,executionEngine,wasm_sha256,receipt_hash}'
```

Canonical 1,200-tick seed-42 arena replay produces bit-exact `final_state: { x_mm: 397, y_mm: 1163 }`, `hits_count: 23`, `damage_events: 19`, `trajectory_receipt_u32: 1874210392` identically across Native `-O2` and `wasm/aikit_edge_kernels.wasm`.

---

## 3. Pure-Alien Leaf & Verification Commands

```bash
alien-fmt --check wasm/ops/swept120.aln tests/pit_swept120_test.aln
alien --check-only --strict-types --caps none --lib-dir wasm --lib-dir "$ALIEN_STDLIB" --file wasm/ops/swept120.aln
node tests/swept120_edge_test.mjs
```
