/**
 * @tuannx/liteca-alien zero-dependency Web Worker wrapper with transferable
 * ArrayBuffers, cancel/timeout safety, idle pre-warm init, and graceful
 * main-thread fallback.
 *
 * When executed directly inside a Web Worker module context, it registers
 * its message handler automatically.
 */

import {
  initLiteCa,
  runDemo as mainRunDemo,
  runSceneDemo as mainRunSceneDemo,
  runSceneCached as mainRunSceneCached,
  runQ8Demo as mainRunQ8Demo,
} from "./liteca-sdk.mjs";

function collectTransferables(result) {
  const list = [];
  if (result?.rgba?.buffer instanceof ArrayBuffer) {
    list.push(result.rgba.buffer);
  }
  if (Array.isArray(result?.strip)) {
    for (const frame of result.strip) {
      if (frame?.buffer instanceof ArrayBuffer) {
        list.push(frame.buffer);
      }
    }
  }
  return list;
}

function makeAbortError(msg = "LiteCa worker request cancelled") {
  const err = new Error(msg);
  err.name = "AbortError";
  return err;
}

function makeTimeoutError(timeoutMs) {
  const err = new Error(`LiteCa worker request timed out after ${timeoutMs}ms`);
  err.name = "TimeoutError";
  return err;
}

async function execMainThread(op, options, callOpts = {}) {
  const { signal, timeoutMs } = callOpts;
  if (signal?.aborted) throw makeAbortError();
  let timer = null;
  let onAbort = null;
  const run = async () => {
    const info = await initLiteCa(callOpts.wasmSource);
    if (signal?.aborted) throw makeAbortError();
    if (op === "init") return info;
    if (op === "demo") return mainRunDemo(options);
    if (op === "scene") return mainRunSceneDemo(options);
    if (op === "scene_cached") return mainRunSceneCached(options);
    if (op === "q8") return mainRunQ8Demo(options);
    throw new Error(`Unknown LiteCa worker op: ${op}`);
  };
  if (!signal && !(timeoutMs > 0)) return run();

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, val) => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      if (onAbort && signal) signal.removeEventListener("abort", onAbort);
      fn(val);
    };
    if (timeoutMs > 0) {
      timer = setTimeout(() => finish(reject, makeTimeoutError(timeoutMs)), timeoutMs);
    }
    if (signal) {
      onAbort = () => finish(reject, makeAbortError());
      signal.addEventListener("abort", onAbort, { once: true });
    }
    run().then(
      (res) => finish(resolve, res),
      (err) => finish(reject, err),
    );
  });
}

function createMainThreadFallback(reason, wasmSource) {
  let active = true;
  let cachedInfo = null;
  const call = (op, options, callOpts = {}) => {
    if (!active) return Promise.reject(makeAbortError("LiteCa worker terminated"));
    if (op === "init" && cachedInfo) return Promise.resolve(cachedInfo);
    return execMainThread(op, options, { ...callOpts, wasmSource }).then((res) => {
      if (op === "init") cachedInfo = res;
      return res;
    });
  };
  return {
    isWorker: false,
    backend: "main-thread-fallback",
    reason,
    init: (callOpts = {}) => call("init", {}, callOpts),
    runDemo: (options = {}, callOpts = {}) => call("demo", options, callOpts),
    runSceneDemo: (options = {}, callOpts = {}) => call("scene", options, callOpts),
    runSceneCached: (options = {}, callOpts = {}) => call("scene_cached", options, callOpts),
    runQ8Demo: (options = {}, callOpts = {}) => call("q8", options, callOpts),
    cancelAll() {},
    terminate() {
      active = false;
    },
  };
}

/**
 * Create a LiteCa execution worker with transferable ArrayBuffers,
 * AbortSignal cancellation, timeouts, and automatic main-thread fallback.
 *
 * @param {object} [options]
 * @param {boolean} [options.forceFallback]
 * @param {string|URL|ArrayBuffer|Uint8Array} [options.wasmSource]
 * @param {number} [options.defaultTimeoutMs]
 * @param {string|URL} [options.workerUrl]
 */
