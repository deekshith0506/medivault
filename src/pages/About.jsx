// "About the project" — architecture, requirement coverage, algorithms and stack.
// Visible to every role so it can be shown during the viva.
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Users, MonitorSmartphone, Database, Cloud, ShieldCheck, Zap, ScanLine, MapPin, Stethoscope, Boxes, Leaf, BellRing, FileBarChart2, HardDriveDownload, KeyRound, Sparkles, ArrowRight, CheckCircle2, Workflow, Cpu, Mail, MessageSquare, Map, Brain, Lock, Radio } from 'lucide-react'
import { useStore } from '../lib/store.js'
import { can, PERMISSIONS } from '../lib/rbac.js'
import { ROLES } from '../lib/seed.js'
import { Card, CardHeader, Badge, PageHeader, cx } from '../components/ui.jsx'
import { EASE, stagger, rise } from '../components/motion.jsx'

const ARCH = [
  { title: 'Users', icon: Users, tone: 'from-accent-500 to-accent-700', items: Object.values(ROLES).map((r) => r.label) },
  { title: 'Web app', icon: MonitorSmartphone, tone: 'from-brand-400 to-brand-600', items: ['React 18 + Vite', 'Tailwind CSS design tokens', 'Three.js 3D · Framer Motion', 'RBAC route guards'] },
  { title: 'Cloud backend', icon: Database, tone: 'from-brand-600 to-brand-800', items: ['Supabase Auth (JWT)', 'PostgreSQL + Row-Level Security', 'Realtime stock channel', 'Edge Functions · pg_cron'] },
  { title: 'Services', icon: Cloud, tone: 'from-accent-600 to-brand-700', items: ['On-device handwriting AI', 'Resend e-mail', 'Twilio SMS', 'OpenStreetMap tiles'] },
]

const REQS = [
  ['Live stock & nearest pharmacies', 'Realtime network stock, distance-sorted map with pins', MapPin, '/network', 'network.view'],
  ['Medicine / prescription scanning', 'Barcode webcam scanner, handwritten Rx reader → cart', ScanLine, '/scan', 'scan.use'],
  ['Separate pharmacist dashboard', 'Rx queue, online orders, pick-first batches', Stethoscope, '/pharmacist', 'pharmacist.view'],
  ['Role-based access control', `${Object.keys(ROLES).length} roles × ${Object.keys(PERMISSIONS).length} permissions in UI, router and database`, ShieldCheck, '/security', 'audit.view'],
  ['First-Expiry-First-Out', 'Batches picked by earliest expiry, expired stock locked', Boxes, '/inventory', 'inventory.view'],
  ['Regular cloud backups', 'Daily snapshot to cloud storage, 30-day retention, restore', HardDriveDownload, '/security', 'backup.manage'],
  ['Issue algorithm rejects unauthorised roles', '6-step pipeline; every denial is audited', KeyRound, '/security', 'audit.view'],
  ['KPI dashboard & monthly reports', '6 live KPIs, charts, PDF/CSV usage & compliance reports', FileBarChart2, '/', 'dashboard.view'],
  ['Less wastage through FEFO', 'FEFO vs FIFO simulation shows money saved', Leaf, '/', 'dashboard.view'],
  ['Scheduled e-mail / SMS', 'Cron schedules + instant low-stock SMS to pharmacists', BellRing, '/alerts', 'alerts.manage'],
]
const EXTRAS = [['AI assistant', 'Role-aware chat helper with live data on every page', '/about', 'about.view'], ['Patient portal', 'Order for pickup, track status, refill reminders', '/shop', 'shop.use'], ["Doctor's desk", 'e-Prescriptions to a Patient ID with allergy alerts', '/doctor', 'doctor.view'], ['Audit trail', 'Every allowed and denied action is recorded', '/security', 'audit.view']]

