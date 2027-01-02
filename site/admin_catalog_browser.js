/**
 * AIKit Comic Studio Admin — AlienBrowser Chrome Session Import &
 * Content Types / Provider Types / Publishing Channels Registry UI.
 * Zero raw cookie values are ever displayed or persisted to Cloudflare R2.
 */
(function () {
  "use strict";

  const R = window.AlienRuntimes;
  if (!R) return;

  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const state = {
    catalog: null,
    sessions: [],
    presets: []
  };

  function toast(msg, isErr = false) {
    const t = $("toast");
    if (!t) return;
    t.textContent = msg;
    t.style.borderColor = isErr ? "var(--red)" : "var(--accent)";
    t.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove("show"), 3600);
  }

  function statusPill(st) {
    const cls = st === "active" ? "pill-ok"
      : st === "imported" ? "pill-accent"
        : st === "challenge_required" || st === "expired" ? "pill-err"
          : "pill-warn";
    return `<span class="pill mono ${cls}">${esc(st || "imported")}</span>`;
  }

  // ---- AlienBrowser & Chrome Session Import ----
  function renderSessionRows() {
    const tbody = $("ab-sessions-tbody");
    if (!tbody) return;
    if (!state.sessions.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="tiny muted">No Chrome sessions imported yet. Paste Cookie-Editor JSON, Netscape cookies.txt, Playwright storageState, or Copy as cURL above.</td></tr>`;
      return;
    }
    tbody.innerHTML = state.sessions.map((s) => `<tr>
      <td><strong>${esc(s.label)}</strong><div class="tiny mono muted">${esc(s.sessionId)} &middot; ${esc(s.importedVia)}</div></td>
      <td class="mono tiny">${esc(s.origin)}</td>
      <td class="mono tiny">${s.cookieCount} <span class="muted">(${esc((s.cookieNames || []).slice(0, 3).join(", "))}${s.cookieCount > 3 ? "…" : ""})</span></td>
      <td>${s.pureAlienJarVerified ? `<span class="pill pill-ok tiny mono">1P Jar OK</span>` : `<span class="pill pill-warn tiny mono">local</span>`}</td>
      <td>${statusPill(s.status)}<div class="tiny muted">${esc((s.statusDetail || "").slice(0, 72))}</div></td>
      <td>
        <div class="row" style="gap:0.25rem;flex-wrap:nowrap;">
          <button class="btn btn-sm" type="button" data-ab-probe="${esc(s.sessionId)}">Probe</button>
          <button class="btn btn-sm btn-danger" type="button" data-ab-del="${esc(s.sessionId)}">Delete</button>
        </div>
      </td>
    </tr>`).join("");

    tbody.querySelectorAll("[data-ab-probe]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        try {
          const out = await R.probeBrowserSession(btn.dataset.abProbe);
          toast(`Probed ${out.session.label}: ${out.session.status}`);
          await refreshSessions();
        } catch (err) {
          toast(`Probe failed: ${err.message}`, true);
        } finally {
          btn.disabled = false;
        }
      });
    });

    tbody.querySelectorAll("[data-ab-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await R.deleteBrowserSession(btn.dataset.abDel);
          toast("Deleted Chrome session from local vault.");
          await refreshSessions();
        } catch (err) {
          toast(`Delete failed: ${err.message}`, true);
        }
      });
    });
  }

  async function refreshSessions() {
    try {
      const data = await R.listBrowserSessions();
      state.sessions = Array.isArray(data.sessions) ? data.sessions : [];
      if ($("ab-bridge-status")) {
        $("ab-bridge-status").textContent = `AlienBrowser :8422 online · ${state.sessions.length} session(s) in 0600 vault`;
      }
    } catch (err) {
      state.sessions = [];
      if ($("ab-bridge-status")) {
        $("ab-bridge-status").textContent = `AlienBrowser :8422 offline (${err.message})`;
      }
    }
    renderSessionRows();
    window.dispatchEvent(new CustomEvent("aikit:catalog-browser-updated"));
  }

  async function loadPresets() {
    try {
      const data = await R.getBrowserPresets();
      state.presets = Array.isArray(data.presets) ? data.presets : [];
      const sel = $("ab-preset");
      if (sel && state.presets.length) {
        sel.innerHTML = state.presets.map((p) => `<option value="${esc(p.id)}" data-origin="${esc(p.origin)}">${esc(p.label)} (${esc(p.origin)})</option>`).join("");
        sel.onchange = () => {
          const opt = sel.options[sel.selectedIndex];
          if (opt && $("ab-origin")) $("ab-origin").value = opt.dataset.origin || "";
          if (opt && $("ab-label")) $("ab-label").value = state.presets.find((x) => x.id === sel.value)?.label || "";
        };
      }
    } catch { /* offline fallback keeps static options */ }
  }

  function wireAlienBrowserPanel() {
    const fileInp = $("ab-import-file");
    fileInp?.addEventListener("change", async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      $("ab-payload").value = await f.text();
      toast(`Loaded ${f.name} into import box.`);
    });

    $("btn-ab-import")?.addEventListener("click", async () => {
      const payload = ($("ab-payload")?.value || "").trim();
      if (!payload) return toast("Paste or upload a Chrome cookie/session export first.", true);
      try {
        const res = await R.importBrowserSession({
          servicePreset: $("ab-preset")?.value || "custom-web",
          label: ($("ab-label")?.value || "").trim(),
          origin: ($("ab-origin")?.value || "").trim(),
          format: $("ab-format")?.value || "auto",
          payload
        });
        $("ab-payload").value = "";
        toast(`Imported ${res.session.cookieCount} cookie(s) -> ${res.session.label} (1P Jar verified=${res.session.pureAlienJarVerified})`);
        await refreshSessions();
      } catch (err) {
        toast(`Session import failed: ${err.message}`, true);
      }
    });

    $("btn-ab-import-cdp")?.addEventListener("click", async () => {
      try {
        const res = await R.importBrowserSessionFromCdp({
          servicePreset: $("ab-preset")?.value || "custom-web",
          label: ($("ab-label")?.value || "").trim(),
          origin: ($("ab-origin")?.value || "").trim()
        });
        toast(`Imported ${res.session.cookieCount} cookie(s) from running Chrome CDP.`);
        await refreshSessions();
      } catch (err) {
        toast(`Chrome CDP import failed: ${err.message}`, true);
      }
    });

    $("btn-ab-refresh")?.addEventListener("click", () => void refreshSessions());
    $("btn-ab-copy-cdp")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText('open -na "Google Chrome" --args --remote-debugging-port=9222');
        toast("Copied macOS Chrome CDP launch command.");
      } catch {
        toast("Copy failed.", true);
      }
    });
  }

  // ---- Content Types, Provider Types & Channels Registry ----
  function renderContentTypes() {
    const tbody = $("cat-types-tbody");
    if (!tbody || !state.catalog) return;
    const list = state.catalog.contentTypes || [];
    tbody.innerHTML = list.map((ct, idx) => `<tr>
      <td><strong>${esc(ct.label)}</strong><div class="tiny mono muted">${esc(ct.id)} &middot; ${esc(ct.mediaType)}</div></td>
      <td class="mono tiny">${esc((ct.aspectRatios || []).join(", "))}</td>
      <td class="mono tiny">${esc(ct.defaultProviderType || "")}</td>
      <td class="mono tiny">${esc((ct.defaultChannels || []).join(", "))}</td>
      <td class="tiny">${esc((ct.exportFormats || []).join(", "))}</td>
      <td>
        <div class="row" style="gap:0.25rem;flex-wrap:nowrap;">
          ${ct.id === "x-tech-news-card" ? `<button class="btn btn-sm btn-primary" type="button" data-ct-preview="${esc(ct.id)}">Preview 3:2</button>` : ""}
          <button class="btn btn-sm" type="button" data-ct-edit="${idx}">Edit</button>
          <button class="btn btn-sm btn-danger" type="button" data-ct-del="${idx}">Delete</button>
        </div>
      </td>
    </tr>`).join("");

    tbody.querySelectorAll("[data-ct-preview]").forEach((btn) => {
      btn.addEventListener("click", () => void renderXTechCardPreview());
    });
    tbody.querySelectorAll("[data-ct-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ct = state.catalog.contentTypes[Number(btn.dataset.ctEdit)];
        if (!ct) return;
        $("ct-id").value = ct.id;
        $("ct-label").value = ct.label;
        $("ct-description").value = ct.description || "";
        $("ct-aspectRatios").value = (ct.aspectRatios || []).join(", ");
        $("ct-defaultProviderType").value = ct.defaultProviderType || "alien-candle-http";
        $("ct-defaultChannels").value = (ct.defaultChannels || []).join(", ");
        $("ct-exportFormats").value = (ct.exportFormats || []).join(", ");
        $("ct-sampleUrl").value = ct.sampleReferenceUrl || "";
      });
    });
    tbody.querySelectorAll("[data-ct-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        state.catalog.contentTypes.splice(Number(btn.dataset.ctDel), 1);
        await saveCatalog("Deleted content type.");
      });
    });
  }

  function stagePill(stage) {
    if (stage === "experimental") return `<span class="pill pill-warn tiny">experimental</span>`;
    if (stage === "not-wired") return `<span class="pill tiny">not connected</span>`;
    return `<span class="pill pill-ok tiny">connected</span>`;
  }

  function renderProviderTypes() {
    const tbody = $("cat-providers-tbody");
    if (!tbody || !state.catalog) return;
    tbody.innerHTML = (state.catalog.providerTypes || []).map((pt, idx) => `<tr>
      <td><strong>${esc(pt.label)}</strong><div class="tiny mono muted">${esc(pt.id)}</div><div class="tiny muted">${esc(pt.description || "")}</div></td>
      <td class="mono tiny">${esc(pt.category)}</td>
      <td class="mono tiny">${esc(pt.authMode)}</td>
      <td class="mono tiny">${esc(pt.endpoint || "—")}</td>
      <td>${stagePill(pt.stage)}</td>
      <td>${pt.uncensoredReady ? `<span class="pill pill-ok tiny">uncensored</span>` : `<span class="pill tiny">standard</span>`}</td>
      <td>
        <button class="btn btn-sm btn-danger" type="button" data-pt-del="${idx}">Delete</button>
      </td>
    </tr>`).join("");
    tbody.querySelectorAll("[data-pt-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        state.catalog.providerTypes.splice(Number(btn.dataset.ptDel), 1);
        await saveCatalog("Deleted provider type.");
      });
    });
  }

  function renderChannels() {
    const tbody = $("cat-channels-tbody");
    if (!tbody || !state.catalog) return;
    tbody.innerHTML = (state.catalog.channels || []).map((ch, idx) => `<tr>
      <td><strong>${esc(ch.label)}</strong><div class="tiny mono muted">${esc(ch.id)} &middot; ${esc(ch.handle || "")}</div></td>
      <td class="mono tiny">${esc(ch.aspectRatio)} &middot; ${ch.maxChars}c ${ch.supportsSelfReplyLink ? "&middot; self-reply" : ""}</td>
      <td class="mono tiny">${esc((ch.contentTypeIds || []).join(", "))}</td>
      <td class="mono tiny">${esc(ch.providerType)}</td>
      <td class="mono tiny">${esc(ch.browserSessionId || "—")}</td>
      <td>
        <div class="row" style="gap:0.25rem;flex-wrap:nowrap;">
          <button class="btn btn-sm" type="button" data-ch-edit="${idx}">Edit</button>
          <button class="btn btn-sm btn-danger" type="button" data-ch-del="${idx}">Delete</button>
        </div>
      </td>
    </tr>`).join("");
    tbody.querySelectorAll("[data-ch-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ch = state.catalog.channels[Number(btn.dataset.chEdit)];
        if (!ch) return;
        $("ch-id").value = ch.id;
        $("ch-label").value = ch.label;
        $("ch-handle").value = ch.handle || "";
        $("ch-aspectRatio").value = ch.aspectRatio || "3:2";
        $("ch-maxChars").value = String(ch.maxChars || 280);
        $("ch-contentTypeIds").value = (ch.contentTypeIds || []).join(", ");
        $("ch-providerType").value = ch.providerType || "alien-browser-session";
        $("ch-browserSessionId").value = ch.browserSessionId || "";
        $("ch-selfReply").checked = Boolean(ch.supportsSelfReplyLink);
      });
    });
    tbody.querySelectorAll("[data-ch-del]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        state.catalog.channels.splice(Number(btn.dataset.chDel), 1);
        await saveCatalog("Deleted publishing channel.");
      });
    });
  }

  function renderCatalogAll() {
    renderContentTypes();
    renderProviderTypes();
    renderChannels();
    window.dispatchEvent(new CustomEvent("aikit:catalog-browser-updated"));
  }

  async function saveCatalog(msg = "Saved Content/Provider/Channel catalog to R2.") {
    try {
      const res = await R.saveContentCatalog(state.catalog);
      state.catalog = res.catalog;
      renderCatalogAll();
      toast(`${msg} (${res.source})`);
    } catch (err) {
      toast(`Catalog save failed: ${err.message}`, true);
    }
  }

  async function renderXTechCardPreview() {
    const box = $("cat-x-preview-box");
    if (!box) return;
    box.hidden = false;
    const brand = ($("x-prev-brand")?.value || "Meta").trim();
    const bgHex = /^#[0-9a-f]{6}$/i.test($("x-prev-bg")?.value || "") ? $("x-prev-bg").value : "#1877F2";
    const headline = ($("x-prev-headline")?.value || "Meta released Stem Fission on Hugging Face.").trim();
    const svg = `<svg viewBox="0 0 600 400" width="100%" style="max-width:480px;border-radius:14px;display:block;box-shadow:0 12px 28px rgba(0,0,0,0.35);">
      <rect width="600" height="400" fill="${bgHex}" />
      <text x="300" y="218" text-anchor="middle" fill="#FFFFFF" font-family="system-ui,sans-serif" font-size="78" font-weight="700" letter-spacing="-1">&infin; ${esc(brand)}</text>
      <text x="300" y="366" text-anchor="middle" fill="rgba(255,255,255,0.78)" font-family="monospace" font-size="14">3:2 Brand Card &middot; x-tech-news-card</text>
    </svg>`;
    $("cat-x-preview-svg").innerHTML = svg;
    $("cat-x-preview-post").textContent = [
      headline,
      "",
      "• Structured bulleted highlights",
      "• Benchmark callouts (e.g. 14.97 dB cSDR)",
      "• Single minimalist 3:2 brand card",
      "",
      "Self-reply: Source link card (Hugging Face / GitHub)"
    ].join("\n");

    // Also render real PNG via Pure-Alien AlienBrowser (:8422) if online!
    const amlStat = $("cat-x-preview-aml-stat");
    try {
      const aml = `(aml 1 (head (title "${brand.replace(/"/g, "")}") (caps (clipboard-w))) (view (vstack :bg ${bgHex} :pad 60 (text :fg #FFFFFF "${brand.replace(/"/g, "")}"))))`;
      const out = await R.renderAlienBrowserAml(aml, 600, 400, "https://aikit.local/");
      if ($("cat-x-preview-png")) {
        $("cat-x-preview-png").src = out.dataUrl;
        $("cat-x-preview-png").hidden = false;
      }
      if (amlStat) amlStat.textContent = `AlienBrowser PNG rendered: ${out.bytes} B (600x400 RGBA)`;
    } catch (err) {
      if (amlStat) amlStat.textContent = `SVG preview ready (AlienBrowser PNG: ${err.message})`;
    }
  }

  function wireCatalogForms() {
    $("btn-cat-save-r2")?.addEventListener("click", () => void saveCatalog());
    $("btn-cat-reset")?.addEventListener("click", async () => {
      try {
        const res = await R.resetContentCatalog();
        state.catalog = res.catalog;
        renderCatalogAll();
        toast("Reset Content/Provider/Channel catalog defaults.");
      } catch (err) {
        toast(`Catalog reset failed: ${err.message}`, true);
      }
    });
    $("btn-x-prev-refresh")?.addEventListener("click", () => void renderXTechCardPreview());

    $("form-cat-type")?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (!state.catalog) return;
      const id = ($("ct-id").value || "").trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
      if (!id) return toast("Content type ID required.", true);
      const entry = {
        id,
        label: ($("ct-label").value || id).trim(),
        description: ($("ct-description").value || "").trim(),
        aspectRatios: ($("ct-aspectRatios").value || "3:2").split(",").map((s) => s.trim()).filter(Boolean),
        defaultAspectRatio: (($("ct-aspectRatios").value || "3:2").split(",")[0] || "3:2").trim(),
        mediaType: "single-image-post",
        structureFields: ["headline", "bullets", "media", "sourceUrl"],
        defaultProviderType: $("ct-defaultProviderType").value || "alien-candle-http",
        defaultChannels: ($("ct-defaultChannels").value || "").split(",").map((s) => s.trim()).filter(Boolean),
        exportFormats: ($("ct-exportFormats").value || "png, json").split(",").map((s) => s.trim()).filter(Boolean),
        sampleReferenceUrl: ($("ct-sampleUrl").value || "").trim(),
        enabled: true
      };
      const idx = state.catalog.contentTypes.findIndex((x) => x.id === id);
      if (idx >= 0) state.catalog.contentTypes[idx] = { ...state.catalog.contentTypes[idx], ...entry };
      else state.catalog.contentTypes.push(entry);
      await saveCatalog(`Saved content type "${entry.label}".`);
    });

    $("form-cat-channel")?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (!state.catalog) return;
      const id = ($("ch-id").value || "").trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
      if (!id) return toast("Channel ID required.", true);
      const entry = {
        id,
        label: ($("ch-label").value || id).trim(),
        handle: ($("ch-handle").value || "").trim(),
        platform: id.split("-")[0] || "custom",
        aspectRatio: ($("ch-aspectRatio").value || "3:2").trim(),
        maxChars: Math.max(1, Number($("ch-maxChars").value) || 280),
        supportsSelfReplyLink: Boolean($("ch-selfReply").checked),
        contentTypeIds: ($("ch-contentTypeIds").value || "").split(",").map((s) => s.trim()).filter(Boolean),
        providerType: $("ch-providerType").value || "alien-browser-session",
        browserSessionId: ($("ch-browserSessionId").value || "").trim(),
        publishMode: "draft-or-session",
        enabled: true
      };
      const idx = state.catalog.channels.findIndex((x) => x.id === id);
      if (idx >= 0) state.catalog.channels[idx] = { ...state.catalog.channels[idx], ...entry };
      else state.catalog.channels.push(entry);
      await saveCatalog(`Saved channel "${entry.label}".`);
    });
  }

  async function boot() {
    wireAlienBrowserPanel();
    wireCatalogForms();
    await loadPresets();
    void refreshSessions();
    try {
      const res = await R.syncContentCatalogFromWorker();
      state.catalog = res.catalog;
    } catch {
      state.catalog = R.loadContentCatalog();
    }
    renderCatalogAll();
  }

  window.AdminCatalogBrowser = {
    getCatalog: () => state.catalog,
    getSessions: () => state.sessions,
    refreshSessions,
    renderXTechCardPreview
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => void boot());
  else void boot();
})();
