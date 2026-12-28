/**
 * High-signal MCP 2026-07-28 instructions, progressive workflow guides,
 * dynamic resources metadata, and parameter-substituted prompts.
 */

export const MCP_SERVER_INSTRUCTIONS = [
  "AIKit-WORLD SI Stateless Comic Studio MCP (protocol 2026-07-28, zero session IDs).",
  "7-Step Workflow: (1) World & Cast via studio.bible.upsert (#RRGGBB anchors required), (2) Story Arc via studio.arc.upsert (replaces default logline placeholder), (3) Script & Options via studio.stage.option.upsert/select (O(1) WASM downstream stale propagation, non-destructive siblings), (4) Layout via studio.layout.upsert, (5) Panels/Layers via studio.panel.upsert or studio.panel.batch_upsert (surgical per-layer updates preserve siblings), (6) Multi-locale Bubbles via studio.bubble.upsert or studio.episode.translate_batch (vi-VN, en-US, ja-JP, ko-KR; never touches artwork layers), (7) Continuity QC & Publish via studio.episode.preview_svg -> studio.qc.evaluate -> studio.episode.publish.",
  "SVG Geometry (viewBox 360x220): keep speech bubbles inside top safe band x=10..350, y=10..74 so they avoid character head/visor zones; SFX badge lives at bottom-right x=242..348, y=184..208; max 4 wrapped lines per bubble (14.5px Vietnamese diacritic-safe spacing).",
  "Governance & Receipts: publishing requires Owner Approval Hard Gate (ownerApproved=true) AND WASM Continuity QC (consistencyBps >= 8500, weightedOodaBps >= 8400), emitting a sha256 calc_receipt_v2 digest.",
  "Payload Economy: tools/call supports opt-in compact: true (omits duplicate JSON in content[0].text; read structuredContent) and post-redaction dot-path fields: [...] projection.",
  "AlienDB-on-R2: if aliendb.r2.snapshot reports uninitialized MANIFEST.json, seed via POST /v1/case-study/generate first. For aliendb.lww.sync, pass at least one client replica (inMemory or localStorage) with non-negative write_ms, hlc_counter, and adbw_base64."
].join(" ");

export const DISCOVER_WORKFLOW_STEPS = Object.freeze([
  { step: 1, name: "World & Character Bible", tools: ["studio.bible.upsert", "studio.character.delete"] },
  { step: 2, name: "Story Arc & Outline", tools: ["studio.arc.upsert", "studio.stage.option.upsert", "studio.stage.option.select"] },
  { step: 3, name: "Scene & Panel Script", tools: ["studio.panel.upsert", "studio.panel.batch_upsert", "studio.stage.reconcile"] },
  { step: 4, name: "Storyboard & Layout", tools: ["studio.layout.upsert", "studio.episode.preview_svg"] },
  { step: 5, name: "Layered Panel Artwork", tools: ["studio.panel.upsert", "studio.panel.batch_upsert"] },
  { step: 6, name: "Speech Bubbles & Locales", tools: ["studio.bubble.upsert", "studio.bubble.delete", "studio.episode.translate_batch"] },
  { step: 7, name: "Continuity QC & Publish", tools: ["studio.qc.evaluate", "studio.episode.export", "studio.episode.publish"] }
]);

export const DISCOVER_RECOMMENDED_SEQUENCE = Object.freeze([
  "studio.projects.list",
  "studio.episode.create",
  "studio.bible.upsert",
  "studio.arc.upsert",
  "studio.layout.upsert",
  "studio.panel.batch_upsert",
  "studio.episode.translate_batch",
  "studio.episode.preview_svg",
  "studio.qc.evaluate",
  "studio.episode.publish",
  "studio.episode.export"
]);

