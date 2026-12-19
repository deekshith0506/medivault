import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { RxView } from './Doctor.jsx'
import { ClipboardList, Hourglass, PackageX, Truck, ScanLine, CheckCircle2, User, Zap, BellRing, ShoppingBag, XCircle, FileCheck2 } from 'lucide-react'
import { downloadInvoice } from '../lib/invoice.js'
import { usePalette } from '../components/charts.jsx'
import { FileText } from 'lucide-react'
import { useStore, issueMedicine, med, fulfilOrder, rejectOrder, completeOrder } from '../lib/store.js'
import { computeKPIs, inr, ago, fmtTime } from '../lib/analytics.js'
import { allocateFEFO, expiryStatus, fefoOrder } from '../lib/fefo.js'
import { Card, CardHeader, Kpi, Badge, PageHeader, useToast, SCHEDULE_TONE, Modal, Empty } from '../components/ui.jsx'

export function IssueResult({ result, onClose }) {
  const pc = usePalette()
  if (!result) return null
  return (
    <Modal open onClose={onClose} title={result.ok ? 'Dispatch successful' : 'Dispatch rejected'}>
      <div className="space-y-2">
        {result.steps.map((st, i) => (
          <div key={i} className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 dark:border-white/10">
            <div className={'grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ' + (st.ok ? 'bg-emerald-500/15 text-emerald-500' : 'bg-rose-500/15 text-rose-500')}>{st.ok ? '✓' : '✕'}</div>
            <div><div className="text-xs font-semibold uppercase tracking-wider muted">{st.step}</div><div className="text-sm">{st.msg}</div></div>
          </div>
        ))}
        {!result.ok && <div className="rounded-xl bg-rose-500/10 p-3 text-sm text-rose-600 dark:text-rose-400"><b>{result.code}</b>: {result.reason}. Logged to audit trail.</div>}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        {result.ok && result.invoice && <button className="btn-outline" onClick={() => downloadInvoice(result.invoice, pc.raw.brand[600])}><FileText size={16} /> GST invoice (PDF)</button>}
        <button className="btn-primary" onClick={onClose}>Done</button>
      </div>
    </Modal>
  )
}

