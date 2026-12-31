import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import AdminPageNav from "../../components/admin/AdminPageNav";
import { AlertTriangle, ExternalLink, LoaderCircle, Pencil, Plus, Trash2 } from "lucide-react";
import api from "../../api/client";
import LoadingScreen from "../../components/common/LoadingScreen";
import { peso } from "../../utils/commerce";
import {
  FALLBACK_REPAIR_SERVICES,
  groupRepairServices,
  repairServiceCategoryLabel
} from "../../utils/repairServices";
import {
  ESTIMATE_CHOICES,
  deviceLabel,
  estimateCoverage,
  isDuplicateRate,
  issueChoiceFor,
  issueChoicesForService,
  issueKeyForLegacyKeyword,
  overlappingRates,
  servicesForDevice,
  shortServiceLabel
} from "../../utils/estimateChoices";
import { ChoiceCard, ChoiceGrid, SummaryChips } from "../../components/repair/EstimateChoiceUi";
import {
  OpsNotice,
  OpsPageHead,
  opsCardClass,
  opsError,
  opsGhostBtn,
  opsInputClass,
  opsLabelClass,
  opsPrimaryBtn
} from "../../components/repair/opsUi";

// Admin estimate rates: guided choices, same picks the customer makes.
// A customer sees a price range only when an active rate matches their
// device + service + issue picks. No rate = no price; never invented.
const ALL_ISSUES = "__all__";
const CUSTOM_KEYWORD = "__custom__";
const CATEGORY_DEVICE = { phone: "phone", laptop: "laptop", computer: "computer", software: "" };

const emptyForm = {
  deviceType: "",
  serviceKey: "",
  issueKey: ALL_ISSUES,
  issueKeyword: "",
  minPrice: "",
  maxPrice: "",
  note: "",
  active: true
};

function rateIssueLabel(rate) {
  if (rate.issueKey) return issueChoiceFor(rate.serviceKey, rate.issueKey)?.label || rate.issueKey;
  if (rate.issueKeyword) {
    const mapped = issueKeyForLegacyKeyword(rate.serviceKey, rate.issueKeyword);
    if (mapped) return `${issueChoiceFor(rate.serviceKey, mapped)?.label || mapped} (older rate)`;
    return `Older keyword rate: "${rate.issueKeyword}"`;
  }
  return "All issues";
}

