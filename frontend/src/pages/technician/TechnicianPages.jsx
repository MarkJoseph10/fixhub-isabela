import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { CheckCircle2, LoaderCircle, MessageSquare, Wallet, XCircle } from "lucide-react";
import api from "../../api/client";
import AccountCard from "../../components/layout/AccountCard";
import { ThemeGrid } from "../../components/layout/ThemePicker";
import { MediaButtons } from "../../components/common/MediaPicker";
import RepairProcessWizard from "../../components/repair/RepairProcessWizard";
import { useAuth } from "../../context/AuthContext";
import { fetchRepairRequest, updateRepairStatus, uploadRepairAttachments } from "../../services/repairService";
import {
  acceptTechnicianInvite,
  fetchTechnicianDashboard,
  respondAssignment,
  submitForApproval,
  updateMyAvailability
} from "../../services/technicianService";
import { peso } from "../../utils/commerce";
import { compressImageFiles } from "../../utils/imageCompress";
import { formatRepairDateTime, getRepairStatusLabel, getRepairTitle } from "../../utils/repairs";

const errText = (e, fallback) => e?.response?.data?.message || fallback;

const TECH_PROGRESS_STEPS = ["Pending", "Open", "Accept", "Assign", "Diagnosis", "Quote", "Waiting", "Schedule", "Start", "Finish", "Submit", "Approve", "Payment", "Claim", "Complete", "Archive"];
const TECH_STEP_BY_STATUS = { pending: 2, reviewing: 3, quoted: 6, rejected: 6, approved: 7, scheduled: 8, in_progress: 9, waiting_parts: 9, for_approval: 11, ready_for_pickup: 12, completed: 15, cancelled: 15 };

function technicianNextAction(job) {
  if (job.assignment?.responseStatus === "pending") return "Accept or decline this job.";
  return job.process?.nextAction || "Follow the current repair step.";
}

function TechnicianProgressSummary({ job }) {
  const current = job.process?.currentStepIndex ?? TECH_STEP_BY_STATUS[job.status] ?? 0;
  return (
    <div className="mt-3" aria-label="Repair progress summary">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
        <span>Progress: {TECH_PROGRESS_STEPS[current]} · {getRepairStatusLabel(job.status)}</span>
        <span className="fx-dim">Next: {technicianNextAction(job)}</span>
      </div>
      <div className="mt-2 flex gap-1" role="progressbar" aria-valuemin={1} aria-valuemax={TECH_PROGRESS_STEPS.length} aria-valuenow={current + 1} aria-label={`Step ${current + 1} of ${TECH_PROGRESS_STEPS.length}: ${TECH_PROGRESS_STEPS[current]}`}>
        {TECH_PROGRESS_STEPS.map((step, index) => (
          <span key={step} title={step} className={`h-2 flex-1 rounded-full ${index <= current ? "bg-emerald-400" : "bg-white/15"}`} />
        ))}
      </div>
    </div>
  );
}

function JobCard({ job, children, showProgress = true }) {
  return (
    <article className="fx-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-extrabold">{getRepairTitle(job)}</h3>
          <p className="mt-0.5 text-xs fx-dim">{job.requestNumber} · {job.customerName || job.customer?.name || "Customer"}</p>
          <p className="mt-2 line-clamp-2 text-sm fx-dim">{job.issueDescription}</p>
          {job.assignment?.deadlineAt ? <p className="mt-1 text-xs font-bold">Deadline: {formatRepairDateTime(job.assignment.deadlineAt)}</p> : null}
          {job.assignment?.responseDeadlineAt && job.assignment?.responseStatus === "pending" ? (
            <p className="mt-1 text-xs font-bold">Please respond by {formatRepairDateTime(job.assignment.responseDeadlineAt)}</p>
          ) : null}
        </div>
        <span className="fx-chip-btn">{getRepairStatusLabel(job.status)}</span>
      </div>
      {showProgress ? <TechnicianProgressSummary job={job} /> : null}
      {children}
    </article>
  );
}

