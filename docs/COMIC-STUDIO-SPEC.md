# Early Operational Target — 7-Stage Async Multi-Option Comic Studio on AlienDB + Cloudflare R2

- **Status:** Pure-Alien + AlienDB-on-R2 Production Baseline v0.2.0
- **Flagship Executable Case Study:** `src/world/comic_case_study.aln` (*Cyber-Lotus Ep.01: Signal Above Sector 9* — 6 panels, 24 SVG layers, 24 `VI/EN/JP/KR` vector speech bubbles, surgical Panel-4 inpaint, `87` AlienDB rows)
- **Storage & Persistence Engine:** `src/world/aliendb_r2_store.aln` (Official AlienDB `db.types` + `db.store` + `db.branch` + `db.embed_wasm_wal` persisted as Castagnoli CRC32C-sealed `ADBW` v3 checkpoints & WAL frames on **Cloudflare R2**)
- **Zero-Import WebAssembly Kernel:** `wasm/world_wasm.aln` -> `site/aikit-world-si.wasm` (`202,902 B` raw / `83,980 B` [`82.0 KiB`] Node zlib9; `84,125 B` `gzip -9`, `sha256: 52c188f4e7c669e9c304ab8799d29d8000036d78ca4c8b70f528737427a2ba1b`, `0` host imports, ABI v3)
- **Cloudflare Edge Runtime:** `cloud/` (13 focused `.mjs` modules, max `472` LOC each, plus `cloud/wrangler.jsonc`; binds `env.ALIENDB_R2` + SQLite Durable Object `EpisodeAlienDbCoordinator`, serving `23` stateless MCP `2026-07-28` tools with `compact: true`, dot-path `fields`, `summaryOnly: true`, `MAX_BUBBLES_PER_LOCALE=12`, magic-byte MIME verification, BiDi guard, `ETag`/`304` immutable CAS, and `site/_headers` strict CSP + `media-src`/`worker-src 'self' blob:`)
- **Control Plane Contract:** [contracts/openapi.yaml](../contracts/openapi.yaml) (`OpenAPI 3.1.0` + `@aikitstudio/agul-react` + `A2UI v0.8` + Stateless MCP `2026-07-28`)

---

## 1. Why 100% Pure Alien + AlienDB on Cloudflare R2

Generative comic pipelines break when character IP drifts, upstream edits destroy downstream work, or storage splits state across incompatible external databases. By running **official AlienDB (`lib/db/*`) inside a 0-import Pure-Alien WebAssembly module backed directly by Cloudflare R2**:

1. **Zero External Database Lock-In:** All relational tables, secondary hash & ordered B+Tree indexes (`db.store`), `O(1)` persistent copy-on-write option branches (`db.branch`), and CRC32C-authenticated binary WAL/checkpoints (`db.embed_wasm_wal`) live inside pure `--caps none --strict-types` Alien code and persist as standard objects in Cloudflare R2 (`env.ALIENDB_R2`).
2. **Instant `O(1)` Multi-Option Branching & Exact Structural Diffing:** Switching any stage between `Option A / B / C` forks or updates an immutable `DbSnap` root in `O(1)` (`db.branch/branch-fork`) while `db.branch/branch-diff` computes the exact row-level delta (`6` `stage_nodes` rows when switching Stage 2 `arc-opt-A -> arc-opt-B`).
3. **Surgical Single-Layer Inpainting via FastCDC R2 CAS:** Stage 5 decomposes every comic panel into 4 independent SVG/raster layers (`background`, `character`, `prop`, `fx`) stored under `cas/sha256/*` on R2. Editing Panel 4's expression (`ucg://cyber-lotus/comic/ep01-p04#char-linh`) updates `1` row in `panel_layers` and `1` CAS object while reusing `75%` (`3/4`) untouched sibling layer chunks.

---

## 2. The 7 Standardized Production Steps (Executed End-to-End in `world.comic_case_study`)

