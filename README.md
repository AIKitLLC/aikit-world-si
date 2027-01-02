# AIKit-WORLD SI — 100% Pure-Alien (`.aln`) 7-Step Comic Studio on AlienDB + Cloudflare R2

[![Architecture Drift & Governance Gate](https://github.com/AIKitLLC/aikit-world-si/actions/workflows/arch-drift.yml/badge.svg)](https://github.com/AIKitLLC/aikit-world-si/actions/workflows/arch-drift.yml)
[![GitHub Pages Architecture Portal](https://github.com/AIKitLLC/aikit-world-si/actions/workflows/pages.yml/badge.svg)](https://aikitllc.github.io/aikit-world-si/)
[![Language: Pure Alien .aln](https://img.shields.io/badge/Language-100%25_Pure_Alien_(.aln)-14b8a6)](https://github.com/alienlang/alien)
[![Storage: AlienDB ADBW v3 on R2](https://img.shields.io/badge/Storage-AlienDB_ADBW_v3_on_R2-0f766e)](src/world/aliendb_r2_store.aln)
[![ARCADE Balanced Score](https://img.shields.io/badge/ARCADE_Balanced_Score-0.8966_PASS-0d9488)](https://aikitllc.github.io/aikit-world-si/arcade/arcade-report.html)
[![MCP 2026-07-28 Stateless](https://img.shields.io/badge/MCP-2026--07--28_Stateless-0f766e)](https://aikitllc.github.io/aikit-world-si/.well-known/mcp/server-card.json)
[![Change Atlas](https://github-atlas.com/badge/AIKitLLC/aikit-world-si.svg)](https://github-atlas.com/AIKitLLC/aikit-world-si?utm_source=github)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](LICENSE)

> **Live Production Comic Studio & 7-Step Wizard (Cloudflare Workers + R2 + Stateless MCP `2026-07-28`):** **[`https://aikit-world-si.tony-6ab.workers.dev/`](https://aikit-world-si.tony-6ab.workers.dev/)**
> **Live Stateless MCP Endpoint:** **`https://aikit-world-si.tony-6ab.workers.dev/mcp/v2`** ([server-card.json](https://aikit-world-si.tony-6ab.workers.dev/.well-known/mcp/server-card.json))
> **Architecture Portal (GitHub Pages):** **[`https://aikitllc.github.io/aikit-world-si/architecture.html`](https://aikitllc.github.io/aikit-world-si/architecture.html)** | **[`/onboard.md`](https://aikitllc.github.io/aikit-world-si/onboard.md)** | **[`/llms.txt`](https://aikitllc.github.io/aikit-world-si/llms.txt)**

`AIKit-WORLD SI` (*The Agentic World Studio*) is a sovereign multi-domain content factory written in **100% Pure Alien (`.aln`, `--caps none --strict-types`)**, utilizing the official **AlienDB** storage & local-first sync engine (`db.types`, `db.store`, `db.branch`, `db.embed_wasm_wal`, `db_mobile.registers`) with **parallel fan-out writes and deterministic 60-bit HLC Last-Write-Wins (LWW) convergence across 3 storage places**: **In-Memory (`WASM RAM DbSnap`)**, **Browser `localStorage`**, and **Server Cloudflare R2** (`ADBW` v3 Castagnoli CRC32C-sealed checkpoints, consecutive-LSN WAL frames, and FastCDC `cas/sha256/*` media chunks). Everything compiles to native binaries AND an **`82.0 KiB` Node zlib9 (`202,902 B` raw) zero-import `wasm32` WebAssembly kernel** (`site/aikit-world-si.wasm`, ABI v3) running identically inside Cloudflare Workers (`cloud/entry.mjs`) and the browser Studio (`23` stateless MCP `2026-07-28` tools).

---

## Flagship End-to-End Case Study: *Cyber-Lotus Ep.01: Signal Above Sector 9*

Implemented end-to-end in Pure Alien (`src/world/comic_case_study.aln` + `src/world/aliendb_r2_store.aln`), executing all **7 standardized production steps** and persisting **87 relational MVCC rows across 8 AlienDB tables** + **8 R2 objects**:

1. **Step 1 — World & Character Bible (`series_catalog` + `character_world_bible`):** 2 model-agnostic Character Sheets (`Linh Tran` `#0F766E`, `Kael Vance` `#D97706`) with turnaround SVG sheets stored in R2 `cas/sha256/*` and 3 selectable style branches (`bible-opt-A/B/C`).
2. **Step 2 — Story Arc, Tension Curve & Cliffhanger (`episodes` + `option_candidates`):** 3-act beat sheet (`[35, 52, 68, 84, 91, 97]`) across `arc-opt-A` (*Silent Orbital Breach*), `arc-opt-B` (*Dual-Timeline Memory Leak*), and `arc-opt-C` (*Rooftop Drone Pursuit*), plus `O(1)` `db.branch/branch-fork` (`fork/arc-opt-B-future-echo`) computing an exact `6`-row `branch-diff`.
3. **Step 3 — Granular 6-Panel Scene & Camera Script:** Exact focal lengths (`24mm`, `35mm`, `85mm`, `50mm`, `28mm`, `18mm`), angles, blocking, dialogue, inner monologue, and kinetic SFX cues across `script-opt-A/B/C`.
4. **Step 4 — Dual Manga Page (`1200x1800`) & `9:16` Webtoon Vertical Strip (`800x4800`) Layout:** Gutter geometry and speech-bubble safe zones across `layout-opt-A/B/C`.
5. **Step 5 — Async `6 x 4` Multi-Layer Panel Synthesis & Surgical Single-Layer Inpaint (`panel_layers`):** `24` decomposed SVG/CAS layers (`background`, `character`, `prop`, `fx`) + surgical single-layer inpaint on Panel 4 (`ucg://cyber-lotus/comic/ep01-p04#char-linh`) reusing `3/4` (`75%`) untouched sibling FastCDC chunks.
6. **Step 6 — Editable Vector Speech Bubbles & 4-Locale (`vi-VN`, `en-US`, `ja-JP`, `ko-KR`) Typesetting (`vector_bubbles_locales`):** `24` reading-order-sorted localized vector balloons + kinetic SFX never baked into Stage-5 pixels.
7. **Step 7 — Continuity QC, Royalty Split & R2 `ADBW` v3 Compaction (`leases_suggestions_receipts`):** `9500 bps` weighted OODA pass (`>= 8400 bps` floor), conserved `5000 / 3000 / 2000 bps` `calc_receipt_v2` royalty split, 5 export formats (`webtoon_scroll`, `layered_svg`, `cbz`, `print_pdf`, `otio_9x16_teaser`), and dual cold-start `wasm-wal-replay` verification over `gen-1/wal.adbw` and `gen-2/base.adbw`.

---

## Repository Map

- [`architecture.spec.json`](architecture.spec.json) — Machine-enforced 11-module Pure-Alien layered dependency rules (`BalancedArchitectureScore = 0.8966`, `PrincipleAlignmentScore = 0.9431`, `ComponentBalance = 1.0000`, `TurboMQ = 9.2088`, `0` cycles, `0` smells, `100%` coverage across `220` Alien entities).
- [`src/world/`](src/world/) — 11 `--caps none --strict-types` Alien modules (`lww_replica_sync.aln`, `aliendb_r2_store.aln` [zero-dep storage leaf], `comic_case_study.aln`, `ucg_ip_graph.aln`, `governance_gates.aln`, `dag_state_core.aln`, `attribution_evals.aln`, `comic_pipeline.aln`, `media_render_workers.aln`, `typesetting_export_worker.aln`, `hot_api_mcp_plane.aln`).
- [`wasm/world_wasm.aln`](wasm/world_wasm.aln) — Zero-import `wasm32` C-ABI kernel (`site/aikit-world-si.wasm`, `82.0 KiB` / `83,980 B` Node zlib9, `84,125 B` `gzip -9`, `202,902 B` raw, `sha256: 52c188f4e7c669e9...`, ABI v3, 26/26 C-ABI boundary checks, sub-1ms cold 87-row replay `975 us/op`) exporting full AlienDB `ADBW` v3 generation, R2 object extraction, and cold-start CRC32C replay verification.
- [`cloud/`](cloud/) — Modular Cloudflare Worker (13 `.mjs` files, max `472` LOC, zero extra deps, `cloud/wrangler.jsonc`) binding `env.ALIENDB_R2`, SQLite Durable Object `EpisodeAlienDbCoordinator`, `23` stateless MCP `2026-07-28` tools (`compact: true`, `fields`, `summaryOnly: true`, `qc.remediation[]`, idempotent `publish`), `MAX_BUBBLES_PER_LOCALE=12`, 42× faster `findSafeBubbleFix`, `0`-panel safety, magic-byte MIME verification, BiDi Trojan-Source guard, `ETag`/`304` immutable CAS cache, real R2 return-`null` CAS retry, strict `ADBW` v3/CRC32C `lww-sync`, stream-capped 4 MiB uploads, zero-padded XML/CSS entity XSS firewall (`studio_security.mjs`), and camera-framed Cyberpunk SVG renderer with `suggestedFix`.
- [`tests/world_test.aln`](tests/world_test.aln) & [`tests/cloudflare_r2_worker_test.mjs`](tests/cloudflare_r2_worker_test.mjs) — Zero-orphan native Alien suite (`57/57` checks, `--warn=all` 0 warnings, 96-bubble scale sort) + end-to-end Cloudflare R2 cold-start `ADBW` replay & 1-bit tamper HTTP `422` integration test (+ `tests/redteam_adversarial_test.mjs` `88/88` & `tests/perf_vitals_bench.mjs`, plus real `workerd` `6/6` & headless Chrome CDP `3/3` checks).
- [`site/`](site/) — Production Comic Studio Manager & 7-Step Wizard (`index.html`, `app.js`, `studio_client_lib.js`, `studio.css`), Stateless MCP Console & Guide (`mcp.html`), and preserved 5-level Architecture Explorer (`architecture.html`, `architecture.js`).

---

## Quick Verification & Cloudflare Deploy

```bash
make test-fast        # alien-fmt --check + --caps none --strict-types + 57-test native Alien suite + R2 Worker replay test
make check-arch       # Enforce architecture.spec.json & BalancedArchitectureScore >= 0.85 on all 11 .aln modules
make check-contracts  # Verify 0-import AlienDB WASM + Wrangler R2/DO config + OpenAPI 3.1 / AGUL / MCP 2026-07-28
make check-docs       # Verify llms.txt, onboard.md, server-card.json & Pages bundle sync
make check            # Run all verification gates

# Deploy Pure-Alien WASM + AlienDB-on-R2 Worker to Cloudflare:
cd cloud && npx wrangler r2 bucket create aikit-world-si-aliendb && npx wrangler deploy
```

---

## Related

- [Game & Product Design Skills — AI Kit Edition](https://github.com/AIKitLLC/game-product-design-skills) — A skill for AI coding agents covering game and product design: engagement tactics, user psychology, game economies, polish, system maps, and 3D scene prompting. Install with `npx skills add AIKitLLC/game-product-design-skills`.
