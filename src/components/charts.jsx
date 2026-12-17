import { useStore } from '../lib/store.js'
import { getPalette } from '../lib/palettes.js'

/** Hex colours of the active palette, for libraries that need real colour values. */
export function usePalette() {
  const p = getPalette(useStore((s) => s.palette))
  return { brand: p.brand[500], brandSoft: p.brand[400], brandDeep: p.brand[700], accent: p.accent[500], accentSoft: p.accent[400], raw: p }
}
export function useSeries() {
  const c = usePalette()
  return [c.brand, c.accent, '#f59e0b', '#0ea5e9', '#ec4899', '#8b5cf6', '#14b8a6', '#f97316', '#64748b']
}
export function useChartTheme() {
  const dark = useStore((s) => s.theme) === 'dark'
  return {
    grid: dark ? 'rgba(255,255,255,.06)' : 'rgba(15,23,42,.06)',
    axis: dark ? '#64748b' : '#94a3b8',
    tooltip: { contentStyle: { background: dark ? '#0b1224' : '#fff', border: '1px solid ' + (dark ? 'rgba(255,255,255,.1)' : '#e2e8f0'), borderRadius: 12, fontSize: 12, boxShadow: '0 10px 30px -10px rgba(0,0,0,.3)' }, labelStyle: { color: dark ? '#e2e8f0' : '#0f172a', fontWeight: 600 }, cursor: { fill: dark ? 'rgba(255,255,255,.03)' : 'rgba(15,23,42,.03)' } },
  }
}
