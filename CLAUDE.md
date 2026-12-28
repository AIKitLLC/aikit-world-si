# Claude & Coding Agent Entrypoint (`CLAUDE.md`)

Canonical engineering, architectural, worktree-isolation, and Pure-Alien (`.aln`) verification rules live in [`AGENTS.md`](AGENTS.md) (Single Source of Truth — do not duplicate standing policy prose here).

Quick start for any task in `AIKitLLC/aikit-world-si`:

1. Read [`AGENTS.md`](AGENTS.md) and [`site/onboard.md`](site/onboard.md) to identify your target Alien module's **Owned Paths** (`src/world/*.aln`) and allowed imports in [`architecture.spec.json`](architecture.spec.json).
2. Keep every `src/world/*.aln` module `--caps none --strict-types` and `alien-fmt --check` clean, and run `make check` before and after your changes (`make test-fast`, `make check-arch`, `make check-contracts`, `make check-docs`).
3. Keep `BalancedArchitectureScore >= 0.85` (`0.8796` baseline) with `0` cycles, `0` smells, and `0` unmapped entities.
