import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { THEMES, applyTheme, readSavedThemeId, themeById } from "../theme/themes";

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [themeId, setThemeId] = useState(() =>
    typeof window === "undefined" ? "navy" : readSavedThemeId()
  );

  useEffect(() => {
    applyTheme(themeId);
  }, [themeId]);

  // Keep open tabs in sync when the theme changes in another tab.
  useEffect(() => {
    function onStorage(event) {
      if (event.key === "fixhub-theme-v1" && event.newValue) {
        setThemeId(themeById(event.newValue).id);
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setTheme = useCallback((id) => setThemeId(themeById(id).id), []);

  // Quick light/dark flip: navy <-> light, other themes go to their
  // opposite-mode counterpart family default.
  const toggleMode = useCallback(() => {
    setThemeId((current) => (themeById(current).dark ? "light" : "navy"));
  }, []);

  const value = useMemo(
    () => ({
      theme: themeById(themeId),
      themeId,
      themes: THEMES,
      isDark: themeById(themeId).dark,
      setTheme,
      toggleMode
    }),
    [themeId, setTheme, toggleMode]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used inside ThemeProvider");
  return context;
}
