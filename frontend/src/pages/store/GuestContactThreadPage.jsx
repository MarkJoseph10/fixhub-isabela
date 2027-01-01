import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { ArrowLeft, Bell, Check, Copy, LoaderCircle, MessageSquare, ShieldAlert } from "lucide-react";
import api from "../../api/client";
import { resolveApiBaseUrl } from "../../api/baseUrl";
import InfoPageShell from "../../components/common/InfoPageShell";
import RepairChatPanel from "../../components/chat/RepairChatPanel";
import {
  buildGuestContactPrivateLink,
  findGuestContactThread,
  loadGuestContactThreads,
  notifyGuestContactThreadsChanged,
  readGuestContactTokenFromUrl,
  removeGuestContactThread,
  saveGuestContactThread
} from "../../utils/guestContact";

// Private guest conversation (contact form, no account). Opened from
// the confirmation after sending, the saved thread on this device,
// the email alert link (reference only — same device opens directly,
// another device recovers with email/contact proof), or a copied
// private link (token in the fragment, saved then stripped).
export default function GuestContactThreadPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const referenceParam = (searchParams.get("ref") || "").trim().toUpperCase();

  const [reference, setReference] = useState(referenceParam);
  const [token, setToken] = useState("");
  const [conversation, setConversation] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [needsRecovery, setNeedsRecovery] = useState(false);
  const [sending, setSending] = useState(false);
  const [realtimeLive, setRealtimeLive] = useState(false);
  const [copied, setCopied] = useState(false);
  const [recovery, setRecovery] = useState({ reference: referenceParam, proof: "" });
  const [recovering, setRecovering] = useState(false);
  const [recoveryError, setRecoveryError] = useState("");
  const tokenRef = useRef("");
  tokenRef.current = token;

  const guestConfig = useCallback(
    () => ({
      headers: { Authorization: `Bearer ${tokenRef.current}` },
      __fixhubSkipAuth: true
    }),
    []
  );

  // Resolve the token once: private link first (save + strip from the
  // address bar so it is not shared by accident), then this device.
  useEffect(() => {
    const urlToken = readGuestContactTokenFromUrl(searchParams);
    if (urlToken && referenceParam) {
      saveGuestContactThread({ reference: referenceParam, token: urlToken });
      setToken(urlToken);
      setReference(referenceParam);
      if (!Capacitor.isNativePlatform()) {
        window.history.replaceState(null, "", `/contact/thread?ref=${encodeURIComponent(referenceParam)}`);
      } else {
        navigate(`/contact/thread?ref=${encodeURIComponent(referenceParam)}`, { replace: true });
      }
      return;
    }
    const saved = findGuestContactThread(referenceParam) || (!referenceParam ? loadGuestContactThreads()[0] : null);
    if (saved) {
      setToken(saved.token);
      setReference(saved.reference);
    } else {
      setLoading(false);
      setNeedsRecovery(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadAll = useCallback(async () => {
    if (!tokenRef.current) return;
    try {
      const [threadRes, notifRes] = await Promise.all([
        api.get("/contact/thread", guestConfig()),
        api.get("/notifications/guest-contact", guestConfig())
      ]);
      setConversation(threadRes.data.conversation || null);
      setReference(threadRes.data.reference || referenceParam);
      setNotifications(notifRes.data.notifications || []);
      setUnreadNotifications(Number(notifRes.data.unreadCount || 0));
      setError("");
      setNeedsRecovery(false);
      if (Number(threadRes.data.unreadCount || 0) > 0) {
        const readRes = await api.patch("/contact/thread/read", {}, guestConfig()).catch(() => null);
        if (readRes?.data?.conversation) setConversation(readRes.data.conversation);
        setUnreadNotifications(0);
        notifyGuestContactThreadsChanged();
        setNotifications((current) => current.map((item) => ({ ...item, readAt: item.readAt || new Date().toISOString() })));
      }
    } catch (requestError) {
      if (requestError.response?.status === 401) {
        if (referenceParam || reference) removeGuestContactThread(referenceParam || reference);
        setNeedsRecovery(true);
        setError("");
      } else {
        setError(
          requestError.response?.data?.message
            || "Your conversation could not load. Check your connection and try again."
        );
      }
    } finally {
      setLoading(false);
    }
  }, [guestConfig, reference, referenceParam]);

  useEffect(() => {
    if (!token) return undefined;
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
  }, [token, loadAll]);

  // Realtime stream (one-time ticket); 4s polling stays as fallback.
  useEffect(() => {
    if (!token) return undefined;
    let source = null;
    let closed = false;
    let retryTimer = null;
    async function connect() {
      try {
        const { data } = await api.post("/realtime/guest-contact-ticket", {}, guestConfig());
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
  }, [token, guestConfig, loadAll]);

  async function handleSend(text, files) {
    setSending(true);
    try {
      const payload = files.length ? new FormData() : { message: text };
      if (payload instanceof FormData) {
        payload.set("message", text);
        files.forEach((file) => payload.append("attachments", file));
      }
      const { data } = await api.post("/contact/thread/messages", payload, guestConfig());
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

  async function handleRecover(event) {
    event.preventDefault();
    if (recovering) return;
    setRecovering(true);
    setRecoveryError("");
    try {
      const { data } = await api.post("/contact/recover", {
        reference: recovery.reference.trim().toUpperCase(),
        proof: recovery.proof.trim()
      });
      saveGuestContactThread({
        reference: data.reference,
        token: data.guestAccessToken,
        expiresAt: data.guestAccessExpiresAt
      });
      setReference(data.reference);
      setToken(data.guestAccessToken);
      setNeedsRecovery(false);
      setLoading(true);
    } catch (requestError) {
      setRecoveryError(
        requestError.response?.data?.message
          || "We could not recover that conversation right now. Try again in a few minutes."
      );
    } finally {
      setRecovering(false);
    }
  }

  async function copyPrivateLink() {
    const link = buildGuestContactPrivateLink(reference, token, {
      native: Capacitor.isNativePlatform()
    });
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Copy failed. Your conversation is saved on this device; keep your reference to recover it elsewhere.");
    }
  }

  async function revokeLink() {
    await api.post("/contact/thread/revoke", {}, guestConfig()).catch(() => {});
    removeGuestContactThread(reference);
    setToken("");
    setConversation(null);
    setNeedsRecovery(true);
  }

  function forgetDevice() {
    removeGuestContactThread(reference);
    setToken("");
    setConversation(null);
    setNeedsRecovery(true);
  }

  return (
    <InfoPageShell
      eyebrow="Contact"
      title="Your conversation with FixHub"
      description="No account needed. This private conversation is saved on this device — replies from FixHub appear here automatically."
    >
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Link
            to="/contact"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-4 py-2 font-semibold text-white"
          >
            <ArrowLeft size={15} /> Back to Contact
          </Link>
          {reference ? (
            <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 font-semibold text-slate-200">
              Reference: {reference}
            </span>
          ) : null}
          {token && !needsRecovery ? (
            <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${realtimeLive ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-100" : "border-amber-400/30 bg-amber-500/10 text-amber-100"}`}>
              {realtimeLive ? "Live" : "Auto-updating"}
            </span>
          ) : null}
        </div>

        {needsRecovery ? (
          <form onSubmit={handleRecover} className="rounded-[28px] border border-white/10 bg-white/5 p-6">
            <p className="inline-flex items-center gap-2 text-sm uppercase tracking-[0.28em] text-slate-400">
              <MessageSquare size={15} /> View replies
            </p>
            <h2 className="mt-2 text-2xl font-semibold text-white">Continue your conversation</h2>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              Enter the reference from when you sent the message, plus the email or contact
              number you used on the contact form. No account needed. This creates a fresh
              private link on this device; older private links stop working.
            </p>
            <div className="mt-5 grid gap-4">
              <input
                required
                value={recovery.reference}
                onChange={(event) => setRecovery((current) => ({ ...current, reference: event.target.value }))}
                placeholder="Reference (e.g. MSG-XXXXXXXX)"
                autoComplete="off"
                className="rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 uppercase text-white outline-none"
              />
              <input
                required
                value={recovery.proof}
                onChange={(event) => setRecovery((current) => ({ ...current, proof: event.target.value }))}
                placeholder="Email or contact number you used"
                autoComplete="email"
                className="rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 text-white outline-none"
              />
            </div>
            {recoveryError ? (
              <div className="mt-4 rounded-2xl bg-rose-500/10 px-4 py-3 text-sm text-rose-200" role="alert">
                {recoveryError}
              </div>
            ) : null}
            <button
              disabled={recovering}
              className="mt-5 min-h-[48px] rounded-2xl bg-brand-500 px-5 py-3 font-semibold text-white transition hover:bg-brand-600 disabled:opacity-60"
            >
              {recovering ? "Opening..." : "View replies"}
            </button>
          </form>
        ) : (
          <>
            <section className="rounded-[28px] border border-white/10 bg-white/5 p-4 sm:p-5" aria-label="Conversation with FixHub">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold text-white">FixHub Isabela</h2>
                  <p className="mt-0.5 text-xs leading-5 text-slate-400">
                    Continue the conversation below. You can also send pictures of your unit.
                  </p>
                </div>
                {unreadNotifications ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-500/15 px-3 py-1 text-xs font-semibold text-brand-100">
                    <Bell size={13} /> {unreadNotifications} new
                  </span>
                ) : null}
              </div>
              <div className="mt-3">
                <RepairChatPanel
                  messages={conversation?.messages || []}
                  mineRole="customer"
                  loading={loading && !conversation}
                  error={error}
                  sending={sending}
                  onSend={handleSend}
                  onRetryLoad={() => { setLoading(true); loadAll().catch(() => {}); }}
                  emptyText="No messages yet."
                  placeholder="Reply to FixHub..."
                  peerName="FixHub"
                  heightClass="h-[420px]"
                />
              </div>
              {loading && !conversation ? (
                <p className="mt-2 inline-flex items-center gap-2 text-xs text-slate-400">
                  <LoaderCircle size={13} className="animate-spin" /> Loading your conversation...
                </p>
              ) : null}
            </section>

            {notifications.length ? (
              <section className="rounded-[28px] border border-white/10 bg-white/5 p-5" aria-label="Alerts">
                <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-white">
                  <Bell size={15} /> Alerts
                </p>
                <ul className="mt-3 space-y-2">
                  {notifications.slice(0, 5).map((notification) => (
                    <li
                      key={notification._id}
                      className={`rounded-2xl border px-3.5 py-2.5 ${notification.readAt ? "border-white/10 bg-white/5" : "border-brand-400/30 bg-brand-500/10"}`}
                    >
                      <p className="text-sm font-semibold text-white">{notification.title}</p>
                      <p className="mt-0.5 text-xs leading-5 text-slate-300">{notification.message}</p>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section className="rounded-[28px] border border-white/10 bg-white/5 p-5 text-sm text-slate-300">
              <p className="font-semibold text-white">Keep this conversation</p>
              <p className="mt-1 leading-6">
                It is saved on this device. To open it on another device, copy your private
                link, or use your reference{reference ? ` (${reference})` : ""} plus the email
                or contact number you used. Do not share the private link — anyone with it can
                read this conversation.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={copyPrivateLink}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-brand-500 px-4 py-2 font-semibold text-white"
                >
                  {copied ? <Check size={15} /> : <Copy size={15} />}
                  {copied ? "Private link copied" : "Copy private link"}
                </button>
                <button
                  type="button"
                  onClick={forgetDevice}
                  className="inline-flex min-h-[44px] items-center rounded-full border border-white/10 bg-white/5 px-4 py-2 font-semibold text-white"
                >
                  Forget this device
                </button>
                <button
                  type="button"
                  onClick={revokeLink}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-rose-400/30 bg-rose-500/10 px-4 py-2 font-semibold text-rose-100"
                >
                  <ShieldAlert size={15} /> Revoke private link
                </button>
              </div>
            </section>
          </>
        )}
      </div>
    </InfoPageShell>
  );
}
