// Global reactive store. DEMO mode persists in the browser and simulates the
// live network; CLOUD mode mirrors Supabase tables + realtime.
import { useSyncExternalStore } from 'react'
import * as S from './seed.js'
import { planIssue } from './issue.js'
import { CLOUD, supabase, loadAll, db, signIn, signUp, lockedReason, subscribe as cloudSubscribe } from './cloud.js'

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
    // demo accounts always take their current name/email from the code, so a rename reaches returning visitors too
    const fix = (u) => { const d = S.USERS.find((x) => x.id === u.id); return d ? { ...u, name: d.name, email: d.email } : u }
    // cloud mode: the sign-in screen always lists the demo accounts from the code; real data loads after sign-in
    const users = CLOUD ? base.users : saved.users.filter((u) => u && S.ROLES[u.role]).map(fix)
    if (!users.length) return base
    const session = saved.session && S.ROLES[saved.session.role] && (CLOUD || users.some((u) => u.id === saved.session.id)) ? fix(saved.session) : null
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
  saveT = setTimeout(save, 150)
  if (!CLOUD && broadcast && bc) bc.postMessage({ type: 'sync', state: { ...state, session: undefined, theme: undefined, palette: undefined } })
}
bc && (bc.onmessage = (e) => { if (e.data?.type === 'sync') { state = { ...state, ...e.data.state, session: state.session, theme: state.theme, palette: state.palette }; emit(false) } })

// set by login(); Layout shows a one-time welcome toast and clears it
export let welcomePending = false
export const takeWelcome = () => { const w = welcomePending; welcomePending = false; return w }

// in cloud mode only preferences + session are kept locally; data always comes from the database
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(CLOUD ? { session: state.session, theme: state.theme, palette: state.palette, users: S.USERS, medicines: state.medicines } : state)) } catch {} }
export function flush() { clearTimeout(saveT); save() }
export const getState = () => state
export function set(patch) { state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) }; emit() }
export function useStore(sel = (s) => s) { return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => sel(state)) }

// ---------- helpers ----------
export const med = (id) => state.medicines.find((m) => m.id === id)
export const userById = (id) => state.users.find((u) => u.id === id)
export const stockOf = (id, batches = state.batches) => batches.filter((b) => b.medicineId === id && new Date(b.expiry) > Date.now()).reduce((a, b) => a + b.qty, 0)

function pushFeed(item) { return [{ id: uid('f'), at: now(), ...item }, ...state.feed].slice(0, 60) }
// run a cloud write in the background; failures show up in the live feed
function cloud(fn, label) {
  if (!CLOUD) return
  Promise.resolve().then(fn).catch((e) => { console.error(label, e); set({ feed: pushFeed({ kind: 'denied', text: `Cloud sync failed (${label}): ${e.message}` }) }) })
}
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : uid('id'))
function audit(user, action, status, detail, mirror = true) {
  if (CLOUD && mirror) db.audit(user, action, status, detail)
  return [{ id: uid('a'), at: now(), user: user?.name || 'anonymous', role: user?.role || '-', action, status, detail }, ...state.audit].slice(0, 500)
}

