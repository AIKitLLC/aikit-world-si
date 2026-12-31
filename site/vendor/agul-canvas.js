// @aikitstudio/agul-canvas 0.2.0 (MIT), built from AIKitLLC/Adaptive-Generative-UI-Library-AGUL packages/canvas. Do not edit here.

// packages/frame-loop/dist/index.js
function defaultNow() {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}
function createFrameLoop(options = {}) {
  const budgetMs = options.budgetMs ?? Number.POSITIVE_INFINITY;
  const maxTasksPerFrame = options.maxTasksPerFrame ?? Number.POSITIVE_INFINITY;
  const fallbackDelayMs = options.fallbackDelayMs ?? 16;
  const now = options.now ?? defaultNow;
  const customRequest = options.requestFrame;
  const customCancel = options.cancelFrame;
  const hasTimeBudget = Number.isFinite(budgetMs);
  const hasCountBudget = Number.isFinite(maxTasksPerFrame);
  const activeSet = /* @__PURE__ */ new Set();
  const pendingSet = /* @__PURE__ */ new Set();
  let tickId = null;
  let tickMode = "raf";
  let ticking = false;
  function cancelTick() {
    if (tickId === null) return;
    if (tickMode === "custom") customCancel?.(tickId);
    else if (tickMode === "raf") {
      if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(tickId);
    } else clearTimeout(tickId);
    tickId = null;
  }
  function scheduleTick() {
    if (tickId !== null) return;
    if (customRequest) {
      tickMode = "custom";
      tickId = customRequest(runFrame);
    } else if (typeof requestAnimationFrame === "function") {
      tickMode = "raf";
      tickId = requestAnimationFrame(runFrame);
    } else {
      tickMode = "timeout";
      tickId = setTimeout(runFrame, fallbackDelayMs);
    }
  }
  function runFrame() {
    tickId = null;
    if (pendingSet.size > 0) {
      for (const fn of pendingSet) activeSet.add(fn);
      pendingSet.clear();
    }
    if (activeSet.size === 0) return;
    ticking = true;
    const start = hasTimeBudget ? now() : 0;
    let processed = 0;
    try {
      for (const fn of activeSet) {
        activeSet.delete(fn);
        fn();
        processed += 1;
        if (activeSet.size > 0 && (hasCountBudget && processed >= maxTasksPerFrame || hasTimeBudget && now() - start >= budgetMs)) return;
      }
    } finally {
      ticking = false;
      if (activeSet.size > 0 || pendingSet.size > 0) scheduleTick();
    }
  }
  return {
    enqueue(task) {
      if (ticking) {
        pendingSet.add(task);
        return;
      }
      if (activeSet.has(task) || pendingSet.has(task)) return;
      pendingSet.add(task);
      scheduleTick();
    },
    dequeue(task) {
      const removedPending = pendingSet.delete(task);
      const removedActive = activeSet.delete(task);
      if (!removedPending && !removedActive) return;
      if (!ticking && activeSet.size === 0 && pendingSet.size === 0) cancelTick();
    },
    flushNow() {
      if (ticking) return;
      cancelTick();
      runFrame();
    },
    clear() {
      activeSet.clear();
      pendingSet.clear();
      if (!ticking) cancelTick();
    },
    pendingCount() {
      return activeSet.size + pendingSet.size;
    },
    isTicking() {
      return ticking;
    }
  };
}
var sharedFrameLoop = createFrameLoop();

