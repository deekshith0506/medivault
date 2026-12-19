// Prescription reading: 1) Claude vision for handwriting (AI), 2) local parser for printed text.
import { CLOUD, supabase } from './cloud.js'

const KEY_STORE = 'medivault:anthropic-key'
export const getApiKey = () => { try { return localStorage.getItem(KEY_STORE) || '' } catch { return '' } }
export const setApiKey = (k) => { try { k ? localStorage.setItem(KEY_STORE, k.trim()) : localStorage.removeItem(KEY_STORE) } catch {} }
// The server-side Claude reader is optional: set VITE_RX_FUNCTION=1 after deploying supabase/functions/read-prescription.
const RX_FN = CLOUD && import.meta.env.VITE_RX_FUNCTION === '1'
export const aiAvailable = () => RX_FN || !!getApiKey()

// JSON schema the model must answer in (structured outputs)
export const RX_SCHEMA = {
  type: 'object',
  properties: {
    patient_name: { type: 'string' },
    doctor_name: { type: 'string' },
    date: { type: 'string' },
    is_prescription: { type: 'boolean' },
    medicines: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          written_as: { type: 'string' },
          interpreted_name: { type: 'string' },
          catalog_id: { type: 'string' },
          dosage_pattern: { type: 'string' },
          duration_days: { type: 'integer' },
          quantity: { type: 'integer' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
        },
        required: ['written_as', 'interpreted_name', 'catalog_id', 'dosage_pattern', 'duration_days', 'quantity', 'confidence'],
        additionalProperties: false,
      },
    },
  },
  required: ['patient_name', 'doctor_name', 'date', 'is_prescription', 'medicines'],
  additionalProperties: false,
}

export function buildPrompt(medicines) {
  const catalog = medicines.map((m) => `${m.id} | ${m.name} ${m.strength} ${m.form} | generic: ${m.generic}${m.brands?.length ? ' | brands: ' + m.brands.join(', ') : ''}`).join('\n')
  return `You are assisting a pharmacist in India. Read the attached prescription image, which is usually handwritten.

For every medicine the doctor prescribed:
- written_as: exactly what you can read (e.g. "Cap Pan DSR", "Tab Montek LC").
- interpreted_name: the medicine you believe it is (brand and/or generic).
- catalog_id: the id from the pharmacy catalog below that is the same medicine (match brand OR generic; Indian brand names like "Pan 40" = Pantoprazole 40 mg, "Pan-D"/"Pan DSR" = Pantoprazole + Domperidone, "Montek LC" = Montelukast + Levocetirizine, "Dolo"/"Crocin" = Paracetamol). Use "" if it is not in the catalog.
- dosage_pattern: as written, e.g. "1-0-1", "0-0-1", "SOS", "BD".
- duration_days: number of days (e.g. "x3d" = 3, "x 1 week" = 7). Use 0 if not written.
- quantity: units to dispense = doses per day × days for tablets/capsules (1-0-1 for 3 days = 6). For syrups, inhalers, creams and injections use the number of packs (default 1). If no duration is written, use one strip of 10.
- confidence: "high" if clearly legible, "medium" if likely, "low" if guessing.

Ignore printed clinic headers, timings, addresses, the pharmacy stamp, and clinical notes such as BP or GRBS readings — they are not medicines. Set is_prescription to false if the image is not a prescription. Never invent medicines that are not written.

Pharmacy catalog (id | product | generic | brands):
${catalog}`
}

async function toBase64(dataUrl) {
  // downscale large phone photos to keep the request small (max 1600px)
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = dataUrl })
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height))
  const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale)
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.9).split(',')[1]
}

/** Read a prescription image with Claude. Returns the parsed JSON (RX_SCHEMA). */
export async function readWithAI(dataUrl, medicines) {
  const data = await toBase64(dataUrl)
  if (RX_FN) { // production: API key stays on the server (supabase/functions/read-prescription)
    const { data: out, error } = await supabase.functions.invoke('read-prescription', { body: { image: data, mediaType: 'image/jpeg' } })
    if (error) throw new Error(error.message)
    return out
  }
  const apiKey = getApiKey()
  if (!apiKey) throw new Error('NO_KEY')
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  // Demo mode only: the key the user pasted is kept in this browser and sent straight to Anthropic.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true })
  const response = await client.beta.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: RX_SCHEMA } },
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } },
        { type: 'text', text: buildPrompt(medicines) },
      ],
    }],
  })
  if (response.stop_reason === 'refusal') throw new Error('The AI declined to read this image.')
  if (response.stop_reason === 'max_tokens') throw new Error('The AI response was cut off — try a tighter photo of the prescription.')
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('')
  return JSON.parse(text)
}

