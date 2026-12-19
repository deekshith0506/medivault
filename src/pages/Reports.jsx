import { useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, LineChart, Line } from 'recharts'
import { FileDown, FileSpreadsheet, Printer, CheckCircle2, XCircle, CalendarClock, ShieldCheck, Package, Trash, IndianRupee, Truck } from 'lucide-react'
import { useStore, logAllowed, med } from '../lib/store.js'
import { can } from '../lib/rbac.js'
import { monthlyReport, inr, fmtDate, toCSV, downloadFile, computeKPIs, stockMap } from '../lib/analytics.js'
import { Card, CardHeader, Kpi, Badge, PageHeader, Tabs, useToast, SCHEDULE_TONE } from '../components/ui.jsx'
import { useChartTheme, usePalette } from '../components/charts.jsx'
import SmartReorder from '../components/SmartReorder.jsx'

export default function Reports() {
  const s = useStore()
  const ct = useChartTheme()
  const pc = usePalette()
  const toast = useToast()
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); return { y: d.getFullYear(), m: d.getMonth(), label: d.toLocaleString('en-IN', { month: 'long', year: 'numeric' }) } })
  const [sel, setSel] = useState(1)
  const [tab, setTab] = useState('usage')
  const M = months[sel]
  const r = useMemo(() => monthlyReport(s, M.y, M.m), [s.transactions, s.audit, s.backups, sel])
  const k = useMemo(() => computeKPIs(s), [s.batches])
  const stock = useMemo(() => stockMap(s.batches), [s.batches])
  const daily = useMemo(() => {
    const days = new Date(M.y, M.m + 1, 0).getDate()
    return Array.from({ length: days }, (_, i) => ({ day: i + 1, units: r.tx.filter((t) => t.type === 'OUT' && new Date(t.at).getDate() === i + 1).reduce((a, t) => a + t.qty, 0) }))
  }, [r])

  const exportPDF = async () => {
    const { jsPDF } = await import('jspdf'); const { default: autoTable } = await import('jspdf-autotable')
    const doc = new jsPDF()
    const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
    doc.setFillColor(...rgb(pc.raw.brand[600])); doc.rect(0, 0, 210, 28, 'F')
    doc.setTextColor(255); doc.setFontSize(18); doc.text('MediVault · Monthly Report', 14, 13); doc.setFontSize(10); doc.text(`${M.label}  ·  generated ${new Date().toLocaleString('en-IN')}`, 14, 21)
    doc.setTextColor(30); doc.setFontSize(11)
    doc.text(`Units dispatched: ${r.totals.out}   Received: ${r.totals.in}   Disposed: ${r.totals.wasted}   Sales: Rs ${r.totals.value.toLocaleString('en-IN')}`, 14, 38)
    autoTable(doc, { startY: 44, head: [['Medicine', 'Sch', 'Out', 'In', 'Wasted', 'Value (Rs)']], body: r.usage.filter((u) => u.out || u.in || u.wasted).map((u) => [u.name, u.schedule, u.out, u.in, u.wasted, u.value.toLocaleString('en-IN')]), headStyles: { fillColor: rgb(pc.raw.brand[600]) }, styles: { fontSize: 9 } })
    doc.addPage(); doc.setFontSize(14); doc.text('Stock position', 14, 16)
    autoTable(doc, { startY: 22, head: [['Medicine', 'In stock', 'Reorder lvl', 'Status']], body: s.medicines.map((m) => [m.name + ' ' + m.strength, stock[m.id] || 0, m.reorderLevel, (stock[m.id] || 0) < m.reorderLevel ? 'REORDER' : 'OK']), headStyles: { fillColor: rgb(pc.raw.accent[500]) }, styles: { fontSize: 9 } })
    doc.addPage(); doc.setFontSize(14); doc.text('Compliance', 14, 16)
    autoTable(doc, { startY: 22, head: [['Check', 'Result', 'Status']], body: r.compliance.map((c) => [c.check, c.result, c.pass ? 'PASS' : 'REVIEW']), headStyles: { fillColor: [139, 92, 246] } })
    autoTable(doc, { head: [['Date', 'Controlled drug (H1/X)', 'Qty', 'Rx ref', 'Pharmacist']], body: r.controlled.map((t) => [fmtDate(t.at), med(t.medicineId).name, t.qty, t.ref || '-', s.users.find((u) => u.id === t.by)?.name || t.by]), headStyles: { fillColor: [244, 63, 94] }, styles: { fontSize: 8 } })
    doc.save(`medivault-report-${M.y}-${String(M.m + 1).padStart(2, '0')}.pdf`)
    logAllowed('reports.export', `PDF ${M.label}`)
    toast({ title: 'PDF exported', desc: 'Usage, stock and compliance sections included.' })
  }
  const exportCSV = () => { downloadFile(`usage-${M.y}-${M.m + 1}.csv`, toCSV(r.usage), 'text/csv'); logAllowed('reports.export', `CSV ${M.label}`) }

  return (
    <div>
      <PageHeader title="Reports" sub="Auto-generated on the 1st of every month and emailed to the admin.">
        <select className="input !w-auto" value={sel} onChange={(e) => setSel(+e.target.value)}>{months.map((m, i) => <option key={i} value={i}>{m.label}{i === 0 ? ' (MTD)' : ''}</option>)}</select>
        {can(s.session, 'reports.export') && <><button className="btn-outline" onClick={exportCSV}><FileSpreadsheet size={16} /> CSV</button><button className="btn-outline" onClick={() => window.print()}><Printer size={16} /> Print</button><button className="btn-primary" onClick={exportPDF}><FileDown size={16} /> Export PDF</button></>}
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Kpi label="Units dispatched" value={r.totals.out} icon={Truck} tone="emerald" hint={`${r.totals.dispatches} transactions`} />
        <Kpi label="Sales value" value={r.totals.value} format={inr} icon={IndianRupee} tone="sky" delay={60} />
        <Kpi label="Units received" value={r.totals.in} icon={Package} tone="violet" delay={120} />
        <Kpi label="Units disposed (expired)" value={r.totals.wasted} icon={Trash} tone="rose" hint={`${((r.totals.wasted / Math.max(1, r.totals.out + r.totals.wasted)) * 100).toFixed(2)}% wastage`} delay={180} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card><CardHeader title="Daily dispatch volume" sub={M.label} icon={CalendarClock} />
          <div className="h-64 px-2 pb-3 pt-4"><ResponsiveContainer><LineChart data={daily}><CartesianGrid stroke={ct.grid} vertical={false} /><XAxis dataKey="day" stroke={ct.axis} fontSize={11} tickLine={false} axisLine={false} /><YAxis stroke={ct.axis} fontSize={11} tickLine={false} axisLine={false} width={40} /><Tooltip {...ct.tooltip} /><Line type="monotone" dataKey="units" stroke={pc.brand} strokeWidth={2.5} dot={false} /></LineChart></ResponsiveContainer></div>
        </Card>
        <Card><CardHeader title="Top 8 medicines" sub="By units dispatched" />
          <div className="h-64 px-2 pb-3 pt-4"><ResponsiveContainer><BarChart data={r.usage.slice(0, 8)} layout="vertical" margin={{ left: 20 }}><CartesianGrid stroke={ct.grid} horizontal={false} /><XAxis type="number" stroke={ct.axis} fontSize={11} tickLine={false} axisLine={false} /><YAxis type="category" dataKey="name" stroke={ct.axis} fontSize={11} tickLine={false} axisLine={false} width={110} /><Tooltip {...ct.tooltip} /><Bar dataKey="out" name="Units" fill={pc.accent} radius={[0, 6, 6, 0]} /></BarChart></ResponsiveContainer></div>
        </Card>
      </div>

      <Card className="mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'usage', label: 'Usage' }, { value: 'stock', label: 'Stock' }, { value: 'compliance', label: 'Compliance', icon: ShieldCheck }]} /><span className="text-xs muted">Compliance score now: <b>{k.compliance}/100</b></span></div>
        <div className="overflow-x-auto">
          {tab === 'usage' && <table className="w-full min-w-[640px]"><thead><tr><th className="th">Medicine</th><th className="th">Category</th><th className="th">Sch</th><th className="th text-right">Out</th><th className="th text-right">In</th><th className="th text-right">Disposed</th><th className="th text-right">Value</th></tr></thead><tbody>{r.usage.map((u) => <tr key={u.id} className="tr"><td className="td font-medium">{u.name}</td><td className="td muted">{u.category}</td><td className="td"><Badge tone={SCHEDULE_TONE[u.schedule]}>{u.schedule}</Badge></td><td className="td text-right font-semibold">{u.out}</td><td className="td text-right">{u.in}</td><td className="td text-right text-rose-500">{u.wasted || '–'}</td><td className="td text-right">{inr(u.value)}</td></tr>)}</tbody></table>}
          {tab === 'stock' && <table className="w-full min-w-[640px]"><thead><tr><th className="th">Medicine</th><th className="th text-right">In stock</th><th className="th text-right">Reorder level</th><th className="th text-right">Value</th><th className="th">Status</th></tr></thead><tbody>{s.medicines.map((m) => { const q = stock[m.id] || 0; return <tr key={m.id} className="tr"><td className="td font-medium">{m.name} <span className="muted">{m.strength}</span></td><td className="td text-right font-semibold">{q}</td><td className="td text-right">{m.reorderLevel}</td><td className="td text-right">{inr(q * m.price)}</td><td className="td"><Badge tone={q === 0 ? 'rose' : q < m.reorderLevel ? 'amber' : 'emerald'} dot>{q === 0 ? 'Out of stock' : q < m.reorderLevel ? 'Reorder' : 'Healthy'}</Badge></td></tr> })}</tbody></table>}
          {tab === 'compliance' && <div className="grid gap-4 p-4 lg:grid-cols-2">
            <div className="space-y-2">{r.compliance.map((c) => <div key={c.check} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-white/10">{c.pass ? <CheckCircle2 className="text-emerald-500" size={20} /> : <XCircle className="text-amber-500" size={20} />}<div className="flex-1"><div className="text-sm font-medium">{c.check}</div><div className="text-xs muted">{c.result}</div></div><Badge tone={c.pass ? 'emerald' : 'amber'}>{c.pass ? 'PASS' : 'REVIEW'}</Badge></div>)}</div>
            <div><div className="label">Controlled drugs register (Schedule H1 / X)</div><div className="max-h-80 overflow-auto rounded-xl border border-slate-200 dark:border-white/10"><table className="w-full"><thead><tr><th className="th">Date</th><th className="th">Drug</th><th className="th">Qty</th><th className="th">Rx</th></tr></thead><tbody>{r.controlled.map((t) => <tr key={t.id} className="tr"><td className="td text-xs">{fmtDate(t.at)}</td><td className="td text-xs font-medium">{med(t.medicineId).name}</td><td className="td text-xs">{t.qty}</td><td className="td text-xs"><code>{t.ref}</code></td></tr>)}</tbody></table>{!r.controlled.length && <div className="p-6 text-center text-sm muted">No controlled dispatches this month</div>}</div></div>
          </div>}
        </div>
      </Card>
      <SmartReorder />
    </div>
  )
}
