/**
 * Stateless MCP 2026-07-28 tool execution handlers backed by Cloudflare R2,
 * Pure-Alien WASM, and shared validators (all 26 tools).
 */

import {
  createBlankPanel,
  evaluateEpisodeQc,
  exportEpisode,
  previewPanelSvg,
  searchEpisodeContent
} from "./studio_schema.mjs";
import {
  createStudioEpisode,
  deleteStudioEpisode,
  getStudioEpisode,
  listStudioEpisodes,
  publishEpisodeRelease,
  putStudioEpisodeLww,
  selectStageOptionWithWasm,
  summarizeEpisode
} from "./studio_store.mjs";
import {
  assertEnum,
  assertIntInRange,
  assertSafeId,
  assertSafeSubId,
  assertStringCap,
  httpError,
  LAYER_KEYS,
  sanitizeObject,
  STUDIO_LOCALES,
  validateArcPatch,
  validateBubbleInput,
  validateCharactersArray,
  validateLayoutPatch,
  validatePanelPatch,
  validateWorldPatch
} from "./studio_validators.mjs";

function applyPanelPatch(ep, pIdx, rawArgs) {
  const patch = validatePanelPatch(rawArgs);
  let panel = ep.panels.find((p) => p.panelIndex === pIdx);
  if (!panel) {
    panel = createBlankPanel(pIdx, {
      title: patch.title || `Panel ${pIdx}`,
      camera: patch.camera || "medium-shot",
      lens: patch.lens || "35mm",
      description: patch.description || "",
      blocking: patch.blocking || "",
      backendSlug: patch.backendSlug || "svg-vector-native",
      consistencyBps: patch.consistencyBps ?? 9200,
      charId: ep.characters?.[0]?.characterId || "",
      defaultLocale: ep.defaultLocale || "vi-VN"
    });
    if (patch.innerMonologue !== undefined) panel.innerMonologue = patch.innerMonologue;
    if (patch.layers) {
      for (const lk of LAYER_KEYS) {
        if (patch.layers[lk]) panel.layers[lk] = { ...panel.layers[lk], ...patch.layers[lk] };
      }
    }
    ep.panels.push(panel);
    ep.panels.sort((a, b) => a.panelIndex - b.panelIndex);
  } else {
    for (const k of ["title", "camera", "lens", "description", "blocking", "innerMonologue", "backendSlug", "consistencyBps"]) {
      if (patch[k] !== undefined) panel[k] = patch[k];
    }
    if (patch.layers) {
      panel.layers = panel.layers || {};
      for (const lk of LAYER_KEYS) {
        if (patch.layers[lk]) panel.layers[lk] = { ...panel.layers[lk], ...patch.layers[lk] };
      }
    }
  }
  return panel;
}

const MAX_BUBBLES_PER_LOCALE = 12;

function applyBubbleUpsert(panel, validated, epDefaultLocale) {
  const loc = validated.locale || epDefaultLocale || "vi-VN";
  panel.bubbles = panel.bubbles || {};
  panel.bubbles[loc] = Array.isArray(panel.bubbles[loc]) ? panel.bubbles[loc] : [];
  const list = panel.bubbles[loc];
  const bId = validated.bubble.bubbleId || `p${panel.panelIndex}-b${list.length + 1}-${loc}`;
  const entry = { ...validated.bubble, bubbleId: bId };
  const idx = list.findIndex((b) => b.bubbleId === bId);
  if (idx >= 0) {
    list[idx] = entry;
  } else {
    if (list.length >= MAX_BUBBLES_PER_LOCALE) {
      throw httpError(
        `Panel ${panel.panelIndex} locale '${loc}' reached maximum ${MAX_BUBBLES_PER_LOCALE} bubbles. Update an existing bubbleId or remove one via studio.bubble.delete.`,
        400
      );
    }
    list.push(entry);
  }
  return { locale: loc, bubbleId: bId, bubbleCount: list.length, clamped: validated.clamped };
}

export async function upsertArc(r2, episodeId, args) {
  const ep = await getStudioEpisode(r2, episodeId);
  if (!ep) return null;
  const patch = validateArcPatch(args, Math.max(24, (ep.panels || []).length));
  ep.arc = { ...(ep.arc || {}), ...patch };
  const saved = await putStudioEpisodeLww(r2, ep, { writerTier: 3, force: true });
  return { episodeId: saved.episode.episodeId, arc: saved.episode.arc, lww: saved.episode.lww };
}