// ---------- actions ----------
export async function login(userId, password) {
  let u = userById(userId)
  if (CLOUD) { // real Supabase Auth: the JWT carries the user id that RLS + issue_medicine() check
    const res = await signIn(u.email, password)
    if (res.error) return { ok: false, reason: res.error }
    u = res.user
    set({ cloudReady: false })
  }
  welcomePending = true
  set({ session: u, audit: audit(u, 'auth.login', 'ALLOWED', 'Signed in') }); flush(); return { ok: true }
}
const nextPid = () => 'PAT-' + (Math.max(1000, ...state.users.map((u) => +(u.pid || '').replace(/\D/g, '') || 0)) + 1)
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/** Sign in with any account's email + password (demo buttons use login()). */
export async function loginEmail(email, password) {
  email = (email || '').trim().toLowerCase()
  if (!EMAIL.test(email) || !password) return { ok: false, reason: 'Enter your email and password' }
  let u
  if (CLOUD) {
    const res = await signIn(email, password)
    if (res.error) return { ok: false, reason: /invalid login/i.test(res.error) ? 'Wrong email or password' : res.error }
    u = res.user; set({ cloudReady: false })
  } else {
    u = state.users.find((x) => x.email?.toLowerCase() === email)
    if (!u || password !== (u.password || 'demo-password')) return { ok: false, reason: 'Wrong email or password' }
    if (u.active === false) return { ok: false, reason: lockedReason(u.verification, u.role, u.reviewNote) }
  }
  welcomePending = true
  set({ session: u, audit: audit(u, 'auth.login', 'ALLOWED', 'Signed in with email') }); flush(); return { ok: true }
}

/**
 * Self-registration. Patients can use the app straight away; doctors and pharmacists submit their
 * registration credentials and stay locked until an admin verifies and approves them.
 */
export async function signUpUser(f) {
  const role = ['doctor', 'pharmacist'].includes(f.role) ? f.role : 'patient', staff = role !== 'patient'
  const email = (f.email || '').trim().toLowerCase(), name = (f.name || '').trim(), phone = (f.phone || '').trim()
  if (name.length < 2) return { ok: false, reason: 'Enter your full name' }
  if (!EMAIL.test(email)) return { ok: false, reason: 'Enter a valid email address' }
  if (!/^\+?[\d\s]{10,15}$/.test(phone)) return { ok: false, reason: 'Enter a valid 10-digit phone number' }
  if ((f.password || '').length < 8) return { ok: false, reason: 'Password must be at least 8 characters' }
  if (f.password !== f.confirm) return { ok: false, reason: 'Passwords do not match' }
  if (staff && !(f.regNo || '').trim()) return { ok: false, reason: `Enter your ${role === 'doctor' ? 'medical council' : 'pharmacy council'} registration number` }
  if (staff && !(f.council || '').trim()) return { ok: false, reason: 'Select the council you are registered with' }
  if (staff && !(f.qualification || '').trim()) return { ok: false, reason: 'Enter your qualification' }
  const age = /^\d{1,3}$/.test(String(f.age || '')) ? +f.age : null
  const allergies = staff ? [] : (f.allergies || '').split(',').map((a) => a.trim()).filter(Boolean).slice(0, 10)
  const credentials = staff ? { regNo: f.regNo.trim(), council: f.council.trim(), qualification: f.qualification.trim(), workplace: (f.workplace || '').trim() } : null
  if (CLOUD) {
    const res = await signUp({ email, password: f.password, name, phone, role, age, gender: f.gender || '', allergies, ...(credentials || {}) })
    if (res.error) return { ok: false, reason: res.error }
    if (res.pending) return { ok: true, pending: true }
    if (res.confirm) return { ok: true, confirm: true }
    welcomePending = true; set({ session: res.user, cloudReady: false }); flush(); return { ok: true }
  }
  if (state.users.some((u) => u.email?.toLowerCase() === email)) return { ok: false, reason: 'An account with this email already exists. Sign in instead.' }
  const u = { id: newId(), name, email, phone, role, active: !staff, verification: staff ? 'pending' : 'approved', credentials, pid: staff ? undefined : nextPid(), age, gender: f.gender || '', allergies, password: f.password, requestedAt: now() }
  set({ users: [...state.users, u], audit: audit(u, staff ? 'auth.signup.request' : 'auth.signup', 'ALLOWED', staff ? `${role} registration ${credentials.regNo} awaiting approval` : `${u.pid} self-registered`) })
  if (staff) { flush(); return { ok: true, pending: true } }
  welcomePending = true; set({ session: u }); flush(); return { ok: true }
}

