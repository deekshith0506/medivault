import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ArrowLeft, ArrowRight, Loader2, Mail, Lock, UserPlus, Stethoscope, Pill, User, ShieldCheck, Clock, MailCheck } from 'lucide-react'
import { loginEmail, signUpUser } from '../lib/store.js'
import { cx } from './ui.jsx'

const COUNCILS = {
  doctor: ['National Medical Commission (NMC)', 'Karnataka Medical Council', 'Maharashtra Medical Council', 'Tamil Nadu Medical Council', 'Kerala Medical Council', 'Andhra Pradesh Medical Council', 'Telangana State Medical Council', 'Delhi Medical Council'],
  pharmacist: ['Karnataka State Pharmacy Council', 'Maharashtra State Pharmacy Council', 'Tamil Nadu Pharmacy Council', 'Kerala State Pharmacy Council', 'Andhra Pradesh Pharmacy Council', 'Telangana State Pharmacy Council', 'Delhi Pharmacy Council'],
}
const QUALS = { doctor: 'e.g. MBBS, MD (General Medicine)', pharmacist: 'e.g. D.Pharm / B.Pharm / Pharm.D' }
const ROLE_OPTS = [['patient', 'Patient', User], ['doctor', 'Doctor', Stethoscope], ['pharmacist', 'Pharmacist', Pill]]

