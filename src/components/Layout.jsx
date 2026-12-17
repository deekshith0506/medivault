import { useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom'
import { LayoutDashboard, Pill, ScanLine, MapPin, FileBarChart2, BellRing, ShieldCheck, Users, Stethoscope, Search, Moon, Sun, LogOut, Bell, Command, Menu, Cloud, HardDrive, Boxes, ShoppingBag, FileSignature } from 'lucide-react'
import { useStore, logout, toggleTheme, startLive } from '../lib/store.js'
import { can } from '../lib/rbac.js'
import { ROLES } from '../lib/seed.js'
import { CLOUD } from '../lib/cloud.js'
import { ago } from '../lib/analytics.js'
import { cx, Badge } from './ui.jsx'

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
]
export const homeFor = (u) => (can(u, 'shop.use') ? '/shop' : u?.role === 'doctor' ? '/doctor' : can(u, 'dashboard.view') ? '/' : can(u, 'pharmacist.view') ? '/pharmacist' : '/inventory')

function Palette({ open, onClose }) {
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const nav = useNavigate()
  const user = useStore((s) => s.session)
  const medicines = useStore((s) => s.medicines)
  const items = useMemo(() => {
    const pages = NAV.filter((n) => can(user, n.perm)).map((n) => ({ label: n.label, sub: 'Page', icon: n.icon, go: n.to }))
    const meds = medicines.map((m) => ({ label: m.name, sub: `${m.strength} · ${m.category} · Sch ${m.schedule}`, icon: Pill, go: `/inventory?q=${encodeURIComponent(m.name)}` }))
    const all = [...pages, ...meds]
    return q ? all.filter((x) => (x.label + x.sub).toLowerCase().includes(q.toLowerCase())).slice(0, 9) : pages
  }, [q, user, medicines])
  useEffect(() => { setI(0) }, [q])
  useEffect(() => { if (open) setQ('') }, [open])
  if (!open) return null
  const go = (x) => { nav(x.go); onClose() }
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]" onKeyDown={(e) => { if (e.key === 'ArrowDown') setI((v) => Math.min(items.length - 1, v + 1)); if (e.key === 'ArrowUp') setI((v) => Math.max(0, v - 1)); if (e.key === 'Enter' && items[i]) go(items[i]); if (e.key === 'Escape') onClose() }}>
      <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={onClose} />
      <div className="card relative w-full max-w-xl animate-fade-up overflow-hidden !bg-white shadow-2xl dark:!bg-slate-900">
        <div className="flex items-center gap-3 border-b border-slate-100 px-4 dark:border-white/5"><Search size={18} className="text-slate-400" /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search medicines, pages…" className="h-14 w-full bg-transparent outline-none" /><kbd className="rounded border px-1.5 text-[10px] muted dark:border-white/10">ESC</kbd></div>
        <div className="max-h-80 overflow-auto p-2">
          {items.map((x, k) => (
            <button key={x.label + k} onMouseEnter={() => setI(k)} onClick={() => go(x)} className={cx('flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left', k === i && 'bg-brand-500/10')}>
              <x.icon size={16} className="text-brand-500" /><span className="text-sm font-medium">{x.label}</span><span className="ml-auto text-xs muted">{x.sub}</span>
            </button>
          ))}
          {!items.length && <div className="p-6 text-center text-sm muted">No results</div>}
        </div>
      </div>
    </div>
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
  const loc = useLocation()
  useEffect(() => { startLive() }, [])
  useEffect(() => { setMobile(false); setBell(false) }, [loc.pathname])
  useEffect(() => { const k = (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPal((v) => !v) } }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [])
  const groups = ['Main', 'Insights', 'Admin']
  const role = ROLES[user.role] || { label: user.role, color: 'slate' }

  const side = (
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
              <NavLink key={n.to} to={n.to} end className={({ isActive }) => cx('group relative mb-0.5 flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition', isActive ? 'bg-brand-500/10 text-brand-700 dark:text-brand-300' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-200')}>
                {({ isActive }) => (<>{isActive && <span className="absolute -left-3 h-5 w-1 rounded-r-full bg-brand-500" />}<n.icon size={17} />{n.label}</>)}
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
      <div className="mesh min-h-screen bg-slate-50 dark:bg-[#070b14]">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200/80 bg-white/70 backdrop-blur-xl lg:block dark:border-white/[.06] dark:bg-[#0a0f1c]/70">{side}</aside>
        {mobile && <div className="fixed inset-0 z-40 lg:hidden"><div className="absolute inset-0 bg-black/50" onClick={() => setMobile(false)} /><aside className="relative h-full w-64 bg-white dark:bg-slate-950">{side}</aside></div>}
        <div className="lg:pl-64">
          <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200/70 bg-white/60 px-4 backdrop-blur-xl lg:px-8 dark:border-white/[.06] dark:bg-[#070b14]/60">
            <button className="btn-ghost !p-2 lg:hidden" onClick={() => setMobile(true)}><Menu size={18} /></button>
            <button onClick={() => setPal(true)} className="flex h-10 w-full max-w-md items-center gap-2.5 rounded-xl border border-slate-200 bg-white/70 px-3 text-sm text-slate-400 transition hover:border-brand-500/50 dark:border-white/10 dark:bg-white/[.03]">
              <Search size={16} /><span className="hidden sm:inline">Search medicines, batches, pages…</span><span className="sm:hidden">Search…</span><kbd className="ml-auto hidden items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] sm:flex dark:border-white/10"><Command size={10} />K</kbd>
            </button>
            <div className="ml-auto flex items-center gap-1.5">
              <div className="mr-2 hidden items-center gap-2 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-600 md:flex dark:text-emerald-400"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ring rounded-full bg-emerald-500" /><span className="relative h-2 w-2 rounded-full bg-emerald-500" /></span>LIVE</div>
              <button className="btn-ghost !p-2" onClick={toggleTheme} title="Toggle theme">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
              <div className="relative">
                <button className="btn-ghost relative !p-2" onClick={() => setBell((v) => !v)}><Bell size={18} />{outbox.length > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-950" />}</button>
                {bell && (
                  <div className="card absolute right-0 top-12 w-80 animate-fade-up !bg-white p-2 shadow-2xl dark:!bg-slate-900">
                    <div className="px-3 py-2 text-xs font-semibold uppercase tracking-wider muted">Live activity</div>
                    <div className="max-h-80 overflow-auto">
                      {[...outbox.slice(0, 4).map((o) => ({ id: o.id, text: `${o.channel.toUpperCase()}: ${o.subject}`, at: o.at, kind: 'msg' })), ...feed.slice(0, 8)].map((f) => (
                        <div key={f.id} className="flex gap-2 rounded-lg px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-white/5"><span className={cx('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', f.kind === 'denied' ? 'bg-rose-500' : f.kind === 'msg' ? 'bg-sky-500' : 'bg-emerald-500')} /><div className="min-w-0"><div className="truncate">{f.text}</div><div className="text-[11px] muted">{ago(f.at)}</div></div></div>
                      ))}
                      {!feed.length && !outbox.length && <div className="p-4 text-center text-sm muted">Waiting for events…</div>}
                    </div>
                  </div>
                )}
              </div>
              <div className="ml-2 flex items-center gap-3 border-l border-slate-200 pl-3 dark:border-white/10">
                <div className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-brand-400 to-indigo-500 text-sm font-bold text-white">{user.name.split(' ').map((x) => x[0]).slice(0, 2).join('')}</div>
                <div className="hidden leading-tight md:block"><div className="text-sm font-semibold">{user.name}</div><Badge tone={role.color === 'emerald' ? 'emerald' : role.color}>{role.label}</Badge></div>
                <button className="btn-ghost !p-2" onClick={logout} title="Sign out"><LogOut size={17} /></button>
              </div>
            </div>
          </header>
          <main className="mx-auto max-w-[1500px] p-4 lg:p-8"><Outlet /></main>
        </div>
        <Palette open={pal} onClose={() => setPal(false)} />
      </div>
    </>
  )
}
