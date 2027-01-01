/** Small helpers shared by the production workspace tabs: DOM, wording, requests, engines. */
import { createStudioService } from "../studio_core/service.mjs";
import { VI } from "./strings.mjs";

export const host = () => window.StudioHost;
const lang = () => window.StudioI18n?.getLang?.() || "vi";

/** English source text in the current language. {name} marks are filled from vars. */
export function T(en, vars = {}) {
  const text = lang() === "vi" ? VI[en] ?? en : en;
  return text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k])));
}

/** Wording picked from a {vi, en} pair written by the user. */
export const words = (w) => (lang() === "vi" ? w?.vi || w?.en : w?.en || w?.vi) || "";

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k === "value" || k === "checked" || k === "disabled") node[k] = v;
    else node.setAttribute(k, v === true ? "" : String(v));
  }
  node.append(...nodes(children));
  return node;
}
const nodes = (children) => children.flat(2).filter((c) => c !== null && c !== undefined && c !== false).map((c) => (c instanceof Node ? c : String(c)));
/** Replaces what a node holds; null and false are left out. */
export const fill = (node, ...children) => node.replaceChildren(...nodes(children));

export const button = (label, onclick, cls = "", spoken = undefined) => el("button", { type: "button", class: `btn btn-sm ${cls}`, onclick, "aria-label": spoken, title: spoken }, label);

let fieldNo = 0;
export function field(label, control) {
  control.id ||= `pw-f${++fieldNo}`;
  return el("div", { class: "field" }, el("label", { class: "field-label", for: control.id }, label), control);
}
export const input = (value, attrs = {}) => el("input", { type: "text", value: value ?? "", ...attrs });
export const area = (value, attrs = {}) => el("textarea", { rows: 3, value: value ?? "", ...attrs });
/** options: [value, label] pairs */
export const select = (value, options, attrs = {}) => {
  const node = el("select", attrs, options.map(([v, label]) => el("option", { value: v }, label)));
  node.value = value ?? "";
  if (node.selectedIndex < 0) node.selectedIndex = 0;
  return node;
};
export const check = (label, checked, onchange) => el("label", { class: "pw-check" }, el("input", { type: "checkbox", checked, onchange: (e) => onchange(e.target.checked) }), label);

export const toast = (msg, bad = false) => host()?.showToast(msg, bad);

/** Runs an action with its button disabled; errors are shown, never swallowed. */
export async function busy(btn, action) {
  const target = btn instanceof Event ? btn.currentTarget : btn;
  if (target) target.disabled = true;
  try { return await action(); } catch (err) { toast(T(err.message), true); return undefined; } finally { if (target) target.disabled = false; }
}

