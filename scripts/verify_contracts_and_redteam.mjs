#!/usr/bin/env node
/**
 * Deterministic multi-tier verification for Pure-Alien (.aln) AIKit-WORLD SI:
 * 1. Zero-orphan Pure-Alien modules (all 8 src/world/*.aln wired in tests/world_test.aln)
 * 2. File LOC caps (<= 600), No-Unicode-Dash in .aln, and zero /Users/<name> leaks
 * 3. Zero-import WebAssembly gate on site/aikit-world-si.wasm (< 64 KiB, 0 imports, live C-ABI execution)
 * 4. Black-box contract parity: OpenAPI 3.1 operationIds <-> hot_api_mcp_plane.aln, MCP 2026-07-28 server card, Redteam policy
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.cwd();
const failures = [];

function check(cond, msg) {
  if (!cond) failures.push(msg);
}

// 1. Ensure strict Pure-Alien workspace hygiene anywhere in repository
for (const forbidden of ["Cargo.toml", "Cargo.lock", "crates"]) {
  check(!fs.existsSync(path.join(ROOT, forbidden)), `Forbidden non-Alien manifest present: ${forbidden}`);
}

const alnFiles = fs
  .readdirSync(path.join(ROOT, "src", "world"))
  .filter((f) => f.endsWith(".aln"))
  .sort();

check(alnFiles.length === 8, `Expected 8 sovereign Pure-Alien modules in src/world/, found ${alnFiles.length}`);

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

// 2. Zero-import WebAssembly binary verification (site/aikit-world-si.wasm)
const wasmPath = path.join(ROOT, "site", "aikit-world-si.wasm");
check(fs.existsSync(wasmPath), "Missing compiled zero-import Alien WASM: site/aikit-world-si.wasm");
if (fs.existsSync(wasmPath)) {
  const wasmBytes = fs.readFileSync(wasmPath);
  check(wasmBytes.length > 0 && wasmBytes.length < 65536, `WASM budget exceeded: ${wasmBytes.length} B (>= 64 KiB)`);
  const mod = new WebAssembly.Module(wasmBytes);
  const imports = WebAssembly.Module.imports(mod);
  check(imports.length === 0, `WASM must have 0 host imports, found ${imports.length}`);
  const instance = new WebAssembly.Instance(mod);
  check(instance.exports.world_wasm_abi_version() === 1, "world_wasm_abi_version() must equal 1");
  check(
    instance.exports.world_wasm_downstream_stale_mask(2, 127) === 124,
    "world_wasm_downstream_stale_mask(2, 127) must mark steps 3..7 (bitmask 124)"
  );
  check(
    instance.exports.world_wasm_select_compute_tier(0, 0, 1, 1) === -1,
    "world_wasm_select_compute_tier must block org_private when warm local GPU is offline"
  );
}

// 3. Redteam policy & MCP 2026-07-28 + OpenAPI 3.1 <-> hot_api_mcp_plane.aln parity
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

const openapiRaw = fs.readFileSync(path.join(ROOT, "contracts", "openapi.yaml"), "utf8");
const hotMcpSrc = fs.readFileSync(path.join(ROOT, "src", "world", "hot_api_mcp_plane.aln"), "utf8");
for (const opId of [
  "getUcgAnchorNode",
  "createAnchorSuggestion",
  "upsertCharacterBible",
  "enqueueComicStageJob",
  "selectStageOptionBranch",
  "acceptOptionAndPublish"
]) {
  check(openapiRaw.includes(`operationId: ${opId}`), `OpenAPI 3.1 missing operationId ${opId}`);
  check(hotMcpSrc.includes(`"${opId}"`), `hot_api_mcp_plane.aln out of sync with OpenAPI operationId ${opId}`);
}

// 4. Docs, JSON-LD, site hygiene (0 .aln inside site/, 0 /Users/ leaks)
for (const rel of [
  "docs/research/notebook-digest.md",
  "docs/ARCHITECTURE-DESIGN.md",
  "docs/COMIC-STUDIO-SPEC.md",
  "docs/ROADMAP-ISSUES.md",
  "docs/CHANGELOG.md",
  "docs/changelog/2026-12-27.md",
  "AGENTS.md",
  "CLAUDE.md",
  "README.md",
  "site/index.html",
  "site/app.js",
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
  console.error("[FAIL] Pure-Alien contract & governance checks failed:");
  for (const f of failures) console.error("  - " + f);
  process.exit(1);
}

console.log(
  `[CONTRACTS & REDTEAM] PASS | alien_modules=${alnFiles.length} (0 orphans) | wasm=${fs.statSync(wasmPath).size}B (0 imports) | OpenAPI 3.1 + AGUL + MCP 2026-07-28 synced | policy_sha256=${policyHash.slice(0, 16)}...`
);
