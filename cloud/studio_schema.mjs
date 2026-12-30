/**
 * Canonical Comic Studio domain schema, multi-format XSS-safe exporters, Continuity QC,
 * search, and hardened HLC Last-Write-Wins (LWW) helpers.
 */

import {
  assertEnum, BUBBLE_STYLES, escapeMarkdownText, escapeXml, EXPORT_FORMATS,
  httpError, LAYOUT_MODES, RENDER_BACKENDS, safeHex, SECURITY_TIERS, slugifyId, STUDIO_LOCALES
} from "./studio_validators.mjs";
import { buildSharedSvgDefs, computeBubbleLayout, previewPanelSvg, renderPanelSvg } from "./studio_svg.mjs";
import { buildStarterPanels, STARTER_ARC, STARTER_CHARACTERS, STARTER_STAGE_OPTIONS, STARTER_WORLD } from "./studio_starter.mjs";

export {
  BUBBLE_STYLES, computeBubbleLayout, escapeXml, EXPORT_FORMATS, LAYOUT_MODES,
  previewPanelSvg, RENDER_BACKENDS, renderPanelSvg, safeHex, SECURITY_TIERS, slugifyId, STUDIO_LOCALES
};

export const STAGE_NAMES = Object.freeze([
  "",
  "World & Character Bible",
  "Story Arc & Outline",
  "Scene & Panel Script",
  "Storyboard & Layout",
  "Layered Panel Artwork",
  "Speech Bubbles & Locales",
  "Continuity QC & Publish"
]);

export const DEFAULT_ARC_LOGLINE = "Summarize the episode conflict in one compelling sentence.";

function safeClockInt(v) {
  const n = Number(v ?? 0);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : 0;
}

export function compareLww(a, b) {
  const ams = safeClockInt(a?.writeMs);
  const bms = safeClockInt(b?.writeMs);
  if (ams !== bms) return ams > bms ? 1 : -1;
  const ac = safeClockInt(a?.hlcCounter);
  const bc = safeClockInt(b?.hlcCounter);
  if (ac !== bc) return ac > bc ? 1 : -1;
  const at = safeClockInt(a?.writerTier);
  const bt = safeClockInt(b?.writerTier);
  if (at !== bt) return at > bt ? 1 : -1;
  return 0;
}

export function advanceLwwClock(prevLww, writerTier = 3, nowMs = Date.now()) {
  const safeNow = safeClockInt(nowMs) || Date.now();
  const pMs = safeClockInt(prevLww?.writeMs);
  const pCnt = safeClockInt(prevLww?.hlcCounter);
  if (safeNow > pMs) {
    return { writeMs: safeNow, hlcCounter: 0, writerTier, updatedAt: new Date(safeNow).toISOString() };
  }
  return { writeMs: pMs, hlcCounter: pCnt + 1, writerTier, updatedAt: new Date(pMs).toISOString() };
}

function defaultStages(nowIso) {
  return [1, 2, 3, 4, 5, 6, 7].map((step) => ({
    step,
    slug: STAGE_NAMES[step].toLowerCase().replace(/[^a-z0-9]+/g, "_"),
    status: "ready",
    selectedOptionId: `s${step}-opt-a`,
    upstreamSnapshot: "",
    options: [
      {
        optionId: `s${step}-opt-a`,
        label: "Option A",
        summary: `Primary direction for Step ${step}`,
        qualityBps: 9400,
        createdBy: "studio-creator",
        createdAt: nowIso
      }
    ]
  }));
}

