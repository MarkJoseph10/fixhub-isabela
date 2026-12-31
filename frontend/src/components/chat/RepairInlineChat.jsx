import { useCallback, useEffect, useRef, useState } from "react";
import api from "../../api/client";
import RepairChatPanel from "./RepairChatPanel";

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


// Inline repair chat for the repair Messages tab (admin + signed-in
// customer). Opens/creates the one thread for this repair, polls every
// 4 seconds as a fallback, and marks read while open. The full inbox
// stays at /admin/messages or /messages.
export default function RepairInlineChat({ repairId, mineRole = "admin" }) {
  const [conversation, setConversation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const conversationIdRef = useRef("");

  const load = useCallback(async (createIfMissing = false) => {
    if (!repairId) return;
    try {
      let next = null;
      if (conversationIdRef.current && !createIfMissing) {
        const { data } = await api.get(`/conversations/${conversationIdRef.current}`);
        next = data.conversation || null;
      } else {
        const { data } = await api.post("/conversations", {
          repairRequestId: repairId,
          createIfMissing: true
        });
        next = data.conversation || null;
      }
      if (next?._id) {
        conversationIdRef.current = next._id;
        setConversation((current) => keepIfUnchanged(current, next));
        if (Number(next.unreadCount || 0) > 0) {
          const read = await api.patch(`/conversations/${next._id}/read`).catch(() => null);
          if (read?.data?.conversation) setConversation(read.data.conversation);
        }
      }
      setError("");
    } catch (requestError) {
      setError(
        requestError.response?.data?.message
          || "Chat could not load. Check your connection and try again."
      );
    } finally {
      setLoading(false);
    }
  }, [repairId]);

  useEffect(() => {
    conversationIdRef.current = "";
    setConversation(null);
    setLoading(true);
    load(true).catch(() => {});
    const interval = window.setInterval(() => {
      if (!document.hidden) load(false).catch(() => {});
    }, 4000);
    return () => window.clearInterval(interval);
  }, [load]);

  async function handleSend(text, files) {
    setSending(true);
    try {
      if (!conversationIdRef.current) {
        await load(true);
      }
      const payload = files.length ? new FormData() : { message: text };
      if (payload instanceof FormData) {
        payload.set("message", text);
        files.forEach((file) => payload.append("attachments", file));
      }
      const { data } = await api.post(
        `/conversations/${conversationIdRef.current}/messages`,
        payload
      );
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

  return (
    <RepairChatPanel
      heightClass="h-[54dvh] min-h-[340px]"
      messages={conversation?.messages || []}
      mineRole={mineRole}
      loading={loading}
      error={error}
      sending={sending}
      onSend={handleSend}
      onRetryLoad={() => { setLoading(true); load(true).catch(() => {}); }}
      emptyText={
        mineRole === "admin"
          ? "No messages yet. Message the customer here; they see it on their track page or messages."
          : "No messages yet. Ask FixHub about your repair here."
      }
      placeholder={mineRole === "admin" ? "Message the customer..." : "Message FixHub..."}
      quickReplies={
        mineRole === "admin"
          ? [
              "We received your unit and will check it first.",
              "Your unit is ready for pickup.",
              "Thank you for trusting FixHub."
            ]
          : [
              "Hello, how is my repair going?",
              "How much is the estimate?",
              "When can I pick it up?"
            ]
      }
    />
  );
}
