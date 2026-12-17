// Supabase Edge Function: sends scheduled / event-driven email (Resend) and SMS (Twilio).
// Secrets: RESEND_API_KEY, TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

async function email(to: string[], subject: string, text: string) {
  await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'MediVault <alerts@yourdomain.com>', to, subject, text }) })
}
async function sms(to: string, body: string) {
  const sid = Deno.env.get('TWILIO_SID')!
  await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, { method: 'POST', headers: { Authorization: 'Basic ' + btoa(`${sid}:${Deno.env.get('TWILIO_TOKEN')}`) }, body: new URLSearchParams({ To: to, From: Deno.env.get('TWILIO_FROM')!, Body: body }) })
}
async function send(channel: string, recipients: string, subject: string, body: string) {
  const list = recipients.split(',').map((s) => s.trim()).filter(Boolean)
  if (channel === 'email') await email(list, subject, body)
  else for (const n of list) await sms(n, `${subject}\n${body}`.slice(0, 600))
}

async function lowStock() {
  const { data: meds } = await db.from('medicines').select('id,name,reorder_level')
  const { data: bs } = await db.from('batches').select('medicine_id,qty').gt('qty', 0).gt('expiry', new Date().toISOString().slice(0, 10))
  const stock: Record<string, number> = {}
  bs?.forEach((b) => (stock[b.medicine_id] = (stock[b.medicine_id] || 0) + b.qty))
  return meds!.filter((m) => (stock[m.id] || 0) < m.reorder_level).map((m) => `• ${m.name}: ${stock[m.id] || 0} (min ${m.reorder_level})`)
}

Deno.serve(async (req) => {
  const body = await req.json().catch(() => ({}))
  if (body.event === 'low_stock') {
    const { data: ph } = await db.from('profiles').select('phone,email').eq('role', 'pharmacist').eq('active', true)
    const { data: m } = await db.from('medicines').select('name,reorder_level').eq('id', body.medicine_id).single()
    for (const p of ph ?? []) if (p.phone) await sms(p.phone, `MediVault: ${m!.name} at ${body.stock} units (reorder ${m!.reorder_level}).`)
    return Response.json({ ok: true })
  }
  // cron runner: execute every active schedule whose cron matches this 15-min window
  const { data: schedules } = await db.from('schedules').select('*').eq('active', true)
  const now = new Date()
  for (const s of schedules ?? []) {
    if (body.scheduleId ? s.id !== body.scheduleId : !due(s.cron, now)) continue
    let subject = s.name, text = ''
    if (s.type === 'low_stock') { const l = await lowStock(); subject = `${l.length} medicines below reorder level`; text = l.join('\n') }
    if (s.type === 'expiry') {
      const soon = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10)
      const { data } = await db.from('batches').select('batch_no,qty,expiry,medicines(name)').gt('qty', 0).lte('expiry', soon)
      subject = `${data?.length ?? 0} batches expire within 30 days`; text = (data ?? []).map((b: any) => `• ${b.medicines.name} ${b.batch_no} ${b.expiry} (${b.qty})`).join('\n')
    }
    if (s.type === 'monthly_report') text = 'Open MediVault → Reports to download the PDF for last month.'
    await send(s.channel, s.recipients, subject, text)
    await db.from('schedules').update({ last_run: now.toISOString() }).eq('id', s.id)
  }
  return Response.json({ ok: true })
})

// minimal cron matcher for "m h dom mon dow" with *, */n and numbers (UTC, 15-min tolerance)
function due(expr: string, d: Date) {
  const [mi, h, dom, mon, dow] = expr.split(' ')
  const f = (p: string, v: number, tol = 0) => p === '*' || (p.startsWith('*/') ? v % +p.slice(2) === 0 : Math.abs(+p - v) <= tol)
  return f(mi, d.getUTCMinutes(), 14) && f(h, d.getUTCHours()) && f(dom, d.getUTCDate()) && f(mon, d.getUTCMonth() + 1) && f(dow, d.getUTCDay())
}
