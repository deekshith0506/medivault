// Inventory Issue Algorithm
// 1) authenticate  2) authorise role (+ controlled-drug rule)  3) validate
// 4) FEFO allocate  5) commit atomically  6) audit (both ALLOWED and DENIED)
import { can } from './rbac.js'
import { allocateFEFO } from './fefo.js'

export class AccessDenied extends Error { constructor(msg) { super(msg); this.code = 'ACCESS_DENIED' } }

export function planIssue({ user, items, rxRef, batches, medicines }) {
  const steps = []
  const deny = (reason) => { steps.push({ ok: false, step: 'authorise', msg: reason }); return { ok: false, code: 'ACCESS_DENIED', reason, steps } }

  if (!user || user.active === false) return deny('Unauthenticated or deactivated account')
  steps.push({ ok: true, step: 'authenticate', msg: `${user.name} (${user.role})` })

  if (!can(user, 'inventory.issue')) return deny(`Role "${user.role}" is not permitted to issue inventory`)

  for (const it of items) {
    const m = medicines.find((x) => x.id === it.medicineId)
    if (!m) return { ok: false, code: 'INVALID', reason: 'Unknown medicine', steps }
    if (m.schedule !== 'OTC' && !rxRef) return deny(`${m.name} is Schedule ${m.schedule} — a prescription reference is mandatory`)
    if ((m.schedule === 'H1' || m.schedule === 'X') && !can(user, 'controlled.issue')) return deny(`Role "${user.role}" cannot dispatch Schedule ${m.schedule} drugs`)
  }
  steps.push({ ok: true, step: 'authorise', msg: 'Role & schedule checks passed' })

  const plan = []
  for (const it of items) {
    const m = medicines.find((x) => x.id === it.medicineId)
    if (!(it.qty > 0) || !Number.isInteger(it.qty)) return { ok: false, code: 'INVALID', reason: `Invalid quantity for ${m.name}`, steps }
    const a = allocateFEFO(batches, it.medicineId, it.qty)
    if (a.shortfall > 0) {
      steps.push({ ok: false, step: 'validate', msg: `${m.name}: short by ${a.shortfall}` })
      return { ok: false, code: 'INSUFFICIENT_STOCK', reason: `Insufficient non-expired stock for ${m.name} (short by ${a.shortfall})`, steps }
    }
    plan.push({ medicine: m, qty: it.qty, ...a })
  }
  steps.push({ ok: true, step: 'validate', msg: 'Stock available' })
  steps.push({ ok: true, step: 'FEFO', msg: plan.map((p) => `${p.medicine.name} ← ${p.allocations.map((a) => `${a.batchNo}×${a.take}`).join(', ')}`).join(' | ') })
  return { ok: true, plan, steps }
}