export function TechnicianDashboardPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    try { setData(await fetchTechnicianDashboard()); }
    catch (e) { setError(errText(e, "My jobs could not load. Pull to retry or reopen the app.")); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function act(key, fn, done) {
    setBusy(key); setError(""); setMessage("");
    try { await fn(); setMessage(done); await load(); }
    catch (e) { setError(errText(e, "Action failed. Try again.")); }
    finally { setBusy(""); }
  }

  if (!data && !error) return <p className="flex items-center gap-2 fx-dim"><LoaderCircle className="animate-spin" size={18} /> Loading my assigned jobs…</p>;
  const tech = data?.technician;
  return (
    <div className="space-y-6">
      <div>
        <p className="fx-eyebrow">Technician dashboard</p>
        <h1 className="mt-1 text-3xl font-black">My assigned jobs</h1>
        <p className="mt-1 text-sm fx-dim">Only jobs Admin assigned to you. You cannot assign jobs to anyone.</p>
      </div>
      {error ? <p role="alert" className="fx-card p-4 text-sm font-semibold">{error}</p> : null}
      {message ? <p role="status" className="fx-card p-4 text-sm font-semibold">{message}</p> : null}

      <section className="fx-card p-4 sm:p-5" aria-label="Availability">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-extrabold">Availability</h2>
            <p className="text-sm fx-dim">{tech ? `${tech.workloadLabel}${tech.maxActiveJobs != null ? " (Admin cap)" : ""} · Skills: ${tech.skills.join(", ") || "not set by Admin"}` : ""}</p>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Set availability">
            {["available", "busy", "off"].map((value) => (
              <button key={value} type="button" disabled={busy === value || tech?.availability === value}
                onClick={() => act(value, () => updateMyAvailability(value), `Availability set to ${value}.`)}
                className={tech?.availability === value ? "fx-btn-primary" : "fx-btn-ghost"}>
                {value === "available" ? "Available" : value === "busy" ? "Busy" : "Off"}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section aria-label="New assignments" className="space-y-3">
        <h2 className="text-xl font-extrabold">New job from Admin ({data?.newAssignments.length || 0})</h2>
        {data?.newAssignments.length ? data.newAssignments.map((job) => (
          <JobCard key={job._id} job={job}>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" disabled={busy === job._id} className="fx-btn-primary"
                onClick={() => act(job._id, () => respondAssignment(job._id, { action: "accept" }), "Job accepted. It is now in your active jobs.")}>
                <CheckCircle2 size={17} /> Accept job
              </button>
              <button type="button" disabled={busy === job._id} className="fx-btn-ghost"
                onClick={() => {
                  const reason = window.prompt("Decline reason (optional). Admin will reassign; the customer will not see this.") || "";
                  act(job._id, () => respondAssignment(job._id, { action: "decline", reason }), "Job declined. Admin was notified to reassign.");
                }}>
                <XCircle size={17} /> Decline
              </button>
            </div>
          </JobCard>
        )) : <p className="fx-card p-4 text-sm fx-dim">No new assignments. Admin assigns jobs here.</p>}
      </section>

      <section aria-label="Active jobs" className="space-y-3">
        <h2 className="text-xl font-extrabold">My active job{data?.activeJobs.length === 1 ? "" : "s"} ({data?.activeJobs.length || 0})</h2>
        {data?.activeJobs.length ? data.activeJobs.map((job) => (
          <JobCard key={job._id} job={job}>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Link to={`/technician/jobs/${job._id}`} className="fx-btn-primary">Open job</Link>
              <Link to={`/technician/messages?repairId=${job._id}`} className="fx-btn-ghost"><MessageSquare size={16} /> Chat</Link>
            </div>
            {job.status === "for_approval" ? <p className="mt-2 text-sm font-bold">Waiting for Admin final approval.</p> : null}
          </JobCard>
        )) : <p className="fx-card p-4 text-sm fx-dim">No active jobs yet.</p>}
      </section>

      <section className="fx-card p-4 sm:p-5" aria-label="Earnings summary">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-extrabold">My earnings</h2>
            <p className="text-sm fx-dim">After Admin approval · Unpaid {peso(data?.earnings.unpaid || 0)} · Paid {peso(data?.earnings.paid || 0)}</p>
          </div>
          <Link to="/technician/earnings" className="fx-btn-ghost"><Wallet size={16} /> View earnings</Link>
        </div>
      </section>
    </div>
  );
}

const TECH_STATUSES = [
  ["in_progress", "Start / resume repair"],
  ["waiting_parts", "Waiting parts"]
];

export function TechnicianJobPage() {
  const { id } = useParams();
  const [job, setJob] = useState(null);
  const [workNotes, setWorkNotes] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [startConfirm, setStartConfirm] = useState(false);
  const [submitConfirm, setSubmitConfirm] = useState(false);
  const [acceptConfirm, setAcceptConfirm] = useState(false);
  const load = useCallback(async () => {
    try { const jobData = await fetchRepairRequest(id); setJob(jobData); setWorkNotes(jobData?.technicianNotes || ""); }
    catch (e) { setError(errText(e, "This assigned job could not load.")); }
  }, [id]);
  useEffect(() => { load(); }, [load]);
  async function act(key, fn, done) {
    setBusy(key); setError(""); setMessage("");
    try { await fn(); setMessage(done); await load(); }
    catch (e) { setError(errText(e, "Action failed. Try again.")); }
    finally { setBusy(""); }
  }
  if (!job) return <p className="fx-dim">{error || "Loading assigned job…"}</p>;
  const proof = job.attachments?.proofOfCompletion || [];
  const allowed = new Set((job.process?.allowedTransitions || []).map((transition) => transition.status || transition.to));
  const canSubmit = ["in_progress", "waiting_parts"].includes(job.status) && job.assignment?.responseStatus === "accepted";
  const sequentialStep = job.assignment?.responseStatus === "pending" ? "assign" : job.process?.currentStep || "pending";
  const clickMain = () => {
    const target = document.getElementById("sequential-main-action");
    if (target && !target.disabled) { target.click(); return; }
    document.getElementById("sequential-current-screen")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const mainAction = sequentialStep === "assign"
    ? { label: acceptConfirm ? "Confirm accept job" : "Accept job", onClick: clickMain }
    : sequentialStep === "start"
      ? { label: startConfirm ? "Confirm start repair" : "Start repair", onClick: clickMain }
      : sequentialStep === "finish"
        ? { label: job.status === "waiting_parts" ? "Resume repair" : "Finish repair", onClick: () => document.getElementById("sequential-current-screen")?.scrollIntoView({ behavior: "smooth", block: "start" }) }
        : sequentialStep === "submit"
          ? { label: "Submit finished work", onClick: clickMain }
          : { label: "Chat on this job", onClick: () => navigate(`/technician/messages?repairId=${job._id}`) };
  return (
    <div className="space-y-5 pb-32">
      <Link to="/technician" className="fx-btn-ghost">Back to My jobs</Link>
      <JobCard job={job} showProgress={false}>
        <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="fx-dim">Device</dt><dd className="font-bold">{[job.device?.brand, job.device?.model, job.device?.type].filter(Boolean).join(" ")}</dd></div>
          <div><dt className="fx-dim">Customer</dt><dd className="font-bold">{job.customerName || job.customer?.name || "Customer"}{job.contactNumber ? ` · ${job.contactNumber}` : " · contact hidden by Admin"}</dd></div>
        </dl>
        {job.attachments?.reportedIssue?.length ? (
          <div className="mt-4 flex gap-2 overflow-x-auto">
            {job.attachments.reportedIssue.map((a) => a.type === "image"
              ? <img key={a._id || a.url} src={a.url} alt="Customer issue" className="h-28 w-28 rounded-2xl object-cover" />
              : <a key={a._id || a.url} href={a.url} className="fx-btn-ghost">Open video</a>)}
          </div>
        ) : null}
      </JobCard>
      {error ? <p role="alert" className="fx-card p-4 text-sm font-semibold">{error}</p> : null}
      {message ? <p role="status" className="fx-card p-4 text-sm font-semibold">{message}</p> : null}
      <RepairProcessWizard repair={job} role="technician" />

      {["assign", "start", "finish"].includes(sequentialStep) ? (
      <section id="sequential-current-screen" className="fx-card scroll-mt-24 p-4 sm:p-5" aria-label="Current step screen">
        <h2 className="font-extrabold">{sequentialStep === "assign" ? "Accept assignment" : sequentialStep === "start" ? "Start repair" : "Finish repair"}</h2>
        <p className="mt-1 text-sm fx-dim">One current step only. Future steps stay hidden; completed steps stay minimized in progress above.</p>
        {sequentialStep === "assign" ? (
          <>
            <label className="mt-3 flex items-start gap-3 rounded-2xl border border-amber-300/30 bg-amber-400/10 p-3 text-sm leading-6 text-amber-100">
              <input type="checkbox" checked={acceptConfirm} onChange={(e) => setAcceptConfirm(e.target.checked)} className="mt-1 h-5 w-5 shrink-0" />
              <span>Confirm assignment summary. Diagnosis opens after accept; quote, waiting, schedule, and start still follow in order.</span>
            </label>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button id="sequential-main-action" type="button" disabled={busy === "accept" || !acceptConfirm} className="fx-btn-primary"
                onClick={() => act("accept", () => respondAssignment(job._id, { action: "accept", confirmIrreversible: acceptConfirm }), "Job accepted. Diagnosis is next.")}>
                <CheckCircle2 size={17} /> Accept job
              </button>
              <button type="button" disabled={busy === "decline"} className="fx-btn-ghost"
                onClick={() => {
                  const reason = window.prompt("Decline reason (required). Admin will reassign; the customer will not see this.") || "";
                  if (!reason.trim()) { setError("Add a decline reason so Admin can reassign with audit history."); return; }
                  act("decline", () => respondAssignment(job._id, { action: "decline", reason }), "Job declined. Admin was notified to reassign.");
                }}>
                <XCircle size={17} /> Decline
              </button>
            </div>
          </>
        ) : null}
        {sequentialStep === "start" ? (
          <label className="mt-3 flex items-start gap-3 rounded-2xl border border-amber-300/30 bg-amber-400/10 p-3 text-sm leading-6 text-amber-100">
            <input type="checkbox" checked={startConfirm} onChange={(e) => setStartConfirm(e.target.checked)} className="mt-1 h-5 w-5 shrink-0" />
            <span>Confirm start summary: quote is approved, schedule is confirmed, and repair starts now.</span>
          </label>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2">
          {sequentialStep !== "assign" ? TECH_STATUSES.filter(([value]) => job.status === value || allowed.has(value)).map(([value, label]) => (
            <button key={value} id={value === "in_progress" ? "sequential-main-action" : undefined} type="button" disabled={busy === value || job.status === value || !allowed.has(value) || (value === "in_progress" && sequentialStep === "start" && !startConfirm)}
              className={job.status === value ? "fx-btn-primary" : "fx-btn-ghost"}
              onClick={() => act(value, () => updateRepairStatus(job._id, { status: value, note: `Technician status: ${label}.`, summary: `Technician moved job to ${label}.`, confirmIrreversible: startConfirm }), `Status: ${label}.`)}>
              {label}
            </button>
          )) : null}
          <Link to={`/technician/messages?repairId=${job._id}`} className="fx-btn-ghost"><MessageSquare size={16} /> Chat on this job</Link>
        </div>
      </section>
      ) : null}

      {!["assign", "start", "finish", "submit", "approve"].includes(sequentialStep) ? (
        <section id="sequential-current-screen" className="fx-card scroll-mt-24 p-4 sm:p-5" aria-label="Current step screen">
          <h2 className="font-extrabold">{job.process?.nextAction || technicianNextAction(job)}</h2>
          <p className="mt-1 text-sm fx-dim">This is the current step. Future repair, payment, and claim screens stay hidden until their turn.</p>
          <Link to={`/technician/messages?repairId=${job._id}`} className="fx-btn-ghost mt-3"><MessageSquare size={16} /> Chat on this job</Link>
        </section>
      ) : null}
      {["finish", "submit", "approve"].includes(sequentialStep) ? (
      <section id={sequentialStep === "submit" ? "sequential-current-screen" : undefined} className="fx-card scroll-mt-24 p-4 sm:p-5" aria-label="Proof and submit">
        <h2 className="font-extrabold">{sequentialStep === "submit" ? "Submit finished work" : sequentialStep === "approve" ? "Waiting for Admin approval" : "Work notes and proof"}</h2>
        <label className="mt-3 block text-sm font-bold" htmlFor="tech-work-notes">Work notes</label>
        <textarea id="tech-work-notes" value={workNotes} onChange={(e) => setWorkNotes(e.target.value)} rows={4}
          className="mt-1 w-full border p-3" placeholder="What was done, parts used, test result…" />
        <div className="mt-3">
          <p className="mb-2 text-sm font-bold">Add proof photo/video ({proof.length} uploaded)</p>
          {canSubmit || job.status === "for_approval" ? <MediaButtons onFiles={async (files) => {
            const compressed = await compressImageFiles(files).catch(() => files);
            const form = new FormData();
            compressed.forEach((file) => form.append("attachments", file));
            await act("proof", () => uploadRepairAttachments(job._id, "proof_of_completion", form), "Proof uploaded.");
          }} /> : null}
        </div>
        {proof.length ? <div className="mt-3 flex gap-2 overflow-x-auto">{proof.map((a) => a.type === "image"
          ? <img key={a._id || a.url} src={a.url} alt="Proof of completion" className="h-24 w-24 rounded-2xl object-cover" />
          : <a key={a._id || a.url} href={a.url} className="fx-btn-ghost">Open proof video</a>)}</div> : null}
        <label className="mt-4 flex items-start gap-3 rounded-2xl border border-amber-300/30 bg-amber-400/10 p-3 text-sm leading-6 text-amber-100">
          <input type="checkbox" checked={submitConfirm} onChange={(e) => setSubmitConfirm(e.target.checked)} className="mt-1 h-5 w-5 shrink-0" />
          <span>Confirm work summary. After submit, Admin approves for pickup or sends it back with a note.</span>
        </label>
        <button id="sequential-main-action" type="button" disabled={busy === "submit" || !canSubmit || !submitConfirm} className="fx-btn-primary mt-4 w-full"
          onClick={() => act("submit", () => submitForApproval(job._id, { workNotes, confirmIrreversible: submitConfirm }), "Submitted. Waiting for Admin final approval.")}>
          {job.status === "for_approval" ? "Waiting Admin approval" : "Submit for Admin approval"}
        </button>
      </section>
      ) : null}
      {createPortal(
        <div className="fixed inset-x-3 bottom-20 z-40 mx-auto max-w-3xl rounded-[24px] border border-white/15 bg-slate-950/90 p-2 shadow-2xl backdrop-blur sm:bottom-6" aria-label="Main action">
          <button type="button" onClick={mainAction.onClick} className="fx-btn-primary min-h-[56px] w-full text-base font-extrabold">{mainAction.label}</button>
        </div>, document.body
      )}
    </div>
  );
}

export function TechnicianEarningsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { fetchTechnicianDashboard().then(setData).catch((e) => setError(errText(e, "Earnings could not load."))); }, []);
  const earnings = data?.earnings;
  return (
    <div className="space-y-5">
      <div><p className="fx-eyebrow">Technician only</p><h1 className="mt-1 text-3xl font-black">My earnings</h1>
      <p className="mt-1 text-sm fx-dim">Commission rule is set by Admin. Earnings appear after Admin final approval.</p></div>
      {error ? <p role="alert" className="fx-card p-4">{error}</p> : null}
      <section className="grid grid-cols-3 gap-3" aria-label="Earnings totals">
        {[["Total earned", earnings?.totalEarned], ["Unpaid", earnings?.unpaid], ["Paid", earnings?.paid]].map(([label, value]) => (
          <div key={label} className="fx-stat"><p>{label}</p><span className="v">{peso(value || 0)}</span></div>
        ))}
      </section>
      <section className="fx-card fx-clean-list" aria-label="Completed jobs">
        {earnings?.rows?.length ? earnings.rows.map((row) => (
          <div key={row._id} className="flex flex-wrap items-center justify-between gap-2 p-4">
            <div><p className="font-bold">{row.device || row.requestNumber}</p>
            <p className="text-xs fx-dim">{row.requestNumber} · {row.completedAt ? formatRepairDateTime(row.completedAt) : ""} · {row.commissionType === "fixed" ? `${peso(row.commissionValue)} fixed` : `${row.commissionValue}% of net`}</p></div>
            <div className="text-right"><p className="font-black">{peso(row.technicianShare)}</p>
            <p className="text-xs fx-dim">{row.payoutStatus === "paid" ? `Paid${row.payoutPaidAt ? ` ${formatRepairDateTime(row.payoutPaidAt)}` : ""}` : "Unpaid — Admin pays out"}</p></div>
          </div>
        )) : <p className="p-4 text-sm fx-dim">No approved jobs yet.</p>}
      </section>
    </div>
  );
}

export function TechnicianProfilePage() {
  const { user } = useAuth();
  return (
    <div className="space-y-5">
      <div><p className="fx-eyebrow">Technician only</p><h1 className="mt-1 text-3xl font-black">Profile</h1></div>
      <section className="fx-card p-4 sm:p-5">
        <span className="fx-rolechip fx-rolechip-technician">Technician</span>
        <p className="mt-3 font-extrabold">{user?.name}</p>
        <p className="text-sm fx-dim">{user?.email}</p>
        <p className="mt-2 text-sm fx-dim">Skills, workload cap, and commission are set by Admin. Availability is on My jobs.</p>
      </section>
      <section className="fx-card p-4 sm:p-5" aria-label="Appearance">
        <h2 className="mb-3 font-extrabold">Appearance — Light / Dark / themes</h2>
        <ThemeGrid />
      </section>
      <AccountCard showProfileLink={false} />
    </div>
  );
}

export function TechnicianInvitePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    if (password !== confirm) { setError("Passwords do not match."); return; }
    setBusy(true); setError("");
    try {
      await acceptTechnicianInvite({ token: params.get("token") || "", password });
      navigate("/auth", { replace: true, state: { message: "Technician account ready. Sign in." } });
    } catch (e) { setError(errText(e, "Invite could not be accepted.")); }
    finally { setBusy(false); }
  }
  return (
    <div className="fx-clean-scope min-h-[100dvh]"><div className="page-shell py-10">
      <form onSubmit={submit} className="fx-card mx-auto max-w-md p-5 sm:p-7">
        <span className="fx-rolechip fx-rolechip-technician">Technician invite</span>
        <h1 className="mt-3 text-2xl font-black">Set your password</h1>
        <p className="mt-1 text-sm fx-dim">Admin invited you as a FixHub technician. You will see only jobs Admin assigns to you.</p>
        {error ? <p role="alert" className="mt-3 text-sm font-bold">{error}</p> : null}
        <label className="mt-4 block text-sm font-bold" htmlFor="invite-password">New password</label>
        <input id="invite-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full border p-3" required />
        <label className="mt-3 block text-sm font-bold" htmlFor="invite-confirm">Confirm password</label>
        <input id="invite-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="mt-1 w-full border p-3" required />
        <button type="submit" disabled={busy} className="fx-btn-primary mt-5 w-full">{busy ? "Saving…" : "Accept & set password"}</button>
      </form>
    </div></div>
  );
}
