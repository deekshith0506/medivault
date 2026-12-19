import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Pill, ShieldCheck, Zap, ScanLine, Cloud, ArrowRight, Lock, Loader2, MousePointer2, Mail, UserPlus } from 'lucide-react'
import { useStore, login } from '../lib/store.js'
import { ROLES } from '../lib/seed.js'
import { cx } from '../components/ui.jsx'
import { CLOUD, DEMO_PASSWORD } from '../lib/cloud.js'
import AuthForms from '../components/AuthForms.jsx'
import Scene3D from '../components/Scene3D.jsx'
import PalettePicker from '../components/PalettePicker.jsx'
import { switchTheme } from '../components/Layout.jsx'
import { Sun, Moon } from 'lucide-react'
import { EASE, SPRING, stagger, rise } from '../components/motion.jsx'

const ROLE_INFO = {
  admin: 'Full control · users, backups, audit',
  pharmacist: 'Dispatch queue · scanning · FEFO picks',
  manager: 'Receive stock · reports · alerts',
  doctor: 'Write / upload prescriptions to a patient ID',
  patient: 'Order medicines · upload Rx · track pickup',
}
const FEATURES = [[Zap, 'Live stock sync', 'Realtime across pharmacies'], [ScanLine, 'Rx & barcode scan', 'AI reads handwriting'], [ShieldCheck, 'Role-based access', 'Unauthorised issues blocked'], [Cloud, 'Cloud backups', 'Daily, automatic, restorable']]

function Words({ text, className, delay = 0 }) {
  return (
    <span>
      {text.split(' ').map((w, i) => (
        <span key={i} className="inline-block overflow-hidden pb-1 align-bottom">
          <motion.span className={cx('inline-block', className)} initial={{ y: '110%' }} animate={{ y: 0 }} transition={{ duration: 0.8, ease: EASE, delay: delay + i * 0.07 }}>{w}&nbsp;</motion.span>
        </span>
      ))}
    </span>
  )
}

