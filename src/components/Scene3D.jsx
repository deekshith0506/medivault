// Safe wrapper for the Three.js scene: lazy-loads it, fades it in, and skips it
// entirely when WebGL is unavailable or the user prefers reduced motion.
import { lazy, Suspense, useState } from 'react'
import { motion } from 'framer-motion'
import { useStore } from '../lib/store.js'
import { getPalette } from '../lib/palettes.js'

const PillScene = lazy(() => import('./PillScene.jsx'))

function canRun3D() {
  if (typeof window === 'undefined') return false
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false
  if ((navigator.hardwareConcurrency || 4) < 2) return false
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { return false }
}
const OK = canRun3D()

export default function Scene3D({ className, ...props }) {
  const [ready, setReady] = useState(false)
  const palette = getPalette(useStore((s) => s.palette))
  if (!OK) return null
  return (
    <motion.div className={className} initial={{ opacity: 0 }} animate={{ opacity: ready ? 1 : 0 }} transition={{ duration: 1.2, ease: 'easeOut' }} data-scene3d>
      <Suspense fallback={null}><PillScene palette={palette} {...props} onReady={() => setReady(true)} /></Suspense>
    </motion.div>
  )
}
