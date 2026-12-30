# 10-Competitor × 30 Multi-Level Weighted Axes Benchmark

> **Repository:** `AIKitLLC/aikit-world-si` · **Evidence commit:** `a363b5b` (post Rounds 1–4; baseline `bc1e5ca`) · **Verified:** `2026-12-29`
> **Interactive Zero-CDN Explorer:** [`site/benchmarks.html`](../../site/benchmarks.html) · **Source Matrix:** [`benchmarks/competitor_matrix_30axes.json`](../../benchmarks/competitor_matrix_30axes.json) · **Deterministic Scorer:** [`scripts/score_competitors_30axes.mjs`](../../scripts/score_competitors_30axes.mjs)

---

## 1. Methodology & Exact Integer Formula

This benchmark evaluates **AIKit-WORLD SI** against **10 diverse, real-world competitors** spanning pro manga/comic authoring, enterprise raster/GenAI suites, open-source local diffusion studios, frontier closed image generators, and AI comic SaaS platforms.

- **Structure:** **6 levels × 5 axes per level = 30 axes** (`0–100` integer points per axis, **330** individually cited entries with `https://` URLs and factual rationales).
- **Weighting:** Integer basis points summing to **exactly `10,000 bps` (`100.00%`)**:
  - **L0** — Governance, Security, Licensing & Openness: `1400 bps` (`14%`)
  - **L1** — Architecture, Leaf Modularity & Verification / Mutation Testing: `1600 bps` (`16%`)
  - **L2** — Performance Speed, Memory Footprint & Offline/Edge Portability: `1800 bps` (`18%`)
  - **L3** — Multi-Option DAG, Lineage, Sync & Agent/MCP Interoperability: `1800 bps` (`18%`)
  - **L4** — Comic Craft: 7-Stage Pipeline, Rendering, 3D Rig & Typesetting: `2000 bps` (`20%`)
  - **L5** — Exports, Localization (VI/EN/CJK/KR), UX & Studio Ops: `1400 bps` (`14%`)
- **Exact integer math** (verified bit-exact against Pure-Alien `wasm/ops/comic_weighted_scorer.aln` in `site/runtimes/studio-ops/comic-studio-ops.wasm`):
  - `weighted_sum = sum_{i=1..30}(score_i * weight_bps_i)` (`0 .. 1,000,000`)
  - `total_x100 = floor(weighted_sum / 100)` (`0 .. 10,000`, displayed as `0.00 .. 100.00`)
  - `level_score_x100 = floor((sum_level(score_i * weight_bps_i) * 100) / level_weight_bps)`

> [!IMPORTANT]
> **Anti-Inflation Policy:** Only AIKit-WORLD SI's verified Round 1–4 engineering gains (`L1` and `L2`) moved between `bc1e5ca` (`77.97`) and `a363b5b` (`79.23`, `+1.26`). Competitor scores and AIKit-WORLD SI's real craft/ecosystem deficits (`L4`: brush physics `28`, frontier rendering `38`, 3D VRM rig `62`; `L5`: ecosystem `22`, tablet UX `52`, PSD/EPUB/CMYK exports `72`) are completely unchanged. Under the **"Comic Craft Heavy"** weight preset (`L4=55%`, `L5=25%`), incumbents overtake AIKit-WORLD SI cleanly: `#1 Clip Studio Paint EX (76.70)`, `#2 Krita + Krita AI Diffusion (71.39)`, `#3 Adobe Photoshop + Firefly (70.95)`, `#4 AIKit-WORLD SI (63.46)`.

> [!WARNING]
> **Dashtoon Studio (Aug 15, 2026 Sunset):** Competitor #7 (`Dashtoon Studio`) is retained as scoped with verified 2026 lifecycle status: Dashtoon officially shut down its comic authoring studio on **August 15, 2026**, redirecting creators to **Frameo** (AI video/short-drama), while the consumer Dashtoon Reader catalog remains active. Its L0/L1/L2/L5 scores honestly reflect that single-vendor SaaS discontinuity.

---

## 2. Repo Evidence Snapshot (`bc1e5ca` -> `a363b5b`)

Measured across `scripts/score_competitors_30axes.mjs --refresh-evidence`, `benchmarks/perf_after_round2.json`, and `benchmarks/pit_report_after.json`:

| Evidence Metric | Baseline (`bc1e5ca`) | Integrated (`a363b5b`) |
| :--- | :--- | :--- |
| Core zero-import WASM (`site/aikit-world-si.wasm`) | `206,378 B` raw (`83,938 B` `gzip -9`), `9→54 pg` | `203,683 B` raw (`84,376 B` `gzip -9`), ABI v3, 0 imports |
| Studio-ops WASM (`comic-studio-ops.wasm`) | `270,866 B` raw (`108,551 B` `gzip -9`), ABI v2, 5 leaves, `10→26 pg` | **`266,633 B` raw** (`114,427 B` `gzip -9`), **ABI v3, 9 leaves, 46 exports, `9→24 pg`** |
| Raster WASM (`comic-raster.wasm`) | `397,563 B` raw (`156,957 B` `gzip -9`), `16→95 pg` | **`386,187 B` raw** (`162,340 B` `gzip -9`), **`16→85 pg` (-10 pg peak)** |
| Optional runtimes (`site/runtimes/**/*.wasm`) | `2,645,198 B` (`2,851,576 B` w/ core) | `2,629,589 B` (`2,833,272 B` w/ core; Candle `948,171 B` + FSM `633,623 B`) |
| Web Boot `index.html` render-blocking (+ boot WASM) | `753,225 B` raw (`235,682 B` gz9) | **`351,551 B` raw** (`94,485 B` gz9, **`-53.3%`**); `mcp.html` blocking **`-62.2%`** |
| Cloud cold-import heap / latency wins | `stage3d` `510.9 KiB` / `114.1 ms` | `stage3d` `217.6 KiB` / `3.20 ms` (`-57.4%` heap, `-97.2%` ms); MCP `panel.upsert` p50 **`-92.9%`** |
| Pure-Alien leaves & ARCADE | 11 `src/world/` (`0.8966`, 0 smells) + 6 `wasm/ops/` | + **10** `wasm/ops/*.aln` (9 in `studio-ops`, 1 in `raster`) + 0-import `cloud/studio_stage3d_math.mjs` |
| Tests & `perf_vitals_bench.mjs --strict` | `world_test` (98 checks) + `ops_leaf_test` (13 checks) | `world_test` (98 checks / 57 groups), `ops_leaf_test` (**46 assertions**), `pit_world_extra` (**34/34**), `pit_ops_extra` (**17/17**), `--strict` PASS |
| `alien-pit v2.0.0` Mutation Testing (`--kinds fast`) | Not executed at `bc1e5ca` (`L1-5 = 58`) | **21/21 modules, `1,107` mutants, `0` unviable:** `55.01% →` **`84.01%` raw / `88.83%` eff** (`src/world`: `95.33%` / `99.34%` eff; `14/21` at `100.00%` eff) |
| Stateless MCP `2026-07-28` (`server-card.json`) | `23` tools, `stateless: true` | `23` tools, `stateless: true`, `sessionManagement: "none"` |

---

## 3. Ranked Leaderboard (Default Balanced Weights — 10,000 bps)

Generated by `node scripts/score_competitors_30axes.mjs --markdown` (AIKit-WORLD SI: **`77.97` at `bc1e5ca` -> `79.23` at `a363b5b`, `+1.26` pts** via `L1 85.59->91.65` and `L2 85.77->87.38`):

| Rank | System | Status | L0 (14%) | L1 (16%) | L2 (18%) | L3 (18%) | L4 (20%) | L5 (14%) | Total / 100 | Delta vs #1 |
| ---: | :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | **AIKit-WORLD SI** | Active | 92.42 | 91.65 | 87.38 | 92.11 | 55.95 | 58.07 | **79.23** | 0.00 |
| 2 | Krita + Krita AI Diffusion | Active | 88.28 | 61.25 | 50.50 | 47.88 | 75.97 | 68.85 | 64.70 | -14.53 |
| 3 | Clip Studio Paint EX | Active | 61.35 | 61.37 | 56.38 | 41.11 | 78.40 | 90.28 | 64.28 | -14.95 |
| 4 | Adobe Photoshop + Firefly | Active | 43.57 | 58.75 | 47.72 | 67.05 | 69.25 | 88.03 | 62.33 | -16.90 |
| 5 | ComfyUI | Active | 82.21 | 56.93 | 48.83 | 75.58 | 57.50 | 54.71 | 62.17 | -17.06 |
| 6 | InvokeAI | Active | 89.50 | 64.62 | 49.33 | 59.05 | 59.00 | 48.28 | 60.94 | -18.29 |
| 7 | LlamaGen.ai | Active | 40.50 | 39.25 | 62.44 | 65.22 | 56.75 | 66.71 | 55.62 | -23.61 |
| 8 | MediBang Paint Pro | Active | 53.92 | 51.56 | 64.00 | 32.00 | 54.90 | 75.35 | 54.61 | -24.62 |
| 9 | Leonardo.ai (Canva) | Active | 44.57 | 45.31 | 65.55 | 55.88 | 53.25 | 58.78 | 54.23 | -25.00 |
| 10 | Midjourney (Web + Editor) | Active | 36.64 | 39.75 | 65.94 | 32.05 | 45.17 | 50.57 | 45.24 | -33.99 |
| 11 | Dashtoon Studio (Sunset -> Frameo) | Sunset Aug 2026 | 20.78 | 29.62 | 52.30 | 25.77 | 52.45 | 39.07 | 37.66 | -41.57 |

