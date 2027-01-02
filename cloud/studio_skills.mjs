/**
 * Cloudflare R2-backed Production Skills Library for AIKit Comic Studio.
 * Stores versioned, step-scoped system directives, rubrics, constraints, and
 * output contracts at `studio/admin-skills.json` (zero secret keys persisted).
 */

import { httpError, sanitizeObject, stripBidiAndControls } from "./studio_validators.mjs";

export const ADMIN_SKILLS_KEY = "studio/admin-skills.json";
const MAX_SKILLS = 32;
const ALLOWED_CATEGORIES = new Set([
  "worldbuilding",
  "governance",
  "narrative",
  "cinematography",
  "dialogue",
  "spatial-3d",
  "art-direction",
  "localization",
  "qc-audit"
]);
const SECRET_KEYS = new Set([
  "apikey", "api_key", "byokey", "byo_key", "secret", "token", "password", "authorization", "privatekey", "private_key"
]);

function cleanStr(raw, maxLen, fallback = "") {
  if (raw === undefined || raw === null) return fallback;
  return stripBidiAndControls(String(raw)).trim().slice(0, maxLen);
}

function cleanSlug(raw, fallback) {
  const s = cleanStr(raw, 64, fallback)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");
  return s || fallback;
}

function cleanStringArray(raw, maxItems, maxItemLen, fallback = []) {
  if (!Array.isArray(raw)) return [...fallback];
  return raw
    .slice(0, maxItems)
    .map((item) => cleanStr(item, maxItemLen, ""))
    .filter(Boolean);
}

function cleanSteps(raw, fallback = [1]) {
  if (!Array.isArray(raw)) return [...fallback];
  const unique = new Set();
  for (const v of raw) {
    const n = Math.trunc(Number(v));
    if (Number.isInteger(n) && n >= 1 && n <= 7) unique.add(n);
  }
  return unique.size > 0 ? [...unique].sort((a, b) => a - b) : [...fallback];
}

function clampInt(raw, min, max, fallback) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function stripSecretsDeep(value) {
  if (Array.isArray(value)) return value.map(stripSecretsDeep);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SECRET_KEYS.has(k.toLowerCase())) continue;
    out[k] = stripSecretsDeep(v);
  }
  return out;
}

