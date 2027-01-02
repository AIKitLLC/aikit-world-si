# Wave 6 Performance, RSS & `alien-pit` Mutation Report (#8033)

> **Doctrine / Học thuyết:** [#8033 Core Principles v1.0](https://github.com/AIKitLLC/lumilink-be/issues/8033) — SKY verified SSOT evidence only; zero masking of live regressions.
> **Toolchain:** `alien v0.1.2`, `alien-pit 0.3.0`, Node `v26.15.1` (`darwin/arm64`).
> **Baseline Commit:** `origin/main` @ `5d5d1a2`.

---

## 1. Wave 6 Pure-Alien Leaves — Strict Typecheck & `alien-pit` (`--kinds all`)

Both leaves pass `alien-fmt --check`, `alien --check-only --strict-types --caps none`, dual GC (`default` + `--gc-size 65536`: **`195/195 PASS`**), and `$HOME/.local/bin/alien-pit run --kinds all --min-score 9000` with **`0 unviable` and `0 suppressed`**:

| Leaf Module | Tests | Total Mutants | Killed | Timeout | Survived | Unviable | Suppressed | Score (bps) | Elapsed |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `wasm/ops/print_preflight_leaf.aln` | `tests/wave6_leaf_test.aln` | 214 | 199 | 2 | 13 | **0** | **0** | **9392 (93.92%)** | 248,625 ms |
| `wasm/ops/async_review_dag_leaf.aln` | `tests/wave6_leaf_test.aln` | 238 | 213 | 4 | 21 | **0** | **0** | **9117 (91.17%)** | 287,295 ms |

*CLI parity binary:* `tests/print_preflight_cli.aln` → `build/print-preflight-cli` (`117,672 B`), verified bit-exact against `scripts/score_competitors_wave6_redteam_30axes.mjs --strict`:
- `totals=11/11`, `levels=66/66`, `addons=30/30`, `aikit_rank_gt_1=true`.

---

## 2. Native Leaf Speed & RSS (`11 runs` via `/usr/bin/time -l`, Budget `< 16 MiB`)

| Binary / Mode | Runs | Wall Median (ms) | Wall p95 (ms) | Max RSS (bytes) | Max RSS (MiB) | Peak Footprint (bytes) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `build/wave6-leaf-test` (default GC) | 11 | 46.301 | 125.349 | 2,031,616 | **1.938** | 1,573,152 |
| `build/wave6-leaf-test --gc-size 65536` | 11 | 37.434 | 73.144 | 2,015,232 | **1.922** | 1,556,768 |
| `build/print-preflight-cli` (default GC) | 11 | 44.995 | 88.294 | 2,162,688 | **2.063** | 1,736,992 |

All native workers execute under **2.1 MiB RSS** (~8× below the `16 MiB` budget).

---

## 3. Live `origin/main` (`5d5d1a2`) Perf Vitals — UNMASKED Regressions

Structured artifact: [perf_after_wave6.json](../../benchmarks/perf_after_wave6.json) (captured via `node tests/perf_vitals_bench.mjs --write-baseline benchmarks/perf_after_wave6.json`).

### Deterministic Byte / Binary Violations (`16` persistent across runs vs `1.2.0-wave3`)
- **WASM (`site/aikit-world-si.wasm`, `0 imports`, `ABI=v3`, `churn+0B`):**
  - `rawBytes`: **`217,244 B > 208,896 B`**
  - `gzip9Bytes`: **`90,924 B > 87,040 B`**
  - `brotli11Bytes`: **`76,289 B > 73,728 B`**
- **Hot Web Boot (`13` breaches):**
  - `site/index.html`: doc raw `472,352 > 445,000`, gz9 `130,234 > 123,000`, br11 `112,779 > 107,000`; total raw `689,596 > 655,000`, gz9 `221,158 > 212,000`, br11 `189,068 > 182,000`.
  - `site/admin.html`: doc/total raw `356,134 > 312,000`, gz9 `89,969 > 82,000`, br11 `77,652 > 71,000`.
  - `site/architecture.html`: total gz9 `146,428 > 145,000`.
- **Missing Native Binaries (`2` reported in `--strict` mode):** `build/aikit-world-si-test`, `build/ops-leaf-test`.

### Latency Observations (Transparent Host-Load Caveat)
- Early `--strict` run (`19` total violations): **`mcp.studio.episode.export:layered_svg_json.p95Ms = 29.295 ms > 25 ms`**.
- Saved `benchmarks/perf_after_wave6.json` run (`24` total violations): captured while concurrent swarm builds shared CPU on the host, inflating transient cold-import (`studio_store 105.351ms`, `studio_stage3d 76.96ms`, `studio_admin_config 71.034ms`) and MCP `p95Ms` spikes (`layered_svg_json 130.763ms`, `webtoon_html 53.359ms`, `episode.create 58.872ms`, `panel.upsert 71.945ms`, `comic.search 14.788ms`).
- **All 7 WASM runtimes passed `0 imports` and `churn+0B` over 1,000 iterations.**
- Tracked in `#62` (bundle/WASM boot) and `#69` (`layered_svg_json` p95 latency + visual graph checkpoints).

---

## 4. Opened Wave 6 Red-Team Issues (`#8033`)

- [#67](https://github.com/AIKitLLC/aikit-world-si/issues/67) — Print Preflight Engine: CMYK/TIC, KDP Spine/Gutter & Fixed-Layout EPUB3 Export Pipeline (`w6-19`/`w6-28`/`w6-29`)
- [#68](https://github.com/AIKitLLC/aikit-world-si/issues/68) — MIT Zero-Royalty Export Manifest, Audio Download-Rights Gate & 2.5D Rig Hand-Off (`w6-11`/`w6-24`/`w6-16`)
- [#69](https://github.com/AIKitLLC/aikit-world-si/issues/69) — Visual Graph Time-Travel Breakpoints, Live-Tap Animatic Timing & `layered_svg_json` p95 Fix (`w6-27`/`w6-04`/`w6-13`)
