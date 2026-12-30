# Pure-Alien Mutation Testing Report (`alien-pit v2.0.0` — All 21/21 Modules)

> Integrated HEAD: `9c2955c` (`feat/intensive-leaf-perf-pit-bench`, base `bc1e5ca`) | Platform: `aarch64-apple-darwin` | Engine: `alien-pit v2.0.0` (15 mutator families, zero Python, sibling repo untouched).

## Executive Summary (`--kinds fast`, 21/21 Pure-Alien Modules, `0` Unviable)

| Scope | Modules | Mutants | Baseline Score | After Score | Delta | After Effective* | Unviable | Wall Time (After) | Peak RSS / Footprint (After) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| `src/world/*.aln` | 11 | 471 | 60.30% (283+1) | **95.33%** (447+2) | **+35.03 pp** | **99.34%** (19 eq) | 0 | 566.3 s (0.832 mut/s) | — |
| `wasm/ops/*.aln` | 10 | 636 | 51.10% (324+1) | **75.63%** (480+1) | **+24.53 pp** | **80.84%** (41 eq) | 0 | 221.2 s (2.875 mut/s) | — |
| **Total (ALL Pure-Alien)** | **21** | **1107** | **55.01%** (607+2) | **84.01%** (927+3) | **+29.00 pp** | **88.83%** (60 eq) | **0** | **787.5 s** (1.406 mut/s) | **484.8 MiB / 6.5 MiB** |
| Deep 15-family sample: `comic_zip_guard.aln` | 1 | 14 | 28.57% (3+1) | **78.57%** (10+1) | **+50.00 pp** | 84.62% (1 eq) | 0 | 19.7 s | 91.3 MiB / 2.3 MiB |

\*Effective score excludes manually triaged provably equivalent mutants (`(killed + timeout) / (total - equivalent)`). `alien-pit` static equivalent pruner detected `0` equivalents across all `6,200` scan sites (`21/21` files); all `60` equivalents were verified by hand.

## `alien-pit v2.0.0` Build, Scan & Schemata Telemetry (`21/21` Modules)

| Operation | Measured Result |
| :--- | :--- |
| Build `build/alien-pit` (`-O2`) | **1,079,144 B** in **18.85 s** (8 s user / 1.32 s sys); max RSS **942.3 MiB** (driver peak footprint **4.3 MiB**) |
| Scan `src/world` (11 files, 15 families) | **3010** sites (`fast`: 471) |
| Scan `wasm/ops` (10 files, 15 families) | **3190** sites (`fast`: 636) |
| Total 15-family scan sites | **6200** sites across **21** Pure-Alien modules |
| Balanced BST Schemata emission | **21/21** modules emitted cleanly (`rc=0`) via `bash tools/run_alien_pit.sh ci-fast --kinds all` |
| Static equivalent pruner (`equivalents`) | **0** flagged across 21/21 modules (honest tool gap) |
| Round 4 uncontended throughput | **756** mutants in **170.8 s** (**4.43 mut/s** aggregate across 9 live runs; pure-core leaves peak at ~5.5 mut/s) |

## Per-Module BEFORE vs AFTER Matrix (`--kinds fast`, ALL 21/21 Modules)