/** Admin verifies a doctor/pharmacist registration: approve unlocks the account, reject keeps it locked. */
export function reviewRegistration(id, approve, note = '') {
  const admin = state.session, u = userById(id)
  if (admin?.role !== 'admin') { set({ audit: audit(admin, 'users.verify', 'DENIED', 'Only admin can verify registrations') }); return { ok: false, reason: 'Only the admin can approve registrations' } }
  if (!u || u.verification !== 'pending') return { ok: false, reason: 'No pending registration' }
  if (!approve && !note.trim()) return { ok: false, reason: 'Give a reason for rejecting' }
  const patch = approve ? { active: true, verification: 'approved', reviewNote: null } : { active: false, verification: 'rejected', reviewNote: note.trim() }
  cloud(() => db.update('profiles', id, patch), approve ? 'approve registration' : 'reject registration')
  set({ users: state.users.map((x) => (x.id === id ? { ...x, ...patch } : x)), audit: audit(admin, approve ? 'users.verify.approve' : 'users.verify.reject', 'ALLOWED', `${u.name} · ${u.role} · reg ${u.credentials?.regNo || '-'}${approve ? '' : ` · ${note.trim()}`}`) })
  return { ok: true }
}

export function logout() { if (CLOUD) { supabase.auth.signOut(); set({ ...fresh(), users: state.users, theme: state.theme, palette: state.palette, session: null, cloudReady: false }) } else set({ session: null }); flush() }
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
    try { await db.issue(items, rxRef) } catch (e) {
      set({ audit: audit(user, 'inventory.issue', 'DENIED', e.message, false), feed: pushFeed({ kind: 'denied', text: `Blocked by database: ${e.message}`, by: user?.name }) })
      return { ok: false, code: 'DENIED', reason: e.message, steps: [...result.steps, { ok: false, step: 'database', msg: e.message }] }
    }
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
    // in cloud mode the database function writes its own audit row, so it isn't mirrored again
    audit: audit(user, 'inventory.issue', 'ALLOWED', `${rxRef || 'OTC'} · ${result.plan.map((p) => `${p.medicine.name}×${p.qty}`).join(', ')}`, false),
    feed: pushFeed({ kind: 'out', text: `Dispatched ${result.plan.map((p) => `${p.medicine.name} ×${p.qty}`).join(', ')}`, by: user.name }),
  })
  checkThresholds(result.plan.map((p) => p.medicine.id))
  const invoice = { no: 'INV-' + Date.now().toString().slice(-8), at: now(), by: user.name, rxRef: rxRef || null, patient: patient || rxPatient?.name || 'Walk-in customer',
    lines: result.plan.flatMap((p) => p.allocations.map((a) => ({ name: p.medicine.name, strength: p.medicine.strength, category: p.medicine.category, schedule: p.medicine.schedule, batch: a.batchNo, expiry: a.expiry, qty: a.take, price: p.medicine.price }))) }
  return { ...result, invoice }
}

