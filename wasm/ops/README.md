# Pure-Alien Leaf Libraries (`wasm/ops/`)

Every file in this directory is a **focused, zero-cross-import leaf library** (`--caps none --strict-types`, `wasm32` zero-import safe). Each module depends **only** on official Alien stdlib packages so it can be audited, tested, replaced, or reused independently across AIKit repositories.

| Leaf Module | Alien Stdlib Used | Responsibility | Compiled Into |
|---|---|---|---|
| `comic_text_qc.aln` | *(pure core)* | 6-gram originality gate (FNV-1a 32-bit, 61-bit fixnum safe), reading pacing JSON, UTF-8/CJK word-boundary bubble wrap | `comic-studio-ops.wasm` (ABI v2) |
| `comic_pdf_booklet.aln` | `pdf_write`, `pdf_layout` | `%PDF-1.7` script booklet AND multi-page JPEG-embedded illustrated comic book (`image-jpeg` + `draw-image`) | `comic-studio-ops.wasm` (ABI v2) |
| `comic_audio_wav.aln` | `audio_pcm`, `wav` | 16-bit mono `RIFF/WAVE` panel chime synthesis (triangle wave + linear decay envelope) | `comic-studio-ops.wasm` (ABI v2) |
| `comic_zip_guard.aln` | `zip_checked` | Anti-CVE PKZIP / Zip-Slip / Janus / Zip-Bomb `.CBZ` archive validation | `comic-studio-ops.wasm` (ABI v2) |
| `comic_camera_3d.aln` | *(pure core, Bhaskara trig)* | `bob-alien`-style 10-joint 3D mannequin pinhole camera projection JSON (`yaw`, `pitch`, `focal_mm`, `subject_x`) | `comic-studio-ops.wasm` (ABI v2) |
| `comic_raster_png.aln` | `svg`, `raster`, `png_enc` | Anti-aliased SVG XML → RGBA → `89 50 4E 47` PNG rasterizer (`14 ms` small frame, capped at `1600px`) | `comic-raster.wasm` (ABI v1) |

## Architectural Split (`6-Worker Split` Rule)
- `src/world/*.aln` → `site/aikit-world-si.wasm` (`207 KB`, `84 KB` gz, `0` imports): hot Edge Worker + AlienDB `ADBW` v3 + 3-Tier LWW kernel (`ARCADE BalancedArchitectureScore = 0.8966`, `0` smells, `0` cycles).
- `wasm/comic_studio_ops_wasm.aln` → `site/runtimes/studio-ops/comic-studio-ops.wasm` (`266 KB`, `106 KB` gz, `0` imports): document/audio/QC/ZIP/3D worker facade.
- `wasm/comic_raster_wasm.aln` → `site/runtimes/raster/comic-raster.wasm` (`402 KB`, `158 KB` gz, `0` imports): isolated anti-aliased vector rasterizer facade.

## Verification
```bash
make test-fast   # Checks all 6 leaf libs (--caps none --strict-types) + runs tests/ops_leaf_test.aln + src/world suite
```
