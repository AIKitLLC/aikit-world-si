# AIKit-WORLD SI — Wave 0 to Wave 5 GitHub Issues Execution Plan (Pure-Alien `.aln`)

Canonical in-repo index of the Wave-structured execution roadmap published to GitHub Issues on `AIKitLLC/aikit-world-si`. Every issue maps strictly to an isolated Pure-Alien component in [`architecture.spec.json`](../architecture.spec.json) with non-overlapping `Owned Paths` so parallel subagents execute in separate `git worktree` checkouts without merge conflicts.

| Issue | Wave | Component (`architecture.spec.json`) | Non-Overlapping `Owned Paths` | Blocked By |
|---:|---|---|---|---|
| **#1** | `wave:0-foundation` | `ucg-ip-graph` (`L2`) | `src/world/ucg_ip_graph.aln` | None |
| **#2** | `wave:0-foundation` | `governance-gates` (`L0`) | `src/world/governance_gates.aln` | None |
| **#3** | `wave:0-foundation` | ARCADE `.aln` Guard & Redteam Verdict (`Level 3/4`) | `tools/arcade_alien.py`, `scripts/**`, `.redteam/**`, `.github/workflows/arch-drift.yml` | None |
| **#4** | `wave:1-core-dag` | `dag-state-core` (`L1/L2`) | `src/world/dag_state_core.aln`, `wasm/world_wasm.aln` | `#1` |
| **#5** | `wave:1-core-dag` | Contracts (`Level 3`) | `contracts/**` | `#1`, `#3` |
| **#6** | `wave:2-comic-pipeline` | `comic-pipeline` (`L1/L2`) | `src/world/comic_pipeline.aln` | `#1`, `#2`, `#4` |
| **#7** | `wave:2-comic-pipeline` | `hot-api-mcp-plane` (`L1`) | `src/world/hot_api_mcp_plane.aln` | `#2`, `#5`, `#6` |
| **#8** | `wave:2-comic-pipeline` | Visual Portal, Live `wasm32-web` & AGUL UI (`Level 1/3`) | `site/**` (excluding generated `site/arcade/**` & `site/contracts/**`) | `#5`, `#7` |
| **#9** | `wave:3-render-adapters` | `media-render-workers` — Adapters & 4-Layer Assets (`L3`) | `src/world/media_render_workers.aln` | `#4`, `#6` |
| **#10** | `wave:3-render-adapters` | `media-render-workers` — 3-Tier Metal/CUDA/TEE & Spot-Check (`L3`) | `docs/designs/l3-fleet-routing.md`, `tests/fleet_routing_test.aln` | `#4`, `#9` |
| **#11** | `wave:4-qc-export` | `typesetting-export-worker` (`L3/L4`) | `src/world/typesetting_export_worker.aln` | `#1`, `#4` |
| **#12** | `wave:4-qc-export` | `attribution-evals` (`L4`) | `src/world/attribution_evals.aln` | `#4`, `#9`, `#11` |
| **#13** | `wave:5-multi-level-expansion` | Phase 2 Alien `--acr` Actors, WAL Persistence & Lean 4 Proofs (`L1/L2`) | `docs/designs/phase2-acr-wasm-actors.md`, `formal/**` | `#6`, `#12` |
| **#14** | `wave:5-multi-level-expansion` | Phase 3–4 Pure-Alien BFT IP Subnet, Verified Codecs & 7-Domain UCG (`L1/L4`) | `docs/designs/phase3-bft-subnet.md` | `#12`, `#13` |
