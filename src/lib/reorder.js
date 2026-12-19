// Smart reorder: forecast days of stock left from recent sales and suggest an order quantity.
const DAY = 86400000
export const LEAD_DAYS = 5, COVER_DAYS = 30   // supplier lead time and how many days an order should cover

/** Average units sold per day over the last `days` days. */
export function salesRate(transactions, medicineId, days = 60, now = Date.now()) {
  const from = now - days * DAY
  const units = transactions.reduce((a, t) => (t.type === 'OUT' && t.medicineId === medicineId && new Date(t.at) >= from ? a + t.qty : a), 0)
  return units / days
}

/** One row per medicine, most urgent first. */
export function reorderPlan({ medicines, batches, transactions }, now = Date.now()) {
  return medicines.map((m) => {
    const stock = batches.filter((b) => b.medicineId === m.id && !b.disposed && new Date(b.expiry) > now).reduce((a, b) => a + b.qty, 0)
    const rate = salesRate(transactions, m.id, 60, now)
    const daysLeft = rate > 0 ? stock / rate : Infinity
    const target = Math.ceil(rate * (LEAD_DAYS + COVER_DAYS)) + m.reorderLevel
    const suggest = Math.max(0, Math.ceil((target - stock) / 10) * 10)
    const urgency = stock === 0 ? 'out' : daysLeft <= LEAD_DAYS ? 'critical' : daysLeft <= 14 || stock < m.reorderLevel ? 'soon' : 'ok'
    return { medicine: m, stock, rate: Math.round(rate * 10) / 10, daysLeft, runOut: isFinite(daysLeft) ? new Date(now + daysLeft * DAY) : null, suggest, urgency, cost: Math.round(suggest * m.price * 0.7) }
  }).sort((a, b) => a.daysLeft - b.daysLeft)
}

export async function downloadPurchaseOrder(rows, supplierNote = 'Preferred distributor', brandHex = '#0d9488') {
  const { jsPDF } = await import('jspdf'); const { default: autoTable } = await import('jspdf-autotable')
  const doc = new jsPDF(), rgb = [1, 3, 5].map((i) => parseInt(brandHex.slice(i, i + 2), 16)), no = 'PO-' + Date.now().toString().slice(-8)
  doc.setFillColor(...rgb); doc.rect(0, 0, 210, 26, 'F'); doc.setTextColor(255); doc.setFontSize(16)
  doc.text('MediVault · Purchase Order', 14, 12); doc.setFontSize(9); doc.text(`${no}  ·  ${new Date().toLocaleString('en-IN')}  ·  To: ${supplierNote}`, 14, 20)
  doc.setTextColor(30)
  autoTable(doc, { startY: 32, headStyles: { fillColor: rgb }, styles: { fontSize: 9 },
    head: [['#', 'Medicine', 'In stock', 'Sells / day', 'Days left', 'Order qty', 'Est. cost (Rs)']],
    body: rows.map((r, i) => [i + 1, `${r.medicine.name} ${r.medicine.strength}`, r.stock, r.rate, isFinite(r.daysLeft) ? Math.floor(r.daysLeft) : '-', r.suggest, r.cost.toLocaleString('en-IN')]) })
  const total = rows.reduce((a, r) => a + r.cost, 0)
  doc.setFontSize(11); doc.text(`Estimated total: Rs ${total.toLocaleString('en-IN')}`, 14, doc.lastAutoTable.finalY + 10)
  doc.setFontSize(8); doc.setTextColor(110); doc.text(`Quantities cover ${LEAD_DAYS}-day lead time + ${COVER_DAYS} days of sales + reorder level. Cost estimated at 70% of MRP.`, 14, 285)
  doc.save(`${no}.pdf`)
  return no
}
