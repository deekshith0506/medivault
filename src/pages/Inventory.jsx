import { useMemo, useState, Fragment } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Search, Plus, ChevronDown, Trash2, Boxes, ArrowDownWideNarrow, Download } from 'lucide-react'
import { useStore, receiveStock, disposeExpired } from '../lib/store.js'
import { can } from '../lib/rbac.js'
import { fefoOrder, expiryStatus } from '../lib/fefo.js'
import { stockMap, inr, fmtDate, toCSV, downloadFile } from '../lib/analytics.js'
import { Card, Badge, PageHeader, Modal, useToast, SCHEDULE_TONE, Progress, Empty, Tabs, cx } from '../components/ui.jsx'

export function ReceiveModal({ open, onClose, preset }) {
  const medicines = useStore((s) => s.medicines)
  const toast = useToast()
  const [f, setF] = useState({ medicineId: preset || 'm1', batchNo: '', qty: 100, expiry: new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10), supplier: 'Cipla Distributors', rack: 'R1-A' })
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const submit = async (e) => {
    e.preventDefault()
    if (new Date(f.expiry) <= new Date()) return toast({ tone: 'error', title: 'Rejected', desc: 'Cannot receive an already-expired batch.' })
    const r = await receiveStock({ ...f, qty: +f.qty, expiry: new Date(f.expiry).toISOString(), batchNo: f.batchNo || 'BN' + Math.floor(Math.random() * 1e6) })
    r.ok ? toast({ title: 'Stock received', desc: 'Batch added and slotted into FEFO order.' }) : toast({ tone: 'error', title: 'Denied', desc: r.reason })
    onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title="Receive stock (GRN)">
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <div className="col-span-2"><label className="label">Medicine</label><select className="input" value={f.medicineId} onChange={up('medicineId')}>{medicines.map((m) => <option key={m.id} value={m.id}>{m.name} {m.strength}</option>)}</select></div>
        <div><label className="label">Batch no.</label><input className="input" placeholder="auto" value={f.batchNo} onChange={up('batchNo')} /></div>
        <div><label className="label">Quantity</label><input className="input" type="number" min="1" value={f.qty} onChange={up('qty')} /></div>
        <div><label className="label">Expiry date</label><input className="input" type="date" value={f.expiry} onChange={up('expiry')} /></div>
        <div><label className="label">Rack</label><input className="input" value={f.rack} onChange={up('rack')} /></div>
        <div className="col-span-2"><label className="label">Supplier</label><input className="input" value={f.supplier} onChange={up('supplier')} /></div>
        <div className="col-span-2 mt-2 flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary">Add batch</button></div>
      </form>
    </Modal>
  )
}

