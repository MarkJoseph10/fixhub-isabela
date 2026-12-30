import { Link } from "react-router-dom";
import InfoPageShell from "../../components/common/InfoPageShell";

export default function TermsPage() {
  return (
    <InfoPageShell
      eyebrow="Terms of Service"
      title="Terms for repair service at FixHub Isabela"
      description="How booking, pricing, payment, and pickup work for phone, laptop, and computer services in Aurora, Isabela."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-[28px] border border-white/10 bg-white/5 p-6">
          <h2 className="text-2xl font-semibold text-white">Booking and scope</h2>
          <div className="mt-4 space-y-3 text-slate-300">
            <p>Please give accurate contact details, device model, and problem description when booking.</p>
            <p>Our services are grouped into Phone Services (LCD/screen, battery, charging port, power/volume buttons, speaker/earpiece, camera, back cover, and any other phone part replacement), Laptop Services (LCD/screen, battery, keyboard, SSD/HDD and RAM upgrades, charger/charging port, fan cleaning/thermal paste, and any other laptop part replacement), Computer Services (any desktop computer part replacement, custom PC builds part by part, PC upgrades, cleaning/maintenance, and troubleshooting/check-up), and Software Services (Windows/OS installation, drivers/software installation, virus removal/cleanup, data backup/transfer, password/account help for your own device, and software troubleshooting).</p>
            <p>Back up your files before drop-off when possible.</p>
          </div>
        </section>
        <section className="rounded-[28px] border border-white/10 bg-white/5 p-6">
          <h2 className="text-2xl font-semibold text-white">Price, payment, and warranty</h2>
          <div className="mt-4 space-y-3 text-slate-300">
            <p>You get a price range after check-up. The final price is confirmed with you before any repair starts, and repair only proceeds after you approve it.</p>
            <p>Payment is on pickup, by cash or GCash, unless agreed otherwise before repair.</p>
            <p>Warranty details are confirmed before repair.</p>
          </div>
        </section>
      </div>
      <section className="rounded-[28px] border border-white/10 bg-white/5 p-6">
        <h2 className="text-2xl font-semibold text-white">Pickup and support</h2>
        <div className="mt-4 space-y-3 text-slate-300">
          <p>Track your repair anytime with your request number and contact number. Bring the claim code given to you when picking up, if one was issued.</p>
          <p>
            Questions about a repair? Message us through the{" "}
            <Link to="/contact" className="text-slate-100 hover:text-white">contact page</Link>{" "}
            and include your request number.
          </p>
        </div>
      </section>
    </InfoPageShell>
  );
}
