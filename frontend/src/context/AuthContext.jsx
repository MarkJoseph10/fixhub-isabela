import { createContext, useContext, useEffect, useMemo, useState } from "react";
import api from "../api/client";
import { getStoredPushDeviceIdSync } from "../utils/pushDeviceStorage";
import { clearStoredAuthToken, hydrateStoredAuthToken, persistAuthToken } from "../utils/authStorage";
import { getStoredPushTokenSync } from "../utils/pushTokenStorage";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionCheckFailed, setSessionCheckFailed] = useState(false);

  useEffect(() => {
    async function loadCurrentUser() {
      const token = await hydrateStoredAuthToken();

      if (!token) {
        setLoading(false);
        return;
      }

      try {
        const { data } = await api.get("/auth/me", { timeout: 12000 });
        setUser(data);
        setSessionCheckFailed(false);
      } catch (error) {
        // A sleeping server or lost connection must not log the user out.
        // Only a real 401/403 means the saved session is no longer valid.
        const status = error?.response?.status;
        if (status === 401 || status === 403) {
          await clearStoredAuthToken();
          setSessionCheckFailed(false);
        } else {
          setSessionCheckFailed(true);
        }
      } finally {
        setLoading(false);
      }
    }

    loadCurrentUser();
    // Safety net: protected pages never wait on the session check
    // longer than this, even if storage/network stalls.
    const timer = window.setTimeout(() => setLoading(false), 15000);
    return () => window.clearTimeout(timer);
  }, []);

  async function refreshUser() {
    setLoading(true);
    try {
      const { data } = await api.get("/auth/me", { timeout: 20000 });
      setUser(data);
      setSessionCheckFailed(false);
      return data;
    } catch (error) {
      const status = error?.response?.status;
      if (status === 401 || status === 403) {
        await clearStoredAuthToken();
        setUser(null);
        setSessionCheckFailed(false);
      } else {
        setSessionCheckFailed(true);
      }
      throw error;
    } finally {
      setLoading(false);
    }
  }

  const value = useMemo(
    () => ({
      user,
      loading,
      sessionCheckFailed,
      isAuthenticated: Boolean(user),
      isAdmin: user?.role === "admin",
      isSellerAccount: user?.role === "seller",
      isSeller: user?.role === "seller" && user?.sellerProfile?.isActive !== false,
      isRepairTechnician:
        user?.role === "seller" &&
        user?.sellerProfile?.isActive !== false &&
        user?.technicianApplication?.status === "approved",
      async login(credentials) {
        const { data } = await api.post("/auth/login", { ...credentials, email: String(credentials?.email || "").trim() });
        await persistAuthToken(data.token);
        setUser(data.user);
        setSessionCheckFailed(false);
        return data;
      },
      async register(payload) {
        const { data } = await api.post("/auth/register", payload);
        await persistAuthToken(data.token);
        setUser(data.user);
        return data;
      },
      async loginWithGoogle(payload) {
        const { data } = await api.post("/auth/google", payload);
        await persistAuthToken(data.token);
        setUser(data.user);
        return data;
      },
      async loginWithFacebook(payload) {
        const { data } = await api.post("/auth/facebook", payload);
        await persistAuthToken(data.token);
        setUser(data.user);
        return data;
      },
      refreshUser,
      setUserData(nextUser) {
        setUser(nextUser);
      },
      async logout() {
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
        setUser(null);
        setSessionCheckFailed(false);
      }
    }),
    [loading, sessionCheckFailed, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