export async function receiveStock(b) {
  const user = state.session
  if (!['admin', 'manager'].includes(user?.role)) { set({ audit: audit(user, 'inventory.receive', 'DENIED', 'Role not permitted') }); return { ok: false, reason: 'Your role cannot receive stock' } }
  if (CLOUD) {
    try {
      await db.insert('batches', { medicineId: b.medicineId, batchNo: b.batchNo, qty: b.qty, expiry: b.expiry.slice(0, 10), supplier: b.supplier, rack: b.rack })
      await db.insert('transactions', { type: 'IN', medicineId: b.medicineId, qty: b.qty, by: user.id, ref: b.batchNo, value: +(b.qty * med(b.medicineId).price).toFixed(2) })
    } catch (e) { return { ok: false, reason: e.message } }
  }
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
  cloud(async () => { if (!expired.length) return; await db.updateMany('batches', expired.map((b) => b.id), { qty: 0, disposed: true }); await db.insert('transactions', tx.map(({ id, ...t }) => t)) }, 'dispose')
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
  cloud(() => db.insert('orders', { id: o.id, patientId: o.patientId, pharmacyId: o.pharmacyId, items: o.items, rxRef: o.rxRef, rxImage: o.rxImage, total: o.total, status: o.status, history: o.history }), 'place order')
  set({ orders: [o, ...state.orders], audit: audit(user, 'orders.place', 'ALLOWED', `${o.id} · ${items.length} items`), feed: pushFeed({ kind: 'in', text: `New online order ${o.id} from ${user.name}`, by: user.name }) })
  return { ok: true, order: o }
}
export function cancelOrder(id) {
  const o = state.orders.find((x) => x.id === id)
  if (!o || o.status !== 'placed' || o.patientId !== state.session?.id) return
  const c = stamp(o, 'cancelled'); cloud(() => db.update('orders', id, { status: c.status, history: c.history }), 'cancel order')
  set({ orders: state.orders.map((x) => (x.id === id ? c : x)) })
}
/** Pharmacist accepts: runs the same issue algorithm (RBAC + Rx + FEFO). */
export async function fulfilOrder(id) {
  const o = state.orders.find((x) => x.id === id)
  const rxRef = o.rxRef || (o.rxImage ? 'RX-UPLOAD-' + o.id : null)
  const r = await issueMedicine({ items: o.items, rxRef, patient: userById(o.patientId).name })
  if (r.ok) { const rd = stamp(o, 'ready', { by: state.session.id }); cloud(() => db.update('orders', id, { status: rd.status, history: rd.history, by: rd.by }), 'pack order') }
  if (r.ok) set({ orders: state.orders.map((x) => (x.id === id ? stamp(x, 'ready', { by: state.session.id }) : x)), outbox: notifyPatient(o, `Order ${o.id} is ready for pickup`, `Your medicines are packed at MediVault Central, MG Road. Amount: ₹${o.total}. Show code ${o.id.slice(-4)} at the counter.`) })
  return r
}
export function rejectOrder(id, reason) {
  const o = state.orders.find((x) => x.id === id)
  const rj = stamp(o, 'rejected', { note: reason }); cloud(() => db.update('orders', id, { status: rj.status, history: rj.history, note: reason }), 'reject order')
  set({ orders: state.orders.map((x) => (x.id === id ? rj : x)), outbox: notifyPatient(o, `Order ${o.id} could not be fulfilled`, reason), audit: audit(state.session, 'orders.reject', 'ALLOWED', `${id}: ${reason}`) })
}
export function completeOrder(id) {
  const o = state.orders.find((x) => x.id === id); if (!o) return
  const c = stamp(o, 'collected'); cloud(() => db.update('orders', id, { status: c.status, history: c.history }), 'complete order')
  set({ orders: state.orders.map((x) => (x.id === id ? c : x)) })
}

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
  cloud(() => db.insert('prescriptions', { id: rx.id, patientId: rx.patientId, patient: rx.patient, age: rx.age, doctor: rx.doctor, items: rx.items, image: rx.image, diagnosis: rx.diagnosis, notes: rx.notes, kind: rx.kind, status: rx.status }), 'prescription')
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
  const p = { id: newId(), pid: 'PAT-' + n, name: name.trim(), email: '', role: 'patient', phone: phone.trim(), active: true, age: +age || null, gender, allergies }
  cloud(() => db.insert('profiles', { id: p.id, name: p.name, phone: p.phone, role: 'patient', active: true, patientCode: p.pid, age: p.age, gender: p.gender, allergies: p.allergies }), 'register patient')
  set({ users: [...state.users, p], audit: audit(user, 'patients.register', 'ALLOWED', `${p.pid} ${p.name}`) })
  return { ok: true, patient: p }
}

