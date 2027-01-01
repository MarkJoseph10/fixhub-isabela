import { createPortal } from "react-dom";
import { LoaderCircle } from "lucide-react";

// Short confirm sheet (audit gap 10): the main button opens this,
// [Confirm] is the confirmation. Replaces every confirm checkbox in
// the booking flow. Callers send confirmIrreversible: true on Confirm.
export default function ConfirmSheet({
  open,
  title,
  summary,
  confirmLabel = "Confirm",
  busy = false,
  confirmDisabled = false,
  danger = false,
  onConfirm,
  onBack,
  children
}) {
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/70 p-3 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Back" onClick={onBack} className="absolute inset-0 cursor-default" />
      <div className="relative w-full max-w-md rounded-[24px] border border-white/15 bg-slate-950 p-5 shadow-2xl">
        <h2 className="text-lg font-extrabold text-white">{title}</h2>
        {summary ? <div className="mt-2 space-y-1 text-sm leading-6 text-slate-300">{summary}</div> : null}
        {children ? <div className="mt-3 space-y-3">{children}</div> : null}
        <div className="mt-5 grid grid-cols-[auto_1fr] gap-2">
          <button
            type="button"
            onClick={onBack}
            disabled={busy}
            className="inline-flex min-h-[52px] items-center justify-center rounded-full border border-white/15 bg-white/5 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
          >
            Back
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy || confirmDisabled}
            className={`inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full px-6 py-3 text-base font-extrabold text-white disabled:cursor-not-allowed disabled:opacity-60 ${danger ? "bg-rose-500 hover:bg-rose-600" : "bg-brand-500 hover:bg-brand-600"}`}
          >
            {busy ? <LoaderCircle size={16} className="animate-spin" /> : null}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
