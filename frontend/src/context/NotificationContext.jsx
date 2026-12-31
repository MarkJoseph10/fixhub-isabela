import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Bell, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import api from "../api/client";
import { useAuth } from "./AuthContext";
import { startRealtimeClient, stopRealtimeClient, subscribeRealtime } from "../services/realtimeClient";

const NotificationContext = createContext(null);
const BROWSER_ALERTS_KEY = "fixhub-browser-alerts";

export function NotificationProvider({ children }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [toasts, setToasts] = useState([]);
  const userIdentifier = user?.id || user?._id || "";
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [browserAlertsEnabled, setBrowserAlertsEnabled] = useState(() => {
    if (typeof window === "undefined") {
      return false;
    }

    return window.localStorage.getItem(BROWSER_ALERTS_KEY) === "enabled";
  });
  const [browserAlertPermission, setBrowserAlertPermission] = useState(() => {
    if (typeof window === "undefined" || typeof window.Notification === "undefined") {
      return "unsupported";
    }

    return window.Notification.permission;
  });
  const knownNotificationIdsRef = useRef(new Set());
  const initializedRef = useRef(false);

  // In-app alert: a new chat/update pops up on screen (phone + desktop)
  // even without OS push, and tapping it opens the exact thread.
  const pushToasts = useCallback((items = []) => {
    const fresh = items.filter((item) => item && !item.readAt).slice(0, 2);
    if (!fresh.length || document.visibilityState !== "visible") return;
    setToasts((current) => {
      const merged = [...fresh, ...current.filter((t) => !fresh.some((f) => f._id === t._id))];
      return merged.slice(0, 2);
    });
    fresh.forEach((item) => {
      window.setTimeout(() => {
        setToasts((current) => current.filter((t) => t._id !== item._id));
      }, 8000);
    });
  }, []);

  const showBrowserAlerts = useCallback((items = []) => {
    if (
      typeof window === "undefined"
      || typeof window.Notification === "undefined"
      || browserAlertPermission !== "granted"
      || !browserAlertsEnabled
    ) {
      return;
    }

    items.forEach((notification) => {
      if (document.visibilityState === "visible") {
        return;
      }

      const options = {
        body: notification.message || "",
        tag: String(notification._id),
        data: { link: notification.link || "/notifications" }
      };
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.ready
          .then((registration) => registration.showNotification(notification.title || "FixHub notification", options))
          .catch(() => {});
        return;
      }
      const browserNotification = new window.Notification(notification.title || "FixHub notification", options);
      browserNotification.onclick = () => {
        window.focus();
        if (notification.link) {
          window.location.assign(notification.link);
        }
      };
    });
  }, [browserAlertPermission, browserAlertsEnabled]);

  const refreshNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      knownNotificationIdsRef.current = new Set();
      initializedRef.current = false;
      return;
    }

    setLoading(true);
    try {
      const { data } = await api.get("/notifications?limit=12");
      const nextNotifications = data.notifications || [];
      const newItems = nextNotifications.filter((notification) => !knownNotificationIdsRef.current.has(notification._id) && !notification.readAt);

      setNotifications(nextNotifications);
      setUnreadCount(Number(data.unreadCount || 0));
      if (initializedRef.current && newItems.length) {
        showBrowserAlerts(newItems);
        pushToasts(newItems);
      }
      knownNotificationIdsRef.current = new Set(nextNotifications.map((notification) => notification._id));
      initializedRef.current = true;
    } finally {
      setLoading(false);
    }
  }, [pushToasts, showBrowserAlerts, userIdentifier]);

  const markNotificationRead = useCallback(async (notificationId) => {
    if (!notificationId) {
      return;
    }

    const { data } = await api.patch(`/notifications/${notificationId}/read`);
    const readId = data.notification?._id || notificationId;

    setNotifications((current) =>
      current.map((notification) =>
        notification._id === readId ? { ...notification, readAt: notification.readAt || new Date().toISOString() } : notification
      )
    );
    setUnreadCount((current) => {
      const target = notifications.find((notification) => notification._id === notificationId);
      return target && !target.readAt ? Math.max(0, current - 1) : current;
    });
  }, [notifications]);

  const markAllNotificationsRead = useCallback(async () => {
    if (!user) {
      return;
    }

    await api.patch("/notifications/read-all");
    setNotifications((current) => current.map((notification) => ({ ...notification, readAt: notification.readAt || new Date().toISOString() })));
    setUnreadCount(0);
  }, [user]);

  const enableBrowserAlerts = useCallback(async () => {
    if (typeof window === "undefined" || typeof window.Notification === "undefined") {
      return false;
    }

    const permission = await window.Notification.requestPermission();
    setBrowserAlertPermission(permission);

    if (permission === "granted") {
      window.localStorage.setItem(BROWSER_ALERTS_KEY, "enabled");
      setBrowserAlertsEnabled(true);
      return true;
    }

    return false;
  }, []);

  const disableBrowserAlerts = useCallback(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(BROWSER_ALERTS_KEY, "disabled");
    }
    setBrowserAlertsEnabled(false);
  }, []);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      knownNotificationIdsRef.current = new Set();
      initializedRef.current = false;
      return;
    }

    refreshNotifications().catch(() => {
      setNotifications([]);
      setUnreadCount(0);
    });
  }, [userIdentifier, refreshNotifications]);

  useEffect(() => {
    if (!user) {
      stopRealtimeClient();
      return undefined;
    }

    const token = window.localStorage.getItem("fixhub-token");
    startRealtimeClient(token);

    return () => {
      stopRealtimeClient();
    };
  }, [userIdentifier]);

  useEffect(() => {
    if (!user) {
      return undefined;
    }

    const unsubscribe = subscribeRealtime(({ type, payload }) => {
      if (type !== "notification.created" || !payload?.notification?._id) {
        return;
      }

      const nextNotification = payload.notification;
      const isUnread = !nextNotification.readAt;

      setNotifications((current) => {
        const existing = current.filter((notification) => notification._id !== nextNotification._id);
        return [nextNotification, ...existing].sort((left, right) => new Date(right.createdAt || 0).getTime() - new Date(left.createdAt || 0).getTime());
      });

      if (isUnread) {
        setUnreadCount((current) => current + 1);
      }

      knownNotificationIdsRef.current.add(nextNotification._id);
      initializedRef.current = true;

      if (isUnread) {
        showBrowserAlerts([nextNotification]);
        pushToasts([nextNotification]);
      }
    });

    return () => {
      unsubscribe();
    };
  }, [pushToasts, showBrowserAlerts, userIdentifier]);

  useEffect(() => {
    if (!user) {
      return undefined;
    }

    const interval = window.setInterval(() => {
      if (!document.hidden) refreshNotifications().catch(() => {});
    }, 20000);
    const onVisible = () => {
      if (!document.hidden) refreshNotifications().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [userIdentifier, refreshNotifications]);

  const value = useMemo(
    () => ({
      notifications,
      unreadCount,
      loading,
      browserAlertsEnabled,
      browserAlertPermission,
      refreshNotifications,
      markNotificationRead,
      markAllNotificationsRead,
      enableBrowserAlerts,
      disableBrowserAlerts
    }),
    [
      browserAlertPermission,
      browserAlertsEnabled,
      loading,
      notifications,
      unreadCount,
      refreshNotifications,
      markNotificationRead,
      markAllNotificationsRead,
      enableBrowserAlerts,
      disableBrowserAlerts
    ]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
      {toasts.length ? (
        <div className="pointer-events-none fixed inset-x-3 bottom-24 z-[80] flex flex-col gap-2 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[360px]" aria-live="polite">
          {toasts.map((toast) => (
            <div
              key={toast._id}
              className="fx-toast pointer-events-auto flex items-start gap-3 rounded-[20px] border border-brand-400/30 bg-slate-950/95 p-3.5 shadow-2xl backdrop-blur"
              role="alert"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-500/20 text-white">
                <Bell size={17} />
              </span>
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => {
                  setToasts((current) => current.filter((t) => t._id !== toast._id));
                  markNotificationRead(toast._id).catch(() => {});
                  if (toast.link) navigate(toast.link);
                }}
              >
                <span className="block truncate text-sm font-bold text-white">{toast.title}</span>
                <span className="mt-0.5 line-clamp-2 block text-xs leading-5 text-slate-300">{toast.message}</span>
                <span className="mt-1 block text-[11px] font-semibold text-brand-200">Tap to open</span>
              </button>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setToasts((current) => current.filter((t) => t._id !== toast._id))}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-300"
              >
                <X size={15} />
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationContext);
}