export const MCP_STATIC_RESOURCES = Object.freeze([
  {
    uri: "comic://projects",
    name: "Studio Episode Catalog",
    mimeType: "application/json",
    description: "Live catalog of all comic series and episodes persisted on Cloudflare R2."
  },
  {
    uri: "comic://guide/workflow",
    name: "7-Step Comic Production Workflow Guide",
    mimeType: "text/markdown",
    description: "Step-by-step MCP workflow, batch tools, non-destructive option branching, and Owner Approval Hard Gate."
  },
  {
    uri: "comic://guide/svg-layout",
    name: "SVG viewBox 360x220 Layout & Safe-Zone Guide",
    mimeType: "text/markdown",
    description: "Bubble coordinates, speaker-tail rules, pose head/visor zones, Vietnamese spacing, and bottom-right SFX box."
  },
  {
    uri: "comic://guide/llms",
    name: "AI Agent Quick Reference (llms.txt)",
    mimeType: "text/plain",
    description: "Concise stateless MCP 2026-07-28 contract, troubleshooting hints, and verification endpoints."
  },
  {
    uri: "aliendb://cyber-lotus/ep01/manifest",
    name: "AlienDB-on-R2 Manifest",
    mimeType: "application/json",
    description: "ADBW v3 binary checkpoint and WAL manifest verification status on R2."
  }
]);

export const MCP_PROMPTS = Object.freeze([
  {
    name: "create-comic-episode",
    description: "Create a complete 7-step comic episode with cast anchors, story arc, layout, panels, SVG check, QC, and export.",
    arguments: [
      { name: "title", description: "Episode title", required: true },
      { name: "genre", description: "Genre or visual style", required: false },
      { name: "locale", description: "Primary locale (vi-VN, en-US, ja-JP, ko-KR)", required: false },
      { name: "panelCount", description: "Number of panels (1..24, default 6)", required: false }
    ]
  },
  {
    name: "translate-episode-locales",
    description: "Batch-translate panel speech bubbles into target locales without touching artwork layers.",
    arguments: [
      { name: "episodeId", description: "Target episode ID", required: true },
      { name: "targetLocale", description: "en-US, ja-JP, ko-KR, or vi-VN", required: true }
    ]
  },
  {
    name: "audit-continuity-qc",
    description: "Inspect SVG layout warnings, run 4-axis Pure-Alien WASM Continuity QC, and fix defects before publishing.",
    arguments: [{ name: "episodeId", description: "Target episode ID", required: true }]
  },
  {
    name: "refine-panel-layout",
    description: "Preview a panel SVG bounding box, resolve head/SFX/viewport collisions, and re-verify cleanly.",
    arguments: [
      { name: "episodeId", description: "Target episode ID", required: true },
      { name: "panelIndex", description: "Panel index (1..24)", required: true },
      { name: "locale", description: "Locale to verify (default vi-VN)", required: false }
    ]
  },
  {
    name: "polish-svg-layout-qc",
    description: "Sweep all panels of an episode, apply sequential non-overlapping suggestedFix slots, and pass Continuity QC.",
    arguments: [
      { name: "episodeId", description: "Target episode ID", required: true },
      { name: "locale", description: "Target locale (default vi-VN)", required: false }
    ]
  },
  {
    name: "setup-3tier-lww-sync",
    description: "Initialize AlienDB ADBW v3 on R2, verify 87/87 cold replay, and run 3-tier HLC LWW convergence safely.",
    arguments: [
      { name: "seriesSlug", description: "Series slug (default cyber-lotus)", required: false },
      { name: "episodeId", description: "Episode slug (default ep01)", required: false }
    ]
  }
]);

