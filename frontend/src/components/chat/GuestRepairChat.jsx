import { ArrowLeft, Bell, CheckCheck, LoaderCircle, MessageSquare } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import api from "../../api/client";
import { resolveApiBaseUrl } from "../../api/baseUrl";
import RepairChatPanel from "./RepairChatPanel";
import { ChatAvatar } from "./chatUi";
import useVisualViewportHeight from "./useVisualViewportHeight";

// Polling guard (Jan 1, 2027): keep the current conversation object
// when a poll returns identical visible state, so the thread does
// not re-render every 4 seconds while the user is scrolling it.
function keepIfUnchanged(current, next) {
  if (!current || !next || current._id !== next._id) return next;
  const a = current.messages || [];
  const b = next.messages || [];
  const same = a.length === b.length
    && (a[a.length - 1]?._id || "") === (b[b.length - 1]?._id || "")
    && (current.unreadCount || 0) === (next.unreadCount || 0)
    && current.status === next.status;
  return same ? current : next;
}


// Guest repair chat + notifications on the track page. Identity is
// the guest session token from request number + contact proof.
// Updates arrive by realtime stream with a 4-second polling fallback,
// so admin replies and pictures appear without manual refresh.
export default function GuestRepairChat({ guestToken, requestNumber }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  // Chat opens as its own full-screen page (modal route ?chat=1,
  // MJ Jan 1, 2027) instead of a small card on the track page.
  // Browser/native back closes it; the deep link opens it directly.
  const chatOpen = searchParams.get("chat") === "1";
  const openedByClickRef = useRef(false);
  useVisualViewportHeight(chatOpen);

  function openChat() {
    openedByClickRef.current = true;
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set("chat", "1");
      return next;
    });
  }

  function closeChat() {
    if (openedByClickRef.current) {
      openedByClickRef.current = false;
      navigate(-1);
      return;
    }
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("chat");
      return next;
    }, { replace: true });
  }

  const [conversation, setConversation] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [realtimeLive, setRealtimeLive] = useState(false);
  const tokenRef = useRef(guestToken);
  tokenRef.current = guestToken;

  const guestConfig = useCallback(() => ({
    headers: { Authorization: `Bearer ${tokenRef.current}` },
    __fixhubSkipAuth: true
  }), []);

  const loadAll = useCallback(async () => {
    if (!tokenRef.current) return;
    try {
      const [chatRes, notifRes] = await Promise.all([
        api.get("/conversations/guest", guestConfig()),
        api.get("/notifications/guest", guestConfig())
      ]);
      setConversation((current) => keepIfUnchanged(current, chatRes.data.conversation || null));
      setNotifications(notifRes.data.notifications || []);
      setUnreadNotifications(Number(notifRes.data.unreadCount || 0));
      setError("");
      if (Number(chatRes.data.unreadCount || 0) > 0) {
        const readRes = await api.patch("/conversations/guest/read", {}, guestConfig()).catch(() => null);
        if (readRes?.data?.conversation) setConversation(readRes.data.conversation);
        const refreshed = await api.get("/notifications/guest", guestConfig()).catch(() => null);
        if (refreshed) {
          setNotifications(refreshed.data.notifications || []);
          setUnreadNotifications(Number(refreshed.data.unreadCount || 0));
        }
      }
    } catch (requestError) {
      setError(
        requestError.response?.data?.message
          || "Chat could not load. Check your connection and try again."
      );
    } finally {
      setLoading(false);
    }
  }, [guestConfig]);

  useEffect(() => {
    setLoading(true);
    loadAll().catch(() => {});
    const interval = window.setInterval(() => {
      if (!document.hidden) loadAll().catch(() => {});
    }, 4000);
    const onVisible = () => {
      if (!document.hidden) loadAll().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [guestToken, loadAll]);

  // Realtime stream (one-time ticket). Polling above stays as the
  // reliable fallback if the stream drops.
  useEffect(() => {
    if (!guestToken) return undefined;
    let source = null;
    let closed = false;
    let retryTimer = null;

    async function connect() {
      try {
        const { data } = await api.post("/realtime/guest-ticket", {}, guestConfig());
        if (closed || !data.ticket) return;
        const url = new URL(`${resolveApiBaseUrl().replace(/\/+$/, "")}/realtime/stream`);
        url.searchParams.set("ticket", data.ticket);
        source = new EventSource(url.toString());
        source.addEventListener("connected", () => setRealtimeLive(true));
        source.addEventListener("conversation.updated", () => loadAll().catch(() => {}));
        source.addEventListener("notification.created", () => loadAll().catch(() => {}));
        source.onerror = () => {
          setRealtimeLive(false);
          source?.close();
          if (!closed) retryTimer = window.setTimeout(connect, 6000);
        };
      } catch {
        if (!closed) retryTimer = window.setTimeout(connect, 8000);
      }
    }
    connect();
    return () => {
      closed = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      source?.close();
    };
  }, [guestToken, guestConfig, loadAll]);

  async function handleSend(text, files) {
    setSending(true);
    try {
      const payload = files.length ? new FormData() : { message: text };
      if (payload instanceof FormData) {
        payload.set("message", text);
        files.forEach((file) => payload.append("attachments", file));
      }
      const { data } = await api.post("/conversations/guest/messages", payload, guestConfig());
      setConversation(data.conversation || null);
      return { conversation: data.conversation };
    } catch (requestError) {
      return {
        error: requestError.response?.data?.message
          || "Message was not sent. Check your connection and send again."
      };
    } finally {
      setSending(false);
    }
  }

  async function markAllRead() {
    await api.patch("/notifications/guest/read-all", {}, guestConfig()).catch(() => {});
    loadAll().catch(() => {});
  }

  const lastMessage = conversation?.messages?.[conversation.messages.length - 1];
  const unreadChat = Number(conversation?.unreadCount || 0);

  return (
    <section id="repair-chat" className="mt-4 scroll-mt-24 rounded-[20px] border border-white/10 bg-white/5 p-4 sm:p-5" aria-label="Chat with FixHub">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-white">Chat with FixHub</h2>
          <p className="mt-0.5 text-xs leading-5 text-slate-400">
            Ask about your repair{requestNumber ? ` (${requestNumber})` : ""} and send pictures of your unit.
            Replies appear here automatically.
          </p>
        </div>
        <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${realtimeLive ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-100" : "border-amber-400/30 bg-amber-500/10 text-amber-100"}`}>
          {realtimeLive ? "Live" : "Auto-updating"}
        </span>
      </div>

      <button
        type="button"
        onClick={openChat}
        className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-3.5 text-left transition hover:bg-white/10"
        aria-label={unreadChat ? `Open chat, ${unreadChat} unread` : "Open chat"}
      >
        <ChatAvatar name="FixHub Isabela" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 font-semibold text-white">
            FixHub Isabela
            {unreadChat ? <span className="fx-chat-badge">{unreadChat > 9 ? "9+" : unreadChat}</span> : null}
          </span>
          <span className="mt-0.5 block truncate text-sm text-slate-400">
            {loading && !conversation
              ? "Loading chat..."
              : lastMessage?.text || (lastMessage?.attachments?.length ? "Sent a picture" : "No messages yet. Tap to message FixHub.")}
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white">
          <MessageSquare size={15} /> Open chat
        </span>
      </button>

      {chatOpen ? createPortal(
        <div className="fx-chat-overlay" role="dialog" aria-modal="true" aria-label="Chat with FixHub">
          <div className="fx-chat-head">
            <button type="button" aria-label="Back to repair tracking" onClick={closeChat} className="fx-chat-iconbtn">
              <ArrowLeft size={18} />
            </button>
            <ChatAvatar name="FixHub Isabela" online={realtimeLive} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold leading-tight" style={{ color: "var(--fx-text)" }}>FixHub Isabela</p>
              <p className="truncate text-xs" style={{ color: "var(--fx-dim)" }}>
                {[requestNumber, realtimeLive ? "Live" : "Auto-updating"].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
          <div className="min-h-0 flex-1">
            <RepairChatPanel
              fill
              messages={conversation?.messages || []}
              mineRole="customer"
              loading={loading}
              error={error}
              sending={sending}
              onSend={handleSend}
              onRetryLoad={() => { setLoading(true); loadAll().catch(() => {}); }}
              emptyText="No messages yet. Ask FixHub about your repair, or send a picture of the problem."
              placeholder="Message..."
              peerName="FixHub"
              quickReplies={[
                "Hello, how is my repair going?",
                "How much is the estimate?",
                "When can I pick it up?"
              ]}
            />
          </div>
        </div>,
        document.body
      ) : null}

      <div className="mt-4 border-t border-white/10 pt-3">
        <div className="flex items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-white">
            <Bell size={15} /> Repair alerts
            {unreadNotifications ? <span className="fx-nav-badge">{unreadNotifications > 9 ? "9+" : unreadNotifications}</span> : null}
          </p>
          {unreadNotifications ? (
            <button
              type="button"
              onClick={markAllRead}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <CheckCheck size={13} /> Mark all read
            </button>
          ) : null}
        </div>
        {loading && !notifications.length ? (
          <p className="mt-2 inline-flex items-center gap-2 text-xs text-slate-400">
            <LoaderCircle size={13} className="animate-spin" /> Loading alerts...
          </p>
        ) : notifications.length ? (
          <ul className="fx-scroll mt-2 max-h-44 space-y-2 overflow-y-auto pr-1">
            {notifications.slice(0, 8).map((notification) => (
              <li
                key={notification._id}
                className={`rounded-2xl border px-3.5 py-2.5 ${notification.readAt ? "border-white/10 bg-white/5" : "border-brand-400/30 bg-brand-500/10"}`}
              >
                <p className="text-sm font-semibold text-white">{notification.title}</p>
                <p className="mt-0.5 text-xs leading-5 text-slate-300">{notification.message}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-xs text-slate-400">No alerts yet. Status updates and chat replies will show here.</p>
        )}
      </div>
    </section>
  );
}
