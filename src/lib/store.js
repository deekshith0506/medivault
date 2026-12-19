// Global reactive store. DEMO mode persists in the browser and simulates the
// live network; CLOUD mode mirrors Supabase tables + realtime.
import { useSyncExternalStore } from 'react'
import * as S from './seed.js'
import { planIssue } from './issue.js'
import { CLOUD, supabase, loadAll, rpcIssue, rpcReceive, subscribe as cloudSubscribe } from './cloud.js'

const KEY = 'medivault:v5'
const uid = (p) => p + Math.random().toString(36).slice(2, 9)
const now = () => new Date().toISOString()

function fresh() {
  return {
    medicines: S.MEDICINES, batches: S.seedBatches(), pharmacies: S.PHARMACIES, network: S.seedNetworkStock(),
    transactions: S.seedTransactions(), prescriptions: S.PRESCRIPTIONS, orders: S.ORDERS, schedules: S.SCHEDULES, backups: S.seedBackups(),
    users: S.USERS, audit: [], outbox: [], feed: [], session: null, theme: 'dark', palette: 'teal',
  }
}

let state
// Load saved demo data, but never trust it blindly: data from an older version
// (e.g. a role that no longer exists) is repaired or replaced with fresh data.
function loadSaved() {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith('medivault:v') && k !== KEY).forEach((k) => localStorage.removeItem(k))
    const saved = JSON.parse(localStorage.getItem(KEY))
    if (!saved || !Array.isArray(saved.users) || !Array.isArray(saved.medicines)) return fresh()
    const base = fresh()
    const users = saved.users.filter((u) => u && S.ROLES[u.role])
    if (!users.length) return base
    const session = saved.session && S.ROLES[saved.session.role] && users.some((u) => u.id === saved.session.id) ? saved.session : null
    return { ...base, ...saved, users, session }
  } catch { return fresh() }
}
state = loadSaved()
const listeners = new Set()
const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('medivault') : null
let saveT

function emit(broadcast = true) {
  listeners.forEach((l) => l())
  clearTimeout(saveT)
  saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(state)) } catch {} }, 150)
  if (broadcast && bc) bc.postMessage({ type: 'sync', state: { ...state, session: undefined, theme: undefined, palette: undefined } })
}
bc && (bc.onmessage = (e) => { if (e.data?.type === 'sync') { state = { ...state, ...e.data.state, session: state.session, theme: state.theme, palette: state.palette }; emit(false) } })

// set by login(); Layout shows a one-time welcome toast and clears it
export let welcomePending = false
export const takeWelcome = () => { const w = welcomePending; welcomePending = false; return w }

export function flush() { clearTimeout(saveT); try { localStorage.setItem(KEY, JSON.stringify(state)) } catch {} }
export const getState = () => state
export function set(patch) { state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) }; emit() }
export function useStore(sel = (s) => s) { return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => sel(state)) }

// ---------- helpers ----------
export const med = (id) => state.medicines.find((m) => m.id === id)
export const userById = (id) => state.users.find((u) => u.id === id)
export const stockOf = (id, batches = state.batches) => batches.filter((b) => b.medicineId === id && new Date(b.expiry) > Date.now()).reduce((a, b) => a + b.qty, 0)

function pushFeed(item) { return [{ id: uid('f'), at: now(), ...item }, ...state.feed].slice(0, 60) }
function audit(user, action, status, detail) {
  return [{ id: uid('a'), at: now(), user: user?.name || 'anonymous', role: user?.role || '-', action, status, detail }, ...state.audit].slice(0, 500)
}

// ---------- actions ----------
export async function login(userId, password) {
  const u = userById(userId)
  if (CLOUD) { // real Supabase Auth: the JWT carries the user id that RLS + issue_medicine() check
    const { error } = await supabase.auth.signInWithPassword({ email: u.email, password })
    if (error) return { ok: false, reason: error.message }
  }
  welcomePending = true
  set({ session: u, audit: audit(u, 'auth.login', 'ALLOWED', 'Signed in') }); flush(); return { ok: true }
}
export function logout() { if (CLOUD) supabase.auth.signOut(); set({ session: null }); flush() }
export function toggleTheme() { set({ theme: state.theme === 'dark' ? 'light' : 'dark' }) }
export function setPalette(palette) { set({ palette }); flush() }
// assistant → patient cart hand-off
export function queueCart(items) { set({ cartQueue: items }) }
export function takeCartQueue() { const q = state.cartQueue || []; if (q.length) set({ cartQueue: [] }); return q }
export function resetDemo() { const s = state.session; state = { ...fresh(), session: s, theme: state.theme, palette: state.palette }; emit() }

