// Branded intro shown once per browser session (skipped with reduced motion).
import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Pill } from 'lucide-react'
import { EASE } from './motion.jsx'

const KEY = 'medivault:intro-seen'
const shouldShow = () => { try { return !sessionStorage.getItem(KEY) && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches } catch { return false } }

export default function Splash() {
  const [show, setShow] = useState(shouldShow)
  useEffect(() => {
    if (!show) return
    try { sessionStorage.setItem(KEY, '1') } catch {}
    const t = setTimeout(() => setShow(false), 1500)
    return () => clearTimeout(t)
  }, [])
  return (
    <AnimatePresence>
      {show && (
        <motion.div className="fixed inset-0 z-[100] grid place-items-center bg-ink-950" exit={{ clipPath: 'inset(0 0 100% 0)' }} transition={{ duration: 0.7, ease: EASE }} onClick={() => setShow(false)}>
          <div className="absolute inset-0" style={{ background: 'radial-gradient(60% 50% at 50% 45%, rgb(var(--brand-700) / .45), transparent 70%)' }} />
          <div className="relative flex flex-col items-center">
            <motion.div className="relative grid h-20 w-20 place-items-center rounded-3xl bg-gradient-to-br from-brand-400 to-brand-700 shadow-glow"
              initial={{ scale: 0.4, rotate: -30, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}>
              <Pill size={36} className="text-white" />
              <motion.span className="absolute inset-0 rounded-3xl ring-2 ring-brand-300" initial={{ scale: 1, opacity: 0.8 }} animate={{ scale: 1.8, opacity: 0 }} transition={{ duration: 1.1, delay: 0.3, ease: 'easeOut' }} />
            </motion.div>
            <div className="mt-6 overflow-hidden">
              <motion.div className="font-display text-4xl font-extrabold tracking-tight text-white" initial={{ y: '110%' }} animate={{ y: 0 }} transition={{ duration: 0.7, delay: 0.25, ease: EASE }}>MediVault</motion.div>
            </div>
            <motion.div className="mt-2 text-xs font-medium uppercase tracking-[.35em] text-brand-200/80" initial={{ opacity: 0, letterSpacing: '0.6em' }} animate={{ opacity: 1, letterSpacing: '0.35em' }} transition={{ duration: 0.8, delay: 0.5 }}>Smart Pharmacy OS</motion.div>
            <div className="mt-8 h-0.5 w-40 overflow-hidden rounded-full bg-white/10">
              <motion.div className="h-full bg-gradient-to-r from-brand-400 to-accent-400" initial={{ x: '-100%' }} animate={{ x: 0 }} transition={{ duration: 1.2, ease: EASE }} />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
