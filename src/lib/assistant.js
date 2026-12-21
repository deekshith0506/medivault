// MediVault Assistant — a role-aware helper that answers from a curated
// knowledge base plus the app's live data (stock, orders, prescriptions, KPIs).
// It runs fully in the browser: instant, offline, no API key, and it only ever
// reveals data the signed-in role is allowed to see.
import { can } from './rbac.js'
import { ROLES, ALLERGY_GROUPS } from './seed.js'
import { stockMap, computeKPIs, wastageComparison, inr, fmtDate, ago } from './analytics.js'
import { fefoOrder, expiryStatus, daysLeft } from './fefo.js'
import { matchMedicine, rankMedicines } from './rxreader.js'
import { checkInteractions, SEVERITY } from './interactions.js'

// ---------- medicine knowledge base: what it's for · how it's usually taken · caution ----------
const INFO = {
  Paracetamol: ['fever and mild to moderate pain (headache, body ache)', 'adults usually 500–650 mg every 6 hours, not more than 4 g a day', 'avoid with heavy alcohol use or liver disease'],
  Amoxicillin: ['bacterial infections such as throat, ear, chest and urinary infections', 'as prescribed, usually 3 times a day for 5–7 days — finish the full course', 'not for people allergic to penicillin'],
  Azithromycin: ['bacterial infections of the chest, throat, skin and ear', 'usually once a day for 3–5 days', 'can cause stomach upset; tell the doctor about heart rhythm problems'],
  Metformin: ['type 2 diabetes (lowers blood sugar)', 'usually with or after meals', 'may cause stomach upset; doctor checks kidney function'],
  Atorvastatin: ['high cholesterol and heart-attack prevention', 'once a day, often at night', 'report unexplained muscle pain'],
  Amlodipine: ['high blood pressure and angina', 'once a day at the same time', 'may cause ankle swelling'],
  Pantoprazole: ['acidity, heartburn, gastritis and ulcers', 'once a day before breakfast', 'long-term use only on doctor advice'],
  Cetirizine: ['allergies: sneezing, runny nose, itching, hives', 'once a day, usually at night', 'can cause drowsiness'],
  'Insulin Glargine': ['diabetes — long-acting insulin', 'injected once a day at the same time', 'store in a fridge; watch for low sugar'],
  'Salbutamol Inhaler': ['quick relief of asthma and wheezing', '1–2 puffs when needed', 'if needed very often, see a doctor'],
  'ORS Sachet': ['dehydration from diarrhoea, vomiting or heat', 'mix one sachet in 1 litre of clean water; sip often', 'use within 24 hours of mixing'],
  Ibuprofen: ['pain, fever and inflammation', 'after food, usually 400 mg up to 3 times a day', 'avoid with stomach ulcers, kidney disease or NSAID allergy'],
  Ceftriaxone: ['serious bacterial infections (hospital use)', 'injection given by a nurse or doctor', 'not for people with cephalosporin allergy'],
  Alprazolam: ['anxiety and panic disorder', 'strictly as prescribed (Schedule H1)', 'habit-forming; causes drowsiness — no alcohol or driving'],
  Tramadol: ['moderate to severe pain', 'strictly as prescribed (Schedule H1)', 'habit-forming; causes drowsiness'],
  'Morphine Sulphate': ['severe pain (hospital / palliative care)', 'only under medical supervision (Schedule X)', 'controlled narcotic — never sold online'],
  'Vitamin D3': ['vitamin D deficiency, bone health', 'often one 60,000 IU capsule a week as advised', 'do not exceed the advised dose'],
  Losartan: ['high blood pressure and kidney protection in diabetes', 'once a day', 'not in pregnancy'],
  Omeprazole: ['acidity, heartburn and ulcers', 'once a day before breakfast', 'long-term use only on doctor advice'],
  Levothyroxine: ['underactive thyroid (hypothyroidism)', 'once a day on an empty stomach, 30 min before breakfast', 'take at the same time daily'],
  'Dolo Cold Syrup': ['cold with fever, blocked nose and body ache', 'as per the label, usually 3 times a day', 'avoid with other paracetamol products'],
  Ondansetron: ['nausea and vomiting', 'as prescribed, usually up to 3 times a day', 'may cause constipation or headache'],
  'Pan-D': ['acidity with bloating, nausea or reflux', 'once a day before breakfast', 'short courses unless the doctor advises otherwise'],
  'Montek LC': ['allergic rhinitis and allergy-related cough', 'once a day at night', 'can cause drowsiness'],
  Saridon: ['headache and mild pain', '1 tablet when needed, up to 3 a day', 'contains caffeine; not for children under 12'],
  Disprin: ['headache, fever and pain (dissolve in water)', '1–2 tablets dissolved in water after food', 'not for children, stomach ulcers or before surgery'],
  Avil: ['allergic reactions, itching and hives', 'as advised, usually up to 3 times a day', 'causes drowsiness'],
  'Calpol Syrup': ['fever and pain in children', 'dose by child weight as on the label (with the measuring cup)', 'do not combine with other paracetamol medicines'],
  'Benadryl Cough Syrup': ['dry, allergic cough', '1–2 teaspoons up to 3 times a day for adults', 'causes drowsiness'],
  'Ascoril LS Syrup': ['wet cough with mucus and wheezing', 'as prescribed (Schedule H)', 'may cause tremor or a fast heartbeat'],
  'Digene Gel': ['acidity, gas and indigestion', '1–2 teaspoons after meals and at bedtime', 'shake well before use'],
  'Cremaffin Syrup': ['constipation', 'usually 1–2 teaspoons at bedtime', 'not for long-term daily use'],
  'Zincovit Syrup': ['vitamin and zinc supplement, immunity and appetite', 'as per the label, usually once a day', 'a supplement, not a medicine for illness'],
  'Vicks VapoRub': ['blocked nose, cough and body ache (rub on chest/back)', 'apply up to 3 times a day', 'external use only; not for babies under 2'],
  Strepsils: ['sore throat', '1 lozenge every 2–3 hours, max 12 a day', 'let it dissolve slowly'],
  'ENO Fruit Salt': ['quick relief from acidity and gas', 'one sachet in a glass of water', 'not for people on a low-salt diet'],
  'Volini Gel': ['muscle and joint pain, sprains', 'rub gently on the area 3–4 times a day', 'external use only; avoid broken skin'],
  'Dettol Antiseptic Liquid': ['cleaning cuts and wounds, personal hygiene', 'always dilute with water as on the label', 'do not swallow'],
  'Band-Aid Strips': ['covering small cuts and scrapes', 'clean and dry the wound first', 'change daily'],
  'Betadine Ointment': ['preventing infection in cuts, burns and wounds', 'apply a thin layer 1–2 times a day', 'avoid with iodine allergy'],
  'Hand Sanitizer': ['killing germs on hands when soap is not available', 'rub until dry', 'keep away from fire and eyes'],
  'N95 Face Mask': ['protection from dust, pollution and airborne infection', 'cover nose and mouth with a tight fit', 'replace when damp or damaged'],
  'Glucon-D': ['instant energy and hydration', 'mix in water or milk', 'contains sugar — diabetics should check with a doctor'],
  'Dairy Milk Chocolate': ['a treat or quick energy', 'enjoy in moderation', 'contains sugar and milk'],
  '5 Star Chocolate': ['a treat or quick energy', 'enjoy in moderation', 'contains sugar, milk and nuts traces'],
  KitKat: ['a treat or quick energy', 'enjoy in moderation', 'contains sugar, milk and wheat'],
  'Sugar Free Dark Chocolate': ['a sugar-free treat, suitable for many diabetics', 'enjoy in moderation', 'too much sweetener can upset the stomach'],
  'Halls Lozenges': ['refreshing throat soother', 'one at a time', 'contains sugar'],
}

