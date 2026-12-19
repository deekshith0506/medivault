import { useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, useOutlet, useNavigate, useLocation } from 'react-router-dom'
import { flushSync } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { pageVariants, RouteProgress, SPRING, EASE } from './motion.jsx'
import { LayoutDashboard, Pill, ScanLine, MapPin, FileBarChart2, BellRing, ShieldCheck, Users, Stethoscope, Search, Moon, Sun, LogOut, Bell, Command, Menu, Cloud, HardDrive, Boxes, ShoppingBag, FileSignature, Info } from 'lucide-react'
import { useStore, logout, toggleTheme, startLive, getState, takeWelcome } from '../lib/store.js'
import { can } from '../lib/rbac.js'
import { ROLES } from '../lib/seed.js'
import { CLOUD } from '../lib/cloud.js'
import { ago } from '../lib/analytics.js'
import { cx, Badge, useToast } from './ui.jsx'
import PalettePicker from './PalettePicker.jsx'
import InstallButton from './InstallButton.jsx'
import Assistant from './Assistant.jsx'

export const NAV = [
  { to: '/doctor', label: "Doctor's Desk", icon: FileSignature, perm: 'doctor.view', group: 'Main' },
  { to: '/shop', label: 'My Pharmacy', icon: ShoppingBag, perm: 'shop.use', group: 'Main' },
  { to: '/', label: 'Overview', icon: LayoutDashboard, perm: 'dashboard.view', group: 'Main' },
  { to: '/pharmacist', label: 'Pharmacist Console', icon: Stethoscope, perm: 'pharmacist.view', group: 'Main' },
  { to: '/inventory', label: 'Inventory · FEFO', icon: Boxes, perm: 'inventory.view', group: 'Main' },
  { to: '/scan', label: 'Scan & Dispatch', icon: ScanLine, perm: 'scan.use', group: 'Main' },
  { to: '/network', label: 'Nearby Pharmacies', icon: MapPin, perm: 'network.view', group: 'Main' },
  { to: '/reports', label: 'Reports', icon: FileBarChart2, perm: 'reports.view', group: 'Insights' },
  { to: '/alerts', label: 'Email / SMS Alerts', icon: BellRing, perm: 'alerts.manage', group: 'Insights' },
  { to: '/security', label: 'Security & Backup', icon: ShieldCheck, perm: 'audit.view', group: 'Admin' },
  { to: '/users', label: 'Users & Roles', icon: Users, perm: 'users.manage', group: 'Admin' },
  { to: '/about', label: 'About the project', icon: Info, perm: 'about.view', group: 'Project' },
]
// Theme switch: circular reveal from the click point where the browser supports View Transitions
export function switchTheme(e) {
  const apply = () => { toggleTheme(); document.documentElement.classList.toggle('dark', getState().theme === 'dark') }
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (!document.startViewTransition || reduce) return apply()
  const x = e?.clientX ?? innerWidth - 40, y = e?.clientY ?? 30
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  const t = document.startViewTransition(() => flushSync(apply))
  t.ready.then(() => document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] }, { duration: 600, easing: 'cubic-bezier(.22,1,.36,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {})
}

export const homeFor = (u) => (can(u, 'shop.use') ? '/shop' : u?.role === 'doctor' ? '/doctor' : can(u, 'dashboard.view') ? '/' : can(u, 'pharmacist.view') ? '/pharmacist' : '/inventory')

function Palette({ open, onClose }) {
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const nav = useNavigate()
  const user = useStore((s) => s.session)
  const medicines = useStore((s) => s.medicines)
  const items = useMemo(() => {
    const pages = NAV.filter((n) => can(user, n.perm)).map((n) => ({ label: n.label, sub: 'Page', icon: n.icon, go: n.to }))
    const meds = medicines.map((m) => ({ label: m.name, sub: `${m.strength} · ${m.category} · Sch ${m.schedule}`, icon: Pill, go: `${can(user, 'inventory.view') ? '/inventory' : can(user, 'shop.use') ? '/shop' : '/network'}?q=${encodeURIComponent(m.name)}` }))
    const all = [...pages, ...meds]
    return q ? all.filter((x) => (x.label + x.sub).toLowerCase().includes(q.toLowerCase())).slice(0, 9) : pages
  }, [q, user, medicines])
  useEffect(() => { setI(0) }, [q])
  useEffect(() => { if (open) setQ('') }, [open])
  const go = (x) => { nav(x.go); onClose() }
  return (
    <AnimatePresence>{open && (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]" onKeyDown={(e) => { if (e.key === 'ArrowDown') setI((v) => Math.min(items.length - 1, v + 1)); if (e.key === 'ArrowUp') setI((v) => Math.max(0, v - 1)); if (e.key === 'Enter' && items[i]) go(items[i]); if (e.key === 'Escape') onClose() }}>
      <motion.div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      <motion.div className="card relative w-full max-w-xl overflow-hidden !bg-white shadow-2xl dark:!bg-slate-900" initial={{ opacity: 0, y: -16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10, scale: 0.98, transition: { duration: 0.15 } }} transition={SPRING}>
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 dark:border-white/5"><Search size={18} className="text-slate-400" /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search medicines, pages…" className="h-14 w-full bg-transparent outline-none" /><kbd className="rounded border px-1.5 text-[10px] muted dark:border-white/10">ESC</kbd></div>
        <div className="max-h-80 overflow-auto p-2">
          {items.map((x, k) => (
            <button key={x.label + k} onMouseEnter={() => setI(k)} onClick={() => go(x)} className="relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left">
              {k === i && <motion.span layoutId="palette-hl" className="absolute inset-0 rounded-lg bg-brand-500/10" transition={SPRING} />}
              <x.icon size={16} className="relative text-brand-500" /><span className="relative text-sm font-medium">{x.label}</span><span className="relative ml-auto text-xs muted">{x.sub}</span>
            </button>
          ))}
          {!items.length && <div className="p-6 text-center text-sm muted">No results</div>}
        </div>
      </motion.div>
    </div>)}
    </AnimatePresence>
  )
}

