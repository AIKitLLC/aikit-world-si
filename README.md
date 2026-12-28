# AIKit-WORLD SI — Pure-Alien (`.aln`) Sovereign UCG & Async Multi-Option Comic Studio

[![Architecture Drift & Governance Gate](https://github.com/AIKitLLC/aikit-world-si/actions/workflows/arch-drift.yml/badge.svg)](https://github.com/AIKitLLC/aikit-world-si/actions/workflows/arch-drift.yml)
[![GitHub Pages Architecture Portal](https://github.com/AIKitLLC/aikit-world-si/actions/workflows/pages.yml/badge.svg)](https://aikitllc.github.io/aikit-world-si/)
[![Language: Pure Alien .aln](https://img.shields.io/badge/Language-Pure_Alien_(.aln)-14b8a6)](https://github.com/alienlang/alien)
[![ARCADE Balanced Score](https://img.shields.io/badge/ARCADE_Balanced_Score-0.8796_PASS-0d9488)](https://aikitllc.github.io/aikit-world-si/arcade/arcade-report.html)
[![MCP 2026-07-28 Stateless](https://img.shields.io/badge/MCP-2026--07--28_Stateless-0f766e)](https://aikitllc.github.io/aikit-world-si/.well-known/mcp/server-card.json)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](LICENSE)

> **Agent-First Onboarding:** Point Claude Code, Antigravity, Codex, or Cursor at **[`https://aikitllc.github.io/aikit-world-si/onboard.md`](https://aikitllc.github.io/aikit-world-si/onboard.md)** or **[`/llms.txt`](https://aikitllc.github.io/aikit-world-si/llms.txt)**.
> **Interactive Multi-Level Architecture Portal (Live Alien WASM):** **[`https://aikitllc.github.io/aikit-world-si/`](https://aikitllc.github.io/aikit-world-si/)**

`AIKit-WORLD SI` (*The Agentic World Studio*) is an Architecture-First sovereign multi-domain content factory written in **100% Pure Alien (`.aln`, `--caps none --strict-types`)** and compiled to native binaries plus a **`2,840 B` zero-import `wasm32-web` WebAssembly kernel** (`site/aikit-world-si.wasm`). Unified on the **Universal Content Graph (`ucg://<project>/<domain>/<node>#<anchor>`)**, its Early Operational Target is a **7-Stage Async Multi-Option Comic & Webtoon Studio** engineered with static effect-free Functional Core boundaries, `O(1)` non-destructive `A/B/C` option switching, 6-Worker hot/cold bundle isolation, and deterministic **ARCADE** conformance from commit zero.

---

## Architecture Highlights

- **100% Pure-Alien Static Capability Isolation (`--caps none --strict-types`):** All 8 modules in `src/world/*.aln` enforce compile-time purity (`0` ambient `!io`/`!fs`/`!net`/`!ffi` effects), pass `alien-fmt --check`, include `(requires ...)` / `(ensures ...)` formal contracts ready for `alien-lean` Lean 4 proof extraction, and power a `2,840 B` zero-import browser `.wasm` kernel.
- **5-Tier Sovereign Stack (`L0`–`L4`):** Passkey/WebAuthn & Reverse-Gas Cycles (`L0`), Stateless Dual-Era MCP `2026-07-28` & Durable `IntentPacket`s (`L1`), 7-Domain UCG + Git-Everywhere + FastCDC R2 CAS (`L2`), 3-Tier `Metal/AMX/CUDA -> TEE -> Cloud` Coprocessor Fleet with 10% deterministic spot-checks (`L3`), and OODA Continuity Evals + `calc_receipt_v2` / `Ed25519` Anti-Farming Royalty Ledger (`L4`).
- **7-Stage Async Multi-Option Comic Studio (`O(1)` Non-Destructive Branching):**
  1. `WorldCharacterBible` (Creator-owned `#RRGGBB` + turnaround IP core; AI models are swappable render adapters)
  2. `StoryArcOutline` (Multi-option plot beats & cliffhangers)
  3. `ScenePanelScript` (Camera, lens, action, dialogue, inner monologue, SFX tags)
  4. `StoryboardLayout` (Webtoon 9:16 vertical strip & manga page wireframes)
  5. `AsyncPanelRender` (Parallel queue synthesis + 4-layer Background/Character/Prop/FX separation for local surgical inpaint)
  6. `SpeechBubblesTypesetting` (Editable DOM/SVG vector speech bubbles + parallel `VI/EN/JP/KR` locale branches)
  7. `ContinuityQcPublish` (Continuity QC scorecard + Webtoon / Print PDF / CBZ / Layered SVG / 9:16 OTIO Video Teaser packaging)
- **Measured Commit-0 ARCADE Scorecard (`arcade-agent v0.7.0` on Pure Alien `.aln`):**
  - `BalancedArchitectureScore`: **`0.8796`** (target `>= 0.8500`)
  - `PrincipleAlignmentScore`: **`0.9175`** · `SmellDiscipline`: **`1.0000`**
  - `RCI`: **`0.8186`** · `TurboMQ`: **`6.5273`** (`BasicMQ = 0.8159`) · `TwoWayPairRatio`: **`0.0000`**
  - `0` dependency cycles · `0` link overload · `0` concern overload · `100%` spec coverage (`116` entities across 8 `.aln` modules)

---

## Repository Map

- [`architecture.spec.json`](architecture.spec.json) — Machine-enforced 8-module Pure-Alien layered/hexagonal dependency rules and budgets.
- [`src/world/`](src/world/) — 8 `--caps none --strict-types` Alien modules (`ucg_ip_graph.aln`, `governance_gates.aln`, `dag_state_core.aln`, `attribution_evals.aln`, `comic_pipeline.aln`, `media_render_workers.aln`, `typesetting_export_worker.aln`, `hot_api_mcp_plane.aln`).
- [`tests/world_test.aln`](tests/world_test.aln) — Zero-orphan Pure-Alien native contract & unit test runner (`24/24` checks).
- [`wasm/world_wasm.aln`](wasm/world_wasm.aln) — Zero-import `wasm32-web` C-ABI kernel compiled to `site/aikit-world-si.wasm` (`2,840 B`).
- [`docs/research/notebook-digest.md`](docs/research/notebook-digest.md) — Sanitized synthesis of the 8 `AIKit-WORLD SI` NotebookLM sources.
- [`docs/ARCHITECTURE-DESIGN.md`](docs/ARCHITECTURE-DESIGN.md) — Master Multi-Level design document & Big-O complexity budgets.
- [`docs/COMIC-STUDIO-SPEC.md`](docs/COMIC-STUDIO-SPEC.md) — 7-stage data schema, `O(1)` option-switching state machine, and SSE job contracts.
- [`contracts/openapi.yaml`](contracts/openapi.yaml) — OpenAPI `3.1.0` control plane annotated for `@aikitstudio/agul-react` and `A2UI v0.8`.
- [`site/`](site/) — Zero-build Vanilla HTML/CSS/JS Multi-Level Explorer running `aikit-world-si.wasm`, `/llms.txt`, `/onboard.md`, `/.well-known/mcp/server-card.json`, and embedded ARCADE reports.
- [`AGENTS.md`](AGENTS.md) & [`.redteam/policy.json`](.redteam/policy.json) — Worktree swarm rules, multi-tier gates, and deterministic PR evidence policy.

---

## Quick Verification

```bash
make test-fast        # alien-fmt --check + --caps none --strict-types + native 24-test suite + 0-import WASM check
make check-arch       # Enforce architecture.spec.json & BalancedArchitectureScore >= 0.85 on .aln
make check-contracts  # Verify OpenAPI 3.1 / AGUL / MCP 2026-07-28 / 0-import WASM / Redteam & LOC caps
make check-docs       # Verify llms.txt, onboard.md, server-card.json & Pages bundle sync
make check            # Run all four verification gates
```