| Module | Source | Mutants | Before | After | Delta | After K+T/S | Equiv | Gaps | After ms | mut/s | Peak RSS |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `src/world/aliendb_r2_store.aln` | R1 `bc1e5ca` | 44 | 68.18% | **95.45%** | +27.27 pp | 42+0/2 | 2 | 0 | 112758 | 0.39 | 380.9 MiB |
| `src/world/attribution_evals.aln` | R1 `bc1e5ca` | 50 | 66.00% | **98.00%** | +32.00 pp | 49+0/1 | 1 | 0 | 26023 | 1.921 | 406.7 MiB |
| `src/world/comic_case_study.aln` | R1 `bc1e5ca` | 3 | 33.33% | **100.00%** | +66.67 pp | 3+0/0 | 0 | 0 | 19103 | 0.157 | 388.4 MiB |
| `src/world/comic_pipeline.aln` | R1 `bc1e5ca` | 49 | 48.97% | **100.00%** | +51.03 pp | 49+0/0 | 0 | 0 | 37819 | 1.296 | 404.0 MiB |
| `src/world/dag_state_core.aln` | R1 `bc1e5ca` | 31 | 64.51% | **100.00%** | +35.49 pp | 31+0/0 | 0 | 0 | 101416 | 0.306 | 380.9 MiB |
| `src/world/governance_gates.aln` | R1 `bc1e5ca` | 46 | 65.21% | **97.82%** | +32.61 pp | 45+0/1 | 1 | 0 | 45209 | 1.017 | 405.5 MiB |
| `src/world/hot_api_mcp_plane.aln` | R1 `bc1e5ca` | 8 | 87.50% | **100.00%** | +12.50 pp | 8+0/0 | 0 | 0 | 25741 | 0.311 | 386.3 MiB |
| `src/world/lww_replica_sync.aln` | R4 live | 69 | 57.97% | **92.75%** | +34.78 pp | 63+1/5 | 2 | 3 | 30824 | 2.239 | 406.1 MiB |
| `src/world/media_render_workers.aln` | R1 `bc1e5ca` | 31 | 64.51% | **96.77%** | +32.26 pp | 30+0/1 | 1 | 0 | 87372 | 0.355 | 392.8 MiB |
| `src/world/typesetting_export_worker.aln` | R1 `bc1e5ca` | 67 | 52.23% | **86.56%** | +34.33 pp | 57+1/9 | 9 | 0 | 51770 | 1.294 | 445.6 MiB |
| `src/world/ucg_ip_graph.aln` | R4 live | 73 | 60.27% | **95.89%** | +35.62 pp | 70+0/3 | 3 | 0 | 28262 | 2.583 | 407.7 MiB |
| `wasm/ops/comic_audio_wav.aln` | R4 live | 8 | 25.00% | **62.50%** | +37.50 pp | 5+0/3 | 3 | 0 | 5202 | 1.538 | 131.5 MiB |
| `wasm/ops/comic_camera_3d.aln` | R1 `bc1e5ca` | 12 | 0.00% | **50.00%** | +50.00 pp | 6+0/6 | 6 | 0 | 5646 | 2.125 | 76.2 MiB |
| `wasm/ops/comic_color_contrast.aln` | R4 live | 103 | 68.93% | **78.64%** | +9.71 pp | 81+0/22 | 3 | 19 | 16333 | 6.306 | 100.3 MiB |
| `wasm/ops/comic_panel_qc.aln` | R4 live | 173 | 65.31% | **79.19%** | +13.88 pp | 137+0/36 | 10 | 26 | 24280 | 7.125 | 124.3 MiB |
| `wasm/ops/comic_pdf_booklet.aln` | R4 live | 23 | 4.34% | **91.30%** | +86.96 pp | 21+0/2 | 2 | 0 | 10088 | 2.28 | 386.0 MiB |
| `wasm/ops/comic_prompt_budget.aln` | R4 live | 59 | 42.37% | **88.13%** | +45.76 pp | 52+0/7 | 6 | 1 | 11684 | 5.05 | 100.9 MiB |
| `wasm/ops/comic_raster_png.aln` | R1 `bc1e5ca` | 8 | 0.00% | **50.00%** | +50.00 pp | 4+0/4 | 4 | 0 | 96364 | 0.083 | 484.8 MiB |
| `wasm/ops/comic_text_qc.aln` | R4 live | 108 | 42.59% | **64.81%** | +22.22 pp | 69+1/38 | 2 | 36 | 19889 | 5.43 | 119.9 MiB |
| `wasm/ops/comic_weighted_scorer.aln` | R4 live | 140 | 47.14% | **73.57%** | +26.43 pp | 103+0/37 | 5 | 32 | 24238 | 5.776 | 125.3 MiB |
| `wasm/ops/comic_zip_guard.aln` | R1 `bc1e5ca` | 2 | 50.00% | **100.00%** | +50.00 pp | 2+0/0 | 0 | 0 | 7524 | 0.266 | 85.4 MiB |

## Added Test Suites (Existing Suites Untouched)

- `tests/pit_world_extra_test.aln` — **34/34 passing**, `--fmt-check` PASS (kills boundary/role/hex/slug/clamp/empty-peer/touching-edge/tie-order/case-fold/gen1/error-message mutants across all 11 `src/world/*.aln` modules).
- `tests/pit_ops_extra_test.aln` — **17/17 passing**, `--fmt-check` PASS (covers ALL 10 `wasm/ops/*.aln` leaves: valid STORE-mode PKZIP, valid SOF0 JPEG packs incl. trailing-bytes & 24-panel, PNG IHDR `16`/`1600`, WAV clamp/freq, 3D `wrap-deg`/`rz<60`/exact coords, `comic_text_qc` UTF-8/escape/wrap, `comic_weighted_scorer` 30-axis/compare/error codes, `comic_color_contrast` exact WCAG thresholds/bubble legibility, `comic_panel_qc` LTR/RTL/Webtoon/bleed/margin/degenerate bounds, `comic_prompt_budget` UTF-8 boundary/truncation/token budget).