export default function Login() {
  const users = useStore((s) => s.users)
  const theme = useStore((s) => s.theme)
  const [sel, setSel] = useState('u1')
  const [loading, setLoading] = useState(false)
  const [pw, setPw] = useState(CLOUD ? DEMO_PASSWORD : 'demo-password')
  const [err, setErr] = useState('')
  const [leaving, setLeaving] = useState(false)
  const [mode, setMode] = useState('demo')   // demo role picker · email sign-in · sign-up
  const u = users.find((x) => x.id === sel)
  const roles = users.filter((x, i, a) => ROLES[x.role] && a.findIndex((y) => y.role === x.role) === i)
  const submit = async (e) => { e.preventDefault(); setLoading(true); setErr(''); window.location.hash = '#/'; await new Promise((r) => setTimeout(r, 450)); setLeaving(true); await new Promise((r) => setTimeout(r, 300)); const r = await login(sel, pw); if (!r.ok) { setErr(r.reason); setLoading(false); setLeaving(false) } }

  return (
    <motion.div className="mesh grid min-h-screen bg-slate-50 lg:grid-cols-[1.15fr_1fr] dark:bg-ink-950" animate={leaving ? { opacity: 0, scale: 1.02, filter: 'blur(8px)' } : { opacity: 1, scale: 1, filter: 'blur(0px)', transitionEnd: { filter: 'none', transform: 'none' } }} transition={{ duration: 0.3 }}>
      {/* ---------- 3D brand panel ---------- */}
      <div className="relative hidden overflow-hidden lg:block">
        <div className="absolute inset-0 transition-[background] duration-700" style={{ background: 'radial-gradient(120% 90% at 20% 10%, rgb(var(--brand-700)) 0%, rgb(var(--brand-900)) 35%, rgb(var(--brand-950)) 70%, #020617 100%)' }} />
        <div className="absolute inset-0 opacity-[.06]" style={{ backgroundImage: 'linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)', backgroundSize: '44px 44px', maskImage: 'radial-gradient(ellipse at center, black 30%, transparent 75%)' }} />
        <Scene3D className="absolute inset-0" count={13} xRange={[-1.2, 3]} yRange={[1.15, 3.1]} />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#020617] via-[#020617]/40 to-transparent" />

        <div className="pointer-events-none relative flex h-full flex-col p-12">
          <motion.div className="flex items-center gap-3 text-white" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }}>
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/20 backdrop-blur"><Pill /></div>
            <span className="font-display text-2xl font-extrabold tracking-tight">MediVault</span>
          </motion.div>

          <div className="mt-auto max-w-xl text-white">
            <h1 className="font-display text-5xl font-extrabold leading-[1.05] tracking-tight xl:text-6xl">
              <Words text="Every tablet tracked." delay={0.2} /><br />
              <Words text="Zero expiry waste." delay={0.5} className="text-gradient" />
            </h1>
            <motion.p className="mt-5 text-lg text-white/70" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9, duration: 0.6, ease: EASE }}>Cloud-native medicine management with live network stock, FEFO dispatch, AI prescription reading and automated compliance.</motion.p>
            <motion.div className="mt-10 grid grid-cols-2 gap-3" variants={stagger(0.08)} initial="hidden" animate="show" transition={{ delayChildren: 1.1 }}>
              {FEATURES.map(([I, t, s]) => (
                <motion.div key={t} variants={rise} className="rounded-2xl border border-white/10 bg-white/[.06] p-4 backdrop-blur-md">
                  <I size={18} className="text-brand-300" /><div className="mt-2 font-semibold">{t}</div><div className="text-sm text-white/60">{s}</div>
                </motion.div>
              ))}
            </motion.div>
            <motion.div className="mt-5 inline-flex w-fit items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs text-white/60 ring-1 ring-white/15 backdrop-blur" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.6 }}>
              <MousePointer2 size={12} /> Move your mouse · hover a capsule
            </motion.div>
          </div>
        </div>
      </div>

      {/* ---------- sign-in ---------- */}
      <div className="relative flex items-center justify-center p-6">
        <div className="absolute right-4 top-4 flex items-center gap-1">
          <PalettePicker />
          <button type="button" className="btn-ghost !p-2" onClick={switchTheme} title="Toggle theme" aria-label="Toggle dark mode">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
        </div>
        {mode !== 'demo' ? <AuthForms mode={mode} setMode={setMode} /> : (
        <motion.form onSubmit={submit} className="w-full max-w-md" variants={stagger(0.06)} initial="hidden" animate="show">
          <motion.div variants={rise} className="mb-8 flex items-center gap-2 lg:hidden"><div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-600 text-white"><Pill size={18} /></div><span className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">MediVault</span></motion.div>
          <motion.h2 variants={rise} className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Welcome back</motion.h2>
          <motion.p variants={rise} className="mt-1 muted">Choose a role to explore the demo — each sees a different workspace.</motion.p>
          <div className="mt-6 space-y-2">
            {roles.map((x) => { const on = sel === x.id; return (
              <motion.button variants={rise} whileHover={{ x: 3 }} whileTap={{ scale: 0.99 }} type="button" key={x.id} onClick={() => setSel(x.id)} className={cx('relative flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition-colors', on ? 'border-transparent' : 'border-slate-200 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-white/[.03] dark:hover:border-white/20')}>
                {on && <motion.span layoutId="role-sel" className="absolute inset-0 rounded-2xl border border-brand-500 bg-brand-500/[.06] ring-4 ring-brand-500/10" transition={SPRING} />}
                <div className={cx('relative grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-bold transition-colors', on ? 'bg-brand-500 text-white shadow-glow' : 'bg-slate-100 dark:bg-white/10')}>{x.name.split(' ').map((n) => n[0]).slice(0, 2).join('')}</div>
                <div className="relative min-w-0 flex-1"><div className="flex items-center gap-2 font-semibold">{ROLES[x.role].label}<span className="text-xs font-normal muted">· {x.name}</span></div><div className="truncate text-xs muted">{ROLE_INFO[x.role]}</div></div>
                <div className={cx('relative grid h-5 w-5 place-items-center rounded-full border-2 transition-colors', on ? 'border-brand-500' : 'border-slate-300 dark:border-white/20')}>
                  <AnimatePresence>{on && <motion.span className="h-2.5 w-2.5 rounded-full bg-brand-500" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={SPRING} />}</AnimatePresence>
                </div>
              </motion.button>) })}
          </div>
          <motion.div variants={rise} className="mt-5 grid gap-3">
            <div><label className="label">Email</label><input className="input" value={u?.email || ''} readOnly /></div>
            <div><label className="label">Password</label><div className="relative"><input className="input pr-9" type="password" value={pw} readOnly={!CLOUD} onChange={(e) => setPw(e.target.value)} /><Lock size={15} className="absolute right-3 top-2.5 text-slate-400" /></div></div>
          </motion.div>
          <AnimatePresence>{err && <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mt-3 overflow-hidden rounded-xl bg-rose-500/10 p-3 text-sm text-rose-600">{err}</motion.div>}</AnimatePresence>
          <motion.button variants={rise} whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.98 }} className="btn-primary group relative mt-6 w-full overflow-hidden !py-3">
            <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
            <AnimatePresence mode="wait" initial={false}>
              {loading
                ? <motion.span key="l" className="flex items-center gap-2" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}><Loader2 size={16} className="animate-spin" /> Signing in…</motion.span>
                : <motion.span key={sel} className="flex items-center gap-2" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>Sign in as {ROLES[u?.role]?.label || ''} <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" /></motion.span>}
            </AnimatePresence>
          </motion.button>
          <motion.p variants={rise} className="mt-4 flex items-center justify-center gap-1.5 text-xs muted"><ShieldCheck size={13} /> JWT session · Row-Level Security enforced in the cloud DB</motion.p>
          <motion.div variants={rise} className="mt-5 flex items-center justify-center gap-2 border-t border-slate-200 pt-5 text-sm dark:border-white/10">
            <button type="button" className="btn-ghost" onClick={() => setMode('email')}><Mail size={15} /> Sign in with email</button>
            <button type="button" className="btn-outline" onClick={() => setMode('signup')}><UserPlus size={15} /> Create account</button>
          </motion.div>
        </motion.form>
        )}
      </div>
    </motion.div>
  )
}
