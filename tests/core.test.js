// Unit tests for MediVault's core rules: run with `npm test`
import { describe, it, expect } from 'vitest'
import { allocateFEFO, fefoOrder, daysLeft, simulateWastage } from '../src/lib/fefo.js'
import { planIssue } from '../src/lib/issue.js'
import { can, PERMISSIONS } from '../src/lib/rbac.js'
import { USERS, MEDICINES } from '../src/lib/seed.js'
import { answer } from '../src/lib/assistant.js'

const DAY = 86400000, NOW = Date.now()
const exp = (d) => new Date(NOW + d * DAY).toISOString()
const user = (role) => USERS.find((u) => u.role === role)
const byName = (n) => MEDICINES.find((m) => m.name.startsWith(n))
const para = byName('Paracetamol'), amox = byName('Amoxicillin'), alpz = MEDICINES.find((m) => m.schedule === 'X' || m.schedule === 'H1')
const batchesFor = (m) => [
  { id: 'b1', medicineId: m.id, batchNo: 'LATE', qty: 50, expiry: exp(300) },
  { id: 'b2', medicineId: m.id, batchNo: 'SOON', qty: 10, expiry: exp(20) },
  { id: 'b3', medicineId: m.id, batchNo: 'EXPIRED', qty: 99, expiry: exp(-5) },
]

describe('FEFO (First-Expiry-First-Out)', () => {
  it('picks the batch that expires first', () => {
    const a = allocateFEFO(batchesFor(para), para.id, 5)
    expect(a.allocations.map((x) => x.batchNo)).toEqual(['SOON'])
  })
  it('spills over to the next batch when one runs out', () => {
    const a = allocateFEFO(batchesFor(para), para.id, 25)
    expect(a.allocations.map((x) => [x.batchNo, x.take])).toEqual([['SOON', 10], ['LATE', 15]])
    expect(a.shortfall).toBe(0)
  })
  it('never issues expired stock and reports it for disposal', () => {
    const a = allocateFEFO(batchesFor(para), para.id, 100)
    expect(a.allocations.some((x) => x.batchNo === 'EXPIRED')).toBe(false)
    expect(a.shortfall).toBe(40)
    expect(a.blockedExpired.map((b) => b.batchNo)).toEqual(['EXPIRED'])
  })
  it('orders sellable batches by expiry', () => {
    expect(fefoOrder(batchesFor(para)).map((b) => b.batchNo)).toEqual(['SOON', 'LATE'])
  })
  it('counts days to expiry', () => { expect(daysLeft(exp(10), NOW)).toBe(10) })
  it('wastes no more than FIFO would', () => {
    const b = [
      { id: 'x', medicineId: 'm', batchNo: 'OLD-RECEIPT-LATE-EXPIRY', qty: 100, expiry: exp(200), receivedAt: exp(-30) },
      { id: 'y', medicineId: 'm', batchNo: 'NEW-RECEIPT-SOON-EXPIRY', qty: 100, expiry: exp(30), receivedAt: exp(-1) },
    ]
    const w = (s) => { const r = simulateWastage(b, 2, s); return typeof r === 'number' ? r : r.wasted ?? r.units ?? 0 }
    expect(w('FEFO')).toBeLessThanOrEqual(w('FIFO'))
  })
})

