(function () {
  "use strict";
  try {
    const savedTheme = localStorage.getItem("aikit_comic_studio_theme");
    if (savedTheme === "light" || savedTheme === "dark") {
      document.documentElement.dataset.theme = savedTheme;
    }
  } catch { /* ignore */ }

  const origin = location.origin.includes("github.io") || location.protocol === "file:"
    ? "https://aikit-world-si.tony-6ab.workers.dev"
    : location.origin;
  const mcpUrl = `${origin}/mcp/v2`;

  const curlEl = document.getElementById("guide-curl");
  if (curlEl) {
    curlEl.textContent =
`curl -sS -X POST "${mcpUrl}" \\
  -H "content-type: application/json" \\
  -H "MCP-Protocol-Version: 2026-07-28" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"server/discover"}'`;
  }

  const batchEl = document.getElementById("guide-batch");
  if (batchEl) {
    batchEl.textContent =
`curl -sS -X POST "${mcpUrl}" \\
  -H "content-type: application/json" \\
  -H "MCP-Protocol-Version: 2026-07-28" \\
  -d '[{"jsonrpc":"2.0","id":1,"method":"tools/list"},{"jsonrpc":"2.0","id":2,"method":"resources/list"},{"jsonrpc":"2.0","id":3,"method":"prompts/list"}]'`;
  }

  document.querySelectorAll("[data-copy-target]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const txt = document.getElementById(btn.dataset.copyTarget)?.textContent || "";
      try {
        await navigator.clipboard.writeText(txt);
        const prev = btn.textContent;
        btn.textContent = "Copied";
        setTimeout(() => { btn.textContent = prev; }, 1400);
      } catch {
        btn.textContent = "Copy failed";
      }
    });
  });

  function escHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  fetch(mcpUrl, {
    method: "POST",
    headers: { "content-type": "application/json", "MCP-Protocol-Version": "2026-07-28" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
  })
    .then((r) => r.json())
    .then((data) => {
      const tools = Array.isArray(data?.result?.tools) ? data.result.tools : [];
      if (!tools.length) throw new Error("Empty tool list");
      const pill = document.getElementById("guide-tool-pill");
      const status = document.getElementById("guide-live-status");
      const tbody = document.getElementById("guide-tools-tbody");
      if (pill) pill.textContent = `${tools.length} tools · stateless`;
      if (status) status.textContent = `Live: ${tools.length} tools from ${origin}`;
      if (tbody) {
        tbody.innerHTML = tools
          .map((t) => {
            const ro = Boolean(t.annotations?.readOnlyHint);
            return `<tr><td class="mono">${escHtml(t.name)}</td><td><span class="pill ${ro ? "pill-ok" : "pill-warn"}">${ro ? "read" : "write"}</span></td><td class="muted">${escHtml(t.description)}</td></tr>`;
          })
          .join("");
      }
    })
    .catch((err) => {
      const status = document.getElementById("guide-live-status");
      const tbody = document.getElementById("guide-tools-tbody");
      if (status) status.textContent = `Offline fallback (${err.message})`;
      if (tbody) {
        tbody.innerHTML =
          `<tr><td colspan="3" class="muted">Could not reach <code>${escHtml(mcpUrl)}</code>. Open <a href="./.well-known/mcp/server-card.json">server-card.json</a> or <a href="./contracts/openapi.yaml">openapi.yaml</a>.</td></tr>`;
      }
    });
})();
