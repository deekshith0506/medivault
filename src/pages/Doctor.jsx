import { useMemo, useState } from 'react'
import { Search, UserPlus, User, FileSignature, Upload, Send, Trash2, AlertTriangle, ClipboardList, Image as ImageIcon, PenLine, Phone, CheckCircle2, X } from 'lucide-react'
import { useStore, createPrescription, registerPatient, med, logAllowed } from '../lib/store.js'
import { ALLERGY_GROUPS } from '../lib/seed.js'
import { checkInteractions } from '../lib/interactions.js'
import InteractionAlerts from '../components/InteractionAlerts.jsx'
import { stockMap, ago, fmtDate } from '../lib/analytics.js'
import { Card, CardHeader, Badge, PageHeader, Tabs, Modal, Empty, useToast, SCHEDULE_TONE, cx } from '../components/ui.jsx'
import { QuickAdd } from './Scan.jsx'

const DOSES = ['1-0-1', '1-0-0', '0-0-1', '1-1-1', '0-1-0', '1-1-0', 'SOS']
const perDay = (d) => (d === 'SOS' ? 1 : d.split('-').reduce((a, x) => a + +x, 0))
const autoQty = (m, dose, days) => (['Tablet', 'Capsule'].includes(m.form) ? Math.max(1, perDay(dose) * (days || 1)) : 1)

export function allergyHit(patient, m) {
  for (const a of patient?.allergies || []) {
    const group = ALLERGY_GROUPS[a] || []
    if (group.includes(m.name) || [m.name, m.generic].some((x) => x.toLowerCase().includes(a.toLowerCase()))) return a
  }
  return null
}

async function shrink(dataUrl, max = 1400) {
  const img = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = dataUrl })
  const k = Math.min(1, max / Math.max(img.width, img.height))
  const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.8)
}

function RegisterModal({ open, onClose, onDone }) {
  const [f, setF] = useState({ name: '', age: '', gender: 'M', phone: '+91 ', allergies: [] })
  const [err, setErr] = useState('')
  const submit = (e) => { e.preventDefault(); const r = registerPatient(f); if (!r.ok) return setErr(r.reason); onDone(r.patient); setF({ name: '', age: '', gender: 'M', phone: '+91 ', allergies: [] }); setErr('') }
  return (
    <Modal open={open} onClose={onClose} title="Register new patient">
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><label className="label">Full name</label><input autoFocus className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div><label className="label">Age</label><input className="input" type="number" min="0" max="120" value={f.age} onChange={(e) => setF({ ...f, age: e.target.value })} /></div>
        <div><label className="label">Gender</label><select className="input" value={f.gender} onChange={(e) => setF({ ...f, gender: e.target.value })}><option value="M">Male</option><option value="F">Female</option><option value="O">Other</option></select></div>
        <div className="col-span-2"><label className="label">Mobile number (prescription SMS goes here)</label><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
        <div className="col-span-2"><label className="label">Known allergies</label><div className="flex flex-wrap gap-2">{Object.keys(ALLERGY_GROUPS).map((a) => <button type="button" key={a} onClick={() => setF({ ...f, allergies: f.allergies.includes(a) ? f.allergies.filter((x) => x !== a) : [...f.allergies, a] })} className={cx('rounded-full px-3 py-1 text-xs font-medium', f.allergies.includes(a) ? 'bg-rose-500 text-white' : 'bg-slate-100 dark:bg-white/5')}>{a}</button>)}</div></div>
        {err && <div className="col-span-2 rounded-xl bg-rose-500/10 p-2.5 text-sm text-rose-600">{err}</div>}
        <div className="col-span-2 mt-1 flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary"><UserPlus size={16} />Register & select</button></div>
      </form>
    </Modal>
  )
}

