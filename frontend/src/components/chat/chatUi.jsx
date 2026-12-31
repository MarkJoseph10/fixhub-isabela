import { resolveMediaUrl } from "../../utils/media";

// Shared modern messaging pieces (MJ Jan 1, 2027) so the admin
// Messages page, customer Messages page, and the track-repair chat
// all look like one current messaging app.

export function initialsOf(name = "") {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "F";
  return (parts[0][0] + (parts[1]?.[0] || "")).toUpperCase();
}

export function ChatAvatar({ name = "", avatar = "", online = false, small = false }) {
  return (
    <span className={`fx-chat-avatar ${small ? "sm" : ""}`} aria-hidden>
      {avatar ? <img src={resolveMediaUrl(avatar)} alt="" loading="lazy" decoding="async" /> : initialsOf(name)}
      {online ? <span className="fx-chat-online" /> : null}
    </span>
  );
}

function manilaDayKey(value) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date(value));
}

export function formatChatListTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const today = manilaDayKey(new Date());
  const day = manilaDayKey(date);
  if (day === today) {
    return date.toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" });
  }
  const yesterday = manilaDayKey(new Date(Date.now() - 86400000));
  if (day === yesterday) return "Yesterday";
  const withinWeek = Date.now() - date.getTime() < 7 * 86400000;
  if (withinWeek) {
    return date.toLocaleDateString("en-PH", { timeZone: "Asia/Manila", weekday: "short" });
  }
  return date.toLocaleDateString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric" });
}

export function formatBubbleTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" });
}

export function dateSeparatorLabel(value) {
  const day = manilaDayKey(value);
  if (day === manilaDayKey(new Date())) return "Today";
  if (day === manilaDayKey(new Date(Date.now() - 86400000))) return "Yesterday";
  return new Date(value).toLocaleDateString("en-PH", {
    timeZone: "Asia/Manila",
    month: "long",
    day: "numeric",
    year: "numeric"
  });
}

// Group messages under Today / Yesterday / date separators.
export function groupMessagesByDay(messages = []) {
  const groups = [];
  for (const message of messages) {
    const key = message.createdAt ? manilaDayKey(message.createdAt) : "unknown";
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.messages.push(message);
    } else {
      groups.push({
        key,
        label: message.createdAt ? dateSeparatorLabel(message.createdAt) : "Messages",
        messages: [message]
      });
    }
  }
  return groups;
}

export function TypingBubble({ label = "" }) {
  return (
    <div className="flex items-end gap-2" aria-label={label || "Typing"}>
      <div className="fx-chat-bubble theirs fx-chat-typing">
        <i /><i /><i />
      </div>
      {label ? <span className="pb-1 text-xs" style={{ color: "var(--fx-dim)" }}>{label}</span> : null}
    </div>
  );
}
