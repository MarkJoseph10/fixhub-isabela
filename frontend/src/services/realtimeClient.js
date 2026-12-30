import api from "../api/client";
import { resolveApiBaseUrl } from "../api/baseUrl";

const listeners = new Set();
let eventSource = null;
let activeToken = "";
let reconnectTimer = null;
let reconnectDelayMs = 3000;
let generation = 0;

function buildRealtimeUrl(ticket) {
  const configuredBase = String(api.defaults.baseURL || resolveApiBaseUrl()).trim();
  const fallbackBase = resolveApiBaseUrl();
  const apiBase = configuredBase || fallbackBase;
  const url = new URL(`${apiBase.replace(/\/+$/, "")}/realtime/stream`, typeof window !== "undefined" ? window.location.origin : undefined);

  // One-time 60-second ticket, never the JWT. EventSource cannot send
  // an Authorization header, so this is the only credential in the URL
  // and it is worthless after first use or 60 seconds.
  url.searchParams.set("ticket", ticket);

  return url.toString();
}

function dispatchRealtimeEvent(type, payload = null) {
  listeners.forEach((listener) => {
    try {
      listener({ type, payload });
    } catch {
      // Keep other listeners alive even if one fails.
    }
  });
}

function attachEvent(source, eventName) {
  source.addEventListener(eventName, (event) => {
    let payload = null;

    try {
      payload = event.data ? JSON.parse(event.data) : null;
    } catch {
      payload = null;
    }

    dispatchRealtimeEvent(eventName, payload);
  });
}

async function connect(currentGeneration) {
  let ticket = "";

  try {
    const { data } = await api.post("/realtime/ticket");
    ticket = String(data?.ticket || "");
  } catch {
    ticket = "";
  }

  if (currentGeneration !== generation || !activeToken) {
    return;
  }

  if (!ticket) {
    scheduleReconnect(currentGeneration);
    return;
  }

  eventSource = new EventSource(buildRealtimeUrl(ticket));

  eventSource.onopen = () => {
    reconnectDelayMs = 3000;
    dispatchRealtimeEvent("connection.open");
  };

  eventSource.onerror = () => {
    dispatchRealtimeEvent("connection.error");
    // The ticket was one-time, so the browser's built-in retry against
    // the same URL can never succeed. Close and reconnect with a fresh
    // ticket instead.
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
    scheduleReconnect(currentGeneration);
  };

  ["connected", "ping", "conversation.updated", "notification.created", "presence.updated"].forEach((eventName) => {
    attachEvent(eventSource, eventName);
  });
}

function scheduleReconnect(currentGeneration) {
  if (currentGeneration !== generation || !activeToken || reconnectTimer) {
    return;
  }

  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    void connect(currentGeneration);
  }, reconnectDelayMs);
  reconnectDelayMs = Math.min(reconnectDelayMs * 2, 30000);
}

export function startRealtimeClient(token) {
  const nextToken = String(token || "").trim();

  if (!nextToken) {
    stopRealtimeClient();
    return null;
  }

  if (activeToken === nextToken && (eventSource || reconnectTimer)) {
    return eventSource;
  }

  stopRealtimeClient();
  activeToken = nextToken;
  reconnectDelayMs = 3000;
  const currentGeneration = generation;
  void connect(currentGeneration);
  return eventSource;
}

export function stopRealtimeClient() {
  generation += 1;

  if (reconnectTimer) {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  if (eventSource) {
    eventSource.close();
  }

  eventSource = null;
  activeToken = "";
}

export function subscribeRealtime(listener) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}
