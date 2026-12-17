// Prescription reading: 1) Claude vision for handwriting (AI), 2) local parser for printed text.
import { CLOUD, supabase } from './cloud.js'

const KEY_STORE = 'medivault:anthropic-key'
export const getApiKey = () => { try { return localStorage.getItem(KEY_STORE) || '' } catch { return '' } }
export const setApiKey = (k) => { try { k ? localStorage.setItem(KEY_STORE, k.trim()) : localStorage.removeItem(KEY_STORE) } catch {} }
export const aiAvailable = () => CLOUD || !!getApiKey()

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
  if (CLOUD) { // production: API key stays on the server (supabase/functions/read-prescription)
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
  const perDay = dose ? dose.slice(1, 4).reduce((a, v) => a + (v === '½' ? 0.5 : +v), 0) : null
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
  const flat = ' ' + norm(text).replace(/\s+/g, ' ') + ' '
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
