import { Capacitor } from "@capacitor/core";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowDown, Bell, Camera, ImagePlus, Inbox, LoaderCircle, Mail, MessageSquare, Paperclip, Phone, Search, Send, ShieldAlert } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import api from "../../api/client";
import ChatMessageAttachments from "../../components/common/ChatMessageAttachments";
import ChatPendingAttachments from "../../components/common/ChatPendingAttachments";
import { useAuth } from "../../context/AuthContext";
import { useChat } from "../../context/ChatContext";
import { useNotifications } from "../../context/NotificationContext";
import { captureImageFile, isNativeMediaAvailable, pickImageFile } from "../../utils/nativeMedia";

const customerQuickReplies = [
  "Hello, how is my repair going?",
  "How much is the estimate?",
  "When can I pick it up?",
  "Thank you."
];


const adminQuickReplies = [
  "We received your unit and will check it first.",
  "Here is the price after check-up. Please confirm first before we start the repair.",
  "Your unit is ready for pickup.",
  "Thank you for trusting FixHub."
];

const FILTER_OPTIONS = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "needsReply", label: "Needs reply" },
  { key: "repair", label: "Repair chat" },
  { key: "attachments", label: "With attachment" },
  { key: "escalated", label: "Escalated" },
  { key: "reported", label: "Reported" },
  { key: "blocked", label: "Blocked" },
  { key: "resolved", label: "Resolved" }
];

