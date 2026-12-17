// node scripts/make-seed-sql.mjs > supabase/seed.sql  — exports demo data for the cloud DB
import { MEDICINES, PHARMACIES, seedBatches, seedNetworkStock, SCHEDULES } from '../src/lib/seed.js'
const q = (v) => (v == null ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? v : `'${String(v).replace(/'/g, "''")}'`)
const rows = (t, cols, data) => `insert into ${t} (${cols.join(',')}) values\n` + data.map((r) => '(' + r.map(q).join(',') + ')').join(',\n') + ';\n'
let out = '-- generated demo data\n'
out += rows('medicines', ['id', 'name', 'generic', 'form', 'strength', 'category', 'schedule', 'barcode', 'price', 'reorder_level'], MEDICINES.map((m) => [m.id, m.name, m.generic, m.form, m.strength, m.category, m.schedule, m.barcode, m.price, m.reorderLevel]))
out += rows('pharmacies', ['id', 'name', 'address', 'lat', 'lng', 'open24', 'phone'], PHARMACIES.map((p) => [p.id, p.name, p.address, p.lat, p.lng, p.open24, p.phone]))
out += rows('batches', ['medicine_id', 'batch_no', 'qty', 'expiry', 'received', 'supplier', 'rack'], seedBatches().map((b) => [b.medicineId, b.batchNo, b.qty, b.expiry.slice(0, 10), b.received, b.supplier, b.rack]))
const ns = seedNetworkStock()
out += rows('network_stock', ['pharmacy_id', 'medicine_id', 'qty'], Object.entries(ns).flatMap(([p, m]) => Object.entries(m).map(([k, v]) => [p, k, v])))
out += rows('schedules', ['name', 'type', 'channel', 'recipients', 'cron', 'label'], SCHEDULES.map((s) => [s.name, s.type, s.channel, s.recipients, s.cron, s.label]))
console.log(out)
