import { ApiError } from "../utils/ApiError.js";

// Rate-limit keys are built from req.ip, which Express derives using the
// configured "trust proxy" hop count (see app.js). The raw
// X-Forwarded-For header is never trusted directly, so a client cannot
// bypass limits by sending a fake header.
function getRequestKey(req) {
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  const identity = String(
    req.user?._id || req.body?.email || req.body?.contact || ""
  )
    .trim()
    .toLowerCase();

  return `${ip}:${identity}`;
}

const MAX_TRACKED_KEYS = 10000;

function pruneAttempts(attempts, now) {
  for (const [key, entry] of attempts) {
    if (now > entry.resetAt) {
      attempts.delete(key);
    }
  }
  // Hard cap so the in-memory map cannot grow without bound under a flood
  // of distinct keys: drop the oldest entries first (Map keeps insert order).
  while (attempts.size > MAX_TRACKED_KEYS) {
    const oldestKey = attempts.keys().next().value;
    attempts.delete(oldestKey);
  }
}

function startEviction(attempts) {
  const timer = setInterval(() => pruneAttempts(attempts, Date.now()), 60 * 1000);
  if (typeof timer.unref === "function") {
    timer.unref();
  }
  return timer;
}

export function createRateLimiter({ windowMs = 10 * 60 * 1000, maxAttempts = 5, message } = {}) {
  const attempts = new Map();
  startEviction(attempts);

  return function rateLimit(req, _, next) {
    const key = getRequestKey(req);
    const now = Date.now();
    const entry = attempts.get(key);

    if (!entry || now > entry.resetAt) {
      if (attempts.size > MAX_TRACKED_KEYS) {
        pruneAttempts(attempts, now);
      }
      attempts.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (entry.count >= maxAttempts) {
      const minutesLeft = Math.max(1, Math.ceil((entry.resetAt - now) / 60000));
      next(new ApiError(429, message || `Too many attempts. Try again in ${minutesLeft} minute(s).`));
      return;
    }

    entry.count += 1;
    attempts.set(key, entry);
    next();
  };
}

const failureStore = new Map();
startEviction(failureStore);

export function recordRateLimitFailure(req, { windowMs = 10 * 60 * 1000 } = {}) {
  const key = getRequestKey(req);
  const now = Date.now();
  const entry = failureStore.get(key);

  if (!entry || now > entry.resetAt) {
    if (failureStore.size > MAX_TRACKED_KEYS) {
      pruneAttempts(failureStore, now);
    }
    failureStore.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }

  entry.count += 1;
  failureStore.set(key, entry);
}

export function clearRateLimitFailures(req) {
  failureStore.delete(getRequestKey(req));
}

export function loginRateLimit(req, _, next) {
  const key = getRequestKey(req);
  const now = Date.now();
  const entry = failureStore.get(key);
  const windowMs = 10 * 60 * 1000;
  const maxAttempts = 5;

  if (!entry || now > entry.resetAt) {
    failureStore.set(key, { count: 0, resetAt: now + windowMs });
    next();
    return;
  }

  if (entry.count >= maxAttempts) {
    const minutesLeft = Math.max(1, Math.ceil((entry.resetAt - now) / 60000));
    next(new ApiError(429, `Too many login attempts. Try again in ${minutesLeft} minute(s).`));
    return;
  }

  next();
}
