/**
 * @tuannx/dllm-alien zero-dependency Web Worker wrapper with transferable
 * ArrayBuffers, AbortSignal cancellation, timeouts, and main-thread fallback.
 *
 * When executed directly inside a dedicated Web Worker module context, it
 * registers its message handler automatically.
 */

import {
  initDllm,
  runBlockDemo as mainRunBlockDemo,
  runQ8Q4Demo as mainRunQ8Q4Demo,
  verifyInvariants as mainVerifyInvariants,
} from "./dllm-sdk.mjs";
import { cpuQ4Gemv } from "./webgpu.mjs";

const TE = new TextEncoder();
const TD = new TextDecoder("utf-8", { ignoreBOM: true });
const DEFAULT_TIMEOUT_MS = 30000;
const MAX_CANCELLED_IDS = 1024;
const TIMEOUT_RANGE_MSG = "timeoutMs must be a non-negative finite number, Infinity, or null";

function makeAbortError(msg = "dLLM worker request cancelled") {
  const err = new Error(msg);
  err.name = "AbortError";
  return err;
}

function makeTimeoutError(timeoutMs) {
  const err = new Error(`dLLM worker request timed out after ${timeoutMs}ms`);
  err.name = "TimeoutError";
  return err;
}

function normalizeTimeoutMs(timeoutMs, fallbackMs = DEFAULT_TIMEOUT_MS) {
  if (timeoutMs === undefined) return fallbackMs;
  if (timeoutMs === null || timeoutMs === Infinity) return null;
  if (typeof timeoutMs !== "number" || Number.isNaN(timeoutMs) || timeoutMs < 0) {
    throw new RangeError(TIMEOUT_RANGE_MSG);
  }
  return timeoutMs === 0 ? 0 : timeoutMs;
}

function recordBounded(set, id, maxSize) {
  if (set.has(id)) return;
  if (set.size >= maxSize) {
    const oldest = set.values().next().value;
    set.delete(oldest);
  }
  set.add(id);
}

