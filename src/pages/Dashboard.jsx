import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { EASE } from '../components/motion.jsx'

const reveal = { initial: { opacity: 0, y: 28 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-60px' }, transition: { duration: 0.6, ease: EASE } }
import { useNavigate } from 'react-router-dom'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar, Cell, PieChart, Pie } from 'recharts'
import { IndianRupee, PackageX, Hourglass, Truck, ShieldCheck, Leaf, Activity, ArrowRight, TrendingDown, Download } from 'lucide-react'
import { useStore } from '../lib/store.js'
import { computeKPIs, monthlySeries, expiryBuckets, wastageComparison, inr, ago } from '../lib/analytics.js'
import { Card, CardHeader, Kpi, Badge, PageHeader, Progress, cx } from '../components/ui.jsx'
import { useChartTheme, usePalette, useSeries } from '../components/charts.jsx'

export default function Dashboard() {
  const s = useStore()
  const nav = useNavigate()
  const ct = useChartTheme()
  const pc = usePalette()
  const PALETTE = useSeries()
  const k = useMemo(() => computeKPIs(s), [s.batches, s.transactions, s.audit, s.backups])
  const series = useMemo(() => monthlySeries(s.transactions), [s.transactions])
  const buckets = useMemo(() => expiryBuckets(s), [s.batches])
  const waste = useMemo(() => wastageComparison(s), [s.batches, s.transactions])
  const cats = useMemo(() => {
    const m = {}
    s.transactions.filter((t) => t.type === 'OUT' && Date.now() - new Date(t.at) < 30 * 864e5).forEach((t) => { const c = s.medicines.find((x) => x.id === t.medicineId).category; m[c] = (m[c] || 0) + t.value })
    return Object.entries(m).map(([name, value]) => ({ name, value: Math.round(value) })).sort((a, b) => b.value - a.value)
  }, [s.transactions])
  const prev = series.at(-3)?.dispatched || 1, cur = series.at(-2)?.dispatched || 0
  const bucketColor = ['#f43f5e', '#f97316', '#f59e0b', '#eab308', pc.brandSoft, pc.brand, pc.accent]

  return (
    <div>
      <PageHeader title={<>Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, <span className="text-gradient-strong">{s.session.name.split(' ')[0]}</span> 👋</>} sub="Here's what's happening across your pharmacy network today.">
        <button className="btn-outline" onClick={() => nav('/reports')}><Download size={16} /> Monthly report</button>
        <button className="btn-primary" onClick={() => nav('/inventory')}>Open inventory <ArrowRight size={16} /></button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Inventory value" value={k.value} format={inr} icon={IndianRupee} tone="emerald" hint="sellable stock" delay={0} />
        <Kpi label="Dispatches today" value={k.todayOut.length} icon={Truck} tone="sky" hint={inr(k.todayRevenue)} delay={60} onClick={() => nav('/reports')} />
        <Kpi label="Below reorder level" value={k.low.length} icon={PackageX} tone="rose" hint={`${k.out.length} out of stock`} delay={120} onClick={() => nav('/inventory?f=low')} />
        <Kpi label="Expiring ≤ 90 days" value={k.nearValue} format={inr} icon={Hourglass} tone="amber" hint={`${k.near.length} batches`} delay={180} onClick={() => nav('/inventory?f=near')} />
        <Kpi label="Compliance score" value={k.compliance} format={(v) => Math.round(v) + '/100'} icon={ShieldCheck} tone="violet" hint={`${k.denied} blocked attempts`} delay={240} />
        <Kpi label="Saved by FEFO" value={waste.saved} format={inr} icon={Leaf} tone="emerald" hint={`−${waste.pct}% wastage vs FIFO`} delay={300} />
      </div>

      <motion.div {...reveal} className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Stock movement" sub="Units dispatched vs received · last 6 months" icon={Activity} right={<Badge tone={cur >= prev ? 'emerald' : 'rose'}>{cur >= prev ? '▲' : '▼'} {Math.abs(((cur - prev) / prev) * 100).toFixed(1)}% last month</Badge>} />
          <div className="h-72 px-2 pb-3 pt-4">
            <ResponsiveContainer>
              <AreaChart data={series} margin={{ left: 0, right: 12 }}>
                <defs>
                  <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={pc.brand} stopOpacity={0.35} /><stop offset="1" stopColor={pc.brand} stopOpacity={0} /></linearGradient>
                  <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={pc.accent} stopOpacity={0.3} /><stop offset="1" stopColor={pc.accent} stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid stroke={ct.grid} vertical={false} />
                <XAxis dataKey="month" stroke={ct.axis} fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke={ct.axis} fontSize={12} tickLine={false} axisLine={false} width={48} />
                <Tooltip {...ct.tooltip} />
                <Area type="monotone" dataKey="dispatched" name="Dispatched" stroke={pc.brand} strokeWidth={2.5} fill="url(#g1)" />
                <Area type="monotone" dataKey="received" name="Received" stroke={pc.accent} strokeWidth={2.5} fill="url(#g2)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="FEFO impact" sub="Projected expiry loss on current stock" icon={TrendingDown} />
          <div className="space-y-5 p-5">
            <div>
              <div className="mb-1.5 flex justify-between text-sm"><span className="muted">FIFO (receipt order)</span><span className="font-semibold">{inr(waste.fifo)}</span></div>
              <Progress value={100} tone="rose" />
            </div>
            <div>
              <div className="mb-1.5 flex justify-between text-sm"><span className="muted">FEFO (MediVault)</span><span className="font-semibold">{inr(waste.fefo)}</span></div>
              <Progress value={waste.fifo ? (waste.fefo / waste.fifo) * 100 : 0} />
            </div>
            <div className="rounded-2xl bg-gradient-to-br from-brand-500/15 to-brand-500/0 p-4">
              <div className="text-xs font-medium muted">Wastage avoided</div>
              <div className="font-display text-3xl font-bold text-brand-600 dark:text-brand-400">{inr(waste.saved)}</div>
              <div className="text-xs muted">{waste.units.toLocaleString('en-IN')} units would have expired on shelf · simulation uses 60-day avg consumption per SKU</div>
            </div>
            <div className="text-xs muted">Wastage last 90 days: <b className="text-slate-700 dark:text-slate-200">{k.wastagePct.toFixed(2)}%</b> of units handled</div>
          </div>
        </Card>
      </motion.div>

      <motion.div {...reveal} className="mt-4 grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader title="Expiry horizon" sub="Stock value by time-to-expiry" icon={Hourglass} />
          <div className="h-64 px-2 pb-3 pt-4">
            <ResponsiveContainer>
              <BarChart data={buckets}>
                <CartesianGrid stroke={ct.grid} vertical={false} />
                <XAxis dataKey="label" stroke={ct.axis} fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke={ct.axis} fontSize={11} tickLine={false} axisLine={false} width={52} tickFormatter={(v) => '₹' + (v >= 1000 ? Math.round(v / 1000) + 'k' : v)} />
                <Tooltip {...ct.tooltip} formatter={(v) => inr(v)} />
                <Bar dataKey="value" name="Value" radius={[6, 6, 0, 0]}>{buckets.map((_, i) => <Cell key={i} fill={bucketColor[i]} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Sales mix" sub="Revenue by category · 30 days" />
          <div className="flex items-center gap-2 p-4">
            <div className="h-52 w-1/2">
              <ResponsiveContainer><PieChart><Pie data={cats} dataKey="value" innerRadius="62%" outerRadius="95%" paddingAngle={2} stroke="none">{cats.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}</Pie><Tooltip {...ct.tooltip} formatter={(v) => inr(v)} /></PieChart></ResponsiveContainer>
            </div>
            <div className="w-1/2 space-y-1.5">
              {cats.slice(0, 7).map((c, i) => <div key={c.name} className="flex items-center gap-2 text-xs"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: PALETTE[i % PALETTE.length] }} /><span className="flex-1 truncate">{c.name}</span><span className="font-semibold">{inr(c.value)}</span></div>)}
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-2 xl:col-span-1">
          <CardHeader title="Live network feed" sub="Realtime stock events" right={<span className="relative mt-1 flex h-2.5 w-2.5"><span className="absolute h-full w-full animate-ring rounded-full bg-emerald-500" /><span className="relative h-2.5 w-2.5 rounded-full bg-emerald-500" /></span>} />
          <div className="h-64 space-y-1 overflow-auto p-3">
            {s.feed.slice(0, 25).map((f) => (
              <div key={f.id} className="flex animate-fade-up items-start gap-3 rounded-xl px-2 py-1.5 text-sm hover:bg-slate-50 dark:hover:bg-white/[.03]">
                <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', { 'net-out': 'bg-sky-500', 'net-in': 'bg-emerald-500', out: 'bg-violet-500', in: 'bg-emerald-500', denied: 'bg-rose-500', dispose: 'bg-amber-500' }[f.kind])} />
                <div className="min-w-0 flex-1"><div className="truncate">{f.text}</div><div className="text-[11px] muted">{ago(f.at)}{f.by ? ' · ' + f.by : ''}</div></div>
              </div>
            ))}
            {!s.feed.length && <div className="grid h-full place-items-center text-sm muted">Listening for stock events…</div>}
          </div>
        </Card>
      </motion.div>

      <motion.div {...reveal}>
      <Card className="mt-4">
        <CardHeader title="Reorder suggestions" sub="Below reorder level — sorted by urgency" icon={PackageX} right={<button className="btn-ghost text-xs" onClick={() => nav('/inventory?f=low')}>View all <ArrowRight size={14} /></button>} />
        <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-4">
          {k.low.map((m) => ({ m, st: k.stock[m.id] || 0 })).sort((a, b) => a.st / a.m.reorderLevel - b.st / b.m.reorderLevel).slice(0, 8).map(({ m, st }) => (
            <div key={m.id} className="rounded-xl border border-slate-200 p-3 dark:border-white/10">
              <div className="flex items-center justify-between"><div className="truncate font-semibold">{m.name}</div><Badge tone={st === 0 ? 'rose' : 'amber'}>{st === 0 ? 'Out' : 'Low'}</Badge></div>
              <div className="mt-1 text-xs muted">{m.strength} · {m.form}</div>
              <div className="mt-3 flex justify-between text-xs"><span>{st} / {m.reorderLevel}</span><span className="muted">order ≈ {Math.max(0, m.reorderLevel * 2 - st)}</span></div>
              <div className="mt-1.5"><Progress value={(st / m.reorderLevel) * 100} tone={st === 0 ? 'rose' : 'amber'} /></div>
            </div>
          ))}
        </div>
      </Card>
      </motion.div>
    </div>
  )
}