| Step | Stage Slug | Canonical UCG Anchor | AlienDB Tables Written | Case Study (`Cyber-Lotus Ep.01`) Verified Output |
|---:|---|---|---|---|
| **1** | `world_character_bible` | `ucg://cyber-lotus/comic/bible#<char>` | `series_catalog`, `character_world_bible`, `stage_nodes`, `option_candidates` | 2 Character Sheets (`Linh Tran` `#0F766E`, `Kael Vance` `#D97706`), R2 turnaround SVGs, `bible-opt-A/B/C`. |
| **2** | `story_arc_outline` | `ucg://cyber-lotus/comic/ep01#arc` | `episodes`, `stage_nodes`, `option_candidates` | 3-act tension curve `[35,52,68,84,91,97]`, `arc-opt-A/B/C`, `O(1)` `db.branch` fork `fork/arc-opt-B-future-echo` (`6`-row diff). |
| **3** | `scene_panel_script` | `ucg://cyber-lotus/comic/ep01#script` | `stage_nodes`, `option_candidates` | 6-panel camera/lens script (`24mm`, `35mm`, `85mm`, `50mm`, `28mm`, `18mm`), blocking, dialogue & SFX cues (`script-opt-A/B/C`). |
| **4** | `storyboard_layout` | `ucg://cyber-lotus/comic/ep01#layout` | `stage_nodes`, `option_candidates` | Dual Asymmetric Z-Page (`1200x1800`) + `9:16` Vertical Webtoon Strip (`800x4800`) with bubble safe zones (`layout-opt-A/B/C`). |
| **5** | `async_layered_render` | `ucg://cyber-lotus/comic/ep01-p04#char-linh` | `panel_layers` (`24` rows), `leases_suggestions_receipts`, `stage_nodes`, `option_candidates` | `6 panels x 4 layers = 24` SVG/CAS rows + surgical Panel-4 character visor inpaint (`9640 bps` consistency, `3/4` CAS reuse). |
| **6** | `vector_bubbles_typesetting` | `ucg://cyber-lotus/comic/ep01#bubbles-vi` | `vector_bubbles_locales` (`24` rows), `stage_nodes`, `option_candidates` | `6 panels x 4 locales = 24` editable DOM/SVG vector speech bubbles + kinetic SFX across `vi-VN`, `en-US`, `ja-JP`, `ko-KR`. |
| **7** | `continuity_qc_publish` | `ucg://cyber-lotus/comic/ep01#release` | `leases_suggestions_receipts`, `stage_nodes`, `option_candidates` | `9500 bps` weighted OODA pass, conserved `5000/3000/2000 bps` `calc_receipt_v2` split, 5 export formats, compacted `gen-2/base.adbw`. |

---

## 3. Canonical 8-Table AlienDB MVCC Schema (`COMIC_ALIENDB_SCHEMA_ID = 20261228`)

Defined in `src/world/aliendb_r2_store.aln` using `db.types/make-tableschema`:

1. **Table 1 — `series_catalog`** (`pk: i64`, `idx_series_slug` hash): `series_slug`, `title`, `security_tier`, `owner_principal`, `remaining_cycles`, `active_branch`, `r2_generation`.
2. **Table 2 — `character_world_bible`** (`pk: i64`, `idx_bible_series` hash, `idx_bible_char` hash): `series_slug`, `character_id`, `display_name`, `ucg_uri`, `primary_hex`, `secondary_hex`, `outfit_tag`, `voice_anchor`, `turnaround_cas_key`.
3. **Table 3 — `episodes`** (`pk: i64`, `idx_episode_id` hash): `series_slug`, `episode_id`, `title`, `panel_count`, `active_locale`, `active_branch`, `adbw_lsn`, `published_release_id`.
4. **Table 4 — `stage_nodes`** (`pk: i64`, `idx_stage_ep` hash, `idx_stage_step` ordered B+Tree): `episode_id`, `step`, `stage_slug`, `status`, `selected_option_id`, `upstream_snapshot`, `updated_lsn`.
5. **Table 5 — `option_candidates`** (`pk: i64`, `idx_opt_step` ordered B+Tree, `idx_opt_id` hash): `episode_id`, `step`, `option_id`, `branch_label`, `ucg_uri`, `parent_lineage`, `summary`, `payload_json`, `quality_bps`, `cas_cid`.
6. **Table 6 — `panel_layers`** (`pk: i64`, `idx_layer_panel` ordered B+Tree, `idx_layer_opt` hash): `episode_id`, `option_id`, `panel_index`, `layer_role`, `backend_slug`, `route_tier`, `consistency_bps`, `r2_cas_key`, `svg_fragment`.
7. **Table 7 — `vector_bubbles_locales`** (`pk: i64`, `idx_bubble_locale` hash, `idx_bubble_panel` ordered B+Tree): `episode_id`, `option_id`, `panel_index`, `locale`, `reading_order`, `speaker_id`, `bubble_style`, `editable_text`, `sfx_tag`, `svg_path`.
8. **Table 8 — `leases_suggestions_receipts`** (`pk: i64`, `idx_rec_kind` hash, `idx_rec_actor` hash): `episode_id`, `record_kind`, `record_id`, `step`, `ucg_uri`, `actor_id`, `model_sha`, `output_sha`, `units_or_score`, `r2_object_key`.

---

## 4. Cloudflare R2 Object Layout & Single-Writer Durable Object Protocol

