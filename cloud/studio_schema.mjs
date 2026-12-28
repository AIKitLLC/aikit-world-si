/**
 * Canonical Comic Studio domain schema, XSS-safe SVG/HTML renderers, multi-format exporters,
 * and HLC Last-Write-Wins (LWW) helpers shared identically across Cloudflare Workers and tests.
 */

export const STUDIO_LOCALES = Object.freeze(["vi-VN", "en-US", "ja-JP", "ko-KR"]);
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

export const RENDER_BACKENDS = Object.freeze([
  "svg-vector-native",
  "nano-banana-3-layered",
  "qwen-image-layered",
  "veo3-9x16-teaser",
  "kling-motion"
]);

export const BUBBLE_STYLES = Object.freeze(["ellipse", "shout", "thought", "caption", "tech"]);
export const LAYOUT_MODES = Object.freeze(["webtoon", "page", "widescreen", "diagonal"]);
export const SECURITY_TIERS = Object.freeze(["org_private", "tee_attested", "public_spot"]);

export function escapeXml(raw) {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function slugifyId(raw, fallback = "comic") {
  const s = String(raw ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return s || fallback;
}

export function safeHex(raw, fallback = "#0f766e") {
  return /^#[0-9a-fA-F]{6}$/.test(String(raw ?? "")) ? String(raw) : fallback;
}

export function compareLww(a, b) {
  const ams = Number(a?.writeMs ?? 0);
  const bms = Number(b?.writeMs ?? 0);
  if (ams !== bms) return ams > bms ? 1 : -1;
  const ac = Number(a?.hlcCounter ?? 0);
  const bc = Number(b?.hlcCounter ?? 0);
  if (ac !== bc) return ac > bc ? 1 : -1;
  const at = Number(a?.writerTier ?? 0);
  const bt = Number(b?.writerTier ?? 0);
  if (at !== bt) return at > bt ? 1 : -1;
  return 0;
}

export function advanceLwwClock(prevLww, writerTier = 3, nowMs = Date.now()) {
  const safeNow = Math.max(0, Math.trunc(Number(nowMs) || Date.now()));
  const pMs = Math.max(0, Math.trunc(Number(prevLww?.writeMs ?? 0)));
  const pCnt = Math.max(0, Math.trunc(Number(prevLww?.hlcCounter ?? 0)));
  if (safeNow > pMs) {
    return { writeMs: safeNow, hlcCounter: 0, writerTier, updatedAt: new Date(safeNow).toISOString() };
  }
  return { writeMs: pMs, hlcCounter: pCnt + 1, writerTier, updatedAt: new Date(pMs).toISOString() };
}

function defaultStages() {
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
        createdAt: new Date().toISOString()
      }
    ]
  }));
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

  const charId = "char-protagonist";
  const panels = [];
  for (let i = 1; i <= count; i++) {
    panels.push({
      panelIndex: i,
      title: `Panel ${i}`,
      camera: i === 1 ? "wide-establishing" : i === count ? "dramatic-splash" : "medium-two-shot",
      lens: i === 1 ? "24mm" : i === count ? "18mm" : "35mm",
      description: `Describe the action, framing, and lighting for Panel ${i}.`,
      blocking: "Lead character center frame",
      innerMonologue: "",
      backendSlug: "svg-vector-native",
      consistencyBps: 9000,
      layers: {
        background: { visible: true, kind: "svg", content: "", assetUrl: "", skyColor: "#0e1c24", groundColor: "#142934", note: "Environment backdrop" },
        character: { visible: true, kind: "svg", content: "", assetUrl: "", characterId: charId, pose: "standing", note: "Lead actor layer" },
        prop: { visible: true, kind: "svg", content: "", assetUrl: "", propType: "console", note: "Foreground prop" },
        fx: { visible: true, kind: "svg", content: "", assetUrl: "", fxType: i === count ? "burst" : "rain", note: "Lighting & particles" }
      },
      bubbles: Object.fromEntries(
        STUDIO_LOCALES.map((loc) => [
          loc,
          [
            {
              bubbleId: `p${i}-b1-${loc}`,
              speaker: loc === safeLocale ? "LEAD" : "LEAD",
              style: i === 1 ? "caption" : "ellipse",
              text: loc === safeLocale ? (i === 1 ? `${title} — Cảnh mở đầu.` : `Thoại khung ${i}...`) : "",
              sfx: i === count ? "BOOM!" : "",
              x: 16,
              y: 14,
              width: 248,
              readingOrder: 1
            }
          ]
        ])
      )
    });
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
      logline: "Summarize the episode conflict in one compelling sentence.",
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
    stages: defaultStages(),
    panels,
    releases: [],
    lww: { writeMs: nowMs, hlcCounter: 0, writerTier: 3, updatedAt: new Date(nowMs).toISOString() },
    createdAt: new Date(nowMs).toISOString()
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
  base.seriesTitle = "Cyber-Lotus";
  base.ownerApproved = true;
  base.world = {
    setting: "Neo-Saigon Sector 9 — Orbital Tether Tower, rain-soaked basalt decks at 02:14 AM.",
    lighting: "Monsoon night sky with teal beacon bloom (#0F766E) and warm amber warning strobes (#D97706).",
    artStyle: "Grounded Industrial Hard-Sci-Fi Graphic Novel",
    palette: ["#0f766e", "#d97706", "#0b151a", "#ccfbf1"]
  };
  base.characters = [
    {
      characterId: "char-linh",
      name: "Linh Tran",
      role: "Signal Engineer",
      primaryHex: "#0f766e",
      secondaryHex: "#ccfbf1",
      outfit: "Teal weatherproof pilot jacket with brass collar pins & optical visor",
      voiceAnchor: "Measured, observant, dry technical wit",
      lore: "Former orbital relay architect investigating unauthorized transmissions from dormant Tower 9."
    },
    {
      characterId: "char-kael",
      name: "Kael Vance",
      role: "Rooftop Recon",
      primaryHex: "#d97706",
      secondaryHex: "#fef3c7",
      outfit: "Amber-stitched ballistic poncho & monocular target visor",
      voiceAnchor: "Clipped, street-pragmatic, protective",
      lore: "Ex-salvage runner monitoring sweep drones across the lower sectors."
    }
  ];
  base.arc = {
    logline: "A dead orbital relay wakes up at 02:14 AM broadcasting Linh's own passkey signature just as recovery sweepers breach Tower 9.",
    act1: "Linh traces an impossible Morse carrier wave emitted by decommissioned Relay-09.",
    act2: "Decoding the handshake exposes Linh's own passkey while Kael spots incoming sweeper drones on the roof.",
    act3: "Before they can evacuate, the orbital tether core ignites into the monsoon sky.",
    cliffhanger: "Who signed the activation command with Linh's private key?",
    tensionCurve: [35, 52, 68, 84, 91, 97]
  };
  base.stages = [
    {
      step: 1, slug: "world_character_bible", status: "ready", selectedOptionId: "bible-opt-a", upstreamSnapshot: "",
      options: [
        { optionId: "bible-opt-a", label: "Option A", summary: "Hard-Sci-Fi Neo-Saigon (Teal #0F766E + Amber #D97706)", qualityBps: 9620, createdBy: "studio-creator", createdAt: new Date(nowMs).toISOString() },
        { optionId: "bible-opt-b", label: "Option B", summary: "High-Contrast Sumi-Ink Noir with selective teal accents", qualityBps: 9380, createdBy: "agent-architect", createdAt: new Date(nowMs).toISOString() },
        { optionId: "bible-opt-c", label: "Option C", summary: "Architectural Clear-Line Blueprint technical style", qualityBps: 9290, createdBy: "agent-architect", createdAt: new Date(nowMs).toISOString() }
      ]
    },
    {
      step: 2, slug: "story_arc_outline", status: "ready", selectedOptionId: "arc-opt-a", upstreamSnapshot: "",
      options: [
        { optionId: "arc-opt-a", label: "Option A", summary: "Silent Orbital Breach — tension [35,52,68,84,91,97]", qualityBps: 9540, createdBy: "studio-creator", createdAt: new Date(nowMs).toISOString() },
        { optionId: "arc-opt-b", label: "Option B", summary: "Dual-Timeline Memory Leak (future voice +48h)", qualityBps: 9490, createdBy: "agent-writer", createdAt: new Date(nowMs).toISOString() },
        { optionId: "arc-opt-c", label: "Option C", summary: "Rooftop Drone Pursuit cold-open", qualityBps: 9310, createdBy: "agent-writer", createdAt: new Date(nowMs).toISOString() }
      ]
    },
    {
      step: 3, slug: "scene_panel_script", status: "ready", selectedOptionId: "script-opt-a", upstreamSnapshot: "",
      options: [
        { optionId: "script-opt-a", label: "Option A", summary: "6-panel precision lens escalation (24mm -> 18mm splash)", qualityBps: 9560, createdBy: "studio-creator", createdAt: new Date(nowMs).toISOString() },
        { optionId: "script-opt-b", label: "Option B", summary: "Dialogue-minimal atmospheric cut", qualityBps: 9410, createdBy: "agent-writer", createdAt: new Date(nowMs).toISOString() }
      ]
    },
    {
      step: 4, slug: "storyboard_layout", status: "ready", selectedOptionId: "layout-opt-a", upstreamSnapshot: "",
      options: [
        { optionId: "layout-opt-a", label: "Option A", summary: "Dual Asymmetric Z-Page + 9:16 Webtoon Vertical Strip", qualityBps: 9510, createdBy: "studio-creator", createdAt: new Date(nowMs).toISOString() },
        { optionId: "layout-opt-b", label: "Option B", summary: "Anamorphic 2.39:1 Widescreen Letterbox Stack", qualityBps: 9320, createdBy: "agent-layout", createdAt: new Date(nowMs).toISOString() }
      ]
    },
    {
      step: 5, slug: "async_layered_render", status: "ready", selectedOptionId: "render-opt-a", upstreamSnapshot: "",
      options: [
        { optionId: "render-opt-a", label: "Option A", summary: "Nano-Banana-3 4-layer split + surgical P4 visor inpaint", qualityBps: 9640, createdBy: "coproc-mlx-01", createdAt: new Date(nowMs).toISOString() },
        { optionId: "render-opt-b", label: "Option B", summary: "Qwen-Image-Layered TEE soft halation pass", qualityBps: 9360, createdBy: "coproc-tee-02", createdAt: new Date(nowMs).toISOString() }
      ]
    },
    {
      step: 6, slug: "vector_bubbles_typesetting", status: "ready", selectedOptionId: "type-opt-vi", upstreamSnapshot: "",
      options: [
        { optionId: "type-opt-vi", label: "Option A", summary: "VI/EN/JP/KR editable vector speech bubbles + kinetic SFX", qualityBps: 9580, createdBy: "l10n-swarm", createdAt: new Date(nowMs).toISOString() }
      ]
    },
    {
      step: 7, slug: "continuity_qc_publish", status: "ready", selectedOptionId: "export-opt-a", upstreamSnapshot: "",
      options: [
        { optionId: "export-opt-a", label: "Option A", summary: "Omni-channel: Webtoon + CBZ + Print + Layered SVG + OTIO", qualityBps: 9590, createdBy: "owner-studio", createdAt: new Date(nowMs).toISOString() }
      ]
    }
  ];

  const defs = [
    {
      idx: 1, title: "Establishing Tower 9", camera: "high-crane", lens: "24mm", charId: "char-linh", pose: "distant", prop: "tower", fx: "beacon",
      desc: "Towering rain-drenched basalt elevator spine above Sector 9 under cyan mist.",
      lines: {
        "vi-VN": ["NARRATOR", "caption", "Khu 9 — Tháp Neo Quỹ Đạo, 02:14 sáng.", "RÀO RÀO"],
        "en-US": ["NARRATOR", "caption", "Sector 9 — Orbital Tether Tower, 02:14 AM.", "SHHH-RAIN"],
        "ja-JP": ["NARRATOR", "caption", "第9区・軌道エレベーター基部 午前02:14。", "ザーザー"],
        "ko-KR": ["NARRATOR", "caption", "제9구역 궤도 엘리베이터 타워, 새벽 02:14.", "쏴아아아"]
      }
    },
    {
      idx: 2, title: "Dormant Relay Awakens", camera: "two-shot", lens: "35mm", charId: "char-linh", pose: "duo", prop: "console", fx: "rain",
      desc: "Linh and Kael stand over the dusty Relay-09 deck pulsing with a live carrier signal.",
      lines: {
        "vi-VN": ["LINH", "ellipse", "Relay-09 đã tắt nguồn 7 năm... sao sóng mang vẫn phát?", "TÍT... TÍT"],
        "en-US": ["LINH", "ellipse", "Relay-09 went dark 7 years ago... why is its carrier live?", "BEEP... BEEP"],
        "ja-JP": ["LINH", "ellipse", "中継局09は7年前に停止したはず…なぜ搬送波が？", "ピッ…ピッ"],
        "ko-KR": ["LINH", "ellipse", "릴레이-09는 7년 전에 멈췄는데... 왜 반송파가 살아 있지?", "삐익... 삐익"]
      }
    },
    {
      idx: 3, title: "Morse Phase-Lock", camera: "macro-insert", lens: "85mm", charId: "char-linh", pose: "hands", prop: "oscilloscope", fx: "scanline",
      desc: "Close-up on the oscilloscope waveform locking onto the L3 orbital latch frequency.",
      lines: {
        "vi-VN": ["LINH", "tech", "Khóa pha Morse L3: Chốt thang máy quỹ đạo đang mở!", "RÈÈ—KHÓA"],
        "en-US": ["LINH", "tech", "L3 Morse phase-lock: the orbital elevator latch is cycling!", "KZZZT—LOCK"],
        "ja-JP": ["LINH", "tech", "L3モールス位相ロック完了――軌道ゲートが解錠中！", "ザザッ"],
        "ko-KR": ["LINH", "tech", "L3 모스 위상 잠금 확인 — 궤도 해치가 열리고 있어!", "지지직"]
      }
    },
    {
      idx: 4, title: "Passkey Reveal (Surgical Inpaint)", camera: "dutch-closeup", lens: "50mm", charId: "char-linh", pose: "closeup-visor", prop: "none", fx: "glow",
      desc: "Tight Dutch close-up of Linh's optical visor reflecting her own cryptographic passkey hash.",
      lines: {
        "vi-VN": ["LINH", "thought", "Không thể nào... chữ ký số này là Passkey của chính mình!", "THÌNH THỊCH"],
        "en-US": ["LINH", "thought", "Impossible... that signature matches my own Passkey!", "THUMP"],
        "ja-JP": ["LINH", "thought", "嘘でしょう…この署名鍵、私自身のパスキーよ！", "ドクン"],
        "ko-KR": ["LINH", "thought", "말도 안 돼... 이 서명 해시는 내 패스키와 똑같아!", "두근"]
      }
    },
    {
      idx: 5, title: "Sweepers on Roof Deck", camera: "low-angle", lens: "28mm", charId: "char-kael", pose: "action", prop: "rail", fx: "rain",
      desc: "Kael braces against the wind on Deck 9, spotlight beams cutting through the monsoon.",
      lines: {
        "vi-VN": ["KAEL", "shout", "Linh! Đội quét thu hồi vừa lên mái Tháp 9 — rút ngay!", "VÚT—BỘP"],
        "en-US": ["KAEL", "shout", "Linh! Sweepers breached Roof Deck 9 — pack up, now!", "WHOOSH"],
        "ja-JP": ["KAEL", "shout", "リン！回収部隊が第9屋上に突入した、撤収だ！", "シュバッ"],
        "ko-KR": ["KAEL", "shout", "린! 수색대가 9번 옥상까지 올라왔어, 당장 빠져나가자!", "휘이익"]
      }
    },
    {
      idx: 6, title: "Orbital Tether Ignition", camera: "vertical-splash", lens: "18mm", charId: "char-linh", pose: "duo", prop: "console", fx: "burst",
      desc: "Full vertical splash as a blinding amber-teal ring ignites around the tether core.",
      lines: {
        "vi-VN": ["LINH", "shout", "Không kịp đâu Kael — lõi cáp quỹ đạo vừa kích hoạt rồi!", "ẦM—CHÁY"],
        "en-US": ["LINH", "shout", "Too late, Kael — the orbital tether core just ignited!", "BOOOM!"],
        "ja-JP": ["LINH", "shout", "間に合わないカエル――軌道テザーが点火した！", "ゴゴゴォン"],
        "ko-KR": ["LINH", "shout", "늦었어 카엘 — 궤도 테더 코어가 점화됐어!", "쿠구구궁"]
      }
    }
  ];

  base.panels = defs.map((d) => ({
    panelIndex: d.idx,
    title: d.title,
    camera: d.camera,
    lens: d.lens,
    description: d.desc,
    blocking: d.pose === "duo" ? "Linh left, Kael right" : "Single subject focal anchor",
    innerMonologue: d.idx === 4 ? "How did my passkey leave my hardware enclave?" : "",
    backendSlug: d.idx === 4 ? "nano-banana-3-layered" : "svg-vector-native",
    consistencyBps: d.idx === 4 ? 9640 : 9500,
    layers: {
      background: { visible: true, kind: "svg", content: "", assetUrl: "", skyColor: "#0c1921", groundColor: "#12242e", note: "Sector 9 rainy skyline" },
      character: { visible: true, kind: "svg", content: "", assetUrl: "", characterId: d.charId, pose: d.pose, note: d.idx === 4 ? "Surgical visor inpaint v2 (75% CAS reuse)" : "Character rig layer" },
      prop: { visible: true, kind: "svg", content: "", assetUrl: "", propType: d.prop, note: "Panel prop layer" },
      fx: { visible: true, kind: "svg", content: "", assetUrl: "", fxType: d.fx, note: "Rain & atmospheric glow" }
    },
    bubbles: Object.fromEntries(
      STUDIO_LOCALES.map((loc) => [
        loc,
        [
          {
            bubbleId: `p${d.idx}-b1-${loc}`,
            speaker: d.lines[loc][0],
            style: d.lines[loc][1],
            text: d.lines[loc][2],
            sfx: d.lines[loc][3],
            x: 14,
            y: 12,
            width: 268,
            readingOrder: 1
          }
        ]
      ])
    )
  }));
  return base;
}

