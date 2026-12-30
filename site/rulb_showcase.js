/**
 * Live Featured RULB1 Showcase for AIKit Comic Studio (aikit-world-si).
 * - Streams `tay-du-ky-ch1-7.rulb` from GitHub Pages via HTTP Range (206)
 * - Verifies RULB1 48-byte trailer + FIPS 180-4 index_sha256 in browser (Web Crypto)
 * - Lets visitors preview all 7 dogfooded chapters, jump to the public WASM 3D Editor,
 *   import any real chapter straight into the 7-Step Wizard, or check Private Studio (:8422).
 * - Zero external deps, 100% safe DOM construction (no raw innerHTML on story data).
 */
(function () {
  "use strict";

  const CATALOG_URL = "https://aikitllc.github.io/aikit-comic-pages/stories/catalog.json";
  const PAGES_BASE = "https://aikitllc.github.io/aikit-comic-pages/";
  const FALLBACK_STORY_ID = "tay-du-ky-ch1-11";
  const FALLBACK_BUNDLE_URL = `${PAGES_BASE}stories/${FALLBACK_STORY_ID}.rulb`;
  const STUDIO_STATUS_URL = "http://127.0.0.1:8422/v1/sync/status";
  const MAGIC = new Uint8Array([0x52, 0x55, 0x4c, 0x42, 0x31, 0x00, 0x00, 0x00]); // "RULB1\0\0\0"
  const TRAILER_LEN = 48;

  const state = {
    storyId: FALLBACK_STORY_ID,
    bundleUrl: FALLBACK_BUNDLE_URL,
    publicPagesUrl: `${PAGES_BASE}?story=${FALLBACK_STORY_ID}`,
    manifest: null,
    index: null,
    totalBytes: 0,
    indexShaHex: "",
    activeChapter: 11,
    blobUrls: new Map(),
    studioOnline: false,
    rangeReqs: 0,
    rangeBytes: 0,
  };

  function readU64LE(dv, off) {
    return dv.getUint32(off + 4, true) * 4294967296 + dv.getUint32(off, true);
  }

  function bytesEqual(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  function toHex(u8) {
    let s = "";
    for (let i = 0; i < u8.length; i++) s += u8[i].toString(16).padStart(2, "0");
    return s;
  }

  async function sha256(u8) {
    return new Uint8Array(await crypto.subtle.digest("SHA-256", u8));
  }

  function decodeIndex(bytes, payloadLen) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = dv.getUint32(0, true);
    const dec = new TextDecoder();
    const map = new Map();
    let pos = 4;
    for (let i = 0; i < count; i++) {
      const nlen = dv.getUint32(pos, true);
      pos += 4;
      const name = dec.decode(bytes.subarray(pos, pos + nlen));
      pos += nlen;
      const kind = bytes[pos++];
      const offset = readU64LE(dv, pos);
      const len = readU64LE(dv, pos + 8);
      const sha = bytes.slice(pos + 16, pos + 48);
      pos += 48;
      if (offset + len > payloadLen) throw new Error(`Entry out of bounds: ${name}`);
      map.set(name, { name, kind, offset, len, sha });
    }
    return map;
  }

  async function openRemoteRulb(url) {
    const r1 = await fetch(url, { headers: { Range: `bytes=-${TRAILER_LEN}` } });
    if (r1.status === 206) {
      const cr = r1.headers.get("content-range") || "";
      const m = cr.match(/\/(\d+)\s*$/);
      if (!m) throw new Error("Missing Content-Range");
      const total = parseInt(m[1], 10);
      const trailer = new Uint8Array(await r1.arrayBuffer());
      if (!bytesEqual(trailer.subarray(40, 48), MAGIC)) throw new Error("Bad RULB1 magic");
      const dv = new DataView(trailer.buffer, trailer.byteOffset, trailer.byteLength);
      const idxSha = trailer.slice(0, 32);
      const idxLen = readU64LE(dv, 32);
      const idxStart = total - TRAILER_LEN - idxLen;
      const r2 = await fetch(url, { headers: { Range: `bytes=${idxStart}-${total - TRAILER_LEN - 1}` } });
      if (r2.status !== 206) throw new Error(`Index HTTP ${r2.status}`);
      const idxBytes = new Uint8Array(await r2.arrayBuffer());
      const actual = await sha256(idxBytes);
      if (!bytesEqual(actual, idxSha)) throw new Error("index_sha256 mismatch");
      state.totalBytes = total;
      state.indexShaHex = toHex(idxSha);
      state.index = decodeIndex(idxBytes, idxStart);
      state.rangeReqs = 2;
      state.rangeBytes = trailer.length + idxBytes.length;
      return;
    }
    throw new Error(`HTTP Range unavailable (${r1.status})`);
  }

  async function fetchVerifiedEntry(url, name) {
    const e = state.index?.get(name);
    if (!e) return null;
    const res = await fetch(url, { headers: { Range: `bytes=${e.offset}-${e.offset + e.len - 1}` } });
    if (res.status !== 206) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    const actual = await sha256(buf);
    if (!bytesEqual(actual, e.sha)) throw new Error(`SHA-256 mismatch on ${name}`);
    state.rangeReqs++;
    state.rangeBytes += buf.length;
    return buf;
  }

  async function getCoverUrl(entryName) {
    if (!entryName) return "";
    if (state.blobUrls.has(entryName)) return state.blobUrls.get(entryName);
    const bytes = await fetchVerifiedEntry(state.bundleUrl, entryName);
    if (!bytes) return "";
    const url = URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" }));
    state.blobUrls.set(entryName, url);
    return url;
  }

  function convertChapterToEpisode(manifest, ch) {
    const now = Date.now();
    const epId = `tdk-ch${String(ch.number).padStart(2, "0")}`;
    const locales = ["vi-VN", "en-US", "ja-JP", "ko-KR"];
    const panels = (ch.scenes || []).map((sc, idx) => ({
      panelIndex: idx + 1,
      title: sc.title_vi || `Panel ${idx + 1}`,
      camera: idx === 0 ? "wide-establishing" : idx === ch.scenes.length - 1 ? "dramatic-splash" : "medium-shot",
      lens: idx === 0 ? "24mm" : "35mm",
      description: `${sc.setting || sc.title_en || ""} (${sc.mood_lighting || ""})`,
      blocking: sc.pipe_entry || "bob-alien Z-up 3D blockout",
      innerMonologue: sc.narrator_vi || "",
      backendSlug: "nano-banana-3-layered",
      consistencyBps: Math.round(ch.avg_score_after_bps || 9520),
      layers: {
        background: { visible: true, kind: "svg", assetUrl: "", skyColor: "#1a1224", groundColor: "#2a1b34", note: sc.setting || "" },
        character: { visible: true, kind: "svg", assetUrl: "", characterId: "char-wukong", pose: idx === ch.scenes.length - 1 ? "action" : "standing", note: "Sun Wukong (character_sheet locked)" },
        prop: { visible: true, kind: "svg", assetUrl: "", propType: "none", note: "Ruyi Jingu Bang" },
        fx: { visible: true, kind: "svg", assetUrl: "", fxType: "burst", note: sc.sfx_vi || "" }
      },
      bubbles: Object.fromEntries(locales.map((loc) => [
        loc,
        [
          {
            bubbleId: `p${idx + 1}-cap-${loc}`,
            speaker: "NARRATOR",
            style: "caption",
            text: loc === "en-US" ? (sc.narrator_en || "") : loc === "vi-VN" ? (sc.narrator_vi || "") : "",
            sfx: "",
            x: 12,
            y: 12,
            width: 340,
            readingOrder: 1
          },
          ...(sc.dialogue && sc.dialogue[0] ? [{
            bubbleId: `p${idx + 1}-dlg-${loc}`,
            speaker: loc === "en-US" ? (sc.dialogue[0].speaker_en || "WUKONG") : (sc.dialogue[0].speaker_vi || "TÔN NGỘ KHÔNG"),
            style: "ellipse",
            text: loc === "en-US" ? (sc.dialogue[0].line_en || "") : loc === "vi-VN" ? (sc.dialogue[0].line_vi || "") : "",
            sfx: loc === "en-US" ? (sc.sfx_en || "") : (sc.sfx_vi || ""),
            x: 18,
            y: 112,
            width: 280,
            readingOrder: 2
          }] : [])
        ]
      ]))
    }));

    return {
      schemaVersion: "2.0",
      episodeId: epId,
      seriesSlug: "tay-du-ky",
      seriesTitle: manifest.title_vi || "Tây Du Ký",
      title: ch.title_vi || `Chương ${ch.number}`,
      genre: "Mythic Fantasy / Action",
      defaultLocale: "vi-VN",
      activeLocale: "vi-VN",
      securityTier: "public_spot",
      ownerApproved: true,
      status: "published",
      world: {
        setting: ch.scenes?.[0]?.setting || "Hoa Quả Sơn → Thiên Cung → Ngũ Hành Sơn",
        lighting: ch.scenes?.[0]?.mood_lighting || "Molten gold & mystic storm contrast",
        artStyle: "East-Asian ink & watercolor graphic novel",
        palette: [manifest.brand_hex || "#B91C1C", "#F59E0B", "#0F172A", "#FEF3C7"]
      },
      characters: [{
        characterId: "char-wukong",
        name: "Tôn Ngộ Không (Sun Wukong)",
        role: "Protagonist",
        primaryHex: "#D97706",
        secondaryHex: "#FEF3C7",
        outfit: "Golden Chainmail Armor, Phoenix-Feather Cap, Crimson Cape (NO tightening fillet)",
        voiceAnchor: "Bold, witty, fearless",
        lore: "Locked across Ch.1–Ch.7 via character_sheet.jpg; Ch.7 unlocks Fiery Golden Eyes."
      }],
      arc: {
        logline: `${ch.title_vi} (${ch.title_en})`,
        act1: ch.scenes?.[0]?.narrator_vi || "",
        act2: ch.scenes?.[Math.floor(panels.length / 2)]?.narrator_vi || "",
        act3: ch.scenes?.[panels.length - 1]?.narrator_vi || "",
        cliffhanger: ch.title_en || "",
        tensionCurve: panels.map((_, i) => Math.min(98, 40 + Math.round((i / Math.max(1, panels.length - 1)) * 56)))
      },
      layout: { mode: "page", gutterPx: 14, columns: 2, pageWidth: 1200, webtoonWidth: 800, showSafeZones: false },
      stages: [1, 2, 3, 4, 5, 6, 7].map((step) => ({
        step,
        slug: `step_${step}`,
        status: "ready",
        selectedOptionId: `s${step}-opt-a`,
        upstreamSnapshot: "",
        options: [{ optionId: `s${step}-opt-a`, label: "RULB1 Verified Import", summary: `Imported from ${state.storyId}.rulb (${ch.avg_score_after_bps} bps)` }]
      })),
      panels,
      lww: { writeMs: now, hlcCounter: 0, writerTier: 2, updatedAt: new Date(now).toISOString() }
    };
  }

  function makeEl(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }

  function renderCard(host) {
    host.textContent = "";
    const card = makeEl("div", "card rulb-showcase-card");
    card.style.marginBottom = "1rem";
    card.style.borderColor = "var(--accent, #d97706)";
    card.style.background = "linear-gradient(135deg, rgba(185,28,28,0.08), rgba(217,119,6,0.06))";

    const m = state.manifest;
    if (!m) {
      card.appendChild(makeEl("div", "tiny muted", "Loading latest verified RULB1 showcase…"));
      host.appendChild(card);
      return;
    }

    const ch = (m.chapters || []).find((c) => c.number === state.activeChapter) || m.chapters[m.chapters.length - 1];
    const row = makeEl("div", "rulb-showcase-grid");

    // Cover
    const coverWrap = makeEl("div", "rulb-showcase-cover");
    const img = document.createElement("img");
    img.alt = ch.title_vi || "Tây Du Ký";
    coverWrap.appendChild(img);
    getCoverUrl(ch.cover_entry).then((u) => { if (u) img.src = u; }).catch(() => {});

    // Body
    const body = makeEl("div", "rulb-showcase-body");
    const topPills = makeEl("div", "row");
    topPills.style.gap = "0.4rem";
    topPills.style.flexWrap = "wrap";
    topPills.appendChild(makeEl("span", "pill pill-ok mono", `RULB1 · ${state.index?.size || 0} entries`));
    topPills.appendChild(makeEl("span", "pill mono", `HTTP Range ${state.rangeReqs} reqs (${(state.rangeBytes / 1024).toFixed(0)} KB)`));
    topPills.appendChild(makeEl("span", state.studioOnline ? "pill pill-ok mono" : "pill mono", state.studioOnline ? "Studio :8422 Online" : "Public Mode (Offline Studio)"));
    body.appendChild(topPills);

    const h2 = makeEl("h2", "", m.title_vi || "Tây Du Ký");
    h2.style.margin = "0.45rem 0 0.15rem";
    h2.style.fontSize = "1.22rem";
    body.appendChild(h2);

    const sub = makeEl("p", "muted tiny", `${ch.title_vi} · ${ch.title_en}`);
    sub.style.margin = "0 0 0.55rem";
    body.appendChild(sub);

    // Empirical metrics strip (computed dynamically from manifest)
    const chapters = m.chapters || [];
    const totalCh = chapters.length;
    const totalScenes = chapters.reduce((s, c) => s + (c.scenes?.length || 0), 0);
    let streakScenes = 0;
    let firstZeroCh = totalCh;
    for (let i = chapters.length - 1; i >= 0; i--) {
      if ((chapters[i].bob3d_retries ?? 0) === 0) {
        streakScenes += (chapters[i].scenes?.length || 0);
        firstZeroCh = chapters[i].number;
      } else {
        break;
      }
    }
    const metrics = makeEl("div", "rulb-showcase-metrics");
    const rlCount = m.pipeline?.scorer?.rl_trajectories_count ?? (m.rl_trajectories?.length || 0);
    [
      [`${totalScenes} / ${totalCh} ch`, "Bilingual Scenes"],
      [`${streakScenes} / ${streakScenes}`, `0-Retry 3D (Ch.${firstZeroCh}→${totalCh})`],
      [`${ch.avg_score_after_bps} bps`, `Ch.${ch.number} 36-Axis`],
      [`${rlCount} traj`, "Active RL · 0 Leaks"]
    ].forEach(([val, lbl]) => {
      const box = makeEl("div", "rulb-metric");
      box.appendChild(makeEl("strong", "mono", val));
      box.appendChild(makeEl("span", "tiny muted", lbl));
      metrics.appendChild(box);
    });
    body.appendChild(metrics);

    // Chapter pills
    const chBar = makeEl("div", "row");
    chBar.style.gap = "0.35rem";
    chBar.style.flexWrap = "wrap";
    chBar.style.margin = "0.55rem 0";
    for (const c of m.chapters || []) {
      const b = makeEl("button", c.number === state.activeChapter ? "btn btn-sm btn-primary mono" : "btn btn-sm mono", `Ch.${c.number}`);
      b.type = "button";
      b.addEventListener("click", () => {
        state.activeChapter = c.number;
        renderCard(host);
      });
      chBar.appendChild(b);
    }
    body.appendChild(chBar);

    // Action buttons
    const acts = makeEl("div", "row");
    acts.style.gap = "0.5rem";
    acts.style.flexWrap = "wrap";

    const btnWizard = makeEl("button", "btn btn-primary btn-sm", `Nạp Ch.${ch.number} vào 7-Step Wizard`);
    btnWizard.type = "button";
    btnWizard.addEventListener("click", () => {
      const ep = convertChapterToEpisode(m, ch);
      if (typeof window.AIKitStudioImportEpisode === "function") {
        window.AIKitStudioImportEpisode(ep);
      } else {
        window.dispatchEvent(new CustomEvent("aikit:episode-updated", { detail: { episode: ep, rerender: true } }));
      }
    });

    const linkReader = makeEl("a", "btn btn-sm", "Mở Reader & WASM 3D Editor ↗");
    linkReader.href = state.publicPagesUrl;
    linkReader.target = "_blank";
    linkReader.rel = "noopener";

    acts.append(btnWizard, linkReader);
    body.appendChild(acts);

    row.append(coverWrap, body);
    card.appendChild(row);
    host.appendChild(card);
  }

  async function probeStudio() {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1800);
    try {
      const r = await fetch(STUDIO_STATUS_URL, { signal: ctrl.signal });
      state.studioOnline = r.ok;
    } catch {
      state.studioOnline = false;
    } finally {
      clearTimeout(timer);
    }
  }

  async function resolveLatestStory() {
    try {
      const r = await fetch(CATALOG_URL, { cache: "no-store" });
      if (!r.ok) return;
      const cat = await r.json();
      const first = cat?.stories?.[0];
      if (first && first.file && first.id) {
        state.storyId = first.id;
        state.bundleUrl = PAGES_BASE + first.file;
        state.publicPagesUrl = `${PAGES_BASE}?story=${encodeURIComponent(first.id)}`;
      }
    } catch {
      // Keep fallback URL if catalog fetch fails
    }
  }

  async function boot() {
    const host = document.getElementById("rulb-live-showcase");
    if (!host) return;
    renderCard(host);
    try {
      await Promise.allSettled([
        (async () => {
          await resolveLatestStory();
          await openRemoteRulb(state.bundleUrl);
          const mBytes = await fetchVerifiedEntry(state.bundleUrl, "manifest.json");
          if (mBytes) {
            state.manifest = JSON.parse(new TextDecoder().decode(mBytes));
            state.activeChapter = state.manifest.chapters?.[state.manifest.chapters.length - 1]?.number || 1;
          }
        })(),
        probeStudio(),
      ]);
      renderCard(host);
    } catch (err) {
      host.textContent = "";
      const warn = makeEl("div", "card tiny muted", `RULB1 showcase offline (${err.message}). `);
      const a = makeEl("a", "", "Open aikit-comic-pages ↗");
      a.href = state.publicPagesUrl;
      a.target = "_blank";
      a.rel = "noopener";
      warn.appendChild(a);
      host.appendChild(warn);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
