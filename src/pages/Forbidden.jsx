import { ShieldX } from 'lucide-react'
import { useEffect } from 'react'
import { logDenied, useStore } from '../lib/store.js'
import { PERM_LABELS, PERMISSIONS } from '../lib/rbac.js'
import { ROLES } from '../lib/seed.js'
export default function Forbidden({ perm }) {
  const user = useStore((s) => s.session)
  useEffect(() => { logDenied('route.' + perm, 'Blocked page access') }, [perm])
  return (
    <div className="card mx-auto mt-16 max-w-md p-10 text-center">
      <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-rose-500/10 text-rose-500"><ShieldX size={28} /></div>
      <h2 className="mt-4 font-display text-xl font-bold">Access denied</h2>
      <p className="mt-2 text-sm muted">Your role <b>{ROLES[user.role]?.label || user.role}</b> lacks permission <code className="rounded bg-slate-100 px-1 dark:bg-white/10">{perm}</code> ({PERM_LABELS[perm]}). Allowed: {PERMISSIONS[perm].map((r) => ROLES[r].label).join(', ')}. This attempt was written to the audit log.</p>
    </div>
  )
}
