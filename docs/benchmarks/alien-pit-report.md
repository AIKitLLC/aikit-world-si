# Pure-Alien Mutation Testing Report (`alien-pit v2.0.0` — All 25/25 Modules)

> Integrated HEAD: `3923292` (`feat/wave3-smooth-create-30-learnings`, base `bc1e5ca`) | Platform: `aarch64-apple-darwin` | Engine: `alien-pit v2.0.0` (15 mutator families, zero Python, sibling repo untouched).

## Executive Summary (`--kinds fast`, 25/25 Pure-Alien Modules, `0` Unviable)

| Scope | Modules | Mutants | Baseline Score | After Score | Delta | After Effective* | Unviable | Wall Time (After) | Peak RSS / Footprint (After) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| `src/world/*.aln` | 11 | 471 | 60.30% (283+1) | **95.33%** (447+2) | **+35.03 pp** | **99.34%** (19 eq) | 0 | 566.3 s (0.832 mut/s) | — |
| `wasm/ops/*.aln` (all) | 14 | 865 | 53.87% (465+1) | **78.96%** (682+1) | **+25.09 pp** | **85.70%** (68 eq) | 0 | 250.7 s (3.451 mut/s) | — |
| **Wave 3 new leaves** | 4 | 229 | 61.57% (141+0) | **88.21%** (202+0) | **+26.64 pp** | **100.00%** (27 eq) | 0 | 29.4 s (7.781 mut/s) | 118.8 MiB / 5.9 MiB |
| **Total (ALL Pure-Alien)** | **25** | **1336** | **56.14%** (748+2) | **84.73%** (1129+3) | **+28.59 pp** | **90.63%** (87 eq) | **0** | **817.0 s** (1.635 mut/s) | **484.8 MiB / 6.5 MiB** |
| Deep 15-family sample: `comic_zip_guard.aln` | 1 | 14 | 28.57% (3+1) | **78.57%** (10+1) | **+50.00 pp** | 84.62% (1 eq) | 0 | 19.7 s | 91.3 MiB / 2.3 MiB |

*Effective score excludes manually triaged provably equivalent mutants (`(killed + timeout) / (total - equivalent)`). `alien-pit` static equivalent pruner detected `0` equivalents across all `8,014` scan sites (`25/25` files); all `87` equivalents (`60` prior + `27` Wave 3) were verified by hand.

## Wave 3 Creative Leaves (`4` New ABI v4 Modules, `--kinds fast`, Live `3923292`)

| Module | Scan (15 fam) | Mutants | Before | After | Delta | After Eff | Equiv | Gaps | Before ms | After ms | mut/s (After) | Peak RSS (Base / After) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| `wasm/ops/comic_brush_stroke.aln` | 331 | 53 | 52.83% (28+0) | **77.36%** (41+0) | **+24.53 pp** | **100.00%** | 12 | 0 | 12229 | 7057 | 7.51 | 102.4 MiB / 116.1 MiB |
| `wasm/ops/comic_layer_stack.aln` | 501 | 72 | 75.00% (54+0) | **94.44%** (68+0) | **+19.44 pp** | **100.00%** | 4 | 0 | 18995 | 9375 | 7.68 | 110.1 MiB / 118.8 MiB |
| `wasm/ops/comic_panel_templates.aln` | 572 | 50 | 46.00% (23+0) | **82.00%** (41+0) | **+36.00 pp** | **100.00%** | 9 | 0 | 13290 | 6006 | 8.325 | 88.3 MiB / 88.8 MiB |
| `wasm/ops/comic_recipe_graph.aln` | 410 | 54 | 66.67% (36+0) | **96.30%** (52+0) | **+29.63 pp** | **100.00%** | 2 | 0 | 12561 | 6994 | 7.721 | 109.2 MiB / 116.6 MiB |

Wave 3 baseline peak RSS/footprint: **110.1 MiB / 5.9 MiB** (57.1 s, 4.012 mut/s). Wave 3 AFTER peak RSS/footprint: **118.8 MiB / 5.9 MiB** (29.4 s, 7.781 mut/s).

