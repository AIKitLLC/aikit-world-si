# AIKit-WORLD SI — Master Architecture Design Document (100% Pure-Alien `.aln` + AlienDB-on-R2)

- **Status:** Production Architecture v0.2.0 (11-Module Pure-Alien + AlienDB-on-R2)
- **Repository:** `AIKitLLC/aikit-world-si`
- **Primary Language & Targets:** **100% Pure Alien (`.aln`)** (`--caps none --strict-types` Functional Core + Official `lib/db/*` AlienDB stdlib, Native AArch64 / x86-64 CLI, and `82.0 KiB` Node zlib9 0-import `wasm32` WebAssembly)
- **Cloud Edge Runtime:** Cloudflare Workers + per-episode SQLite Durable Object (`EpisodeAlienDbCoordinator`) + Cloudflare R2 (`env.ALIENDB_R2`)
- **Source of Truth:** [docs/research/notebook-digest.md](research/notebook-digest.md)
- **Machine-Enforced Boundary Contract:** [architecture.spec.json](../architecture.spec.json)

---

## 1. Design Intent & Pure-Alien Capability Principles

1. **100% Static Effect Isolation (`--caps none --strict-types`):** All 11 production modules under `src/world/*.aln` compile with `--caps none --strict-types` and pass `alien-fmt --check`. Zero hidden `!io`, `!fs`, `!net`, `!exec`, or `!ffi` capabilities exist inside domain, AlienDB persistence, case study, or contract modules; `!ffi` linear-memory marshaling is quarantined strictly inside `wasm/world_wasm.aln`, and Cloudflare `workerd` bindings live inside a modular 13-file host bridge (`cloud/*.mjs`, max `472` LOC, zero extra npm deps).
2. **Sovereign AlienDB-on-R2 Persistence (`ADBW` v3 + Castagnoli CRC32C):** Instead of splitting state across external SQL services, the entire studio state (8 relational MVCC tables, secondary hash & B+Tree indexes, `O(1)` `db.branch` forks, and `calc_receipt_v2` ledgers) runs on official **AlienDB** (`db.types`, `db.store`, `db.branch`, `db.embed_wasm_wal`) and persists directly as CRC32C-sealed `ADBW` checkpoints, consecutive-LSN WAL streams, and FastCDC `cas/sha256/*` chunks in **Cloudflare R2**.
3. **Hot/Cold Multi-Plane Split (`-1.4 MiB` 6-Worker Rule):** `src/world/hot_api_mcp_plane.aln` is mechanically forbidden by `architecture.spec.json` from importing `media_render_workers.aln` or `typesetting_export_worker.aln`.
4. **Non-Destructive Multi-Option DAG & `O(1)` Branching:** Every stage preserves all `A/B/C` `OptionCandidate` rows while `db.branch/branch-fork` + `branch-diff` tracks exact structural deltas in `O(1)` fork time.
5. **Deterministic ARCADE Conformance Gate:** Every commit is audited by `arcade-agent v0.7.0` (`tools/arcade_alien.py`) enforcing `BalancedArchitectureScore >= 0.85`, `0` dependency cycles, `0` smells, `<= 20` entities per module, and `100%` spec coverage.

---

## 2. Reconciled 11-Module Pure-Alien Architecture (`L0`–`L4` + AlienDB-on-R2)