const GUIDE_WORKFLOW_MD = `# AIKit-WORLD SI — 7-Step Comic Studio Workflow

1. **Create Episode**: \`studio.episode.create\` (\`episodeId\`, \`seriesSlug\`, \`title\`, \`locale\`, \`panelCount\` 1..24).
2. **World & Cast (Step 1)**: \`studio.bible.upsert\` with valid \`#RRGGBB\` \`primaryHex\`/\`secondaryHex\` character anchors. Use \`studio.character.delete\` to remove an obsolete cast entry cleanly.
3. **Story Arc (Step 2)**: \`studio.arc.upsert\` to set \`logline\`, \`act1\`, \`act2\`, \`act3\`, \`cliffhanger\`, and \`tensionCurve\` (0..100). This immediately populates \`ComicInfo.xml\` and \`markdown_script\` exports.
4. **Non-Destructive Branching**: \`studio.stage.option.upsert\` adds A/B/C options without overwriting siblings. \`studio.stage.option.select\` triggers Pure-Alien WASM O(1) stale bitmask propagation across downstream stages.
5. **Layout & Panels (Steps 4-5)**: \`studio.layout.upsert\` configures \`mode\` (\`webtoon|page|widescreen|diagonal\`), \`gutterPx\`, \`columns\`, \`pageWidth\`, \`webtoonWidth\`, \`showSafeZones\`. Use \`studio.panel.batch_upsert\` to update multiple panels/layers atomically while preserving sibling layers.
6. **Multi-Locale Lettering (Step 6)**: Use \`studio.episode.translate_batch\` for parallel \`vi-VN|en-US|ja-JP|ko-KR\` updates in one round-trip (artwork layers stay untouched). Use \`studio.bubble.delete\` for explicit bubble removal.
7. **Preview, QC & Publish (Step 7)**: Inspect \`studio.episode.preview_svg\` for zero layout warnings, run \`studio.qc.evaluate\` (\`consistencyBps >= 8500\`, \`weightedOodaBps >= 8400\`), then \`studio.episode.publish\` with \`ownerApproved: true\` to record a \`calc_receipt_v2\` SHA-256 digest.
`;

const GUIDE_SVG_MD = `# SVG Layout & Safe-Zone Spec (\`viewBox="0 0 360 220"\`)

- **Dimensions**: Always \`width="360" height="220"\` (no \`height="auto"\` attribute).
- **Top Bubble Safe Band**: \`x: 10..350\`, \`y: 10..74\` keeps bubbles clear of character heads/visors.
- **Clamping Rules**: \`x\` clamped to \`6..228\`, \`y\` clamped to \`6..166\`, \`width\` clamped to \`120..(348-x)\`.
- **Line Wrapping**: 14.5px Vietnamese diacritic-safe line height, CJK/emoji wide-glyph accounting, max 4 lines (overflow truncated with \`…\`).
- **SFX Safe Zone (Bottom-Right)**: \`x: 242..348\`, \`y: 184..208\`. Keep dialogue bubbles above \`y=180\`.
- **Character Head/Visor Zones**:
  - \`closeup-visor\`: \`x:146..214, y:78..142\`
  - \`duo\`: left \`x:98..140, y:94..136\`, right \`x:220..264, y:88..132\`
  - \`action\`: \`x:180..228, y:82..130\`
  - \`standing\`/\`distant\`/\`hands\`: \`x:164..198, y:110..144\`
- **Props**: \`tower\`, \`console\`, \`oscilloscope\`, \`rail\`, \`none\`.
- **FX**: \`rain\`, \`beacon\`, \`burst\`, \`glow\`, \`scanline\`, \`none\`.
- **Asset URL Allowlist**: \`/v1/studio/assets/<sha256>\`, \`data:image/(png|jpeg|webp);base64,...\`, or credential-free \`https://\` URLs.
`;

const GUIDE_LLMS_TXT = `# AIKit-WORLD SI Stateless MCP 2026-07-28 Quick Guide
Endpoint: /mcp/v2 (stateless: true, zero Mcp-Session-Id, supportedVersions: 2026-07-28, 2025-11-25, 2025-06-18, 2025-03-26)
Discovery: POST /mcp/v2 {"jsonrpc":"2.0","id":1,"method":"server/discover"} (ping removed in 2026-07-28 -> -32601)
Core Tools (23): projects.list, episode.create/get/delete/export/publish/translate_batch/preview_svg, bible.upsert, character.delete, arc.upsert, layout.upsert, stage.option.upsert/select, stage.reconcile, panel.upsert/batch_upsert, bubble.upsert/delete, qc.evaluate, comic.search, aliendb.r2.snapshot, aliendb.lww.sync.
Troubleshooting:
- aliendb.r2.snapshot uninitialized MANIFEST.json -> initialize via POST /v1/case-study/generate first.
- aliendb.lww.sync missing_replicas -> provide inMemory or localStorage replica ({write_ms, hlc_counter, adbw_base64}).
- publish blocked -> check qc.issues (needs ownerApproved=true, valid #RRGGBB hex, consistencyBps>=8500, weightedOodaBps>=8400).
`;