// ---------------- local (offline) parser for printed / typed text ----------------
const norm = (x) => x.toLowerCase().replace(/[^a-z0-9 ]/g, ' ')
function lev(a, b) { const m = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) m[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return m[a.length][b.length] }

/** Quantity from dose pattern + duration: "1-0-1 x3d" → 6, "x 15" → 15, "10 tab" → 10 */
export function quantityFrom(line, form = 'Tablet') {
  const dose = line.match(/(\d(?:\.\d)?|½)\s*[-–]\s*(\d(?:\.\d)?|½)\s*[-–]\s*(\d(?:\.\d)?|½)/)
  const days = line.match(/(?:[x×]\s*|for\s+)(\d+)\s*(?:d\b|days?|day)/i) || line.match(/(\d+)\s*(?:d\b|days?)/i)
  const weeks = line.match(/(?:[x×]\s*|for\s+)(\d+)\s*(?:w|wk|weeks?)/i)
  // a dose read with a digit missing ("0-1" for "0-0-1") still tells us the daily total
  const dose2 = !dose && line.match(/(?<![\d-])(\d)\s*-\s*(\d)(?![\d-])/)
  const perDay = dose ? dose.slice(1, 4).reduce((a, v) => a + (v === '½' ? 0.5 : +v), 0) : dose2 ? +dose2[1] + +dose2[2] : null
  const nDays = days ? +days[1] : weeks ? +weeks[1] * 7 : null
  if (!['Tablet', 'Capsule'].includes(form)) return 1
  if (perDay && nDays) return Math.max(1, Math.ceil(perDay * nDays))
  const explicit = line.match(/(?:qty|#|nos?\.?)\s*[:\-]?\s*(\d+)/i) || line.match(/\b(\d+)\s*(?:tabs?|caps?|tablets|capsules|units)\b/i) || (!dose && line.match(/[x×]\s*(\d+)\b(?!\s*(?:d\b|days?|w))/i))
  if (explicit) return Math.min(+explicit[1], 500)
  if (perDay) return Math.ceil(perDay * 5) // dose given, duration missing → assume 5 days
  return 10
}

/** Match free text against catalog names, generics and Indian brand names. */
export function matchMedicine(text, medicines, threshold = 0.74) {
  const words = norm(text).split(/\s+/).filter((w) => w.length >= 3)
  let best = null
  const flat = ' ' + norm(text.replace(/([a-z])(\d)|(\d)([a-z])/gi, '$1$3 $2$4')).replace(/\s+/g, ' ') + ' '   // "DSR1-0-0" → "DSR 1-0-0"
  for (const m of medicines) {
    // exact multi-word phrase (e.g. "pan dsr", "montek lc") beats single-word fuzzy hits
    for (const full of [m.name, ...(m.brands || [])].map((k) => norm(k).replace(/\s+/g, ' ').trim())) {
      if (full.includes(' ') && flat.includes(' ' + full + ' ')) { const score = 1 + full.length / 100; if (!best || score > best.score) best = { m, score } }
    }
    const keys = [m.name, m.generic, ...(m.brands || [])].map((k) => norm(k).split(' ')[0]).filter((k) => k.length >= 3)
    for (const key of keys) for (const w of words) {
      const score = w === key ? 1 : 1 - lev(w, key) / Math.max(w.length, key.length)
      if (score >= threshold && (!best || score > best.score)) best = { m, score }
    }
  }
  return best
}

export function parsePrescription(text, medicines) {
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean)
  const items = [], seen = new Set()
  const rx = text.match(/RX[-\s]?\d{3,6}/i)?.[0]?.toUpperCase().replace(/\s/, '-')
  const patient = text.match(/(?:patient|name|mr\.?|mrs\.?|ms\.?)\s*[:\-.]?\s*([A-Za-z.]+(?: [A-Za-z.]+)*?)(?=\s{2,}|\s+age\b|\s+date\b|\n|$)/i)?.[1]?.trim()
  for (const line of lines) {
    const best = matchMedicine(line, medicines)
    if (best && !seen.has(best.m.id)) {
      seen.add(best.m.id)
      items.push({ medicineId: best.m.id, qty: quantityFrom(line, best.m.form), confidence: Math.round(best.score * 100), writtenAs: line.slice(0, 60) })
    }
  }
  return { items, rx, patient }
}

/** Improve photos for OCR: upscale, greyscale, stretch contrast. */
export async function enhanceForOCR(dataUrl) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = dataUrl })
  const scale = Math.max(1, 2000 / Math.max(img.width, img.height))
  const c = document.createElement('canvas'); c.width = img.width * scale; c.height = img.height * scale
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height)
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data
  let lo = 255, hi = 0
  for (let i = 0; i < p.length; i += 4) { const y = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; p[i] = y; if (y < lo) lo = y; if (y > hi) hi = y }
  const k = 255 / Math.max(1, hi - lo)
  for (let i = 0; i < p.length; i += 4) { const y = Math.min(255, Math.max(0, (p[i] - lo) * k)); p[i] = p[i + 1] = p[i + 2] = y }
  g.putImageData(d, 0, 0)
  return c.toDataURL('image/png')
}

