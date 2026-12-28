# AIKit-WORLD SI — Agent-First Onboarding Router (`onboard.md` · Pure-Alien `.aln` + AlienDB-on-R2)

Feed this document into Claude Code, Antigravity, Codex, or Cursor before touching any file in `AIKitLLC/aikit-world-si`.

## 1. Pick Your Task & Owned Pure-Alien Module Scope (Zero Merge Conflicts)

Every subagent MUST operate in an isolated `git worktree` and edit only its assigned component's owned paths:

| Task / Domain Intent | Target Alien Module (`Owned Path`) | Layer | Allowed `world.*` Imports (`architecture.spec.json`) |
|---|---|---|---|
| `ucg://` URIs, Stage-1 Character & World Bible IP core, FastCDC R2 CAS manifests | `src/world/ucg_ip_graph.aln` | `foundation` | *(none — pure `--caps none` leaf)* |
| Passkey/WebAuthn principals, RBAC, Reverse-Gas Cycles (`requires`/`ensures`), Owner & Plugin Hard Gates | `src/world/governance_gates.aln` | `foundation` | *(none — pure `--caps none` leaf)* |
| AlienDB 8-table MVCC schema (`schema_id: 20261228`), `db.branch` `O(1)` fork/diff, `ADBW` v3 R2 checkpoints & WAL | `src/world/aliendb_r2_store.aln` | `domain` | `world.ucg_ip_graph` (+ stdlib `db.types`, `db.store`, `db.branch`, `db.embed_wasm_wal`) |
| 7-Stage Episode DAG, `O(1)` Multi-Option `A/B/C` switching, `upstream_changed` propagation, job idempotency | `src/world/dag_state_core.aln` | `domain` | `world.ucg_ip_graph` |
| `calc_receipt_v2` SHA-256 digests, Continuity & OODA Eval gates, Ed25519 anti-farming royalty ledger | `src/world/attribution_evals.aln` | `domain` | `world.ucg_ip_graph` |
| Durable `IntentPacket` workflow orchestration, `ucg.suggest` surgical patches, release promotion | `src/world/comic_pipeline.aln` | `application` | `world.dag_state_core`, `world.attribution_evals`, `world.governance_gates` |
| Parallel 3-Tier Replication (`in-memory`, `local-storage`, `server-r2`), 60-bit HLC Last-Write-Wins & In-Memory Search | `src/world/lww_replica_sync.aln` | `application` | `world.aliendb_r2_store` (+ stdlib `db_mobile.registers`, `db.store`, `db.branch`, `db.embed_wasm_wal`) |
| End-to-end 7-Step Cyber-Lotus Ep.01 Case Study (6 panels, 24 SVG layers, Panel-4 surgical inpaint, 24 `VI/EN/JP/KR` bubbles) | `src/world/comic_case_study.aln` | `application` | `world.comic_pipeline`, `world.aliendb_r2_store` |
| Async panel synthesis (`Nano Banana 3`, `Qwen-Image`, `Veo3`, `Kling`), 4-layer decomposition, 3-tier routing, 10% spot-check | `src/world/media_render_workers.aln` | `infrastructure` | `world.dag_state_core`, `world.attribution_evals` |
| Vector/DOM speech bubbles, `VI/EN/JP/KR` translation branches, Webtoon/PDF/CBZ/SVG/9:16 OTIO packaging | `src/world/typesetting_export_worker.aln` | `infrastructure` | `world.dag_state_core`, `world.ucg_ip_graph` |
| Stateless MCP `2026-07-28` (`/mcp/v2`), progressive tool discovery, OpenAPI 3.1 -> AGUL & A2UI v0.8 surfaces | `src/world/hot_api_mcp_plane.aln` | `presentation` | `world.comic_pipeline` |
| Zero-import WASM C-ABI boundary & Cloudflare Worker + R2 + Durable Object edge host | `wasm/world_wasm.aln`, `cloud/*` | `edge-shell` | `world.aliendb_r2_store`, `world.comic_case_study` |

## 2. Mandatory Pre-Code & Pre-Push Protocol (Pure Alien `.aln`)

1. **Design-Doc-First & ARCADE Placement Guard:**
   - Before adding a new module: `python3 tools/arcade_alien.py propose --intent "<your feature>"`
   - Before adding an `(import world.<target>)`: `python3 tools/arcade_alien.py preview --from <src> --to <dst>`
2. **Hard Pure-Alien & AlienDB-on-R2 Architectural Invariants:**
   - Every module in `src/world/*.aln` MUST compile cleanly under `alien --check-only --caps none --strict-types`, stay `<= 20` entities and `<= 600` LOC, and pass `alien-fmt --check`.
   - `site/aikit-world-si.wasm` MUST compile with **`0` WebAssembly host imports**, stay `< 96 KiB` gzipped, and recover all committed rows via `world_wasm_verify_r2_adbw`.
3. **Run All Verification Tiers Before Pushing Topic Branch:**
   ```bash
   make test-fast        # alien-fmt + --caps none --strict-types + 29-check native binary + R2 Worker replay & tamper test
   make check-arch       # ARCADE conformance on 10 .aln modules (0 errors, 0 warnings, BalancedArchitectureScore >= 0.85)
   make check-contracts  # 0-import WASM + Wrangler R2/DO config + OpenAPI 3.1 / AGUL / MCP 2026-07-28 / Redteam checks
   make check-docs       # Sync & verify llms.txt, onboard.md, changelog, and Pages bundle
   ```
