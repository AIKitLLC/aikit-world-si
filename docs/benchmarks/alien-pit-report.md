# Pure-Alien Mutation Testing Report (`alien-pit v2.0.0`)

> Base commit: `bc1e5ca` | Branch: `swarm/alien-pit` | Platform: `aarch64-apple-darwin` | Engine: `alien-pit v2.0.0` (15 mutator families, zero Python, sibling repo untouched).

## Executive Summary (`--kinds fast`, 17/17 Pure-Alien Modules, `0` Unviable)

| Scope | Modules | Mutants | Baseline Score | After Score | Delta | After Effective* | Unviable | Wall Time (After) | Peak RSS / Footprint (After) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| `src/world/*.aln` | 11 | 471 | 60.30% (283+1) | **93.84%** (440+2) | **+33.54 pp** | **97.79%** (19 eq) | 0 | 689.5 s (0.683 mut/s) | — |
| `wasm/ops/*.aln` | 6 | 155 | 25.81% (40+0) | **63.87%** (99+0) | **+38.06 pp** | **71.74%** (17 eq) | 0 | 343.2 s (0.452 mut/s) | — |
| **Total (all Pure-Alien)** | **17** | **626** | **51.76%** (323+1) | **86.42%** (539+2) | **+34.66 pp** | **91.69%** (36 eq) | **0** | **1032.7 s** (0.606 mut/s) | **484.8 MiB / 6.5 MiB** |
| Deep 15-family sample: `comic_zip_guard.aln` | 1 | 14 | 28.57% (3+1) | **78.57%** (10+1) | **+50.00 pp** | 84.62% (1 eq) | 0 | 19.7 s | 91.3 MiB / 2.3 MiB |

\*Effective score excludes manually triaged provably equivalent mutants (`killed + timeout` / `total - equivalent`). `alien-pit` static equivalent pruner detected `0` equivalents on these 17 files; all `36` equivalents below were verified by hand.

## `alien-pit v2.0.0` Build, Scan & Compatibility Telemetry

| Operation | Measured Result |
| :--- | :--- |
| Build `build/alien-pit` (`-O2`) | **1,079,144 B** binary in **18.85 s** (8 s user / 1.32 s sys); max RSS **942.3 MiB** (driver peak footprint **4.3 MiB**) |
| Scan `src/world` (11 files, 15 families) | **3010** sites (`fast`: 471, `standard`: 814, `all`: 3010) in **0.03 s**, max RSS **9.1 MiB** (footprint **7.7 MiB**) |
| Scan `wasm/ops` (6 files, 15 families) | **943** sites (`fast`: 155, `standard`: 354, `all`: 943) in **0.01 s**, max RSS **7.1 MiB** (footprint **5.7 MiB**) |
| Balanced BST Schemata emission | **17/17** modules emitted cleanly (`rc=0`) via `tools/run_alien_pit.sh schemata` |
| Static equivalent pruner (`equivalents`) | **0** flagged across 17/17 modules (`--kinds all`, 3,953 sites) — honest limitation noted below |

### Honest Compatibility & Tooling Notes

