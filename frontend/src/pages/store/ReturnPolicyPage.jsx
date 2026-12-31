import { Link } from "react-router-dom";
import InfoPageShell from "../../components/common/InfoPageShell";
import { useStoreSettings } from "../../context/StoreSettingsContext";

// Repair warranty / return guidance. No invented warranty period,
// refund window, or support email: values come from admin shop
// settings and blank items are hidden. (The /return-policy route
// currently redirects to /terms; this page stays correct if routed.)
export default function ReturnPolicyPage() {
  const { settings } = useStoreSettings();
  const shop = settings.shop || {};
  const facebookUrl = settings.socialLinks?.facebook || "";

  return (
    <InfoPageShell
      eyebrow="Warranty and Returns"
      title="If a repair has a problem"
      description="Tell us as soon as you notice a problem after pickup so we can check the unit and confirm what the warranty covers."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-[28px] border border-white/10 bg-white/5 p-6">
          <h2 className="text-2xl font-semibold text-white">Warranty</h2>
          <div className="mt-4 space-y-3 text-slate-300">
            <p>
              {shop.warrantyPolicyText ||
                (shop.warrantyDays
                  ? `Repairs include a ${shop.warrantyDays}-day warranty.`
                  : "Warranty details are confirmed before repair.")}
            </p>
            <p>
              Keep your request number and claim code, if one was issued, so we can find
              your repair record.
            </p>
            <p>
              Damage from drops, liquid, misuse, or another repair after pickup may not be
              covered. The unit is checked first before any decision.
            </p>
          </div>
        </section>

        <section className="rounded-[28px] border border-white/10 bg-white/5 p-6">
          <h2 className="text-2xl font-semibold text-white">How to ask for help</h2>
          <div className="mt-4 space-y-3 text-slate-300">
            <p>
              Message us through the{" "}
              <Link to="/contact" className="text-slate-100 hover:text-white">contact page</Link>
              {shop.messengerUrl ? (
                <>
                  {", "}
                  <a href={shop.messengerUrl} target="_blank" rel="noreferrer" className="text-slate-100 hover:text-white">Messenger</a>
                </>
              ) : null}
              {facebookUrl ? (
                <>
                  {", or our "}
                  <a href={facebookUrl} target="_blank" rel="noreferrer" className="text-slate-100 hover:text-white">Facebook Page</a>
                </>
              ) : null}
              {shop.supportEmail ? (
                <>
                  {", or email "}
                  <a href={`mailto:${shop.supportEmail}`} className="break-all text-slate-100 hover:text-white">{shop.supportEmail}</a>
                </>
              ) : null}
              {shop.contactNumber ? <>{" "}or call/text {shop.contactNumber}</> : null}
              .
            </p>
            <p>Include your request number, the device model, and a clear description or photo of the problem.</p>
            <p>Wait for our reply and drop-off instructions before bringing the unit back.</p>
          </div>
        </section>
      </div>

      <section className="rounded-[28px] border border-white/10 bg-white/5 p-6">
        <h2 className="text-2xl font-semibold text-white">After we check the unit</h2>
        <div className="mt-4 space-y-3 text-slate-300">
          <p>
            If the problem is covered, we will confirm the fix and timing with you before
            doing any work.
          </p>
          <p>
            If it is not covered, we will explain the check-up result and the price first.
            No repair proceeds without your approval.
          </p>
          {(shop.addressLine || shop.location || shop.hours) && (
            <p>
              {shop.addressLine || shop.location}
              {shop.hours ? ` - ${shop.hours}` : ""}
            </p>
          )}
        </div>
      </section>
    </InfoPageShell>
  );
}
