import { Component } from 'react'

export default class ErrorBoundary extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) { return { error } }
  componentDidCatch(error, info) { console.error('MediVault crashed:', error, info) }
  reset = () => {
    try { Object.keys(localStorage).filter((k) => k.startsWith('medivault:v')).forEach((k) => localStorage.removeItem(k)) } catch {}
    window.location.hash = '#/'; window.location.reload()
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#070b14', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif', padding: 24 }}>
        <div style={{ maxWidth: 480, textAlign: 'center' }}>
          <div style={{ fontSize: 44 }}>💊</div>
          <h1 style={{ fontSize: 24, fontWeight: 800, margin: '12px 0 8px' }}>Something went wrong</h1>
          <p style={{ color: '#94a3b8', lineHeight: 1.6 }}>MediVault hit an unexpected error, usually caused by demo data saved by an older version. Resetting the demo data fixes it.</p>
          <button onClick={this.reset} style={{ marginTop: 20, padding: '12px 22px', borderRadius: 12, border: 0, background: '#0d9488', color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer' }}>Reset demo data & reload</button>
          <details style={{ marginTop: 18, color: '#64748b', fontSize: 12, textAlign: 'left' }}><summary style={{ cursor: 'pointer' }}>Technical details</summary><pre style={{ whiteSpace: 'pre-wrap' }}>{String(this.state.error?.stack || this.state.error)}</pre></details>
        </div>
      </div>
    )
  }
}