### Where Each Competitor Leads (Category Winners)

- **L0 Governance / Openness (14%):** **AIKit-WORLD SI** (`92.42`), followed closely by **InvokeAI** (`89.50`, Apache-2.0) and **Krita + AI Diffusion** (`88.28`, GPL-3.0).
- **L1 Architecture / Verification (16%):** **AIKit-WORLD SI** (`91.65`, up from `85.59`), ahead of **InvokeAI** (`64.62`) and **Clip Studio Paint EX** (`61.37`).
- **L2 Performance / Footprint / Edge (18%):** **AIKit-WORLD SI** (`87.38`, up from `85.77`), ahead of **Midjourney Web** (`65.94`, thin web client) and **Leonardo.ai** (`65.55`).
- **L3 DAG / Sync / Agent / MCP (18%):** **AIKit-WORLD SI** (`92.11`), ahead of **ComfyUI** (`75.58`, node DAG + `comfy-mcp`), **Adobe Photoshop** (`67.05`, API v2 + remote MCP), and **LlamaGen.ai** (`65.22`, hosted Comic MCP).
- **L4 Comic Craft (20%):** **Clip Studio Paint EX** (`78.40`) **#1**, **Krita + AI Diffusion** (`75.97`) **#2**, **Adobe Photoshop + Firefly** (`69.25`) **#3** — AIKit-WORLD SI trails in **6th place (`55.95`)** behind InvokeAI (`59.00`), ComfyUI (`57.50`), and LlamaGen.ai (`56.75`).
- **L5 Exports / Localization / UX / Ops (14%):** **Clip Studio Paint EX** (`90.28`) **#1**, **Adobe Photoshop + Firefly** (`88.03`) **#2**, **MediBang Paint Pro** (`75.35`) **#3** — AIKit-WORLD SI trails at **`58.07`**.

---

## 4. Strengths & Honest Gaps vs #1 Competitor (`Krita + Krita AI Diffusion`)

**Top strengths vs #1 competitor (Krita + Krita AI Diffusion):**
- `L3-4` Native MCP & Stateless Agentic Protocol: **96** vs 16 (`+80` pts, `+3.20` weighted)
- `L2-1` Binary / Runtime Bundle Footprint: **94** vs 26 (`+68` pts, `+2.72` weighted)
- `L3-3` Multi-Tier Sync, LWW/CRDT & Durability: **90** vs 32 (`+58` pts, `+2.03` weighted)
- `L2-2` Cold-Start Latency & Time-to-Interactive: **92** vs 42 (`+50` pts, `+1.75` weighted)
- `L1-2` Type Safety & Zero-Trust Sandboxing: **95** vs 48 (`+47` pts, `+1.64` weighted)
- `L1-5` Mutation Testing & Formal Governance: **84** vs 36 (`+48` pts, `+1.44` weighted)

**Top gaps vs #1 competitor (Krita + Krita AI Diffusion):**
- `L4-3` Brush Physics, Raster Layers & Inpainting: **28** vs 95 (`-67` pts, `-3.01` weighted)
- `L4-2` Frontier Rendering Quality & Model Choice: **38** vs 90 (`-52` pts, `-2.34` weighted)
- `L5-5` Ecosystem, Asset Store, Community & Life: **22** vs 88 (`-66` pts, `-1.65` weighted)
- `L2-4` GPU / Apple Metal / WebGPU Acceleration: **66** vs 82 (`-16` pts, `-0.56` weighted)
- `L5-3` Mobile, iPad/Tablet Stylus & Web UX: **52** vs 64 (`-12` pts, `-0.36` weighted)
- `L5-1` Export Breadth (PDF/CBZ/PSD/Webtoon/AV): **72** vs 82 (`-10` pts, `-0.35` weighted)

**Highest weighted upside gaps vs best-in-class peer:**
- `L4-3` Brush Physics, Raster Layers & Inpainting (`450 bps`): **28** vs 99 (Clip Studio Paint EX) — upside `+3.19` total pts
- `L4-2` Frontier Rendering Quality & Model Choice (`450 bps`): **38** vs 99 (Midjourney (Web + Editor)) — upside `+2.74` total pts
- `L5-5` Ecosystem, Asset Store, Community & Life (`250 bps`): **22** vs 99 (Adobe Photoshop + Firefly) — upside `+1.92` total pts
- `L5-3` Mobile, iPad/Tablet Stylus & Web UX (`300 bps`): **52** vs 96 (Clip Studio Paint EX) — upside `+1.32` total pts
- `L4-4` 3D Posing, Camera Rig & Lighting Reference (`350 bps`): **62** vs 97 (Clip Studio Paint EX) — upside `+1.22` total pts
- `L2-4` GPU / Apple Metal / WebGPU Acceleration (`350 bps`): **66** vs 96 (ComfyUI) — upside `+1.05` total pts