function wrapBubbleLines(text, maxWidthPx) {
  const clean = String(text || "").trim().replace(/\s+/g, " ");
  if (!clean) return [];
  const maxUnits = Math.max(18, (maxWidthPx - 22) / 5.55);
  const charW = (ch) => {
    const code = ch.codePointAt(0) || 0;
    if (
      (code >= 0x1100 && code <= 0x11ff) ||
      (code >= 0x2e80 && code <= 0x9fff) ||
      (code >= 0xac00 && code <= 0xd7af) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xff00 && code <= 0xff60)
    ) {
      return 1.72;
    }
    if (/[A-ZMWĐ]/.test(ch)) return 1.18;
    if (/[iljt.,:'!;|()\[\] ]/.test(ch)) return 0.56;
    return 0.96;
  };
  const strW = (s) => Array.from(s).reduce((a, ch) => a + charW(ch), 0);
  const tokens = clean.match(/\S+\s*/g) || [clean];
  const lines = [];
  let cur = "";
  for (const tok of tokens) {
    if (strW(cur + tok) <= maxUnits) {
      cur += tok;
    } else {
      if (cur.trim()) lines.push(cur.trim());
      cur = "";
      if (strW(tok.trim()) <= maxUnits) {
        cur = tok;
      } else {
        let chunk = "";
        for (const ch of Array.from(tok)) {
          if (strW(chunk + ch) > maxUnits && chunk.trim()) {
            lines.push(chunk.trim());
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        cur = chunk;
      }
    }
  }
  if (cur.trim()) lines.push(cur.trim());
  if (lines.length > 4) {
    const keep = lines.slice(0, 4);
    keep[3] = keep[3].replace(/[.,;:!?…]*$/, "") + "…";
    return keep;
  }
  return lines;
}

export function renderPanelSvg(episode, panel, locale, opts = {}) {
  const showSafeZones = opts.showSafeZones === true;
  const activeLoc = locale || episode.activeLocale || episode.defaultLocale || "vi-VN";
  const chars = episode.characters || [];
  const primaryChar = chars.find((c) => c.characterId === panel.layers?.character?.characterId) || chars[0] || {
    primaryHex: "#0f766e",
    secondaryHex: "#ccfbf1",
    name: "Lead"
  };
  const altChar = chars.find((c) => c.characterId !== primaryChar.characterId) || {
    primaryHex: "#d97706",
    secondaryHex: "#fef3c7"
  };
  const linhCol = safeHex(primaryChar.primaryHex, "#0f766e");
  const altCol = safeHex(altChar.primaryHex, "#d97706");
  const bg = panel.layers?.background || { visible: true };
  const ch = panel.layers?.character || { visible: true };
  const pr = panel.layers?.prop || { visible: true };
  const fx = panel.layers?.fx || { visible: true };

  const renderLayerMedia = (layer, fallbackSvg) => {
    if (!layer || layer.visible === false) return "";
    if (layer.assetUrl && /^(\/v1\/studio\/assets\/|data:image\/(png|jpeg|webp|svg\+xml);base64,|https:\/\/)/.test(layer.assetUrl)) {
      return `<image href="${escapeXml(layer.assetUrl)}" x="0" y="0" width="360" height="220" preserveAspectRatio="xMidYMid slice" />`;
    }
    return fallbackSvg;
  };

  const bgFallback = `<g data-layer="background">
    <rect x="0" y="0" width="360" height="220" fill="${escapeXml(safeHex(bg.skyColor, "#0c1921"))}" />
    <path d="M0 166 L94 140 L192 154 L288 126 L360 144 L360 220 L0 220 Z" fill="${escapeXml(safeHex(bg.groundColor, "#12242e"))}" />
    <rect x="26" y="54" width="38" height="112" fill="#132530" />
    <rect x="292" y="42" width="44" height="124" fill="#142834" />
    ${fx.fxType === "beacon" || fx.fxType === "burst" ? '<line x1="180" y1="0" x2="180" y2="170" stroke="#14b8a6" stroke-width="4" stroke-opacity="0.52" />' : ""}
  </g>`;

  const propFallback = pr.propType === "none" ? "" : pr.propType === "oscilloscope" || pr.propType === "console"
    ? `<g data-layer="prop"><rect x="34" y="136" width="292" height="66" rx="8" fill="#17242c" stroke="${linhCol}" stroke-width="2" />
       <polyline points="52,168 86,168 98,148 114,186 130,152 148,174 176,168 214,168 228,146 244,184 264,168 308,168" fill="none" stroke="#2dd4bf" stroke-width="2.4" /></g>`
    : `<g data-layer="prop"><rect x="18" y="174" width="112" height="32" rx="5" fill="#1a2830" stroke="#354c59" stroke-width="1.5" /></g>`;

  let charFallback = "";
  if (ch.pose === "closeup-visor") {
    charFallback = `<g data-layer="character">
      <path d="M104 220 L124 128 L236 128 L256 220 Z" fill="${linhCol}" stroke="#f59e0b" stroke-width="2.4" />
      <circle cx="180" cy="102" r="34" fill="#dbe6ec" />
      <rect x="148" y="91" width="64" height="16" rx="6" fill="#0b151a" stroke="#5eead4" stroke-width="2" />
      <ellipse cx="165" cy="99" rx="8" ry="4.5" fill="#5eead4" />
      <ellipse cx="195" cy="99" rx="8" ry="4.5" fill="#5eead4" />
    </g>`;
  } else if (ch.pose === "duo") {
    charFallback = `<g data-layer="character">
      <path d="M88 220 L104 134 L156 134 L170 220 Z" fill="${linhCol}" stroke="#ccfbf1" stroke-width="1.8" />
      <circle cx="130" cy="112" r="19" fill="#e2e8f0" />
      <path d="M196 220 L212 128 L268 128 L284 220 Z" fill="${altCol}" stroke="#fef3c7" stroke-width="1.8" />
      <circle cx="240" cy="106" r="20" fill="#e2e8f0" />
    </g>`;
  } else if (ch.pose === "action") {
    charFallback = `<g data-layer="character">
      <path d="M142 220 L166 118 L242 118 L266 220 Z" fill="${linhCol}" stroke="#fef3c7" stroke-width="2" />
      <circle cx="204" cy="94" r="23" fill="#e2e8f0" />
      <circle cx="212" cy="93" r="6" fill="#f59e0b" />
    </g>`;
  } else {
    charFallback = `<g data-layer="character">
      <path d="M150 220 L164 140 L198 140 L212 220 Z" fill="${linhCol}" />
      <circle cx="181" cy="124" r="15" fill="#e2e8f0" />
    </g>`;
  }

  const fxFallback = `<g data-layer="fx">
    ${fx.fxType === "rain" || fx.fxType === "beacon" ? '<line x1="42" y1="8" x2="22" y2="212" stroke="#2dd4bf" stroke-opacity="0.28" stroke-width="1.3" /><line x1="142" y1="8" x2="120" y2="212" stroke="#2dd4bf" stroke-opacity="0.24" stroke-width="1.3" /><line x1="274" y1="8" x2="254" y2="212" stroke="#2dd4bf" stroke-opacity="0.28" stroke-width="1.3" />' : ""}
    ${fx.fxType === "burst" ? '<circle cx="180" cy="76" r="34" fill="none" stroke="#f59e0b" stroke-width="3" stroke-dasharray="6 4" />' : ""}
    ${fx.fxType === "glow" ? '<circle cx="180" cy="98" r="56" fill="#14b8a6" fill-opacity="0.14" />' : ""}
  </g>`;

  const safeZoneSvg = showSafeZones
    ? `<rect x="10" y="10" width="340" height="62" rx="6" fill="none" stroke="#f59e0b" stroke-width="1" stroke-dasharray="4 4" opacity="0.65" />`
    : "";

  const bubbleList = ((panel.bubbles && panel.bubbles[activeLoc]) || [])
    .slice()
    .sort((a, b) => Number(a.readingOrder || 1) - Number(b.readingOrder || 1));

  const secName = (altChar.name || "").toUpperCase();
  const bubblesSvg = bubbleList
    .filter((b) => (b.text && b.text.trim()) || (b.sfx && b.sfx.trim()))
    .map((b) => {
      const bx = Math.max(6, Math.min(280, Number(b.x ?? 14)));
      const by = Math.max(6, Math.min(170, Number(b.y ?? 12)));
      const bw = Math.max(120, Math.min(336 - bx, Number(b.width ?? 268)));
      const isShout = b.style === "shout";
      const isTech = b.style === "tech";
      const isCaption = b.style === "caption";
      const fill = isShout ? "#fef3c7" : isTech ? "#ecfeff" : isCaption ? "#0f172a" : "#f8fafc";
      const stroke = isShout ? "#b45309" : isTech ? "#0e7490" : isCaption ? "#f59e0b" : "#0f172a";
      const textFill = isCaption ? "#f8fafc" : "#0f172a";
      const lines = wrapBubbleLines(b.text, bw);
      const bh = Math.max(38, 22 + lines.length * 14);
      const speakerUp = String(b.speaker || "").trim().toUpperCase();
      const tailRight = ch.pose === "duo" && secName && speakerUp.includes(secName.split(" ")[0]);
      const tailX = tailRight ? Math.min(bx + bw - 54, Math.max(bx + 150, 218)) : bx + 62;
      const tail = isCaption
        ? ""
        : `<polygon points="${tailX},${by + bh} ${tailX + 14},${by + bh + 12} ${tailX + 16},${by + bh}" fill="${fill}" stroke="${stroke}" stroke-width="1.2" /><line x1="${tailX + 1}" y1="${by + bh}" x2="${tailX + 15}" y2="${by + bh}" stroke="${fill}" stroke-width="2.5" />`;
      const sfxSvg = b.sfx && String(b.sfx).trim()
        ? `<rect x="242" y="184" width="106" height="24" rx="6" fill="#0c151a" stroke="#f59e0b" stroke-width="1.4" />
           <text x="295" y="200" text-anchor="middle" fill="#f59e0b" font-size="9" font-weight="700" font-family="monospace">${escapeXml(String(b.sfx).slice(0, 14))}</text>`
        : "";
      const textEls = lines.map((ln, idx) => `<text x="${bx + 11}" y="${by + 28 + idx * 14}" fill="${textFill}" font-size="9.6" font-weight="700" font-family="sans-serif">${escapeXml(ln)}</text>`).join("");
      const txtSvg = lines.length
        ? `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="${isCaption ? 4 : isTech ? 6 : 12}" fill="${fill}" stroke="${stroke}" stroke-width="2" />
           ${tail}
           <text x="${bx + 11}" y="${by + 14}" fill="#0d9488" font-size="8.2" font-weight="700" font-family="monospace">${escapeXml(String(b.speaker || "").slice(0, 22))}</text>
           ${textEls}`
        : "";
      return `<g data-layer="vector-bubble" data-bubble-id="${escapeXml(b.bubbleId)}">${txtSvg}${sfxSvg}</g>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 220" width="360" height="220" style="width:100%;height:auto;display:block;" role="img" aria-label="${escapeXml(panel.title || `Panel ${panel.panelIndex}`)}">
    <rect x="0" y="0" width="360" height="220" rx="6" fill="#081014" />
    ${renderLayerMedia(bg, bgFallback)}
    ${renderLayerMedia(pr, propFallback)}
    ${renderLayerMedia(ch, charFallback)}
    ${renderLayerMedia(fx, fxFallback)}
    ${safeZoneSvg}
    ${bubblesSvg}
  </svg>`;
}

export function evaluateEpisodeQc(episode, wasmExports = null) {
  const panels = episode.panels || [];
  const chars = episode.characters || [];
  const loc = episode.activeLocale || episode.defaultLocale || "vi-VN";
  const allValidColors = chars.length > 0 && chars.every((c) => /^#[0-9a-fA-F]{6}$/.test(c.primaryHex || ""));
  const panelConsistency = panels.length
    ? Math.round(panels.reduce((acc, p) => acc + Number(p.consistencyBps || 9000), 0) / panels.length)
    : 0;
  const consistencyBps = allValidColors ? Math.min(9900, panelConsistency) : Math.min(7900, panelConsistency);

  const hasDescriptions = panels.filter((p) => (p.description || "").trim().length >= 8).length;
  const spatialBps = panels.length ? Math.round((hasDescriptions / panels.length) * 9500) : 0;

  const filledBubbles = panels.filter((p) => {
    const bs = (p.bubbles && p.bubbles[loc]) || [];
    return bs.some((b) => (b.text || "").trim().length > 0);
  }).length;
  const dialogueBps = panels.length ? Math.round((filledBubbles / panels.length) * 9600) : 0;

  const layoutOk = LAYOUT_MODES.includes(episode.layout?.mode) && panels.length >= 1;
  const layoutBps = layoutOk ? 9460 : 7200;

  const weightedOodaBps = wasmExports
    ? wasmExports.world_wasm_weighted_ooda_bps(consistencyBps, spatialBps, dialogueBps, layoutBps)
    : Math.floor((consistencyBps * 35 + spatialBps * 25 + dialogueBps * 20 + layoutBps * 20) / 100);

  const eligible = wasmExports
    ? wasmExports.world_wasm_release_eligible(
        consistencyBps,
        spatialBps,
        dialogueBps,
        layoutBps,
        episode.ownerApproved ? 1 : 0
      ) === 1
    : Boolean(episode.ownerApproved && consistencyBps >= 8500 && weightedOodaBps >= 8400);

  const issues = [];
  if (!chars.length) issues.push("Add at least 1 character in Step 1 (World & Cast).");
  if (!allValidColors) issues.push("Every character needs a valid #RRGGBB primaryHex color.");
  if (consistencyBps < 8500) issues.push(`Character consistency ${consistencyBps} bps < 8500 bps floor.`);
  if (filledBubbles < panels.length) issues.push(`${panels.length - filledBubbles} panel(s) missing dialogue in locale ${loc}.`);
  if (!episode.ownerApproved) issues.push("Owner Approval Hard Gate is OFF (Step 7).");

  return {
    locale: loc,
    panelCount: panels.length,
    characterCount: chars.length,
    consistencyBps,
    spatialBps,
    dialogueBps,
    layoutBps,
    weightedOodaBps,
    ownerApproved: Boolean(episode.ownerApproved),
    eligibleToPublish: eligible,
    issues
  };
}

export function exportEpisode(episode, format, locale) {
  const loc = locale || episode.activeLocale || episode.defaultLocale || "vi-VN";
  const panels = episode.panels || [];
  if (format === "comicinfo_xml") {
    const body = `<?xml version="1.0" encoding="utf-8"?>
<ComicInfo>
  <Series>${escapeXml(episode.seriesTitle || episode.seriesSlug)}</Series>
  <Title>${escapeXml(episode.title)}</Title>
  <Summary>${escapeXml(episode.arc?.logline || "")}</Summary>
  <Genre>${escapeXml(episode.genre || "")}</Genre>
  <LanguageISO>${escapeXml(loc.slice(0, 2))}</LanguageISO>
  <PageCount>${panels.length}</PageCount>
  <Notes>Generated by AIKit-WORLD SI Pure-Alien Comic Studio (AlienDB-on-R2)</Notes>
</ComicInfo>\n`;
    return { filename: `${episode.episodeId}-ComicInfo.xml`, contentType: "application/xml; charset=utf-8", body };
  }
  if (format === "markdown_script") {
    const lines = [
      `# ${episode.title}`,
      ``,
      `- **Series:** ${episode.seriesTitle || episode.seriesSlug} (\`${episode.seriesSlug}\`)`,
      `- **Genre:** ${episode.genre}`,
      `- **Locale:** ${loc}`,
      `- **Logline:** ${episode.arc?.logline || ""}`,
      ``,
      `## Cast`,
      ...(episode.characters || []).map((c) => `- **${c.name}** (${c.role}) — \`${c.primaryHex}\` · ${c.outfit}`),
      ``,
      `## Panels`,
      ...panels.flatMap((p) => {
        const bs = (p.bubbles && p.bubbles[loc]) || [];
        return [
          `### Panel ${p.panelIndex}: ${p.title || ""} (\`${p.lens} · ${p.camera}\`)`,
          p.description || "",
          ...bs.map((b) => `- **${b.speaker} [${b.style}]:** ${b.text}${b.sfx ? ` *(SFX: ${b.sfx})*` : ""}`),
          ""
        ];
      })
    ];
    return { filename: `${episode.episodeId}-${loc}.md`, contentType: "text/markdown; charset=utf-8", body: lines.join("\n") };
  }
  if (format === "otio_9x16") {
    const otio = {
      OTIO_SCHEMA: "Timeline.1",
      name: `${episode.title} (9:16 Teaser)`,
      metadata: { locale: loc, generator: "aikit-world-si-studio", episodeId: episode.episodeId },
      tracks: {
        OTIO_SCHEMA: "Stack.1",
        children: [
          {
            OTIO_SCHEMA: "Track.1",
            kind: "Video",
            name: "Comic Panels",
            children: panels.map((p) => ({
              OTIO_SCHEMA: "Clip.1",
              name: `Panel ${p.panelIndex} (${p.lens})`,
              source_range: { OTIO_SCHEMA: "TimeRange.1", start_time: { value: 0, rate: 24 }, duration: { value: 72, rate: 24 } },
              metadata: { camera: p.camera, backend: p.backendSlug }
            }))
          }
        ]
      }
    };
    return { filename: `${episode.episodeId}-9x16.otio.json`, contentType: "application/json; charset=utf-8", body: JSON.stringify(otio, null, 2) };
  }
  if (format === "layered_svg_json") {
    const bundle = {
      schema: "aikit.layered-svg.v1",
      episodeId: episode.episodeId,
      title: episode.title,
      locale: loc,
      panels: panels.map((p) => ({
        panelIndex: p.panelIndex,
        title: p.title,
        svg: renderPanelSvg(episode, p, loc, { showSafeZones: false }),
        layers: p.layers
      }))
    };
    return { filename: `${episode.episodeId}-layered-svg.json`, contentType: "application/json; charset=utf-8", body: JSON.stringify(bundle, null, 2) };
  }
  const isPrint = format === "print_html";
  const panelBlocks = panels
    .map(
      (p) => `<figure class="panel"><figcaption>Panel ${p.panelIndex} &middot; ${escapeXml(p.lens)} ${escapeXml(p.camera)}</figcaption>${renderPanelSvg(episode, p, loc)}</figure>`
    )
    .join("\n");
  const html = `<!DOCTYPE html>
<html lang="${escapeXml(loc.slice(0, 2))}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeXml(episode.title)} (${escapeXml(loc)})</title>
<style>
  body { margin: 0; font-family: system-ui, sans-serif; background: ${isPrint ? "#ffffff" : "#0b1115"}; color: ${isPrint ? "#111827" : "#ecf3f6"}; }
  main { max-width: ${isPrint ? "960px" : "520px"}; margin: 0 auto; padding: 24px 16px; }
  h1 { font-size: 1.5rem; margin: 0 0 6px; }
  .sub { opacity: 0.72; font-size: 0.9rem; margin-bottom: 20px; }
  .grid { display: grid; grid-template-columns: ${isPrint ? "repeat(2, 1fr)" : "1fr"}; gap: ${Number(episode.layout?.gutterPx ?? 16)}px; }
  .panel { margin: 0; border: 1px solid ${isPrint ? "#cbd5e1" : "#243640"}; border-radius: 8px; padding: 8px; background: #081014; }
  figcaption { font-size: 11px; color: #94a3b8; margin-bottom: 6px; font-family: monospace; }
  @media print { body { background: #fff; color: #000; } .panel { break-inside: avoid; } }
</style>
</head>
<body><main>
<h1>${escapeXml(episode.title)}</h1>
<div class="sub">${escapeXml(episode.seriesTitle || episode.seriesSlug)} &middot; ${escapeXml(loc)} &middot; ${panels.length} panels</div>
<div class="grid">${panelBlocks}</div>
</main></body></html>`;
  return {
    filename: `${episode.episodeId}-${isPrint ? "print" : "webtoon"}-${loc}.html`,
    contentType: "text/html; charset=utf-8",
    body: html
  };
}

export function searchEpisodeContent(episode, query) {
  const q = String(query ?? "").trim().toLowerCase();
  const hits = [];
  if (!q) return hits;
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
