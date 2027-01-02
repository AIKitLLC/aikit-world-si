# AIKit-WORLD SI — Agent-First Onboarding Router (`onboard.md` · Pure-Alien `.aln` + AlienDB-on-R2)

Feed this document into Claude Code, Antigravity, Codex, or Cursor before touching any file in `AIKitLLC/aikit-world-si`.

## 1. Pick Your Task & Owned Pure-Alien Module Scope (Zero Merge Conflicts)

Every subagent MUST operate in an isolated `git worktree` and edit only its assigned component's owned paths:

| Task / Domain Intent | Target Alien Module (`Owned Path`) | Layer | Allowed `world.*` Imports (`architecture.spec.json`) |
|---|---|---|---|
| `ucg://` URIs, Stage-1 Character & World Bible IP core, FastCDC R2 CAS manifests | `src/world/ucg_ip_graph.aln` | `foundation` | *(none — pure `--caps none` leaf)* |
| Passkey/WebAuthn principals, RBAC, Reverse-Gas Cycles (`requires`/`ensures`), Owner & Plugin Hard Gates | `src/world/governance_gates.aln` | `foundation` | *(none — pure `--caps none` leaf)* |
| AlienDB 8-table MVCC schema (`schema_id: 20261228`), `db.branch` `O(1)` fork/diff, `ADBW` v3 R2 checkpoints & WAL | `src/world/aliendb_r2_store.aln` | `domain` | *(none — zero-dep storage leaf)* (+ stdlib `db.types`, `db.store`, `db.branch`, `db.embed_wasm_wal`) |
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
   - `site/runtimes/studio-ops/comic-studio-ops.wasm` bundles **`9` Pure-Alien leaf libraries** (`text_qc`, `pdf_booklet`, `audio_wav`, `zip_guard`, `camera_3d`, `weighted_scorer`, `color_contrast`, `panel_qc`, `prompt_budget`; `266 KB`, ABI v3, `0` host imports).
   - Web boot (`site/index.html`) lazy-loads `studio_stage3d.js`, `studio_skills_scorer.js`, and deferred `aikit-world-si.wasm` via `window.StudioLoader` (CSP `'self'`, zero `eval`, zero CDN); `studio_i18n.js` loads with `defer` and only runs its `MutationObserver` in `vi` mode.
   - Multi-metric `10x30` benchmark showcase lives at `site/benchmarks.html` (`/benchmarks`, `/benchmarks.html` CSP headers in `site/_headers`).
3. **Run All Verification Tiers Before Pushing Topic Branch:**
   ```bash
   make test-fast        # alien-fmt + --caps none --strict-types + 57-check native binary + R2 Worker replay & tamper test
   make check-arch       # ARCADE conformance on 11 .aln modules (0 errors, 0 warnings, BalancedArchitectureScore >= 0.85)
   make check-contracts  # 0-import WASM + Wrangler R2/DO config + OpenAPI 3.1 / AGUL / MCP 2026-07-28 / Redteam checks
   make check-docs       # Sync & verify llms.txt, onboard.md, changelog, and Pages bundle
   ```

## 3. Stateless MCP `2026-07-28` Comic Studio Agent Workflow & Invariants

Connect to `POST /mcp/v2` (alias `/mcp`) with `MCP-Protocol-Version: 2026-07-28` (zero `Mcp-Session-Id`; unknown declared versions return `-32022`; `ping` is removed in `2026-07-28` and returns `-32601`). Discover tools via `server/discover` (`cacheScope: "public"`, `ttlMs: 60000`).

