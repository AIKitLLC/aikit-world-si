---
name: aikit-world-si-springpolicy
description: Compile 16-keyframe choreography + <=32-node damped spring-damper chains into <=1,024 B deterministic SP1 policy envelopes AND fail-closed verify external ComfyUI/Runway/Meshy/BlenderMCP assets (SHA-256, MIME/magic-hex, SSRF, path traversal, leak & budget caps) via stateless MCP 2026-07-28, REST, or Pure-Alien (--caps none).
---

# AIKit-WORLD SI — SpringPolicy & HybridBridge Skill (`#61` / `#8033`)

> **Core Principles v1.0 (`AIKitLLC/lumilink-be#8033`)**: **WHY First** (deliver bit-exact fixed-point soft-body/secondary-motion choreography in `<= 1,024 B` policies AND let photoreal/3D external assets from ComfyUI, Runway, Meshy, and BlenderMCP enter AIKit safely behind a fail-closed 3-layer verifier) + **SKY** (*evidence-only, zero color-washing, zero skipped security gates*).

Compatible with **Antigravity**, **Claude Code**, **Codex**, **Gemini CLI**, and **Cursor** over stateless MCP `2026-07-28` (`POST /mcp/v2`), REST, or Pure-Alien (`wasm/ops/springpolicy.aln`, `wasm/ops/hybridbridge.aln`).

---

## 1. One-Call MCP Invocation (`POST /mcp/v2`, `MCP-Protocol-Version: 2026-07-28`)

### A. `stage3d.springpolicy.compile`
```json
{
  "jsonrpc": "2.0",
  "id": 61,
  "method": "tools/call",
  "params": {
    "name": "stage3d.springpolicy.compile",
    "arguments": {
      "nodeCount": 16,
      "frameCount": 120,
      "params": { "stiffness_pm": 320, "damping_pm": 240, "rest_len_mm": 60, "gravity_mm_s2": -9810, "wind_x_mm_s2": 400, "dt_ms": 33 },
      "summaryOnly": true
    }
  }
}
```
- **Hard DoS & stability caps**: `keyframes <= 16` (strictly monotonic `t_ms` in `0..600000`, `curve_id` in `0..3`), `nodeCount <= 32`, `frameCount <= 600`, `policy_bytes <= 1024`, velocity clamped strictly to `[-12000, 12000] mm/s`, position clamped to `[-50000, 50000] mm`.

### B. `stage3d.hybridbridge.verify`
```json
{
  "jsonrpc": "2.0",
  "id": 62,
  "method": "tools/call",
  "params": {
    "name": "stage3d.hybridbridge.verify",
    "arguments": {
      "provider": "comfyui",
      "uri": "https://cdn.example.com/renders/panel-01.png",
      "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      "mime_type": "image/png",
      "magic_hex": "89504e470d0a1a0a",
      "byte_size": 409600,
      "width": 1024,
      "height": 1024,
      "license_tag": "CC-BY-4.0"
    }
  }
}
```

### Deterministic Error Codes (`hybridbridge`)

| Error Code | Risk Flag | Trigger |
|---|---|---|
| `BRIDGE_BAD_PROVIDER` | `1` | Provider not in `comfyui \| runway \| meshy \| blender_mcp \| custom_signed` |
| `BRIDGE_BAD_SHA256` | `2` | `sha256` is not an exact 64-char hex digest |
| `BRIDGE_LEAK_DETECTED` | `4` | Local host home-directory paths (macOS/Linux/Windows user dirs) or credential tokens (`ghp_`, `gho_`, `AKIA`, `sk-`, `BEGIN PRIVATE KEY`) |
| `BRIDGE_PATH_TRAVERSAL` | `8` | `..`, `\`, `%2e`, `%2f`, `%5c`, or ASCII control bytes |
| `BRIDGE_SSRF_BLOCKED` | `16` | Non-`https://`/`r2://` scheme, ASCII space, userinfo `@`, IPv6 bracket, single-label/decimal/hex hosts (e.g. `localhost`/`LOCALHOST`/`2130706433`/`0x7f000001`), leading/trailing `.` (e.g. `localhost.`, `*.local.`), `0.0.0.0/8`, `127.*`, `169.254.*`, `10.*`, `192.168.*`, `172.16-31.*`, `100.64-127.*` (CGNAT), `.localhost`, `.local`, `.internal` |
| `BRIDGE_BAD_MIME` | `32` | Unsupported MIME type |
| `BRIDGE_MAGIC_MISMATCH` | `64` | Leading `magic_hex` does not match declared `mime_type` |
| `BRIDGE_BUDGET_EXCEEDED` | `128` | `byte_size > 64 MiB`, media `> 4096x4096`, or glTF `triangle_count > 250000` |
| `BRIDGE_BAD_LICENSE` | `256` | Empty, `> 64`-char, or control-byte `license_tag` |

---

## 2. REST Endpoints

```bash
curl -sS -X POST "$WORLD_SI_ORIGIN/v1/stage3d/springpolicy/compile" \
  -H "content-type: application/json" -d '{"nodeCount":16,"frameCount":120}' | jq '{valid,policy_bytes,checksum_u32,energy_bounded}'

curl -sS -X POST "$WORLD_SI_ORIGIN/v1/stage3d/hybridbridge/verify" \
  -H "content-type: application/json" \
  -d '{"provider":"meshy","uri":"r2://studio/mesh/hero.glb","sha256":"0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef","mime_type":"model/gltf-binary","magic_hex":"676c54460200","byte_size":2048000,"triangle_count":42000,"license_tag":"MIT"}' | jq .
```

---

## 3. Single-Source 0-Import Edge WASM Receipts (`#72` / `#8033`)

Both `stage3d.springpolicy.compile` and `stage3d.hybridbridge.verify` (REST & MCP `2026-07-28`) execute directly inside the compiled **0-import Pure-Alien WASM runtime** (`wasm/aikit_edge_kernels.wasm` via `cloud/edge_wasm_runtime.mjs`, `0` linear-memory page growth over 10,000 calls) and return:
- `executionEngine: "pure-alien-wasm"` (`wasm_abi_version: 1`)
- `wasm_sha256` (64-hex SHA-256 of the executed `aikit_edge_kernels.wasm` binary)
- `receipt_hash` (16-hex EK1 receipt digest) & `receipt_envelope` (`EK1|<kernel>|<1|0>|<hex16>|<payload>`), verifiable via `edge_wasm_receipt_verify`.

## 4. Pure-Alien Leaf Verification Commands

```bash
alien-fmt --check wasm/ops/springpolicy.aln wasm/ops/hybridbridge.aln wasm/ops/edge_kernels_abi.aln wasm/aikit_edge_kernels_wasm.aln tests/pit_springpolicy_test.aln tests/pit_hybridbridge_test.aln tests/pit_edge_kernels_abi_test.aln
alien --check-only --strict-types --caps none --lib-dir wasm --lib-dir "$ALIEN_STDLIB" --file wasm/ops/springpolicy.aln
alien --check-only --strict-types --caps none --lib-dir wasm --lib-dir "$ALIEN_STDLIB" --file wasm/ops/hybridbridge.aln
alien --check-only --strict-types --caps none --lib-dir wasm --lib-dir "$ALIEN_STDLIB" --file wasm/ops/edge_kernels_abi.aln
node tests/spring_bridge_test.mjs
node tests/edge_wasm_runtime_test.mjs
```