export default function AdminEstimatePage({ view = "list" }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { id: editId } = useParams();
  const [rates, setRates] = useState([]);
  const [services, setServices] = useState(FALLBACK_REPAIR_SERVICES);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState(location.state?.message || "");
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [busy, setBusy] = useState(false);
  const [template, setTemplate] = useState({});
  const [templateBusy, setTemplateBusy] = useState(false);

  async function load() {
    const { data } = await api.get("/repairs/admin/estimate-rates");
    setRates(data.rates || []);
    if (Array.isArray(data.services) && data.services.length) setServices(data.services);
    return data;
  }

  useEffect(() => {
    load()
      .catch((e) => setError(opsError(e, "Could not load the estimate rates. Please tap Retry.")))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // New-rate prefill from coverage quick-add links (?service=&device=&issue=).
  useEffect(() => {
    if (view !== "new") return;
    const serviceKey = searchParams.get("service") || "";
    const deviceType = searchParams.get("device") || "";
    const issueKey = searchParams.get("issue") || "";
    setForm((current) => ({
      ...current,
      serviceKey: serviceKey || current.serviceKey,
      deviceType,
      issueKey: issueKey || ALL_ISSUES
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  useEffect(() => {
    if (view === "edit" && editId && rates.length && editingId !== editId) {
      const rate = rates.find((item) => String(item._id) === String(editId));
      if (rate) edit(rate);
      else setError("That rate was not found. It may have been deleted.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, editId, rates]);

  const coverage = useMemo(() => estimateCoverage(services, rates), [services, rates]);
  const coveredCount = coverage.filter((row) => row.hasActive).length;
  const formServices = useMemo(
    () => servicesForDevice(form.deviceType || "not_sure", services),
    [form.deviceType, services]
  );
  const formService = services.find((item) => item.key === form.serviceKey) || null;

  const candidate = useMemo(() => {
    const issueKey = form.issueKey.startsWith("__") ? "" : form.issueKey;
    return {
      _id: editingId || undefined,
      serviceKey: form.serviceKey,
      deviceType: form.deviceType,
      issueKey,
      issueKeyword:
        form.issueKey === CUSTOM_KEYWORD
          ? form.issueKeyword.trim()
          : issueKey
            ? (issueChoiceFor(form.serviceKey, issueKey)?.keywords || "").split(" ")[0] || ""
            : "",
      minPrice: Number(form.minPrice),
      maxPrice: Number(form.maxPrice),
      note: form.note.trim(),
      active: form.active
    };
  }, [form, editingId]);

  const overlaps = useMemo(
    () => (form.serviceKey ? overlappingRates(rates, candidate) : []),
    [rates, candidate, form.serviceKey]
  );
  const duplicate = useMemo(
    () => rates.some((rate) => isDuplicateRate(rate, candidate)),
    [rates, candidate]
  );
  const priceValid =
    form.minPrice !== "" &&
    form.maxPrice !== "" &&
    Number.isFinite(candidate.minPrice) &&
    Number.isFinite(candidate.maxPrice) &&
    candidate.minPrice >= 0 &&
    candidate.maxPrice >= candidate.minPrice;

  function pickDevice(deviceType) {
    setForm((current) => {
      const keepService =
        current.serviceKey &&
        servicesForDevice(deviceType || "not_sure", services).some((item) => item.key === current.serviceKey);
      return {
        ...current,
        deviceType,
        serviceKey: keepService ? current.serviceKey : "",
        issueKey: keepService ? current.issueKey : ALL_ISSUES
      };
    });
  }

  function pickService(serviceKey) {
    setForm((current) => ({
      ...current,
      serviceKey,
      issueKey: current.serviceKey === serviceKey ? current.issueKey : ALL_ISSUES,
      issueKeyword: current.serviceKey === serviceKey ? current.issueKeyword : ""
    }));
  }

  async function submit(event) {
    event.preventDefault();
    if (!form.serviceKey) {
      setError("Pick a service first (step 2).");
      return;
    }
    if (!priceValid) {
      setError("Enter a valid price range. Maximum must be at least the minimum.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { data } = editingId
        ? await api.patch(`/repairs/admin/estimate-rates/${editingId}`, candidate)
        : await api.post("/repairs/admin/estimate-rates", candidate);
      navigate("/admin/estimate", {
        state: { message: [data.message, data.overlapWarning].filter(Boolean).join(" ") }
      });
    } catch (e) {
      setError(opsError(e, "The rate was not saved. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  function edit(rate) {
    setEditingId(rate._id);
    // Older keyword rates convert to their issue choice when one matches;
    // saving then stores the choice key instead of the typed word.
    const mappedKey =
      !rate.issueKey && rate.issueKeyword
        ? issueKeyForLegacyKeyword(rate.serviceKey, rate.issueKeyword)
        : "";
    setForm({
      deviceType: rate.deviceType || "",
      serviceKey: rate.serviceKey,
      issueKey: rate.issueKey || mappedKey || (rate.issueKeyword ? CUSTOM_KEYWORD : ALL_ISSUES),
      issueKeyword: rate.issueKeyword || "",
      minPrice: String(rate.minPrice),
      maxPrice: String(rate.maxPrice),
      note: rate.note || "",
      active: rate.active
    });
  }

  async function remove(rate) {
    if (!window.confirm("Delete this estimate rate?")) return;
    try {
      const { data } = await api.delete(`/repairs/admin/estimate-rates/${rate._id}`);
      setMessage(data.message);
      await load();
    } catch (e) {
      setError(opsError(e, "The rate was not deleted. Please try again."));
    }
  }

  async function saveTemplate() {
    const rows = services
      .map((service) => {
        const entry = template[service.key] || {};
        if (entry.min === undefined || entry.min === "" || entry.max === undefined || entry.max === "") return null;
        return {
          serviceKey: service.key,
          deviceType: CATEGORY_DEVICE[service.category] ?? "",
          issueKey: "",
          issueKeyword: "",
          minPrice: Number(entry.min),
          maxPrice: Number(entry.max),
          note: entry.note || "",
          active: true
        };
      })
      .filter(Boolean);
    if (!rows.length) {
      setError("Fill in at least one min and max price in the starter template first.");
      return;
    }
    const invalid = rows.find(
      (row) => !Number.isFinite(row.minPrice) || !Number.isFinite(row.maxPrice) || row.minPrice < 0 || row.maxPrice < row.minPrice
    );
    if (invalid) {
      setError("One template row has an invalid price range. Maximum must be at least the minimum.");
      return;
    }
    setTemplateBusy(true);
    setError("");
    try {
      const { data } = await api.post("/repairs/admin/estimate-rates/bulk", { rates: rows });
      setMessage(
        `${data.message}${data.overlapCount ? ` ${data.overlapCount} overlap existing active rate(s); the more specific rate wins.` : ""}`
      );
      setTemplate({});
      await load();
    } catch (e) {
      setError(opsError(e, "The template rates were not saved. Please try again."));
    } finally {
      setTemplateBusy(false);
    }
  }

  const serviceLabel = (key) => {
    const label = services.find((s) => s.key === key)?.label || key;
    const category = repairServiceCategoryLabel(key, services);
    return category ? `${category} - ${label}` : label;
  };

  if (loading) return <LoadingScreen label="Loading estimate rates..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <OpsPageHead
          title={view === "list" ? "Estimate rates" : editingId ? "Edit estimate rate" : "Add estimate rate"}
          description={
            view === "list"
              ? "Purpose: set the price ranges customers see in the public estimate. Customer picks device, service, and issue type; if an active rate matches, they see your range. No matching rate means no price shown."
              : "4 steps: 1 Device, 2 Service, 3 Issue type, 4 Price range. Everything is picked from choices, except your prices and the optional note. No typing of issue words."
          }
        />
        <div className="flex flex-wrap gap-2">
          <Link to="/estimate" className={opsGhostBtn}>
            <ExternalLink size={15} /> Public calculator
          </Link>
          {view === "list" ? (
            <Link to="/admin/estimate/new" className={opsPrimaryBtn}><Plus size={15} /> Add rate</Link>
          ) : null}
        </div>
      </div>
      <OpsNotice error={error} message={message} onRetry={() => { setError(""); load().catch((e) => setError(opsError(e, "Still could not load. Please try again."))); }} />

      {view !== "list" ? <AdminPageNav backTo="/admin/estimate" backLabel="Estimate rates" /> : null}

      {view !== "list" ? (
        <form onSubmit={submit} className={`${opsCardClass} space-y-6`}>
          <div className="rounded-2xl border p-4" style={{ borderColor: "var(--fx-acc1)", background: "var(--fx-accsoft)" }}>
            <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--fx-dim)" }}>
              Your rate so far
            </p>
            <p className="mt-1 text-base font-bold leading-6" style={{ color: "var(--fx-text)" }}>
              {deviceLabel(form.deviceType)}
              {" > "}
              {formService ? shortServiceLabel(formService) : "pick a service"}
              {" > "}
              {form.issueKey === ALL_ISSUES
                ? "All issues"
                : form.issueKey === CUSTOM_KEYWORD
                  ? `Older keyword "${form.issueKeyword}"`
                  : issueChoiceFor(form.serviceKey, form.issueKey)?.label || "pick an issue type"}
              {" > "}
              {priceValid ? `${peso(candidate.minPrice)}-${peso(candidate.maxPrice)}` : "enter your price range"}
            </p>
            <ol className="mt-3 flex flex-wrap gap-1.5 text-xs font-bold">
              {[
                ["1 Device", true],
                ["2 Service", Boolean(form.serviceKey)],
                ["3 Issue type", Boolean(form.serviceKey)],
                ["4 Price range", priceValid]
              ].map(([label, done]) => (
                <li
                  key={label}
                  className="rounded-full border px-2.5 py-1"
                  style={{
                    borderColor: "var(--fx-line)",
                    background: "var(--fx-chip)",
                    color: done ? "var(--fx-text)" : "var(--fx-faint)"
                  }}
                >
                  {label}{done ? " ✓" : ""}
                </li>
              ))}
            </ol>
          </div>
          <SummaryChips
            items={[
              { label: "Device", value: deviceLabel(form.deviceType) },
              { label: "Service", value: formService ? shortServiceLabel(formService) : "" },
              {
                label: "Issue",
                value:
                  form.issueKey === ALL_ISSUES
                    ? "All issues"
                    : form.issueKey === CUSTOM_KEYWORD
                      ? `Older keyword "${form.issueKeyword}"`
                      : issueChoiceFor(form.serviceKey, form.issueKey)?.label || ""
              }
            ]}
          />

          <section>
            <h2 className="text-base font-bold" style={{ color: "var(--fx-text)" }}>Step 1 of 4 — Device</h2>
            <p className="mt-1 text-xs" style={{ color: "var(--fx-dim)" }}>
              “All devices” matches every customer pick. Pick one device for a device-specific price.
            </p>
            <div className="mt-3">
              <ChoiceGrid columns="sm:grid-cols-3">
                <ChoiceCard label="All devices" selected={form.deviceType === ""} onClick={() => pickDevice("")} />
                {ESTIMATE_CHOICES.devices
                  .filter((device) => device.key !== "not_sure")
                  .map((device) => (
                    <ChoiceCard
                      key={device.key}
                      label={device.label}
                      selected={form.deviceType === device.key}
                      onClick={() => pickDevice(device.key)}
                    />
                  ))}
              </ChoiceGrid>
            </div>
          </section>

          <section>
            <h2 className="text-base font-bold" style={{ color: "var(--fx-text)" }}>Step 2 of 4 — Service</h2>
            <div className="mt-3 space-y-4">
              {groupRepairServices(formServices).map((group) => (
                <div key={group.key}>
                  <h3 className="fx-eyebrow mb-2">{group.label}</h3>
                  <ChoiceGrid columns="sm:grid-cols-2 lg:grid-cols-3">
                    {group.services.map((item) => (
                      <ChoiceCard
                        key={item.key}
                        label={shortServiceLabel(item)}
                        selected={form.serviceKey === item.key}
                        onClick={() => pickService(item.key)}
                      />
                    ))}
                  </ChoiceGrid>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h2 className="text-base font-bold" style={{ color: "var(--fx-text)" }}>Step 3 of 4 — Issue type</h2>
            {!form.serviceKey ? (
              <p className="mt-2 text-sm" style={{ color: "var(--fx-dim)" }}>Pick a service first; its issue choices will show here.</p>
            ) : (
              <>
                <p className="mt-1 text-xs" style={{ color: "var(--fx-dim)" }}>
                  “All issues” covers every issue pick for this service. Pick one issue for a more
                  specific price; specific rates win over “All issues”.
                </p>
                <div className="mt-3">
                  <ChoiceGrid columns="sm:grid-cols-2 lg:grid-cols-3">
                    <ChoiceCard
                      label="All issues"
                      hint="One price range for this service"
                      selected={form.issueKey === ALL_ISSUES}
                      onClick={() => setForm((c) => ({ ...c, issueKey: ALL_ISSUES }))}
                    />
                    {issueChoicesForService(form.serviceKey).map((choice) => (
                      <ChoiceCard
                        key={choice.key}
                        label={choice.label}
                        selected={form.issueKey === choice.key}
                        onClick={() => setForm((c) => ({ ...c, issueKey: choice.key }))}
                      />
                    ))}
                    {form.issueKey === CUSTOM_KEYWORD ? (
                      <ChoiceCard
                        label={`Older keyword rate: "${form.issueKeyword}"`}
                        hint="Still works as saved. Pick an issue choice or All issues above to replace it. Issue types are picked, never typed."
                        selected
                        onClick={() => {}}
                      />
                    ) : null}
                  </ChoiceGrid>
                </div>
              </>
            )}
          </section>

          <section>
            <h2 className="text-base font-bold" style={{ color: "var(--fx-text)" }}>Step 4 of 4 — Price range</h2>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div>
                <label className={opsLabelClass} htmlFor="rate-min">Min price (₱)</label>
                <input id="rate-min" required type="number" min="0" inputMode="numeric" value={form.minPrice} onChange={(e) => setForm((c) => ({ ...c, minPrice: e.target.value }))} className={opsInputClass} placeholder="You set this" />
              </div>
              <div>
                <label className={opsLabelClass} htmlFor="rate-max">Max price (₱)</label>
                <input id="rate-max" required type="number" min="0" inputMode="numeric" value={form.maxPrice} onChange={(e) => setForm((c) => ({ ...c, maxPrice: e.target.value }))} className={opsInputClass} placeholder="You set this" />
              </div>
            </div>
            <p className="mt-3 text-xs font-semibold" style={{ color: "var(--fx-dim)" }}>Note shown to the customer (optional, tap one or write your own)</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {ESTIMATE_CHOICES.notePresets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setForm((c) => ({ ...c, note: c.note === preset ? "" : preset }))}
                  className="fx-chip-btn"
                  style={form.note === preset ? { borderColor: "var(--fx-acc1)", background: "var(--fx-accsoft)" } : undefined}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              aria-label="Custom note"
              value={form.note}
              onChange={(e) => setForm((c) => ({ ...c, note: e.target.value }))}
              className={`${opsInputClass} mt-2`}
              placeholder="Custom note (optional)"
            />
            <label className="mt-4 flex cursor-pointer items-center gap-3 text-sm" style={{ color: "var(--fx-text)" }}>
              <input type="checkbox" checked={form.active} onChange={(e) => setForm((c) => ({ ...c, active: e.target.checked }))} className="h-4 w-4" />
              Active in the public calculator
            </label>
          </section>

          <section className="rounded-2xl border p-4" style={{ borderColor: "var(--fx-line)", background: "var(--fx-chip)" }}>
            <h2 className="text-sm font-bold" style={{ color: "var(--fx-text)" }}>Customer preview</h2>
            {!form.serviceKey ? (
              <p className="mt-1 text-sm" style={{ color: "var(--fx-dim)" }}>Pick a service to preview what the customer sees.</p>
            ) : !form.active ? (
              <p className="mt-1 text-sm" style={{ color: "var(--fx-dim)" }}>
                This rate is inactive, so customers see <strong>no price</strong> from it. They get the
                “book or message us” message instead.
              </p>
            ) : priceValid ? (
              <p className="mt-1 text-sm leading-6" style={{ color: "var(--fx-dim)" }}>
                Customer picks <strong style={{ color: "var(--fx-text)" }}>{deviceLabel(form.deviceType)}</strong> →{" "}
                <strong style={{ color: "var(--fx-text)" }}>{shortServiceLabel(formService)}</strong> →{" "}
                <strong style={{ color: "var(--fx-text)" }}>
                  {form.issueKey === ALL_ISSUES ? "any issue" : issueChoiceFor(form.serviceKey, form.issueKey)?.label || `older keyword "${form.issueKeyword}"`}
                </strong>{" "}
                and sees{" "}
                <strong className="text-base" style={{ color: "var(--fx-text)" }}>
                  {peso(candidate.minPrice)} - {peso(candidate.maxPrice)}
                </strong>
                {form.note ? <> with note “{form.note}”</> : null}.
              </p>
            ) : (
              <p className="mt-1 text-sm" style={{ color: "var(--fx-dim)" }}>
                Enter your min and max price to preview the range. Until a matching active rate is
                saved, customers see no price for this pick.
              </p>
            )}
            {duplicate ? (
              <p className="mt-2 flex items-start gap-2 text-sm font-semibold" style={{ color: "var(--fx-warn)" }}>
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                A rate with the exact same device, service, and issue already exists. Edit that one
                instead, or change a pick above.
              </p>
            ) : overlaps.length ? (
              <p className="mt-2 flex items-start gap-2 text-sm" style={{ color: "var(--fx-warn)" }}>
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                Overlaps {overlaps.length} active rate(s) ({overlaps.map((rate) => `${rateIssueLabel(rate)}: ${peso(rate.minPrice)}-${peso(rate.maxPrice)}`).join("; ")}).
                That is allowed: the more specific rate wins for the customer.
              </p>
            ) : null}
          </section>


          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={busy} className={opsPrimaryBtn}>
              {busy ? <LoaderCircle size={15} className="animate-spin" /> : <Plus size={15} />}
              {editingId ? "Save changes" : "Save rate"}
            </button>
            <Link to="/admin/estimate" className={opsGhostBtn}>Cancel</Link>
          </div>
        </form>
      ) : null}

      {view === "list" ? (
        <>
          <section className={opsCardClass}>
            <h2 className="text-lg font-semibold" style={{ color: "var(--fx-text)" }}>What this page does</h2>
            <p className="mt-2 text-sm leading-6" style={{ color: "var(--fx-dim)" }}>
              Each rate is one line a customer can match:{" "}
              <strong style={{ color: "var(--fx-text)" }}>
                Device &gt; Service &gt; Issue type &gt; your price range
              </strong>
              , for example Phone &gt; LCD / screen replacement &gt; Cracked / broken screen &gt;
              your min-max. Adding a rate is 4 taps-and-type steps: 1 Device, 2 Service, 3 Issue
              type (picked from the same list customers see, or All issues), 4 Price range. There
              is no free-text issue word to type.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="fx-chip-btn">{coveredCount} of {services.length} services show a price</span>
              <span className="fx-chip-btn">{services.length - coveredCount} still show no price</span>
              <Link to="/admin/estimate/new" className={opsPrimaryBtn}><Plus size={15} /> Add rate</Link>
            </div>
            <p className="mt-2 text-xs" style={{ color: "var(--fx-dim)" }}>
              Fastest path: use “Add rate” beside a missing service in the coverage checklist below;
              the device and service are pre-picked for you.
            </p>
          </section>

          <section className={opsCardClass}>
            <h2 className="text-lg font-semibold" style={{ color: "var(--fx-text)" }}>How the estimate gets its data</h2>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm leading-6" style={{ color: "var(--fx-dim)" }}>
              <li>Customer taps device → service → issue. No typing needed.</li>
              <li>If an <strong>active</strong> rate below matches those picks, they see your min–max range. Issue-specific beats “All issues”; device-specific beats “All devices”.</li>
              <li>If nothing matches, they see <strong>no price</strong> and are sent to Book / Message. The system never invents a price.</li>
              <li>So the data needed from you is just: for each service you want priced, one min and max. Start with “All issues”, add issue-specific rates later.</li>
            </ol>
          </section>

          <section className={opsCardClass}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold" style={{ color: "var(--fx-text)" }}>Coverage checklist</h2>
              <span className="fx-chip-btn">{coveredCount} of {services.length} services show a price</span>
            </div>
            <p className="mt-1 text-xs" style={{ color: "var(--fx-dim)" }}>
              Tap a category to open it. “Add” pre-fills the guided setup; issue chips show which
              issue picks already have their own rate.
            </p>
            <div className="mt-3 space-y-2">
              {groupRepairServices(services).map((group, groupIndex) => {
                const groupCovered = group.services.filter(
                  (service) => coverage.find((row) => row.serviceKey === service.key)?.hasActive
                ).length;
                return (
                  <details key={group.key} open={groupIndex === 0} className="rounded-2xl border p-3" style={{ borderColor: "var(--fx-line)" }}>
                    <summary className="cursor-pointer text-sm font-bold" style={{ color: "var(--fx-text)" }}>
                      {group.label} · {groupCovered}/{group.services.length} covered
                    </summary>
                    <div className="mt-3 space-y-2">
                      {group.services.map((service) => {
                        const row = coverage.find((item) => item.serviceKey === service.key);
                        const addHref = `/admin/estimate/new?service=${service.key}&device=${CATEGORY_DEVICE[service.category] ?? ""}`;
                        return (
                          <div key={service.key} className="rounded-xl border p-3" style={{ borderColor: "var(--fx-line)", background: "var(--fx-chip)" }}>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-sm font-bold" style={{ color: "var(--fx-text)" }}>
                                {shortServiceLabel(service)}
                                <span
                                  className="ml-2 rounded-full border px-2 py-0.5 text-[11px] font-bold"
                                  style={{
                                    borderColor: "var(--fx-line)",
                                    color: row?.hasActive ? "var(--fx-ok)" : "var(--fx-warn)"
                                  }}
                                >
                                  {row?.hasActive
                                    ? `${row.active} active rate${row.active === 1 ? "" : "s"}`
                                    : row?.total
                                      ? "Inactive only, no price shown"
                                      : "No rate yet, no price shown"}
                                </span>
                              </p>
                              <Link to={addHref} className={opsGhostBtn}><Plus size={14} /> Add rate</Link>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {issueChoicesForService(service.key).map((choice) => {
                                const covered = row?.issueKeysCovered.includes(choice.key);
                                return covered ? (
                                  <span key={choice.key} className="rounded-full border px-2.5 py-1 text-[11px] font-bold" style={{ borderColor: "var(--fx-line)", color: "var(--fx-ok)" }}>
                                    ✓ {choice.label}
                                  </span>
                                ) : (
                                  <Link
                                    key={choice.key}
                                    to={`${addHref}&issue=${choice.key}`}
                                    className="rounded-full border px-2.5 py-1 text-[11px] font-bold"
                                    style={{ borderColor: "var(--fx-line)", color: "var(--fx-dim)" }}
                                    title={`Add a rate for ${choice.label}`}
                                  >
                                    + {choice.label}
                                  </Link>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </details>
                );
              })}
            </div>
          </section>

          <section className={opsCardClass}>
            <details>
              <summary className="cursor-pointer text-lg font-semibold" style={{ color: "var(--fx-text)" }}>
                Starter template: price many services at once
              </summary>
              <p className="mt-2 text-sm leading-6" style={{ color: "var(--fx-dim)" }}>
                One “All issues” rate per service, device set from its category. Fill only the rows
                you want, leave the rest blank, then save. Prices are yours to enter; nothing is
                pre-filled. Exact duplicates are skipped, never overwritten.
              </p>
              <div className="mt-3 space-y-2">
                {groupRepairServices(services).map((group) => (
                  <details key={group.key} className="rounded-2xl border p-3" style={{ borderColor: "var(--fx-line)" }}>
                    <summary className="cursor-pointer text-sm font-bold" style={{ color: "var(--fx-text)" }}>{group.label}</summary>
                    <div className="mt-3 space-y-2">
                      {group.services.map((service) => {
                        const row = coverage.find((item) => item.serviceKey === service.key);
                        const entry = template[service.key] || {};
                        return (
                          <div key={service.key} className="grid items-center gap-2 sm:grid-cols-[1fr_130px_130px]">
                            <p className="text-sm font-semibold" style={{ color: "var(--fx-text)" }}>
                              {shortServiceLabel(service)}
                              <span className="block text-[11px] font-normal" style={{ color: "var(--fx-dim)" }}>
                                {deviceLabel(CATEGORY_DEVICE[service.category] ?? "")} · All issues
                                {row?.hasActive ? " · already has an active rate" : ""}
                              </span>
                            </p>
                            <input
                              aria-label={`${shortServiceLabel(service)} min price`}
                              type="number" min="0" inputMode="numeric" placeholder="Min ₱"
                              value={entry.min ?? ""}
                              onChange={(e) => setTemplate((c) => ({ ...c, [service.key]: { ...c[service.key], min: e.target.value } }))}
                              className={opsInputClass}
                            />
                            <input
                              aria-label={`${shortServiceLabel(service)} max price`}
                              type="number" min="0" inputMode="numeric" placeholder="Max ₱"
                              value={entry.max ?? ""}
                              onChange={(e) => setTemplate((c) => ({ ...c, [service.key]: { ...c[service.key], max: e.target.value } }))}
                              className={opsInputClass}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </details>
                ))}
              </div>
              <button type="button" onClick={saveTemplate} disabled={templateBusy} className={`${opsPrimaryBtn} mt-4`}>
                {templateBusy ? <LoaderCircle size={15} className="animate-spin" /> : <Plus size={15} />}
                Save filled template rows
              </button>
            </details>
          </section>

          {rates.length ? (
            <section className="grid gap-3">
              <h2 className="text-lg font-semibold" style={{ color: "var(--fx-text)" }}>Saved rates ({rates.length})</h2>
              {rates.map((rate) => {
                const overlapCount = overlappingRates(rates, rate).length;
                return (
                  <article key={rate._id} className="rounded-[24px] border p-4" style={{ borderColor: "var(--fx-line)", background: "var(--fx-chip)" }}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold" style={{ color: "var(--fx-text)" }}>
                          {serviceLabel(rate.serviceKey)} - {peso(rate.minPrice)} to {peso(rate.maxPrice)}
                          {!rate.active ? (
                            <span className="ml-2 rounded-full border px-2 py-0.5 text-xs" style={{ borderColor: "var(--fx-line)", color: "var(--fx-dim)" }}>Inactive</span>
                          ) : null}
                          {overlapCount ? (
                            <span className="ml-2 rounded-full border px-2 py-0.5 text-xs" style={{ borderColor: "var(--fx-line)", color: "var(--fx-warn)" }}>
                              Overlaps {overlapCount} active rate{overlapCount === 1 ? "" : "s"}
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-1 text-sm" style={{ color: "var(--fx-dim)" }}>
                          {[deviceLabel(rate.deviceType), rateIssueLabel(rate), rate.note].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Link to={`/admin/estimate/${rate._id}/edit`} className={opsGhostBtn}><Pencil size={14} /> Edit</Link>
                        <button type="button" onClick={() => remove(rate)} className={opsGhostBtn}><Trash2 size={14} /> Delete</button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>
          ) : (
            <div className="rounded-[24px] border border-dashed px-6 py-10 text-center text-sm" style={{ borderColor: "var(--fx-line)", color: "var(--fx-dim)" }}>
              <p>No estimate rates yet. Until you add one, the public calculator shows no price.</p>
              <Link to="/admin/estimate/new" className={`${opsPrimaryBtn} mt-4 inline-flex`}><Plus size={15} /> Add the first rate</Link>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
