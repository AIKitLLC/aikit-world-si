# AIKit-WORLD SI — NotebookLM Source of Truth Digest (Pure-Alien Edition)

> **Source Provenance:** Extracted from Google NotebookLM notebook **`AIKit-WORLD SI`** (`a7fbf261-a7eb-4a98-a083-8519d13331e3`, snapshot dated `2026-12-26`, 8 sources, 0 studio saved notes, 0 prior chat turns) and reconciled with the **Early Operational Target: Async Multi-Option Comic Studio** and the Owner's **100% Pure-Alien (`.aln`) Language Lock**.
>
> **Language Lock Override:** Where raw Dec 26 NotebookLM notes originally sketched a sovereign WASM runtime stack, the canonical implementation language of `AIKitLLC/aikit-world-si` is locked to **Pure Alien (`.aln` — `--caps none --strict-types` Functional Core, `Typed Alien-S`, `ACR` M:N green actors, Lean 4 formal contract extraction via `alien-lean`, and zero-import `wasm32-web` compilation)**.
>
> **Public-Repository Hygiene Notice:** All personal device hostnames, internal numeric organization identifiers, third-party personal social/messaging links, commercial account-sharing listings, and non-compliant social-account practices found in raw field-research notes (Sources 03, 05–08) have been stripped and distilled purely into compliant engineering requirements.

---

## 1. Executive Summary & Unified Vision

- **Canonical Project Name / Codename:** **`AIKit-WORLD SI`** (*subtitle: **The Agentic World Studio***; MVP v0.1 surface: **`AI Kit UCG Studio`**).
- **North Star Vision:** Build an **All-in-One Multi-Domain Content Factory** spanning **Code, Fiction/Prose, Comic/Webtoon, Film Screenplay, Music/Audio, Video/Animation, and Game** operating on a **Sovereign Hybrid World Computer** following AI Kit Studio's **Main Brain** and **MCP-First** architecture.
- **Locked Architectural Principle (Sovereign Pure-Alien + Zero-Import WASM, Non-ICP Deployment):**
  - Borrow proven distributed-systems patterns from the Internet Computer (ICP): **WASM Actor + Orthogonal Persistence (WAL page-store)**, **Reverse-Gas Cycles metering**, **Subnet Sharding**, **Chain-Key Threshold Signatures (`Ed25519` / threshold signing)**, **Certified HTTP serving**, and **Passkey/WebAuthn**.
  - **Do NOT deploy on ICP canisters.** The entire deterministic state, formal verification, and orchestration stack compiles natively to AArch64 / x86-64 and zero-import **WebAssembly (`wasm32-web` / `wasm32-wasi`)** directly from **Pure Alien (`.aln`)**.
- **Hybrid Execution Split:**
  1. **Deterministic Pure-Alien State Plane (`--caps none --strict-types`):** Control Plane contracts, Universal Content Graph (UCG), Multi-Option Lineage DAG, Creator Attribution Ledger, Royalty Splits, and App/Studio State run deterministically with effect-free static capability isolation.
  2. **Heavy AI / GPU / Media Coprocessor Plane:** `0-LLM` deterministic Alien scripts, Local/Org GPU nodes (`Apple Silicon Metal/AMX` / `NVIDIA CUDA`), Attested TEE GPU Pools, and Cloud Failover adapters (`Nano Banana 3`, `Qwen-Image`, `Veo3`, `Kling`, layered SVG extraction, vector typesetting) execute asynchronously off the hot path and return signed **Attested Receipts** (`calc_receipt_v2` + `Ed25519`).

---

## 2. Notebook Guide Summary (Sanitized & Reconciled)

> Các nguồn tài liệu trình bày tổng quan về Kiến trúc Tổng thể của **AIKit-WORLD**, một hệ thống sản xuất nội dung đa miền tự động vận hành trên nền tảng **Pure Alien (`.aln`) / WebAssembly** phi tập trung kết hợp **Đồ thị Nội dung Phổ quát (UCG)**. Hệ thống áp dụng quy trình **Suggestion-First** do AI Agents thực hiện, kết hợp kho chứa nhị phân **Git-Everywhere** cùng hệ thống ghi nhận đóng góp gắn chữ ký mật mã **Ed25519**. Bên cạnh đó, các tài liệu phân tích quy trình duy trì đồng nhất nhân vật khi sản xuất chuỗi hình ảnh/video dài và bài toán phân phối đa kênh tự động ở quy mô lớn.