// ---------- how-to guides: title · steps · page · permission ----------
const GUIDES = [
  { k: ['receive', 'add stock', 'new stock', 'grn', 'stock arrived', 'supplier'], t: 'Receive new stock', steps: ['Open **Inventory · FEFO**', 'Click **Receive stock**', 'Pick the medicine, enter batch number, quantity and expiry date', 'Click **Add batch** — it is slotted into FEFO order automatically'], to: '/inventory', perm: 'inventory.receive' },
  { k: ['dispose', 'expired stock', 'remove expired', 'throw'], t: 'Dispose expired stock', steps: ['Open **Inventory · FEFO**', 'Click **Dispose N expired** (top right)', 'Expired batches are set to zero and logged for the compliance report'], to: '/inventory', perm: 'inventory.dispose' },
  { k: ['scan', 'barcode', 'camera'], t: 'Scan a barcode', steps: ['Open **Scan & Dispatch** → **Barcode**', 'Click **Start camera** and show the barcode, or type / USB-scan it', 'The item is added to the dispatch cart'], to: '/scan', perm: 'scan.use' },
  { k: ['handwritten', 'read prescription', 'prescription photo', 'upload prescription', 'ocr'], t: 'Read a handwritten prescription', steps: ['Open **Scan & Dispatch** → **Prescription**', 'Upload or photograph the prescription', 'The free on-device AI reads it and fills the cart (first time downloads the model once)', 'Check lines marked **please check** and tap a suggestion for unclear ones'], to: '/scan', perm: 'scan.use' },
  { k: ['dispense', 'dispatch', 'issue medicine', 'sell'], t: 'Dispense a prescription', steps: ['Open **Pharmacist Console**', 'In **Prescription queue** click **Review** to see the FEFO batches', 'Click **Dispense** — the issue algorithm checks role, prescription and stock, then deducts stock'], to: '/pharmacist', perm: 'pharmacist.view' },
  { k: ['online order', 'accept order', 'pack order', 'reject order'], t: 'Handle online orders', steps: ['Open **Pharmacist Console** → **Online orders from patients**', 'Click **Accept & pack** (runs the issue algorithm) or **Reject**', 'The patient gets an SMS; click **Handed over** at pickup'], to: '/pharmacist', perm: 'orders.fulfil' },
  { k: ['report', 'pdf', 'csv', 'export', 'monthly'], t: 'Export the monthly report', steps: ['Open **Reports**', 'Choose the month', 'Click **Export PDF** (usage, stock and compliance) or **CSV**'], to: '/reports', perm: 'reports.export' },
  { k: ['alert', 'sms', 'email', 'schedule', 'notification', 'reminder'], t: 'Set up an e-mail / SMS alert', steps: ['Open **Email / SMS Alerts**', 'Click **New schedule**, pick type, channel, frequency and recipients', 'Use ▶ to send a test now'], to: '/alerts', perm: 'alerts.manage' },
  { k: ['backup', 'restore'], t: 'Back up or restore data', steps: ['Open **Security & Backup** → **Backups**', 'Click **Backup now** (downloads a file) or **Restore from file**', 'Automatic backups run daily at 02:00'], to: '/security', perm: 'backup.manage' },
  { k: ['user', 'role', 'deactivate', 'staff', 'add user', 'change role'], t: 'Manage users and roles', steps: ['Open **Users & Roles**', 'Change a user\'s role from the dropdown or click their status to activate / deactivate', 'Changes are written to the audit log'], to: '/users', perm: 'users.manage' },
  { k: ['write prescription', 'send prescription', 'prescription to patient', 'e-prescription', 'prescribe', 'new prescription', 'create prescription'], t: 'Write a prescription', steps: ['Open **Doctor\'s Desk**', 'Search the patient by ID (e.g. PAT-1001), phone or name', 'Add medicines, pick the dose (1-0-1), days and timing — quantity is calculated', 'Click **Send to PAT-…** — the patient and pharmacy get it instantly'], to: '/doctor', perm: 'prescription.create' },
  { k: ['register patient', 'new patient', 'add patient', 'walk in'], t: 'Register a new patient', steps: ['Open **Doctor\'s Desk**', 'Click **Register patient**', 'Enter name, age, phone and allergies — a new Patient ID is created'], to: '/doctor', perm: 'patients.register' },
  { k: ['order', 'buy', 'purchase', 'place order', 'cart'], t: 'Order medicines for pickup', steps: ['Open **My Pharmacy** → **Shop**', 'Search and click **Add** on each medicine', 'For prescription medicines, link or upload your prescription', 'Click **Place pickup order** — you get an SMS with a pickup code when it is packed'], to: '/shop', perm: 'orders.place' },
  { k: ['cancel order', 'cancel'], t: 'Cancel an order', steps: ['Open **My Pharmacy** → **My orders**', 'Click **Cancel** on an order that is still *Order placed*'], to: '/shop', perm: 'shop.use' },
  { k: ['nearby', 'nearest', 'map', 'pharmacy near', 'directions'], t: 'Find a nearby pharmacy', steps: ['Open **Nearby Pharmacies**', 'Pick the medicine', 'Click a pharmacy — the map zooms to its pin; use **Directions →**'], to: '/network', perm: 'network.view' },
  { k: ['theme', 'dark mode', 'light mode', 'colour', 'color', 'palette'], t: 'Change theme or colours', steps: ['Click ☀️ / 🌙 in the top bar for dark or light mode', 'Click 🎨 to choose a colour palette (Clinical Teal, Fresh Mint, Ocean Blue, Royal Violet)'], to: null, perm: null },
]

