#!/usr/bin/env node
/**
 * Minimal zero-dependency loopback CORS reverse proxy for local Alien Metal servers
 * (e.g. dllm-alien-metal serve on 127.0.0.1:18082 -> exposed with CORS on 127.0.0.1:8082).
 * Supports JSON and streaming SSE/NDJSON passthrough without buffering responses.
 */
import http from "node:http";

function parseArgs(argv) {
  const opts = {
    listenHost: "127.0.0.1",
    listenPort: 8082,
    upstreamHost: "127.0.0.1",
    upstreamPort: 18082,
    modelLabel: "dllm-alien-metal"
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--host" && argv[i + 1]) opts.listenHost = argv[++i];
    else if (a === "--port" && argv[i + 1]) opts.listenPort = Number(argv[++i]);
    else if (a === "--upstream-host" && argv[i + 1]) opts.upstreamHost = argv[++i];
    else if (a === "--upstream-port" && argv[i + 1]) opts.upstreamPort = Number(argv[++i]);
    else if (a === "--label" && argv[i + 1]) opts.modelLabel = argv[++i];
  }
  return opts;
}

const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, POST, PUT, DELETE, OPTIONS",
  "access-control-allow-headers": "content-type, authorization, idempotency-key, x-requested-with",
  "access-control-max-age": "86400"
};

const opts = parseArgs(process.argv.slice(2));

const server = http.createServer((req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, CORS_HEADERS);
    res.end();
    return;
  }

  const headers = { ...req.headers };
  headers.host = `${opts.upstreamHost}:${opts.upstreamPort}`;
  delete headers.origin;
  delete headers.referer;

  const upstreamReq = http.request(
    {
      hostname: opts.upstreamHost,
      port: opts.upstreamPort,
      path: req.url || "/",
      method: req.method || "GET",
      headers,
      timeout: 300000
    },
    (upstreamRes) => {
      const outHeaders = { ...upstreamRes.headers, ...CORS_HEADERS };
      delete outHeaders["transfer-encoding"];
      res.writeHead(upstreamRes.statusCode || 502, outHeaders);
      upstreamRes.pipe(res);
    }
  );

  upstreamReq.on("error", (err) => {
    if (!res.headersSent) {
      const body = JSON.stringify({
        error: {
          message: `Upstream ${opts.modelLabel} unreachable: ${err.message}`,
          type: "upstream_error"
        }
      });
      res.writeHead(502, {
        ...CORS_HEADERS,
        "content-type": "application/json; charset=utf-8",
        "content-length": String(Buffer.byteLength(body))
      });
      res.end(body);
    } else {
      res.end();
    }
  });

  req.pipe(upstreamReq);
});

server.on("clientError", (_err, socket) => {
  socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
});

server.listen(opts.listenPort, opts.listenHost, () => {
  process.stdout.write(
    `[local_cors_proxy] http://${opts.listenHost}:${opts.listenPort} -> http://${opts.upstreamHost}:${opts.upstreamPort} (${opts.modelLabel})\n`
  );
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 500).unref();
  });
}