export function readGuideResource(uri) {
  if (uri === "comic://guide/workflow") {
    return { uri, mimeType: "text/markdown", text: GUIDE_WORKFLOW_MD };
  }
  if (uri === "comic://guide/svg-layout") {
    return { uri, mimeType: "text/markdown", text: GUIDE_SVG_MD };
  }
  if (uri === "comic://guide/llms") {
    return { uri, mimeType: "text/plain", text: GUIDE_LLMS_TXT };
  }
  return null;
}

export function renderPrompt(name, args = {}) {
  const safe = (k, fb) => String(args[k] ?? fb).slice(0, 120);
  if (name === "create-comic-episode") {
    const title = safe("title", "Untitled Episode");
    const genre = safe("genre", "Hard Sci-Fi / Cyberpunk");
    const locale = safe("locale", "vi-VN");
    const count = Number.isInteger(Number(args.panelCount)) ? Math.max(1, Math.min(24, Number(args.panelCount))) : 6;
    return [
      `Create the ${count}-panel comic episode "${title}" (${genre}, primary locale: ${locale}) using stateless MCP 2026-07-28:`,
      `1. Call \`studio.episode.create\` with title="${title}", genre="${genre}", locale="${locale}", panelCount=${count}.`,
      `2. Call \`studio.bible.upsert\` with world setting/lighting/palette (#RRGGBB) and 1-3 characters carrying valid #RRGGBB primaryHex & secondaryHex anchors.`,
      `3. Call \`studio.arc.upsert\` with a concrete logline, act1, act2, act3, cliffhanger, and ${count}-point tensionCurve (0..100).`,
      `4. Call \`studio.layout.upsert\` to choose mode (page|webtoon|widescreen|diagonal), gutterPx, columns, and showSafeZones=true.`,
      `5. Call \`studio.panel.batch_upsert\` to set camera, lens, description, pose, propType, and fxType across all ${count} panels atomically.`,
      `6. Call \`studio.episode.translate_batch\` for parallel vi-VN / en-US / ja-JP / ko-KR lettering (Vietnamese uses 14.5px diacritic-safe line spacing; keep lines concise <= 4 wrapped lines inside top safe band x=10..350, y=10..74, leaving bottom-right SFX x=242..348, y=184..208 clear).`,
      `7. Call \`studio.episode.preview_svg\` on key panels to verify warningCount === 0, then \`studio.qc.evaluate\`. Only call \`studio.episode.publish\` with ownerApproved=true after owner confirmation.`,
      `8. Export deliverables via \`studio.episode.export\` (webtoon_html, comicinfo_xml, layered_svg_json, markdown_script).`
    ].join("\n");
  }
  if (name === "translate-episode-locales") {
    const epId = safe("episodeId", "cyber-lotus-ep01");
    const target = safe("targetLocale", "en-US");
    return [
      `Translate episode \`${epId}\` into locale \`${target}\` without modifying any artwork layers:`,
      `1. Call \`studio.episode.get\` with episodeId="${epId}" to inspect every panel's source dialogue, speaker names, bubble styles, and coordinates.`,
      `2. Draft concise ${target} dialogue that fits within 4 wrapped lines (14.5px spacing, width <= 268px in viewBox 360x220) and localizes SFX cues (<= 14 chars).`,
      `3. Submit all translated panels in ONE atomic call to \`studio.episode.translate_batch\` with episodeId="${epId}" and entries targeting locale="${target}".`,
      `4. Spot-check rendered bubbles via \`studio.episode.preview_svg\` (locale="${target}") confirming warningCount === 0 and zero head/SFX collisions.`,
      `5. Export \`studio.episode.export\` with format="markdown_script" and locale="${target}" to review the full translated script.`
    ].join("\n");
  }
  if (name === "audit-continuity-qc") {
    const epId = safe("episodeId", "cyber-lotus-ep01");
    return [
      `Audit continuity, SVG geometry, and publish readiness for episode \`${epId}\`:`,
      `1. Call \`studio.episode.get\` (episodeId="${epId}") and verify arc.logline is not the default placeholder and every character has a valid #RRGGBB primaryHex.`,
      `2. Call \`studio.qc.evaluate\` (episodeId="${epId}") to compute consistencyBps, spatialBps, dialogueBps, layoutBps, and weightedOodaBps in Pure-Alien WASM.`,
      `3. Run \`studio.episode.preview_svg\` across panels to detect bubble_overlap, head_collision, sfx_overlap, bubble_viewport_overflow, or text_truncated warnings.`,
      `4. Apply surgical fixes via \`studio.bible.upsert\`, \`studio.arc.upsert\`, \`studio.panel.batch_upsert\`, or \`studio.bubble.upsert\` / \`studio.bubble.delete\`.`,
      `5. Re-run \`studio.qc.evaluate\` and report exact issues remaining before requesting Owner Approval (ownerApproved=true).`
    ].join("\n");
  }
  if (name === "refine-panel-layout") {
    const epId = safe("episodeId", "cyber-lotus-ep01");
    const pIdx = safe("panelIndex", "1");
    const loc = safe("locale", "vi-VN");
    return [
      `Refine SVG bubble & layer layout on episode \`${epId}\`, panel ${pIdx} (${loc}):`,
      `1. Call \`studio.episode.preview_svg\` (episodeId="${epId}", panelIndex=${pIdx}, locale="${loc}", showSafeZones=true).`,
      `2. Inspect returned \`bubbles\`, \`headZones\`, \`sfxBox\`, and \`warnings[].suggestedFix\`.`,
      `3. Move or shorten any colliding bubble with \`studio.bubble.upsert\` using each warning's non-overlapping \`suggestedFix: { x, y, width }\`, keeping SFX clear of y>=184.`,
      `4. Re-call \`studio.episode.preview_svg\` until \`ok === true\` (\`warningCount === 0\`).`
    ].join("\n");
  }
  if (name === "polish-svg-layout-qc") {
    const epId = safe("episodeId", "cyber-lotus-ep01");
    const loc = safe("locale", "vi-VN");
    return [
      `Polish all SVG panels and pass Continuity QC for episode \`${epId}\` (${loc}):`,
      `1. Call \`studio.episode.get\` with \`compact: true\` and \`fields: ["episode.episodeId","episode.panels","episode.arc.logline"]\` to enumerate panels.`,
      `2. Call \`studio.episode.preview_svg\` for each panelIndex with locale="${loc}" and showSafeZones=true.`,
      `3. For every warning bearing \`suggestedFix\`, apply all returned \`{ x, y, width }\` slots together in one atomic \`studio.episode.translate_batch\` call (artwork layers remain untouched).`,
      `4. Re-verify zero warnings across all panels, confirm arc.logline is not the default placeholder, and run \`studio.qc.evaluate\` aiming for weightedOodaBps >= 8400 & layoutWarnings === 0.`
    ].join("\n");
  }
  if (name === "setup-3tier-lww-sync") {
    const series = safe("seriesSlug", "cyber-lotus");
    const ep = safe("episodeId", "ep01");
    return [
      `Initialize and verify 3-tier LWW sync (In-Memory + LocalStorage + Cloudflare R2) for \`${series}/${ep}\`:`,
      `1. Call \`aliendb.r2.snapshot\` (series="${series}", episode="${ep}").`,
      `2. If \`status === "uninitialized"\`, seed the canonical ADBW v3 snapshot via \`POST /v1/case-study/generate\` and re-run \`aliendb.r2.snapshot\` confirming \`recovered_rows_gen2_checkpoint === 87\`.`,
      `3. For \`aliendb.lww.sync\`, always include at least one valid client replica (\`inMemory\` or \`localStorage\`) containing non-negative \`write_ms\` (<= now + 24h), \`hlc_counter\`, and intact RFC 4648 \`adbw_base64\` (16..98304 B, magic=ADBW v3, schema=20261228, valid CRC32C).`,
      `4. On HTTP 409 manifest contention, re-read the winning state and retry with the updated HLC clock.`
    ].join("\n");
  }
  return null;
}
