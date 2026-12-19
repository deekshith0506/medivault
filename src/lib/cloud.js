// Cloud database adapter (Supabase = managed PostgreSQL + Auth + Realtime).
// Enabled automatically when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are set in .env.
import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const supabase = url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } }) : null
export const CLOUD = !!supabase
export const DEMO_PASSWORD = 'MediVault@123'

const camel = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), v]))
const snake = (r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined).map(([k, v]) => [k.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()), v]))

/** profiles row → the app's user shape */
export const toUser = (p) => ({ id: p.id, name: p.name, email: p.email || '', phone: p.phone || '', role: p.role, active: p.active, pid: p.patient_code || undefined, age: p.age, gender: p.gender, allergies: p.allergies || [], verification: p.verification || 'approved', credentials: p.credentials || null, reviewNote: p.review_note || null })

/** Sign in with Supabase Auth and return the matching profile. */
export async function signIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) return { error: error.message }
  const { data: p, error: e2 } = await supabase.from('profiles').select('*').eq('id', data.user.id).single()
  if (e2 || !p) return { error: 'Signed in, but no MediVault profile is linked to this account. Run supabase/setup.sql.' }
  if (!p.active) { await supabase.auth.signOut(); return { error: lockedReason(p.verification, p.role, p.review_note) } }
  return { user: toUser(p) }
}

/** Why a locked account can't sign in (shared with demo mode). */
export const lockedReason = (verification, role, note) =>
  verification === 'pending' ? `Your ${role} account is waiting for admin verification. You'll be able to sign in once your registration number is approved.`
  : verification === 'rejected' ? `Your ${role} registration was not approved${note ? `: ${note}` : '.'}`
  : 'This account is deactivated. Contact the administrator.'

/**
 * Create an account with Supabase Auth. A database trigger (supabase/signup.sql) creates the profile:
 * patients are active at once; doctors/pharmacists stay locked until an admin approves them.
 */
export async function signUp({ email, password, ...meta }) {
  const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { signup: true, ...meta } } })
  if (error) return { error: /registered/i.test(error.message) ? 'An account with this email already exists. Sign in instead.' : error.message }
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) return { error: 'An account with this email already exists. Sign in instead.' }
  if (meta.role === 'doctor' || meta.role === 'pharmacist') { if (data.session) await supabase.auth.signOut(); return { pending: true } }
  if (!data.session) return { confirm: true }   // "Confirm email" is on in Supabase: user must click the email link first
  const { data: p } = await supabase.from('profiles').select('*').eq('id', data.user.id).single()
  if (!p) return { error: 'Account created, but sign-up is not enabled in the database yet. Run supabase/signup.sql in Supabase.' }
  return { user: toUser(p) }
}

const all = async (table, order) => {
  // page through large tables (PostgREST returns max 1000 rows per request)
  let rows = [], from = 0
  for (;;) {
    let q = supabase.from(table).select('*').range(from, from + 999)
    if (order) q = q.order(order, { ascending: true })
    const { data, error } = await q
    if (error) throw new Error(`${table}: ${error.message}`)
    rows = rows.concat(data); if (data.length < 1000) break; from += 1000
  }
  return rows
}

/** Load everything the signed-in role may see (RLS filters the rest). */
export async function loadAll() {
  const [medicines, batches, pharmacies, ns, transactions, prescriptions, orders, schedules, backups, audit, profiles] = await Promise.all([
    all('medicines'), all('batches'), all('pharmacies'), all('network_stock'), all('transactions', 'at'), all('prescriptions'), all('orders'),
    all('schedules').catch(() => []), all('backups').catch(() => []), all('audit_log').catch(() => []), all('profiles'),
  ])
  const network = {}
  ns.forEach((r) => { (network[r.pharmacy_id] ||= {})[r.medicine_id] = r.qty })
  const nameOf = Object.fromEntries(profiles.map((p) => [p.id, p.name]))
  return {
    medicines: medicines.map((m) => ({ ...camel(m), price: +m.price, brands: m.brands || [] })).sort((a, b) => +a.id.slice(1) - +b.id.slice(1)),
    batches: batches.map((b) => ({ ...camel(b), expiry: new Date(b.expiry + 'T23:59:59').toISOString() })),
    pharmacies: pharmacies.sort((a, b) => +a.id.slice(2) - +b.id.slice(2)),
    network,
    transactions: transactions.map((t) => ({ ...camel(t), value: +t.value })),
    prescriptions: prescriptions.map(camel).sort((a, b) => new Date(b.at) - new Date(a.at)),
    orders: orders.map((o) => ({ ...camel(o), total: +o.total, rxImage: o.rx_image })).sort((a, b) => new Date(b.at) - new Date(a.at)),
    schedules: schedules.map(camel),
    backups: backups.map((b) => ({ ...camel(b), sizeKB: b.size_kb })).sort((a, b) => new Date(b.at) - new Date(a.at)),
    audit: audit.map((a) => ({ id: 'a' + a.id, at: a.at, user: a.user_name || nameOf[a.user_id] || '—', role: a.role || '-', action: a.action, status: a.status, detail: a.detail })).sort((a, b) => new Date(b.at) - new Date(a.at)),
    users: profiles.map(toUser),
  }
}

// ---------- writes (RLS decides what each role may do) ----------
const must = async (p) => { const { data, error } = await p; if (error) throw new Error(error.message); return data }
export const db = {
  issue: async (items, rxRef) => {
    const res = await must(supabase.rpc('issue_medicine', { p_items: items.map((i) => ({ medicine_id: i.medicineId, qty: i.qty })), p_rx_ref: rxRef || null }))
    if (res && res.ok === false) throw new Error(res.reason || res.code)
    return res
  },
  insert: (table, row) => must(supabase.from(table).insert(Array.isArray(row) ? row.map(snake) : snake(row))),
  update: (table, id, patch) => must(supabase.from(table).update(snake(patch)).eq('id', id)),
  updateMany: (table, ids, patch) => must(supabase.from(table).update(snake(patch)).in('id', ids)),
  remove: (table, id) => must(supabase.from(table).delete().eq('id', id)),
  audit: (user, action, status, detail) => supabase.from('audit_log').insert({ user_id: user?.id || null, user_name: user?.name || null, role: user?.role || null, action, status, detail }).then(() => {}, () => {}),
}

/** Realtime: reload when stock, orders or prescriptions change anywhere. */
export function subscribe(onChange) {
  let t
  const bump = () => { clearTimeout(t); t = setTimeout(onChange, 400) }
  const ch = supabase.channel('medivault-live')
  for (const table of ['batches', 'network_stock', 'transactions', 'orders', 'prescriptions']) ch.on('postgres_changes', { event: '*', schema: 'public', table }, bump)
  ch.subscribe()
  return () => supabase.removeChannel(ch)
}