/** Runs the issue algorithm. Rejected attempts are audited too. */
export async function issueMedicine({ items, rxRef, patient }) {
  const user = state.session
  const result = planIssue({ user, items, rxRef, batches: state.batches, medicines: state.medicines })
  if (!result.ok) {
    set({ audit: audit(user, 'inventory.issue', 'DENIED', result.reason), feed: pushFeed({ kind: 'denied', text: `Blocked: ${result.reason}`, by: user?.name }) })
    return result
  }
  if (CLOUD) {
    const { error } = await rpcIssue(items, rxRef)
    if (error) { set({ audit: audit(user, 'inventory.issue', 'DENIED', error.message) }); return { ok: false, reason: error.message, steps: result.steps } }
  }
  const batches = state.batches.map((b) => ({ ...b }))
  const tx = []
  for (const p of result.plan) {
    for (const a of p.allocations) { batches.find((b) => b.id === a.batchId).qty -= a.take }
    tx.push({ id: uid('t'), type: 'OUT', medicineId: p.medicine.id, qty: p.qty, by: user.id, at: now(), ref: rxRef || null, patient: patient || null, value: +(p.qty * p.medicine.price).toFixed(2), batches: p.allocations.map((a) => a.batchNo) })
  }
  const prescriptions = rxRef ? state.prescriptions.map((r) => (r.id === rxRef ? { ...r, status: 'dispensed', dispensedBy: user.id, dispensedAt: now() } : r)) : state.prescriptions
  const rxRec = rxRef && state.prescriptions.find((r) => r.id === rxRef), rxPatient = rxRec && userById(rxRec.patientId)
  if (rxPatient) state = { ...state, outbox: [{ id: uid('n'), at: now(), channel: 'sms', to: rxPatient.phone, subject: `Medicines for ${rxRef} dispensed`, body: `Hi ${rxPatient.name.split(' ')[0]}, your medicines for ${rxRef} have been dispensed at MediVault Central.`, status: 'delivered', trigger: 'event' }, ...state.outbox].slice(0, 100) }
  set({
    batches, prescriptions, transactions: [...state.transactions, ...tx],
    audit: audit(user, 'inventory.issue', 'ALLOWED', `${rxRef || 'OTC'} · ${result.plan.map((p) => `${p.medicine.name}×${p.qty}`).join(', ')}`),
    feed: pushFeed({ kind: 'out', text: `Dispatched ${result.plan.map((p) => `${p.medicine.name} ×${p.qty}`).join(', ')}`, by: user.name }),
  })
  checkThresholds(result.plan.map((p) => p.medicine.id))
  return result
}

export async function receiveStock(b) {
  const user = state.session
  if (!['admin', 'manager'].includes(user?.role)) { set({ audit: audit(user, 'inventory.receive', 'DENIED', 'Role not permitted') }); return { ok: false, reason: 'Your role cannot receive stock' } }
  if (CLOUD) { const { error } = await rpcReceive(b); if (error) return { ok: false, reason: error.message } }
  const m = med(b.medicineId)
  const batch = { id: uid('b'), received: now(), ...b }
  set({
    batches: [...state.batches, batch],
    transactions: [...state.transactions, { id: uid('t'), type: 'IN', medicineId: b.medicineId, qty: b.qty, by: user.id, at: now(), ref: b.batchNo, value: +(b.qty * m.price).toFixed(2) }],
    audit: audit(user, 'inventory.receive', 'ALLOWED', `${m.name} ${b.batchNo} ×${b.qty}`),
    feed: pushFeed({ kind: 'in', text: `Received ${m.name} ×${b.qty} (batch ${b.batchNo})`, by: user.name }),
  })
  return { ok: true }
}