export function createLiteCaWorker(options = {}) {
  const {
    forceFallback = false,
    wasmSource = undefined,
    defaultTimeoutMs = 30000,
    workerUrl = new URL("./worker.mjs", import.meta.url),
  } = options;

  if (forceFallback) {
    return createMainThreadFallback("forceFallback enabled", wasmSource);
  }
  if (typeof globalThis.Worker !== "function") {
    return createMainThreadFallback("Web Worker API unavailable", wasmSource);
  }

  let worker;
  try {
    worker = new globalThis.Worker(workerUrl, { type: "module" });
  } catch (err) {
    return createMainThreadFallback(`Worker spawn failed: ${err?.message ?? err}`, wasmSource);
  }

  let nextId = 1;
  let terminated = false;
  let initSent = false;
  const pending = new Map();

  const cleanupEntry = (id) => {
    const entry = pending.get(id);
    if (!entry) return null;
    pending.delete(id);
    if (entry.timer !== null) clearTimeout(entry.timer);
    if (entry.onAbort && entry.signal) {
      entry.signal.removeEventListener("abort", entry.onAbort);
    }
    return entry;
  };

  worker.onmessage = (ev) => {
    const msg = ev.data;
    if (!msg || typeof msg.id !== "number") return;
    const entry = cleanupEntry(msg.id);
    if (!entry) return;
    if (msg.ok) entry.resolve(msg.result);
    else entry.reject(new Error(msg.error ?? "LiteCa worker error"));
  };

  worker.onerror = (ev) => {
    const err = new Error(ev?.message ?? "LiteCa worker runtime error");
    for (const id of [...pending.keys()]) {
      const entry = cleanupEntry(id);
      if (entry) entry.reject(err);
    }
  };

  const dispatch = (op, payload = {}, callOpts = {}) => {
    if (terminated) return Promise.reject(makeAbortError("LiteCa worker terminated"));
    const signal = callOpts.signal;
    if (signal?.aborted) return Promise.reject(makeAbortError());

    const timeoutMs = callOpts.timeoutMs ?? defaultTimeoutMs;
    const id = nextId++;

    return new Promise((resolve, reject) => {
      let timer = null;
      let onAbort = null;
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          const entry = cleanupEntry(id);
          if (entry) {
            worker.postMessage({ type: "cancel", id });
            entry.reject(makeTimeoutError(timeoutMs));
          }
        }, timeoutMs);
      }
      if (signal) {
        onAbort = () => {
          const entry = cleanupEntry(id);
          if (entry) {
            worker.postMessage({ type: "cancel", id });
            entry.reject(makeAbortError());
          }
        };
        signal.addEventListener("abort", onAbort, { once: true });
      }
      pending.set(id, { resolve, reject, timer, onAbort, signal });

      const message = { type: "run", id, op, options: payload };
      const transfer = [];
      if (!initSent && wasmSource !== undefined) {
        initSent = true;
        if (wasmSource instanceof ArrayBuffer) {
          const copy = wasmSource.slice(0);
          message.wasmSource = copy;
          transfer.push(copy);
        } else {
          message.wasmSource = wasmSource;
        }
      }
      worker.postMessage(message, transfer);
    });
  };

  return {
    isWorker: true,
    backend: "web-worker",
    reason: null,
    init: (callOpts = {}) => dispatch("init", {}, callOpts),
    runDemo: (opts = {}, callOpts = {}) => dispatch("demo", opts, callOpts),
    runSceneDemo: (opts = {}, callOpts = {}) => dispatch("scene", opts, callOpts),
    runSceneCached: (opts = {}, callOpts = {}) => dispatch("scene_cached", opts, callOpts),
    runQ8Demo: (opts = {}, callOpts = {}) => dispatch("q8", opts, callOpts),
    cancelAll() {
      for (const id of [...pending.keys()]) {
        const entry = cleanupEntry(id);
        if (entry) {
          worker.postMessage({ type: "cancel", id });
          entry.reject(makeAbortError("LiteCa worker cancelled all pending requests"));
        }
      }
    },
    terminate() {
      if (terminated) return;
      terminated = true;
      for (const id of [...pending.keys()]) {
        const entry = cleanupEntry(id);
        if (entry) entry.reject(makeAbortError("LiteCa worker terminated"));
      }
      worker.terminate();
    },
  };
}

// Auto-register handler when loaded inside a dedicated Web Worker.
const isDedicatedWorker =
  typeof globalThis.DedicatedWorkerGlobalScope !== "undefined" &&
  globalThis instanceof globalThis.DedicatedWorkerGlobalScope;

if (isDedicatedWorker) {
  let readyPromise = null;
  let maxSeenId = 0;
  const cancelled = new Set();

  const pruneCancelled = () => {
    if (cancelled.size <= 128) return;
    const cutoff = maxSeenId - 128;
    for (const cid of cancelled) {
      if (cid <= cutoff) cancelled.delete(cid);
    }
  };

  const ensureInit = (wasmSource) => {
    if (!readyPromise || wasmSource !== undefined) {
      readyPromise = initLiteCa(wasmSource).catch((err) => {
        readyPromise = null;
        throw err;
      });
    }
    return readyPromise;
  };

  globalThis.onmessage = async (ev) => {
    const msg = ev.data;
    if (!msg) return;
    if (msg.type === "cancel") {
      if (typeof msg.id === "number") {
        cancelled.add(msg.id);
        pruneCancelled();
      }
      return;
    }
    if (msg.type !== "run") return;
    const { id, op, options, wasmSource } = msg;
    if (typeof id === "number" && id > maxSeenId) maxSeenId = id;
    if (cancelled.has(id)) {
      cancelled.delete(id);
      return;
    }
    try {
      const info = await ensureInit(wasmSource);
      if (cancelled.has(id)) {
        cancelled.delete(id);
        return;
      }
      if (op === "init") {
        globalThis.postMessage({ id, ok: true, result: info });
        return;
      }
      let result;
      if (op === "demo") result = mainRunDemo(options);
      else if (op === "scene") result = mainRunSceneDemo(options);
      else if (op === "scene_cached") result = mainRunSceneCached(options);
      else if (op === "q8") result = mainRunQ8Demo(options);
      else throw new Error(`Unknown LiteCa worker op: ${op}`);

      if (cancelled.has(id)) {
        cancelled.delete(id);
        return;
      }
      const transfer = collectTransferables(result);
      globalThis.postMessage({ id, ok: true, result }, transfer);
    } catch (err) {
      cancelled.delete(id);
      globalThis.postMessage({ id, ok: false, error: err?.message ?? String(err) });
    }
  };
}
