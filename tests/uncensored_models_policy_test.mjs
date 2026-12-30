#!/usr/bin/env node
/**
 * Automated Policy Gate: Enforce Latest Uncensored / Abliterated Local LLM Defaults
 * Verifies BOTH cloud/studio_admin_config.mjs (v7) AND site/alien_runtimes.js presets/defaults.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createDefaultAdminConfig, normalizeAdminConfig } from "../cloud/studio_admin_config.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const UNCENSORED_RE = /(abliterated|uncensored|dolphin)/i;
const CENSORED_LOCAL_RE = /(SmolLM2|Llama-3\.2-1B-Instruct|Qwen2\.5-1\.5B-Instruct)/i;

function isLocalEndpoint(url) {
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(String(url || ""));
}

function loadAlienRuntimes() {
  const src = fs.readFileSync(path.join(ROOT, "site/alien_runtimes.js"), "utf8");
  const ls = new Map();
  const sandbox = {
    window: {},
    document: { addEventListener() {}, getElementById() { return null; } },
    location: { protocol: "http:", hostname: "127.0.0.1", origin: "http://127.0.0.1:8787" },
    localStorage: {
      getItem: (k) => (ls.has(k) ? ls.get(k) : null),
      setItem: (k, v) => ls.set(k, String(v)),
      removeItem: (k) => ls.delete(k)
    },
    fetch: async () => { throw new Error("offline in policy test"); },
    console,
    URL,
    Blob,
    TextEncoder,
    TextDecoder,
    Uint8Array,
    setTimeout,
    clearTimeout
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  vm.runInNewContext(src, sandbox, { filename: "site/alien_runtimes.js" });
  return sandbox.AlienRuntimes;
}

// 1. Verify cloud/studio_admin_config.mjs defaults (v7)
const def = createDefaultAdminConfig();
assert.ok(def.version >= 7, `Expected admin config version >= 7, got ${def.version}`);
assert.equal(def.uncensoredPolicy?.enforceLatestUncensored, true, "uncensoredPolicy.enforceLatestUncensored must be true");
assert.ok(def.uncensoredPolicy?.activeLocalModel?.includes("Qwen3-8B-abliterated"), "activeLocalModel must be Qwen3-8B-abliterated");
assert.ok(def.uncensoredPolicy?.latestFrontierModel?.includes("Qwen4-35B-A3B-abliterated"), "latestFrontierModel must be Qwen4-35B-A3B-abliterated");

const localTextLlms = def.models.filter((m) => m.role === "text-llm" && (m.provider === "alien-candle-http" || isLocalEndpoint(m.endpoint)));
assert.ok(localTextLlms.length >= 6, `Expected >= 6 local uncensored text-llm entries, got ${localTextLlms.length}`);
for (const m of localTextLlms) {
  assert.ok(m.capabilities.includes("uncensored"), `Local text-llm ${m.id} missing 'uncensored' capability`);
  assert.match(`${m.id} ${m.label} ${m.modelId}`, UNCENSORED_RE, `Local text-llm ${m.id} must be abliterated/uncensored/dolphin`);
  assert.doesNotMatch(`${m.id} ${m.label} ${m.modelId}`, CENSORED_LOCAL_RE, `Legacy censored model ${m.id} must be purged`);
}
for (const step of ["1", "2", "3", "6"]) {
  assert.equal(def.steps[step].modelId, "huihui-qwen3-8b-abliterated-v2", `Step ${step} must default to huihui-qwen3-8b-abliterated-v2`);
}
assert.ok(def.models.some((m) => m.id === "huihui-qwen4-35b-a3b-abliterated"), "Flagship huihui-qwen4-35b-a3b-abliterated must exist in cloud catalog");

// 2. Verify legacy v5 -> v7 migration
const legacyV5 = {
  version: 5,
  models: [{ id: "qwen2.5-7b-local", label: "Old Qwen2.5", provider: "alien-candle-http", role: "text-llm", endpoint: "http://127.0.0.1:8081", modelId: "Qwen2.5-7B-Instruct-abliterated-v2", enabled: true }],
  steps: {
    "1": { modelId: "qwen2.5-7b-local" },
    "2": { modelId: "smollm2-135m-local" },
    "3": { modelId: "alien-candle-local-http" },
    "6": { modelId: "qwen2.5-1.5b-local" }
  }
};
const migrated = normalizeAdminConfig(legacyV5);
assert.equal(migrated.version, 7, "Migrated config must be version 7");
assert.ok(migrated.models.some((m) => m.id === "huihui-qwen3-8b-abliterated-v2"), "Migration must install huihui-qwen3-8b-abliterated-v2");
for (const step of ["1", "2", "3", "6"]) {
  assert.equal(migrated.steps[step].modelId, "huihui-qwen3-8b-abliterated-v2", `Migrated Step ${step} must point to huihui-qwen3-8b-abliterated-v2`);
}

// 3. Verify site/alien_runtimes.js defaults & presets match uncensored-latest policy
const R = loadAlienRuntimes();
assert.ok(R, "AlienRuntimes must load cleanly in VM");
const presets = R.MODEL_PRESETS || [];
const localPresets = presets.filter((m) => m.role === "text-llm" && (m.provider === "alien-candle-http" || isLocalEndpoint(m.endpoint)));
assert.ok(localPresets.length >= 6, `Expected >= 6 local uncensored MODEL_PRESETS, got ${localPresets.length}`);
for (const m of localPresets) {
  assert.ok(m.capabilities.includes("uncensored"), `Preset ${m.id} missing 'uncensored' capability`);
  assert.match(`${m.id} ${m.label} ${m.modelId}`, UNCENSORED_RE, `Preset ${m.id} must be abliterated/uncensored/dolphin`);
  assert.doesNotMatch(`${m.id} ${m.label} ${m.modelId}`, CENSORED_LOCAL_RE, `Censored preset ${m.id} must be purged`);
}
assert.ok(presets.some((m) => m.id === "huihui-qwen4-35b-a3b-abliterated"), "MODEL_PRESETS must include huihui-qwen4-35b-a3b-abliterated");

const rtDef = R.createDefaultAdminConfig();
assert.ok(rtDef.version >= 7, "alien_runtimes default config must be >= v7");
for (const step of ["1", "2", "3", "6"]) {
  assert.equal(rtDef.steps[step].modelId, "huihui-qwen3-8b-abliterated-v2", `alien_runtimes Step ${step} must default to huihui-qwen3-8b-abliterated-v2`);
}

// 4. Verify zero local home-dir leaks in edited files
for (const rel of ["cloud/studio_admin_config.mjs", "site/alien_runtimes.js", "tests/uncensored_models_policy_test.mjs"]) {
  const txt = fs.readFileSync(path.join(ROOT, rel), "utf8");
  assert.doesNotMatch(txt, /\/Users\/[a-zA-Z0-9_-]+\//, `Path leak detected in ${rel}`);
}

console.log(
  `[UNCENSORED-POLICY] PASS | v7 enforced | local_cloud=${localTextLlms.length} | local_presets=${localPresets.length} | active=huihui-qwen3-8b-abliterated-v2 | flagship=huihui-qwen4-35b-a3b-abliterated | v5->v7 migration=OK | leaks=0`
);