export function createDefaultSkills() {
  return [
    {
      id: "comic-world-bible-architect",
      name: "Comic World & Bible Architect",
      category: "worldbuilding",
      version: "1.0.0",
      steps: [1],
      enabled: true,
      priority: 95,
      description: "Builds coherent settings, distinct character silhouettes, #RRGGBB color anchors, voice anchors, and lore hooks.",
      systemDirectives: "Design an original, cohesive comic universe with clear architectural era, lighting contrast, and cast dynamics. Assign each character a distinct silhouette, strict #RRGGBB primary/secondary color anchor, repeatable outfit motif, crisp voice anchor, and unresolved lore hook.",
      rubric: [
        "Every character carries distinct #RRGGBB primaryHex and secondaryHex color anchors.",
        "World palette contains at least 4 complementary #RRGGBB swatches matching mood and lighting.",
        "Silhouettes and outfits read clearly even in small mobile webtoon thumbnails.",
        "Each character has a recognizable voiceAnchor and conflict-driving lore hook."
      ],
      constraints: [
        "Never leave placeholder descriptions or duplicate character names.",
        "Use strict #RRGGBB hex codes only; no CSS color names or alpha channels.",
        "Avoid derivative franchise tropes or named copyrighted characters."
      ],
      outputFormat: "JSON object { setting, lighting, artStyle, palette: ['#RRGGBB'], characters: [{ characterId, name, role, primaryHex, secondaryHex, outfit, voiceAnchor, lore }] }",
    },
    {
      id: "originality-6gram-guard",
      name: "Originality & 6-Gram Guard",
      category: "governance",
      version: "1.0.0",
      steps: [1, 2, 7],
      enabled: true,
      priority: 100,
      description: "Enforces anti-plagiarism, zero 6-gram copy overlap, and transformative storytelling standards across bible, arc, and publish gates.",
      systemDirectives: "Audit concepts, loglines, character backstories, and dialogue to guarantee transformative originality. Eliminate verbatim cliché sequences, copied idioms, or repeated 6-word n-grams across panels, arcs, or external IP references.",
      rubric: [
        "Zero verbatim 6-gram overlap with known copyrighted works or internal panel recycling.",
        "Premise introduces at least one fresh tension axis, setting twist, or moral dilemma.",
        "Character motivations stem from specific world rules rather than generic templates."
      ],
      constraints: [
        "Block publish recommendations if any copied 6-gram cluster is detected.",
        "Do not reuse boilerplate loglines or copy-pasted panel dialogue across scenes.",
        "Preserve creator attribution and provenance notes in release metadata."
      ],
      outputFormat: "JSON object { originalityPass: boolean, flaggedNgrams: string[], riskLevel: 'low'|'medium'|'high', rewriteNotes: string[] }",
    },
    {
      id: "three-act-tension-planner",
      name: "Three-Act Tension Planner",
      category: "narrative",
      version: "1.0.0",
      steps: [2],
      enabled: true,
      priority: 92,
      description: "Architects escalating 3-act tension curves, sharp cliffhanger pacing, and meaningfully differentiated A/B/C story branches.",
      systemDirectives: "Structure the episode around a crisp 3-act spine: Act 1 inciting signal, Act 2 escalating cost and reversal, Act 3 climax plus irresistible cliffhanger. Produce 3 distinct branching options (A, B, C) with divergent stakes, risks, and emotional payoffs.",
      rubric: [
        "Logline states protagonist, immediate obstacle, and concrete stakes in one sentence.",
        "Tension curve climbs meaningfully across acts with peak intensity in the final third.",
        "Options A, B, and C differ in objective and risk profile rather than wording alone.",
        "Cliffhanger leaves an urgent unanswered question tied directly to the final panel."
      ],
      constraints: [
        "Do not flatten the tension curve into uniform or monotonically falling values.",
        "Keep logline under 240 characters for clean ComicInfo.xml and teaser metadata.",
        "Never leave cliffhanger or act summaries as generic placeholders."
      ],
      outputFormat: "JSON object { logline, act1, act2, act3, cliffhanger, tensionCurve: number[], branches: [{ optionId, label, summary, stakes }] }",
    },
    {
      id: "cinematic-camera-director",
      name: "Cinematic Camera Director",
      category: "cinematography",
      version: "1.0.0",
      steps: [3, 4],
      enabled: true,
      priority: 88,
      description: "Directs focal length progression (18mm–85mm), shot variety, eye-line continuity, and inner monologue pacing.",
      systemDirectives: "Sequence camera lenses deliberately from establishing wide shots (18mm–24mm) to medium story beats (35mm–50mm) and intimate reaction close-ups (85mm). Maintain 180-degree eye-line continuity, clear foreground/midground/background depth, and rhythmic breathing room for inner monologue.",
      rubric: [
        "No more than two consecutive panels share the exact same lens and camera angle.",
        "Establishing panel clearly anchors spatial geography before cutting tighter.",
        "Blocking notes specify actor screen-left/right placement and gaze direction.",
        "Inner monologue appears selectively to amplify subtext, never redundantly."
      ],
      constraints: [
        "Stay within standard cinematic lens steps: 18mm, 24mm, 28mm, 35mm, 50mm, 85mm.",
        "Do not cross the 180-degree axis without an explicit neutral transition shot.",
        "Keep panel descriptions actionable and concrete (at least 16 characters)."
      ],
      outputFormat: "JSON array [{ panelIndex, camera, lens, blocking, innerMonologue, continuityNote }]",
    },
    {
      id: "dllm-surgical-infill",
      name: "dLLM Surgical Infill",
      category: "dialogue",
      version: "1.0.0",
      steps: [3],
      enabled: true,
      priority: 90,
      description: "Performs prefix/suffix-locked block-diffusion infilling for crisp turn-taking comic dialogue with zero filler prose.",
      systemDirectives: "Respect locked prefix and suffix dialogue context verbatim when infilling missing middle beats. Write lean, punchy spoken lines that preserve character voiceAnchor, alternate speaker momentum, and fit comfortably inside comic speech bubbles.",
      rubric: [
        "Infilled beat bridges preceding and succeeding panels without tonal drift.",
        "Lines read naturally aloud with distinct speaker cadence and zero exposition bloat.",
        "Average bubble stays under 18 words for crisp readability inside 360x220 panels."
      ],
      constraints: [
        "Never alter locked prefix/suffix boundary lines or character IDs.",
        "Zero narrator filler prose when action or expression conveys the beat.",
        "Preserve strict readingOrder sequencing for multi-bubble panels."
      ],
      outputFormat: "JSON object { panelIndex, lockedPrefix, infilledBeats: [{ speaker, style, text, sfx }], lockedSuffix }",
    },
    {
      id: "bob-alien-3d-blocking",
      name: "bob-alien 3D Blocking",
      category: "spatial-3d",
      version: "1.0.0",
      steps: [4],
      enabled: true,
      priority: 86,
      description: "Defines spatial staging, camera yaw/distance/FOV, and key/rim lighting parameters compatible with bob-alien camera-blocking schema.",
      systemDirectives: "Translate panel choreography into explicit 3D blocking metadata: actor anchor coordinates, camera yaw/pitch/distance/FOV, prop occluders, and two-point key/rim lighting aligned with world mood. Reserve clean negative space in the upper frame for speech bubbles.",
      rubric: [
        "Camera yaw, distance, and FOV match the scripted focal length (18mm–85mm).",
        "Key and rim light colors reinforce world palette contrast and silhouette separation.",
        "Bubble safe zone (top strip) and bottom-right SFX box remain unobstructed."
      ],
      constraints: [
        "Conform strictly to bob-alien.camera-blocking.v1 numeric bounds.",
        "Never place character heads directly inside reserved bubble or SFX safe rects.",
        "Maintain consistent actor scale across consecutive panels in the same scene."
      ],
      outputFormat: "JSON object { schema: 'bob-alien.camera-blocking.v1', panelIndex, camera: { yawDeg, pitchDeg, distanceM, fovDeg }, lights: { keyHex, rimHex, ratio }, actors: [] }",
    },
    {
      id: "liteca-dit-art-director",
      name: "LiteCa DiT Art Director",
      category: "art-direction",
      version: "1.0.0",
      steps: [5],
      enabled: true,
      priority: 91,
      description: "Orchestrates 4-layer decomposition (bg/char/prop/fx), palette LUT cohesion, zero baked text, and Flux/Qwen/LiteCa prompt craft.",
      systemDirectives: "Decompose every panel into four clean, independently editable layers: background, character, prop, and fx. Craft crisp diffusion prompts tuned for LiteCa-DiT, Flux.1, or Qwen-Image-Layered with consistent LUT mood, strong foreground separation, and explicit character hex anchors.",
      rubric: [
        "All four layers (background, character, prop, fx) are present, visible, and annotated.",
        "Prompt style, lighting, and LUT keywords stay cohesive across the entire episode.",
        "Zero speech bubbles, captions, watermarks, or baked typography inside artwork prompts."
      ],
      constraints: [
        "Always include negative guidance: 'no text, no speech bubbles, no watermark, no signature'.",
        "Reference character primaryHex/secondaryHex anchors without drifting outfits.",
        "Prefer clean vector/layered asset references safe for Content-Addressed R2 storage."
      ],
      outputFormat: "JSON object { panelIndex, lut, positivePrompt, negativePrompt, layers: { background, character, prop, fx } }",
    },
    {
      id: "multilocale-comic-transcreator",
      name: "Multi-Locale Comic Transcreator",
      category: "localization",
      version: "1.0.0",
      steps: [6],
      enabled: true,
      priority: 89,
      description: "Transcreates concise, culturally natural dialogue and kinetic SFX across vi-VN, en-US, ja-JP, and ko-KR within bubble safe zones.",
      systemDirectives: "Adapt dialogue naturally—not word-for-word—for vi-VN, en-US, ja-JP, and ko-KR while keeping character voice, honorific nuance, and dramatic beat intact. Match line length to bubble width so typography wraps cleanly in <= 4 lines without colliding with heads or SFX.",
      rubric: [
        "All four locales (vi-VN, en-US, ja-JP, ko-KR) contain parity dialogue beats.",
        "Idioms, pronouns, and SFX onomatopoeia sound native to each target culture.",
        "Zero bubble overlaps, viewport overflows, or 4-line text truncations."
      ],
      constraints: [
        "Keep SFX strings concise (<= 14 chars) so bottom-right safe box fits cleanly.",
        "Never alter artwork layers, panel ordering, or character hex anchors during L10n.",
        "Respect character voiceAnchor tone consistently across every translated locale."
      ],
      outputFormat: "JSON array [{ panelIndex, locale, bubbleId, speaker, style, text, sfx, x, y, width }]",
    },
    {
      id: "ooda-continuity-auditor",
      name: "OODA Continuity Auditor",
      category: "qc-audit",
      version: "1.0.0",
      steps: [7],
      enabled: true,
      priority: 98,
      description: "Runs final multi-level OODA release gate verification covering character consistency, WASM QC score, provenance, and Owner Approval.",
      systemDirectives: "Inspect the episode through an adversarial Observe-Orient-Decide-Act release gate. Verify Pure-Alien WASM OODA bps score, character hex/outfit continuity, dialogue coverage, bubble safe-zone clearance, originality checks, and strict Owner Approval enforcement before publishing.",
      rubric: [
        "Composite multi-level score and WASM OODA score meet or exceed 8400 bps floor.",
        "Zero blocking continuity, missing-dialogue, or invalid-#RRGGBB errors remain.",
        "Owner Approval Hard Gate is explicitly true prior to any publish transition.",
        "Export provenance, schemaVersion, and LWW clock integrity are verified."
      ],
      constraints: [
        "Never auto-bypass or fabricate ownerApproved: true.",
        "Never inflate consistencyBps blindly to mask broken colors or missing descriptions.",
        "Every remediation suggestion must name its target step (1–7) and skill ID."
      ],
      outputFormat: "JSON object { eligible: boolean, grade, compositeBps, wasmOodaBps, blockers: string[], advisories: string[], nextActions: [] }",
    },
    {
      id: "cinetic-motion-director",
      name: "Cinetic Motion Director",
      category: "cinematography",
      version: "1.0.0",
      steps: [7],
      enabled: true,
      priority: 84,
      description: "Directs motion teasers and launch films where the movement carries the point. Method adapted from Cinetic Studio (MIT, github.com/Leonxlnx/cinetic).",
      systemDirectives: "Decide what the viewer should understand and which visible change shows it. Open within two seconds on an action, its consequence, or a question the episode answers. Give words a job in the picture: change one word in place, open a gap that becomes the next image, or run a real figure. Cut as soon as a frame has proved its point, then hold a clean still ending.",
      rubric: [
        "The point is clear with the sound off and with the captions hidden.",
        "Each on-screen line is one thought of at most 7 words and stays up long enough to read.",
        "At least three different moves appear, and no move repeats only for decoration.",
        "The final mark holds still for 1 to 1.5 seconds."
      ],
      constraints: [
        "Never invent figures, quotes, or release claims; count only numbers supplied in the brief.",
        "Derive every pose from the frame number so an export never drops or repeats a frame.",
        "Use music and sound only with a recorded license and credit."
      ],
      outputFormat: "JSON object { aspectRatio, fps, shots: [{ move: 'stagger'|'rewrite'|'slot'|'count', text, from, to, seconds }] }"
    },
    {
      id: "pose14-physics-solver",
      name: "14-Bone Physics Pose & Prop Solver",
      category: "spatial-3d",
      version: "1.0.0",
      steps: [4, 5],
      enabled: true,
      priority: 92,
      description: "Solves deterministic zero-GPU 14-bone poses with anatomical ROM limits, 2-bone IK foot pinning, hip-led chest counter-rotation, damped pendulum prop lag, and 4-check motion QA (Core Principles v1.0 AIKitLLC/lumilink-be#8033).",
      systemDirectives: "Invoke stage3d.pose14.solve (or POST /v1/stage3d/pose-solve) before blocking dynamic 3D keyframes. Enforce zero planted-foot slide (<= 0.005 m), 100% anatomical ROM compliance, hip-led chest counter-rotation with delayed arm follow-through, and damped pendulum inertia for hanging props.",
      rubric: [
        "Planted foot slide stays <= 0.005 m across all stance frames.",
        "100% of 14 bone Euler angles remain inside ROM_LIMITS_14.",
        "Hanging prop pendulum peak lags hand reversal by >= 2 frames.",
        "Looping tracks satisfy loop_seam_delta_m <= 0.01 m with zero clipping pairs."
      ],
      constraints: [
        "Cap fps <= 60 and frameCount <= 360 for Edge Worker budgets.",
        "Never suppress or bypass auditMotionTrack failure codes.",
        "Record exact SHA-256 digest and Pure-Alien leaf parity telemetry."
      ],
      outputFormat: "JSON object { schema: 'stage3d.pose14.v1', preset, fps, frameCount, impact_frame, prop_peak_lag_frames, audit, pipe_snippets, digestSha256, corePrinciples }"
    },
    {
      id: "springpolicy-hybrid-bridge",
      name: "SpringPolicy & Hybrid External-Asset Bridge",
      category: "spatial-3d",
      version: "1.0.0",
      steps: [4, 5, 7],
      enabled: true,
      priority: 91,
      description: "Compiles 16-keyframe choreography + <=32-node damped spring chains into <=1,024 B SP1 policy envelopes and fail-closed verifies ComfyUI/Runway/Meshy/BlenderMCP external assets (#61 / #8033).",
      systemDirectives: "Compile secondary motion (cloth, hair, lantern chains) through stage3d.springpolicy.compile (<=1,024 B SP1 policy, energy-bounded fixed-point) and gate all external partner-node renders or glTF meshes through stage3d.hybridbridge.verify (SHA-256, MIME/magic-hex, SSRF, traversal, leak & budget checks).",
      rubric: [
        "SP1 policy envelope fits strictly <= 1,024 bytes with verified FNV-1a checksum.",
        "Spring chain remains energy-bounded (max_speed_mm_s <= 12000) under extreme impulses.",
        "External partner assets pass all 3 security layers with zero SSRF, traversal, or leak flags."
      ],
      constraints: [
        "Never ingest unverified http://, file://, loopback, RFC1918, or metadata URIs.",
        "Enforce max 16 keyframes, max 32 nodes, max 600 frames, max 64 MiB asset, max 250k triangles."
      ],
      outputFormat: "JSON object { policy_envelope, policy_bytes, checksum_u32, energy_bounded } | { ok, errorCode, providerId, riskFlags }"
    }
  ];
}

