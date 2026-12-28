# AIKit-WORLD SI — Agent-First Onboarding Router (`onboard.md` · Pure-Alien `.aln`)

Feed this document into Claude Code, Antigravity, Codex, or Cursor before touching any file in `AIKitLLC/aikit-world-si`.

## 1. Pick Your Task & Owned Pure-Alien Module Scope (Zero Merge Conflicts)

Every subagent MUST operate in an isolated `git worktree` and edit only its assigned component's owned paths:

| Task / Domain Intent | Target Alien Module (`Owned Path`) | Layer | Allowed `world.*` Imports (`architecture.spec.json`) |
|---|---|---|---|
| `ucg://` URIs, Stage-1 Character & World Bible IP core, FastCDC R2 CAS manifests | `src/world/ucg_ip_graph.aln` | `foundation` | *(none — pure `--caps none` leaf)* |
| Passkey/WebAuthn principals, RBAC, Reverse-Gas Cycles (`requires`/`ensures`), Owner & Plugin Hard Gates | `src/world/governance_gates.aln` | `foundation` | *(none — pure `--caps none` leaf)* |
| 7-Stage Episode DAG, `O(1)` Multi-Option `A/B/C` switching, `upstream_changed` propagation, job idempotency | `src/world/dag_state_core.aln` (+ `wasm/world_wasm.aln`) | `domain` | `world.ucg_ip_graph` |
| `calc_receipt_v2` SHA-256 digests, Continuity & OODA Eval gates, Ed25519 anti-farming royalty ledger | `src/world/attribution_evals.aln` | `domain` | `world.ucg_ip_graph` |
| Durable `IntentPacket` workflow orchestration, `ucg.suggest` surgical patches, release promotion | `src/world/comic_pipeline.aln` | `application` | `world.dag_state_core`, `world.attribution_evals`, `world.governance_gates` |
| Async panel synthesis (`Nano Banana 3`, `Qwen-Image`, `Veo3`, `Kling`), 4-layer decomposition, 3-tier `Metal/CUDA -> TEE -> Cloud` routing, 10% spot-check | `src/world/media_render_workers.aln` | `infrastructure` | `world.dag_state_core`, `world.attribution_evals` |
| Vector/DOM speech bubbles, `VI/EN/JP/KR` translation branches, Webtoon/PDF/CBZ/SVG/9:16 OTIO packaging | `src/world/typesetting_export_worker.aln` | `infrastructure` | `world.dag_state_core`, `world.ucg_ip_graph` |
| Stateless MCP `2026-07-28` (`/mcp/v2`), progressive tool discovery, OpenAPI 3.1 -> AGUL & A2UI v0.8 surfaces | `src/world/hot_api_mcp_plane.aln` | `presentation` | `world.comic_pipeline` |

## 2. Mandatory Pre-Code & Pre-Push Protocol (Pure Alien `.aln`)

1. **Design-Doc-First & ARCADE Placement Guard:**
   - Before adding a new module: `python3 tools/arcade_alien.py propose --intent "<your feature>"`
   - Before adding an `(import world.<target>)`: `python3 tools/arcade_alien.py preview --from <src> --to <dst>`
2. **Hard Pure-Alien Architectural Invariants:**
   - Every module in `src/world/*.aln` MUST compile cleanly under `alien --check-only --caps none --strict-types` and `alien-fmt --check` (no Unicode dashes inside `.aln` docblocks; use `--` and `(equal a b)` for structural string equality).
   - `hot_api_mcp_plane.aln` MUST NEVER import `media_render_workers.aln` or `typesetting_export_worker.aln` (`-1.4 MiB` hot-bundle rule).
   - `site/aikit-world-si.wasm` MUST compile from `wasm/world_wasm.aln` with **`0` WebAssembly host imports** and stay `< 64 KiB`.
3. **Run All Verification Tiers Before Pushing Topic Branch:**
   ```bash
   make test-fast        # alien-fmt --check + --caps none --strict-types + native 24-test binary + 0-import WASM check
   make check-arch       # ARCADE conformance on .aln (0 errors, 0 warnings, BalancedArchitectureScore >= 0.85)
   make check-contracts  # OpenAPI 3.1 / AGUL / MCP 2026-07-28 / Redteam policy & Big-O checks
   make check-docs       # Sync & verify llms.txt, onboard.md, changelog, and Pages bundle
   ```
4. **Evidence-First PR Gate (`.redteam/policy.json`):**
   - Never open Draft PRs. Every numeric claim in a PR description must map to measured Alien test, WASM byte size, or ARCADE JSON output.
