import { useEffect, useRef, useState } from "react";
import { Check, Moon, Palette, Sun } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";

// Theme picker grid, reused in the navbar dropdown, admin sidebar,
// admin settings, and profile. Every option is a real button that
// applies + saves the theme immediately.
export function ThemeGrid({ onPick }) {
  const { themeId, themes, setTheme } = useTheme();
  return (
    <div className="fx-theme-grid" role="radiogroup" aria-label="Color theme">
      {themes.map((theme) => {
        const active = theme.id === themeId;
        return (
          <button
            key={theme.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => {
              setTheme(theme.id);
              onPick?.(theme);
            }}
            className={`fx-theme-option${active ? " is-active" : ""}`}
          >
            <span className="fx-theme-swatch" style={{ background: theme.swatch }} aria-hidden>
              {theme.dark ? <Moon size={14} /> : <Sun size={14} />}
            </span>
            <span className="fx-theme-meta">
              <span className="fx-theme-name">{theme.name}</span>
              <span className="fx-theme-desc">{theme.desc}</span>
            </span>
            {active ? <Check size={16} className="fx-theme-check" aria-hidden /> : null}
          </button>
        );
      })}
    </div>
  );
}

// Navbar button: quick sun/moon flip is inside the panel, the button
// itself opens the full theme list so color themes are discoverable.
export default function ThemePicker() {
  const { theme, isDark, toggleMode } = useTheme();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(event) {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    }
    function onKey(event) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="fx-theme-picker" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Theme: ${theme.name}. Change theme`}
        title={`Theme: ${theme.name}`}
        className="fx-btn-ghost inline-flex min-h-[44px] !px-3 !py-2 text-sm"
      >
        <Palette size={16} /> <span>Theme</span>
      </button>
      {open ? (
        <div className="fx-theme-panel" role="dialog" aria-label="Choose a theme">
          <div className="fx-theme-panel-head">
            <div>
              <p className="fx-theme-panel-title">Theme</p>
              <p className="fx-theme-panel-sub">Saved on this device, all pages.</p>
            </div>
            <button type="button" onClick={toggleMode} className="fx-chip-btn">
              {isDark ? <Sun size={14} /> : <Moon size={14} />}
              {isDark ? "Light" : "Dark"}
            </button>
          </div>
          <ThemeGrid />
        </div>
      ) : null}
    </div>
  );
}