const PIPELINE = [
  ['Authenticate', 'Valid, active session (JWT)', Lock],
  ['Authorise role', 'Only pharmacist / admin may issue', ShieldCheck],
  ['Schedule rule', 'H/H1/X need a prescription; H1/X restricted', KeyRound],
  ['Validate stock', 'Enough non-expired units?', Boxes],
  ['FEFO allocate', 'Earliest expiry first, batch by batch', Leaf],
  ['Commit + audit', 'Atomic deduction, log, alerts', CheckCircle2],
]

const STACK = ['React 18', 'Vite 5', 'Tailwind CSS', 'Three.js', 'React Three Fiber', 'Framer Motion', 'Recharts', 'Leaflet', 'Supabase', 'PostgreSQL', 'Row-Level Security', 'Edge Functions (Deno)', 'pg_cron', 'jsPDF', 'html5-qrcode', 'Tesseract.js', 'Transformers.js', 'Florence-2 (on-device AI)', 'MediVault Assistant', 'Claude vision API']

function Connector({ i }) {
  // animated data packets travelling between architecture columns
  return (
    <div className="relative flex shrink-0 items-center justify-center py-1 lg:w-10 lg:py-0" aria-hidden>
      <div className="h-8 w-px bg-gradient-to-b from-brand-500/10 via-brand-500/50 to-brand-500/10 lg:h-px lg:w-full lg:bg-gradient-to-r" />
      <motion.span className="absolute h-2 w-2 rounded-full bg-brand-400 shadow-[0_0_10px_rgb(var(--brand-400))]"
        animate={{ scale: [0.5, 1.3, 0.5], opacity: [0.2, 1, 0.2] }} transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.35, ease: 'easeInOut' }}
        style={{ left: 'calc(50% - 4px)' }} />
    </div>
  )
}

