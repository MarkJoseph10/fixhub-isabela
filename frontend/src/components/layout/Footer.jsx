import { Facebook, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import { useStoreSettings } from "../../context/StoreSettingsContext";
import FixHubLogo from "../common/FixHubLogo";

// Phase 2 repair-only footer. Only real links are shown: the Facebook
// button appears only when MJ sets the actual Page URL in admin settings.
export default function Footer() {
  const { settings } = useStoreSettings();
  const facebookUrl = settings.socialLinks?.facebook || "";

  return (
    <footer className="border-t py-10" style={{ borderColor: "var(--fx-line)" }}>
      <div className="page-shell space-y-6 text-sm text-slate-400">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-3">
            <FixHubLogo size={44} subtitle="Phone, laptop & PC services" />
            <p className="text-xs uppercase tracking-[0.28em] text-slate-500">About</p>
            <p>
              {settings.storeName} is a solo phone, laptop, and computer service shop in Aurora,
              Isabela. Any type of phone and laptop parts replacement, any computer part, OS
              installation and software, and custom PC builds part by part.
            </p>
            <p className="inline-flex items-center gap-1.5">
              <MapPin size={14} /> Aurora, Isabela
            </p>
          </div>

          <div className="space-y-3">
            <p className="text-xs uppercase tracking-[0.28em] text-slate-500">Repair</p>
            <div className="flex flex-col gap-2">
              <Link to="/#book" className="transition fx-acctext-hover">Book a repair</Link>
              <Link to="/track-repair" className="transition fx-acctext-hover">Track my repair</Link>
              <Link to="/estimate" className="transition fx-acctext-hover">Estimate calculator</Link>
              <Link to="/queue" className="transition fx-acctext-hover">Walk-in queue</Link>
              <Link to="/contact" className="transition fx-acctext-hover">Contact / message us</Link>
              <Link to="/download" className="transition fx-acctext-hover">Download the app</Link>
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-xs uppercase tracking-[0.28em] text-slate-500">Info</p>
            <div className="flex flex-col gap-2">
              <Link to="/privacy-policy" className="transition fx-acctext-hover">Privacy Policy</Link>
              <Link to="/terms" className="transition fx-acctext-hover">Terms</Link>
              {facebookUrl ? (
                <a
                  href={facebookUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 transition fx-acctext-hover"
                >
                  <Facebook size={15} /> Facebook Page
                </a>
              ) : null}
            </div>
            <p>Price is confirmed after check-up, before repair. Warranty details are confirmed before repair.</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-4 border-t border-white/10 pt-4 text-xs sm:text-sm">
          <span className="text-slate-500">© {new Date().getFullYear()} {settings.storeName}</span>
          <span className="text-slate-500">All rights reserved.</span>
        </div>
      </div>
    </footer>
  );
}