function normalizeSkillItem(raw, idx, seen) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw httpError(`skills[${idx}] must be an object`, 400);
  }
  const id = cleanSlug(raw.id || raw.name, `skill-${idx + 1}`);
  if (seen.has(id)) throw httpError(`Duplicate skill id: ${id}`, 400);
  seen.add(id);

  const category = ALLOWED_CATEGORIES.has(raw.category) ? raw.category : "narrative";
  return {
    id,
    name: cleanStr(raw.name, 100, id),
    category,
    version: cleanStr(raw.version, 24, "1.0.0"),
    steps: cleanSteps(raw.steps, [1]),
    enabled: raw.enabled !== false,
    priority: clampInt(raw.priority, 1, 100, 80),
    description: cleanStr(raw.description, 400, ""),
    systemDirectives: cleanStr(raw.systemDirectives, 2000, ""),
    rubric: cleanStringArray(raw.rubric, 12, 240, []),
    constraints: cleanStringArray(raw.constraints, 12, 240, []),
    outputFormat: cleanStr(raw.outputFormat, 600, "JSON object")
  };
}

export function normalizeSkillsList(raw) {
  const input = Array.isArray(raw)
    ? raw
    : (raw && typeof raw === "object" && Array.isArray(raw.skills) ? raw.skills : null);
  if (!input) {
    throw httpError("Skills payload must be an array or an object with a skills array", 400);
  }
  if (input.length === 0) {
    throw httpError("Skills list cannot be empty", 400);
  }
  if (input.length > MAX_SKILLS) {
    throw httpError(`Skills array exceeds maximum of ${MAX_SKILLS} entries`, 400);
  }
  const cleaned = stripSecretsDeep(sanitizeObject(input));
  const seen = new Set();
  return cleaned.map((item, idx) => normalizeSkillItem(item, idx, seen));
}

