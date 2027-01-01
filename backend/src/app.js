import express from "express";
import morgan from "morgan";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { isRuntimeReady } from "./services/runtimeState.js";
import { fastOpen } from "./middleware/fastOpen.js";
import authRoutes from "./routes/authRoutes.js";
import conversationRoutes from "./routes/conversationRoutes.js";
import contactRoutes from "./routes/contactRoutes.js";
import activityLogRoutes from "./routes/activityLogRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import repairRoutes from "./routes/repairRoutes.js";
import realtimeRoutes from "./routes/realtimeRoutes.js";
import storeSettingsRoutes from "./routes/storeSettingsRoutes.js";
import uploadRoutes from "./routes/uploadRoutes.js";
import { serveMediaAsset } from "./controllers/uploadController.js";
import auctionRoutes from "./routes/auctionRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import technicianRoutes from "./routes/technicianRoutes.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();
  const allowedOrigins = new Set(env.clientUrls);
  const isSafeLocalOrigin = (origin) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  // Capacitor native shells: Android serves bundled assets from
  // https://localhost (default androidScheme=https, hostname=localhost;
  // http://localhost when androidScheme=http), iOS from
  // capacitor://localhost. Exact origins only, no ports, so production
  // login preflights from the phone app are not blocked as ERR_NETWORK
  // ("couldn't reach the server") while health checks still pass.
  const isSafeNativeOrigin = (origin) =>
    origin === "https://localhost" ||
    origin === "http://localhost" ||
    origin === "capacitor://localhost" ||
    origin === "ionic://localhost";
  const isAllowedOrigin = (origin) =>
    !origin ||
    allowedOrigins.has(origin) ||
    (!env.isProduction && isSafeLocalOrigin(origin)) ||
    isSafeNativeOrigin(origin);

  app.disable("x-powered-by");
  // Collapse duplicate slashes in the path before routing: otherwise
  // /api/users//seller/apply skips the repair-only 410 prefix blocks
  // below while still matching the seller router.
  app.use((req, _res, next) => {
    const [pathname, query] = req.url.split("?");
    const collapsed = pathname.replace(/\/{2,}/g, "/");
    if (collapsed !== pathname) {
      req.url = query ? `${collapsed}?${query}` : collapsed;
    }
    next();
  });
  // Behind Render's proxy (1 hop in production) req.ip must come from the
  // trusted hop only, otherwise X-Forwarded-For could be spoofed to
  // bypass rate limits.
  app.set("trust proxy", env.trustProxy);
  app.use((_, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (env.isProduction) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });
  app.use((req, res, next) => {
    const origin = req.headers.origin;

    if (!isAllowedOrigin(origin)) {
      res.status(403).json({ message: "Origin not allowed by CORS" });
      return;
    }

    if (origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Credentials", "true");
    }

    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      req.headers["access-control-request-headers"] || "Origin, X-Requested-With, Content-Type, Accept, Authorization"
    );

    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }

    next();
  });
  app.use(fastOpen);
  app.use(express.json({ limit: "1mb" }));
  // Log requests without ever writing credentials that might appear in a
  // query string (realtime tickets, reset tokens) into server logs.
  morgan.token("redacted-url", (req) =>
    String(req.originalUrl || req.url || "").replace(
      /([?&](?:token|ticket|access_token|t)=)[^&]*/gi,
      "$1[redacted]"
    )
  );
  app.use(morgan(":method :redacted-url :status :response-time ms - :res[content-length]"));
  app.use("/uploads", express.static(path.join(__dirname, "../uploads")));

  // Permanent FixHub APK download (Dec 31, 2026): APK stored as base64
  // text parts in repo (binary push unavailable), decoded and served here.
  let cachedApk = null;
  let cachedApkSha256 = "";
  const loadApk = () => {
    if (!cachedApk) {
      const partsDir = path.join(__dirname, "../public/downloads/apk-parts");
      const names = fs.readdirSync(partsDir).filter((n) => n.endsWith(".b64")).sort();
      cachedApk = Buffer.concat(names.map((n) => Buffer.from(fs.readFileSync(path.join(partsDir, n), "utf8").trim(), "base64")));
      cachedApkSha256 = crypto.createHash("sha256").update(cachedApk).digest("hex");
    }
    return cachedApk;
  };
  // Metadata the in-app updater pins before downloading: exact size for
  // the progress bar and SHA-256 so a corrupt/wrong file is never
  // installed. Computed from the served bytes, so it cannot go stale.
  app.get("/downloads/fixhub-release.json", (_req, res) => {
    try {
      const apk = loadApk();
      res.setHeader("Cache-Control", "no-store");
      res.json({
        fileName: "fixhub-release.apk",
        size: apk.length,
        sha256: cachedApkSha256
      });
    } catch {
      res.status(404).json({ message: "APK not available" });
    }
  });
  app.get("/downloads/fixhub-release.apk", (req, res) => {
    try {
      const apk = loadApk();
      res.setHeader("Content-Type", "application/vnd.android.package-archive");
      res.setHeader("Content-Disposition", 'attachment; filename="fixhub-release.apk"');
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("ETag", `"${cachedApkSha256}"`);
      res.setHeader("X-Apk-Sha256", cachedApkSha256);
      // Range support lets the in-app updater resume a partial download
      // after a dropped connection instead of restarting from zero.
      const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || "").trim());
      if (range && (range[1] !== "" || range[2] !== "")) {
        let start;
        let end;
        if (range[1] === "") {
          const suffix = Number(range[2]);
          start = Math.max(0, apk.length - suffix);
          end = apk.length - 1;
        } else {
          start = Number(range[1]);
          end = range[2] === "" ? apk.length - 1 : Math.min(Number(range[2]), apk.length - 1);
        }
        if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= apk.length) {
          res.setHeader("Content-Range", `bytes */${apk.length}`);
          res.status(416).end();
          return;
        }
        const chunk = apk.subarray(start, end + 1);
        res.status(206);
        res.setHeader("Content-Range", `bytes ${start}-${end}/${apk.length}`);
        res.setHeader("Content-Length", chunk.length);
        res.end(req.method === "HEAD" ? undefined : chunk);
        return;
      }
      res.setHeader("Content-Length", apk.length);
      res.end(req.method === "HEAD" ? undefined : apk);
    } catch {
      res.status(404).json({ message: "APK not available" });
    }
  });
  app.use("/downloads", express.static(path.join(__dirname, "../public/downloads")));

  app.get("/api/health", (_, res) => {
    // 503 while booting so health checks and the client cold-start
    // retry can tell "waking up" apart from "ready" (audit Dec 31).
    if (!isRuntimeReady()) {
      res.status(503).json({ status: "booting" });
      return;
    }
    res.json({ status: "ok" });
  });

  app.use("/api", (req, res, next) => {
    if (req.path === "/health") {
      next();
      return;
    }

    if (!isRuntimeReady()) {
      res.status(503).json({
        message: "Server is starting up. Please try again in a few moments."
      });
      return;
    }

    next();
  });

  // Phase 2 (Dec 30, 2026, MJ decision: "Repair only, walang parts shop"):
  // marketplace/dropshipping APIs are disabled at the route layer. The
  // controllers/models stay on disk (no DB schema break, existing repair
  // and order data untouched) but nothing below is reachable by customers,
  // sellers, or admin. See docs/phase2-repair-only.md.
  const repairOnlyDisabled = (_req, res) => {
    res.status(410).json({
      message: "FixHub Isabela is repair only. The shop, seller, and installment features are no longer available."
    });
  };
  for (const prefix of [
    "/api/products",
    "/api/orders",
    "/api/payments",
    "/api/suppliers",
    "/api/reviews",
    "/api/analytics",
    "/api/newsletter",
    "/api/stats",
    "/api/settings/checkout",
    "/api/users/seller",
    "/api/users/wishlist"
  ]) {
    app.use(prefix, repairOnlyDisabled);
  }

  app.use("/api/auth", authRoutes);
  app.use("/api/contact", contactRoutes);
  app.use("/api/conversations", conversationRoutes);
  app.use("/api/activity-logs", activityLogRoutes);
  app.use("/api/notifications", notificationRoutes);
  app.use("/api/repairs", repairRoutes);
  app.use("/api/realtime", realtimeRoutes);
  app.use("/api/users", userRoutes);
  app.use("/api/technicians", technicianRoutes);
  app.use("/api/settings", storeSettingsRoutes);
  app.use("/api/uploads", uploadRoutes);
  app.get("/api/media/:id", serveMediaAsset);
  // Bidding (Dec 30, 2026, MJ go): long-term auctions, no buy now.
  app.use("/api/auctions", auctionRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
