import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Calculator, LoaderCircle, MessageCircle, Wrench } from "lucide-react";
import api from "../../api/client";
import { peso } from "../../utils/commerce";
import { FALLBACK_REPAIR_SERVICES, groupRepairServices } from "../../utils/repairServices";
import {
  ESTIMATE_CHOICES,
  deviceLabel,
  issueChoiceFor,
  issueChoicesForService,
  servicesForDevice,
  shortServiceLabel
} from "../../utils/estimateChoices";
import { ChoiceCard, ChoiceGrid, SummaryChips, WizardSteps } from "../../components/repair/EstimateChoiceUi";
import { OpsNotice, opsError, opsGhostBtn, opsInputClass, opsPrimaryBtn } from "../../components/repair/opsUi";

// Public estimate: pick device -> service -> issue. The only free text
// is the unit Brand and Model (MJ, Jan 1); everything else is choices.
// A price range shows only when an admin rate matches the picks; no rate
// means no price, never an invented one.
const STEPS = ["Device", "Service", "Issue", "Estimate"];

export default function EstimatePage() {
  const [services, setServices] = useState(FALLBACK_REPAIR_SERVICES);
  const [step, setStep] = useState(0);
  const [deviceType, setDeviceType] = useState("");
  const [serviceKey, setServiceKey] = useState("");
  const [issueKey, setIssueKey] = useState("");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const topRef = useRef(null);

  useEffect(() => {
    api
      .get("/repairs/options")
      .then(({ data }) => {
        if (Array.isArray(data.services) && data.services.length) setServices(data.services);
      })
      .catch(() => {});
  }, []);

  const deviceServices = useMemo(() => servicesForDevice(deviceType, services), [deviceType, services]);
  const service = services.find((item) => item.key === serviceKey) || null;
  const issue = issueChoiceFor(serviceKey, issueKey);

  function go(next) {
    setStep(next);
    setError("");
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function pickDevice(key) {
    setDeviceType(key);
    // Keep the service only if it still fits the new device.
    if (serviceKey && !servicesForDevice(key, services).some((item) => item.key === serviceKey)) {
      setServiceKey("");
      setIssueKey("");
    }
    setResult(null);
    go(1);
  }

  function pickService(key) {
    if (key !== serviceKey) setIssueKey("");
    setServiceKey(key);
    setResult(null);
    go(2);
  }

  function pickIssue(key) {
    setIssueKey(key);
    setResult(null);
    go(3);
  }

  async function submit() {
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const { data } = await api.post("/repairs/estimate", {
        serviceKey,
        deviceType: deviceType === "not_sure" ? "" : deviceType,
        issueKey,
        brand: brand.trim(),
        model: model.trim()
      });
      setResult(data.estimate);
    } catch (e) {
      setError(opsError(e, "Could not compute right now. Please check your connection and try again."));
    } finally {
      setBusy(false);
    }
  }

  const unitLabel = [brand.trim(), model.trim()].filter(Boolean).join(" ");
  const summary = [
    { label: "Device", value: deviceType ? deviceLabel(deviceType) : "", onChange: () => go(0) },
    { label: "Service", value: service ? shortServiceLabel(service) : "", onChange: () => go(1) },
    { label: "Issue", value: issue?.label || "", onChange: () => go(2) },
    ...(unitLabel ? [{ label: "Unit", value: unitLabel, onChange: () => go(3) }] : [])
  ];
  const bookParams = new URLSearchParams({ book: "1" });
  if (brand.trim()) bookParams.set("brand", brand.trim());
  if (model.trim()) bookParams.set("model", model.trim());
  if (deviceType && deviceType !== "not_sure") bookParams.set("deviceType", deviceType);
  if (serviceKey) bookParams.set("serviceKey", serviceKey);
  const bookTo = `/?${bookParams.toString()}`;

  return (
    <main className="page-shell py-4 sm:py-8">
      <div className="mx-auto max-w-2xl" ref={topRef}>
        <h1 className="text-2xl font-semibold sm:text-3xl" style={{ color: "var(--fx-text)" }}>
          How much is the repair?
        </h1>
        <p className="mt-1 text-xs leading-5 sm:text-sm sm:leading-6" style={{ color: "var(--fx-dim)" }}>
          Just tap your answers. The only typing is your unit brand and model, and even that is
          optional. You will see a price range only if one is set for
          your picks; the final price is confirmed after the unit is checked, before any repair starts.
        </p>

        <div className="fx-card mt-4 space-y-4 rounded-[20px] p-4 sm:p-5">
          <WizardSteps steps={STEPS} current={step} onJump={go} />
          <SummaryChips items={summary} />
          <OpsNotice error={error} />

          {step === 0 ? (
            <section>
              <h2 className="text-base font-bold" style={{ color: "var(--fx-text)" }}>
                What device is it?
              </h2>
              <div className="mt-3">
                <ChoiceGrid>
                  {ESTIMATE_CHOICES.devices.map((device) => (
                    <ChoiceCard
                      key={device.key}
                      label={device.label}
                      hint={device.hint}
                      selected={deviceType === device.key}
                      onClick={() => pickDevice(device.key)}
                    />
                  ))}
                </ChoiceGrid>
              </div>
            </section>
          ) : null}

          {step === 1 ? (
            <section>
              <h2 className="text-base font-bold" style={{ color: "var(--fx-text)" }}>
                What service do you need?
              </h2>
              <p className="mt-1 text-xs" style={{ color: "var(--fx-dim)" }}>
                Showing services for {deviceLabel(deviceType).toLowerCase()}. Not sure? Pick the
                closest one, or an “other / check-up” service.
              </p>
              <div className="mt-3 space-y-4">
                {groupRepairServices(deviceServices).map((group) => (
                  <div key={group.key}>
                    {deviceType === "not_sure" || groupRepairServices(deviceServices).length > 1 ? (
                      <h3 className="fx-eyebrow mb-2">{group.label}</h3>
                    ) : null}
                    <ChoiceGrid>
                      {group.services.map((item) => (
                        <ChoiceCard
                          key={item.key}
                          label={shortServiceLabel(item)}
                          hint={item.description}
                          selected={serviceKey === item.key}
                          onClick={() => pickService(item.key)}
                        />
                      ))}
                    </ChoiceGrid>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {step === 2 ? (
            <section>
              <h2 className="text-base font-bold" style={{ color: "var(--fx-text)" }}>
                What is the issue?
              </h2>
              <p className="mt-1 text-xs" style={{ color: "var(--fx-dim)" }}>
                Pick the closest one. “Other / not sure” is fine too.
              </p>
              <div className="mt-3">
                <ChoiceGrid>
                  {issueChoicesForService(serviceKey).map((choice) => (
                    <ChoiceCard
                      key={choice.key}
                      label={choice.label}
                      selected={issueKey === choice.key}
                      onClick={() => pickIssue(choice.key)}
                    />
                  ))}
                </ChoiceGrid>
              </div>
            </section>
          ) : null}

          {step === 3 ? (
            <section>
              <h2 className="text-base font-bold" style={{ color: "var(--fx-text)" }}>
                Ready to check
              </h2>
              <ul className="mt-2 space-y-1 text-sm" style={{ color: "var(--fx-dim)" }}>
                <li>Device: <strong style={{ color: "var(--fx-text)" }}>{deviceLabel(deviceType)}</strong></li>
                <li>Service: <strong style={{ color: "var(--fx-text)" }}>{service ? shortServiceLabel(service) : ""}</strong></li>
                <li>Issue: <strong style={{ color: "var(--fx-text)" }}>{issue?.label || ""}</strong></li>
                {unitLabel ? (
                  <li>Unit: <strong style={{ color: "var(--fx-text)" }}>{unitLabel}</strong></li>
                ) : null}
              </ul>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold" style={{ color: "var(--fx-dim)" }} htmlFor="est-brand">
                    Brand (optional)
                  </label>
                  <input
                    id="est-brand"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    className={`${opsInputClass} mt-1.5`}
                    placeholder="e.g. Infinix"
                    maxLength={60}
                    autoComplete="off"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold" style={{ color: "var(--fx-dim)" }} htmlFor="est-model">
                    Model (optional)
                  </label>
                  <input
                    id="est-model"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className={`${opsInputClass} mt-1.5`}
                    placeholder="e.g. Smart 8"
                    maxLength={60}
                    autoComplete="off"
                  />
                </div>
              </div>
              <p className="mt-2 text-xs leading-5" style={{ color: "var(--fx-dim)" }}>
                Brand and model help us prepare the right part. The price range comes from your
                device, service, and issue picks above.
              </p>
              <button type="button" onClick={submit} disabled={busy || !serviceKey || !issueKey} className={`${opsPrimaryBtn} mt-4 w-full py-3.5`}>
                {busy ? <LoaderCircle size={16} className="animate-spin" /> : <Calculator size={16} />}
                {busy ? "Checking..." : "Get estimate"}
              </button>

              {result ? (
                <div className="mt-4 rounded-2xl border p-4" style={{ borderColor: "var(--fx-line)", background: "var(--fx-chip)" }}>
                  {result.hasEstimate ? (
                    <>
                      <p className="text-sm" style={{ color: "var(--fx-dim)" }}>Estimated price range</p>
                      <p className="mt-1 text-3xl font-semibold" style={{ color: "var(--fx-text)" }}>
                        {peso(result.minPrice)} - {peso(result.maxPrice)}
                      </p>
                      {result.note ? (
                        <p className="mt-2 text-sm" style={{ color: "var(--fx-dim)" }}>{result.note}</p>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <p className="text-base font-bold" style={{ color: "var(--fx-text)" }}>
                        No price range is set for this yet
                      </p>
                      <p className="mt-1 text-sm leading-6" style={{ color: "var(--fx-dim)" }}>
                        {result.message}
                      </p>
                    </>
                  )}
                  <p className="mt-3 rounded-2xl border border-amber-300/20 bg-amber-400/10 p-3 text-sm leading-6 text-amber-50">
                    {result.disclaimer}
                  </p>
                  {unitLabel ? (
                    <p className="mt-3 text-sm" style={{ color: "var(--fx-dim)" }}>
                      Unit: <strong style={{ color: "var(--fx-text)" }}>{unitLabel}</strong>
                      {" · "}{deviceLabel(deviceType)} · {service ? shortServiceLabel(service) : ""} · {issue?.label || ""}
                    </p>
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-2.5">
                    <Link to={bookTo} className={opsPrimaryBtn}>
                      <Wrench size={15} /> Book a repair
                    </Link>
                    <Link to="/contact" className={opsGhostBtn}>
                      <MessageCircle size={15} /> Message us
                    </Link>
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}

          {step > 0 ? (
            <button type="button" onClick={() => go(step - 1)} className={opsGhostBtn}>
              <ArrowLeft size={15} /> Back
            </button>
          ) : null}
        </div>

        <div className="mt-4 flex flex-wrap gap-2.5">
          <Link to={bookTo} className={opsGhostBtn}><Wrench size={15} /> Book a repair</Link>
          <Link to="/contact" className={opsGhostBtn}><MessageCircle size={15} /> Message us</Link>
          <Link to="/track-repair" className={opsGhostBtn}>Track my repair</Link>
          <Link to="/queue" className={opsGhostBtn}>Walk-in queue</Link>
        </div>
      </div>
    </main>
  );
}
