import { ArrowDown, Camera, Check, CheckCheck, ImagePlus, LoaderCircle, MessageSquare, RotateCcw, Send, Video } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ChatMessageAttachments from "../common/ChatMessageAttachments";
import ChatPendingAttachments from "../common/ChatPendingAttachments";
import { compressImageFiles } from "../../utils/imageCompress";
import { ChatAvatar, TypingBubble, formatBubbleTime, groupMessagesByDay } from "./chatUi";

// One modern chat thread for the guest track page, repair Messages
// tab, and any repair-linked chat (MJ Jan 1, 2027 redesign): date
// separators, grouped bubbles with avatars, typing indicator,
// Add picture / Take photo / Add video buttons, sticky composer,
// smooth auto-scroll with a "new message" pill, and a retry that
// keeps the failed draft.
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
  heightClass = "h-[380px]",
  typingLabel = "",
  peerName = "",
  // fill: thread + composer fill a full-screen chat page/overlay
  // (sticky composer at the bottom, messages scroll in between).
  fill = false
}) {
  const [draft, setDraft] = useState("");
  const [files, setFiles] = useState([]);
  const [sendError, setSendError] = useState("");
  const [failedPayload, setFailedPayload] = useState(null);
  const [showNewPill, setShowNewPill] = useState(false);
  const scrollRef = useRef(null);
  const pictureRef = useRef(null);
  const cameraRef = useRef(null);
  const videoRef = useRef(null);
  const nearBottomRef = useRef(true);
  const lastCountRef = useRef(0);

  const scrollToLatest = (behavior = "smooth") => {
    const node = scrollRef.current;
    if (!node) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // "instant" for the first jump: "auto" follows CSS
    // scroll-behavior and animated through the whole history,
    // fighting the user's swipe (Jan 1, 2027).
    node.scrollTo({ top: node.scrollHeight, behavior: reduced ? "instant" : behavior });
    setShowNewPill(false);
  };

  useEffect(() => {
    const count = messages.length;
    if (count > lastCountRef.current) {
      // Capture before the ref update below; reading it inside the
      // rAF made the first jump smooth-scroll the whole history.
      const wasInitial = lastCountRef.current === 0;
      if (nearBottomRef.current || wasInitial) {
        requestAnimationFrame(() => scrollToLatest(wasInitial ? "instant" : "smooth"));
      } else {
        setShowNewPill(true);
      }
    }
    lastCountRef.current = count;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length]);

  useEffect(() => {
    if (typingLabel && nearBottomRef.current) {
      requestAnimationFrame(() => scrollToLatest());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typingLabel]);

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

  function appendFiles(picked) {
    if (picked.length) setFiles((current) => [...current, ...picked].slice(0, 4));
  }

  const groups = groupMessagesByDay(messages);
  const canSend = Boolean(draft.trim() || files.length) && !sending;

  return (
    <div className={`fx-chat-shell relative ${fill ? "fx-chat-fill" : ""}`}>
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className={`fx-scroll fx-chat-scroll fx-chat-thread ${fill ? "min-h-0 flex-1" : heightClass} overflow-y-auto overscroll-contain px-3 py-3 sm:px-4`}
        aria-live="polite"
        aria-label="Chat messages"
      >
        {loading && !messages.length ? (
          <div className="space-y-3 py-2" aria-label="Loading chat">
            <div className="fx-chat-skeleton h-12 w-3/5" />
            <div className="fx-chat-skeleton ml-auto h-12 w-2/5" />
            <div className="fx-chat-skeleton h-12 w-1/2" />
            <p className="flex items-center justify-center gap-2 pt-2 text-sm" style={{ color: "var(--fx-dim)" }}>
              <LoaderCircle size={16} className="animate-spin" /> Loading chat...
            </p>
          </div>
        ) : error && !messages.length ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
            <p className="text-sm text-rose-200">{error}</p>
            {onRetryLoad ? (
              <button type="button" onClick={onRetryLoad} className="fx-chat-quick inline-flex items-center gap-1.5">
                <RotateCcw size={14} /> Try again
              </button>
            ) : null}
          </div>
        ) : messages.length ? (
          <>
            {groups.map((group) => (
              <div key={group.key}>
                <div className="fx-chat-date"><span>{group.label}</span></div>
                <div className="space-y-1.5">
                  {group.messages.map((message, index) => {
                    const mine = message.senderRole === mineRole;
                    const previous = group.messages[index - 1];
                    const showAvatar = !mine && (!previous || previous.senderRole === mineRole);
                    const senderName = message.sender?.name || peerName || (message.senderRole === "admin" ? "FixHub" : "Customer");
                    return (
                      <div key={message._id} className={`flex items-end gap-2 ${mine ? "justify-end" : "justify-start"}`}>
                        {!mine ? (
                          showAvatar
                            ? <ChatAvatar name={senderName} avatar={message.sender?.avatar || ""} small />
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
            ))}
            {typingLabel ? (
              <div className="mt-2">
                <TypingBubble label={typingLabel} />
              </div>
            ) : null}
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <span className="fx-chat-avatar"><MessageSquare size={20} /></span>
            <p className="mt-3 max-w-sm text-sm leading-6" style={{ color: "var(--fx-dim)" }}>{emptyText}</p>
          </div>
        )}
      </div>

      {showNewPill ? (
        <button
          type="button"
          onClick={() => scrollToLatest()}
          className="absolute bottom-32 left-1/2 inline-flex min-h-[40px] -translate-x-1/2 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold text-white shadow-lg"
          style={{ background: "linear-gradient(120deg, var(--fx-acc1), var(--fx-acc2))" }}
        >
          <ArrowDown size={14} /> New message
        </button>
      ) : null}

      {sendError ? (
        <div className="mx-3 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-rose-500/10 px-4 py-3 text-sm text-rose-100" role="alert">
          <span>{sendError}</span>
          {failedPayload ? (
            <button
              type="button"
              disabled={sending}
              onClick={() => submit(failedPayload)}
              className="fx-chat-quick inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <RotateCcw size={13} /> Send again
            </button>
          ) : null}
        </div>
      ) : null}

      {quickReplies.length ? (
        <div className="fx-slide-row shrink-0 px-3 pb-1 pt-2">
          {quickReplies.map((reply) => (
            <button key={reply} type="button" onClick={() => setDraft(reply)} className="fx-chat-quick">
              {reply}
            </button>
          ))}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className={`fx-chat-composer ${fill ? "" : "mt-3"}`}>
        <ChatPendingAttachments
          files={files}
          onRemove={(index) => setFiles((current) => current.filter((_, i) => i !== index))}
        />
        <input ref={pictureRef} type="file" accept="image/*" multiple className="hidden"
          onChange={(event) => { appendFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden"
          onChange={(event) => { appendFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
        <input ref={videoRef} type="file" accept="video/*" multiple className="hidden"
          onChange={(event) => { appendFiles(Array.from(event.target.files || [])); event.target.value = ""; }} />
        <div className="flex items-end gap-2">
          <button type="button" onClick={() => pictureRef.current?.click()} className="fx-chat-iconbtn" title="Add picture" aria-label="Add picture">
            <ImagePlus size={18} />
          </button>
          <button type="button" onClick={() => cameraRef.current?.click()} className="fx-chat-iconbtn hidden sm:inline-flex" title="Take photo" aria-label="Take photo">
            <Camera size={18} />
          </button>
          <button type="button" onClick={() => videoRef.current?.click()} className="fx-chat-iconbtn" title="Add video" aria-label="Add video">
            <Video size={18} />
          </button>
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                if (canSend) handleSubmit(event);
              }
            }}
            placeholder={placeholder}
            onFocus={() => {
              window.setTimeout(() => {
                if (nearBottomRef.current) scrollToLatest("instant");
              }, 300);
            }}
            maxLength={2000}
            rows={1}
            className="fx-chat-input"
            aria-label="Message"
          />
          <button type="submit" disabled={!canSend} className="fx-chat-send" aria-label="Send message">
            {sending ? <LoaderCircle size={18} className="animate-spin" /> : <Send size={17} />}
          </button>
        </div>
      </form>
    </div>
  );
}
