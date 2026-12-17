import { useState } from 'react'
import { Mail, MessageSquare, Play, Plus, Pencil, Trash2, Send, Inbox, Zap } from 'lucide-react'
import { useStore, runSchedule, upsertSchedule, deleteSchedule } from '../lib/store.js'
import { ago } from '../lib/analytics.js'
import { Card, CardHeader, Badge, PageHeader, Modal, useToast, cx } from '../components/ui.jsx'

const TYPES = { low_stock: 'Low-stock alert', expiry: 'Expiry watch', daily_summary: 'Daily stock summary', monthly_report: 'Monthly report' }
const PRESETS = [['0 9 * * *', 'Daily · 09:00'], ['30 21 * * *', 'Daily · 21:30'], ['0 8 * * 1', 'Weekly · Mon 08:00'], ['0 */4 * * *', 'Every 4 hours'], ['0 7 1 * *', 'Monthly · 1st 07:00']]

function Toggle({ on, onChange }) { return <button onClick={onChange} className={cx('relative h-6 w-11 rounded-full transition', on ? 'bg-brand-500' : 'bg-slate-300 dark:bg-white/15')}><span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', on ? 'left-[22px]' : 'left-0.5')} /></button> }

export default function Alerts() {
  const s = useStore()
  const toast = useToast()
  const [edit, setEdit] = useState(null)
  const [view, setView] = useState(null)
  const run = (id) => { const e = runSchedule(id); toast({ title: `${e.channel.toUpperCase()} sent`, desc: e.subject }); setView(e) }
  return (
    <div>
      <PageHeader title="Email & SMS Automation" sub="Scheduled jobs run in the cloud (pg_cron → Edge Function → Resend / Twilio). Threshold breaches trigger instant SMS.">
        <button className="btn-primary" onClick={() => setEdit({ name: '', type: 'low_stock', channel: 'email', recipients: '', cron: PRESETS[0][0], label: PRESETS[0][1], active: true })}><Plus size={16} /> New schedule</button>
      </PageHeader>
      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-3">
          {s.schedules.map((x) => (
            <Card key={x.id} className="flex flex-wrap items-center gap-4 p-4">
              <div className={cx('grid h-11 w-11 place-items-center rounded-xl', x.channel === 'email' ? 'bg-sky-500/10 text-sky-500' : 'bg-violet-500/10 text-violet-500')}>{x.channel === 'email' ? <Mail size={20} /> : <MessageSquare size={20} />}</div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-semibold">{x.name}<Badge tone="slate">{TYPES[x.type]}</Badge></div>
                <div className="truncate text-xs muted">{x.label} · <code>{x.cron}</code> · to {x.recipients}</div>
                <div className="text-xs muted">Last run {x.lastRun ? ago(x.lastRun) : 'never'}</div>
              </div>
              <Toggle on={x.active} onChange={() => upsertSchedule({ ...x, active: !x.active })} />
              <button className="btn-outline !px-2.5" title="Run now" onClick={() => run(x.id)}><Play size={15} /></button>
              <button className="btn-ghost !px-2" onClick={() => setEdit(x)}><Pencil size={15} /></button>
              <button className="btn-ghost !px-2 text-rose-500" onClick={() => deleteSchedule(x.id)}><Trash2 size={15} /></button>
            </Card>
          ))}
          <Card className="flex items-center gap-3 border-dashed p-4 text-sm">
            <Zap className="text-amber-500" size={18} /><div><b>Event trigger (always on):</b> when any dispatch drops a medicine below its reorder level, every pharmacist receives an SMS immediately.</div>
          </Card>
        </div>
        <Card>
          <CardHeader title="Outbox" sub="Delivered notifications" icon={Inbox} />
          <div className="max-h-[560px] space-y-2 overflow-auto p-4">
            {s.outbox.map((o) => (
              <button key={o.id} onClick={() => setView(o)} className="w-full rounded-xl border border-slate-200 p-3 text-left transition hover:border-brand-500/50 dark:border-white/10">
                <div className="flex items-center gap-2"><Badge tone={o.channel === 'sms' ? 'violet' : 'sky'}>{o.channel.toUpperCase()}</Badge><Badge tone={o.trigger === 'event' ? 'amber' : 'slate'}>{o.trigger}</Badge><span className="ml-auto text-xs muted">{ago(o.at)}</span></div>
                <div className="mt-1.5 text-sm font-medium">{o.subject}</div><div className="truncate text-xs muted">to {o.to}</div>
              </button>
            ))}
            {!s.outbox.length && <div className="p-8 text-center text-sm muted"><Send className="mx-auto mb-2" />Press ▶ on a schedule to send a test.</div>}
          </div>
        </Card>
      </div>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit schedule' : 'New schedule'}>
        {edit && <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); upsertSchedule(edit); setEdit(null); toast({ title: 'Schedule saved' }) }}>
          <div><label className="label">Name</label><input required className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Type</label><select className="input" value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value })}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div><label className="label">Channel</label><select className="input" value={edit.channel} onChange={(e) => setEdit({ ...edit, channel: e.target.value })}><option value="email">Email</option><option value="sms">SMS</option></select></div>
          </div>
          <div><label className="label">Frequency</label><select className="input" value={edit.cron} onChange={(e) => setEdit({ ...edit, cron: e.target.value, label: PRESETS.find((p) => p[0] === e.target.value)[1] })}>{PRESETS.map(([c, l]) => <option key={c} value={c}>{l} ({c})</option>)}</select></div>
          <div><label className="label">Recipients (comma separated {edit.channel === 'sms' ? 'phone numbers' : 'emails'})</label><input required className="input" value={edit.recipients} onChange={(e) => setEdit({ ...edit, recipients: e.target.value })} /></div>
          <div className="mt-2 flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button><button className="btn-primary">Save</button></div>
        </form>}
      </Modal>
      <Modal open={!!view} onClose={() => setView(null)} title="Message preview">
        {view && <div className={cx('rounded-2xl p-4', view.channel === 'sms' ? 'bg-violet-500/10' : 'border border-slate-200 dark:border-white/10')}>
          <div className="text-xs muted">To: {view.to}</div><div className="mt-2 font-semibold">{view.subject}</div><pre className="mt-2 whitespace-pre-wrap font-sans text-sm">{view.body}</pre>
        </div>}
      </Modal>
    </div>
  )
}