export default function About() {
  const user = useStore((s) => s.session)
  const nav = useNavigate()
  return (
    <div>
      <PageHeader title={<>About <span className="text-gradient-strong">MediVault</span></>} sub="How the system is built, what each requirement maps to, and the algorithms behind it.">
        <Badge tone="emerald" dot>All 10 requirements implemented</Badge>
      </PageHeader>

      {/* ---------- architecture ---------- */}
      <Card className="overflow-hidden">
        <CardHeader title="System architecture" sub="Cloud-native, three tiers, security enforced at every layer" icon={Workflow} />
        <div className="flex flex-col items-stretch p-5 lg:flex-row">
          {ARCH.map((col, i) => (
            <div key={col.title} className="contents">
              <motion.div className="flex-1 rounded-2xl border border-slate-200 bg-white/60 p-4 dark:border-white/10 dark:bg-white/[.03]"
                initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.5, delay: i * 0.12, ease: EASE }}>
                <div className="flex items-center gap-3">
                  <div className={cx('grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br text-white shadow-lg', col.tone)}><col.icon size={19} /></div>
                  <div className="font-semibold">{col.title}</div>
                </div>
                <ul className="mt-3 space-y-1.5">{col.items.map((it) => <li key={it} className="flex items-center gap-2 text-sm muted"><span className="h-1.5 w-1.5 rounded-full bg-brand-500" />{it}</li>)}</ul>
              </motion.div>
              {i < ARCH.length - 1 && <Connector i={i} />}
            </div>
          ))}
        </div>
        <div className="grid gap-3 border-t border-slate-100 p-5 text-sm sm:grid-cols-3 dark:border-white/5">
          {[[Radio, 'Realtime', 'Stock changes are pushed to every open screen'], [Lock, 'Defence in depth', 'Permissions checked in UI, router and PostgreSQL RLS'], [Cpu, 'Offline-first demo', 'Runs fully in the browser when no cloud keys are set']].map(([I, t, d]) => (
            <div key={t} className="flex gap-3"><I size={18} className="mt-0.5 shrink-0 text-brand-500" /><div><div className="font-semibold">{t}</div><div className="text-xs muted">{d}</div></div></div>
          ))}
        </div>
      </Card>

      {/* ---------- requirements ---------- */}
      <Card className="mt-4">
        <CardHeader title="Requirement coverage" sub="Each project requirement and where to see it working" icon={CheckCircle2} />
        <motion.div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" variants={stagger(0.04)} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.1 }}>
          {REQS.map(([t, d, I, to, perm], i) => (
            <motion.div key={t} variants={rise} className="group flex flex-col rounded-xl border border-slate-200 p-4 transition-colors hover:border-brand-500/40 dark:border-white/10">
              <div className="flex items-center justify-between">
                <div className="grid h-9 w-9 place-items-center rounded-lg bg-brand-500/10 text-brand-600 dark:text-brand-400"><I size={17} /></div>
                <span className="font-display text-xl font-bold text-slate-200 dark:text-white/10">{String(i + 1).padStart(2, '0')}</span>
              </div>
              <div className="mt-3 text-sm font-semibold leading-snug">{t}</div>
              <div className="mt-1 flex-1 text-xs muted">{d}</div>
              {can(user, perm) && <button onClick={() => nav(to)} className="mt-3 flex items-center gap-1 self-start text-xs font-semibold text-brand-600 transition-transform group-hover:translate-x-0.5 dark:text-brand-400" aria-label={`Open ${t}`}>Open <ArrowRight size={13} /></button>}
            </motion.div>
          ))}
        </motion.div>
        <div className="border-t border-slate-100 p-5 dark:border-white/5">
          <div className="label">Beyond the brief</div>
          <div className="flex flex-wrap gap-2">{EXTRAS.map(([t, d, to, perm]) => (
            <button key={t} disabled={!can(user, perm)} onClick={() => nav(to)} className="flex items-center gap-2 rounded-xl bg-accent-500/10 px-3 py-2 text-left text-xs transition hover:bg-accent-500/15 disabled:cursor-default disabled:hover:bg-accent-500/10">
              <Sparkles size={14} className="text-accent-500" /><span><b className="text-slate-800 dark:text-slate-100">{t}</b> <span className="muted">· {d}</span></span>
            </button>))}</div>
        </div>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title="Inventory issue algorithm" sub="Runs for every dispatch — client and database" icon={KeyRound} />
            <div className="relative p-5">
              <div className="absolute bottom-8 left-[38px] top-8 w-px bg-gradient-to-b from-brand-500/60 to-accent-500/40" aria-hidden />
              <motion.ol className="space-y-3" variants={stagger(0.1)} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.1 }}>
                {PIPELINE.map(([t, d, I], i) => (
                  <motion.li key={t} variants={rise} className="relative flex items-center gap-3">
                    <div className="z-10 grid h-9 w-9 shrink-0 place-items-center rounded-full border border-brand-500/30 bg-white text-brand-600 dark:bg-ink-900 dark:text-brand-400"><I size={16} /></div>
                    <div><div className="text-sm font-semibold">{i + 1}. {t}</div><div className="text-xs muted">{d}</div></div>
                  </motion.li>
                ))}
              </motion.ol>
              <div className="mt-4 rounded-xl bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">Any failed step stops the dispatch, rolls back, and writes a <b>DENIED</b> entry to the audit trail.</div>
            </div>
          </Card>
          <Card>
            <CardHeader title="Tech stack" icon={Zap} />
            <div className="flex flex-wrap gap-1.5 p-5">{STACK.map((t) => <span key={t} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium dark:border-white/10">{t}</span>)}</div>
            <div className="grid grid-cols-3 gap-2 border-t border-slate-100 p-5 text-center text-xs dark:border-white/5">
              {[[Mail, 'E-mail', 'Resend'], [MessageSquare, 'SMS', 'Twilio'], [Map, 'Maps', 'OSM'], [Brain, 'AI', 'Florence-2'], [Database, 'DB', 'Postgres'], [ShieldCheck, 'Auth', 'JWT']].map(([I, a, b]) => (
                <div key={a} className="rounded-xl bg-slate-50 p-2 dark:bg-white/[.03]"><I size={16} className="mx-auto text-brand-500" /><div className="mt-1 font-semibold">{a}</div><div className="muted">{b}</div></div>
              ))}
            </div>
          </Card>
      </div>
    </div>
  )
}
