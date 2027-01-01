/**
 * Shared client-side Comic Studio pure helpers:
 * - XSS-safe SVG panel & turnaround renderer
 * - Zero-dependency CBZ (STORE-mode ZIP) binary packager
 * - Blank / Starter Cyber-Lotus episode builders
 * - 4-axis Continuity QC via Pure-Alien WASM (world_wasm_weighted_ooda_bps / world_wasm_release_eligible)
 */
(function (global) {
  "use strict";

  const LOCALES = ["vi-VN", "en-US", "ja-JP", "ko-KR"];
  const LAYOUT_MODES = ["webtoon", "page", "widescreen", "diagonal"];
  const SECURITY_TIERS = ["org_private", "tee_attested", "public_spot"];
  const POSE_TYPES = ["standing", "distant", "duo", "hands", "closeup-visor", "action"];
  const PROP_TYPES = ["tower", "console", "oscilloscope", "rail", "none"];
  const FX_TYPES = ["rain", "beacon", "burst", "glow", "scanline", "none"];
  const STAGE_NAMES = [
    "",
    "World & Cast",
    "Story Arc",
    "Panel Script",
    "Layout",
    "Artwork Layers",
    "Bubbles & L10n",
    "QC & Export"
  ];
  const BACKENDS = [
    "svg-vector-native",
    "nano-banana-3-layered",
    "qwen-image-layered",
    "veo3-9x16-teaser",
    "kling-motion"
  ];
  const BUBBLE_STYLES = ["ellipse", "shout", "thought", "caption", "tech"];

  function esc(raw) {
    return String(raw ?? "")
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function hasTraversal(raw) {
    const s = String(raw ?? "");
    return s.includes("\0") || s.includes("\\") || /(?:^|[/?#])\.{2}(?:[/?#]|$)/.test(s) || s.includes("..") || /%2e|%2f|%5c|%00/i.test(s);
  }

  function safeAssetUrl(raw) {
    const s = String(raw ?? "").trim();
    if (!s || s.length > 2048 || /[\u0000-\u001f\u007f\s]/.test(s)) return "";
    if (/^\/v1\/studio\/assets\/[0-9a-f]{64}$/i.test(s)) return s;
    if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(s)) return s;
    if (/^https:\/\/[A-Za-z0-9.-]+(?::\d+)?\/[^\s"'<>\\]*$/i.test(s)) {
      try {
        const u = new URL(s);
        return u.protocol === "https:" && !u.username && !u.password && !hasTraversal(u.pathname) ? s : "";
      } catch {
        return "";
      }
    }
    return "";
  }

  function safeHex(raw, fb) {
    return /^#[0-9a-fA-F]{6}$/.test(String(raw ?? "")) ? String(raw) : fb;
  }

  function slugify(raw, fb) {
    const s = String(raw ?? "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48);
    return s || fb || "comic";
  }

  const MAX_SAFE_MS = 8640000000000000;

  function safeMs(v, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, Math.min(MAX_SAFE_MS, Math.trunc(n)));
  }

  function compareLww(a, b) {
    const ams = safeMs(a?.writeMs, 0), bms = safeMs(b?.writeMs, 0);
    if (ams !== bms) return ams > bms ? 1 : -1;
    const ac = Math.max(0, Math.trunc(Number.isFinite(Number(a?.hlcCounter)) ? Number(a.hlcCounter) : 0));
    const bc = Math.max(0, Math.trunc(Number.isFinite(Number(b?.hlcCounter)) ? Number(b.hlcCounter) : 0));
    if (ac !== bc) return ac > bc ? 1 : -1;
    const at = Math.max(0, Math.trunc(Number.isFinite(Number(a?.writerTier)) ? Number(a.writerTier) : 0));
    const bt = Math.max(0, Math.trunc(Number.isFinite(Number(b?.writerTier)) ? Number(b.writerTier) : 0));
    if (at !== bt) return at > bt ? 1 : -1;
    return 0;
  }

  function advanceLww(prev, writerTier, nowMs) {
    const t = safeMs(nowMs, Date.now());
    const pm = safeMs(prev?.writeMs, 0);
    const pc = Math.max(0, Math.trunc(Number.isFinite(Number(prev?.hlcCounter)) ? Number(prev.hlcCounter) : 0));
    if (t > pm) return { writeMs: t, hlcCounter: 0, writerTier, updatedAt: new Date(t).toISOString() };
    return { writeMs: pm, hlcCounter: pc + 1, writerTier, updatedAt: new Date(pm).toISOString() };
  }

  function createBlankEpisode(opts) {
    const o = opts || {};
    const nowMs = Date.now();
    const seriesSlug = slugify(o.seriesSlug || "my-comic", "my-comic");
    const episodeId = slugify(o.episodeId || `${seriesSlug}-${String(nowMs).slice(-5)}`, "ep-01");
    const title = String(o.title || "Untitled Episode").trim();
    const genre = String(o.genre || "Sci-Fi");
    const loc = LOCALES.includes(o.locale) ? o.locale : "vi-VN";
    const securityTier = o.securityTier || "org_private";
    const count = Math.max(1, Math.min(24, Math.trunc(Number(o.panelCount) || 4)));
    const charId = "char-lead";

    const panels = [];
    for (let i = 1; i <= count; i++) {
      panels.push({
        panelIndex: i,
        title: `Panel ${i}`,
        camera: i === 1 ? "wide-establishing" : i === count ? "dramatic-splash" : "medium-shot",
        lens: i === 1 ? "24mm" : i === count ? "18mm" : "35mm",
        description: `Framing and action note for Panel ${i}.`,
        blocking: "Lead character center frame",
        innerMonologue: "",
        backendSlug: "svg-vector-native",
        consistencyBps: 9100,
        layers: {
          background: { visible: true, kind: "svg", assetUrl: "", skyColor: "#0e1c24", groundColor: "#142934", note: "Backdrop" },
          character: { visible: true, kind: "svg", assetUrl: "", characterId: charId, pose: i === count ? "action" : "standing", note: "Lead" },
          prop: { visible: true, kind: "svg", assetUrl: "", propType: i % 2 === 0 ? "console" : "rail", note: "Props" },
          fx: { visible: true, kind: "svg", assetUrl: "", fxType: i === count ? "burst" : "rain", note: "FX" }
        },
        bubbles: Object.fromEntries(
          LOCALES.map((l) => [
            l,
            [
              {
                bubbleId: `p${i}-b1-${l}`,
                speaker: "LEAD",
                style: i === 1 ? "caption" : "ellipse",
                text: l === loc ? (i === 1 ? `${title} — Cảnh mở đầu.` : `Lời thoại khung ${i}...`) : "",
                sfx: i === count ? "BOOM!" : "",
                x: 14,
                y: 12,
                width: 260,
                readingOrder: 1
              }
            ]
          ])
        )
      });
    }

    return {
      schemaVersion: "2.0",
      episodeId,
      seriesSlug,
      seriesTitle: String(o.seriesTitle || title),
      title,
      genre,
      defaultLocale: loc,
      activeLocale: loc,
      securityTier,
      ownerApproved: false,
      status: "draft",
      world: {
        setting: "Describe the setting, architecture, and era.",
        lighting: "Teal & amber cinematic contrast",
        artStyle: "Graphic novel linework",
        palette: ["#0f766e", "#d97706", "#0e1c24", "#ecf3f6"]
      },
      characters: [
        {
          characterId: charId,
          name: "Lead Character",
          role: "Protagonist",
          primaryHex: "#0f766e",
          secondaryHex: "#ccfbf1",
          outfit: "Signature jacket",
          voiceAnchor: "Direct, observant",
          lore: "Main character background and goals."
        }
      ],
      arc: {
        logline: DEFAULT_ARC_LOGLINE,
        act1: "Opening hook and inciting discovery.",
        act2: "Rising tension and twist.",
        act3: "Climax and resolution.",
        cliffhanger: "Hook leading into next episode.",
        tensionCurve: panels.map((_, idx) => Math.min(98, 32 + Math.round((idx / Math.max(1, count - 1)) * 64)))
      },
      layout: { mode: "page", gutterPx: 14, columns: 2, pageWidth: 1200, webtoonWidth: 800, showSafeZones: false },
      stages: [1, 2, 3, 4, 5, 6, 7].map((step) => ({
        step,
        slug: STAGE_NAMES[step].toLowerCase().replace(/[^a-z0-9]+/g, "_"),
        status: "ready",
        selectedOptionId: `s${step}-opt-a`,
        upstreamSnapshot: "",
        options: [
          {
            optionId: `s${step}-opt-a`,
            label: "Option A",
            summary: `Primary ${STAGE_NAMES[step]} branch`,
            qualityBps: 9400,
            createdBy: "studio-creator",
            createdAt: new Date(nowMs).toISOString()
          }
        ]
      })),
      panels,
      releases: [],
      lww: { writeMs: nowMs, hlcCounter: 0, writerTier: 1, updatedAt: new Date(nowMs).toISOString() },
      createdAt: new Date(nowMs).toISOString()
    };
  }

  function createStarterCyberLotus() {
    const nowMs = Date.now();
    const ep = createBlankEpisode({
      episodeId: "cyber-lotus-ep01",
      seriesSlug: "cyber-lotus",
      seriesTitle: "Cyber-Lotus",
      title: "Cyber-Lotus — Ep.01: Signal Above Sector 9",
      genre: "Hard Sci-Fi / Cyberpunk",
      locale: "vi-VN",
      securityTier: "tee_attested",
      panelCount: 6
    });
    ep.ownerApproved = true;
    ep.world = {
      setting: "Neo-Saigon Sector 9 — Orbital Tether Tower, rain-soaked basalt decks at 02:14 AM.",
      lighting: "Monsoon night sky with teal beacon bloom (#0F766E) and warm amber strobes (#D97706).",
      artStyle: "Grounded Industrial Hard-Sci-Fi Graphic Novel",
      palette: ["#0f766e", "#d97706", "#0b151a", "#ccfbf1"]
    };
    ep.characters = [
      {
        characterId: "char-linh",
        name: "Linh Tran",
        role: "Signal Engineer",
        primaryHex: "#0f766e",
        secondaryHex: "#ccfbf1",
        outfit: "Teal weatherproof pilot jacket with brass collar pins & optical visor",
        voiceAnchor: "Measured, observant, dry technical wit",
        lore: "Former orbital relay architect investigating unauthorized transmissions from Tower 9."
      },
      {
        characterId: "char-kael",
        name: "Kael Vance",
        role: "Rooftop Recon",
        primaryHex: "#d97706",
        secondaryHex: "#fef3c7",
        outfit: "Amber-stitched ballistic poncho & monocular target visor",
        voiceAnchor: "Clipped, street-pragmatic, protective",
        lore: "Ex-salvage runner tracking recovery sweepers across lower Sector 9."
      }
    ];
    ep.arc = {
      logline: "A dead orbital relay wakes up at 02:14 AM broadcasting Linh's own passkey signature just as recovery sweepers breach Tower 9.",
      act1: "Linh traces an impossible Morse carrier wave emitted by dormant Relay-09.",
      act2: "Decoding exposes Linh's passkey while Kael spots incoming sweeper drones on the roof.",
      act3: "The orbital tether core ignites before they can evacuate.",
      cliffhanger: "Who signed the activation command with Linh's private key?",
      tensionCurve: [35, 52, 68, 84, 91, 97]
    };
    ep.stages = [
      {
        step: 1, slug: "world_character_bible", status: "ready", selectedOptionId: "bible-opt-a", upstreamSnapshot: "",
        options: [
          { optionId: "bible-opt-a", label: "Option A", summary: "Hard-Sci-Fi Neo-Saigon (#0F766E + #D97706)", qualityBps: 9620 },
          { optionId: "bible-opt-b", label: "Option B", summary: "Sumi-Ink Monochrome Noir", qualityBps: 9380 },
          { optionId: "bible-opt-c", label: "Option C", summary: "Clear-Line Technical Blueprint", qualityBps: 9290 }
        ]
      },
      {
        step: 2, slug: "story_arc_outline", status: "ready", selectedOptionId: "arc-opt-a", upstreamSnapshot: "",
        options: [
          { optionId: "arc-opt-a", label: "Option A", summary: "Silent Orbital Breach", qualityBps: 9540 },
          { optionId: "arc-opt-b", label: "Option B", summary: "Dual-Timeline Memory Leak (+48h)", qualityBps: 9490 },
          { optionId: "arc-opt-c", label: "Option C", summary: "Rooftop Drone Pursuit", qualityBps: 9310 }
        ]
      },
      {
        step: 3, slug: "scene_panel_script", status: "ready", selectedOptionId: "script-opt-a", upstreamSnapshot: "",
        options: [
          { optionId: "script-opt-a", label: "Option A", summary: "6-panel lens escalation (24mm -> 18mm)", qualityBps: 9560 },
          { optionId: "script-opt-b", label: "Option B", summary: "Dialogue-minimal atmospheric cut", qualityBps: 9410 }
        ]
      },
      {
        step: 4, slug: "storyboard_layout", status: "ready", selectedOptionId: "layout-opt-a", upstreamSnapshot: "",
        options: [
          { optionId: "layout-opt-a", label: "Option A", summary: "Dual Manga Z-Page + 9:16 Webtoon", qualityBps: 9510 },
          { optionId: "layout-opt-b", label: "Option B", summary: "Widescreen 2.39:1 Stack", qualityBps: 9320 }
        ]
      },
      {
        step: 5, slug: "async_layered_render", status: "ready", selectedOptionId: "render-opt-a", upstreamSnapshot: "",
        options: [
          { optionId: "render-opt-a", label: "Option A", summary: "4-layer split + surgical P4 inpaint", qualityBps: 9640 },
          { optionId: "render-opt-b", label: "Option B", summary: "Qwen-Image TEE soft halation", qualityBps: 9360 }
        ]
      },
      {
        step: 6, slug: "vector_bubbles_typesetting", status: "ready", selectedOptionId: "type-opt-vi", upstreamSnapshot: "",
        options: [
          { optionId: "type-opt-vi", label: "Option A", summary: "VI/EN/JP/KR editable vector balloons", qualityBps: 9580 }
        ]
      },
      {
        step: 7, slug: "continuity_qc_publish", status: "ready", selectedOptionId: "export-opt-a", upstreamSnapshot: "",
        options: [
          { optionId: "export-opt-a", label: "Option A", summary: "Webtoon + CBZ + Print + Layered SVG + OTIO", qualityBps: 9590 }
        ]
      }
    ];
    const rows = [
      ["Establishing Tower 9", "high-crane", "24mm", "char-linh", "standing", "rail", "beacon", "Rain-drenched basalt tether spine above Sector 9.", {
        "vi-VN": ["NARRATOR", "caption", "Khu 9 — Tháp Neo Quỹ Đạo, 02:14 sáng.", "RÀO RÀO"],
        "en-US": ["NARRATOR", "caption", "Sector 9 — Orbital Tether Tower, 02:14 AM.", "SHHH-RAIN"],
        "ja-JP": ["NARRATOR", "caption", "第9区・軌道エレベーター基部 午前02:14。", "ザーザー"],
        "ko-KR": ["NARRATOR", "caption", "제9구역 궤도 엘리베이터 타워, 새벽 02:14.", "쏴아아아"]
      }],
      ["Dormant Relay Awakens", "two-shot", "35mm", "char-linh", "duo", "console", "rain", "Linh and Kael stand over the live Relay-09 console.", {
        "vi-VN": ["LINH", "ellipse", "Relay-09 đã tắt nguồn 7 năm... sao sóng mang vẫn phát?", "TÍT... TÍT"],
        "en-US": ["LINH", "ellipse", "Relay-09 went dark 7 years ago... why is its carrier live?", "BEEP... BEEP"],
        "ja-JP": ["LINH", "ellipse", "中継局09は7年前に停止したはず…なぜ搬送波が？", "ピッ…ピッ"],
        "ko-KR": ["LINH", "ellipse", "릴레이-09는 7년 전에 멈췄는데... 왜 반송파가 살아 있지?", "삐익... 삐익"]
      }],
      ["Morse Phase-Lock", "macro-insert", "85mm", "char-linh", "standing", "oscilloscope", "rain", "Oscilloscope locks onto the L3 orbital latch frequency.", {
        "vi-VN": ["LINH", "tech", "Khóa pha Morse L3: Chốt thang máy quỹ đạo đang mở!", "RÈÈ—KHÓA"],
        "en-US": ["LINH", "tech", "L3 Morse phase-lock: the orbital elevator latch is cycling!", "KZZZT—LOCK"],
        "ja-JP": ["LINH", "tech", "L3モールス位相ロック完了――軌道ゲートが解錠中！", "ザザッ"],
        "ko-KR": ["LINH", "tech", "L3 모스 위상 잠금 확인 — 궤도 해치가 열리고 있어!", "지지직"]
      }],
      ["Passkey Reveal", "dutch-closeup", "50mm", "char-linh", "closeup-visor", "none", "glow", "Tight close-up of Linh's visor reflecting her own passkey hash.", {
        "vi-VN": ["LINH", "thought", "Không thể nào... chữ ký số này là Passkey của chính mình!", "THÌNH THỊCH"],
        "en-US": ["LINH", "thought", "Impossible... that signature matches my own Passkey!", "THUMP"],
        "ja-JP": ["LINH", "thought", "嘘でしょう…この署名鍵、私自身のパスキーよ！", "ドクン"],
        "ko-KR": ["LINH", "thought", "말도 안 돼... 이 서명 해시는 내 패스키와 똑같아!", "두근"]
      }],
      ["Sweepers on Roof Deck", "low-angle", "28mm", "char-kael", "action", "rail", "rain", "Kael watches recovery drones cut through the monsoon spotlights.", {
        "vi-VN": ["KAEL", "shout", "Linh! Đội quét thu hồi vừa lên mái Tháp 9 — rút ngay!", "VÚT—BỘP"],
        "en-US": ["KAEL", "shout", "Linh! Sweepers breached Roof Deck 9 — pack up, now!", "WHOOSH"],
        "ja-JP": ["KAEL", "shout", "リン！回収部隊が第9屋上に突入した、撤収だ！", "シュバッ"],
        "ko-KR": ["KAEL", "shout", "린! 수색대가 9번 옥상까지 올라왔어, 당장 빠져나가자!", "휘이익"]
      }],
      ["Orbital Tether Ignition", "vertical-splash", "18mm", "char-linh", "duo", "console", "burst", "Full splash as an amber-teal ring ignites around the tether core.", {
        "vi-VN": ["LINH", "shout", "Không kịp đâu Kael — lõi cáp quỹ đạo vừa kích hoạt rồi!", "ẦM—CHÁY"],
        "en-US": ["LINH", "shout", "Too late, Kael — the orbital tether core just ignited!", "BOOOM!"],
        "ja-JP": ["LINH", "shout", "間に合わないカエル――軌道テザーが点火した！", "ゴゴゴォン"],
        "ko-KR": ["LINH", "shout", "늦었어 카엘 — 궤도 테더 코어가 점화됐어!", "쿠구구궁"]
      }]
    ];
    ep.panels = rows.map((r, i) => ({
      panelIndex: i + 1,
      title: r[0], camera: r[1], lens: r[2], description: r[7], blocking: r[4] === "duo" ? "Linh left, Kael right" : "Center focal",
      innerMonologue: i === 3 ? "How did my passkey leave my enclave?" : "",
      backendSlug: i === 3 ? "nano-banana-3-layered" : "svg-vector-native",
      consistencyBps: i === 3 ? 9640 : 9500,
      layers: {
        background: { visible: true, kind: "svg", assetUrl: "", skyColor: "#0c1921", groundColor: "#12242e", note: "Sector 9 rain skyline" },
        character: { visible: true, kind: "svg", assetUrl: "", characterId: r[3], pose: r[4], note: i === 3 ? "Surgical visor inpaint v2" : "Character rig" },
        prop: { visible: true, kind: "svg", assetUrl: "", propType: r[5], note: "Foreground prop" },
        fx: { visible: true, kind: "svg", assetUrl: "", fxType: r[6], note: "Atmospheric lighting" }
      },
      bubbles: Object.fromEntries(LOCALES.map((loc) => [loc, [{
        bubbleId: `p${i + 1}-b1-${loc}`,
        speaker: r[8][loc][0], style: r[8][loc][1], text: r[8][loc][2], sfx: r[8][loc][3],
        x: 14, y: 12, width: 268, readingOrder: 1
      }]]))
    }));
    ep.lww = { writeMs: nowMs - 500, hlcCounter: 0, writerTier: 1, updatedAt: new Date(nowMs - 500).toISOString() };
    return ep;
  }

  function renderCharacterCardSvg(c) {
    if (global.ProRenderer && typeof global.ProRenderer.renderHeroPortraitSvg === "function") {
      return global.ProRenderer.renderHeroPortraitSvg(c);
    }
    const p = safeHex(c.primaryHex, "#0f766e");
    const s = safeHex(c.secondaryHex, "#ccfbf1");
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 112 112" width="112" height="112">
      <rect width="112" height="112" fill="#091217" />
      <circle cx="56" cy="36" r="18" fill="#dbe6ec" />
      <rect x="40" y="30" width="32" height="8" rx="4" fill="#0b151a" stroke="${p}" stroke-width="1.6" />
      <path d="M26 112 L34 62 L78 62 L86 112 Z" fill="${p}" stroke="${s}" stroke-width="2" />
      <rect x="8" y="8" width="16" height="16" rx="4" fill="${p}" stroke="#fff" stroke-opacity="0.4" />
      <rect x="28" y="8" width="16" height="16" rx="4" fill="${s}" stroke="#000" stroke-opacity="0.3" />
    </svg>`;
  }

  // Word-aware & CJK visual-width-aware line wrapper (up to 4 lines, never cuts Latin words mid-word).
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
    for (const rawTok of tokens) {
      const tok = rawTok;
      if (strW(cur + tok) <= maxUnits) {
        cur += tok;
      } else {
        if (cur.trim()) lines.push(cur.trim());
        cur = "";
        if (strW(tok.trim()) <= maxUnits) {
          cur = tok;
        } else {
          // CJK or single very long token: break cleanly on character boundaries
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

  const SVG_VIEWBOX_W = 360;
  const SVG_VIEWBOX_H = 220;
  const SFX_BOX = { x: 242, y: 184, width: 106, height: 24 };
  const BUBBLE_SAFE_ZONE = { x: 10, y: 10, width: 340, height: 64 };
  const LINE_HEIGHT_PX = 14.5;

  function rectsOverlap(a, b) {
    return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  }

  function getHeadZonesForPose(pose) {
    if (pose === "closeup-visor") return [{ label: "primary-head-visor", x: 146, y: 78, width: 68, height: 64 }];
    if (pose === "duo") return [
      { label: "left-actor-head", x: 98, y: 94, width: 42, height: 42 },
      { label: "right-actor-head", x: 220, y: 88, width: 44, height: 44 }
    ];
    if (pose === "action") return [{ label: "action-actor-head", x: 180, y: 82, width: 48, height: 48 }];
    if (pose === "distant" || pose === "hands") return [{ label: "mid-actor-head", x: 164, y: 112, width: 32, height: 32 }];
    return [{ label: "lead-actor-head", x: 164, y: 110, width: 34, height: 34 }];
  }

  function findSafeBubbleFix(rawText, prefWidth, headZones, sfxBox, occupiedRects) {
    const targetW = Math.max(120, Math.min(268, prefWidth));
    const widths = Array.from(new Set([targetW, 224, 168, 136, 120]));
    const xs = [6, 12, 120, 146, 184, 228];
    const ys = [6, 10, 46, 52, 92, 126, 160];
    const candidates = [
      { x: 14, y: 10, width: targetW },
      { x: 6, y: 6, width: 164 },
      { x: 180, y: 6, width: 168 },
      { x: 6, y: 6, width: 132 },
      { x: 218, y: 6, width: 130 },
      { x: 6, y: 10, width: 120 },
      { x: 228, y: 10, width: 120 }
    ];
    for (const prev of occupiedRects) {
      if (prev.height > 0) {
        candidates.push({ x: prev.x, y: prev.y + prev.height + 6, width: Math.min(targetW, prev.width) });
        candidates.push({ x: prev.x + prev.width + 6, y: prev.y, width: 132 });
      }
    }
    for (const cy of ys) {
      for (const cx of xs) {
        for (const cw of widths) candidates.push({ x: cx, y: cy, width: cw });
      }
    }
    const testCand = (c, allowHeadOverlap) => {
      const cx = Math.max(6, Math.min(228, Math.round(c.x)));
      const cy = Math.max(6, Math.min(166, Math.round(c.y)));
      const cw = Math.max(120, Math.min(SVG_VIEWBOX_W - 12 - cx, Math.round(c.width)));
      const ch = Math.round(23 + Math.max(1, wrapBubbleLines(rawText, cw).length) * LINE_HEIGHT_PX);
      if (cy + ch > SVG_VIEWBOX_H - 6) return null;
      const rect = { x: cx, y: cy, width: cw, height: ch };
      if (sfxBox && rectsOverlap(rect, sfxBox)) return null;
      if (!allowHeadOverlap && headZones.some((hz) => rectsOverlap(rect, hz))) return null;
      if (occupiedRects.some((ob) => ob.height > 0 && rectsOverlap(rect, ob))) return null;
      return rect;
    };
    for (const c of candidates) {
      const hit = testCand(c, false);
      if (hit) return hit;
    }
    for (const c of candidates) {
      const hit = testCand(c, true);
      if (hit) return hit;
    }
    return { x: 6, y: 6, width: 120, height: Math.round(23 + LINE_HEIGHT_PX) };
  }

  function analyzePanelLayout(ep, panel, locale) {
    const loc = locale || ep.activeLocale || ep.defaultLocale || "vi-VN";
    const pose = panel.layers?.character?.pose || "standing";
    const headZones = panel.layers?.character?.visible === false ? [] : getHeadZonesForPose(pose);
    const bs = ((panel.bubbles && panel.bubbles[loc]) || [])
      .slice()
      .sort((a, b) => Number(a.readingOrder || 1) - Number(b.readingOrder || 1))
      .filter((b) => (b.text && String(b.text).trim()) || (b.sfx && String(b.sfx).trim()));
    const boxes = [];
    const reservedRects = [];
    const warnings = [];
    const panelSfx = bs.find((b) => b.sfx && String(b.sfx).trim());
    let activeSfxBox = panelSfx ? { ...SFX_BOX, text: String(panelSfx.sfx).trim().slice(0, 14) } : null;

    for (const b of bs) {
      const rawX = Number(b.x ?? 14);
      const rawY = Number(b.y ?? 12);
      const rawW = Number(b.width ?? 268);
      const bx = Math.max(6, Math.min(228, Number.isFinite(rawX) ? rawX : 14));
      const by = Math.max(6, Math.min(166, Number.isFinite(rawY) ? rawY : 12));
      const bw = Math.max(120, Math.min(SVG_VIEWBOX_W - 12 - bx, Number.isFinite(rawW) ? rawW : 268));
      if (bx !== rawX || by !== rawY || bw !== rawW) {
        warnings.push({ code: "bubble_clamped", bubbleId: b.bubbleId, message: `Bubble clamped to x=${bx}, y=${by}, width=${bw}` });
      }
      const lines = wrapBubbleLines(b.text, bw);
      const bh = lines.length ? Math.round(23 + lines.length * LINE_HEIGHT_PX) : 0;
      const truncated = lines.length === 4 && lines[3].endsWith("…");
      const hasSfx = Boolean(b.sfx && String(b.sfx).trim());
      if (hasSfx) activeSfxBox = { ...SFX_BOX, text: String(b.sfx).trim().slice(0, 14) };

      const rect = { bubbleId: b.bubbleId || "", x: bx, y: by, width: bw, height: bh, lines: lines.length };
      const before = warnings.length;
      let allocatedFix = null;
      const getFix = () => {
        if (!allocatedFix) {
          const placed = findSafeBubbleFix(b.text, bw, headZones, activeSfxBox, reservedRects);
          allocatedFix = { x: placed.x, y: placed.y, width: placed.width };
          reservedRects.push(placed);
        }
        return allocatedFix;
      };
      if (truncated) {
        warnings.push({ code: "text_truncated", bubbleId: b.bubbleId, message: "Bubble exceeded 4 lines and was truncated with ellipsis" });
      }
      if (bh > 0 && by + bh > SVG_VIEWBOX_H - 6) {
        warnings.push({ code: "bubble_viewport_overflow", bubbleId: b.bubbleId, message: `Bubble bottom (${by + bh}px) exceeds safe viewport (${SVG_VIEWBOX_H - 6}px)`, suggestedFix: getFix() });
      }
      for (const hz of headZones) {
        if (bh > 0 && rectsOverlap(rect, hz)) {
          warnings.push({ code: "head_collision", bubbleId: b.bubbleId, target: hz.label, message: `Bubble overlaps ${hz.label}`, suggestedFix: getFix() });
        }
      }
      if (bh > 0 && activeSfxBox && rectsOverlap(rect, activeSfxBox)) {
        warnings.push({ code: "sfx_overlap", bubbleId: b.bubbleId, message: "Bubble overlaps bottom-right SFX safe zone (x:242..348, y:184..208)", suggestedFix: getFix() });
      }
      for (const prev of boxes) {
        if (bh > 0 && prev.height > 0 && rectsOverlap(rect, prev)) {
          warnings.push({ code: "bubble_overlap", bubbleId: b.bubbleId, target: prev.bubbleId, message: `Bubble overlaps sibling bubble '${prev.bubbleId}'`, suggestedFix: getFix() });
        }
      }
      if (warnings.length === before && bh > 0) reservedRects.push({ x: bx, y: by, width: bw, height: bh });
      boxes.push(rect);
    }
    return { locale: loc, bubbles: boxes, sfxBox: activeSfxBox, headZones, safeZone: BUBBLE_SAFE_ZONE, warnings, warningCount: warnings.length, ok: warnings.length === 0 };
  }

  /** Colours of the library look this panel is pinned to, over the episode's own cast entry. */
  function withPinnedLook(panel, character) {
    const look = panel.libraryRefs?.resolved?.character;
    if (!look || look.characterId !== panel.layers?.character?.characterId) return character;
    const own = character.characterId === look.characterId ? character : { characterId: look.characterId, name: look.name };
    return { ...own, primaryHex: look.primaryHex || character.primaryHex, secondaryHex: look.secondaryHex || character.secondaryHex };
  }

  function renderPanelSvg(ep, panel, locale, opts) {
    if (global.ProRenderer && typeof global.ProRenderer.renderProPanelSvg === "function") {
      return global.ProRenderer.renderProPanelSvg(ep, panel, locale, opts);
    }
    const showSafe = opts && opts.showSafeZones;
    const loc = locale || ep.activeLocale || ep.defaultLocale || "vi-VN";
    const chars = ep.characters || [];
    const primary = withPinnedLook(panel, chars.find((c) => c.characterId === panel.layers?.character?.characterId) || chars[0] || { primaryHex: "#0f766e", secondaryHex: "#ccfbf1" });
    const secondary = chars.find((c) => c.characterId !== primary.characterId) || { primaryHex: "#d97706", secondaryHex: "#fef3c7" };
    const c1 = safeHex(primary.primaryHex, "#0f766e");
    const c2 = safeHex(secondary.primaryHex, "#d97706");
    const bg = panel.layers?.background || { visible: true };
    const ch = panel.layers?.character || { visible: true };
    const pr = panel.layers?.prop || { visible: true };
    const fx = panel.layers?.fx || { visible: true };

    const imgOr = (layer, fb) => {
      if (!layer || layer.visible === false) return "";
      const url = safeAssetUrl(layer.assetUrl);
      if (url) {
        return `<image href="${esc(url)}" x="0" y="0" width="360" height="220" preserveAspectRatio="xMidYMid slice" />`;
      }
      return fb;
    };

    const bgSvg = `<g data-layer="background">
      <rect x="0" y="0" width="360" height="220" fill="${safeHex(bg.skyColor, "#0c1921")}" />
      <path d="M0 166 L94 140 L192 154 L288 126 L360 144 L360 220 L0 220 Z" fill="${safeHex(bg.groundColor, "#12242e")}" />
      <rect x="26" y="54" width="38" height="112" fill="#132530" />
      <rect x="292" y="42" width="44" height="124" fill="#142834" />
      ${fx.fxType === "beacon" || fx.fxType === "burst" ? '<line x1="180" y1="0" x2="180" y2="170" stroke="#14b8a6" stroke-width="4" stroke-opacity="0.52" />' : ""}
    </g>`;

    const propSvg = pr.propType === "none" ? "" : (pr.propType === "oscilloscope" || pr.propType === "console")
      ? `<g data-layer="prop"><rect x="34" y="136" width="292" height="66" rx="8" fill="#17242c" stroke="${c1}" stroke-width="2" />
         <polyline points="52,168 86,168 98,148 114,186 130,152 148,174 176,168 214,168 228,146 244,184 264,168 308,168" fill="none" stroke="#2dd4bf" stroke-width="2.4" /></g>`
      : `<g data-layer="prop"><rect x="18" y="174" width="112" height="32" rx="5" fill="#1a2830" stroke="#354c59" stroke-width="1.5" /></g>`;

    let charSvg = "";
    if (ch.pose === "closeup-visor") {
      charSvg = `<g data-layer="character">
        <path d="M104 220 L124 128 L236 128 L256 220 Z" fill="${c1}" stroke="#f59e0b" stroke-width="2.4" />
        <circle cx="180" cy="102" r="34" fill="#dbe6ec" />
        <rect x="148" y="91" width="64" height="16" rx="6" fill="#0b151a" stroke="#5eead4" stroke-width="2" />
        <ellipse cx="165" cy="99" rx="8" ry="4.5" fill="#5eead4" />
        <ellipse cx="195" cy="99" rx="8" ry="4.5" fill="#5eead4" />
      </g>`;
    } else if (ch.pose === "duo") {
      charSvg = `<g data-layer="character">
        <path d="M88 220 L104 134 L156 134 L170 220 Z" fill="${c1}" stroke="#ccfbf1" stroke-width="1.8" />
        <circle cx="130" cy="112" r="19" fill="#e2e8f0" />
        <path d="M196 220 L212 128 L268 128 L284 220 Z" fill="${c2}" stroke="#fef3c7" stroke-width="1.8" />
        <circle cx="240" cy="106" r="20" fill="#e2e8f0" />
      </g>`;
    } else if (ch.pose === "action") {
      charSvg = `<g data-layer="character">
        <path d="M142 220 L166 118 L242 118 L266 220 Z" fill="${c1}" stroke="#fef3c7" stroke-width="2" />
        <circle cx="204" cy="94" r="23" fill="#e2e8f0" />
        <circle cx="212" cy="93" r="6" fill="#f59e0b" />
      </g>`;
    } else {
      charSvg = `<g data-layer="character">
        <path d="M150 220 L164 140 L198 140 L212 220 Z" fill="${c1}" />
        <circle cx="181" cy="124" r="15" fill="#e2e8f0" />
      </g>`;
    }

    const fxSvg = `<g data-layer="fx">
      ${fx.fxType === "rain" || fx.fxType === "beacon" ? '<line x1="42" y1="8" x2="22" y2="212" stroke="#2dd4bf" stroke-opacity="0.28" stroke-width="1.3" /><line x1="142" y1="8" x2="120" y2="212" stroke="#2dd4bf" stroke-opacity="0.24" stroke-width="1.3" /><line x1="274" y1="8" x2="254" y2="212" stroke="#2dd4bf" stroke-opacity="0.28" stroke-width="1.3" />' : ""}
      ${fx.fxType === "burst" ? '<circle cx="180" cy="76" r="34" fill="none" stroke="#f59e0b" stroke-width="3" stroke-dasharray="6 4" />' : ""}
      ${fx.fxType === "glow" ? '<circle cx="180" cy="98" r="56" fill="#14b8a6" fill-opacity="0.14" />' : ""}
    </g>`;

    const safeSvg = showSafe
      ? `<rect x="${BUBBLE_SAFE_ZONE.x}" y="${BUBBLE_SAFE_ZONE.y}" width="${BUBBLE_SAFE_ZONE.width}" height="${BUBBLE_SAFE_ZONE.height}" rx="6" fill="none" stroke="#14b8a6" stroke-width="1" stroke-dasharray="4 4" opacity="0.75" /><rect x="${SFX_BOX.x}" y="${SFX_BOX.y}" width="${SFX_BOX.width}" height="${SFX_BOX.height}" rx="6" fill="none" stroke="#f59e0b" stroke-width="1" stroke-dasharray="3 3" opacity="0.7" />`
      : "";
    const dialogueOnly = Boolean(opts && opts.dialogueOnly);
    const bs = ((panel.bubbles && panel.bubbles[loc]) || [])
      .filter((b) => (b.text && String(b.text).trim()) || (b.sfx && String(b.sfx).trim()))
      .filter((b) => !dialogueOnly || (String(b.style || "").toLowerCase() !== "caption" && String(b.speaker || "").trim().toUpperCase() !== "NARRATOR"))
      .slice()
      .sort((a, b) => Number(a.readingOrder || 1) - Number(b.readingOrder || 1));
    const secName = (secondary.name || "").toUpperCase();
    const bubblesSvg = bs.map((b) => {
      const bx = Math.max(6, Math.min(228, Number.isFinite(Number(b.x)) ? Number(b.x) : 14));
      const by = Math.max(6, Math.min(166, Number.isFinite(Number(b.y)) ? Number(b.y) : 12));
      const bw = Math.max(120, Math.min(348 - bx, Number.isFinite(Number(b.width)) ? Number(b.width) : 268));
      const isShout = b.style === "shout", isTech = b.style === "tech", isCap = b.style === "caption";
      const fill = isShout ? "#fef3c7" : isTech ? "#ecfeff" : isCap ? "#0f172a" : "#f8fafc";
      const stroke = isShout ? "#b45309" : isTech ? "#0e7490" : isCap ? "#f59e0b" : "#0f172a";
      const tFill = isCap ? "#f8fafc" : "#0f172a";
      const lines = wrapBubbleLines(b.text, bw);
      const bh = Math.max(38, 22 + lines.length * LINE_HEIGHT_PX);
      const speakerUp = String(b.speaker || "").trim().toUpperCase();
      const tailRight = ch.pose === "duo" && secName && speakerUp.includes(secName.split(" ")[0]);
      const tailX = tailRight ? Math.min(bx + bw - 54, Math.max(bx + 150, 218)) : bx + 62;
      const tail = isCap
        ? ""
        : `<polygon points="${tailX},${by + bh} ${tailX + 14},${by + bh + 12} ${tailX + 16},${by + bh}" fill="${fill}" stroke="${stroke}" stroke-width="1.2" /><line x1="${tailX + 1}" y1="${by + bh}" x2="${tailX + 15}" y2="${by + bh}" stroke="${fill}" stroke-width="2.5" />`;
      const sfxSvg = b.sfx && String(b.sfx).trim()
        ? `<rect x="${SFX_BOX.x}" y="${SFX_BOX.y}" width="${SFX_BOX.width}" height="${SFX_BOX.height}" rx="6" fill="#0c151a" stroke="#f59e0b" stroke-width="1.4" />
           <text x="295" y="200" text-anchor="middle" fill="#f59e0b" font-size="9" font-weight="700" font-family="monospace">${esc(String(b.sfx).slice(0, 14))}</text>`
        : "";
      const textEls = lines.map((ln, idx) => `<text x="${bx + 11}" y="${by + 28 + idx * LINE_HEIGHT_PX}" fill="${tFill}" font-size="9.6" font-weight="700" font-family="sans-serif">${esc(ln)}</text>`).join("");
      const txtSvg = lines.length
        ? `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="${isCap ? 4 : isTech ? 6 : 12}" fill="${fill}" stroke="${stroke}" stroke-width="2" />
           ${tail}
           <text x="${bx + 11}" y="${by + 14}" fill="#0d9488" font-size="8.2" font-weight="700" font-family="monospace">${esc(String(b.speaker || "").slice(0, 22))}</text>
           ${textEls}`
        : "";
      return `<g data-layer="vector-bubble">${txtSvg}${sfxSvg}</g>`;
    }).join("");

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 220" width="360" height="220" style="width:100%;height:auto;display:block;" role="img" aria-label="${esc(panel.title || `Panel ${panel.panelIndex}`)}">
      <rect x="0" y="0" width="360" height="220" rx="6" fill="#081014" />
      ${imgOr(bg, bgSvg)}${imgOr(pr, propSvg)}${imgOr(ch, charSvg)}${imgOr(fx, fxSvg)}${safeSvg}${bubblesSvg}
    </svg>`;
  }

  const DEFAULT_ARC_LOGLINE = "Summarize the episode conflict in one compelling sentence.";

  function evaluateQc(ep, wasmExports) {
    const panels = ep.panels || [];
    const chars = ep.characters || [];
    const loc = LOCALES.includes(ep.activeLocale)
      ? ep.activeLocale
      : (LOCALES.includes(ep.defaultLocale) ? ep.defaultLocale : "vi-VN");
    const colorsOk = chars.length > 0 && chars.every((c) => /^#[0-9a-fA-F]{6}$/.test(String(c.primaryHex || "")));
    const avgC = panels.length
      ? Math.round(panels.reduce((a, p) => a + Math.max(0, Math.min(10000, Number(p.consistencyBps ?? 9000))), 0) / panels.length)
      : 0;
    const consistencyBps = colorsOk ? Math.min(9900, avgC) : Math.min(7900, avgC);
    const descOk = panels.filter((p) => (p.description || "").trim().length >= 8).length;
    const spatialBps = panels.length ? Math.round((descOk / panels.length) * 9500) : 0;
    const bubOk = panels.filter((p) => ((p.bubbles && p.bubbles[loc]) || []).some((b) => (b.text || "").trim().length > 0)).length;
    const dialogueBps = panels.length ? Math.round((bubOk / panels.length) * 9600) : 0;
    const layoutOk = LAYOUT_MODES.includes(ep.layout?.mode) && panels.length >= 1;
    const layoutBps = layoutOk ? 9460 : 7200;
    const weightedOodaBps = wasmExports
      ? wasmExports.world_wasm_weighted_ooda_bps(consistencyBps, spatialBps, dialogueBps, layoutBps)
      : Math.floor((consistencyBps * 35 + spatialBps * 25 + dialogueBps * 20 + layoutBps * 20) / 100);
    const eligibleToPublish = wasmExports
      ? wasmExports.world_wasm_release_eligible(consistencyBps, spatialBps, dialogueBps, layoutBps, ep.ownerApproved ? 1 : 0) === 1
      : Boolean(ep.ownerApproved && consistencyBps >= 8500 && weightedOodaBps >= 8400);
    const layoutWarnings = panels.reduce((sum, p) => sum + analyzePanelLayout(ep, p, loc).warnings.length, 0);
    const issues = [];
    const advisories = [];
    const remediation = [];
    if (!chars.length) {
      issues.push("Step 1: Add at least 1 character.");
      remediation.push({ severity: "blocking", tool: "studio.bible.upsert", hint: "Add at least 1 character with valid #RRGGBB primaryHex and secondaryHex." });
    }
    if (!colorsOk) {
      issues.push("Step 1: Every character needs a valid #RRGGBB color.");
      remediation.push({ severity: "blocking", tool: "studio.bible.upsert", hint: "Fix invalid character primaryHex values to strict #RRGGBB format." });
    }
    if (consistencyBps < 8500) {
      issues.push(`Step 5: Consistency ${consistencyBps} bps < 8500 floor.`);
      remediation.push({ severity: "blocking", tool: "studio.panel.batch_upsert", hint: "Raise panel consistencyBps to >= 8500 (or regenerate inconsistent character layers)." });
    }
    if (bubOk < panels.length) {
      issues.push(`Step 6: ${panels.length - bubOk} panel(s) missing dialogue in ${loc}.`);
      remediation.push({ severity: "blocking", tool: "studio.episode.translate_batch", hint: `Fill missing dialogue bubbles in locale '${loc}' without modifying artwork layers.` });
    }
    if (!layoutOk) {
      remediation.push({ severity: "blocking", tool: "studio.layout.upsert", hint: "Set layout.mode to webtoon, page, widescreen, or diagonal with >= 1 panel." });
    }
    if (!ep.ownerApproved) {
      issues.push("Step 7: Owner Approval Hard Gate is OFF.");
      remediation.push({ severity: "blocking", tool: "studio.episode.publish", hint: "Obtain explicit Owner Approval and re-call with ownerApproved: true." });
    }
    if (!ep.arc?.logline || ep.arc.logline === DEFAULT_ARC_LOGLINE) {
      advisories.push("Story arc logline is still the default placeholder; call studio.arc.upsert to customize ComicInfo.xml.");
      remediation.push({ severity: "advisory", tool: "studio.arc.upsert", hint: "Replace the default logline placeholder so ComicInfo.xml and markdown_script are populated." });
    }
    if (layoutWarnings > 0) {
      advisories.push(`${layoutWarnings} SVG bubble layout warning(s) detected; inspect with studio.episode.preview_svg.`);
      remediation.push({ severity: "advisory", tool: "studio.episode.preview_svg", hint: "Inspect colliding panels and apply each warning's sequential suggestedFix via studio.episode.translate_batch." });
    }
    return { consistencyBps, spatialBps, dialogueBps, layoutBps, weightedOodaBps, layoutWarnings, eligibleToPublish, issues, advisories, remediation, loc };
  }

  // Zero-dependency IEEE CRC32 + STORE-mode ZIP builder for valid .cbz comic archives
  const CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    CRC_TABLE[i] = c >>> 0;
  }
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function buildZipBlob(entries) {
    const te = new TextEncoder();
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const ent of entries) {
      const nameB = te.encode(ent.name);
      const dataB = ent.data instanceof Uint8Array ? ent.data : te.encode(ent.data);
      const crc = crc32(dataB);

      const lh = new Uint8Array(30 + nameB.length);
      const ldv = new DataView(lh.buffer);
      ldv.setUint32(0, 0x04034b50, true);
      ldv.setUint16(4, 20, true);
      ldv.setUint16(6, 0, true);
      ldv.setUint16(8, 0, true); // STORE
      ldv.setUint16(10, 0, true);
      ldv.setUint16(12, 0x5421, true);
      ldv.setUint32(14, crc, true);
      ldv.setUint32(18, dataB.length, true);
      ldv.setUint32(22, dataB.length, true);
      ldv.setUint16(26, nameB.length, true);
      ldv.setUint16(28, 0, true);
      lh.set(nameB, 30);
      locals.push(lh, dataB);

      const ch = new Uint8Array(46 + nameB.length);
      const cdv = new DataView(ch.buffer);
      cdv.setUint32(0, 0x02014b50, true);
      cdv.setUint16(4, 20, true);
      cdv.setUint16(6, 20, true);
      cdv.setUint16(8, 0, true);
      cdv.setUint16(10, 0, true);
      cdv.setUint16(12, 0, true);
      cdv.setUint16(14, 0x5421, true);
      cdv.setUint32(16, crc, true);
      cdv.setUint32(20, dataB.length, true);
      cdv.setUint32(24, dataB.length, true);
      cdv.setUint16(28, nameB.length, true);
      cdv.setUint16(30, 0, true);
      cdv.setUint16(32, 0, true);
      cdv.setUint16(34, 0, true);
      cdv.setUint16(36, 0, true);
      cdv.setUint32(38, 0, true);
      cdv.setUint32(42, offset, true);
      ch.set(nameB, 46);
      centrals.push(ch);

      offset += lh.length + dataB.length;
    }
    const cdSize = centrals.reduce((a, b) => a + b.length, 0);
    const eocd = new Uint8Array(22);
    const edv = new DataView(eocd.buffer);
    edv.setUint32(0, 0x06054b50, true);
    edv.setUint16(4, 0, true);
    edv.setUint16(6, 0, true);
    edv.setUint16(8, entries.length, true);
    edv.setUint16(10, entries.length, true);
    edv.setUint32(12, cdSize, true);
    edv.setUint32(16, offset, true);
    edv.setUint16(20, 0, true);
    return new Blob([...locals, ...centrals, eocd], { type: "application/vnd.comicbook+zip" });
  }

  function downloadBlob(filename, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function buildExportHtml(ep, isPrint, locale, opts) {
    const loc = locale || ep.activeLocale || ep.defaultLocale || "vi-VN";
    const dialogueOnly = Boolean(opts && opts.dialogueOnly);
    const panels = ep.panels || [];
    const rawGutter = Number(ep.layout?.gutterPx);
    const gutter = Number.isFinite(rawGutter) ? Math.max(4, Math.min(36, Math.trunc(rawGutter))) : 16;
    const figs = panels
      .map((p, i) => {
        const idx = Number.isInteger(Number(p.panelIndex)) && Number(p.panelIndex) >= 1 ? Math.trunc(Number(p.panelIndex)) : i + 1;
        const cap = dialogueOnly ? "" : `<figcaption>Panel ${idx} &middot; ${esc(p.lens)} ${esc(p.camera)}</figcaption>`;
        return `<figure class="panel">${cap}${renderPanelSvg(ep, p, loc, { dialogueOnly })}</figure>`;
      })
      .join("\n");
    return `<!DOCTYPE html><html lang="${esc(loc.slice(0, 2))}"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${esc(ep.title)}</title>
<style>body{margin:0;font-family:system-ui,sans-serif;background:${isPrint ? "#fff" : "#0b1115"};color:${isPrint ? "#111" : "#ecf3f6"}}main{max-width:${isPrint ? "960px" : "520px"};margin:0 auto;padding:24px 16px}.grid{display:grid;grid-template-columns:${isPrint ? "1fr 1fr" : "1fr"};gap:${gutter}px}.panel{margin:0;border:1px solid #334155;border-radius:8px;padding:8px;background:#081014}figcaption{font:11px monospace;color:#94a3b8;margin-bottom:6px}@media print{body{background:#fff;color:#000}.panel{break-inside:avoid}}</style>
</head><body><main><h1>${esc(ep.title)}</h1><p>${esc(ep.seriesTitle || ep.seriesSlug)} &middot; ${esc(loc)} &middot; ${panels.length} panels${dialogueOnly ? " &middot; Dialogue-Only Comic" : ""}</p><div class="grid">${figs}</div></main></body></html>`;
  }

  global.StudioLib = {
    LOCALES,
    LAYOUT_MODES,
    SECURITY_TIERS,
    POSE_TYPES,
    PROP_TYPES,
    FX_TYPES,
    SFX_BOX,
    BUBBLE_SAFE_ZONE,
    LINE_HEIGHT_PX,
    STAGE_NAMES,
    BACKENDS,
    BUBBLE_STYLES,
    esc,
    safeHex,
    safeAssetUrl,
    slugify,
    compareLww,
    advanceLww,
    createBlankEpisode,
    createStarterCyberLotus,
    renderCharacterCardSvg,
    analyzePanelLayout,
    renderPanelSvg,
    evaluateQc,
    buildZipBlob,
    downloadBlob,
    buildExportHtml
  };
})(window);