---

## 3. Complete Inventory of the 8 NotebookLM Sources

| # | Source Title | Format | Core Architectural Contribution | Public Hygiene Action |
|---|---|---|---|---|
| **01** | `01 - Vision & Master Architecture (Multi-Levels L0-L4 & 8 Modules)` | Markdown | Defines `AIKit-WORLD SI`, non-ICP sovereign WASM principle, Hybrid Split, 5-Tier Stack (`L0–L4`), 8 Sovereign Core Modules, 3 Protocol Buses, and 4-Phase Roadmap. | Preserved architecture; upgraded implementation stack to Pure Alien (`.aln`). |
| **02** | `02 - Universal Content Graph (UCG), Suggestion-First & Git-Everywhere` | Markdown | Defines `ucg://<project>/<domain>/<node>#<anchor>` addressing over open industry standards, Suggestion-First surgical patches, Bazel-style incremental dirty propagation, and Git + FastCDC R2 CAS. | Clean architectural spec; preserved in full. |
| **03** | `03 - Hybrid Blockchain Attribution & GPU LLM Inference Pool (AI Kit Fleet)` | Markdown | Defines Phase 1–2 off-chain Ed25519 signed ledger -> Phase 3+ on-chain Merkle anchoring & USDC/Stripe Connect splits, anti-farming L4 gate, and `service.llm_inference` 3-tier GPU routing + TEE/spot-checks. | Abstracted personal machine hostnames & internal org numbers into generic fleet roles. |
| **04** | `04 - MVP v0.1 Execution Plan (UCG Studio) & AI-Video-Workflow Reuse` | Markdown | Defines Consume-and-Develop loop, 4 root UCG entities (`Project`, `ContentNode`, `Suggestion`, `PatchCommit`), 5 MCP v2 verbs (`ucg.read/suggest/patch/verify/accept`), Consumer View vs Studio Review, and L2/L3 plugin isolation for `AI-Video-Workflow`. | Clean architectural spec; preserved in full. |
| **05** | `Chatbot + VEO3 => Video dài đồng nhất nhân vật` | Synced Doc | Field case study on character consistency loss across multi-shot generative video, prompt standardization, 9:16 vertical output, and parallel batch queue throughput (25–100 concurrent jobs with selective retry). | Stripped third-party seller PII, social/chat links, and shared-account pricing. |
| **06** | `VideoAIStudio - Chatbot + VEO3 Video dai dong nhat nhan vat` | Markdown | Structured markdown mirror of Source 05 highlighting character bible compilation and async batch retry ergonomics. | Stripped third-party PII, Drive/Zalo/FB links, and shared-account offers. |
| **07** | `VideoAIStudio - Chien Luoc Quan Ly 1000 Trang Affiliate Reels` (Copy 1) | Markdown | Field observation on high-channel-count short-form publishing bottlenecks: rate limiting, low-quality spam penalties, and operational health tracking. | Stripped grey-market account tactics; converted into compliant official-API distribution & L4 quality-gate requirements. |
| **08** | `VideoAIStudio - Chien Luoc Quan Ly 1000 Trang Affiliate Reels` (Copy 2) | Markdown | Near-identical duplicate of Source 07. | Deduplicated & sanitized as above. |

---

## 4. Canonical 5-Tier System Architecture (`L0`–`L4`) & 8 Pure-Alien Modules

1. **`L0` — Governance, Identity & Hard Gates (`src/world/governance_gates.aln`)**
   - Passwordless Web2-grade UX via **Passkey / WebAuthn** — zero seed-phrase friction.
   - Multi-tenant Org/RBAC, **Reverse-Gas Cycles** quota & cost metering (backed by formal `requires`/`ensures` conservation contracts extractable to Lean 4), Policy/License/Sandbox Hard Gates, and deterministic Kill-Switch.
