import zlib from "zlib";

// Fast-open (Dec 31, 2026): gzip text/JSON responses and set honest
// cache headers. API/auth/booking/track/payment = no-store, never
// stale. Uploads/downloads get a bounded public cache. No new deps.
const COMPRESSIBLE = /^(application\/json|text\/|application\/javascript|image\/svg)/i;

export function fastOpen(req, res, next) {
  if (req.path.startsWith("/api/")) {
    res.setHeader("Cache-Control", "no-store");
  } else if (req.path.startsWith("/uploads/") || req.path.startsWith("/downloads/")) {
    if (!req.path.endsWith(".apk")) {
      res.setHeader("Cache-Control", "public, max-age=604800");
    } else {
      res.setHeader("Cache-Control", "public, max-age=3600");
    }
  }

  const accept = String(req.headers["accept-encoding"] || "");
  if (req.method !== "GET" || !/\bgzip\b/.test(accept)) return next();
  if (req.path.startsWith("/downloads/") || req.path.startsWith("/uploads/")) return next();
  if (req.path.startsWith("/api/realtime/")) return next(); // SSE stream, never buffer

  const chunks = [];
  const originalWrite = res.write.bind(res);
  const originalEnd = res.end.bind(res);
  let buffering = true;

  res.write = (chunk, encoding, callback) => {
    if (!buffering) return originalWrite(chunk, encoding, callback);
    if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
    if (typeof callback === "function") callback();
    return true;
  };

  res.end = (chunk, encoding, callback) => {
    if (chunk && typeof chunk !== "function") {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
    }
    const done = typeof chunk === "function" ? chunk : callback;
    buffering = false;
    res.write = originalWrite;
    res.end = originalEnd;

    const body = Buffer.concat(chunks);
    const type = String(res.getHeader("Content-Type") || "");
    const alreadyEncoded = res.getHeader("Content-Encoding");
    if (body.length < 1024 || alreadyEncoded || !COMPRESSIBLE.test(type) || res.statusCode === 204 || res.statusCode === 304) {
      if (body.length) res.setHeader("Content-Length", body.length);
      return originalEnd(body.length ? body : undefined, done);
    }
    zlib.gzip(body, { level: 6 }, (error, gzipped) => {
      if (error || gzipped.length >= body.length) {
        res.setHeader("Content-Length", body.length);
        return originalEnd(body, done);
      }
      res.setHeader("Content-Encoding", "gzip");
      res.setHeader("Vary", "Accept-Encoding");
      res.setHeader("Content-Length", gzipped.length);
      res.removeHeader("ETag");
      return originalEnd(gzipped, done);
    });
  };

  next();
}