/** Admin changes a user's role or status (audited, saved to the cloud). */
export function updateUser(id, patch, msg) {
  cloud(() => db.update('profiles', id, patch), 'update user')
  set({ users: state.users.map((u) => (u.id === id ? { ...u, ...patch } : u)), audit: audit(state.session, 'users.update', 'ALLOWED', msg) })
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
  cloud(() => db.update('schedules', id, { lastRun: now() }), 'schedule run')
  set({ outbox: [entry, ...state.outbox].slice(0, 100), schedules: state.schedules.map((x) => (x.id === id ? { ...x, lastRun: now() } : x)) })
  return entry
}
export function upsertSchedule(sc) {
  const exists = sc.id && state.schedules.some((x) => x.id === sc.id)
  const row = exists ? sc : { ...sc, id: newId(), lastRun: null }
  const { name, type, channel, recipients, cron, label, active } = row
  cloud(() => (exists ? db.update('schedules', row.id, { name, type, channel, recipients, cron, label, active }) : db.insert('schedules', { id: row.id, name, type, channel, recipients, cron, label, active })), 'save schedule')
  set({ schedules: exists ? state.schedules.map((x) => (x.id === sc.id ? row : x)) : [...state.schedules, row] })
}
export function deleteSchedule(id) { cloud(() => db.remove('schedules', id), 'delete schedule'); set({ schedules: state.schedules.filter((s) => s.id !== id) }) }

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
  if (CLOUD) { entry.id = newId(); entry.location = 'cloud snapshot (downloaded file)'; cloud(() => db.insert('backups', { id: entry.id, type, status: 'success', sizeKb: entry.sizeKB, location: entry.location, tables: 10 }), 'backup') }
  set({ backups: [entry, ...state.backups].slice(0, 30), audit: audit(state.session, 'backup.create', 'ALLOWED', `${entry.sizeKB} KB snapshot`) })
  return { entry, json }
}
export function restore(json) {
  const data = JSON.parse(json)
  if (!data.medicines || !data.batches) throw new Error('Not a MediVault backup file')
  set({ ...data, session: state.session, theme: state.theme, audit: audit(state.session, 'backup.restore', 'ALLOWED', 'Restored from file') })
}

// ---------- live simulation (demo) / realtime (cloud) ----------
let started = false, subscribed = false
export async function refreshCloud() {
  if (!CLOUD || !state.session) return
  try {
    const d = await loadAll()
    const me = d.users.find((u) => u.id === state.session.id)
    set({ ...d, session: me || state.session, cloudReady: true, cloudError: null })
  } catch (e) { console.error(e); set({ cloudReady: true, cloudError: e.message }) }
}
export function startLive() {
  if (CLOUD) {
    refreshCloud()   // load fresh data for whoever just signed in (RLS decides what they see)
    if (!subscribed) { subscribed = true; cloudSubscribe(() => refreshCloud()) }
  }
  if (started) return; started = true
  setInterval(() => {
    if (document.hidden) return
    const ph = state.pharmacies[1 + Math.floor(Math.random() * (state.pharmacies.length - 1))]
    const m = state.medicines[Math.floor(Math.random() * state.medicines.length)]
    const cur = state.network[ph.id]?.[m.id] ?? 0
    const delta = Math.random() < 0.7 ? -Math.ceil(Math.random() * 6) : Math.ceil(Math.random() * 40)
    const next = Math.max(0, cur + delta)
    set({ network: { ...state.network, [ph.id]: { ...state.network[ph.id], [m.id]: next } }, feed: pushFeed({ kind: delta < 0 ? 'net-out' : 'net-in', text: `${ph.name}: ${m.name} ${delta < 0 ? '' : '+'}${delta} → ${next}`, ph: ph.id }) })
  }, 4500)
  // daily auto-backup emulation (demo mode; in the cloud the scheduled Edge Function does this)
  const last = state.backups[0]
  if (!CLOUD && (!last || Date.now() - new Date(last.at) > 86400000)) backupNow('auto')
}