export function createBlankPanel(panelIndex, {
  title,
  charId = "char-protagonist",
  camera,
  lens,
  description,
  blocking,
  backendSlug = "svg-vector-native",
  consistencyBps = 9000,
  propType = "console",
  fxType = "rain",
  pose = "standing",
  defaultLocale = "vi-VN",
  bubbleText = "",
  sfx = ""
} = {}) {
  return {
    panelIndex,
    title: title || `Panel ${panelIndex}`,
    camera: camera || "medium-two-shot",
    lens: lens || "35mm",
    description: description ?? `Describe the action, framing, and lighting for Panel ${panelIndex}.`,
    blocking: blocking ?? "Lead character center frame",
    innerMonologue: "",
    backendSlug,
    consistencyBps,
    layers: {
      background: { visible: true, kind: "svg", content: "", assetUrl: "", skyColor: "#0e1c24", groundColor: "#142934", note: "Environment backdrop" },
      character: { visible: true, kind: "svg", content: "", assetUrl: "", characterId: charId, pose, note: "Lead actor layer" },
      prop: { visible: true, kind: "svg", content: "", assetUrl: "", propType, note: "Foreground prop" },
      fx: { visible: true, kind: "svg", content: "", assetUrl: "", fxType, note: "Lighting & particles" }
    },
    bubbles: Object.fromEntries(
      STUDIO_LOCALES.map((loc) => [
        loc,
        bubbleText && loc === defaultLocale
          ? [{
              bubbleId: `p${panelIndex}-b1-${loc}`,
              speaker: "LEAD",
              style: panelIndex === 1 ? "caption" : "ellipse",
              text: bubbleText,
              sfx,
              x: 16,
              y: 14,
              width: 248,
              readingOrder: 1
            }]
          : []
      ])
    )
  };
}

export function createBlankEpisode({
  episodeId,
  seriesSlug = "my-series",
  title = "Untitled Comic Episode",
  genre = "Sci-Fi",
  locale = "vi-VN",
  securityTier = "org_private",
  panelCount = 4,
  nowMs = Date.now()
} = {}) {
  const cleanSeries = slugifyId(seriesSlug, "my-series");
  const cleanEp = slugifyId(episodeId || `${cleanSeries}-ep-${String(nowMs).slice(-4)}`, "ep-01");
  const safeLocale = STUDIO_LOCALES.includes(locale) ? locale : "vi-VN";
  const safeSec = SECURITY_TIERS.includes(securityTier) ? securityTier : "org_private";
  const count = Math.max(1, Math.min(24, Math.trunc(Number(panelCount) || 4)));
  const nowIso = new Date(safeClockInt(nowMs) || Date.now()).toISOString();
  const charId = "char-protagonist";

  const panels = [];
  for (let i = 1; i <= count; i++) {
    panels.push(createBlankPanel(i, {
      charId,
      camera: i === 1 ? "wide-establishing" : i === count ? "dramatic-splash" : "medium-two-shot",
      lens: i === 1 ? "24mm" : i === count ? "18mm" : "35mm",
      fxType: i === count ? "burst" : "rain",
      defaultLocale: safeLocale,
      bubbleText: i === 1 ? `${title} — Cảnh mở đầu.` : `Thoại khung ${i}...`,
      sfx: i === count ? "BOOM!" : ""
    }));
  }

  return {
    schemaVersion: "2.0",
    episodeId: cleanEp,
    seriesSlug: cleanSeries,
    seriesTitle: title,
    title,
    genre,
    defaultLocale: safeLocale,
    activeLocale: safeLocale,
    securityTier: safeSec,
    ownerApproved: false,
    status: "draft",
    world: {
      setting: "Describe your comic world, architecture, and era.",
      lighting: "Atmospheric teal & amber contrast",
      artStyle: "Industrial graphic novel",
      palette: ["#0f766e", "#d97706", "#0e1c24", "#ecf3f6"]
    },
    characters: [
      {
        characterId: charId,
        name: "Lead Character",
        role: "Protagonist",
        primaryHex: "#0f766e",
        secondaryHex: "#ccfbf1",
        outfit: "Signature jacket with brass pins",
        voiceAnchor: "Calm, observant, concise",
        lore: "Add character background and motivation here."
      }
    ],
    arc: {
      logline: DEFAULT_ARC_LOGLINE,
      act1: "Setup and inciting discovery.",
      act2: "Escalation, obstacle, and turning point.",
      act3: "Climax and cliffhanger hook.",
      cliffhanger: "End on an unanswered question.",
      tensionCurve: panels.map((_, idx) => Math.min(98, 30 + Math.round((idx / Math.max(1, count - 1)) * 65)))
    },
    layout: {
      mode: "page",
      gutterPx: 14,
      columns: 2,
      pageWidth: 1200,
      webtoonWidth: 800,
      showSafeZones: true
    },
    stages: defaultStages(nowIso),
    panels,
    releases: [],
    lww: { writeMs: safeClockInt(nowMs) || Date.now(), hlcCounter: 0, writerTier: 3, updatedAt: nowIso },
    createdAt: nowIso
  };
}

