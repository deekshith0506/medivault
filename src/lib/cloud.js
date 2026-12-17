// Cloud database adapter (Supabase = managed PostgreSQL + Realtime + Storage).
// Enabled automatically when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are set.
import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const supabase = url && key ? createClient(url, key) : null
export const CLOUD = !!supabase

const camel = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), v]))

export async function loadAll() {
  const tables = ['medicines', 'batches', 'pharmacies', 'transactions', 'prescriptions', 'schedules', 'backups', 'audit_log', 'profiles']
  const res = await Promise.all(tables.map((t) => supabase.from(t).select('*')))
  const out = {}
  res.forEach((r, i) => { if (r.error) throw r.error; out[tables[i]] = r.data.map(camel) })
  const { data: ns } = await supabase.from('network_stock').select('*')
  const network = {}
  ;(ns || []).forEach((r) => { (network[r.pharmacy_id] ||= {})[r.medicine_id] = r.qty })
  return { ...out, network }
}

// Atomic FEFO issue with server-side role check (see supabase/schema.sql)
export const rpcIssue = (items, rxRef) => supabase.rpc('issue_medicine', { p_items: items.map((i) => ({ medicine_id: i.medicineId, qty: i.qty })), p_rx_ref: rxRef || null })
export const rpcReceive = (b) => supabase.from('batches').insert({ medicine_id: b.medicineId, batch_no: b.batchNo, qty: b.qty, expiry: b.expiry, supplier: b.supplier, rack: b.rack })
export const rpcBackup = () => supabase.functions.invoke('backup-now')
export const rpcRunSchedule = (id) => supabase.functions.invoke('stock-alerts', { body: { scheduleId: id } })

export function subscribe(onChange) {
  const ch = supabase.channel('live-stock')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'batches' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'network_stock' }, onChange)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'transactions' }, onChange)
    .subscribe()
  return () => supabase.removeChannel(ch)
}
