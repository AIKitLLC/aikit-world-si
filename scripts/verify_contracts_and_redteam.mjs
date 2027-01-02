#!/usr/bin/env node
/**
 * Deterministic multi-tier verification for Pure-Alien (.aln) AIKit-WORLD SI & AlienDB-on-R2:
 * 1. Zero-orphan Pure-Alien modules (all 10 src/world/*.aln wired in tests/world_test.aln)
 * 2. File LOC caps (<= 600), No-Unicode-Dash in .aln, and zero /Users/<name> leaks
 * 3. Zero-import AlienDB WebAssembly gate on site/aikit-world-si.wasm (< 256 KiB raw, < 96 KiB gzip,
 *    0 imports, ABI v2, live 7-step Cyber-Lotus case study + 87-row ADBW v3 CRC32C replay check)
 * 4. Cloudflare Worker + R2 configuration & observability best-practices check (cloud/wrangler.jsonc)
 * 5. Black-box contract parity: OpenAPI 3.1 operationIds <-> hot_api_mcp_plane.aln, MCP 2026-07-28, Redteam policy
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";

const ROOT = process.cwd();
const failures = [];

function check(cond, msg) {
  if (!cond) failures.push(msg);
}

// 1. Strict Pure-Alien workspace hygiene anywhere in repository
for (const forbidden of ["Cargo.toml", "Cargo.lock", "crates"]) {
  check(!fs.existsSync(path.join(ROOT, forbidden)), `Forbidden non-Alien manifest present: ${forbidden}`);
}

const alnFiles = fs
  .readdirSync(path.join(ROOT, "src", "world"))
  .filter((f) => f.endsWith(".aln"))
  .sort();

check(alnFiles.length === 11, `Expected 11 sovereign Pure-Alien modules in src/world/, found ${alnFiles.length}`);

const testRunnerSrc = fs.readFileSync(path.join(ROOT, "tests", "world_test.aln"), "utf8");

for (const file of alnFiles) {
  const modStem = file.replace(/\.aln$/, "");
  const full = path.join(ROOT, "src", "world", file);
  const src = fs.readFileSync(full, "utf8");
  const lines = src.split("\n");
  check(lines.length <= 600, `File size cap exceeded: src/world/${file} has ${lines.length} LOC (> 600)`);
  check(
    testRunnerSrc.includes(`(import world.${modStem}`),
    `Zero-orphan test failure: src/world/${file} is not imported in tests/world_test.aln`
  );
  check(!/[\u2013\u2014]/.test(src), `Alien style violation: Unicode en/em-dash found in src/world/${file}`);
  check(!/\/Users\/[A-Za-z0-9._-]+/.test(src), `Public hygiene leak (/Users/ path) in src/world/${file}`);
}

// 2. Zero-import AlienDB WebAssembly binary verification (site/aikit-world-si.wasm)
const wasmPath = path.join(ROOT, "site", "aikit-world-si.wasm");
let gzBytesLen = 0;
check(fs.existsSync(wasmPath), "Missing compiled zero-import AlienDB WASM: site/aikit-world-si.wasm");
if (fs.existsSync(wasmPath)) {
  const wasmBytes = fs.readFileSync(wasmPath);
  gzBytesLen = zlib.gzipSync(wasmBytes, { level: 9 }).length;
  check(wasmBytes.length > 0 && wasmBytes.length < 262144, `Raw WASM budget exceeded: ${wasmBytes.length} B (>= 256 KiB)`);
  check(gzBytesLen < 98304, `Gzipped WASM budget exceeded: ${gzBytesLen} B (>= 96 KiB)`);
  const mod = new WebAssembly.Module(wasmBytes);
  const imports = WebAssembly.Module.imports(mod);
  check(imports.length === 0, `WASM must have 0 host imports, found ${imports.length}`);
  const instance = new WebAssembly.Instance(mod, {});
  const e = instance.exports;
  check(typeof e.alien_lib_init === "function" && Number(e.alien_lib_init()) === 0, "alien_lib_init() must return 0");
  check(e.world_wasm_abi_version() === 3, "world_wasm_abi_version() must equal 3");
  check(
    e.world_wasm_downstream_stale_mask(2, 127) === 124,
    "world_wasm_downstream_stale_mask(2, 127) must mark steps 3..7 (bitmask 124)"
  );
  check(
    e.world_wasm_select_compute_tier(0, 0, 1, 1) === -1,
    "world_wasm_select_compute_tier must block org_private when warm local GPU is offline"
  );

  // Execute live 7-step Cyber-Lotus case study & ADBW v3 cold-replay inside WASM
  const cap = 65536;
  const ptr = Number(e.alien_wasm_alloc(cap)) >>> 0;
  check(ptr > 0, "alien_wasm_alloc(65536) must succeed");
  if (ptr > 0) {
    const jsonLen = e.world_wasm_run_case_study_json(ptr, cap);
    check(jsonLen > 400, "world_wasm_run_case_study_json must emit JSON report");
    const rep = JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer, ptr, jsonLen)));
    check(rep.schema_id === 20261228 && rep.r2_object_count === 8, "AlienDB schema_id=20261228 and 8 R2 objects expected");
    const ckptLen = e.world_wasm_export_r2_object_bytes(3, ptr, cap);
    check(ckptLen > 2000, "gen-2/base.adbw checkpoint must be exported");
    check(e.world_wasm_verify_r2_adbw(2, ptr, ckptLen) === 87, "Cold ADBW v3 replay must recover 87 AlienDB rows");
    e.alien_wasm_free(ptr, cap);
  }
}

// 3. Cloudflare Worker + R2 configuration checks
const wranglerRaw = fs.readFileSync(path.join(ROOT, "cloud", "wrangler.jsonc"), "utf8");
const wranglerCfg = JSON.parse(wranglerRaw);
check(wranglerCfg.compatibility_date >= "2026-12-28", "wrangler.jsonc compatibility_date must be current");
check(
  wranglerCfg.observability?.enabled === true && wranglerCfg.observability?.traces?.enabled === true,
  "wrangler.jsonc must enable both Workers Logs and Traces"
);
check(
  Array.isArray(wranglerCfg.r2_buckets) && wranglerCfg.r2_buckets.some((b) => b.binding === "ALIENDB_R2"),
  "wrangler.jsonc must bind ALIENDB_R2 R2 bucket"
);
check(
  Array.isArray(wranglerCfg.migrations) &&
    wranglerCfg.migrations.some((m) => (m.new_sqlite_classes || []).includes("EpisodeAlienDbCoordinator")),
  "wrangler.jsonc must configure SQLite-backed EpisodeAlienDbCoordinator Durable Object"
);

// 4. Redteam policy & MCP 2026-07-28 + OpenAPI 3.1 <-> hot_api_mcp_plane.aln parity
const policyRaw = fs.readFileSync(path.join(ROOT, ".redteam", "policy.json"), "utf8");
const policy = JSON.parse(policyRaw);
const policyHash = crypto.createHash("sha256").update(policyRaw).digest("hex");
check(policy.noDraftPrs === true, ".redteam/policy.json must enforce noDraftPrs: true");
check(policy.predicates.pure_core_caps_none === true, ".redteam/policy.json must enforce pure_core_caps_none");
check(policy.predicates.min_balanced_architecture_score >= 0.85, "min_balanced_architecture_score must be >= 0.85");

const serverCard = JSON.parse(
  fs.readFileSync(path.join(ROOT, "site", ".well-known", "mcp", "server-card.json"), "utf8")
);
check(serverCard.supportedVersions[0] === "2026-07-28", "MCP server card must put 2026-07-28 first");
check(serverCard.stateless === true && serverCard.sessionManagement === "none", "MCP server card must be stateless");
check(serverCard.toolCount === 27, "MCP server card must declare 27 executable tools");

const openapiRaw = fs.readFileSync(path.join(ROOT, "contracts", "openapi.yaml"), "utf8");
const hotMcpSrc = fs.readFileSync(path.join(ROOT, "src", "world", "hot_api_mcp_plane.aln"), "utf8");
for (const opId of [
  "listStudioEpisodes",
  "createStudioEpisode",
  "getStudioEpisode",
  "deleteStudioEpisode",
  "upsertCharacterBible",
  "deleteCharacterEntry",
  "upsertStoryArc",
  "upsertEpisodeLayout",
  "upsertStageOptionBranch",
  "selectStageOptionBranch",
  "reconcileStaleStage",
  "upsertComicPanel",
  "batchUpsertComicPanels",
  "upsertSpeechBubble",
  "deleteSpeechBubble",
  "translateEpisodeBatch",
  "previewPanelSvg",
  "evaluateEpisodeQc",
  "exportStudioEpisode",
  "acceptOptionAndPublish",
  "searchStudioContent",
  "getAlienDbR2Snapshot",
  "syncThreeTierLwwReplica",
  "solveStage3dPose14",
  "compileStage3dSpringPolicy",
  "verifyStage3dHybridAsset",
  "simulateStage3dSwept120",
  "getUcgAnchorNode"
]) {
  check(openapiRaw.includes(`operationId: ${opId}`), `OpenAPI 3.1 missing operationId ${opId}`);
  check(hotMcpSrc.includes(`"${opId}"`), `hot_api_mcp_plane.aln out of sync with OpenAPI operationId ${opId}`);
}

// 5. Docs, Worker, JSON-LD, site hygiene (0 /Users/ leaks)
for (const rel of [
  "docs/research/notebook-digest.md",
  "docs/ARCHITECTURE-DESIGN.md",
  "docs/COMIC-STUDIO-SPEC.md",
  "docs/ROADMAP-ISSUES.md",
  "docs/CHANGELOG.md",
  "AGENTS.md",
  "CLAUDE.md",
  "README.md",
  "cloud/wrangler.jsonc",
  "cloud/entry.mjs",
  "cloud/aliendb_r2_runtime.mjs",
  "cloud/edge_wasm_runtime.mjs",
  "wasm/aikit_edge_kernels.wasm",
  "tests/cloudflare_r2_worker_test.mjs",
  "site/index.html",
  "site/app.js",
  "site/studio.css",
  "site/runtimes/studio-ops/comic-studio-ops.wasm",
  "site/runtimes/studio-ops/comic-studio-ops-sdk.js",
  "site/runtimes/raster/comic-raster.wasm",
  "site/runtimes/raster/comic-raster-sdk.js",
  "site/runtimes/dllm/dllm-alien.wasm",
  "site/runtimes/liteca/liteca-alien.wasm",
  "site/studio_client_lib.js",
  "site/architecture.html",
  "site/architecture.js",
  "site/mcp.html",
  "site/llms.txt",
  "site/onboard.md",
  "site/arcade/scorecard.json",
  "site/arcade/arcade-report.html"
]) {
  const full = path.join(ROOT, rel);
  check(fs.existsSync(full), `Required artifact missing: ${rel}`);
  const txt = fs.readFileSync(full, "utf8");
  check(!/\/Users\/[A-Za-z0-9._-]+/.test(txt), `Public hygiene leak (/Users/ path) in ${rel}`);
}

const scorecard = JSON.parse(fs.readFileSync(path.join(ROOT, "site", "arcade", "scorecard.json"), "utf8"));
check(scorecard.language === "alien (.aln)", "scorecard.json language must be alien (.aln)");
check(scorecard.metrics.BalancedArchitectureScore >= 0.85, "scorecard.json BalancedArchitectureScore < 0.85");

if (failures.length > 0) {
  console.error("[FAIL] Pure-Alien + AlienDB-on-R2 contract & governance checks failed:");
  for (const f of failures) console.error("  - " + f);
  process.exit(1);
}

console.log(
  `[CONTRACTS & REDTEAM] PASS | alien_modules=${alnFiles.length} (0 orphans) | wasm=${fs.statSync(wasmPath).size}B (gzip9=${gzBytesLen}B, 0 imports, 87 AlienDB rows) | Worker+R2+OpenAPI+MCP 2026-07-28 synced | policy_sha256=${policyHash.slice(0, 16)}...`
);
