import { Capacitor } from "@capacitor/core";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowDown, ArrowLeft, Bell, Camera, Check, CheckCheck, ChevronRight, ImagePlus, Inbox, LoaderCircle, Mail, MessageSquare, MoreHorizontal, Phone, Search, Send, ShieldAlert, Video, Wrench } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import api from "../../api/client";
import ChatMessageAttachments from "../../components/common/ChatMessageAttachments";
import ChatPendingAttachments from "../../components/common/ChatPendingAttachments";
import { useAuth } from "../../context/AuthContext";
import { useChat } from "../../context/ChatContext";
import { useNotifications } from "../../context/NotificationContext";
import { captureImageFile, isNativeMediaAvailable, pickImageFile } from "../../utils/nativeMedia";
import { ChatAvatar, TypingBubble, formatBubbleTime, formatChatListTime, groupMessagesByDay } from "../../components/chat/chatUi";
import useVisualViewportHeight from "../../components/chat/useVisualViewportHeight";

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
  { key: "needsReply", label: "New booking" }
];

const MORE_FILTER_OPTIONS = [
  { key: "repair", label: "Repair chat" },
  { key: "attachments", label: "With picture" },
  { key: "escalated", label: "Escalated" },
  { key: "reported", label: "Reported" },
  { key: "blocked", label: "Blocked" },
  { key: "resolved", label: "Resolved" }
];

