// Colour system. Every palette has a full 50–950 scale for the brand colour and
// a second accent colour. They are applied as CSS variables (rgb triplets) so
// Tailwind classes like bg-brand-500/20 keep working, and exposed as hex for
// places that need real colour values (charts, map, 3D scene).
const SCALE = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]
const s = (...hex) => Object.fromEntries(SCALE.map((k, i) => [k, hex[i]]))

const teal = s('#f0fdfa', '#ccfbf1', '#99f6e4', '#5eead4', '#2dd4bf', '#14b8a6', '#0d9488', '#0f766e', '#115e59', '#134e4a', '#042f2e')
const indigo = s('#eef2ff', '#e0e7ff', '#c7d2fe', '#a5b4fc', '#818cf8', '#6366f1', '#4f46e5', '#4338ca', '#3730a3', '#312e81', '#1e1b4b')
const mint = s('#ecfdf7', '#d1faec', '#a7f3da', '#6ee7c3', '#34d3a6', '#10b98c', '#059673', '#047860', '#065f4d', '#064e41', '#022c25')
const blue = s('#eff6ff', '#dbeafe', '#bfdbfe', '#93c5fd', '#60a5fa', '#3b82f6', '#2563eb', '#1d4ed8', '#1e40af', '#1e3a8a', '#172554')
const cyan = s('#ecfeff', '#cffafe', '#a5f3fc', '#67e8f9', '#22d3ee', '#06b6d4', '#0891b2', '#0e7490', '#155e75', '#164e63', '#083344')
const violet = s('#f5f3ff', '#ede9fe', '#ddd6fe', '#c4b5fd', '#a78bfa', '#8b5cf6', '#7c3aed', '#6d28d9', '#5b21b6', '#4c1d95', '#2e1065')
const pink = s('#fdf2f8', '#fce7f3', '#fbcfe8', '#f9a8d4', '#f472b6', '#ec4899', '#db2777', '#be185d', '#9d174d', '#831843', '#500724')

export const PALETTES = {
  teal: { label: 'Clinical Teal', note: 'Calm, trustworthy, hospital-grade', brand: teal, accent: indigo },
  mint: { label: 'Fresh Mint', note: 'The original MediVault green', brand: mint, accent: indigo },
  ocean: { label: 'Ocean Blue', note: 'Corporate and crisp', brand: blue, accent: cyan },
  royal: { label: 'Royal Violet', note: 'Bold and modern', brand: violet, accent: pink },
}
export const DEFAULT_PALETTE = 'teal'
export const getPalette = (name) => PALETTES[name] || PALETTES[DEFAULT_PALETTE]

const triplet = (hex) => { const n = parseInt(hex.slice(1), 16); return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}` }

/** Write the palette into CSS variables on <html>. */
export function applyPalette(name) {
  const p = getPalette(name), root = document.documentElement.style
  for (const k of SCALE) { root.setProperty(`--brand-${k}`, triplet(p.brand[k])); root.setProperty(`--accent-${k}`, triplet(p.accent[k])) }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', p.brand[600])
}
