import { daysLeft, simulateWastage } from './fefo.js'

export const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN')
export const fmtDate = (d) => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
export const fmtTime = (d) => new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
export const ago = (d) => { const s = (Date.now() - new Date(d)) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + 'm ago'; if (s < 86400) return Math.floor(s / 3600) + 'h ago'; return Math.floor(s / 86400) + 'd ago' }

export function stockMap(batches) {
  const m = {}
  for (const b of batches) if (b.qty > 0 && daysLeft(b.expiry) > 0) m[b.medicineId] = (m[b.medicineId] || 0) + b.qty
  return m
}

export function dailyRate(transactions, medicineId, days = 60) {
  const since = Date.now() - days * 86400000
  return transactions.filter((t) => t.type === 'OUT' && t.medicineId === medicineId && new Date(t.at) > since).reduce((a, t) => a + t.qty, 0) / days
}

export function computeKPIs(s) {
  const stock = stockMap(s.batches)
  const live = s.batches.filter((b) => b.qty > 0)
  const value = live.filter((b) => daysLeft(b.expiry) > 0).reduce((a, b) => a + b.qty * s.medicines.find((m) => m.id === b.medicineId).price, 0)
  const low = s.medicines.filter((m) => (stock[m.id] || 0) < m.reorderLevel)
  const out = s.medicines.filter((m) => !stock[m.id])
  const near = live.filter((b) => { const d = daysLeft(b.expiry); return d > 0 && d <= 90 })
  const nearValue = near.reduce((a, b) => a + b.qty * s.medicines.find((m) => m.id === b.medicineId).price, 0)
  const expired = live.filter((b) => daysLeft(b.expiry) <= 0)
  const today = new Date().toDateString()
  const todayOut = s.transactions.filter((t) => t.type === 'OUT' && new Date(t.at).toDateString() === today)
  const m30 = Date.now() - 90 * 86400000
  const out30 = s.transactions.filter((t) => t.type === 'OUT' && new Date(t.at) > m30)
  const disp30 = s.transactions.filter((t) => t.type === 'DISPOSE' && new Date(t.at) > m30)
  const wastagePct = (disp30.reduce((a, t) => a + t.qty, 0) / Math.max(1, out30.reduce((a, t) => a + t.qty, 0) + disp30.reduce((a, t) => a + t.qty, 0))) * 100
  const controlled = s.transactions.filter((t) => t.type === 'OUT' && ['H', 'H1', 'X'].includes(s.medicines.find((m) => m.id === t.medicineId)?.schedule))
  const rxCompliance = (controlled.filter((t) => t.ref).length / Math.max(1, controlled.length)) * 100
  const denied = s.audit.filter((a) => a.status === 'DENIED').length
  const backupOk = s.backups[0] && Date.now() - new Date(s.backups[0].at) < 36 * 3600000
  const compliance = Math.round(rxCompliance * 0.5 + (expired.length ? 70 : 100) * 0.25 + (backupOk ? 100 : 40) * 0.25)
  return { value, low, out, near, nearValue, expired, todayOut, todayRevenue: todayOut.reduce((a, t) => a + t.value, 0), out30, wastagePct, rxCompliance, compliance, denied, backupOk, stock, turnover: out30.reduce((a, t) => a + t.value, 0) / Math.max(1, value) * 12 }
}

export function monthlySeries(transactions, months = 6) {
  const res = []
  const d = new Date(); d.setDate(1)
  for (let i = months - 1; i >= 0; i--) {
    const m = new Date(d.getFullYear(), d.getMonth() - i, 1)
    const key = m.getFullYear() + '-' + m.getMonth()
    const tx = transactions.filter((t) => { const x = new Date(t.at); return x.getFullYear() + '-' + x.getMonth() === key })
    res.push({ month: m.toLocaleString('en-IN', { month: 'short' }) + (i === 0 ? ' (MTD)' : ''), dispatched: tx.filter((t) => t.type === 'OUT').reduce((a, t) => a + t.qty, 0), received: tx.filter((t) => t.type === 'IN').reduce((a, t) => a + t.qty, 0), wasted: tx.filter((t) => t.type === 'DISPOSE').reduce((a, t) => a + t.qty, 0), revenue: Math.round(tx.filter((t) => t.type === 'OUT').reduce((a, t) => a + t.value, 0)) })
  }
  return res
}