function peerOf(conversation, user) {
  if (user?.role === "admin") {
    return {
      name: conversation.customer?.name || conversation.customer?.email || "Customer",
      avatar: conversation.customer?.avatar || "",
      online: Boolean(conversation.customer?.presence?.isOnline),
      presenceLabel:
        conversation.contextType === "contact"
          ? ["Contact form", conversation.contactReference, conversation.customer?.email, conversation.guestContact].filter(Boolean).join(" · ")
          : conversation.isGuest
            ? "Guest booking"
            : conversation.customer?.presence?.label || ""
    };
  }
  return {
    name: "FixHub Isabela",
    avatar: conversation.seller?.avatar || "",
    online: Boolean(conversation.seller?.presence?.isOnline),
    presenceLabel: conversation.seller?.presence?.label || "Repair shop"
  };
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

// Inbox (/messages, /admin/messages) and the chat thread as its own
// full-screen page (/messages/:id, /admin/messages/:id) — MJ Jan 1:
// "full screen mo na yang chat sa page hindi yung naka head lang
// dapat may sariling page yan". The thread route renders outside the
// store/admin layouts, so no page title, head card, navbar, or bottom
// nav eats space: sticky chat header, scrolling messages, sticky
// composer above the safe area / keyboard. Desktop keeps two panes
// (inbox + thread) at full viewport height. Old deep links with
// ?conversation=<id> redirect to the thread page.
export default function MessagesPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const routeParams = useParams();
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
  const [searchParams] = useSearchParams();
  const [draft, setDraft] = useState("");
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [searchValue, setSearchValue] = useState("");
  const [filterKey, setFilterKey] = useState("all");
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [actionMessage, setActionMessage] = useState("");
  const [actionPending, setActionPending] = useState("");
  const [updatingAlertPrefs, setUpdatingAlertPrefs] = useState(false);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const videoInputRef = useRef(null);
  const threadScrollRef = useRef(null);
  const nearBottomRef = useRef(true);
  const lastMessageCountRef = useRef(0);
  const [showNewPill, setShowNewPill] = useState(false);
  const nativeMediaEnabled = Capacitor.isNativePlatform() && isNativeMediaAvailable();

  const copy = useMemo(() => getPageCopy(user, location.pathname), [location.pathname, user]);
  const isAdminRoute = location.pathname.startsWith("/admin");
  const isTechnicianRoute = location.pathname.startsWith("/technician");
  const inboxBase = isAdminRoute ? "/admin/messages" : isTechnicianRoute ? "/technician/messages" : "/messages";
  const selectedConversationId = routeParams.conversationId || "";
  const isThreadPage = Boolean(selectedConversationId);
  const legacyConversationId = searchParams.get("conversation") || "";
  useVisualViewportHeight(isThreadPage);
  const incomingOrderId = searchParams.get("orderId") || "";
  const incomingRepairId = searchParams.get("repairId") || "";
  const quickReplies = useMemo(() => getQuickReplies(user), [user]);
  const activeTypingLabel = activeConversation?.typingParticipants?.[0]?.label || "";
  const contextActionTo = activeConversation?.contextType === "repair"
    ? location.pathname.startsWith("/admin")
      ? `/admin/repairs/${activeConversation.repairRequest?._id || ""}/messages`
      : location.pathname.startsWith("/technician")
        ? `/technician/jobs/${activeConversation.repairRequest?._id || ""}`
        : `/repairs?repair=${activeConversation.repairRequest?._id || ""}`
    : "";

  useEffect(() => {
    const timer = window.setTimeout(() => {
      refreshConversations(buildConversationQuery(filterKey, searchValue, incomingOrderId, incomingRepairId)).catch(() => {});
    }, 220);

    return () => window.clearTimeout(timer);
  }, [filterKey, incomingOrderId, incomingRepairId, refreshConversations, searchValue]);

  // Preserve old deep links (notifications, push, contact form):
  // /admin/messages?conversation=<id> lands on the thread page.
  useEffect(() => {
    if (!isThreadPage && legacyConversationId) {
      const next = new URLSearchParams(searchParams);
      next.delete("conversation");
      const query = next.toString();
      navigate(`${inboxBase}/${legacyConversationId}${query ? `?${query}` : ""}`, { replace: true });
    }
  }, [inboxBase, isThreadPage, legacyConversationId, navigate, searchParams]);

  useEffect(() => {
    if (selectedConversationId && activeConversation?._id !== selectedConversationId) {
      loadConversation(selectedConversationId).catch(() => {});
    }
  }, [activeConversation?._id, loadConversation, selectedConversationId]);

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
      // Capture before the ref is updated below: reading it inside
      // the rAF always saw the new count, so the first jump animated
      // smoothly through the whole history and fought the user's
      // swipe (hindi nag-i-scroll feel, Jan 1, 2027). "instant", not
      // "auto": auto follows CSS scroll-behavior.
      const wasInitial = lastMessageCountRef.current === 0;
      if (nearBottomRef.current || wasInitial) {
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        requestAnimationFrame(() => node.scrollTo({
          top: node.scrollHeight,
          behavior: reduced || wasInitial ? "instant" : "smooth"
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

  const isAdmin = user?.role === "admin";
  const activePeer = activeConversation ? peerOf(activeConversation, user) : null;
  const unreadTotal = conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
  const blockedForMe = activeConversation?.isBlocked && !isAdmin;
  const canSend = Boolean(draft.trim() || selectedFiles.length) && !sending && !blockedForMe;

  async function handleSend(event) {
    event.preventDefault();
    if (!canSend || !activeConversation) return;
    const result = await sendMessage(draft, {
      conversationId: activeConversation._id,
      product: activeConversation.product,
      order: activeConversation.order,
      attachments: selectedFiles
    });
    if (!result?.error) {
      setDraft("");
      setSelectedFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function moderationButton(label, icon, onClick, danger = false) {
    return (
      <button
        key={label}
        type="button"
        onClick={onClick}
        className={`fx-chat-quick inline-flex items-center gap-1.5 ${danger ? "!text-rose-200" : ""}`}
      >
        {icon}
        {label}
      </button>
    );
  }

  function openThread(conversationId) {
    const next = new URLSearchParams(searchParams);
    next.delete("conversation");
    const query = next.toString();
    navigate(`${inboxBase}/${conversationId}${query ? `?${query}` : ""}`);
  }

  function backToInbox() {
    const next = new URLSearchParams(searchParams);
    next.delete("conversation");
    const query = next.toString();
    navigate(`${inboxBase}${query ? `?${query}` : ""}`);
  }

  const threadReady = isThreadPage && activeConversation?._id === selectedConversationId;

  return (
    <section
      className={isThreadPage ? "fx-chat-page" : isAdmin || isAdminRoute ? "pb-4" : "page-shell py-4 sm:py-8"}
      aria-label={isThreadPage ? "Chat conversation" : undefined}
    >
      {!isThreadPage ? (
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="fx-eyebrow">{copy.eyebrow}</p>
          <h1 className="mt-1 flex items-center gap-2.5 text-2xl font-black tracking-tight sm:text-3xl" style={{ color: "var(--fx-text)" }}>
            {copy.title}
            {unreadTotal ? <span className="fx-chat-badge">{unreadTotal}</span> : null}
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-6" style={{ color: "var(--fx-dim)" }}>{copy.description}</p>
        </div>
        <details className="relative">
          <summary className="fx-chat-quick inline-flex cursor-pointer list-none items-center gap-1.5">
            <Bell size={14} /> Alerts
            <span
              className="ml-1 inline-block h-2 w-2 rounded-full"
              style={{ background: realtimeConnected ? "#22c55e" : "#f59e0b" }}
              aria-label={realtimeConnected ? "Realtime live" : "Realtime reconnecting"}
            />
          </summary>
          <div className="fx-card absolute right-0 z-20 mt-2 w-72 space-y-2 rounded-3xl p-3">
            <p className="px-1 text-xs" style={{ color: "var(--fx-dim)" }}>
              {realtimeConnected ? "Realtime is live. New messages appear right away." : "Realtime is reconnecting. Messages still refresh on their own."}
            </p>
            <button
              type="button"
              onClick={() => (browserAlertsEnabled ? disableBrowserAlerts() : enableBrowserAlerts().catch(() => {}))}
              className="fx-chat-quick flex w-full items-center gap-2"
            >
              <Bell size={14} />
              {browserAlertsEnabled ? "Browser alerts on" : browserAlertPermission === "unsupported" ? "Browser alerts unavailable" : "Enable browser alerts"}
            </button>
            <button
              type="button"
              disabled={updatingAlertPrefs || !user}
              onClick={async () => {
                if (!user) return;
                setUpdatingAlertPrefs(true);
                try {
                  const nextEnabled = user.chatPreferences?.emailAlertsEnabled === false;
                  const { data } = await api.patch("/users/me/chat-preferences", { emailAlertsEnabled: nextEnabled });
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
              className="fx-chat-quick flex w-full items-center gap-2 disabled:opacity-60"
            >
              <Mail size={14} />
              {user?.chatPreferences?.emailAlertsEnabled === false ? "Email alerts off" : "Email alerts on"}
            </button>
          </div>
        </details>
      </div>
      ) : null}

      <div className={isThreadPage
        ? "grid h-full min-h-0 xl:grid-cols-[380px_minmax(0,1fr)]"
        : "fx-chat-shell fx-chat-shell-inbox grid xl:grid-cols-[380px_minmax(0,1fr)]"}>
        {/* Inbox */}
        <div className={`fx-chat-inbox min-h-0 flex-col xl:border-r ${isThreadPage ? "hidden xl:flex" : "flex"}`} style={{ borderColor: "var(--fx-line)" }}>
          <div className="space-y-3 px-4 pb-3 pt-4">
            <label className="fx-chat-search">
              <Search size={16} />
              <input
                value={searchValue}
                onChange={(event) => setSearchValue(event.target.value)}
                placeholder="Search name, unit, or message"
                aria-label="Search conversations"
              />
              {loadingConversations ? <LoaderCircle size={15} className="animate-spin" /> : null}
            </label>
            <div className="fx-slide-row">
              {FILTER_OPTIONS.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={filterKey === option.key}
                  onClick={() => setFilterKey(option.key)}
                  className={`fx-chat-filter ${filterKey === option.key ? "is-active" : ""}`}
                >
                  {option.label}
                  {option.key === "unread" && unreadTotal ? ` (${unreadTotal})` : ""}
                </button>
              ))}
              {/* Not a dropdown: an absolute menu inside the overflow-x
                  slide row is clipped and unreachable on phone. More
                  expands a second slide row below instead. */}
              <button
                type="button"
                aria-expanded={showMoreFilters}
                onClick={() => setShowMoreFilters((current) => !current)}
                className={`fx-chat-filter inline-flex items-center gap-1 ${MORE_FILTER_OPTIONS.some((o) => o.key === filterKey) ? "is-active" : ""}`}
              >
                More <ChevronRight size={13} style={{ transform: showMoreFilters ? "rotate(90deg)" : "none" }} />
              </button>
            </div>
            {showMoreFilters ? (
              <div className="fx-slide-row">
                {MORE_FILTER_OPTIONS.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    aria-pressed={filterKey === option.key}
                    onClick={() => setFilterKey(option.key)}
                    className={`fx-chat-filter ${filterKey === option.key ? "is-active" : ""}`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="fx-scroll flex-1 space-y-1 overflow-y-auto px-2.5 pb-3">
            {loadingConversations && !conversations.length ? (
              <div className="space-y-2 px-1 pt-1" aria-label="Loading conversations">
                {[0, 1, 2, 3].map((i) => <div key={i} className="fx-chat-skeleton h-[76px]" />)}
              </div>
            ) : conversations.length ? (
              conversations.map((conversation) => {
                const isActive = selectedConversationId === conversation._id;
                const peer = peerOf(conversation, user);
                const unit = conversation.repairRequest?.title || conversation.repairRequest?.requestNumber || conversation.subject || "Repair conversation";
                const needsReply = conversation.status === "waiting_seller" || conversation.status === "waiting_admin" || conversation.status === "waiting_technician";
                return (
                  <button
                    key={conversation._id}
                    type="button"
                    onClick={() => openThread(conversation._id)}
                    className={`fx-chat-row fx-cv-sm ${isActive ? "is-active" : ""} ${conversation.unreadCount ? "is-unread" : ""}`}
                    aria-current={isActive ? "true" : undefined}
                  >
                    <ChatAvatar name={peer.name} avatar={peer.avatar} online={peer.online} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="fx-chat-name truncate text-[15px]">{peer.name}</span>
                        <span className="fx-chat-time">{formatChatListTime(conversation.lastMessageAt)}</span>
                      </span>
                      <span className="fx-chat-sub mt-0.5 flex items-center gap-1 truncate text-xs">
                        <Wrench size={11} className="shrink-0" />
                        <span className="truncate">{unit}</span>
                        {conversation.isGuest ? <span className="shrink-0 rounded-full px-1.5 py-px text-[10px] font-bold" style={{ background: "var(--fx-accsoft)", color: "var(--fx-acctext)" }}>Guest</span> : null}
                        {conversation.isEscalated ? <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-px text-[10px] font-bold text-amber-200">Escalated</span> : null}
                      </span>
                      <span className="mt-1 flex items-center justify-between gap-2">
                        <span className="fx-chat-preview line-clamp-1 min-w-0 text-sm">
                          {conversation.lastMessagePreview || "No messages yet. Say hello."}
                        </span>
                        {conversation.unreadCount ? (
                          <span className="fx-chat-badge shrink-0">{conversation.unreadCount > 99 ? "99+" : conversation.unreadCount}</span>
                        ) : needsReply && isAdmin ? (
                          <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200">Needs reply</span>
                        ) : null}
                      </span>
                    </span>
                  </button>
                );
              })
            ) : (
              <div className="flex flex-col items-center px-6 py-14 text-center">
                <span className="fx-chat-avatar"><Inbox size={20} /></span>
                <p className="mt-3 font-bold" style={{ color: "var(--fx-text)" }}>
                  {searchValue || filterKey !== "all" ? "No chats match" : "No conversations yet"}
                </p>
                <p className="mt-1 max-w-xs text-sm leading-6" style={{ color: "var(--fx-dim)" }}>
                  {searchValue || filterKey !== "all"
                    ? "Try another search or filter."
                    : isAdmin
                      ? "Customer repair chats will appear here, newest first."
                      : "Book a repair and your chat with FixHub will appear here."}
                </p>
                {searchValue || filterKey !== "all" ? (
                  <button type="button" className="fx-chat-quick mt-4" onClick={() => { setSearchValue(""); setFilterKey("all"); }}>
                    Show all chats
                  </button>
                ) : null}
              </div>
            )}
          </div>
        </div>

        {/* Thread */}
        <div className={`fx-chat-thread min-h-0 min-w-0 flex-col ${isThreadPage ? "flex" : "hidden xl:flex"}`}>
          {threadReady ? (
            <>
              <div className="fx-chat-head">
                <button
                  type="button"
                  aria-label="Back to inbox"
                  onClick={backToInbox}
                  className="fx-chat-iconbtn"
                >
                  <ArrowLeft size={18} />
                </button>
                <ChatAvatar name={activePeer.name} avatar={activePeer.avatar} online={activePeer.online} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold leading-tight" style={{ color: "var(--fx-text)" }}>{activePeer.name}</p>
                  <p className="truncate text-xs" style={{ color: "var(--fx-dim)" }}>
                    {activeTypingLabel
                      ? activeTypingLabel
                      : [activeConversation.repairRequest?.title || activeConversation.repairRequest?.requestNumber, activePeer.presenceLabel, getStatusCopy(activeConversation.status)]
                          .filter(Boolean)
                          .join(" · ")}
                  </p>
                </div>
                {isAdmin && activeConversation.repairRequest?.contactNumber ? (
                  <a
                    href={`tel:${activeConversation.repairRequest.contactNumber.replace(/[^+\d]/g, "")}`}
                    className="fx-chat-iconbtn"
                    title={`Call ${activeConversation.repairRequest.contactNumber}`}
                    aria-label={`Call ${activeConversation.repairRequest.contactNumber}`}
                  >
                    <Phone size={17} />
                  </a>
                ) : null}
                <details className="relative">
                  <summary className="fx-chat-iconbtn cursor-pointer list-none" aria-label="More actions">
                    <MoreHorizontal size={18} />
                  </summary>
                  <div className="fx-card absolute right-0 z-20 mt-2 flex w-56 flex-wrap gap-1.5 rounded-3xl p-2.5">
                    {contextActionTo ? (
                      <Link to={contextActionTo} className="fx-chat-quick inline-flex items-center gap-1.5">
                        <Wrench size={13} /> Open repair
                      </Link>
                    ) : null}
                    {moderationButton("Escalate", <ShieldAlert size={13} />, async () => {
                      const reason = window.prompt("Reason for escalation", "Needs admin review");
                      if (reason === null) return;
                      setActionPending("escalate");
                      const result = await escalateConversation(activeConversation._id, reason);
                      setActionPending("");
                      if (result?.message) setActionMessage(result.message);
                    })}
                    {moderationButton("Report", <AlertTriangle size={13} />, async () => {
                      const reason = window.prompt("Report reason", "Suspicious behavior");
                      if (reason === null) return;
                      setActionPending("report");
                      const result = await reportConversation(activeConversation._id, { reason });
                      setActionPending("");
                      if (result?.message) setActionMessage(result.message);
                    })}
                    {moderationButton("Block", null, async () => {
                      const reason = window.prompt("Block reason", "Unsafe conversation");
                      if (reason === null) return;
                      setActionPending("block");
                      const result = await blockConversation(activeConversation._id, reason);
                      setActionPending("");
                      if (result?.message) setActionMessage(result.message);
                    }, true)}
                    {isAdmin && activeConversation.isBlocked
                      ? moderationButton("Unblock", null, async () => {
                          const result = await unblockConversation(activeConversation._id);
                          if (result?.message) setActionMessage(result.message);
                        })
                      : null}
                    {isAdmin
                      ? moderationButton(activeConversation.status === "resolved" ? "Reopen" : "Mark resolved", null, async () => {
                          const result = await resolveConversation(activeConversation._id, { reopen: activeConversation.status === "resolved" });
                          if (result?.message) setActionMessage(result.message);
                        })
                      : null}
                    {actionPending ? <span className="px-1 text-xs" style={{ color: "var(--fx-dim)" }}>Working...</span> : null}
                  </div>
                </details>
              </div>

              {activeConversation.isEscalated || activeConversation.moderation?.reports?.length || activeConversation.isBlocked ? (
                <div className="shrink-0 space-y-2 px-4 pt-3">
                  {activeConversation.isEscalated ? (
                    <p className="rounded-2xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-sm text-amber-100">
                      Escalated: {activeConversation.escalation?.reason || "This conversation was escalated for admin review."}
                    </p>
                  ) : null}
                  {activeConversation.moderation?.reports?.length ? (
                    <p className="rounded-2xl border border-fuchsia-400/25 bg-fuchsia-500/10 px-3.5 py-2.5 text-sm text-fuchsia-100">
                      Latest report: {activeConversation.moderation.reports[activeConversation.moderation.reports.length - 1]?.reason || "Reported for review"}
                    </p>
                  ) : null}
                  {activeConversation.isBlocked ? (
                    <p className="rounded-2xl border border-rose-400/25 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-100">
                      This thread is blocked. Only admin can reopen it.
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div
                ref={threadScrollRef}
                onScroll={() => {
                  const node = threadScrollRef.current;
                  if (!node) return;
                  nearBottomRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 90;
                  if (nearBottomRef.current) setShowNewPill(false);
                }}
                className="fx-scroll fx-chat-scroll relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-4"
                aria-live="polite"
                aria-label="Chat messages"
              >
                {activeConversation.messages?.length ? (
                  groupMessagesByDay(activeConversation.messages).map((group) => (
                    <div key={group.key}>
                      <div className="fx-chat-date"><span>{group.label}</span></div>
                      <div className="space-y-1.5">
                        {group.messages.map((message, index) => {
                          const mine = message.senderRole === user?.role;
                          const previous = group.messages[index - 1];
                          const showAvatar = !mine && (!previous || previous.senderRole === user?.role);
                          return (
                            <div key={message._id} className={`flex items-end gap-2 ${mine ? "justify-end" : "justify-start"}`}>
                              {!mine ? (
                                showAvatar
                                  ? <ChatAvatar name={activePeer.name} avatar={activePeer.avatar} small />
                                  : <span className="w-9 shrink-0" aria-hidden />
                              ) : null}
                              <div className={`fx-chat-bubble ${mine ? "mine" : "theirs"}`}>
                                {message.attachments?.length ? (
                                  <div className={message.text ? "mb-2" : ""}>
                                    <ChatMessageAttachments attachments={message.attachments} />
                                  </div>
                                ) : null}
                                {message.text ? <p className="whitespace-pre-wrap">{message.text}</p> : null}
                                <p className="fx-chat-meta">
                                  {formatBubbleTime(message.createdAt)}
                                  {mine ? (
                                    message.deliveryStatus === "read" || message.readAt
                                      ? <CheckCheck size={13} className="ml-1 inline" aria-label="Read" />
                                      : <Check size={13} className="ml-1 inline" aria-label="Sent" />
                                  ) : null}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="flex h-full min-h-[240px] flex-col items-center justify-center px-6 text-center">
                    <span className="fx-chat-avatar"><MessageSquare size={20} /></span>
                    <p className="mt-3 font-bold" style={{ color: "var(--fx-text)" }}>Start the conversation</p>
                    <p className="mt-1 max-w-sm text-sm leading-6" style={{ color: "var(--fx-dim)" }}>
                      {isAdmin ? "Message the customer here. They see it in their messages and track page." : "Ask FixHub about your repair, or send a picture of the problem."}
                    </p>
                  </div>
                )}
                {activeTypingLabel ? (
                  <div className="mt-2"><TypingBubble label={activeTypingLabel} /></div>
                ) : null}
              </div>

              {showNewPill ? (
                <button
                  type="button"
                  onClick={() => {
                    const node = threadScrollRef.current;
                    if (node) node.scrollTo({ top: node.scrollHeight, behavior: "smooth" });
                    setShowNewPill(false);
                  }}
                  className="mx-auto mb-2 flex min-h-[40px] items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white shadow-lg"
                  style={{ background: "linear-gradient(120deg, var(--fx-acc1), var(--fx-acc2))" }}
                >
                  <ArrowDown size={14} /> New message
                </button>
              ) : null}
              {error ? <p className="mx-4 mb-2 rounded-2xl bg-rose-500/10 px-4 py-2.5 text-sm text-rose-100" role="alert">{error}</p> : null}
              {actionMessage ? <p className="mx-4 mb-2 rounded-2xl bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-100" role="status">{actionMessage}</p> : null}

              <div className="fx-slide-row shrink-0 px-3 pb-1 pt-1">
                {quickReplies.map((reply) => (
                  <button key={reply} type="button" onClick={() => setDraft(reply)} className="fx-chat-quick">
                    {reply}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSend} className="fx-chat-composer shrink-0">
                <ChatPendingAttachments
                  files={selectedFiles}
                  onRemove={(index) => setSelectedFiles((current) => current.filter((_, i) => i !== index))}
                />
                <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden"
                  onChange={(event) => { appendFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
                <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden"
                  onChange={(event) => { appendFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
                <input ref={videoInputRef} type="file" accept="video/*" multiple className="hidden"
                  onChange={(event) => { appendFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    onClick={() => (nativeMediaEnabled ? handlePickImage() : fileInputRef.current?.click())}
                    className="fx-chat-iconbtn"
                    title="Add picture"
                    aria-label="Add picture"
                  >
                    <ImagePlus size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => (nativeMediaEnabled ? handleCaptureImage() : cameraInputRef.current?.click())}
                    className="fx-chat-iconbtn"
                    title="Take photo"
                    aria-label="Take photo"
                  >
                    <Camera size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => videoInputRef.current?.click()}
                    className="fx-chat-iconbtn"
                    title="Add video"
                    aria-label="Add video"
                  >
                    <Video size={18} />
                  </button>
                  <textarea
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onFocus={() => {
                      // Keyboard opening must not hide the latest
                      // message or the composer.
                      window.setTimeout(() => {
                        const node = threadScrollRef.current;
                        if (node && nearBottomRef.current) node.scrollTo({ top: node.scrollHeight });
                      }, 300);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        if (canSend) handleSend(event);
                      }
                    }}
                    placeholder={blockedForMe ? "Blocked" : isAdmin ? "Reply..." : "Message..."}
                    disabled={blockedForMe}
                    rows={1}
                    maxLength={2000}
                    className="fx-chat-input disabled:opacity-50"
                    aria-label="Message"
                  />
                  <button type="submit" disabled={!canSend} className="fx-chat-send" aria-label="Send message">
                    {sending ? <LoaderCircle size={18} className="animate-spin" /> : <Send size={17} />}
                  </button>
                </div>
              </form>
            </>
          ) : isThreadPage ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="fx-chat-head">
                <button type="button" aria-label="Back to inbox" onClick={backToInbox} className="fx-chat-iconbtn">
                  <ArrowLeft size={18} />
                </button>
                <p className="font-bold" style={{ color: "var(--fx-text)" }}>Chat</p>
              </div>
              <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
                {error ? (
                  <>
                    <p className="max-w-sm text-sm leading-6 text-rose-200" role="alert">{error}</p>
                    <button type="button" onClick={backToInbox} className="fx-chat-quick mt-4">Back to inbox</button>
                  </>
                ) : (
                  <>
                    <LoaderCircle size={22} className="animate-spin" style={{ color: "var(--fx-dim)" }} />
                    <p className="mt-3 text-sm" style={{ color: "var(--fx-dim)" }}>Loading chat...</p>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
              <span className="fx-chat-avatar"><MessageSquare size={20} /></span>
              <p className="mt-3 text-lg font-bold" style={{ color: "var(--fx-text)" }}>Pick a conversation</p>
              <p className="mt-1 max-w-md text-sm leading-6" style={{ color: "var(--fx-dim)" }}>
                Choose a chat on the left. It opens as its own full-screen page with the reply box at the bottom.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