export async function upsertLayout(r2, episodeId, args) {
  const ep = await getStudioEpisode(r2, episodeId);
  if (!ep) return null;
  const patch = validateLayoutPatch(args);
  ep.layout = { ...(ep.layout || {}), ...patch };
  const saved = await putStudioEpisodeLww(r2, ep, { writerTier: 3, force: true });
  return { episodeId: saved.episode.episodeId, layout: saved.episode.layout, lww: saved.episode.lww };
}

export async function deleteCharacterById(r2, episodeId, characterId) {
  const cid = assertSafeSubId(characterId, "characterId");
  const ep = await getStudioEpisode(r2, episodeId);
  if (!ep) return null;
  const before = (ep.characters || []).length;
  const next = (ep.characters || []).filter((c) => c.characterId !== cid);
  if (next.length === before) {
    return { deleted: false, characterId: cid, characterCount: before, warning: `Character '${cid}' not found.` };
  }
  ep.characters = next;
  const saved = await putStudioEpisodeLww(r2, ep, { writerTier: 3, force: true });
  return {
    deleted: true,
    characterId: cid,
    characterCount: next.length,
    ...(next.length === 0 ? { warning: "No characters remain; Continuity QC will block publish until at least 1 character is added." } : {}),
    lww: saved.episode.lww
  };
}

export async function deleteBubbleById(r2, episodeId, panelIndex, locale, bubbleId) {
  const pIdx = assertIntInRange(panelIndex, 1, 24, "panelIndex");
  const loc = assertEnum(locale, STUDIO_LOCALES, "locale");
  const bId = assertSafeSubId(bubbleId, "bubbleId");
  const ep = await getStudioEpisode(r2, episodeId);
  if (!ep) return null;
  const panel = ep.panels.find((p) => p.panelIndex === pIdx);
  if (!panel) throw httpError(`Panel ${pIdx} not found`, 404);
  const list = Array.isArray(panel.bubbles?.[loc]) ? panel.bubbles[loc] : [];
  const next = list.filter((b) => b.bubbleId !== bId);
  if (next.length === list.length) {
    return { deleted: false, panelIndex: pIdx, locale: loc, bubbleId: bId, bubbleCount: list.length };
  }
  panel.bubbles[loc] = next;
  const saved = await putStudioEpisodeLww(r2, ep, { writerTier: 3, force: true });
  return { deleted: true, panelIndex: pIdx, locale: loc, bubbleId: bId, bubbleCount: next.length, lww: saved.episode.lww };
}

export async function batchUpsertPanels(r2, episodeId, rawPanels) {
  if (!Array.isArray(rawPanels) || rawPanels.length === 0 || rawPanels.length > 24) {
    throw httpError("panels must contain 1..24 panel objects", 400);
  }
  const ep = await getStudioEpisode(r2, episodeId);
  if (!ep) return null;
  const validated = rawPanels.map((p, i) => {
    if (!p || typeof p !== "object" || Array.isArray(p)) {
      throw httpError(`panels[${i}] must be an object`, 400);
    }
    const pIdx = assertIntInRange(p.panelIndex, 1, 24, `panels[${i}].panelIndex`);
    return { pIdx, raw: p };
  });
  // Validate all patches before mutating episode state
  for (const v of validated) validatePanelPatch(v.raw);
  const updatedPanels = [];
  for (const v of validated) {
    applyPanelPatch(ep, v.pIdx, v.raw);
    updatedPanels.push(v.pIdx);
  }
  const saved = await putStudioEpisodeLww(r2, ep, { writerTier: 3, force: true });
  return {
    episodeId: saved.episode.episodeId,
    updatedPanels: [...new Set(updatedPanels)].sort((a, b) => a - b),
    panelCount: saved.episode.panels.length,
    lww: saved.episode.lww
  };
}

export async function translateEpisodeBatch(r2, episodeId, rawEntries) {
  if (!Array.isArray(rawEntries) || rawEntries.length === 0 || rawEntries.length > 96) {
    throw httpError("entries must contain 1..96 bubble translation entries", 400);
  }
  const ep = await getStudioEpisode(r2, episodeId);
  if (!ep) return null;
  const parsed = rawEntries.map((entry, i) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw httpError(`entries[${i}] must be an object`, 400);
    }
    const pIdx = assertIntInRange(entry.panelIndex, 1, 24, `entries[${i}].panelIndex`);
    const panel = ep.panels.find((p) => p.panelIndex === pIdx);
    if (!panel) throw httpError(`Panel ${pIdx} not found (entries[${i}])`, 404);
    const v = validateBubbleInput(entry, 1);
    return { panel, v };
  });
  const touchedPanels = new Set();
  const touchedLocales = new Set();
  for (const { panel, v } of parsed) {
    applyBubbleUpsert(panel, v, ep.defaultLocale);
    touchedPanels.add(panel.panelIndex);
    touchedLocales.add(v.locale);
  }
  const saved = await putStudioEpisodeLww(r2, ep, { writerTier: 3, force: true });
  return {
    episodeId: saved.episode.episodeId,
    updatedCount: parsed.length,
    touchedPanels: [...touchedPanels].sort((a, b) => a - b),
    touchedLocales: [...touchedLocales].sort(),
    lww: saved.episode.lww
  };
}