// ---------- concepts ----------
const CONCEPTS = [
  { k: ['fefo', 'first expiry'], a: '**FEFO (First-Expiry-First-Out)** means the batch that expires soonest is sold first. MediVault sorts every medicine\'s batches by expiry, never sells expired ones, and the dashboard shows how much money FEFO saves compared with FIFO.' },
  { k: ['fifo'], a: '**FIFO (First-In-First-Out)** sells the oldest *received* batch first. It can let a newer batch with an earlier expiry date expire on the shelf — that\'s why MediVault uses **FEFO** instead.' },
  { k: ['rbac', 'role based', 'permission', 'access control'], a: '**Role-based access control**: each role sees only its own pages and actions. The same rules are enforced in the menu, the page router and (in cloud mode) the database. Every blocked attempt is written to the audit log.' },
  { k: ['schedule h1', 'h1'], a: '**Schedule H1** medicines (e.g. Alprazolam, Tramadol) need a prescription and only pharmacists/admins may dispense them. Each sale is recorded in the controlled-drug register.' },
  { k: ['schedule x', 'narcotic'], a: '**Schedule X** are narcotics (e.g. Morphine). They need a prescription, are dispensed only in person and can never be ordered online.' },
  { k: ['schedule h', 'prescription required', 'prescription only', 'rx only'], a: '**Schedule H** medicines need a doctor\'s prescription. MediVault blocks the sale unless a prescription reference is attached.' },
  { k: ['otc', 'over the counter'], a: '**OTC (over-the-counter)** products can be sold without a prescription — e.g. Paracetamol, ORS, Vicks, chocolates.' },
  { k: ['issue algorithm', 'how dispatch works', 'how dispensing works'], a: 'The **issue algorithm** runs on every dispatch: 1) authenticate, 2) check role, 3) check prescription rules for Schedule H/H1/X, 4) validate stock, 5) allocate batches FEFO, 6) commit and audit. Any failure stops the sale and is logged as **DENIED**.' },
  { k: ['compliance score', 'compliance'], a: 'The **compliance score** combines prescription linkage for Schedule H/H1/X sales, whether expired stock is quarantined, and whether backups are recent.' },
  { k: ['demo mode', 'cloud mode', 'supabase', 'database'], a: 'Without cloud keys MediVault runs in **Demo mode** (data stays in this browser). Add Supabase keys to `.env` to use the cloud PostgreSQL database with realtime sync, Row-Level Security and server functions.' },
  { k: ['ai reader', 'florence', 'how does the reader'], a: 'The prescription reader uses **Florence-2**, a free open-source AI model that runs inside your browser. It reads the page, zooms into the medicine section, matches names to the catalog and calculates quantities — no API key needed.' },
  { k: ['patient id', 'pat-'], a: 'Every patient has a **Patient ID** like PAT-1001. Patients see it on their **My Pharmacy** page and share it with the doctor, who sends prescriptions to that ID.' },
]

// ---------- troubleshooting ----------
const FIXES = [
  { k: ['blank', 'white page', 'white screen', 'nothing shows', 'something went wrong', 'crash'], a: 'Try a hard refresh (**Ctrl + Shift + R**). If the **Something went wrong** screen appears, click **Reset demo data & reload**. After updating the project, always run `npm.cmd install` before `npm.cmd run dev`.' },
  { k: ['camera'], a: 'Allow camera access when the browser asks (padlock icon in the address bar → Camera → Allow). Close other apps using the camera. You can also type the barcode or use a USB scanner.' },
  { k: ['map', 'tiles', 'grey map'], a: 'Map tiles come from OpenStreetMap and need internet. The pins and stock list still work offline.' },
  { k: ['slow', 'download', 'model', 'reader not working', 'taking long'], a: 'The first prescription read downloads the free AI model once (~210 MB) — keep the internet on. After that it is cached. Reads take a few seconds with a graphics card, about 30 s on CPU only.' },
  { k: ['access denied', 'not allowed', 'permission denied', "can't open", 'cannot open'], a: 'Each role sees only its own pages, so **Access denied** means your role doesn\'t include that page. Sign in with a role that does (e.g. Pharmacist for dispensing, Admin for users and backups).' },
  { k: ['scripts disabled', 'npm', 'powershell', 'install'], a: 'In PowerShell use `npm.cmd install` and `npm.cmd run dev` (not `npm`), or open the folder in Command Prompt.' },
  { k: ['login', 'sign in', 'password'], a: 'In demo mode just pick a role on the login screen and click **Sign in** — no password needed. If you are stuck, sign out with the icon at the top right.' },
  { k: ['not in stock', 'out of stock', 'unavailable'], a: 'If a medicine is out of stock here, ask me "**where can I get <medicine>**" — I\'ll find the nearest pharmacy that has it.' },
]

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9\s\-]/g, ' ').replace(/\s+/g, ' ').trim()
const has = (t, words) => words.some((w) => t.includes(w))
// all words of a key appear (any order) — "write a prescription" matches "write prescription"
const hasAll = (t, key) => key.split(' ').every((w) => t.includes(w))
const bullet = (arr) => arr.map((x) => '• ' + x).join('\n')
const first = (u) => u.name.replace(/^Dr\.\s*/, '').split(' ')[0]

