# Wave 5 Pure-Alien Leaves, `alien-pit` Mutation & Perf/RSS Report

> **Repository:** `AIKitLLC/aikit-world-si` · **Branch:** `feat/wave5-redteam-10x30-cost-trim-pit` · **Base:** `f7b4680`  
> **Toolchain:** `alien v0.1.2` · `alien-pit 0.3.0` (`--kinds all --min-score 9000`) · `Node v26.15.1` (`darwin/arm64`)  
> **Doctrine Anchor:** [`AIKitLLC/lumilink-be#8033`](https://github.com/AIKitLLC/lumilink-be/issues/8033) (SKY SSOT Verified Numbers Only)

---

## 1. Pure-Alien `--strict-types --caps none` Leaf Verification

| Leaf Library | Purpose | `alien-fmt --check` | `--check-only --caps none --strict-types` | `alien-pit --kinds all` | Killed / Timeout / Survived / Total | Unviable | Elapsed |
| :--- | :--- | :--- | :--- | :--- | :--- | ---: | ---: |
| `wasm/ops/cost_budget_gate.aln` | `#56`/`#8033` metered cost estimator, owner-boundary gate, `I×C×100/E`, 30-axis Red-Team scorer & rank assertion | PASS | PASS | **`9738 bps` (`97.38%`)** | `147 / 2 / 4 / 153` | **`0`** | `77,165 ms` |
| `wasm/ops/transcript_trim_leaf.aln` | `#57` + ElevenLabs/Descript VI/EN filler & dead-air trimmer + bidirectional timestamp ↔ panel mapper | PASS | PASS | **`9398 bps` (`93.98%`)** | `167 / 5 / 11 / 183` | **`0`** | `82,078 ms` |

- **Unit + Mutation-Killing Suite (`tests/wave5_leaf_test.aln`):**
  - Default GC: **`155 passed, 0 failed`**
  - Constrained GC (`--gc-size 65536`): **`155 passed, 0 failed`**
- **Native Parity CLI (`tests/cost_budget_cli.aln` → `build/cost-budget-cli`, `117,672 B`):**
  - Verified by `node scripts/score_competitors_wave5_redteam_30axes.mjs --strict`: **`11/11` totals, `66/66` levels, `30/30` `I×C/E` add-ons bit-exact**, `aikit_rank_gt_1 = true`.

### Native Binary Speed & RSS (11 Runs via `/usr/bin/time -l`, `build/wave5-leaf-test`)

| Metric | Value | Budget | Verdict |
| :--- | ---: | ---: | :--- |
| Binary Size (`wave5-leaf-test`) | `150,568 B` | `< 1,179,648 B` | PASS |
| Parity CLI Size (`cost-budget-cli`) | `117,672 B` | `< 1,179,648 B` | PASS |
| Wall Time `p50` | `10 ms` | `< 50 ms` | PASS |
| Wall Time `p95` | `40 ms` | `< 50 ms` | PASS |
| Max RSS (`maximum resident set size`) | **`2,195,456 B` (`2.09 MiB`)** | `< 16.00 MiB` | PASS |
| Peak Memory Footprint | **`1,753,376 B` (`1.67 MiB`)** | `< 6.00 MiB` | PASS |

---

## 2. Repo-Wide `perf_vitals_bench.mjs` Snapshot (Honest Red-Team Baseline vs `1.2.0-wave3`)

Machine-readable snapshot saved at [`benchmarks/perf_after_wave5.json`](../../benchmarks/perf_after_wave5.json). Wave 5 leaves added **`0 B`** to eager WASM/HTML payloads. Pre-existing regressions from `origin/main` (`f7b4680`, post-PR `#49`) remain **unmasked** and tracked in [#62](https://github.com/AIKitLLC/aikit-world-si/issues/62):

### Deterministic Size / Byte Regressions (`18` Violations on `f7b4680`)
- `site/aikit-world-si.wasm`: `raw = 222,961 B` (`> 208,896 B`, `+14,065 B`), `gz9 = 91,504 B` (`> 87,040 B`), `br11 = 76,478 B` (`> 73,728 B`), `mem = 9 -> 54 pg`, `churn = +0 B`.
- `site/index.html`: eager doc `raw = 472,352 B` (`> 445,000 B`), `gz9 = 130,234 B` (`> 123,000 B`), `br11 = 112,775 B` (`> 107,000 B`); eager total `+bootWasm` `raw = 695,313 B` (`> 655,000 B`), `gz9 = 221,738 B` (`> 212,000 B`), `br11 = 189,253 B` (`> 182,000 B`).
- `site/admin.html`: eager doc/total `raw = 356,134 B` (`> 312,000 B`), `gz9 = 89,968 B` (`> 82,000 B`), `br11 = 77,652 B` (`> 71,000 B`).
- `site/architecture.html`: eager total `raw = 410,157 B` (`> 405,000 B`), `gz9 = 147,008 B` (`> 145,000 B`), `br11 = 124,174 B` (`> 124,000 B`).

### WASM Churn & Latency Transparency Note
- All **7** WASM runtimes retain **`0` imports** and **`0 B` linear-memory churn** across 1,000 iterations.
- Initial quiet-host `--strict` run reported `20` violations (18 byte/size + 2 missing legacy native binaries `build/aikit-world-si-test` & `build/ops-leaf-test`), with all MCP `p95` well under `25 ms` (`studio.episode.create = 0.413 ms`, `studio.qc.evaluate = 0.886 ms`, `webtoon_html = 0.457 ms`, `layered_svg_json = 0.592 ms`).
- The subsequent `--write-baseline benchmarks/perf_after_wave5.json` run overlapped background swarm CPU load and recorded elevated transient MCP `p95` (`25.912–92.139 ms`, `22` violations including the same `18` deterministic byte/size regressions). Both runs are documented honestly per `#8033` SKY.
- `benchmarks/perf_budgets.json` was **NOT weakened**.
