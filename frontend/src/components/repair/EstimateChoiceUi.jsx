import { Check } from "lucide-react";

// Tappable choice cards for the estimate wizards (public + admin).
// Theme-driven via --fx-* vars so every theme stays readable.
export function ChoiceCard({ selected, label, hint, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className="flex min-h-[52px] w-full items-center gap-2.5 rounded-2xl border px-3.5 py-3 text-left transition active:scale-[0.99]"
      style={{
        borderColor: selected ? "var(--fx-acc1)" : "var(--fx-line)",
        background: selected ? "var(--fx-accsoft)" : "var(--fx-chip)",
        color: "var(--fx-text)"
      }}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold leading-5">{label}</span>
        {hint ? (
          <span className="mt-0.5 block text-xs leading-4" style={{ color: "var(--fx-dim)" }}>
            {hint}
          </span>
        ) : null}
      </span>
      {selected ? (
        <span
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
          style={{ background: "var(--fx-acc1)", color: "var(--fx-onacc)" }}
        >
          <Check size={14} strokeWidth={3} />
        </span>
      ) : null}
    </button>
  );
}

export function ChoiceGrid({ children, columns = "sm:grid-cols-2" }) {
  return <div className={`grid grid-cols-1 gap-2 ${columns}`}>{children}</div>;
}

export function WizardSteps({ steps, current, onJump }) {
  return (
    <ol className="-mx-1 flex snap-x gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {steps.map((step, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li key={step} className="shrink-0 snap-start">
            <button
              type="button"
              disabled={!done && !active}
              onClick={() => done && onJump?.(index)}
              className="rounded-full border px-3 py-1.5 text-xs font-bold transition disabled:cursor-default"
              style={{
                borderColor: active ? "var(--fx-acc1)" : "var(--fx-line)",
                background: active ? "var(--fx-accsoft)" : "var(--fx-chip)",
                color: active || done ? "var(--fx-text)" : "var(--fx-faint)"
              }}
            >
              {index + 1}. {step}
              {done ? " ✓" : ""}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function SummaryChips({ items }) {
  const visible = items.filter((item) => item.value);
  if (!visible.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5" aria-label="Your picks">
      {visible.map((item) => (
        <button
          key={item.label}
          type="button"
          onClick={item.onChange}
          className="rounded-full border px-3 py-1.5 text-xs font-bold"
          style={{
            borderColor: "var(--fx-line)",
            background: "var(--fx-chip)",
            color: "var(--fx-text)"
          }}
          title={`Change ${item.label.toLowerCase()}`}
        >
          <span style={{ color: "var(--fx-dim)" }}>{item.label}: </span>
          {item.value}
          {item.onChange ? <span style={{ color: "var(--fx-acctext)" }}> · Change</span> : null}
        </button>
      ))}
    </div>
  );
}
