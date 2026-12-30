import { LoaderCircle } from "lucide-react";

export default function LoadingScreen({ label = "Loading..." }) {
  return (
    <div className="page-shell flex min-h-[40vh] items-center justify-center" role="status" aria-live="polite">
      <div className="glass-panel inline-flex items-center gap-3 rounded-3xl px-6 py-5 text-sm text-slate-300 shadow-ambient">
        <LoaderCircle size={18} className="animate-spin" aria-hidden="true" />
        {label}
      </div>
    </div>
  );
}
