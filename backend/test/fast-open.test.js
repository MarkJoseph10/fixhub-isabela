import test from "node:test";
import assert from "node:assert/strict";
import zlib from "zlib";
import express from "express";
import { fastOpen } from "../src/middleware/fastOpen.js";

async function withServer(fn) {
  const app = express();
  app.use(fastOpen);
  app.get("/api/settings/public", (_req, res) => res.json({ storeName: "FixHub Isabela", pad: "x".repeat(4000) }));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/realtime/stream", (_req, res) => { res.setHeader("Content-Type", "text/event-stream"); res.write("data: hi\n\n"); res.end(); });
  const server = app.listen(0);
  try { await fn(`http://127.0.0.1:${server.address().port}`); }
  finally { server.close(); }
}

test("fast-open gzips large JSON and marks API no-store", async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/settings/public`, { headers: { "Accept-Encoding": "gzip" } });
    assert.equal(res.headers.get("cache-control"), "no-store");
    // fetch auto-decompresses; body must still be valid and complete.
    const data = await res.json();
    assert.equal(data.pad.length, 4000);
  });
});

test("fast-open raw gzip bytes are smaller and valid", async () => {
  const http = await import("http");
  await withServer(async (base) => {
    const { port } = new URL(base);
    const raw = await new Promise((resolve, reject) => {
      http.get({ host: "127.0.0.1", port, path: "/api/settings/public", headers: { "Accept-Encoding": "gzip" } }, (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve({ headers: res.headers, body: Buffer.concat(chunks) }));
      }).on("error", reject);
    });
    assert.equal(raw.headers["content-encoding"], "gzip");
    assert.ok(raw.body.length < 1000, `gzipped ${raw.body.length} bytes`);
    assert.equal(JSON.parse(zlib.gunzipSync(raw.body)).pad.length, 4000);
  });
});

test("fast-open does not buffer realtime stream", async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/realtime/stream`, { headers: { "Accept-Encoding": "gzip" } });
    assert.notEqual(res.headers.get("content-encoding"), "gzip");
    assert.match(await res.text(), /data: hi/);
  });
});