1. **Step 1 — World & Character Bible (`studio.bible.upsert`, `studio.character.delete`):** Define `#RRGGBB` primary/secondary color anchors (invalid hex is rejected at write time, and QC also caps consistency at `7900 bps` if bad hex ever exists in R2). Remove obsolete characters by explicit `characterId`.
2. **Step 2 — Story Arc & Branching (`studio.arc.upsert`, `studio.stage.option.upsert` / `select`):** Populate `logline`, `act1..3`, `cliffhanger`, and `tensionCurve` (`0..100` integers, immediately reflected in `ComicInfo.xml` & `markdown_script`). Switching options preserves sibling branches (`A/B/C`) and marks downstream steps `upstream_changed` via Pure-Alien WASM bitmask (`world_wasm_downstream_stale_mask`).
3. **Step 3 — Scene & Panel Script (`studio.panel.upsert`, `studio.panel.batch_upsert`):** Keep `panelIndex` an integer in `1..24`; write visual `description` (`>= 8` chars) for spatial continuity scoring. Use `studio.panel.batch_upsert` for atomic multi-panel updates (`1..24` panels in 1 round-trip).
4. **Step 4 — Layout (`studio.layout.upsert`):** Choose `page` (`1200x1800` 2-col Z-page), `webtoon` (`800x4800` `9:16` strip), `widescreen`, or `diagonal`, plus `gutterPx` (`0..64`), `columns` (`1..4`), `pageWidth` (`320..2400`), `webtoonWidth` (`320..1600`), and `showSafeZones`.
5. **Step 5 — 4-Layer Artwork & Surgical Inpaint:** Update `background`, `character`, `prop`, or `fx` independently (`assetUrl` must use `/v1/studio/assets/<id>`, `https://`, or PNG/JPEG/WEBP base64 data URI; `data:image/svg+xml` is blocked inline and SVG uploads are served sandboxed via R2 CAS). Reuse untouched sibling layers.
6. **Step 6 — Vector Speech Bubbles & `viewBox 360x220` Safe Zones (`studio.bubble.upsert`, `studio.bubble.delete`, `studio.episode.translate_batch`):**
   - Canvas is strictly `viewBox="0 0 360 220"` (`width="360" height="220"`).
   - Keep dialogue bubbles in the upper band (`x: 6..228`, `y: 10..74`, `width: 120..348-x`; coords clamp to `x: 6..228`, `y: 6..166`) to avoid character heads/visors below `y=76`.
   - Bottom-right **SFX safe zone** is reserved at `x=242, y=184, width=106, height=24` (`sfx` `<= 14` visible chars).
   - Text wraps word-aware (and CJK visual-width-aware) up to 4 lines at `14.5px` spacing across `vi-VN`, `en-US`, `ja-JP`, `ko-KR`. Use `studio.episode.translate_batch` (`1..96` entries) to localize in 1 atomic round-trip without touching artwork layers.
7. **Step 7 — Preview, QC, `calc_receipt_v2` & Owner Approval Hard Gate (`studio.episode.preview_svg` -> `studio.qc.evaluate` -> `studio.episode.publish`):**
   - Inspect `studio.episode.preview_svg` (or `GET /v1/studio/episodes/:id/panels/:n/preview.svg?format=json`) for exact bubble/SFX/head bounding boxes and collision warnings before publishing.
   - Weighted OODA formula: `35% consistency + 25% spatial + 20% dialogue + 20% layout`.
   - Publish requires **ALL THREE**: `ownerApproved: true` (L0 Owner Gate), `consistencyBps >= 8500`, and `weightedOodaBps >= 8400` (with valid `#RRGGBB` character anchors). On any failure, `studio.qc.evaluate` emits `remediation: [{ severity: "blocking"|"advisory", tool, hint }]` naming the exact repair tool. Re-calling `studio.episode.publish` on unchanged content returns `idempotentReplay: true` without duplicating the release.
   - Conserved `calc_receipt_v2` royalty split totals `10000 bps` (`5000 / 3000 / 2000 bps`) with SHA-256 digests.

> Dynamic MCP guide resources: `resources/read` serves `comic://guide/workflow`, `comic://guide/svg-layout`, and `comic://guide/llms`. **6 guided prompts** via `prompts/get`: `create-comic-episode`, `translate-episode-locales`, `audit-continuity-qc`, `refine-panel-layout`, `polish-svg-layout-qc`, `setup-3tier-lww-sync`. On `tools/call`, pass `compact: true` (omits duplicate pretty `content[0].text`), optional `fields: [...]` for post-redaction dot-path projection, and `summaryOnly: true` on `studio.episode.{create,get}` (`< 1.5 KB`). Magic-byte MIME verification blocks spoofed uploads (`415`), Unicode BiDi controls are stripped in prose and rejected in IDs (`400`), JSON nesting is capped at `MAX_JSON_DEPTH = 32` (`400`), unsupported HTTP methods return `405` + `Allow`, and `HEAD` is supported alongside `nosniff` + `referrer-policy: no-referrer`.

