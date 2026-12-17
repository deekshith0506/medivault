// First-Expiry-First-Out allocation + wastage simulation.
const DAY = 86400000
export const daysLeft = (expiry, now = Date.now()) => Math.ceil((new Date(expiry) - now) / DAY)

export function expiryStatus(expiry) {
  const d = daysLeft(expiry)
  if (d <= 0) return { key: 'expired', label: 'Expired', tone: 'rose', d }
  if (d <= 30) return { key: 'critical', label: `${d}d left`, tone: 'orange', d }
  if (d <= 90) return { key: 'near', label: `${d}d left`, tone: 'amber', d }
  return { key: 'ok', label: `${Math.round(d / 30)} mo`, tone: 'emerald', d }
}

/** Sort sellable batches: earliest expiry first; tie-break on oldest receipt. */
export function fefoOrder(batches, now = Date.now()) {
  return batches
    .filter((b) => b.qty > 0 && new Date(b.expiry) > now)
    .sort((a, b) => new Date(a.expiry) - new Date(b.expiry) || new Date(a.received) - new Date(b.received))
}

/**
 * Allocate `qty` units of one medicine across batches in FEFO order.
 * Expired batches are never issued — they are reported for disposal instead.
 */
export function allocateFEFO(batches, medicineId, qty, now = Date.now()) {
  const own = batches.filter((b) => b.medicineId === medicineId)
  const blocked = own.filter((b) => b.qty > 0 && new Date(b.expiry) <= now)
  let remaining = qty
  const allocations = []
  for (const b of fefoOrder(own, now)) {
    if (remaining <= 0) break
    const take = Math.min(b.qty, remaining)
    allocations.push({ batchId: b.id, batchNo: b.batchNo, expiry: b.expiry, take })
    remaining -= take
  }
  return { allocations, shortfall: remaining, blockedExpired: blocked }
}

/**
 * Compare projected wastage of FEFO vs FIFO (by receipt date) for a medicine
 * consumed at `dailyRate` units/day. Returns units that would expire unsold.
 */
export function simulateWastage(batches, dailyRate, strategy = 'FEFO', now = Date.now()) {
  const pool = batches.filter((b) => b.qty > 0 && new Date(b.expiry) > now).map((b) => ({ ...b, left: b.qty }))
  const order = strategy === 'FEFO' ? (a, b) => new Date(a.expiry) - new Date(b.expiry) : (a, b) => new Date(a.received) - new Date(b.received)
  pool.sort(order)
  const horizon = Math.max(0, ...pool.map((b) => daysLeft(b.expiry, now)))
  let wasted = 0
  for (let day = 1; day <= horizon; day++) {
    const t = now + day * DAY
    for (const b of pool) if (b.left > 0 && new Date(b.expiry) <= t) { wasted += b.left; b.left = 0 }
    let need = dailyRate
    for (const b of pool) { if (need <= 0) break; if (b.left <= 0) continue; const take = Math.min(b.left, need); b.left -= take; need -= take }
    if (pool.every((b) => b.left <= 0)) break
  }
  return Math.round(wasted)
}