const epNotFoundErr = (id) =>
  httpError(`Episode not found: '${id}'. Call studio.projects.list to inspect existing episodes or studio.episode.create to start a new one.`, 404);
const panelNotFoundErr = (pIdx, ep) =>
  httpError(`Panel ${pIdx} not found in '${ep.episodeId}'. Existing panels: [${(ep.panels || []).map((p) => p.panelIndex).join(", ")}] — add it via studio.panel.upsert or studio.panel.batch_upsert.`, 404);

export async function executeStudioTool(name, rawArgs, { env, wasmExports, getWasmExports, syncLwwFn, verifyR2Fn, _sanitized = false }) {
  const args = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
    ? (_sanitized ? rawArgs : sanitizeObject(rawArgs))
    : {};
  const r2 = env.ALIENDB_R2;
  const resolveWasm = () => wasmExports || (typeof getWasmExports === "function" ? getWasmExports() : null);
  switch (name) {
    case "studio.projects.list": {
      const episodes = await listStudioEpisodes(r2);
      return { episodes, count: episodes.length };
    }
    case "studio.episode.create": {
      const ep = await createStudioEpisode(r2, args);
      return args.summaryOnly === true ? { episode: summarizeEpisode(ep), summaryOnly: true } : { episode: ep };
    }
    case "studio.episode.get": {
      const episode = await getStudioEpisode(r2, args.episodeId);
      if (!episode) throw epNotFoundErr(args.episodeId);
      return args.summaryOnly === true ? { episode: summarizeEpisode(episode), summaryOnly: true } : { episode };
    }
    case "studio.episode.delete": {
      if (args.confirm !== true) {
        throw httpError(`Refusing destructive delete without confirm: true. Re-call studio.episode.delete with { episodeId: '${args.episodeId}', confirm: true }.`, 400);
      }
      return deleteStudioEpisode(r2, args.episodeId);
    }
    case "studio.bible.upsert": {
      const ep = await getStudioEpisode(r2, args.episodeId);
      if (!ep) throw epNotFoundErr(args.episodeId);
      if (args.world !== undefined) ep.world = { ...ep.world, ...validateWorldPatch(args.world) };
      if (args.characters !== undefined) ep.characters = validateCharactersArray(args.characters);
      const saved = await putStudioEpisodeLww(r2, ep, { writerTier: 3, force: true });
      return { episodeId: saved.episode.episodeId, characterCount: saved.episode.characters.length, lww: saved.episode.lww };
    }
    case "studio.character.delete": {
      const res = await deleteCharacterById(r2, args.episodeId, args.characterId);
      if (!res) throw epNotFoundErr(args.episodeId);
      return res;
    }
    case "studio.arc.upsert": {
      const res = await upsertArc(r2, args.episodeId, args);
      if (!res) throw epNotFoundErr(args.episodeId);
      return res;
    }
    case "studio.layout.upsert": {
      const res = await upsertLayout(r2, args.episodeId, args);
      if (!res) throw epNotFoundErr(args.episodeId);
      return res;
    }
    case "studio.stage.option.upsert": {
      const step = assertIntInRange(args.step, 1, 7, "step");
      const optionId = assertStringCap(args.optionId, 64, "optionId", { allowEmpty: false });
      const summary = assertStringCap(args.summary, 400, "summary", { allowEmpty: false });
      const qualityBps = args.qualityBps !== undefined ? assertIntInRange(args.qualityBps, 0, 10000, "qualityBps") : 9200;
      const ep = await getStudioEpisode(r2, args.episodeId);
      if (!ep) throw epNotFoundErr(args.episodeId);
      const stNode = ep.stages.find((s) => s.step === step);
      if (!stNode) throw httpError(`Stage ${step} not found. Valid steps are 1..7.`, 404);
      const entry = {
        optionId,
        label: assertStringCap(args.label || optionId, 64, "label"),
        summary,
        qualityBps,
        createdBy: "mcp-agent",
        createdAt: new Date().toISOString()
      };
      const existingIdx = stNode.options.findIndex((o) => o.optionId === entry.optionId);
      if (existingIdx >= 0) stNode.options[existingIdx] = entry;
      else stNode.options.push(entry);
      if (args.autoSelect === true) stNode.selectedOptionId = entry.optionId;
      stNode.status = "ready";
      const saved = await putStudioEpisodeLww(r2, ep, { writerTier: 3, force: true });
      return { step: stNode.step, optionCount: stNode.options.length, selectedOptionId: stNode.selectedOptionId, lww: saved.episode.lww };
    }
    case "studio.stage.option.select": {
      const res = await selectStageOptionWithWasm(r2, resolveWasm(), args.episodeId, args.step, args.optionId);
      if (!res.found) throw epNotFoundErr(args.episodeId);
      return { step: Number(args.step), selectedOptionId: args.optionId, impactedSteps: res.impactedSteps, lww: res.episode.lww };
    }
    case "studio.stage.reconcile": {
      const step = assertIntInRange(args.step, 1, 7, "step");
      const action = assertEnum(args.action, ["keep_current", "selective_resync", "branch_new_candidate"], "action");
      const ep = await getStudioEpisode(r2, args.episodeId);
      if (!ep) throw epNotFoundErr(args.episodeId);
      const stNode = ep.stages.find((s) => s.step === step);
      if (!stNode) throw httpError(`Stage ${step} not found. Valid steps are 1..7.`, 404);
      stNode.status = action === "keep_current" ? "ready" : "queued";
      if (action === "keep_current") stNode.upstreamSnapshot = "";
      const saved = await putStudioEpisodeLww(r2, ep, { writerTier: 3, force: true });
      return { step: stNode.step, status: stNode.status, lww: saved.episode.lww };
    }
    case "studio.panel.upsert": {
      const pIdx = assertIntInRange(args.panelIndex, 1, 24, "panelIndex");
      const ep = await getStudioEpisode(r2, args.episodeId);
      if (!ep) throw epNotFoundErr(args.episodeId);
      applyPanelPatch(ep, pIdx, args);
      const saved = await putStudioEpisodeLww(r2, ep, { writerTier: 3, force: true });
      return { panelIndex: pIdx, panelCount: saved.episode.panels.length, lww: saved.episode.lww };
    }
    case "studio.panel.batch_upsert": {
      const res = await batchUpsertPanels(r2, args.episodeId, args.panels);
      if (!res) throw epNotFoundErr(args.episodeId);
      return res;
    }
    case "studio.bubble.upsert": {
      const pIdx = assertIntInRange(args.panelIndex, 1, 24, "panelIndex");
      const ep = await getStudioEpisode(r2, args.episodeId);
      if (!ep) throw epNotFoundErr(args.episodeId);
      const panel = ep.panels.find((p) => p.panelIndex === pIdx);
      if (!panel) throw panelNotFoundErr(pIdx, ep);
      const loc = args.locale ?? ep.defaultLocale;
      const existingLen = Array.isArray(panel.bubbles?.[loc]) ? panel.bubbles[loc].length : 0;
      const v = validateBubbleInput({ ...args, locale: loc }, existingLen + 1);
      const info = applyBubbleUpsert(panel, v, ep.defaultLocale);
      const saved = await putStudioEpisodeLww(r2, ep, { writerTier: 3, force: true });
      return { panelIndex: pIdx, ...info, lww: saved.episode.lww };
    }
    case "studio.bubble.delete": {
      const res = await deleteBubbleById(r2, args.episodeId, args.panelIndex, args.locale, args.bubbleId);
      if (!res) throw epNotFoundErr(args.episodeId);
      return res;
    }
    case "studio.episode.translate_batch": {
      const res = await translateEpisodeBatch(r2, args.episodeId, args.entries);
      if (!res) throw epNotFoundErr(args.episodeId);
      return res;
    }
    case "studio.episode.preview_svg": {
      const pIdx = assertIntInRange(args.panelIndex, 1, 24, "panelIndex");
      const ep = await getStudioEpisode(r2, args.episodeId);
      if (!ep) throw epNotFoundErr(args.episodeId);
      const loc = args.locale !== undefined ? assertEnum(args.locale, STUDIO_LOCALES, "locale") : undefined;
      const preview = previewPanelSvg(ep, pIdx, loc, { showSafeZones: args.showSafeZones !== false });
      if (!preview) throw panelNotFoundErr(pIdx, ep);
      return preview;
    }
    case "studio.qc.evaluate": {
      const ep = await getStudioEpisode(r2, args.episodeId);
      if (!ep) throw epNotFoundErr(args.episodeId);
      return evaluateEpisodeQc(ep, resolveWasm());
    }
    case "studio.episode.export": {
      const ep = await getStudioEpisode(r2, args.episodeId);
      if (!ep) throw epNotFoundErr(args.episodeId);
      return exportEpisode(ep, args.format, args.locale);
    }
    case "studio.episode.publish": {
      const res = await publishEpisodeRelease(r2, resolveWasm(), args.episodeId, {
        ownerApproved: args.ownerApproved,
        note: args.note || ""
      });
      if (!res.found) throw epNotFoundErr(args.episodeId);
      return {
        published: res.published,
        ...(res.idempotentReplay ? { idempotentReplay: true } : {}),
        release: res.release || null,
        qc: res.qc
      };
    }
    case "comic.search": {
      const query = assertStringCap(args.query, 160, "query");
      const hits = [];
      if (args.episodeId) {
        const ep = await getStudioEpisode(r2, args.episodeId);
        if (!ep) throw epNotFoundErr(args.episodeId);
        hits.push(...searchEpisodeContent(ep, query));
      } else {
        const list = await listStudioEpisodes(r2);
        for (const summary of list) {
          const ep = await getStudioEpisode(r2, summary.episodeId);
          if (ep) hits.push(...searchEpisodeContent(ep, query));
        }
      }
      return { hits, count: hits.length };
    }
    case "aliendb.r2.snapshot": {
      const series = assertSafeId(args.series || "cyber-lotus", "series");
      const episode = assertSafeId(args.episode || "ep01", "episode");
      return verifyR2Fn(series, episode);
    }
    case "aliendb.lww.sync": {
      if (!args.inMemory && !args.localStorage) {
        throw httpError(
          "aliendb.lww.sync requires at least one client replica ('inMemory' or 'localStorage') with { write_ms, hlc_counter, adbw_base64 }. Seed R2 first via POST /v1/case-study/generate if uninitialized.",
          400
        );
      }
      return syncLwwFn(args);
    }
    case "stage3d.pose14.solve": {
      const [{ evaluatePoseTrack }, { auditPose14WalkInWasm }] = await Promise.all([
        import("./studio_pose_solver.mjs"),
        import("./edge_wasm_runtime.mjs")
      ]);
      const solved = evaluatePoseTrack(args);
      const wasmAudit = await auditPose14WalkInWasm({ scale: args.scale ?? 1.0, fps: solved.fps, frameCount: solved.frameCount });
      const withReceipt = {
        ...solved,
        executionEngine: wasmAudit.executionEngine,
        wasm_abi_version: wasmAudit.wasm_abi_version,
        wasm_sha256: wasmAudit.wasm_sha256,
        receipt_hash: wasmAudit.receipt_hash,
        receipt_envelope: wasmAudit.receipt_envelope,
        wasm_audit: {
          pass: wasmAudit.pass,
          slide_mm: wasmAudit.slide_mm,
          pop_deg: wasmAudit.pop_deg,
          clips: wasmAudit.clips,
          seam_mm: wasmAudit.seam_mm,
          rom_errs: wasmAudit.rom_errs
        }
      };
      if (args.summaryOnly === true) {
        const { frames: _frames, ...rest } = withReceipt;
        return { ...rest, summaryOnly: true, sampleFrame0: solved.frames[0] || null };
      }
      return withReceipt;
    }
    case "stage3d.springpolicy.compile": {
      const { compileSpringPolicyInWasm } = await import("./edge_wasm_runtime.mjs");
      const out = await compileSpringPolicyInWasm(args);
      if (args.summaryOnly !== true && args.includeTrajectory === true) {
        const { compileSpringPolicy } = await import("./studio_spring_bridge.mjs");
        out.trajectory = compileSpringPolicy(args).trajectory;
      }
      return out;
    }
    case "stage3d.hybridbridge.verify": {
      const { verifyHybridAssetInWasm } = await import("./edge_wasm_runtime.mjs");
      return verifyHybridAssetInWasm(args);
    }
    case "stage3d.swept120.simulate": {
      const { simulateSwept120InWasm } = await import("./edge_wasm_runtime.mjs");
      return simulateSwept120InWasm(args);
    }
    default:
      throw httpError(`Unknown MCP tool: '${name}'. Call tools/list or server/discover to inspect all 27 available tools.`, 400, -32601);
  }
}
