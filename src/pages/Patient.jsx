import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { FileText, Search, ShoppingBag, Plus, Minus, Trash2, Upload, FileCheck2, MapPin, Package, CheckCircle2, Clock, XCircle, ClipboardList, Store, ShieldAlert, Repeat, Navigation, Bell, Wand2, Loader2 } from 'lucide-react'
import { readHandwritingFree } from '../lib/rxreader.js'
import { useStore, placeOrder, cancelOrder, med, takeCartQueue } from '../lib/store.js'
import { stockMap, inr, ago, fmtDate } from '../lib/analytics.js'
import { Card, CardHeader, Badge, Tabs, useToast, Empty, cx } from '../components/ui.jsx'
import { RxView } from './Doctor.jsx'
import { checkInteractions } from '../lib/interactions.js'
import InteractionAlerts from '../components/InteractionAlerts.jsx'
import { downloadInvoice } from '../lib/invoice.js'
import { usePalette } from '../components/charts.jsx'
import Scene3D from '../components/Scene3D.jsx'

const hav = (a, b) => { const r = (x) => (x * Math.PI) / 180; const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)) }
const RX_LABEL = { OTC: ['No prescription', 'emerald'], H: ['Prescription required', 'amber'], H1: ['Prescription required', 'amber'], X: ['In-store only', 'rose'] }
const STEPS = ['placed', 'ready', 'collected']
const STEP_LABEL = { placed: 'Order placed', ready: 'Ready for pickup', collected: 'Collected' }

function Availability({ qty, m, alt }) {
  if (qty >= m.reorderLevel * 0.3) return <span className="flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />In stock</span>
  if (qty > 0) return <span className="flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-400"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" />Only {qty} left</span>
  return <span className="text-xs font-medium text-rose-500">Out of stock{alt ? <span className="block font-normal muted">Available at {alt.name} · {alt.dist.toFixed(1)} km</span> : ''}</span>
}

