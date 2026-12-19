import { useMemo, useState } from 'react'
import { BrainCircuit, FileDown } from 'lucide-react'
import { useStore, logAllowed } from '../lib/store.js'
import { reorderPlan, downloadPurchaseOrder, LEAD_DAYS, COVER_DAYS } from '../lib/reorder.js'
import { inr } from '../lib/analytics.js'
import { Card, CardHeader, Badge, useToast } from './ui.jsx'
import { usePalette } from './charts.jsx'

const TONE = { out: 'rose', critical: 'rose', soon: 'amber', ok: 'emerald' }
const LABEL = { out: 'Out of stock', critical: 'Order today', soon: 'Order this week', ok: 'Healthy' }

/** Forecasts when each medicine runs out from its 60-day sales rate and builds a purchase order. */
export default function SmartReorder() {
  const s = useStore(), pc = usePalette(), toast = useToast()
  const [all, setAll] = useState(false)
  const plan = useMemo(() => reorderPlan(s), [s.medicines, s.batches, s.transactions])
  const due = plan.filter((r) => r.urgency !== 'ok' && r.suggest > 0)
  const rows = all ? plan : due
  const makePO = async () => {
    const no = await downloadPurchaseOrder(due, 'Preferred distributor', pc.raw.brand[600])
    logAllowed('reports.export', `Purchase order ${no} · ${due.length} items`)
    toast({ title: 'Purchase order created', desc: `${no} · ${due.length} items · ${inr(due.reduce((a, r) => a + r.cost, 0))}` })
  }
  return (
    <Card className="mt-4">
      <CardHeader icon={BrainCircuit} title="Smart reorder (sales forecast)" sub={`Predicts the run-out date from the last 60 days of sales · orders cover ${LEAD_DAYS}-day lead time + ${COVER_DAYS} days`}
        right={<div className="flex gap-2"><button className="btn-ghost text-xs" onClick={() => setAll((v) => !v)}>{all ? 'Only items to order' : 'Show all'}</button><button className="btn-primary" disabled={!due.length} onClick={makePO}><FileDown size={16} /> Purchase order ({due.length})</button></div>} />
      <div className="max-h-[26rem] overflow-auto">
        <table className="w-full">
          <thead><tr><th className="th">Medicine</th><th className="th">In stock</th><th className="th">Sells / day</th><th className="th">Runs out</th><th className="th">Order qty</th><th className="th">Status</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.medicine.id} className="tr">
              <td className="td"><div className="font-medium">{r.medicine.name}</div><div className="text-xs muted">{r.medicine.strength}</div></td>
              <td className="td">{r.stock}</td>
              <td className="td">{r.rate}</td>
              <td className="td text-sm">{r.stock === 0 ? 'now' : r.runOut ? <>{Math.floor(r.daysLeft)} days <span className="muted text-xs">({r.runOut.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })})</span></> : <span className="muted">no recent sales</span>}</td>
              <td className="td font-semibold">{r.suggest || '—'}</td>
              <td className="td"><Badge tone={TONE[r.urgency]} dot>{LABEL[r.urgency]}</Badge></td>
            </tr>))}
          </tbody>
        </table>
        {!rows.length && <div className="p-8 text-center text-sm muted">Every medicine has enough stock for the next two weeks 🎉</div>}
      </div>
    </Card>
  )
}
