import { useState } from 'react'
import { BadgeCheck, XCircle, ExternalLink, ShieldAlert } from 'lucide-react'
import { useStore, updateUser, reviewRegistration } from '../lib/store.js'
import { ROLES } from '../lib/seed.js'
import { ago } from '../lib/analytics.js'
import { Card, CardHeader, Badge, PageHeader, useToast } from '../components/ui.jsx'

// Official registers the admin uses to confirm a registration number is real and belongs to this person
const REGISTER = {
  doctor: ['NMC Indian Medical Register', 'https://www.nmc.org.in/information-desk/indian-medical-register/'],
  pharmacist: ['Pharmacy Council of India', 'https://www.pci.nic.in/'],
}

function PendingApprovals({ users }) {
  const toast = useToast()
  const [reject, setReject] = useState(null), [note, setNote] = useState('')
  const pending = users.filter((u) => u.verification === 'pending')
  const act = (u, approve) => {
    const r = reviewRegistration(u.id, approve, note)
    if (!r.ok) return toast({ tone: 'error', title: 'Not saved', desc: r.reason })
    toast({ tone: approve ? 'success' : 'info', title: approve ? `${u.name} approved` : `${u.name} rejected`, desc: approve ? `${ROLES[u.role].label} account is now active` : note })
    setReject(null); setNote('')
  }
  return (
    <Card className="mb-4">
      <CardHeader icon={ShieldAlert} title={`Pending verifications (${pending.length})`} sub="Doctors and pharmacists who signed up. Check the registration number on the official register, then approve or reject." />
      <div className="space-y-3 p-5">
        {!pending.length && <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm muted dark:border-white/15">No registrations waiting. New doctor and pharmacist sign-ups appear here.</div>}
        {pending.map((u) => { const c = u.credentials || {}, [regName, regUrl] = REGISTER[u.role] || []; return (
          <div key={u.id} className="rounded-2xl border border-amber-500/30 bg-amber-500/[.04] p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 font-semibold">{u.name} <Badge tone="amber" dot>{ROLES[u.role]?.label} · pending</Badge></div>
                <div className="mt-0.5 text-xs muted">{u.email} · {u.phone}{u.requestedAt ? ` · requested ${ago(u.requestedAt)}` : ''}</div>
              </div>
              <div className="flex gap-2">
                <button className="btn-outline !text-rose-600" onClick={() => { setReject(reject === u.id ? null : u.id); setNote('') }}><XCircle size={16} /> Reject</button>
                <button className="btn-primary" onClick={() => act(u, true)}><BadgeCheck size={16} /> Approve</button>
              </div>
            </div>
            <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl bg-white/60 p-2.5 dark:bg-white/5"><div className="text-[11px] uppercase tracking-wider muted">Registration no.</div><div className="font-mono font-semibold">{c.regNo || '—'}</div></div>
              <div className="rounded-xl bg-white/60 p-2.5 dark:bg-white/5"><div className="text-[11px] uppercase tracking-wider muted">Council</div><div className="font-medium">{c.council || '—'}</div></div>
              <div className="rounded-xl bg-white/60 p-2.5 dark:bg-white/5"><div className="text-[11px] uppercase tracking-wider muted">Qualification</div><div className="font-medium">{c.qualification || '—'}</div></div>
              <div className="rounded-xl bg-white/60 p-2.5 dark:bg-white/5"><div className="text-[11px] uppercase tracking-wider muted">{u.role === 'doctor' ? 'Hospital / clinic' : 'Pharmacy'}</div><div className="font-medium">{c.workplace || '—'}</div></div>
            </div>
            {regUrl && <a href={regUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400">Verify on {regName} <ExternalLink size={12} /></a>}
            {reject === u.id && (
              <div className="mt-3 flex flex-wrap gap-2">
                <input className="input flex-1" autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason, e.g. registration number not found in the council register" />
                <button className="btn-primary !bg-rose-600 hover:!bg-rose-700" onClick={() => act(u, false)}>Confirm reject</button>
              </div>)}
          </div>) })}
      </div>
    </Card>
  )
}

export default function UsersPage() {
  const s = useStore()
  const toast = useToast()
  const update = (id, patch, msg) => { updateUser(id, patch, msg); toast({ title: 'User updated', desc: msg }) }
  return (
    <div>
      <PageHeader title="Users & Roles" sub="Assign one role per user. Changes take effect on next sign-in and are audited." />
      <PendingApprovals users={s.users} />
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[720px]"><thead><tr><th className="th">User</th><th className="th">Contact</th><th className="th">Role</th><th className="th">Status</th></tr></thead>
          <tbody>{s.users.map((u) => (
            <tr key={u.id} className="tr">
              <td className="td"><div className="flex items-center gap-3"><div className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-brand-400 to-accent-500 text-xs font-bold text-white">{u.name.split(' ').map((x) => x[0]).slice(0, 2).join('')}</div><div><div className="font-semibold">{u.name}</div>{u.id === s.session.id && <Badge tone="sky">you</Badge>}</div></div></td>
              <td className="td text-sm">{u.pid && <code className="mr-1 rounded bg-slate-100 px-1.5 text-xs font-bold dark:bg-white/10">{u.pid}</code>}{u.email}<div className="text-xs muted">{u.phone}</div></td>
              <td className="td"><select disabled={u.id === s.session.id} className="input !w-44" value={u.role} onChange={(e) => update(u.id, { role: e.target.value }, `${u.name} → ${ROLES[e.target.value].label}`)}>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></td>
              <td className="td">{u.verification === 'pending' ? <Badge tone="amber" dot>Awaiting verification</Badge> : u.verification === 'rejected' ? <span title={u.reviewNote || ''}><Badge tone="rose" dot>Rejected</Badge></span> : <button disabled={u.id === s.session.id} onClick={() => update(u.id, { active: !u.active }, `${u.name} ${u.active ? 'deactivated' : 'activated'}`)}><Badge tone={u.active ? 'emerald' : 'rose'} dot>{u.active ? 'Active' : 'Disabled'}</Badge></button>}</td>
            </tr>))}</tbody></table>
      </Card>
    </div>
  )
}
