import { useStore, set, logAllowed } from '../lib/store.js'
import { ROLES } from '../lib/seed.js'
import { Card, Badge, PageHeader, useToast } from '../components/ui.jsx'

export default function UsersPage() {
  const s = useStore()
  const toast = useToast()
  const update = (id, patch, msg) => { set({ users: s.users.map((u) => (u.id === id ? { ...u, ...patch } : u)) }); logAllowed('users.update', msg); toast({ title: 'User updated', desc: msg }) }
  return (
    <div>
      <PageHeader title="Users & Roles" sub="Assign one role per user. Changes take effect on next sign-in and are audited." />
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[720px]"><thead><tr><th className="th">User</th><th className="th">Contact</th><th className="th">Role</th><th className="th">Status</th></tr></thead>
          <tbody>{s.users.map((u) => (
            <tr key={u.id} className="tr">
              <td className="td"><div className="flex items-center gap-3"><div className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-brand-400 to-accent-500 text-xs font-bold text-white">{u.name.split(' ').map((x) => x[0]).slice(0, 2).join('')}</div><div><div className="font-semibold">{u.name}</div>{u.id === s.session.id && <Badge tone="sky">you</Badge>}</div></div></td>
              <td className="td text-sm">{u.pid && <code className="mr-1 rounded bg-slate-100 px-1.5 text-xs font-bold dark:bg-white/10">{u.pid}</code>}{u.email}<div className="text-xs muted">{u.phone}</div></td>
              <td className="td"><select disabled={u.id === s.session.id} className="input !w-44" value={u.role} onChange={(e) => update(u.id, { role: e.target.value }, `${u.name} → ${ROLES[e.target.value].label}`)}>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></td>
              <td className="td"><button disabled={u.id === s.session.id} onClick={() => update(u.id, { active: !u.active }, `${u.name} ${u.active ? 'deactivated' : 'activated'}`)}><Badge tone={u.active ? 'emerald' : 'rose'} dot>{u.active ? 'Active' : 'Disabled'}</Badge></button></td>
            </tr>))}</tbody></table>
      </Card>
    </div>
  )
}
