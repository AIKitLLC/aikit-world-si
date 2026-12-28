# Changelog

All notable architectural, contract, and runtime changes in `AIKitLLC/aikit-world-si` are recorded by date under `docs/changelog/YYYY-MM-DD.md` and indexed here.

## Daily Entries

- **[2026-12-28](changelog/2026-12-28.md)** — **Deployed Live to Cloudflare Workers + R2 (`https://aikit-world-si.tony-6ab.workers.dev`)**, replaced demo landing page with the production **Comic Studio Manager & 7-Step Creation Wizard** (`site/index.html`, `site/app.js`, `site/studio_client_lib.js`, `site/studio.css`, preserving the 5-level architecture explorer at `site/architecture.html`), and shipped the **Stateless Dual-Era MCP `2026-07-28` server** (`cloud/studio_mcp_server.mjs`, `16` executable tools backed by R2 + SQLite DO + 0-import Pure-Alien WASM ABI v3). All gates passing (`34/34` Alien tests, `BalancedArchitectureScore = 0.8648`, `0` smells, `0` cycles).
- **[2026-12-27](changelog/2026-12-27.md)** — Commit-0 Architecture-First baseline in **100% Pure Alien (`.aln`)**: synthesized `AIKit-WORLD SI` NotebookLM Source of Truth, implemented initial 8 `--caps none --strict-types` Alien modules, OpenAPI 3.1 (`AGUL` / `A2UI v0.8`) contract, Multi-Level GitHub Pages Explorer, and ARCADE + Change Atlas + Redteam CI gates.