```text
aikit-world-si-aliendb (Cloudflare R2 Bucket — env.ALIENDB_R2)
├── aliendb/<series_slug>/<episode_id>/
│   ├── MANIFEST.json          # Atomic pointer (conditional R2 ETag CAS + CRC32C metadata)
│   ├── gen-1/base.adbw        # 44-byte ADBW v2 initial empty base (wasm-wal-init)
│   ├── gen-1/wal.adbw         # Consecutive-LSN CRC32C-sealed batch frames (wasm-wal-append-batch)
│   └── gen-2/base.adbw        # Compacted ADBW v3 sorted-PK checkpoint (wasm-wal-checkpoint)
└── cas/sha256/
    ├── turnaround-linh-v1.svg
    ├── turnaround-kael-v1.svg
    ├── ep01-p4-character-inpaint-v2.svg
    └── ep01-release-bundle.json
```

1. **Single-Writer Serialization (`EpisodeAlienDbCoordinator`):** Each episode routes deterministically via `env.EPISODE_DB_COORDINATOR.getByName("<series>:<episode>")` to a per-episode SQLite-backed Durable Object that fences `generation` and `head_lsn`.
2. **Stage-Before-Publish Commit Order:** Immutable `ADBW` checkpoints/WAL and `cas/sha256/*` chunks are written to R2 first; `MANIFEST.json` is committed last with `onlyIf: { etagMatches }`.
3. **Fail-Closed Cold-Start Replay:** On cold start, `world_wasm_verify_r2_adbw` runs `db.embed_wasm_wal/wasm-wal-replay` over the raw R2 bytes, rejecting any 1-bit header or payload corruption with HTTP `422 CorruptAlienDbCheckpoint`.

---

## 5. Stateless MCP `2026-07-28` Geometry, Gates & Troubleshooting

- **Panel SVG Contract (`viewBox="0 0 360 220"`):** Fixed `width="360" height="220"` with responsive CSS scaling (`width: 100%; height: auto`).
  - **Dialogue Safe Band:** `x` in `6..228`, `y` in `10..74`, `width` in `120..(348 - x)` (coords clamp to `x: 6..228`, `y: 6..166`). Keeps bubbles above character heads/visors (`y >= 76`).
  - **SFX Safe Zone:** Bottom-right badge at `x=242, y=184, width=106, height=24` (`sfx` `<= 14` visible chars).
  - **Text Wrapping:** Word-aware + CJK visual-width-aware wrapping, capped at 4 lines (`14.5px` line spacing), safe across `vi-VN`, `en-US`, `ja-JP`, `ko-KR`.
  - **Collision Preview & Batch Tools:** `studio.episode.preview_svg` (`GET /v1/studio/episodes/:id/panels/:panelIndex/preview.svg?format=svg|json`) exposes exact bubble/SFX/head boxes and overlap `warnings[]` with sequential non-overlapping `suggestedFix: { x, y, width }` (while `?format=svg` serves `CSP: sandbox` + `nosniff`, matched byte-for-byte offline in `site/studio_client_lib.js`). `studio.panel.batch_upsert` (`1..24`) and `studio.episode.translate_batch` (`1..96`) apply atomic multi-panel/multi-locale updates without touching sibling layers. `prompts/get` ships **6 guided prompts** (`create-comic-episode`, `translate-episode-locales`, `audit-continuity-qc`, `refine-panel-layout`, `polish-svg-layout-qc`, `setup-3tier-lww-sync`); `safeJsonParse` enforces `MAX_JSON_DEPTH = 32` (`400`), and HTTP routes support `HEAD` + `405`/`Allow` + `nosniff`/`referrer-policy`.
- **Owner Approval & QC Hard Gates:** `studio.episode.publish` requires `ownerApproved: true` (L0 Owner Gate), valid `#RRGGBB` primary/secondary color anchors on every character, `consistencyBps >= 8500`, and `weightedOodaBps >= 8400` (`35/25/20/20` weighting). Re-calling `publish` on unchanged `{ panels, arc, characters, world, layout }` and `note` returns `{ published: true, idempotentReplay: true }` without appending duplicate releases. Conserved `calc_receipt_v2` splits sum to `10000 bps` (`5000 / 3000 / 2000`).
- **3-Tier LWW Convergence:** Parallel fan-out across `in-memory` WASM RAM, browser `localStorage`, and Cloudflare R2 using 60-bit HLC (`writeMs`, `hlcCounter`, `writerTier`). When invoking `aliendb.lww.sync`, supply explicit replica envelopes (`inMemory` / `localStorage`) if not running inside the browser shell.
- **Initializing `MANIFEST.json`:** Studio CRUD episodes persist JSON state; AlienDB `ADBW` v3 binary checkpoints require initialization (e.g., `POST /v1/case-study/generate` for `cyber-lotus/ep01`). Absent manifests report structured status + remediation hints rather than corrupting state.