export default function Doctor() {
  const s = useStore()
  const toast = useToast()
  const me = s.session
  const [q, setQ] = useState('')
  const [pid, setPid] = useState(null)
  const [mode, setMode] = useState('write')
  const [lines, setLines] = useState([])
  const [image, setImage] = useState(null)
  const [diagnosis, setDiagnosis] = useState('')
  const [notes, setNotes] = useState('')
  const [reg, setReg] = useState(false)
  const [sent, setSent] = useState(null)
  const [view, setView] = useState(null)
  const stock = useMemo(() => stockMap(s.batches), [s.batches])
  const patients = s.users.filter((u) => u.role === 'patient')
  const patient = patients.find((p) => p.id === pid)
  const hits = q.trim() ? patients.filter((p) => [p.pid, p.name, p.phone.replace(/\s/g, '')].some((x) => x?.toLowerCase().includes(q.toLowerCase().replace(/\s/g, '')))).slice(0, 6) : []
  const history = patient ? s.prescriptions.filter((r) => r.patientId === patient.id) : []
  const mine = s.prescriptions.filter((r) => r.doctor === me.id)

  const addLine = (m) => { if (lines.some((l) => l.medicineId === m.id)) return; const dose = '1-0-1', days = 5; setLines([...lines, { medicineId: m.id, dose, days, timing: 'After food', qty: autoQty(m, dose, days) }]) }
  const upd = (id, patch) => setLines(lines.map((l) => { if (l.medicineId !== id) return l; const n = { ...l, ...patch }; if (!('qty' in patch)) n.qty = autoQty(med(id), n.dose, n.days); return n }))
  const reset = () => { setLines([]); setImage(null); setDiagnosis(''); setNotes('') }
  const allergies = patient ? lines.map((l) => ({ l, a: allergyHit(patient, med(l.medicineId)) })).filter((x) => x.a) : []
  // drug–drug interactions: the new lines against each other and against the patient's prescriptions from the last 30 days
  const currentMeds = history.filter((r) => Date.now() - new Date(r.at) < 30 * 864e5).flatMap((r) => (r.items || []).map((i) => med(i.medicineId))).filter(Boolean)
  const interactions = lines.length ? checkInteractions([...lines.map((l) => med(l.medicineId)), ...currentMeds.filter((m) => !lines.some((l) => l.medicineId === m.id)).map((m) => ({ ...m, current: true }))])
    .filter((w) => !(w.a.current && w.b.current)) : []

  const send = () => {
    const severe = interactions.filter((w) => w.severity === 'severe')
    if (severe.length && !window.confirm(`Severe interaction: ${severe.map((w) => `${w.a.name} + ${w.b.name}`).join(', ')}.\n\n${severe[0].risk}\n\nSend this prescription anyway? Your decision will be recorded in the audit trail.`)) return
    if (severe.length) logAllowed('prescription.interaction.override', `${patient?.pid || ''} · ${severe.map((w) => `${w.a.name} + ${w.b.name}`).join(', ')}`)
    const r = createPrescription({ patientId: pid, items: mode === 'write' ? lines : [], image: mode === 'upload' ? image : null, diagnosis, notes })
    if (!r.ok) return toast({ tone: 'error', title: 'Not sent', desc: r.reason })
    setSent(r.rx); reset(); toast({ title: `${r.rx.id} sent to ${patient.name}`, desc: `Visible in the patient's app and the pharmacy queue · SMS sent to ${patient.phone}` })
  }

  return (
    <div>
      <PageHeader title="Doctor's Desk" sub="Find a patient by ID, then write or upload their prescription. It reaches the patient's app and the pharmacy instantly.">
        <button className="btn-outline" onClick={() => setReg(true)}><UserPlus size={16} /> Register patient</button>
      </PageHeader>

      <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
        {/* ---------- patient lookup ---------- */}
        <div className="space-y-4">
          <Card className="p-5">
            <div className="label">Patient ID, phone or name</div>
            <div className="relative"><Search size={16} className="absolute left-3 top-2.5 text-slate-400" /><input autoFocus className="input pl-9" placeholder="PAT-1001 or 99000…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            {hits.length > 0 && <div className="mt-2 space-y-1">{hits.map((p) => (
              <button key={p.id} onClick={() => { setPid(p.id); setQ(''); setSent(null) }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-brand-500/10">
                <code className="rounded bg-slate-100 px-1.5 text-xs dark:bg-white/10">{p.pid}</code><span className="text-sm font-medium">{p.name}</span><span className="ml-auto text-xs muted">{p.age}{p.gender}</span>
              </button>))}</div>}
            {q && !hits.length && <div className="mt-3 text-center text-sm muted">No patient found. <button className="font-semibold text-brand-600 dark:text-brand-400" onClick={() => setReg(true)}>Register new patient</button></div>}
            {!q && !patient && <div className="mt-3 flex flex-wrap gap-1.5">{patients.slice(0, 4).map((p) => <button key={p.id} onClick={() => setPid(p.id)} className="rounded-lg border border-slate-200 px-2 py-1 text-xs hover:border-brand-500 dark:border-white/10">{p.pid} · {p.name.split(' ')[0]}</button>)}</div>}
          </Card>

          {patient && (
            <Card className="animate-fade-up overflow-hidden">
              <div className="bg-gradient-to-br from-brand-500/15 to-accent-500/10 p-5">
                <div className="flex items-center gap-3">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-brand-400 to-accent-500 font-bold text-white">{patient.name.split(' ').map((x) => x[0]).slice(0, 2).join('')}</div>
                  <div className="flex-1"><div className="font-display text-lg font-bold">{patient.name}</div><div className="text-xs muted">{patient.age ? `${patient.age} yrs` : ''} {patient.gender === 'M' ? '· Male' : patient.gender === 'F' ? '· Female' : ''}</div></div>
                  <button className="btn-ghost !p-1.5" onClick={() => setPid(null)}><X size={16} /></button>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2"><code className="rounded-lg bg-white px-2 py-1 text-sm font-bold dark:bg-white/10">{patient.pid}</code><span className="flex items-center gap-1 text-xs muted"><Phone size={12} />{patient.phone}</span></div>
              </div>
              <div className="space-y-3 p-5">
                <div><div className="label">Allergies</div>{patient.allergies?.length ? <div className="flex flex-wrap gap-1.5">{patient.allergies.map((a) => <Badge key={a} tone="rose" dot>{a}</Badge>)}</div> : <span className="text-sm muted">None recorded</span>}</div>
                <div><div className="label">Prescription history</div>
                  <div className="space-y-1.5">{history.slice(0, 5).map((r) => <button key={r.id} onClick={() => setView(r)} className="flex w-full items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-left text-xs hover:bg-slate-100 dark:bg-white/[.03] dark:hover:bg-white/5"><b>{r.id}</b><span className="muted">{fmtDate(r.at)}</span><Badge tone={r.status === 'pending' ? 'amber' : 'emerald'} className="ml-auto">{r.status}</Badge></button>)}
                    {!history.length && <span className="text-sm muted">First visit</span>}</div>
                </div>
              </div>
            </Card>
          )}
        </div>

        {/* ---------- prescription composer ---------- */}
        <Card className="flex flex-col">
          <CardHeader title="New prescription" sub={patient ? `For ${patient.name} · ${patient.pid}` : 'Select a patient first'} icon={FileSignature} right={patient && <Tabs value={mode} onChange={setMode} tabs={[{ value: 'write', label: 'Write', icon: PenLine }, { value: 'upload', label: 'Upload photo', icon: ImageIcon }]} />} />
          {sent && (
            <div className="mx-5 mt-4 flex items-center gap-3 rounded-xl bg-emerald-500/10 p-3 text-sm"><CheckCircle2 className="text-emerald-500" size={18} /><div><b>{sent.id}</b> sent to {sent.patient}. They can order it from their app; the pharmacist sees it in the queue.</div></div>
          )}
          {!patient ? <div className="flex-1 p-5"><Empty icon={User} title="No patient selected" sub="Search by Patient ID (e.g. PAT-1001), phone or name" /></div> : (
            <div className="flex-1 space-y-4 p-5">
              <div><label className="label">Diagnosis / complaint</label><input className="input" placeholder="e.g. Acute gastritis, allergic rhinitis" value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} /></div>
              {mode === 'write' ? (
                <>
                  <div><label className="label">Add medicine (name, generic or brand)</label><QuickAdd medicines={s.medicines} onPick={addLine} placeholder="Type Dolo, Pan D, Montek, Amoxicillin…" /></div>
                  <InteractionAlerts warnings={interactions} />
                  {allergies.map(({ l, a }) => <div key={l.medicineId} className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-600 dark:text-rose-400"><AlertTriangle size={16} /><b>Allergy alert:</b> {patient.name} is allergic to {a} — {med(l.medicineId).name} belongs to this group.</div>)}
                  <div className="space-y-2">
                    {lines.map((l, i) => { const m = med(l.medicineId); const st = stock[m.id] || 0; return (
                      <div key={l.medicineId} className={cx('rounded-xl border p-3', allergyHit(patient, m) ? 'border-rose-500/50' : 'border-slate-200 dark:border-white/10')}>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="grid h-6 w-6 place-items-center rounded-md bg-slate-100 text-xs font-bold dark:bg-white/10">{i + 1}</span>
                          <span className="font-semibold">{m.form === 'Tablet' ? 'Tab' : m.form === 'Capsule' ? 'Cap' : m.form === 'Injection' ? 'Inj' : m.form} {m.name}</span><span className="text-xs muted">{m.strength}</span>
                          <Badge tone={SCHEDULE_TONE[m.schedule]}>{m.schedule}</Badge>
                          <span className={cx('text-xs', st === 0 ? 'text-rose-500' : st < m.reorderLevel * 0.3 ? 'text-amber-500' : 'text-emerald-500')}>● {st === 0 ? 'out of stock' : st < m.reorderLevel * 0.3 ? 'low stock' : 'in stock'}</span>
                          <button className="btn-ghost ml-auto !p-1.5 text-rose-500" onClick={() => setLines(lines.filter((x) => x.medicineId !== l.medicineId))}><Trash2 size={15} /></button>
                        </div>
                        <div className="mt-3 flex flex-wrap items-end gap-3">
                          <div><div className="label">Dose (M-A-N)</div><div className="flex flex-wrap gap-1">{DOSES.map((d) => <button key={d} onClick={() => upd(l.medicineId, { dose: d })} className={cx('rounded-lg px-2 py-1 font-mono text-xs', l.dose === d ? 'bg-brand-500 text-white' : 'bg-slate-100 dark:bg-white/5')}>{d}</button>)}</div></div>
                          <div className="w-20"><div className="label">Days</div><input className="input !py-1.5" type="number" min="1" max="180" value={l.days} onChange={(e) => upd(l.medicineId, { days: Math.max(1, +e.target.value || 1) })} /></div>
                          <div><div className="label">When</div><select className="input !py-1.5" value={l.timing} onChange={(e) => upd(l.medicineId, { timing: e.target.value })}><option>After food</option><option>Before food</option><option>At bedtime</option><option>Empty stomach</option></select></div>
                          <div className="w-20"><div className="label">Qty</div><input className="input !py-1.5 font-semibold" type="number" min="1" value={l.qty} onChange={(e) => upd(l.medicineId, { qty: Math.max(1, +e.target.value || 1) })} /></div>
                        </div>
                      </div>) })}
                    {!lines.length && <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm muted dark:border-white/15">Search above to add medicines. Quantity is calculated from dose × days.</div>}
                  </div>
                </>
              ) : (
                <div>
                  {!image ? (
                    <label className="grid cursor-pointer place-items-center rounded-2xl border-2 border-dashed border-slate-300 p-10 text-center transition hover:border-brand-500 hover:bg-brand-500/5 dark:border-white/15">
                      <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) { const r = new FileReader(); r.onload = async () => setImage(await shrink(r.result)); r.readAsDataURL(f) } e.target.value = '' }} />
                      <Upload className="text-brand-500" /><div className="mt-2 font-semibold">Upload the handwritten prescription</div><div className="text-xs muted">Photo or scan · it is attached to {patient.pid}</div>
                    </label>
                  ) : (
                    <div className="relative"><img src={image} className="max-h-96 w-full rounded-xl border border-slate-200 object-contain dark:border-white/10" /><button className="btn-danger absolute right-2 top-2 !py-1" onClick={() => setImage(null)}><Trash2 size={14} />Remove</button></div>
                  )}
                </div>
              )}
              <div><label className="label">Advice / notes for patient & pharmacist</label><textarea className="input min-h-[70px]" placeholder="e.g. Drink plenty of water. Review after 5 days." value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
            </div>
          )}
          {patient && (
            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 p-5 dark:border-white/5">
              <div className="text-xs muted">Signed digitally as <b className="text-slate-700 dark:text-slate-200">{me.name}</b></div>
              <button className="btn-primary ml-auto !px-5 !py-2.5" disabled={mode === 'write' ? !lines.length : !image} onClick={send}><Send size={16} /> Send to {patient.pid}</button>
            </div>
          )}
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader title="Prescriptions I issued" sub={`${mine.length} total · ${mine.filter((r) => r.status === 'pending').length} not yet dispensed`} icon={ClipboardList} />
        <div className="overflow-x-auto p-2">
          <table className="w-full min-w-[640px]"><thead><tr><th className="th">Rx</th><th className="th">Patient</th><th className="th">Type</th><th className="th">Medicines</th><th className="th">Issued</th><th className="th">Status</th></tr></thead>
            <tbody>{mine.map((r) => { const p = s.users.find((u) => u.id === r.patientId); return (
              <tr key={r.id} className="tr cursor-pointer" onClick={() => setView(r)}>
                <td className="td font-semibold">{r.id}</td><td className="td text-sm">{r.patient}<div className="text-xs muted">{p?.pid}</div></td>
                <td className="td"><Badge tone={r.kind === 'photo' ? 'violet' : 'sky'}>{r.kind === 'photo' ? 'Photo' : 'Digital'}</Badge></td>
                <td className="td max-w-xs truncate text-sm">{r.items.length ? r.items.map((i) => med(i.medicineId).name).join(', ') : <span className="muted">handwritten — read at pharmacy</span>}</td>
                <td className="td text-xs muted">{ago(r.at)}</td><td className="td"><Badge tone={r.status === 'pending' ? 'amber' : 'emerald'} dot>{r.status === 'pending' ? 'Waiting' : 'Dispensed'}</Badge></td>
              </tr>) })}</tbody></table>
          {!mine.length && <Empty icon={ClipboardList} title="Nothing issued yet" />}
        </div>
      </Card>

      <RegisterModal open={reg} onClose={() => setReg(false)} onDone={(p) => { setReg(false); setPid(p.id); setQ(''); toast({ title: `Registered ${p.pid}`, desc: `${p.name} can now receive prescriptions` }) }} />
      <RxView rx={view} onClose={() => setView(null)} />
    </div>
  )
}