2. **`L1` — MCP-First Control Plane & Durable Execution (`src/world/hot_api_mcp_plane.aln`, `src/world/comic_pipeline.aln`)**
   - **Stateless Dual-Era MCP `2026-07-28` Gateway** (`/mcp/v2` + `/.well-known/mcp/server-card.json`): directory-first progressive discovery (`discover`, `inspect`, `execute`/`batch`, `render_ui`) cutting agent context token overhead by ~92%.
   - **Durable Execution & Intent Packets** for long-running async pipelines, backed in Phase 2 by **Alien `ACR` M:N green-actor sandboxes** and zero-import `wasm32` WAL page-store orthogonal persistence.
3. **`L2` — Content Domains & Universal Content Graph (`src/world/ucg_ip_graph.aln`, `src/world/dag_state_core.aln`)**
   - **UCG Open-Standard Wrapping** (`ucg://<project>/<domain>/<node>#<anchor>`) across `code`, `fiction`, `comic`, `screenplay`, `music`, `video`, and `game`.
   - **O(1) Non-Destructive Option Switch + Bazel-Style Incremental Dirty Propagation:** Switching `selected_option_id` at an upstream node never deletes sibling branches (`A/B/C`); only true downstream dependents in the UCG DAG are marked `upstream_changed` with parent lineage snapshots.
   - **Git-Everywhere + FastCDC R2 CAS:** Text/JSON manifests in Git + heavy binary assets chunked via **FastCDC** into deduplicated R2 CAS.
4. **`L3` — Hybrid Execution Fleet & Multi-Worker Coprocessors (`src/world/media_render_workers.aln`, `src/world/typesetting_export_worker.aln`)**
   - **3-Tier Compute Routing:** `0-LLM Deterministic Alien Scripts -> Tier 1 Warm Local/Org GPU (Metal/AMX/CUDA) -> Tier 2 Attested TEE GPU Pool -> Tier 3 Cloud Failover`.
   - **Security Tiers & Anti-Spoofing:** Mandatory isolation across `org_private | tee_attested | public_spot` + **5–10% Deterministic Spot-Checks** + signed `calc_receipt_v2` receipts.
   - **6-Worker Hot/Cold Bundle Isolation:** Heavy image/layer renderers and vector typesetting/PDF/CBZ/OTIO exporters are strictly decoupled from `hot_api_mcp_plane.aln`.
5. **`L4` — OODA Evals, Hybrid Attribution & Distribution Engine (`src/world/attribution_evals.aln`)**
   - Automated Stage-7 Continuity & OODA Evals (`character_consistency_bps >= 8500`, `weighted_ooda_bps >= 8400`).
   - Anti-farming `Ed25519` + `calc_receipt_v2` attribution ledger accruing royalty shares (`royalty_shares_bps`) **only** on verified Published Releases.

---

## 5. Four-Phase Sovereign Evolution Roadmap (Pure-Alien Stack)

| Phase | Milestone Focus | Key Pure-Alien (`.aln`) Deliverables |
|---|---|---|
| **Phase 1 (Active Target)** | **Async Multi-Option Comic Studio & UCG Core v0.1** | 8 `--caps none --strict-types` Alien modules (`src/world/*.aln`), `2,840 B` zero-import `wasm32-web` browser kernel (`site/aikit-world-si.wasm`), Stateless MCP `2026-07-28`, OpenAPI 3.1 (`AGUL` / `A2UI v0.8`), 7-Stage Comic Studio DAG, FastCDC CAS manifests, `calc_receipt_v2` ledger. |
| **Phase 2** | **Alien ACR Actor Runtime, WAL Persistence & Cross-Media** | Opt-in Alien `--acr` M:N actor runtime + `wasm32` WAL page-store Orthogonal Persistence + Lean 4 (`alien-lean`) formal proofs, expanding UCG domains to Film Screenplay (`Fountain/FDX`) and Music/Audio (`DAWproject/Stems`). |
| **Phase 3** | **BFT IP Subnet, Native Alien GPU/Metal/PTX Fleet & Splits** | Pure-Alien BFT state consensus + threshold signatures (`lib/*_checked.aln` verified crypto codecs), live 3-tier Metal/CUDA/TEE `service.llm_inference` fleet with 10% spot-checks, on-chain Merkle Root anchoring, and USDC / Stripe Connect royalty splits. |
| **Phase 4** | **Multi-Subnet Sharding & Real-Time Interactive Worlds** | Horizontal Multi-Subnet Sharding and real-time Game / Interactive World Subnets (`OpenUSD / glTF / ECS`). |
