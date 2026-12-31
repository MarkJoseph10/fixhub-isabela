import { Clock, Facebook, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { Link } from "react-router-dom";
import { useStoreSettings } from "../../context/StoreSettingsContext";

// Repair-only footer. Shop contact items come from admin settings and
// blank items are hidden, never replaced with invented details.
export default function Footer() {
  const { settings } = useStoreSettings();
  const shop = settings.shop || {};
  const facebookUrl = settings.socialLinks?.facebook || "";
  const place = shop.addressLine || shop.location || "Aurora, Isabela";

  return (
    <footer className="border-t py-6" style={{ borderColor: "var(--fx-line)" }}>
      <div className="page-shell space-y-4 text-sm text-slate-400">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-2">
            <p className="font-bold text-white">{settings.storeName}</p>
            <p>
              {settings.storeName} is a solo phone, laptop, and computer service shop in Aurora,
              Isabela. Phone and laptop parts and upgrades, desktop computer parts and custom PC
              builds, plus Windows/OS and software services.
            </p>
            <p className="flex items-center gap-1.5">
              <MapPin size={14} className="shrink-0" /> {place}
            </p>
            {shop.hours ? (
              <p className="flex items-center gap-1.5">
                <Clock size={14} className="shrink-0" /> {shop.hours}
              </p>
            ) : null}
            {shop.contactNumber ? (
              <p>
                <a href={`tel:${shop.contactNumber.replace(/[^+0-9]/g, "")}`} className="inline-flex items-center gap-1.5 transition fx-acctext-hover">
                  <Phone size={14} /> {shop.contactNumber}
                </a>
              </p>
            ) : null}
            {shop.supportEmail ? (
              <p>
                <a href={`mailto:${shop.supportEmail}`} className="inline-flex items-center gap-1.5 break-all transition fx-acctext-hover">
                  <Mail size={14} className="shrink-0" /> {shop.supportEmail}
                </a>
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500">Repair</p>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 lg:flex lg:flex-col">
              <Link to="/?book=1" className="transition fx-acctext-hover">Book a repair</Link>
              <Link to="/track-repair" className="transition fx-acctext-hover">Track my repair</Link>
              <Link to="/estimate" className="transition fx-acctext-hover">Estimate calculator</Link>
              <Link to="/queue" className="transition fx-acctext-hover">Walk-in queue</Link>
              <Link to="/contact" className="transition fx-acctext-hover">Contact / message us</Link>
              <Link to="/download" className="transition fx-acctext-hover">Download the app</Link>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500">Info</p>
            <div className="flex flex-col gap-1.5">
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
              {shop.messengerUrl ? (
                <a
                  href={shop.messengerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 transition fx-acctext-hover"
                >
                  <MessageCircle size={15} /> Message us on Messenger
                </a>
              ) : null}
            </div>
            <p>
              {shop.priceNote || "Price is confirmed after check-up, before repair."}{" "}
              {shop.warrantyPolicyText ||
                (shop.warrantyDays
                  ? `Repairs include a ${shop.warrantyDays}-day warranty. Details are confirmed before repair.`
                  : "Warranty details are confirmed before repair.")}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-white/10 pt-3 text-xs">
          <span className="text-slate-500">© {new Date().getFullYear()} {settings.storeName}</span>
          <span className="text-slate-500">All rights reserved.</span>
        </div>
      </div>
    </footer>
  );
}
