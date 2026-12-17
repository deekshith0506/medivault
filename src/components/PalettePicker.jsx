// Palette switcher: animated popover with live swatches. Choice is saved in the browser.
import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Palette, Check } from 'lucide-react'
import { useStore, setPalette } from '../lib/store.js'
import { PALETTES } from '../lib/palettes.js'
import { SPRING } from './motion.jsx'
import { cx } from './ui.jsx'

const Swatch = ({ p, size = 'h-9 w-9' }) => (
  <span className={cx('relative grid shrink-0 place-items-center overflow-hidden rounded-xl shadow-inner', size)} style={{ background: `linear-gradient(135deg, ${p.brand[400]}, ${p.brand[600]} 55%, ${p.accent[500]})` }}>
    <span className="absolute inset-0 bg-[radial-gradient(circle_at_30%_25%,rgba(255,255,255,.55),transparent_45%)]" />
  </span>
)

export default function PalettePicker({ placement = 'down', className }) {
  const current = useStore((s) => s.palette)
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const esc = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc) }
  }, [open])
  const p = PALETTES[current] || PALETTES.teal
  return (
    <div ref={ref} className={cx('relative', className)}>
      <button type="button" onClick={() => setOpen((v) => !v)} className="btn-ghost !p-2" title="Colour palette" aria-label="Colour palette" aria-expanded={open}>
        <Palette size={18} />
        <span className="absolute bottom-1.5 right-1.5 h-2 w-2 rounded-full ring-2 ring-white dark:ring-ink-950" style={{ background: p.brand[500] }} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div role="menu" className={cx('card absolute right-0 z-50 w-72 !bg-white p-2 shadow-2xl dark:!bg-ink-900', placement === 'up' ? 'bottom-12 origin-bottom-right' : 'top-12 origin-top-right')}
            initial={{ opacity: 0, scale: 0.92, y: placement === 'up' ? 6 : -6 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.12 } }} transition={SPRING}>
            <div className="px-3 pb-2 pt-1.5 text-xs font-semibold uppercase tracking-wider muted">Colour palette</div>
            {Object.entries(PALETTES).map(([key, pal]) => (
              <button key={key} role="menuitemradio" aria-checked={current === key} onClick={() => setPalette(key)} className="relative flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left">
                {current === key && <motion.span layoutId="palette-active" className="absolute inset-0 rounded-xl bg-slate-100 dark:bg-white/[.06]" transition={SPRING} />}
                <Swatch p={pal} />
                <span className="relative min-w-0 flex-1"><span className="block text-sm font-semibold">{pal.label}</span><span className="block truncate text-xs muted">{pal.note}</span></span>
                <span className="relative flex gap-1">{[pal.brand[300], pal.brand[500], pal.brand[700], pal.accent[500]].map((c) => <span key={c} className="h-3 w-3 rounded-full" style={{ background: c }} />)}</span>
                {current === key && <Check size={15} className="relative text-brand-500" />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
