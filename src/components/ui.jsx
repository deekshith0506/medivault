import { useEffect, useRef, useState, createContext, useContext, useCallback, useId } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { createPortal } from 'react-dom'
import { useTilt, SPRING, EASE } from './motion.jsx'
import { X, CheckCircle2, AlertTriangle, Info, XCircle } from 'lucide-react'

export const cx = (...a) => a.filter(Boolean).join(' ')

const TONES = {
  emerald: 'bg-emerald-500/10 text-emerald-700 ring-emerald-500/20 dark:text-emerald-300',
  amber: 'bg-amber-500/10 text-amber-700 ring-amber-500/20 dark:text-amber-300',
  orange: 'bg-orange-500/10 text-orange-700 ring-orange-500/25 dark:text-orange-300',
  rose: 'bg-rose-500/10 text-rose-700 ring-rose-500/20 dark:text-rose-300',
  sky: 'bg-sky-500/10 text-sky-700 ring-sky-500/20 dark:text-sky-300',
  violet: 'bg-violet-500/10 text-violet-700 ring-violet-500/20 dark:text-violet-300',
  pink: 'bg-pink-500/10 text-pink-700 ring-pink-500/20 dark:text-pink-300',
  slate: 'bg-slate-500/10 text-slate-600 ring-slate-500/20 dark:text-slate-300',
}
export function Badge({ tone = 'slate', children, dot, className }) {
  return <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset', TONES[tone], className)}>{dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}{children}</span>
}
export const SCHEDULE_TONE = { OTC: 'emerald', H: 'sky', H1: 'amber', X: 'rose' }

export function Card({ className, children, ...p }) { return <div className={cx('card', className)} {...p}>{children}</div> }
export function CardHeader({ title, sub, right, icon: Icon }) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 pt-5">
      <div className="flex items-center gap-3">
        {Icon && <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500/10 text-brand-600 dark:text-brand-400"><Icon size={18} /></div>}
        <div><h3 className="font-semibold text-slate-900 dark:text-white">{title}</h3>{sub && <p className="text-xs muted">{sub}</p>}</div>
      </div>
      {right}
    </div>
  )
}

export function useCountUp(target, ms = 900) {
  const [v, setV] = useState(0)
  const from = useRef(0)
  useEffect(() => {
    const start = performance.now(), a = from.current
    let raf
    const tick = (t) => { const p = Math.min(1, (t - start) / ms); const e = 1 - Math.pow(1 - p, 3); setV(a + (target - a) * e); if (p < 1) raf = requestAnimationFrame(tick); else from.current = target }
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return v
}

export function Kpi({ label, value, format = (v) => Math.round(v).toLocaleString('en-IN'), icon: Icon, tone = 'emerald', hint, trend, delay = 0, onClick }) {
  const v = useCountUp(value)
  const tilt = useTilt(7)
  const ring = { emerald: 'from-emerald-500/20 text-emerald-500', amber: 'from-amber-500/20 text-amber-500', rose: 'from-rose-500/20 text-rose-500', sky: 'from-sky-500/20 text-sky-500', violet: 'from-violet-500/20 text-violet-500' }[tone]
  return (
    <motion.button ref={tilt.ref} onClick={onClick} {...tilt.handlers}
      initial={{ opacity: 0, y: 18, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.55, ease: EASE, delay: delay / 1000 }}
      whileHover={{ y: -4 }} whileTap={{ scale: 0.98 }} style={tilt.style}
      className="card group relative overflow-hidden p-5 text-left will-change-transform hover:shadow-xl hover:shadow-brand-500/5">
      <motion.div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ background: tilt.glare }} />
      <div className={cx('absolute -right-6 -top-6 h-24 w-24 rounded-full bg-gradient-to-br to-transparent blur-xl transition-transform duration-500 group-hover:scale-125', ring)} />
      <div className="relative flex items-center justify-between" style={{ transform: 'translateZ(20px)' }}>
        <span className="text-xs font-medium muted">{label}</span>
        {Icon && <div className={cx('grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br to-transparent', ring)}><Icon size={16} /></div>}
      </div>
      <div className="relative mt-3 font-display text-[28px] font-bold leading-none tracking-tight tabular-nums text-slate-900 dark:text-white">{format(v)}</div>
      <div className="relative mt-2 flex items-center gap-2 text-xs">
        {trend != null && <span className={trend >= 0 ? 'text-emerald-500' : 'text-rose-500'}>{trend >= 0 ? '▲' : '▼'} {Math.abs(trend).toFixed(1)}%</span>}
        {hint && <span className="muted">{hint}</span>}
      </div>
    </motion.button>
  )
}