// ---------------- free on-device handwriting reader (no API key) ----------------
let worker = null, seq = 0
const pending = new Map()
function getWorker() {
  if (worker) return worker
  worker = new Worker(new URL('../workers/rxWorker.js', import.meta.url), { type: 'module' })
  worker.onmessage = (e) => { const p = pending.get(e.data.id); if (!p) return; p.onEvent?.(e.data); if (e.data.type === 'result' || e.data.type === 'ready' && p.kind === 'load') { pending.delete(e.data.id); p.resolve(e.data) } else if (e.data.type === 'error') { pending.delete(e.data.id); p.reject(new Error(e.data.message)) } }
  worker.onerror = (e) => { pending.forEach((p) => p.reject(new Error(e.message || 'AI worker crashed'))); pending.clear(); worker = null }
  return worker
}
const call = (kind, payload, onEvent) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject, onEvent, kind }); getWorker().postMessage({ id, type: kind, ...payload }) })

export const FREE_MODEL_MB = 210
/** True when the free model is already in the browser cache (no download needed). */
export async function isFreeModelCached() {
  try { if (!('caches' in self)) return false; const c = await caches.open('transformers-cache'); return (await c.keys()).some((r) => r.url.includes('vision_encoder_q4')) } catch { return false }
}
export const preloadFreeModel = (onEvent) => call('load', {}, onEvent)

const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src })
async function shrinkTo(dataUrl, max = 1600) {
  const img = await loadImg(dataUrl), k = Math.min(1, max / Math.max(img.width, img.height))
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  return { url: c.toDataURL('image/jpeg', 0.92), canvas: c }
}

/** Group OCR text boxes into prescription lines (same baseline → same line). */
export function groupRows(lines) {
  const sorted = [...lines].sort((a, b) => (a.box[1] + a.box[3]) / 2 - (b.box[1] + b.box[3]) / 2)
  const rows = []
  for (const l of sorted) {
    const h = l.box[3] - l.box[1], cy = (l.box[1] + l.box[3]) / 2
    const row = rows.find((r) => Math.abs(r.cy - cy) < Math.max(12, Math.min(h, r.h) * 0.6))
    if (row) { row.parts.push(l); row.box = [Math.min(row.box[0], l.box[0]), Math.min(row.box[1], l.box[1]), Math.max(row.box[2], l.box[2]), Math.max(row.box[3], l.box[3])]; row.cy = (row.box[1] + row.box[3]) / 2; row.h = row.box[3] - row.box[1] }
    else rows.push({ parts: [l], box: [...l.box], cy, h })
  }
  return rows.map((r) => ({ text: r.parts.sort((a, b) => a.box[0] - b.box[0]).map((p) => p.text).join('  '), box: r.box }))
}