export function disposeExpired() {
  const user = state.session
  if (!['admin', 'manager'].includes(user?.role)) { set({ audit: audit(user, 'inventory.dispose', 'DENIED', 'Role not permitted') }); return { ok: false } }
  const expired = state.batches.filter((b) => b.qty > 0 && new Date(b.expiry) <= Date.now())
  const tx = expired.map((b) => ({ id: uid('t'), type: 'DISPOSE', medicineId: b.medicineId, qty: b.qty, by: user.id, at: now(), ref: b.batchNo, value: +(b.qty * med(b.medicineId).price).toFixed(2) }))
  set({
    batches: state.batches.map((b) => (expired.includes(b) ? { ...b, qty: 0, disposed: true } : b)),
    transactions: [...state.transactions, ...tx],
    audit: audit(user, 'inventory.dispose', 'ALLOWED', `${expired.length} expired batches quarantined`),
    feed: pushFeed({ kind: 'dispose', text: `Disposed ${expired.length} expired batches`, by: user.name }),
  })
  return { ok: true, count: expired.length }
}

export function logDenied(action, detail) { set({ audit: audit(state.session, action, 'DENIED', detail) }) }
export function logAllowed(action, detail) { set({ audit: audit(state.session, action, 'ALLOWED', detail) }) }

// ---------- patient orders (click & collect) ----------
const orderTotal = (items) => +items.reduce((a, i) => a + i.qty * med(i.medicineId).price, 0).toFixed(2)
const stamp = (o, status, extra = {}) => ({ ...o, ...extra, status, history: [...o.history, { status, at: now() }] })
function notifyPatient(o, subject, body) {
  const p = userById(o.patientId)
  return [{ id: uid('n'), at: now(), channel: 'sms', to: p.phone, subject, body, status: 'delivered', trigger: 'event' }, ...state.outbox].slice(0, 100)
}

/** Patient places an order. OTC is free; Sch H/H1 need a prescription; Sch X is never sold online. */
export function placeOrder({ items, rxRef, rxImage }) {
  const user = state.session
  if (user?.role !== 'patient') { set({ audit: audit(user, 'orders.place', 'DENIED', 'Only patients place online orders') }); return { ok: false, reason: 'Only patients can place orders' } }
  const meds = items.map((i) => med(i.medicineId))
  const x = meds.find((m) => m.schedule === 'X')
  if (x) { set({ audit: audit(user, 'orders.place', 'DENIED', `${x.name} is Schedule X`) }); return { ok: false, reason: `${x.name} is a Schedule X narcotic — it can only be dispensed in person.` } }
  if (meds.some((m) => m.schedule !== 'OTC') && !rxRef && !rxImage) return { ok: false, reason: 'This order contains prescription-only medicines. Upload or link a prescription.' }
  const o = { id: 'ORD-' + (Math.max(1100, ...state.orders.map((x) => +x.id.replace(/\D/g, '') || 0)) + 1), patientId: user.id, pharmacyId: 'ph1', items, rxRef: rxRef || null, rxImage: !!rxImage, total: orderTotal(items), at: now(), status: 'placed', history: [{ status: 'placed', at: now() }] }
  set({ orders: [o, ...state.orders], audit: audit(user, 'orders.place', 'ALLOWED', `${o.id} · ${items.length} items`), feed: pushFeed({ kind: 'in', text: `New online order ${o.id} from ${user.name}`, by: user.name }) })
  return { ok: true, order: o }
}
export function cancelOrder(id) {
  const o = state.orders.find((x) => x.id === id)
  if (!o || o.status !== 'placed' || o.patientId !== state.session?.id) return
  set({ orders: state.orders.map((x) => (x.id === id ? stamp(x, 'cancelled') : x)) })
}
/** Pharmacist accepts: runs the same issue algorithm (RBAC + Rx + FEFO). */
export async function fulfilOrder(id) {
  const o = state.orders.find((x) => x.id === id)
  const rxRef = o.rxRef || (o.rxImage ? 'RX-UPLOAD-' + o.id : null)
  const r = await issueMedicine({ items: o.items, rxRef, patient: userById(o.patientId).name })
  if (r.ok) set({ orders: state.orders.map((x) => (x.id === id ? stamp(x, 'ready', { by: state.session.id }) : x)), outbox: notifyPatient(o, `Order ${o.id} is ready for pickup`, `Your medicines are packed at MediVault Central, MG Road. Amount: ₹${o.total}. Show code ${o.id.slice(-4)} at the counter.`) })
  return r
}
export function rejectOrder(id, reason) {
  const o = state.orders.find((x) => x.id === id)
  set({ orders: state.orders.map((x) => (x.id === id ? stamp(x, 'rejected', { note: reason }) : x)), outbox: notifyPatient(o, `Order ${o.id} could not be fulfilled`, reason), audit: audit(state.session, 'orders.reject', 'ALLOWED', `${id}: ${reason}`) })
}
export function completeOrder(id) { set({ orders: state.orders.map((x) => (x.id === id ? stamp(x, 'collected') : x)) }) }