export function Modal({ open, onClose, title, children, wide }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose?.(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center p-4">
          <motion.div className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
          <motion.div role="dialog" aria-modal="true" className={cx('card relative max-h-[90vh] w-full overflow-auto !bg-white p-6 shadow-2xl dark:!bg-slate-900', wide ? 'max-w-3xl' : 'max-w-lg')}
            initial={{ opacity: 0, scale: 0.94, y: 18 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, y: 10, transition: { duration: 0.15 } }} transition={{ type: 'spring', stiffness: 420, damping: 32 }}>
            <div className="mb-4 flex items-center justify-between"><h3 className="font-display text-lg font-bold">{title}</h3><button className="btn-ghost !p-1.5" onClick={onClose} aria-label="Close"><X size={18} /></button></div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

const ToastCtx = createContext(() => {})
export const useToast = () => useContext(ToastCtx)
export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const push = useCallback((t) => { const id = Math.random(); setItems((x) => [...x, { id, tone: 'success', ...t }]); setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), t.ms || 4200) }, [])
  const I = { success: CheckCircle2, error: XCircle, warn: AlertTriangle, info: Info }
  const C = { success: 'text-emerald-500', error: 'text-rose-500', warn: 'text-amber-500', info: 'text-sky-500' }
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed right-4 top-20 z-[60] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col gap-2">
        <AnimatePresence initial={false}>
          {items.map((t) => { const Ic = I[t.tone]; return (
            <motion.div key={t.id} layout initial={{ opacity: 0, x: 60, scale: 0.95 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: 60, scale: 0.95, transition: { duration: 0.2 } }} transition={SPRING}
              className="card pointer-events-auto relative flex gap-3 overflow-hidden !bg-white p-4 shadow-xl dark:!bg-slate-900">
              <Ic className={C[t.tone]} size={20} />
              <div className="min-w-0"><div className="text-sm font-semibold">{t.title}</div>{t.desc && <div className="mt-0.5 text-xs muted">{t.desc}</div>}</div>
              <motion.div className={cx('absolute bottom-0 left-0 h-0.5 bg-current', C[t.tone])} initial={{ width: '100%' }} animate={{ width: '0%' }} transition={{ duration: (t.ms || 4200) / 1000, ease: 'linear' }} />
            </motion.div>) })}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  )
}

export function Tabs({ tabs, value, onChange }) {
  const id = useId()
  return (
    <div className="no-scrollbar inline-flex max-w-full overflow-x-auto rounded-xl bg-slate-100 p-1 dark:bg-white/5">
      {tabs.map((t) => (
        <button key={t.value} onClick={() => onChange(t.value)} className={cx('relative flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors', value === t.value ? 'text-slate-900 dark:text-white' : 'muted hover:text-slate-700 dark:hover:text-slate-200')}>
          {value === t.value && <motion.span layoutId={'tab-pill' + id} className="absolute inset-0 rounded-lg bg-white shadow-sm dark:bg-white/10" transition={SPRING} />}
          <span className="relative z-10 flex items-center gap-2">{t.icon && <t.icon size={15} />}{t.label}</span>
        </button>
      ))}
    </div>
  )
}

export function Empty({ icon: Icon, title, sub }) {
  return <div className="grid place-items-center gap-2 py-12 text-center">{Icon && <Icon className="text-slate-400" size={28} />}<div className="font-semibold">{title}</div>{sub && <div className="text-sm muted">{sub}</div>}</div>
}

export function PageHeader({ title, sub, children }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div><motion.h1 className="h-title" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.45, ease: EASE }}>{title}</motion.h1>{sub && <motion.p className="mt-1 text-sm muted" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.12, duration: 0.4 }}>{sub}</motion.p>}</div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

export function Progress({ value, tone = 'brand' }) {
  const c = { brand: 'from-brand-400 to-brand-600', amber: 'from-amber-400 to-amber-600', rose: 'from-rose-400 to-rose-600' }[tone]
  return <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10"><motion.div className={cx('h-full rounded-full bg-gradient-to-r', c)} initial={{ width: 0 }} animate={{ width: Math.min(100, Math.max(0, value)) + '%' }} transition={{ duration: 0.9, ease: EASE }} /></div>
}