/** Fix typical handwriting OCR slips inside dose patterns: O→0, l/I/|→1, ×→x, stray spaces. */
export function normalizeDose(t) {
  return t.replace(/×/g, 'x')
    .replace(/(?<=[\d\s-])[oO](?=[\s-]|$)|(?<=^|[\s-])[oO](?=[\s]*-)/g, '0')
    .replace(/(?<=[\d\s-])[lI|](?=[\s-]|$)|(?<=^|[\s-])[lI|](?=[\s]*-)/g, '1')
    .replace(/(?<![\d.])([0-2½])\s*[-–.\s]\s*([0-2½])\s*[-–.\s]\s*([0-2½])(?![\d.])/g, '$1-$2-$3')   // "1 0-0" → "1-0-0"
    .replace(/(\d)\s*-\s*(\d)(\d)(?!\d)/g, '$1-$2-$3')                                          // "0-01" → "0-0-1"
    .replace(/(?:^|(?<=[\s\d]))[xyvkw×]\s*(\d{1,2})\s*d\b/gi, ' x $1 days')                     // "y3d", "k3d", "w3d" → "x 3 days"
    .replace(/\s{2,}/g, ' ').trim()
}

// ---- handwriting-tolerant name matching ----
const normA = (x) => x.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim()
function jaro(a, b) {
  if (a === b) return 1
  const r = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1), am = [], bm = []; let m = 0
  for (let i = 0; i < a.length; i++) for (let j = Math.max(0, i - r); j < Math.min(b.length, i + r + 1); j++) if (!bm[j] && a[i] === b[j]) { am[i] = bm[j] = true; m++; break }
  if (!m) return 0
  let t = 0, k = 0
  for (let i = 0; i < a.length; i++) if (am[i]) { while (!bm[k]) k++; if (a[i] !== b[k]) t++; k++ }
  return (m / a.length + m / b.length + (m - t / 2) / m) / 3
}
const jw = (a, b) => { const j = jaro(a, b); let p = 0; while (p < 4 && a[p] && a[p] === b[p]) p++; return j + p * 0.1 * (1 - j) }
const skel = (s) => s[0] + s.slice(1).replace(/[aeiou]/g, '')
const shape = (s) => s.replace(/[il1|]/g, 'l').replace(/[o0q]/g, 'o').replace(/rn/g, 'm').replace(/[uv]/g, 'u').replace(/[bh]/g, 'b').replace(/[nm]/g, 'n')
function nameScore(raw, key) {
  const a = raw.replace(/ /g, ''), b = key.replace(/ /g, '')
  if (a.length < 3 || b.length < 3) return 0
  const aa = a.slice(0, b.length + 2)
  return Math.max(jw(aa, b), jw(shape(aa), shape(b)) * 0.97, jw(skel(aa), skel(b)) * 0.92)
}
const FORM_WORD = /^(cap|cop|c\wp|cp|tab|lab|iab|tob|t\wb|syp|syr|inj)/
const FORM_OF = (w) => (/^(cap|cop|c\wp|cp)/.test(w) ? 'Capsule' : /^(tab|lab|iab|tob|t\wb)/.test(w) ? 'Tablet' : /^(syp|syr)/.test(w) ? 'Syrup' : /^inj/.test(w) ? 'Injection' : null)

/** Rank catalog medicines for a (possibly misread) prescription line. */
export function rankMedicines(line, medicines) {
  const t = normA(line.replace(/^\s*(?:1ab|10b|1ob|lob|10(?=[a-z]))/i, 'tab '))
  const form = FORM_OF(t)
  const name = t.replace(FORM_WORD, '').trim().split(' ').slice(0, 2).join(' ')
  return medicines.map((m) => {
    let s = Math.max(...[m.name, m.generic, ...(m.brands || [])].map((k) => nameScore(name, normA(k))))
    if (form) s += form === m.form ? 0.08 : -0.1
    return { m, s }
  }).sort((a, b) => b.s - a.s).slice(0, 3)
}

/** Split the zoomed-in text into one segment per medicine (at each Tab/Cap word). */
export function splitSegments(text) {
  return text
    .replace(/([xyvkw×]\s*\d{1,2}\s*d(?:ays?)?)(?=\s*[a-z0-9])/gi, '$1\n')        // a duration ("x3d") ends a medicine entry
    .replace(/(?<=[a-z0-9)\]])(?=(?:tab|1ab|cap|cp)\s*[a-z])/gi, '\n')
    .replace(/\b(?=(?:tab|1ab|cap|syp|inj)\b)/gi, '\n')
    .split('\n').map((x) => normalizeDose(x.trim())).filter((x) => /[a-z]{3}/i.test(x))
}

