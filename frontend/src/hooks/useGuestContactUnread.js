import { useEffect, useState } from "react";
import api from "../api/client";
import {
  loadGuestContactThreads,
  onGuestContactThreadsChanged,
  removeGuestContactThread
} from "../utils/guestContact";

// Unread badge for saved guest contact threads: polls each saved
// thread's lightweight unread-count endpoint (30s + on focus), so an
// admin reply shows a badge on Contact / the bottom nav even when the
// guest never opens the thread. Dead tokens (expired/revoked/rotated)
// are dropped from the device instead of polling forever.
export default function useGuestContactUnread() {
  const [unread, setUnread] = useState(0);
  const [hasThreads, setHasThreads] = useState(() => loadGuestContactThreads().length > 0);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      const threads = loadGuestContactThreads();
      if (!cancelled) setHasThreads(threads.length > 0);
      if (!threads.length) {
        if (!cancelled) setUnread(0);
        return;
      }
      let total = 0;
      await Promise.all(
        threads.map(async (thread) => {
          try {
            const { data } = await api.get("/contact/thread/unread-count", {
              headers: { Authorization: `Bearer ${thread.token}` },
              __fixhubSkipAuth: true
            });
            total += Number(data.unreadCount || 0);
          } catch (error) {
            if (error?.response?.status === 401) {
              removeGuestContactThread(thread.reference);
            }
          }
        })
      );
      if (!cancelled) setUnread(total);
    }

    poll().catch(() => {});
    const interval = window.setInterval(() => {
      if (!document.hidden) poll().catch(() => {});
    }, 30000);
    const onVisible = () => {
      if (!document.hidden) poll().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);
    const offChanged = onGuestContactThreadsChanged(() => poll().catch(() => {}));
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      offChanged();
    };
  }, []);

  return { unread, hasThreads };
}
