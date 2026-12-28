# Early Operational Target — 7-Stage Async Multi-Option Comic & Webtoon Studio Specification

- **Status:** Pure-Alien Baseline Contract v0.1.0
- **Architecture Level:** Explorer Level 1 / Sovereign Tiers `L1`–`L4`
- **Pure-Alien Modules (`--caps none --strict-types`):** `src/world/ucg_ip_graph.aln`, `src/world/dag_state_core.aln`, `src/world/comic_pipeline.aln`, `src/world/media_render_workers.aln`, `src/world/typesetting_export_worker.aln`, `src/world/attribution_evals.aln`
- **Browser WebAssembly Kernel:** `wasm/world_wasm.aln` -> `site/aikit-world-si.wasm` (`2,840 B`, `0` host imports)
- **Control Plane Contract:** [contracts/openapi.yaml](../contracts/openapi.yaml) (`OpenAPI 3.1.0` + `@aikitstudio/agul-react` + `A2UI v0.8` + Stateless MCP `2026-07-28`)

---

## 1. Product & Engineering Rationale

Generative comic and short-form visual pipelines fail in production for three structural reasons observed in field research ([notebook-digest.md](research/notebook-digest.md)):

1. **Character Drift & Platform Lock-In:** Prompting image/video models directly without a canonical, model-agnostic IP Bible causes faces, outfits, and `#RRGGBB` palettes to drift across panels while locking creators into a single model vendor.
2. **Synchronous UI Blocking & Hot-Bundle Bloat:** Running panel rendering, SVG layer separation, or PDF/CBZ packaging inside the API server blocks user interaction and bloats cold starts.
3. **Destructive Regeneration:** Re-rolling an upstream plot beat or storyboard layout overwrites prior work or forces full-chapter redraws instead of preserving parallel `A/B/C` option branches.

The **Async Multi-Option Comic Studio** solves all three in **Pure Alien (`.aln`)** over the Universal Content Graph (`ucg://<project>/comic/<node>#<anchor>`).

---

## 2. The 7 Standardized Async Production Stages

| Step | Stage Name | Canonical UCG Anchor Pattern | Owning Alien Module | Async Worker / Plane | Multi-Option (`A/B/C`) Payload & Quality Gate |
|---:|---|---|---|---|---|
| **1** | `WorldCharacterBible` | `ucg://<proj>/comic/bible#<char_id>` | `world.ucg_ip_graph` | `comic-pipeline` | Sovereign IP Core: turnaround views (front/3-4/side/back), `#RRGGBB` hex palette, outfit tags, expression matrix, lore, voice/tone anchor. **Zero model lock-in**. |
| **2** | `StoryArcOutline` | `ucg://<proj>/comic/<ep>#arc` | `world.comic_pipeline` | `service.llm_inference` (`llm.infer.batch`) | Parallel plot arcs, 3-act / Webtoon scroll pacing curve, climax & cliffhanger options (`A/B/C`). |
| **3** | `ScenePanelScript` | `ucg://<proj>/comic/<ep>#script-p<NN>` | `world.comic_pipeline` | `service.llm_inference` (`llm.infer.batch`) | Panel-by-panel shot list: camera angle, lens, character action, spoken dialogue, inner monologue, kinetic SFX tags. |
| **4** | `StoryboardLayout` | `ucg://<proj>/comic/<ep>#layout-page<NN>` | `world.comic_pipeline` | `0-LLM` Alien layout solver / batch | Page grid or 9:16 Webtoon vertical pacing strip wireframes, gutter geometry, eye-flow vector, aspect ratios (`A/B/C` instant layout toggle). |
| **5** | `AsyncPanelRender` | `ucg://<proj>/comic/<ep>-p<NN>#layers` | `world.media_render_workers` | Isolated Media Queue (`Metal/CUDA -> TEE -> Cloud`) | Parallel renders via swappable adapters (`nano-banana-3-layered`, `qwen-image-layered`, `veo3-9x16-teaser`, `kling-motion`), **`consistency-bps >= 8500`**, decomposed into 4 FastCDC CAS layers (`background`, `character`, `prop`, `fx`) for surgical local inpaint. |
| **6** | `SpeechBubblesTypesetting` | `ucg://<proj>/comic/<ep>-p<NN>#bubble-<K>` | `world.typesetting_export_worker` | Isolated Typesetting Queue | Editable DOM/SVG `VectorSpeechBubble`s sorted by `reading-order`, kinetic vector SFX, and **parallel locale branches (`vi-VN`, `en-US`, `ja-JP`, `ko-KR`)** stored as sibling `OptionCandidate`s. |
| **7** | `ContinuityQcPublish` | `ucg://<proj>/comic/<ep>#release` | `world.attribution_evals` + `world.typesetting_export_worker` | L4 Eval & Packaging Queue | Full-episode continuity audit (`OODA >= 8400 bps`), Page-Flip & Webtoon Scroll preview, multi-format packaging (`webtoon_scroll`, `print_pdf`, `cbz`, `layered_svg`, `otio_9x16_teaser`), `CalcReceiptV2` + `Ed25519` anti-farming ledger commit. |

