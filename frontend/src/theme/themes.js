// FixHub theme system, modeled on MJ's personal finance dashboard:
// named themes (dark and light), one accent family per theme, saved on
// the device. The CSS variables for each theme live in index.css under
// html[data-theme="..."]; this list is the picker + meta-color source.
export const THEME_STORAGE_KEY = "fixhub-theme-v1";
export const DEFAULT_THEME_ID = "navy";

export const THEMES = [
  {
    id: "navy",
    name: "Navy",
    desc: "Dark blue, default",
    dark: true,
    meta: "#0b0f17",
    swatch: "linear-gradient(135deg,#38bdf8,#1d4ed8 55%,#0b0f17)"
  },
  {
    id: "light",
    name: "Light",
    desc: "Clean light mode",
    dark: false,
    meta: "#e8edf4",
    swatch: "linear-gradient(135deg,#ffffff,#dbe4f0 55%,#2563eb)"
  },
  {
    id: "pink",
    name: "Pink",
    desc: "Soft pink light",
    dark: false,
    meta: "#fff1f5",
    swatch: "linear-gradient(135deg,#fbcfe8,#f472b6 55%,#db2777)"
  },
  {
    id: "emerald",
    name: "Emerald",
    desc: "Dark green",
    dark: true,
    meta: "#07120d",
    swatch: "linear-gradient(135deg,#34d399,#047857 55%,#07120d)"
  },
  {
    id: "violet",
    name: "Violet",
    desc: "Dark purple",
    dark: true,
    meta: "#120a24",
    swatch: "linear-gradient(135deg,#c4b5fd,#7c3aed 55%,#120a24)"
  },
  {
    id: "sunset",
    name: "Sunset",
    desc: "Dark orange",
    dark: true,
    meta: "#170d07",
    swatch: "linear-gradient(135deg,#fdba74,#ea580c 55%,#431407)"
  }
];

export function themeById(id) {
  return THEMES.find((theme) => theme.id === id) || THEMES[0];
}

export function readSavedThemeId() {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved && THEMES.some((theme) => theme.id === saved)) return saved;
  } catch {
    // Private mode / native webview storage hiccup: fall back to default.
  }
  // The inline script in index.html already applied a theme pre-paint.
  const applied = document.documentElement.dataset.theme;
  return THEMES.some((theme) => theme.id === applied) ? applied : DEFAULT_THEME_ID;
}

export function applyTheme(id) {
  const theme = themeById(id);
  document.documentElement.dataset.theme = theme.id;
  document.documentElement.dataset.mode = theme.dark ? "dark" : "light";
  document.documentElement.style.colorScheme = theme.dark ? "dark" : "light";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme.meta);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme.id);
  } catch {
    // Theme still applies for this session even if saving fails.
  }
  return theme;
}
