import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LoaderCircle, UserPlus } from "lucide-react";
import { createTechnicianAdmin, deactivateTechnicianAdmin, fetchAdminEarnings, fetchTechniciansAdmin, markPayoutPaid, updateTechnicianAdmin } from "../../services/technicianService";
import { peso } from "../../utils/commerce";
import { getRepairTitle } from "../../utils/repairs";

const SKILLS = ["Phone screen / LCD","Phone battery","Charging port / board","Phone buttons / camera / speaker","Laptop screen / keyboard","Laptop battery / charger","SSD / RAM upgrade","Desktop PC parts","Custom PC build","Windows / OS install","Software / drivers","Troubleshooting / check-up"];
const errText = (e, f) => e?.response?.data?.message || f;
const inputClass = "mt-1 w-full border p-2.5 font-normal";

function SkillPicker({ value, onChange }) {
  return <div className="mt-1 flex flex-wrap gap-2">{SKILLS.map((skill) => {
    const active = value.includes(skill);
    return <button key={skill} type="button" aria-pressed={active}
      className={active ? "fx-btn-primary !min-h-[40px] !px-3 !py-1.5 text-xs" : "fx-btn-ghost !min-h-[40px] !px-3 !py-1.5 text-xs"}
      onClick={() => onChange(active ? value.filter((s) => s !== skill) : [...value, skill])}>{skill}</button>;
  })}</div>;
}