---

## 3. Canonical Data Model (`Series -> Episode -> StageNode -> OptionCandidate[]`)

```sql
CREATE TABLE series (
    series_id TEXT PRIMARY KEY,
    org_slug TEXT NOT NULL,
    title TEXT NOT NULL,
    security_tier TEXT NOT NULL CHECK (security_tier IN ('org_private', 'tee_attested', 'public_spot')),
    git_repo_ref TEXT NOT NULL,
    created_at_ms INTEGER NOT NULL
);

CREATE TABLE episodes (
    episode_id TEXT PRIMARY KEY,
    series_id TEXT NOT NULL REFERENCES series(series_id),
    episode_number INTEGER NOT NULL,
    title TEXT NOT NULL,
    active_git_commit_hex TEXT NOT NULL,
    UNIQUE (series_id, episode_number)
);

CREATE TABLE stage_nodes (
    episode_id TEXT NOT NULL REFERENCES episodes(episode_id),
    step_number INTEGER NOT NULL CHECK (step_number BETWEEN 1 AND 7),
    stage_type TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'queued', 'running', 'ready', 'upstream_changed', 'failed')),
    selected_option_id TEXT,
    upstream_snapshot_lineage TEXT,
    updated_at_ms INTEGER NOT NULL,
    PRIMARY KEY (episode_id, step_number)
);

CREATE TABLE option_candidates (
    option_id TEXT PRIMARY KEY,
    episode_id TEXT NOT NULL,
    step_number INTEGER NOT NULL,
    anchor_ucg_uri TEXT NOT NULL,
    parent_lineage_hash TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    cas_manifest_cid TEXT NOT NULL,
    character_consistency_bps INTEGER NOT NULL CHECK (character_consistency_bps BETWEEN 0 AND 10000),
    ooda_quality_bps INTEGER NOT NULL CHECK (ooda_quality_bps BETWEEN 0 AND 10000),
    created_by_kind TEXT NOT NULL CHECK (created_by_kind IN ('human_creator', 'agent_worker')),
    calc_receipt_v2_json TEXT NOT NULL,
    created_at_ms INTEGER NOT NULL,
    FOREIGN KEY (episode_id, step_number) REFERENCES stage_nodes(episode_id, step_number)
);
```

---

## 4. State Machine & `O(1)` Non-Destructive Option Switching (`world.dag_state_core`)

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> Queued : enqueue-step-job(idem-key)
    Queued --> Running : worker_pull_lease()
    Running --> Ready : attach-stage-option(OptionCandidate + CalcReceiptV2)
    Running --> Failed : worker_fault_or_spot_check_mismatch()
    Failed --> Queued : retry_with_new_nonce()
    Ready --> Ready : select-step-option(A -> B) [O(1) pointer flip on self]
    Ready --> UpstreamChanged : upstream stage flips selected-id
    UpstreamChanged --> Ready : reconcile-downstream-stage("keep_current") [0 GPU cycles]
    UpstreamChanged --> Queued : reconcile-downstream-stage("selective_resync" | "branch_new_candidate")
```

1. **Zero Branch Destruction:** `select-step-option` updates `selected-id` on the target `StageNode` while keeping all `(pvec OptionCandidate)` entries intact (`pvec-len` monotonically non-decreasing) and marks downstream stages (`step + 1 .. 7`) `upstream_changed`.
2. **Lineage Snapshot Preservation:** `upstream-snapshot` records the previous upstream `option-id` on the first flip after a downstream stage becomes `ready`, enabling instant rollback or structural diffing in **Studio Review**.
3. **Async Queue Idempotency:** `enqueue-step-job` rejects duplicate `Idempotency-Key` values deterministically before any Cycles debit or GPU dispatch.
