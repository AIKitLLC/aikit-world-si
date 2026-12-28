/**
 * Canonical Cyber-Lotus Ep.01 starter episode fixture data.
 * Split from studio_schema.mjs so every cloud module stays comfortably <= 500 LOC.
 */

import { STUDIO_LOCALES } from "./studio_validators.mjs";

export const STARTER_WORLD = Object.freeze({
  setting: "Neo-Saigon Sector 9 — Orbital Tether Tower, rain-soaked basalt decks at 02:14 AM.",
  lighting: "Monsoon night sky with teal beacon bloom (#0F766E) and warm amber warning strobes (#D97706).",
  artStyle: "Grounded Industrial Hard-Sci-Fi Graphic Novel",
  palette: ["#0f766e", "#d97706", "#0b151a", "#ccfbf1"]
});

export const STARTER_CHARACTERS = Object.freeze([
  {
    characterId: "char-linh", name: "Linh Tran", role: "Signal Engineer", primaryHex: "#0f766e", secondaryHex: "#ccfbf1",
    outfit: "Teal weatherproof pilot jacket with brass collar pins & optical visor",
    voiceAnchor: "Measured, observant, dry technical wit",
    lore: "Former orbital relay architect investigating unauthorized transmissions from dormant Tower 9."
  },
  {
    characterId: "char-kael", name: "Kael Vance", role: "Rooftop Recon", primaryHex: "#d97706", secondaryHex: "#fef3c7",
    outfit: "Amber-stitched ballistic poncho & monocular target visor",
    voiceAnchor: "Clipped, street-pragmatic, protective",
    lore: "Ex-salvage runner monitoring sweep drones across the lower sectors."
  }
]);

export const STARTER_ARC = Object.freeze({
  logline: "A dead orbital relay wakes up at 02:14 AM broadcasting Linh's own passkey signature just as recovery sweepers breach Tower 9.",
  act1: "Linh traces an impossible Morse carrier wave emitted by decommissioned Relay-09.",
  act2: "Decoding the handshake exposes Linh's own passkey while Kael spots incoming sweeper drones on the roof.",
  act3: "Before they can evacuate, the orbital tether core ignites into the monsoon sky.",
  cliffhanger: "Who signed the activation command with Linh's private key?",
  tensionCurve: [35, 52, 68, 84, 91, 97]
});

export const STARTER_STAGE_OPTIONS = Object.freeze([
  ["bible-opt-a", [
    ["bible-opt-a", "Option A", "Hard-Sci-Fi Neo-Saigon (Teal #0F766E + Amber #D97706)", 9620, "studio-creator"],
    ["bible-opt-b", "Option B", "High-Contrast Sumi-Ink Noir with selective teal accents", 9380, "agent-architect"],
    ["bible-opt-c", "Option C", "Architectural Clear-Line Blueprint technical style", 9290, "agent-architect"]
  ]],
  ["arc-opt-a", [
    ["arc-opt-a", "Option A", "Silent Orbital Breach — tension [35,52,68,84,91,97]", 9540, "studio-creator"],
    ["arc-opt-b", "Option B", "Dual-Timeline Memory Leak (future voice +48h)", 9490, "agent-writer"],
    ["arc-opt-c", "Option C", "Rooftop Drone Pursuit cold-open", 9310, "agent-writer"]
  ]],
  ["script-opt-a", [
    ["script-opt-a", "Option A", "6-panel precision lens escalation (24mm -> 18mm splash)", 9560, "studio-creator"],
    ["script-opt-b", "Option B", "Dialogue-minimal atmospheric cut", 9410, "agent-writer"]
  ]],
  ["layout-opt-a", [
    ["layout-opt-a", "Option A", "Dual Asymmetric Z-Page + 9:16 Webtoon Vertical Strip", 9510, "studio-creator"],
    ["layout-opt-b", "Option B", "Anamorphic 2.39:1 Widescreen Letterbox Stack", 9320, "agent-layout"]
  ]],
  ["render-opt-a", [
    ["render-opt-a", "Option A", "Nano-Banana-3 4-layer split + surgical P4 visor inpaint", 9640, "coproc-mlx-01"],
    ["render-opt-b", "Option B", "Qwen-Image-Layered TEE soft halation pass", 9360, "coproc-tee-02"]
  ]],
  ["type-opt-vi", [["type-opt-vi", "Option A", "VI/EN/JP/KR editable vector speech bubbles + kinetic SFX", 9580, "l10n-swarm"]]],
  ["export-opt-a", [["export-opt-a", "Option A", "Omni-channel: Webtoon + CBZ + Print + Layered SVG + OTIO", 9590, "owner-studio"]]]
]);

const STARTER_PANEL_DEFS = Object.freeze([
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
]);

export function buildStarterPanels() {
  return STARTER_PANEL_DEFS.map((d) => ({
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
        [{ bubbleId: `p${d.idx}-b1-${loc}`, speaker: d.lines[loc][0], style: d.lines[loc][1], text: d.lines[loc][2], sfx: d.lines[loc][3], x: 14, y: 12, width: 268, readingOrder: 1 }]
      ])
    )
  }));
}