## `alien-pit v2.0.0` Build, Scan & Schemata Telemetry (`25/25` Modules)

| Operation | Measured Result |
| :--- | :--- |
| Build `build/alien-pit` (`-O2`) | **1,079,144 B** in **18.85 s** (8 s user / 1.32 s sys, R1 timed); max RSS **942.3 MiB** (driver peak footprint **4.3 MiB**); Wave 3 clean rebuild **12.24 s** |
| Scan `src/world` (11 files, 15 families) | **3010** sites (`fast`: 471) |
| Scan `wasm/ops` (14 files, 15 families) | **5004** sites (`fast`: 865; Wave 3 new 4: 1814 all / 229 fast) |
| Total 15-family scan sites | **8014** sites across **25** Pure-Alien modules |
| Balanced BST Schemata emission | **25/25 (rc=0)** via `bash tools/run_alien_pit.sh ci-fast --kinds all` |
| Static equivalent pruner (`equivalents`) | **0** flagged across 25/25 modules (honest tool gap) |
| Wave 3 uncontended throughput | **229** mutants in **29.4 s** (**7.781 mut/s** aggregate across 4 isolated leaf drivers) |

## Per-Module BEFORE vs AFTER Matrix (`--kinds fast`, ALL 25/25 Modules)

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
| `wasm/ops/comic_brush_stroke.aln` | W3 live | 53 | 52.83% | **77.36%** | +24.53 pp | 41+0/12 | 12 | 0 | 7057 | 7.51 | 116.1 MiB |
| `wasm/ops/comic_camera_3d.aln` | R1 `bc1e5ca` | 12 | 0.00% | **50.00%** | +50.00 pp | 6+0/6 | 6 | 0 | 5646 | 2.125 | 76.2 MiB |
| `wasm/ops/comic_color_contrast.aln` | R4 live | 103 | 68.93% | **78.64%** | +9.71 pp | 81+0/22 | 3 | 19 | 16333 | 6.306 | 100.3 MiB |
| `wasm/ops/comic_layer_stack.aln` | W3 live | 72 | 75.00% | **94.44%** | +19.44 pp | 68+0/4 | 4 | 0 | 9375 | 7.68 | 118.8 MiB |
| `wasm/ops/comic_panel_qc.aln` | R4 live | 173 | 65.31% | **79.19%** | +13.88 pp | 137+0/36 | 10 | 26 | 24280 | 7.125 | 124.3 MiB |
| `wasm/ops/comic_panel_templates.aln` | W3 live | 50 | 46.00% | **82.00%** | +36.00 pp | 41+0/9 | 9 | 0 | 6006 | 8.325 | 88.8 MiB |
| `wasm/ops/comic_pdf_booklet.aln` | R4 live | 23 | 4.34% | **91.30%** | +86.96 pp | 21+0/2 | 2 | 0 | 10088 | 2.28 | 386.0 MiB |
| `wasm/ops/comic_prompt_budget.aln` | R4 live | 59 | 42.37% | **88.13%** | +45.76 pp | 52+0/7 | 6 | 1 | 11684 | 5.05 | 100.9 MiB |
| `wasm/ops/comic_raster_png.aln` | R1 `bc1e5ca` | 8 | 0.00% | **50.00%** | +50.00 pp | 4+0/4 | 4 | 0 | 96364 | 0.083 | 484.8 MiB |
| `wasm/ops/comic_recipe_graph.aln` | W3 live | 54 | 66.67% | **96.30%** | +29.63 pp | 52+0/2 | 2 | 0 | 6994 | 7.721 | 116.6 MiB |
| `wasm/ops/comic_text_qc.aln` | R4 live | 108 | 42.59% | **64.81%** | +22.22 pp | 69+1/38 | 2 | 36 | 19889 | 5.43 | 119.9 MiB |
| `wasm/ops/comic_weighted_scorer.aln` | R4 live | 140 | 47.14% | **73.57%** | +26.43 pp | 103+0/37 | 5 | 32 | 24238 | 5.776 | 125.3 MiB |
| `wasm/ops/comic_zip_guard.aln` | R1 `bc1e5ca` | 2 | 50.00% | **100.00%** | +50.00 pp | 2+0/0 | 0 | 0 | 7524 | 0.266 | 85.4 MiB |