## 4. 3-Tier LWW Sync & Troubleshooting Hints

- **3-Tier LWW Convergence (`aliendb.lww.sync`):** Writes fan out across Tier 1 (`in-memory` WASM RAM), Tier 2 (`local-storage`), and Tier 3 (`server-r2`), resolved by 60-bit HLC (`writeMs`, `hlcCounter`, `writerTier`). Forward clock skew `> 24h` and corrupt CRC32C `ADBW` checkpoints are quarantined.
  - *If `aliendb.lww.sync` rejects missing replicas:* pass explicit `inMemory` and/or `localStorage` replica envelopes (or check the tool's structured guidance response describing the expected fields).
- **Missing `MANIFEST.json` on `aliendb.r2.snapshot`:** New series/episodes created through `/v1/studio/episodes` persist JSON studio state until an AlienDB `ADBW` v3 checkpoint is initialized. Run `POST /v1/case-study/generate` to seed `aliendb/cyber-lotus/ep01/MANIFEST.json` + `gen-2/base.adbw` (`87` rows, `8` R2 objects), or inspect initialized manifests returned in the snapshot response.
- **Corrupt `ADBW` Checkpoint (`HTTP 422 CorruptAlienDbCheckpoint`):** Any 1-bit header or payload flip fails closed inside `world_wasm_verify_r2_adbw` (Castagnoli CRC32C mismatch). Never bypass or suppress `422` responses; repair from clean replica or re-compact from verified WAL.
- **Asset Upload Errors (`POST /v1/studio/assets`):** `415` = unsupported MIME (allowed: PNG, JPEG, WEBP, SVG); `400` = empty body; `413` = payload `> 4 MiB` (stream-capped even without `content-length`). Stored SVGs are sanitized and served with `Content-Security-Policy: sandbox` and `X-Content-Type-Options: nosniff`.

## 5. 7-Step End-to-End Self-Dog Cookbook (Copy-Paste MCP `2026-07-28` Loop)

Send each JSON-RPC 2.0 body to `POST /mcp/v2` with `content-type: application/json` and `MCP-Protocol-Version: 2026-07-28`. Add `"compact": true` and optional `"fields": [...]` inside `params` on `tools/call` to trim duplicate pretty text and project only needed keys.

```json
// 1) Create episode (compact + fields projection)
{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"studio.episode.create","compact":true,"fields":["episode.episodeId","episode.title"],"arguments":{"seriesSlug":"signal-9","title":"Signal 9 Ep.01","locale":"vi-VN","panelCount":3}}}

// 2) Step 1 — Bible anchors (strict #RRGGBB)
{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"studio.bible.upsert","compact":true,"arguments":{"episodeId":"signal-9-ep01","world":{"lighting":"Teal monsoon rim light"},"characters":[{"characterId":"char-linh","name":"Linh Tran","primaryHex":"#0f766e","secondaryHex":"#ccfbf1","outfit":"Teal pilot jacket"}]}}}

// 3) Step 2 — Story arc (feeds ComicInfo.xml <Summary> & markdown_script Logline)
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"studio.arc.upsert","compact":true,"arguments":{"episodeId":"signal-9-ep01","logline":"A dormant orbital relay broadcasts Linh's passkey at 02:14 AM.","tensionCurve":[40,72,95]}}}

// 4) Step 3+4 — Atomic panel batch + layout config
{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"studio.panel.batch_upsert","compact":true,"arguments":{"episodeId":"signal-9-ep01","panels":[{"panelIndex":1,"camera":"high-crane","lens":"24mm","description":"Rain-soaked tether tower rising over Sector 9."},{"panelIndex":2,"camera":"dutch-closeup","lens":"50mm","description":"Visor reflects unauthorized passkey hash."},{"panelIndex":3,"camera":"vertical-splash","lens":"18mm","description":"Orbital tether core ignites in amber light."}]}}}
{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"studio.layout.upsert","compact":true,"arguments":{"episodeId":"signal-9-ep01","mode":"webtoon","gutterPx":16,"columns":1,"webtoonWidth":800,"showSafeZones":true}}}

// 5) Step 6 — Atomic multi-locale translation (leaves artwork layers byte-identical)
{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"studio.episode.translate_batch","compact":true,"arguments":{"episodeId":"signal-9-ep01","entries":[{"panelIndex":1,"locale":"vi-VN","speaker":"NARRATOR","style":"caption","text":"Khu 9 — 02:14 sáng.","sfx":"RÀO RÀO","x":14,"y":12,"width":260},{"panelIndex":1,"locale":"en-US","speaker":"NARRATOR","style":"caption","text":"Sector 9 — 02:14 AM.","sfx":"RAIN","x":14,"y":12,"width":260}]}}}

// 6) Step 7a — Preview 360x220 layout & apply warnings[].suggestedFix {x,y,width} loop if warningCount > 0
{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"studio.episode.preview_svg","compact":true,"fields":["ok","warningCount","warnings"],"arguments":{"episodeId":"signal-9-ep01","panelIndex":2,"locale":"vi-VN","showSafeZones":true}}}

// 7) Step 7b — Evaluate QC & publish behind Owner Approval Hard Gate
{"jsonrpc":"2.0","id":8,"method":"tools/call","params":{"name":"studio.qc.evaluate","compact":true,"fields":["weightedOodaBps","eligibleToPublish","issues"],"arguments":{"episodeId":"signal-9-ep01"}}}
{"jsonrpc":"2.0","id":9,"method":"tools/call","params":{"name":"studio.episode.publish","compact":true,"arguments":{"episodeId":"signal-9-ep01","ownerApproved":true,"note":"Verified via self-dog loop"}}}
```

## 6. Stage-3D, `bob-alien` Multi-Pass Bridge & 3D → Diffusion Enhancer (ADX)

| Endpoint | Method | Purpose |
|---|---|---|
| `/v1/studio/adx/schema` | `GET` | Full Agentic DX discovery JSON (Stage-3D IR, Enhancer config, Bridge URLs, MCP 26 tools) |
| `/v1/stage3d/pose-solve` | `POST` | Deterministic 14-bone physics pose solver (ROM clamps, 2-bone IK foot pinning, pendulum prop lag, 4-check audit & `.pipe` snippets) |
| `/v1/stage3d/springpolicy/compile` | `POST` | 16-keyframe choreography + damped spring-damper chain compiler emitting `<= 1,024 B` SP1 policy envelopes |
| `/v1/stage3d/hybridbridge/verify` | `POST` | Fail-closed 3-layer external partner-node asset verifier (ComfyUI, Runway, Meshy, BlenderMCP) |
| `/v1/studio/episodes/:id/stage3d` | `GET` / `PUT` | Fetch or persist `stage3d.scene.v1` Scene IR (actors, 14-bone poses, lighting, camera, keyframes) on R2 |
| `/v1/studio/episodes/:id/stage3d/compile` | `POST` | `{ panelIndex }` → `{ traceId, panelIndex, keypoints2d, safeBubbleBands, bobPipeScript, enhancePlan }` |
| `/v1/studio/episodes/:id/stage3d/capture-panel` | `POST` | `{ panelIndex, stage3d?, enhancedAssetUrl?, renderedPngUrl? }` → updates Panel N + returns `{ panel, episode, keypoints2d }` |
| `http://127.0.0.1:8421/health` | `GET` | Local `bob-alien` Multi-Pass Bridge readiness (`bobBinReady`) |
| `http://127.0.0.1:8421/v1/validate-pipe` | `POST` | Validate `bob-alien` `.pipe` script syntax (`{ pipeScript }` → `{ ok }`) |
| `http://127.0.0.1:8421/v1/render-passes` | `POST` | Render real `bob-alien` PNG + SVG lineart (`{ pipeScript?, scene?, panelIndex?, width?, height? }` → `{ ok, ms, passes: { renderedPng, lineartSvg }, visibility, pipeScript }`) |

Admin configuration (`GET/PUT /v1/studio/admin/config`) also stores `stack.bobBridgeUrl`, `stack.diffusionServerUrl`, and `enhancer` (`backend`, `denoiseStrength`, `controlnetDepthWeight`, `controlnetLineartWeight`, `ipAdapterFaceWeight`, `enableFaceDetailer`, `enableLiblitecaCache`, `targetStyle`, `outputWidth`, `outputHeight`) with secret API keys strictly stripped from R2.
