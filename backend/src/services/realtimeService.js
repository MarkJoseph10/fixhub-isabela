import crypto from "crypto";

const clients = new Map();
const KEEP_ALIVE_INTERVAL_MS = 25000;

// EventSource cannot send an Authorization header, so the SSE stream is
// opened with a short-lived one-time ticket instead of the 7-day JWT.
// The client first POSTs /api/realtime/ticket with its Bearer token,
// then opens /api/realtime/stream?ticket=... Tickets are stored hashed,
// expire in 60 seconds, work exactly once, and are evicted regularly.
const tickets = new Map();
const TICKET_TTL_MS = 60 * 1000;
const MAX_TICKETS = 10000;

function hashTicket(ticket) {
  return crypto.createHash("sha256").update(String(ticket)).digest("hex");
}

function pruneTickets(now = Date.now()) {
  for (const [key, entry] of tickets) {
    if (now > entry.expiresAt) {
      tickets.delete(key);
    }
  }
  while (tickets.size > MAX_TICKETS) {
    tickets.delete(tickets.keys().next().value);
  }
}

const ticketSweeper = setInterval(() => pruneTickets(), 60 * 1000);
if (typeof ticketSweeper.unref === "function") {
  ticketSweeper.unref();
}

export function issueRealtimeTicket({ userId, role }) {
  pruneTickets();
  const ticket = crypto.randomBytes(32).toString("hex");
  tickets.set(hashTicket(ticket), {
    userId: String(userId || ""),
    role: String(role || "").trim().toLowerCase(),
    expiresAt: Date.now() + TICKET_TTL_MS
  });
  return { ticket, expiresInSeconds: Math.floor(TICKET_TTL_MS / 1000) };
}

export function consumeRealtimeTicket(ticket) {
  if (!ticket || typeof ticket !== "string") {
    return null;
  }
  const key = hashTicket(ticket);
  const entry = tickets.get(key);
  // One-time use: delete before validating expiry so a ticket can never
  // be replayed.
  tickets.delete(key);
  if (!entry || Date.now() > entry.expiresAt || !entry.userId) {
    return null;
  }
  return { userId: entry.userId, role: entry.role };
}

function normalizeRecipient(recipient = {}) {
  const userId = recipient.userId ? String(recipient.userId) : "";
  const role = recipient.role ? String(recipient.role).trim().toLowerCase() : "";

  if (!userId && !role) {
    return null;
  }

  return {
    userId: userId || null,
    role: role || null
  };
}

function writeEvent(connection, event, payload) {
  if (!connection?.res || connection.res.writableEnded) {
    return false;
  }

  try {
    connection.res.write(`event: ${event}\n`);
    connection.res.write(`data: ${JSON.stringify(payload || {})}\n\n`);
    return true;
  } catch {
    return false;
  }
}

function removeConnection(connectionId) {
  const connection = clients.get(connectionId);

  if (!connection) {
    return;
  }

  clearInterval(connection.keepAliveTimer);
  clients.delete(connectionId);
}

export function registerRealtimeClient({ userId, role, res }) {
  const connectionId = crypto.randomUUID();
  const connection = {
    id: connectionId,
    userId: String(userId || ""),
    role: String(role || "").trim().toLowerCase(),
    res,
    keepAliveTimer: null
  };

  res.status(200);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  if (typeof res.flushHeaders === "function") {
    res.flushHeaders();
  }

  res.write("retry: 3000\n\n");
  clients.set(connectionId, connection);

  connection.keepAliveTimer = setInterval(() => {
    if (!writeEvent(connection, "ping", { timestamp: new Date().toISOString() })) {
      removeConnection(connectionId);
    }
  }, KEEP_ALIVE_INTERVAL_MS);

  writeEvent(connection, "connected", {
    connectionId,
    connectedAt: new Date().toISOString()
  });

  return () => {
    removeConnection(connectionId);

    try {
      if (!res.writableEnded) {
        res.end();
      }
    } catch {
      // Swallow disconnect cleanup errors.
    }
  };
}

export function publishRealtimeEvent({ userId = null, role = null, event, data = {} }) {
  const userIdString = userId ? String(userId) : "";
  const roleString = role ? String(role).trim().toLowerCase() : "";

  for (const [connectionId, connection] of clients.entries()) {
    // A recipient with a userId is that one person only. Matching the
    // role too would broadcast one customer's chat to every customer.
    // Role matching is only for role-only recipients (e.g. all admins).
    const matches = userIdString
      ? connection.userId === userIdString
      : roleString && connection.role === roleString;

    if (!matches) {
      continue;
    }

    if (!writeEvent(connection, event, data)) {
      removeConnection(connectionId);
    }
  }
}

export function publishRealtimeToMany({ recipients = [], event, dataFactory = {} }) {
  const uniqueRecipients = [];
  const seen = new Set();

  recipients.map(normalizeRecipient).filter(Boolean).forEach((recipient) => {
    const key = `${recipient.userId || ""}:${recipient.role || ""}`;

    if (seen.has(key)) {
      return;
    }

    seen.add(key);
    uniqueRecipients.push(recipient);
  });

  uniqueRecipients.forEach((recipient) => {
    const payload = typeof dataFactory === "function" ? dataFactory(recipient) : dataFactory;
    publishRealtimeEvent({
      userId: recipient.userId,
      role: recipient.role,
      event,
      data: payload
    });
  });
}

