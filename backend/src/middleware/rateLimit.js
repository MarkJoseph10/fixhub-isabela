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

// Pure fixed-window counter. `dryRun` peeks without counting, so a
// multi-key limiter can check every key first and only count the attempt
// when all keys allow it (a blocked attempt must not burn other quotas).
export function hitRateLimit(store, key, { windowMs, max, now = Date.now(), dryRun = false } = {}) {
  const entry = store.get(key);
  if (!entry || now > entry.resetAt) {
    if (!dryRun) {
      if (store.size > MAX_TRACKED_KEYS) pruneAttempts(store, now);
      store.set(key, { count: 1, resetAt: now + windowMs });
    }
    return { allowed: true, count: 1, remaining: Math.max(0, max - 1), resetAt: now + windowMs };
  }
  if (entry.count >= max) {
    return { allowed: false, count: entry.count, remaining: 0, resetAt: entry.resetAt };
  }
  if (!dryRun) {
    entry.count += 1;
    store.set(key, entry);
  }
  return {
    allowed: true,
    count: entry.count + (dryRun ? 1 : 0),
    remaining: Math.max(0, max - entry.count - (dryRun ? 1 : 0)),
    resetAt: entry.resetAt
  };
}

function tooMany(message, resetAt, now) {
  const minutesLeft = Math.max(1, Math.ceil((resetAt - now) / 60000));
  return new ApiError(429, message || `Too many attempts. Try again in ${minutesLeft} minute(s).`);
}

export function createRateLimiter({ windowMs = 10 * 60 * 1000, maxAttempts = 5, message } = {}) {
  const attempts = new Map();
  startEviction(attempts);

  return function rateLimit(req, _, next) {
    const now = Date.now();
    const result = hitRateLimit(attempts, getRequestKey(req), {
      windowMs,
      max: maxAttempts,
      now
    });
    if (!result.allowed) {
      next(tooMany(message, result.resetAt, now));
      return;
    }
    next();
  };
}

// Several quotas at once (per IP, per contact, per auction, per account).
// rules: [{ name, max, key(req) -> string | null }] — a null key skips
// that rule for this request. All rules share one window.
export function createMultiRateLimiter({ windowMs = 10 * 60 * 1000, rules = [], message } = {}) {
  const attempts = new Map();
  startEviction(attempts);

  function check(req, now = Date.now()) {
    const active = rules
      .map((rule) => ({ rule, key: rule.key(req) }))
      .filter((entry) => entry.key);
    for (const { rule, key } of active) {
      const peek = hitRateLimit(attempts, key, { windowMs, max: rule.max, now, dryRun: true });
      if (!peek.allowed) return { allowed: false, rule: rule.name, resetAt: peek.resetAt };
    }
    for (const { rule, key } of active) {
      hitRateLimit(attempts, key, { windowMs, max: rule.max, now });
    }
    return { allowed: true, rule: null, resetAt: now + windowMs };
  }

  function rateLimit(req, _, next) {
    const now = Date.now();
    const result = check(req, now);
    if (!result.allowed) {
      next(tooMany(message, result.resetAt, now));
      return;
    }
    next();
  }
  rateLimit.check = check;
  return rateLimit;
}

function requestIp(req) {
  return req.ip || req.socket?.remoteAddress || "unknown";
}

function normalizedContactKey(req) {
  const digits = String(req.body?.contact || req.body?.contactNumber || "").replace(/\D/g, "");
  const normalized = digits.startsWith("63") && digits.length === 12 ? `0${digits.slice(2)}` : digits;
  return normalized ? normalized : null;
}

// Phase 2 anti-bogus bid quotas (10-minute window). Long-term bidding
// never needs rapid-fire bids: one contact gets 8 attempts overall and 6
// on a single listing, one IP 30 overall / 20 per listing (shared shop or
// school wifi still works), one account 12. The old single quota was
// 10 per IP+contact, which a bot dodged by rotating numbers from one IP.
export const BID_RATE_LIMIT_RULES = [
  { name: "ip", max: 30, key: (req) => `bid:ip:${requestIp(req)}` },
  {
    name: "contact",
    max: 8,
    key: (req) => {
      const contact = normalizedContactKey(req);
      return contact ? `bid:contact:${contact}` : null;
    }
  },
  {
    name: "ip_auction",
    max: 20,
    key: (req) => (req.params?.id ? `bid:ip-auction:${requestIp(req)}:${req.params.id}` : null)
  },
  {
    name: "contact_auction",
    max: 6,
    key: (req) => {
      const contact = normalizedContactKey(req);
      return contact && req.params?.id ? `bid:contact-auction:${contact}:${req.params.id}` : null;
    }
  },
  {
    name: "account",
    max: 12,
    key: (req) => (req.user?._id ? `bid:user:${req.user._id}` : null)
  }
];

export function createBidRateLimiter() {
  return createMultiRateLimiter({
    windowMs: 10 * 60 * 1000,
    rules: BID_RATE_LIMIT_RULES,
    message: "Too many bid attempts. Please wait a few minutes before bidding again."
  });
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
