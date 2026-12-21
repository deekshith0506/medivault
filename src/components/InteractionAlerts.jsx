import { ShieldAlert, AlertTriangle, Info } from 'lucide-react'
import { SEVERITY } from '../lib/interactions.js'
import { cx } from './ui.jsx'

const STYLE = {
  severe: 'border-rose-500/50 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  major: 'border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-300',
  moderate: 'border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-300',
  minor: 'border-slate-300 bg-slate-500/5 text-slate-700 dark:border-white/10 dark:text-slate-300',
}
const ICON = { severe: ShieldAlert, major: AlertTriangle, moderate: AlertTriangle, minor: Info }

/** Drug–drug interaction warnings. `patientMode` shows simpler advice for patients. */
export default function InteractionAlerts({ warnings, patientMode = false, className }) {
  if (!warnings?.length) return null
  return (
    <div className={cx('space-y-2', className)} role="alert">
      {warnings.map((w) => { const I = ICON[w.severity]; return (
        <div key={w.a.id + w.b.id} className={cx('rounded-xl border p-3 text-sm', STYLE[w.severity])}>
          <div className="flex items-start gap-2">
            <I size={16} className="mt-0.5 shrink-0" />
            <div className="min-w-0">
              <div className="font-semibold">
                {SEVERITY[w.severity].label} interaction: {w.a.name}{w.a.current ? ' (current Rx)' : ''} + {w.b.name}{w.b.current ? ' (current Rx)' : ''}
              </div>
              <div className="mt-0.5 opacity-90">{w.risk}</div>
              <div className="mt-1 text-xs font-medium">{patientMode ? 'Please check with the pharmacist before taking these together.' : `What to do: ${w.advice}`}</div>
            </div>
          </div>
        </div>) })}
    </div>
  )
}