1. **Zero syntax/parse failures:** `alien-pit v2.0.0` scanned, ran `equivalents`, and emitted Balanced BST `schemata` (`rc=0`) on all `17/17` Pure-Alien modules (`3,953` sites across 15 families), and executed `626/626` `--kinds fast` mutants with **`0` unviable** mutants.
2. **Library-module `--schemata` compile requirement:** `schemata` emits calls to `(pit-active-id)` inside each mutated `(module ...)` file. Compiling a standalone `--caps none` library schemata requires supplying a provider (via `--id-expr` pointing to an imported helper or test-time stub) rather than dropping it unmodified into `src/world/*.aln`. All executed runs in this report therefore used parallel copy-on-write APFS staging (`--jobs 8 --stage-dir .`), which leaves `src/world/*.aln` and `wasm/ops/*.aln` 100% untouched.
3. **Worker `build/` exclusion:** `alien-pit` excludes `build/` from staged workers by default; passing `--bin ./wt_pit` (writing into the worker root instead of `./build/wt_pit`) avoids `100%` unviable fail-closed errors.
4. **Compilation cost of `ops_leaf_test.aln`:** Linking `svg + raster + png_enc` took ~17 s/mutant under 8-way contention (e.g., `comic_raster_png.aln` 8 mutants = 135.0 s). For `audio_wav`, `camera_3d`, `pdf_booklet`, and `text_qc`, verbatim single-leaf drivers in `build/pit-leaf-drivers/` ran the exact same assertions ~23× faster (`comic_audio_wav`: 5.9 s; `comic_text_qc` 102 mutants: 36.3 s = 2.81 mut/s). `comic_zip_guard` and `comic_raster_png` baseline ran directly against `tests/ops_leaf_test.aln`.
5. **Static equivalent pruning gap:** None of the 36 hand-proven equivalent boundary/clamp/correlated-guard mutants (e.g. `(if (fx< x 0) 0 x)` mutated to `fx<=`, `acc-t + 0 == acc-t`) were auto-pruned by `alien-pit equivalents`.
6. **Host contention note:** `world_test.aln` baseline (`0.613 mut/s`) and `after` (`0.683 mut/s`) ran at ~400–627 MiB max child RSS (driver peak footprint 2.1–6.8 MiB). Peak compile time varied with concurrent swarm builds on the same Mac.

## Per-Module BEFORE vs AFTER Matrix (`--kinds fast`, 17/17 Modules)

| Module | Mutants | Before | After | Delta | After K+T/S | Equiv | Gaps | After ms | mut/s | Peak RSS |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `wasm/ops/comic_audio_wav.aln` | 8 | 25.00% | **62.50%** | +37.50 pp | 5+0/3 | 3 | 0 | 8239 | 0.971 | 131.0 MiB |
| `wasm/ops/comic_camera_3d.aln` | 12 | 0.00% | **50.00%** | +50.00 pp | 6+0/6 | 6 | 0 | 5646 | 2.125 | 76.2 MiB |
| `wasm/ops/comic_pdf_booklet.aln` | 23 | 4.34% | **82.60%** | +78.26 pp | 19+0/4 | 2 | 2 | 140475 | 0.164 | 339.4 MiB |
| `wasm/ops/comic_raster_png.aln` | 8 | 0.00% | **50.00%** | +50.00 pp | 4+0/4 | 4 | 0 | 96364 | 0.083 | 484.8 MiB |
| `wasm/ops/comic_text_qc.aln` | 102 | 35.29% | **61.76%** | +26.47 pp | 63+0/39 | 2 | 37 | 84920 | 1.201 | 105.9 MiB |
| `wasm/ops/comic_zip_guard.aln` | 2 | 50.00% | **100.00%** | +50.00 pp | 2+0/0 | 0 | 0 | 7524 | 0.266 | 85.4 MiB |
| `src/world/aliendb_r2_store.aln` | 44 | 68.18% | **95.45%** | +27.27 pp | 42+0/2 | 2 | 0 | 112758 | 0.39 | 380.9 MiB |
| `src/world/attribution_evals.aln` | 50 | 66.00% | **98.00%** | +32.00 pp | 49+0/1 | 1 | 0 | 26023 | 1.921 | 406.7 MiB |
| `src/world/comic_case_study.aln` | 3 | 33.33% | **100.00%** | +66.67 pp | 3+0/0 | 0 | 0 | 19103 | 0.157 | 388.4 MiB |
| `src/world/comic_pipeline.aln` | 49 | 48.97% | **100.00%** | +51.03 pp | 49+0/0 | 0 | 0 | 37819 | 1.296 | 404.0 MiB |
| `src/world/dag_state_core.aln` | 31 | 64.51% | **100.00%** | +35.49 pp | 31+0/0 | 0 | 0 | 101416 | 0.306 | 380.9 MiB |
| `src/world/governance_gates.aln` | 46 | 65.21% | **97.82%** | +32.61 pp | 45+0/1 | 1 | 0 | 45209 | 1.017 | 405.5 MiB |
| `src/world/hot_api_mcp_plane.aln` | 8 | 87.50% | **100.00%** | +12.50 pp | 8+0/0 | 0 | 0 | 25741 | 0.311 | 386.3 MiB |
| `src/world/lww_replica_sync.aln` | 69 | 57.97% | **84.05%** | +26.08 pp | 57+1/11 | 2 | 9 | 94639 | 0.729 | 397.3 MiB |
| `src/world/media_render_workers.aln` | 31 | 64.51% | **96.77%** | +32.26 pp | 30+0/1 | 1 | 0 | 87372 | 0.355 | 392.8 MiB |
| `src/world/typesetting_export_worker.aln` | 67 | 52.23% | **86.56%** | +34.33 pp | 57+1/9 | 9 | 0 | 51770 | 1.294 | 445.6 MiB |
| `src/world/ucg_ip_graph.aln` | 73 | 60.27% | **94.52%** | +34.25 pp | 69+0/4 | 3 | 1 | 87698 | 0.832 | 391.3 MiB |