const Field = ({ label, children, hint }) => <div><label className="label">{label}</label>{children}{hint && <div className="mt-1 text-[11px] muted">{hint}</div>}</div>
const Submit = ({ busy, children }) => (
  <button disabled={busy} className="btn-primary mt-5 w-full !py-3">{busy ? <><Loader2 size={16} className="animate-spin" /> Please wait…</> : <>{children} <ArrowRight size={16} /></>}</button>
)
const Err = ({ err }) => <AnimatePresence>{err && <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mt-3 overflow-hidden rounded-xl bg-rose-500/10 p-3 text-sm text-rose-600 dark:text-rose-400">{err}</motion.div>}</AnimatePresence>

/** Email sign-in and self-registration, shown in place of the demo role picker. */
export default function AuthForms({ mode, setMode }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [done, setDone] = useState(null)
  const [f, setF] = useState({ role: 'patient', name: '', email: '', phone: '', password: '', confirm: '', age: '', gender: '', allergies: '', regNo: '', council: '', qualification: '', workplace: '' })
  const on = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const go = (m) => { setErr(''); setDone(null); setMode(m) }
  const staff = f.role !== 'patient'

  const run = async (e, fn) => {
    e.preventDefault(); setBusy(true); setErr('')
    const prev = window.location.hash; window.location.hash = '#/'
    const r = await fn().catch((x) => ({ ok: false, reason: x.message }))
    setBusy(false)
    if (!r.ok) { window.location.hash = prev; return setErr(r.reason) }
    if (r.pending || r.confirm) { window.location.hash = prev; setDone(r.pending ? 'pending' : 'confirm') }
  }

  if (done) return (
    <motion.div className="w-full max-w-md text-center" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <div className={cx('mx-auto grid h-16 w-16 place-items-center rounded-2xl', done === 'pending' ? 'bg-amber-500/15 text-amber-500' : 'bg-brand-500/15 text-brand-500')}>{done === 'pending' ? <Clock size={30} /> : <MailCheck size={30} />}</div>
      <h2 className="mt-5 font-display text-2xl font-bold">{done === 'pending' ? 'Registration submitted' : 'Check your email'}</h2>
      {done === 'pending'
        ? <p className="mt-2 muted">Thanks, {f.name.split(' ')[0]}. The administrator will verify your registration number <b className="font-mono text-slate-700 dark:text-slate-200">{f.regNo}</b> with the <b>{f.council}</b> and approve your {f.role} account. You can sign in once it's approved.</p>
        : <p className="mt-2 muted">We sent a confirmation link to <b>{f.email}</b>. Click it, then sign in here.</p>}
      <div className="mt-6 rounded-2xl border border-slate-200 p-4 text-left text-sm dark:border-white/10">
        <div className="flex items-center gap-2 font-semibold"><ShieldCheck size={16} className="text-brand-500" /> Why the check?</div>
        <p className="mt-1 muted">Doctors and pharmacists can prescribe and dispense medicines, so every professional account is verified against their council registration before it's activated.</p>
      </div>
      <button className="btn-primary mt-6 w-full !py-3" onClick={() => go('email')}>Go to sign in <ArrowRight size={16} /></button>
    </motion.div>
  )

  if (mode === 'email') return (
    <motion.form onSubmit={(e) => run(e, () => loginEmail(f.email, f.password))} className="w-full max-w-md" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <button type="button" className="btn-ghost -ml-3 mb-4 text-sm" onClick={() => go('demo')}><ArrowLeft size={15} /> Demo accounts</button>
      <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Sign in</h2>
      <p className="mt-1 muted">Use the email and password you registered with.</p>
      <div className="mt-6 grid gap-3">
        <Field label="Email"><div className="relative"><input className="input pl-9" type="email" autoComplete="email" value={f.email} onChange={on('email')} placeholder="you@example.com" autoFocus /><Mail size={15} className="absolute left-3 top-2.5 text-slate-400" /></div></Field>
        <Field label="Password"><div className="relative"><input className="input pl-9" type="password" autoComplete="current-password" value={f.password} onChange={on('password')} /><Lock size={15} className="absolute left-3 top-2.5 text-slate-400" /></div></Field>
      </div>
      <Err err={err} />
      <Submit busy={busy}>Sign in</Submit>
      <p className="mt-5 text-center text-sm muted">New to MediVault? <button type="button" className="font-semibold text-brand-600 hover:underline dark:text-brand-400" onClick={() => go('signup')}>Create an account</button></p>
    </motion.form>
  )

  return (
    <motion.form onSubmit={(e) => run(e, () => signUpUser(f))} className="w-full max-w-md py-6" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <button type="button" className="btn-ghost -ml-3 mb-4 text-sm" onClick={() => go('demo')}><ArrowLeft size={15} /> Demo accounts</button>
      <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">Create your account</h2>
      <p className="mt-1 muted">Patients can start ordering right away. Doctor and pharmacist accounts are activated after admin verification.</p>
      <div className="mt-5 grid grid-cols-3 gap-2" role="radiogroup" aria-label="I am a">
        {ROLE_OPTS.map(([v, l, I]) => (
          <button type="button" role="radio" aria-checked={f.role === v} key={v} onClick={() => setF((x) => ({ ...x, role: v, council: '' }))}
            className={cx('flex flex-col items-center gap-1 rounded-2xl border p-3 text-sm font-semibold transition', f.role === v ? 'border-brand-500 bg-brand-500/[.08] text-brand-700 ring-4 ring-brand-500/10 dark:text-brand-300' : 'border-slate-200 hover:border-slate-300 dark:border-white/10')}>
            <I size={18} />{l}
          </button>))}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Full name"><input className="input" autoComplete="name" value={f.name} onChange={on('name')} placeholder={staff ? (f.role === 'doctor' ? 'Dr. Meera Rao' : 'Arjun Shetty') : 'Your name'} /></Field></div>
        <Field label="Email"><input className="input" type="email" autoComplete="email" value={f.email} onChange={on('email')} placeholder="you@example.com" /></Field>
        <Field label="Phone"><input className="input" type="tel" autoComplete="tel" value={f.phone} onChange={on('phone')} placeholder="98450 12345" /></Field>
        {!staff && <>
          <Field label="Age"><input className="input" inputMode="numeric" value={f.age} onChange={on('age')} placeholder="21" /></Field>
          <Field label="Gender"><select className="input" value={f.gender} onChange={on('gender')}><option value="">Prefer not to say</option><option value="F">Female</option><option value="M">Male</option><option value="O">Other</option></select></Field>
          <div className="sm:col-span-2"><Field label="Allergies (optional)" hint="Comma separated, e.g. Penicillin, NSAID. Doctors see these before prescribing."><input className="input" value={f.allergies} onChange={on('allergies')} placeholder="None" /></Field></div>
        </>}
        {staff && <>
          <div className="sm:col-span-2 rounded-2xl border border-amber-500/30 bg-amber-500/[.07] p-3 text-xs text-amber-800 dark:text-amber-300"><b>Professional verification:</b> the admin checks these details against the {f.role === 'doctor' ? 'medical council register' : 'pharmacy council register'} before activating your account.</div>
          <Field label="Registration number"><input className="input font-mono" value={f.regNo} onChange={on('regNo')} placeholder={f.role === 'doctor' ? 'KMC-123456' : 'KSPC-45678'} /></Field>
          <Field label="Registered with"><input className="input" list={`councils-${f.role}`} value={f.council} onChange={on('council')} placeholder="Select or type" /><datalist id={`councils-${f.role}`}>{COUNCILS[f.role].map((c) => <option key={c} value={c} />)}</datalist></Field>
          <Field label="Qualification"><input className="input" value={f.qualification} onChange={on('qualification')} placeholder={QUALS[f.role]} /></Field>
          <Field label={f.role === 'doctor' ? 'Hospital / clinic' : 'Pharmacy'}><input className="input" value={f.workplace} onChange={on('workplace')} placeholder="Optional" /></Field>
        </>}
        <Field label="Password" hint="At least 8 characters"><input className="input" type="password" autoComplete="new-password" value={f.password} onChange={on('password')} /></Field>
        <Field label="Confirm password"><input className="input" type="password" autoComplete="new-password" value={f.confirm} onChange={on('confirm')} /></Field>
      </div>
      <Err err={err} />
      <Submit busy={busy}>{staff ? 'Submit for verification' : 'Create account'}</Submit>
      <p className="mt-5 text-center text-sm muted">Already registered? <button type="button" className="font-semibold text-brand-600 hover:underline dark:text-brand-400" onClick={() => go('email')}>Sign in</button></p>
    </motion.form>
  )
}
