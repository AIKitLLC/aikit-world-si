/* Zero-CDN Interactive 10x30 Benchmark Explorer for AIKit-WORLD SI.
 * Safe DOM APIs ONLY (zero innerHTML / outerHTML / insertAdjacentHTML / eval).
 * Exact integer math matches scripts/score_competitors_30axes.mjs and Pure-Alien comic_weighted_scorer.aln.
 */
(function () {
  "use strict";

  /* MATRIX_DATA_START */
const MATRIX_DATA = {"schemaVersion":"1.0.0","title":"AIKit-WORLD SI vs 10 Competitors — 30 Multi-Level Weighted Axes Benchmark","repoCommit":"b0ec4a2","verifiedDate":"2026-12-29","axisScoreRange":[0,100],"totalWeightBps":10000,"roundingRule":"floor(sum(score_i * weight_bps_i) / 100)","levelScoreRule":"floor((sum_level(score_i * weight_bps_i) * 100) / level_weight_bps)","methodologyNote":"Honest evidence-backed audit anchored on AIKit-WORLD SI commit b0ec4a2 (post Wave 3 smooth creation flow, 14 Pure-Alien leaves, ABI v4 & 25/25 alien-pit v2.0.0; baseline bc1e5ca) and verified 2025/2026 public competitor docs. Dashtoon Studio is retained per scope with its August 15, 2026 shutdown & pivot to Frameo explicitly documented. Incumbent strengths in brush physics, photorealistic rendering, 3D VRM rigs, native iPad apps, marketplaces, and C2PA/SOC 2 are scored without inflation.","levels":[{"id":"L0","short":"Gov/Sec","nameEn":"Governance, Security, Licensing & Openness","nameVi":"Quản trị, Bảo mật, Bản quyền & Độ mở","weightBps":1400},{"id":"L1","short":"Arch/QA","nameEn":"Architecture, Leaf Modularity & Verification / Mutation Testing","nameVi":"Kiến trúc, Mô-đun lá & Kiểm chứng / Đột biến","weightBps":1600},{"id":"L2","short":"Perf/Edge","nameEn":"Performance Speed, Memory Footprint & Offline/Edge Portability","nameVi":"Tốc độ, Bộ nhớ & Khả năng Offline/Edge","weightBps":1800},{"id":"L3","short":"DAG/MCP","nameEn":"Multi-Option DAG, Lineage, Sync & Agent/MCP Interoperability","nameVi":"DAG đa nhánh, Truy xuất, Đồng bộ & MCP/Agent","weightBps":1800},{"id":"L4","short":"Comic Craft","nameEn":"Comic Craft: 7-Stage Pipeline, Rendering, 3D Rig & Typesetting","nameVi":"Nghệ thuật Truyện: Quy trình 7 bước, Render, 3D & Bóng thoại","weightBps":2000},{"id":"L5","short":"Export/Ops","nameEn":"Exports, Localization (VI/EN/CJK/KR), UX & Studio Ops","nameVi":"Xuất bản, Đa ngôn ngữ (VI/EN/CJK/KR), UX & Vận hành Studio","weightBps":1400}],"axes":[{"id":"L0-1","levelId":"L0","weightBps":300,"nameEn":"License Freedom & Perpetual Ownership","nameVi":"Tự do bản quyền & Sở hữu vĩnh viễn","rubricEn":"OSS permissive (Apache-2.0/MIT) > copyleft (GPL/AGPL) > perpetual paid > subscription lock-in > closed/deprecated SaaS.","rubricVi":"Mã mở tự do (Apache-2.0/MIT) > GPL/AGPL > mua đứt vĩnh viễn > thuê bao > SaaS đóng/ngừng hoạt động."},{"id":"L0-2","levelId":"L0","weightBps":300,"nameEn":"Pricing Predictability, Free Tier & TCO","nameVi":"Chi phí minh bạch, Gói miễn phí & TCO","rubricEn":"Full free local/self-host without watermarks or per-generation credit traps earns highest scores.","rubricVi":"Miễn phí tự vận hành không watermark hay bẫy credit theo lượt sinh ảnh đạt điểm cao nhất."},{"id":"L0-3","levelId":"L0","weightBps":300,"nameEn":"Privacy & Local/Air-Gapped Sovereignty","nameVi":"Quyền riêng tư & Chủ quyền Offline/Air-gapped","rubricEn":"Zero telemetry, local-first storage, no mandatory cloud feed exposure or training opt-in.","rubricVi":"Không theo dõi, lưu cục bộ là chính, không bắt buộc công khai tác phẩm hay huấn luyện AI."},{"id":"L0-4","levelId":"L0","weightBps":250,"nameEn":"Security Hardening, Provenance & Compliance","nameVi":"Bảo mật, Truy xuất nguồn gốc & Tuân thủ","rubricEn":"Input sanitization, sandboxing, C2PA provenance, IP indemnity, SOC 2 / enterprise controls, secret hygiene.","rubricVi":"Lọc đầu vào, sandbox, C2PA, bảo lãnh IP, chuẩn doanh nghiệp SOC 2, vệ sinh bí mật."},{"id":"L0-5","levelId":"L0","weightBps":250,"nameEn":"BYOK, Open-Weight & Creative Freedom","nameVi":"BYOK, Trọng số mở & Tự do sáng tạo","rubricEn":"Bring-your-own-key/model flexibility, uncensored local weights, non-restrictive content policy.","rubricVi":"Hỗ trợ tự mang khóa/mô hình, trọng số cục bộ không kiểm duyệt, chính sách nội dung linh hoạt."},{"id":"L1-1","levelId":"L1","weightBps":350,"nameEn":"Modular Leaf Architecture & Coupling","nameVi":"Kiến trúc mô-đun lá & Độ tách rời","rubricEn":"Acyclic dependency graph, small focused leaf libraries, measured architecture governance (e.g., ARCADE).","rubricVi":"Đồ thị phụ thuộc không chu trình, thư viện lá nhỏ gọn, đo lường kiến trúc định lượng."},{"id":"L1-2","levelId":"L1","weightBps":350,"nameEn":"Type Safety & Zero-Trust Sandboxing","nameVi":"An toàn kiểu & Cô lập Capability Sandbox","rubricEn":"Strict static typing, zero-import WASM / memory-safe runtime vs dynamically loaded untrusted Python/plugins.","rubricVi":"Kiểm kiểu tĩnh nghiêm ngặt, WASM 0-import/an toàn bộ nhớ so với plugin Python không cô lập."},{"id":"L1-3","levelId":"L1","weightBps":300,"nameEn":"Deterministic Core & Reproducibility","nameVi":"Nhân tất định & Tái lập bit-exact","rubricEn":"Seed/graph/integer-math determinism across runs and platforms (web, edge, native).","rubricVi":"Kết quả tất định theo seed/đồ thị/số nguyên giữa các lần chạy và nền tảng."},{"id":"L1-4","levelId":"L1","weightBps":300,"nameEn":"Automated Tests, Contracts & Red-Team","nameVi":"Kiểm thử tự động, Hợp đồng & Red-Team","rubricEn":"Public CI suite, OpenAPI/schema contracts, adversarial security tests, fuzz/regression gates.","rubricVi":"CI công khai, hợp đồng OpenAPI/schema, kiểm thử đối kháng và cổng chặn hồi quy."},{"id":"L1-5","levelId":"L1","weightBps":300,"nameEn":"Mutation Testing & Formal Governance","nameVi":"Kiểm thử đột biến & Cổng quản trị hình thức","rubricEn":"Automated mutation testing, invariant checking, formal/static architecture specs, enforceable policy.","rubricVi":"Kiểm thử đột biến, kiểm chứng bất biến, đặc tả kiến trúc hình thức và chính sách cưỡng chế."},{"id":"L2-1","levelId":"L2","weightBps":400,"nameEn":"Binary / Runtime Bundle Footprint","nameVi":"Dung lượng bộ cài / Runtime WASM","rubricEn":"Tiny KB/MB web kernel vs multi-GB desktop/Python/model installations.","rubricVi":"Nhân web nhỏ gọn mức KB/MB so với bộ cài desktop/Python nhiều GB."},{"id":"L2-2","levelId":"L2","weightBps":350,"nameEn":"Cold-Start Latency & Time-to-Interactive","nameVi":"Độ trễ khởi động lạnh & Sẵn sàng dùng","rubricEn":"Sub-50ms WASM/edge startup vs seconds for heavy native desktop or Python torch init.","rubricVi":"Khởi động WASM/edge dưới 50ms so với vài giây ở app desktop nặng hoặc PyTorch."},{"id":"L2-3","levelId":"L2","weightBps":350,"nameEn":"Runtime RAM/VRAM Efficiency","nameVi":"Hiệu quả bộ nhớ RAM / VRAM","rubricEn":"Operates on low-RAM laptops/browsers/128MB workers vs 8-24GB VRAM requirements.","rubricVi":"Chạy mượt trên máy RAM thấp/trình duyệt/worker 128MB so với đòi hỏi 8-24GB VRAM."},{"id":"L2-4","levelId":"L2","weightBps":350,"nameEn":"GPU / Apple Metal / WebGPU Acceleration","nameVi":"Tăng tốc GPU / Apple Metal / WebGPU","rubricEn":"Mature CUDA/ROCm/Metal/MPS/WebGPU kernels for high-throughput rendering and inference.","rubricVi":"Nhân CUDA/ROCm/Metal/MPS/WebGPU trưởng thành cho dựng hình và suy luận tốc độ cao."},{"id":"L2-5","levelId":"L2","weightBps":350,"nameEn":"Offline, Browser WASM & Edge Portability","nameVi":"Chạy Offline, WASM trình duyệt & Edge","rubricEn":"Runs fully offline, in browser without installs, and on serverless edge runtimes.","rubricVi":"Hoạt động offline hoàn toàn, trong trình duyệt không cần cài đặt và trên edge serverless."},{"id":"L3-1","levelId":"L3","weightBps":350,"nameEn":"Branching, Multi-Option DAG & Diffing","nameVi":"Rẽ nhánh, DAG đa phương án & Diff","rubricEn":"First-class O(1) forks, parallel candidate comparison, branch diff, non-destructive node graphs.","rubricVi":"Rẽ nhánh O(1), so sánh phương án song song, diff nhánh, đồ thị không phá hủy."},{"id":"L3-2","levelId":"L3","weightBps":350,"nameEn":"Lineage, CAS & Surgical Single-Layer Edit","nameVi":"Truy xuất phả hệ, CAS & Sửa 1 lớp chính xác","rubricEn":"Content-addressed chunk reuse, per-layer/region inpaint preserving untouched assets, version history.","rubricVi":"Tái sử dụng chunk CAS, inpaint từng lớp giữ nguyên phần khác, lịch sử phiên bản."},{"id":"L3-3","levelId":"L3","weightBps":350,"nameEn":"Multi-Tier Sync, LWW/CRDT & Durability","nameVi":"Đồng bộ đa tầng, LWW/CRDT & Độ bền","rubricEn":"Automatic RAM + local + object-store sync with conflict resolution, CRC checksums, offline merge.","rubricVi":"Đồng bộ RAM + cục bộ + cloud kèm giải quyết xung đột, checksum CRC, hợp nhất offline."},{"id":"L3-4","levelId":"L3","weightBps":400,"nameEn":"Native MCP & Stateless Agentic Protocol","nameVi":"Giao thức MCP gốc & Agent không trạng thái","rubricEn":"First-party official MCP endpoint, discovery card, structured schemas, batch calls, zero-session edge readiness.","rubricVi":"Endpoint MCP chính chủ, thẻ khám phá, schema chuẩn, gọi theo lô, sẵn sàng không trạng thái."},{"id":"L3-5","levelId":"L3","weightBps":350,"nameEn":"Open REST / Graph / CLI Automation","nameVi":"Tự động hóa REST / Graph / CLI mở","rubricEn":"Public documented APIs, JSON workflow export, CLI/headless batch runner, plugin ecosystem.","rubricVi":"API công khai có tài liệu, xuất workflow JSON, chạy CLI headless, hệ sinh thái plugin."},{"id":"L4-1","levelId":"L4","weightBps":400,"nameEn":"7-Stage Comic Pipeline & Continuity QC","nameVi":"Quy trình truyện 7 bước & QC nhất quán","rubricEn":"Bible -> Arc -> Script -> Layout -> Art -> Lettering -> QC/Publish with automated continuity checks.","rubricVi":"Thế giới -> Cốt truyện -> Kịch bản -> Bố cục -> Vẽ -> Thoại -> QC/Xuất bản kèm kiểm nhất quán."},{"id":"L4-2","levelId":"L4","weightBps":450,"nameEn":"Frontier Rendering Quality & Model Choice","nameVi":"Chất lượng Render đỉnh cao & Đa mô hình","rubricEn":"Photorealistic/stylized frontier fidelity out of box, character consistency, style transfer & video.","rubricVi":"Chất lượng ảnh đỉnh cao sẵn dùng, giữ mặt nhân vật, chuyển phong cách và hỗ trợ video."},{"id":"L4-3","levelId":"L4","weightBps":450,"nameEn":"Brush Physics, Raster Layers & Inpainting","nameVi":"Vật lý cọ vẽ, Lớp Raster & Inpaint tay","rubricEn":"Pressure/tilt brush engines, blend modes, vector+raster masks, liquefy, pro painterly editing.","rubricVi":"Động cơ cọ lực nhấn/nghiêng, chế độ hòa trộn, mặt nạ vector+raster, chỉnh sửa họa sĩ."},{"id":"L4-4","levelId":"L4","weightBps":350,"nameEn":"3D Posing, Camera Rig & Lighting Reference","nameVi":"Tạo dáng 3D, Camera & Đèn tham chiếu","rubricEn":"VRM/STL/BVH import, 3D drawing dolls, paint-on-3D, camera lenses, shadow casting, depth/lineart guides.","rubricVi":"Nhập VRM/STL/BVH, búp bê 3D, vẽ lên 3D, ống kính camera, đổ bóng, xuất depth/lineart."},{"id":"L4-5","levelId":"L4","weightBps":350,"nameEn":"Speech Bubbles, Halftones & Typesetting","nameVi":"Bóng thoại, Halftone & Dàn trang chữ","rubricEn":"Editable vector balloons, manga screentones/halftones, panel gutters, CJK vertical text, safe zones.","rubricVi":"Bóng thoại vector chỉnh được, lưới halftone manga, rãnh khung, chữ dọc CJK, vùng an toàn."},{"id":"L5-1","levelId":"L5","weightBps":350,"nameEn":"Export Breadth (PDF/CBZ/PSD/Webtoon/AV)","nameVi":"Độ rộng xuất file (PDF/CBZ/PSD/Webtoon/AV)","rubricEn":"Print PDF/CMYK, EPUB, layered PSD/PSB, CBZ, sliced Webtoon, SVG, WAV/SRT/video teaser exports.","rubricVi":"PDF in ấn/CMYK, EPUB, PSD nhiều lớp, CBZ, cắt dọc Webtoon, SVG, WAV/SRT/video teaser."},{"id":"L5-2","levelId":"L5","weightBps":250,"nameEn":"Localization (VI/EN/JA/KO/ZH/CJK)","nameVi":"Đa ngôn ngữ (VI/EN/JA/KO/ZH/CJK)","rubricEn":"Localized UI plus multilingual comic lettering/translation pipeline covering Vietnamese diacritics & CJK.","rubricVi":"Giao diện đa ngôn ngữ kèm dịch & dàn chữ truyện tiếng Việt có dấu và CJK."},{"id":"L5-3","levelId":"L5","weightBps":300,"nameEn":"Mobile, iPad/Tablet Stylus & Web UX","nameVi":"Di động, Bút cảm ứng iPad/Tablet & UX Web","rubricEn":"Native iPad/Android apps, Apple Pencil/Wacom pressure, responsive browser UX, accessibility.","rubricVi":"App iPad/Android gốc, lực nhấn Apple Pencil/Wacom, giao diện web co giãn, hỗ trợ tiếp cận."},{"id":"L5-4","levelId":"L5","weightBps":250,"nameEn":"Team Collaboration, Review & Studio Ops","nameVi":"Cộng tác nhóm, Duyệt bài & Quản trị Studio","rubricEn":"Shared workspaces, comments/mentions, real-time co-editing, version rollback, RBAC & admin ops.","rubricVi":"Không gian nhóm, bình luận/@nhắc tên, đồng biên tập, khôi phục phiên bản, phân quyền RBAC."},{"id":"L5-5","levelId":"L5","weightBps":250,"nameEn":"Ecosystem, Asset Store, Community & Life","nameVi":"Hệ sinh thái, Kho tài nguyên & Độ bền sản phẩm","rubricEn":"Active development status, asset/node marketplace, tutorials, third-party integrations, longevity.","rubricVi":"Trạng thái phát triển sống động, kho brush/node, tài liệu, cộng đồng và độ bền lâu dài."}],"competitors":[{"id":"aikit-world-si","name":"AIKit-WORLD SI","vendor":"AI Kit LLC","category":"Pure-Alien WASM Comic Studio","status":"active","version":"v1.0.0 (b0ec4a2)","license":"Apache-2.0","pricingSummary":"$0 open-source / BYO Cloudflare R2 & local Metal","isSelf":true,"sources":["https://github.com/AIKitLLC/aikit-world-si","https://aikit-world-si.tony-6ab.workers.dev/","https://aikit-world-si.tony-6ab.workers.dev/.well-known/mcp/server-card.json","https://aikitllc.github.io/aikit-world-si/architecture.html","https://aikitllc.github.io/aikit-world-si/arcade/arcade-report.html"],"scores":{"L0-1":{"score":96,"rationale":"Apache-2.0 permissive core license in LICENSE with zero vendor lock-in; optional external GGUF/diffusion model weights carry separate licenses.","url":"https://github.com/AIKitLLC/aikit-world-si"},"L0-2":{"score":96,"rationale":"Free self-hosted core on browser/local/Cloudflare free tier; user pays only own R2 or optional external AI APIs.","url":"https://github.com/AIKitLLC/aikit-world-si"},"L0-3":{"score":91,"rationale":"No telemetry; browser localStorage/WASM/Metal run locally, though optional Cloudflare R2 sync stores data in user's bucket.","url":"https://aikitllc.github.io/aikit-world-si/llms.txt"},"L0-4":{"score":82,"rationale":"Magic-byte MIME checks, BiDi Trojan-Source guard, MAX_JSON_DEPTH=32, nosniff/no-referrer, secret scan; no SOC 2/ISO audit yet.","url":"https://aikitllc.github.io/aikit-world-si/llms.txt"},"L0-5":{"score":96,"rationale":"Full BYOK + curated uncensored/abliterated local GGUF/Metal 4 registry (Huihui-Qwen3/4, Dolphin3, DeepSeek-R1) in studio_admin_config.mjs.","url":"https://github.com/AIKitLLC/aikit-world-si"},"L1-1":{"score":97,"rationale":"11 Pure-Alien modules (20 entities each = 220, 0 cycles, 0 smells, ARCADE 0.8966), 14 zero-cross-import wasm/ops/*.aln leaves (13 in studio-ops + 1 in raster), plus two 0-import cloud leaves (studio_stage3d_math.mjs, studio_creation_flow.mjs).","url":"https://aikitllc.github.io/aikit-world-si/arcade/arcade-report.html"},"L1-2":{"score":95,"rationale":"Compiled with --caps none --strict-types --strict-c-abi; 0-import wasm32 kernels (comic-studio-ops ABI v3, 46 exports, fnv1a32 signed i32 fix) and traversal-guarded dynamic script loader.","url":"https://aikitllc.github.io/aikit-world-si/aikit-world-si.wasm"},"L1-3":{"score":92,"rationale":"Pure integer bps math, Castagnoli CRC32C ADBW v3 checkpoints, deterministic 14-bone pinhole 3D projection & HLC LWW.","url":"https://github.com/AIKitLLC/aikit-world-si"},"L1-4":{"score":92,"rationale":"world_test.aln (57 groups / 98 checks), ops_leaf_test.aln (60/60), pit_world_extra_test (34/34), pit_ops_extra_test (21/21), i18n (275/275 = 100%), R2 worker, uncensored policy, red-team & perf_budgets 1.2.0-wave3 strict.","url":"https://github.com/AIKitLLC/aikit-world-si"},"L1-5":{"score":88,"rationale":"alien-pit v2.0.0 executed on all 25/25 Pure-Alien modules (8,014 15-family scan sites, 1,336 fast mutants, 0 unviable): 56.14% -> 84.73% raw (90.63% eff; 18/25 at 100% eff; all 4 Wave 3 creative leaves 100% eff); 117 prior R4 gaps & formal proofs remain.","url":"https://github.com/AIKitLLC/aikit-world-si"},"L2-1":{"score":94,"rationale":"Core WASM 203,683 B, studio-ops 286,729 B (ABI v4, 60 exports, 13 linked leaves, +0/+0 pg), raster 386,187 B; site/runtimes/**/*.wasm = 2,649,685 B (2,853,368 B combined); studio_quick_create.{js,css} strictly lazy (0 B first paint), index.html shell +333 B.","url":"https://aikitllc.github.io/aikit-world-si/aikit-world-si.wasm"},"L2-2":{"score":92,"rationale":"Uncontended Round 2 + Wave 3: world_test p95 -22.1%, MCP tools/list p95 -66.5% (0.419 ms), stage3d import 3.20 ms (-97.2%), run_case_study_json p50 2.35 ms, deferred idle WASM + lazy quick-create drawer on Library view.","url":"https://aikit-world-si.tony-6ab.workers.dev/"},"L2-3":{"score":90,"rationale":"comic-studio-ops flat 9->24 pg across ABI v3->v4, comic-raster peak 85 pg, cloud.heapChurn -2.3% (386,408 B), 0 B churn across all 7 WASMs, 7.05/3.89 MiB native RSS; optional Candle WASMs peak 58.25+46.25 MiB & local LLMs need 8-48 GB RAM.","url":"https://aikitllc.github.io/aikit-world-si/llms.txt"},"L2-4":{"score":66,"rationale":"Optional local alien-candle Metal 4 bridge and WebGPU helper scripts exist, but lacks mature native CUDA/ROCm diffusion kernels.","url":"https://github.com/AIKitLLC/aikit-world-si"},"L2-5":{"score":94,"rationale":"Runs offline in browser via WASM + localStorage, on Cloudflare Workers edge, and as native compiled Alien binaries.","url":"https://aikit-world-si.tony-6ab.workers.dev/"},"L3-1":{"score":95,"rationale":"O(1) db.branch/branch-fork & branch-diff, 2x2 U1-U4/V1-V4 deterministic option grid, comic_recipe_graph.aln canonical JSON + 10-field remix diff + FNV-1a fingerprint, clone/remix & A-vs-B compare split-slider.","url":"https://aikitllc.github.io/aikit-world-si/llms.txt"},"L3-2":{"score":91,"rationale":"FastCDC cas/sha256/* media chunks, ADBW v3 CRC32C checkpoints, surgical Panel-4 single-layer inpaint reusing 75% sibling chunks.","url":"https://github.com/AIKitLLC/aikit-world-si"},"L3-3":{"score":90,"rationale":"Parallel 3-tier sync (In-Memory WASM, localStorage, Cloudflare R2) using 60-bit HLC LWW convergence; no live multi-cursor CRDT.","url":"https://aikitllc.github.io/aikit-world-si/llms.txt"},"L3-4":{"score":96,"rationale":"First-party stateless MCP 2026-07-28 server (/mcp/v2) with 23 tools, 6 prompts, resources, server-card.json, batch JSON-RPC & projection.","url":"https://aikit-world-si.tony-6ab.workers.dev/.well-known/mcp/server-card.json"},"L3-5":{"score":91,"rationale":"OpenAPI 3.1 control plane, ADX discovery, Stage-3D routes, plus 4 lazy bounded Wave 3 REST routes (/templates, /script-split, /recipe/remix, /quick-create w/ 400/405/413/415 guards) & local bob-alien bridge.","url":"https://aikitllc.github.io/aikit-world-si/llms.txt"},"L4-1":{"score":93,"rationale":"7-step comic pipeline w/ continuityBps/OODA gates, 1-click Quick Create drawer (zero blank screen, 6 starter genre/format templates), O(N) story-to-panel splitter, --cref/--sref/--seed/--chaos anchors & auto-reflow.","url":"https://aikitllc.github.io/aikit-world-si/llms.txt"},"L4-2":{"score":38,"rationale":"Built-in renderer outputs stylized deterministic SVG layers; photorealistic/frontier art requires external local/BYO diffusion backends.","url":"https://github.com/AIKitLLC/aikit-world-si"},"L4-3":{"score":46,"rationale":"Added lightweight Canvas/SVG PointerEvent pressure/tilt pad, comic_brush_stroke.aln stabilizer+taper, eraser/mask/[ ]/undo-redo, and 6-layer non-destructive comic_layer_stack.aln w/ blend & alpha-lock; still far below CSP EX/Krita/Photoshop GPU brush engines.","url":"https://github.com/AIKitLLC/aikit-world-si"},"L4-4":{"score":62,"rationale":"Deterministic 14-bone pinhole Stage-3D IR with 18-85mm lenses & 4 lighting presets, but lacks VRM/STL/BVH import or paint-on-3D.","url":"https://aikitllc.github.io/aikit-world-si/llms.txt"},"L4-5":{"score":75,"rationale":"Editable SVG speech bubbles, safe-zone guards, CJK/word wrap, comic_panel_templates.aln (6 layouts incl. 4-Koma/diagonal/splash + RTL Manga flip), speedlines/screentone toggle, snap-to-grid & Webtoon beat-pacing; lacks deep halftone brush library & tategaki.","url":"https://aikitllc.github.io/aikit-world-si/llms.txt"},"L5-1":{"score":74,"rationale":"Exports SVG, Webtoon HTML, PNG-in-CBZ, print PDF, SRT, WAV, WebM, 1-click portable full backup JSON, & PSD-ready layer manifest flags; lacks native binary PSD/PSB, EPUB & CMYK PDF/X-4.","url":"https://github.com/AIKitLLC/aikit-world-si"},"L5-2":{"score":84,"rationale":"100% VI/EN studio UI (verified by i18n_bilingual_test.mjs: 275/275) plus 4-locale bubbles (vi-VN, en-US, ja-JP, ko-KR); missing ZH/FR/ES/tategaki.","url":"https://github.com/AIKitLLC/aikit-world-si"},"L5-3":{"score":60,"rationale":"Responsive web UI w/ Cmd/Ctrl+K Command Palette, ? cheat sheet, PointerEvent pressure/tilt pad, 0-click resume draft & WCAG AA benchmarks (6.51-8.31:1); lacks native iPadOS/Android apps & Apple Pencil palm rejection.","url":"https://aikit-world-si.tony-6ab.workers.dev/"},"L5-4":{"score":56,"rationale":"Has Episode Library, Admin Console, Owner Approval Gate & LWW sync, but lacks live co-editing, @mention comments, RBAC or SSO.","url":"https://aikit-world-si.tony-6ab.workers.dev/"},"L5-5":{"score":22,"rationale":"Young v1.0.0 repository with small community, no public brush/asset marketplace, and limited third-party tutorial ecosystem.","url":"https://github.com/AIKitLLC/aikit-world-si"}}},{"id":"clip-studio-paint-ex","name":"Clip Studio Paint EX","vendor":"Celsys","category":"Pro Manga/Comic Desktop & Tablet","status":"active","version":"Ver. 4.0","license":"Proprietary (Perpetual + Update Pass / Sub)","pricingSummary":"$258 one-time EX perpetual (Ver. 4.0) or monthly/annual plan","isSelf":false,"sources":["https://www.clipstudio.net/en/","https://www.clipstudio.net/en/purchase/","https://www.clipstudio.net/en/lineup/","https://www.celsys.com/en/"],"scores":{"L0-1":{"score":52,"rationale":"Proprietary closed source, though desktop offers a $258 EX perpetual license rather than pure rental lock-in.","url":"https://www.clipstudio.net/en/purchase/"},"L0-2":{"score":62,"rationale":"Fair perpetual option ($258 new EX / $71.99 upgrade) without credit burn, though major versions/tablets require subscriptions or Update Pass.","url":"https://www.clipstudio.net/en/purchase/"},"L0-3":{"score":84,"rationale":"Offline desktop operation with local .clip files; Celsys explicitly states user artwork is not used to train external AI models.","url":"https://www.clipstudio.net/en/"},"L0-4":{"score":82,"rationale":"Mature commercial vendor with noise-pattern anti-scraping watermarks in Ver. 4.0 and moderated Clip Studio Assets.","url":"https://www.celsys.com/en/"},"L0-5":{"score":24,"rationale":"Celsys withdrew generative text-to-image plans and bans gen-AI assets on Clip Studio Assets; no BYOK/LLM model plugin pipeline.","url":"https://www.clipstudio.net/en/"},"L1-1":{"score":68,"rationale":"Mature monolithic native C++ application with stable plugins/extensions but closed internal architecture and no public leaf graph.","url":"https://www.clipstudio.net/en/"},"L1-2":{"score":66,"rationale":"Native compiled desktop/iPad binary with sandboxed mobile builds, not a formally capability-isolated WASM/type-verified kernel.","url":"https://www.clipstudio.net/en/lineup/"},"L1-3":{"score":74,"rationale":"Deterministic brush strokes, vector layers, 3D pose rigs, and print rendering across Windows/macOS/iPad.","url":"https://www.clipstudio.net/en/"},"L1-4":{"score":62,"rationale":"Commercial QA and long release history, though no public CI suite, OpenAPI contract, or adversarial red-team test suite.","url":"https://www.celsys.com/en/"},"L1-5":{"score":35,"rationale":"No public mutation testing, formal architecture scorecard, or machine-verifiable specification gates.","url":"https://www.celsys.com/en/"},"L2-1":{"score":42,"rationale":"Full desktop installer plus materials spans multiple GBs (far heavier than browser WASM kernels).","url":"https://www.clipstudio.net/en/lineup/"},"L2-2":{"score":58,"rationale":"Native C++ launches in a few seconds on modern SSD laptops/iPads, faster than Python AI stacks but slower than WASM edge.","url":"https://www.clipstudio.net/en/lineup/"},"L2-3":{"score":64,"rationale":"Efficient native CPU/RAM handling on 8-16 GB machines without demanding dedicated NVIDIA VRAM.","url":"https://www.clipstudio.net/en/lineup/"},"L2-4":{"score":68,"rationale":"GPU-accelerated canvas/3D viewport on desktop and Metal/iPadOS, without generative AI CUDA/tensor inference engines.","url":"https://www.clipstudio.net/en/"},"L2-5":{"score":52,"rationale":"Strong offline desktop/tablet support, but zero browser WASM runtime or serverless edge worker execution.","url":"https://www.clipstudio.net/en/lineup/"},"L3-1":{"score":45,"rationale":"Layer comps, undo history and multi-page management exist, but no O(1) multi-option DAG branching or structured branch diffing.","url":"https://www.clipstudio.net/en/"},"L3-2":{"score":62,"rationale":"Non-destructive vector layers, masks, smart smoothing, and timelapse history, without content-addressed CAS chunk deduplication.","url":"https://www.clipstudio.net/en/"},"L3-3":{"score":65,"rationale":"Clip Studio Cloud syncs projects across desktop/iPad/phone, but lacks deterministic multi-tier LWW/CRDT or BYO object store.","url":"https://www.clipstudio.net/en/"},"L3-4":{"score":10,"rationale":"No official MCP server, stateless agent discovery card, or structured JSON-RPC comic-building tool API.","url":"https://www.clipstudio.net/en/"},"L3-5":{"score":28,"rationale":"Limited Lua/script actions and batch export presets; no public REST API or headless CLI generation pipeline.","url":"https://www.clipstudio.net/en/lineup/"},"L4-1":{"score":74,"rationale":"Best-in-class multi-page manga/webtoon manuscript production, story editor, and print prep, though zero automated AI script-to-panel QC.","url":"https://www.clipstudio.net/en/lineup/"},"L4-2":{"score":32,"rationale":"Only utility ML (auto-coloring hints, line extraction, smoothing); no generative text-to-image or frontier model rendering.","url":"https://www.clipstudio.net/en/"},"L4-3":{"score":99,"rationale":"Gold-standard natural-media brushes, vector line editing, stabilizer, Puppet Warp (Ver. 4.0), liquefy, masks, and layer blending.","url":"https://www.celsys.com/en/"},"L4-4":{"score":97,"rationale":"Industry leader: VRM/STL/BVH import (Ver. 4.0), direct paint-on-3D models, hierarchical linking, 3D shadows, and hand-pose scanner.","url":"https://www.celsys.com/en/"},"L4-5":{"score":98,"rationale":"Unmatched vector speech balloons, curved/tail editing, Japanese tategaki vertical text, live screentones/halftones, and panel borders.","url":"https://www.clipstudio.net/en/"},"L5-1":{"score":96,"rationale":"Multi-page PDF, EPUB, editable PSD/PSB, Webtoon canvas slicing, PNG/TIFF/CMYK prep, animation exports; lacks built-in WAV/SRT AI.","url":"https://www.clipstudio.net/en/lineup/"},"L5-2":{"score":86,"rationale":"Native UI in EN/JA/KO/ZH-Hans/ZH-Hant/FR/ES/DE/TH/ID/PT-BR plus full Unicode typing for Vietnamese; no native VI UI localization.","url":"https://www.clipstudio.net/en/"},"L5-3":{"score":96,"rationale":"Best-in-class native iPad, Android, Chromebook, iPhone, Windows, and macOS apps with Apple Pencil tilt/pressure & palm rejection.","url":"https://www.clipstudio.net/en/lineup/"},"L5-4":{"score":72,"rationale":"EX teamwork file check-in/out over cloud for multi-artist manga studios; lacks live browser co-editing or agentic review gates.","url":"https://www.clipstudio.net/en/lineup/"},"L5-5":{"score":98,"rationale":"Massive Clip Studio Assets library, global manga/webtoon studio standard, decades of vendor longevity and community tutorials.","url":"https://www.celsys.com/en/"}}},{"id":"adobe-photoshop-firefly","name":"Adobe Photoshop + Firefly","vendor":"Adobe Inc.","category":"Enterprise Raster/GenAI Suite","status":"active","version":"2025/2026 CC","license":"Proprietary Subscription (ETLA for API)","pricingSummary":"$22.99/mo single app ($69.99 CC Pro); API metered via Enterprise","isSelf":false,"sources":["https://www.adobe.com/products/photoshop.html","https://developer.adobe.com/photoshop/","https://helpx.adobe.com/firefly/using/generative-credits-faq.html","https://contentauthenticity.org/"],"scores":{"L0-1":{"score":22,"rationale":"Strict closed-source subscription with early-termination fees; zero perpetual license or source access for Photoshop.","url":"https://www.adobe.com/products/photoshop.html"},"L0-2":{"score":28,"rationale":"High recurring cost ($22.99-$69.99/mo) plus Firefly credit tiers ($9.99-$199.99/mo) and separate Enterprise API contracts.","url":"https://helpx.adobe.com/firefly/using/generative-credits-faq.html"},"L0-3":{"score":50,"rationale":"Desktop supports local PSDs, yet Generative Fill/Expand and Photoshop Web require Adobe cloud connectivity and account login.","url":"https://www.adobe.com/products/photoshop.html"},"L0-4":{"score":94,"rationale":"Industry-leading C2PA Content Credentials provenance, SOC 2/enterprise compliance, and Firefly commercial IP indemnification.","url":"https://contentauthenticity.org/"},"L0-5":{"score":30,"rationale":"Curated Firefly safety filters and licensed training corpus; no uncensored local weights or open BYOK self-hosted models.","url":"https://helpx.adobe.com/firefly/using/generative-credits-faq.html"},"L1-1":{"score":64,"rationale":"Decades-old massive native codebase layered with UXP plugins, cloud microservices, and Firefly Services APIs.","url":"https://developer.adobe.com/photoshop/"},"L1-2":{"score":64,"rationale":"Hardened desktop/web Wasm sandboxed app and enterprise IAM, though closed C++/JS plugin surface lacks static proof visibility.","url":"https://developer.adobe.com/photoshop/"},"L1-3":{"score":60,"rationale":"Deterministic raster compositing and color spaces, whereas cloud Firefly generation is non-deterministic across model updates.","url":"https://developer.adobe.com/photoshop/"},"L1-4":{"score":68,"rationale":"Enterprise release testing and OpenAPI specs on developer.adobe.com/photoshop, without public CI or mutation reports.","url":"https://developer.adobe.com/photoshop/"},"L1-5":{"score":36,"rationale":"No publicly verifiable mutation testing coverage or machine-enforced open architectural balance spec.","url":"https://developer.adobe.com/photoshop/"},"L2-1":{"score":24,"rationale":"Desktop install requires multiple GBs plus Creative Cloud daemon; Photoshop Web still needs heavy multi-MB runtime & cache.","url":"https://www.adobe.com/products/photoshop.html"},"L2-2":{"score":42,"rationale":"Creative Cloud background services and plugin init take several seconds on cold launch compared to KB-scale WASM.","url":"https://www.adobe.com/products/photoshop.html"},"L2-3":{"score":42,"rationale":"Photoshop Web recommends 8 GB+ RAM minimum and desktop/smart-object workflows routinely consume 8-32 GB RAM.","url":"https://www.adobe.com/products/photoshop.html"},"L2-4":{"score":84,"rationale":"Strong Metal/DirectX/GPU canvas acceleration plus hyperscale Adobe cloud GPUs for Firefly inference (not local open weights).","url":"https://www.adobe.com/products/photoshop.html"},"L2-5":{"score":50,"rationale":"Photoshop runs offline for classic editing and has a Web edition, but GenAI fails offline and cannot run on edge workers.","url":"https://www.adobe.com/products/photoshop.html"},"L3-1":{"score":44,"rationale":"History states, Layer Comps, and non-destructive adjustments exist, but no O(1) comic multi-option DAG or branch diffing.","url":"https://www.adobe.com/products/photoshop.html"},"L3-2":{"score":76,"rationale":"Smart Objects, Generative Fill variations, adjustment masks, and C2PA edit manifests provide strong asset lineage.","url":"https://contentauthenticity.org/"},"L3-3":{"score":74,"rationale":"Creative Cloud Documents syncs across desktop/iPad/Web with version history, though proprietary rather than BYO R2/LWW.","url":"https://www.adobe.com/products/photoshop.html"},"L3-4":{"score":62,"rationale":"Official Adobe remote MCP connectors for conversational Firefly/editing plus open-source community UXP MCP bridges; not stateless edge.","url":"https://developer.adobe.com/photoshop/"},"L3-5":{"score":80,"rationale":"Enterprise Photoshop API v2 & Firefly Services REST endpoints automate layers, masks, and actions (billed via ETLA).","url":"https://developer.adobe.com/photoshop/"},"L4-1":{"score":42,"rationale":"No native comic Bible/Arc/7-stage episode wizard, panel reading-order QC, or automated multi-panel continuity scoring.","url":"https://www.adobe.com/products/photoshop.html"},"L4-2":{"score":90,"rationale":"Commercial-safe Firefly Generative Fill/Expand and partner models deliver high photorealistic compositing quality.","url":"https://helpx.adobe.com/firefly/using/generative-credits-faq.html"},"L4-3":{"score":98,"rationale":"Industry benchmark for raster editing, masking, selection AI, blend modes, liquefy, healing, color grading, and Smart Objects.","url":"https://www.adobe.com/products/photoshop.html"},"L4-4":{"score":38,"rationale":"Legacy 3D features were deprecated in favor of Substance 3D; no integrated manga VRM posing doll or paint-on-3D comic rig.","url":"https://www.adobe.com/products/photoshop.html"},"L4-5":{"score":68,"rationale":"Best typography engine and vector paths, yet lacks native comic speech-bubble tail tools, manga panel cutters, or webtoon slicing.","url":"https://www.adobe.com/products/photoshop.html"},"L5-1":{"score":88,"rationale":"Gold-standard PSD/PSB, CMYK/ICC PDF/X print, TIFF, SVG, PNG, WebP, video timeline; lacks native CBZ/Webtoon slicer/EPUB comics.","url":"https://www.adobe.com/products/photoshop.html"},"L5-2":{"score":88,"rationale":"Localized UI across 25+ languages including CJK and complex OpenType CJK/VI shaping; no built-in comic translation pipeline.","url":"https://www.adobe.com/products/photoshop.html"},"L5-3":{"score":84,"rationale":"Native desktop, polished iPad app with Apple Pencil, and desktop Web edition (limited mobile web editing).","url":"https://www.adobe.com/products/photoshop.html"},"L5-4":{"score":82,"rationale":"Cloud Comments, Share for Review, Creative Cloud Libraries, Frame.io integration, and enterprise SSO/admin console.","url":"https://www.adobe.com/products/photoshop.html"},"L5-5":{"score":99,"rationale":"Unrivaled creative ecosystem, plugin marketplace, global studio hiring standard, and decades of commercial longevity.","url":"https://www.adobe.com/products/photoshop.html"}}},{"id":"comfyui","name":"ComfyUI","vendor":"Comfy Org","category":"Open-Source Node Diffusion Engine","status":"active","version":"2026 Core + Comfy Cloud","license":"GPL-3.0 (comfy-mcp: AGPL-3.0 / Commercial)","pricingSummary":"$0 self-hosted GPL-3.0; Comfy Cloud from ~$20/mo","isSelf":false,"sources":["https://github.com/Comfy-Org/ComfyUI","https://docs.comfy.org/","https://www.comfy.org/cloud","https://github.com/Comfy-Org/comfy-mcp"],"scores":{"L0-1":{"score":80,"rationale":"Core ComfyUI is GPL-3.0 copyleft; official comfy-mcp is dual-licensed AGPL-3.0 or commercial; model weights vary individually.","url":"https://github.com/Comfy-Org/ComfyUI"},"L0-2":{"score":90,"rationale":"100% free locally on own GPU with zero watermarks; optional Comfy Cloud plans start around $20/mo with credits.","url":"https://www.comfy.org/cloud"},"L0-3":{"score":92,"rationale":"Local-first execution keeps prompts, workflows, and generated images completely off external servers when self-hosted.","url":"https://github.com/Comfy-Org/ComfyUI"},"L0-4":{"score":48,"rationale":"Arbitrary community Python custom nodes create significant supply-chain risk despite ComfyUI Manager pinning and isolation.","url":"https://github.com/Comfy-Org/ComfyUI"},"L0-5":{"score":98,"rationale":"Maximum freedom: runs Flux, SDXL, Wan, Qwen, LoRAs, ControlNets, custom checkpoints, and uncensored local weights natively.","url":"https://docs.comfy.org/"},"L1-1":{"score":72,"rationale":"Modular node-graph engine cleanly decouples backend server from frontend, though thousands of custom nodes vary widely in quality.","url":"https://github.com/Comfy-Org/ComfyUI"},"L1-2":{"score":34,"rationale":"Dynamic Python runtime executing untrusted third-party custom node code with full host filesystem/network privileges.","url":"https://github.com/Comfy-Org/ComfyUI"},"L1-3":{"score":84,"rationale":"Explicit integer seeds, pinned sampler settings, and serialized workflow_api.json enable strong pipeline reproducibility.","url":"https://docs.comfy.org/"},"L1-4":{"score":62,"rationale":"Active GitHub CI and node validation tests, though custom node compatibility breaks frequently and lacks red-team comic contracts.","url":"https://github.com/Comfy-Org/ComfyUI"},"L1-5":{"score":34,"rationale":"No mutation testing coverage gates or formal balanced architecture spec governing the ecosystem.","url":"https://github.com/Comfy-Org/ComfyUI"},"L2-1":{"score":22,"rationale":"Portable Python + PyTorch + CUDA build plus diffusion checkpoints easily spans 10-50+ GB on disk.","url":"https://docs.comfy.org/"},"L2-2":{"score":30,"rationale":"Cold Python/PyTorch init and loading multi-GB safetensors models take multiple seconds to tens of seconds.","url":"https://docs.comfy.org/"},"L2-3":{"score":46,"rationale":"Smart low-VRAM offloading and FP8/INT8 quantization help, yet flagship Flux/video graphs still demand 8-24+ GB VRAM/RAM.","url":"https://docs.comfy.org/"},"L2-4":{"score":96,"rationale":"Best-in-class GPU support: NVIDIA CUDA, AMD ROCm, FP8/INT8 quantization, and Metal/MPS (with optimized community kernels).","url":"https://docs.comfy.org/"},"L2-5":{"score":54,"rationale":"Runs completely offline on local GPU workstations, plus Comfy Cloud in browser; cannot run inside edge Workers or raw WASM.","url":"https://www.comfy.org/cloud"},"L3-1":{"score":88,"rationale":"Pure node-graph DAG allows arbitrary branching, subgraphs, seed sweeps, and JSON workflow sharing/versioning.","url":"https://docs.comfy.org/"},"L3-2":{"score":76,"rationale":"Embedded PNG workflow metadata and node-level caching preserve exact lineage, though no native CAS chunked comic layers.","url":"https://docs.comfy.org/"},"L3-3":{"score":36,"rationale":"No built-in multi-tier RAM + localStorage + R2 LWW/CRDT sync; users manually copy JSON files or sync cloud drives.","url":"https://docs.comfy.org/"},"L3-4":{"score":82,"rationale":"Official Comfy Org comfy-mcp connects Claude/ChatGPT/agents to inspect, mutate, and run workflows locally or on Comfy Cloud.","url":"https://github.com/Comfy-Org/comfy-mcp"},"L3-5":{"score":95,"rationale":"Headless HTTP /prompt + WebSocket server, workflow_api.json, comfy-cli, and massive API integration ecosystem.","url":"https://docs.comfy.org/"},"L4-1":{"score":44,"rationale":"Can wire custom comic pipelines manually via nodes, but ships no built-in 7-stage comic Bible/Script/Bubble/Continuity QC studio.","url":"https://docs.comfy.org/"},"L4-2":{"score":98,"rationale":"Unmatched frontier ecosystem spanning Flux, SDXL, ControlNet, IP-Adapter, LoRA, Wan/video, audio, and 3D pipelines.","url":"https://docs.comfy.org/"},"L4-3":{"score":50,"rationale":"Supports mask editor and inpaint/outpaint nodes, yet lacks real painterly brush physics, layer blending, and tablet drawing.","url":"https://docs.comfy.org/"},"L4-4":{"score":60,"rationale":"Strong ControlNet Depth/OpenPose/Canny/3D-node extensions, without an interactive manga VRM doll or paint-on-3D viewport.","url":"https://docs.comfy.org/"},"L4-5":{"score":28,"rationale":"No native comic speech-bubble vector editor, halftone screentones, page gutter layout tools, or CJK tategaki typesetting.","url":"https://docs.comfy.org/"},"L5-1":{"score":54,"rationale":"Outputs PNG/JPEG/WebP/video/GLB via nodes; requires community nodes or external apps for multi-page PDF, CBZ, PSD, or Webtoon.","url":"https://docs.comfy.org/"},"L5-2":{"score":52,"rationale":"Multilingual UI packs exist via community extensions; no built-in comic dialogue translation or VI/CJK typesetting pipeline.","url":"https://docs.comfy.org/"},"L5-3":{"score":34,"rationale":"Desktop/browser node canvas is poor on 390px phones and tablets; zero Apple Pencil/stylus native painting UX.","url":"https://www.comfy.org/cloud"},"L5-4":{"score":44,"rationale":"Enterprise/Comfy Cloud offers hosted seats, but self-hosted open source lacks built-in comic studio approvals or RBAC comments.","url":"https://www.comfy.org/cloud"},"L5-5":{"score":94,"rationale":"Explosive open-source community, thousands of custom nodes, rapid day-0 support for every new open image/video model.","url":"https://github.com/Comfy-Org/ComfyUI"}}},{"id":"invokeai","name":"InvokeAI","vendor":"InvokeAI Community","category":"Open-Source Layered AI Studio","status":"active","version":"Community OSS (Apache-2.0)","license":"Apache-2.0","pricingSummary":"$0 self-hosted (commercial cloud shut down post-Adobe acq.)","isSelf":false,"sources":["https://github.com/invoke-ai/InvokeAI","https://invoke.ai/"],"scores":{"L0-1":{"score":96,"rationale":"Permissive Apache-2.0 core license with zero copyleft requirements; third-party model weights (FLUX/SDXL) carry separate licenses.","url":"https://github.com/invoke-ai/InvokeAI"},"L0-2":{"score":92,"rationale":"Completely free self-hosted app ($0) with no watermarks or subscription paywalls; user provides local GPU or compute.","url":"https://invoke.ai/"},"L0-3":{"score":93,"rationale":"Designed local-first for Windows/macOS/Linux keeping prompts, boards, and assets completely private on local hardware.","url":"https://invoke.ai/"},"L0-4":{"score":70,"rationale":"Cleaner curated node graph than arbitrary pip custom nodes, reducing supply-chain exposure; no enterprise SOC 2 audit.","url":"https://github.com/invoke-ai/InvokeAI"},"L0-5":{"score":94,"rationale":"Runs open-weight FLUX, SDXL, LoRAs, ControlNets, and IP-Adapters locally with full user model control.","url":"https://github.com/invoke-ai/InvokeAI"},"L1-1":{"score":78,"rationale":"Well-structured Python backend + React/TypeScript frontend + typed node graph architecture, cleaner than typical OSS UIs.","url":"https://github.com/invoke-ai/InvokeAI"},"L1-2":{"score":58,"rationale":"Typed graph schemas and Pydantic validation, though still relies on host Python/PyTorch execution rather than WASM sandbox.","url":"https://github.com/invoke-ai/InvokeAI"},"L1-3":{"score":80,"rationale":"Reproducible seed/workflow metadata saved with every canvas/gallery output across local sessions.","url":"https://invoke.ai/"},"L1-4":{"score":70,"rationale":"Maintained pytest/Vitest CI and REST schema docs on GitHub, without adversarial comic security or red-team contract suites.","url":"https://github.com/invoke-ai/InvokeAI"},"L1-5":{"score":36,"rationale":"No automated mutation testing suite or enforced formal architecture balance specification.","url":"https://github.com/invoke-ai/InvokeAI"},"L2-1":{"score":26,"rationale":"Requires multi-GB Python/PyTorch environment plus downloaded diffusion model checkpoints (10+ GB typical).","url":"https://github.com/invoke-ai/InvokeAI"},"L2-2":{"score":34,"rationale":"Server/torch cold startup and checkpoint loading take several seconds before first generation.","url":"https://invoke.ai/"},"L2-3":{"score":52,"rationale":"Good VRAM management and model caching, yet FLUX/SDXL canvas compositing still needs 8-16+ GB RAM/VRAM.","url":"https://github.com/invoke-ai/InvokeAI"},"L2-4":{"score":88,"rationale":"Native NVIDIA CUDA and strong Apple Silicon Metal (M1-M4) acceleration for local generation.","url":"https://invoke.ai/"},"L2-5":{"score":50,"rationale":"Runs fully offline on local hardware with web UI served on localhost; no browser WASM or serverless edge execution.","url":"https://invoke.ai/"},"L3-1":{"score":78,"rationale":"Visual node-based Workflow Editor builds branching graphs and exposes custom UI inputs, though not O(1) comic script forks.","url":"https://invoke.ai/"},"L3-2":{"score":80,"rationale":"Non-destructive Unified Canvas layers, masks, reference boards, and generation metadata recall preserve clear lineage.","url":"https://invoke.ai/"},"L3-3":{"score":34,"rationale":"Local SQLite/asset gallery only; no built-in multi-tier RAM + localStorage + R2 LWW/CRDT sync.","url":"https://github.com/invoke-ai/InvokeAI"},"L3-4":{"score":26,"rationale":"No official first-party stateless MCP server or discovery card; relies on community wrappers over REST API.","url":"https://github.com/invoke-ai/InvokeAI"},"L3-5":{"score":82,"rationale":"Clean documented REST API and visual workflow JSON export allow pipeline automation and external app integration.","url":"https://github.com/invoke-ai/InvokeAI"},"L4-1":{"score":40,"rationale":"Strong single-image/panel studio but no native 7-stage comic Bible, episode arc, script breakdown, or continuity QC.","url":"https://invoke.ai/"},"L4-2":{"score":88,"rationale":"Supports FLUX, SDXL, ControlNet, IP-Adapter, regional prompting, and upscaling with strong visual fidelity.","url":"https://invoke.ai/"},"L4-3":{"score":78,"rationale":"Standout Unified Canvas with non-destructive raster layers, transparency, masking, inpainting, outpainting, and compositing.","url":"https://invoke.ai/"},"L4-4":{"score":50,"rationale":"ControlNet depth/pose conditioning supported, yet lacks an interactive 3D character rig or paint-on-3D viewport.","url":"https://invoke.ai/"},"L4-5":{"score":28,"rationale":"No dedicated speech-bubble vector lettering, halftone screentones, manga panel splitting, or vertical webtoon strips.","url":"https://invoke.ai/"},"L5-1":{"score":46,"rationale":"Exports raster PNG/gallery assets; lacks native multi-page PDF, CBZ, EPUB, layered PSD, SVG bubbles, or WAV/video.","url":"https://invoke.ai/"},"L5-2":{"score":48,"rationale":"UI localization exists in select languages; no native comic dialogue translation pipeline or CJK tategaki typesetting.","url":"https://github.com/invoke-ai/InvokeAI"},"L5-3":{"score":40,"rationale":"Desktop browser canvas; weak mobile/390px UX and no native iPadOS Apple Pencil application.","url":"https://invoke.ai/"},"L5-4":{"score":38,"rationale":"Commercial cloud/team platform wound down after Adobe acquisition; community edition is single-user local.","url":"https://invoke.ai/"},"L5-5":{"score":72,"rationale":"Well-regarded Apache-2.0 codebase with active OSS community, though uncertain long-term corporate backing post-acquisition.","url":"https://github.com/invoke-ai/InvokeAI"}}},{"id":"krita-ai-diffusion","name":"Krita + Krita AI Diffusion","vendor":"Krita Foundation + Acly","category":"OSS Painting + ComfyUI AI Plugin","status":"active","version":"Krita 5/6 + Plugin 1.x/2.x","license":"GPL-3.0 (plugin + core)","pricingSummary":"$0 local free; optional prepaid Interstice.cloud tokens","isSelf":false,"sources":["https://krita.org/","https://github.com/Acly/krita-ai-diffusion","https://kritaaidiffusion.com/","https://www.interstice.cloud/"],"scores":{"L0-1":{"score":88,"rationale":"Both Krita and Acly's AI Diffusion plugin are open-source GPL-3.0; completely free for commercial comic/art production.","url":"https://github.com/Acly/krita-ai-diffusion"},"L0-2":{"score":96,"rationale":"Zero mandatory subscriptions, zero watermarks, $0 local execution; optional Interstice.cloud uses prepaid packs only.","url":"https://www.interstice.cloud/"},"L0-3":{"score":93,"rationale":"Fully offline/local-first with managed local ComfyUI backend; no telemetry or forced cloud uploads.","url":"https://kritaaidiffusion.com/"},"L0-4":{"score":68,"rationale":"Mature Krita C++ codebase + curated plugin node list reduces risk vs arbitrary ComfyUI packs, though Python backend still runs on host.","url":"https://github.com/Acly/krita-ai-diffusion"},"L0-5":{"score":94,"rationale":"Supports local SDXL/Flux/ControlNet/IP-Adapter weights, custom ComfyUI servers, and unrestricted artist-controlled prompting.","url":"https://github.com/Acly/krita-ai-diffusion"},"L1-1":{"score":76,"rationale":"Clean plugin docker architecture bridging Krita's mature C++ layer engine with a headless ComfyUI backend.","url":"https://github.com/Acly/krita-ai-diffusion"},"L1-2":{"score":48,"rationale":"C++ core + Python plugin/ComfyUI subprocess with no WASM capability sandbox or strict cross-boundary proof.","url":"https://github.com/Acly/krita-ai-diffusion"},"L1-3":{"score":74,"rationale":"Seed-reproducible region generation and deterministic raster compositing; slight variance across custom ComfyUI node versions.","url":"https://github.com/Acly/krita-ai-diffusion"},"L1-4":{"score":72,"rationale":"Automated pytest/GitHub tests for plugin workflows and Krita's multi-decade regression/unit suite.","url":"https://github.com/Acly/krita-ai-diffusion"},"L1-5":{"score":36,"rationale":"No mutation testing coverage gates or machine-verified balanced architecture scorecard.","url":"https://krita.org/"},"L2-1":{"score":26,"rationale":"Krita (~hundreds MB) plus managed ComfyUI Python/PyTorch + diffusion weights spans 10-30+ GB.","url":"https://github.com/Acly/krita-ai-diffusion"},"L2-2":{"score":42,"rationale":"Krita opens quickly locally, while starting the managed ComfyUI AI backend takes several seconds.","url":"https://kritaaidiffusion.com/"},"L2-3":{"score":50,"rationale":"Krita painting runs smoothly on modest RAM, though local AI generation still requires 6-16+ GB VRAM/RAM (or Interstice cloud).","url":"https://www.interstice.cloud/"},"L2-4":{"score":82,"rationale":"OpenGL/canvas acceleration in Krita plus ComfyUI backend CUDA/ROCm/MPS acceleration for AI layers.","url":"https://krita.org/"},"L2-5":{"score":56,"rationale":"100% offline desktop workflow (Windows/macOS/Linux) plus optional cloud endpoint; no browser WASM or edge Worker.","url":"https://krita.org/"},"L3-1":{"score":56,"rationale":"Non-destructive layers, live painting iterations, and undo history, but no O(1) comic multi-option DAG or branch diffing.","url":"https://kritaaidiffusion.com/"},"L3-2":{"score":76,"rationale":"Separate generated layers, selection masks, control layers, and region prompts preserve clean manual edit lineage.","url":"https://github.com/Acly/krita-ai-diffusion"},"L3-3":{"score":32,"rationale":"Saves local .kra/.psd files only; no built-in multi-tier RAM + localStorage + cloud LWW/CRDT sync.","url":"https://krita.org/"},"L3-4":{"score":16,"rationale":"No official MCP server or stateless agent discovery protocol for driving Krita AI Diffusion remotely.","url":"https://github.com/Acly/krita-ai-diffusion"},"L3-5":{"score":64,"rationale":"Python scripting API inside Krita plus ComfyUI custom backend connectivity; no turnkey stateless comic REST API.","url":"https://krita.org/"},"L4-1":{"score":58,"rationale":"Supports comic page templates and iterative AI/manual painting, yet lacks 7-stage Bible/Arc/Script/Continuity QC automation.","url":"https://krita.org/"},"L4-2":{"score":90,"rationale":"Direct Flux/SDXL/ControlNet/IP-Adapter/live-painting quality powered by ComfyUI right inside a pro painting canvas.","url":"https://kritaaidiffusion.com/"},"L4-3":{"score":95,"rationale":"Outstanding open-source natural-media brush engine, stabilizer, masks, blend modes, and seamless AI inpaint/outpaint layers.","url":"https://krita.org/"},"L4-4":{"score":52,"rationale":"Supports ControlNet pose/depth/scribble/lineart reference layers, without an interactive VRM 3D mannequin inside Krita.","url":"https://github.com/Acly/krita-ai-diffusion"},"L4-5":{"score":78,"rationale":"Vector speech bubbles, panel layouts, halftone filters/screentones, and Unicode/CJK text engine (less refined than CSP EX).","url":"https://krita.org/"},"L5-1":{"score":82,"rationale":"Strong layered PSD round-tripping, multi-page PDF import/export, PNG/TIFF/CMYK, KRA, and animation exports; no native CBZ/EPUB.","url":"https://krita.org/"},"L5-2":{"score":76,"rationale":"Full CJK localization and Unicode text properties (including vertical adjustments); lacks automated VI/JA/KO comic translation.","url":"https://krita.org/"},"L5-3":{"score":64,"rationale":"Excellent Wacom/Huion/XP-Pen/Surface pressure+tilt and Android/ChromeOS builds, but NO official Apple iPadOS app.","url":"https://krita.org/"},"L5-4":{"score":30,"rationale":"Single-artist desktop software with zero native team comments, approval gates, shared workspaces, or cloud RBAC.","url":"https://krita.org/"},"L5-5":{"score":88,"rationale":"Beloved FOSS painting community, active Krita Foundation + Acly maintenance, and full ComfyUI ecosystem interoperability.","url":"https://github.com/Acly/krita-ai-diffusion"}}},{"id":"midjourney-web","name":"Midjourney (Web + Editor)","vendor":"Midjourney, Inc.","category":"Proprietary Frontier Image Gen","status":"active","version":"Web Editor / Edit Model","license":"Proprietary SaaS ($1M rev tier rule)","pricingSummary":"$10 Basic / $30 Standard / $60 Pro / $120 Mega monthly","isSelf":false,"sources":["https://www.midjourney.com/","https://docs.midjourney.com/"],"scores":{"L0-1":{"score":26,"rationale":"Closed proprietary SaaS; companies over $1M gross annual revenue must buy Pro/Mega plans for commercial rights.","url":"https://docs.midjourney.com/"},"L0-2":{"score":40,"rationale":"No permanent free tier; $10/mo Basic lacks Relax mode, $30-$120/mo required for heavy volume and privacy.","url":"https://docs.midjourney.com/"},"L0-3":{"score":30,"rationale":"Cloud-only; Basic ($10) and Standard ($30) generations are PUBLIC by default—Stealth Mode costs $60+/mo (Pro/Mega).","url":"https://docs.midjourney.com/"},"L0-4":{"score":62,"rationale":"Closed platform with automated moderation and account security, but zero public security spec, C2PA local control, or BYO vault.","url":"https://www.midjourney.com/"},"L0-5":{"score":28,"rationale":"Strict content moderation filter, single closed vendor model family, no BYOK, no custom LoRA/open-weight imports.","url":"https://docs.midjourney.com/"},"L1-1":{"score":44,"rationale":"Closed proprietary web app and Discord bot with no inspectable modularity or third-party extension architecture.","url":"https://www.midjourney.com/"},"L1-2":{"score":52,"rationale":"Cloud-hosted web UI insulates local devices, though zero user-verifiable type-safe or sandboxed compute claims.","url":"https://www.midjourney.com/"},"L1-3":{"score":42,"rationale":"Model updates alter outputs over time despite seed parameters; non-deterministic cloud sampling.","url":"https://docs.midjourney.com/"},"L1-4":{"score":38,"rationale":"No public test suite, OpenAPI contract, or verifiable adversarial/red-team test reporting.","url":"https://docs.midjourney.com/"},"L1-5":{"score":20,"rationale":"No public mutation testing, formal architecture verification, or machine-readable governance spec.","url":"https://docs.midjourney.com/"},"L2-1":{"score":78,"rationale":"Zero desktop install via browser web app (tiny client payload relative to multi-GB local diffusion tools).","url":"https://www.midjourney.com/"},"L2-2":{"score":68,"rationale":"Web app opens quickly, though GPU generation queues (especially Relax mode) add variable seconds-to-minutes latency.","url":"https://docs.midjourney.com/"},"L2-3":{"score":84,"rationale":"Offloads 100% of GPU/VRAM load to Midjourney's cloud; runs effortlessly on thin laptops and mobile browsers.","url":"https://www.midjourney.com/"},"L2-4":{"score":86,"rationale":"Backed by massive proprietary cloud GPU clusters delivering fast frontier diffusion, though zero local Metal/WebGPU.","url":"https://www.midjourney.com/"},"L2-5":{"score":12,"rationale":"Zero offline execution, zero local WASM runtime, zero self-hostable or edge worker deployment.","url":"https://docs.midjourney.com/"},"L3-1":{"score":48,"rationale":"Supports grid variations, remix, and Organize folders, but no structured comic multi-option DAG or branch diffing.","url":"https://docs.midjourney.com/"},"L3-2":{"score":52,"rationale":"Prompt/image history, Character/Style/Omni Reference, and Vary Region edits, but no layered CAS comic assets.","url":"https://docs.midjourney.com/"},"L3-3":{"score":50,"rationale":"Cloud-synced personal gallery across web and Discord, with no offline LWW/CRDT or user-owned object storage.","url":"https://www.midjourney.com/"},"L3-4":{"score":6,"rationale":"No official MCP server or agentic protocol; third-party session wrappers violate official terms of service.","url":"https://docs.midjourney.com/"},"L3-5":{"score":8,"rationale":"NO official public REST API as of 2026; strictly web app and Discord UI only.","url":"https://docs.midjourney.com/"},"L4-1":{"score":30,"rationale":"Generates strong single frames with Character/Omni Reference, but no 7-stage comic Bible, script, layout, or continuity QC.","url":"https://docs.midjourney.com/"},"L4-2":{"score":99,"rationale":"Industry aesthetic benchmark for lighting, composition, illustration style range, and Character/Style/Omni Reference.","url":"https://www.midjourney.com/"},"L4-3":{"score":44,"rationale":"Web Editor offers brush-mask Inpainting (Vary Region), Pan/Zoom/Reframe, and Edit Model, but no true multi-layer painting.","url":"https://docs.midjourney.com/"},"L4-4":{"score":22,"rationale":"No interactive 3D mannequin, camera lens rig, VRM import, or lighting sphere viewport.","url":"https://docs.midjourney.com/"},"L4-5":{"score":18,"rationale":"No editable vector speech bubbles, comic panel border tool, halftone screentones, or CJK/VI typesetting engine.","url":"https://docs.midjourney.com/"},"L5-1":{"score":26,"rationale":"Exports flat raster images/videos only; zero PDF, CBZ, EPUB, layered PSD, SVG, Webtoon slicer, or SRT exports.","url":"https://docs.midjourney.com/"},"L5-2":{"score":40,"rationale":"English-centric prompt culture and UI; limited native comic lettering/translation workflow for VI/JA/KO/ZH.","url":"https://docs.midjourney.com/"},"L5-3":{"score":64,"rationale":"Convenient responsive web interface across desktop/mobile browsers, but no native stylus/pressure painting app.","url":"https://www.midjourney.com/"},"L5-4":{"score":38,"rationale":"Shared Discord rooms and public gallery likes, but lacks structured studio review/approval, RBAC, or private team ops.","url":"https://docs.midjourney.com/"},"L5-5":{"score":92,"rationale":"Iconic global generative art community, unmatched style-reference sharing culture, strong commercial traction.","url":"https://www.midjourney.com/"}}},{"id":"dashtoon-studio","name":"Dashtoon Studio (Sunset -> Frameo)","vendor":"Dashtoon / Dashverse","category":"Legacy AI Webtoon Studio (Discontinued)","status":"sunset-pivoted","version":"Discontinued Aug 15, 2026","license":"Proprietary SaaS (Discontinued)","pricingSummary":"Studio closed Aug 15, 2026; redirected to Frameo video","isSelf":false,"sources":["https://dashtoon.com/","https://dashtoon.com/terms-of-service"],"scores":{"L0-1":{"score":10,"rationale":"Proprietary closed platform; Terms allow abrupt discontinuation, exercised on Aug 15, 2026 when Studio shut down.","url":"https://dashtoon.com/terms-of-service"},"L0-2":{"score":18,"rationale":"Previously freemium credit-based; studio pricing pages closed/404 after pivot toward Frameo AI video.","url":"https://dashtoon.com/"},"L0-3":{"score":24,"rationale":"Cloud-only SaaS tied to vendor publishing catalog; creator studio data vulnerable to platform shutdown risk.","url":"https://dashtoon.com/terms-of-service"},"L0-4":{"score":38,"rationale":"Standard consumer ToS without open security verification, C2PA provenance, or self-hosted backup guarantees.","url":"https://dashtoon.com/terms-of-service"},"L0-5":{"score":16,"rationale":"Closed proprietary models and content policies with no BYOK, open weights, or local uncensored support.","url":"https://dashtoon.com/"},"L1-1":{"score":32,"rationale":"Closed web SaaS architecture; comic authoring codebase sunset rather than open-sourced for community continuation.","url":"https://dashtoon.com/"},"L1-2":{"score":40,"rationale":"Browser-delivered SaaS isolated client-side, but zero verifiable type-safety, WASM, or capability audit.","url":"https://dashtoon.com/"},"L1-3":{"score":34,"rationale":"Cloud AI generation and retired authoring environment prevent bit-exact future reproducibility.","url":"https://dashtoon.com/"},"L1-4":{"score":26,"rationale":"No public automated test suite, OpenAPI contract, or adversarial red-team reports.","url":"https://dashtoon.com/"},"L1-5":{"score":14,"rationale":"No mutation testing, formal spec, or verifiable governance gates.","url":"https://dashtoon.com/"},"L2-1":{"score":70,"rationale":"Lightweight browser client when active (no multi-GB desktop install), though Studio URL now redirects to Frameo.","url":"https://dashtoon.com/"},"L2-2":{"score":45,"rationale":"Web app loaded quickly historically, though AI comic rendering queued on cloud servers; now redirected.","url":"https://dashtoon.com/"},"L2-3":{"score":76,"rationale":"All GPU compute offloaded to Dashtoon cloud servers so client devices needed minimal RAM/VRAM.","url":"https://dashtoon.com/"},"L2-4":{"score":60,"rationale":"Relied entirely on hosted cloud GPUs; zero local Apple Metal, CUDA, or WebGPU acceleration.","url":"https://dashtoon.com/"},"L2-5":{"score":8,"rationale":"Zero offline mode, zero local WASM/desktop fallback; platform sunset proved single-cloud fragility.","url":"https://dashtoon.com/"},"L3-1":{"score":36,"rationale":"Offered story-to-storyboard drafts historically, but lacked O(1) branching DAG or structured diffing.","url":"https://dashtoon.com/"},"L3-2":{"score":44,"rationale":"Included character library, masking, and inpainting layers during operation, without CAS chunk lineage or local export resilience.","url":"https://dashtoon.com/"},"L3-3":{"score":36,"rationale":"Cloud-saved collaborative drafts existed, with zero offline LWW/CRDT or user-owned R2 durability.","url":"https://dashtoon.com/"},"L3-4":{"score":4,"rationale":"No MCP server, stateless agent endpoint, or structured tool-discovery card.","url":"https://dashtoon.com/"},"L3-5":{"score":12,"rationale":"No open public developer REST API for external embedding; creation locked inside web ecosystem.","url":"https://dashtoon.com/"},"L4-1":{"score":68,"rationale":"Historically strong story-to-comic vertical webtoon workflow with script parsing and panel breakdowns before Aug 2026 sunset.","url":"https://dashtoon.com/"},"L4-2":{"score":70,"rationale":"Good stylized webtoon/manhwa character consistency when active, but superseded by newer 2026 frontier models.","url":"https://dashtoon.com/"},"L4-3":{"score":42,"rationale":"Offered web-based inpainting, magic eraser, auto-color, and face fixing; no pro pressure-sensitive brush engine.","url":"https://dashtoon.com/"},"L4-4":{"score":20,"rationale":"No interactive 3D posing rig, VRM import, or programmable camera lens/lighting scene IR.","url":"https://dashtoon.com/"},"L4-5":{"score":58,"rationale":"Built-in vertical webtoon panel assembly and speech-bubble placement, lacking advanced manga halftones/tategaki.","url":"https://dashtoon.com/"},"L5-1":{"score":38,"rationale":"Focused on one-click publishing to Dashtoon Reader and basic vertical strips; weak PSD/CBZ/EPUB/SVG/WAV breadth.","url":"https://dashtoon.com/"},"L5-2":{"score":48,"rationale":"English-primary authoring UI targeting global webtoon readers; no documented VI/EN/JA/KO comic studio localization.","url":"https://dashtoon.com/"},"L5-3":{"score":58,"rationale":"Consumer Dashtoon Reader app remains active on mobile, while browser authoring Studio shut down Aug 15, 2026.","url":"https://dashtoon.com/"},"L5-4":{"score":30,"rationale":"Formerly offered co-creator support and Creators Program, now discontinued for comic creation.","url":"https://dashtoon.com/"},"L5-5":{"score":18,"rationale":"Major longevity warning: Dashtoon Studio shut down Aug 15, 2026 and pivoted to Frameo AI video; reader stays live.","url":"https://dashtoon.com/"}}},{"id":"llamagen-ai","name":"LlamaGen.ai","vendor":"LlamaGen","category":"AI Comic SaaS + API/MCP","status":"active","version":"2026 Cloud + Comic MCP","license":"Proprietary SaaS (Commercial Tiers)","pricingSummary":"Free limited; ~$9-$33/mo creator; $25-$333+/mo API","isSelf":false,"sources":["https://llamagen.ai/","https://llamagen.ai/pricing","https://llamagen.ai/api/mcp"],"scores":{"L0-1":{"score":28,"rationale":"Closed proprietary SaaS platform (not open source despite 'Llama' name); terms govern commercial usage by tier.","url":"https://llamagen.ai/pricing"},"L0-2":{"score":52,"rationale":"Free test tier (watermarked/limited); affordable $9-$33/mo creator plans, scaling to $333+/mo for heavy API volumes.","url":"https://llamagen.ai/pricing"},"L0-3":{"score":34,"rationale":"Cloud-only SaaS hosting stories, scripts, and generated comics on vendor servers with no local/air-gapped runtime.","url":"https://llamagen.ai/"},"L0-4":{"score":54,"rationale":"Bearer-token API/MCP auth and commercial tiers, but no open source audit, C2PA signing, or published SOC 2 report.","url":"https://llamagen.ai/api/mcp"},"L0-5":{"score":36,"rationale":"Offers multi-model selection inside SaaS, yet no BYOK local checkpoints, self-hosting, or uncensored local weights.","url":"https://llamagen.ai/"},"L1-1":{"score":44,"rationale":"Closed proprietary cloud backend; modular REST/MCP surface externally, opaque internal architecture.","url":"https://llamagen.ai/api/mcp"},"L1-2":{"score":48,"rationale":"Hosted SaaS shields client OS, though internal code/runtime is neither open nor WASM capability-sandboxed.","url":"https://llamagen.ai/"},"L1-3":{"score":42,"rationale":"Cloud multi-model generation varies over time without bit-exact local integer/WASM reproducibility.","url":"https://llamagen.ai/"},"L1-4":{"score":42,"rationale":"Public JS/Python API quickstarts exist, but no open test suite, architecture spec, or red-team adversarial results.","url":"https://llamagen.ai/"},"L1-5":{"score":18,"rationale":"No public mutation testing, formal verification, or enforceable open architecture scorecard.","url":"https://llamagen.ai/"},"L2-1":{"score":78,"rationale":"Browser SaaS and lightweight mobile apps require no multi-GB local installation.","url":"https://llamagen.ai/"},"L2-2":{"score":62,"rationale":"Web editor loads fast, while multi-panel comic generation waits on cloud GPU queues.","url":"https://llamagen.ai/"},"L2-3":{"score":84,"rationale":"Compute runs 100% in vendor cloud, allowing low-RAM laptops, Chromebooks, and phones to generate comics.","url":"https://llamagen.ai/"},"L2-4":{"score":72,"rationale":"Uses vendor cloud GPU fleet for 2K/4K upscaling and comic-to-video; zero local Metal/WebGPU execution.","url":"https://llamagen.ai/"},"L2-5":{"score":14,"rationale":"Requires active internet and vendor cloud; no offline mode, local WASM kernel, or self-hosted edge worker.","url":"https://llamagen.ai/"},"L3-1":{"score":52,"rationale":"Supports multi-page story regeneration and template layouts, without O(1) DAG branch forks or structural diffing.","url":"https://llamagen.ai/"},"L3-2":{"score":58,"rationale":"Character reference definitions and editable layout/panel elements, without content-addressed CAS chunk reuse.","url":"https://llamagen.ai/"},"L3-3":{"score":50,"rationale":"Cloud project persistence across web and iOS/Android apps, without offline LWW/CRDT or BYO R2 storage.","url":"https://llamagen.ai/"},"L3-4":{"score":80,"rationale":"Standout among comic SaaS: hosts official Comic MCP endpoint (llamagen.ai/api/mcp) for Claude/Cursor/ChatGPT with Bearer token.","url":"https://llamagen.ai/api/mcp"},"L3-5":{"score":84,"rationale":"Full REST API with JS/Python quickstarts, webhooks, document-to-comic, and comic-to-video endpoints.","url":"https://llamagen.ai/pricing"},"L4-1":{"score":78,"rationale":"Dedicated script/PDF/EPUB-to-comic pipeline with panels, character consistency, lettering, and comic-to-video.","url":"https://llamagen.ai/"},"L4-2":{"score":80,"rationale":"Multi-model styles spanning manga, manhwa, Western comics, and anime with 2K/4K upscaling and animation.","url":"https://llamagen.ai/"},"L4-3":{"score":36,"rationale":"Basic panel editing/regeneration and lettering tools; lacks natural-media brush engine or deep layer painting.","url":"https://llamagen.ai/"},"L4-4":{"score":22,"rationale":"No interactive 3D posing rig, VRM import, or programmable camera lens/lighting scene graph.","url":"https://llamagen.ai/"},"L4-5":{"score":64,"rationale":"Automated speech balloons, gutters, vertical webtoon strips, and AI lettering; lacks pro manga halftones/tategaki.","url":"https://llamagen.ai/"},"L5-1":{"score":80,"rationale":"Broad comic export set on paid tiers: CBZ, PDF, EPUB, PSD (layout layers, raster panels), SVG/PPTX, PNG/WebP, video.","url":"https://llamagen.ai/pricing"},"L5-2":{"score":66,"rationale":"Advertises multi-language comic generation and education plans across global markets; less transparent VI/CJK proofing.","url":"https://llamagen.ai/pricing"},"L5-3":{"score":68,"rationale":"Web browser plus dedicated iOS/Android mobile apps, though not a stylus-first tablet painting studio.","url":"https://llamagen.ai/"},"L5-4":{"score":54,"rationale":"Education/school-district and enterprise API plans exist, without deep studio RBAC approvals or co-editing canvas.","url":"https://llamagen.ai/pricing"},"L5-5":{"score":60,"rationale":"Active commercial AI comic SaaS with API/MCP adoption, though smaller artist ecosystem than CSP/Krita/ComfyUI.","url":"https://llamagen.ai/"}}},{"id":"medibang-paint-pro","name":"MediBang Paint Pro","vendor":"MediBang Inc.","category":"Freemium Manga/Comic App + Cloud","status":"active","version":"Pro / Premium / Paletta","license":"Proprietary Freemium","pricingSummary":"$0 free desktop (Steam ~$49.99); Cloud ~$2.99-$10.80+/mo","isSelf":false,"sources":["https://medibangpaint.com/en/","https://medibangpaint.com/en/premium/"],"scores":{"L0-1":{"score":44,"rationale":"Closed proprietary software; desktop is free to use (optional Steam one-time purchase) with paid cloud/Paletta tiers.","url":"https://medibangpaint.com/en/"},"L0-2":{"score":78,"rationale":"Generous free desktop tier + 3 GB cloud; MediBang Premium starts around $2.99/mo (20 GB) — very affordable TCO.","url":"https://medibangpaint.com/en/premium/"},"L0-3":{"score":68,"rationale":"Local desktop saving works offline; free mobile tiers show ads and cloud projects enforce storage limits.","url":"https://medibangpaint.com/en/premium/"},"L0-4":{"score":58,"rationale":"Established Japanese vendor with cloud version history, though no public security audit, C2PA, or zero-trust spec.","url":"https://medibangpaint.com/en/"},"L0-5":{"score":16,"rationale":"Traditional human-drawing manga app with zero generative AI, BYOK, or local LLM/diffusion integration.","url":"https://medibangpaint.com/en/"},"L1-1":{"score":56,"rationale":"Closed native desktop/mobile codebase transitioning Paletta features into MediBang Paint; no public architecture metrics.","url":"https://medibangpaint.com/en/"},"L1-2":{"score":58,"rationale":"Compiled native desktop/iPad/Android apps; no public static capability-sandboxed WASM or formal type guarantees.","url":"https://medibangpaint.com/en/"},"L1-3":{"score":72,"rationale":"Deterministic raster/halftone/panel drawing operations across desktop and mobile apps.","url":"https://medibangpaint.com/en/"},"L1-4":{"score":48,"rationale":"Mature commercial release track without public CI suite, OpenAPI contract, or adversarial red-team testing.","url":"https://medibangpaint.com/en/"},"L1-5":{"score":22,"rationale":"No public mutation testing, formal verification, or machine-verifiable architecture spec.","url":"https://medibangpaint.com/en/"},"L2-1":{"score":64,"rationale":"Notably lightweight native manga app (~tens to low hundreds of MB) compared to CSP, Photoshop, or Python AI stacks.","url":"https://medibangpaint.com/en/"},"L2-2":{"score":76,"rationale":"Very fast native cold start even on older laptops, Chromebooks, and budget iPads/Android tablets.","url":"https://medibangpaint.com/en/"},"L2-3":{"score":80,"rationale":"Low RAM footprint well-suited to modest hardware and tablets with zero VRAM requirements.","url":"https://medibangpaint.com/en/"},"L2-4":{"score":54,"rationale":"Basic native canvas acceleration; no CUDA/Metal/WebGPU generative inference kernels.","url":"https://medibangpaint.com/en/"},"L2-5":{"score":46,"rationale":"Runs offline on Windows/macOS/iPad/iPhone/Android, but lacks browser WASM or serverless edge execution.","url":"https://medibangpaint.com/en/"},"L3-1":{"score":34,"rationale":"Undo stack and Premium cloud version history exist; no O(1) branching DAG or structural diffing.","url":"https://medibangpaint.com/en/premium/"},"L3-2":{"score":50,"rationale":"Dedicated layer stacks and version rollback on Premium, though exceeding cloud cap can force layer merges on open.","url":"https://medibangpaint.com/en/premium/"},"L3-3":{"score":62,"rationale":"Cross-device cloud sync across desktop and mobile (3 GB free, 20 GB-3 TB Premium) plus team project folders.","url":"https://medibangpaint.com/en/premium/"},"L3-4":{"score":4,"rationale":"Zero MCP server, agentic protocol, or structured tool-discovery endpoint.","url":"https://medibangpaint.com/en/"},"L3-5":{"score":14,"rationale":"No public REST API, CLI headless automation, or third-party AI node pipeline.","url":"https://medibangpaint.com/en/"},"L4-1":{"score":62,"rationale":"Purpose-built multi-page comic/manga project manager, panel framing, and cloud team workflow; no AI script/QC gates.","url":"https://medibangpaint.com/en/"},"L4-2":{"score":24,"rationale":"Zero built-in generative AI rendering or model ecosystem; artwork is 100% hand-drawn.","url":"https://medibangpaint.com/en/"},"L4-3":{"score":84,"rationale":"Capable lightweight brush engine, stabilization, layers, snapping rulers, and ink pens (less deep than CSP EX/Krita).","url":"https://medibangpaint.com/en/"},"L4-4":{"score":18,"rationale":"Lacks native VRM/STL 3D posing figures, paint-on-3D, or programmable camera/lighting rigs.","url":"https://medibangpaint.com/en/"},"L4-5":{"score":86,"rationale":"Dedicated halftone dot layers (density/frequency/angle), panel splitter, speech bubbles, and hundreds of free screentones.","url":"https://medibangpaint.com/en/"},"L5-1":{"score":72,"rationale":"Multi-page PDF compilation and layered PSD import/export plus PNG/JPG; lacks native CBZ, EPUB, SVG bubbles, or WAV/video.","url":"https://medibangpaint.com/en/"},"L5-2":{"score":76,"rationale":"Localized across EN/JA/KO/ZH/ES/FR/PT and other global languages with strong comic font support; no AI translation.","url":"https://medibangpaint.com/en/"},"L5-3":{"score":86,"rationale":"Full feature parity across Windows, macOS, iPad, iPhone, and Android with stylus pressure (ads on free mobile tier).","url":"https://medibangpaint.com/en/"},"L5-4":{"score":62,"rationale":"Built-in Team Projects let distributed manga artists co-manage pages/roles over MediBang Cloud.","url":"https://medibangpaint.com/en/"},"L5-5":{"score":80,"rationale":"Long-running ART street community, thousands of cloud brushes/tones/backgrounds, and strong indie manga adoption.","url":"https://medibangpaint.com/en/"}}},{"id":"leonardo-ai","name":"Leonardo.ai (Canva)","vendor":"Canva / Leonardo.ai","category":"Multi-Model AI Studio + Realtime Canvas","status":"active","version":"2026 Multi-Model + API v2","license":"Proprietary SaaS (Canva Ecosystem)","pricingSummary":"Free 150 tok/day (public); $12-$60/mo; separate PAYG API","isSelf":false,"sources":["https://leonardo.ai/","https://leonardo.ai/pricing","https://docs.leonardo.ai/"],"scores":{"L0-1":{"score":26,"rationale":"Closed proprietary SaaS acquired by Canva (July 2024); paid plans grant commercial ownership, free outputs restricted.","url":"https://leonardo.ai/pricing"},"L0-2":{"score":48,"rationale":"150 daily free tokens (public); transparent $12 Essential / $30 Premium / $60 Ultimate tiers with rollover banks + PAYG API.","url":"https://leonardo.ai/pricing"},"L0-3":{"score":34,"rationale":"Cloud-only SaaS; free-tier generations are public and terms allow platform improvement/training on public free content.","url":"https://leonardo.ai/pricing"},"L0-4":{"score":72,"rationale":"Backed by Canva enterprise governance, workspace controls, API key separation, and commercial rights on paid plans.","url":"https://leonardo.ai/"},"L0-5":{"score":48,"rationale":"Aggregates 80+ models (Phoenix, Lucid, Flux, Kling, Veo) plus custom training, but no self-hosted/uncensored local weights.","url":"https://leonardo.ai/"},"L1-1":{"score":52,"rationale":"Closed cloud platform with cleanly separated web studio and v1/v2 PAYG API endpoints, opaque internal modules.","url":"https://docs.leonardo.ai/"},"L1-2":{"score":54,"rationale":"Cloud-isolated SaaS keeps client safe, though no public type-safe WASM or verifiable capability sandbox.","url":"https://docs.leonardo.ai/"},"L1-3":{"score":48,"rationale":"Seed controls and custom fine-tuned models aid consistency, though rotating cloud models limit bit-exact reproducibility.","url":"https://docs.leonardo.ai/"},"L1-4":{"score":48,"rationale":"Well-documented API reference on docs.leonardo.ai, without public CI tests, mutation scores, or red-team reports.","url":"https://docs.leonardo.ai/"},"L1-5":{"score":22,"rationale":"No public mutation testing, formal spec, or machine-verifiable architecture balance scorecard.","url":"https://docs.leonardo.ai/"},"L2-1":{"score":78,"rationale":"Pure browser SaaS and mobile web; zero multi-GB desktop or PyTorch install footprint.","url":"https://leonardo.ai/"},"L2-2":{"score":68,"rationale":"Fast browser startup and low-latency Realtime Canvas / Flow State previews backed by cloud GPUs.","url":"https://leonardo.ai/"},"L2-3":{"score":84,"rationale":"Offloads heavy multi-model image/video inference to cloud GPUs; runs smoothly on modest laptops and tablets.","url":"https://leonardo.ai/"},"L2-4":{"score":82,"rationale":"Fast cloud GPU fleet serving Phoenix, Flux, video models, and Realtime Canvas; no local Metal/WebGPU weights.","url":"https://leonardo.ai/"},"L2-5":{"score":14,"rationale":"Requires continuous cloud connection; zero offline usage, browser WASM runtime, or self-hosted edge Worker.","url":"https://leonardo.ai/"},"L3-1":{"score":56,"rationale":"Flow State supports rapid ideation branches and iteration history, but no O(1) comic multi-option DAG or branch diffing.","url":"https://leonardo.ai/"},"L3-2":{"score":64,"rationale":"Realtime Canvas layers, custom dataset training spaces, and generation history retain strong visual provenance.","url":"https://leonardo.ai/"},"L3-3":{"score":56,"rationale":"Cloud workspace and token-pooled team storage synced across devices; no offline LWW/CRDT or BYO R2 bucket.","url":"https://leonardo.ai/pricing"},"L3-4":{"score":24,"rationale":"REST API v1/v2 exists for agent wrappers, yet no official first-party stateless comic MCP discovery card comparable to v2026-07-28.","url":"https://docs.leonardo.ai/"},"L3-5":{"score":84,"rationale":"Mature pay-as-you-go REST API (v1/v2) supporting generation, custom models, ControlNets, upscalers, and auto top-up.","url":"https://docs.leonardo.ai/"},"L4-1":{"score":36,"rationale":"Great for concept art & keyframes, but lacks native 7-stage comic Bible, script, panel layout, bubbles, or continuity QC.","url":"https://leonardo.ai/"},"L4-2":{"score":94,"rationale":"Top-tier multi-model aggregator (Phoenix, Lucid Origin/Realism, Flux, Seedream, Veo, Kling) plus custom LoRA training.","url":"https://leonardo.ai/"},"L4-3":{"score":64,"rationale":"Interactive Realtime Canvas with multi-layer sketching/painting/inpainting, bg removal, and Universal Upscaler.","url":"https://leonardo.ai/"},"L4-4":{"score":38,"rationale":"Supports depth/pose ControlNet guidance, but lacks an interactive manga VRM doll or programmable 3D camera rig.","url":"https://docs.leonardo.ai/"},"L4-5":{"score":22,"rationale":"No native comic speech-bubble vector editor, halftone dot layers, panel cutters, or vertical webtoon strip layout.","url":"https://leonardo.ai/"},"L5-1":{"score":34,"rationale":"Exports raster images and generated video clips; lacks PDF, CBZ, EPUB, layered PSD, SVG bubbles, or Webtoon slicer.","url":"https://leonardo.ai/"},"L5-2":{"score":44,"rationale":"English-first UI and prompting ecosystem; lacks built-in VI/EN/JA/KO comic translation or CJK tategaki typesetting.","url":"https://leonardo.ai/"},"L5-3":{"score":68,"rationale":"Polished responsive web studio plus mobile apps, though no native iPad Apple Pencil painterly comic engine.","url":"https://leonardo.ai/"},"L5-4":{"score":70,"rationale":"Team plans ($24+/seat) offer shared token pools, collaborative workspaces, and growing Canva Business/Enterprise integration.","url":"https://leonardo.ai/pricing"},"L5-5":{"score":86,"rationale":"Large active creator base, strong Canva backing/longevity, rapid integration of frontier image & video models.","url":"https://leonardo.ai/"}}}]};
/* MATRIX_DATA_END */

  const I18N = {
    en: {
      skip: "Skip to main content",
      brandTitle: "AIKit-WORLD SI Benchmarks",
      brandSub: "10 Competitors × 30 Weighted Axes · Zero-CDN",
      navStudio: "Studio",
      navAdmin: "Admin",
      navArch: "Architecture",
      navMcp: "MCP",
      heroTitle: "10-Competitor × 30 Multi-Level Weighted Axes Benchmark",
      heroLead:
        "Evidence-backed, honest comparison of AIKit-WORLD SI (commit b0ec4a2, post Wave 3) against 10 real creative, AI-diffusion, and comic production systems. Every axis is scored 0–100 integer points with a verified https:// source citation; totals use exact integer basis-point math floor(sum(score × weight_bps) / 100).",
      weightsTitle: "Live Weight Sliders (What-If Re-Ranking)",
      weightsSub:
        "Adjust any level importance to re-rank all 11 systems in real time. Weights auto-normalize to exactly 10,000 bps (100.00%).",
      resetBtn: "Reset Default",
      leaderboardTitle: "Ranked Leaderboard & Per-Level Heatmap",
      leaderboardSub:
        "Click any column header to sort, or click any row to inspect head-to-head deltas and citations.",
      searchPlaceholder: "Filter system or license...",
      activeOnly: "Hide sunset",
      compareTitle: "30-Axis Head-to-Head Comparison & Source Drill-Down",
      compareSub:
        "Inspect every axis between AIKit-WORLD SI and any selected competitor. Click an axis row to view rationale, rubric, and verified source URLs.",
      peerLabel: "Compare vs",
      allLevels: "All 6 levels",
      diffAll: "All 30 axes",
      diffGaps: "Gaps (AIKit lower)",
      diffWins: "Wins (AIKit higher)",
      diffTies: "Ties",
      colRank: "Rank",
      colSystem: "System",
      colStatus: "Status",
      colTotal: "Total / 100",
      colDelta: "vs #1",
      statusActive: "Active",
      statusSunset: "Sunset Aug 2026",
      kpiRank: "AIKit-WORLD SI Rank",
      kpiTotal: "Weighted Total",
      kpiTopGap: "vs #1 Competitor",
      kpiCraft: "Comic Craft (L4)",
      kpiEntries: "Cited Entries",
      outOf: "out of 11 systems",
      gapHonestNote: "Honest deficit vs #1 craft peer",
      verifiedUrls: "30 axes × 11 systems (https://)",
      badgeCommit: "Commit",
      badgeVerified: "Verified",
      badgeFormula: "Integer bps math",
      badgeSunset: "Note: Dashtoon Studio closed Aug 15, 2026 → Frameo",
      rubricLabel: "Scoring Rubric",
      weightLabel: "Axis Weight",
      sourcesLabel: "Verified Sources",
      noMatches: "No axes match the selected filter.",
      footerLeft: "Zero-CDN static bundle · Pure safe DOM APIs (0 innerHTML) · Exact integer bps math",
      presets: {
        balanced: "Balanced (Default)",
        craft: "Comic Craft Heavy",
        sovereign: "Sovereign / Local-First",
        agentic: "Agentic / MCP Automation",
        enterprise: "Enterprise Gov & Ops"
      },
      themeDark: "Light Mode",
      themeLight: "Dark Mode"
    },
    vi: {
      skip: "Chuyển tới nội dung chính",
      brandTitle: "Đánh giá AIKit-WORLD SI",
      brandSub: "10 Đối thủ × 30 Trục có trọng số · Zero-CDN",
      navStudio: "Studio",
      navAdmin: "Quản trị",
      navArch: "Kiến trúc",
      navMcp: "MCP",
      heroTitle: "So sánh 10 Đối thủ × 30 Trục Đa cấp có Trọng số",
      heroLead:
        "Bảng so sánh trung thực, có dẫn chứng giữa AIKit-WORLD SI (commit b0ec4a2, sau Vòng 3) với 10 công cụ sáng tạo, AI diffusion và truyện tranh thực tế. Mỗi trục chấm điểm nguyên 0–100 kèm nguồn https:// đã xác minh; tổng điểm tính chính xác theo basis-point floor(sum(score × weight_bps) / 100).",
      weightsTitle: "Thanh trượt Trọng số (Thử nghiệm Xếp hạng What-If)",
      weightsSub:
        "Điều chỉnh tầm quan trọng từng cấp để xếp hạng lại cả 11 hệ thống tức thời. Trọng số tự chuẩn hóa chính xác về 10.000 bps (100,00%).",
      resetBtn: "Đặt lại mặc định",
      leaderboardTitle: "Bảng Xếp hạng & Bản đồ Nhiệt theo Cấp",
      leaderboardSub:
        "Bấm tiêu đề cột để sắp xếp, hoặc bấm từng dòng để xem so sánh chi tiết và nguồn dẫn chứng.",
      searchPlaceholder: "Lọc tên hệ thống hoặc giấy phép...",
      activeOnly: "Ẩn đã ngừng",
      compareTitle: "So sánh 30 Trục Đối đầu & Chi tiết Nguồn Dẫn chứng",
      compareSub:
        "So sánh từng trục giữa AIKit-WORLD SI và đối thủ được chọn. Bấm vào một trục để xem lý do chấm điểm, tiêu chí và URL nguồn xác minh.",
      peerLabel: "So sánh với",
      allLevels: "Cả 6 cấp độ",
      diffAll: "Cả 30 trục",
      diffGaps: "Điểm yếu (AIKit thấp hơn)",
      diffWins: "Lợi thế (AIKit cao hơn)",
      diffTies: "Hòa",
      colRank: "Hạng",
      colSystem: "Hệ thống",
      colStatus: "Trạng thái",
      colTotal: "Tổng / 100",
      colDelta: "vs #1",
      statusActive: "Hoạt động",
      statusSunset: "Ngừng 8/2026",
      kpiRank: "Hạng AIKit-WORLD SI",
      kpiTotal: "Tổng có trọng số",
      kpiTopGap: "Cách biệt #1 đối thủ",
      kpiCraft: "Nghệ thuật Truyện (L4)",
      kpiEntries: "Mục có nguồn dẫn",
      outOf: "trong 11 hệ thống",
      gapHonestNote: "Chênh lệch thật so với dẫn đầu vẽ tay",
      verifiedUrls: "30 trục × 11 hệ thống (https://)",
      badgeCommit: "Commit",
      badgeVerified: "Xác minh",
      badgeFormula: "Số nguyên bps",
      badgeSunset: "Lưu ý: Dashtoon Studio ngừng 15/08/2026 → Frameo",
      rubricLabel: "Tiêu chí chấm",
      weightLabel: "Trọng số trục",
      sourcesLabel: "Nguồn xác minh",
      noMatches: "Không có trục nào khớp bộ lọc.",
      footerLeft: "Gói tĩnh Zero-CDN · Chỉ dùng DOM API an toàn (0 innerHTML) · Toán bps số nguyên",
      presets: {
        balanced: "Cân bằng (Mặc định)",
        craft: "Ưu tiên Vẽ & Truyện",
        sovereign: "Chủ quyền / Offline",
        agentic: "Tự động hóa MCP/Agent",
        enterprise: "Quản trị Doanh nghiệp"
      },
      themeDark: "Giao diện sáng",
      themeLight: "Giao diện tối"
    }
  };

  const PRESETS = {
    balanced: { L0: 1400, L1: 1600, L2: 1800, L3: 1800, L4: 2000, L5: 1400 },
    craft: { L0: 500, L1: 500, L2: 500, L3: 500, L4: 5500, L5: 2500 },
    sovereign: { L0: 2800, L1: 2400, L2: 2800, L3: 1000, L4: 500, L5: 500 },
    agentic: { L0: 1000, L1: 1800, L2: 1400, L3: 4000, L4: 1000, L5: 800 },
    enterprise: { L0: 2600, L1: 1600, L2: 800, L3: 1800, L4: 1000, L5: 2200 }
  };

  const state = {
    lang: safeGetStorage("aikit_bench_lang") === "vi" ? "vi" : "en",
    theme: safeGetStorage("aikit_bench_theme") === "light" ? "light" : "dark",
    levelWeights: { ...PRESETS.balanced },
    activePreset: "balanced",
    sortCol: "total",
    sortDir: "desc",
    search: "",
    hideSunset: false,
    peerId: "krita-ai-diffusion",
    levelFilter: "all",
    diffFilter: "all",
    selectedAxisId: "L4-3"
  };

  function safeGetStorage(key) {
    try { return window.localStorage.getItem(key); } catch { return null; }
  }
  function safeSetStorage(key, val) {
    try { window.localStorage.setItem(key, val); } catch { /* ignore storage errors */ }
  }

  function t(key) {
    return (I18N[state.lang] && I18N[state.lang][key]) || I18N.en[key] || key;
  }

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === "class") node.className = String(v);
        else if (k === "text") node.textContent = String(v);
        else if (k === "style" && typeof v === "string") node.setAttribute("style", v);
        else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
        else if (k === "checked") node.checked = Boolean(v);
        else if (k === "value") node.value = String(v);
        else node.setAttribute(k, String(v));
      }
    }
    if (children !== undefined) {
      const list = Array.isArray(children) ? children : [children];
      for (const child of list) {
        if (child === null || child === undefined || child === false) continue;
        if (typeof child === "string" || typeof child === "number") {
          node.appendChild(document.createTextNode(String(child)));
        } else {
          node.appendChild(child);
        }
      }
    }
    return node;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function safeUrlLink(url, label) {
    if (typeof url === "string" && url.startsWith("https://")) {
      return el("a", { href: url, target: "_blank", rel: "noopener noreferrer", text: label || url });
    }
    return el("span", { text: label || String(url || "") });
  }

  function fmtX100(val) {
    const neg = val < 0;
    const abs = Math.abs(val);
    return `${neg ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
  }

  function fmtPct(bps) {
    return `${(bps / 100).toFixed(2)}%`;
  }

  function heatClass(scoreX100) {
    const s = scoreX100 / 100;
    if (s >= 80) return "heat-cell heat-hi";
    if (s >= 65) return "heat-cell heat-mid-hi";
    if (s >= 50) return "heat-cell heat-mid";
    if (s >= 35) return "heat-cell heat-mid-lo";
    return "heat-cell heat-lo";
  }

  // Exact integer normalization: scales all 6 levels so sum === 10000 bps exactly.
  function normalizeWeights(rawMap) {
    const ids = MATRIX_DATA.levels.map((l) => l.id);
    const total = ids.reduce((acc, id) => acc + Math.max(0, Number(rawMap[id]) || 0), 0);
    if (total <= 0) return { ...PRESETS.balanced };
    const floors = {};
    const remainders = [];
    let sumFloor = 0;
    for (const id of ids) {
      const exact = (Math.max(0, Number(rawMap[id]) || 0) * 10000) / total;
      const fl = Math.floor(exact);
      floors[id] = fl;
      sumFloor += fl;
      remainders.push({ id, rem: exact - fl });
    }
    let left = 10000 - sumFloor;
    remainders.sort((a, b) => b.rem - a.rem || a.id.localeCompare(b.id));
    for (let i = 0; left > 0; i = (i + 1) % remainders.length) {
      floors[remainders[i].id] += 1;
      left -= 1;
    }
    return floors;
  }

  // Distribute each level's current weightBps across its 5 axes proportionally (exact integer sum)
  function computeEffectiveAxisWeights() {
    const out = {};
    for (const lv of MATRIX_DATA.levels) {
      const lvAxes = MATRIX_DATA.axes.filter((a) => a.levelId === lv.id);
      const target = state.levelWeights[lv.id];
      const baseSum = lvAxes.reduce((acc, a) => acc + a.weightBps, 0);
      if (target <= 0 || baseSum <= 0) {
        for (const a of lvAxes) out[a.id] = 0;
        continue;
      }
      let sumFloor = 0;
      const rems = [];
      for (const a of lvAxes) {
        const exact = (a.weightBps * target) / baseSum;
        const fl = Math.floor(exact);
        out[a.id] = fl;
        sumFloor += fl;
        rems.push({ id: a.id, rem: exact - fl });
      }
      let left = target - sumFloor;
      rems.sort((a, b) => b.rem - a.rem || a.id.localeCompare(b.id));
      for (let i = 0; left > 0; i = (i + 1) % rems.length) {
        out[rems[i].id] += 1;
        left -= 1;
      }
    }
    return out;
  }

  function computeRows() {
    const effWeights = computeEffectiveAxisWeights();
    const axesByLevel = {};
    for (const lv of MATRIX_DATA.levels) axesByLevel[lv.id] = [];
    for (const ax of MATRIX_DATA.axes) axesByLevel[ax.levelId].push(ax);

    const rows = MATRIX_DATA.competitors.map((c) => {
      let weightedSum = 0;
      const levels = {};
      for (const lv of MATRIX_DATA.levels) {
        const lvAxes = axesByLevel[lv.id];
        let baseWeighted = 0;
        let effWeighted = 0;
        for (const ax of lvAxes) {
          const s = c.scores[ax.id].score;
          baseWeighted += s * ax.weightBps;
          effWeighted += s * effWeights[ax.id];
        }
        weightedSum += effWeighted;
        levels[lv.id] = {
          scoreX100: Math.floor((baseWeighted * 100) / lv.weightBps),
          contribX100: Math.floor(effWeighted / 100)
        };
      }
      return {
        comp: c,
        id: c.id,
        name: c.name,
        vendor: c.vendor,
        license: c.license,
        status: c.status,
        isSelf: Boolean(c.isSelf),
        weightedSum,
        totalX100: Math.floor(weightedSum / 100),
        levels
      };
    });

    // Rank strictly by weighted total descending
    const ranked = [...rows].sort((a, b) => b.totalX100 - a.totalX100 || b.weightedSum - a.weightedSum || a.id.localeCompare(b.id));
    ranked.forEach((r, idx) => { r.rank = idx + 1; });

    // Apply display sort column
    const sorted = [...ranked].sort((a, b) => {
      const mul = state.sortDir === "asc" ? 1 : -1;
      if (state.sortCol === "rank") return (a.rank - b.rank) * mul;
      if (state.sortCol === "name") return a.name.localeCompare(b.name) * mul;
      if (state.sortCol === "total") return (a.totalX100 - b.totalX100 || a.weightedSum - b.weightedSum) * mul;
      if (a.levels[state.sortCol]) return (a.levels[state.sortCol].scoreX100 - b.levels[state.sortCol].scoreX100) * mul;
      return (a.totalX100 - b.totalX100) * mul;
    });
    return { ranked, sorted, effWeights };
  }

  function applyThemeAndLang() {
    document.documentElement.setAttribute("data-theme", state.theme);
    document.documentElement.setAttribute("lang", state.lang);
    const setTxt = (id, key) => {
      const n = document.getElementById(id);
      if (n) n.textContent = t(key);
    };
    setTxt("skip-link", "skip");
    setTxt("t-brand-title", "brandTitle");
    setTxt("t-brand-sub", "brandSub");
    setTxt("nav-studio", "navStudio");
    setTxt("nav-admin", "navAdmin");
    setTxt("nav-arch", "navArch");
    setTxt("nav-mcp", "navMcp");
    setTxt("t-hero-title", "heroTitle");
    setTxt("t-hero-lead", "heroLead");
    setTxt("t-weights-title", "weightsTitle");
    setTxt("t-weights-sub", "weightsSub");
    setTxt("btn-reset-weights", "resetBtn");
    setTxt("t-leaderboard-title", "leaderboardTitle");
    setTxt("t-leaderboard-sub", "leaderboardSub");
    setTxt("t-active-only", "activeOnly");
    setTxt("t-compare-title", "compareTitle");
    setTxt("t-compare-sub", "compareSub");
    setTxt("t-peer-label", "peerLabel");
    setTxt("opt-diff-all", "diffAll");
    setTxt("opt-diff-gaps", "diffGaps");
    setTxt("opt-diff-wins", "diffWins");
    setTxt("opt-diff-ties", "diffTies");
    setTxt("t-footer-left", "footerLeft");
    const srch = document.getElementById("search-input");
    if (srch) srch.setAttribute("placeholder", t("searchPlaceholder"));
    const thBtn = document.getElementById("theme-toggle");
    if (thBtn) thBtn.textContent = state.theme === "dark" ? t("themeDark") : t("themeLight");
    const lgBtn = document.getElementById("lang-toggle");
    if (lgBtn) lgBtn.textContent = state.lang === "en" ? "VI / EN" : "EN / VI";
  }

  function renderMetaAndKpis(ranked) {
    const meta = document.getElementById("meta-strip");
    clear(meta);
    meta.appendChild(el("span", { class: "badge badge-self mono", text: `${t("badgeCommit")}: ${MATRIX_DATA.repoCommit}` }));
    meta.appendChild(el("span", { class: "badge badge-ok mono", text: `${t("badgeVerified")}: ${MATRIX_DATA.verifiedDate}` }));
    meta.appendChild(el("span", { class: "badge mono", text: `${t("badgeFormula")}: ${MATRIX_DATA.roundingRule}` }));
    meta.appendChild(el("span", { class: "badge badge-warn", text: t("badgeSunset") }));

    const self = ranked.find((r) => r.isSelf);
    const topPeer = ranked.find((r) => !r.isSelf);
    const bestCraft = [...ranked].sort((a, b) => b.levels.L4.scoreX100 - a.levels.L4.scoreX100)[0];
    const diffPeer = self.totalX100 - topPeer.totalX100;

    const grid = document.getElementById("kpi-grid");
    clear(grid);
    const cards = [
      { label: t("kpiRank"), value: `#${self.rank}`, sub: t("outOf") },
      { label: t("kpiTotal"), value: `${fmtX100(self.totalX100)}`, sub: `${self.comp.license}` },
      { label: t("kpiTopGap"), value: `${diffPeer >= 0 ? "+" : ""}${fmtX100(diffPeer)}`, sub: `vs ${topPeer.name}` },
      { label: t("kpiCraft"), value: `${fmtX100(self.levels.L4.scoreX100)}`, sub: `${t("gapHonestNote")}: #1 ${bestCraft.name} (${fmtX100(bestCraft.levels.L4.scoreX100)})` },
      { label: t("kpiEntries"), value: "330", sub: t("verifiedUrls") }
    ];
    for (const c of cards) {
      grid.appendChild(el("div", { class: "kpi" }, [
        el("div", { class: "kpi-label", text: c.label }),
        el("div", { class: "kpi-value", text: c.value }),
        el("div", { class: "kpi-sub", text: c.sub })
      ]));
    }
  }

  function updateWeightDisplays() {
    const sum = Object.values(state.levelWeights).reduce((a, b) => a + b, 0);
    const badge = document.getElementById("weight-sum-badge");
    if (badge) badge.textContent = `${sum} bps (${fmtPct(sum)})`;
    for (const lv of MATRIX_DATA.levels) {
      const curVal = state.levelWeights[lv.id];
      const valEl = document.getElementById(`wval-${lv.id}`);
      if (valEl) valEl.textContent = `${curVal} bps (${fmtPct(curVal)})`;
      const sl = document.getElementById(`wslider-${lv.id}`);
      if (sl && document.activeElement !== sl) sl.value = String(curVal);
    }
    const presetBtns = document.querySelectorAll("[data-preset-key]");
    for (const btn of presetBtns) {
      const key = btn.getAttribute("data-preset-key");
      btn.className = `btn${state.activePreset === key ? " btn-active" : ""}`;
    }
  }

  function renderWeights() {
    const presetRow = document.getElementById("preset-row");
    clear(presetRow);
    const presetNames = I18N[state.lang].presets;
    for (const key of Object.keys(PRESETS)) {
      const btn = el("button", {
        type: "button",
        "data-preset-key": key,
        class: `btn${state.activePreset === key ? " btn-active" : ""}`,
        text: presetNames[key],
        onclick: () => {
          state.levelWeights = { ...PRESETS[key] };
          state.activePreset = key;
          renderAll();
        }
      });
      presetRow.appendChild(btn);
    }

    const wGrid = document.getElementById("weights-grid");
    clear(wGrid);
    const sum = Object.values(state.levelWeights).reduce((a, b) => a + b, 0);
    document.getElementById("weight-sum-badge").textContent = `${sum} bps (${fmtPct(sum)})`;

    for (const lv of MATRIX_DATA.levels) {
      const lvName = state.lang === "vi" ? lv.nameVi : lv.nameEn;
      const curVal = state.levelWeights[lv.id];
      const slider = el("input", {
        type: "range",
        id: `wslider-${lv.id}`,
        min: "0",
        max: "7000",
        step: "100",
        value: String(curVal),
        "aria-label": `${lv.id} ${lvName}`,
        oninput: (ev) => {
          const nextVal = Math.max(0, Number(ev.target.value) || 0);
          const draft = { ...state.levelWeights, [lv.id]: nextVal };
          state.levelWeights = normalizeWeights(draft);
          state.activePreset = "";
          updateWeightDisplays();
          const res = computeRows();
          renderMetaAndKpis(res.ranked);
          renderLeaderboard(res.ranked, res.sorted);
          renderComparison(res.effWeights);
        },
        onchange: (ev) => {
          const sl = ev.target;
          sl.value = String(state.levelWeights[lv.id]);
        }
      });
      wGrid.appendChild(el("div", { class: "weight-box" }, [
        el("div", { class: "weight-top" }, [
          el("span", { text: `${lv.id} · ${lv.short}` }),
          el("span", { id: `wval-${lv.id}`, class: "weight-val", text: `${curVal} bps (${fmtPct(curVal)})` })
        ]),
        slider,
        el("div", { class: "weight-hint", text: lvName })
      ]));
    }
  }

  function renderLeaderboard(ranked, sorted) {
    const thead = document.getElementById("leaderboard-thead");
    clear(thead);
    const cols = [
      { id: "rank", label: t("colRank"), cls: "num" },
      { id: "name", label: t("colSystem"), cls: "" },
      { id: "status", label: t("colStatus"), cls: "", noSort: true },
      ...MATRIX_DATA.levels.map((lv) => ({ id: lv.id, label: `${lv.id} (${Math.round(state.levelWeights[lv.id] / 100)}%)`, cls: "num" })),
      { id: "total", label: t("colTotal"), cls: "num" },
      { id: "delta", label: t("colDelta"), cls: "num", noSort: true }
    ];
    const trHead = el("tr");
    for (const col of cols) {
      const th = el("th", { class: col.cls });
      if (col.noSort) {
        th.textContent = col.label;
      } else {
        const arrow = state.sortCol === col.id ? (state.sortDir === "desc" ? " ▼" : " ▲") : "";
        th.appendChild(el("button", {
          type: "button",
          class: "sort-btn",
          text: col.label + arrow,
          onclick: () => {
            if (state.sortCol === col.id) state.sortDir = state.sortDir === "desc" ? "asc" : "desc";
            else {
              state.sortCol = col.id;
              state.sortDir = col.id === "rank" || col.id === "name" ? "asc" : "desc";
            }
            const res = computeRows();
            renderLeaderboard(res.ranked, res.sorted);
          }
        }));
      }
      trHead.appendChild(th);
    }
    thead.appendChild(trHead);

    const tbody = document.getElementById("leaderboard-tbody");
    clear(tbody);
    const topTotal = ranked[0].totalX100;
    const q = state.search.trim().toLowerCase();

    for (const r of sorted) {
      if (state.hideSunset && r.status === "sunset-pivoted") continue;
      if (q && !`${r.name} ${r.vendor} ${r.license} ${r.comp.category}`.toLowerCase().includes(q)) continue;
      const diff = r.totalX100 - topTotal;
      const trCls = [r.isSelf ? "row-self" : "", r.id === state.peerId ? "row-selected" : ""].filter(Boolean).join(" ");
      const tr = el("tr", {
        class: trCls,
        onclick: () => {
          if (!r.isSelf) {
            state.peerId = r.id;
            const sel = document.getElementById("peer-select");
            if (sel) sel.value = r.id;
            const res = computeRows();
            renderLeaderboard(res.ranked, res.sorted);
            renderComparison(res.effWeights);
          }
        }
      });
      tr.appendChild(el("td", { class: "num mono", text: r.rank }));
      tr.appendChild(el("td", {}, [
        el("div", { class: "sys-name", text: r.name }),
        el("div", { class: "sys-meta", text: `${r.vendor} · ${r.license}` })
      ]));
      const badgeCls = r.status === "sunset-pivoted" ? "badge badge-warn" : "badge badge-ok";
      tr.appendChild(el("td", {}, el("span", { class: badgeCls, text: r.status === "sunset-pivoted" ? t("statusSunset") : t("statusActive") })));
      for (const lv of MATRIX_DATA.levels) {
        const sc = r.levels[lv.id].scoreX100;
        tr.appendChild(el("td", { class: "num" }, el("span", { class: heatClass(sc), text: fmtX100(sc) })));
      }
      tr.appendChild(el("td", { class: "num mono", style: "font-weight:800;font-size:0.88rem;", text: fmtX100(r.totalX100) }));
      tr.appendChild(el("td", { class: `num ${diff === 0 ? "delta-zero" : "delta-neg"}`, text: diff === 0 ? "0.00" : fmtX100(diff) }));
      tbody.appendChild(tr);
    }
  }

  function populateSelects() {
    const peerSel = document.getElementById("peer-select");
    clear(peerSel);
    for (const c of MATRIX_DATA.competitors) {
      if (c.isSelf) continue;
      peerSel.appendChild(el("option", { value: c.id, text: c.name }));
    }
    peerSel.value = state.peerId;

    const lvSel = document.getElementById("level-filter");
    clear(lvSel);
    lvSel.appendChild(el("option", { value: "all", text: t("allLevels") }));
    for (const lv of MATRIX_DATA.levels) {
      lvSel.appendChild(el("option", { value: lv.id, text: `${lv.id} · ${state.lang === "vi" ? lv.nameVi : lv.nameEn}` }));
    }
    lvSel.value = state.levelFilter;
  }

  function renderComparison(effWeights) {
    const self = MATRIX_DATA.competitors.find((c) => c.isSelf);
    const peer = MATRIX_DATA.competitors.find((c) => c.id === state.peerId) || MATRIX_DATA.competitors.find((c) => !c.isSelf);
    const list = document.getElementById("axis-list");
    clear(list);

    const filtered = MATRIX_DATA.axes.filter((ax) => {
      if (state.levelFilter !== "all" && ax.levelId !== state.levelFilter) return false;
      const diff = self.scores[ax.id].score - peer.scores[ax.id].score;
      if (state.diffFilter === "gaps" && diff >= 0) return false;
      if (state.diffFilter === "wins" && diff <= 0) return false;
      if (state.diffFilter === "ties" && diff !== 0) return false;
      return true;
    });

    if (filtered.length === 0) {
      list.appendChild(el("div", { class: "axis-item", text: t("noMatches") }));
    } else {
      if (!filtered.some((a) => a.id === state.selectedAxisId)) state.selectedAxisId = filtered[0].id;
      for (const ax of filtered) {
        const sSelf = self.scores[ax.id].score;
        const sPeer = peer.scores[ax.id].score;
        const diff = sSelf - sPeer;
        const dCls = diff > 0 ? "delta-pos" : diff < 0 ? "delta-neg" : "delta-zero";
        const axName = state.lang === "vi" ? ax.nameVi : ax.nameEn;
        const item = el("button", {
          type: "button",
          class: `axis-item${state.selectedAxisId === ax.id ? " selected" : ""}`,
          role: "listitem",
          onclick: () => {
            state.selectedAxisId = ax.id;
            renderComparison(effWeights);
          }
        }, [
          el("div", { class: "axis-head" }, [
            el("span", { text: `${ax.id} · ${axName}` }),
            el("span", { class: dCls, text: `${diff > 0 ? "+" : ""}${diff}` })
          ]),
          el("div", { class: "axis-bars" }, [
            el("span", { class: "mono", text: "AIKit" }),
            el("div", { class: "bar-track" }, el("div", { class: "bar-fill-self", style: `width:${sSelf}%` })),
            el("span", { class: "mono", style: "text-align:right;", text: sSelf })
          ]),
          el("div", { class: "axis-bars" }, [
            el("span", { class: "mono sys-meta", text: peer.name.slice(0, 10) }),
            el("div", { class: "bar-track" }, el("div", { class: "bar-fill-peer", style: `width:${sPeer}%` })),
            el("span", { class: "mono", style: "text-align:right;", text: sPeer })
          ])
        ]);
        list.appendChild(item);
      }
    }

    renderDrillCard(self, peer, effWeights);
  }

  function renderDrillCard(self, peer, effWeights) {
    const card = document.getElementById("drill-card");
    clear(card);
    const ax = MATRIX_DATA.axes.find((a) => a.id === state.selectedAxisId) || MATRIX_DATA.axes[0];
    const selfEntry = self.scores[ax.id];
    const peerEntry = peer.scores[ax.id];
    const axName = state.lang === "vi" ? ax.nameVi : ax.nameEn;
    const rubric = state.lang === "vi" ? ax.rubricVi : ax.rubricEn;
    const diff = selfEntry.score - peerEntry.score;

    card.appendChild(el("h3", { text: `${ax.id} · ${axName}` }));
    card.appendChild(el("div", { class: "meta-strip", style: "margin-top:0.3rem;" }, [
      el("span", { class: "badge mono", text: `${t("weightLabel")}: ${effWeights[ax.id]} bps (${fmtPct(effWeights[ax.id])})` }),
      el("span", { class: `badge ${diff > 0 ? "badge-ok" : diff < 0 ? "badge-warn" : ""} mono`, text: `Δ ${diff > 0 ? "+" : ""}${diff} pts` })
    ]));

    card.appendChild(el("div", { class: "drill-entry" }, [
      el("strong", { text: t("rubricLabel") }),
      el("div", { class: "sys-meta", text: rubric })
    ]));

    card.appendChild(el("div", { class: "drill-entry" }, [
      el("strong", { text: `${self.name}: ${selfEntry.score} / 100` }),
      el("div", { text: selfEntry.rationale }),
      el("div", { class: "sys-meta", style: "margin-top:0.25rem;" }, safeUrlLink(selfEntry.url, selfEntry.url))
    ]));

    card.appendChild(el("div", { class: "drill-entry" }, [
      el("strong", { text: `${peer.name}: ${peerEntry.score} / 100` }),
      el("div", { class: "sys-meta", style: "margin-bottom:0.2rem;", text: `${peer.pricingSummary} · ${peer.version}` }),
      el("div", { text: peerEntry.rationale }),
      el("div", { class: "sys-meta", style: "margin-top:0.25rem;" }, safeUrlLink(peerEntry.url, peerEntry.url))
    ]));

    const srcUl = el("ul", { class: "source-list" });
    for (const u of peer.sources) {
      srcUl.appendChild(el("li", {}, safeUrlLink(u, u)));
    }
    card.appendChild(el("div", { class: "drill-entry" }, [
      el("strong", { text: `${t("sourcesLabel")} (${peer.name})` }),
      srcUl
    ]));
  }

  function renderAll() {
    applyThemeAndLang();
    populateSelects();
    renderWeights();
    const res = computeRows();
    renderMetaAndKpis(res.ranked);
    renderLeaderboard(res.ranked, res.sorted);
    renderComparison(res.effWeights);
  }

  function wireEvents() {
    document.getElementById("lang-toggle").addEventListener("click", () => {
      state.lang = state.lang === "en" ? "vi" : "en";
      safeSetStorage("aikit_bench_lang", state.lang);
      renderAll();
    });
    document.getElementById("theme-toggle").addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      safeSetStorage("aikit_bench_theme", state.theme);
      applyThemeAndLang();
    });
    document.getElementById("btn-reset-weights").addEventListener("click", () => {
      state.levelWeights = { ...PRESETS.balanced };
      state.activePreset = "balanced";
      renderAll();
    });
    document.getElementById("search-input").addEventListener("input", (ev) => {
      state.search = ev.target.value || "";
      const res = computeRows();
      renderLeaderboard(res.ranked, res.sorted);
    });
    document.getElementById("toggle-active-only").addEventListener("change", (ev) => {
      state.hideSunset = Boolean(ev.target.checked);
      const res = computeRows();
      renderLeaderboard(res.ranked, res.sorted);
    });
    document.getElementById("peer-select").addEventListener("change", (ev) => {
      state.peerId = ev.target.value;
      const res = computeRows();
      renderLeaderboard(res.ranked, res.sorted);
      renderComparison(res.effWeights);
    });
    document.getElementById("level-filter").addEventListener("change", (ev) => {
      state.levelFilter = ev.target.value;
      renderComparison(computeRows().effWeights);
    });
    document.getElementById("diff-filter").addEventListener("change", (ev) => {
      state.diffFilter = ev.target.value;
      renderComparison(computeRows().effWeights);
    });
  }

  function boot() {
    if (!MATRIX_DATA || !Array.isArray(MATRIX_DATA.competitors)) {
      const main = document.getElementById("main-content");
      if (main) main.textContent = "Benchmark data missing. Run: node scripts/score_competitors_30axes.mjs --sync-js";
      return;
    }
    wireEvents();
    renderAll();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
