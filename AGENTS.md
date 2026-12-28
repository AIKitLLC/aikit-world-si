# AIKit-WORLD SI — Pure-Alien Agent Engineering Instructions (`AGENTS.md`)

Canonical machine-enforced invariants for AI coding agents and human contributors working in `AIKitLLC/aikit-world-si`. Focused role playbooks live under [`docs/agents/`](docs/agents/README.md). Public agent discovery mirrors live at [`site/onboard.md`](site/onboard.md) and [`site/llms.txt`](site/llms.txt).

---

## 1. Playbook Routing (`docs/agents/`)

Read the playbook matching your task before editing code:

- **Architecture Boundaries, `architecture.spec.json` & ARCADE Scoring (`>= 0.85`):** [`docs/agents/architecture-and-arcade.md`](docs/agents/architecture-and-arcade.md)
- **Parallel Subagent `git worktree` Isolation & Non-Overlapping `.aln` Paths:** [`docs/agents/worktree-swarm.md`](docs/agents/worktree-swarm.md)
- **Multi-Tier Verification (`make check-*`), Zero-Orphan `.aln` Tests, Big-O & Redteam PR Gates:** [`docs/agents/verification-and-contracts.md`](docs/agents/verification-and-contracts.md)

---

## 2. Pure-Alien (`.aln`) Core Engineering & Architecture Invariants

1. **Pure-Alien Dogfooding (Static `--caps none --strict-types` & Zero-Import WASM):**
   - Every domain, application, worker-contract, and gateway module lives in **Pure Alien (`src/world/*.aln`)** and MUST pass `alien --check-only --caps none --strict-types` and `alien-fmt --check`.
   - Use `(equal a b)` for structural string equality (`=` and `fx=` are numeric), mark private helpers `def-`, attach concise `;;` docblocks directly above definitions without blank lines or Unicode em/en-dashes (`--` only inside `.aln`), and add `(requires ...)` / `(ensures ...)` contracts on core arithmetic/state invariants ready for `alien-lean` Lean 4 extraction.
   - Zero-import WebAssembly target: `wasm/world_wasm.aln` compiles via `--target wasm32-web --lib --wasm-embedded --wasm-minimal-abi` to `site/aikit-world-si.wasm` (`< 64 KiB`, **`0` host imports**).
2. **Design-Doc-First:** Any new subsystem, UCG domain adapter, or cross-module `(import world.<target>)` edge lands an updated design specification under `docs/` and passes `python3 tools/arcade_alien.py preview` before implementation begins.
3. **6-Worker Hot/Cold Bundle Split (`-1.4 MiB` Rule):** `src/world/hot_api_mcp_plane.aln` MUST NEVER import `media_render_workers.aln` or `typesetting_export_worker.aln`. Heavy panel synthesis, SVG layer separation, and PDF/CBZ/OTIO packaging execute exclusively via async queue leases.
4. **`O(1)` Non-Destructive Multi-Option Switching:** Changing `selected-id` at any stage (`1..7`) MUST never delete sibling `OptionCandidate` branches (`A/B/C`) and MUST mark downstream stages `upstream_changed` with `upstream-snapshot`.
5. **Latest Protocol Baselines:**
   - **MCP:** Default to **MCP `2026-07-28` Stateless Dual-Era** (`2026-07-28` first, zero `Mcp-Session-Id` state, `-32022` `UnsupportedProtocolVersionError` on unknown declared versions, `2025-11-25` backward fallback).
   - **Receipts:** Default to **`calc_receipt_v2`** with explicit `{ alg: "sha256", hex }` 64-hex digests and `Ed25519` signatures.
6. **File, Function & Component Size Caps (Anti-Monolith Ratchet):**
   - Production Alien modules (`src/world/*.aln`): `<= 600` physical lines (`wc -l`).
   - Individual `(def ...)` / `(def- ...)` functions: `<= 80` physical lines (`<= 120` hard ceiling).
   - Per-component production entity count: `<= 20` entities (`architecture.spec.json` `max_component_entities: 20`).

---

## 3. Parallel Subagent Worktree Protocol

- Every subagent works inside an isolated `git worktree` on a dedicated topic branch (`git worktree add ../wt-<issue>-<mod> -b feat/<issue>-<mod> origin/main`).
- Respect the issue's **Owned Paths / File Scope**: never edit files outside your assigned `.aln` module slice so parallel subagents merge cleanly without conflicts.
- **No Draft PRs:** Keep unfinished work local until all verification gates pass, then open the PR directly as **Ready for review**.

---

## 4. Zero-Orphan Tests, Big-O Gate & Multi-Tier Verification

Every module in `src/world/*.aln` MUST be imported and exercised by `tests/world_test.aln` (`make check-contracts` fails closed if any `src/world/*.aln` module is orphaned from `tests/world_test.aln`). Run all tiers before pushing:

- `make test-fast` — `alien-fmt --check`, `--caps none --strict-types` across all 8 `src/world/*.aln` modules, native `./build/aikit-world-si-test` execution, and 0-import `site/aikit-world-si.wasm` ABI check.
- `make check-arch` — Deterministic `tools/arcade_alien.py check` (`0` errors, `0` warnings, `100%` coverage) + `BalancedArchitectureScore >= 0.85` (`0` cycles, `0` link overload, `0` concern overload).
- `make check-contracts` — Black-box contract parity across `contracts/openapi.yaml`, `src/world/hot_api_mcp_plane.aln`, `site/.well-known/mcp/server-card.json`, `site/aikit-world-si.wasm` (`0` imports), `.redteam/policy.json`, LOC caps, and zero local path leaks.
- `make check-docs` — Sync & validate `site/contracts/`, `site/llms.txt`, `site/onboard.md`, and `docs/CHANGELOG.md`.
- `make check` — Consolidated pre-push gate executing all four tiers.

---

## 5. Evidence-First PR Gate & Daily Changelog

- **Redteam Deterministic Verdict (`.redteam/policy.json`):** Every quantitative or completion claim in a PR must map directly to deterministic Alien test, WASM byte size, or ARCADE JSON evidence (`0` `unmappedClaims`, `0` `secretsFound`, `0` `newSmells`).
- **Owner Approval Hard Gate:** External multi-channel publishing, paid cloud failover spend, third-party plugin sandbox activation, and on-chain royalty settlement require explicit Owner approval (`world.governance_gates`).
- **Daily Changelog:** Record every landed architectural or user-visible change in [`docs/CHANGELOG.md`](docs/CHANGELOG.md) and [`docs/changelog/YYYY-MM-DD.md`](docs/changelog/2026-12-27.md).