export function createStarterCyberLotusEpisode(nowMs = Date.now()) {
  const base = createBlankEpisode({
    episodeId: "cyber-lotus-ep01",
    seriesSlug: "cyber-lotus",
    title: "Cyber-Lotus — Ep.01: Signal Above Sector 9",
    genre: "Hard Sci-Fi / Cyberpunk",
    locale: "vi-VN",
    securityTier: "tee_attested",
    panelCount: 6,
    nowMs
  });
  const nowIso = base.createdAt;
  base.seriesTitle = "Cyber-Lotus";
  base.ownerApproved = true;
  base.world = { ...STARTER_WORLD, palette: [...STARTER_WORLD.palette] };
  base.characters = STARTER_CHARACTERS.map((c) => ({ ...c }));
  base.arc = { ...STARTER_ARC, tensionCurve: [...STARTER_ARC.tensionCurve] };
  base.stages = STARTER_STAGE_OPTIONS.map(([sel, opts], i) => ({
    step: i + 1,
    slug: STAGE_NAMES[i + 1].toLowerCase().replace(/[^a-z0-9]+/g, "_"),
    status: "ready",
    selectedOptionId: sel,
    upstreamSnapshot: "",
    options: opts.map(([optionId, label, summary, qualityBps, createdBy]) => ({ optionId, label, summary, qualityBps, createdBy, createdAt: nowIso }))
  }));
  base.panels = buildStarterPanels();
  return base;
}