const EMERGENCY = ['chest pain', 'overdose', 'suicide', 'kill myself', 'unconscious', 'not breathing', 'poison', 'heart attack', 'stroke', 'severe bleeding', 'seizure']

/** Starter suggestions shown as chips, by role. */
export function suggestionsFor(user) {
  return ({
    patient: ['Is Paracetamol in stock?', 'Where is my order?', 'What is Montek LC used for?', 'How do I order medicines?', 'Show chocolates', 'Where can I get Insulin?'],
    pharmacist: ['What is in my queue?', 'Which batches expire soon?', 'Which batch of Pan-D first?', 'Low stock items', 'How do I read a handwritten prescription?', 'Price of Ascoril LS'],
    manager: ['Low stock items', 'Which batches expire soon?', "Today's sales", 'How do I receive stock?', 'Wastage saved by FEFO', 'How do I export the report?'],
    doctor: ['Find patient PAT-1001', 'Can PAT-1001 take Amoxicillin?', 'How do I write a prescription?', 'Is Montek LC in stock?', 'Alternatives to Pantoprazole', 'Register a new patient'],
    admin: ['Give me a summary', 'Low stock items', 'Blocked access attempts', 'When was the last backup?', 'Which batches expire soon?', 'What is FEFO?'],
  })[user.role] || ['What can you do?']
}

export function greeting(user) {
  const role = ROLES[user.role]?.label || user.role
  const line = ({
    patient: 'I can check medicine stock and prices, track your orders, explain what a medicine is for and find the nearest pharmacy.',
    pharmacist: 'I can show your dispensing queue, FEFO batch order, expiring and low stock, and guide you through any task.',
    manager: 'I can show low stock, expiries, sales and wastage, and walk you through receiving stock, reports and alerts.',
    doctor: 'I can look up patients and allergies, check stock while you prescribe and guide you through prescriptions.',
    admin: 'I can summarise the whole pharmacy — stock, sales, compliance, security and backups — and answer any how-to question.',
  })[user.role] || ''
  return { text: `Hi ${first(user)} 👋 I'm your **MediVault Assistant** (${role}).\n${line}\nAsk me anything, or tap a suggestion below.` }
}

/**
 * Answer a message. Returns { text, actions?: [{label, to? , cart?}] }.
 * `state` is the store snapshot; `user` the signed-in user.
 */
