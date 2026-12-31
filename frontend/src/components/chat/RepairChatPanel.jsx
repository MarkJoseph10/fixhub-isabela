import { ArrowDown, ImagePlus, LoaderCircle, MessageSquare, RotateCcw, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ChatMessageAttachments from "../common/ChatMessageAttachments";
import ChatPendingAttachments from "../common/ChatPendingAttachments";
import { compressImageFiles } from "../../utils/imageCompress";

function formatMessageTime(value) {
  if (!value) return "Just now";
  return new Date(value).toLocaleString("en-PH", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

// One chat thread UI for guest track page, repair Messages tab, and
// any repair-linked chat: smooth auto-scroll to the latest message,
// a "new message" pill when scrolled up reading history, picture
// sending with preview, and a retry that keeps the failed draft.
export default function RepairChatPanel({
  messages = [],
  mineRole = "customer",
  loading = false,
  error = "",
  sending = false,
  onSend,
  onRetryLoad,
  emptyText = "No messages yet. Send the first message below.",
  placeholder = "Type your message...",
  quickReplies = [],
  heightClass = "h-[380px]"
}) {
  const [draft, setDraft] = useState("");
  const [files, setFiles] = useState([]);
  const [sendError, setSendError] = useState("");
  const [failedPayload, setFailedPayload] = useState(null);
  const [showNewPill, setShowNewPill] = useState(false);
  const scrollRef = useRef(null);
  const fileInputRef = useRef(null);
  const nearBottomRef = useRef(true);
  const lastCountRef = useRef(0);

  const scrollToLatest = (behavior = "smooth") => {
    const node = scrollRef.current;
    if (!node) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.scrollTo({ top: node.scrollHeight, behavior: reduced ? "auto" : behavior });
    setShowNewPill(false);
  };

  useEffect(() => {
    const count = messages.length;
    if (count > lastCountRef.current) {
      if (nearBottomRef.current || lastCountRef.current === 0) {
        requestAnimationFrame(() => scrollToLatest(lastCountRef.current === 0 ? "auto" : "smooth"));
      } else {
        setShowNewPill(true);
      }
    }
    lastCountRef.current = count;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length]);

  function handleScroll() {
    const node = scrollRef.current;
    if (!node) return;
    nearBottomRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 90;
    if (nearBottomRef.current) setShowNewPill(false);
  }

  async function submit(payload) {
    setSendError("");
    const result = await onSend(payload.text, payload.files);
    if (result?.error) {
      setSendError(result.error);
      setFailedPayload(payload);
      return false;
    }
    setFailedPayload(null);
    setDraft("");
    setFiles([]);
    nearBottomRef.current = true;
    requestAnimationFrame(() => scrollToLatest());
    return true;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const text = draft.trim();
    if (!text && !files.length) return;
    const prepared = await compressImageFiles(files);
    await submit({ text, files: prepared });
  }

  return (
    <div className="relative">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className={`fx-scroll ${heightClass} space-y-3 overflow-y-auto overscroll-contain rounded-[24px] border border-white/10 bg-slate-950/20 p-3 sm:p-4`}
        aria-live="polite"
        aria-label="Chat messages"
      >
        {loading && !messages.length ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-slate-400">
            <LoaderCircle size={20} className="animate-spin" /> Loading chat...
          </div>
        ) : error && !messages.length ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
            <p className="text-sm text-rose-100">{error}</p>
            {onRetryLoad ? (
              <button
                type="button"
                onClick={onRetryLoad}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-white"
              >
                <RotateCcw size={14} /> Try again
              </button>
            ) : null}
          </div>
        ) : messages.length ? (
          messages.map((message) => {
            const mine = message.senderRole === mineRole;
            return (
              <div key={message._id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[86%] rounded-[22px] px-3.5 py-2.5 sm:max-w-[75%] ${mine ? "bg-brand-500/25 text-white" : "bg-white/10 text-slate-100"}`}>
                  {message.attachments?.length ? (
                    <div className={message.text ? "mb-2" : ""}>
                      <ChatMessageAttachments attachments={message.attachments} />
                    </div>
                  ) : null}
                  {message.text ? <p className="whitespace-pre-wrap break-words text-sm leading-6">{message.text}</p> : null}
                  <p className={`mt-1.5 text-[11px] ${mine ? "text-brand-100/80" : "text-slate-400"}`}>
                    {message.sender?.name || (message.senderRole === "admin" ? "FixHub" : "Customer")}
                    {" • "}
                    {formatMessageTime(message.createdAt)}
                    {mine && message.deliveryStatus ? ` • ${message.deliveryStatus}` : ""}
                  </p>
                </div>
              </div>
            );
          })
        ) : (
          <div className="flex h-full flex-col items-center justify-center px-4 text-center text-sm text-slate-400">
            <MessageSquare size={24} className="mb-2 text-slate-500" />
            {emptyText}
          </div>
        )}
      </div>

      {showNewPill ? (
        <button
          type="button"
          onClick={() => scrollToLatest()}
          className="absolute bottom-24 left-1/2 inline-flex min-h-[40px] -translate-x-1/2 items-center gap-1.5 rounded-full bg-brand-500 px-4 py-2 text-xs font-bold text-white shadow-lg"
        >
          <ArrowDown size={14} /> New message
        </button>
      ) : null}

      {sendError ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-rose-500/10 px-4 py-3 text-sm text-rose-100" role="alert">
          <span>{sendError}</span>
          {failedPayload ? (
            <button
              type="button"
              disabled={sending}
              onClick={() => submit(failedPayload)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-rose-200/30 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
            >
              <RotateCcw size={13} /> Send again
            </button>
          ) : null}
        </div>
      ) : null}

      {quickReplies.length ? (
        <div className="fx-scroll-x mt-3 flex gap-2 overflow-x-auto pb-1">
          {quickReplies.map((reply) => (
            <button
              key={reply}
              type="button"
              onClick={() => setDraft(reply)}
              className="min-h-[40px] shrink-0 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 transition hover:bg-white/10"
            >
              {reply}
            </button>
          ))}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="mt-3">
        <ChatPendingAttachments
          files={files}
          onRemove={(index) => setFiles((current) => current.filter((_, i) => i !== index))}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*"
          multiple
          className="hidden"
          onChange={(event) => {
            const picked = Array.from(event.target.files || []);
            setFiles((current) => [...current, ...picked].slice(0, 4));
            event.target.value = "";
          }}
        />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-100 transition hover:bg-white/10"
            title="Send a picture"
            aria-label="Send a picture"
          >
            <ImagePlus size={17} />
          </button>
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={placeholder}
            maxLength={2000}
            className="h-12 min-w-0 flex-1 rounded-full border border-white/10 bg-slate-950/40 px-4 text-sm text-white outline-none placeholder:text-slate-500 focus:border-brand-500/60"
          />
          <button
            type="submit"
            disabled={sending || (!draft.trim() && !files.length)}
            className="inline-flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-full bg-brand-500 px-4 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50 sm:px-5"
          >
            {sending ? <LoaderCircle size={16} className="animate-spin" /> : <Send size={15} />}
            <span className="hidden sm:inline">Send</span>
          </button>
        </div>
        <p className="mt-1.5 px-1 text-[11px] text-slate-500">You can send text and pictures of your unit here.</p>
      </form>
    </div>
  );
}
