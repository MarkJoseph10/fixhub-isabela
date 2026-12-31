import { Link } from "react-router-dom";
import InfoPageShell from "../../components/common/InfoPageShell";
import { useStoreSettings } from "../../context/StoreSettingsContext";

export default function PrivacyPolicyPage() {
  const { settings } = useStoreSettings();
  const shop = settings.shop || {};
  const facebookUrl = settings.socialLinks?.facebook || "";
  return (
    <InfoPageShell
      eyebrow="Privacy Policy"
      title="How FixHub Isabela handles customer data"
      description="We only collect the information needed to handle your repair and contact you about it."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-[28px] border border-white/10 bg-white/5 p-6">
          <h2 className="text-2xl font-semibold text-white">Information we collect</h2>
          <div className="mt-4 space-y-3 text-slate-300">
            <p>When you book a repair, we collect your name, contact number, device details, and a description of the problem. If you create an account, we also keep your email address.</p>
            <p>Photos or videos you upload about the damage are kept with your repair request.</p>
          </div>
        </section>
        <section className="rounded-[28px] border border-white/10 bg-white/5 p-6">
          <h2 className="text-2xl font-semibold text-white">How your data is used</h2>
          <div className="mt-4 space-y-3 text-slate-300">
            <p>Your data is used to check your unit, send your quote, update you on repair status, and arrange pickup.</p>
            <p>Hosting and file-storage providers process data only to run this site and store repair attachments.</p>
          </div>
        </section>
      </div>
      <section className="rounded-[28px] border border-white/10 bg-white/5 p-6">
        <h2 className="text-2xl font-semibold text-white">Your privacy matters</h2>
        <div className="mt-4 space-y-3 text-slate-300">
          <p>We do not sell your personal data to other companies.</p>
          <p>Repair tracking needs both your request number and the contact number you booked with.</p>
          <p>
            For privacy questions, message us through the{" "}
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
            .
          </p>
        </div>
      </section>
    </InfoPageShell>
  );
}