## Compatibility Notes & Tooling Quirks

1. **`schemata` on `--caps none` library modules:** `21/21` emit `rc=0`, while compiling standalone requires providing `(pit-active-id)` via `--id-expr` or test-time stub; APFS copy-on-write `--jobs 8 --stage-dir .` leaves every source file unmodified.
2. **Worker `build/` exclusion:** `alien-pit` excludes `build/` by default in staged workers, so `--build-cmd` writes `--bin ./r4_pit` / `--bin ./wt_pit` inside the worker root.
3. **Per-leaf test driver speedup:** Extracting verbatim assertions for pure-core/PDF leaves avoids linking `svg + raster + png_enc` (~5×–23× faster). `comic_zip_guard` and `comic_raster_png` baseline ran directly against `tests/ops_leaf_test.aln`.

## Remaining Real Test Gaps (`117` Surviving Mutants)

| Module | Line:Col | Kind | Function | Mutation |
| :--- | :--- | :--- | :--- | :--- |
| `src/world/lww_replica_sync.aln` | L175:12 | `cond_neg` | `row-text-at` | `or` -> `and` |
| `src/world/lww_replica_sync.aln` | L175:16 | `boundary` | `row-text-at` | `fx<` -> `fx<=` |
| `src/world/lww_replica_sync.aln` | L175:28 | `boundary` | `row-text-at` | `fx>=` -> `fx>` |
| `wasm/ops/comic_color_contrast.aln` | L53:17 | `cond_neg` | `parse-hex-rgb` | `or` -> `and` |
| `wasm/ops/comic_color_contrast.aln` | L62:21 | `boundary` | `parse-hex-rgb` | `fx<` -> `fx<=` |
| `wasm/ops/comic_color_contrast.aln` | L62:43 | `boundary` | `parse-hex-rgb` | `fx<` -> `fx<=` |
| `wasm/ops/comic_color_contrast.aln` | L95:34 | `boundary` | `wcag-passes?` | `fx>=` -> `fx>` |
| `wasm/ops/comic_color_contrast.aln` | L96:34 | `boundary` | `wcag-passes?` | `fx>=` -> `fx>` |
| `wasm/ops/comic_color_contrast.aln` | L98:34 | `boundary` | `wcag-passes?` | `fx>=` -> `fx>` |
| `wasm/ops/comic_color_contrast.aln` | L108:30 | `boundary` | `bubble-legibility-code` | `fx>` -> `fx>=` |
| `wasm/ops/comic_color_contrast.aln` | L109:13 | `boundary` | `bubble-legibility-code` | `fx<` -> `fx<=` |
| `wasm/ops/comic_color_contrast.aln` | L110:34 | `boundary` | `bubble-legibility-code` | `fx>` -> `fx>=` |
| `wasm/ops/comic_color_contrast.aln` | L120:14 | `boundary` | `bubble-legibility-code` | `fx<` -> `fx<=` |
| `wasm/ops/comic_color_contrast.aln` | L121:14 | `boundary` | `bubble-legibility-code` | `fx<` -> `fx<=` |
| `wasm/ops/comic_color_contrast.aln` | L122:14 | `boundary` | `bubble-legibility-code` | `fx>=` -> `fx>` |
| `wasm/ops/comic_color_contrast.aln` | L131:27 | `boundary` | `contrast-hex-json` | `fx<` -> `fx<=` |
| `wasm/ops/comic_color_contrast.aln` | L141:46 | `boundary` | `contrast-hex-json` | `fx>=` -> `fx>` |
| `wasm/ops/comic_color_contrast.aln` | L141:46 | `cond_neg` | `contrast-hex-json` | `fx>=` -> `fx<` |
| `wasm/ops/comic_color_contrast.aln` | L142:45 | `boundary` | `contrast-hex-json` | `fx>=` -> `fx>` |
| `wasm/ops/comic_color_contrast.aln` | L143:47 | `boundary` | `contrast-hex-json` | `fx>=` -> `fx>` |
| `wasm/ops/comic_color_contrast.aln` | L144:46 | `boundary` | `contrast-hex-json` | `fx>=` -> `fx>` |
| `wasm/ops/comic_color_contrast.aln` | L144:46 | `cond_neg` | `contrast-hex-json` | `fx>=` -> `fx<` |
| `wasm/ops/comic_panel_qc.aln` | L31:12 | `boundary` | `dec-i16-le` | `fx>=` -> `fx>` |
| `wasm/ops/comic_panel_qc.aln` | L40:10 | `cond_neg` | `rect-overlap-area` | `or` -> `and` |
| `wasm/ops/comic_panel_qc.aln` | L46:14 | `cond_neg` | `rect-overlap-area` | `and` -> `or` |
| `wasm/ops/comic_panel_qc.aln` | L68:38 | `boundary` | `bubble-containment-mask` | `fx<=` -> `fx<` |
| `wasm/ops/comic_panel_qc.aln` | L68:50 | `boundary` | `bubble-containment-mask` | `fx<=` -> `fx<` |
| `wasm/ops/comic_panel_qc.aln` | L69:14 | `boundary` | `bubble-containment-mask` | `fx<` -> `fx<=` |
| `wasm/ops/comic_panel_qc.aln` | L69:29 | `boundary` | `bubble-containment-mask` | `fx>=` -> `fx>` |
| `wasm/ops/comic_panel_qc.aln` | L93:19 | `boundary` | `validate-panel-pkt` | `fx<` -> `fx<=` |
| `wasm/ops/comic_panel_qc.aln` | L93:30 | `boundary` | `validate-panel-pkt` | `fx>` -> `fx>=` |
| `wasm/ops/comic_panel_qc.aln` | L93:45 | `boundary` | `validate-panel-pkt` | `fx<` -> `fx<=` |
| `wasm/ops/comic_panel_qc.aln` | L93:56 | `boundary` | `validate-panel-pkt` | `fx>` -> `fx>=` |
| `wasm/ops/comic_panel_qc.aln` | L95:30 | `boundary` | `validate-panel-pkt` | `fx>` -> `fx>=` |
| `wasm/ops/comic_panel_qc.aln` | L97:19 | `boundary` | `validate-panel-pkt` | `fx>` -> `fx>=` |
| `wasm/ops/comic_panel_qc.aln` | L97:36 | `boundary` | `validate-panel-pkt` | `fx>` -> `fx>=` |
| `wasm/ops/comic_panel_qc.aln` | L97:50 | `boundary` | `validate-panel-pkt` | `fx>` -> `fx>=` |
| `wasm/ops/comic_panel_qc.aln` | L106:29 | `boundary` | `validate-dims-loop` | `fx<=` -> `fx<` |
| `wasm/ops/comic_panel_qc.aln` | L124:76 | `boundary` | `check-single-panels` | `fx>` -> `fx>=` |
| `wasm/ops/comic_panel_qc.aln` | L149:10 | `boundary` | `check-overlaps-outer` | `fx>=` -> `fx>` |
| `wasm/ops/comic_panel_qc.aln` | L167:19 | `cond_neg` | `pick-min-order-idx` | `or` -> `and` |
| `wasm/ops/comic_panel_qc.aln` | L167:38 | `boundary` | `pick-min-order-idx` | `fx<` -> `fx<=` |
| `wasm/ops/comic_panel_qc.aln` | L172:10 | `boundary` | `sort-by-order` | `fx>=` -> `fx>` |
| `wasm/ops/comic_panel_qc.aln` | L188:11 | `boundary` | `order-pair-ok?` | `fx>` -> `fx>=` |
| `wasm/ops/comic_panel_qc.aln` | L189:11 | `boundary` | `order-pair-ok?` | `fx>` -> `fx>=` |
| `wasm/ops/comic_panel_qc.aln` | L190:24 | `boundary` | `order-pair-ok?` | `fx>=` -> `fx>` |
| `wasm/ops/comic_panel_qc.aln` | L191:13 | `boundary` | `order-pair-ok?` | `fx<=` -> `fx<` |
| `wasm/ops/comic_panel_qc.aln` | L245:28 | `boundary` | `panel-qc-packet-json` | `fx>` -> `fx>=` |
| `wasm/ops/comic_prompt_budget.aln` | L106:14 | `boundary` | `rune-end-le` | `fx>` -> `fx>=` |
| `wasm/ops/comic_text_qc.aln` | L14:24 | `boundary` | `scan-token-bounds` | `fx>=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L16:20 | `boundary` | `scan-token-bounds` | `fx>=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L16:32 | `boundary` | `scan-token-bounds` | `fx<=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L30:22 | `boundary` | `six-gram-hash` | `fx<` -> `fx<=` |
| `wasm/ops/comic_text_qc.aln` | L62:12 | `cond_neg` | `six-gram-overlap-count` | `or` -> `and` |
| `wasm/ops/comic_text_qc.aln` | L85:9 | `boundary` | `utf8-step` | `fx<` -> `fx<=` |
| `wasm/ops/comic_text_qc.aln` | L85:9 | `cond_neg` | `utf8-step` | `fx<` -> `fx>=` |
| `wasm/ops/comic_text_qc.aln` | L86:9 | `cond_neg` | `utf8-step` | `and` -> `or` |
| `wasm/ops/comic_text_qc.aln` | L86:14 | `boundary` | `utf8-step` | `fx>=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L86:14 | `cond_neg` | `utf8-step` | `fx>=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L86:27 | `boundary` | `utf8-step` | `fx<=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L86:27 | `cond_neg` | `utf8-step` | `fx<=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L86:40 | `boundary` | `utf8-step` | `fx<=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L86:40 | `cond_neg` | `utf8-step` | `fx<=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L87:9 | `cond_neg` | `utf8-step` | `and` -> `or` |
| `wasm/ops/comic_text_qc.aln` | L87:14 | `boundary` | `utf8-step` | `fx>=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L87:14 | `cond_neg` | `utf8-step` | `fx>=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L87:27 | `boundary` | `utf8-step` | `fx<=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L87:27 | `cond_neg` | `utf8-step` | `fx<=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L87:40 | `boundary` | `utf8-step` | `fx<=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L87:40 | `cond_neg` | `utf8-step` | `fx<=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L88:9 | `cond_neg` | `utf8-step` | `and` -> `or` |
| `wasm/ops/comic_text_qc.aln` | L88:14 | `boundary` | `utf8-step` | `fx>=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L88:14 | `cond_neg` | `utf8-step` | `fx>=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L88:27 | `boundary` | `utf8-step` | `fx<=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L88:27 | `cond_neg` | `utf8-step` | `fx<=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L95:17 | `boundary` | `utf8-width` | `fx>=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L95:29 | `boundary` | `utf8-width` | `fx<=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L96:12 | `cond_neg` | `utf8-width` | `or` -> `and` |
| `wasm/ops/comic_text_qc.aln` | L103:13 | `boundary` | `last-space-in-range` | `fx<` -> `fx<=` |
| `wasm/ops/comic_text_qc.aln` | L110:11 | `boundary` | `json-esc-span` | `fx<` -> `fx<=` |
| `wasm/ops/comic_text_qc.aln` | L124:9 | `boundary` | `wrap-loop` | `fx>=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L133:19 | `boundary` | `wrap-loop` | `fx>` -> `fx>=` |
| `wasm/ops/comic_text_qc.aln` | L133:48 | `boundary` | `wrap-loop` | `fx>` -> `fx>=` |
| `wasm/ops/comic_text_qc.aln` | L138:22 | `boundary` | `wrap-loop` | `fx>` -> `fx>=` |
| `wasm/ops/comic_text_qc.aln` | L147:25 | `boundary` | `wrap-bubble-lines` | `fx<` -> `fx<=` |
| `wasm/ops/comic_weighted_scorer.aln` | L40:18 | `boundary` | `check-weights-loop` | `fx<` -> `fx<=` |
| `wasm/ops/comic_weighted_scorer.aln` | L40:28 | `boundary` | `check-weights-loop` | `fx>` -> `fx>=` |
| `wasm/ops/comic_weighted_scorer.aln` | L57:13 | `cond_neg` | `sum-weighted-vec` | `or` -> `and` |
| `wasm/ops/comic_weighted_scorer.aln` | L57:17 | `boundary` | `sum-weighted-vec` | `fx<` -> `fx<=` |
| `wasm/ops/comic_weighted_scorer.aln` | L57:27 | `boundary` | `sum-weighted-vec` | `fx>` -> `fx>=` |
| `wasm/ops/comic_weighted_scorer.aln` | L78:17 | `boundary` | `level-sums-vec` | `fx<` -> `fx<=` |
| `wasm/ops/comic_weighted_scorer.aln` | L78:28 | `boundary` | `level-sums-vec` | `fx>` -> `fx>=` |
| `wasm/ops/comic_weighted_scorer.aln` | L80:13 | `cond_neg` | `level-sums-vec` | `or` -> `and` |
| `wasm/ops/comic_weighted_scorer.aln` | L80:17 | `boundary` | `level-sums-vec` | `fx<` -> `fx<=` |
| `wasm/ops/comic_weighted_scorer.aln` | L80:27 | `boundary` | `level-sums-vec` | `fx>` -> `fx>=` |
| `wasm/ops/comic_weighted_scorer.aln` | L108:13 | `boundary` | `validate-pkt-entries` | `fx>=` -> `fx>` |
| `wasm/ops/comic_weighted_scorer.aln` | L122:30 | `boundary` | `score-packet-validate` | `fx>` -> `fx>=` |
| `wasm/ops/comic_weighted_scorer.aln` | L165:10 | `boundary` | `levels-json-loop` | `fx>=` -> `fx>` |
| `wasm/ops/comic_weighted_scorer.aln` | L193:14 | `cond_neg` | `pick-max-gap-idx` | `and` -> `or` |
| `wasm/ops/comic_weighted_scorer.aln` | L194:19 | `cond_neg` | `pick-max-gap-idx` | `or` -> `and` |
| `wasm/ops/comic_weighted_scorer.aln` | L194:23 | `boundary` | `pick-max-gap-idx` | `fx<` -> `fx<=` |
| `wasm/ops/comic_weighted_scorer.aln` | L194:23 | `cond_neg` | `pick-max-gap-idx` | `fx<` -> `fx>=` |
| `wasm/ops/comic_weighted_scorer.aln` | L194:38 | `boundary` | `pick-max-gap-idx` | `fx>` -> `fx>=` |
| `wasm/ops/comic_weighted_scorer.aln` | L194:38 | `cond_neg` | `pick-max-gap-idx` | `fx>` -> `fx<=` |
| `wasm/ops/comic_weighted_scorer.aln` | L200:10 | `boundary` | `top-gaps-json-loop` | `fx>=` -> `fx>` |
| `wasm/ops/comic_weighted_scorer.aln` | L227:26 | `boundary` | `score-packet-json` | `fx<` -> `fx<=` |
| `wasm/ops/comic_weighted_scorer.aln` | L227:26 | `cond_neg` | `score-packet-json` | `fx<` -> `fx>=` |
| `wasm/ops/comic_weighted_scorer.aln` | L256:19 | `boundary` | `pick-max-delta-idx` | `fx>` -> `fx>=` |
| `wasm/ops/comic_weighted_scorer.aln` | L256:19 | `cond_neg` | `pick-max-delta-idx` | `fx>` -> `fx<=` |
| `wasm/ops/comic_weighted_scorer.aln` | L258:19 | `cond_neg` | `pick-max-delta-idx` | `or` -> `and` |
| `wasm/ops/comic_weighted_scorer.aln` | L258:23 | `boundary` | `pick-max-delta-idx` | `fx<` -> `fx<=` |
| `wasm/ops/comic_weighted_scorer.aln` | L258:23 | `cond_neg` | `pick-max-delta-idx` | `fx<` -> `fx>=` |
| `wasm/ops/comic_weighted_scorer.aln` | L258:38 | `boundary` | `pick-max-delta-idx` | `fx>` -> `fx>=` |
| `wasm/ops/comic_weighted_scorer.aln` | L258:38 | `cond_neg` | `pick-max-delta-idx` | `fx>` -> `fx<=` |
| `wasm/ops/comic_weighted_scorer.aln` | L264:10 | `boundary` | `delta-json-loop` | `fx>=` -> `fx>` |
| `wasm/ops/comic_weighted_scorer.aln` | L298:27 | `boundary` | `score-packet-compare-json` | `fx<` -> `fx<=` |
| `wasm/ops/comic_weighted_scorer.aln` | L298:27 | `cond_neg` | `score-packet-compare-json` | `fx<` -> `fx>=` |