export default function Pharmacist() {
  const s = useStore()
  const nav = useNavigate()
  const toast = useToast()
  const [result, setResult] = useState(null)
  const [preview, setPreview] = useState(null)
  const [rxView, setRxView] = useState(null)
  const k = useMemo(() => computeKPIs(s), [s.batches, s.transactions, s.audit, s.backups])
  const queue = s.prescriptions.filter((r) => r.status === 'pending')
  const online = s.orders.filter((o) => ['placed', 'ready'].includes(o.status))
  const accept = async (o) => { const r = await fulfilOrder(o.id); setResult(r); if (r.ok) toast({ title: `${o.id} packed`, desc: 'Patient notified by SMS' }) }
  const mine = s.transactions.filter((t) => t.type === 'OUT' && t.by === s.session.id && new Date(t.at).toDateString() === new Date().toDateString())
  const pickFirst = useMemo(() => s.medicines.map((m) => ({ m, b: fefoOrder(s.batches.filter((b) => b.medicineId === m.id))[0] })).filter((x) => x.b && expiryStatus(x.b.expiry).d <= 60).sort((a, b) => new Date(a.b.expiry) - new Date(b.b.expiry)).slice(0, 6), [s.batches])

  const dispense = async (rx) => {
    const r = await issueMedicine({ items: rx.items, rxRef: rx.id, patient: rx.patient })
    setPreview(null); setResult(r)
    if (r.ok) toast({ title: `${rx.id} dispensed`, desc: `${rx.patient} · stock updated live` })
  }

  return (
    <div>
      <PageHeader title="Pharmacist Console" sub={`Shift started ${fmtTime(new Date().setHours(9, 0))} · ${queue.length} prescriptions waiting`}>
        <button className="btn-primary" onClick={() => nav('/scan')}><ScanLine size={16} /> Scan & dispatch</button>
      </PageHeader>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Kpi label="Rx + online queue" value={queue.length + online.filter((o) => o.status === 'placed').length} icon={ClipboardList} tone="sky" hint={`${online.filter((o) => o.status === 'placed').length} online orders`} />
        <Kpi label="My dispatches today" value={mine.length} icon={Truck} tone="emerald" hint={inr(mine.reduce((a, t) => a + t.value, 0))} delay={60} />
        <Kpi label="Pick-first batches" value={pickFirst.length} icon={Hourglass} tone="amber" hint="expire ≤ 60 days" delay={120} />
        <Kpi label="Low stock items" value={k.low.length} icon={PackageX} tone="rose" hint="auto SMS sent on breach" delay={180} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
        <Card>
          <CardHeader title="Online orders from patients" sub="Click & collect · accepting runs the issue algorithm (Rx + FEFO)" icon={ShoppingBag} right={<Badge tone="pink">{online.length} open</Badge>} />
          <div className="space-y-3 p-5">
            {online.map((o) => { const p = s.users.find((u) => u.id === o.patientId); return (
              <div key={o.id} className="rounded-2xl border border-slate-200 p-4 dark:border-white/10">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-pink-500/10 text-pink-500"><ShoppingBag size={18} /></div>
                  <div className="flex-1"><div className="font-semibold">{p?.name} <span className="text-xs font-normal muted">· {o.id}</span></div><div className="text-xs muted">{ago(o.at)} · {inr(o.total)} · {p?.phone}</div></div>
                  {o.rxImage && <Badge tone="violet"><FileCheck2 size={11} /> Rx photo</Badge>}{o.rxRef && <Badge tone="violet">{o.rxRef}</Badge>}
                  {o.status === 'placed' ? <>
                    <button className="btn-danger" onClick={() => { rejectOrder(o.id, 'Prescription could not be verified — please visit the store.'); toast({ tone: 'warn', title: `${o.id} rejected`, desc: 'Patient notified' }) }}><XCircle size={15} /> Reject</button>
                    <button className="btn-primary" onClick={() => accept(o)}><Zap size={15} /> Accept & pack</button>
                  </> : <><Badge tone="sky" dot>Ready · code {o.id.slice(-4)}</Badge><button className="btn-outline" onClick={() => completeOrder(o.id)}><CheckCircle2 size={15} /> Handed over</button></>}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">{o.items.map((it) => { const m = med(it.medicineId); return <span key={it.medicineId} className="inline-flex items-center gap-2 rounded-lg bg-slate-100 px-2.5 py-1 text-xs dark:bg-white/5">{m.name} {m.strength} <b>×{it.qty}</b><Badge tone={SCHEDULE_TONE[m.schedule]}>{m.schedule}</Badge></span> })}</div>
              </div>) })}
            {!online.length && <div className="py-6 text-center text-sm muted">No online orders right now.</div>}
          </div>
        </Card>
        <Card>
          <CardHeader title="Prescription queue" sub="FEFO batch allocation is computed before you dispense" icon={ClipboardList} />
          <div className="space-y-3 p-5">
            {queue.map((rx) => (
              <div key={rx.id} className="rounded-2xl border border-slate-200 p-4 transition hover:border-brand-500/40 dark:border-white/10">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-sky-500/10 text-sky-500"><User size={18} /></div>
                  <div className="flex-1"><div className="font-semibold">{rx.patient} <span className="text-xs font-normal muted">· {rx.age}y</span></div><div className="text-xs muted">{rx.id} · {s.users.find((u) => u.id === rx.doctor)?.name} · {ago(rx.at)}</div></div>
                  {rx.kind === 'photo' ? <>
                    <button className="btn-outline" onClick={() => setRxView(rx)}>View photo</button>
                    <button className="btn-primary" onClick={() => nav('/scan', { state: { rxId: rx.id } })}><ScanLine size={15} /> Read & dispense</button>
                  </> : <>
                    <button className="btn-outline" onClick={() => setPreview(rx)}>Review</button>
                    <button className="btn-primary" onClick={() => dispense(rx)}><Zap size={15} /> Dispense</button>
                  </>}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {rx.kind === 'photo' && <div className="flex items-center gap-3"><img src={rx.image} onClick={() => setRxView(rx)} className="h-16 w-12 cursor-pointer rounded-lg border border-slate-200 object-cover dark:border-white/10" /><Badge tone="violet">Handwritten · uploaded by doctor</Badge>{rx.diagnosis && <span className="text-xs muted">{rx.diagnosis}</span>}</div>}
                  {rx.items.map((it) => { const m = med(it.medicineId); return <span key={it.medicineId} className="inline-flex items-center gap-2 rounded-lg bg-slate-100 px-2.5 py-1 text-xs dark:bg-white/5">{m.name} {m.strength} <b>×{it.qty}</b>{it.dose && <span className="font-mono muted">{it.dose}</span>}<Badge tone={SCHEDULE_TONE[m.schedule]}>{m.schedule}</Badge></span> })}
                </div>
              </div>
            ))}
            {!queue.length && <Empty icon={CheckCircle2} title="Queue clear" sub="All prescriptions dispensed. Nice work!" />}
          </div>
        </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Dispense these first" sub="Earliest-expiring sellable batches" icon={Hourglass} />
            <div className="space-y-2 p-4">
              {pickFirst.map(({ m, b }) => { const e = expiryStatus(b.expiry); return (
                <div key={b.id} className="flex items-center gap-3 rounded-xl px-2 py-1.5">
                  <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{m.name}</div><div className="text-xs muted">{b.batchNo} · rack {b.rack} · {b.qty} units</div></div>
                  <Badge tone={e.tone} dot>{e.label}</Badge>
                </div>) })}
              {!pickFirst.length && <div className="p-4 text-center text-sm muted">Nothing urgent</div>}
            </div>
          </Card>
          <Card>
            <CardHeader title="Recent alerts" sub="Email / SMS sent by the system" icon={BellRing} />
            <div className="space-y-2 p-4">
              {s.outbox.slice(0, 4).map((o) => <div key={o.id} className="rounded-xl bg-slate-50 p-2.5 text-xs dark:bg-white/[.03]"><div className="flex justify-between"><Badge tone={o.channel === 'sms' ? 'violet' : 'sky'}>{o.channel.toUpperCase()}</Badge><span className="muted">{ago(o.at)}</span></div><div className="mt-1 font-medium">{o.subject}</div></div>)}
              {!s.outbox.length && <div className="p-2 text-center text-sm muted">No alerts yet — they appear automatically when stock drops below reorder level.</div>}
            </div>
          </Card>
        </div>
      </div>

      {preview && (
        <Modal open wide onClose={() => setPreview(null)} title={`Review ${preview.id} · ${preview.patient}`}>
          <div className="space-y-3">
            {preview.items.map((it) => { const m = med(it.medicineId); const a = allocateFEFO(s.batches, it.medicineId, it.qty); return (
              <div key={it.medicineId} className="rounded-xl border border-slate-200 p-3 dark:border-white/10">
                <div className="flex items-center justify-between"><div className="font-semibold">{m.name} {m.strength} × {it.qty}</div><Badge tone={a.shortfall ? 'rose' : 'emerald'}>{a.shortfall ? `Short ${a.shortfall}` : 'Available'}</Badge></div>
                <div className="mt-2 flex flex-wrap gap-2">{a.allocations.map((x) => <span key={x.batchId} className="rounded-lg bg-brand-500/10 px-2 py-1 text-xs text-brand-700 dark:text-brand-300">{x.batchNo} · exp {new Date(x.expiry).toLocaleDateString()} · take {x.take}</span>)}
                  {a.blockedExpired.map((b) => <span key={b.id} className="rounded-lg bg-rose-500/10 px-2 py-1 text-xs text-rose-600 line-through">{b.batchNo} expired</span>)}</div>
              </div>) })}
          </div>
          <div className="mt-5 flex justify-end gap-2"><button className="btn-ghost" onClick={() => setPreview(null)}>Close</button><button className="btn-primary" onClick={() => dispense(preview)}>Confirm & dispense</button></div>
        </Modal>
      )}
      <IssueResult result={result} onClose={() => setResult(null)} />
      <RxView rx={rxView} onClose={() => setRxView(null)} />
    </div>
  )
}