export function RxView({ rx, onClose }) {
  const s = useStore()
  if (!rx) return null
  const doc = s.users.find((u) => u.id === rx.doctor), p = s.users.find((u) => u.id === rx.patientId)
  return (
    <Modal open wide onClose={onClose} title={`Prescription ${rx.id}`}>
      <div className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-800 dark:border-white/10">
        <div className="flex items-start justify-between border-b border-slate-200 pb-3"><div><div className="font-display text-lg font-bold text-brand-700">{doc?.name || 'Doctor'}</div><div className="text-xs text-slate-500">MediVault e-Prescription · {fmtDate(rx.at)}</div></div><div className="text-right text-sm"><b>{rx.patient}</b><div className="text-xs text-slate-500">{p?.pid} · {rx.age ? rx.age + ' yrs' : ''}</div></div></div>
        {rx.diagnosis && <div className="mt-3 text-sm"><span className="text-slate-500">Diagnosis:</span> <b>{rx.diagnosis}</b></div>}
        <div className="mt-3 font-serif text-2xl text-brand-700">℞</div>
        {rx.items.length > 0 && <table className="mt-1 w-full text-sm"><tbody>{rx.items.map((i, k) => { const m = med(i.medicineId); return <tr key={k} className="border-b border-slate-100"><td className="py-2 pr-2 font-semibold">{k + 1}. {m.name} {m.strength}</td><td className="py-2 font-mono">{i.dose || ''}</td><td className="py-2">{i.days ? `× ${i.days} days` : ''}</td><td className="py-2 text-slate-500">{i.timing || ''}</td><td className="py-2 text-right font-semibold">Qty {i.qty}</td></tr> })}</tbody></table>}
        {rx.image && <img src={rx.image} className="mt-2 max-h-[60vh] w-full rounded-xl object-contain" />}
        {rx.notes && <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm"><span className="text-slate-500">Advice:</span> {rx.notes}</div>}
      </div>
    </Modal>
  )
}