function formatMessageTime(value) {
  if (!value) {
    return "Just now";
  }

  return new Date(value).toLocaleString("en-PH", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

function getPageCopy(user, pathname) {
  if (pathname.startsWith("/admin")) {
    return {
      eyebrow: "Repair chat",
      title: "Customer repair messages",
      description: "Reply to repair customers and keep every conversation tied to its repair request."
    };
  }
  return {
    eyebrow: "Messages",
    title: "Your repair chats",
    description: "Each chat stays linked to your repair request so updates are easy to follow."
  };
}

function getStatusCopy(status = "") {
  const normalized = String(status || "").toLowerCase();

  if (normalized === "waiting_seller") {
    return "Waiting for shop reply";
  }
  if (normalized === "waiting_admin") {
    return "Waiting for admin review";
  }
  if (normalized === "waiting_customer") {
    return "Waiting for customer reply";
  }
  if (normalized === "blocked") {
    return "Blocked";
  }
  if (normalized === "resolved") {
    return "Resolved";
  }

  return "Open";
}

function getQuickReplies(user) {
  if (user?.role === "admin") {
    return adminQuickReplies;
  }


  return customerQuickReplies;
}

function buildConversationQuery(filterKey, searchValue, orderId, repairId) {
  const query = {
    q: searchValue || ""
  };

  if (orderId) {
    query.orderId = orderId;
  }

  if (repairId) {
    query.repairId = repairId;
  }

  if (filterKey === "unread") {
    query.unreadOnly = true;
  } else if (filterKey === "needsReply") {
    query.needsReply = true;
  } else if (filterKey === "repair") {
    query.contextType = "repair";
  } else if (filterKey === "attachments") {
    query.withAttachments = true;
  } else if (filterKey === "escalated") {
    query.escalatedOnly = true;
  } else if (filterKey === "reported") {
    query.reportedOnly = true;
  } else if (filterKey === "blocked") {
    query.status = "blocked";
  } else if (filterKey === "resolved") {
    query.status = "resolved";
  }

  return query;
}

export default function MessagesPage() {
  const location = useLocation();
  const { user, setUserData } = useAuth();
  const {
    conversations,
    activeConversation,
    loadingConversations,
    realtimeConnected,
    sending,
    error,
    refreshConversations,
    loadConversation,
    sendMessage,
    updateTyping,
    escalateConversation,
    reportConversation,
    blockConversation,
    unblockConversation,
    resolveConversation
  } = useChat();
  const {
    browserAlertsEnabled,
    browserAlertPermission,
    enableBrowserAlerts,
    disableBrowserAlerts
  } = useNotifications();
  const [searchParams, setSearchParams] = useSearchParams();
  const [draft, setDraft] = useState("");
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [searchValue, setSearchValue] = useState("");
  const [filterKey, setFilterKey] = useState("all");
  const [actionMessage, setActionMessage] = useState("");
  const [actionPending, setActionPending] = useState("");
  const [updatingAlertPrefs, setUpdatingAlertPrefs] = useState(false);
  const fileInputRef = useRef(null);
  const threadScrollRef = useRef(null);
  const nearBottomRef = useRef(true);
  const lastMessageCountRef = useRef(0);
  const [showNewPill, setShowNewPill] = useState(false);
  const nativeMediaEnabled = Capacitor.isNativePlatform() && isNativeMediaAvailable();

  const copy = useMemo(() => getPageCopy(user, location.pathname), [location.pathname, user]);
  const selectedConversationId = searchParams.get("conversation") || "";
  const incomingOrderId = searchParams.get("orderId") || "";
  const incomingRepairId = searchParams.get("repairId") || "";
  const quickReplies = useMemo(() => getQuickReplies(user), [user]);
  const activeTypingLabel = activeConversation?.typingParticipants?.[0]?.label || "";
  const contextActionTo = activeConversation?.contextType === "repair"
    ? location.pathname.startsWith("/admin")
      ? `/admin/repairs/${activeConversation.repairRequest?._id || ""}/messages`
      : `/repairs?repair=${activeConversation.repairRequest?._id || ""}`
    : "";

  useEffect(() => {
    const timer = window.setTimeout(() => {
      refreshConversations(buildConversationQuery(filterKey, searchValue, incomingOrderId, incomingRepairId)).catch(() => {});
    }, 220);

    return () => window.clearTimeout(timer);
  }, [filterKey, incomingOrderId, incomingRepairId, refreshConversations, searchValue]);

  useEffect(() => {
    if (!selectedConversationId && conversations.length && window.matchMedia("(min-width: 1280px)").matches) {
      setSearchParams((current) => {
        const next = new URLSearchParams(current);
        next.set("conversation", conversations[0]._id);
        return next;
      }, { replace: true });
      return;
    }

    if (selectedConversationId && activeConversation?._id !== selectedConversationId) {
      loadConversation(selectedConversationId).catch(() => {});
    }
  }, [activeConversation?._id, conversations, loadConversation, selectedConversationId, setSearchParams]);

  useEffect(() => {
    return () => {
      refreshConversations({}).catch(() => {});
    };
  }, [refreshConversations]);

  useEffect(() => {
    setDraft("");
    setSelectedFiles([]);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, [selectedConversationId]);

  useEffect(() => {
    if (!activeConversation?._id) {
      return undefined;
    }

    const shouldType = Boolean(draft.trim()) || selectedFiles.length > 0;
    const timer = window.setTimeout(() => {
      updateTyping(activeConversation._id, shouldType).catch(() => {});
    }, 250);

    return () => window.clearTimeout(timer);
  }, [activeConversation?._id, draft, selectedFiles.length, updateTyping]);

  const messageCount = activeConversation?.messages?.length || 0;
  useEffect(() => {
    const node = threadScrollRef.current;
    if (!node) return;
    if (messageCount > lastMessageCountRef.current) {
      if (nearBottomRef.current || lastMessageCountRef.current === 0) {
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        requestAnimationFrame(() => node.scrollTo({
          top: node.scrollHeight,
          behavior: reduced || lastMessageCountRef.current === 0 ? "auto" : "smooth"
        }));
        setShowNewPill(false);
      } else {
        setShowNewPill(true);
      }
    }
    lastMessageCountRef.current = messageCount;
  }, [messageCount, selectedConversationId]);

  function appendFiles(incomingFiles = []) {
    if (!incomingFiles.length) {
      return;
    }

    setSelectedFiles((current) => [...current, ...incomingFiles].slice(0, 4));
  }

  async function handleCaptureImage() {
    try {
      const file = await captureImageFile("messages-camera");
      appendFiles(file ? [file] : []);
    } catch (requestError) {
      setActionMessage(requestError?.message || "Unable to open the camera right now.");
    }
  }

  async function handlePickImage() {
    try {
      const file = await pickImageFile("messages-gallery");
      appendFiles(file ? [file] : []);
    } catch (requestError) {
      setActionMessage(requestError?.message || "Unable to open the gallery right now.");
    }
  }

  return (
    <section className={`space-y-6 pb-8 ${location.pathname.startsWith("/admin") ? "" : "page-shell py-6 sm:py-10"}`}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.3em] text-slate-400">{copy.eyebrow}</p>
          <h1 className="mt-2 text-3xl font-semibold text-white">{copy.title}</h1>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-300">{copy.description}</p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <div className={`rounded-full border px-3 py-2 text-xs ${realtimeConnected ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-100" : "border-amber-400/30 bg-amber-500/10 text-amber-100"}`}>
            {realtimeConnected ? "Realtime live" : "Realtime reconnecting"}
          </div>
          <button
            type="button"
            onClick={() => {
              if (browserAlertsEnabled) {
                disableBrowserAlerts();
                return;
              }

              enableBrowserAlerts().catch(() => {});
            }}
            className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-200 transition hover:bg-white/10"
          >
            <Bell size={13} />
            {browserAlertsEnabled ? "Browser alerts on" : browserAlertPermission === "unsupported" ? "Browser alerts unavailable" : "Enable browser alerts"}
          </button>
          <button
            type="button"
            disabled={updatingAlertPrefs}
            onClick={async () => {
              if (!user) {
                return;
              }

              setUpdatingAlertPrefs(true);

              try {
                const nextEnabled = user.chatPreferences?.emailAlertsEnabled === false;
                const { data } = await api.patch("/users/me/chat-preferences", {
                  emailAlertsEnabled: nextEnabled
                });

                setUserData({
                  ...user,
                  chatPreferences: {
                    ...(user.chatPreferences || {}),
                    ...(data.chatPreferences || {}),
                    emailAlertsEnabled: data.chatPreferences?.emailAlertsEnabled !== false
                  }
                });
              } finally {
                setUpdatingAlertPrefs(false);
              }
            }}
            className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Mail size={13} />
            {user?.chatPreferences?.emailAlertsEnabled === false ? "Email alerts off" : "Email alerts on"}
          </button>
          <div className="rounded-[24px] border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-300">
            {conversations.length} conversation{conversations.length === 1 ? "" : "s"} visible
          </div>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
        <div className={`glass-panel rounded-[32px] p-4 shadow-ambient ${selectedConversationId ? "hidden xl:block" : ""}`}>
          <div className="space-y-4 border-b border-white/10 px-2 pb-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Inbox list</p>
                <p className="mt-1 text-sm text-slate-300">Latest conversations first</p>
              </div>
              {loadingConversations ? <LoaderCircle size={16} className="animate-spin text-slate-400" /> : null}
            </div>

            <label className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
              <Search size={15} className="text-slate-400" />
              <input
                value={searchValue}
                onChange={(event) => setSearchValue(event.target.value)}
                placeholder="Search conversations"
                className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
              />
            </label>

            <div className="fx-slide-row">
              {FILTER_OPTIONS.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setFilterKey(option.key)}
                  className={`min-h-[40px] rounded-full border px-3 py-2 text-xs transition ${
                    filterKey === option.key ? "border-brand-400/40 bg-brand-500/15 text-white" : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {conversations.length ? (
              conversations.map((conversation) => {
                const isActive = selectedConversationId === conversation._id;
                const conversationTitle = conversation.repairRequest?.title || conversation.repairRequest?.requestNumber || conversation.subject || "Repair conversation";
                const peerLabel = user?.role === "admin"
                  ? (conversation.customer?.name || conversation.customer?.email || "Customer")
                  : "FixHub Isabela repair shop";

                return (
                  <button
                    key={conversation._id}
                    type="button"
                    onClick={() => {
                      setSearchParams((current) => {
                        const next = new URLSearchParams(current);
                        next.set("conversation", conversation._id);
                        return next;
                      });
                    }}
                    className={`w-full rounded-[26px] border p-4 text-left transition ${
                      isActive ? "border-brand-400/40 bg-brand-500/15" : "border-white/10 bg-white/5 hover:bg-white/10"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-semibold text-white">{conversationTitle}</p>
                          {conversation.contextType === "repair" ? (
                            <span className="rounded-full bg-violet-500/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-violet-100">Repair</span>
                          ) : null}
                          {conversation.isGuest ? (
                            <span className="rounded-full bg-cyan-500/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-cyan-100">Guest booking</span>
                          ) : null}
                          {conversation.isEscalated ? (
                            <span className="rounded-full bg-amber-500/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-100">Escalated</span>
                          ) : null}
                        </div>
                        <p className="mt-1 truncate text-xs text-slate-400">{peerLabel}</p>
                      </div>
                      {conversation.unreadCount ? (
                        <span className="rounded-full bg-brand-500 px-2 py-1 text-[11px] font-semibold text-white">
                          {conversation.unreadCount}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-3 line-clamp-2 text-sm text-slate-300">{conversation.lastMessagePreview || "No messages yet."}</p>
                    <div className="mt-3 flex items-center justify-between gap-3 text-[11px] uppercase tracking-[0.2em] text-slate-500">
                      <span>{getStatusCopy(conversation.status)}</span>
                      <span>{formatMessageTime(conversation.lastMessageAt)}</span>
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="rounded-[26px] border border-dashed border-white/10 bg-white/5 px-4 py-8 text-center text-sm text-slate-400">
                No conversations yet.
              </div>
            )}
          </div>
        </div>

        <div className={`glass-panel rounded-[32px] p-5 shadow-ambient ${selectedConversationId ? "" : "hidden xl:block"}`}>
          {selectedConversationId ? (
            <button
              type="button"
              onClick={() => setSearchParams((current) => { const next = new URLSearchParams(current); next.delete("conversation"); return next; })}
              className="mb-4 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white xl:hidden"
            >
              ← Inbox
            </button>
          ) : null}
          {activeConversation ? (
            <>
              <div className="space-y-4 border-b border-white/10 pb-5">
                <div className="rounded-[24px] border border-white/10 bg-white/5 p-4">
                  <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Repair conversation</p>
                  <p className="mt-1.5 font-semibold text-white">
                    {activeConversation.repairRequest?.title || activeConversation.repairRequest?.requestNumber || activeConversation.subject || "Repair chat"}
                  </p>
                  <p className="mt-1 text-sm text-slate-400">
                    {user?.role === "admin"
                      ? `Customer: ${activeConversation.customer?.name || activeConversation.customer?.email || "Customer"}${activeConversation.isGuest ? " (guest booking)" : ""}`
                      : "FixHub Isabela repair shop"}
                  </p>
                  {user?.role === "admin" && activeConversation.repairRequest?.contactNumber ? (
                    <a
                      href={`tel:${activeConversation.repairRequest.contactNumber.replace(/[^+\d]/g, "")}`}
                      className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-emerald-300/25 bg-emerald-400/10 px-4 py-2 text-sm font-semibold text-emerald-100"
                    >
                      <Phone size={14} /> Call {activeConversation.repairRequest.contactNumber}
                    </a>
                  ) : null}
                  {contextActionTo ? (
                    <Link to={contextActionTo} className="mt-3 inline-flex rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-medium text-white transition hover:bg-white/10">
                      Open repair
                    </Link>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-slate-200">{getStatusCopy(activeConversation.status)}</span>
                  {activeConversation.isEscalated ? <span className="rounded-full bg-amber-500/10 px-3 py-1.5 text-amber-100">Escalated to admin</span> : null}
                  {activeConversation.isBlocked ? <span className="rounded-full bg-rose-500/10 px-3 py-1.5 text-rose-100">Blocked</span> : null}
                  {activeConversation.moderation?.unresolvedReportsCount ? (
                    <span className="rounded-full bg-fuchsia-500/10 px-3 py-1.5 text-fuchsia-100">
                      {activeConversation.moderation.unresolvedReportsCount} report(s)
                    </span>
                  ) : null}
                </div>

                {activeConversation.isEscalated || activeConversation.moderation?.reports?.length ? (
                  <div className="grid gap-3 lg:grid-cols-2">
                    {activeConversation.isEscalated ? (
                      <div className="rounded-2xl border border-amber-400/20 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
                        <p className="font-semibold text-white">Escalation reason</p>
                        <p className="mt-2 leading-6">
                          {activeConversation.escalation?.reason || "This conversation was escalated for admin review."}
                        </p>
                      </div>
                    ) : null}

                    {activeConversation.moderation?.reports?.length ? (
                      <div className="rounded-2xl border border-fuchsia-400/20 bg-fuchsia-500/10 px-4 py-3 text-sm text-fuchsia-100">
                        <p className="font-semibold text-white">Latest report</p>
                        <p className="mt-2 leading-6">
                          {(activeConversation.moderation.reports[activeConversation.moderation.reports.length - 1]?.reason || "Reported for review")}
                        </p>
                        {activeConversation.moderation.reports[activeConversation.moderation.reports.length - 1]?.message ? (
                          <p className="mt-2 text-xs leading-6 text-fuchsia-100/90">
                            {activeConversation.moderation.reports[activeConversation.moderation.reports.length - 1].message}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {activeTypingLabel ? (
                  <div className="rounded-2xl border border-cyan-400/20 bg-cyan-500/10 px-4 py-3 text-sm text-cyan-100">
                    {activeTypingLabel}
                  </div>
                ) : null}

                {activeConversation.isBlocked ? (
                  <div className="rounded-2xl border border-rose-400/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
                    This thread is blocked. Only admin can reopen it and non-admin replies are disabled.
                  </div>
                ) : null}
              </div>

              <div className="mt-5 flex min-h-[420px] flex-col">
                <div
                    ref={threadScrollRef}
                    onScroll={() => {
                      const node = threadScrollRef.current;
                      if (!node) return;
                      nearBottomRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 90;
                      if (nearBottomRef.current) setShowNewPill(false);
                    }}
                    className="fx-scroll relative flex-1 space-y-3 overflow-y-auto overscroll-contain rounded-[28px] border border-white/10 bg-slate-950/20 p-4"
                  >
                  {activeConversation.messages?.length ? (
                    activeConversation.messages.map((message) => {
                      const mine = message.senderRole === user?.role;

                      return (
                        <div key={message._id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                          <div className={`max-w-[85%] rounded-[24px] px-4 py-3 ${mine ? "bg-brand-500/20 text-white" : "bg-white/10 text-slate-100"}`}>
                            {message.attachments?.length ? (
                              <div className={message.text ? "mb-3" : ""}>
                                <ChatMessageAttachments attachments={message.attachments} />
                              </div>
                            ) : null}
                            {message.text ? <p className="leading-6">{message.text}</p> : null}
                            <p className={`mt-2 text-[11px] ${mine ? "text-brand-100/80" : "text-slate-400"}`}>
                              {message.sender?.storeName || message.sender?.name || message.senderRole} • {formatMessageTime(message.createdAt)}
                              {mine && message.deliveryStatus ? ` • ${message.deliveryStatus}` : ""}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="flex h-full min-h-[260px] flex-col items-center justify-center rounded-[24px] border border-dashed border-white/10 px-4 text-center text-sm text-slate-400">
                      <MessageSquare size={24} className="mb-3 text-slate-500" />
                      No messages yet in this conversation.
                    </div>
                  )}
                </div>

                {showNewPill ? (
                  <button
                    type="button"
                    onClick={() => {
                      const node = threadScrollRef.current;
                      if (node) node.scrollTo({ top: node.scrollHeight, behavior: "smooth" });
                      setShowNewPill(false);
                    }}
                    className="mx-auto mt-3 flex min-h-[40px] items-center gap-1.5 rounded-full bg-brand-500 px-4 py-2 text-xs font-bold text-white shadow-lg"
                  >
                    <ArrowDown size={14} /> New message
                  </button>
                ) : null}
                {error ? <div className="mt-4 rounded-2xl bg-rose-500/10 px-4 py-3 text-sm text-rose-100">{error}</div> : null}
                {actionMessage ? <div className="mt-4 rounded-2xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">{actionMessage}</div> : null}

                <div className="fx-slide-row mt-4">
                  {quickReplies.map((reply) => (
                    <button
                      key={reply}
                      type="button"
                      onClick={() => setDraft(reply)}
                      className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 transition hover:bg-white/10"
                    >
                      {reply}
                    </button>
                  ))}
                </div>

                <details className="fx-more mt-3 rounded-2xl border border-white/10 bg-white/5 px-3 py-1">
                  <summary className="text-xs text-slate-300">
                    More actions
                    <span className="fx-more-chevron" aria-hidden>▾</span>
                  </summary>
                <div className="flex flex-wrap gap-2 pb-3 pt-1">
                  <button
                    type="button"
                    disabled={actionPending === "escalate"}
                    onClick={async () => {
                      const reason = window.prompt("Reason for escalation", "Needs admin review");
                      if (reason === null) return;
                      setActionPending("escalate");
                      const result = await escalateConversation(activeConversation._id, reason);
                      setActionPending("");
                      if (result?.message) {
                        setActionMessage(result.message);
                      }
                    }}
                    className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-sm text-white transition hover:bg-white/10"
                  >
                    <ShieldAlert size={14} />
                    Escalate
                  </button>
                  <button
                    type="button"
                    disabled={actionPending === "report"}
                    onClick={async () => {
                      const reason = window.prompt("Report reason", "Suspicious behavior");
                      if (reason === null) return;
                      setActionPending("report");
                      const result = await reportConversation(activeConversation._id, { reason });
                      setActionPending("");
                      if (result?.message) {
                        setActionMessage(result.message);
                      }
                    }}
                    className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-sm text-white transition hover:bg-white/10"
                  >
                    <AlertTriangle size={14} />
                    Report
                  </button>
                  <button
                    type="button"
                    disabled={actionPending === "block"}
                    onClick={async () => {
                      const reason = window.prompt("Block reason", "Unsafe conversation");
                      if (reason === null) return;
                      setActionPending("block");
                      const result = await blockConversation(activeConversation._id, reason);
                      setActionPending("");
                      if (result?.message) {
                        setActionMessage(result.message);
                      }
                    }}
                    className="rounded-full border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-100"
                  >
                    Block
                  </button>
                  {user?.role === "admin" && activeConversation?.isBlocked ? (
                    <button
                      type="button"
                      onClick={async () => {
                        const result = await unblockConversation(activeConversation._id);
                        if (result?.message) {
                          setActionMessage(result.message);
                        }
                      }}
                      className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-100"
                    >
                      Unblock
                    </button>
                  ) : null}
                  {user?.role === "admin" ? (
                    <button
                      type="button"
                      onClick={async () => {
                        const reopen = activeConversation.status === "resolved";
                        const result = await resolveConversation(activeConversation._id, { reopen });
                        if (result?.message) {
                          setActionMessage(result.message);
                        }
                      }}
                      className="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-2 text-sm text-cyan-100"
                    >
                      {activeConversation.status === "resolved" ? "Reopen" : "Mark resolved"}
                    </button>
                  ) : null}
                </div>
                </details>

                <form
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const result = await sendMessage(draft, {
                      conversationId: activeConversation._id,
                      product: activeConversation.product,
                      order: activeConversation.order,
                      attachments: selectedFiles
                    });

                    if (!result?.error) {
                      setDraft("");
                      setSelectedFiles([]);

                      if (fileInputRef.current) {
                        fileInputRef.current.value = "";
                      }
                    }
                  }}
                  className="mt-4"
                >
                  <ChatPendingAttachments
                    files={selectedFiles}
                    onRemove={(index) => {
                      setSelectedFiles((current) => current.filter((_, currentIndex) => currentIndex !== index));
                    }}
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,video/*"
                    multiple
                    className="hidden"
                      onChange={(event) => {
                        const pickedFiles = Array.from(event.target.files || []);

                        if (!pickedFiles.length) {
                          return;
                        }

                        appendFiles(pickedFiles);
                        event.target.value = "";
                      }}
                    />
                    <div className="flex items-center gap-3">
                      {nativeMediaEnabled ? (
                        <>
                          <button
                            type="button"
                            onClick={handleCaptureImage}
                            className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-100 transition hover:bg-white/10"
                            title="Take photo"
                            aria-label="Take photo"
                          >
                            <Camera size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={handlePickImage}
                            className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-100 transition hover:bg-white/10"
                            title="Choose from gallery"
                            aria-label="Choose from gallery"
                          >
                            <ImagePlus size={16} />
                          </button>
                        </>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                      className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-100 transition hover:bg-white/10"
                      title="Attach image or video"
                      aria-label="Attach image or video"
                    >
                      <Paperclip size={16} />
                    </button>
                    <input
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      placeholder={activeConversation?.isBlocked && user?.role !== "admin" ? "Conversation is blocked" : "Reply to this conversation..."}
                      disabled={activeConversation?.isBlocked && user?.role !== "admin"}
                      className="h-12 flex-1 rounded-full border border-white/10 bg-slate-950/40 px-4 text-sm text-white outline-none placeholder:text-slate-500 disabled:cursor-not-allowed disabled:opacity-50"
                    />
                    <button
                      type="submit"
                      disabled={sending || (activeConversation?.isBlocked && user?.role !== "admin")}
                      className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-brand-500 px-5 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {sending ? <LoaderCircle size={16} className="animate-spin" /> : <Send size={15} />}
                      Send
                    </button>
                  </div>
                  <p className="mt-2 px-1 text-xs text-slate-500">You can send text, screenshots, images, and short videos here.</p>
                </form>
              </div>
            </>
          ) : (
            <div className="flex min-h-[520px] flex-col items-center justify-center rounded-[28px] border border-dashed border-white/10 bg-white/5 px-6 text-center text-slate-400">
              <Inbox size={28} className="mb-4 text-slate-500" />
              <p className="text-lg font-semibold text-white">Pick a conversation</p>
              <p className="mt-2 max-w-md text-sm leading-7">
                Once a customer sends the first message, the full thread appears here with the repair request and reply history.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