## Added Test Suites (Existing Suites Untouched)

- `tests/pit_world_extra_test.aln` — **34/34 passing**, `--fmt-check` PASS (kills boundary/role/hex/slug/clamp/empty-peer/touching-edge/tie-order/case-fold/gen1/error-message mutants across all 11 `src/world/*.aln` modules).
- `tests/pit_ops_extra_test.aln` — **21/21 passing**, `--fmt-check` PASS (covers ALL 14 `wasm/ops/*.aln` leaves: prior 10 leaves plus Wave 3 `comic_brush_stroke` max bounds/taper/exact `pts` & `avg_pressure`, `comic_panel_templates` `64`/`16384`/narrow-gutter/`col-w=16`/`row-h=12`/loop-end/exact reflow `1`/`4`/`24`, `comic_recipe_graph` `cfg`/`steps`/`aspect`/`style`/`chaos`/`rsv`/`pr_len`/`ng_len`/`base-seed`/`variant-idx`/JSON escapes + trailing slice, `comic_layer_stack` `cw`/`ch`/`lc=16`/`kind=5`/`blend=3`/`h=0`/`plen=8`/`rsv`/`cfl`/`clip-h`/zero clipped dim/`psd_layered` single-blend & two-normal triggers).

## Compatibility Notes & Tooling Quirks

1. **`schemata` on `--caps none` library modules:** `25/25` emit `rc=0`, while compiling standalone requires providing `(pit-active-id)` via `--id-expr` or test-time stub; APFS copy-on-write `--jobs 8 --stage-dir .` leaves every source file unmodified.
2. **Worker `build/` exclusion:** `alien-pit` excludes `build/` by default in staged workers, so `--build-cmd` writes `--bin ./w3_pit` / `--bin ./wt_pit` inside the worker root and passes absolute paths for driver files stored under `build/`.
3. **Per-leaf test driver speedup:** Extracting verbatim assertions for pure-core/PDF/Wave-3 leaves avoids linking `svg + raster + png_enc` (~5×–23× faster; Wave 3 leaf drivers compile in ~205–254 ms at `-O0`).
4. **Unchanged prior modules:** `git diff fc17e42..3923292 -- src/world wasm/ops` confirms zero edits to any of the prior 21 `.aln` modules (only `wasm/ops/README.md` and the 4 new leaves were added).

## Remaining Real Test Gaps (`117` Surviving Mutants — `0` in Wave 3)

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

## Provably Equivalent Mutants (`87` Triaged Manually — `60` Prior + `27` Wave 3)