export function answer(input, state, user) {
  const raw = input.trim(), t = norm(raw)
  if (!t) return { text: 'Type a question and I\'ll help.' }
  const s = state, staff = ['admin', 'pharmacist', 'manager', 'doctor'].includes(user.role)
  const stock = stockMap(s.batches)
  const med = (id) => s.medicines.find((m) => m.id === id)
  const howTo = has(t, ['how do i', 'how to', 'how can i', 'how should i', 'steps to', 'guide me', 'teach me', 'show me how'])
  const page = (label, to, perm) => (to && (!perm || can(user, perm)) ? [{ label, to }] : [])
  const staffOnly = () => ({ text: 'That information is only available to pharmacy staff. I can help you with your orders, prescriptions, medicine stock and nearby pharmacies.', actions: page('Open My Pharmacy', '/shop') })

  // 0) safety first
  if (has(t, EMERGENCY)) return { text: '🚨 **This sounds like an emergency.** Please call **108** (ambulance) or **112** right now, or go to the nearest hospital. Do not wait for an online reply.' }

  // drug–drug interaction questions: "can I take ibuprofen with disprin?"
  if (/\b(with|together|and|plus|combine|combined|combination|interact|interaction|interactions|along|same time|mix)\b/.test(t)) {
    const found = []
    for (const w of t.split(/[^a-z0-9-]+/).filter((x) => x.length >= 3)) {
      const byBrand = s.medicines.find((x) => x.name.toLowerCase().split(/\s+/)[0] === w || (x.brands || []).some((b) => b.toLowerCase() === w))
      const r = byBrand ? { m: byBrand, s: 1 } : rankMedicines(w, s.medicines)[0]
      if (r && r.s >= 0.9 && !found.some((x) => x.id === r.m.id)) found.push(r.m)
    }
    if (found.length >= 2) {
      const ws = checkInteractions(found)
      const names = found.map((x) => `**${x.name}**`).join(' + ')
      if (!ws.length) return { text: `I found no known interaction between ${names} in our interaction list.\n_Always follow your doctor's prescription and check with the pharmacist if you are unsure._` }
      return { text: ws.map((w) => `${w.severity === 'severe' ? '🔴' : w.severity === 'major' ? '🟠' : w.severity === 'moderate' ? '🟡' : '⚪'} **${SEVERITY[w.severity].label} interaction: ${w.a.name} + ${w.b.name}**\n${w.risk}\n${staff ? `What to do: ${w.advice}` : 'Please do not take these together without asking your doctor or pharmacist.'}`).join('\n\n') }
    }
  }

  // entities
  const pid = raw.match(/PAT-?\s?\d{3,5}/i)?.[0]?.toUpperCase().replace(/PAT-?\s?/, 'PAT-')
  const ordId = raw.match(/ORD-?\s?\d{3,5}/i)?.[0]?.toUpperCase().replace(/ORD-?\s?/, 'ORD-')
  const exact = matchMedicine(raw, s.medicines, 0.82)
  let m = exact?.m || null
  if (!m && /\b(of|is|for|about|to|take|get|buy|have|price|stock)\b/.test(t)) {
    const words = t.split(' ').filter((w) => w.length >= 4)
    const r = words.map((w) => rankMedicines(w, s.medicines)[0]).filter(Boolean).sort((a, b) => b.s - a.s)[0]
    if (r && r.s >= 0.9) m = r.m
  }

  // 1) small talk
  if (/^(hi|hii+|hello|hey|namaste|hola|good (morning|afternoon|evening))\b/.test(t) && t.split(' ').length <= 4) return greeting(user)
  if (/\b(thank|thanks|thx|great|awesome|nice)\b/.test(t) && t.split(' ').length <= 5) return { text: 'Happy to help! 😊 Anything else?' }
  if (/\b(bye|goodbye|see you)\b/.test(t)) return { text: 'Take care! I\'m here whenever you need me. 👋' }
  if (has(t, ['what can you do', 'help me', 'how can you help', 'what do you do', 'features']) || t === 'help') return { text: `Here's what I can do for you as **${ROLES[user.role]?.label}**:\n${bullet(suggestionsFor(user))}\n…plus how-to guides, medicine information and troubleshooting.` }
  if (has(t, ['who are you', 'your name', 'are you ai', 'are you a bot'])) return { text: 'I\'m the **MediVault Assistant** — a built-in helper that knows this pharmacy\'s live data and every feature of the app. I run inside your browser, so I\'m instant and private.' }

  // 2) troubleshooting
  if (has(t, ['not working', 'error', 'problem', 'issue', 'bug', 'stuck', 'cant ', "can't", 'cannot', 'unable', 'fails', 'failed', 'broken', 'blank', 'white', 'slow', 'denied'])) {
    const f = FIXES.find((x) => has(t, x.k))
    if (f) return { text: '🛠️ ' + f.a }
  }

  // 3) doctor / staff: patient lookup & allergy check
  if (pid || has(t, ['find patient', 'patient details', 'look up patient', 'lookup patient'])) {
    if (!['doctor', 'pharmacist', 'admin'].includes(user.role)) {
      if (user.role === 'patient') return { text: `Your Patient ID is **${user.pid}**. Share it with your doctor so prescriptions reach your account.` }
      return staffOnly()
    }
    const p = pid ? s.users.find((u) => u.pid === pid) : s.users.filter((u) => u.role === 'patient').find((u) => t.includes(norm(u.name).split(' ')[0]))
    if (!p) return { text: `I couldn't find ${pid || 'that patient'}. Check the ID, or register them in **Doctor's Desk**.`, actions: page("Open Doctor's Desk", '/doctor', 'doctor.view') }
    if (m && has(t, ['take', 'safe', 'allerg', 'give', 'prescribe', 'can'])) {
      const hit = (p.allergies || []).find((a) => (ALLERGY_GROUPS[a] || []).includes(m.name) || [m.name, m.generic].some((x) => x.toLowerCase().includes(a.toLowerCase())))
      return hit ? { text: `⚠️ **Allergy alert:** ${p.name} (${p.pid}) is allergic to **${hit}**, and **${m.name}** belongs to that group. Choose an alternative.`, actions: [{ label: `Alternatives to ${m.name}`, ask: `Alternatives to ${m.name}` }] }
        : { text: `✅ No recorded allergy conflict between **${p.name}** (${p.pid}) and **${m.name}**. Recorded allergies: ${p.allergies?.length ? p.allergies.join(', ') : 'none'}. Always confirm with the patient.` }
    }
    const rx = s.prescriptions.filter((r) => r.patientId === p.id)
    return { text: `**${p.name}** · ${p.pid}\n• Age ${p.age || '—'} · ${p.gender === 'F' ? 'Female' : p.gender === 'M' ? 'Male' : '—'} · ${p.phone}\n• Allergies: **${p.allergies?.length ? p.allergies.join(', ') : 'none recorded'}**\n• Prescriptions: ${rx.length} (${rx.filter((r) => r.status === 'pending').length} waiting)${rx[0] ? `\n• Latest: ${rx[0].id} · ${fmtDate(rx[0].at)}` : ''}`, actions: page("Write a prescription", '/doctor', 'prescription.create') }
  }

  // 4) patient: orders, prescriptions, ID
  if (user.role === 'patient') {
    const mine = s.orders.filter((o) => o.patientId === user.id)
    if (ordId || has(t, ['my order', 'order status', 'track', 'where is my', 'pickup code', 'is my order', 'orders'])) {
      const o = ordId ? mine.find((x) => x.id === ordId) : mine.find((x) => ['placed', 'ready'].includes(x.status)) || mine[0]
      if (!o) return { text: 'You have no orders yet. Want to place one?', actions: page('Open My Pharmacy', '/shop') }
      const st = { placed: '🕒 placed — the pharmacist will pack it soon', ready: `✅ **ready for pickup** at MG Road · pickup code **${o.id.slice(-4)}**`, collected: '📦 collected', rejected: `❌ rejected — ${o.note || ''}`, cancelled: 'cancelled' }[o.status]
      return { text: `**${o.id}** is ${st}.\n• ${o.items.map((i) => `${med(i.medicineId).name} ×${i.qty}`).join(', ')}\n• Total ${inr(o.total)} (pay at pickup) · placed ${ago(o.at)}${mine.length > 1 ? `\nYou have ${mine.length} orders in total.` : ''}`, actions: page('View my orders', '/shop') }
    }
    if (has(t, ['my prescription', 'prescriptions', 'my rx', 'doctor sent'])) {
      const rx = s.prescriptions.filter((r) => r.patientId === user.id)
      if (!rx.length) return { text: `No prescriptions yet. Share your Patient ID **${user.pid}** with your doctor.` }
      return { text: `You have **${rx.length}** prescription(s):\n${bullet(rx.slice(0, 4).map((r) => `${r.id} · ${fmtDate(r.at)} · ${r.status === 'pending' ? '**not yet filled**' : 'dispensed'}${r.items.length ? ' · ' + r.items.map((i) => med(i.medicineId).name).join(', ') : ' · photo'}`))}`, actions: page('Open my prescriptions', '/shop') }
    }
    if (has(t, ['my id', 'patient id', 'my patient'])) return { text: `Your Patient ID is **${user.pid}**. Share it with your doctor so prescriptions come straight to your app.` }
  }

  // 5) category browsing (e.g. chocolates, syrups)
  const CATS = { chocolate: 'Confectionery', sweets: 'Confectionery', candy: 'Confectionery', syrup: 'Syrup', 'first aid': 'First aid', bandage: 'First aid', supplement: 'Supplement', vitamin: 'Supplement', 'personal care': 'Personal care', mask: 'Personal care', sanitizer: 'Personal care', antibiotic: 'Antibiotic', diabetes: 'Antidiabetic', 'pain': 'Analgesic', cough: 'Respiratory', cold: 'Respiratory', acidity: 'Gastro', allergy: 'Antiallergic' }
  const catKey = Object.keys(CATS).find((k) => t.includes(k))
  const named = m && [m.name, ...(m.brands || [])].some((k) => t.includes(norm(k).split(' ')[0]))
  if (catKey && !named && has(t, ['show', 'list', 'have', 'what', 'which', 'any', 'all', 'for', 'suggest', 'need', 'available'])) {
    const c = CATS[catKey], list = s.medicines.filter((x) => (c === 'Syrup' ? x.form === 'Syrup' : x.category === c))
    return { text: `Here's what we have for **${catKey}**:\n${bullet(list.slice(0, 8).map((x) => `${x.name} ${x.strength} · ${inr(x.price)} · ${(stock[x.id] || 0) > 0 ? 'in stock' : 'out of stock'}${x.schedule !== 'OTC' ? ' · Rx' : ''}`))}${['Analgesic', 'Respiratory', 'Gastro', 'Antiallergic'].includes(c) ? '\n_Ask a pharmacist or doctor which one suits you._' : ''}`, actions: page('Open shop', '/shop', 'shop.use').concat(page('Open inventory', '/inventory', 'inventory.view')) }
  }

  // 6) medicine questions
  if (m) {
    const st = stock[m.id] || 0, info = INFO[m.name]
    const rxNote = m.schedule === 'OTC' ? 'No prescription needed.' : m.schedule === 'X' ? 'Schedule X — prescription required and dispensed in person only.' : `Schedule ${m.schedule} — prescription required.`
    const nearest = () => s.pharmacies.slice(1).map((p) => ({ p, q: s.network[p.id]?.[m.id] || 0 })).filter((x) => x.q > 0).sort((a, b) => b.q - a.q).slice(0, 3)
    if (has(t, ['where', 'nearby', 'nearest', 'other pharmacy', 'get it', 'find'])) {
      const n = nearest()
      return { text: `${st > 0 ? `We have **${m.name}** here at MediVault Central (${user.role === 'patient' ? (st < m.reorderLevel * 0.3 ? 'only a few left' : 'in stock') : st + ' units'}).` : `**${m.name}** is out of stock here.`}\nOther pharmacies with stock:\n${n.length ? bullet(n.map((x) => `${x.p.name} — ${x.p.address} (${x.q} units)`)) : '• none right now'}`, actions: page('Open the map', '/network', 'network.view') }
    }
    if (has(t, ['alternative', 'substitute', 'instead', 'similar', 'generic', 'other option'])) {
      const alts = s.medicines.filter((x) => x.id !== m.id && (x.category === m.category || x.generic.split(' ')[0] === m.generic.split(' ')[0])).sort((a, b) => (stock[b.id] || 0) - (stock[a.id] || 0)).slice(0, 4)
      return { text: `Medicines in the same group as **${m.name}** (${m.category}):\n${bullet(alts.map((x) => `${x.name} ${x.strength} · ${(stock[x.id] || 0) > 0 ? 'in stock' : 'out of stock'}${x.schedule !== 'OTC' ? ' · Rx' : ''}`))}\n_Only switch medicines on a doctor's or pharmacist's advice._` }
    }
    if (has(t, ['fefo', 'which batch', 'batch', 'pick first', 'sell first', 'expiry of', 'expires'])) {
      if (!staff) return { text: `${m.name} is ${st > 0 ? 'in stock' : 'out of stock'}. Batch details are for pharmacy staff.` }
      const order = fefoOrder(s.batches.filter((b) => b.medicineId === m.id))
      return { text: order.length ? `FEFO pick order for **${m.name}** (earliest expiry first):\n${bullet(order.slice(0, 4).map((b, i) => `${i === 0 ? '👉 ' : ''}${b.batchNo} · ${b.qty} units · rack ${b.rack} · expires ${fmtDate(b.expiry)} (${expiryStatus(b.expiry).label})`))}` : `No sellable batches of ${m.name}.`, actions: page('Open inventory', `/inventory?q=${encodeURIComponent(m.name)}`, 'inventory.view') }
    }
    // what the user is really asking about this medicine
    const asksPrice = /\b(price|prices|cost|costs|rate|mrp|charge|rupees|rs)\b/.test(t) || (/how much (is|does|for)\b/.test(t) && !/\b(take|dose|should|can i|give)\b/.test(t))
    const asksDose = /\b(dose|dosage|doses|how many|how often|how to take|before food|after food|times a day|per day|should i take|can i take|to take|much to take)\b/.test(t) || /how much .{0,40}\b(take|have|give)\b/.test(t) || /when .{0,20}\btake\b/.test(t)
    const asksSide = /\b(side effects?|safe|safety|caution|danger|harm|risk|pregnan|alcohol|children|kids|allergy|allergic|interaction)\b/.test(t)
    const asksUse = /\b(why|use|used|uses|usage|purpose|benefits?|treats?|treatment|indications?|good for|helps?|works?|for what|what for|what is|what does|what are|about|tell me|explain|info|information|meant for)\b/.test(t)
    if (asksPrice && !asksUse && !asksDose && !asksSide) return { text: `**${m.name}** ${m.strength} costs **${inr(m.price)}** per ${['Tablet', 'Capsule'].includes(m.form) ? 'tablet' : 'unit'}. ${rxNote}` }
    if (asksUse || asksDose || asksSide) {
      const lead = !info ? `**${m.name}** is a ${m.category.toLowerCase()} product (${m.generic}).`
        : asksDose ? `**How ${m.name} is usually taken:** ${info[1]}.`
          : asksSide ? `**Caution with ${m.name}:** ${info[2]}.`
            : `**${m.name} is used for** ${info[0]}.`
      const rest = info ? [!asksUse || asksDose || asksSide ? `**Used for:** ${info[0]}` : null, !asksDose ? `**Usually:** ${info[1]}` : null, !asksSide ? `**Caution:** ${info[2]}` : null].filter(Boolean) : [`Category: ${m.category}`]
      return { text: `${lead}\n${bullet([...rest, `${m.strength} · ${m.form} (${m.generic})`, rxNote])}\n_General information only — follow your doctor's or pharmacist's advice._` }
    }
    if (has(t, ['order', 'buy', 'add to cart', 'want', 'need', 'purchase']) && user.role === 'patient') {
      if (m.schedule === 'X') return { text: `**${m.name}** is a Schedule X narcotic — it can't be ordered online. Please visit the pharmacy with your prescription.` }
      if (!st) return { text: `**${m.name}** is out of stock here right now. Ask me "where can I get ${m.name}".` }
      const qty = ['Tablet', 'Capsule'].includes(m.form) ? Math.min(10, st) : 1
      return { text: `I can add **${qty} × ${m.name}** (${inr(qty * m.price)}) to your cart. ${rxNote}`, actions: [{ label: `Add ${qty} to cart`, to: '/shop', cart: [{ medicineId: m.id, qty }] }] }
    }
    // default: stock / availability
    const status = st === 0 ? '❌ **out of stock**' : user.role === 'patient' ? (st < m.reorderLevel * 0.3 ? `⚠️ **only a few left**` : '✅ **in stock**') : `✅ **${st} units** in stock${st < m.reorderLevel ? ` (below reorder level ${m.reorderLevel})` : ''}`
    const next = staff && fefoOrder(s.batches.filter((b) => b.medicineId === m.id))[0]
    return {
      text: `**${m.name}** ${m.strength} is ${status}.\n• Price ${inr(m.price)} · ${m.form} · ${m.category}\n• ${rxNote}${next ? `\n• Sell first: batch ${next.batchNo} (expires ${fmtDate(next.expiry)})` : ''}${st === 0 ? '\nAsk me "where can I get ' + m.name + '" to find it nearby.' : ''}`,
      actions: user.role === 'patient' && st > 0 && m.schedule !== 'X' ? [{ label: 'Add to cart', to: '/shop', cart: [{ medicineId: m.id, qty: ['Tablet', 'Capsule'].includes(m.form) ? Math.min(10, st) : 1 }] }] : page('Open inventory', `/inventory?q=${encodeURIComponent(m.name)}`, 'inventory.view'),
    }
  }

  // 7) staff dashboards
  if (!howTo && has(t, ['queue', 'pending', 'waiting', 'to dispense', 'online order'])) {
    if (!can(user, 'pharmacist.view')) return user.role === 'patient' ? staffOnly() : { text: 'The dispensing queue is in the Pharmacist Console (pharmacist and admin).' }
    const q = s.prescriptions.filter((r) => r.status === 'pending'), o = s.orders.filter((x) => x.status === 'placed')
    return { text: `You have **${q.length} prescription(s)** and **${o.length} online order(s)** waiting.\n${bullet([...q.slice(0, 4).map((r) => `${r.id} · ${r.patient}${r.kind === 'photo' ? ' · handwritten photo' : ''}`), ...o.slice(0, 3).map((x) => `${x.id} · online · ${s.users.find((u) => u.id === x.patientId)?.name}`)])}`, actions: page('Open Pharmacist Console', '/pharmacist', 'pharmacist.view') }
  }
  if (!howTo && has(t, ['expir', 'expire', 'expiring'])) {
    if (!staff) return staffOnly()
    const soon = s.batches.filter((b) => b.qty > 0 && daysLeft(b.expiry) > 0 && daysLeft(b.expiry) <= 60).sort((a, b) => new Date(a.expiry) - new Date(b.expiry))
    const expired = s.batches.filter((b) => b.qty > 0 && daysLeft(b.expiry) <= 0)
    return { text: `**${soon.length} batches** expire within 60 days${expired.length ? ` and **${expired.length}** have already expired (locked from sale)` : ''}:\n${bullet(soon.slice(0, 5).map((b) => `${med(b.medicineId).name} · ${b.batchNo} · ${b.qty} units · ${expiryStatus(b.expiry).label}`))}\nSell these first — FEFO does this automatically.`, actions: page('Open inventory', '/inventory?f=near', 'inventory.view') }
  }
  if (!howTo && has(t, ['low stock', 'reorder', 'running out', 'shortage', 'out of stock', 'restock'])) {
    if (!staff) return staffOnly()
    const low = s.medicines.filter((x) => (stock[x.id] || 0) < x.reorderLevel).sort((a, b) => (stock[a.id] || 0) / a.reorderLevel - (stock[b.id] || 0) / b.reorderLevel)
    return { text: low.length ? `**${low.length} items** are below their reorder level:\n${bullet(low.slice(0, 6).map((x) => `${x.name} — ${stock[x.id] || 0} left (min ${x.reorderLevel}) · order ≈ ${Math.max(0, x.reorderLevel * 2 - (stock[x.id] || 0))}`))}` : '✅ Everything is above its reorder level.', actions: page('Open inventory', '/inventory?f=low', 'inventory.view') }
  }
  if (!howTo && has(t, ['summary', 'overview', 'kpi', 'dashboard', 'how is', 'status of', 'sales', 'revenue', 'today', 'dispatches', 'wastage', 'saved', 'compliance', 'backup', 'blocked', 'audit', 'denied', 'security'])) {
    if (!can(user, 'dashboard.view') && !(user.role === 'pharmacist' && has(t, ['today', 'sales', 'dispatches']))) return user.role === 'patient' ? staffOnly() : { text: 'Business KPIs are shown to admins and store managers.' }
    const k = computeKPIs(s)
    if (has(t, ['backup'])) return { text: `Last backup: **${s.backups[0] ? ago(s.backups[0].at) : 'never'}** (${s.backups[0]?.type || '—'}). Automatic backups run daily at 02:00 with 30-day retention.`, actions: page('Open backups', '/security', 'backup.manage') }
    if (has(t, ['blocked', 'denied', 'audit', 'security'])) return { text: `**${k.denied}** blocked access attempt(s) recorded.\n${bullet(s.audit.filter((a) => a.status === 'DENIED').slice(0, 4).map((a) => `${a.user} (${a.role}) · ${a.action} · ${a.detail}`)) || '• none yet'}`, actions: page('Open audit trail', '/security', 'audit.view') }
    if (has(t, ['wastage', 'saved'])) { const w = wastageComparison(s); return { text: `FEFO saves an estimated **${inr(w.saved)}** (${w.pct}% less wastage than FIFO) on current stock — ${w.units} units that would otherwise expire. Wastage in the last 90 days: ${k.wastagePct.toFixed(2)}%.` } }
    if (has(t, ['today', 'sales', 'revenue', 'dispatches'])) return { text: `Today: **${k.todayOut.length} dispatches** worth **${inr(k.todayRevenue)}**.`, actions: page('Open reports', '/reports', 'reports.view') }
    return { text: `**Pharmacy summary**\n• Inventory value: **${inr(k.value)}**\n• Today: ${k.todayOut.length} dispatches · ${inr(k.todayRevenue)}\n• Below reorder level: **${k.low.length}** · out of stock: ${k.out.length}\n• Expiring ≤ 90 days: ${k.near.length} batches (${inr(k.nearValue)})\n• Compliance score: **${k.compliance}/100** · blocked attempts: ${k.denied}\n• Last backup: ${s.backups[0] ? ago(s.backups[0].at) : 'never'}`, actions: page('Open dashboard', '/', 'dashboard.view') }
  }

  // 8) concepts & how-to
  const c = CONCEPTS.find((x) => has(t, x.k))
  if (c && !has(t, ['how do i', 'how to', 'how can i'])) return { text: c.a }
  const g = GUIDES.map((x) => ({ x, n: x.k.filter((k) => hasAll(t, k)).reduce((a, k) => a + k.split(' ').length, 0) })).filter((x) => x.n).sort((a, b) => b.n - a.n)[0]?.x
  if (g) {
    if (g.perm && !can(user, g.perm)) return { text: `**${g.t}** is done by ${roleNames(g.perm)}. Your role (${ROLES[user.role].label}) can't do this.` }
    return { text: `**${g.t}**\n${g.steps.map((x, i) => `${i + 1}. ${x}`).join('\n')}`, actions: g.to ? [{ label: 'Take me there', to: g.to }] : [] }
  }
  if (c) return { text: c.a }
  const f = FIXES.find((x) => has(t, x.k))
  if (f) return { text: '🛠️ ' + f.a }

  // 9) fallback: maybe they typed a medicine name with a typo
  const guess = rankMedicines(raw, s.medicines)[0]
  if (guess && guess.s >= 0.82 && t.split(' ').length <= 3) return { text: `Did you mean **${guess.m.name}**?`, actions: [{ label: `Tell me about ${guess.m.name}`, ask: `What is ${guess.m.name} used for?` }, { label: 'Check stock', ask: `Is ${guess.m.name} in stock?` }] }
  return { text: 'I\'m not sure I understood that. Try asking like this:\n' + bullet(suggestionsFor(user).slice(0, 4)) }
}

const roleNames = (perm) => {
  const map = { admin: 'Administrator', pharmacist: 'Pharmacist', manager: 'Store Manager', doctor: 'Doctor', patient: 'Patient' }
  const r = ({ 'inventory.receive': ['admin', 'manager'], 'inventory.dispose': ['admin', 'manager'], 'scan.use': ['admin', 'pharmacist', 'manager'], 'pharmacist.view': ['pharmacist', 'admin'], 'orders.fulfil': ['admin', 'pharmacist'], 'reports.export': ['admin', 'manager'], 'alerts.manage': ['admin', 'manager'], 'backup.manage': ['admin'], 'users.manage': ['admin'], 'prescription.create': ['doctor', 'admin'], 'patients.register': ['doctor', 'admin', 'pharmacist'], 'orders.place': ['patient'], 'shop.use': ['patient'], 'network.view': ['admin', 'pharmacist', 'manager', 'doctor', 'patient'] })[perm] || []
  return r.map((x) => map[x]).join(' / ')
}