describe('Dispense rules (Indian drug schedules + roles)', () => {
  const run = (role, med, rxRef = null, qty = 2) => planIssue({ user: user(role), items: [{ medicineId: med.id, qty }], rxRef, batches: batchesFor(med), medicines: MEDICINES })
  it('pharmacist can sell OTC paracetamol without a prescription', () => { expect(run('pharmacist', para).ok).toBe(true) })
  it('Schedule H (amoxicillin) is blocked without a prescription', () => { const r = run('pharmacist', amox); expect(r.ok).toBe(false); expect(r.code).toBe('ACCESS_DENIED') })
  it('Schedule H is allowed with a prescription', () => { expect(run('pharmacist', amox, 'RX-7002').ok).toBe(true) })
  it('doctor and patient can never dispense', () => { expect(run('doctor', para).ok).toBe(false); expect(run('patient', para).ok).toBe(false) })
  it('deactivated staff are blocked', () => {
    const r = planIssue({ user: { ...user('pharmacist'), active: false }, items: [{ medicineId: para.id, qty: 1 }], batches: batchesFor(para), medicines: MEDICINES })
    expect(r.ok).toBe(false)
  })
  it('rejects zero / fractional quantities', () => { expect(run('pharmacist', para, null, 0).code).toBe('INVALID'); expect(run('pharmacist', para, null, 1.5).code).toBe('INVALID') })
  it('refuses when there is not enough unexpired stock', () => { expect(run('pharmacist', para, null, 500).code).toBe('INSUFFICIENT_STOCK') })
  it('controlled drugs (H1/X) need a prescription', () => { if (alpz) expect(run('pharmacist', alpz).ok).toBe(false) })
})

describe('Role-based access control', () => {
  it('only admin manages users', () => {
    const perm = Object.keys(PERMISSIONS).find((p) => p.startsWith('users'))
    for (const r of ['pharmacist', 'manager', 'doctor', 'patient']) expect(can(user(r), perm)).toBe(false)
    expect(can(user('admin'), perm)).toBe(true)
  })
  it('patients cannot see inventory', () => { expect(can(user('patient'), 'inventory.view')).toBe(false) })
  it('no permission for signed-out users', () => { expect(can(null, 'inventory.view')).toBe(false) })
})

describe('AI assistant answers the question that was asked', () => {
  const state = { medicines: MEDICINES, batches: batchesFor(para), users: USERS, orders: [], prescriptions: [], transactions: [], audit: [], backups: [], schedules: [], pharmacies: [], network: [] }
  const ask = (q, role = 'patient') => answer(q, state, user(role)).text.toLowerCase()
  it('"why is paracetamol used" explains its use', () => { expect(ask('why is paracetamol used')).toMatch(/fever|pain/) })
  it('dose questions get dosing info', () => { expect(ask('how much paracetamol should i take')).toMatch(/mg|tablet|dose|hours/) })
  it('emergencies point to emergency help', () => { expect(ask('chest pain and cant breathe')).toMatch(/108|112|emergency/) })
  it('never returns an empty answer', () => { for (const q of ['hi', 'asdfgh', 'help', 'price of dolo']) expect(ask(q).length).toBeGreaterThan(5) })
})

import { computeInvoice, amountInWords } from '../src/lib/invoice.js'
import { reorderPlan } from '../src/lib/reorder.js'
describe('GST invoice', () => {
  it('backs 5% GST out of MRP and splits CGST/SGST equally', () => {
    const c = computeInvoice([{ name: 'X', qty: 2, price: 52.5, category: 'Analgesic' }])
    expect(c.total).toBe(105); expect(c.taxable).toBe(100); expect(c.cgst).toBe(2.5); expect(c.sgst).toBe(2.5)
  })
  it('totals always add up', () => {
    const c = computeInvoice([{ qty: 3, price: 33.33, category: 'a' }, { qty: 1, price: 7, category: 'b' }])
    expect(Math.round((c.taxable + c.cgst + c.sgst) * 100) / 100).toBe(c.total)
  })
  it('writes amounts in Indian words', () => { expect(amountInWords(125000)).toBe('Rupees One Lakh Twenty Five Thousand Only') })
})
describe('Smart reorder', () => {
  const m = { id: 'm1', name: 'A', strength: '', price: 10, reorderLevel: 20 }
  const tx = Array.from({ length: 60 }, (_, i) => ({ type: 'OUT', medicineId: 'm1', qty: 5, at: new Date(NOW - i * DAY).toISOString() }))
  it('forecasts days left from the sales rate', () => {
    const [r] = reorderPlan({ medicines: [m], batches: [{ medicineId: 'm1', qty: 50, expiry: exp(100) }], transactions: tx })
    expect(r.rate).toBe(5); expect(Math.round(r.daysLeft)).toBe(10); expect(r.urgency).toBe('soon')
    expect(r.suggest).toBe(150) // 5/day × 35 days + 20 reorder level − 50 in stock = 145 → rounded up to 150
  })
  it('ignores expired stock', () => {
    const [r] = reorderPlan({ medicines: [m], batches: [{ medicineId: 'm1', qty: 500, expiry: exp(-1) }], transactions: tx })
    expect(r.stock).toBe(0); expect(r.urgency).toBe('out')
  })
})

