# Pure-Alien Leaf Libraries (`wasm/ops/`)

Every file in this directory is a **focused, zero-cross-import leaf library** (`--caps none --strict-types`, `wasm32` zero-import safe). Each module depends **only** on official Alien stdlib packages so it can be audited, tested, replaced, or reused independently across AIKit repositories.

| Leaf Module | Alien Stdlib Used | Responsibility | Compiled Into |
|---|---|---|---|
| `comic_text_qc.aln` | *(pure core)* | Zero-substring 6-gram originality gate (FNV-1a 32-bit, 61-bit fixnum safe), reading pacing JSON, span-based UTF-8/CJK word-boundary bubble wrap | `comic-studio-ops.wasm` (ABI v4) |
| `comic_pdf_booklet.aln` | `pdf_write`, `pdf_layout` | `%PDF-1.7` script booklet AND multi-page JPEG-embedded illustrated comic book (`image-jpeg` + `draw-image`) | `comic-studio-ops.wasm` (ABI v4) |
| `comic_audio_wav.aln` | `audio_pcm`, `wav` | 16-bit mono `RIFF/WAVE` panel chime synthesis (triangle wave + linear decay envelope) | `comic-studio-ops.wasm` (ABI v4) |
| `comic_zip_guard.aln` | `zip_checked` | Anti-CVE PKZIP / Zip-Slip / Janus / Zip-Bomb `.CBZ` archive validation | `comic-studio-ops.wasm` (ABI v4) |
| `comic_camera_3d.aln` | *(pure core, Bhaskara trig)* | `bob-alien`-style 3D mannequin pinhole camera projection JSON (`yaw`, `pitch`, `focal_mm`, `subject_x`) | `comic-studio-ops.wasm` (ABI v4) |
| `comic_weighted_scorer.aln` | *(pure core)* | Multi-level weighted scorer (up to 30 axes × 0..100 pts, 6 levels, weights in bps summing to `10000`), exact integer rollup, gap ranking & baseline comparator | `comic-studio-ops.wasm` (ABI v4) |
| `comic_color_contrast.aln` | *(pure core, 256-entry hex LUT)* | Strict `#RGB`/`#RRGGBB` parser, WCAG 2.1 linearized luminance (integer micro-lum, zero float libm), contrast ratio ×100, AA/AAA & bubble legibility gate | `comic-studio-ops.wasm` (ABI v4) |
| `comic_panel_qc.aln` | *(pure core)* | Comic geometry QC: panel bounds/bleed, safe-margin inset, aspect-ratio guard, overlap area, LTR/RTL/Webtoon vertical reading-order monotonicity, bubble containment | `comic-studio-ops.wasm` (ABI v4) |
| `comic_prompt_budget.aln` | *(pure core)* | FNV-1a 32-bit dedupe fingerprint (C-ABI returns signed two's-complement `i32`; JS callers recover unsigned u32 with `>>> 0`), UTF-8 rune/word/token estimator, span-based whitespace compaction, rune-safe byte/token truncation | `comic-studio-ops.wasm` (ABI v4) |
| `comic_brush_stroke.aln` | *(pure core)* | Centered integer moving-average brush stroke stabilizer (1..256 pts, window 1..16), endpoint pressure taper, bbox & quadratic Bezier SVG `<path>` emitter | `comic-studio-ops.wasm` (ABI v4) |
| `comic_panel_templates.aln` | *(pure core)* | 6 parametric comic/webtoon/manga templates (`webtoon_vertical`, `four_koma`, `grid_2x2`, `grid_3x2`, `shonen_diagonal`, `splash_hero`), RTL reading-order flip & reflow-preserve mapping | `comic-studio-ops.wasm` (ABI v4) |
| `comic_recipe_graph.aln` | *(pure core)* | Deterministic AI recipe validator & canonical JSON, 32-bit FNV-1a fingerprint & variant seed (signed two's-complement `i32` in C-ABI, JS `>>> 0`), 10-field remix diff | `comic-studio-ops.wasm` (ABI v4) |
| `comic_layer_stack.aln` | *(pure core)* | Non-destructive 16-layer stack validator (kind/blend/opacity/flags/unique ID), bounds clipping, PSD-ready flags & bottom-to-top flatten draw plan | `comic-studio-ops.wasm` (ABI v4) |
| `pose14_solver.aln` | `raster_math` | Physics-constrained 14-bone pose solver: anatomical ROM clamps, 2-bone analytical IK foot pinning, hip-led chest counter-rotation, damped pendulum prop lag & 4 deterministic self-checks | `aikit_edge_kernels.wasm` (ABI v1) & Native Leaf (`--caps none`) |
| `springpolicy.aln` | *(pure core, i64 fixed-point)* | 16-keyframe choreography compiler, <=32-node damped spring-damper chain integrator (energy-bounded), and <=1,024 B SP1 policy envelope codec with FNV-1a checksum | `aikit_edge_kernels.wasm` (ABI v1) & Native Leaf (`--caps none`) |
| `hybridbridge.aln` | *(pure core)* | Fail-closed 3-layer external partner-node asset verifier (`comfyui`, `runway`, `meshy`, `blender_mcp`, `custom_signed`): SHA-256, MIME/magic-hex, SSRF, path traversal, leak & DoS budget guards | `aikit_edge_kernels.wasm` (ABI v1) & Native Leaf (`--caps none`) |
| `edge_kernels_abi.aln` | *(pure core)* | Flat-ABI wire codec, DoS bounds validators & tamper-evident dual-lane 64-bit FNV-1a EK1 receipt generator/verifier/chainer | `aikit_edge_kernels.wasm` (ABI v1) & Native Leaf (`--caps none`) |
| `swept120.aln` | *(pure core, i64 fixed-point)* | Fixed-120 Hz continuous-collision (swept circle-vs-AABB & circle-vs-circle TOI, 0 tunneling), glancing/rear impulse + debounce, non-zero `xorshift32` PRNG & deterministic ghost replay | `aikit_edge_kernels.wasm` (ABI v1) & Native Leaf (`--caps none`) |
| `comic_raster_png.aln` | `svg`, `raster`, `png_enc` | Anti-aliased SVG XML → RGBA → `89 50 4E 47` PNG rasterizer (`14 ms` small frame, capped at `1600px`) | `comic-raster.wasm` (ABI v1) |

## Architectural Split (`6-Worker Split` Rule)
- `src/world/*.aln` → `site/aikit-world-si.wasm` (`206 KB`, `84 KB` gz, `0` imports): hot Edge Worker + AlienDB `ADBW` v3 + 3-Tier LWW kernel (`ARCADE BalancedArchitectureScore >= 0.85`, `0` smells, `0` cycles).
- `wasm/aikit_edge_kernels_wasm.aln` → `wasm/aikit_edge_kernels.wasm` (`86 KB`, `36 KB` gz, `0` imports, ABI v1, `32 -> 32` pages over 10,000 calls): single-source Edge WASM unifying `pose14_solver`, `springpolicy`, `hybridbridge`, `swept120`, and `edge_kernels_abi`.
- `wasm/comic_studio_ops_wasm.aln` → `site/runtimes/studio-ops/comic-studio-ops.wasm` (`0` imports, ABI v4, 43 C-ABI exports): document/audio/QC/ZIP/3D/scorer/contrast/geometry/budget/brush/templates/recipe/layers worker facade.
- `wasm/comic_raster_wasm.aln` → `site/runtimes/raster/comic-raster.wasm` (`398 KB`, `157 KB` gz, `0` imports): isolated anti-aliased vector rasterizer facade.

## Verification
```bash
make test-fast   # Checks all 14 leaf libs (--caps none --strict-types) + runs tests/ops_leaf_test.aln + src/world suite
```