// ---------- doctor: prescriptions to a patient ID ----------
export const patientByPid = (pid) => state.users.find((u) => u.role === 'patient' && u.pid?.toUpperCase() === pid.trim().toUpperCase())

/** Doctor issues a prescription to a registered patient: digital (items) or photo (image). */
export function createPrescription({ patientId, items = [], image = null, diagnosis = '', notes = '' }) {
  const user = state.session
  if (!['doctor', 'admin'].includes(user?.role)) { set({ audit: audit(user, 'prescription.create', 'DENIED', 'Only doctors can issue prescriptions') }); return { ok: false, reason: 'Only doctors can issue prescriptions' } }
  const p = userById(patientId)
  if (!p || p.role !== 'patient') return { ok: false, reason: 'Select a registered patient' }
  if (!items.length && !image) return { ok: false, reason: 'Add at least one medicine or upload the prescription photo' }
  const id = 'RX-' + (Math.max(7100, ...state.prescriptions.map((r) => +r.id.replace(/\D/g, '') || 0)) + 1)
  const rx = { id, patientId, patient: p.name, age: p.age, doctor: user.id, items, image, diagnosis, notes, kind: image ? 'photo' : 'digital', status: 'pending', at: now() }
  set({
    prescriptions: [rx, ...state.prescriptions],
    audit: audit(user, 'prescription.create', 'ALLOWED', `${id} → ${p.pid} (${rx.kind}${items.length ? ', ' + items.length + ' items' : ''})`),
    feed: pushFeed({ kind: 'in', text: `${user.name} issued ${id} to ${p.name}`, by: user.name }),
    outbox: [{ id: uid('n'), at: now(), channel: 'sms', to: p.phone, subject: `New prescription ${id} from ${user.name}`, body: `Your prescription is ready at MediVault. Order it from the app or show ID ${p.pid} at the counter.`, status: 'delivered', trigger: 'event' }, ...state.outbox].slice(0, 100),
  })
  return { ok: true, rx }
}

export function registerPatient({ name, age, gender, phone, allergies = [] }) {
  const user = state.session
  if (!['doctor', 'admin', 'pharmacist'].includes(user?.role)) return { ok: false, reason: 'Not permitted' }
  if (!name?.trim() || !/^\+?[\d\s]{10,15}$/.test(phone || '')) return { ok: false, reason: 'Enter a name and a valid phone number' }
  if (state.users.some((u) => u.phone.replace(/\D/g, '').slice(-10) === phone.replace(/\D/g, '').slice(-10))) return { ok: false, reason: 'A patient with this phone number already exists' }
  const n = 1000 + state.users.filter((u) => u.role === 'patient').length + 1
  const p = { id: uid('u'), pid: 'PAT-' + n, name: name.trim(), email: '', role: 'patient', phone: phone.trim(), active: true, age: +age || null, gender, allergies }
  set({ users: [...state.users, p], audit: audit(user, 'patients.register', 'ALLOWED', `${p.pid} ${p.name}`) })
  return { ok: true, patient: p }
}

// ---------- notifications ----------
function composeMessage(s) {
  const low = state.medicines.filter((m) => stockOf(m.id) < m.reorderLevel)
  const exp = state.batches.filter((b) => b.qty > 0 && new Date(b.expiry) > Date.now() && new Date(b.expiry) - Date.now() < 30 * 86400000)
  if (s.type === 'low_stock') return { subject: `⚠ ${low.length} medicines below reorder level`, body: low.slice(0, 8).map((m) => `• ${m.name}: ${stockOf(m.id)} (min ${m.reorderLevel})`).join('\n') || 'All good.' }
  if (s.type === 'expiry') return { subject: `${exp.length} batches expire within 30 days`, body: exp.slice(0, 8).map((b) => `• ${med(b.medicineId).name} ${b.batchNo} — ${new Date(b.expiry).toLocaleDateString()} (${b.qty})`).join('\n') }
  if (s.type === 'daily_summary') {
    const today = state.transactions.filter((t) => t.type === 'OUT' && new Date(t.at).toDateString() === new Date().toDateString())
    return { subject: `Daily summary: ${today.length} dispatches`, body: `Units out: ${today.reduce((a, t) => a + t.qty, 0)}\nRevenue: ₹${today.reduce((a, t) => a + t.value, 0).toFixed(0)}\nLow stock items: ${low.length}` }
  }
  return { subject: 'Monthly usage, stock & compliance report', body: 'PDF report attached (auto-generated).' }
}

