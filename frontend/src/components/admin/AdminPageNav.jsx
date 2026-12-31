import { ArrowLeft } from "lucide-react";
import { NavLink, Link } from "react-router-dom";

// Shared sub-page navigation for admin sections that split into clean
// pages (repair detail tabs, settings, bidding, costing...). One row of
// tappable chips, horizontally scrollable on phone, plus an optional
// back link. Every chip is its own route, never a scroll anchor.
export default function AdminPageNav({ backTo, backLabel, items = [], ariaLabel = "Admin sections" }) {
  return (
    <div className="space-y-3">
      {backTo ? (
        <Link
          to={backTo}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10"
        >
          <ArrowLeft size={15} /> {backLabel || "Back"}
        </Link>
      ) : null}
      {items.length ? (
        <nav
          aria-label={ariaLabel}
          className="fx-slide-row max-w-full"
        >
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold transition ${
                  isActive
                    ? "border-brand-400/50 bg-brand-500/20 text-white"
                    : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                }`
              }
            >
              {item.icon ? <item.icon size={15} /> : null}
              {item.label}
            </NavLink>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