// ADMIN ONLY technicians (Phase 1): create/invite, skills, availability,
// workload cap, commission, deactivate, earnings/payout. No technician
// is required to run FixHub.
export default function AdminTechniciansPage() {
  const [technicians, setTechnicians] = useState([]);
  const [earnings, setEarnings] = useState(null);
  const empty = { name:"", email:"", phone:"", skills:[], maxActiveJobs:"", commissionType:"percent", commissionValue:"", password:"" };
  const [form, setForm] = useState(empty);
  const [inviteLink, setInviteLink] = useState("");
  const [error, setError] = useState(""); const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(""); const [edits, setEdits] = useState({});
  const load = useCallback(async () => {
    const [list, earn] = await Promise.allSettled([fetchTechniciansAdmin(), fetchAdminEarnings()]);
    if (list.status === "fulfilled") setTechnicians(list.value.technicians || []);
    if (earn.status === "fulfilled") setEarnings(earn.value);
    if (list.status === "rejected") setError(errText(list.reason, "Technicians could not load."));
  }, []);
  useEffect(() => { load(); }, [load]);
  async function act(key, fn, done) {
    setBusy(key); setError(""); setMessage("");
    try { const data = await fn(); setMessage(done); await load(); return data; }
    catch (e) { setError(errText(e, "Action failed. Try again.")); return null; }
    finally { setBusy(""); }
  }
  async function create(event) {
    event.preventDefault();
    const data = await act("create", () => createTechnicianAdmin({
      ...form, maxActiveJobs: form.maxActiveJobs === "" ? null : Number(form.maxActiveJobs),
      commissionValue: Number(form.commissionValue || 0), password: form.password || undefined
    }), form.password ? "Technician account created." : "Technician invited.");
    if (data?.invitePath) setInviteLink(`${window.location.origin}${data.invitePath}`);
    if (data) setForm(empty);
  }
  return (
    <div className="fx-clean-scope space-y-6 rounded-[24px] p-4 pb-4 sm:p-6">
      <div>
        <div className="fx-rolebar fx-rolebar-admin mb-3">Admin only — MJ</div>
        <h1 className="text-3xl font-black">Technicians</h1>
        <p className="mt-1 max-w-2xl text-sm fx-dim">Create or invite technicians, set skills, workload cap, and commission. Only Admin assigns jobs. No technician is required — bookings can stay Unassigned or assigned to Me (Admin).</p>
      </div>
      {error ? <p role="alert" className="fx-card p-4 text-sm font-bold">{error}</p> : null}
      {message ? <p role="status" className="fx-card p-4 text-sm font-bold">{message}</p> : null}
      {inviteLink ? <section className="fx-card p-4" aria-label="Invite link">
        <p className="font-extrabold">Invite link (share with the technician, expires in 7 days)</p>
        <p className="mt-1 break-all text-sm">{inviteLink}</p>
        <button type="button" className="fx-btn-ghost mt-3" onClick={() => navigator.clipboard?.writeText(inviteLink)}>Copy invite link</button>
      </section> : null}
      {earnings?.forApproval?.length ? <section className="fx-card p-4 sm:p-5" aria-label="For approval">
        <h2 className="font-extrabold">Needs your approval ({earnings.forApproval.length})</h2>
        <div className="mt-3 space-y-2">{earnings.forApproval.map((job) => (
          <Link key={job._id} to={`/admin/repairs/${job._id}/overview`} className="fx-btn-ghost w-full !justify-between">
            <span className="min-w-0 truncate">{getRepairTitle(job)} · {job.requestNumber} · {job.assignment?.technician?.name || ""}</span><span className="shrink-0 whitespace-nowrap">Review &amp; approve</span>
          </Link>))}</div>
      </section> : null}
      <form onSubmit={create} className="fx-card p-4 sm:p-5" aria-label="Create or invite technician">
        <h2 className="flex items-center gap-2 font-extrabold"><UserPlus size={18} /> Create / invite technician</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-bold">Name<input required value={form.name} onChange={(e)=>setForm({...form,name:e.target.value})} className={inputClass} /></label>
          <label className="text-sm font-bold">Email<input required type="email" value={form.email} onChange={(e)=>setForm({...form,email:e.target.value})} className={inputClass} /></label>
          <label className="text-sm font-bold">Phone (Admin only)<input value={form.phone} onChange={(e)=>setForm({...form,phone:e.target.value})} className={inputClass} /></label>
          <label className="text-sm font-bold">Max active jobs cap (blank = no cap)<input type="number" min="0" inputMode="numeric" value={form.maxActiveJobs} onChange={(e)=>setForm({...form,maxActiveJobs:e.target.value})} className={inputClass} /></label>
          <label className="text-sm font-bold">Commission type
            <select value={form.commissionType} onChange={(e)=>setForm({...form,commissionType:e.target.value})} className={inputClass}>
              <option value="percent">Percent of net</option><option value="fixed">Fixed per job</option></select></label>
          <label className="text-sm font-bold">{form.commissionType==="percent"?"Commission percent (Admin sets)":"Fixed amount per job ₱ (Admin sets)"}
            <input type="number" min="0" inputMode="decimal" value={form.commissionValue} onChange={(e)=>setForm({...form,commissionValue:e.target.value})} className={inputClass} placeholder="0 until you set the real rate" /></label>
          <label className="text-sm font-bold sm:col-span-2">Temporary password (optional — blank sends an invite link instead)
            <input type="password" autoComplete="new-password" value={form.password} onChange={(e)=>setForm({...form,password:e.target.value})} className={inputClass} /></label>
        </div>
        <p className="mt-3 text-sm font-bold">Skills</p>
        <SkillPicker value={form.skills} onChange={(skills)=>setForm({...form,skills})} />
        <button type="submit" disabled={busy==="create"} className="fx-btn-primary mt-4">
          {busy==="create"?<LoaderCircle className="animate-spin" size={16}/>:<UserPlus size={16}/>}
          {form.password?"Create technician account":"Invite technician"}</button>
      </form>
      <section aria-label="Technician list" className="space-y-3">
        <h2 className="text-xl font-extrabold">Technicians ({technicians.length})</h2>
        {technicians.length ? technicians.map((tech) => {
          const edit = edits[tech._id] || tech;
          const earn = earnings?.technicians?.find((row)=>row.technician._id===tech._id);
          const setEdit = (patch)=>setEdits({...edits,[tech._id]:{...edit,...patch}});
          return <article key={tech._id} className="fx-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-extrabold">{tech.name} {!tech.isActive?<span className="fx-chip-btn">Deactivated</span>:null} {tech.invitePending?<span className="fx-chip-btn">Invite pending</span>:null}</h3>
                <p className="text-sm fx-dim">{tech.email}{tech.phone?` · ${tech.phone}`:""} · {tech.availability} · {tech.workloadLabel}</p>
                <p className="text-sm fx-dim">Earned {peso(earn?.totalEarned||0)} · Unpaid {peso(earn?.unpaid||0)}</p>
              </div>
              <span className="fx-rolechip fx-rolechip-technician">Technician</span>
            </div>
            <details className="fx-more mt-3"><summary>Skills / cap / pay</summary>
              <div className="grid gap-3 pt-3 sm:grid-cols-3">
                <label className="text-sm font-bold">Availability
                  <select value={edit.availability} onChange={(e)=>setEdit({availability:e.target.value})} className={inputClass}>
                    <option value="available">Available</option><option value="busy">Busy</option><option value="off">Off</option></select></label>
                <label className="text-sm font-bold">Max active jobs (blank = no cap)
                  <input type="number" min="0" value={edit.maxActiveJobs ?? ""} onChange={(e)=>setEdit({maxActiveJobs:e.target.value===""?null:Number(e.target.value)})} className={inputClass} /></label>
                <label className="text-sm font-bold">Commission
                  <span className="mt-1 flex gap-2">
                    <select value={edit.commissionType} onChange={(e)=>setEdit({commissionType:e.target.value})} className="border p-2.5 font-normal">
                      <option value="percent">%</option><option value="fixed">₱ fixed</option></select>
                    <input type="number" min="0" value={edit.commissionValue} onChange={(e)=>setEdit({commissionValue:Number(e.target.value)})} className="w-full border p-2.5 font-normal" />
                  </span></label>
              </div>
              <p className="mt-3 text-sm font-bold">Skills</p>
              <SkillPicker value={edit.skills||[]} onChange={(skills)=>setEdit({skills})} />
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" disabled={busy===tech._id} className="fx-btn-primary"
                  onClick={()=>act(tech._id,()=>updateTechnicianAdmin(tech._id,{skills:edit.skills,availability:edit.availability,maxActiveJobs:edit.maxActiveJobs,commissionType:edit.commissionType,commissionValue:edit.commissionValue}),"Technician saved.")}>Save technician</button>
                {tech.isActive
                  ? <button type="button" className="fx-btn-ghost" onClick={()=>act(`deact-${tech._id}`,()=>deactivateTechnicianAdmin(tech._id,{reason:window.prompt("Deactivate reason (optional). They can no longer sign in; reassign open jobs.")||""}),"Technician deactivated.")}>Deactivate</button>
                  : <button type="button" className="fx-btn-ghost" onClick={()=>act(`deact-${tech._id}`,()=>deactivateTechnicianAdmin(tech._id,{reactivate:true}),"Technician reactivated.")}>Reactivate</button>}
              </div>
            </details>
            {earn?.jobs?.filter((job)=>job.payoutStatus==="unpaid").map((job)=>(
              <div key={job._id} className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>Unpaid {peso(job.technicianShare)} · {job.requestNumber}</span>
                <button type="button" className="fx-btn-ghost !min-h-[44px]"
                  onClick={()=>act(`pay-${job._id}`,()=>markPayoutPaid(job._id,{reference:window.prompt("Payout reference (optional)")||""}),"Payout marked paid.")}>Mark payout paid</button>
              </div>))}
          </article>;
        }) : <p className="fx-card p-4 text-sm fx-dim">No technicians yet. FixHub works solo — add one only when you are ready.</p>}
      </section>
    </div>
  );
}