---

## 5. Concise Competitor Dossiers (2025/2026 Verified)

| # | System | License / Pricing | Notable 2025/2026 Fact |
| ---: | :--- | :--- | :--- |
| 1 | [Clip Studio Paint EX](https://www.clipstudio.net/en/) | Proprietary (`$258` EX Ver. 4.0 perpetual / sub) | Ver. 4.0 adds Puppet Warp, paint-on-3D, STL/BVH/VRM; explicitly no generative text-to-image AI; gold-standard manga/webtoon/tategaki/iPad UX. |
| 2 | [Adobe Photoshop + Firefly](https://www.adobe.com/products/photoshop.html) | Proprietary (`$22.99–$69.99/mo`; ETLA API) | C2PA Content Credentials, Firefly IP indemnity, official remote MCP connectors, Photoshop API v2; heavy subscription & cloud lock-in. |
| 3 | [ComfyUI](https://github.com/Comfy-Org/ComfyUI) | `GPL-3.0` (`comfy-mcp`: `AGPL-3.0`/Commercial) | Unmatched open node-graph + day-0 model ecosystem + Comfy Cloud (~`$20/mo`) + official `comfy-mcp`; Python/custom-node supply-chain & 10–50 GB footprint. |
| 4 | [InvokeAI](https://github.com/invoke-ai/InvokeAI) | `Apache-2.0` (`$0` self-hosted) | Unified Canvas with non-destructive layers + CUDA/Apple Metal + REST API; commercial cloud shut down post-Adobe acquisition, now OSS community-driven. |
| 5 | [Krita + Krita AI Diffusion](https://github.com/Acly/krita-ai-diffusion) | `GPL-3.0` (`$0` local; optional Interstice tokens) | Best hybrid OSS painting + ComfyUI AI plugin (`live painting`, regional prompts, ControlNet, PSD/PDF); no official iPadOS app, no MCP server. |
| 6 | [Midjourney (Web + Editor)](https://www.midjourney.com/) | Proprietary SaaS (`$10–$120/mo`; `$1M` rev rule) | Aesthetic frontier + Omni/Character Reference + Web Editor; **no official public REST API**, Stealth Mode gated at `$60+/mo`. |
| 7 | [Dashtoon Studio](https://dashtoon.com/) | Proprietary SaaS (**Discontinued Aug 15, 2026**) | Comic Studio shut down Aug 15, 2026 and pivoted to **Frameo** AI video; reader catalog stays live — stark SaaS lock-in case study. |
| 8 | [LlamaGen.ai](https://llamagen.ai/) | Proprietary SaaS (`$9–$33/mo`; `$25–$333+/mo` API) | Strongest comic SaaS interoperability: hosted **Comic MCP** (`/api/mcp`), REST API, and paid CBZ/PDF/EPUB/PSD exports; closed cloud-only. |
| 9 | [MediBang Paint Pro](https://medibangpaint.com/en/) | Proprietary Freemium (`$0` / `$2.99+` cloud / Paletta) | Lightweight cross-device manga app (Windows/macOS/iPad/Android), halftone dot layers, panel splitter, PDF/PSD, ART street; zero AI/API/MCP. |
| 10 | [Leonardo.ai (Canva)](https://leonardo.ai/) | Proprietary SaaS (`$0` public / `$12–$60/mo` + PAYG API) | Acquired by Canva (Jul 2024); multi-model aggregator (Phoenix/Flux/Veo/Kling), Flow State, Realtime Canvas, separate PAYG REST API v1/v2. |

---

## 6. Reproducibility, Refresh Hook & Pure-Alien Parity

```bash
# Validate all invariants (6 levels, 30 axes, 10000 bps, 11 systems, 330 https:// URLs) & print table:
node scripts/score_competitors_30axes.mjs

# Emit JSON or Markdown tables:
node scripts/score_competitors_30axes.mjs --json
node scripts/score_competitors_30axes.mjs --markdown

# Check live repo evidence (WASM sizes, ARCADE scorecard, MCP toolCount, pit_report_after.json):
node scripts/score_competitors_30axes.mjs --refresh-evidence

# Keep site/benchmarks.js embedded MATRIX_DATA byte-exact with JSON:
node scripts/score_competitors_30axes.mjs --sync-js
node scripts/score_competitors_30axes.mjs --check-sync

# Parity-check integer totals & all 66 per-level scores against Pure-Alien comic_weighted_scorer.aln WASM build:
# Verified on a363b5b: [PARITY] PASS | 11/11 totals + 66/66 levels bit-exact vs Pure-Alien WASM (0 imports, bad-weight rc=-5)
node scripts/score_competitors_30axes.mjs --parity-wasm site/runtimes/studio-ops/comic-studio-ops.wasm
```
