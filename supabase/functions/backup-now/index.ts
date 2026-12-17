// Supabase Edge Function: snapshot all tables to Storage bucket "backups" (JSON), 30-day retention.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const TABLES = ['profiles', 'medicines', 'batches', 'pharmacies', 'network_stock', 'prescriptions', 'transactions', 'schedules', 'audit_log', 'orders']

Deno.serve(async () => {
  const snapshot: Record<string, unknown> = { at: new Date().toISOString() }
  for (const t of TABLES) { const { data, error } = await db.from(t).select('*'); if (error) throw error; snapshot[t] = data }
  const json = JSON.stringify(snapshot)
  const path = `daily/${snapshot.at}.json`
  const { error } = await db.storage.from('backups').upload(path, new Blob([json], { type: 'application/json' }))
  await db.from('backups').insert({ type: 'auto', status: error ? 'failed' : 'success', size_kb: Math.round(json.length / 1024), location: `storage://backups/${path}`, tables: TABLES.length })
  // retention
  const { data: files } = await db.storage.from('backups').list('daily')
  const old = (files ?? []).filter((f) => Date.now() - new Date(f.created_at).getTime() > 30 * 864e5).map((f) => `daily/${f.name}`)
  if (old.length) await db.storage.from('backups').remove(old)
  return Response.json({ ok: !error, path })
})
