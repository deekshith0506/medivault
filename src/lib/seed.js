// Deterministic demo data so the app looks alive on first launch.
const DAY = 86400000
export const iso = (d) => new Date(d).toISOString()
export const daysFromNow = (n) => iso(Date.now() + n * DAY)

function rng(seed) { // mulberry32
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

export const ROLES = {
  admin: { label: 'Administrator', color: 'violet' },
  pharmacist: { label: 'Pharmacist', color: 'emerald' },
  manager: { label: 'Store Manager', color: 'sky' },
  doctor: { label: 'Doctor', color: 'amber' },
  patient: { label: 'Patient', color: 'pink' },
}

export const USERS = [
  { id: 'u1', name: 'Samanvitha', email: 'samanvitha@medivault.app', role: 'admin', phone: '+91 98450 11111', active: true },
  { id: 'u2', name: 'Chethan G H', email: 'chethan@medivault.app', role: 'pharmacist', phone: '+91 98450 22222', active: true },
  { id: 'u3', name: 'Sneha Iyer', email: 'sneha@medivault.app', role: 'pharmacist', phone: '+91 98450 33333', active: true },
  { id: 'u4', name: 'Deeraj', email: 'deeraj@medivault.app', role: 'manager', phone: '+91 98450 44444', active: true },
  { id: 'u5', name: 'Dr. Eshan', email: 'eshan@medivault.app', role: 'doctor', phone: '+91 98450 55555', active: true },
  { id: 'u7', pid: 'PAT-1001', name: 'Deekshith', email: 'deekshith@gmail.com', role: 'patient', phone: '+91 99000 77777', active: true, age: 21, gender: 'M', allergies: ['Penicillin'] },
  { id: 'u8', pid: 'PAT-1002', name: 'Priya Nair', email: 'priya.nair@gmail.com', role: 'patient', phone: '+91 99000 88888', active: true, age: 29, gender: 'F', allergies: [] },
  { id: 'u9', pid: 'PAT-1003', name: 'S. Ramesh', email: 'ramesh.s@gmail.com', role: 'patient', phone: '+91 99000 99999', active: true, age: 67, gender: 'M', allergies: ['NSAID'] },
  { id: 'u10', pid: 'PAT-1004', name: 'Fatima Begum', email: 'fatima.b@gmail.com', role: 'patient', phone: '+91 99000 11111', active: true, age: 55, gender: 'F', allergies: [] },
]

// schedule: OTC | H | H1 | X  (Indian Drugs & Cosmetics Rules classification)
const M = [
  ['Paracetamol', 'Paracetamol', 'Tablet', '650 mg', 'Analgesic', 'OTC', 2.1, 400],
  ['Amoxicillin', 'Amoxicillin', 'Capsule', '500 mg', 'Antibiotic', 'H', 6.5, 200],
  ['Azithromycin', 'Azithromycin', 'Tablet', '500 mg', 'Antibiotic', 'H', 19, 120],
  ['Metformin', 'Metformin HCl', 'Tablet', '500 mg', 'Antidiabetic', 'H', 1.8, 300],
  ['Atorvastatin', 'Atorvastatin', 'Tablet', '10 mg', 'Cardiac', 'H', 5.2, 200],
  ['Amlodipine', 'Amlodipine', 'Tablet', '5 mg', 'Cardiac', 'H', 2.4, 250],
  ['Pantoprazole', 'Pantoprazole', 'Tablet', '40 mg', 'Gastro', 'H', 4.6, 250],
  ['Cetirizine', 'Cetirizine', 'Tablet', '10 mg', 'Antiallergic', 'OTC', 1.5, 200],
  ['Insulin Glargine', 'Insulin Glargine', 'Injection', '100 IU/ml', 'Antidiabetic', 'H', 640, 15],
  ['Salbutamol Inhaler', 'Salbutamol', 'Inhaler', '100 mcg', 'Respiratory', 'H', 145, 20],
  ['ORS Sachet', 'Oral Rehydration Salts', 'Powder', '21 g', 'Gastro', 'OTC', 21, 150],
  ['Ibuprofen', 'Ibuprofen', 'Tablet', '400 mg', 'Analgesic', 'OTC', 1.9, 250],
  ['Ceftriaxone', 'Ceftriaxone', 'Injection', '1 g', 'Antibiotic', 'H', 58, 40],
  ['Alprazolam', 'Alprazolam', 'Tablet', '0.5 mg', 'Psychotropic', 'H1', 3.2, 60],
  ['Tramadol', 'Tramadol', 'Capsule', '50 mg', 'Analgesic', 'H1', 7.5, 60],
  ['Morphine Sulphate', 'Morphine', 'Injection', '10 mg/ml', 'Narcotic', 'X', 95, 10],
  ['Vitamin D3', 'Cholecalciferol', 'Capsule', '60K IU', 'Supplement', 'OTC', 32, 80],
  ['Losartan', 'Losartan', 'Tablet', '50 mg', 'Cardiac', 'H', 3.9, 200],
  ['Omeprazole', 'Omeprazole', 'Capsule', '20 mg', 'Gastro', 'H', 2.8, 200],
  ['Levothyroxine', 'Levothyroxine', 'Tablet', '50 mcg', 'Hormone', 'H', 1.6, 200],
  ['Dolo Cold Syrup', 'Paracetamol + Phenylephrine', 'Syrup', '60 ml', 'Respiratory', 'OTC', 78, 40],
  ['Ondansetron', 'Ondansetron', 'Tablet', '4 mg', 'Gastro', 'H', 5.4, 120],
  ['Pan-D', 'Pantoprazole + Domperidone', 'Capsule', '40/30 mg', 'Gastro', 'H', 12.5, 150],
  ['Montek LC', 'Montelukast + Levocetirizine', 'Tablet', '10/5 mg', 'Antiallergic', 'H', 16, 120],
  // everyday OTC medicines
  ['Saridon', 'Propyphenazone + Paracetamol + Caffeine', 'Tablet', '150/250/50 mg', 'Analgesic', 'OTC', 4.5, 150],
  ['Disprin', 'Aspirin (soluble)', 'Tablet', '350 mg', 'Analgesic', 'OTC', 1.2, 150],
  ['Avil', 'Pheniramine', 'Tablet', '25 mg', 'Antiallergic', 'H', 1.1, 120],
  // syrups
  ['Calpol Syrup', 'Paracetamol (paediatric)', 'Syrup', '120 mg/5 ml · 60 ml', 'Analgesic', 'OTC', 38, 50],
  ['Benadryl Cough Syrup', 'Diphenhydramine + Ammonium chloride', 'Syrup', '150 ml', 'Respiratory', 'OTC', 135, 40],
  ['Ascoril LS Syrup', 'Ambroxol + Levosalbutamol + Guaiphenesin', 'Syrup', '100 ml', 'Respiratory', 'H', 118, 40],
  ['Digene Gel', 'Magaldrate + Simethicone (antacid)', 'Syrup', '200 ml', 'Gastro', 'OTC', 165, 40],
  ['Cremaffin Syrup', 'Liquid paraffin + Milk of magnesia', 'Syrup', '225 ml', 'Gastro', 'OTC', 210, 25],
  ['Zincovit Syrup', 'Multivitamin + Zinc', 'Syrup', '200 ml', 'Supplement', 'OTC', 115, 30],
  // daily essentials
  ['Vicks VapoRub', 'Menthol + Camphor + Eucalyptus oil', 'Balm', '25 ml', 'Respiratory', 'OTC', 95, 60],
  ['Strepsils', 'Amylmetacresol + Dichlorobenzyl alcohol', 'Lozenge', '8 lozenges', 'Respiratory', 'OTC', 42, 80],
  ['ENO Fruit Salt', 'Sodium bicarbonate + Citric acid', 'Sachet', '5 g', 'Gastro', 'OTC', 10, 200],
  ['Volini Gel', 'Diclofenac + Menthol + Linseed oil', 'Gel', '30 g', 'Analgesic', 'OTC', 145, 40],
  ['Dettol Antiseptic Liquid', 'Chloroxylenol', 'Liquid', '125 ml', 'First aid', 'OTC', 75, 40],
  ['Band-Aid Strips', 'Adhesive bandage', 'Pack', '10 strips', 'First aid', 'OTC', 30, 60],
  ['Betadine Ointment', 'Povidone-iodine 5%', 'Ointment', '15 g', 'First aid', 'OTC', 110, 30],
  ['Hand Sanitizer', 'Ethyl alcohol 70%', 'Bottle', '100 ml', 'Personal care', 'OTC', 50, 60],
  ['N95 Face Mask', 'N95 respirator', 'Pack', '1 mask', 'Personal care', 'OTC', 45, 80],
  ['Glucon-D', 'Dextrose + Vitamin C', 'Powder', '500 g', 'Wellness', 'OTC', 220, 30],
  // chocolates & confectionery
  ['Dairy Milk Chocolate', 'Milk chocolate', 'Chocolate', '50 g', 'Confectionery', 'OTC', 50, 60],
  ['5 Star Chocolate', 'Caramel & nougat chocolate bar', 'Chocolate', '40 g', 'Confectionery', 'OTC', 20, 80],
  ['KitKat', 'Chocolate-coated wafer', 'Chocolate', '37 g', 'Confectionery', 'OTC', 25, 80],
  ['Sugar Free Dark Chocolate', 'Dark chocolate with stevia (diabetic-friendly)', 'Chocolate', '40 g', 'Confectionery', 'OTC', 90, 30],
  ['Halls Lozenges', 'Menthol & eucalyptus candy', 'Lozenge', '9 pieces', 'Confectionery', 'OTC', 10, 120],
]

// Common Indian brand names so prescriptions written by brand are recognised
const BRANDS = {
  Paracetamol: ['Dolo', 'Crocin', 'Pacimol', 'P-650'], Amoxicillin: ['Mox', 'Novamox', 'Amoxil'], Azithromycin: ['Azee', 'Azithral', 'Zithromax'],
  Metformin: ['Glycomet', 'Gluconorm', 'Glyciphage'], Atorvastatin: ['Atorva', 'Lipitor', 'Storvas'], Amlodipine: ['Amlong', 'Stamlo', 'Amlopress'],
  Pantoprazole: ['Pan', 'Pantop', 'Pantocid', 'Pan40'], Cetirizine: ['Cetzine', 'Okacet', 'Alerid'], 'Insulin Glargine': ['Lantus', 'Basalog', 'Glaritus'],
  'Salbutamol Inhaler': ['Asthalin', 'Ventolin'], 'ORS Sachet': ['Electral', 'ORS'], Ibuprofen: ['Brufen', 'Ibugesic'], Ceftriaxone: ['Monocef', 'Intacef'],
  Alprazolam: ['Alprax', 'Restyl'], Tramadol: ['Tramazac', 'Contramal'], 'Vitamin D3': ['Uprise', 'Calcirol', 'D-Rise'], Losartan: ['Losar', 'Repace'],
  Omeprazole: ['Omez', 'Ocid'], Levothyroxine: ['Thyronorm', 'Eltroxin', 'Thyrox'], 'Dolo Cold Syrup': ['Sinarest', 'Coldact'], Ondansetron: ['Emeset', 'Ondem', 'Vomikind'],
  'Calpol Syrup': ['Calpol', 'Crocin Syrup', 'P-125'], 'Benadryl Cough Syrup': ['Benadryl'], 'Ascoril LS Syrup': ['Ascoril', 'Ascoril LS'], 'Digene Gel': ['Digene', 'Gelusil'], 'Cremaffin Syrup': ['Cremaffin'],
  'Zincovit Syrup': ['Zincovit'], 'Vicks VapoRub': ['Vicks'], 'ENO Fruit Salt': ['ENO'], 'Volini Gel': ['Volini'], 'Dettol Antiseptic Liquid': ['Dettol'], 'Band-Aid Strips': ['Band-Aid', 'Bandaid'], 'Betadine Ointment': ['Betadine'],
  'Dairy Milk Chocolate': ['Dairy Milk', 'Cadbury'], '5 Star Chocolate': ['5 Star', 'Five Star'], 'Halls Lozenges': ['Halls'], 'N95 Face Mask': ['Mask', 'N95'], 'Hand Sanitizer': ['Sanitizer', 'Sanitiser'],
  'Pan-D': ['PanD', 'Pan DSR', 'Pantop-D', 'Pantocid DSR', 'Panto DSR', 'Pan'], 'Montek LC': ['Montek', 'Montair LC', 'Montelukast', 'Levocet M', 'Monticope'],
}

const ean13 = (d12) => d12 + ((10 - (d12.split('').reduce((a, c, i) => a + +c * (i % 2 ? 3 : 1), 0) % 10)) % 10)
export const MEDICINES = M.map(([name, generic, form, strength, category, schedule, price, reorderLevel], i) => ({
  id: 'm' + (i + 1), name, generic, form, strength, category, schedule, price, reorderLevel, brands: BRANDS[name] || [],
  barcode: ean13('890' + String(100000000 + i * 7919).slice(0, 9)),
}))

const SUPPLIERS = ['Cipla Distributors', 'Sun Pharma Ltd', 'MedPlus Wholesale', 'Apollo Supply Co', 'Zydus Trade']

export function seedBatches() {
  const r = rng(42), out = []
  let n = 1
  MEDICINES.forEach((m, mi) => {
    const count = 2 + Math.floor(r() * 3)
    for (let b = 0; b < count; b++) {
      // spread expiries: some expired, some < 30d, most far out
      const roll = r()
      const exp = roll < 0.07 ? -Math.floor(r() * 20 + 2) : roll < 0.22 ? Math.floor(r() * 45 + 5) : roll < 0.4 ? Math.floor(r() * 90 + 50) : Math.floor(r() * 600 + 150)
      const base = m.reorderLevel
      const qty = mi % 7 === 3 && b > 0 ? Math.floor(base * 0.15) : Math.floor(base * (0.4 + r() * 1.2))
      out.push({
        id: 'b' + n, medicineId: m.id, batchNo: `${m.name.slice(0, 3).toUpperCase()}${24 + (b % 3)}${String(100 + n).padStart(4, '0')}`,
        qty, expiry: daysFromNow(exp), received: daysFromNow(-Math.floor(r() * 200 + 10) + b * 3),
        supplier: SUPPLIERS[Math.floor(r() * SUPPLIERS.length)], rack: `R${1 + (mi % 6)}-${String.fromCharCode(65 + b)}`,
      })
      n++
    }
  })
  return out
}

// Bengaluru network of pharmacies (home store = ph1)
export const PHARMACIES = [
  ['MediVault Central (You)', 'MG Road, Bengaluru', 12.9756, 77.6050, true],
  ['Apollo Pharmacy', 'Indiranagar 100ft Rd', 12.9719, 77.6412, true],
  ['MedPlus', 'Koramangala 5th Block', 12.9352, 77.6245, false],
  ['Wellness Forever', 'HSR Layout Sector 2', 12.9116, 77.6474, true],
  ['Trust Chemists', 'Jayanagar 4th Block', 12.9250, 77.5838, false],
  ['Netmeds Store', 'Malleshwaram 8th Cross', 13.0035, 77.5700, false],
  ['Frank Ross', 'Whitefield Main Rd', 12.9698, 77.7500, true],
  ['Sanjeevini Medicals', 'Hebbal Ring Rd', 13.0358, 77.5970, false],
  ['Jan Aushadhi Kendra', 'Basavanagudi', 12.9422, 77.5737, false],
  ['Guardian Pharmacy', 'Electronic City Ph 1', 12.8452, 77.6602, true],
].map(([name, address, lat, lng, open24], i) => ({ id: 'ph' + (i + 1), name, address, lat, lng, open24, phone: '+91 80 4' + String(1234567 + i * 1111).slice(0, 7) }))

export function seedNetworkStock() {
  const r = rng(7), stock = {}
  PHARMACIES.slice(1).forEach((p) => {
    stock[p.id] = {}
    MEDICINES.forEach((m) => { stock[p.id][m.id] = r() < 0.18 ? 0 : Math.floor(r() * m.reorderLevel * 0.8) })
  })
  return stock
}

// ~6 months of dispatch history for charts and monthly reports
export function seedTransactions() {
  const r = rng(99), tx = []
  const pharmacists = ['u2', 'u3']
  let n = 1
  for (let d = 180; d >= 1; d--) {
    const perDay = 6 + Math.floor(r() * 10) + (d % 7 === 0 ? 4 : 0)
    for (let k = 0; k < perDay; k++) {
      const m = MEDICINES[Math.floor(Math.pow(r(), 1.6) * MEDICINES.length)]
      const at = Date.now() - d * DAY + Math.floor(r() * 10 * 3600000) + 8 * 3600000
      const needsRx = m.schedule !== 'OTC'
      tx.push({ id: 't' + n++, type: 'OUT', medicineId: m.id, qty: 1 + Math.floor(r() * (m.form === 'Tablet' ? 20 : 3)), by: pharmacists[k % 2], at: iso(at), ref: needsRx ? 'RX-' + (5000 + n) : null, value: 0 })
    }
    if (d % 15 === 0) MEDICINES.forEach((m) => { if (r() < 0.4) tx.push({ id: 't' + n++, type: 'IN', medicineId: m.id, qty: Math.floor(m.reorderLevel * 0.6), by: 'u4', at: iso(Date.now() - d * DAY), ref: 'PO-' + (900 + n) }) })
    if (d % 30 === 0) MEDICINES.slice(0, 6).forEach((m) => { if (r() < 0.5) tx.push({ id: 't' + n++, type: 'DISPOSE', medicineId: m.id, qty: Math.floor(r() * 30 + 5), by: 'u4', at: iso(Date.now() - d * DAY), ref: 'EXPIRED' }) })
  }
  tx.forEach((t) => { const m = MEDICINES.find((x) => x.id === t.medicineId); t.value = +(t.qty * m.price).toFixed(2) })
  return tx
}

export const PRESCRIPTIONS = [
  { id: 'RX-7001', patientId: 'u7', patient: 'Deekshith', age: 21, doctor: 'u5', items: [{ medicineId: 'm4', qty: 30 }, { medicineId: 'm5', qty: 30 }], kind: 'digital', status: 'pending', at: daysFromNow(-0.05) },
  { id: 'RX-7002', patientId: 'u8', patient: 'Priya Nair', age: 29, doctor: 'u5', items: [{ medicineId: 'm3', qty: 3 }, { medicineId: 'm8', qty: 10 }], kind: 'digital', status: 'pending', at: daysFromNow(-0.08) },
  { id: 'RX-7003', patientId: 'u9', patient: 'S. Ramesh', age: 67, doctor: 'u5', items: [{ medicineId: 'm15', qty: 10 }, { medicineId: 'm7', qty: 14 }], kind: 'digital', status: 'pending', at: daysFromNow(-0.12) },
  { id: 'RX-7004', patientId: 'u10', patient: 'Fatima Begum', age: 55, doctor: 'u5', items: [{ medicineId: 'm9', qty: 2 }], kind: 'digital', status: 'pending', at: daysFromNow(-0.2) },
]

export const SCHEDULES = [
  { id: 's1', name: 'Low-stock alert', type: 'low_stock', channel: 'email', recipients: 'chethan@medivault.app, deeraj@medivault.app', cron: '0 9 * * *', label: 'Daily · 09:00', active: true, lastRun: daysFromNow(-0.6) },
  { id: 's2', name: 'Expiry watch (≤ 30 days)', type: 'expiry', channel: 'sms', recipients: '+91 98450 22222', cron: '0 8 * * 1', label: 'Weekly · Mon 08:00', active: true, lastRun: daysFromNow(-3) },
  { id: 's3', name: 'End-of-day stock summary', type: 'daily_summary', channel: 'email', recipients: 'sneha@medivault.app', cron: '30 21 * * *', label: 'Daily · 21:30', active: true, lastRun: daysFromNow(-0.4) },
  { id: 's4', name: 'Monthly usage & compliance report', type: 'monthly_report', channel: 'email', recipients: 'samanvitha@medivault.app', cron: '0 7 1 * *', label: 'Monthly · 1st 07:00', active: true, lastRun: daysFromNow(-15) },
]

export function seedBackups() {
  return Array.from({ length: 7 }, (_, i) => ({ id: 'bk' + (i + 1), at: daysFromNow(-(i + 1) + 0.1), type: 'auto', status: 'success', sizeKB: 412 + i * 3, location: 'supabase-storage://backups/daily', tables: 9 }))
}

// Online orders placed by patients (click & collect at MediVault Central)
export const ORDERS = [
  { id: 'ORD-1042', patientId: 'u7', pharmacyId: 'ph1', items: [{ medicineId: 'm1', qty: 10 }, { medicineId: 'm8', qty: 10 }], rxRef: null, status: 'collected', total: 36, at: daysFromNow(-12), history: [{ status: 'placed', at: daysFromNow(-12) }, { status: 'ready', at: daysFromNow(-11.95) }, { status: 'collected', at: daysFromNow(-11.8) }] },
  { id: 'ORD-1057', patientId: 'u8', pharmacyId: 'ph1', items: [{ medicineId: 'm11', qty: 4 }, { medicineId: 'm12', qty: 10 }], rxRef: null, status: 'placed', total: 103, at: daysFromNow(-0.03), history: [{ status: 'placed', at: daysFromNow(-0.03) }] },
]

// Allergy groups → medicines that must trigger a warning when prescribed
export const ALLERGY_GROUPS = { Penicillin: ['Amoxicillin'], NSAID: ['Ibuprofen'], Sulfa: [], Cephalosporin: ['Ceftriaxone'], Opioid: ['Tramadol', 'Morphine'] }
