// GST tax invoice (India). Prices are MRP, inclusive of GST, so tax is backed out of each line.
// Rates follow GST 2.0 (Sept 2025): most medicines and pharmacy goods at 5%. Override per category here.
export const GST_RATES = { default: 5 }
export const gstRate = (category) => GST_RATES[category] ?? GST_RATES.default
export const SELLER = {
  name: 'MediVault Central Pharmacy', address: 'MG Road, Bengaluru, Karnataka 560001', phone: '+91 80 4000 1234',
  gstin: '29ABCDM1234F1Z5', dl: 'KA-B20-123456 / KA-B21-123456', // sample numbers for the demo
}
const r2 = (n) => Math.round(n * 100) / 100

/** Split each MRP line into taxable value + CGST + SGST (intra-state sale). */
export function computeInvoice(lines) {
  const rows = lines.map((l) => {
    const rate = gstRate(l.category), gross = r2(l.qty * l.price)
    const taxable = r2(gross / (1 + rate / 100)), tax = r2(gross - taxable)
    return { ...l, rate, gross, taxable, cgst: r2(tax / 2), sgst: r2(tax - r2(tax / 2)) }
  })
  const sum = (k) => r2(rows.reduce((a, x) => a + x[k], 0))
  const total = sum('gross'), rounded = Math.round(total)
  return { rows, taxable: sum('taxable'), cgst: sum('cgst'), sgst: sum('sgst'), total, roundOff: r2(rounded - total), payable: rounded }
}

const words = (n) => {
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
  const two = (x) => (x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? ' ' + a[x % 10] : ''))
  const three = (x) => (x >= 100 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' + two(x % 100) : '') : two(x))
  if (n === 0) return 'Zero'
  const parts = [[Math.floor(n / 10000000), 'Crore'], [Math.floor(n / 100000) % 100, 'Lakh'], [Math.floor(n / 1000) % 100, 'Thousand']]
  return [...parts.filter(([v]) => v).map(([v, w]) => two(v) + ' ' + w), n % 1000 ? three(n % 1000) : ''].filter(Boolean).join(' ')
}
export const amountInWords = (n) => 'Rupees ' + words(Math.round(n)) + ' Only'

const fmt = (n) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Build and download the invoice PDF. inv = { no, at, patient, rxRef, by, lines:[{name,strength,category,schedule,batch?,expiry?,qty,price}] } */
export async function downloadInvoice(inv, brandHex = '#0d9488') {
  const { jsPDF } = await import('jspdf'); const { default: autoTable } = await import('jspdf-autotable')
  const c = computeInvoice(inv.lines), doc = new jsPDF()
  const rgb = [1, 3, 5].map((i) => parseInt(brandHex.slice(i, i + 2), 16))
  doc.setFillColor(...rgb); doc.rect(0, 0, 210, 30, 'F'); doc.setTextColor(255)
  doc.setFontSize(16); doc.text(SELLER.name, 14, 12); doc.setFontSize(9)
  doc.text(`${SELLER.address}  ·  ${SELLER.phone}`, 14, 19); doc.text(`GSTIN: ${SELLER.gstin}   ·   Drug Licence: ${SELLER.dl}`, 14, 25)
  doc.setTextColor(30); doc.setFontSize(13); doc.text('TAX INVOICE', 14, 41)
  doc.setFontSize(9)
  doc.text(`Invoice no: ${inv.no}`, 14, 48); doc.text(`Date: ${new Date(inv.at).toLocaleString('en-IN')}`, 14, 53)
  doc.text(`Patient: ${inv.patient || 'Walk-in customer'}`, 120, 48); doc.text(`Prescription: ${inv.rxRef || '— (OTC sale)'}`, 120, 53)
  autoTable(doc, {
    startY: 59, styles: { fontSize: 8 }, headStyles: { fillColor: rgb },
    head: [['#', 'Item', 'Sch', 'Batch', 'Expiry', 'Qty', 'MRP', 'Taxable', 'GST %', 'CGST', 'SGST', 'Amount']],
    body: c.rows.map((x, i) => [i + 1, `${x.name} ${x.strength || ''}`.trim(), x.schedule || '', x.batch || '-', x.expiry ? new Date(x.expiry).toLocaleDateString('en-IN', { month: '2-digit', year: '2-digit' }) : '-', x.qty, fmt(x.price), fmt(x.taxable), x.rate, fmt(x.cgst), fmt(x.sgst), fmt(x.gross)]),
  })
  let y = doc.lastAutoTable.finalY + 8
  const line = (label, val, bold) => { doc.setFont(undefined, bold ? 'bold' : 'normal'); doc.text(label, 130, y); doc.text(val, 196, y, { align: 'right' }); y += 6 }
  line('Taxable value', fmt(c.taxable)); line('CGST', fmt(c.cgst)); line('SGST', fmt(c.sgst)); line('Round off', fmt(c.roundOff))
  doc.setFontSize(11); line('Total payable (Rs)', fmt(c.payable), true); doc.setFontSize(9); doc.setFont(undefined, 'normal')
  doc.text(amountInWords(c.payable), 14, y + 2)
  doc.setTextColor(110); doc.setFontSize(8)
  doc.text(`Dispensed by ${inv.by || '-'} · Prices are MRP inclusive of GST · Schedule H/H1 drugs sold only against a valid prescription.`, 14, 282)
  doc.text('Computer-generated invoice by MediVault · no signature required', 14, 287)
  doc.save(`${inv.no}.pdf`)
  return c
}