// packages/canvas/dist/index.js
var MIN_ZOOM = 0.1;
var MAX_ZOOM = 4;
var clampZoom = (zoom) => Math.min(4, Math.max(MIN_ZOOM, zoom));
var toWorld = (view, p) => ({
  x: (p.x - view.x) / view.zoom,
  y: (p.y - view.y) / view.zoom
});
function zoomAt(view, at, factor) {
  const zoom = clampZoom(view.zoom * factor);
  const world = toWorld(view, at);
  return {
    x: at.x - world.x * zoom,
    y: at.y - world.y * zoom,
    zoom
  };
}
function bounds(rects) {
  if (rects.length === 0) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const r of rects) {
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w);
    y1 = Math.max(y1, r.y + r.h);
  }
  return {
    x: x0,
    y: y0,
    w: x1 - x0,
    h: y1 - y0
  };
}
function fitView(rects, width, height, pad = 40) {
  const b = bounds(rects);
  if (!b || width <= 0 || height <= 0) return {
    x: 0,
    y: 0,
    zoom: 1
  };
  const zoom = clampZoom(Math.min((width - pad * 2) / b.w, (height - pad * 2) / b.h, 1));
  return {
    x: (width - b.w * zoom) / 2 - b.x * zoom,
    y: (height - b.h * zoom) / 2 - b.y * zoom,
    zoom
  };
}
function reveal(view, r, width, height, pad = 24) {
  const shift = (start, size, room) => {
    if (start < pad) return pad - start;
    const over = start + size - (room - pad);
    return over > 0 ? -Math.min(over, start - pad) : 0;
  };
  return {
    x: view.x + shift(r.x * view.zoom + view.x, r.w * view.zoom, width),
    y: view.y + shift(r.y * view.zoom + view.y, r.h * view.zoom, height),
    zoom: view.zoom
  };
}
function visibleRect(view, width, height, margin = 300) {
  const at = toWorld(view, {
    x: -margin,
    y: -margin
  });
  return {
    x: at.x,
    y: at.y,
    w: (width + margin * 2) / view.zoom,
    h: (height + margin * 2) / view.zoom
  };
}
var overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
function nearest(from, others, direction) {
  const cx = from.x + from.w / 2;
  const cy = from.y + from.h / 2;
  let best = null;
  let bestScore = Infinity;
  for (const o of others) {
    const dx = o.x + o.w / 2 - cx;
    const dy = o.y + o.h / 2 - cy;
    const across = direction === "left" || direction === "right";
    const ahead = across ? direction === "right" ? dx : -dx : direction === "down" ? dy : -dy;
    if (ahead <= 1) continue;
    const score = ahead + Math.abs(across ? dy : dx) * 2;
    if (score < bestScore) {
      bestScore = score;
      best = o;
    }
  }
  return best;
}
function edgePath(a, b) {
  const dx = b.x + b.w / 2 - (a.x + a.w / 2);
  const dy = b.y + b.h / 2 - (a.y + a.h / 2);
  if (Math.abs(dx) >= Math.abs(dy)) {
    const s2 = dx >= 0 ? 1 : -1;
    const x02 = s2 > 0 ? a.x + a.w : a.x;
    const x12 = s2 > 0 ? b.x : b.x + b.w;
    const y02 = a.y + a.h / 2;
    const y12 = b.y + b.h / 2;
    const bend2 = s2 * Math.max(24, Math.abs(x12 - x02) / 2);
    return `M${x02} ${y02}C${x02 + bend2} ${y02} ${x12 - bend2} ${y12} ${x12} ${y12}`;
  }
  const s = dy >= 0 ? 1 : -1;
  const x0 = a.x + a.w / 2;
  const x1 = b.x + b.w / 2;
  const y0 = s > 0 ? a.y + a.h : a.y;
  const y1 = s > 0 ? b.y : b.y + b.h;
  const bend = s * Math.max(24, Math.abs(y1 - y0) / 2);
  return `M${x0} ${y0}C${x0} ${y0 + bend} ${x1} ${y1 - bend} ${x1} ${y1}`;
}
var CSS = `
.agul-board{position:relative;overflow:hidden;touch-action:none;outline:none;background:var(--agul-board-bg,Canvas);color:var(--agul-board-fg,CanvasText);user-select:none;-webkit-user-select:none}
.agul-board-world{position:absolute;left:0;top:0;width:0;height:0;transform-origin:0 0}
.agul-board-edges{position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none}
.agul-board-edges path{fill:none;stroke:var(--agul-board-line,GrayText);stroke-width:2;vector-effect:non-scaling-stroke}
.agul-board-edges path[data-kind=reference]{stroke-dasharray:6 5;stroke:var(--agul-board-accent,Highlight)}
.agul-board-group{position:absolute;box-sizing:border-box;border:2px dashed var(--agul-board-line,GrayText);border-radius:14px;pointer-events:none}
.agul-board-group>span{position:absolute;left:8px;top:-1.6em;font-weight:600}
.agul-board-card{position:absolute;left:0;top:0;box-sizing:border-box;overflow:hidden;cursor:grab;contain:layout paint style;border:1px solid var(--agul-board-line,GrayText);border-radius:10px;background:var(--agul-board-card,Canvas)}
.agul-board-card:focus-visible,.agul-board-card[aria-selected=true]{outline:3px solid var(--agul-board-accent,Highlight);outline-offset:1px}
.agul-board-card[data-dragging]{cursor:grabbing;z-index:2}
.agul-board-status{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.agul-board[data-mode=list]{touch-action:auto;overflow:auto;user-select:auto;-webkit-user-select:auto}
.agul-board[data-mode=list] .agul-board-world{position:static;width:auto;height:auto;transform:none!important;display:grid;gap:12px;padding:12px}
.agul-board[data-mode=list] .agul-board-card{position:relative;transform:none!important;width:auto!important;height:auto!important;min-height:44px;cursor:default;content-visibility:auto;contain-intrinsic-size:auto 200px}
.agul-board[data-mode=list] :is(.agul-board-edges,.agul-board-group){display:none}
`;
function ensureStyles(doc) {
  if (doc.getElementById("agul-board-css")) return;
  const el = doc.createElement("style");
  el.id = "agul-board-css";
  el.textContent = CSS;
  doc.head.append(el);
}
var SVG = "http://www.w3.org/2000/svg";
var ARROWS = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down"
};
var STEP = {
  left: {
    x: -1,
    y: 0
  },
  right: {
    x: 1,
    y: 0
  },
  up: {
    x: 0,
    y: -1
  },
  down: {
    x: 0,
    y: 1
  }
};
var VIEW_SETTLE_MS = 200;
function createBoard(host, options) {
  const doc = host.ownerDocument;
  ensureStyles(doc);
  const loop = createFrameLoop();
  const root = doc.createElement("div");
  root.className = "agul-board";
  root.style.width = "100%";
  root.style.height = "100%";
  root.tabIndex = -1;
  const world = doc.createElement("div");
  world.className = "agul-board-world";
  world.setAttribute("role", "listbox");
  world.setAttribute("aria-multiselectable", "true");
  world.setAttribute("aria-label", options.label);
  const svg = doc.createElementNS(SVG, "svg");
  svg.setAttribute("class", "agul-board-edges");
  svg.setAttribute("aria-hidden", "true");
  const groupLayer = doc.createElement("div");
  groupLayer.setAttribute("aria-hidden", "true");
  const status = doc.createElement("div");
  status.className = "agul-board-status";
  status.setAttribute("role", "status");
  world.append(groupLayer, svg);
  root.append(world, status);
  host.append(root);
  let data = {
    cards: [],
    edges: [],
    groups: []
  };
  let view = options.view ?? {
    x: 0,
    y: 0,
    zoom: 1
  };
  let wantedMode = options.mode ?? "auto";
  let mode = "board";
  let size = {
    w: root.clientWidth,
    h: root.clientHeight
  };
  let selected = [];
  let current = "";
  let connectFrom = "";
  let drag = null;
  let settle;
  const live = /* @__PURE__ */ new Map();
  const byId = /* @__PURE__ */ new Map();
  const edgesOf = /* @__PURE__ */ new Map();
  const mounted = /* @__PURE__ */ new Map();
  const paths = /* @__PURE__ */ new Map();
  const groupEls = /* @__PURE__ */ new Map();
  const pointers = /* @__PURE__ */ new Map();
  const dirty = {
    layout: true,
    view: true
  };
  const moved = /* @__PURE__ */ new Set();
  const rectOf = (c) => {
    const p = live.get(c.id);
    return p ? {
      x: p.x,
      y: p.y,
      w: c.w,
      h: c.h
    } : c;
  };
  const schedule = () => loop.enqueue(draw);
  function mountCard(card) {
    const el = doc.createElement("div");
    el.className = "agul-board-card";
    el.setAttribute("role", "option");
    el.dataset["id"] = card.id;
    options.renderCard(card, el);
    const m = {
      el,
      card,
      at: ""
    };
    mounted.set(card.id, m);
    return m;
  }
  function placeCard(m) {
    const r = rectOf(m.card);
    const at = `${r.x},${r.y},${r.w},${r.h}`;
    if (m.at === at) return;
    m.at = at;
    m.el.style.transform = `translate(${r.x}px,${r.y}px)`;
    m.el.style.width = `${r.w}px`;
    m.el.style.height = `${r.h}px`;
  }
  function markCard(m) {
    m.el.setAttribute("aria-label", m.card.label);
    m.el.setAttribute("aria-selected", String(selected.includes(m.card.id)));
    m.el.tabIndex = m.card.id === current ? 0 : -1;
  }
  function drawCards() {
    const seen = visibleRect(view, size.w, size.h);
    const keep = /* @__PURE__ */ new Set();
    let before = svg;
    for (const card of data.cards) {
      if (mode === "board" && card.id !== current && !live.has(card.id) && !overlaps(rectOf(card), seen)) continue;
      keep.add(card.id);
      const m = mounted.get(card.id) ?? mountCard(card);
      if (m.card !== card) {
        m.card = card;
        m.el.replaceChildren();
        options.renderCard(card, m.el);
      }
      placeCard(m);
      markCard(m);
      if (before.nextElementSibling !== m.el) before.after(m.el);
      before = m.el;
    }
    for (const [id, m] of mounted) {
      if (keep.has(id)) continue;
      m.el.remove();
      mounted.delete(id);
    }
  }
  function drawEdge(e) {
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    if (!a || !b) return;
    let path = paths.get(e.id);
    if (!path) {
      path = doc.createElementNS(SVG, "path");
      paths.set(e.id, path);
      svg.append(path);
    }
    path.setAttribute("data-kind", e.kind ?? "link");
    path.setAttribute("d", edgePath(rectOf(a), rectOf(b)));
  }
  function drawGroup(g) {
    const b = bounds(g.cardIds.flatMap((id) => {
      const c = byId.get(id);
      return c ? [rectOf(c)] : [];
    }));
    let el = groupEls.get(g.id);
    if (!el) {
      el = doc.createElement("div");
      el.className = "agul-board-group";
      el.append(doc.createElement("span"));
      groupEls.set(g.id, el);
      groupLayer.append(el);
    }
    el.hidden = b === null;
    el.firstChild.textContent = g.title;
    if (!b) return;
    el.style.transform = `translate(${b.x - 16}px,${b.y - 16}px)`;
    el.style.width = `${b.w + 32}px`;
    el.style.height = `${b.h + 32}px`;
  }
  function prune(els, ids) {
    for (const [id, el] of els) {
      if (ids.has(id)) continue;
      el.remove();
      els.delete(id);
    }
  }
  function draw() {
    if (dirty.view) world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.zoom})`;
    if (dirty.layout) {
      prune(paths, new Set(data.edges.map((e) => e.id)));
      prune(groupEls, new Set(data.groups.map((g) => g.id)));
      data.edges.forEach(drawEdge);
      data.groups.forEach(drawGroup);
    }
    if (dirty.layout || dirty.view) drawCards();
    if (!dirty.layout && moved.size > 0) {
      const touched = /* @__PURE__ */ new Set();
      for (const id of moved) {
        const m = mounted.get(id);
        if (m) placeCard(m);
        for (const e of edgesOf.get(id) ?? []) touched.add(e);
      }
      touched.forEach(drawEdge);
      for (const g of data.groups) if (g.cardIds.some((id) => moved.has(id))) drawGroup(g);
    }
    dirty.layout = false;
    dirty.view = false;
    moved.clear();
  }
  function changeView(next) {
    view = next;
    dirty.view = true;
    schedule();
    clearTimeout(settle);
    settle = setTimeout(() => options.onView?.(view), VIEW_SETTLE_MS);
  }
  function applyMode() {
    const next = wantedMode === "auto" ? size.w > 0 && size.w < (options.listBelow ?? 560) ? "list" : "board" : wantedMode;
    if (next === mode && root.dataset["mode"] === next) return;
    mode = next;
    root.dataset["mode"] = next;
    dirty.layout = true;
    schedule();
  }
  function select(ids, focus = false) {
    const next = ids.filter((id) => byId.has(id));
    const changed = next.length !== selected.length || next.some((id, i) => id !== selected[i]);
    selected = next;
    const last = next[next.length - 1];
    if (last) current = last;
    if (focus && last) {
      if (mode === "board") changeView(reveal(view, rectOf(byId.get(last)), size.w, size.h));
      drawCards();
      mounted.get(last)?.el.focus({ preventScroll: mode === "board" });
    }
    for (const m of mounted.values()) markCard(m);
    if (changed) options.onSelect?.(selected);
  }
  function activate(id, toggle) {
    if (connectFrom && connectFrom !== id) {
      const from = connectFrom;
      stopConnect("");
      options.onConnect?.(from, id);
      return;
    }
    if (toggle) select(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
    else if (!selected.includes(id)) select([id]);
  }
  function startConnect(id) {
    const card = byId.get(id);
    if (!card) return;
    connectFrom = id;
    status.textContent = options.say?.connecting?.(card.label) ?? `Connecting from ${card.label}. Choose another card.`;
  }
  function stopConnect(message) {
    connectFrom = "";
    status.textContent = message;
  }
  function commitMove() {
    const out = [...live].map(([id, p]) => ({
      id,
      x: Math.round(p.x),
      y: Math.round(p.y)
    }));
    live.clear();
    dirty.layout = true;
    schedule();
    if (out.length > 0) options.onMove?.(out);
  }
  const local = (e) => {
    const r = root.getBoundingClientRect();
    return {
      x: e.clientX - r.left,
      y: e.clientY - r.top
    };
  };
  const cardIdAt = (t) => t instanceof Element && t.closest(".agul-board-card")?.dataset["id"] || "";
  const isControl = (t) => t instanceof Element && t.closest("button,a,input,textarea,select,[contenteditable]") !== null;
  function onPointerDown(e) {
    if (mode === "list" || isControl(e.target) || e.button > 1) return;
    const at = local(e);
    pointers.set(e.pointerId, at);
    if (pointers.size === 2) {
      live.clear();
      drag = null;
      dirty.layout = true;
      schedule();
      return;
    }
    const id = e.button === 0 ? cardIdAt(e.target) : "";
    if (!id) drag = {
      kind: "pan",
      from: at,
      view
    };
    else {
      if (!e.shiftKey && !connectFrom && !selected.includes(id)) select([id]);
      const ids = selected.includes(id) ? selected : [id];
      drag = {
        kind: "cards",
        from: at,
        start: new Map(ids.map((x) => [x, byId.get(x)])),
        moved: false
      };
    }
    root.setPointerCapture?.(e.pointerId);
  }
  function pinch(e, at) {
    const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
    const old = pointers.get(e.pointerId);
    if (!other || !old) return;
    const gap = (p) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
    const mid = {
      x: (at.x + other.x) / 2,
      y: (at.y + other.y) / 2
    };
    const z = zoomAt(view, mid, gap(at) / gap(old));
    changeView({
      ...z,
      x: z.x + (at.x - old.x) / 2,
      y: z.y + (at.y - old.y) / 2
    });
  }
  function onPointerMove(e) {
    if (!pointers.has(e.pointerId)) return;
    const at = local(e);
    if (pointers.size >= 2) pinch(e, at);
    pointers.set(e.pointerId, at);
    if (!drag) return;
    const dx = at.x - drag.from.x;
    const dy = at.y - drag.from.y;
    if (drag.kind === "pan") {
      changeView({
        ...drag.view,
        x: drag.view.x + dx,
        y: drag.view.y + dy
      });
      return;
    }
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    for (const [id, p] of drag.start) {
      live.set(id, {
        x: p.x + dx / view.zoom,
        y: p.y + dy / view.zoom
      });
      moved.add(id);
    }
    schedule();
  }
  function onPointerUp(e) {
    if (!pointers.delete(e.pointerId)) return;
    const done = drag;
    drag = null;
    if (done?.kind === "cards" && done.moved) {
      if (e.type === "pointercancel") live.clear();
      commitMove();
    } else if (done?.kind === "cards") {
      const id = [...done.start.keys()].pop();
      activate(cardIdAt(doc.elementFromPoint?.(e.clientX, e.clientY) ?? null) || id, e.shiftKey);
      mounted.get(current)?.el.focus({ preventScroll: true });
    } else if (done?.kind === "pan" && Math.hypot(local(e).x - done.from.x, local(e).y - done.from.y) < 4) select([]);
  }
  function onWheel(e) {
    if (mode === "list") return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : 1;
    if (e.ctrlKey || e.metaKey) changeView(zoomAt(view, local(e), Math.exp(-e.deltaY * unit * 0.01)));
    else changeView({
      ...view,
      x: view.x - e.deltaX * unit,
      y: view.y - e.deltaY * unit
    });
  }
  function moveByKey(direction, far) {
    const ids = selected.length > 0 ? selected : [current];
    const by = far ? 50 : 10;
    for (const id of ids) {
      const c = byId.get(id);
      if (c) live.set(id, {
        x: c.x + STEP[direction].x * by,
        y: c.y + STEP[direction].y * by
      });
    }
    commitMove();
  }
  function goTo(direction) {
    const here = byId.get(current);
    let next;
    if (mode === "list") {
      const i = data.cards.findIndex((c) => c.id === current);
      next = data.cards[i + (direction === "down" || direction === "right" ? 1 : -1)];
    } else if (here) next = nearest(here, data.cards.filter((c) => c !== here), direction);
    if (!next) return;
    if (connectFrom) {
      current = next.id;
      changeView(mode === "board" ? reveal(view, next, size.w, size.h) : view);
      drawCards();
      mounted.get(current)?.el.focus({ preventScroll: mode === "board" });
    } else select([next.id], true);
  }
  function boardKey(e) {
    if (e.key === "+" || e.key === "=") api.zoomBy(1.25);
    else if (e.key === "-") api.zoomBy(0.8);
    else if (e.key === "0") api.fit();
    else if (e.key === "Escape") {
      if (connectFrom) stopConnect(options.say?.cancelled ?? "Connecting cancelled.");
      else select([]);
    } else return false;
    return true;
  }
  function cardKey(e, id) {
    const direction = ARROWS[e.key];
    if (direction) {
      if (e.altKey && mode === "board") moveByKey(direction, e.shiftKey);
      else goTo(direction);
    } else if (e.key === "Enter") {
      if (connectFrom) activate(id, false);
      else options.onOpen?.(id);
    } else if (e.key === " ") activate(id, true);
    else if (e.key.toLowerCase() === "c" && options.onConnect) startConnect(id);
    else if (e.key === "Delete" || e.key === "Backspace") options.onDelete?.(selected.length > 0 ? selected : [id]);
    else return false;
    return true;
  }
  function onKeyDown(e) {
    if (isControl(e.target) || e.ctrlKey || e.metaKey) return;
    const id = cardIdAt(e.target);
    if (id && cardKey(e, id) || boardKey(e)) e.preventDefault();
  }
  function onDoubleClick(e) {
    const id = cardIdAt(e.target);
    if (id && !isControl(e.target)) options.onOpen?.(id);
  }
  function onListClick(e) {
    const id = cardIdAt(e.target);
    if (mode === "list" && id && !isControl(e.target)) activate(id, e.shiftKey);
  }
  root.addEventListener("pointerdown", onPointerDown);
  root.addEventListener("pointermove", onPointerMove);
  root.addEventListener("pointerup", onPointerUp);
  root.addEventListener("pointercancel", onPointerUp);
  root.addEventListener("wheel", onWheel, { passive: false });
  root.addEventListener("keydown", onKeyDown);
  root.addEventListener("dblclick", onDoubleClick);
  root.addEventListener("click", onListClick);
  const resized = () => {
    size = {
      w: root.clientWidth,
      h: root.clientHeight
    };
    applyMode();
    dirty.view = true;
    schedule();
  };
  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(resized) : null;
  observer?.observe(root);
  const api = {
    element: root,
    setData(next) {
      data = next;
      byId.clear();
      edgesOf.clear();
      for (const c of next.cards) byId.set(c.id, c);
      for (const e of next.edges) for (const id of [e.from, e.to]) edgesOf.set(id, [...edgesOf.get(id) ?? [], e]);
      if (!byId.has(current)) current = next.cards[0]?.id ?? "";
      if (connectFrom && !byId.has(connectFrom)) stopConnect("");
      if (selected.some((id) => !byId.has(id))) select(selected);
      dirty.layout = true;
      schedule();
    },
    setMode(next) {
      wantedMode = next;
      applyMode();
    },
    getMode: () => mode,
    getView: () => view,
    setView: changeView,
    zoomBy: (factor) => changeView(zoomAt(view, {
      x: size.w / 2,
      y: size.h / 2
    }, factor)),
    fit: () => changeView(fitView(data.cards, size.w, size.h)),
    getSelection: () => selected,
    select,
    startConnect,
    destroy() {
      observer?.disconnect();
      clearTimeout(settle);
      loop.clear();
      root.remove();
    }
  };
  applyMode();
  schedule();
  return api;
}
export {
  MAX_ZOOM,
  MIN_ZOOM,
  bounds,
  clampZoom,
  createBoard,
  edgePath,
  fitView,
  nearest,
  overlaps,
  reveal,
  toWorld,
  visibleRect,
  zoomAt
};
