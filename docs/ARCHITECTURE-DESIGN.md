# AIKit-WORLD SI — Master Architecture Design Document (Pure-Alien `.aln`)

- **Status:** Baseline Locked (Architecture-First, Pure-Alien Commit 0)
- **Repository:** `AIKitLLC/aikit-world-si`
- **Primary Language & Targets:** **100% Pure Alien (`.aln`)** (`--caps none --strict-types` Functional Core, Native AArch64 / x86-64 CLI, and `2,840 B` 0-import `wasm32-web` WebAssembly)
- **Source of Truth:** [docs/research/notebook-digest.md](research/notebook-digest.md)
- **Machine-Enforced Boundary Contract:** [architecture.spec.json](../architecture.spec.json)

---

## 1. Design Intent & Pure-Alien Capability Principles

`AIKit-WORLD SI` (*The Agentic World Studio*) is a sovereign multi-domain content factory written in **Alien (`.aln`)** — the pure-by-default, effect-safe, native & WebAssembly agent programming language. From commit zero, the system enforces five hard invariants:

1. **Static Effect Isolation (`--caps none --strict-types`):** All 8 production modules under `src/world/*.aln` compile with `--caps none --strict-types` and pass `alien-fmt --check`. The compiler mechanically forbids hidden `!io`, `!fs`, `!net`, `!exec`, or `!ffi` effects inside domain, orchestration, and contract logic; side effects exist only in thin outer shells (`tests/world_test.aln`, worker host shims, and `wasm/world_wasm.aln` C-ABI exports).
2. **Sovereign Non-ICP Execution & Zero Model Lock-In:** Borrows distributed design patterns from ICP (WASM Actor isolation, WAL orthogonal persistence, Reverse-Gas Cycles quotas, Subnet Sharding, Chain-Key signatures, Passkey/WebAuthn) while compiling directly to standalone native binaries and zero-import `.wasm` (`2,840 B` `site/aikit-world-si.wasm`). Generative AI backends (`Nano Banana 3`, `Qwen-Image`, `Veo3`, `Kling`) are strictly swappable leaf adapter slugs.
3. **Hot/Cold Multi-Plane Split (`-1.4 MiB` 6-Worker Rule):** `src/world/hot_api_mcp_plane.aln` is mechanically forbidden by `architecture.spec.json` from importing `media_render_workers.aln` or `typesetting_export_worker.aln`. Heavy jobs cross asynchronous queue leases (`AsyncStageLease`), preserving sub-millisecond cold start.
4. **Non-Destructive Multi-Option DAG & `O(1)` Switching:** Every stage node retains immutable `(pvec OptionCandidate)` branches (`A/B/C`). Switching `selected-id` updates the stage pointer without deleting sibling branches and marks downstream stages `upstream_changed` with `upstream-snapshot` lineage pointers.
5. **Deterministic ARCADE Conformance Gate:** Every PR is audited by `arcade-agent v0.7.0` (`tools/arcade_alien.py`) enforcing `BalancedArchitectureScore >= 0.85`, `0` dependency cycles, `0` link overload, `0` concern overload, and `100%` spec coverage.

---

## 2. Reconciled Multi-Level Architecture (`L0`–`L4` Pure-Alien Stack)

```mermaid
flowchart TB
    subgraph L1_HOT["L1 Presentation & Gateway (src/world/hot_api_mcp_plane.aln)"]
        HOT["world.hot_api_mcp_plane<br/>Stateless MCP 2026-07-28 + OpenAPI 3.1 / AGUL / A2UI v0.8"]
    end

    subgraph L3_WORKERS["L3 Isolated Async Worker Modules"]
        MEDIA["world.media_render_workers<br/>3-Tier Metal/CUDA/TEE Routing + 4-Layer Assets + 10% Spot-Check"]
        TYPE["world.typesetting_export_worker<br/>Vector Speech Bubbles + VI/EN/JP/KR + Webtoon/PDF/CBZ/SVG/OTIO"]
    end

    subgraph APP["L1/L2 Application Orchestration"]
        PIPE["world.comic_pipeline<br/>7-Stage Orchestrator + Durable IntentPackets + Surgical Patches"]
    end

    subgraph CORE["L0 / L2 / L4 Pure Functional Core (--caps none --strict-types)"]
        GOV["world.governance_gates (L0)<br/>Passkey RBAC + Reverse-Gas Cycles (requires/ensures) + Owner Gates"]
        DAG["world.dag_state_core (L1/L2)<br/>7-Stage DAG + O(1) Option Switch + upstream_changed Lineage"]
        EVAL["world.attribution_evals (L4)<br/>calc_receipt_v2 + OODA Continuity QC + Anti-Farming Ledger"]
        UCG["world.ucg_ip_graph (L2)<br/>ucg:// O(|uri|) Parser + Character Bible + FastCDC CAS Manifests"]
    end

    HOT --> PIPE
    PIPE --> DAG
    PIPE --> EVAL
    PIPE --> GOV
    MEDIA --> DAG
    MEDIA --> EVAL
    TYPE --> DAG
    TYPE --> UCG
    DAG --> UCG
    EVAL --> UCG
```

### Mapping 8 Pure-Alien Modules to Sovereign Architecture Tiers

