// Shared motion primitives: page transitions, route progress bar, stagger, tilt.
import { useRef } from 'react'
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion'

export const EASE = [0.22, 1, 0.36, 1]
export const SPRING = { type: 'spring', stiffness: 520, damping: 40, mass: 0.8 }

export const pageVariants = {
  initial: { opacity: 0, y: 14, filter: 'blur(6px)' },
  enter: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.42, ease: EASE }, transitionEnd: { filter: 'none', transform: 'none' } },
  exit: { opacity: 0, y: -8, filter: 'blur(4px)', transition: { duration: 0.18, ease: 'easeIn' } },
}

/** Thin gradient bar that sweeps across the top on every navigation. */
export function RouteProgress({ routeKey }) {
  return (
    <motion.div key={routeKey} className="pointer-events-none fixed inset-x-0 top-0 z-[70] h-[3px] origin-left bg-gradient-to-r from-brand-400 via-cyan-400 to-accent-500 shadow-[0_0_12px_rgba(16,185,140,.7)]"
      initial={{ scaleX: 0, opacity: 1 }} animate={{ scaleX: 1, opacity: [1, 1, 0] }} transition={{ scaleX: { duration: 0.55, ease: EASE }, opacity: { duration: 0.9, times: [0, 0.7, 1] } }} />
  )
}

export const stagger = (delay = 0.05) => ({ hidden: {}, show: { transition: { staggerChildren: delay } } })
export const rise = { hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } } }

/** Pointer-driven 3D tilt with a soft moving glare. */
export function useTilt(max = 8) {
  const ref = useRef(null)
  const mx = useMotionValue(0.5), my = useMotionValue(0.5)
  const sx = useSpring(mx, { stiffness: 250, damping: 22 }), sy = useSpring(my, { stiffness: 250, damping: 22 })
  const rotateX = useTransform(sy, [0, 1], [max, -max])
  const rotateY = useTransform(sx, [0, 1], [-max, max])
  const glare = useTransform([sx, sy], ([x, y]) => `radial-gradient(260px circle at ${x * 100}% ${y * 100}%, rgba(255,255,255,.14), transparent 60%)`)
  const onMouseMove = (e) => { const r = ref.current.getBoundingClientRect(); mx.set((e.clientX - r.left) / r.width); my.set((e.clientY - r.top) / r.height) }
  const onMouseLeave = () => { mx.set(0.5); my.set(0.5) }
  return { ref, style: { rotateX, rotateY, transformPerspective: 900 }, glare, handlers: { onMouseMove, onMouseLeave } }
}
