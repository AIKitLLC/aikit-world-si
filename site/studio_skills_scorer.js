/**
 * AIKit Comic Studio — Skills Registry, Multi-Level Scorecard (3 Levels × 16 Axes)
 * & Continuous OODA Auto-Refinement Loop Controller.
 * Exposes `window.StudioSkills` and `window.StudioRefinementLoop`.
 * Strictly zero secret keys persisted to Cloudflare R2; zero hardcoded host user paths.
 */
(function (global) {
  "use strict";

  const SKILLS_STORAGE_KEY = "aikit_comic_studio_skills_v1";
  const WORKER_STORAGE_KEY = "aikit_comic_studio_worker_url";
  const ADMIN_CFG_KEY = "aikit_comic_studio_admin_config_v1";
  const EPISODES_STORAGE_KEY = "aikit_comic_studio_episodes_v2";
  const LOCALES = ["vi-VN", "en-US", "ja-JP", "ko-KR"];
  const LENS_CYCLE = ["24mm", "35mm", "50mm", "85mm", "28mm", "18mm"];
  const SECRET_KEY_RE = /(api[_-]?key|byo[_-]?key|authorization|bearer|secret|password|access[_-]?token)/i;

  function esc(raw) {
    return String(raw ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function clampBps(v, fallback = 0) {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, Math.min(10000, n));
  }

  function slugifyId(raw) {
    return String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64);
  }

  function stripSecrets(obj) {
    if (!obj || typeof obj !== "object") return obj;
    if (Array.isArray(obj)) return obj.map(stripSecrets);
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      if (SECRET_KEY_RE.test(k)) continue;
      out[k] = stripSecrets(v);
    }
    return out;
  }

  function detectWorkerBase() {
    if (global.AlienRuntimes && typeof global.AlienRuntimes.detectWorkerBase === "function") {
      return global.AlienRuntimes.detectWorkerBase();
    }
    try {
      const saved = localStorage.getItem(WORKER_STORAGE_KEY);
      if (saved && /^https?:\/\//.test(saved)) return saved.replace(/\/+$/, "");
      const ac = JSON.parse(localStorage.getItem(ADMIN_CFG_KEY) || "null");
      if (ac?.stack?.workerUrl && /^https?:\/\//.test(ac.stack.workerUrl)) {
        return ac.stack.workerUrl.replace(/\/+$/, "");
      }
    } catch { /* ignore */ }
    if (typeof location !== "undefined" && location.protocol.startsWith("http") && !location.hostname.endsWith("github.io")) {
      return location.origin.replace(/\/+$/, "");
    }
    return "";
  }

  function createDefaultSkills() {
    return [
      {
        id: "comic-world-bible-architect",
        name: "Comic World Bible Architect",
        category: "worldbuilding",
        version: "1.0.0",
        steps: [1],
        enabled: true,
        priority: 100,
        description: "Defines cohesive world rules, cast silhouettes, #RRGGBB color anchors, wardrobe motifs, voice anchors, and serialized lore hooks.",
        systemDirectives: "Act as a senior comic IP bible architect. Establish unambiguous character visual anchors (valid #RRGGBB primary/secondary hex codes, iconic silhouette, outfit), distinct voice anchors, and concrete setting rules that survive multi-episode serialization.",
        rubric: [
          "Every main character has valid primaryHex/secondaryHex #RRGGBB anchors with clear contrast.",
          "Each character carries distinct role, silhouette/outfit, and recognizable voice cadence.",
          "World setting defines lighting mood, art style, and at least 4 palette hex tones."
        ],
        constraints: [
          "Never duplicate character color anchors across lead/rival roles.",
          "Keep lore notes concise, visual, and actionable for artists.",
          "No API keys, tokens, or meta-prompt leakage in IP sheets."
        ],
        outputFormat: "JSON object { setting, lighting, artStyle, palette: string[], characters: [{ name, role, primaryHex, secondaryHex, outfit, voiceAnchor, lore }] }"
      },
      {
        id: "originality-6gram-guard",
        name: "Originality 6-Gram Guard",
        category: "governance",
        version: "1.0.0",
        steps: [1, 2, 7],
        enabled: true,
        priority: 95,
        description: "Prevents derivative phrasing and enforces zero 6-word copy overlap with reference works while encouraging transformative storytelling.",
        systemDirectives: "Act as an editorial originality auditor. Ensure all plot hooks, loglines, captions, and dialogue use fresh phrasing with zero 6-gram overlap against reference material or cliched boilerplate.",
        rubric: [
          "Zero shared 6-word sequences against supplied source/reference text.",
          "Logline and cliffhanger use concrete series-specific nouns and verbs.",
          "Transformative twist distinguishes episode tone from generic genre templates."
        ],
        constraints: [
          "Reject verbatim pasted reference prose or trademarked catchphrases.",
          "Flag placeholder text such as lorem ipsum, TBD, or TODO."
        ],
        outputFormat: "Brief audit note listing originality status, overlapCount, and rewritten transformative phrasing if needed."
      },
      {
        id: "three-act-tension-planner",
        name: "Three-Act Tension Planner",
        category: "narrative",
        version: "1.0.0",
        steps: [2],
        enabled: true,
        priority: 90,
        description: "Shapes escalating 3-act tension curves, high-stakes A/B/C story branches, and compelling end-of-episode cliffhangers.",
        systemDirectives: "Act as a serialized webtoon/comic story editor. Craft a rising 3-act tension arc (setup -> escalation -> midpoint turn -> climax/cliffhanger) and differentiate 3 alternative plot branches (Options A, B, C) with distinct costs and payoffs.",
        rubric: [
          "Tension curve spans a meaningful dynamic range and peaks near the final panels.",
          "At least 3 distinct branch options offer materially different stakes.",
          "Cliffhanger leaves an urgent unanswered question tied to the final panel."
        ],
        constraints: [
          "Avoid flat tension plateaus of 3+ consecutive identical values.",
          "Keep logline under 2 crisp sentences."
        ],
        outputFormat: "Structured Markdown or JSON with logline, tensionCurve[], options[{ id, title, summary, cliffhanger }], and finalHook."
      },
      {
        id: "cinematic-camera-director",
        name: "Cinematic Camera Director",
        category: "visual",
        version: "1.0.0",
        steps: [3, 4],
        enabled: true,
        priority: 88,
        description: "Plans focal length progression (18mm–85mm), shot variety, eye-line continuity, and visual rhythm across panels.",
        systemDirectives: "Act as a comic cinematographer. Alternate establishing wide shots (18mm–24mm), storytelling medium shots (35mm–50mm), and emotional close-ups (85mm) to preserve eye-line continuity and heighten dramatic pacing.",
        rubric: [
          "At least 3 distinct focal lengths are used across a 4+ panel episode.",
          "Adjacent panels vary framing or angle to prevent visual monotony.",
          "Camera direction supports the emotional beat and speech-bubble reading flow."
        ],
        constraints: [
          "Never repeat the identical lens and camera framing across 3 consecutive panels.",
          "Keep key faces out of top/bottom speech-bubble safe zones."
        ],
        outputFormat: "Panel list with panelIndex, lens, camera, aspectRatio, expression, and staging note."
      },
      {
        id: "dllm-surgical-infill",
        name: "dLLM Surgical Infill",
        category: "script",
        version: "1.0.0",
        steps: [3],
        enabled: true,
        priority: 85,
        description: "Prefix/suffix-locked block-diffusion dialogue infilling with punchy turn-taking and zero filler prose.",
        systemDirectives: "You are performing surgical comic dialogue infill. Respect the exact locked prefix (Panel N-1) and locked suffix (Panel N+1). Emit only the crisp missing beat matching speaker voice and panel length.",
        rubric: [
          "Seamlessly bridges narrative causality between preceding and following panel.",
          "Matches character voiceAnchor and emotional expression.",
          "Concise bubble-friendly line length (ideally <= 16 words per bubble)."
        ],
        constraints: [
          "Do not rewrite locked prefix or suffix lines.",
          "Zero filler narration or stage-direction meta commentary."
        ],
        outputFormat: "Single concise dialogue line or JSON { speaker, text, sfx }."
      },
      {
        id: "bob-alien-3d-blocking",
        name: "bob-alien 3D Blocking",
        category: "visual",
        version: "1.0.0",
        steps: [4],
        enabled: true,
        priority: 82,
        description: "Spatial staging, camera yaw/distance/FOV, and key/rim lighting definitions compatible with bob-alien.camera-blocking.v1.",
        systemDirectives: "Act as a 3D pre-vis staging director for bob-alien. Place subjects cleanly in camera frustum coordinates, establish key/rim/ambient lighting contrast, and leave clear vertical headroom for dialogue lettering.",
        rubric: [
          "Subject positions avoid occlusion and maintain clear foreground/midground depth.",
          "Aspect ratio aligns with layout mode (webtoon 9:16/2:3, page 3:2, widescreen 16:9).",
          "Lighting key and rim colors harmonize with the world palette."
        ],
        constraints: [
          "Export valid bob-alien.camera-blocking.v1 schema fields.",
          "Avoid extreme yaw values that obscure character silhouette."
        ],
        outputFormat: "JSON conforming to bob-alien.camera-blocking.v1."
      },
      {
        id: "liteca-dit-art-director",
        name: "LiteCa DiT Art Director",
        category: "visual",
        version: "1.0.0",
        steps: [5],
        enabled: true,
        priority: 86,
        description: "Decomposes scenes into clean Background / Character / Prop / FX layers, LUT cohesion, and text-free Flux/Qwen/LiteCa prompts.",
        systemDirectives: "Act as a DiT/MMDiT art director. Separate every panel into four independent layers (background, character, prop, fx) with cohesive color-grading LUT and crisp ink/cel-shaded guidance. Keep prompts strictly free of baked text or speech bubbles.",
        rubric: [
          "All 4 panel layers (bg, char, prop, fx) are defined, visible, and visually grounded.",
          "Positive prompt cites art style, lens, outfit, #RRGGBB colors, and lighting.",
          "Negative prompt explicitly excludes text, speech bubbles, watermarks, and artifacts."
        ],
        constraints: [
          "Never bake dialogue, letters, or watermarks into raster artwork.",
          "Preserve palette LUT consistency across adjacent scenes."
        ],
        outputFormat: "JSON { engine, seed, steps, cfg, positive, negative, layers: { bg, char, prop, fx } }."
      },
      {
        id: "multilocale-comic-transcreator",
        name: "Multi-Locale Comic Transcreator",
        category: "localization",
        version: "1.0.0",
        steps: [6],
        enabled: true,
        priority: 84,
        description: "Culturally natural localization across vi-VN, en-US, ja-JP, and ko-KR with kinetic SFX adaptation and bubble safe-zone discipline.",
        systemDirectives: "Act as a native comic transcreator for vi-VN, en-US, ja-JP, and ko-KR. Adapt idioms, tone, honorifics, and SFX onomatopoeia naturally while keeping balloon text concise so it never overflows safe zones or collides with faces.",
        rubric: [
          "All 4 target locales (vi-VN, en-US, ja-JP, ko-KR) maintain complete dialogue parity.",
          "Peak action panels carry crisp, readable localized SFX.",
          "Bubbles respect safe margins with zero bounding-box collisions."
        ],
        constraints: [
          "Never leave empty bubble strings in any exported locale.",
          "Avoid literal machine translations that break character voice."
        ],
        outputFormat: "JSON keyed by locale ({ 'vi-VN': [...], 'en-US': [...], 'ja-JP': [...], 'ko-KR': [...] })."
      },
      {
        id: "ooda-continuity-auditor",
        name: "OODA Continuity Auditor",
        category: "governance",
        version: "1.0.0",
        steps: [7],
        enabled: true,
        priority: 92,
        description: "Audits the 3-Level × 16-Axis Scorecard, WASM OODA gate, owner approval, royalty split integrity, and strict monotone improvement ratchets.",
        systemDirectives: "Act as the final OODA release gate auditor. Inspect all 4 macro pillars, 16 granular axes, and per-panel issues. Propose the single highest-ROI surgical remediation first, and reject any change that causes a composite score regression.",
        rubric: [
          "Composite scorecard meets release target (default >= 9000 bps / A+ or configured loop target).",
          "Zero unresolved bubble collisions, invalid hex colors, or missing layer specs.",
          "Owner approval and provenance metadata remain strictly verified before publishing."
        ],
        constraints: [
          "Never bypass or fabricate owner approval.",
          "Enforce strict monotone ratchet: reject regressions when strictRatchet is enabled."
        ],
        outputFormat: "JSON remediation directive { targetAxis, targetStep, skillId, action, expectedDeltaBps }."
      },
      {
        id: "cinetic-motion-director",
        name: "Cinetic Motion Director",
        category: "visual",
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
      }
    ];
  }

  function normalizeSkill(raw, fallbackIdx = 0) {
    const id = slugifyId(raw?.id || raw?.name || `skill-${fallbackIdx + 1}`) || `skill-${fallbackIdx + 1}`;
    const steps = Array.isArray(raw?.steps)
      ? Array.from(new Set(raw.steps.map((s) => Math.trunc(Number(s))).filter((s) => s >= 1 && s <= 7))).sort((a, b) => a - b)
      : [1];
    const toList = (v) =>
      Array.isArray(v)
        ? v.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 12)
        : typeof v === "string"
          ? v.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 12)
          : [];
    return {
      id,
      name: String(raw?.name || id).trim().slice(0, 80),
      category: String(raw?.category || "general").trim().slice(0, 32),
      version: String(raw?.version || "1.0.0").trim().slice(0, 20),
      steps: steps.length ? steps : [1],
      enabled: raw?.enabled !== false,
      priority: Math.max(0, Math.min(100, Math.trunc(Number(raw?.priority ?? 50)))),
      description: String(raw?.description || "").trim().slice(0, 300),
      systemDirectives: String(raw?.systemDirectives || "").trim().slice(0, 2000),
      rubric: toList(raw?.rubric),
      constraints: toList(raw?.constraints),
      outputFormat: String(raw?.outputFormat || "").trim().slice(0, 400)
    };
  }

  function normalizeSkillsList(raw) {
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.skills) ? raw.skills : null;
    if (!list || list.length === 0) return createDefaultSkills();
    const seen = new Set();
    const out = [];
    for (let i = 0; i < list.length && out.length < 32; i++) {
      const s = normalizeSkill(stripSecrets(list[i]), i);
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      out.push(s);
    }
    return out.length ? out : createDefaultSkills();
  }

  function loadSkills() {
    try {
      const raw = JSON.parse(localStorage.getItem(SKILLS_STORAGE_KEY) || "null");
      if (raw) return normalizeSkillsList(raw);
    } catch { /* ignore */ }
    return createDefaultSkills();
  }

  async function saveSkills(skills, opts = {}) {
    const clean = normalizeSkillsList(skills);
    try { localStorage.setItem(SKILLS_STORAGE_KEY, JSON.stringify(clean)); } catch { /* ignore */ }
    if (opts.syncWorker === false) return { ok: true, source: "localStorage", skills: clean };
    const wb = opts.workerBase ?? detectWorkerBase();
    if (!wb) return { ok: true, source: "localStorage", skills: clean };
    try {
      const res = await fetch(`${wb}/v1/studio/admin/skills`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ skills: clean })
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        return { ok: false, source: "localStorage", error: `R2 skills HTTP ${res.status}: ${errText}`, skills: clean };
      }
      const json = await res.json();
      const saved = normalizeSkillsList(json.skills || clean);
      try { localStorage.setItem(SKILLS_STORAGE_KEY, JSON.stringify(saved)); } catch { /* ignore */ }
      return { ok: true, source: json.source || "r2", skills: saved };
    } catch (err) {
      return { ok: false, source: "localStorage", error: String(err.message || err), skills: clean };
    }
  }

  async function syncSkillsFromWorker() {
    const wb = detectWorkerBase();
    if (!wb) return { ok: false, source: "localStorage", skills: loadSkills() };
    try {
      const res = await fetch(`${wb}/v1/studio/admin/skills`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const clean = normalizeSkillsList(json.skills);
      try { localStorage.setItem(SKILLS_STORAGE_KEY, JSON.stringify(clean)); } catch { /* ignore */ }
      return { ok: true, source: json.source || "r2", skills: clean };
    } catch (err) {
      return { ok: false, source: "localStorage", error: String(err.message || err), skills: loadSkills() };
    }
  }

  async function resetSkills() {
    const def = createDefaultSkills();
    try { localStorage.setItem(SKILLS_STORAGE_KEY, JSON.stringify(def)); } catch { /* ignore */ }
    const wb = detectWorkerBase();
    if (!wb) return { ok: true, source: "localStorage", skills: def };
    try {
      const res = await fetch(`${wb}/v1/studio/admin/skills/reset`, { method: "POST" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const saved = normalizeSkillsList(json.skills || def);
      try { localStorage.setItem(SKILLS_STORAGE_KEY, JSON.stringify(saved)); } catch { /* ignore */ }
      return { ok: true, source: json.source || "reset", skills: saved };
    } catch (err) {
      return { ok: false, source: "localStorage", error: String(err.message || err), skills: def };
    }
  }

  function getSkillById(id, skillsList = null) {
    const list = Array.isArray(skillsList) ? skillsList : loadSkills();
    return list.find((s) => s.id === id) || null;
  }

  function getSkillsForStep(stepNum, skillIds = null, skillsList = null) {
    const list = Array.isArray(skillsList) ? skillsList : loadSkills();
    const num = Math.trunc(Number(stepNum));
    let matched;
    if (Array.isArray(skillIds) && skillIds.length > 0) {
      const wanted = new Set(skillIds);
      matched = list.filter((s) => s.enabled !== false && wanted.has(s.id));
    } else {
      matched = list.filter((s) => s.enabled !== false && Array.isArray(s.steps) && s.steps.includes(num));
    }
    return matched.sort((a, b) => (b.priority || 0) - (a.priority || 0));
  }

  function compileStepSkillsPrompt(stepNum, skillIds = null, skillsList = null) {
    const skills = getSkillsForStep(stepNum, skillIds, skillsList);
    if (!skills.length) return "";
    const parts = [`### Active Studio Skills (Step ${stepNum})`];
    for (const s of skills) {
      parts.push(`\n#### Skill: ${s.name} (\`${s.id}\`, v${s.version})`);
      if (s.systemDirectives) parts.push(`Directives: ${s.systemDirectives}`);
      if (s.rubric?.length) parts.push(`Rubric:\n${s.rubric.map((r) => `- ${r}`).join("\n")}`);
      if (s.constraints?.length) parts.push(`Constraints:\n${s.constraints.map((c) => `- ${c}`).join("\n")}`);
      if (s.outputFormat) parts.push(`Output Format: ${s.outputFormat}`);
    }
    return parts.join("\n");
  }

  // ---- Scoring Helpers & Offline Fallback Scorecard ----
  function scoreToGrade(bps) {
    const n = Number(bps) || 0;
    if (n >= 9500) return "S";
    if (n >= 9000) return "A+";
    if (n >= 8500) return "A";
    if (n >= 8000) return "B";
    if (n >= 7000) return "C";
    if (n >= 6000) return "D";
    return "F";
  }

  function statusForBps(bps) {
    const n = Number(bps) || 0;
    if (n >= 8500) return "pass";
    if (n >= 7000) return "warn";
    return "fail";
  }

  function isValidHex(h) {
    return /^#[0-9a-fA-F]{6}$/.test(String(h || "").trim());
  }

  function estimateBubbleCollisions(bubbles) {
    if (!Array.isArray(bubbles) || bubbles.length < 2) return 0;
    let hits = 0;
    for (let i = 0; i < bubbles.length; i++) {
      for (let j = i + 1; j < bubbles.length; j++) {
        const a = bubbles[i];
        const b = bubbles[j];
        const dx = Math.abs((Number(a.x) || 50) - (Number(b.x) || 50));
        const dy = Math.abs((Number(a.y) || 20) - (Number(b.y) || 20));
        if (dx < 24 && dy < 16) hits++;
      }
    }
    return hits;
  }

  function computeLocalScorecard(ep) {
    const episode = ep && typeof ep === "object" ? ep : {};
    const locale = episode.activeLocale || episode.defaultLocale || "vi-VN";
    const panels = Array.isArray(episode.panels) ? episode.panels : [];
    const chars = Array.isArray(episode.characters) ? episode.characters : [];
    const nP = Math.max(1, panels.length);

    // Narrative axes
    const logline = String(episode.arc?.logline || "").trim();
    const loglineBps = logline.length >= 60 ? 9400 : logline.length >= 25 ? 8000 : logline.length > 0 ? 6400 : 4000;
    const curve = Array.isArray(episode.arc?.tensionCurve) ? episode.arc.tensionCurve.map(Number).filter(Number.isFinite) : [];
    const curveRange = curve.length >= 2 ? Math.max(...curve) - Math.min(...curve) : 0;
    const tensionBps = curve.length >= 4 && curveRange >= 35 ? 9200 : curve.length >= 2 && curveRange >= 15 ? 7800 : 5200;
    const branches = Array.isArray(episode.arc?.options) ? episode.arc.options : Array.isArray(episode.branches) ? episode.branches : [];
    const branchBps = branches.length >= 3 ? 9300 : branches.length === 2 ? 7800 : 6000;
    const cliff = String(episode.arc?.cliffhanger || episode.arc?.hook || "").trim();
    const cliffBps = cliff.length >= 20 ? 9200 : cliff.length > 0 ? 7400 : 5400;

    // Visual axes
    const consAvg = Math.round(panels.reduce((a, p) => a + clampBps(p.consistencyBps ?? 8200), 0) / nP);
    const validHexCount = chars.filter((c) => isValidHex(c.primaryHex) && isValidHex(c.secondaryHex)).length;
    const worldPalCount = Array.isArray(episode.world?.palette) ? episode.world.palette.filter(isValidHex).length : 0;
    const paletteBps = chars.length > 0 && validHexCount === chars.length && worldPalCount >= 4 ? 9500 : validHexCount > 0 ? 7800 : 5500;
    const uniqueLenses = new Set(panels.map((p) => String(p.lens || "").trim()).filter(Boolean)).size;
    const lensBps = panels.length >= 4 ? (uniqueLenses >= 4 ? 9500 : uniqueLenses === 3 ? 8800 : uniqueLenses === 2 ? 7400 : 5600) : (uniqueLenses >= 2 ? 8800 : 6500);
    const completeLayers = panels.filter((p) => {
      const l = p.layers || {};
      return l.background && l.character && l.prop && l.fx;
    }).length;
    const layerBps = Math.round((completeLayers / nP) * 9500);

    // Localization axes
    const panelsWithText = panels.filter((p) => (p.bubbles?.[locale] || []).some((b) => String(b.text || "").trim())).length;
    const dialogueBps = Math.round((panelsWithText / nP) * 9500);
    const collisions = panels.reduce((a, p) => a + estimateBubbleCollisions(p.bubbles?.[locale] || []), 0);
    const safeZoneBps = collisions === 0 ? 9600 : Math.max(4000, 9200 - collisions * 1400);
    const filledLocales = LOCALES.filter((lc) => panels.some((p) => (p.bubbles?.[lc] || []).some((b) => String(b.text || "").trim()))).length;
    const parityBps = Math.round((filledLocales / LOCALES.length) * 9500);
    const sfxCount = panels.filter((p) => (p.sfx && String(p.sfx).trim()) || (p.bubbles?.[locale] || []).some((b) => b.kind === "sfx" || b.style === "shout")).length;
    const sfxBps = sfxCount >= Math.max(1, Math.floor(nP / 2)) ? 9100 : sfxCount > 0 ? 7800 : 5800;

    // Governance axes
    const wasmOodaBps = clampBps(Math.round(consAvg * 0.4 + safeZoneBps * 0.3 + dialogueBps * 0.3), 7500);
    const approved = Boolean(episode.qc?.ownerApproved || episode.approval?.approved || episode.status === "published");
    const ownerBps = approved ? 9800 : 6200;
    const origBps = episode.qc?.originalityShared6Grams === 0 ? 9600 : 8400;
    const hasProv = Boolean(episode.episodeId && episode.title && episode.lww);
    const provBps = hasProv ? 9500 : 6500;

    const mkAxis = (id, pillarId, label, scoreBps, weight, evidence, remediation, targetStep, recommendedSkillId) => {
      const s = clampBps(scoreBps);
      return { id, pillarId, label, scoreBps: s, weight, grade: scoreToGrade(s), status: statusForBps(s), evidence, remediation, targetStep, recommendedSkillId };
    };

    const l2Axes = [
      mkAxis("logline_hook", "narrative", "Logline & Hook", loglineBps, 25, `${logline.length} chars`, "Sharpen logline with setting, protagonist, and stakes.", 2, "three-act-tension-planner"),
      mkAxis("tension_curve", "narrative", "Tension Curve", tensionBps, 25, `range=${curveRange}`, "Shape rising 3-act curve ending in peak climax.", 2, "three-act-tension-planner"),
      mkAxis("branch_diversity", "narrative", "Branch Diversity", branchBps, 25, `${branches.length} branch(es)`, "Add >=3 distinct A/B/C story branches.", 2, "three-act-tension-planner"),
      mkAxis("cliffhanger_payoff", "narrative", "Cliffhanger Payoff", cliffBps, 25, cliff ? `${cliff.length} chars` : "missing", "Add an urgent episode-ending cliffhanger hook.", 2, "three-act-tension-planner"),
      mkAxis("character_consistency", "visual", "Character Consistency", consAvg, 30, `avg=${consAvg} bps`, "Align outfits, silhouettes, and character descriptions.", 1, "comic-world-bible-architect"),
      mkAxis("color_palette_integrity", "visual", "Color Palette Integrity", paletteBps, 20, `${validHexCount}/${chars.length} cast · ${worldPalCount} world hex`, "Fix #RRGGBB hex anchors and keep >=4 world colors.", 1, "comic-world-bible-architect"),
      mkAxis("camera_lens_variety", "visual", "Camera & Lens Variety", lensBps, 25, `${uniqueLenses} distinct lenses`, "Alternate 18mm/24mm/35mm/50mm/85mm across panels.", 4, "cinematic-camera-director"),
      mkAxis("layer_decomposition", "visual", "Layer Decomposition", layerBps, 25, `${completeLayers}/${nP} complete`, "Populate bg, char, prop, and fx layers on every panel.", 5, "liteca-dit-art-director"),
      mkAxis("dialogue_coverage", "localization", "Dialogue Coverage", dialogueBps, 30, `${panelsWithText}/${nP} panels (${locale})`, "Fill missing panel dialogue lines via dLLM infill.", 3, "dllm-surgical-infill"),
      mkAxis("bubble_safe_zones", "localization", "Bubble Safe Zones", safeZoneBps, 30, `${collisions} collision(s)`, "Reflow colliding bubbles into safe margin zones.", 6, "multilocale-comic-transcreator"),
      mkAxis("multilocale_parity", "localization", "Multi-Locale Parity", parityBps, 25, `${filledLocales}/${LOCALES.length} locales`, "Complete translations across vi-VN/en-US/ja-JP/ko-KR.", 6, "multilocale-comic-transcreator"),
      mkAxis("sfx_readability", "localization", "SFX Readability", sfxBps, 15, `${sfxCount} SFX panel(s)`, "Add kinetic SFX cues on peak action panels.", 6, "multilocale-comic-transcreator"),
      mkAxis("wasm_ooda_gate", "governance", "WASM OODA Gate", wasmOodaBps, 30, `${wasmOodaBps} bps`, "Raise consistency, coverage, and safe-zone quality.", 7, "ooda-continuity-auditor"),
      mkAxis("owner_approval", "governance", "Owner Approval", ownerBps, 25, approved ? "approved" : "pending", "Review & grant owner approval before publishing.", 7, "ooda-continuity-auditor"),
      mkAxis("originality_uniqueness", "governance", "Originality Gate", origBps, 25, "6-gram guard", "Run 6-gram check against reference material.", 1, "originality-6gram-guard"),
      mkAxis("schema_provenance", "governance", "Schema & Provenance", provBps, 20, hasProv ? "LWW valid" : "incomplete", "Ensure episodeId, title, and LWW clock are intact.", 7, "ooda-continuity-auditor")
    ];

    const pillarDefs = [
      { id: "narrative", label: "Narrative & Dramatic Craft", weight: 25 },
      { id: "visual", label: "Visual, Camera & Spatial Continuity", weight: 30 },
      { id: "localization", label: "Localization, Lettering & Accessibility", weight: 25 },
      { id: "governance", label: "Production Governance & Provenance", weight: 20 }
    ];
    const l1Pillars = pillarDefs.map((pd) => {
      const axes = l2Axes.filter((a) => a.pillarId === pd.id);
      const wSum = axes.reduce((s, a) => s + a.weight, 0) || 1;
      const scoreBps = Math.round(axes.reduce((s, a) => s + a.scoreBps * a.weight, 0) / wSum);
      return { ...pd, scoreBps, grade: scoreToGrade(scoreBps), status: statusForBps(scoreBps), axisIds: axes.map((a) => a.id) };
    });

    const compositeBps = Math.round(l1Pillars.reduce((s, p) => s + p.scoreBps * p.weight, 0) / 100);
    const stepNames = {
      1: "World & Cast",
      2: "Story Arc",
      3: "Panel Script",
      4: "Layout & 3D Blocking",
      5: "Artwork Layers & DiT",
      6: "Bubbles & L10n",
      7: "QC & Export"
    };
    const l3Steps = [1, 2, 3, 4, 5, 6, 7].map((step) => {
      const rel = l2Axes.filter((a) => a.targetStep === step);
      const sBps = rel.length ? Math.round(rel.reduce((s, a) => s + a.scoreBps, 0) / rel.length) : compositeBps;
      return { step, name: stepNames[step], scoreBps: sBps, grade: scoreToGrade(sBps), status: statusForBps(sBps), axisCount: rel.length };
    });
    const l3Panels = panels.map((p, idx) => {
      const bubbles = p.bubbles?.[locale] || [];
      const col = estimateBubbleCollisions(bubbles);
      const lComplete = Boolean(p.layers?.background && p.layers?.character && p.layers?.prop && p.layers?.fx);
      const cBps = clampBps(p.consistencyBps ?? 8200);
      const issues = [];
      if (!p.description) issues.push("missing_description");
      if (!p.lens) issues.push("missing_lens");
      if (!lComplete) issues.push("incomplete_layers");
      if (!bubbles.length) issues.push("no_dialogue");
      if (col > 0) issues.push(`${col}_bubble_collision`);
      const pScore = Math.max(0, Math.min(10000, Math.round(cBps * 0.45 + (lComplete ? 2200 : 800) + (bubbles.length ? 1800 : 400) + (col === 0 ? 1500 : 400))));
      return {
        panelIndex: p.panelIndex || idx + 1,
        consistencyBps: cBps,
        lens: p.lens || "—",
        camera: p.camera || "—",
        layersComplete: lComplete,
        dialogueCount: bubbles.length,
        layoutWarnings: col,
        compositeBps: pScore,
        grade: scoreToGrade(pScore),
        issues
      };
    });

    const weakestAxes = [...l2Axes].sort((a, b) => a.scoreBps - b.scoreBps).slice(0, 5);
    return {
      version: "2.0",
      source: "local-fallback",
      locale,
      compositeBps,
      grade: scoreToGrade(compositeBps),
      releaseEligible: compositeBps >= 8400 && approved,
      wasmOodaBps,
      levels: { l1Pillars, l2Axes, l3Steps, l3Panels },
      weakestAxes,
      remediation: weakestAxes[0]?.remediation || "All quality axes healthy.",
      summary: `Score ${compositeBps} bps (${scoreToGrade(compositeBps)}) across 4 pillars, 16 axes, and ${panels.length} panel(s) [local fallback].`
    };
  }

  function findLocalEpisode(episodeId) {
    try {
      const list = JSON.parse(localStorage.getItem(EPISODES_STORAGE_KEY) || "[]");
      if (Array.isArray(list)) return list.find((e) => e.episodeId === episodeId) || null;
    } catch { /* ignore */ }
    return null;
  }

  async function fetchScorecard(episodeId, fallbackEpisode = null) {
    const wb = detectWorkerBase();
    if (wb && episodeId) {
      try {
        const res = await fetch(`${wb}/v1/studio/episodes/${encodeURIComponent(episodeId)}/scorecard`, { cache: "no-store" });
        if (res.ok) {
          const json = await res.json();
          if (json && json.scorecard) return json.scorecard;
        }
      } catch { /* fall back to local */ }
    }
    const ep = fallbackEpisode || findLocalEpisode(episodeId);
    if (ep) return computeLocalScorecard(ep);
    throw new Error(`Unable to fetch scorecard for "${episodeId}".`);
  }

  function gradeClass(bps) {
    const n = Number(bps) || 0;
    if (n >= 9000) return "pill-ok";
    if (n >= 8000) return "pill-accent";
    if (n >= 7000) return "pill-warn";
    return "pill-err";
  }

  function barColor(bps) {
    const n = Number(bps) || 0;
    if (n >= 9000) return "var(--green)";
    if (n >= 8000) return "var(--accent)";
    if (n >= 7000) return "var(--amber)";
    return "var(--red)";
  }

  function renderRadialGaugeSvg(bps, grade) {
    const r = 42;
    const circ = 2 * Math.PI * r;
    const frac = Math.max(0, Math.min(1, (Number(bps) || 0) / 10000));
    const offset = circ * (1 - frac);
    const stroke = barColor(bps);
    return `<svg viewBox="0 0 110 110" width="104" height="104" role="img" aria-label="Composite score ${esc(bps)} basis points, grade ${esc(grade)}">
      <circle cx="55" cy="55" r="${r}" fill="none" stroke="var(--border)" stroke-width="9" />
      <circle cx="55" cy="55" r="${r}" fill="none" stroke="${stroke}" stroke-width="9" stroke-linecap="round"
        stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
        transform="rotate(-90 55 55)" />
      <text x="55" y="51" text-anchor="middle" fill="var(--text)" font-size="22" font-weight="800" font-family="var(--font-mono)">${esc(grade)}</text>
      <text x="55" y="69" text-anchor="middle" fill="var(--text-muted)" font-size="11" font-family="var(--font-mono)">${esc((Number(bps) / 100).toFixed(1))}%</text>
    </svg>`;
  }

  function renderScorecardHtml(scorecard) {
    if (!scorecard) {
      return `<div class="card-subtle tiny mono">No scorecard loaded yet. Select an episode and click Evaluate Scorecard.</div>`;
    }
    const bps = Number(scorecard.compositeBps) || 0;
    const grade = scorecard.grade || scoreToGrade(bps);
    const pillars = scorecard.levels?.l1Pillars || [];
    const axes = scorecard.levels?.l2Axes || [];
    const steps = scorecard.levels?.l3Steps || [];
    const panels = scorecard.levels?.l3Panels || [];
    const weakest = scorecard.weakestAxes || [];

    const pillarsSvg = pillars.map((p) => {
      const pct = Math.max(0, Math.min(100, (Number(p.scoreBps) || 0) / 100));
      const color = barColor(p.scoreBps);
      return `<div style="margin-block-end:0.55rem;">
        <div class="row-between tiny" style="margin-block-end:0.2rem;">
          <span><strong>${esc(p.label)}</strong> <span class="mono" style="color:var(--text-muted);">(${esc(p.weight)}%)</span></span>
          <span class="mono"><span class="pill ${gradeClass(p.scoreBps)}" style="padding:0.08rem 0.42rem;font-size:0.68rem;">${esc(p.grade || scoreToGrade(p.scoreBps))}</span> ${esc(p.scoreBps)} bps</span>
        </div>
        <svg viewBox="0 0 320 12" width="100%" height="12" aria-hidden="true" style="display:block;border-radius:6px;background:var(--bg);">
          <rect x="0" y="0" width="320" height="12" rx="6" fill="var(--border)" opacity="0.45" />
          <rect x="0" y="0" width="${((pct / 100) * 320).toFixed(1)}" height="12" rx="6" fill="${color}" />
        </svg>
      </div>`;
    }).join("");

    const weakestHtml = weakest.length
      ? `<div class="card-subtle" style="margin-block-end:0.9rem;">
          <div class="tiny" style="font-weight:700;margin-block-end:0.35rem;">Priority Weakest Axes (Next OODA Targets)</div>
          <div style="display:flex;flex-wrap:wrap;gap:0.4rem;">
            ${weakest.map((w) => `<span class="pill mono ${gradeClass(w.scoreBps)}" title="${esc(w.remediation || "")}">
              ${esc(w.id)} · ${esc(w.scoreBps)} bps (${esc(w.grade || scoreToGrade(w.scoreBps))}) · S${esc(w.targetStep)}
            </span>`).join("")}
          </div>
        </div>`
      : "";

    const axesHtml = axes.map((a) => `<div class="card-subtle" style="padding:0.65rem;display:flex;flex-direction:column;gap:0.25rem;">
      <div class="row-between" style="gap:0.35rem;">
        <strong style="font-size:0.8rem;">${esc(a.label)}</strong>
        <span class="pill mono ${gradeClass(a.scoreBps)}" style="padding:0.08rem 0.42rem;font-size:0.68rem;">${esc(a.grade || scoreToGrade(a.scoreBps))}</span>
      </div>
      <div class="row-between tiny mono" style="color:var(--text-muted);">
        <span>${esc(a.pillarId)} · w=${esc(a.weight)}</span>
        <span style="color:var(--text);font-weight:700;">${esc(a.scoreBps)} bps</span>
      </div>
      <div style="height:5px;background:var(--border);border-radius:4px;overflow:hidden;">
        <div style="width:${Math.max(0, Math.min(100, (Number(a.scoreBps) || 0) / 100)).toFixed(1)}%;height:100%;background:${barColor(a.scoreBps)};"></div>
      </div>
      <div class="tiny" style="color:var(--text-muted);">${esc(a.evidence || "")}</div>
      ${a.remediation && a.status !== "pass" ? `<div class="tiny" style="color:var(--amber);">Fix (S${esc(a.targetStep)} · <code>${esc(a.recommendedSkillId || "")}</code>): ${esc(a.remediation)}</div>` : ""}
    </div>`).join("");

    const stepsRows = steps.map((s) => `<tr>
      <td class="mono">Step ${esc(s.step)}</td>
      <td>${esc(s.name)}</td>
      <td class="mono">${esc(s.scoreBps)} bps</td>
      <td><span class="pill mono ${gradeClass(s.scoreBps)}" style="padding:0.08rem 0.42rem;font-size:0.68rem;">${esc(s.grade || scoreToGrade(s.scoreBps))}</span></td>
      <td class="mono tiny">${esc(s.status || statusForBps(s.scoreBps))}</td>
    </tr>`).join("");

    const panelRows = panels.map((p) => `<tr>
      <td class="mono">P${esc(p.panelIndex)}</td>
      <td class="mono tiny">${esc(p.lens)} / ${esc(p.camera)}</td>
      <td class="mono tiny">${p.layersComplete ? "4/4" : "Partial"}</td>
      <td class="mono tiny">${esc(p.dialogueCount)} (${esc(p.layoutWarnings)} warn)</td>
      <td class="mono">${esc(p.compositeBps)} bps</td>
      <td><span class="pill mono ${gradeClass(p.compositeBps)}" style="padding:0.08rem 0.42rem;font-size:0.68rem;">${esc(p.grade || scoreToGrade(p.compositeBps))}</span></td>
      <td class="tiny">${p.issues?.length ? esc(p.issues.join(", ")) : "Clean"}</td>
    </tr>`).join("");

    return `<div class="scorecard-root" style="display:flex;flex-direction:column;gap:0.9rem;">
      <div class="card-subtle" style="display:flex;flex-wrap:wrap;gap:1rem;align-items:center;">
        <div style="flex:0 0 auto;">${renderRadialGaugeSvg(bps, grade)}</div>
        <div style="flex:1;min-width:220px;">
          <div class="row" style="gap:0.45rem;margin-block-end:0.35rem;">
            <strong style="font-size:1rem;">Level 1 — Macro Pillars (v${esc(scorecard.version || "2.0")})</strong>
            <span class="pill mono ${scorecard.releaseEligible ? "pill-ok" : "pill-warn"}">${scorecard.releaseEligible ? "RELEASE ELIGIBLE" : "NEEDS REFINEMENT"}</span>
            <span class="pill mono">WASM OODA: ${esc(scorecard.wasmOodaBps ?? "—")} bps</span>
            ${scorecard.source === "local-fallback" ? `<span class="pill mono pill-warn">offline-calc</span>` : ""}
          </div>
          <div class="tiny" style="margin-block-end:0.55rem;">${esc(scorecard.summary || "")}</div>
          ${pillarsSvg}
        </div>
      </div>

      ${weakestHtml}

      <div>
        <h3 style="margin:0 0 0.45rem;font-size:0.95rem;">Level 2 — 16 Granular Axes</h3>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:0.55rem;">${axesHtml}</div>
      </div>

      <div class="grid-2" style="gap:0.85rem;">
        <div>
          <h3 style="margin:0 0 0.4rem;font-size:0.92rem;">Level 3A — Pipeline Steps (1–7)</h3>
          <div class="table-scroll">
            <table class="data-table">
              <thead><tr><th>Step</th><th>Stage</th><th>Score</th><th>Grade</th><th>Status</th></tr></thead>
              <tbody>${stepsRows}</tbody>
            </table>
          </div>
        </div>
        <div>
          <h3 style="margin:0 0 0.4rem;font-size:0.92rem;">Level 3B — Panel Drill-Down (1–${esc(panels.length)})</h3>
          <div class="table-scroll">
            <table class="data-table">
              <thead><tr><th>Panel</th><th>Lens / Cam</th><th>Layers</th><th>Bubbles</th><th>Score</th><th>Grade</th><th>Issues</th></tr></thead>
              <tbody>${panelRows || `<tr><td colspan="7" class="tiny">No panels</td></tr>`}</tbody>
            </table>
          </div>
        </div>
      </div>
    </div>`;
  }

  // ---- Continuous OODA Refinement Loop Controller ----
  const loopState = {
    status: "idle", // idle | running | paused | monitoring | stopped | completed
    episodeId: "",
    iteration: 0,
    consecutiveNoImprove: 0,
    targetScoreBps: 9400,
    maxIterations: 10,
    continuous: false,
    intervalMs: 1500,
    strictRatchet: true,
    history: [],
    lastScorecard: null,
    axisCursor: 0,
    timerId: null,
    onUpdate: null,
    onComplete: null
  };

  function clearTimer() {
    if (loopState.timerId !== null) {
      clearTimeout(loopState.timerId);
      loopState.timerId = null;
    }
  }

  function snapshotLoop() {
    return {
      status: loopState.status,
      episodeId: loopState.episodeId,
      iteration: loopState.iteration,
      consecutiveNoImprove: loopState.consecutiveNoImprove,
      targetScoreBps: loopState.targetScoreBps,
      maxIterations: loopState.maxIterations,
      continuous: loopState.continuous,
      intervalMs: loopState.intervalMs,
      strictRatchet: loopState.strictRatchet,
      history: [...loopState.history],
      lastScorecard: loopState.lastScorecard
    };
  }

  function emitUpdate(extra = {}) {
    if (typeof loopState.onUpdate === "function") {
      loopState.onUpdate({ ...snapshotLoop(), ...extra });
    }
  }

  function chooseNextAxis(scorecard) {
    const candidates = (scorecard?.weakestAxes || []).filter((a) => a.id !== "owner_approval" && (Number(a.scoreBps) || 0) < 9600);
    if (!candidates.length) return undefined;
    const pick = candidates[loopState.axisCursor % candidates.length];
    return pick?.id;
  }

  async function stepOnce(opts = {}) {
    const episodeId = opts.episodeId || loopState.episodeId;
    if (!episodeId) throw new Error("episodeId is required for refinement step.");
    const wb = detectWorkerBase();
    if (!wb) throw new Error("Worker backend is offline — start local Worker to run /refine-step.");

    const strictRatchet = opts.strictRatchet ?? loopState.strictRatchet;
    const targetAxis = opts.targetAxis ?? chooseNextAxis(loopState.lastScorecard);
    const body = { strictRatchet };
    if (targetAxis) body.targetAxis = targetAxis;
    if (opts.targetStep) body.targetStep = Number(opts.targetStep);
    if (opts.externalPatch) body.externalPatch = opts.externalPatch;

    const res = await fetch(`${wb}/v1/studio/episodes/${encodeURIComponent(episodeId)}/refine-step`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`refine-step HTTP ${res.status}: ${errText}`);
    }
    const json = await res.json();
    loopState.episodeId = episodeId;
    loopState.iteration += 1;
    const entry = {
      iter: loopState.iteration,
      time: new Date().toLocaleTimeString(),
      targetAxis: json.targetAxis || targetAxis || "auto",
      beforeBps: Number(json.beforeBps) || 0,
      afterBps: Number(json.afterBps) || 0,
      deltaBps: Number(json.deltaBps) || 0,
      accepted: Boolean(json.accepted),
      reason: json.reason || (json.accepted ? "improved" : "no_change"),
      changes: Array.isArray(json.appliedChanges) ? json.appliedChanges : []
    };
    loopState.history.unshift(entry);
    if (loopState.history.length > 200) loopState.history.length = 200;
    if (json.scorecard) loopState.lastScorecard = json.scorecard;

    if (entry.accepted && entry.deltaBps > 0) {
      loopState.consecutiveNoImprove = 0;
      loopState.axisCursor = 0;
    } else {
      loopState.consecutiveNoImprove += 1;
      loopState.axisCursor += 1;
    }

    // Keep browser episode cache aligned when Worker persisted changes
    if (json.accepted && json.episode) {
      try {
        const list = JSON.parse(localStorage.getItem(EPISODES_STORAGE_KEY) || "[]");
        const next = (Array.isArray(list) ? list : []).filter((x) => x.episodeId !== json.episode.episodeId);
        next.unshift(json.episode);
        localStorage.setItem(EPISODES_STORAGE_KEY, JSON.stringify(next));
      } catch { /* ignore */ }
      try {
        global.dispatchEvent(new CustomEvent("aikit:episode-updated", { detail: { episode: json.episode, rerender: false } }));
      } catch { /* ignore */ }
    }

    emitUpdate({ lastEntry: entry });
    return json;
  }

  async function runTick() {
    if (loopState.status !== "running" && loopState.status !== "monitoring") return;
    clearTimer();
    try {
      if (!loopState.lastScorecard) {
        loopState.lastScorecard = await fetchScorecard(loopState.episodeId);
        emitUpdate();
      }
      const curBps = Number(loopState.lastScorecard?.compositeBps) || 0;
      if (curBps >= loopState.targetScoreBps) {
        if (loopState.continuous) {
          loopState.status = "monitoring";
          emitUpdate({ message: `Target ${loopState.targetScoreBps} bps reached — monitoring.` });
          loopState.timerId = setTimeout(async () => {
            if (loopState.status !== "monitoring") return;
            try {
              loopState.lastScorecard = await fetchScorecard(loopState.episodeId);
              if ((Number(loopState.lastScorecard?.compositeBps) || 0) < loopState.targetScoreBps) {
                loopState.status = "running";
                loopState.consecutiveNoImprove = 0;
              }
            } catch { /* retry next interval */ }
            void runTick();
          }, Math.max(loopState.intervalMs * 2, 3000));
          return;
        }
        loopState.status = "completed";
        emitUpdate({ message: `Target reached (${curBps} bps >= ${loopState.targetScoreBps} bps).` });
        if (typeof loopState.onComplete === "function") loopState.onComplete(snapshotLoop());
        return;
      }

      if (!loopState.continuous && loopState.iteration >= loopState.maxIterations) {
        loopState.status = "completed";
        emitUpdate({ message: `Max iterations (${loopState.maxIterations}) reached.` });
        if (typeof loopState.onComplete === "function") loopState.onComplete(snapshotLoop());
        return;
      }

      if (!loopState.continuous && loopState.consecutiveNoImprove >= 3) {
        loopState.status = "completed";
        emitUpdate({ message: "Stopped safely after 3 consecutive non-improving iterations." });
        if (typeof loopState.onComplete === "function") loopState.onComplete(snapshotLoop());
        return;
      }

      loopState.status = "running";
      await stepOnce({ episodeId: loopState.episodeId, strictRatchet: loopState.strictRatchet });

      if (loopState.status !== "running") return;
      if (loopState.continuous && loopState.consecutiveNoImprove >= 3) {
        loopState.status = "monitoring";
        emitUpdate({ message: "Plateau reached — monitoring for episode edits." });
        loopState.timerId = setTimeout(() => {
          if (loopState.status !== "monitoring") return;
          loopState.consecutiveNoImprove = 0;
          loopState.axisCursor = 0;
          void runTick();
        }, Math.max(loopState.intervalMs * 2, 3000));
        return;
      }

      loopState.timerId = setTimeout(() => void runTick(), Math.max(300, loopState.intervalMs));
    } catch (err) {
      loopState.status = "stopped";
      emitUpdate({ error: String(err.message || err) });
      if (typeof loopState.onComplete === "function") loopState.onComplete(snapshotLoop());
    }
  }

  function start(opts = {}) {
    clearTimer();
    loopState.episodeId = opts.episodeId || loopState.episodeId;
    if (!loopState.episodeId) throw new Error("Select an episode before starting the refinement loop.");
    loopState.targetScoreBps = clampBps(opts.targetScoreBps ?? 9400, 9400);
    loopState.maxIterations = Math.max(1, Math.min(100, Math.trunc(Number(opts.maxIterations ?? 10))));
    loopState.continuous = Boolean(opts.continuous);
    loopState.intervalMs = Math.max(300, Math.min(60000, Math.trunc(Number(opts.intervalMs ?? 1500))));
    loopState.strictRatchet = opts.strictRatchet !== false;
    loopState.iteration = 0;
    loopState.consecutiveNoImprove = 0;
    loopState.axisCursor = 0;
    loopState.lastScorecard = opts.initialScorecard || null;
    loopState.onUpdate = opts.onUpdate || null;
    loopState.onComplete = opts.onComplete || null;
    loopState.status = "running";
    emitUpdate({ message: "Loop started." });
    void runTick();
    return snapshotLoop();
  }

  function pause() {
    clearTimer();
    if (loopState.status === "running" || loopState.status === "monitoring") {
      loopState.status = "paused";
      emitUpdate({ message: "Loop paused." });
    }
    return snapshotLoop();
  }

  function resume() {
    if (loopState.status === "paused") {
      loopState.status = "running";
      emitUpdate({ message: "Loop resumed." });
      void runTick();
    }
    return snapshotLoop();
  }

  function stop() {
    clearTimer();
    loopState.status = "stopped";
    emitUpdate({ message: "Loop stopped." });
    return snapshotLoop();
  }

  function clearHistory() {
    loopState.history = [];
    loopState.iteration = 0;
    loopState.consecutiveNoImprove = 0;
    emitUpdate({ message: "History cleared." });
    return snapshotLoop();
  }

  // Hydrate skills from Worker silently on page load
  void syncSkillsFromWorker();

  global.StudioSkills = {
    LENS_CYCLE,
    createDefaultSkills,
    normalizeSkill,
    normalizeSkillsList,
    loadSkills,
    saveSkills,
    syncSkillsFromWorker,
    resetSkills,
    getSkillById,
    getSkillsForStep,
    compileStepSkillsPrompt,
    scoreToGrade,
    computeLocalScorecard,
    fetchScorecard,
    renderScorecardHtml
  };

  global.StudioRefinementLoop = {
    getState: snapshotLoop,
    start,
    pause,
    resume,
    stop,
    stepOnce,
    clearHistory
  };
})(window);
