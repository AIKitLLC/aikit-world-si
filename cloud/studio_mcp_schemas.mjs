/**
 * Declarative tool catalog (27 stateless MCP 2026-07-28 tools) with crisp descriptions,
 * per-property descriptions/constraints/enums, accurate annotations, and outputSchema.
 */

import {
  BUBBLE_STYLES, EXPORT_FORMATS, FX_TYPES, LAYOUT_MODES, POSE_TYPES,
  PROP_TYPES, RENDER_BACKENDS, SECURITY_TIERS, STUDIO_LOCALES
} from "./studio_validators.mjs";

const EP_ID_PROP = { type: "string", description: "Episode slug ID.", minLength: 1, maxLength: 96 };
const PANEL_IDX_PROP = { type: "integer", minimum: 1, maximum: 24, description: "Panel 1..24." };
const STEP_PROP = { type: "integer", minimum: 1, maximum: 7, description: "Step 1..7." };
const LOCALE_PROP = { type: "string", enum: STUDIO_LOCALES, description: "Locale branch." };

const READ_ANN = Object.freeze({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
const WRITE_ANN = Object.freeze({ readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false });
const CREATE_ANN = Object.freeze({ readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false });
const DELETE_ANN = Object.freeze({ readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false });

export const MCP_TOOLS = Object.freeze([
  {
    name: "studio.projects.list",
    title: "List Comic Episodes",
    description: "List all comic series and episodes persisted in Cloudflare R2 with LWW timestamps and summary counts.",
    annotations: READ_ANN,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    outputSchema: { type: "object", properties: { episodes: { type: "array" }, count: { type: "integer" } }, required: ["episodes", "count"] }
  },
  {
    name: "studio.episode.create",
    title: "Create Comic Episode",
    description: "Create a blank comic episode or clone the Cyber-Lotus Ep.01 starter template in R2.",
    annotations: CREATE_ANN,
    inputSchema: {
      type: "object",
      properties: {
        episodeId: { ...EP_ID_PROP, description: "Optional explicit episode slug ID." },
        seriesSlug: { type: "string", description: "Series slug ID (max 96 chars).", maxLength: 96 },
        title: { type: "string", description: "Human-readable episode title.", maxLength: 160 },
        genre: { type: "string", description: "Genre or visual style tag.", maxLength: 80 },
        locale: LOCALE_PROP,
        securityTier: { type: "string", enum: SECURITY_TIERS, description: "Compute/data privacy tier." },
        panelCount: { type: "integer", minimum: 1, maximum: 24, description: "Initial panel count (1..24)." },
        template: { type: "string", enum: ["blank", "cyber-lotus"], description: "Starter template to instantiate." },
        summaryOnly: { type: "boolean", description: "Return compact summary (<1.5KB) instead of full panels/bubbles." }
      }
    },
    outputSchema: { type: "object", properties: { episode: { type: "object" } }, required: ["episode"] }
  },
  {
    name: "studio.episode.get",
    title: "Get Comic Episode",
    description: "Fetch episode state (bible, cast, arc, layout, stages, panels, bubbles, LWW). Tip: pass compact:true + fields:['episode.arc','episode.panels'] to save tokens.",
    annotations: READ_ANN,
    inputSchema: { type: "object", required: ["episodeId"], properties: { episodeId: EP_ID_PROP, summaryOnly: { type: "boolean", description: "Return compact summary (<1.5KB) instead of full panels/bubbles." } } },
    outputSchema: { type: "object", properties: { episode: { type: "object" } }, required: ["episode"] }
  },
  {
    name: "studio.episode.delete",
    title: "Delete Comic Episode",
    description: "Permanently delete an episode from R2. Hard-requires confirm=true.",
    annotations: DELETE_ANN,
    inputSchema: {
      type: "object",
      required: ["episodeId", "confirm"],
      properties: {
        episodeId: EP_ID_PROP,
        confirm: { type: "boolean", description: "Must be true to execute destructive deletion." }
      }
    },
    outputSchema: { type: "object", properties: { deleted: { type: "boolean" }, episodeId: { type: "string" } }, required: ["deleted", "episodeId"] }
  },
  {
    name: "studio.bible.upsert",
    title: "Upsert World & Character Bible",
    description: "Update Step-1 world setting/lighting/palette and Character Bible IP anchors (#RRGGBB strictly validated).",
    annotations: WRITE_ANN,
    inputSchema: {
      type: "object",
      required: ["episodeId"],
      properties: {
        episodeId: EP_ID_PROP,
        world: {
          type: "object",
          description: "Partial world patch (setting, lighting, artStyle, palette of #RRGGBB).",
          properties: {
            setting: { type: "string", maxLength: 600 },
            lighting: { type: "string", maxLength: 300 },
            artStyle: { type: "string", maxLength: 180 },
            palette: { type: "array", items: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" }, maxItems: 8 }
          }
        },
        characters: {
          type: "array",
          maxItems: 24,
          description: "Full validated character array (each requires valid #RRGGBB primaryHex).",
          items: {
            type: "object",
            required: ["primaryHex"],
            properties: {
              characterId: { type: "string" },
              name: { type: "string", maxLength: 80 },
              role: { type: "string", maxLength: 80 },
              primaryHex: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
              secondaryHex: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
              outfit: { type: "string", maxLength: 240 },
              voiceAnchor: { type: "string", maxLength: 180 },
              lore: { type: "string", maxLength: 600 }
            }
          }
        }
      }
    },
    outputSchema: { type: "object", properties: { episodeId: { type: "string" }, characterCount: { type: "integer" }, lww: { type: "object" } } }
  },
  {
    name: "studio.character.delete",
    title: "Delete Character Entry",
    description: "Remove one character by explicit characterId without altering sibling characters.",
    annotations: DELETE_ANN,
    inputSchema: {
      type: "object",
      required: ["episodeId", "characterId"],
      properties: {
        episodeId: EP_ID_PROP,
        characterId: { type: "string", description: "Explicit characterId to remove." }
      }
    },
    outputSchema: { type: "object", properties: { deleted: { type: "boolean" }, characterId: { type: "string" }, characterCount: { type: "integer" }, warning: { type: "string" } } }
  },
  {
    name: "studio.arc.upsert",
    title: "Upsert Story Arc & Logline",
    description: "Update Step-2 story arc (logline, act1/2/3, cliffhanger, tensionCurve 0..100). Immediately updates ComicInfo.xml & markdown_script.",
    annotations: WRITE_ANN,
    inputSchema: {
      type: "object",
      required: ["episodeId"],
      properties: {
        episodeId: EP_ID_PROP,
        logline: { type: "string", maxLength: 400, description: "One-sentence episode conflict summary." },
        act1: { type: "string", maxLength: 400, description: "Setup and inciting event." },
        act2: { type: "string", maxLength: 400, description: "Escalation and turning point." },
        act3: { type: "string", maxLength: 400, description: "Climax and resolution." },
        cliffhanger: { type: "string", maxLength: 300, description: "Closing hook question." },
        tensionCurve: { type: "array", items: { type: "integer", minimum: 0, maximum: 100 }, maxItems: 24, description: "Per-panel tension values 0..100." }
      }
    },
    outputSchema: { type: "object", properties: { episodeId: { type: "string" }, arc: { type: "object" }, lww: { type: "object" } } }
  },
  {
    name: "studio.layout.upsert",
    title: "Upsert Episode Layout Config",
    description: "Update Step-4 layout settings (mode, gutterPx, columns, pageWidth, webtoonWidth, showSafeZones).",
    annotations: WRITE_ANN,
    inputSchema: {
      type: "object",
      required: ["episodeId"],
      properties: {
        episodeId: EP_ID_PROP,
        mode: { type: "string", enum: LAYOUT_MODES, description: "Reading layout mode." },
        gutterPx: { type: "integer", minimum: 0, maximum: 64, description: "Spacing between panels in px." },
        columns: { type: "integer", minimum: 1, maximum: 4, description: "Grid column count for print export." },
        pageWidth: { type: "integer", minimum: 320, maximum: 2400, description: "Print page max width in px." },
        webtoonWidth: { type: "integer", minimum: 320, maximum: 1600, description: "Webtoon vertical strip width in px." },
        showSafeZones: { type: "boolean", description: "Overlay top bubble & bottom-right SFX safe zones in previews." }
      }
    },
    outputSchema: { type: "object", properties: { episodeId: { type: "string" }, layout: { type: "object" }, lww: { type: "object" } } }
  },
  {
    name: "studio.stage.option.upsert",
    title: "Add/Update Multi-Option Branch",
    description: "Create or update a non-destructive OptionCandidate (A/B/C/...) on Step 1..7 without overwriting siblings.",
    annotations: WRITE_ANN,
    inputSchema: {
      type: "object",
      required: ["episodeId", "step", "optionId", "summary"],
      properties: {
        episodeId: EP_ID_PROP,
        step: STEP_PROP,
        optionId: { type: "string", maxLength: 64, description: "Unique option identifier on this step." },
        label: { type: "string", maxLength: 64, description: "Display label (e.g., Option B)." },
        summary: { type: "string", maxLength: 400, description: "Short creative direction summary." },
        qualityBps: { type: "integer", minimum: 0, maximum: 10000, description: "Estimated quality score in basis points." },
        autoSelect: { type: "boolean", description: "Immediately select this option after saving." }
      }
    },
    outputSchema: { type: "object", properties: { step: { type: "integer" }, optionCount: { type: "integer" }, selectedOptionId: { type: "string" } } }
  },
  {
    name: "studio.stage.option.select",
    title: "Switch Active Option (O(1))",
    description: "Switch selectedOptionId at Step 1..7 using Pure-Alien WASM stale bitmask propagation while preserving sibling branches.",
    annotations: WRITE_ANN,
    inputSchema: {
      type: "object",
      required: ["episodeId", "step", "optionId"],
      properties: { episodeId: EP_ID_PROP, step: STEP_PROP, optionId: { type: "string", maxLength: 64, description: "Existing optionId to activate." } }
    },
    outputSchema: { type: "object", properties: { step: { type: "integer" }, selectedOptionId: { type: "string" }, impactedSteps: { type: "array" } } }
  },
  {
    name: "studio.stage.reconcile",
    title: "Reconcile Stale Downstream Stage",
    description: "Resolve an upstream_changed stage using keep_current, selective_resync, or branch_new_candidate.",
    annotations: WRITE_ANN,
    inputSchema: {
      type: "object",
      required: ["episodeId", "step", "action"],
      properties: {
        episodeId: EP_ID_PROP,
        step: STEP_PROP,
        action: { type: "string", enum: ["keep_current", "selective_resync", "branch_new_candidate"], description: "Reconciliation strategy." }
      }
    },
    outputSchema: { type: "object", properties: { step: { type: "integer" }, status: { type: "string" } } }
  },
  {
    name: "studio.panel.upsert",
    title: "Create/Surgically Update Panel",
    description: "Update 1 panel & any layer subset without touching siblings. Tip: prefer studio.panel.batch_upsert for 2+ panels.",
    annotations: WRITE_ANN,
    inputSchema: {
      type: "object",
      required: ["episodeId", "panelIndex"],
      properties: {
        episodeId: EP_ID_PROP,
        panelIndex: PANEL_IDX_PROP,
        title: { type: "string", maxLength: 120 },
        camera: { type: "string", maxLength: 64 },
        lens: { type: "string", maxLength: 32 },
        description: { type: "string", maxLength: 800 },
        blocking: { type: "string", maxLength: 240 },
        innerMonologue: { type: "string", maxLength: 400 },
        backendSlug: { type: "string", enum: RENDER_BACKENDS },
        consistencyBps: { type: "integer", minimum: 0, maximum: 10000 },
        layers: {
          type: "object",
          description: `Partial layer patch. Allowed poses: [${POSE_TYPES.join(", ")}], props: [${PROP_TYPES.join(", ")}], fx: [${FX_TYPES.join(", ")}].`
        }
      }
    },
    outputSchema: { type: "object", properties: { panelIndex: { type: "integer" }, panelCount: { type: "integer" } } }
  },
  {
    name: "studio.panel.batch_upsert",
    title: "Atomic Batch Panel Upsert",
    description: "Atomically create or surgically update 1..24 panels in a single MCP round-trip (validates all before saving; preserves untouched layers & bubbles).",
    annotations: WRITE_ANN,
    inputSchema: {
      type: "object",
      required: ["episodeId", "panels"],
      properties: {
        episodeId: EP_ID_PROP,
        panels: {
          type: "array",
          minItems: 1,
          maxItems: 24,
          description: "Array of panel patches each containing panelIndex (1..24).",
          items: { type: "object", required: ["panelIndex"] }
        }
      }
    },
    outputSchema: { type: "object", properties: { updatedPanels: { type: "array" }, panelCount: { type: "integer" }, lww: { type: "object" } } }
  },
  {
    name: "studio.bubble.upsert",
    title: "Upsert Vector Speech Bubble",
    description: "Add/update 1 speech bubble & SFX (360x220 clamped). Tip: prefer studio.episode.translate_batch for 2+ bubbles or locales.",
    annotations: WRITE_ANN,
    inputSchema: {
      type: "object",
      required: ["episodeId", "panelIndex", "locale", "text"],
      properties: {
        episodeId: EP_ID_PROP,
        panelIndex: PANEL_IDX_PROP,
        locale: LOCALE_PROP,
        bubbleId: { type: "string", description: "Explicit bubbleId to update; auto-generated if omitted." },
        speaker: { type: "string", maxLength: 40 },
        style: { type: "string", enum: BUBBLE_STYLES },
        text: { type: "string", maxLength: 2000, description: "Dialogue text (wrapped to max 4 lines at 14.5px spacing)." },
        sfx: { type: "string", maxLength: 32, description: "Optional bottom-right SFX badge (<= 14 visible chars)." },
        x: { type: "number", description: "Left coordinate (clamped 6..228 inside 360x220 viewBox)." },
        y: { type: "number", description: "Top coordinate (clamped 6..166; recommended 10..74)." },
        width: { type: "number", description: "Bubble width (clamped 120..348-x)." },
        readingOrder: { type: "integer", minimum: 1, maximum: 32 }
      }
    },
    outputSchema: { type: "object", properties: { panelIndex: { type: "integer" }, locale: { type: "string" }, bubbleId: { type: "string" }, bubbleCount: { type: "integer" }, clamped: { type: "boolean" } } }
  },
  {
    name: "studio.bubble.delete",
    title: "Delete Speech Bubble",
    description: "Remove one bubble by explicit (episodeId, panelIndex, locale, bubbleId) without touching sibling bubbles or locales.",
    annotations: DELETE_ANN,
    inputSchema: {
      type: "object",
      required: ["episodeId", "panelIndex", "locale", "bubbleId"],
      properties: {
        episodeId: EP_ID_PROP,
        panelIndex: PANEL_IDX_PROP,
        locale: LOCALE_PROP,
        bubbleId: { type: "string", description: "Explicit bubbleId to delete." }
      }
    },
    outputSchema: { type: "object", properties: { deleted: { type: "boolean" }, bubbleId: { type: "string" }, bubbleCount: { type: "integer" } } }
  },
  {
    name: "studio.episode.translate_batch",
    title: "Atomic Batch Multi-Locale Translation",
    description: "Atomically upsert speech bubbles across multiple panels and locales in 1 MCP round-trip without touching artwork layers.",
    annotations: WRITE_ANN,
    inputSchema: {
      type: "object",
      required: ["episodeId", "entries"],
      properties: {
        episodeId: EP_ID_PROP,
        entries: {
          type: "array",
          minItems: 1,
          maxItems: 96,
          description: "Array of bubble translations ({panelIndex, locale, text, bubbleId?, speaker?, style?, sfx?, x?, y?, width?, readingOrder?}).",
          items: { type: "object", required: ["panelIndex", "locale", "text"] }
        }
      }
    },
    outputSchema: { type: "object", properties: { updatedCount: { type: "integer" }, touchedPanels: { type: "array" }, touchedLocales: { type: "array" }, lww: { type: "object" } } }
  },
  {
    name: "studio.episode.preview_svg",
    title: "Preview Panel SVG & Bounds",
    description: "Render an XSS-safe 360x220 SVG preview for 1 panel with exact bubble/SFX/head bounding boxes and collision warnings.",
    annotations: READ_ANN,
    inputSchema: {
      type: "object",
      required: ["episodeId", "panelIndex"],
      properties: {
        episodeId: EP_ID_PROP,
        panelIndex: PANEL_IDX_PROP,
        locale: LOCALE_PROP,
        showSafeZones: { type: "boolean", description: "Overlay dashed top-bubble and bottom-right SFX safe zones (default true)." }
      }
    },
    outputSchema: {
      type: "object",
      properties: {
        svg: { type: "string" },
        bubbles: { type: "array" },
        sfxBox: { type: "object" },
        headZones: { type: "array" },
        warnings: { type: "array" },
        warningCount: { type: "integer" },
        ok: { type: "boolean" }
      }
    }
  },
  {
    name: "studio.qc.evaluate",
    title: "Evaluate Continuity QC (WASM)",
    description: "Run 4-axis Continuity QC in 0-import Pure-Alien WASM; returns weightedOodaBps, issues, advisories, and actionable remediation[{severity,tool,hint}].",
    annotations: READ_ANN,
    inputSchema: { type: "object", required: ["episodeId"], properties: { episodeId: EP_ID_PROP, summaryOnly: { type: "boolean", description: "Return compact summary (<1.5KB) instead of full panels/bubbles." } } },
    outputSchema: { type: "object", properties: { weightedOodaBps: { type: "integer" }, layoutWarnings: { type: "integer" }, eligibleToPublish: { type: "boolean" }, issues: { type: "array" }, advisories: { type: "array" }, remediation: { type: "array" } } }
  },
  {
    name: "studio.episode.export",
    title: "Export Episode Bundle",
    description: "Render webtoon_html, print_html, layered_svg_json, comicinfo_xml, otio_9x16, or markdown_script. Tip: use compact:true to halve wire bytes.",
    annotations: READ_ANN,
    inputSchema: {
      type: "object",
      required: ["episodeId", "format"],
      properties: {
        episodeId: EP_ID_PROP,
        format: { type: "string", enum: EXPORT_FORMATS, description: "Export deliverable format." },
        locale: LOCALE_PROP
      }
    },
    outputSchema: { type: "object", properties: { filename: { type: "string" }, contentType: { type: "string" }, body: { type: "string" } }, required: ["filename", "contentType", "body"] }
  },
  {
    name: "studio.episode.publish",
    title: "Publish Verified Release",
    description: "Publish an episode release snapshot to R2 behind L0 Owner approval and L4 OODA >= 8400 bps WASM gates (emits calc_receipt_v2).",
    annotations: WRITE_ANN,
    inputSchema: {
      type: "object",
      required: ["episodeId"],
      properties: {
        episodeId: EP_ID_PROP,
        ownerApproved: { type: "boolean", description: "Explicit Owner Approval Hard Gate flag." },
        note: { type: "string", maxLength: 280, description: "Optional release note." }
      }
    },
    outputSchema: { type: "object", properties: { published: { type: "boolean" }, idempotentReplay: { type: "boolean" }, release: { type: "object" }, qc: { type: "object" } } }
  },
  {
    name: "comic.search",
    title: "Search Studio Content",
    description: "Search arc loglines, characters, panel descriptions, speech bubbles, and SFX across one or all episodes.",
    annotations: READ_ANN,
    inputSchema: {
      type: "object",
      required: ["query"],
      properties: {
        query: { type: "string", maxLength: 160, description: "Case-insensitive search query." },
        episodeId: { ...EP_ID_PROP, description: "Optional episode filter." }
      }
    },
    outputSchema: { type: "object", properties: { hits: { type: "array" }, count: { type: "integer" } }, required: ["hits", "count"] }
  },
  {
    name: "aliendb.r2.snapshot",
    title: "Verify AlienDB ADBW on R2",
    description: "Cold-replay verify AlienDB ADBW v3 checkpoints & CRC32C checksums on R2; returns initialized manifests & init hint if absent.",
    annotations: READ_ANN,
    inputSchema: {
      type: "object",
      properties: {
        series: { type: "string", description: "Series slug (default cyber-lotus)." },
        episode: { type: "string", description: "Episode slug (default ep01)." }
      }
    },
    outputSchema: { type: "object", properties: { found: { type: "boolean" }, valid: { type: "boolean" }, status: { type: "string" }, recovered_rows_gen2_checkpoint: { type: "integer" }, availableManifests: { type: "array" }, hint: { type: "string" } } }
  },
  {
    name: "aliendb.lww.sync",
    title: "3-Tier LWW Sync (RAM + Local + R2)",
    description: "Run deterministic 60-bit HLC Last-Write-Wins convergence across In-Memory, LocalStorage, and Server R2 via Pure-Alien WASM.",
    annotations: WRITE_ANN,
    inputSchema: {
      type: "object",
      properties: {
        seriesSlug: { type: "string", description: "Series slug (default cyber-lotus)." },
        episodeId: { type: "string", description: "Episode slug (default ep01)." },
        nowMs: { type: "integer", minimum: 0, description: "Optional reference epoch ms." },
        inMemory: { type: "object", description: "Optional client RAM replica {write_ms, hlc_counter, adbw_base64}." },
        localStorage: { type: "object", description: "Optional browser LocalStorage replica {write_ms, hlc_counter, adbw_base64}." }
      }
    },
    outputSchema: { type: "object", properties: { action: { type: "string" }, outcome: { type: "object" } } }
  },
  {
    name: "stage3d.pose14.solve",
    title: "Solve 14-Bone Pose Track",
    description: "Zero-GPU 14-bone pose & secondary-motion solver (ROM clamps, 2-bone IK foot pinning, counter-rotation, pendulum prop lag, 4-check audit & .pipe; #8033). Pass summaryOnly:true for compact digest.",
    annotations: READ_ANN,
    inputSchema: {
      type: "object",
      properties: {
        preset: { type: "string", enum: ["walk_cycle", "lantern_swing", "front_kick_impact", "idle_breathe"] },
        scale: { type: "number", minimum: 0.4, maximum: 2.5 },
        fps: { type: "integer", minimum: 1, maximum: 60 },
        duration_s: { type: "number", minimum: 0.1, maximum: 12 },
        frameCount: { type: "integer", minimum: 4, maximum: 360 },
        prop_length_m: { type: "number", minimum: 0.1, maximum: 2.5 },
        impact_t_s: { type: "number", minimum: 0 },
        loop: { type: "boolean" },
        include_pipe: { type: "boolean" },
        summaryOnly: { type: "boolean" }
      }
    },
    outputSchema: {
      type: "object",
      properties: { schema: { type: "string" }, preset: { type: "string" }, fps: { type: "integer" }, frameCount: { type: "integer" }, impact_frame: { type: "integer" }, prop_peak_lag_frames: { type: "integer" }, audit: { type: "object" }, pipe_snippets: { type: "array" }, digestSha256: { type: "string" }, wasm_sha256: { type: "string" }, receipt_hash: { type: "string" }, corePrinciples: { type: "object" } },
      required: ["schema", "preset", "fps", "frameCount", "audit", "digestSha256", "corePrinciples"]
    }
  },
  {
    name: "stage3d.springpolicy.compile",
    title: "Compile Spring Policy",
    description: "Compile 1..16 keyframes + <=32-node spring chain into <=1024 B SP1 envelope & energy-bounded sim (#8033).",
    annotations: READ_ANN,
    inputSchema: {
      type: "object",
      properties: {
        keyframes: { type: "array", maxItems: 16 },
        nodeCount: { type: "integer", minimum: 1, maximum: 32 },
        frameCount: { type: "integer", minimum: 1, maximum: 600 },
        params: { type: "object" },
        includeTrajectory: { type: "boolean" },
        summaryOnly: { type: "boolean" }
      }
    },
    outputSchema: {
      type: "object",
      properties: { valid: { type: "boolean" }, policy_envelope: { type: "string" }, policy_bytes: { type: "integer" }, checksum_u32: { type: "integer" }, energy_bounded: { type: "boolean" }, wasm_sha256: { type: "string" }, receipt_hash: { type: "string" } },
      required: ["valid", "policy_envelope", "policy_bytes", "checksum_u32", "energy_bounded"]
    }
  },
  {
    name: "stage3d.hybridbridge.verify",
    title: "Verify Hybrid Asset",
    description: "Fail-closed 3-layer verifier for ComfyUI/Runway/Meshy/BlenderMCP assets: SHA-256, MIME/magic-hex, SSRF, path/leak & DoS caps (#8033).",
    annotations: READ_ANN,
    inputSchema: {
      type: "object",
      required: ["provider", "uri", "sha256", "mime_type", "magic_hex", "byte_size", "license_tag"],
      properties: {
        provider: { type: "string", enum: ["comfyui", "runway", "meshy", "blender_mcp", "custom_signed"] },
        uri: { type: "string", maxLength: 512 },
        sha256: { type: "string", minLength: 64, maxLength: 64 },
        mime_type: { type: "string", enum: ["image/png", "image/jpeg", "image/webp", "model/gltf-binary", "video/mp4"] },
        magic_hex: { type: "string", minLength: 6, maxLength: 64 },
        byte_size: { type: "integer", minimum: 1, maximum: 67108864 },
        width: { type: "integer", minimum: 0, maximum: 4096 },
        height: { type: "integer", minimum: 0, maximum: 4096 },
        triangle_count: { type: "integer", minimum: 0, maximum: 250000 },
        license_tag: { type: "string", minLength: 1, maxLength: 64 },
        note: { type: "string", maxLength: 240 }
      }
    },
    outputSchema: {
      type: "object",
      properties: { ok: { type: "boolean" }, errorCode: { type: "string" }, providerId: { type: "integer" }, riskFlags: { type: "integer" }, wasm_sha256: { type: "string" }, receipt_hash: { type: "string" } },
      required: ["ok", "errorCode", "providerId", "riskFlags"]
    }
  },
  {
    name: "stage3d.swept120.simulate",
    title: "Swept-120Hz Physics",
    description: "0-import WASM fixed-120Hz swept TOI physics & ghost replay (0 tunneling, debounce, EK1 receipt; #75/#8033).",
    annotations: READ_ANN,
    inputSchema: {
      type: "object",
      properties: {
        seed: { type: "integer", minimum: 0, maximum: 4294967295 },
        ticks: { type: "integer", minimum: 1, maximum: 1200 },
        dt_us: { type: "integer", minimum: 1000, maximum: 16667 },
        substeps: { type: "integer", minimum: 1, maximum: 8 },
        body: { type: "object" },
        obstacles: { type: "array", maxItems: 64 },
        impulses: { type: "array", maxItems: 64 },
        includeTrajectory: { type: "boolean" },
        summaryOnly: { type: "boolean" }
      }
    },
    outputSchema: {
      type: "object",
      properties: { valid: { type: "boolean" }, ticks_run: { type: "integer" }, hits_count: { type: "integer" }, damage_events: { type: "integer" }, trajectory_receipt_u32: { type: "integer" }, wasm_sha256: { type: "string" }, receipt_hash: { type: "string" } },
      required: ["valid", "ticks_run", "hits_count", "wasm_sha256", "receipt_hash"]
    }
  }
]);