| Alien Module (`src/world/*.aln`) | Spec Component | Layer | Tier | Responsibility & Formal Invariants |
|---|---|---|---|---|
| `governance_gates.aln` | `governance-gates` | `foundation` | `L0` | Passkey principals, numeric RBAC ranks, `reserve-cycles-conserved` (`requires`/`ensures` contract), Plugin Audit & Owner Hard Gates. |
| `ucg_ip_graph.aln` | `ucg-ip-graph` | `foundation` | `L2` | Single-pass `O(\|uri\|)` `parse-ucg-uri` (`ucg://<project>/<domain>/<node>#<anchor>`), `#RRGGBB` `CharacterBibleEntry`, FastCDC CAS manifests. |
| `dag_state_core.aln` | `dag-state-core` | `domain` | `L1/L2` | `EpisodeOptionDag` (steps `1..7`), `O(1)` non-destructive `select-step-option`, `upstream_changed` propagation, idempotent job keys. |
| `attribution_evals.aln` | `attribution-evals` | `domain` | `L4` | 64-hex `sha256-digest`, `CalcReceiptV2`, `ContinuityScorecard`, `OodaEvalGate` (`>= 8500` consistency, `>= 8400` OODA), integer `actor-royalty-share-bps`. |
| `comic_pipeline.aln` | `comic-pipeline` | `application` | `L1/L2` | Coordinates `IntentPacket`, `SurgicalSuggestionRequest`, `AsyncStageLease`, branch switching, and gated release promotion. |
| `media_render_workers.aln` | `media-render-workers` | `infrastructure` | `L3` | 3-tier routing (`0-LLM -> Tier 1 Warm Metal/CUDA -> Tier 2 TEE -> Tier 3 Cloud`), `org_private` egress block, 10% spot-check, 4-layer panel assets. |
| `typesetting_export_worker.aln` | `typesetting-export-worker` | `infrastructure` | `L3/L4` | Reading-order-sorted `VectorSpeechBubble`s, parallel `vi-VN`/`en-US`/`ja-JP`/`ko-KR` branches, Webtoon/PDF/CBZ/SVG/9:16 OTIO packaging. |
| `hot_api_mcp_plane.aln` | `hot-api-mcp-plane` | `presentation` | `L1` | Stateless Dual-Era MCP `2026-07-28` (`-32022` version guard), progressive tool catalog, OpenAPI 3.1 -> AGUL / `A2UI v0.8` surface descriptors. |

*(Companion targets: `tests/world_test.aln` -> native 24-check test binary; `wasm/world_wasm.aln` -> `2,840 B` zero-import `site/aikit-world-si.wasm` C-ABI kernel running live in the GitHub Pages browser explorer.)*

---

## 3. Algorithmic Complexity & Binary Footprint Budgets (Big-O Gates)

| Operation / Artifact | Module | Complexity / Size Target | Enforcement |
|---|---|---|---|
| `parse-ucg-uri` | `world.ucg_ip_graph` | `O(\|uri\|)` time, `0` regex backtracking | Pure byte index loop `find-byte-loop`. |
| `select-step-option` | `world.dag_state_core` | `O(1)` active pointer flip + `O(V)` downstream flag (`V = 7`) | Sibling `(pvec OptionCandidate)` preserved untouched. |
| `actor-royalty-share-bps` | `world.attribution_evals` | `O(R)` exact integer basis-point arithmetic | Zero non-deterministic floating-point drift on ledger splits. |
| `site/aikit-world-si.wasm` | `wasm/world_wasm.aln` | `< 64 KiB` (`2,840 B` actual), `0` WebAssembly host imports | Verified on every `make check-contracts` run via `WebAssembly.Module.imports`. |

---

## 4. Measured Commit-0 ARCADE Baseline (`arcade-agent v0.7.0` on Pure Alien `.aln`)

Measured deterministically over all 8 `src/world/*.aln` modules (`116` Alien entities, `0` unmapped, `100.0%` spec coverage):

| Metric / Gate | Measured Value | Target / Budget | Status |
|---|---:|---:|---|
| `check_architecture` Verdict | `PASS` (`0` errors, `0` warnings) | `PASS` (`0` errors) | PASS |
| Dependency Cycles (`BDC`) | `0` | `0` | PASS |
| Link / Upstream Overload (`BUO`) | `0` | `0` | PASS |
| Concern Overload (`BCO`) | `0` | `0` | PASS |
| `RCI` (Ratio of Cohesive Interactions) | `0.8186` | High internal cohesion | PASS |
| `TurboMQ` (8 components) / `BasicMQ` | `6.5273` / `0.8159` | `min_turbomq >= 0.65` | PASS |
| `IntraConnectivity` | `0.1081` | Cohesive internal density | PASS |
| `InterConnectivity` | `0.0189` | Narrow cross-module ports | PASS |
| `TwoWayPairRatio` | `0.0000` | `0.0000` (strict DAG) | PASS |
| `cohesion_family` | `0.8169` | Component of Balanced Score | PASS |
| `PrincipleAlignmentScore` | `0.9175` | Component of Balanced Score | PASS |
| `SmellDiscipline` | `1.0000` | `1.0000` (`0` smells) | PASS |
| **`BalancedArchitectureScore`** | **`0.8796`** | **`>= 0.8500`** | **PASS** |

Formula verified: `0.50 * 0.8169 + 0.35 * 0.9175 + 0.15 * 1.0000 = 0.8796`.
Generated artifacts: `site/arcade/arcade-report.html`, `site/arcade/arcade-report.json`, `site/arcade/arcade-diagram.mmd`, and `site/arcade/scorecard.json`.
