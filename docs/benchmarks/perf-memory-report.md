# AIKit-WORLD SI — Performance Speed & Memory Footprint Report (`bc1e5ca`)

Baseline measured strictly sequentially on commit `bc1e5ca` (post-PR #18) using Node.js `v24.19.0`, `darwin/arm64`, `/usr/bin/time -l`, and `zlib` (`gzip-9` + `brotli-11`). Machine-readable baseline: [`benchmarks/perf_baseline_bc1e5ca.json`](../../benchmarks/perf_baseline_bc1e5ca.json). Fail-closed budgets: [`benchmarks/perf_budgets.json`](../../benchmarks/perf_budgets.json).

> Note: Timings were collected on a shared developer host running parallel swarm builds (`alien-pit` / compiler checks), so **byte sizes, linear memory pages, RSS/footprint, and swap counts are exact**, while tail latencies (`p95`/`p99`) include minor scheduling noise. Re-run `node tests/perf_vitals_bench.mjs --strict` after Round 2 optimizations to compare apples-to-apples.

## 1. Native `.aln` Test Binaries (`-O1`, `/usr/bin/time -l`)

| Binary | Source | Compile Time | Compile Max RSS | Bin Raw / gz9 / br11 | Run Wall p50 / p95 | Max RSS (MiB) | Peak Footprint (MiB) | Swaps |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `build/aikit-world-si-test` | `tests/world_test.aln` | `5,826.2 ms` | `318.56 MiB` (`334,036,992 B`) | `615,096 B` / `233,111 B` / `173,974 B` | `16.54` / `30.65 ms` | **`7.06`** (`7,397,376 B`) | **`6.05`** (`6,340,992 B`) | `0` |
| `build/ops-leaf-test` | `tests/ops_leaf_test.aln` | `19,101.0 ms` | `530.30 MiB` (`556,056,576 B`) | `1,013,512 B` / `472,465 B` / `336,503 B` | `26.24` / `84.03 ms` | **`3.52`** (`3,686,400 B`) | **`2.13`** (`2,228,608 B`) | `0` |

Isolated quiet-pass spot-check (earlier run): `aikit-world-si-test` p50 `13.56 ms` (`64.66M` instructions; contended p50 `66.57M`, max `68.12M`), `ops-leaf-test` p50 `8.20 ms` (`16.25M` instructions; contended p50 `18.04M`, max `18.41M`). Hardware retired instructions stay nearly invariant under host CPU load and are enforced in `benchmarks/perf_budgets.json` (`<= 80M` / `<= 25M`).

## 2. Zero-Import WASM Runtimes (All 7 Modules)

All 7 WASMs pass `WebAssembly.Module.imports(mod).length === 0`.

| Runtime | Raw (B) | gzip-9 (B) | brotli-11 (B) | ABI | Cold Compile (ms) | Warm Inst p95 (ms) | Linear Mem (init → peak) | 1,000-Iter Churn Δ |
| :--- | ---: | ---: | ---: | :---: | ---: | ---: | ---: | ---: |
| `site/aikit-world-si.wasm` | `206,378` | `83,938` | `71,069` | v3 | `17.081` | `0.942` | `9 → 54 pg` (`0.56 → 3.38 MiB`) | **`0 B`** (heavy 20×: `0 B`) |
| `comic-studio-ops.wasm` | `270,866` | `108,551` | `88,380` | v2 | `1.417` | `0.069` | `10 → 26 pg` (`0.63 → 1.63 MiB`) | **`0 B`** |
| `comic-raster.wasm` | `397,563` | `156,957` | `128,380` | v1 | `4.639` | `1.017` | `16 → 95 pg` (`1.00 → 5.94 MiB`) | **`0 B`** (heavy 20×: `0 B`) |
| `dllm-alien.wasm` | `62,528` | `28,176` | `24,083` | v1 | `4.421` | `1.715` | `128 → 128 pg` (`8.00 → 8.00 MiB`) | **`0 B`** |
| `liteca-alien.wasm` | `332,447` | `135,943` | `109,907` | v1 | `14.685` | `4.531` | `128 → 200 pg` (`8.00 → 12.50 MiB`) | **`0 B`** (heavy 20×: `0 B`) |
| `alien_candle.wasm` | `948,171` | `345,832` | `235,760` | v1 | `41.348` | `22.619` | **`164 → 932 pg` (`10.25 → 58.25 MiB`)** | **`0 B`** (heavy 20×: `0 B`) |
| `alien_candle_fsm.wasm` | `633,623` | `230,963` | `159,972` | v1 | `1.545` | `9.627` | **`164 → 740 pg` (`10.25 → 46.25 MiB`)** | **Cold `+25,165,824 B` balloon → `0 B` plateau** |
| **Total (7 WASMs)** | **`2,851,576`** | **`1,090,360`** | **`817,551`** | — | — | — | **`619 → 2,175 pg` (`38.7 → 135.9 MiB`)** | — |

### Key Per-Kernel Latency Highlights (`p50` / `p95` / `ops/s`)

| Runtime | Kernel | p50 (ms) | p95 (ms) | ops/s |
| :--- | :--- | ---: | ---: | ---: |
| `aikit-world-si` | `weighted_ooda_bps` / `select_compute_tier` | `0.0002` / `0.0001` | `0.0003` / `0.0002` | `1.76M` / `3.95M` |
| `aikit-world-si` | `run_case_study_json` (87 rows + 8 R2 objs) | `10.357` | `45.330` | `51.9` |
| `aikit-world-si` | `verify_r2_adbw` (gen-2, 25,798 B) / `search_in_memory` | `0.471` / `0.389` | `1.843` / `0.884` | `1,103` / `2,124` |
| `comic-studio-ops` | `reading_pacing_json` / `wrap_bubble_json` / `six_gram_overlap` | `0.005` / `0.023` / `0.056` | `0.007` / `0.036` / `0.125` | `152.1k` / `41.4k` / `11.8k` |
| `comic-studio-ops` | `render_script_pdf` / `synth_chime_wav` / `project_camera_rig` | `0.612` / `0.092` / `0.004` | `3.624` / `0.146` / `0.019` | `857` / `9,045` / `35.6k` |
| `comic-raster` | `raster_svg_to_png` `64×64` / `360×220` | `1.470` / `39.052` | `3.106` / `128.433` | `608.7` / `18.9` |
| `dllm-alien` | `verify_invariants` / `q8_q4_demo` / `run_block_demo` | **`96.431`** / `0.238` / **`257.833`** | **`274.706`** / `2.827` / **`487.764`** | `9.1` / `1,283` / `3.7` |
| `liteca-alien` | `q8_demo` / `run_demo_128x128_4step` / `run_scene_192x192_6step` | `0.317` / **`13,554`** / **`11,660`** | `0.797` / `13,554` / `11,660` | `2,573` / `0.1` / `0.1` |
| `alien-candle` | `load_gguf_mini` / `model_info` / `run_kernel_bench_k8` | `0.355` / `0.003` / `195.633` | `0.834` / `0.003` / `264.168` | `2,501` / `315.2k` / `4.9` |
| `alien-candle` | `prefill_4tok` / `decode_step_1tok` (`mini_llama_q8.gguf`) | `1.277` / `0.207` | `16.891` / `4.666` | `186.3` / `2,059.3` |
| `alien-candle-fsm` | `compile_json_schema` / `mask` / `stats` | `0.111` / `0.002` / `0.003` | `0.239` / `0.006` / `0.003` | `7,461` / `52.8k` / `283.4k` |

### `alien_candle_fsm.wasm` Arena High-Water Curve (Verified 0 → 3,000 iters)

Repeating `ac_fsm_reset()` + `ac_fsm_mask(4096)` on a 12-token JSON grammar grows linear memory from `164 → 740 pages` (**`10.25 MiB → 46.25 MiB`, `+36.00 MiB`**) before GC plateaus:

- `iter=1`: `10,747,904 B` (`164 pg`)
- `iter=250`: `23,330,816 B` (`356 pg`)
- `iter=500`: `40,108,032 B` (`612 pg`)
- `iter=1000..3000`: **`48,496,640 B` (`740 pg`, flat plateau)**

## 3. Cloud / JS Hot Plane (Fresh-Subprocess Cold Imports + MCP 2026-07-28)

| Module | Cold Import (ms) | Retained V8 `heapUsed` Δ (double-GC) | Peak V8 `heapUsed` Δ | RSS Δ | Exports | Key Hot-Path p50 / ops/s |
| :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| `cloud/studio_store.mjs` | `20.4–48.9` | `+358.0 KiB` | `+944.6 KiB` | `+4,064 KiB` | 11 | `summarizeEpisode` `0.0003 ms` (`2.97M/s`), `putStudioEpisodeLww` `1.617 ms` (`377/s`) |
| `cloud/studio_mcp_server.mjs` | `24.4–41.7` | **`+654.0 KiB`** | **`+972.2 KiB`** | `+4,608 KiB` | 6 | `buildServerCard` `0.0003 ms` (`2.59M/s`) |
| `cloud/studio_multilevel_scorer.mjs` | `12.4–83.6` | `+382.5 KiB` | `+540.5 KiB` | `+4,272 KiB` | 3 | `evaluateMultiLevelScorecard` `0.885 ms` (`154/s`), `applySafeAutoRefinement` `3.287 ms` (`32.7/s`) |
| `cloud/studio_skills.mjs` | `2.1–5.0` | `+147.4 KiB` | `+222.7 KiB` | `+3,280 KiB` | 7 | `compileStepSkillsPrompt` `0.0035 ms` (`289.5k/s`) |
| `cloud/studio_stage3d.mjs` | `7.2–15.7` | **`+517.3 KiB`** | `+722.0 KiB` | `+4,080 KiB` | 10 | `projectStageKeypoints2d` `0.0087 ms` (`45.3k/s`), `buildEnhancePlan` `0.011 ms` (`40.3k/s`) |
| `cloud/studio_admin_config.mjs` | `2.8–44.5` | `+138.9 KiB` | `+216.1 KiB` | `+3,696 KiB` | 5 | `normalizeAdminConfig` `0.166 ms` (`517/s`) |
| `site/studio_i18n.js` (VM) | `5.9–16.0` | `+324.8 KiB` | `+392.6 KiB` | `+1,056 KiB` | 9 | `translateText_hit` `0.0007 ms` (`503.5k/s`), `miss` `0.0016 ms` (`8.5k/s`) |

**1,000-iter V8 Heap Churn (`--expose-gc`):** `heapDelta = +247,992 B` (`+0.24 MiB`, bounded, non-leaking; prior run `+260,656 B`).

> Exact saved `benchmarks/perf_baseline_bc1e5ca.json` double-GC retained/peak deltas (`studio_store` `+368.0/+518.7 KiB`, `studio_mcp_server` `+195.2/+504.9 KiB`, `studio_multilevel_scorer` `+371.3/+1,020.3 KiB`, `studio_skills` `+154.7/+706.9 KiB`, `studio_stage3d` **`+498.9/+1,147.4 KiB`**, `studio_admin_config` `+117.9/+192.8 KiB`, `studio_i18n` `+325.7/+396.4 KiB`). Earlier single-sample numbers in the table above represent the contended quiet-vs-busy range; exact machine-checked baseline values live in `benchmarks/perf_baseline_bc1e5ca.json`.

| MCP 2026-07-28 Op (warmup=5, iters=40) | p50 (ms) | p95 (ms) | p99 (ms) | ops/s | Max Wire (B) |
| :--- | ---: | ---: | ---: | ---: | ---: |
| `server/discover` | `0.158` | `0.703` | `1.361` | `2,828.9` | `13,451` |
| `tools/list` | `0.434` | `2.026` | `6.647` | `170.7` | `23,694` |
| `studio.episode.create` | `0.834` | `12.780` | `44.004` | `262.0` | `16,071` |
| `studio.panel.upsert` | `1.509` | `14.601` | `115.873` | `158.0` | `557` |
| `studio.qc.evaluate` | `1.974` | `35.351` | `156.209` | `106.1` | `829` |
| `studio.episode.export:webtoon_html` | `1.333` | `63.135` | `164.114` | `74.8` | `50,237` |
| `studio.episode.export:layered_svg_json` | `1.508` | `3.534` | `145.472` | `158.3` | `74,943` |
| `comic.search` | `0.190` | `0.492` | `0.734` | `4,327.5` | `1,605` |

## 4. Hot Web Boot Audit & PR #18 Eager Bloat Check

Good news: **PR #18 did NOT eagerly fetch** `alien_candle.wasm` (`948,171 B`), `alien_candle_fsm.wasm` (`633,623 B`), `comic-raster.wasm` (`397,563 B`), `comic-studio-ops.wasm` (`270,866 B`), `liteca-alien.wasm` (`332,447 B`), `dllm-alien.wasm` (`62,528 B`), or `webgpu_engine.js` (~`80 KB`) — all 20 lazy runtime files (`3,052,069 B` raw / `1,151,182 B` gz9 / `868,805 B` br11) are loaded only via dynamic `import()` or button actions (`site/alien_runtimes.js:816,828,843`).

**However, PR #18 DID nearly double eager JS/CSS/HTML boot payload across pages:**

| Page | Assets | Doc Raw / gz9 / br11 | + Boot WASM Raw / gz9 / br11 | Pre-PR #18 (`04a0ff6`) Doc Raw | PR #18 Delta |
| :--- | :--- | ---: | ---: | ---: | ---: |
| `site/index.html` | 1 CSS, 11 JS, 1 WASM | **`546,847 B`** / `151,744 B` / `131,315 B` | **`753,225 B`** / `235,682 B` / `202,384 B` | `277,921 B` | **`+268,926 B` (`+96.8%`)** |
| `site/admin.html` | 1 CSS, 4 JS, 0 WASM | `301,951 B` / `77,840 B` / `67,341 B` | `301,951 B` / `77,840 B` / `67,341 B` | *(new page)* | `+301,951 B` |
| `site/architecture.html` | 1 CSS, 2 JS, 1 WASM | `181,277 B` / `53,793 B` / `46,264 B` | `387,655 B` / `137,731 B` / `117,333 B` | `112,994 B` | **`+68,283 B` (`+60.4%`)** |
| `site/mcp.html` | 1 CSS, 2 JS, 0 WASM | `108,880 B` / `33,490 B` / `28,975 B` | `108,880 B` / `33,490 B` / `28,975 B` | `40,567 B` | **`+68,313 B` (`+168.4%`)** |

Exact PR #18 eager file deltas on `site/index.html`: `studio_stage3d.js` (`+86,989 B`), `studio_i18n.js` (`+67,771 B`), `studio_skills_scorer.js` (`+50,674 B`), `alien_runtimes.js` (`+35,820 B`, 4.5× growth), `studio_pro_addons.js` (`+19,460 B`), `studio.css` (`+6,709 B`), `app.js` (`+791 B`), `index.html` (`+711 B`).

## 5. Top 5 Concrete Round 2 Optimization Recommendations

1. **Lazy-load `studio_stage3d.js`, `studio_skills_scorer.js`, and `studio_i18n.js` dictionary (saves `-205,434 B` raw / `-59,422 B` gz9 / `-51,610 B` br11 on `site/index.html`, and `-95.1%` JS on `site/mcp.html`).**
   - Locations: [`site/index.html:391,396,398`](../../site/index.html), [`site/mcp.html:158`](../../site/mcp.html), [`site/architecture.html:559`](../../site/architecture.html), [`site/studio_i18n.js:40-808,1066-1071`](../../site/studio_i18n.js).
   - Impact: On `site/index.html`, `studio_stage3d.js` (`86,989 B`) and `studio_skills_scorer.js` (`50,674 B`) are parsed eagerly on the initial Library view where neither Step 4 3D Director nor Admin Scorecard is rendered. On `site/mcp.html`, `studio_i18n.js` (`67,771 B`) is `95.1%` of total JS (`mcp.js` is only `3,462 B`) and installs a permanent `MutationObserver` walking `document.body` on every DOM change even when English is selected. Split `EN_TO_VI` / `HTML_EN_TO_VI` into a lazy JSON fetched only when `lang === "vi"`, and dynamically `import()` Stage-3D / Scorer only on Wizard Step 4 / Scorecard open.

2. **Fix the `+36.0 MiB` (`164 → 740 pg`) arena high-water balloon in `alien_candle_fsm.wasm` and `10.25 → 58.25 MiB` peak in `alien_candle.wasm` (saves up to `~70+ MiB` concurrent browser RAM).**
   - Locations: [`site/runtimes/candle/alien_candle_fsm.wasm`](../../site/runtimes/candle/alien_candle_fsm.wasm) (`ac_fsm_reset` + `ac_fsm_mask`), [`site/runtimes/candle/alien_candle.wasm`](../../site/runtimes/candle/alien_candle.wasm) (upstream `alien-candle` repo; referenced via [`site/alien_runtimes.js:17-31`](../../site/alien_runtimes.js)).
   - Impact: Running `ac_fsm_reset()` + `ac_fsm_mask(4096)` 1,000 times on a 12-token grammar inflates `alien_candle_fsm.wasm` linear memory from `10.25 MiB` (`164 pg`) to `46.25 MiB` (`740 pg`, `+36.0 MiB`!). Running `alien_candle.wasm` alongside it consumes **`104.5 MiB`** of WASM linear memory before any GGUF weights (`mini_llama_q8.gguf` is only `96 KiB`) or WebGPU buffers. Reuse scratch mask buffers / call arena trim in `ac_fsm_reset` and tighten `coldBalloonMaxBytes` in `benchmarks/perf_budgets.json` toward `0`.

3. **Decompose pure math out of `cloud/studio_stage3d.mjs` (`+517.3 KiB` retained / `+722.0 KiB` peak) and lazy-load tool schemas in `cloud/studio_mcp_server.mjs` (`+654.0 KiB` retained / `+972.2 KiB` peak).**
   - Locations: [`cloud/studio_stage3d.mjs:7-8,118-365`](../../cloud/studio_stage3d.mjs), [`cloud/studio_mcp_server.mjs`](../../cloud/studio_mcp_server.mjs).
   - Impact: `cloud/studio_stage3d.mjs` imports `studio_admin_config.mjs` and `studio_store.mjs` (transitively loading `studio_schema.mjs`, `studio_starter.mjs`, `studio_validators.mjs`, `studio_svg.mjs`) at module top level, costing `+517.3 KiB` retained V8 `heapUsed` (`+722.0 KiB` peak; `+1,415.5 KiB` pre-GC in earlier un-GC'd sample) even when callers only invoke pure `projectStageKeypoints2d()` or `compileBobPipeScript()`. Split pure 3D projection + `.pipe` compilation into a dependency-free module (or delegate directly to `comic-studio-ops.wasm` `project_camera_rig`), and keep `studio_mcp_server.mjs` schema tables lazy for non-MCP REST routes.

4. **Cut heavy CPU latency in `liteca-alien.wasm` (`11.7–13.6 s` per frame), `dllm-alien.wasm` (`96.4 ms` `verify_invariants` / `257.8 ms` `run_block_demo`), and `comic-raster.wasm` (`39.1 ms` `360×220` + `5.94 MiB` peak).**
   - Locations: [`site/runtimes/liteca/liteca-alien.wasm`](../../site/runtimes/liteca/liteca-alien.wasm) (`liteca_wasm_run_demo` / `run_scene`), [`site/runtimes/dllm/dllm-alien.wasm`](../../site/runtimes/dllm/dllm-alien.wasm) (`dllm_wasm_verify_invariants` / `run_block_demo`), [`site/runtimes/raster/comic-raster.wasm`](../../site/runtimes/raster/comic-raster.wasm) (`raster_svg_to_png`).
   - Impact: Single `128×128` 4-step DiT render takes `13.55 s` CPU (`192×192` 6-step takes `11.66 s`), blocking browser main thread unless routed to WebGPU / Web Worker; `comic-raster.wasm` takes `39.05 ms` p50 (`128.4 ms` p95) and grows `16 → 95 pg` (`5.94 MiB`) for a single `360×220` panel. Offload `liteca` / `comic-raster` to dedicated Web Workers and profile `dllm_wasm_verify_invariants` (`96.4 ms` p50) for redundant inner loops.

5. **Eliminate eager `aikit-world-si.wasm` boot fetch on `site/index.html` Library view & split `studio_store.mjs` cold-import path (`-206,378 B` raw / `-83,938 B` gz9 / `-71,069 B` br11 on first paint, `-48.9 ms` server cold start).**
   - Locations: [`site/app.js:84-90`](../../site/app.js), [`cloud/studio_store.mjs:6-30`](../../cloud/studio_store.mjs), [`cloud/studio_multilevel_scorer.mjs:122-180`](../../cloud/studio_multilevel_scorer.mjs).
   - Impact: `site/app.js` fetches and instantiates `aikit-world-si.wasm` (`206,378 B` raw, `9 → 54 pg` = `3.38 MiB` linear memory) eagerly during boot before users open LWW Sync or the 7-Step Wizard; deferring it behind idle prefetch (`requestIdleCallback`) cuts `site/index.html` total boot payload from `753,225 B` → `546,847 B` (`-27.4%`, and combined with #1 down to `~341 KB` raw / `~92 KB` gz9!). On the Worker side, `studio_store.mjs` has the slowest cold import (`48.92 ms`), and `applySafeAutoRefinement` (`3.29 ms` p50 / `157.5 ms` p95) calls `evaluateMultiLevelScorecard` repeatedly instead of computing incremental deltas.

## 6. How to Run

```bash
# Fast fail-closed budget check (exits 1 on any regression)
node tests/perf_vitals_bench.mjs --strict

# Recompile native .aln test binaries and record compile time/RSS
node tests/perf_vitals_bench.mjs --strict --measure-compile --verbose

# JSON output or write new snapshot
node tests/perf_vitals_bench.mjs --strict --json
node tools/bench_mem_rss.mjs --warmup 2 --samples 7 -- ./build/aikit-world-si-test
```
