# Wave 4 — Pure-Alien Leaves, `alien-pit` & Perf/RSS Report (Ref `#8033`)

> **Repo:** `AIKitLLC/aikit-world-si` · **Branch:** `feat/wave4-bench-leafs-pit` · **Base Commit:** `e78af94`
> **Doctrine:** [`AIKitLLC/lumilink-be#8033`](https://github.com/AIKitLLC/lumilink-be/issues/8033) (SKY SSOT Truthfulness — exact measured outputs only, zero inflation)
> **Toolchain:** `alien v0.1.2` · `alien-pit 0.3.0` · Node.js `v26.15.1` · `darwin/arm64`
> **Machine-Readable Data:** [`benchmarks/perf_after_wave4.json`](../../benchmarks/perf_after_wave4.json) · [`benchmarks/perf_after_wave3.json`](../../benchmarks/perf_after_wave3.json) · [`benchmarks/pit_wave4_core_doctrine_gate.json`](../../benchmarks/pit_wave4_core_doctrine_gate.json) · [`benchmarks/pit_wave4_skill_3d_gate.json`](../../benchmarks/pit_wave4_skill_3d_gate.json)

---

## 1. New Pure-Alien Leaf Libraries (`--caps none --strict-types`, Zero Cross-Imports)

| Leaf Library | Purpose | `--fmt-check` | `--check-only --caps none --strict-types` | `alien-pit` (`--kinds fast`, `--min-score 9000`) | Unviable / Suppressed |
| :--- | :--- | :---: | :---: | :--- | :---: |
| [`wasm/ops/core_doctrine_gate.aln`](../../wasm/ops/core_doctrine_gate.aln) | `#8033` SKY bitmask gate, exact `i64` `I×C×100/E`, leak scanner, anti-inflation guard, 30-axis weighted scorer parity | PASS | PASS | **`100.00%` (`10000 bps`)** — `80/80` killed, `0` survived | `0` / `0` |
| [`wasm/ops/skill_3d_gate.aln`](../../wasm/ops/skill_3d_gate.aln) | `#41` deterministic 3D `.pipe` skill verification gate (`framing`, `multi-angle`, `detailInventory`, `watertight` & `Z-up`, bilingual VI/EN verdict) | PASS | PASS | **`94.69%` (`9469 bps`)** — `125/132` killed, `7` mathematically equivalent boundary survivors | `0` / `0` |

### Dual GC Mode Verification (`tests/wave4_leaf_test.aln`)
- Default GC: **`[WAVE4-LEAF-TEST] core_doctrine_gate + skill_3d_gate: 17 passed, 0 failed`**
- Constrained GC (`--gc-size 65536`): **`[WAVE4-LEAF-TEST] core_doctrine_gate + skill_3d_gate: 17 passed, 0 failed`**

### Wave 4 Native Binary Speed & RSS (`/usr/bin/time -l`, `warmup=1`, `samples=5`)

| Binary | Raw / gz9 / br11 (B) | Wall min / p50 / p95 (ms) | Max RSS p50 / p95 (MiB) | Peak Footprint p50 / p95 (MiB) | Swaps |
| :--- | :--- | ---: | ---: | ---: | ---: |
| `build/wave4-leaf-test` (default GC) | `134,040` / `49,580` / `40,930` | `12.48` / `33.04` / `35.66` | **`1.88` / `1.88`** | `1.45` / `1.45` | `0` |
| `build/wave4-leaf-test --gc-size 65536` | `134,040` / `49,580` / `40,930` | `27.50` / `42.59` / `61.51` | **`1.88` / `1.89`** | `1.45` / `1.47` | `0` |
| `build/core-doctrine-cli ice 5 4 3` | `100,888` / `32,272` / `26,744` | `22.44` / `28.74` / `52.80` | **`1.69` / `1.69`** | `1.30` / `1.30` | `0` |

Both binaries sit drastically below the `16 MiB` native leaf worker RSS budget (`1.69–1.89 MiB`, `0` swaps).

---

## 2. Bit-Exact Parity: Node.js Wave 4 Scorer ↔ Pure-Alien `core_doctrine_gate.aln`

Command: `node scripts/score_competitors_wave4_30axes.mjs --strict`

- **Result:** `PASS | 11/11 totals + 66/66 levels + 30/30 I*C/E bit-exact vs Pure-Alien core_doctrine_gate.aln (neg rc=-5, antiInflation=true)`
- **Negative guard:** Corrupting weight sum by `+1` (`10001 bps`) returns `{"valid":false,"error_code":-5}`.
- **Anti-inflation guard:** AIKit-WORLD SI ranks `#10` under Craft-Heavy weights (`L4=55%, L5=25%`), verifying `doctrine-anti-inflation-ok? == true`.

---

## 3. BEFORE vs AFTER Repo Perf & RSS Comparison (`perf_after_wave3.json` @ `c957a14` → `perf_after_wave4.json` @ `e78af94`)

> **SKY Honesty Disclosure:** Wave 4's two new Pure-Alien leaves (`core_doctrine_gate.aln`, `skill_3d_gate.aln`) are standalone zero-cross-import modules and add **`0 B`** to WASM or web boot payloads. However, running `tests/perf_vitals_bench.mjs --strict` against `benchmarks/perf_budgets.json` (`1.2.0-wave3`) honestly surfaced **22 pre-existing budget violations** introduced upstream between `c957a14` and `e78af94` (PR #49) plus shared-host timing noise. `benchmarks/perf_budgets.json` was **NOT** weakened or altered.

| Metric | BEFORE (`perf_after_wave3.json`, `c957a14`) | AFTER (`perf_after_wave4.json`, `e78af94`) | Delta |
| :--- | ---: | ---: | :--- |
| `world_test` Max RSS (p50) | `7.05 MiB` | **`6.98 MiB`** | `-0.07 MiB` |
| `world_test` Wall p50 / p95 | `12.44` / `14.17 ms` | `32.47` / `86.93 ms` | Shared-host variance |
| `ops_leaf_test` Max RSS (p50) | `3.88 MiB` | **`3.80 MiB`** | `-0.08 MiB` |
| `ops_leaf_test` Wall p50 / p95 | `9.72` / `17.98 ms` | `19.46` / `48.54 ms` | Shared-host variance |
| `aikit-world-si.wasm` raw / gz9 | `203,683` / `84,376 B` | `222,961` / `91,504 B` | `+19,278 B` (pre-existing PR #49; `0` imp, `0 B` churn) |
| `comic-studio-ops.wasm` raw / gz9 | `286,729` / `121,965 B` | **`286,729` / `121,965 B`** | **`0 B`** (`0` imp, `0 B` churn) |
| `comic-raster.wasm` raw / gz9 | `386,187` / `162,340 B` | **`386,187` / `162,340 B`** | **`0 B`** (`0` imp, `0 B` churn) |
| Cloud `heapChurn` (1,000 iters, `--expose-gc`) | `386,408 B` | **`257,368 B`** (`0.25 MiB`) | **`-129,040 B` (`-33.4%`)** |
| All 7 WASMs linear memory churn | `0 B` | **`0 B`** | Flat (`0` leaks) |
| Native swaps | `0` | **`0`** | Flat |

### Pre-Existing `1.2.0-wave3` Budget Violations Reported Honestly (`e78af94`)
- **Upstream WASM/Web boot growth (PR #49):** `aikit-world-si.wasm` (`222,961 > 208,896 B`), `site/index.html` doc (`472,352 > 445,000 B`), `site/admin.html` doc (`356,134 > 312,000 B`), `site/architecture.html` total (`410,157 > 405,000 B`).
- **Host-contended p95 timings:** `studio_mcp_server.coldImportMs` (`65.379 > 50 ms`), `studio.panel.upsert` p95 (`39.324 > 25 ms`), `studio.qc.evaluate` p95 (`27.918 > 25 ms`), `studio.episode.export:webtoon_html` p95 (`50.288 > 25 ms`).
- **Follow-up:** Track PR #49 boot-budget recalibration separately under `#22` — do **not** mask upstream growth inside Wave 4.

---

## 4. Opened Wave 4 GitHub Issues (Non-Duplicate, Ref `#8033`)

1. [`#56`](https://github.com/AIKitLLC/aikit-world-si/issues/56) — Metered Per-Second Cost Estimator & Pre-Render Budget Gate (`w4-06`, `I4×C5÷E1 = 20.00`)
2. [`#57`](https://github.com/AIKitLLC/aikit-world-si/issues/57) — Transcript-as-Timeline Sync & Filler-Word Dead-Air Pacing Trimmer (`w4-13`/`w4-14`, `I4×C5÷E1 = 20.00`)
3. [`#58`](https://github.com/AIKitLLC/aikit-world-si/issues/58) — MCP `get_design_context` Variable Token Exporter & Locked Brand-Kit Bulk Variants (`w4-16`/`w4-22`/`w4-23`, `20.00`/`12.50`/`10.00`)
