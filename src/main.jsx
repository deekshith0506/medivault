import React from 'react'
import ReactDOM from 'react-dom/client'
import 'leaflet/dist/leaflet.css'
import './index.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { getState } from './lib/store.js'
import { applyPalette } from './lib/palettes.js'

applyPalette(getState().palette)

// cursor spotlight for .card elements (see index.css)
let raf = 0
window.addEventListener('pointermove', (e) => {
  if (raf) return
  raf = requestAnimationFrame(() => {
    raf = 0
    const card = e.target instanceof Element && e.target.closest('.card')
    if (!card) return
    const r = card.getBoundingClientRect()
    card.style.setProperty('--mx', `${e.clientX - r.left}px`)
    card.style.setProperty('--my', `${e.clientY - r.top}px`)
  })
}, { passive: true })
document.documentElement.classList.toggle('dark', getState().theme === 'dark')
ReactDOM.createRoot(document.getElementById('root')).render(<ErrorBoundary><App /></ErrorBoundary>)