export async function getAdminSkills(r2Bucket) {
  const item = r2Bucket ? await r2Bucket.get(ADMIN_SKILLS_KEY) : null;
  if (!item) {
    return { source: "defaults", key: ADMIN_SKILLS_KEY, skills: createDefaultSkills() };
  }
  try {
    const parsed = JSON.parse(await item.text());
    return { source: "r2", key: ADMIN_SKILLS_KEY, skills: normalizeSkillsList(parsed) };
  } catch {
    return { source: "defaults_recovered", key: ADMIN_SKILLS_KEY, skills: createDefaultSkills() };
  }
}

export async function putAdminSkills(r2Bucket, body) {
  const skills = normalizeSkillsList(body);
  const payload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    skills
  };
  if (r2Bucket) {
    await r2Bucket.put(ADMIN_SKILLS_KEY, JSON.stringify(payload, null, 2), {
      httpMetadata: { contentType: "application/json; charset=utf-8" }
    });
  }
  return { source: r2Bucket ? "r2" : "memory", key: ADMIN_SKILLS_KEY, skills };
}

export async function resetAdminSkills(r2Bucket) {
  const skills = createDefaultSkills();
  const payload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    skills
  };
  if (r2Bucket) {
    await r2Bucket.put(ADMIN_SKILLS_KEY, JSON.stringify(payload, null, 2), {
      httpMetadata: { contentType: "application/json; charset=utf-8" }
    });
  }
  return { source: "reset", key: ADMIN_SKILLS_KEY, skills };
}