import { checkInteractions, tagsOf } from '../src/lib/interactions.js'
describe('Drug–drug interactions', () => {
  const M = (n) => MEDICINES.find((m) => m.name === n)
  const sev = (...names) => checkInteractions(names.map(M))[0]?.severity
  it('opioid + benzodiazepine is severe', () => { expect(sev('Morphine Sulphate', 'Alprazolam')).toBe('severe'); expect(sev('Tramadol', 'Alprazolam')).toBe('severe') })
  it('two opioids is severe', () => { expect(sev('Morphine Sulphate', 'Tramadol')).toBe('severe') })
  it('paracetamol inside combination products is caught', () => {
    expect(tagsOf(M('Saridon'))).toContain('paracetamol')
    expect(sev('Paracetamol', 'Saridon')).toBe('major'); expect(sev('Calpol Syrup', 'Dolo Cold Syrup')).toBe('major')
  })
  it('ibuprofen + aspirin is major, NSAID + losartan is moderate', () => { expect(sev('Ibuprofen', 'Disprin')).toBe('major'); expect(sev('Ibuprofen', 'Losartan')).toBe('moderate') })
  it('duplicate therapy: cetirizine + Montek LC, pantoprazole + Pan-D', () => { expect(sev('Cetirizine', 'Montek LC')).toBe('moderate'); expect(sev('Pantoprazole', 'Pan-D')).toBe('moderate') })
  it('antacid + azithromycin is moderate', () => { expect(sev('Digene Gel', 'Azithromycin')).toBe('moderate') })
  it('safe pairs give no warning', () => { expect(checkInteractions([M('Paracetamol'), M('Cetirizine')])).toEqual([]); expect(checkInteractions([M('Metformin'), M('Atorvastatin')])).toEqual([]) })
  it('most severe warning comes first and each pair is reported once', () => {
    const w = checkInteractions([M('Ibuprofen'), M('Losartan'), M('Morphine Sulphate'), M('Alprazolam')])
    expect(w[0].severity).toBe('severe'); expect(new Set(w.map((x) => x.a.id + x.b.id)).size).toBe(w.length)
  })
})
describe('Assistant answers interaction questions', () => {
  const state = { medicines: MEDICINES, batches: [], users: USERS, orders: [], prescriptions: [], transactions: [], audit: [], backups: [], schedules: [], pharmacies: [], network: [] }
  const ask = (q, role = 'patient') => answer(q, state, USERS.find((u) => u.role === role)).text.toLowerCase()
  it('"can I take ibuprofen with disprin"', () => { expect(ask('can I take ibuprofen with disprin?')).toMatch(/major interaction/) })
  it('brand names work: "dolo and saridon together"', () => { expect(ask('is it ok to take dolo and saridon together')).toMatch(/paracetamol/) })
  it('pharmacist gets the clinical advice', () => { expect(ask('tramadol with alprazolam', 'pharmacist')).toMatch(/severe.*what to do/s) })
  it('safe pair says no known interaction', () => { expect(ask('can i take paracetamol with cetirizine')).toMatch(/no known interaction/) })
})
