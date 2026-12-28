# Playbook: Parallel Subagent Worktree Swarm (Pure Alien `.aln`)

## 1. One Issue = One Worktree = Non-Overlapping Owned `.aln` Paths

When executing multiple GitHub Issues within a Wave in parallel:

```bash
git fetch origin
git worktree add ../wt-issue-04-dag -b feat/issue-04-dag origin/main
cd ../wt-issue-04-dag
```

- **Strict File Scope:** Touch ONLY the files listed under `Owned Paths` in your assigned GitHub Issue (for example `src/world/dag_state_core.aln`). Shared files (`architecture.spec.json`, `contracts/openapi.yaml`, `tests/world_test.aln`, `README.md`) are updated either in dedicated contract issues or during wave consolidation.
- **Isolated Build Directory:** Pass `BUILD_DIR=/tmp/aikit-world-build-<issue>` when running concurrent `make test-fast` builds across parallel worktrees.

## 2. Pre-Handoff Verification & Merge Hygiene

1. Run `make check` inside your worktree (`test-fast`, `check-arch`, `check-contracts`, `check-docs`).
2. Re-sync with `origin/main` (`git fetch origin && git rebase origin/main`), re-run `make check`, and push your topic branch (`git push -u origin HEAD`).
3. Open a **Ready for review** PR (never `--draft`) citing measured outputs from `make check-arch` and `make test-fast`.
