import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'

/** "Install app" button, shown only when the browser says MediVault can be installed. */
export default function InstallButton() {
  const [ready, setReady] = useState(!!window.__installPrompt)
  useEffect(() => { const on = () => setReady(!!window.__installPrompt); window.addEventListener('mv:installable', on); return () => window.removeEventListener('mv:installable', on) }, [])
  if (!ready) return null
  const install = async () => { const p = window.__installPrompt; if (!p) return; p.prompt(); await p.userChoice.catch(() => {}); window.__installPrompt = null; setReady(false) }
  return (
    <button onClick={install} title="Install MediVault as an app" className="hidden items-center gap-1.5 rounded-full bg-brand-500/15 px-3 py-1.5 text-xs font-semibold text-brand-600 transition hover:bg-brand-500/25 dark:text-brand-300 sm:flex">
      <Download size={14} /> Install app
    </button>
  )
}