/** Asks before something leaves the machine or changes an episode. Resolves to true or false. */
export function confirmBox(title, body, yes) {
  return new Promise((done) => {
    const dlg = el("dialog", { class: "pw-confirm", "aria-label": title, "data-no-i18n": true },
      el("h3", {}, title), body, el("div", { class: "row pw-end" }, button(T("Cancel"), () => dlg.close("no")), button(yes, () => dlg.close("yes"), "btn-primary")));
    dlg.addEventListener("close", () => { dlg.remove(); done(dlg.returnValue === "yes"); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

// --- Requests: the Worker when there is one, the same service over IndexedDB when there is not ---

let dbOpen = null;
function db() {
  dbOpen ||= new Promise((done, bad) => {
    const req = indexedDB.open("aikit-studio-production", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("docs");
    req.onsuccess = () => done(req.result);
    req.onerror = () => { dbOpen = null; bad(req.error); };
  });
  return dbOpen;
}
async function inStore(mode, run) {
  const tx = (await db()).transaction("docs", mode);
  const store = tx.objectStore("docs");
  return new Promise((done, bad) => {
    let out;
    run(store, (v) => { out = v; });
    tx.oncomplete = () => done(out);
    tx.onabort = () => bad(tx.error || new Error("This was changed elsewhere. Reload and try again."));
  });
}
const localDocs = {
  get: (key) => inStore("readonly", (s, out) => { const r = s.get(key); r.onsuccess = () => out(r.result ?? null); }),
  put: (key, value, etag) => inStore("readwrite", (s) => {
    const r = s.get(key);
    r.onsuccess = () => { if ((r.result?.etag ?? null) !== etag) s.transaction.abort(); else s.put({ value, etag: crypto.randomUUID() }, key); };
  }).catch((err) => { throw Object.assign(err, { status: 409 }); }),
  getBytes: (key) => inStore("readonly", (s, out) => { const r = s.get(key); r.onsuccess = () => out(r.result ?? null); }),
  putBytes: (key, bytes) => inStore("readwrite", (s) => { s.put(bytes, key); }),
  list: (prefix) => inStore("readonly", (s, out) => { const r = s.getAllKeys(IDBKeyRange.bound(prefix, `${prefix}\uffff`)); r.onsuccess = () => out(r.result); })
};
const copy = (v) => JSON.parse(JSON.stringify(v));
const saveLocal = async (ep) => {
  const before = host().getEpisodes().find((e) => e.episodeId === ep.episodeId);
  host().saveEpisode(copy(ep));
  if (host().persist()) return copy(host().getEpisodes().find((e) => e.episodeId === ep.episodeId));
  // What the user is told was not saved must not stay either, or the next save would keep it.
  host().putBack(ep.episodeId, before);
  throw Object.assign(new Error("The browser has no room left, so this was not saved. Export or delete some episodes first."), { status: 507 });
};
const localEpisodes = {
  list: async (slug) => copy(host().getEpisodes().filter((e) => e.seriesSlug === slug)),
  get: async (epId) => copy(host().getEpisodes().find((e) => e.episodeId === epId) ?? null),
  put: saveLocal,
  create: saveLocal
};
let local = null;
const localService = () => (local ||= createStudioService({ docs: localDocs, episodes: localEpisodes, wasm: () => window.StudioLoader.ensureWasm() }));

/** One workspace operation. Episodes in the answer replace the copies the studio holds. */
export async function api(method, path, body, query = {}) {
  const base = host().getWorkerUrl();
  const bytes = body instanceof Uint8Array ? body : null;
  if (!base) {
    const res = await localService()({ method, path: `/v1/studio/${path}`, query, body: bytes ? {} : copy(body ?? {}), bytes });
    return res.body;
  }
  await host().flush();
  const qs = new URLSearchParams(query).toString();
  const res = await fetch(`${base}/v1/studio/${path}${qs ? `?${qs}` : ""}`, {
    method, headers: body === undefined ? {} : { "content-type": bytes ? "text/plain; charset=utf-8" : "application/json" },
    body: body === undefined ? undefined : bytes ?? JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { status: res.status, details: data.details });
  const touched = [data.episode?.episodeId, ...(data.changed || []).map((c) => c.episodeId), ...(data.episodes || []).filter((e) => typeof e === "string")];
  await host().pull([...new Set(touched.filter(Boolean))]);
  return data;
}

// --- Engines ---

const NO_ENGINE = "No AI engine is connected. Open Runtimes to add one.";

/** Where text would go, so the user can decide before it is sent. */
export function textEngine() {
  const rt = window.AlienRuntimes;
  const cfg = rt?.loadCfg?.() || {};
  const step = rt?.resolveModelForStep?.(3) || rt?.getModelById?.(rt?.getStepConfig?.(3)?.modelId);
  return [step?.label || step?.id, cfg.byoUrl && `${cfg.byoModel || "BYO"} @ ${cfg.byoUrl}`].filter(Boolean).join(" → ") || T("none");
}
export async function askText({ system, user }, maxTokens = 4000) {
  const out = await window.AlienRuntimes.generateText(system, user, { step: 3, systemPrompt: system, maxTokens, temperature: 0.2 });
  if (!out.text) throw new Error(out.errors?.length ? out.errors.join("; ") : NO_ENGINE);
  return out;
}

const PICTURE_KEY = "aikit_studio_picture_engine_v1";
export function pictureEngine() {
  try { return { url: "", model: "", ...JSON.parse(localStorage.getItem(PICTURE_KEY) || "{}") }; } catch { return { url: "", model: "" }; }
}
export const savePictureEngine = (v) => localStorage.setItem(PICTURE_KEY, JSON.stringify(v));

/** Reads a picture address. Data URLs are decoded here because the page policy does not let fetch open them. */
async function readPicture(url) {
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(url);
  if (m) return new Blob([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], { type: m[1] });
  const res = await fetch(url.startsWith("/") ? `${host().getWorkerUrl()}${url}` : url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.blob();
}

/** One picture from an OpenAI-compatible picture endpoint. References go along as files. */
export async function drawPicture({ prompt, seed, references }) {
  const { url, model } = pictureEngine();
  if (!url) throw new Error("No picture engine is set. Add its address first.");
  const cfg = window.AlienRuntimes?.loadCfg?.() || {};
  const base = url.replace(/\/+$/, "");
  const headers = cfg.byoKey && cfg.byoUrl && new URL(cfg.byoUrl).origin === new URL(base).origin ? { authorization: `Bearer ${cfg.byoKey}` } : {};
  let res;
  if (references.length) {
    const form = new FormData();
    form.set("model", model); form.set("prompt", prompt); form.set("n", "1"); form.set("seed", String(seed));
    for (const [i, r] of references.entries()) form.append("image[]", await readPicture(r), `reference-${i + 1}.png`);
    res = await fetch(`${base}/v1/images/edits`, { method: "POST", headers, body: form });
  } else {
    res = await fetch(`${base}/v1/images/generations`, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ model, prompt, n: 1, seed }) });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || `HTTP ${res.status}`);
  const first = data.data?.[0];
  const made = first?.b64_json ? `data:image/png;base64,${first.b64_json}` : first?.url;
  if (!made) throw new Error("The picture engine returned no picture");
  return storePicture(await readPicture(made));
}

/** Keeps a picture in the asset store, or inside the document when there is no Worker. */
export async function storePicture(blob) {
  const base = host().getWorkerUrl();
  if (base) {
    const res = await fetch(`${base}/v1/studio/assets`, { method: "POST", headers: { "content-type": blob.type || "image/png" }, body: blob });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { asset } = await res.json();
    return base.startsWith("https://") && base !== location.origin ? `${base}${asset.url}` : asset.url;
  }
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
  const c = Object.assign(document.createElement("canvas"), { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) });
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

export function pickFile(accept) {
  return new Promise((done) => {
    const f = el("input", { type: "file", accept, onchange: () => done(f.files[0] || null), oncancel: () => done(null) });
    f.click();
  });
}

/** Panel drawing as an <img>, so its markup stays outside the page. */
export function panelImage(ep, panel, alt) {
  const svg = window.StudioLib.renderPanelSvg(ep, panel, ep.activeLocale || ep.defaultLocale, {});
  const ns = svg.includes("xmlns=") ? svg : svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  const asset = Object.values(panel.layers || {}).find((l) => l?.visible !== false && l?.assetUrl)?.assetUrl;
  // Pictures inside an SVG <img> are not loaded by browsers, so a painted layer is shown directly.
  return el("img", { class: "pw-shot", alt, loading: "lazy", draggable: "false", src: asset || `data:image/svg+xml,${encodeURIComponent(ns)}` });
}

export function download(name, value) {
  window.StudioLib.downloadBlob(name, new Blob([typeof value === "string" ? value : JSON.stringify(value, null, 2)], { type: "application/json" }));
}
export const episodesOf = (slug) => host().getEpisodes().filter((e) => !slug || e.seriesSlug === slug);