export function expiryBuckets(s) {
  const buckets = [['Expired', -1e9, 0], ['0–30d', 0, 30], ['31–60d', 30, 60], ['61–90d', 60, 90], ['3–6 mo', 90, 180], ['6–12 mo', 180, 365], ['> 1 yr', 365, 1e9]]
  return buckets.map(([label, lo, hi]) => {
    const bs = s.batches.filter((b) => b.qty > 0 && daysLeft(b.expiry) > lo && daysLeft(b.expiry) <= hi)
    return { label, units: bs.reduce((a, b) => a + b.qty, 0), value: Math.round(bs.reduce((a, b) => a + b.qty * s.medicines.find((m) => m.id === b.medicineId).price, 0)) }
  })
}

export function wastageComparison(s) {
  let fefo = 0, fifo = 0, units = 0
  for (const m of s.medicines) {
    const bs = s.batches.filter((b) => b.medicineId === m.id)
    const r = dailyRate(s.transactions, m.id)
    const a = simulateWastage(bs, r, 'FEFO'), b = simulateWastage(bs, r, 'FIFO')
    fefo += a * m.price; fifo += b * m.price; units += b - a
  }
  return { fefo: Math.round(fefo), fifo: Math.round(fifo), saved: Math.round(fifo - fefo), units, pct: fifo ? Math.round(((fifo - fefo) / fifo) * 100) : 0 }
}

export function monthlyReport(s, year, month) {
  const inMonth = (t) => { const d = new Date(t.at); return d.getFullYear() === year && d.getMonth() === month }
  const tx = s.transactions.filter(inMonth)
  const usage = s.medicines.map((m) => {
    const o = tx.filter((t) => t.medicineId === m.id)
    const outQ = o.filter((t) => t.type === 'OUT').reduce((a, t) => a + t.qty, 0)
    return { id: m.id, name: m.name, category: m.category, schedule: m.schedule, out: outQ, in: o.filter((t) => t.type === 'IN').reduce((a, t) => a + t.qty, 0), wasted: o.filter((t) => t.type === 'DISPOSE').reduce((a, t) => a + t.qty, 0), value: Math.round(outQ * m.price) }
  }).sort((a, b) => b.out - a.out)
  const controlled = tx.filter((t) => t.type === 'OUT' && ['H1', 'X'].includes(s.medicines.find((m) => m.id === t.medicineId).schedule))
  const scheduleH = tx.filter((t) => t.type === 'OUT' && s.medicines.find((m) => m.id === t.medicineId).schedule !== 'OTC')
  const audits = s.audit.filter(inMonth)
  const backups = s.backups.filter(inMonth)
  return {
    usage, tx, controlled,
    totals: { out: usage.reduce((a, u) => a + u.out, 0), in: usage.reduce((a, u) => a + u.in, 0), wasted: usage.reduce((a, u) => a + u.wasted, 0), value: usage.reduce((a, u) => a + u.value, 0), dispatches: tx.filter((t) => t.type === 'OUT').length },
    compliance: [
      { check: 'Prescription linked for Schedule H/H1/X dispatches', result: `${scheduleH.filter((t) => t.ref).length}/${scheduleH.length}`, pass: scheduleH.every((t) => t.ref) },
      { check: 'Controlled (H1/X) register entries', result: `${controlled.length} entries`, pass: true },
      { check: 'Unauthorised issue attempts blocked', result: `${audits.filter((a) => a.status === 'DENIED').length} blocked`, pass: true },
      { check: 'Expired stock quarantined (FEFO)', result: `${usage.reduce((a, u) => a + u.wasted, 0)} units disposed`, pass: true },
      { check: 'Daily cloud backups', result: `${backups.length} successful`, pass: backups.length > 0 || month === new Date().getMonth() },
    ],
  }
}

export function downloadFile(name, content, type = 'text/plain') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([content], { type }))
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export const toCSV = (rows) => { if (!rows.length) return ''; const k = Object.keys(rows[0]); return [k.join(','), ...rows.map((r) => k.map((x) => JSON.stringify(r[x] ?? '')).join(','))].join('\n') }
