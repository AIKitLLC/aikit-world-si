/**
 * AIKit Comic Studio — Instant Lossless Bilingual UI Layer (VI <-> EN)
 * Translates UI chrome across ALL 4 pages (index.html, admin.html, mcp.html, architecture.html),
 * 7-Step Wizard, Stage 3D Director, 3D->Diffusion Enhancer, Multi-Level Scorecard / Continuous Loop,
 * and Admin (6 tabs) while NEVER modifying user-authored data, inputs, textareas, code, pre, SVG, or logs.
 *
 * Guarantees 100% lossless round-trip toggling (VI -> EN -> VI).
 */
(function (global) {
  "use strict";

  const STORAGE_KEY = "aikit_comic_studio_ui_lang";

  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "CODE", "PRE", "SVG", "CANVAS"]);
  const SKIP_TEXT_TAGS = new Set(["INPUT", "TEXTAREA"]);
  const SKIP_IDS = new Set([
    "wiz-ep-title",
    "mcp-response-out",
    "mcp-snippet-claude",
    "mcp-snippet-json",
    "rt-log-out",
    "model-test-log",
    "admin-json-editor",
    "adx-curl-box",
    "adx-quickstart-curl",
    "pro-lp-log",
    "loop-log-out",
    "skill-prompt-preview",
    "sk-compiled-preview",
    "settings-sync-report",
    "r2-hex-preview",
    "dag-event-log",
    "guide-curl",
    "guide-batch",
    "toast"
  ]);

  // Rich mixed-HTML blocks keyed by data-i18n-html="<key>".
  // Originals are cached verbatim in el._i18nOrigHtml for lossless VI -> EN -> VI switching.
  const HTML_EN_TO_VI = {
    // index.html
    "index-lib-lead":
      'Tạo, quản lý, rẽ nhánh và xuất bản truyện tranh trực tiếp. Mọi thay đổi tự động đồng bộ song song giữa <strong>RAM (In-Memory)</strong>, <strong>LocalStorage</strong> và <strong>Cloudflare R2</strong> (Last-Write-Wins).',
    "index-mcp-h1":
      'Thực thi Tác nhân MCP Phi trạng thái <code>2026-07-28</code>',
    "index-mcp-lead":
      'Endpoint Streamable HTTP không lưu phiên giúp các AI Agent (Antigravity, Claude Code, Codex, Cursor) tạo, sửa, rẽ nhánh, kiểm định QC, xuất file và xuất bản truyện tranh trực tiếp trên Cloudflare R2.',
    "index-sync-lead":
      'Mọi chỉnh sửa đều ghi song song vào <strong>In-Memory WASM</strong>, <strong><code>localStorage</code> của trình duyệt</strong> và <strong>Cloudflare Worker R2</strong> theo cơ chế Last-Write-Wins (dấu thời gian HLC).',
    "index-runtimes-lead":
      'Chạy trực tiếp các engine Alien WebAssembly/WebGPU không import ngoài ngay trong trình duyệt, hoặc kết nối LLM tương thích OpenAI nội bộ/BYO. Khóa API chỉ lưu cục bộ trong <code>localStorage</code>.',

    // admin.html
    "admin-hero-lead":
      'Quản lý mọi bộ chạy Alien nội bộ, đăng ký model LLM/diffusion/3D và gán cấu hình model &amp; prompt chính xác cho Bước 1–7. Đồng bộ lên <strong>Cloudflare R2</strong> (<code>studio/admin-config.json</code>) + <strong><code>localStorage</code></strong>. Khóa API bí mật luôn nằm riêng trong trình duyệt của bạn.',
    "admin-adx-lead":
      'Khám phá schema Stage-3D, Multi-Pass Bridge, Enhancer và MCP <code>2026-07-28</code> chỉ với một yêu cầu.',
    "admin-secret-lead":
      'Chỉ lưu cục bộ trong <code>localStorage</code> của trình duyệt. Không bao giờ ghi lên Cloudflare R2 hay gửi tới Worker.',
    "admin-skills-lead":
      'Chỉnh sửa, bật/tắt, tạo mới hoặc khôi phục các kỹ năng chuyên môn dùng lại, tự động biên dịch vào prompt Bước 1–7 và đồng bộ lên Cloudflare R2 (<code>studio/admin-skills.json</code>).',
    "admin-skills-preview-lead":
      'Hiển thị chính xác khối kỹ năng Markdown đã biên dịch được chèn vào <code>AlienRuntimes.generateText(..., { step })</code> theo danh sách <code>skillIds[]</code> của bước.',
    "admin-scoring-lead":
      'Đánh giá bất kỳ tập truyện nào qua 4 Trụ cột chính, 16 Trục chi tiết và bảng phân rã theo Bước/Khung. Chạy vòng lặp tinh chỉnh tăng dần đơn điệu qua <code>/v1/studio/episodes/:id/refine-step</code>.',
    "admin-json-lead":
      'Xuất, nhập, kiểm tra hoặc đồng bộ <code>studio/admin-config.json</code> giữa <code>localStorage</code> trình duyệt và Cloudflare R2.',

    // mcp.html
    "mcp-hero-h1":
      'Kết nối AI Agent qua MCP Phi trạng thái <code>2026-07-28</code>',
    "mcp-hero-lead":
      'Không lưu trạng thái phiên (không cần <code>Mcp-Session-Id</code>), đàm phán <code>MCP-Protocol-Version</code> trên từng yêu cầu (chính <code>2026-07-28</code>, dự phòng <code>2025-*</code>, trả <code>-32022</code> với phiên bản lạ, gỡ bỏ <code>ping</code> &rarr; <code>-32601</code>), <code>server/discover</code> có bộ nhớ đệm (<code>cacheScope: "public"</code>, <code>ttlMs: 60000</code>), và bộ công cụ Comic Studio + AlienDB-on-R2 thực thi được.',
    "mcp-token-lean":
      '<strong>Gọi <code>tools/call</code> tiết kiệm token:</strong> Truyền <code>"compact": true</code> (bỏ bản sao văn bản đẹp <code>content[0].text</code> nhưng vẫn giữ <code>structuredContent</code>) và tùy chọn <code>"fields": ["episode.episodeId", "episode.title"]</code> để chiếu theo đường dẫn dấu chấm sau khi ẩn bí mật. Khi <code>studio.episode.preview_svg</code> trả về <code>warnings[]</code> kèm <code>suggestedFix: {x, y, width}</code>, truyền lại đúng tọa độ đó cho <code>studio.bubble.upsert</code> để tự động hết chồng lấn. Toàn bộ vòng lặp 7 bước: <a href="./onboard.md">onboard.md §5</a>.',
    "mcp-safe-zones-h3":
      'Vùng an toàn thoại &amp; SFX trên <code>viewBox 360x220</code>',
    "mcp-safe-zones-lead":
      'Mỗi khung được dựng cố định ở <code>viewBox="0 0 360 220"</code> (<code>width="360" height="220"</code>). Cơ chế ngắt dòng thông minh theo từ và CJK giới hạn tối đa 4 dòng mỗi bong bóng.',
    "mcp-publish-gate":
      '<strong>Cổng xuất bản bắt buộc &amp; <code>calc_receipt_v2</code>:</strong> Xuất bản yêu cầu <code>ownerApproved: true</code> + mã màu neo <code>#RRGGBB</code> hợp lệ + <code>consistencyBps &ge; 8500</code> + <code>weightedOodaBps &ge; 8400</code> (trọng số 35/25/20/20). Tổng tỷ lệ chia bản quyền bảo toàn là <code>10000 bps</code> (<code>5000 / 3000 / 2000</code>) kèm chữ ký SHA-256.',
    "mcp-lww-trouble-1":
      '<strong><code>aliendb.r2.snapshot</code> báo thiếu <code>MANIFEST.json</code>?</strong><br />Các tập Studio lưu JSON cho đến khi khởi tạo điểm kiểm tra AlienDB <code>ADBW</code> v3. Hãy gọi <code>POST /v1/case-study/generate</code> để tạo sẵn <code>aliendb/cyber-lotus/ep01/MANIFEST.json</code> và <code>gen-2/base.adbw</code>, hoặc đọc danh sách manifest đã khởi tạo do công cụ trả về.',
    "mcp-lww-trouble-2":
      '<strong><code>aliendb.lww.sync</code> báo thiếu bản sao (replica)?</strong><br />Cơ chế LWW 3 tầng hội tụ <code>in-memory</code>, <code>local-storage</code> và <code>server-r2</code> bằng HLC 60-bit (<code>writeMs</code>, <code>hlcCounter</code>, <code>writerTier</code>). Luôn truyền tường minh các đối tượng <code>inMemory</code> / <code>localStorage</code> khi gọi từ tác nhân không giao diện.',
    "mcp-guided-prompts":
      '<strong>6 Prompt hướng dẫn (<code>prompts/get</code>):</strong> <code>create-comic-episode</code>, <code>translate-episode-locales</code>, <code>audit-continuity-qc</code>, <code>refine-panel-layout</code>, <code>polish-svg-layout-qc</code>, <code>setup-3tier-lww-sync</code>.',

    // architecture.html
    "arch-hero-lead":
      'Nghiên cứu tình huống sản xuất truyện tranh trọn gói &mdash; <strong>Cyber-Lotus Ep.01: Signal Above Sector 9</strong> (2 hồ sơ nhân vật gốc, đường cong căng thẳng 3 hồi, kịch bản 6 khung góc máy/ống kính, bố cục kép Manga/Webtoon, <strong>24 lớp SVG tách rời + inpaint cục bộ một lớp ở Khung 4</strong>, <strong>24 bong bóng thoại vector đa ngôn ngữ <code>VI/EN/JP/KR</code></strong> và phát hành L4 OODA) &mdash; lưu trữ trên <strong>8 bảng quan hệ MVCC AlienDB (<code>87</code> dòng)</strong> đóng dấu CRC32C Castagnoli dưới dạng checkpoint <code>ADBW</code> v3 &amp; khung WAL trên <strong>Cloudflare R2</strong>.',
    "arch-l0-lead":
      'Biên dịch 100% từ Pure Alien (<code>src/world/*.aln</code> + thư viện chuẩn <code>lib/db/*</code> AlienDB) sang mã máy AArch64/x86-64 và WebAssembly 0-import chạy trên Cloudflare Workers + R2.',
    "arch-l1-lead":
      'Mọi bước, thao tác chuyển nhánh (<code>A / B / C</code>), tách 4 lớp khung hình, inpaint cục bộ một lớp Khung 4, bong bóng thoại vector 4 ngôn ngữ (<code>VI/EN/JP/KR</code>) và checkpoint R2 <code>ADBW</code> v3 bên dưới đều chạy trực tiếp trên nhân AlienDB <code>aikit-world-si.wasm</code> 0-import.',
    "arch-dag-lead":
      'Bấm <strong>Option A / B / C</strong> ở bất kỳ bước nào để chuyển con trỏ <code>O(1)</code> không phá hủy + cập nhật dòng nhánh <code>db.branch/branch-fork</code>:',
    "arch-lww-lead":
      'Mỗi thao tác chỉnh sửa đều gửi đồng thời một bản chụp nhị phân <code>ADBW</code> v3 niêm phong CRC32C (<code>Promise.allSettled</code>) tới <strong>In-Memory WASM</strong>, <strong><code>localStorage</code> trình duyệt</strong> và <strong>Server R2</strong>. Xung đột được giải quyết tất định bằng hàm Pure-Alien HLC 60-bit <code>world_wasm_resolve_lww_3way</code> (bản ghi hợp lệ mới nhất thắng; dữ liệu hỏng hoặc đồng hồ lệch tương lai &gt;24h bị cách ly).',
    "arch-r2-lead":
      'Bấm <strong>Inspect / Download</strong> trên bất kỳ đối tượng trực tiếp nào do <code>world_wasm_export_r2_object_bytes</code> sinh ra trong WebAssembly:',
    "arch-l2-lead":
      'Kết hợp rào chắn Durable Object một người ghi mỗi tập (<code>EpisodeAlienDbCoordinator</code>), checkpoint/WAL <code>ADBW</code> v3 bất biến + FastCDC CAS trên Cloudflare R2 và các hàng đợi coprocessor cô lập.',
    "arch-l3-lead":
      'Kiểm chứng AST S-expression tĩnh tất định từ <code>arcade-agent v0.7.0</code> đối chiếu <code>architecture.spec.json</code> (<code>220</code> thực thể Alien, <code>0</code> chưa ánh xạ, <code>0</code> mùi kiến trúc).',
    "arch-l4-lead":
      'Các tác nhân con chạy song song trong các <code>git worktree</code> cô lập với tập file <code>src/world/*.aln</code> không chồng lấn và phải vượt qua <code>--caps none --strict-types</code>, <code>alien-fmt --check</code>, AlienDB WASM 0-import, replay Cloudflare R2 và cổng ARCADE.'
  };

  const EN_TO_VI = {
    // Comic vs Picture Book export modes
    "Comic .HTML (Dialogue-Only)": "Truyện tranh .HTML (Chỉ đối thoại)",
    "Comic (Dialogue-Only)": "Truyện tranh (Chỉ đối thoại)",
    "Picture Book (Narrator)": "Sách tranh (Người kể chuyện)",

    // Topbar & Navigation
    "Skip to main content": "Bỏ qua tới nội dung chính",
    "Library": "Thư viện",
    "7-Step Wizard": "Quy trình 7 Bước",
    "Agent MCP": "MCP Tác nhân",
    "Admin": "Quản trị",
    "Runtimes": "Bộ chạy AI",
    "Architecture": "Kiến trúc",
    "Benchmarks (10x30)": "Đo chuẩn (10x30)",
    "Theme": "Giao diện",
    "Light / Dark": "Sáng / Tối",
    "Studio": "Studio",
    "← Studio": "← Studio",
    "← Back to Studio": "← Quay lại Studio",
    "MCP Guide": "Hướng dẫn MCP",
    "Admin & Models": "Quản trị & Models",
    "Architecture & ARCADE": "Kiến trúc & ARCADE",
    "Studio Wizard": "Quy trình Studio",
    "Studio Admin Console": "Bảng quản trị Studio",
    "Local Alien Stack · Models Registry · Step 1–7 Config": "Stack Alien nội bộ · Danh mục Model · Cấu hình Bước 1–7",
    "7-Step Wizard · AlienDB LWW · MCP 2026-07-28": "Quy trình 7 Bước · AlienDB LWW · MCP 2026-07-28",
    "Stateless Dual-Era 2026-07-28": "Phi trạng thái Dual-Era 2026-07-28",
    "100% Pure Alien (.aln) · 7-Step Comic Case Study · Cloudflare Workers + R2": "100% Pure Alien (.aln) · Case Study 7 Bước · Cloudflare Workers + R2",
    "Toggle theme": "Chuyển giao diện sáng/tối",
    "Toggle color theme": "Chuyển giao diện màu",
    "Back to Studio Library": "Quay lại Thư viện Studio",
    "AIKit Comic Studio — Back to Library": "AIKit Comic Studio — Quay lại Thư viện",
    "AIKit Comic Studio — Back to Studio": "AIKit Comic Studio — Quay lại Studio",
    "Studio Navigation": "Điều hướng Studio",
    "Admin Navigation": "Điều hướng Quản trị",
    "Admin configuration sections": "Các mục cấu hình Quản trị",
    "Admin Console: Local Alien Stack, Models Registry & Step 1–7 Configs": "Quản trị: Stack Alien nội bộ, Danh mục Model & Cấu hình Bước 1–7",
    "Alien Web WASM, alien-candle, dllm-alien, liteca-alien & BYO LLM": "Alien Web WASM, alien-candle, dllm-alien, liteca-alien & BYO LLM",
    "Open Sync & R2 Settings": "Mở cài đặt đồng bộ & R2",

    // Library View
    "Studio Projects & Episodes": "Dự án & Tập truyện Studio",
    "+ New Comic": "+ Tạo truyện mới",
    "Quick Create": "Tạo nhanh",
    "Open Command Palette": "Mở bảng lệnh nhanh",
    "Command Palette (Cmd/Ctrl+K)": "Bảng lệnh nhanh (Cmd/Ctrl+K)",
    "Resume Last Draft:": "Tiếp tục bản nháp:",
    "Backup JSON": "Sao lưu JSON",
    "Studio Quick Create": "Tạo truyện nhanh",
    "2×2 Grid & Recipe": "Lưới 2×2 & Công thức",
    "Layer & Mask Pad": "Bảng lớp & Mặt nạ",
    "Create & Open Episode": "Tạo & Mở tập truyện",
    "Export Full Backup JSON": "Xuất sao lưu JSON đầy đủ",
    "Compact Prompt": "Rút gọn Prompt",
    "Clone & Remix": "Nhân bản & Phối lại",
    "Use This Recipe": "Dùng công thức này",
    "Keyboard Shortcuts": "Phím tắt",
    "Paste Story Beats": "Dán cốt truyện / cảnh",
    "RTL Manga": "Manga phải→trái",
    "Compare A vs B": "So sánh A với B",
    "Import JSON": "Nhập JSON",
    "Sync R2": "Đồng bộ R2",
    "All Status": "Tất cả trạng thái",
    "Draft": "Bản nháp",
    "Published": "Đã xuất bản",
    "Search episodes, series, or genres...": "Tìm tập truyện, series hoặc thể loại...",
    "Search episodes, series, or genres": "Tìm tập truyện, series hoặc thể loại",
    "Filter episodes by status": "Lọc tập truyện theo trạng thái",
    "No matching episodes": "Không tìm thấy tập truyện phù hợp",
    "No episode selected": "Chưa chọn tập truyện nào",
    "← Go to Library": "← Về Thư viện",
    "Open Wizard": "Mở quy trình",
    "Open": "Mở",
    "Export": "Xuất file",
    "Duplicate": "Nhân bản",
    "Delete": "Xóa",

    // Wizard Bar & Footer
    "← Library": "← Thư viện",
    "← Previous Step": "← Bước trước",
    "Next Step →": "Bước tiếp →",
    "Save & Sync": "Lưu & Đồng bộ",
    "Saved": "Đã lưu",
    "Saving...": "Đang lưu...",
    "Saved local": "Đã lưu nội bộ",
    "Saved (RAM + LocalStorage)": "Đã lưu (RAM + LocalStorage)",
    "Saved local (R2 offline)": "Đã lưu nội bộ (R2 ngoại tuyến)",
    "Episode": "Tập truyện",
    "Episode:": "Tập truyện:",
    "Step:": "Bước:",
    "LWW: Initializing...": "LWW: Đang khởi tạo...",
    "LWW: Syncing...": "LWW: Đang đồng bộ...",

    // 7 Step Names & Wizard Step Cards
    "World & Cast": "Thế giới & Nhân vật",
    "Story Arc": "Cốt truyện",
    "Panel Script": "Kịch bản khung",
    "Layout": "Bố cục",
    "Layout & 3D Blocking": "Bố cục & Dàn cảnh 3D",
    "Artwork Layers": "Lớp hình ảnh",
    "Artwork Layers & DiT": "Lớp hình ảnh & DiT",
    "Bubbles & L10n": "Thoại & Đa ngôn ngữ",
    "QC & Export": "Kiểm định & Xuất bản",
    "Step 1: World & Cast": "Bước 1: Thế giới & Nhân vật",
    "Step 2: Story Arc": "Bước 2: Cốt truyện",
    "Step 3: Panel Script": "Bước 3: Kịch bản khung",
    "Step 4: Layout & 3D": "Bước 4: Bố cục & 3D",
    "Step 5: Artwork & DiT": "Bước 5: Hình ảnh & DiT",
    "Step 6: Bubbles & L10n": "Bước 6: Thoại & L10n",
    "Step 7: QC & Export": "Bước 7: Kiểm định & Xuất",
    "Step 1 — World & Character Bible (IP Core)": "Bước 1 — Thế giới & Hồ sơ Nhân vật (Lõi IP)",
    "Step 2 — Story Arc & Episode Outline": "Bước 2 — Cốt truyện & Đề cương tập",
    "Pacing & Tension Curve": "Nhịp độ & Đường cong căng thẳng",
    "Step 4 — Storyboard & Page/Webtoon Layout": "Bước 4 — Phân cảnh & Bố cục Trang/Webtoon",
    "Live Wireframe Preview": "Xem trước khung dây trực tiếp",
    "Step 7 — Continuity QC & Release Gate": "Bước 7 — Kiểm định nhất quán QC & Cổng phát hành",
    "Real Production Exports": "Xuất bản sản xuất thực tế",
    "+ New Option": "+ Thêm phương án",
    "Keep Current": "Giữ hiện tại",
    "Selective Re-Sync": "Đồng bộ lại có chọn lọc",
    "+ Add Character": "+ Thêm nhân vật",
    "Save Arc": "Lưu cốt truyện",
    "+ Add Panel": "+ Thêm khung",
    "Save Layout": "Lưu bố cục",
    "Reset SVG": "Khôi phục SVG",
    "preview.svg Check": "Kiểm tra preview.svg",
    "+ Add Bubble": "+ Thêm bong bóng",
    "Page Mode": "Chế độ trang",
    "Webtoon Scroll": "Cuộn dọc Webtoon",
    "Download .CBZ Archive": "Tải gói .CBZ",
    "Webtoon .HTML": "Webtoon .HTML",
    "Print .HTML": "In ấn .HTML",
    "Layered SVG .JSON": "SVG phân lớp .JSON",
    "OTIO 9:16 .JSON": "OTIO 9:16 .JSON",
    "Script .MD": "Kịch bản .MD",
    "Backup .JSON": "Sao lưu .JSON",
    "Mở Reader & WASM 3D Editor ↗": "Mở Reader & WASM 3D Editor ↗",
    "AlienDB ADBW .adbw": "AlienDB ADBW .adbw",
    "Series Title": "Tên Series",
    "World Setting & Era": "Bối cảnh thế giới & Thời đại",
    "Lighting & Mood": "Ánh sáng & Không khí",
    "Art Style": "Phong cách mỹ thuật",
    "Logline": "Tóm tắt một câu (Logline)",
    "Act 1 — Setup & Hook": "Hồi 1 — Thiết lập & Mở đầu",
    "Act 2 — Escalation & Twist": "Hồi 2 — Cao trào & Bước ngoặt",
    "Act 3 — Climax & Payoff": "Hồi 3 — Đỉnh điểm & Giải quyết",
    "Cliffhanger / Next Episode Hook": "Điểm treo / Móc nối tập sau",
    "Columns (1..4)": "Số cột (1..4)",
    "Page Width (px)": "Rộng trang (px)",
    "Webtoon Width (px)": "Rộng Webtoon (px)",
    "Render Adapter Backend": "Backend bộ render",
    "Consistency Score (bps, min 8500)": "Điểm nhất quán (bps, tối thiểu 8500)",

    // Step Pro Addons
    "Pro Step 2 — Pacing Metrics & AI Arc Options": "Pro Bước 2 — Nhịp độ & Phương án Cốt truyện AI",
    "Pro Step 6 — AI Translation & Balloon Styling": "Pro Bước 6 — Dịch AI & Kiểu bóng thoại",
    "Multi-Level Scorecard (3 Levels × 16 Axes) & Continuous Loop": "Bảng điểm Đa tầng (3 cấp × 16 trục) & Vòng lặp liên tục",
    "Originality / Copy-Overlap Check (optional source chapter/reference text)": "Kiểm tra nguyên bản / trùng lặp (văn bản tham chiếu tùy chọn)",
    "AI Brainstorm Cast (WASM / LLM)": "AI gợi ý nhân vật (WASM / LLM)",
    "Check 6-Gram Overlap": "Kiểm tra trùng lặp 6-Gram",
    "AI Brainstorm Options A/B/C": "AI gợi ý nhánh A/B/C",
    "Run dllm-alien /v1/infill (P2)": "Chạy dllm-alien /v1/infill (Khung 2)",
    "Export bob-alien 3D Blocking JSON": "Xuất JSON dàn cảnh 3D bob-alien",
    "Run DiT WASM Render": "Chạy render DiT WASM",
    "Build Flux / Qwen Prompt": "Tạo prompt Flux / Qwen",
    "Clear": "Xóa",
    "Save Mask PNG": "Lưu mặt nạ PNG",
    "Backdrop Style": "Phong cách nền",
    "Color-Grading LUT": "Bộ màu LUT",
    "Expression": "Biểu cảm",
    "High-DPI PNG .CBZ (1080px)": "Xuất .CBZ PNG nét cao (1080px)",
    "Real Print .PDF (A4)": "Xuất .PDF in ấn (A4)",
    "Download .SRT Subtitles": "Tải phụ đề .SRT",
    "Play 9:16 Teaser + SFX": "Phát teaser 9:16 + âm thanh",
    "Record .WEBM Video": "Ghi video .WEBM",
    "Pause / Resume": "Tạm dừng / Tiếp tục",

    // Step 4: 3D Stage Director
    "3D Stage Director": "Đạo diễn Sân khấu 3D",
    "Interactive 3D Stage Director": "Đạo diễn Sân khấu 3D tương tác",
    "Interactive 3D Stage Director & Multi-Pass Inspector": "Đạo diễn Sân khấu 3D & Trình kiểm tra Đa lớp",
    "Drag canvas to orbit · scroll to zoom · animate transitions across panels": "Kéo để xoay góc máy · cuộn để phóng to · chuyển cảnh mượt giữa các khung",
    "Skeleton Rig": "Khung xương 14 khớp",
    "14-Bone Skeleton Rig": "Khung xương 14 khớp",
    "Safe Zones": "Vùng an toàn thoại",
    "Head Safe-Zones & Bubble Bands": "Vùng an toàn đầu & bong bóng thoại",
    "Grid & Horizon": "Lưới & Đường chân trời",
    "Single Pass": "Xem 1 lớp",
    "Single-Pass": "Xem 1 lớp",
    "4-Up Multi-Pass": "Xem 4 lớp song song",
    "3D Stage + Rig": "Sân khấu 3D + Xương",
    "Flat Albedo": "Màu phẳng (Flat Albedo)",
    "Depth + Normal": "Độ sâu + Pháp tuyến",
    "Part-ID Mask + Lineart": "Mặt nạ lớp + Nét vẽ Sobel",
    "Part-ID + Sobel": "Mặt nạ lớp + Sobel",
    "Save Scene IR (R2)": "Lưu Scene IR (R2)",
    "Render Real bob-alien 3D": "Render 3D thật (bob-alien)",
    "Play": "Phát",
    "Play Cutscene": "Phát cảnh quay",
    "Reset Camera": "Đặt lại góc máy",
    "Pause": "Tạm dừng",
    "Agentic DX Drawer": "Ngăn Agentic DX (LLM)",
    "Actor Controls": "Điều khiển nhân vật",
    "Actor": "Nhân vật",
    "Lighting": "Ánh sáng",
    "Lighting Preset": "Mẫu ánh sáng",
    "Cutscene Timeline Scrubber (0–100%)": "Thanh tua dòng thời gian (0–100%)",
    "Camera Lens": "Ống kính camera",
    "Zoom": "Phóng to",
    "Pose": "Tư thế",
    "Yaw": "Xoay ngang (Yaw)",
    "Position X": "Vị trí X",
    "Position Z": "Vị trí Z",
    "Scene IR JSON": "Scene IR JSON",
    "bob-alien .pipe": "bob-alien .pipe",
    "Enhance Plan JSON": "Enhance Plan JSON",
    "curl / ADX": "curl / ADX",
    "Copy Active Tab": "Sao chép tab đang mở",
    "Copy curl": "Sao chép lệnh curl",

    // Step 5: 3D -> Diffusion Neural Enhancer
    "3D → Diffusion Neural Enhancer": "Làm mịn 3D → Diffusion",
    "Run 2-Pass Enhance": "Chạy làm mịn 2 bước",
    "Split Slider": "Thanh trượt so sánh",
    "Side-by-Side": "Xem song song",
    "BEFORE · 3D Control Pass": "TRƯỚC · Khung 3D gốc",
    "AFTER · Neural Enhanced": "SAU · Đã làm mịn AI",
    "Copy Enhance Plan JSON": "Copy kế hoạch Enhance JSON",
    "Apply Enhanced to Panel": "Áp dụng ảnh làm mịn vào khung",
    "Target Style": "Phong cách đích",

    // Step 7: Multi-Level Scorecard & Continuous Loop
    "Multi-Level Scorecard (3 Levels × 16 Axes)": "Bảng điểm Đa tầng (3 cấp × 16 trục)",
    "Multi-Level Scorecard (3 Levels × 16 Axes) & Continuous OODA Loop": "Bảng điểm Đa tầng (3 cấp × 16 trục) & Vòng lặp OODA liên tục",
    "Evaluate": "Chấm điểm",
    "Evaluate Scorecard": "Chấm điểm bảng",
    "Refresh Episodes": "Làm mới danh sách tập",
    "Step Once": "Cải thiện 1 bước",
    "Start Loop": "Bắt đầu lặp liên tục",
    "Start Continuous Loop": "Chạy lặp liên tục",
    "Resume": "Tiếp tục",
    "Stop": "Dừng",
    "Clear Log": "Xóa nhật ký",
    "Narrative & Dramatic Craft": "Nội dung & Kịch tính",
    "Visual, Camera & Spatial Continuity": "Hình ảnh, Camera & Không gian",
    "Localization, Lettering & Accessibility": "Đa ngôn ngữ, Chữ & Dễ đọc",
    "Production Governance & Provenance": "Quản trị & Nguồn gốc",
    "Level 1 — 4 Macro Pillars": "Cấp 1 — 4 Trụ cột chính",
    "Level 2 — 16 Granular Axes": "Cấp 2 — 16 Trục chi tiết",
    "Level 3A — Pipeline Steps (1–7)": "Cấp 3A — Các bước quy trình (1–7)",
    "Level 3 — Per-Step & Per-Panel Breakdown": "Cấp 3 — Chi tiết từng Bước & Khung",
    "Weakest Axes": "Các trục yếu nhất",
    "Priority Weakest Axes (Next OODA Targets)": "Các trục yếu ưu tiên (Mục tiêu OODA tiếp theo)",
    "Iteration History": "Lịch sử vòng lặp",
    "Iteration Delta Ledger": "Sổ cái biến thiên vòng lặp",
    "Iter": "Lần lặp",
    "Time": "Thời gian",
    "Target Axis": "Trục mục tiêu",
    "Before": "Trước",
    "After": "Sau",
    "Delta": "Chênh lệch",
    "Result": "Kết quả",
    "Applied Changes": "Thay đổi đã áp dụng",
    "No loop iterations run yet.": "Chưa chạy vòng lặp nào.",
    "No scorecard loaded yet. Select an episode and click Evaluate Scorecard.": "Chưa tải bảng điểm. Hãy chọn một tập truyện và bấm Chấm điểm bảng.",
    "Multi-level scorecard visualization": "Hiển thị trực quan bảng điểm đa tầng",

    // MCP View & mcp.html
    "Connect Your Agent": "Kết nối Agent LLM",
    "Live Stateless MCP Runner": "Chạy thử MCP phi trạng thái",
    "MCP Endpoint URL": "URL Endpoint MCP",
    "Method": "Phương thức",
    "Tool (for tools/call)": "Công cụ (cho tools/call)",
    "JSON Arguments / Params": "Tham số JSON",
    "Claude Code CLI": "Claude Code CLI",
    "Antigravity / Cursor / Codex (mcp.json)": "Antigravity / Cursor / Codex (mcp.json)",
    "compact: true (omit dup text)": "compact: true (lược bỏ văn bản lặp)",
    "Projection fields (comma-sep, optional)": "Chiếu trường fields (phân tách dấu phẩy, tùy chọn)",
    "e.g. episode.episodeId,episode.title": "vd. episode.episodeId,episode.title",
    "Execute POST /mcp/v2": "Thực thi POST /mcp/v2",
    "Copy": "Sao chép",
    "Copied": "Đã chép",
    "Copy failed": "Sao chép lỗi",
    "Executable Studio & AlienDB Tools": "Công cụ Studio & AlienDB khả dụng",
    "Tool Name": "Tên công cụ",
    "Mode": "Chế độ",
    "Description": "Mô tả",
    "Idle": "Sẵn sàng",
    "7-Step Agent Workflow": "Quy trình 7 bước cho Agent",
    "Supported HTTP & MCP Endpoints": "Các Endpoint HTTP & MCP được hỗ trợ",
    "3-Tier LWW Sync & Troubleshooting": "Đồng bộ LWW 3 tầng & Xử lý sự cố",
    "Live Tool Directory": "Danh mục công cụ trực tiếp",
    "Fetching from /mcp/v2...": "Đang tải từ /mcp/v2...",
    "Loading live tool metadata from POST /mcp/v2…": "Đang tải metadata công cụ từ POST /mcp/v2…",
    "24 tools · stateless": "24 công cụ · phi trạng thái",

    // Modals (index.html)
    "Create New Comic Episode": "Tạo tập truyện mới",
    "Close New Comic modal": "Đóng hộp thoại tạo truyện",
    "Close Sync Settings modal": "Đóng hộp thoại cài đặt đồng bộ",
    "Start From": "Bắt đầu từ",
    "Blank Comic Project (fresh cast & panels)": "Dự án truyện trống (nhân vật & khung mới)",
    "Starter Template: Cyber-Lotus Ep.01 (6 panels, 4 locales)": "Mẫu khởi đầu: Cyber-Lotus Ep.01 (6 khung, 4 ngôn ngữ)",
    "Series Name / Slug": "Tên Series / Slug",
    "e.g. neon-lotus": "vd. neon-lotus",
    "Genre": "Thể loại",
    "Episode Title": "Tiêu đề tập truyện",
    "e.g. Episode 01: The Rooftop Signal": "vd. Tập 01: Tín hiệu trên sân thượng",
    "Primary Locale": "Ngôn ngữ chính",
    "Panels": "Số khung",
    "IP Security Tier": "Mức bảo mật IP",
    "Cancel": "Hủy",
    "Create & Open Wizard": "Tạo & Mở quy trình",
    "3-Tier LWW Sync & Cloudflare R2 Settings": "Cài đặt đồng bộ LWW 3 tầng & Cloudflare R2",
    "Cloudflare Worker API Origin (auto-detected on Workers)": "URL Cloudflare Worker (tự nhận diện khi chạy Workers)",
    "Test R2 / AlienDB Replay": "Kiểm tra replay R2 / AlienDB",
    "Close": "Đóng",
    "Alien Web WASM & LLM Runtimes": "Bộ chạy Alien Web WASM & LLM",
    "Load mini_llama_q8": "Tải mini_llama_q8",
    "Load SmolLM2-135M (HF+OPFS)": "Tải SmolLM2-135M (HF+OPFS)",
    "Run 16 Invariants & Block Demo (WASM)": "Chạy kiểm tra 16 bất biến & demo (WASM)",
    "Save Runtime Config": "Lưu cấu hình bộ chạy",
    "Not loaded": "Chưa tải",
    "Ready (./runtimes/dllm/dllm-alien.wasm)": "Sẵn sàng (./runtimes/dllm/dllm-alien.wasm)",
    "Ready (./runtimes/liteca/liteca-alien.wasm) — usable directly inside Step 5!": "Sẵn sàng (./runtimes/liteca/liteca-alien.wasm) — dùng trực tiếp trong Bước 5!",
    "Optional local server: http://localhost:8080 (for live /v1/infill)": "Server nội bộ tùy chọn: http://localhost:8080 (chạy /v1/infill thật)",
    "model name (e.g. qwen2.5:7b)": "tên model (vd. qwen2.5:7b)",
    "API Key (optional, saved locally only)": "Khóa API (tùy chọn, chỉ lưu nội bộ)",
    "Auto (BYO → alien-candle → Prompt)": "Tự động (BYO → alien-candle → Prompt)",
    "Auto (Step Model → Fallback → BYO → WASM)": "Tự động (Model bước → Dự phòng → BYO → WASM)",
    "Prefer alien-candle WASM/WebGPU": "Ưu tiên alien-candle WASM/WebGPU",
    "Prefer BYO OpenAI-Compatible": "Ưu tiên BYO tương thích OpenAI",
    "AI / WASM Copilot Output": "Kết quả AI / WASM Copilot",
    "Apply to Step": "Áp dụng vào Bước",

    // Admin Console Tabs, Headers, Forms & Tables
    "Alien Stack, Models & Pipeline Admin": "Quản trị Stack Alien, Models & Quy trình",
    "Save All to R2 + Local": "Lưu tất cả (R2 + Nội bộ)",
    "Reset Defaults": "Khôi phục mặc định",
    "1. Local Alien Stack": "1. Stack Alien nội bộ",
    "2. Models Setup": "2. Cấu hình Models",
    "3. Step 1–7 Configs": "3. Cấu hình Bước 1–7",
    "4. Skills Studio": "4. Quản lý Kỹ năng",
    "5. Scoring & Loop": "5. Chấm điểm & Vòng lặp",
    "6. JSON & R2 Sync": "6. JSON & Đồng bộ R2",
    "Live Local Alien Services & WASM Kernels": "Trạng thái dịch vụ Alien & nhân WASM nội bộ",
    "Probe every local service endpoint and bundled 0-import WebAssembly module.": "Kiểm tra mọi dịch vụ nội bộ và các module WebAssembly 0-import tích hợp sẵn.",
    "Service health statuses": "Trạng thái hoạt động các dịch vụ",
    "Check All Services": "Kiểm tra tất cả dịch vụ",
    "Restore 100% Local Defaults": "Khôi phục mặc định 100% nội bộ",
    "Stack Endpoint URLs": "Địa chỉ Endpoint các dịch vụ",
    "Save Stack Endpoints": "Lưu địa chỉ dịch vụ",
    "Cloudflare Worker Origin (R2 + DO + MCP)": "URL gốc Cloudflare Worker (R2 + DO + MCP)",
    "Leave empty to auto-detect (e.g. http://127.0.0.1:8787)": "Để trống để tự nhận diện (vd. http://127.0.0.1:8787)",
    "Empty uses current origin automatically.": "Để trống sẽ tự dùng origin hiện tại.",
    "alien-candle OpenAI HTTP/SSE Server": "Server HTTP/SSE OpenAI alien-candle",
    "alien-candle Native Metal 7B (:8081)": "alien-candle Metal gốc 7B (:8081)",
    "dllm-alien Native Metal 7B (:8082)": "dllm-alien Metal gốc 7B (:8082)",
    "Qwen2.5-7B Metal": "Qwen2.5-7B Metal",
    "Qwen2.5-7B Uncensored Metal": "Qwen2.5-7B Không kiểm duyệt Metal",
    "Huihui-Qwen3-8B Uncensored Metal": "Huihui-Qwen3-8B Không kiểm duyệt Metal",
    "Content, Providers & Channels": "Nội dung, Nhà cung cấp & Kênh",
    "AlienBrowser Bridge URL (": "URL Cầu nối AlienBrowser (",
    "AlienBrowser Pure-Alien Bridge (:8422)": "Cầu nối Thuần AlienBrowser (:8422)",
    "AlienBrowser & Chrome Session Import": "AlienBrowser & Nhập phiên Chrome",
    "Refresh Sessions": "Làm mới phiên",
    "Subscription Service": "Dịch vụ gói đăng ký",
    "Session Label": "Nhãn phiên",
    "Target Origin URL": "URL Origin đích",
    "Import Format": "Định dạng nhập",
    "Or Upload Export File (.json / .txt)": "Hoặc tải tệp xuất (.json / .txt)",
    "Paste Chrome Cookie / Session Export": "Dán dữ liệu Cookie / Phiên Chrome",
    "Import Chrome Session": "Nhập phiên Chrome",
    "Import from Chrome CDP (:9222)": "Nhập từ Chrome CDP (:9222)",
    "Copy macOS CDP Command": "Sao chép lệnh CDP macOS",
    "Session": "Phiên",
    "Origin": "Nguồn (Origin)",
    "Cookies": "Cookie",
    "AlienBrowser": "AlienBrowser",
    "Status": "Trạng thái",
    "Content Types, Provider Types & Publishing Channels": "Loại nội dung, Loại nhà cung cấp & Kênh đăng",
    "Reset Catalog": "Đặt lại danh mục",
    "Save Catalog to R2": "Lưu danh mục lên R2",
    "Content Types": "Loại nội dung",
    "Content Format": "Định dạng nội dung",
    "Aspect Ratios": "Tỷ lệ khung hình",
    "Default Provider": "Nhà cung cấp mặc định",
    "Channels": "Kênh",
    "Exports": "Xuất bản",
    "Render Brand Card": "Kết xuất Thẻ thương hiệu",
    "Content Type ID": "ID loại nội dung",
    "Content Type Label": "Nhãn loại nội dung",
    "Aspect Ratios (comma-sep)": "Tỷ lệ khung hình (phân cách bằng dấu phẩy)",
    "Default Provider Type": "Loại nhà cung cấp mặc định",
    "Default Channels": "Kênh mặc định",
    "Export Formats": "Định dạng xuất",
    "Sample Reference URL": "URL tham chiếu mẫu",
    "Save Content Type": "Lưu loại nội dung",
    "Provider Types": "Loại nhà cung cấp",
    "Auth Mode": "Chế độ xác thực",
    "Policy": "Chính sách",
    "Publishing Channels": "Kênh xuất bản",
    "Channel": "Kênh",
    "Specs": "Thông số",
    "Session ID": "ID phiên",
    "Channel ID": "ID kênh",
    "Channel Label": "Nhãn kênh",
    "Handle / Account": "Tên tài khoản / Handle",
    "Channel Aspect Ratio": "Tỷ lệ khung của kênh",
    "Max Chars": "Số ký tự tối đa",
    "Allowed Content Types": "Loại nội dung được phép",
    "Channel Provider": "Nhà cung cấp của kênh",
    "Chrome Session ID": "ID phiên Chrome",
    "Self-Reply Link": "Link trả lời nối tiếp",
    "Save Channel": "Lưu kênh",
    "Content Type": "Loại nội dung",
    "Target Channel": "Kênh đích",
    "Chrome Session (AlienBrowser)": "Phiên Chrome (AlienBrowser)",
    "Probe": "Kiểm tra",
    "Preview 3:2": "Xem trước 3:2",
    "Chrome 1P CookieJar": "Kho Cookie 1P Chrome",
    "Fast-dLLM-v2-7B Metal": "Fast-dLLM-v2-7B Metal",
    "alien-candle Local SDK Path": "Đường dẫn SDK alien-candle nội bộ",
    "alien-candle Local WASM Path": "Đường dẫn WASM alien-candle nội bộ",
    "alien-candle Default GGUF Path": "Đường dẫn GGUF mặc định alien-candle",
    "dllm-alien Native HTTP Server (optional /v1/infill)": "Server HTTP gốc dllm-alien (tùy chọn /v1/infill)",
    "dllm-alien Studio UI": "Giao diện Studio dllm-alien",
    "dllm-alien Local WASM Path": "Đường dẫn WASM dllm-alien nội bộ",
    "liteca-alien Studio UI": "Giao diện Studio liteca-alien",
    "liteca-alien Local WASM Path": "Đường dẫn WASM liteca-alien nội bộ",
    "bob-alien 3D Showcase / Live URL": "URL trình diễn 3D bob-alien",
    "bob-alien Multi-Pass Bridge URL (:8421)": "URL cầu nối đa lớp bob-alien (:8421)",
    "Local Diffusion Server URL (optional SD/img2img)": "URL server Diffusion nội bộ (tùy chọn SD/img2img)",
    "alien-dllm Workers Swarm URL": "URL cụm Workers alien-dllm",
    "Diffusion Enhancer Defaults": "Mặc định bộ làm mịn Diffusion",
    "Diffusion Enhancer Defaults (3D → Diffusion Workbench)": "Mặc định bộ làm mịn Diffusion (Bàn làm việc 3D → Diffusion)",
    "Enhancer Backend": "Backend làm mịn",
    "Target Style Preset": "Mẫu phong cách đích",
    "Denoise Strength (0.05–1.00)": "Cường độ khử nhiễu (0.05–1.00)",
    "ControlNet Depth Weight (0–2)": "Trọng số ControlNet Depth (0–2)",
    "ControlNet Lineart Weight (0–2)": "Trọng số ControlNet Lineart (0–2)",
    "IP-Adapter Face Weight (0–2)": "Trọng số IP-Adapter Face (0–2)",
    "Output Width (px)": "Chiều rộng đầu ra (px)",
    "Output Height (px)": "Chiều cao đầu ra (px)",
    "Enable Face / Visor Detailer": "Bật tinh chỉnh khuôn mặt / kính chắn",
    "Enable libliteca Scene Cache": "Bật bộ đệm cảnh libliteca",
    "Save Enhancer Settings": "Lưu cấu hình Enhancer",
    "Save Enhancer Defaults": "Lưu mặc định Enhancer",
    "Agentic DX (ADX) Quickstart": "Hướng dẫn nhanh Agentic DX (ADX)",

    // Admin Tab 2: Models
    "Models Registry": "Danh mục Models",
    "Register local Alien engines, larger quantized GGUF models, or frontier APIs, then assign them to any step in Tab 3.": "Đăng ký bộ chạy Alien nội bộ, model GGUF lượng tử hóa lớn hoặc API cao cấp, sau đó gán cho bất kỳ bước nào ở Tab 3.",
    "Filter models by tier": "Lọc model theo phân khúc",
    "+ Add Model": "+ Thêm Model",
    "Model ID": "Mã Model",
    "Model ID & Metadata": "Mã Model & Thông số",
    "Provider / Role": "Nhà cung cấp / Vai trò",
    "Endpoint": "Địa chỉ Endpoint",
    "Defaults": "Mặc định",
    "Enabled": "Bật",
    "Actions": "Thao tác",
    "Test": "Kiểm tra",
    "Edit": "Sửa",
    "Del": "Xóa",
    "Dup": "Nhân bản",
    "Re-sync": "Đồng bộ lại",
    "+ Add": "+ Thêm",
    "1-Click Larger Model Preset Gallery": "Thư viện mẫu Model lớn (1 cú nhấp)",
    "Quickly add curated small, medium, large, or frontier models (SmolLM2, Qwen2.5, Llama-3.2, DeepSeek-R1, Fast-dLLM-v2, Flux.1-dev, Gemini, Claude, GPT-4o).": "Thêm nhanh các model nhỏ, trung bình, lớn hoặc cao cấp đã tuyển chọn (SmolLM2, Qwen2.5, Llama-3.2, DeepSeek-R1, Fast-dLLM-v2, Flux.1-dev, Gemini, Claude, GPT-4o).",
    "Quickly add curated latest uncensored/abliterated models (Huihui-Qwen3, Dolphin3, DeepSeek-R1-abliterated, Huihui-Qwen3.8, Huihui-Qwen4-35B-A3B, Fast-dLLM-v2, Flux.1-dev).": "Thêm nhanh các model không kiểm duyệt/abliterated mới nhất đã tuyển chọn (Huihui-Qwen3, Dolphin3, DeepSeek-R1-abliterated, Huihui-Qwen3.8, Huihui-Qwen4-35B-A3B, Fast-dLLM-v2, Flux.1-dev).",
    "Add / Edit Model Entry": "Thêm / Sửa Model",
    "Registry ID *": "Mã danh mục *",
    "Display Label *": "Tên hiển thị *",
    "Provider": "Nhà cung cấp",
    "Role": "Vai trò",
    "Endpoint URL or Relative WASM Path": "URL Endpoint hoặc đường dẫn WASM tương đối",
    "Model Name": "Tên Model",
    "Temperature": "Độ sáng tạo (Temp)",
    "Max Tokens": "Số token tối đa",
    "Size Label": "Nhãn kích thước",
    "Quantization": "Lượng tử hóa",
    "Context Window": "Cửa sổ ngữ cảnh",
    "Tier": "Phân khúc",
    "Capabilities (comma-separated)": "Khả năng (cách nhau dấu phẩy)",
    "Model enabled in step routing": "Cho phép model trong định tuyến bước",
    "Save Model": "Lưu Model",
    "Browser-Only BYO Credentials": "Khóa API riêng (chỉ lưu ở trình duyệt)",
    "Fallback BYO Base URL (optional)": "URL BYO dự phòng (tùy chọn)",
    "Fallback BYO Model Name": "Tên Model BYO dự phòng",
    "BYO API Key (local only)": "Khóa API BYO (chỉ lưu nội bộ)",
    "Default Runtime Preference": "Ưu tiên bộ chạy mặc định",
    "Save Local Credentials": "Lưu khóa nội bộ",
    'Click "Test" on any model row to verify latency and live response.': 'Bấm "Kiểm tra" ở bất kỳ dòng model nào để đo độ trễ và phản hồi thực.',

    // Admin Tab 3: Steps
    "Step 1–7 Pipeline Configuration": "Cấu hình quy trình Bước 1–7",
    "Pick a step to assign its primary/fallback model, temperature, system prompt, and domain parameters. Changes apply immediately in the 7-Step Wizard.": "Chọn một bước để gán model chính/dự phòng, độ sáng tạo, system prompt và tham số chuyên môn. Thay đổi áp dụng ngay vào Quy trình 7 Bước.",
    "Open 7-Step Wizard →": "Mở quy trình 7 bước →",
    "Select pipeline step": "Chọn bước quy trình",
    "Step enabled in Wizard Copilot": "Bật bước này trong Wizard Copilot",
    "Primary Model / Runtime": "Model / Bộ chạy chính",
    "Fallback Model / Runtime": "Model / Bộ chạy dự phòng",
    "Temperature (0–2)": "Độ sáng tạo / Temperature (0–2)",
    "Max Tokens (0–8192)": "Số token tối đa (0–8192)",
    "System Prompt (for LLM steps)": "System Prompt (dành cho bước dùng LLM)",
    "Assigned Skills": "Kỹ năng được gán",
    "Edit Skills →": "Sửa kỹ năng →",
    "Default Locale": "Ngôn ngữ mặc định",
    "Security Tier": "Mức bảo mật",
    "Enable 6-Gram Originality Gate": "Bật cổng kiểm tra nguyên bản 6-Gram",
    "Branch Option Count": "Số nhánh phương án",
    "Default Tension Curve (comma-sep 0..100)": "Đường cong căng thẳng mặc định (0..100)",
    "Default Panels": "Số khung mặc định",
    "Default Lens": "Ống kính mặc định",
    "Default Expression": "Biểu cảm mặc định",
    "Infill Max Tokens": "Token tối đa cho Infill",
    "Default Layout Mode": "Chế độ bố cục mặc định",
    "Gutter (px)": "Khoảng hở khung (px)",
    "Default Aspect Ratio": "Tỷ lệ khung hình mặc định",
    "bob-alien Export Schema": "Schema xuất bob-alien",
    "Show speech-bubble safe zones by default": "Hiện vùng an toàn bong bóng mặc định",
    "Default Render Backend": "Backend render mặc định",
    "LiteCa Default Scene": "Cảnh LiteCa mặc định",
    "LiteCa Mode": "Chế độ LiteCa",
    "LiteCa Attention": "Cơ chế Attention LiteCa",
    "LiteCa Steps (1–32)": "Số bước LiteCa (1–32)",
    "Diffusion Prompt Preset": "Mẫu Prompt Diffusion",
    "Default Backdrop Style": "Phong cách nền mặc định",
    "Default Color-Grading LUT": "Bộ màu LUT mặc định",
    "Upload LiteCa PNG to R2 CAS": "Tải ảnh PNG LiteCa lên R2 CAS",
    "Target Locales (comma-sep)": "Ngôn ngữ đích (cách nhau dấu phẩy)",
    "Default Bubble Style": "Kiểu bóng thoại mặc định",
    "Max Bubbles per Locale": "Số bóng thoại tối đa mỗi ngôn ngữ",
    "Min OODA Score (bps)": "Điểm OODA tối thiểu (bps)",
    "Royalty Split bps (3 comma-sep)": "Chia bản quyền bps (3 giá trị)",
    "Default Export Format": "Định dạng xuất mặc định",
    "PNG Export Width (px)": "Rộng ảnh PNG xuất (px)",
    "Require Owner Approval gate": "Yêu cầu chủ sở hữu phê duyệt",

    // Admin Tab 4: Skills Studio
    "Skills Studio (9+ Production Comic Directives)": "Quản lý Kỹ năng (9+ Chỉ dẫn sản xuất truyện)",
    "Registered production skills": "Các kỹ năng sản xuất đã đăng ký",
    "+ New Skill": "+ Tạo kỹ năng mới",
    "Reset Default Skills": "Khôi phục kỹ năng mặc định",
    "Reset Skills": "Khôi phục kỹ năng mặc định",
    "Add / Edit Skill": "Thêm / Sửa kỹ năng",
    "Skill Slug ID *": "Mã định danh kỹ năng *",
    "Display Name *": "Tên hiển thị *",
    "Category": "Nhóm kỹ năng",
    "Version": "Phiên bản",
    "Priority (0–100)": "Độ ưu tiên (0–100)",
    "Skill enabled": "Bật kỹ năng",
    "Assigned Pipeline Steps (1–7)": "Gán vào các bước quy trình (1–7)",
    "System Directives": "Chỉ dẫn hệ thống",
    "Rubric Criteria (one per line)": "Tiêu chí chấm điểm (mỗi dòng một mục)",
    "Hard Constraints (one per line)": "Ràng buộc bắt buộc (mỗi dòng một mục)",
    "Expected Output Format": "Định dạng đầu ra mong đợi",
    "Delete Skill": "Xóa kỹ năng",
    "Save Skill": "Lưu kỹ năng",
    "Save Skill to R2": "Lưu kỹ năng lên R2",
    "Save Skills to R2": "Lưu kỹ năng lên R2",
    "Live Compiled Prompt Preview": "Xem trước Prompt đã biên dịch",
    "Concise summary of what this skill enforces...": "Tóm tắt ngắn gọn quy chuẩn kỹ năng này áp dụng...",
    "Criterion 1\nCriterion 2": "Tiêu chí 1\nTiêu chí 2",
    "Constraint 1\nConstraint 2": "Ràng buộc 1\nRàng buộc 2",

    // Admin Tab 5: Scoring & Loop
    "Loop Settings": "Cài đặt vòng lặp tự động",
    "Continuous Refinement Loop Settings": "Cài đặt vòng lặp tinh chỉnh liên tục",
    "Save Loop Config": "Lưu cài đặt vòng lặp",
    "Save Loop Config to R2": "Lưu cấu hình vòng lặp lên R2",
    "Target Score (bps)": "Điểm mục tiêu (bps)",
    "Max Iterations": "Số vòng lặp tối đa",
    "Interval (ms)": "Chu kỳ lặp (ms)",
    "Target Axis Override (Step Once)": "Ghi đè trục mục tiêu (chạy 1 bước)",
    "Auto (Weakest Improvable Axis)": "Tự động (trục yếu nhất cải thiện được)",
    "Continuous monitoring mode": "Chế độ giám sát liên tục",
    "Strict monotone ratchet (reject regressions)": "Chốt tăng đơn điệu nghiêm ngặt (từ chối thụt lùi)",
    "Auto-apply LLM patches": "Tự động áp dụng bản vá LLM",
    "Auto-render LiteCa DiT on Step 5": "Tự động render LiteCa DiT ở Bước 5",

    // Admin Tab 6: JSON & R2 Sync
    "Raw Config JSON & Cloudflare R2 Sync": "JSON cấu hình thô & Đồng bộ Cloudflare R2",
    "Sync from R2": "Tải từ R2",
    "Apply & Push to R2": "Áp dụng & Đẩy lên R2",
    "Export JSON": "Xuất JSON",
    "Admin Configuration JSON (no secret API keys)": "JSON cấu hình Quản trị (không chứa khóa API bí mật)",
    "Ready.": "Sẵn sàng.",
    "Ready": "Sẵn sàng",

    // architecture.html
    "7-Step Async Multi-Option Comic Studio Managed 100% on AlienDB + Cloudflare R2": "Studio truyện tranh 7 bước đa phương án bất đồng bộ quản lý 100% trên AlienDB + Cloudflare R2",
    "Open 7-Step Case Study & R2 Inspector": "Mở Case Study 7 bước & Trình kiểm tra R2",
    "Cloudflare Worker + R2 Architecture": "Kiến trúc Cloudflare Worker + R2",
    "Live ARCADE Scorecard": "Bảng điểm ARCADE trực tiếp",
    "GitHub Repo": "Kho mã nguồn GitHub",
    "3-Tier Parallel LWW": "LWW song song 3 tầng",
    "3 / 3 Synced": "Đã đồng bộ 3 / 3",
    "In-Memory + LocalStorage + Server R2": "RAM + LocalStorage + Máy chủ R2",
    "Balanced Arch Score": "Điểm kiến trúc cân bằng",
    "0 cycles · 0 smells (11 .aln modules)": "0 vòng lặp · 0 mùi kiến trúc (11 module .aln)",
    "0-Import AlienDB WASM": "AlienDB WASM 0-import",
    "AlienDB State": "Trạng thái AlienDB",
    "8 MVCC tables · 60-bit HLC LWW": "8 bảng MVCC · HLC LWW 60-bit",
    "Architecture Drill-Down Levels": "Các cấp độ kiến trúc chi tiết",
    "LEVEL 0 North Star & Sovereign Stack": "CẤP 0 Tầm nhìn & Stack tự chủ",
    "LEVEL 1 · CASE STUDY 7-Step Comic Studio & AlienDB-R2": "CẤP 1 · CASE STUDY Studio 7 bước & AlienDB-R2",
    "LEVEL 2 Cloudflare Worker + R2 Runtime": "CẤP 2 Môi trường Cloudflare Worker + R2",
    "LEVEL 3 11-Module ARCADE & AGUL Contracts": "CẤP 3 11 Module ARCADE & Hợp đồng AGUL",
    "LEVEL 4 Agentic Swarm & Redteam Gates": "CẤP 4 Cụm Agent & Cổng Redteam",
    "Level 0 — AIKit-WORLD SI North Star & 5-Tier Pure-Alien Sovereign Stack (L0–L4)": "Cấp 0 — Tầm nhìn AIKit-WORLD SI & Stack tự chủ Pure-Alien 5 tầng (L0–L4)",
    "Level 1 — Full 7-Step Case Study: Cyber-Lotus Ep.01: Signal Above Sector 9 (AlienDB on R2)": "Cấp 1 — Case Study đầy đủ 7 bước: Cyber-Lotus Ep.01: Signal Above Sector 9 (AlienDB trên R2)",
    "Level 2 — Cloudflare Worker + Durable Object + AlienDB-on-R2 Multi-Plane Runtime": "Cấp 2 — Môi trường đa mặt phẳng Cloudflare Worker + Durable Object + AlienDB-on-R2",
    "Level 3 — 11-Module Pure-Alien Boundaries, Live ARCADE Scorecard & AGUL Contracts": "Cấp 3 — Ranh giới 11 module Pure-Alien, Bảng điểm ARCADE & Hợp đồng AGUL",
    "Level 4 — Pure-Alien Agentic Swarm (tuannx/alien) & Redteam PR Gate": "Cấp 4 — Cụm Agent Pure-Alien (tuannx/alien) & Cổng kiểm tra Redteam PR",
    "Interactive 5-Tier Stack (Click a Tier to Inspect)": "Stack 5 tầng tương tác (Bấm để xem chi tiết)",
    "Tier Inspection": "Chi tiết tầng",
    "4-Phase Evolution Roadmap & 3 Protocol Buses": "Lộ trình tiến hóa 4 giai đoạn & 3 tuyến giao thức",
    "Pure-Alien Comic Studio on AlienDB-R2": "Studio truyện tranh Pure-Alien trên AlienDB-R2",
    "Alien ACR Actors & Lean 4": "Actor ACR Alien & Lean 4",
    "BFT IP Subnet & Metal/CUDA Fleet": "Subnet IP BFT & Cụm Metal/CUDA",
    "Multi-Subnet World & Game": "Thế giới & Game đa Subnet",
    "Horizontal Multi-Subnet Sharding and real-time interactive OpenUSD / glTF / ECS Game Subnets.": "Phân mảnh đa Subnet theo chiều ngang và các Subnet Game tương tác thời gian thực OpenUSD / glTF / ECS.",
    "7-Stage Multi-Option Production DAG (stage_nodes + option_candidates)": "DAG sản xuất 7 bước đa phương án (stage_nodes + option_candidates)",
    "Re-Run AlienDB WASM Case Study": "Chạy lại Case Study AlienDB WASM",
    "6-Panel Multi-Layer Comic Reader (24 SVG Layers + 24 Locale Bubbles)": "Trình đọc truyện 6 khung đa lớp (24 lớp SVG + 24 bóng thoại đa ngôn ngữ)",
    "Manga Z-Page (2x3)": "Trang Manga chữ Z (2x3)",
    "9:16 Webtoon Strip": "Dải Webtoon dọc 9:16",
    "1. Background": "1. Nền",
    "2. Character": "2. Nhân vật",
    "3. Prop": "3. Đạo cụ",
    "4. Rain / FX": "4. Mưa / Hiệu ứng",
    "5. Vector Bubbles": "5. Bóng thoại Vector",
    "P4 Surgical Inpaint: ON": "Inpaint cục bộ Khung 4: BẬT",
    "P4 Surgical Inpaint: OFF": "Inpaint cục bộ Khung 4: TẮT",
    "Commit WAL Frame": "Ghi khung WAL",
    "3-Replica Parallel Persistence & Last-Write-Wins (LWW) Convergence Lab": "Phòng thử nghiệm lưu trữ song song 3 bản sao & hội tụ LWW",
    "Run 3-Way LWW Reconcile Now": "Đối soát LWW 3 chiều ngay",
    "Simulate Newer LocalStorage Write (+5s, Step 2 → Opt B)": "Giả lập ghi LocalStorage mới hơn (+5s, Bước 2 → PA B)",
    "Simulate Newer Server R2 Write (+10s, Step 1 → Opt C)": "Giả lập ghi Server R2 mới hơn (+10s, Bước 1 → PA C)",
    "Simulate Corrupt R2 (+20s, 1-Bit Flip)": "Giả lập R2 lỗi (+20s, đảo 1 bit)",
    "Reset All 3 Replicas": "Đặt lại cả 3 bản sao",
    "Optional Worker R2 URL (https://...)": "URL Worker R2 tùy chọn (https://...)",
    "Optional Cloudflare Worker R2 Endpoint": "Endpoint Cloudflare Worker R2 tùy chọn",
    "AlienDB Relational MVCC Tables (schema_id: 20261228)": "Bảng quan hệ MVCC AlienDB (schema_id: 20261228)",
    "In-Memory Search": "Tìm kiếm trên RAM",
    "In-memory AlienDB dialogue search": "Tìm lời thoại trong AlienDB trên RAM",
    "Cloudflare R2 Bucket Object Tree (env.ALIENDB_R2)": "Cây đối tượng bucket Cloudflare R2 (env.ALIENDB_R2)",
    "Test 1-Bit R2 Corruption Guard": "Kiểm tra lá chắn lỗi 1-bit R2",
    "ADBW Binary / R2 Payload Inspector": "Trình kiểm tra nhị phân ADBW / dữ liệu R2",
    "AlienDB Table": "Bảng AlienDB",
    "Secondary Indexes": "Chỉ mục phụ",
    "Rows": "Số dòng",
    "R2 Object Key": "Khóa đối tượng R2",
    "Bytes": "Byte",
    "Action": "Thao tác",
    "Step": "Bước",
    "R2 Key / Binding": "Khóa R2 / Ràng buộc",
    "Durability & Integrity Guarantee": "Đảm bảo bền vững & toàn vẹn",
    "Interactive L3 Compute & Security-Tier Router (Powered by Alien WASM)": "Bộ định tuyến tính toán L3 & mức bảo mật tương tác (chạy Alien WASM)",
    "Verify how world.media_render_workers/select-compute-tier prevents private IP leakage when local warm GPUs go offline:": "Kiểm chứng cách world.media_render_workers/select-compute-tier ngăn rò rỉ IP nội bộ khi GPU nội bộ ngoại tuyến:",
    "Tier 1 Warm Metal/CUDA": "Tầng 1 Metal/CUDA sẵn sàng",
    "Tier 2 Attested TEE": "Tầng 2 TEE đã chứng thực",
    "Tier 3 Cloud Failover": "Tầng 3 Dự phòng đám mây",
    "AlienDB-on-R2 Atomic Commit & Cold-Start Recovery Protocol": "Giao thức ghi nguyên tử & khôi phục nguội AlienDB-on-R2",
    "11-Module Alien Architecture Dependency Graph (Click Any Module)": "Đồ thị phụ thuộc kiến trúc 11 module Alien (Bấm vào module bất kỳ)",
    "Measured ARCADE v0.7.0 Metrics (.aln)": "Chỉ số đo thực tế ARCADE v0.7.0 (.aln)",
    "Open Full ARCADE HTML →": "Mở báo cáo ARCADE đầy đủ →",
    "Interactive preview_impact(from, to) Guard": "Bộ kiểm tra tương tác preview_impact(from, to)",
    "Test whether adding an Alien (import world.<target>) edge violates architecture.spec.json:": "Kiểm tra xem thêm cạnh Alien (import world.<target>) có vi phạm architecture.spec.json không:",
    "Evaluate Rule": "Đánh giá quy tắc",
    "From component": "Từ thành phần",
    "To component": "Tới thành phần",
    "OpenAPI 3.1 → @aikitstudio/agul-react & A2UI v0.8 Surface Map": "Bản đồ OpenAPI 3.1 → @aikitstudio/agul-react & bề mặt A2UI v0.8",
    "MCP v2 Verb": "Lệnh MCP v2",
    "OpenAPI 3.1 operationId": "OpenAPI 3.1 operationId",
    "HTTP Route": "Đường dẫn HTTP",
    "AGUL / A2UI v0.8 Surface": "Bề mặt AGUL / A2UI v0.8",
    "AlienDB-on-R2 & Complexity Invariant": "Bất biến AlienDB-on-R2 & độ phức tạp",
    "Native + WASM + R2 Replay Gates": "Cổng kiểm tra Native + WASM + Replay R2",
    "Redteam & Owner Hard Gates": "Cổng kiểm soát Redteam & Chủ sở hữu",
    "Cyber-Lotus Episode 1 Six-Panel Comic Reader": "Trình đọc truyện 6 khung Cyber-Lotus Tập 1",
    "Surgical Anchor Patch (ucg://cyber-lotus/comic/ep01-p04#char-linh → leases_suggestions_receipts):": "Vá neo cục bộ (ucg://cyber-lotus/comic/ep01-p04#char-linh → leases_suggestions_receipts):",

    // Missing mixed-node label/heading segments (100% DOM text-node coverage)
    "Open →": "Mở →",
    "1. Discover tools & workflow": "1. Khám phá công cụ & quy trình",
    "2. Batch JSON-RPC array (discover + resources + prompts in 1 round-trip)": "2. Gọi gộp mảng JSON-RPC (discover + resources + prompts trong 1 lượt)",
    "Level 1 — Full 7-Step Case Study:": "Cấp 1 — Case Study đầy đủ 7 bước:",
    "(AlienDB on R2)": "(AlienDB trên R2)",
    "Drag canvas to orbit yaw/pitch. Switch lens presets, scrub cutscene timeline, inspect genuine 4-pass albedo/depth/Part-ID Sobel lineart, or render real": "Kéo canvas để xoay góc ngang/dọc. Đổi ống kính, tua dòng thời gian, kiểm tra đủ 4 lớp albedo/depth/Part-ID nét Sobel hoặc render thật qua",
    "2-Pass stylized enhancement locked to 3D silhouette, depth fog, Sobel ink contours &": "Làm mịn phong cách 2 bước bám sát bóng dáng 3D, sương độ sâu, nét mực Sobel &",
    "3D → Diffusion Neural Enhancer Workbench": "Bàn làm mịn AI 3D → Diffusion",
    "3D → Diffusion Neural Enhancer Workbench.": "Bàn làm mịn AI 3D → Diffusion.",
    "Pro Step 1 — Multi-View Turnaround Sheets, Expressions & 6-Gram Originality Gate": "Nâng cao Bước 1 — Bảng xoay góc đa chiều, biểu cảm & kiểm tra nguyên bản 6-Gram",
    "Pro Step 3 — Character Expression &": "Nâng cao Bước 3 — Biểu cảm nhân vật &",
    "Pro Step 4 — Dynamic Aspect Ratios &": "Nâng cao Bước 4 — Tỷ lệ khung hình động &",
    "Pro Step 7 — High-DPI PNG": "Nâng cao Bước 7 — Xuất PNG nét cao",
    "Antigravity / Cursor / Codex (": "Antigravity / Cursor / Codex (",
    "Tool (for": "Công cụ (cho",
    "dllm-alien Native HTTP Server (optional": "Server HTTP gốc dllm-alien (tùy chọn",
    "bob-alien Multi-Pass Bridge URL (": "URL cầu nối đa lớp bob-alien (",
    "Registry ID": "Mã danh mục",
    "Display Label": "Tên hiển thị",
    "Skill Slug ID": "Mã định danh kỹ năng",
    "Display Name": "Tên hiển thị",
    "7-Stage Multi-Option Production DAG (": "DAG sản xuất 7 bước đa phương án (",
    "Surgical Anchor Patch (": "Vá neo cục bộ (",
    "AlienDB Relational MVCC Tables (": "Bảng quan hệ MVCC AlienDB (",
    "Cloudflare R2 Bucket Object Tree (": "Cây đối tượng bucket Cloudflare R2 (",
    "cloud/entry.mjs + MCP v2": "cloud/entry.mjs + MCP v2",
    "Measured ARCADE v0.7.0 Metrics (": "Chỉ số đo thực tế ARCADE v0.7.0 (",
    "Level 4 — Pure-Alien Agentic Swarm (": "Cấp 4 — Cụm Agent Pure-Alien (",
    ") & Redteam PR Gate": ") & Cổng kiểm tra Redteam PR",
    "LEVEL 0": "CẤP 0",
    "LEVEL 1 · CASE STUDY": "CẤP 1 · CASE STUDY",
    "LEVEL 2": "CẤP 2",
    "LEVEL 3": "CẤP 3",
    "LEVEL 4": "CẤP 4",
    "North Star & Sovereign Stack": "Tầm nhìn & Stack tự chủ",
    "7-Step Comic Studio & AlienDB-R2": "Studio 7 bước & AlienDB-R2",
    "Cloudflare Worker + R2 Runtime": "Cloudflare Worker + R2 Runtime",
    "11-Module ARCADE & AGUL Contracts": "11 Module ARCADE & Hợp đồng AGUL",
    "Agentic Swarm & Redteam Gates": "Cụm Agent & Cổng Redteam",
    "Projection": "Chiếu trường",
    "(comma-sep, optional)": "(phân tách dấu phẩy, tùy chọn)",
    "(omit dup text)": "(lược bỏ văn bản lặp)",
    "Live: 24 tools from": "Trực tuyến: 24 công cụ từ",
    "Browser Scripting Mode": "Chế độ Browser Scripting",
    "Review in Scripting Window first": "Xem trước trong Cửa sổ Scripting",
    "Auto-run in visible Scripting Window": "Tự chạy trong Cửa sổ Scripting trực quan",
    "Open Scripting Window": "Mở Cửa sổ Scripting",
    "Loading live tool metadata from": "Đang tải metadata công cụ từ",
    "Could not reach": "Không thể kết nối tới",
    ". Open": ". Mở",
    "or": "hoặc",
    "OpenAPI 3.1": "OpenAPI 3.1",
    "Optional": "Tùy chọn",
    "No episodes found": "Không tìm thấy tập truyện nào",
    "(No episodes found)": "(Không tìm thấy tập truyện nào)",
    "Loading live ADBW v3 binary header from Pure-Alien WebAssembly...": "Đang tải header nhị phân ADBW v3 từ Pure-Alien WebAssembly...",
    "Phase 1 · Active Live": "Giai đoạn 1 · Đang chạy",
    "Phase 2": "Giai đoạn 2",
    "Phase 3": "Giai đoạn 3",
    "Phase 4": "Giai đoạn 4",
    "Edge Gateway": "Cổng biên (Edge Gateway)",
    "Pure AlienDB Engine": "Nhân AlienDB thuần",
    "Media Queue Plane": "Mặt phẳng hàng đợi Media",
    "Typeset & Export Plane": "Mặt phẳng dàn chữ & xuất bản",
    "1. Static Capability Isolation": "1. Cô lập quyền tĩnh",
    "2. Multi-Tier Verification": "2. Kiểm chứng đa tầng",
    "3. Deterministic PR Verdict": "3. Phán quyết PR tất định",
    "11 Pure-Alien Modules · AlienDB ADBW v3 + R2 CAS · MCP 2026-07-28 (24 tools)": "11 Module Pure-Alien · AlienDB ADBW v3 + R2 CAS · MCP 2026-07-28 (24 công cụ)",
    "ARCADE 0.8966 · PASS · 0 Smells": "ARCADE 0.8966 · ĐẠT · 0 mùi kiến trúc",
    "AlienDB WASM: loading...": "AlienDB WASM: đang tải...",
    "Cold R2 Replay: verifying...": "Replay R2 nguội: đang kiểm chứng...",
    "LWW Winner: initializing...": "Người thắng LWW: đang khởi tạo...",
    "Production workspace": "Xưởng sản xuất",
    "Inspect / Download": "Kiểm tra / Tải về",
    "Select an episode": "Chọn một tập truyện",
    "Fix": "Sửa",
    "No issues": "Không có lỗi",

    // Status pills & generic tokens
    "ONLINE": "TRỰC TUYẾN",
    "REACHABLE": "KẾT NỐI ĐƯỢC",
    "OFFLINE": "NGOẠI TUYẾN",
    "IDLE": "SẴN SÀNG",
    "ACCEPTED": "CHẤP NHẬN",
    "REJECTED": "TỪ CHỐI",
    "On": "Bật",
    "Off": "Tắt",
    "All": "Tất cả",
    "Small": "Nhỏ",
    "Medium": "Trung bình",
    "Large": "Lớn",
    "Frontier": "Cao cấp",
    "Presets": "Mẫu có sẵn",
    "Add Preset": "Thêm mẫu",
    "Loading...": "Đang tải...",
    "Local only": "Chỉ nội bộ",
    "Partial": "Thiếu lớp",
    "read": "đọc",
    "write": "ghi"
  };

  const REGEX_EN_TO_VI = [
    [/^Step (\d+) \/ 7\s*[—-]\s*(.+)$/, (_, n, title) => `Bước ${n} / 7 — ${EN_TO_VI[title.trim()] || title}`],
    [/^Step (\d+) \/ 7$/, (_, n) => `Bước ${n} / 7`],
    [/^STEP (\d+)$/, (_, n) => `BƯỚC ${n}`],
    [/^(\d+) OPT$/, (_, n) => `${n} NHÁNH`],
    [/^Step (\d+)\s*[—-]\s*Panel (\d+) Layered Artwork$/, (_, s, p) => `Bước ${s} — Khung ${p} Lớp hình ảnh`],
    [/^3D → Diffusion Neural Enhancer \(Panel (\d+)\)$/, (_, p) => `Làm mịn 3D → Diffusion (Khung ${p})`],
    [/^Pro Step (\d+)\s*[—-]\s*(.+)$/, (_, n, rest) => `Nâng cao Bước ${n} — ${EN_TO_VI[rest.trim()] || rest}`],
    [/^Stack probe complete: (\d+)\/(\d+) online\.$/, (_, ok, total) => `Đã kiểm tra stack: ${ok}/${total} trực tuyến.`],
    [/^Step (\d+) Config$/, (_, n) => `Cấu hình Bước ${n}`],
    [/^Save Step (\d+) Config$/, (_, n) => `Lưu cấu hình Bước ${n}`],
    [/^Step (\d+): (.+)$/, (_, n, title) => `Bước ${n}: ${EN_TO_VI[title.trim()] || title}`],
    [/^Step (\d+)$/, (_, n) => `Bước ${n}`],
    [/^Panel (\d+)$/, (_, n) => `Khung ${n}`],
    [/^(\d+) episodes?$/, (_, n) => `${n} tập truyện`],
    [/^(\d+) presets?$/, (_, n) => `${n} mẫu sẵn`],
    [/^(\d+) rows$/, (_, n) => `${n} dòng`],
    [/^(\d+) tools · stateless$/, (_, n) => `${n} công cụ · phi trạng thái`],
    [/^Live: (\d+) tools from (.+)$/, (_, n, origin) => `Trực tuyến: ${n} công cụ từ ${origin}`],
    [/^Offline fallback \((.+)\)$/, (_, msg) => `Dự phòng ngoại tuyến (${msg})`],
    [/^Skills: (\d+)$/, (_, n) => `Kỹ năng: ${n}`],
    [/^Capture Keyframe\s*(?:→|->)\s*Panel (\d+)$/, (_, n) => `Chụp Keyframe → Khung ${n}`],
    [/^Apply Enhanced to Panel (\d+)$/, (_, n) => `Áp dụng ảnh làm mịn vào Khung ${n}`],
    [/^Apply to P(\d+) Background$/, (_, n) => `Áp dụng làm nền Khung ${n}`],
    [/^LWW: Offline \((\d+)\)$/, (_, n) => `LWW: Ngoại tuyến (${n})`],
    [/^LWW: RAM\+Local\+R2 \((\d+)\)$/, (_, n) => `LWW: RAM+Nội bộ+R2 (${n})`],
    [/^LWW: RAM\+Local \((\d+)\)$/, (_, n) => `LWW: RAM+Nội bộ (${n})`],
    [/^LWW Winner: initializing\.\.\.$/, () => "Người thắng LWW: đang khởi tạo..."],
    [/^LWW Winner: (.+)$/, (_, w) => `Người thắng LWW: ${w}`],
    [/^AlienDB WASM: loading\.\.\.$/, () => "AlienDB WASM: đang tải..."],
    [/^Cold R2 Replay: verifying\.\.\.$/, () => "Replay R2 nguội: đang kiểm chứng..."],
    [/^Hits: (.+)$/, (_, h) => `Kết quả: ${h}`],
    [/^Local only \((\d+)\)$/, (_, n) => `Chỉ nội bộ (${n})`],
    [/^R2: (.+)$/, (_, src) => `R2: ${src}`],
    [/^Synced: (.+)$/, (_, src) => `Đã đồng bộ: ${src}`],
    [/^Reset: (.+)$/, (_, src) => `Khôi phục: ${src}`],
    [/^Testing (.+)\.\.\.$/, (_, id) => `Đang kiểm tra ${id}...`],
    [/^P4 Surgical Inpaint: (ON|OFF)$/, (_, st) => `Inpaint cục bộ Khung 4: ${st === "ON" ? "BẬT" : "TẮT"}`]
  ];

  function detectInitialLang() {
    try {
      const qp = new URLSearchParams(location.search).get("lang");
      if (qp === "vi" || qp === "en") {
        localStorage.setItem(STORAGE_KEY, qp);
        return qp;
      }
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "vi" || saved === "en") return saved;
    } catch { /* ignore */ }
    return "vi";
  }

  let currentLang = detectInitialLang();
  let applying = false;
  let observer = null;
  let observerActive = false;
  let pendingTimer = null;

  function translateText(orig) {
    const m = String(orig ?? "").match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!m) return orig;
    const [, lead, core, trail] = m;
    if (!core) return orig;
    if (Object.prototype.hasOwnProperty.call(EN_TO_VI, core)) {
      return `${lead}${EN_TO_VI[core]}${trail}`;
    }
    for (const [re, fn] of REGEX_EN_TO_VI) {
      if (re.test(core)) {
        return `${lead}${core.replace(re, fn)}${trail}`;
      }
    }
    return orig;
  }

  function isSkippedElement(el) {
    if (!el || el.nodeType !== 1) return true;
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (SKIP_IDS.has(el.id)) return true;
    if (el.hasAttribute("data-no-i18n")) return true;
    return false;
  }

  function translateAttrs(el) {
    if (el.hasAttribute("placeholder")) {
      const curPh = el.getAttribute("placeholder");
      if (el._i18nLastPh !== curPh && el._i18nOrigPh === undefined) {
        el._i18nOrigPh = curPh;
      } else if (el._i18nLastPh !== curPh && currentLang === "en") {
        el._i18nOrigPh = curPh;
      }
      const origPh = el._i18nOrigPh !== undefined ? el._i18nOrigPh : curPh;
      const nextPh = currentLang === "vi" ? translateText(origPh) : origPh;
      if (curPh !== nextPh) el.setAttribute("placeholder", nextPh);
      el._i18nLastPh = nextPh;
    }
    if (el.hasAttribute("title") && el.id !== "lang-toggle") {
      const curTitle = el.getAttribute("title");
      if (el._i18nLastTitle !== curTitle && el._i18nOrigTitle === undefined) {
        el._i18nOrigTitle = curTitle;
      } else if (el._i18nLastTitle !== curTitle && currentLang === "en") {
        el._i18nOrigTitle = curTitle;
      }
      const origTitle = el._i18nOrigTitle !== undefined ? el._i18nOrigTitle : curTitle;
      const nextTitle = currentLang === "vi" ? translateText(origTitle) : origTitle;
      if (curTitle !== nextTitle) el.setAttribute("title", nextTitle);
      el._i18nLastTitle = nextTitle;
    }
    if (el.hasAttribute("aria-label") && el.id !== "lang-toggle") {
      const curAria = el.getAttribute("aria-label");
      if (el._i18nLastAria !== curAria && el._i18nOrigAria === undefined) {
        el._i18nOrigAria = curAria;
      } else if (el._i18nLastAria !== curAria && currentLang === "en") {
        el._i18nOrigAria = curAria;
      }
      const origAria = el._i18nOrigAria !== undefined ? el._i18nOrigAria : curAria;
      const nextAria = currentLang === "vi" ? translateText(origAria) : origAria;
      if (curAria !== nextAria) el.setAttribute("aria-label", nextAria);
      el._i18nLastAria = nextAria;
    }
  }

  function walkAndTranslate(root) {
    if (!root) return;
    if (root.nodeType === 3) {
      const parent = root.parentElement;
      if (!parent || isSkippedElement(parent) || SKIP_TEXT_TAGS.has(parent.tagName)) return;
      const cur = root.nodeValue;
      if (root._i18nLastVal !== cur) {
        // Dynamic script updated this node's text; preserve fresh EN original
        if (currentLang === "en" || root._i18nOrig === undefined || root._i18nLastVal !== undefined) {
          root._i18nOrig = cur;
        }
      }
      const target = currentLang === "vi" ? translateText(root._i18nOrig) : root._i18nOrig;
      if (cur !== target) {
        root.nodeValue = target;
      }
      root._i18nLastVal = target;
      return;
    }
    if (root.nodeType !== 1) return;

    // Allow placeholder/title/aria-label translation on INPUT/TEXTAREA without touching .value or children
    if (SKIP_TEXT_TAGS.has(root.tagName)) {
      if (!SKIP_IDS.has(root.id) && !root.hasAttribute("data-no-i18n")) {
        translateAttrs(root);
      }
      return;
    }
    if (isSkippedElement(root)) return;

    translateAttrs(root);

    // Rich mixed-HTML blocks with lossless original innerHTML caching
    const htmlKey = root.getAttribute("data-i18n-html");
    if (htmlKey) {
      if (root._i18nOrigHtml === undefined) {
        root._i18nOrigHtml = root.innerHTML;
      }
      const nextHtml =
        currentLang === "vi" && Object.prototype.hasOwnProperty.call(HTML_EN_TO_VI, htmlKey)
          ? HTML_EN_TO_VI[htmlKey]
          : root._i18nOrigHtml;
      if (root.innerHTML !== nextHtml) {
        root.innerHTML = nextHtml;
      }
      return;
    }

    // Explicit plain-text key mapping
    const textKey = root.getAttribute("data-i18n");
    if (textKey) {
      if (root._i18nOrigText === undefined) {
        root._i18nOrigText = root.textContent;
      }
      const nextText =
        currentLang === "vi" && Object.prototype.hasOwnProperty.call(EN_TO_VI, textKey)
          ? EN_TO_VI[textKey]
          : root._i18nOrigText;
      if (root.textContent !== nextText) {
        root.textContent = nextText;
      }
      return;
    }

    // Option labels translate strictly via textContent without mutating option.value
    if (root.tagName === "OPTION") {
      const curText = root.textContent;
      if (root._i18nLastOpt !== curText) {
        if (currentLang === "en" || root._i18nOrigOpt === undefined || root._i18nLastOpt !== undefined) {
          root._i18nOrigOpt = curText;
        }
      }
      const targetOpt = currentLang === "vi" ? translateText(root._i18nOrigOpt) : root._i18nOrigOpt;
      if (curText !== targetOpt) {
        root.textContent = targetOpt;
      }
      root._i18nLastOpt = targetOpt;
      return;
    }

    for (let child = root.firstChild; child; child = child.nextSibling) {
      walkAndTranslate(child);
    }
  }

  function updateToggleButton() {
    const btn = document.getElementById("lang-toggle");
    if (!btn) return;
    btn.textContent = currentLang === "vi" ? "VI · EN" : "EN · VI";
    btn.setAttribute(
      "title",
      currentLang === "vi"
        ? "Đang hiển thị Tiếng Việt — bấm để chuyển sang English"
        : "Showing English — click to switch to Tiếng Việt"
    );
    btn.setAttribute(
      "aria-label",
      currentLang === "vi"
        ? "Chuyển ngôn ngữ giao diện sang tiếng Anh"
        : "Switch interface language to Vietnamese"
    );
    btn.classList.toggle("pill-accent", currentLang === "vi");
  }

  function apply(root = document.body) {
    if (!root || applying) return;
    applying = true;
    try {
      document.documentElement.lang = currentLang;
      walkAndTranslate(root);
      updateToggleButton();
    } finally {
      applying = false;
    }
  }

  function syncObserver() {
    if (currentLang === "vi") {
      if (!observer && document.body && typeof MutationObserver !== "undefined") {
        observer = new MutationObserver(() => {
          if (applying || currentLang !== "vi") return;
          clearTimeout(pendingTimer);
          pendingTimer = setTimeout(() => {
            if (currentLang === "vi") apply(document.body);
          }, 40);
        });
      }
      if (observer && document.body && !observerActive) {
        observer.observe(document.body, { childList: true, subtree: true, characterData: true });
        observerActive = true;
      }
    } else if (observer && observerActive) {
      observer.disconnect();
      observerActive = false;
      if (pendingTimer) {
        clearTimeout(pendingTimer);
        pendingTimer = null;
      }
    }
  }

  function syncLangUrlParam(next) {
    try {
      if (typeof history === "undefined" || typeof history.replaceState !== "function") return;
      const params = new URLSearchParams(location.search);
      if (!params.has("lang")) return;
      params.set("lang", next);
      const qs = params.toString();
      const url = `${location.pathname || ""}${qs ? `?${qs}` : ""}${location.hash || ""}`;
      history.replaceState(null, "", url);
    } catch { /* ignore */ }
  }

  function setLang(lang) {
    const next = lang === "en" ? "en" : "vi";
    currentLang = next;
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* ignore */ }
    syncLangUrlParam(next);
    apply(document.body);
    syncObserver();
    window.dispatchEvent(new CustomEvent("studio-lang-change", { detail: { lang: next } }));
  }

  function toggleLang() {
    setLang(currentLang === "vi" ? "en" : "vi");
  }

  function boot() {
    const btn = document.getElementById("lang-toggle");
    if (btn && !btn._i18nBound) {
      btn._i18nBound = true;
      btn.addEventListener("click", toggleLang);
    }
    if (currentLang === "vi") {
      apply(document.body);
    } else {
      document.documentElement.lang = "en";
      updateToggleButton();
    }
    syncObserver();
  }

  global.StudioI18n = {
    getLang: () => currentLang,
    setLang,
    toggleLang,
    t: (str) => (currentLang === "vi" ? translateText(str) : str),
    translateText,
    apply,
    EN_TO_VI,
    HTML_EN_TO_VI,
    REGEX_EN_TO_VI
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window);
