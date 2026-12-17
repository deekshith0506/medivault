import { useMemo, useRef, useState } from 'react'
import { ShieldCheck, Database, Download, Upload, CloudUpload, History, FlaskConical, CheckCircle2, XCircle, RotateCcw } from 'lucide-react'
import { useStore, backupNow, restore, resetDemo } from '../lib/store.js'
import { can, PERMISSIONS, PERM_LABELS } from '../lib/rbac.js'
import { planIssue } from '../lib/issue.js'
import { ROLES } from '../lib/seed.js'
import { CLOUD } from '../lib/cloud.js'
import { ago, fmtDate, fmtTime, downloadFile } from '../lib/analytics.js'
import { Card, CardHeader, Badge, PageHeader, Tabs, useToast, cx } from '../components/ui.jsx'

export default function Security() {
  const s = useStore()
  const toast = useToast()
  const fileRef = useRef()
  const [tab, setTab] = useState('audit')
  const [af, setAf] = useState('all')
  const [test, setTest] = useState({ role: 'doctor', medicineId: 'm15', qty: 5, rx: '' })
  const admin = can(s.session, 'backup.manage')
  const testRes = useMemo(() => planIssue({ user: { name: 'Test user', role: test.role, active: true }, items: [{ medicineId: test.medicineId, qty: +test.qty }], rxRef: test.rx || null, batches: s.batches, medicines: s.medicines }), [test, s.batches])
  const audit = s.audit.filter((a) => af === 'all' || a.status === af)

  const doBackup = () => { const { entry, json } = backupNow('manual'); downloadFile(`medivault-backup-${new Date().toISOString().slice(0, 10)}.json`, json, 'application/json'); toast({ title: 'Backup complete', desc: `${entry.sizeKB} KB · ${entry.location}` }) }
  const onRestore = (e) => { const f = e.target.files?.[0]; if (!f) return; f.text().then((t) => { try { restore(t); toast({ title: 'Restore complete' }) } catch (err) { toast({ tone: 'error', title: 'Restore failed', desc: err.message }) } }); e.target.value = '' }

  return (
    <div>
      <PageHeader title="Security & Backup" sub="Role-based access control, immutable audit trail and automated cloud backups.">
        <Tabs value={tab} onChange={setTab} tabs={[{ value: 'audit', label: 'Audit trail', icon: History }, { value: 'rbac', label: 'Access matrix', icon: ShieldCheck }, { value: 'backup', label: 'Backups', icon: Database }]} />
      </PageHeader>

      {tab === 'audit' && (
        <div className="grid gap-4 xl:grid-cols-[1fr_400px]">
          <Card>
            <div className="flex items-center justify-between p-4"><div className="font-semibold">Audit log <span className="text-xs font-normal muted">· {s.audit.length} events</span></div><Tabs value={af} onChange={setAf} tabs={[{ value: 'all', label: 'All' }, { value: 'DENIED', label: 'Denied' }, { value: 'ALLOWED', label: 'Allowed' }]} /></div>
            <div className="max-h-[600px] overflow-auto">
              <table className="w-full min-w-[640px]"><thead className="sticky top-0 bg-white dark:bg-[#0b1120]"><tr><th className="th">Time</th><th className="th">User</th><th className="th">Action</th><th className="th">Result</th><th className="th">Detail</th></tr></thead>
                <tbody>{audit.map((a) => <tr key={a.id} className="tr"><td className="td whitespace-nowrap text-xs muted">{fmtDate(a.at)} {fmtTime(a.at)}</td><td className="td text-sm">{a.user}<div className="text-[11px] muted">{a.role}</div></td><td className="td"><code className="text-xs">{a.action}</code></td><td className="td"><Badge tone={a.status === 'DENIED' ? 'rose' : 'emerald'} dot>{a.status}</Badge></td><td className="td max-w-xs truncate text-xs">{a.detail}</td></tr>)}</tbody></table>
              {!audit.length && <div className="p-10 text-center text-sm muted">No events yet. Sign in as a Doctor and try to dispatch a drug to see a DENIED entry.</div>}
            </div>
          </Card>
          <Card>
            <CardHeader title="Issue-algorithm tester" sub="Dry-run the authorisation pipeline for any role" icon={FlaskConical} />
            <div className="grid gap-3 p-5">
              <div><label className="label">Acting role</label><select className="input" value={test.role} onChange={(e) => setTest({ ...test, role: e.target.value })}>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
              <div><label className="label">Medicine</label><select className="input" value={test.medicineId} onChange={(e) => setTest({ ...test, medicineId: e.target.value })}>{s.medicines.map((m) => <option key={m.id} value={m.id}>{m.name} (Sch {m.schedule})</option>)}</select></div>
              <div className="grid grid-cols-2 gap-3"><div><label className="label">Qty</label><input className="input" type="number" value={test.qty} onChange={(e) => setTest({ ...test, qty: e.target.value })} /></div><div><label className="label">Rx ref</label><input className="input" placeholder="none" value={test.rx} onChange={(e) => setTest({ ...test, rx: e.target.value })} /></div></div>
              <div className={cx('rounded-xl p-4', testRes.ok ? 'bg-emerald-500/10' : 'bg-rose-500/10')}>
                <div className="flex items-center gap-2 font-semibold">{testRes.ok ? <CheckCircle2 className="text-emerald-500" size={18} /> : <XCircle className="text-rose-500" size={18} />}{testRes.ok ? 'ALLOWED' : testRes.code}</div>
                <div className="mt-1 text-sm">{testRes.ok ? testRes.steps.at(-1).msg : testRes.reason}</div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {tab === 'rbac' && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[760px]"><thead><tr><th className="th">Permission</th>{Object.entries(ROLES).map(([k, v]) => <th key={k} className="th text-center">{v.label}</th>)}</tr></thead>
            <tbody>{Object.entries(PERMISSIONS).map(([p, roles]) => <tr key={p} className="tr"><td className="td"><div className="font-medium">{PERM_LABELS[p]}</div><code className="text-[11px] muted">{p}</code></td>{Object.keys(ROLES).map((r) => <td key={r} className="td text-center">{roles.includes(r) ? <CheckCircle2 size={18} className="mx-auto text-emerald-500" /> : <span className="text-slate-300 dark:text-slate-600">—</span>}</td>)}</tr>)}</tbody></table>
          <div className="border-t border-slate-100 p-4 text-xs muted dark:border-white/5">The same matrix is enforced in three places: UI (menus/buttons), client issue algorithm, and PostgreSQL Row-Level Security + <code>issue_medicine()</code> in the cloud DB.</div>
        </Card>
      )}

      {tab === 'backup' && (
        <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
          <Card className="p-5">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-500/10 text-brand-500"><CloudUpload /></div>
            <h3 className="mt-3 font-display text-lg font-bold">Automated backups</h3>
            <p className="mt-1 text-sm muted">Daily snapshot at 02:00 IST to cloud storage, 30-day retention, plus Supabase point-in-time recovery.</p>
            <div className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between"><span className="muted">Mode</span><Badge tone={CLOUD ? 'emerald' : 'amber'}>{CLOUD ? 'Cloud' : 'Demo (browser)'}</Badge></div>
              <div className="flex justify-between"><span className="muted">Last backup</span><b>{s.backups[0] ? ago(s.backups[0].at) : '—'}</b></div>
              <div className="flex justify-between"><span className="muted">Schedule</span><code className="text-xs">0 2 * * *</code></div>
              <div className="flex justify-between"><span className="muted">Retention</span><b>30 days</b></div>
            </div>
            <div className="mt-5 grid gap-2">
              <button disabled={!admin} className="btn-primary" onClick={doBackup}><Download size={16} /> Backup now</button>
              <button disabled={!admin} className="btn-outline" onClick={() => fileRef.current.click()}><Upload size={16} /> Restore from file</button>
              <button disabled={!admin} className="btn-ghost text-xs" onClick={() => { resetDemo(); toast({ tone: 'info', title: 'Demo data reset' }) }}><RotateCcw size={14} /> Reset demo data</button>
              {!admin && <div className="text-xs text-amber-600">Only administrators can back up or restore.</div>}
              <input ref={fileRef} type="file" accept="application/json" hidden onChange={onRestore} />
            </div>
          </Card>
          <Card>
            <CardHeader title="Backup history" icon={History} />
            <div className="overflow-x-auto p-2"><table className="w-full"><thead><tr><th className="th">When</th><th className="th">Type</th><th className="th">Size</th><th className="th">Location</th><th className="th">Status</th></tr></thead>
              <tbody>{s.backups.map((b) => <tr key={b.id} className="tr"><td className="td text-sm">{fmtDate(b.at)} {fmtTime(b.at)}</td><td className="td"><Badge tone={b.type === 'auto' ? 'sky' : 'violet'}>{b.type}</Badge></td><td className="td text-sm">{b.sizeKB} KB</td><td className="td"><code className="text-xs">{b.location}</code></td><td className="td"><Badge tone="emerald" dot>{b.status}</Badge></td></tr>)}</tbody></table></div>
          </Card>
        </div>
      )}
    </div>
  )
}