export function evaluateEpisodeQc(episode, wasmExports = null) {
  const panels = episode.panels || [];
  const chars = episode.characters || [];
  const loc = STUDIO_LOCALES.includes(episode.activeLocale)
    ? episode.activeLocale
    : (STUDIO_LOCALES.includes(episode.defaultLocale) ? episode.defaultLocale : "vi-VN");
  const allValidColors = chars.length > 0 && chars.every((c) => /^#[0-9a-fA-F]{6}$/.test(String(c.primaryHex || "")));
  const panelConsistency = panels.length
    ? Math.round(panels.reduce((acc, p) => acc + Math.max(0, Math.min(10000, Number(p.consistencyBps ?? 9000))), 0) / panels.length)
    : 0;
  const consistencyBps = allValidColors ? Math.min(9900, panelConsistency) : Math.min(7900, panelConsistency);

  const hasDescriptions = panels.filter((p) => (p.description || "").trim().length >= 8).length;
  const spatialBps = panels.length ? Math.round((hasDescriptions / panels.length) * 9500) : 0;

  const filledBubbles = panels.filter((p) => ((p.bubbles && p.bubbles[loc]) || []).some((b) => (b.text || "").trim().length > 0)).length;
  const dialogueBps = panels.length ? Math.round((filledBubbles / panels.length) * 9600) : 0;

  const layoutOk = LAYOUT_MODES.includes(episode.layout?.mode) && panels.length >= 1;
  const layoutBps = layoutOk ? 9460 : 7200;

  const weightedOodaBps = wasmExports
    ? wasmExports.world_wasm_weighted_ooda_bps(consistencyBps, spatialBps, dialogueBps, layoutBps)
    : Math.floor((consistencyBps * 35 + spatialBps * 25 + dialogueBps * 20 + layoutBps * 20) / 100);

  const eligible = wasmExports
    ? wasmExports.world_wasm_release_eligible(
        consistencyBps, spatialBps, dialogueBps, layoutBps, episode.ownerApproved ? 1 : 0
      ) === 1
    : Boolean(episode.ownerApproved && consistencyBps >= 8500 && weightedOodaBps >= 8400);

  const layoutWarnings = panels.reduce((sum, p) => sum + computeBubbleLayout(episode, p, loc).warnings.length, 0);
  const issues = [];
  const remediation = [];
  if (!panels.length) {
    issues.push("Add at least 1 panel in Step 5 (studio.panel.upsert or studio.panel.batch_upsert).");
    remediation.push({ severity: "blocking", tool: "studio.panel.batch_upsert", hint: "Create 1..24 panels before evaluating QC or publishing." });
  }
  if (!chars.length) {
    issues.push("Add at least 1 character in Step 1 (studio.bible.upsert).");
    remediation.push({ severity: "blocking", tool: "studio.bible.upsert", hint: "Add at least 1 character with valid #RRGGBB primaryHex and secondaryHex." });
  }
  if (!allValidColors) {
    issues.push("Every character needs a valid #RRGGBB primaryHex color.");
    remediation.push({ severity: "blocking", tool: "studio.bible.upsert", hint: "Fix invalid character primaryHex values to strict #RRGGBB format." });
  }
  if (consistencyBps < 8500) {
    issues.push(`Character consistency ${consistencyBps} bps < 8500 bps floor.`);
    remediation.push({ severity: "blocking", tool: "studio.panel.batch_upsert", hint: "Raise panel consistencyBps to >= 8500 (or regenerate inconsistent character layers)." });
  }
  if (filledBubbles < panels.length) {
    issues.push(`${panels.length - filledBubbles} panel(s) missing dialogue in locale ${loc}.`);
    remediation.push({ severity: "blocking", tool: "studio.episode.translate_batch", hint: `Fill missing dialogue bubbles in locale '${loc}' without modifying artwork layers.` });
  }
  if (!layoutOk) {
    remediation.push({ severity: "blocking", tool: "studio.layout.upsert", hint: "Set layout.mode to webtoon, page, widescreen, or diagonal with >= 1 panel." });
  }
  if (!episode.ownerApproved) {
    issues.push("Owner Approval Hard Gate is OFF (Step 7).");
    remediation.push({ severity: "blocking", tool: "studio.episode.publish", hint: "Obtain explicit Owner Approval and re-call with ownerApproved: true." });
  }

  const advisories = [];
  if (!episode.arc?.logline || episode.arc.logline === DEFAULT_ARC_LOGLINE) {
    advisories.push("Story arc logline is still the default placeholder; call studio.arc.upsert to customize ComicInfo.xml.");
    remediation.push({ severity: "advisory", tool: "studio.arc.upsert", hint: "Replace the default logline placeholder so ComicInfo.xml and markdown_script are populated." });
  }
  if (layoutWarnings > 0) {
    advisories.push(`${layoutWarnings} SVG bubble layout warning(s) detected; inspect with studio.episode.preview_svg.`);
    remediation.push({ severity: "advisory", tool: "studio.episode.preview_svg", hint: "Inspect colliding panels and apply each warning's sequential suggestedFix via studio.episode.translate_batch." });
  }

  return {
    locale: loc, panelCount: panels.length, characterCount: chars.length,
    consistencyBps, spatialBps, dialogueBps, layoutBps, weightedOodaBps,
    layoutWarnings, ownerApproved: Boolean(episode.ownerApproved), eligibleToPublish: eligible,
    issues, advisories, remediation
  };
}

export function exportEpisode(episode, format, locale) {
  const fmt = assertEnum(format, EXPORT_FORMATS, "format");
  const loc = locale !== undefined && locale !== ""
    ? assertEnum(locale, STUDIO_LOCALES, "locale")
    : (STUDIO_LOCALES.includes(episode.activeLocale) ? episode.activeLocale : episode.defaultLocale || "vi-VN");
  const panels = episode.panels || [];
  const safeId = slugifyId(episode.episodeId, "episode");

  if (fmt === "comicinfo_xml") {
    const cast = (episode.characters || []).map((c) => c.name).filter(Boolean).join(", ");
    const body = `<?xml version="1.0" encoding="utf-8"?>
<ComicInfo>
  <Series>${escapeXml(episode.seriesTitle || episode.seriesSlug)}</Series>
  <Title>${escapeXml(episode.title)}</Title>
  <Summary>${escapeXml(episode.arc?.logline || "")}</Summary>
  <Genre>${escapeXml(episode.genre || "")}</Genre>
  <LanguageISO>${escapeXml(loc.slice(0, 2))}</LanguageISO>
  <PageCount>${panels.length}</PageCount>
  <Characters>${escapeXml(cast)}</Characters>
  <Notes>Generated by AIKit-WORLD SI Pure-Alien Comic Studio (AlienDB-on-R2)</Notes>
</ComicInfo>\n`;
    return { filename: `${safeId}-ComicInfo.xml`, contentType: "application/xml; charset=utf-8", body };
  }
  if (fmt === "markdown_script") {
    const md = escapeMarkdownText;
    const lines = [
      `# ${md(episode.title)}`,
      "",
      `- **Series:** ${md(episode.seriesTitle || episode.seriesSlug)} (\`${md(episode.seriesSlug)}\`)`,
      `- **Genre:** ${md(episode.genre)}`,
      `- **Locale:** ${md(loc)}`,
      `- **Logline:** ${md(episode.arc?.logline || "")}`,
      "",
      "## Cast",
      ...(episode.characters || []).map((c) => `- **${md(c.name)}** (${md(c.role)}) — \`${safeHex(c.primaryHex)}\` · ${md(c.outfit)}`),
      "",
      "## Panels",
      ...panels.flatMap((p) => {
        const bs = (p.bubbles && p.bubbles[loc]) || [];
        return [
          `### Panel ${Math.trunc(Number(p.panelIndex) || 0)}: ${md(p.title || "")} (\`${md(p.lens)} · ${md(p.camera)}\`)`,
          md(p.description || ""),
          ...bs.map((b) => `- **${md(b.speaker)} [${md(b.style)}]:** ${md(b.text)}${b.sfx ? ` *(SFX: ${md(b.sfx)})*` : ""}`),
          ""
        ];
      })
    ];
    return { filename: `${safeId}-${loc}.md`, contentType: "text/markdown; charset=utf-8", body: lines.join("\n") };
  }
  if (fmt === "otio_9x16") {
    const otio = {
      OTIO_SCHEMA: "Timeline.1",
      name: `${episode.title} (9:16 Teaser)`,
      metadata: { locale: loc, generator: "aikit-world-si-studio", episodeId: safeId },
      tracks: {
        OTIO_SCHEMA: "Stack.1",
        children: [{
          OTIO_SCHEMA: "Track.1",
          kind: "Video",
          name: "Comic Panels",
          children: panels.map((p) => {
            const bs = (p.bubbles && p.bubbles[loc]) || [];
            const speakers = [...new Set(bs.map((b) => String(b.speaker || "").trim()).filter(Boolean))];
            const caption = bs.map((b) => String(b.text || "").trim()).filter(Boolean).join(" ").slice(0, 140);
            return {
              OTIO_SCHEMA: "Clip.1",
              name: `Panel ${p.panelIndex} (${p.lens})`,
              source_range: { OTIO_SCHEMA: "TimeRange.1", start_time: { value: 0, rate: 24 }, duration: { value: 72, rate: 24 } },
              metadata: { camera: p.camera, backend: p.backendSlug, locale: loc, speakers, caption }
            };
          })
        }]
      }
    };
    return { filename: `${safeId}-9x16.otio.json`, contentType: "application/json; charset=utf-8", body: JSON.stringify(otio) };
  }
  if (fmt === "layered_svg_json") {
    const bundle = {
      schema: "aikit.layered-svg.v1",
      episodeId: safeId,
      title: episode.title,
      locale: loc,
      panels: panels.map((p) => ({
        panelIndex: p.panelIndex,
        title: p.title,
        svg: renderPanelSvg(episode, p, loc, { showSafeZones: false }),
        layers: p.layers
      }))
    };
    return { filename: `${safeId}-layered-svg.json`, contentType: "application/json; charset=utf-8", body: JSON.stringify(bundle) };
  }
  if (fmt !== "webtoon_html" && fmt !== "print_html" && fmt !== "comic_dialogue_html") {
    throw httpError(`Unsupported export format: ${fmt}`, 400);
  }
  const isPrint = fmt === "print_html";
  const isDialogueOnly = fmt === "comic_dialogue_html";
  const gutter = Math.max(0, Math.min(64, Math.trunc(Number(episode.layout?.gutterPx ?? 16)) || 0));
  const cols = isPrint ? Math.max(1, Math.min(4, Math.trunc(Number(episode.layout?.columns ?? 2)) || 2)) : 1;
  const maxW = isPrint
    ? Math.max(320, Math.min(2400, Math.trunc(Number(episode.layout?.pageWidth ?? 960)) || 960))
    : Math.max(320, Math.min(1600, Math.trunc(Number(episode.layout?.webtoonWidth ?? 520)) || 520));
  const sharedSky = "#0c1921";
  const sharedLinh = safeHex(episode.characters?.[0]?.primaryHex, "#0f766e");
  const sharedDefsSvg = `<svg width="0" height="0" aria-hidden="true" style="position:absolute">${buildSharedSvgDefs(sharedSky, sharedLinh, "sg")}</svg>`;
  const panelBlocks = panels
    .map((p) => {
      const pSky = safeHex(p.layers?.background?.skyColor, sharedSky).toLowerCase();
      const pChar = episode.characters?.find((c) => c.characterId === p.layers?.character?.characterId) || episode.characters?.[0];
      const pLinh = safeHex(pChar?.primaryHex, sharedLinh).toLowerCase();
      const canShare = pSky === sharedSky && pLinh === sharedLinh.toLowerCase();
      const cap = isDialogueOnly
        ? ""
        : `<figcaption>Panel ${Math.trunc(Number(p.panelIndex) || 0)} &middot; ${escapeXml(p.lens)} ${escapeXml(p.camera)}</figcaption>`;
      return `<figure class="panel">${cap}${renderPanelSvg(episode, p, loc, { showSafeZones: false, dialogueOnly: isDialogueOnly, ...(canShare ? { sharedDefsPrefix: "sg" } : {}) })}</figure>`;
    })
    .join("");
  const arcLine = isPrint && !isDialogueOnly && episode.arc?.logline ? `<p class="arc">${escapeXml(episode.arc.logline)}</p>` : "";
  const modeLabel = isDialogueOnly ? "comic-dialogue" : isPrint ? "print" : "webtoon";
  const html = `<!DOCTYPE html><html lang="${escapeXml(loc.slice(0, 2))}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeXml(episode.title)} (${escapeXml(loc)})</title><style>body{margin:0;font-family:system-ui,sans-serif;background:${isPrint ? "#fff" : "#0b1115"};color:${isPrint ? "#111827" : "#ecf3f6"}}main{max-width:${maxW}px;margin:0 auto;padding:24px 16px}h1{font-size:1.5rem;margin:0 0 6px}.sub{opacity:.72;font-size:.9rem;margin-bottom:20px}.arc{font-size:.92rem;font-style:italic;opacity:.85;margin:0 0 16px}.grid{display:grid;grid-template-columns:repeat(${cols},1fr);gap:${gutter}px}.panel{margin:0;border:1px solid ${isPrint ? "#cbd5e1" : "#243640"};border-radius:8px;padding:8px;background:#081014}figcaption{font-size:11px;color:#94a3b8;margin-bottom:6px;font-family:monospace}@page{margin:12mm}@media print{body{background:#fff;color:#000}.panel{break-inside:avoid}}</style></head><body><main>${sharedDefsSvg}<h1>${escapeXml(episode.title)}</h1><div class="sub">${escapeXml(episode.seriesTitle || episode.seriesSlug)} &middot; ${escapeXml(loc)} &middot; ${panels.length} panels${isDialogueOnly ? " &middot; Dialogue-Only Comic" : ""}</div>${arcLine}<div class="grid">${panelBlocks}</div></main></body></html>`;
  return {
    filename: `${safeId}-${modeLabel}-${loc}.html`,
    contentType: "text/html; charset=utf-8",
    body: html
  };
}

export function searchEpisodeContent(episode, query) {
  const q = String(query ?? "").trim().toLowerCase();
  const hits = [];
  if (!q) return hits;
  if (`${episode.arc?.logline || ""} ${episode.world?.setting || ""}`.toLowerCase().includes(q)) {
    hits.push({ kind: "arc", episodeId: episode.episodeId, text: episode.arc?.logline || episode.world?.setting });
  }
  for (const c of episode.characters || []) {
    if (`${c.name} ${c.role} ${c.outfit} ${c.lore}`.toLowerCase().includes(q)) {
      hits.push({ kind: "character", episodeId: episode.episodeId, id: c.characterId, text: `${c.name} — ${c.role}` });
    }
  }
  for (const p of episode.panels || []) {
    if (`${p.title} ${p.description} ${p.camera} ${p.lens}`.toLowerCase().includes(q)) {
      hits.push({ kind: "panel", episodeId: episode.episodeId, panelIndex: p.panelIndex, text: `Panel ${p.panelIndex}: ${p.title}` });
    }
    for (const [loc, list] of Object.entries(p.bubbles || {})) {
      for (const b of list || []) {
        if (`${b.speaker} ${b.text} ${b.sfx}`.toLowerCase().includes(q)) {
          hits.push({ kind: "bubble", episodeId: episode.episodeId, panelIndex: p.panelIndex, locale: loc, text: `[${loc}] ${b.speaker}: ${b.text}` });
        }
      }
    }
  }
  return hits;
}