| Module | Line:Col | Kind | Function | Mutation | Proof Note |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `src/world/aliendb_r2_store.aln` | L73:9 | `boundary` | `parse-cols-loop` | `fx>=` -> `fx>`  (prior manual proof) |
| `src/world/aliendb_r2_store.aln` | L74:39 | `boundary` | `parse-cols-loop` | `fx<` -> `fx<=`  (prior manual proof) |
| `src/world/attribution_evals.aln` | L173:27 | `boundary` | `sum-release-receipts` | `fx>` -> `fx>=`  (prior manual proof) |
| `src/world/governance_gates.aln` | L97:29 | `boundary` | `new-gatekeeper` | `fx<` -> `fx<=`  (prior manual proof) |
| `src/world/lww_replica_sync.aln` | L129:9 | `boundary` | `pick-newer-replica` | `fx>=` -> `fx>`  (prior manual proof) |
| `src/world/lww_replica_sync.aln` | L221:49 | `boundary` | `apply-lww-stage-switch` | `fx>` -> `fx>=`  (prior manual proof) |
| `src/world/media_render_workers.aln` | L141:11 | `boundary` | `validate-layered-asset` | `fx<=` -> `fx<`  (prior manual proof) |
| `src/world/typesetting_export_worker.aln` | L94:23 | `boundary` | `clamp-bubble-rect` | `fx<` -> `fx<=`  (prior manual proof) |
| `src/world/typesetting_export_worker.aln` | L94:40 | `boundary` | `clamp-bubble-rect` | `fx>` -> `fx>=`  (prior manual proof) |
| `src/world/typesetting_export_worker.aln` | L95:23 | `boundary` | `clamp-bubble-rect` | `fx<` -> `fx<=`  (prior manual proof) |
| `src/world/typesetting_export_worker.aln` | L95:40 | `boundary` | `clamp-bubble-rect` | `fx>` -> `fx>=`  (prior manual proof) |
| `src/world/typesetting_export_worker.aln` | L100:23 | `boundary` | `clamp-bubble-rect` | `fx<` -> `fx<=`  (prior manual proof) |
| `src/world/typesetting_export_worker.aln` | L100:38 | `boundary` | `clamp-bubble-rect` | `fx>` -> `fx>=`  (prior manual proof) |
| `src/world/typesetting_export_worker.aln` | L101:23 | `boundary` | `clamp-bubble-rect` | `fx<` -> `fx<=`  (prior manual proof) |
| `src/world/typesetting_export_worker.aln` | L101:38 | `boundary` | `clamp-bubble-rect` | `fx>` -> `fx>=`  (prior manual proof) |
| `src/world/typesetting_export_worker.aln` | L209:11 | `cond_neg` | `package-distribution-bundle` | `or` -> `and`  (prior manual proof) |
| `src/world/ucg_ip_graph.aln` | L116:14 | `boundary` | `parse-ucg-uri` | `fx<=` -> `fx<`  (prior manual proof) |
| `src/world/ucg_ip_graph.aln` | L121:22 | `boundary` | `parse-ucg-uri` | `fx<=` -> `fx<`  (prior manual proof) |
| `src/world/ucg_ip_graph.aln` | L126:22 | `boundary` | `parse-ucg-uri` | `fx<=` -> `fx<`  (prior manual proof) |
| `wasm/ops/comic_audio_wav.aln` | L16:24 | `boundary` | `fill-chime-samples` | `fx<` -> `fx<=`  (prior manual proof) |
| `wasm/ops/comic_audio_wav.aln` | L27:18 | `boundary` | `synth-panel-chime-wav` | `fx<` -> `fx<=`  (prior manual proof) |
| `wasm/ops/comic_audio_wav.aln` | L28:18 | `boundary` | `synth-panel-chime-wav` | `fx>` -> `fx>=`  (prior manual proof) |
| `wasm/ops/comic_brush_stroke.aln` | L23:45 | `boundary` | `i-min` | `fx<=` -> `fx<`  i-min: equal arms when a==b |
| `wasm/ops/comic_brush_stroke.aln` | L24:45 | `boundary` | `i-max` | `fx>=` -> `fx>`  i-max: equal arms when a==b |
| `wasm/ops/comic_brush_stroke.aln` | L74:26 | `boundary` | `smooth-pt` | `fx>` -> `fx>=`  smooth-pt: taper-n==0 implies (fx< dist 0) is always false (dist>=0) |
| `wasm/ops/comic_brush_stroke.aln` | L81:10 | `boundary` | `build-svg-loop` | `fx>=` -> `fx>`  build-svg-loop: called only for n>=3 from i=2; line 87 returns at i==n-1 |
| `wasm/ops/comic_brush_stroke.aln` | L103:28 | `cond_neg` | `brush-stroke-svg-path` | `and` -> `or`  brush-stroke-svg-path: taper-n affects only pressure, unused by SVG path |
| `wasm/ops/comic_brush_stroke.aln` | L103:33 | `boundary` | `brush-stroke-svg-path` | `fx>` -> `fx>=`  brush-stroke-svg-path: taper-n affects only pressure, unused by SVG path |
| `wasm/ops/comic_brush_stroke.aln` | L103:33 | `cond_neg` | `brush-stroke-svg-path` | `fx>` -> `fx<=`  brush-stroke-svg-path: taper-n affects only pressure, unused by SVG path |
| `wasm/ops/comic_brush_stroke.aln` | L103:47 | `boundary` | `brush-stroke-svg-path` | `fx>=` -> `fx>`  brush-stroke-svg-path: taper-n affects only pressure, unused by SVG path |
| `wasm/ops/comic_brush_stroke.aln` | L103:47 | `cond_neg` | `brush-stroke-svg-path` | `fx>=` -> `fx<`  brush-stroke-svg-path: taper-n affects only pressure, unused by SVG path |
| `wasm/ops/comic_brush_stroke.aln` | L151:30 | `cond_neg` | `brush-stroke-json` | `and` -> `or`  brush-stroke-json: taper==0 or n<3 (taper<=50) yields taper-n=1, identity sp*1/1 |
| `wasm/ops/comic_brush_stroke.aln` | L151:35 | `boundary` | `brush-stroke-json` | `fx>` -> `fx>=`  brush-stroke-json: taper==0 yields taper-n=1, identity sp*1/1 |
| `wasm/ops/comic_brush_stroke.aln` | L151:49 | `boundary` | `brush-stroke-json` | `fx>=` -> `fx>`  brush-stroke-json: n==3 with taper<=50 gives floor(3*taper/100)<=1, so taper-n=1 |
| `wasm/ops/comic_camera_3d.aln` | L12:15 | `boundary` | `wrap-deg` | `fx>` -> `fx>=`  (prior manual proof) |
| `wasm/ops/comic_camera_3d.aln` | L12:41 | `boundary` | `wrap-deg` | `fx<` -> `fx<=`  (prior manual proof) |
| `wasm/ops/comic_camera_3d.aln` | L17:18 | `boundary` | `sin-milli` | `fx<` -> `fx<=`  (prior manual proof) |
| `wasm/ops/comic_camera_3d.aln` | L35:25 | `boundary` | `proj-pair-json` | `fx<` -> `fx<=`  (prior manual proof) |
| `wasm/ops/comic_camera_3d.aln` | L49:20 | `boundary` | `project-camera-rig-json` | `fx<` -> `fx<=`  (prior manual proof) |
| `wasm/ops/comic_camera_3d.aln` | L50:20 | `boundary` | `project-camera-rig-json` | `fx>` -> `fx>=`  (prior manual proof) |
| `wasm/ops/comic_color_contrast.aln` | L86:24 | `boundary` | `wcag-contrast-x100` | `fx>=` -> `fx>`  (prior manual proof) |
| `wasm/ops/comic_color_contrast.aln` | L87:24 | `boundary` | `wcag-contrast-x100` | `fx<=` -> `fx<`  (prior manual proof) |
| `wasm/ops/comic_color_contrast.aln` | L94:11 | `boundary` | `wcag-passes?` | `fx<` -> `fx<=`  (prior manual proof) |
| `wasm/ops/comic_layer_stack.aln` | L26:45 | `boundary` | `i-min` | `fx<=` -> `fx<`  i-min: equal arms when a==b |
| `wasm/ops/comic_layer_stack.aln` | L146:27 | `boundary` | `flatten-loop` | `fx>` -> `fx>=`  flatten-loop: cx+w==cw gives cw-cx==w |
| `wasm/ops/comic_layer_stack.aln` | L147:27 | `boundary` | `flatten-loop` | `fx>` -> `fx>=`  flatten-loop: cy+h==ch gives ch-cy==h |
| `wasm/ops/comic_layer_stack.aln` | L183:26 | `boundary` | `layer-stack-flatten-json` | `fx>=` -> `fx>`  layer-stack-flatten-json: has-fx-blend is set only when emitted>=1, so tag!=100 |
| `wasm/ops/comic_panel_qc.aln` | L33:37 | `boundary` | `i-abs` | `fx<` -> `fx<=`  (prior manual proof) |
| `wasm/ops/comic_panel_qc.aln` | L34:45 | `boundary` | `i-min` | `fx<=` -> `fx<`  (prior manual proof) |
| `wasm/ops/comic_panel_qc.aln` | L35:45 | `boundary` | `i-max` | `fx>=` -> `fx>`  (prior manual proof) |
| `wasm/ops/comic_panel_qc.aln` | L40:14 | `boundary` | `rect-overlap-area` | `fx<=` -> `fx<`  (prior manual proof) |
| `wasm/ops/comic_panel_qc.aln` | L40:26 | `boundary` | `rect-overlap-area` | `fx<=` -> `fx<`  (prior manual proof) |
| `wasm/ops/comic_panel_qc.aln` | L40:38 | `boundary` | `rect-overlap-area` | `fx<=` -> `fx<`  (prior manual proof) |
| `wasm/ops/comic_panel_qc.aln` | L40:50 | `boundary` | `rect-overlap-area` | `fx<=` -> `fx<`  (prior manual proof) |
| `wasm/ops/comic_panel_qc.aln` | L46:19 | `boundary` | `rect-overlap-area` | `fx>` -> `fx>=`  (prior manual proof) |
| `wasm/ops/comic_panel_qc.aln` | L46:31 | `boundary` | `rect-overlap-area` | `fx>` -> `fx>=`  (prior manual proof) |
| `wasm/ops/comic_panel_qc.aln` | L60:15 | `boundary` | `aspect-ratio-ok?` | `fx<` -> `fx<=`  (prior manual proof) |
| `wasm/ops/comic_panel_templates.aln` | L12:45 | `boundary` | `i-min` | `fx<=` -> `fx<`  i-min: equal arms when a==b |
| `wasm/ops/comic_panel_templates.aln` | L36:21 | `boundary` | `panel-json` | `fx<=` -> `fx<`  panel-json: caller validates panel h>=12>0; unreachable defensive guard |
| `wasm/ops/comic_panel_templates.aln` | L36:21 | `cond_neg` | `panel-json` | `fx<=` -> `fx>`  panel-json: caller validates panel h>=12>0; unreachable defensive guard |
| `wasm/ops/comic_panel_templates.aln` | L134:11 | `boundary` | `template-layout-json` | `fx<` -> `fx<=`  template-layout-json: template-panel-count returns {-1,3,4,6}, never 0 |
| `wasm/ops/comic_panel_templates.aln` | L139:15 | `boundary` | `template-layout-json` | `fx>=` -> `fx>`  template-layout-json: 2m+3g==ch implies (ch-2m-3g)/4==0<12, subsumed by L141 |
| `wasm/ops/comic_panel_templates.aln` | L160:25 | `boundary` | `map-loop` | `fx<=` -> `fx<`  map-loop: i==dst-n gives ((dst-n-1) mod dst-n)+1 == dst-n |
| `wasm/ops/comic_panel_templates.aln` | L172:11 | `boundary` | `template-reflow-json` | `fx<` -> `fx<=`  template-reflow-json: template-panel-count returns {-1,3,4,6}, never 0 |
| `wasm/ops/comic_panel_templates.aln` | L175:28 | `boundary` | `template-reflow-json` | `fx<` -> `fx<=`  template-reflow-json: src-count==dst-n yields dst-n-src-count==0 |
| `wasm/ops/comic_panel_templates.aln` | L176:29 | `boundary` | `template-reflow-json` | `fx>` -> `fx>=`  template-reflow-json: src-count==dst-n yields src-count-dst-n==0 |
| `wasm/ops/comic_pdf_booklet.aln` | L55:47 | `boundary` | `place-jpegs-loop` | `fx<=` -> `fx<`  (prior manual proof) |
| `wasm/ops/comic_pdf_booklet.aln` | L86:12 | `boundary` | `render-comic-jpeg-pdf` | `fx<` -> `fx<=`  (prior manual proof) |
| `wasm/ops/comic_prompt_budget.aln` | L22:9 | `boundary` | `utf8-seq-len` | `fx<` -> `fx<=`  (prior manual proof) |
| `wasm/ops/comic_prompt_budget.aln` | L102:10 | `boundary` | `rune-end-le` | `fx>=` -> `fx>`  (prior manual proof) |
| `wasm/ops/comic_prompt_budget.aln` | L112:11 | `boundary` | `truncate-prompt-bytes` | `fx<=` -> `fx<`  (prior manual proof) |
| `wasm/ops/comic_prompt_budget.aln` | L113:11 | `boundary` | `truncate-prompt-bytes` | `fx>=` -> `fx>`  (prior manual proof) |
| `wasm/ops/comic_prompt_budget.aln` | L135:10 | `boundary` | `truncate-prompt-tokens` | `fx<=` -> `fx<`  (prior manual proof) |
| `wasm/ops/comic_prompt_budget.aln` | L145:21 | `boundary` | `prompt-metrics-json` | `fx<` -> `fx<=`  (prior manual proof) |
| `wasm/ops/comic_raster_png.aln` | L20:17 | `boundary` | `render-svg-to-png-sized` | `fx<` -> `fx<=`  (prior manual proof) |
| `wasm/ops/comic_raster_png.aln` | L21:17 | `boundary` | `render-svg-to-png-sized` | `fx>` -> `fx>=`  (prior manual proof) |
| `wasm/ops/comic_raster_png.aln` | L25:17 | `boundary` | `render-svg-to-png-sized` | `fx<` -> `fx<=`  (prior manual proof) |
| `wasm/ops/comic_raster_png.aln` | L26:17 | `boundary` | `render-svg-to-png-sized` | `fx>` -> `fx>=`  (prior manual proof) |
| `wasm/ops/comic_recipe_graph.aln` | L97:11 | `boundary` | `json-esc-span` | `fx<` -> `fx<=`  json-esc-span: span-start==n yields (sub s n n)=="", so (cat acc "")==acc |
| `wasm/ops/comic_recipe_graph.aln` | L106:23 | `boundary` | `json-esc-span` | `fx<` -> `fx<=`  json-esc-span: b==32 (" ") escaped to " " is identical to unescaped |
| `wasm/ops/comic_text_qc.aln` | L71:25 | `boundary` | `measure-reading-pacing-json` | `fx<` -> `fx<=`  (prior manual proof) |
| `wasm/ops/comic_text_qc.aln` | L78:56 | `boundary` | `measure-reading-pacing-json` | `fx<` -> `fx<=`  (prior manual proof) |
| `wasm/ops/comic_weighted_scorer.aln` | L47:13 | `boundary` | `validate-weights-bps` | `fx>=` -> `fx>`  (prior manual proof) |
| `wasm/ops/comic_weighted_scorer.aln` | L64:15 | `boundary` | `score-weighted-vectors-x100` | `fx<` -> `fx<=`  (prior manual proof) |
| `wasm/ops/comic_weighted_scorer.aln` | L64:25 | `boundary` | `score-weighted-vectors-x100` | `fx>` -> `fx>=`  (prior manual proof) |
| `wasm/ops/comic_weighted_scorer.aln` | L68:17 | `boundary` | `score-weighted-vectors-x100` | `fx<` -> `fx<=`  (prior manual proof) |
| `wasm/ops/comic_weighted_scorer.aln` | L91:15 | `boundary` | `score-level-vectors-x100` | `fx<` -> `fx<=`  (prior manual proof) |

## Reproduction

```bash
make pit-scan   # bash tools/run_alien_pit.sh ci-fast --kinds all (25/25 modules)
make test-pit   # targeted mutation gates
```