```mermaid
flowchart TB
    subgraph L1_HOT["L1 Presentation & Cloudflare Edge Gateway"]
        HOT["world.hot_api_mcp_plane<br/>Stateless MCP 2026-07-28 (23 tools) + OpenAPI 3.1 / AGUL / A2UI v0.8"]
    end

    subgraph L3_WORKERS["L3 Isolated Async Worker Planes"]
        MEDIA["world.media_render_workers<br/>3-Tier Metal/CUDA/TEE + 4-Layer SVG/CAS + 10% Spot-Check"]
        TYPE["world.typesetting_export_worker<br/>Vector Speech Bubbles + VI/EN/JP/KR + Webtoon/PDF/CBZ/SVG/OTIO"]
    end

    subgraph APP["L1/L2 Application Orchestration, LWW Sync & Flagship Case Study"]
        CASE["world.comic_case_study<br/>7-Step Cyber-Lotus Ep.01 End-to-End Generator (87 Rows + 8 R2 Objects)"]
        PIPE["world.comic_pipeline<br/>7-Stage Orchestrator + Durable IntentPackets + Surgical Patches"]
        LWW["world.lww_replica_sync<br/>3-Tier Parallel Replication & 60-bit HLC LWW"]
    end

    subgraph CORE["L0 / L2 / L4 Pure Functional Core & AlienDB-on-R2 (--caps none --strict-types)"]
        R2DB["world.aliendb_r2_store (L2 zero-dep leaf)<br/>8 MVCC Tables + db.branch O(1) Fork/Diff + ADBW v3 R2 Codec"]
        DAG["world.dag_state_core (L1/L2)<br/>7-Stage DAG + O(1) Option Switch + upstream_changed Lineage"]
        EVAL["world.attribution_evals (L4)<br/>calc_receipt_v2 + OODA Continuity QC + Anti-Farming Ledger"]
        GOV["world.governance_gates (L0)<br/>Passkey RBAC + Reverse-Gas Cycles (requires/ensures) + Owner Gates"]
        UCG["world.ucg_ip_graph (L2)<br/>ucg:// O(|uri|) Parser + Character Bible + FastCDC CAS Manifests"]
    end

    HOT --> PIPE
    CASE --> PIPE
    CASE --> R2DB
    LWW --> R2DB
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

---

## 3. Algorithmic Complexity & Binary Footprint Budgets (Big-O Gates)

| Operation / Artifact | Module | Complexity / Size Target | Enforcement |
|---|---|---|---|
| `parse-ucg-uri` | `world.ucg_ip_graph` | `O(\|uri\|)` time, `0` regex backtracking | Pure byte index scan `find-byte-loop`. |
| `select-step-option` & `branch-fork` | `world.dag_state_core` / `db.branch` | `O(1)` persistent snapshot root fork + `O(V)` stale flag (`V = 7`) | Persistent HAMT / OrdTree structural sharing. |
| `wasm-wal-checkpoint` & `wasm-wal-replay` | `db.embed_wasm_wal` / `world.aliendb_r2_store` | `O(N)` sorted-PK checkpoint stream + Slicing-by-4 Castagnoli CRC32C | Dual replay parity (`gen-1` WAL vs `gen-2` v3 checkpoint = `0` diff). |
| `site/aikit-world-si.wasm` | `wasm/world_wasm.aln` | `< 96 KiB` gzipped (`83,980 B` / `82.0 KiB` Node zlib9; `84,125 B` `gzip -9`; `202,902 B` raw), `0` host imports, ABI v3 | Verified deterministic (`sha256: 52c188f4e7c669e9...`). |

---

## 4. Measured ARCADE Conformance (`arcade-agent v0.7.0` on 11 Pure-Alien `.aln` Modules)

Measured deterministically over all 11 `src/world/*.aln` modules (`220` Alien entities — `20` per module, `0` unmapped, `100.0%` spec coverage):

| Metric / Gate | Measured Value | Target / Budget | Status |
|---|---:|---:|---|
| `check_architecture` Verdict | `PASS` (`0` errors, `0` warnings) | `PASS` (`0` errors, `0` warnings) | PASS |
| Dependency Cycles / Link Overload / Concern Overload | `0 / 0 / 0` | `0 / 0 / 0` | PASS |
| `ComponentBalance` | `1.0000` | Even module sizing (`20` each) | PASS |
| `RCI` (Ratio of Cohesive Interactions) | `0.8251` | High internal cohesion | PASS |
| `TurboMQ` (11 components) / `BasicMQ` | `9.2088` / `0.8372` | `min_turbomq >= 0.65` | PASS |
| `TwoWayPairRatio` | `0.0000` | `0.0000` (strict DAG) | PASS |
| `PrincipleAlignmentScore` | `0.9431` | Architectural alignment | PASS |
| `SmellDiscipline` | `1.0000` | `1.0000` (`0` smells) | PASS |
| **`BalancedArchitectureScore`** | **`0.8966`** | **`>= 0.8500`** | **PASS** |