export default function Layout() {
  const user = useStore((s) => s.session)
  const theme = useStore((s) => s.theme)
  const feed = useStore((s) => s.feed)
  const outbox = useStore((s) => s.outbox)
  const [pal, setPal] = useState(false)
  const [bell, setBell] = useState(false)
  const [mobile, setMobile] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const signOut = () => { setLeaving(true); setTimeout(logout, 320) }
  const loc = useLocation()
  const outlet = useOutlet()
  const toast = useToast()
  // tell the admin when doctors/pharmacists are waiting for verification (once per session)
  const pendingCount = useStore((st) => (st.session?.role === 'admin' ? st.users.filter((x) => x.verification === 'pending').length : 0))
  const pendingNoted = useRef(false)
  useEffect(() => { if (pendingCount && !pendingNoted.current) { pendingNoted.current = true; setTimeout(() => toast({ tone: 'warn', title: `${pendingCount} registration${pendingCount > 1 ? 's' : ''} awaiting verification`, desc: 'Open Users & Roles to verify and approve doctors / pharmacists.', ms: 7000 }), 2400) } }, [pendingCount])
  useEffect(() => { startLive(); if (takeWelcome() && user) setTimeout(() => toast({ tone: 'info', title: `Welcome, ${user.name.split(' ')[0]} 👋`, desc: `Signed in as ${(ROLES[user.role] || {}).label || user.role} · your workspace is ready` }), 650) }, [])
  useEffect(() => { setMobile(false); setBell(false) }, [loc.pathname])
  useEffect(() => { const k = (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPal((v) => !v) } }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [])
  if (!user) return null
  const groups = ['Main', 'Insights', 'Admin', 'Project']
  const role = ROLES[user.role] || { label: user.role, color: 'slate' }

  const side = (layoutKey) => (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-5 py-5">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-700 shadow-glow"><Pill size={18} className="text-white" /></div>
        <div><div className="font-display text-[17px] font-extrabold tracking-tight text-slate-900 dark:text-white">MediVault</div><div className="text-[10px] font-medium uppercase tracking-widest muted">Smart Pharmacy OS</div></div>
      </div>
      <nav className="flex-1 space-y-5 overflow-auto px-3 py-2">
        {groups.map((g) => { const items = NAV.filter((n) => n.group === g && can(user, n.perm)); if (!items.length) return null; return (
          <div key={g}>
            <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-slate-400">{g}</div>
            {items.map((n) => (
              <NavLink key={n.to} to={n.to} end className={({ isActive }) => cx('group relative mb-0.5 flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors', isActive ? 'text-brand-700 dark:text-brand-300' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-200')}>
                {({ isActive }) => (<>
                  {isActive && <motion.span layoutId={'nav-active-' + layoutKey} className="absolute inset-0 rounded-xl bg-brand-500/10 ring-1 ring-inset ring-brand-500/15" transition={SPRING} />}
                  {isActive && <motion.span layoutId={'nav-bar-' + layoutKey} className="absolute -left-3 h-5 w-1 rounded-r-full bg-brand-500 shadow-[0_0_10px_rgba(16,185,140,.8)]" transition={SPRING} />}
                  <n.icon size={17} className="relative transition-transform duration-300 group-hover:scale-110" /><span className="relative">{n.label}</span>
                </>)}
              </NavLink>
            ))}
          </div>) })}
      </nav>
      <div className="m-3 rounded-xl border border-slate-200 p-3 text-xs dark:border-white/10">
        <div className="flex items-center gap-2 font-semibold">{CLOUD ? <Cloud size={14} className="text-brand-500" /> : <HardDrive size={14} className="text-amber-500" />}{CLOUD ? 'Cloud DB connected' : 'Demo mode'}</div>
        <div className="mt-1 muted">{CLOUD ? 'Supabase · realtime on' : 'Add Supabase keys in .env to go live'}</div>
      </div>
    </div>
  )

  return (
    <>
      <motion.div className="mesh min-h-screen bg-slate-50 dark:bg-ink-950" animate={leaving ? { opacity: 0, scale: 0.985, filter: 'blur(6px)' } : { opacity: 1, scale: 1, filter: 'blur(0px)', transitionEnd: { filter: 'none', transform: 'none' } }} transition={{ duration: 0.3, ease: 'easeIn' }}>
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200/80 bg-white/70 backdrop-blur-xl lg:block dark:border-white/[.06] dark:bg-ink-900/70">{side('d')}</aside>
        <AnimatePresence>{mobile && <div className="fixed inset-0 z-40 lg:hidden"><motion.div className="absolute inset-0 bg-black/50" onClick={() => setMobile(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} /><motion.aside className="relative h-full w-64 bg-white dark:bg-slate-950" initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={SPRING}>{side('m')}</motion.aside></div>}</AnimatePresence>
        <div className="lg:pl-64">
          <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200/70 bg-white/60 px-4 backdrop-blur-xl lg:px-8 dark:border-white/[.06] dark:bg-ink-950/60">
            <button className="btn-ghost !p-2 lg:hidden" onClick={() => setMobile(true)}><Menu size={18} /></button>
            <button onClick={() => setPal(true)} aria-label="Search" className="flex h-10 w-10 shrink-0 items-center justify-center gap-2.5 rounded-xl border sm:w-full sm:max-w-md sm:justify-start border-slate-200 bg-white/70 px-3 text-sm text-slate-400 transition hover:border-brand-500/50 dark:border-white/10 dark:bg-white/[.03]">
              <Search size={16} /><span className="hidden sm:inline">Search medicines, batches, pages…</span><kbd className="ml-auto hidden items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] sm:flex dark:border-white/10"><Command size={10} />K</kbd>
            </button>
            <div className="ml-auto flex items-center gap-0.5 sm:gap-1.5">
              <div className="mr-2 hidden items-center gap-2 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-600 md:flex dark:text-emerald-400"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ring rounded-full bg-emerald-500" /><span className="relative h-2 w-2 rounded-full bg-emerald-500" /></span>LIVE</div>
              <InstallButton />
              <PalettePicker />
              <button className="btn-ghost relative !p-2" onClick={switchTheme} title="Toggle theme" aria-label="Toggle dark mode"><AnimatePresence mode="wait" initial={false}><motion.span key={theme} className="block" initial={{ rotate: -90, scale: 0.5, opacity: 0 }} animate={{ rotate: 0, scale: 1, opacity: 1 }} exit={{ rotate: 90, scale: 0.5, opacity: 0 }} transition={{ duration: 0.25 }}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</motion.span></AnimatePresence></button>
              <div className="relative">
                <button className="btn-ghost relative !p-2" onClick={() => setBell((v) => !v)}><Bell size={18} />{outbox.length > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-950" />}</button>
                <AnimatePresence>{bell && (
                  <motion.div className="card absolute right-0 top-12 w-80 origin-top-right !bg-white p-2 shadow-2xl dark:!bg-slate-900" initial={{ opacity: 0, scale: 0.92, y: -6 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: -4, transition: { duration: 0.12 } }} transition={SPRING}>
                    <div className="px-3 py-2 text-xs font-semibold uppercase tracking-wider muted">Live activity</div>
                    <div className="max-h-80 overflow-auto">
                      {[...outbox.slice(0, 4).map((o) => ({ id: o.id, text: `${o.channel.toUpperCase()}: ${o.subject}`, at: o.at, kind: 'msg' })), ...feed.slice(0, 8)].map((f) => (
                        <div key={f.id} className="flex gap-2 rounded-lg px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-white/5"><span className={cx('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', f.kind === 'denied' ? 'bg-rose-500' : f.kind === 'msg' ? 'bg-sky-500' : 'bg-emerald-500')} /><div className="min-w-0"><div className="truncate">{f.text}</div><div className="text-[11px] muted">{ago(f.at)}</div></div></div>
                      ))}
                      {!feed.length && !outbox.length && <div className="p-4 text-center text-sm muted">Waiting for events…</div>}
                    </div>
                  </motion.div>
                )}</AnimatePresence>
              </div>
              <div className="ml-1 flex items-center gap-2 border-l border-slate-200 pl-2 sm:ml-2 sm:gap-3 sm:pl-3 dark:border-white/10">
                <div className="hidden h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-brand-400 to-accent-500 text-sm font-bold text-white sm:grid">{user.name.split(' ').map((x) => x[0]).slice(0, 2).join('')}</div>
                <div className="hidden leading-tight md:block"><div className="text-sm font-semibold">{user.name}</div><Badge tone={role.color === 'emerald' ? 'emerald' : role.color}>{role.label}</Badge></div>
                <button className="btn-ghost !p-2" onClick={signOut} title="Sign out"><LogOut size={17} /></button>
              </div>
            </div>
          </header>
          <RouteProgress routeKey={loc.pathname} />
          <main className="mx-auto max-w-[1500px] p-4 lg:p-8">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={loc.pathname} variants={pageVariants} initial="initial" animate="enter" exit="exit">{outlet}</motion.div>
            </AnimatePresence>
          </main>
        </div>
        <Palette open={pal} onClose={() => setPal(false)} />
        <Assistant />
      </motion.div>
    </>
  )
}