## Added Test Files (Untouched Existing Suites)

- `tests/pit_world_extra_test.aln` — **34/34 passing**, `--fmt-check` clean; covers boundary/role/hex/slug/clamp/empty-peer/touching-edge/tie-order gaps across all 11 `src/world/*.aln` modules (original `tests/world_test.aln` untouched).
- `tests/pit_ops_extra_test.aln` — **9/9 passing**, `--fmt-check` clean; covers valid minimal STORE-mode PKZIP, valid minimal SOF0 JPEG pack (`%PDF-1.7` 1-panel/2-panel/trunc), PNG IHDR `16`/`1600` clamp verification, WAV length/clamp/freq checks, 3D `wrap-deg`/`rz<60` (`sx=400`)/exact coordinate checks, and `comic_text_qc` 6-gram/pacing/UTF-8/JSON-escape checks (original `tests/ops_leaf_test.aln` untouched).

## Remaining Real Test Gaps (`49` Surviving Mutants by `file:line`)

Authors owning these modules can kill all 49 remaining real gaps in follow-up rounds (recommended test focus noted):

| Module | Line:Col | Kind | Function | Mutation |
| :--- | :--- | :--- | :--- | :--- |
| `wasm/ops/comic_pdf_booklet.aln` | L48:13 | `boundary` | `place-jpegs-loop` | `fx>=` -> `fx>` |
| `wasm/ops/comic_pdf_booklet.aln` | L89:34 | `boundary` | `render-comic-jpeg-pdf` | `fx>` -> `fx>=` |
| `wasm/ops/comic_text_qc.aln` | L14:24 | `boundary` | `tokenize-loop` | `fx>=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L16:20 | `boundary` | `tokenize-loop` | `fx>=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L16:32 | `boundary` | `tokenize-loop` | `fx<=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L57:12 | `cond_neg` | `six-gram-overlap-count` | `or` -> `and` |
| `wasm/ops/comic_text_qc.aln` | L81:11 | `boundary` | `utf8-step-width` | `fx<` -> `fx<=` |
| `wasm/ops/comic_text_qc.aln` | L81:11 | `cond_neg` | `utf8-step-width` | `fx<` -> `fx>=` |
| `wasm/ops/comic_text_qc.aln` | L83:22 | `cond_neg` | `utf8-step-width` | `and` -> `or` |
| `wasm/ops/comic_text_qc.aln` | L83:27 | `boundary` | `utf8-step-width` | `fx>=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L83:27 | `cond_neg` | `utf8-step-width` | `fx>=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L83:39 | `boundary` | `utf8-step-width` | `fx<=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L84:22 | `cond_neg` | `utf8-step-width` | `or` -> `and` |
| `wasm/ops/comic_text_qc.aln` | L86:11 | `cond_neg` | `utf8-step-width` | `and` -> `or` |
| `wasm/ops/comic_text_qc.aln` | L86:16 | `boundary` | `utf8-step-width` | `fx>=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L86:16 | `cond_neg` | `utf8-step-width` | `fx>=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L86:29 | `boundary` | `utf8-step-width` | `fx<=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L86:29 | `cond_neg` | `utf8-step-width` | `fx<=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L86:42 | `boundary` | `utf8-step-width` | `fx<=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L86:42 | `cond_neg` | `utf8-step-width` | `fx<=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L87:11 | `cond_neg` | `utf8-step-width` | `and` -> `or` |
| `wasm/ops/comic_text_qc.aln` | L87:16 | `boundary` | `utf8-step-width` | `fx>=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L87:16 | `cond_neg` | `utf8-step-width` | `fx>=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L87:29 | `boundary` | `utf8-step-width` | `fx<=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L87:29 | `cond_neg` | `utf8-step-width` | `fx<=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L88:11 | `cond_neg` | `utf8-step-width` | `and` -> `or` |
| `wasm/ops/comic_text_qc.aln` | L88:16 | `boundary` | `utf8-step-width` | `fx>=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L88:16 | `cond_neg` | `utf8-step-width` | `fx>=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L88:29 | `boundary` | `utf8-step-width` | `fx<=` -> `fx<` |
| `wasm/ops/comic_text_qc.aln` | L88:29 | `cond_neg` | `utf8-step-width` | `fx<=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L92:13 | `boundary` | `last-space-idx` | `fx<` -> `fx<=` |
| `wasm/ops/comic_text_qc.aln` | L92:13 | `cond_neg` | `last-space-idx` | `fx<` -> `fx>=` |
| `wasm/ops/comic_text_qc.aln` | L106:9 | `boundary` | `wrap-loop` | `fx>=` -> `fx>` |
| `wasm/ops/comic_text_qc.aln` | L116:19 | `boundary` | `wrap-loop` | `fx>` -> `fx>=` |
| `wasm/ops/comic_text_qc.aln` | L116:48 | `boundary` | `wrap-loop` | `fx>` -> `fx>=` |
| `wasm/ops/comic_text_qc.aln` | L120:22 | `boundary` | `wrap-loop` | `fx>` -> `fx>=` |
| `wasm/ops/comic_text_qc.aln` | L120:22 | `cond_neg` | `wrap-loop` | `fx>` -> `fx<=` |
| `wasm/ops/comic_text_qc.aln` | L128:25 | `boundary` | `wrap-bubble-lines` | `fx<` -> `fx<=` |
| `wasm/ops/comic_text_qc.aln` | L128:25 | `cond_neg` | `wrap-bubble-lines` | `fx<` -> `fx>=` |
| `src/world/lww_replica_sync.aln` | L94:11 | `cond_neg` | `verify-replica-envelope` | `or` -> `and` |
| `src/world/lww_replica_sync.aln` | L94:15 | `boundary` | `verify-replica-envelope` | `fx<` -> `fx<=` |
| `src/world/lww_replica_sync.aln` | L94:39 | `boundary` | `verify-replica-envelope` | `fx<` -> `fx<=` |
| `src/world/lww_replica_sync.aln` | L109:28 | `boundary` | `verify-replica-envelope` | `fx<` -> `fx<=` |
| `src/world/lww_replica_sync.aln` | L175:12 | `cond_neg` | `row-text-at` | `or` -> `and` |
| `src/world/lww_replica_sync.aln` | L175:16 | `boundary` | `row-text-at` | `fx<` -> `fx<=` |
| `src/world/lww_replica_sync.aln` | L175:28 | `boundary` | `row-text-at` | `fx>=` -> `fx>` |
| `src/world/lww_replica_sync.aln` | L221:49 | `cond_neg` | `apply-lww-stage-switch` | `fx>` -> `fx<=` |
| `src/world/lww_replica_sync.aln` | L277:28 | `boundary` | `ascii-ci-match-at` | `fx>=` -> `fx>` |
| `src/world/ucg_ip_graph.aln` | L121:18 | `cond_neg` | `parse-ucg-uri` | `or` -> `and` |

### Deep 15-Family Sample Survivors (`wasm/ops/comic_zip_guard.aln`, `10+1/14 = 78.57%`)

- L18 `[const_num]` `cbz-archive-safe?`: `0` -> `1` — equivalent (`copy-str-to-u8` overwrites every byte `0..n-1`)
- L20 `[incr_decr]` `cbz-archive-safe?`: `64` -> `65` — real_test_gap (add 65-entry / >16× ratio archive test)
- L20 `[incr_decr]` `cbz-archive-safe?`: `16` -> `17` — real_test_gap (add 65-entry / >16× ratio archive test)

## Provably Equivalent Mutants (`36` Triaged Manually)

| Module | Line:Col | Kind | Function | Mutation |
| :--- | :--- | :--- | :--- | :--- |
| `wasm/ops/comic_audio_wav.aln` | L17:24 | `boundary` | `fill-chime-samples` | `fx<` -> `fx<=` |
| `wasm/ops/comic_audio_wav.aln` | L28:18 | `boundary` | `synth-panel-chime-wav` | `fx<` -> `fx<=` |
| `wasm/ops/comic_audio_wav.aln` | L29:18 | `boundary` | `synth-panel-chime-wav` | `fx>` -> `fx>=` |
| `wasm/ops/comic_camera_3d.aln` | L12:15 | `boundary` | `wrap-deg` | `fx>` -> `fx>=` |
| `wasm/ops/comic_camera_3d.aln` | L12:41 | `boundary` | `wrap-deg` | `fx<` -> `fx<=` |
| `wasm/ops/comic_camera_3d.aln` | L17:18 | `boundary` | `sin-milli` | `fx<` -> `fx<=` |
| `wasm/ops/comic_camera_3d.aln` | L35:25 | `boundary` | `proj-pair-json` | `fx<` -> `fx<=` |
| `wasm/ops/comic_camera_3d.aln` | L49:20 | `boundary` | `project-camera-rig-json` | `fx<` -> `fx<=` |
| `wasm/ops/comic_camera_3d.aln` | L50:20 | `boundary` | `project-camera-rig-json` | `fx>` -> `fx>=` |
| `wasm/ops/comic_pdf_booklet.aln` | L55:47 | `boundary` | `place-jpegs-loop` | `fx<=` -> `fx<` |
| `wasm/ops/comic_pdf_booklet.aln` | L86:12 | `boundary` | `render-comic-jpeg-pdf` | `fx<` -> `fx<=` |
| `wasm/ops/comic_raster_png.aln` | L20:17 | `boundary` | `render-svg-to-png-sized` | `fx<` -> `fx<=` |
| `wasm/ops/comic_raster_png.aln` | L21:17 | `boundary` | `render-svg-to-png-sized` | `fx>` -> `fx>=` |
| `wasm/ops/comic_raster_png.aln` | L25:17 | `boundary` | `render-svg-to-png-sized` | `fx<` -> `fx<=` |
| `wasm/ops/comic_raster_png.aln` | L26:17 | `boundary` | `render-svg-to-png-sized` | `fx>` -> `fx>=` |
| `wasm/ops/comic_text_qc.aln` | L66:25 | `boundary` | `measure-reading-pacing-json` | `fx<` -> `fx<=` |
| `wasm/ops/comic_text_qc.aln` | L73:56 | `boundary` | `measure-reading-pacing-json` | `fx<` -> `fx<=` |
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

## Suggested `Makefile` Integration Snippet (Not Applied Here)

```makefile
.PHONY: pit-scan test-pit
pit-scan:
	bash tools/run_alien_pit.sh ci-fast --kinds all

test-pit:
	bash tools/run_alien_pit.sh run src/world/governance_gates.aln --kinds fast --min-score 9000 --json build/pit_governance.json
	bash tools/run_alien_pit.sh run wasm/ops/comic_zip_guard.aln --kinds fast --min-score 9000 --json build/pit_zip_guard.json
```

## Reproduction

```bash
# 1. Build alien-pit cleanly into ./build/alien-pit (never mutates sibling repo)
bash tools/run_alien_pit.sh build-pit ../alien-pit
# 2. Run scans, equivalents, and schemata check on all 17 Pure-Alien modules
bash tools/run_alien_pit.sh ci-fast --kinds all
# 3. Run parallel mutation testing on one module (auto-includes pit_*_extra_test.aln)
bash tools/run_alien_pit.sh run src/world/comic_pipeline.aln --kinds fast --jobs 8 --min-score 9000
```
