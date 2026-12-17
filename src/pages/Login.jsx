import { useState } from 'react'
import { Pill, ShieldCheck, Zap, MapPin, ScanLine, Cloud, ArrowRight, Lock } from 'lucide-react'
import { useStore, login } from '../lib/store.js'
import { ROLES } from '../lib/seed.js'
import { cx } from '../components/ui.jsx'
import { CLOUD } from '../lib/cloud.js'

const ROLE_INFO = {
  admin: 'Full control · users, backups, audit',
  pharmacist: 'Dispatch queue · scanning · FEFO picks',
  manager: 'Receive stock · reports · alerts',
  doctor: 'Write / upload prescriptions to a patient ID',
  patient: 'Order medicines · upload Rx · track pickup',
}

export default function Login() {
  const users = useStore((s) => s.users)
  const [sel, setSel] = useState('u1')
  const [loading, setLoading] = useState(false)
  const [pw, setPw] = useState(CLOUD ? '' : 'demo-password')
  const [err, setErr] = useState('')
  const u = users.find((x) => x.id === sel)
  const submit = async (e) => { e.preventDefault(); setLoading(true); setErr(''); window.location.hash = '#/'; await new Promise((r) => setTimeout(r, 400)); const r = await login(sel, pw); if (!r.ok) { setErr(r.reason); setLoading(false) } }
  return (
    <div className="mesh grid min-h-screen bg-slate-50 lg:grid-cols-[1.1fr_1fr] dark:bg-[#070b14]">
      <div className="relative hidden overflow-hidden p-12 lg:flex lg:flex-col">
        <div className="absolute inset-0 bg-gradient-to-br from-brand-700 via-brand-900 to-slate-950" />
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-brand-400/30 blur-3xl" />
        <div className="absolute -bottom-40 left-10 h-96 w-96 rounded-full bg-indigo-500/30 blur-3xl" />
        <div className="absolute inset-0 opacity-[.07]" style={{ backgroundImage: 'linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)', backgroundSize: '40px 40px' }} />
        <div className="relative flex items-center gap-3 text-white">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-white/15 backdrop-blur"><Pill /></div>
          <span className="font-display text-2xl font-extrabold">MediVault</span>
        </div>
        <div className="relative mt-auto max-w-xl text-white">
          <h1 className="font-display text-5xl font-extrabold leading-[1.05] tracking-tight">Every tablet tracked.<br /><span className="bg-gradient-to-r from-brand-200 to-cyan-200 bg-clip-text text-transparent">Zero expiry waste.</span></h1>
          <p className="mt-5 text-lg text-white/70">Cloud-native medicine management with live network stock, FEFO dispatch, scanning and automated compliance.</p>
          <div className="mt-10 grid grid-cols-2 gap-3">
            {[[Zap, 'Live stock sync', 'Realtime across pharmacies'], [ScanLine, 'Rx & barcode scan', 'OCR-powered dispatch'], [ShieldCheck, 'Role-based access', 'Unauthorised issues blocked'], [Cloud, 'Cloud backups', 'Daily, automatic, restorable']].map(([I, t, s]) => (
              <div key={t} className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur"><I size={18} className="text-brand-300" /><div className="mt-2 font-semibold">{t}</div><div className="text-sm text-white/60">{s}</div></div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-md animate-fade-up">
          <div className="mb-8 lg:hidden"><span className="font-display text-2xl font-extrabold text-brand-600">MediVault</span></div>
          <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Welcome back</h2>
          <p className="mt-1 muted">Choose a role to explore the demo — each sees a different workspace.</p>
          <div className="mt-6 space-y-2">
            {users.filter((x, i, a) => ROLES[x.role] && a.findIndex((y) => y.role === x.role) === i).map((x) => (
              <button type="button" key={x.id} onClick={() => setSel(x.id)} className={cx('flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition', sel === x.id ? 'border-brand-500 bg-brand-500/5 ring-4 ring-brand-500/10' : 'border-slate-200 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-white/[.03] dark:hover:border-white/20')}>
                <div className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-bold', sel === x.id ? 'bg-brand-500 text-white' : 'bg-slate-100 dark:bg-white/10')}>{x.name.split(' ').map((n) => n[0]).slice(0, 2).join('')}</div>
                <div className="min-w-0 flex-1"><div className="flex items-center gap-2 font-semibold">{ROLES[x.role].label}<span className="text-xs font-normal muted">· {x.name}</span></div><div className="truncate text-xs muted">{ROLE_INFO[x.role]}</div></div>
                <div className={cx('h-4 w-4 rounded-full border-2', sel === x.id ? 'border-brand-500 bg-brand-500 shadow-[inset_0_0_0_3px_white] dark:shadow-[inset_0_0_0_3px_#070b14]' : 'border-slate-300 dark:border-white/20')} />
              </button>
            ))}
          </div>
          <div className="mt-5 grid gap-3">
            <div><label className="label">Email</label><input className="input" value={u?.email || ''} readOnly /></div>
            <div><label className="label">Password</label><div className="relative"><input className="input pr-9" type="password" value={pw} readOnly={!CLOUD} onChange={(e) => setPw(e.target.value)} /><Lock size={15} className="absolute right-3 top-2.5 text-slate-400" /></div></div>
          </div>
          {err && <div className="mt-3 rounded-xl bg-rose-500/10 p-3 text-sm text-rose-600">{err}</div>}
          <button className="btn-primary mt-6 w-full !py-3">{loading ? 'Signing in…' : <>Sign in as {ROLES[u?.role]?.label || ''} <ArrowRight size={16} /></>}</button>
          <p className="mt-4 flex items-center justify-center gap-1.5 text-xs muted"><ShieldCheck size={13} /> JWT session · Row-Level Security enforced in the cloud DB</p>
        </form>
      </div>
    </div>
  )
}
