// Admin Users overview (MJ Jan 1, 2027): how many registered users,
// how many are new, and how many are active. "Active" means the last
// login/activity timestamp (presence heartbeat or last login, whichever
// is newer) — no page tracking, no private logs, no money data.
// Contact details are masked even for admin; passwords, hashes,
// tokens, and secrets never leave this serializer.

const DAY_MS = 86400000;

export function maskEmail(email = "") {
  const value = String(email || "").trim();
  const at = value.indexOf("@");
  if (at < 1) return value ? "•••" : "";
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  const head = local.slice(0, Math.min(2, local.length));
  return `${head}•••@${domain}`;
}

export function maskPhone(phone = "") {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 7) return digits ? "•••" : "";
  return `${digits.slice(0, 4)}•••${digits.slice(-3)}`;
}

function toTime(value) {
  const time = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(time) ? time : null;
}

export function lastActiveOf(user = {}) {
  const candidates = [user.presence?.lastActiveAt, user.lastLoginAt]
    .map(toTime)
    .filter((time) => time !== null);
  return candidates.length ? new Date(Math.max(...candidates)) : null;
}

// Start of today in Asia/Manila (shop timezone), as a UTC instant.
export function manilaDayStart(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(now);
  return new Date(`${parts}T00:00:00+08:00`);
}

export function userStatus(user = {}, now = new Date()) {
  const joined = toTime(user.createdAt);
  if (joined !== null && now.getTime() - joined <= 7 * DAY_MS) return "new";
  const active = lastActiveOf(user);
  if (active && now.getTime() - active.getTime() <= 7 * DAY_MS) return "active";
  return "inactive";
}

export function computeUserStats(users = [], now = new Date()) {
  const todayStart = manilaDayStart(now).getTime();
  const stats = {
    totalUsers: users.length,
    newToday: 0,
    newThisWeek: 0,
    newThisMonth: 0,
    activeToday: 0,
    active7Days: 0,
    active30Days: 0
  };
  for (const user of users) {
    const joined = toTime(user.createdAt);
    if (joined !== null) {
      if (joined >= todayStart) stats.newToday += 1;
      if (now.getTime() - joined <= 7 * DAY_MS) stats.newThisWeek += 1;
      if (now.getTime() - joined <= 30 * DAY_MS) stats.newThisMonth += 1;
    }
    const active = lastActiveOf(user);
    if (active) {
      const age = now.getTime() - active.getTime();
      if (active.getTime() >= todayStart) stats.activeToday += 1;
      if (age <= 7 * DAY_MS) stats.active7Days += 1;
      if (age <= 30 * DAY_MS) stats.active30Days += 1;
    }
  }
  return stats;
}

export function serializeAdminUser(user = {}, { bookings = 0, bids = 0 } = {}, now = new Date()) {
  const lastActive = lastActiveOf(user);
  return {
    id: String(user._id || user.id || ""),
    name: user.name || "User",
    email: maskEmail(user.email),
    phone: maskPhone(user.phone),
    role: user.role || "customer",
    joinedAt: user.createdAt || null,
    lastActiveAt: lastActive ? lastActive.toISOString() : null,
    status: userStatus(user, now),
    bookings,
    bids
  };
}

export function filterAdminUsers(users = [], { filter = "all", search = "" } = {}, now = new Date()) {
  const term = String(search || "").trim().toLowerCase();
  return users.filter((user) => {
    if (["new", "active", "inactive"].includes(filter) && userStatus(user, now) !== filter) {
      return false;
    }
    if (!term) return true;
    return [user.name, user.email, user.phone]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(term));
  });
}