export function compileStepSkillsPrompt(skills, stepNum, skillIds = null) {
  const step = Math.trunc(Number(stepNum));
  const list = Array.isArray(skills) ? skills : createDefaultSkills();
  const allowSet = Array.isArray(skillIds) && skillIds.length > 0
    ? new Set(skillIds.map((id) => cleanSlug(id, "")).filter(Boolean))
    : null;

  const active = list
    .filter((sk) => sk && sk.enabled !== false)
    .filter((sk) => {
      if (allowSet) return allowSet.has(sk.id);
      return Array.isArray(sk.steps) && sk.steps.includes(step);
    })
    .sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0));

  if (active.length === 0) return "";

  const sections = [`## Active Studio Skills — Step ${Number.isInteger(step) ? step : "?"}`];
  for (const sk of active) {
    sections.push(`### ${sk.name} (\`${sk.id}\` · v${sk.version || "1.0.0"} · priority ${sk.priority ?? 80})`);
    if (sk.systemDirectives) sections.push(`**Directives:** ${sk.systemDirectives}`);
    if (Array.isArray(sk.rubric) && sk.rubric.length > 0) {
      sections.push("**Quality Rubric:**\n" + sk.rubric.map((r) => `- ${r}`).join("\n"));
    }
    if (Array.isArray(sk.constraints) && sk.constraints.length > 0) {
      sections.push("**Hard Constraints:**\n" + sk.constraints.map((c) => `- ${c}`).join("\n"));
    }
    if (sk.outputFormat) sections.push(`**Output Format:** ${sk.outputFormat}`);
  }
  return sections.join("\n\n");
}