export function runSchedule(id, manual = true) {
  const s = state.schedules.find((x) => x.id === id)
  const msg = composeMessage(s)
  const entry = { id: uid('n'), at: now(), scheduleId: id, channel: s.channel, to: s.recipients, ...msg, status: 'delivered', trigger: manual ? 'manual' : 'auto' }
  set({ outbox: [entry, ...state.outbox].slice(0, 100), schedules: state.schedules.map((x) => (x.id === id ? { ...x, lastRun: now() } : x)) })
  return entry
}
export function upsertSchedule(s) { set({ schedules: s.id && state.schedules.some((x) => x.id === s.id) ? state.schedules.map((x) => (x.id === s.id ? s : x)) : [...state.schedules, { ...s, id: uid('s'), lastRun: null }] }) }
export function deleteSchedule(id) { set({ schedules: state.schedules.filter((s) => s.id !== id) }) }

function checkThresholds(ids) {
  // event-driven: the moment a dispatch pushes stock under the reorder level,
  // the pharmacist is notified automatically (email + SMS)
  const hits = ids.map(med).filter((m) => stockOf(m.id) < m.reorderLevel)
  if (!hits.length) return
  const pharm = state.users.filter((u) => u.role === 'pharmacist')
  const entries = hits.map((m) => ({ id: uid('n'), at: now(), channel: 'sms', to: pharm.map((p) => p.phone).join(', '), subject: `Auto-alert: ${m.name} low`, body: `${m.name} at ${stockOf(m.id)} units (reorder level ${m.reorderLevel}). Reorder suggested.`, status: 'delivered', trigger: 'event' }))
  set({ outbox: [...entries, ...state.outbox].slice(0, 100) })
}

// ---------- backup ----------
export function backupNow(type = 'manual') {
  const snapshot = { ...state, session: undefined, theme: undefined, feed: undefined }
  const json = JSON.stringify(snapshot)
  const entry = { id: uid('bk'), at: now(), type, status: 'success', sizeKB: Math.round(json.length / 1024), location: CLOUD ? 'supabase-storage://backups/manual' : 'browser + download', tables: 9 }
  set({ backups: [entry, ...state.backups].slice(0, 30), audit: audit(state.session, 'backup.create', 'ALLOWED', `${entry.sizeKB} KB snapshot`) })
  return { entry, json }
}
export function restore(json) {
  const data = JSON.parse(json)
  if (!data.medicines || !data.batches) throw new Error('Not a MediVault backup file')
  set({ ...data, session: state.session, theme: state.theme, audit: audit(state.session, 'backup.restore', 'ALLOWED', 'Restored from file') })
}

// ---------- live simulation (demo) / realtime (cloud) ----------
let started = false
export function startLive() {
  if (started) return; started = true
  if (CLOUD) {
    const refresh = async () => { const d = await loadAll(); set({ medicines: d.medicines, batches: d.batches, pharmacies: d.pharmacies, network: d.network, transactions: d.transactions, prescriptions: d.prescriptions, schedules: d.schedules, backups: d.backups }) }
    refresh().catch(console.error); cloudSubscribe(() => refresh()); return
  }
  setInterval(() => {
    if (document.hidden) return
    const ph = state.pharmacies[1 + Math.floor(Math.random() * (state.pharmacies.length - 1))]
    const m = state.medicines[Math.floor(Math.random() * state.medicines.length)]
    const cur = state.network[ph.id]?.[m.id] ?? 0
    const delta = Math.random() < 0.7 ? -Math.ceil(Math.random() * 6) : Math.ceil(Math.random() * 40)
    const next = Math.max(0, cur + delta)
    set({ network: { ...state.network, [ph.id]: { ...state.network[ph.id], [m.id]: next } }, feed: pushFeed({ kind: delta < 0 ? 'net-out' : 'net-in', text: `${ph.name}: ${m.name} ${delta < 0 ? '' : '+'}${delta} → ${next}`, ph: ph.id }) })
  }, 4500)
  // daily auto-backup emulation: if none in the last 24h, create one
  const last = state.backups[0]
  if (!last || Date.now() - new Date(last.at) > 86400000) backupNow('auto')
}
