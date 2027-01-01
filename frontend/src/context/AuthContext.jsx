import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import api from "../api/client";
import { getStoredPushDeviceIdSync } from "../utils/pushDeviceStorage";
import { clearPrivateLocalData, clearStoredAuthToken, getStoredAuthTokenSync, hydrateStoredAuthToken, persistAuthToken } from "../utils/authStorage";
import { clearStoredPushToken, getStoredPushTokenSync } from "../utils/pushTokenStorage";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionCheckFailed, setSessionCheckFailed] = useState(false);
  // Bumped on every sign-in/sign-out. A session check that started
  // before the latest sign-in must not apply its result afterwards:
  // with a sleeping server the initial /auth/me can resolve AFTER a
  // fresh login, and its 401 (dead old token) used to clear the new
  // token, so the next admin request bounced straight back to login.
  // A stale success likewise overwrote the new user (admin -> old
  // account -> guard sent them home).
  const authEpochRef = useRef(0);

  useEffect(() => {
    const epoch = authEpochRef.current;
    const isCurrent = () => authEpochRef.current === epoch;

    async function loadCurrentUser() {
      const token = await hydrateStoredAuthToken();

      if (!isCurrent()) {
        return;
      }

      if (!token) {
        setLoading(false);
        return;
      }

      try {
        const { data } = await api.get("/auth/me", { timeout: 12000 });
        if (!isCurrent()) {
          return;
        }
        setUser(data);
        setSessionCheckFailed(false);
      } catch (error) {
        if (!isCurrent()) {
          return;
        }
        // A sleeping server or lost connection must not log the user out.
        // Only a real 401/403 means the saved session is no longer valid.
        const status = error?.response?.status;
        if (status === 401 || status === 403) {
          await clearStoredAuthToken(token);
          setSessionCheckFailed(false);
        } else {
          setSessionCheckFailed(true);
        }
      } finally {
        if (isCurrent()) {
          setLoading(false);
        }
      }
    }

    loadCurrentUser();
    // Safety net: protected pages never wait on the session check
    // longer than this, even if storage/network stalls.
    const timer = window.setTimeout(() => {
      if (isCurrent()) {
        setLoading(false);
      }
    }, 15000);
    return () => window.clearTimeout(timer);
  }, []);

  async function refreshUser() {
    const epoch = authEpochRef.current;
    const token = getStoredAuthTokenSync();
    const isCurrent = () => authEpochRef.current === epoch;
    setLoading(true);
    try {
      const { data } = await api.get("/auth/me", { timeout: 20000 });
      if (isCurrent()) {
        setUser(data);
        setSessionCheckFailed(false);
      }
      return data;
    } catch (error) {
      if (isCurrent()) {
        const status = error?.response?.status;
        if (status === 401 || status === 403) {
          await clearStoredAuthToken(token);
          setUser(null);
          setSessionCheckFailed(false);
        } else {
          setSessionCheckFailed(true);
        }
      }
      throw error;
    } finally {
      if (isCurrent()) {
        setLoading(false);
      }
    }
  }

  async function applySession(data) {
    authEpochRef.current += 1;
    await persistAuthToken(data.token);
    setUser(data.user);
    setSessionCheckFailed(false);
    setLoading(false);
    return data;
  }

  const value = useMemo(
    () => ({
      user,
      loading,
      sessionCheckFailed,
      isAuthenticated: Boolean(user),
      isAdmin: user?.role === "admin",
      isTechnician: user?.role === "technician",
      isSellerAccount: user?.role === "seller",
      isSeller: user?.role === "seller" && user?.sellerProfile?.isActive !== false,
      isRepairTechnician:
        user?.role === "technician" ||
        (user?.role === "seller" &&
        user?.sellerProfile?.isActive !== false &&
        user?.technicianApplication?.status === "approved"),
      async login(credentials) {
        const { data } = await api.post("/auth/login", { ...credentials, email: String(credentials?.email || "").trim() });
        return applySession(data);
      },
      async register(payload) {
        const { data } = await api.post("/auth/register", payload);
        return applySession(data);
      },
      async loginWithGoogle(payload) {
        const { data } = await api.post("/auth/google", payload);
        return applySession(data);
      },
      async loginWithFacebook(payload) {
        const { data } = await api.post("/auth/facebook", payload);
        return applySession(data);
      },
      refreshUser,
      setUserData(nextUser) {
        setUser(nextUser);
      },
      async logout() {
        authEpochRef.current += 1;
        const pushToken = getStoredPushTokenSync();
        const deviceId = getStoredPushDeviceIdSync();

        if (pushToken || deviceId) {
          await api.delete("/notifications/device", {
            data: {
              token: pushToken,
              deviceId
            }
          }).catch(() => {});
        }

        await clearStoredAuthToken();
        await clearStoredPushToken().catch(() => {});
        clearPrivateLocalData();
        setUser(null);
        setSessionCheckFailed(false);
        setLoading(false);
      }
    }),
    [loading, sessionCheckFailed, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
