# Playbook: Multi-Tier Verification, Big-O & Redteam PR Gates (Pure Alien `.aln`)

## 1. Four Verification Tiers

| Command | Budget | What It Proves |
|---|---|---|
| `make test-fast` | `< 5s` | `alien-fmt --check` + `--check-only --caps none --strict-types` across all 8 `src/world/*.aln` modules + native 24-check test runner + 0-import `site/aikit-world-si.wasm` ABI execution. |
| `make check-arch` | `< 8s` | `tools/arcade_alien.py check` (`0` errors, `0` warnings, `0` unmapped) + `BalancedArchitectureScore >= 0.85` + `0` smells. |
| `make check-contracts` | `< 4s` | Zero-orphan `.aln` test wiring, `site/aikit-world-si.wasm` `< 64 KiB` & `0` imports, OpenAPI 3.1 / AGUL / MCP `2026-07-28` parity, `.redteam/policy.json`, LOC caps, and `0` path leaks. |
| `make check-docs` | `< 3s` | Verifies `site/llms.txt`, `site/onboard.md`, `site/contracts/` sync, `docs/CHANGELOG.md`, and local asset integrity. |

## 2. Algorithmic Complexity (Big-O) Gate

- `world.ucg_ip_graph/parse-ucg-uri`: `O(|uri|)` single-pass byte scan (`find-byte-loop`), zero regex backtracking.
- `world.dag_state_core/select-step-option`: `O(1)` active pointer flip + bounded `O(V)` downstream flag (`V = 7` fixed stages), zero deletion of sibling `OptionCandidate` branches.
- `world.attribution_evals/actor-royalty-share-bps`: `O(R)` deterministic integer basis-point arithmetic across verified published receipts.

## 3. Redteam Evidence-First PR Gate (`.redteam/policy.json`)

- **Law:** *Name is contract, text is evidence, everything else is noise.*
- Zero tolerance (`0` allowed) on: `unresolvedSymbols`, `secretsFound`, `newSmells`, `unmappedClaims`, `layerContractViolations`.
- Any external publish, paid cloud inference failover, or royalty settlement hook must remain gated behind `world.governance_gates` Owner authorization.