export default function Inventory() {
  const s = useStore()
  const toast = useToast()
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') || '')
  const [filter, setFilter] = useState(params.get('f') || 'all')
  const [cat, setCat] = useState('All')
  const [open, setOpen] = useState(null)
  const [recv, setRecv] = useState(false)
  const stock = useMemo(() => stockMap(s.batches), [s.batches])
  const cats = ['All', ...new Set(s.medicines.map((m) => m.category))]
  const expiredCount = s.batches.filter((b) => b.qty > 0 && new Date(b.expiry) <= Date.now()).length

  const rows = useMemo(() => s.medicines.map((m) => {
    const bs = s.batches.filter((b) => b.medicineId === m.id && b.qty > 0)
    const order = fefoOrder(bs)
    const next = order[0]
    const near = bs.some((b) => { const d = expiryStatus(b.expiry).d; return d > 0 && d <= 90 })
    const expired = bs.some((b) => expiryStatus(b.expiry).d <= 0)
    return { m, bs, order, next, st: stock[m.id] || 0, near, expired }
  }).filter(({ m, st, near, expired }) => {
    if (q && !(m.name + m.generic + m.barcode).toLowerCase().includes(q.toLowerCase())) return false
    if (cat !== 'All' && m.category !== cat) return false
    if (filter === 'low') return st < m.reorderLevel
    if (filter === 'near') return near
    if (filter === 'expired') return expired
    return true
  }), [s.medicines, s.batches, q, filter, cat, stock])

  const exportCSV = () => downloadFile('inventory.csv', toCSV(s.batches.filter((b) => b.qty > 0).map((b) => { const m = s.medicines.find((x) => x.id === b.medicineId); return { medicine: m.name, strength: m.strength, schedule: m.schedule, batch: b.batchNo, qty: b.qty, expiry: b.expiry.slice(0, 10), rack: b.rack, supplier: b.supplier } })), 'text/csv')

  return (
    <div>
      <PageHeader title="Inventory" sub="Batches are auto-sorted First-Expiry-First-Out. Expired batches are locked from dispatch.">
        <button className="btn-outline" onClick={exportCSV}><Download size={16} /> CSV</button>
        {can(s.session, 'inventory.dispose') && expiredCount > 0 && <button className="btn-danger" onClick={() => { const r = disposeExpired(); toast({ tone: 'warn', title: `${r.count} expired batches quarantined`, desc: 'Logged as DISPOSE for the compliance report.' }) }}><Trash2 size={16} /> Dispose {expiredCount} expired</button>}
        {can(s.session, 'inventory.receive') && <button className="btn-primary" onClick={() => setRecv(true)}><Plus size={16} /> Receive stock</button>}
      </PageHeader>

      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4 dark:border-white/5">
          <div className="relative min-w-[220px] flex-1"><Search size={16} className="absolute left-3 top-2.5 text-slate-400" /><input className="input pl-9" placeholder="Search name, generic, barcode…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <Tabs value={filter} onChange={setFilter} tabs={[{ value: 'all', label: 'All' }, { value: 'low', label: 'Low stock' }, { value: 'near', label: 'Near expiry' }, { value: 'expired', label: 'Expired' }]} />
          <select className="input !w-auto" value={cat} onChange={(e) => setCat(e.target.value)}>{cats.map((c) => <option key={c}>{c}</option>)}</select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px]">
            <thead><tr><th className="th">Medicine</th><th className="th">Schedule</th><th className="th">Stock</th><th className="th">Next FEFO batch</th><th className="th">Batches</th><th className="th">Value</th><th className="th"></th></tr></thead>
            <tbody>
              {rows.map(({ m, bs, next, st, expired }) => {
                const es = next && expiryStatus(next.expiry)
                const isOpen = open === m.id
                return (
                  <Fragment key={m.id}>
                    <tr className="tr cursor-pointer" onClick={() => setOpen(isOpen ? null : m.id)}>
                      <td className="td"><div className="font-semibold text-slate-900 dark:text-white">{m.name} <span className="font-normal muted">{m.strength}</span></div><div className="text-xs muted">{m.generic} · {m.form} · {m.category}</div></td>
                      <td className="td"><Badge tone={SCHEDULE_TONE[m.schedule]}>Sch {m.schedule}</Badge></td>
                      <td className="td w-44"><div className="flex items-center justify-between text-sm"><b>{st}</b><span className="text-xs muted">min {m.reorderLevel}</span></div><div className="mt-1"><Progress value={(st / (m.reorderLevel * 2)) * 100} tone={st < m.reorderLevel ? (st === 0 ? 'rose' : 'amber') : 'brand'} /></div></td>
                      <td className="td">{next ? <div className="flex items-center gap-2"><code className="text-xs">{next.batchNo}</code><Badge tone={es.tone} dot>{es.label}</Badge></div> : <Badge tone="rose">No sellable stock</Badge>}</td>
                      <td className="td"><span className="text-sm">{bs.length}</span>{expired && <Badge tone="rose" className="ml-2">expired inside</Badge>}</td>
                      <td className="td font-medium">{inr(st * m.price)}</td>
                      <td className="td"><ChevronDown size={16} className={cx('transition', isOpen && 'rotate-180')} /></td>
                    </tr>
                    {isOpen && (
                      <tr><td colSpan={7} className="bg-slate-50/70 px-4 py-4 dark:bg-white/[.015]">
                        <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider muted"><ArrowDownWideNarrow size={14} /> FEFO pick order · barcode {m.barcode}</div>
                        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                          {[...bs].sort((a, b) => new Date(a.expiry) - new Date(b.expiry)).map((b, i) => { const e = expiryStatus(b.expiry); const sellable = e.d > 0; const nExp = bs.filter((x) => expiryStatus(x.expiry).d <= 0).length; return (
                            <div key={b.id} className={cx('flex items-center gap-3 rounded-xl border p-3', sellable ? 'border-slate-200 bg-white dark:border-white/10 dark:bg-white/[.03]' : 'border-rose-500/30 bg-rose-500/5')}>
                              <div className={cx('grid h-8 w-8 place-items-center rounded-lg text-xs font-bold', sellable ? (i === nExp ? 'bg-brand-500 text-white' : 'bg-slate-100 dark:bg-white/10') : 'bg-rose-500/20 text-rose-500')}>{sellable ? '#' + (i + 1 - nExp) : '✕'}</div>
                              <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><code className="text-xs font-semibold">{b.batchNo}</code><Badge tone={e.tone}>{e.label}</Badge></div><div className="text-xs muted">Exp {fmtDate(b.expiry)} · {b.rack} · {b.supplier}</div></div>
                              <div className="text-right"><div className="font-bold">{b.qty}</div><div className="text-[10px] muted">units</div></div>
                            </div>) })}
                        </div>
                      </td></tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
          {!rows.length && <Empty icon={Boxes} title="No medicines match" sub="Try a different filter" />}
        </div>
      </Card>
      {recv && <ReceiveModal open onClose={() => setRecv(false)} />}
    </div>
  )
}
