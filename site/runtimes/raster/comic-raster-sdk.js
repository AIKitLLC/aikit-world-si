/**
 * Zero-dependency Browser SDK for Pure-Alien `comic-raster.wasm` (ABI v1, 0 host imports).
 * Wraps `ops.comic_raster_png` (official Alien stdlib `svg` + `raster` + `png_enc`).
 */
(function (global) {
  "use strict";

  const TE = new TextEncoder();
  let _inst = null;
  let _bytesLen = 0;

  async function init(wasmUrl) {
    if (_inst) return { abi: Number(_inst.raster_abi_version()), bytes: _bytesLen };
    const res = await fetch(wasmUrl || "./runtimes/raster/comic-raster.wasm");
    if (!res.ok) throw new Error(`Failed loading comic-raster.wasm (HTTP ${res.status})`);
    const raw = await res.arrayBuffer();
    _bytesLen = raw.byteLength;
    const mod = await WebAssembly.compile(raw);
    if (WebAssembly.Module.imports(mod).length !== 0) {
      throw new Error("comic-raster.wasm must have 0 host imports");
    }
    const e = (await WebAssembly.instantiate(mod, {})).exports;
    if (Number(e.alien_lib_init()) !== 0) throw new Error("alien_lib_init failed");
    _inst = e;
    return { abi: Number(e.raster_abi_version()), bytes: _bytesLen };
  }

  async function renderSvgToPng(svgXml, width = 0, height = 0) {
    await init();
    const b = TE.encode(String(svgXml || ""));
    const inCap = Math.max(16, b.byteLength);
    const outCap = 2 * 1024 * 1024;
    const pIn = Number(_inst.alien_wasm_alloc(inCap)) >>> 0;
    const pOut = Number(_inst.alien_wasm_alloc(outCap)) >>> 0;
    if (!pIn || !pOut) throw new Error("WASM alloc failed");
    try {
      new Uint8Array(_inst.memory.buffer, pIn, b.byteLength).set(b);
      const n = Number(_inst.raster_svg_to_png(pIn, b.byteLength, Math.trunc(width), Math.trunc(height), pOut, outCap));
      if (n <= 0) throw new Error(`Pure-Alien svg->png failed (${n})`);
      return new Blob([new Uint8Array(_inst.memory.buffer, pOut, n).slice()], { type: "image/png" });
    } finally {
      _inst.alien_wasm_free(pOut, outCap);
      _inst.alien_wasm_free(pIn, inCap);
    }
  }

  global.ComicRasterWasm = { init, renderSvgToPng };
})(window);