const MED_HINT = /\b(tab|tabs|cap|caps|syp|syr|syrup|inj|oint|drops?|t\.|c\.)\b|\d\s*-\s*\d/i
// header, patient and vitals lines (also when OCR glues words together, e.g. "CLINICMr", "GowdaDate")
const NOT_MED = /\b(mr|mrs|ms|age|sex|bp|rbs|pulse|spo2|temp|weight|reg|dr|md|sign|mob|phone|road|cross)\b|clinic|hospital|nursing|date\s*[:.]|timing|grbs|mbbs|signature|address|available/i
const DOSE_ONLY = /^[\s\d\-x.]*(days?)?[\s\d\-x.]*$/i

/**
 * Read a prescription photo with the free on-device model, then turn the text
 * into cart lines. Confident matches are added; unsure ones carry ranked
 * suggestions so the pharmacist confirms with one tap.
 */
export async function readHandwritingFree(dataUrl, medicines, onEvent) {
  const { url, canvas } = await shrinkTo(dataUrl)
  const out = await call('read', { image: url }, onEvent)
  const sx = canvas.width / out.width, sy = canvas.height / out.height
  const cropImg = (b, maxH = 56) => {
    const pad = 6, x = Math.max(0, b[0] * sx - pad), y = Math.max(0, b[1] * sy - pad), w = Math.min(canvas.width - x, (b[2] - b[0]) * sx + pad * 2), h = Math.min(canvas.height - y, (b[3] - b[1]) * sy + pad * 2)
    const k = Math.min(1, maxH / h), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k))
    c.getContext('2d').drawImage(canvas, x, y, w, h, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.85)
  }
  const rows = groupRows(out.lines).map((r) => ({ ...r, text: normalizeDose(r.text), crop: cropImg(r.box) }))

  // medicine segments: prefer the zoomed-in pass; otherwise page rows, joining a dose row to the line above it
  let segments = out.bodyText ? splitSegments(out.bodyText) : []
  if (segments.length < 1) {
    segments = []
    rows.forEach((r) => { if (NOT_MED.test(r.text) && !MED_HINT.test(r.text)) return; if (DOSE_ONLY.test(r.text) && segments.length) segments[segments.length - 1] += ' ' + r.text; else if (MED_HINT.test(r.text) || /[a-z]{4}/i.test(r.text)) segments.push(r.text) })
  }

  segments = segments.filter((seg) => !(NOT_MED.test(seg) && !FORM_WORD.test(normA(seg))))   // drop clinic header, patient, vitals
  const items = [], unmatched = [], seen = new Set()
  for (const seg of segments) {
    const exact = matchMedicine(seg, medicines, 0.86)
    const ranked = rankMedicines(seg, medicines)
    const isExact = exact && exact.score >= 0.9
    const [top, second] = isExact ? [{ m: exact.m, s: 1 }, { s: 0 }] : ranked
    const margin = top.s - (second?.s || 0)
    const dose = seg.match(/\d-\d-\d/)?.[0], days = +(seg.match(/(\d+)\s*days?/i)?.[1] || 0)
    const alts = ranked.filter((r) => r.m.id !== top.m.id).slice(0, 2).map((r) => r.m.id)
    if (top.s >= 0.74 && margin >= 0.03 && !seen.has(top.m.id)) {
      seen.add(top.m.id)
      const confidence = top.s >= 0.9 && margin >= 0.08 ? 95 : top.s >= 0.85 ? 75 : 55
      items.push({ medicineId: top.m.id, qty: quantityFrom(seg, top.m.form), confidence, writtenAs: seg, dosage: dose, days, alts })
    } else {
      unmatched.push({ writtenAs: seg, suggestions: ranked.filter((r) => r.s >= 0.55).map((r) => ({ medicineId: r.m.id, qty: quantityFrom(seg, r.m.form) })) })
    }
  }
  rows.forEach((r) => { const it = items.find((i) => normA(r.text).includes(normA(i.writtenAs).slice(0, 6))); if (it) r.medicineId = it.medicineId })
  const joined = rows.map((r) => r.text).join('\n')
  const patient = joined.match(/(?:patient|name|mr\.?|mrs\.?|ms\.?)\s*[:\-.]?\s*([A-Za-z.]+(?: [A-Za-z.]+){0,2})/i)?.[1]?.replace(/\s+(date|age).*$/i, '').trim()
  return { items, unmatched, rows, segments, patient, text: joined + (out.bodyText ? '\n\n[medicine section]\n' + out.bodyText : ''), bodyCrop: out.body ? cropImg(out.body, 360) : null }
}