async function execMainThread(op, options, callOpts = {}) {
  const { signal } = callOpts;
  if (signal?.aborted) throw makeAbortError();
  const timeoutMs = normalizeTimeoutMs(
    callOpts.timeoutMs,
    callOpts.defaultTimeoutMs === undefined ? DEFAULT_TIMEOUT_MS : callOpts.defaultTimeoutMs,
  );
  if (timeoutMs === 0) throw makeTimeoutError(0);

  let timer = null;
  let onAbort = null;
  const run = async () => {
    await initDllm(callOpts.wasmSource);
    if (signal?.aborted) throw makeAbortError();
    if (op === "block") return mainRunBlockDemo(options);
    if (op === "q8_q4") return mainRunQ8Q4Demo(options);
    if (op === "invariants") return mainVerifyInvariants();
    if (op === "q4_gemv") {
      const data = cpuQ4Gemv(options.x, options.blocks, options.N, options.K, { bias: options.bias ?? null });
      return { data, backend: "cpu-fallback" };
    }
    throw new Error(`Unknown dLLM worker op: ${op}`);
  };
  if (!signal && timeoutMs === null) return run();

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, val) => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      if (onAbort && signal) signal.removeEventListener("abort", onAbort);
      fn(val);
    };
    if (timeoutMs !== null) {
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

function createMainThreadFallback(reason, wasmSource, defaultTimeoutMs = DEFAULT_TIMEOUT_MS) {
  let active = true;
  const call = (op, options, callOpts = {}) => {
    if (!active) return Promise.reject(makeAbortError("dLLM worker terminated"));
    return execMainThread(op, options, { ...callOpts, wasmSource, defaultTimeoutMs });
  };
  return {
    isWorker: false,
    backend: "main-thread-fallback",
    reason,
    runBlockDemo: (options = {}, callOpts = {}) => call("block", options, callOpts),
    runQ8Q4Demo: (options = {}, callOpts = {}) => call("q8_q4", options, callOpts),
    verifyInvariants: (callOpts = {}) => call("invariants", {}, callOpts),
    runQ4Gemv: (options = {}, callOpts = {}) => call("q4_gemv", options, callOpts),
    cancelAll() {},
    terminate() {
      active = false;
    },
  };
}

/**
 * Create a dLLM execution worker with transferable ArrayBuffers,
 * AbortSignal cancellation, timeouts, and automatic main-thread fallback.
 *
 * Timeout semantics (both `defaultTimeoutMs` and per-call `timeoutMs`):
 * - `undefined`: use `defaultTimeoutMs` (`30000` by default).
 * - `null` or `Infinity`: explicitly disable timeout.
 * - `0`: reject immediately with `TimeoutError` before running heavy ops.
 * - negative, `NaN`, or non-number: fail closed with `RangeError`.
 */
export function createDllmWorker(options = {}) {
  const {
    forceFallback = false,
    wasmSource = undefined,
    defaultTimeoutMs = DEFAULT_TIMEOUT_MS,
    workerUrl = new URL("./worker.mjs", import.meta.url),
  } = options;
  const normalizedDefaultTimeoutMs = normalizeTimeoutMs(defaultTimeoutMs, DEFAULT_TIMEOUT_MS);

  if (forceFallback) {
    return createMainThreadFallback("forceFallback enabled", wasmSource, normalizedDefaultTimeoutMs);
  }
  if (typeof globalThis.Worker !== "function") {
    return createMainThreadFallback("Web Worker API unavailable", wasmSource, normalizedDefaultTimeoutMs);
  }

  let worker;
  try {
    worker = new globalThis.Worker(workerUrl, { type: "module" });
  } catch (err) {
    return createMainThreadFallback(
      `Worker spawn failed: ${err?.message ?? err}`,
      wasmSource,
      normalizedDefaultTimeoutMs,
    );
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

  const rejectAllPending = (err, notifyWorker = false) => {
    if (pending.size === 0) return;
    for (const id of [...pending.keys()]) {
      const entry = cleanupEntry(id);
      if (entry) {
        if (notifyWorker) worker.postMessage({ type: "cancel", id });
        entry.reject(err);
      }
    }
  };

  worker.onmessage = (ev) => {
    const msg = ev.data;
    if (!msg || typeof msg.id !== "number") return;
    const entry = cleanupEntry(msg.id);
    if (!entry) return;
    if (msg.ok) {
      if (msg.payload instanceof ArrayBuffer) {
        entry.resolve(JSON.parse(TD.decode(msg.payload)));
      } else {
        entry.resolve(msg.result);
      }
    } else {
      entry.reject(new Error(msg.error ?? "dLLM worker error"));
    }
  };

  worker.onerror = (ev) => {
    rejectAllPending(new Error(ev?.message ?? "dLLM worker runtime error"));
  };

  const dispatch = (op, payload = {}, callOpts = {}) => {
    if (terminated) return Promise.reject(makeAbortError("dLLM worker terminated"));
    const signal = callOpts.signal;
    if (signal?.aborted) return Promise.reject(makeAbortError());

    let timeoutMs;
    try {
      timeoutMs = normalizeTimeoutMs(callOpts.timeoutMs, normalizedDefaultTimeoutMs);
    } catch (err) {
      return Promise.reject(err);
    }
    if (timeoutMs === 0) return Promise.reject(makeTimeoutError(0));

    const id = nextId++;

    return new Promise((resolve, reject) => {
      let timer = null;
      let onAbort = null;
      if (timeoutMs !== null) {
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
      let transfer;
      let sendingInit = false;
      if (!initSent && wasmSource !== undefined) {
        sendingInit = true;
        if (wasmSource instanceof ArrayBuffer) {
          const copy = wasmSource.slice(0);
          message.wasmSource = copy;
          transfer = [copy];
        } else if (ArrayBuffer.isView(wasmSource) && wasmSource.buffer instanceof ArrayBuffer) {
          const copy = wasmSource.buffer.slice(
            wasmSource.byteOffset,
            wasmSource.byteOffset + wasmSource.byteLength,
          );
          message.wasmSource = copy;
          transfer = [copy];
        } else {
          message.wasmSource = wasmSource;
        }
      }
      try {
        if (transfer) {
          worker.postMessage(message, transfer);
        } else {
          worker.postMessage(message);
        }
        if (sendingInit) initSent = true;
      } catch (err) {
        cleanupEntry(id);
        reject(err);
      }
    });
  };

  return {
    isWorker: true,
    backend: "web-worker",
    reason: null,
    runBlockDemo: (opts = {}, callOpts = {}) => dispatch("block", opts, callOpts),
    runQ8Q4Demo: (opts = {}, callOpts = {}) => dispatch("q8_q4", opts, callOpts),
    verifyInvariants: (callOpts = {}) => dispatch("invariants", {}, callOpts),
    runQ4Gemv: (opts = {}, callOpts = {}) => dispatch("q4_gemv", opts, callOpts),
    cancelAll() {
      rejectAllPending(makeAbortError("dLLM worker cancelled all pending requests"), true);
    },
    terminate() {
      if (terminated) return;
      terminated = true;
      rejectAllPending(makeAbortError("dLLM worker terminated"));
      worker.terminate();
    },
  };
}

const isDedicatedWorker =
  typeof globalThis.DedicatedWorkerGlobalScope !== "undefined" &&
  globalThis instanceof globalThis.DedicatedWorkerGlobalScope;

if (isDedicatedWorker) {
  let readyPromise = null;
  const cancelled = new Set();
  const completed = new Set();

  const ensureInit = (wasmSource) => {
    if (!readyPromise || wasmSource !== undefined) {
      readyPromise = initDllm(wasmSource);
    }
    return readyPromise;
  };

  globalThis.onmessage = async (ev) => {
    const msg = ev.data;
    if (!msg) return;
    if (msg.type === "cancel") {
      if (typeof msg.id === "number" && !completed.has(msg.id)) {
        recordBounded(cancelled, msg.id, MAX_CANCELLED_IDS);
      }
      return;
    }
    if (msg.type !== "run" || typeof msg.id !== "number") return;
    const { id, op, options, wasmSource } = msg;
    if (cancelled.has(id)) {
      cancelled.delete(id);
      recordBounded(completed, id, MAX_CANCELLED_IDS);
      return;
    }
    try {
      await ensureInit(wasmSource);
      if (cancelled.has(id)) return;
      let result;
      if (op === "block") result = mainRunBlockDemo(options);
      else if (op === "q8_q4") result = mainRunQ8Q4Demo(options);
      else if (op === "invariants") result = mainVerifyInvariants();
      else if (op === "q4_gemv") {
        const y = cpuQ4Gemv(options.x, options.blocks, options.N, options.K, { bias: options.bias ?? null });
        result = { data: Array.from(y), backend: "cpu-fallback" };
      } else throw new Error(`Unknown dLLM worker op: ${op}`);

      if (cancelled.has(id)) return;
      // Transfer serialized JSON trace as a zero-copy ArrayBuffer across worker boundary.
      const encoded = TE.encode(JSON.stringify(result));
      globalThis.postMessage({ id, ok: true, payload: encoded.buffer }, [encoded.buffer]);
    } catch (err) {
      if (!cancelled.has(id)) {
        globalThis.postMessage({ id, ok: false, error: err?.message ?? String(err) });
      }
    } finally {
      cancelled.delete(id);
      recordBounded(completed, id, MAX_CANCELLED_IDS);
    }
  };
}