## Provably Equivalent Mutants (`60` Triaged Manually)

| Module | Line:Col | Kind | Function | Mutation |
| :--- | :--- | :--- | :--- | :--- |
| `src/world/aliendb_r2_store.aln` | L73:9 | `boundary` | `parse-cols-loop` | `fx>=` -> `fx>` |
| `src/world/aliendb_r2_store.aln` | L74:39 | `boundary` | `parse-cols-loop` | `fx<` -> `fx<=` |
| `src/world/attribution_evals.aln` | L173:27 | `boundary` | `sum-release-receipts` | `fx>` -> `fx>=` |
| `src/world/governance_gates.aln` | L97:29 | `boundary` | `new-gatekeeper` | `fx<` -> `fx<=` |
| `src/world/lww_replica_sync.aln` | L129:9 | `boundary` | `pick-newer-replica` | `fx>=` -> `fx>` |
| `src/world/lww_replica_sync.aln` | L221:49 | `boundary` | `apply-lww-stage-switch` | `fx>` -> `fx>=` |
| `src/world/media_render_workers.aln` | L141:11 | `boundary` | `validate-layered-asset` | `fx<=` -> `fx<` |
| `src/world/typesetting_export_worker.aln` | L94:23 | `boundary` | `clamp-bubble-rect` | `fx<` -> `fx<=` |
| `src/world/typesetting_export_worker.aln` | L94:40 | `boundary` | `clamp-bubble-rect` | `fx>` -> `fx>=` |
| `src/world/typesetting_export_worker.aln` | L95:23 | `boundary` | `clamp-bubble-rect` | `fx<` -> `fx<=` |
| `src/world/typesetting_export_worker.aln` | L95:40 | `boundary` | `clamp-bubble-rect` | `fx>` -> `fx>=` |
| `src/world/typesetting_export_worker.aln` | L100:23 | `boundary` | `clamp-bubble-rect` | `fx<` -> `fx<=` |
| `src/world/typesetting_export_worker.aln` | L100:38 | `boundary` | `clamp-bubble-rect` | `fx>` -> `fx>=` |
| `src/world/typesetting_export_worker.aln` | L101:23 | `boundary` | `clamp-bubble-rect` | `fx<` -> `fx<=` |
| `src/world/typesetting_export_worker.aln` | L101:38 | `boundary` | `clamp-bubble-rect` | `fx>` -> `fx>=` |
| `src/world/typesetting_export_worker.aln` | L209:11 | `cond_neg` | `package-distribution-bundle` | `or` -> `and` |
| `src/world/ucg_ip_graph.aln` | L116:14 | `boundary` | `parse-ucg-uri` | `fx<=` -> `fx<` |
| `src/world/ucg_ip_graph.aln` | L121:22 | `boundary` | `parse-ucg-uri` | `fx<=` -> `fx<` |
| `src/world/ucg_ip_graph.aln` | L126:22 | `boundary` | `parse-ucg-uri` | `fx<=` -> `fx<` |
| `wasm/ops/comic_audio_wav.aln` | L16:24 | `boundary` | `fill-chime-samples` | `fx<` -> `fx<=` |
| `wasm/ops/comic_audio_wav.aln` | L27:18 | `boundary` | `synth-panel-chime-wav` | `fx<` -> `fx<=` |
| `wasm/ops/comic_audio_wav.aln` | L28:18 | `boundary` | `synth-panel-chime-wav` | `fx>` -> `fx>=` |
| `wasm/ops/comic_camera_3d.aln` | L12:15 | `boundary` | `wrap-deg` | `fx>` -> `fx>=` |
| `wasm/ops/comic_camera_3d.aln` | L12:41 | `boundary` | `wrap-deg` | `fx<` -> `fx<=` |
| `wasm/ops/comic_camera_3d.aln` | L17:18 | `boundary` | `sin-milli` | `fx<` -> `fx<=` |
| `wasm/ops/comic_camera_3d.aln` | L35:25 | `boundary` | `proj-pair-json` | `fx<` -> `fx<=` |
| `wasm/ops/comic_camera_3d.aln` | L49:20 | `boundary` | `project-camera-rig-json` | `fx<` -> `fx<=` |
| `wasm/ops/comic_camera_3d.aln` | L50:20 | `boundary` | `project-camera-rig-json` | `fx>` -> `fx>=` |
| `wasm/ops/comic_color_contrast.aln` | L86:24 | `boundary` | `wcag-contrast-x100` | `fx>=` -> `fx>` |
| `wasm/ops/comic_color_contrast.aln` | L87:24 | `boundary` | `wcag-contrast-x100` | `fx<=` -> `fx<` |
| `wasm/ops/comic_color_contrast.aln` | L94:11 | `boundary` | `wcag-passes?` | `fx<` -> `fx<=` |
| `wasm/ops/comic_panel_qc.aln` | L33:37 | `boundary` | `i-abs` | `fx<` -> `fx<=` |
| `wasm/ops/comic_panel_qc.aln` | L34:45 | `boundary` | `i-min` | `fx<=` -> `fx<` |
| `wasm/ops/comic_panel_qc.aln` | L35:45 | `boundary` | `i-max` | `fx>=` -> `fx>` |
| `wasm/ops/comic_panel_qc.aln` | L40:14 | `boundary` | `rect-overlap-area` | `fx<=` -> `fx<` |
| `wasm/ops/comic_panel_qc.aln` | L40:26 | `boundary` | `rect-overlap-area` | `fx<=` -> `fx<` |
| `wasm/ops/comic_panel_qc.aln` | L40:38 | `boundary` | `rect-overlap-area` | `fx<=` -> `fx<` |
| `wasm/ops/comic_panel_qc.aln` | L40:50 | `boundary` | `rect-overlap-area` | `fx<=` -> `fx<` |
| `wasm/ops/comic_panel_qc.aln` | L46:19 | `boundary` | `rect-overlap-area` | `fx>` -> `fx>=` |
| `wasm/ops/comic_panel_qc.aln` | L46:31 | `boundary` | `rect-overlap-area` | `fx>` -> `fx>=` |
| `wasm/ops/comic_panel_qc.aln` | L60:15 | `boundary` | `aspect-ratio-ok?` | `fx<` -> `fx<=` |
| `wasm/ops/comic_pdf_booklet.aln` | L55:47 | `boundary` | `place-jpegs-loop` | `fx<=` -> `fx<` |
| `wasm/ops/comic_pdf_booklet.aln` | L86:12 | `boundary` | `render-comic-jpeg-pdf` | `fx<` -> `fx<=` |
| `wasm/ops/comic_prompt_budget.aln` | L22:9 | `boundary` | `utf8-seq-len` | `fx<` -> `fx<=` |
| `wasm/ops/comic_prompt_budget.aln` | L102:10 | `boundary` | `rune-end-le` | `fx>=` -> `fx>` |
| `wasm/ops/comic_prompt_budget.aln` | L112:11 | `boundary` | `truncate-prompt-bytes` | `fx<=` -> `fx<` |
| `wasm/ops/comic_prompt_budget.aln` | L113:11 | `boundary` | `truncate-prompt-bytes` | `fx>=` -> `fx>` |
| `wasm/ops/comic_prompt_budget.aln` | L135:10 | `boundary` | `truncate-prompt-tokens` | `fx<=` -> `fx<` |
| `wasm/ops/comic_prompt_budget.aln` | L145:21 | `boundary` | `prompt-metrics-json` | `fx<` -> `fx<=` |
| `wasm/ops/comic_raster_png.aln` | L20:17 | `boundary` | `render-svg-to-png-sized` | `fx<` -> `fx<=` |
| `wasm/ops/comic_raster_png.aln` | L21:17 | `boundary` | `render-svg-to-png-sized` | `fx>` -> `fx>=` |
| `wasm/ops/comic_raster_png.aln` | L25:17 | `boundary` | `render-svg-to-png-sized` | `fx<` -> `fx<=` |
| `wasm/ops/comic_raster_png.aln` | L26:17 | `boundary` | `render-svg-to-png-sized` | `fx>` -> `fx>=` |
| `wasm/ops/comic_text_qc.aln` | L71:25 | `boundary` | `measure-reading-pacing-json` | `fx<` -> `fx<=` |
| `wasm/ops/comic_text_qc.aln` | L78:56 | `boundary` | `measure-reading-pacing-json` | `fx<` -> `fx<=` |
| `wasm/ops/comic_weighted_scorer.aln` | L47:13 | `boundary` | `validate-weights-bps` | `fx>=` -> `fx>` |
| `wasm/ops/comic_weighted_scorer.aln` | L64:15 | `boundary` | `score-weighted-vectors-x100` | `fx<` -> `fx<=` |
| `wasm/ops/comic_weighted_scorer.aln` | L64:25 | `boundary` | `score-weighted-vectors-x100` | `fx>` -> `fx>=` |
| `wasm/ops/comic_weighted_scorer.aln` | L68:17 | `boundary` | `score-weighted-vectors-x100` | `fx<` -> `fx<=` |
| `wasm/ops/comic_weighted_scorer.aln` | L91:15 | `boundary` | `score-level-vectors-x100` | `fx<` -> `fx<=` |

## Reproduction

```bash
make pit-scan   # bash tools/run_alien_pit.sh ci-fast --kinds all (21/21 modules)
make test-pit   # targeted mutation gates
```