export default function Patient() {
  const s = useStore()
  const nav = useNavigate()
  const toast = useToast()
  const me = s.session
  const pc = usePalette()
  const [tab, setTab] = useState('shop')
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('q') || '')
  useEffect(() => { const v = params.get('q'); if (v != null) { setQ(v); setTab('shop') } }, [params])
  const [cat, setCat] = useState('All')
  const [cart, setCart] = useState([])
  const [rxRef, setRxRef] = useState('')
  const [rxImg, setRxImg] = useState(null)
  const [rxOpen, setRxOpen] = useState(null)
  const [reading, setReading] = useState(null) // null | { stage, mb }
  // items the assistant asked to add
  const cartQueue = useStore((st) => st.cartQueue)
  useEffect(() => { const q = takeCartQueue(); if (q.length) { q.forEach((i) => setQty(i.medicineId, Math.min(i.qty, stock[i.medicineId] || i.qty))); setTab('shop'); toast({ title: 'Added to your cart', desc: q.map((i) => `${med(i.medicineId).name} ×${i.qty}`).join(', ') }) } }, [cartQueue])
  // Upload a prescription photo: the free on-device AI reads it and fills the cart
  const readRx = (file) => {
    if (!file) return
    setRxImg(file.name)
    const fr = new FileReader()
    fr.onload = async () => {
      setReading({ stage: 'start' })
      try {
        const out = await readHandwritingFree(fr.result, s.medicines, (ev) => {
          if (ev.type === 'progress' && ev.total > 5e6) setReading({ stage: 'download', mb: [Math.round(ev.loaded / 1e6), Math.round(ev.total / 1e6)] })
          if (ev.type === 'ready' || ev.type === 'status') setReading({ stage: 'read' })
        })
        const ok = out.items.filter((i) => med(i.medicineId).schedule !== 'X' && (stock[i.medicineId] || 0) > 0)
        ok.forEach((i) => setQty(i.medicineId, Math.min(i.qty, stock[i.medicineId])))
        setTab('shop')
        toast(ok.length ? { title: `Added ${ok.length} medicine${ok.length > 1 ? 's' : ''} from your prescription`, desc: 'Please check the quantities. A pharmacist verifies the photo before packing.' } : { tone: 'warn', title: 'Could not recognise the medicines', desc: 'Your photo is attached — add the medicines yourself, or the pharmacist will help.' })
      } catch (e) { toast({ tone: 'error', title: 'Reader unavailable', desc: e.message }) }
      setReading(null)
    }
    fr.readAsDataURL(file)
  }
  const stock = useMemo(() => stockMap(s.batches), [s.batches])
  const home = s.pharmacies[0]
  const myOrders = s.orders.filter((o) => o.patientId === me.id)
  const myRx = s.prescriptions.filter((r) => r.patientId === me.id)
  const active = myOrders.filter((o) => ['placed', 'ready'].includes(o.status))
  const cats = ['All', ...new Set(s.medicines.map((m) => m.category))]

  const altFor = (mid) => s.pharmacies.slice(1).map((p) => ({ ...p, qty: s.network[p.id]?.[mid] || 0, dist: hav(home, p) })).filter((p) => p.qty > 0).sort((a, b) => a.dist - b.dist)[0]
  const list = s.medicines.filter((m) => (cat === 'All' || m.category === cat) && (m.name + m.generic + m.category).toLowerCase().includes(q.toLowerCase()))

  const qtyIn = (id) => cart.find((c) => c.medicineId === id)?.qty || 0
  const setQty = (id, qty) => setCart((c) => (qty <= 0 ? c.filter((x) => x.medicineId !== id) : c.some((x) => x.medicineId === id) ? c.map((x) => (x.medicineId === id ? { ...x, qty } : x)) : [...c, { medicineId: id, qty }]))
  const lines = cart.map((c) => ({ ...c, m: med(c.medicineId) }))
  const total = lines.reduce((a, l) => a + l.qty * l.m.price, 0)
  const needsRx = lines.some((l) => l.m.schedule !== 'OTC')
  const overStock = lines.find((l) => l.qty > (stock[l.medicineId] || 0))

  // refill reminders: chronic meds bought ≥ 20 days ago
  const refills = useMemo(() => {
    const chronic = ['Antidiabetic', 'Cardiac', 'Hormone']
    const seen = {}
    myOrders.filter((o) => o.status === 'collected').forEach((o) => o.items.forEach((i) => { const m = med(i.medicineId); if (chronic.includes(m.category) && Date.now() - new Date(o.at) > 20 * 864e5) seen[m.id] = { m, at: o.at, qty: i.qty } }))
    return Object.values(seen)
  }, [s.orders])

  const checkout = () => {
    const r = placeOrder({ items: cart.map(({ medicineId, qty }) => ({ medicineId, qty })), rxRef: rxRef || null, rxImage: rxImg })
    if (!r.ok) return toast({ tone: 'error', title: 'Order not placed', desc: r.reason })
    toast({ title: `${r.order.id} placed`, desc: "We'll SMS you when it's ready for pickup." })
    setCart([]); setRxRef(''); setRxImg(null); setTab('orders')
  }
  const orderRx = (rx) => { setCart(rx.items.map((i) => ({ medicineId: i.medicineId, qty: i.qty }))); setRxRef(rx.id); setTab('shop'); toast({ tone: 'info', title: `${rx.id} added to cart`, desc: 'Prescription linked automatically.' }) }

  return (
    <div>
      {/* hero */}
      <div className="relative mb-6 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 via-brand-700 to-accent-800 p-6 text-white sm:p-8">
        <div className="absolute -right-20 -top-20 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
        <Scene3D className="pointer-events-none absolute inset-y-0 right-0 hidden w-1/2 opacity-80 md:block" count={7} xRange={[-2.8, 2.8]} yRange={[0.7, 2.3]} seed={11} />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-xl">
            <div className="text-sm text-white/70">Hi {me.name.split(' ')[0]} 👋</div>
            <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">What medicine do you need today?</h1>
            <div className="relative mt-5"><Search size={18} className="absolute left-4 top-3.5 text-slate-400" /><input value={q} onChange={(e) => { setQ(e.target.value); setTab('shop') }} placeholder="Search Paracetamol, insulin, ORS…" className="h-12 w-full rounded-2xl border-0 bg-white pl-11 pr-4 text-slate-900 outline-none ring-4 ring-white/20 placeholder:text-slate-400" /></div>
          </div>
          <div className="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto sm:gap-3">
            <div className="rounded-2xl bg-white/10 px-3 py-3 backdrop-blur sm:px-4"><div className="text-xs text-white/70">Active orders</div><div className="font-display text-2xl font-bold">{active.length}</div></div>
            <div className="rounded-2xl bg-white/10 px-3 py-3 backdrop-blur sm:px-4"><div className="text-xs text-white/70">Patient ID</div><div className="whitespace-nowrap font-mono text-base font-bold tracking-wider sm:text-xl">{me.pid}</div><div className="hidden text-[11px] text-white/60 sm:block">Share with your doctor</div></div>
            <div className="rounded-2xl bg-white/10 px-3 py-3 backdrop-blur sm:px-4"><div className="text-xs text-white/70">Pickup at</div><div className="flex items-center gap-1 whitespace-nowrap font-semibold"><Store size={15} />MG Road</div><div className="text-[11px] text-white/60">Open 24×7</div></div>
          </div>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={tab} onChange={setTab} tabs={[{ value: 'shop', label: 'Shop', icon: ShoppingBag }, { value: 'orders', label: `My orders${active.length ? ` (${active.length})` : ''}`, icon: Package }, { value: 'rx', label: 'My prescriptions', icon: ClipboardList }]} />
        <button className="btn-outline" onClick={() => nav('/network')}><MapPin size={16} /> Find nearby pharmacies</button>
      </div>

      {tab === 'shop' && (
        <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
          <div>
            {refills.length > 0 && !q && (
              <Card className="mb-4 flex flex-wrap items-center gap-3 border-brand-500/30 p-4">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-500/10 text-brand-500"><Repeat size={18} /></div>
                <div className="flex-1"><div className="font-semibold">Time to refill?</div><div className="text-xs muted">{refills.map((r) => `${r.m.name} (last bought ${ago(r.at)})`).join(' · ')}</div></div>
                <button className="btn-primary" onClick={() => refills.forEach((r) => setQty(r.m.id, r.qty))}>Add to cart</button>
              </Card>
            )}
            <Card className="mb-4 flex flex-wrap items-center gap-3 p-4">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-accent-500/10 text-accent-500"><Wand2 size={18} /></div>
              <div className="min-w-0 flex-1"><div className="font-semibold">Have a prescription?</div><div className="text-xs muted">Upload a photo — our free AI reads the handwriting and adds the medicines to your cart.</div></div>
              <label className={cx('btn-primary cursor-pointer', reading && 'pointer-events-none opacity-70')}>
                <input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { readRx(e.target.files?.[0]); e.target.value = '' }} />
                {reading ? <><Loader2 size={15} className="animate-spin" />{reading.stage === 'download' ? `Downloading AI ${reading.mb[0]}/${reading.mb[1]} MB` : 'Reading…'}</> : <><Upload size={15} />Upload prescription</>}
              </label>
            </Card>
            <div className="mb-4 flex flex-wrap gap-1.5">{cats.map((c) => <button key={c} onClick={() => setCat(c)} className={cx('rounded-full px-3 py-1 text-xs font-medium transition', c === cat ? 'bg-brand-500 text-white' : 'bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10')}>{c}</button>)}</div>
            <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {list.map((m, i) => { const st = stock[m.id] || 0; const n = qtyIn(m.id); const [rl, rt] = RX_LABEL[m.schedule]; const alt = st === 0 ? altFor(m.id) : null; return (
                <Card key={m.id} className="flex animate-fade-up flex-col p-4" style={{ animationDelay: Math.min(i, 12) * 25 + 'ms' }}>
                  <div className="flex items-start gap-3">
                    <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-500/15 to-accent-500/15 text-lg">{{ Tablet: '💊', Capsule: '💊', Injection: '💉', Syrup: '🍶', Inhaler: '🌬️', Powder: '🥤', Balm: '🫙', Lozenge: '🍬', Sachet: '🧂', Gel: '🧴', Liquid: '🧴', Pack: '🩹', Ointment: '🧴', Bottle: '🧴', Chocolate: '🍫' }[m.form] || '💊'}</div>
                    <div className="min-w-0 flex-1"><div className="font-semibold leading-tight">{m.name} <span className="font-normal muted">{m.strength}</span></div><div className="text-xs muted">{m.generic} · {m.form}</div></div>
                  </div>
                  <div className="mt-3 flex items-center gap-2"><Badge tone={rt}>{rl}</Badge></div>
                  <div className="mt-3 flex flex-1 items-end justify-between gap-2">
                    <div><div className="font-display text-lg font-bold">{inr(m.price)}<span className="text-xs font-normal muted"> /unit</span></div><Availability qty={st} m={m} alt={alt} /></div>
                    {m.schedule === 'X' ? <button disabled className="btn-outline !px-3 text-xs">Visit store</button> : st === 0 ? (alt ? <button className="btn-outline !px-3 text-xs" onClick={() => nav('/network')}><Navigation size={14} />Route</button> : null) : n === 0 ? (
                      <button className="btn-primary !px-3" onClick={() => setQty(m.id, m.form === 'Tablet' || m.form === 'Capsule' ? 10 : 1)}><Plus size={15} /> Add</button>
                    ) : (
                      <div className="flex items-center rounded-xl border border-brand-500/40 bg-brand-500/5"><button className="p-2" onClick={() => setQty(m.id, n - 1)}><Minus size={14} /></button><span className="w-8 text-center text-sm font-bold">{n}</span><button className="p-2" onClick={() => setQty(m.id, Math.min(st, n + 1))}><Plus size={14} /></button></div>
                    )}
                  </div>
                </Card>) })}
            </div>
            {!list.length && <Empty icon={Search} title="No medicines found" sub="Try another name" />}
          </div>

          <Card className="h-fit xl:sticky xl:top-20">
            <CardHeader title="Your cart" sub={`Pickup · ${home.name.replace(' (You)', '')}`} icon={ShoppingBag} />
            <div className="space-y-2 p-5">
              {lines.map((l) => (
                <div key={l.medicineId} className="flex items-center gap-3 rounded-xl bg-slate-50 p-2.5 dark:bg-white/[.03]">
                  <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{l.m.name} {l.m.strength}</div><div className="text-xs muted">{l.qty} × {inr(l.m.price)}{l.m.schedule !== 'OTC' && <span className="ml-1 text-amber-500">· Rx</span>}</div></div>
                  <div className="text-sm font-semibold">{inr(l.qty * l.m.price)}</div>
                  <button className="text-rose-500" onClick={() => setQty(l.medicineId, 0)}><Trash2 size={15} /></button>
                </div>
              ))}
              {!lines.length && <Empty icon={ShoppingBag} title="Cart is empty" sub="Add medicines to order for pickup" />}
              <InteractionAlerts patientMode warnings={checkInteractions(lines.map((l) => l.m))} />
            </div>
            {lines.length > 0 && (
              <div className="space-y-3 border-t border-slate-100 p-5 dark:border-white/5">
                {needsRx && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-400"><ShieldAlert size={16} />Prescription needed</div>
                    <div className="mt-2 grid gap-2">
                      {myRx.some((r) => r.status === 'pending') && <select className="input" value={rxRef} onChange={(e) => setRxRef(e.target.value)}><option value="">Link a doctor's prescription…</option>{myRx.filter((r) => r.status === 'pending').map((r) => <option key={r.id} value={r.id}>{r.id} · {fmtDate(r.at)}</option>)}</select>}
                      <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 p-2.5 text-sm hover:border-brand-500 dark:border-white/15">
                        <input type="file" accept="image/*" hidden onChange={(e) => { readRx(e.target.files?.[0]); e.target.value = '' }} />
                        {rxImg ? <><FileCheck2 size={16} className="text-emerald-500" /><span className="truncate">{rxImg}</span></> : <><Upload size={16} className="text-brand-500" />Upload prescription photo</>}
                      </label>
                    </div>
                  </div>
                )}
                {overStock && <div className="text-xs text-rose-500">Only {stock[overStock.medicineId] || 0} units of {overStock.m.name} available.</div>}
                <div className="flex items-center justify-between"><span className="muted">Total (pay at pickup)</span><span className="font-display text-2xl font-bold">{inr(total)}</span></div>
                <button disabled={!!overStock} className="btn-primary w-full !py-3" onClick={checkout}>Place pickup order</button>
                <p className="text-center text-[11px] muted">A pharmacist verifies every order. You'll get an SMS when it's packed.</p>
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-3">
          {myOrders.map((o) => { const failed = ['rejected', 'cancelled'].includes(o.status); const idx = STEPS.indexOf(o.status); return (
            <Card key={o.id} className="p-5">
              <div className="flex flex-wrap items-center gap-3">
                <div><div className="font-display text-lg font-bold">{o.id}</div><div className="text-xs muted">{fmtDate(o.at)} · {o.items.length} items · {inr(o.total)}</div></div>
                <Badge tone={failed ? 'rose' : o.status === 'ready' ? 'sky' : o.status === 'collected' ? 'emerald' : 'amber'} dot>{failed ? o.status : STEP_LABEL[o.status]}</Badge>
                {o.status === 'ready' && <div className="rounded-xl bg-sky-500/10 px-3 py-1.5 text-sm">Pickup code <b className="font-mono tracking-widest">{o.id.slice(-4)}</b></div>}
                {o.status === 'placed' && <button className="btn-ghost ml-auto text-rose-500" onClick={() => cancelOrder(o.id)}>Cancel</button>}
                {['ready', 'collected'].includes(o.status) && <button className="btn-ghost ml-auto" onClick={() => downloadInvoice({ no: 'INV-' + o.id.replace(/\D/g, ''), at: o.history?.find((h) => h.status === 'ready')?.at || o.at, patient: me.name + (me.pid ? ` (${me.pid})` : ''), rxRef: o.rxRef, by: 'MediVault Central', lines: o.items.map((i) => { const m = med(i.medicineId) || {}; return { name: m.name, strength: m.strength, category: m.category, schedule: m.schedule, qty: i.qty, price: m.price || 0 } }) }, pc.raw.brand[600])}><FileText size={15} /> Invoice</button>}
              </div>
              {!failed ? (
                <div className="mt-5 flex items-center">
                  {STEPS.map((st, i) => (
                    <div key={st} className={cx('flex items-center', i < STEPS.length - 1 && 'flex-1')}>
                      <div className="flex flex-col items-center gap-1.5">
                        <div className={cx('grid h-8 w-8 place-items-center rounded-full border-2 transition', i <= idx ? 'border-brand-500 bg-brand-500 text-white' : 'border-slate-300 text-slate-400 dark:border-white/15')}>{i <= idx ? <CheckCircle2 size={16} /> : <Clock size={14} />}</div>
                        <div className={cx('whitespace-nowrap text-[11px] font-medium', i <= idx ? '' : 'muted')}>{STEP_LABEL[st]}</div>
                      </div>
                      {i < STEPS.length - 1 && <div className={cx('mx-2 mb-5 h-0.5 flex-1 rounded', i < idx ? 'bg-brand-500' : 'bg-slate-200 dark:bg-white/10')} />}
                    </div>
                  ))}
                </div>
              ) : o.note && <div className="mt-3 flex items-center gap-2 rounded-xl bg-rose-500/10 p-3 text-sm text-rose-600 dark:text-rose-400"><XCircle size={16} />{o.note}</div>}
              <div className="mt-4 flex flex-wrap gap-2">{o.items.map((i) => { const m = med(i.medicineId); return <span key={i.medicineId} className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs dark:bg-white/5">{m.name} {m.strength} ×{i.qty}</span> })}{(o.rxRef || o.rxImage) && <Badge tone="violet">Rx attached</Badge>}</div>
            </Card>) })}
          {!myOrders.length && <Card><Empty icon={Package} title="No orders yet" sub="Your pickup orders will appear here" /></Card>}
          <Card className="flex items-center gap-3 p-4 text-sm"><Bell size={16} className="text-brand-500" />SMS updates go to <b>{me.phone}</b></Card>
        </div>
      )}

      {tab === 'rx' && (
        <div className="grid gap-3 md:grid-cols-2">
          {myRx.map((r) => (
            <Card key={r.id} className="p-5">
              <div className="flex items-center justify-between"><div><div className="font-display text-lg font-bold">{r.id}</div><div className="text-xs muted">{s.users.find((u) => u.id === r.doctor)?.name} · {fmtDate(r.at)}</div></div><Badge tone={r.status === 'pending' ? 'amber' : 'emerald'} dot>{r.status === 'pending' ? 'Not yet filled' : 'Dispensed'}</Badge></div>
              {r.diagnosis && <div className="mt-2 text-xs muted">Diagnosis: <b className="text-slate-700 dark:text-slate-200">{r.diagnosis}</b></div>}
              <div className="mt-3 space-y-1.5">{r.items.map((i) => { const m = med(i.medicineId); return <div key={i.medicineId} className="flex justify-between gap-2 text-sm"><span>{m.name} {m.strength}</span><span className="muted">{i.dose ? `${i.dose} · ${i.days}d · ` : ''}×{i.qty}</span></div> })}</div>
              {r.kind === 'photo' && <img src={r.image} onClick={() => setRxOpen(r)} className="mt-3 max-h-40 w-full cursor-pointer rounded-xl border border-slate-200 object-cover dark:border-white/10" />}
              {r.notes && <div className="mt-2 rounded-lg bg-slate-50 p-2 text-xs dark:bg-white/[.03]">{r.notes}</div>}
              <div className="mt-4 flex gap-2">
                <button className="btn-outline flex-1" onClick={() => setRxOpen(r)}>View</button>
                {r.status === 'pending' && (r.kind === 'photo'
                  ? <div className="flex-[2] rounded-xl bg-sky-500/10 p-2 text-center text-xs text-sky-700 dark:text-sky-300">Sent to the pharmacy — they'll read it and SMS you when it's packed.</div>
                  : <button className="btn-primary flex-[2]" onClick={() => orderRx(r)}><ShoppingBag size={16} /> Order this prescription</button>)}
              </div>
            </Card>
          ))}
          {!myRx.length && <Card className="md:col-span-2"><Empty icon={ClipboardList} title="No prescriptions on file" sub="Prescriptions written by your doctor in MediVault show up here" /></Card>}
        </div>
      )}
      <RxView rx={rxOpen} onClose={() => setRxOpen(null)} />
    </div>
  )
}
