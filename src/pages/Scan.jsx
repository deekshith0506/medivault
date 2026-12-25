import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { createPortal } from 'react-dom'
import { ScanLine, FileText, Camera, CameraOff, Upload, Trash2, Minus, Plus, Zap, Printer, Sparkles, PackagePlus, Truck, Loader2, Wand2, ScanText, AlertTriangle, Search, ZoomIn, CheckCircle2, HelpCircle } from 'lucide-react'
import { useStore, issueMedicine, med, logAllowed } from '../lib/store.js'
import { checkInteractions, hasSevere } from '../lib/interactions.js'
import InteractionAlerts from '../components/InteractionAlerts.jsx'
import { can } from '../lib/rbac.js'
import { allocateFEFO, expiryStatus } from '../lib/fefo.js'
import { inr } from '../lib/analytics.js'
import { parsePrescription, readWithAI, aiAvailable, getApiKey, setApiKey, enhanceForOCR, matchMedicine, readHandwritingFree, isFreeModelCached, preloadFreeModel, FREE_MODEL_MB } from '../lib/rxreader.js'
import { Card, CardHeader, Badge, PageHeader, Tabs, useToast, SCHEDULE_TONE, Modal, Empty, cx } from '../components/ui.jsx'
import Barcode from '../components/Barcode.jsx'
import { IssueResult } from './Pharmacist.jsx'
import { ReceiveModal } from './Inventory.jsx'

export { parsePrescription }

const SAMPLE_RX = `CITY CARE CLINIC — Dr. Eshan, MBBS MD
Reg No. KMC 45821
RX-7105        Date: ${new Date().toLocaleDateString('en-IN')}
Patient: Kavya Menon   Age: 34 F

1. Tab Dolo 650          1-0-1  x 3 days
2. Cap Pan D 40          1-0-0  x 5 days  before food
3. Tab Montek LC         0-0-1  x 5 days
4. Amoxicillin 500mg cap 1-1-1  x 5 days

Sign: Dr. Eshan`

function renderSample() {
  const c = document.createElement('canvas'); c.width = 900; c.height = 560
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 900, 560); g.fillStyle = '#111'
  SAMPLE_RX.split('\n').forEach((l, i) => { g.font = (i === 0 ? 'bold 26px' : '24px') + ' monospace'; g.fillText(l, 40, 50 + i * 38) })
  return c.toDataURL('image/png')
}
const CONF = { high: 95, medium: 75, low: 50 }
const confTone = (c) => (c >= 90 ? 'emerald' : c >= 70 ? 'amber' : 'rose')
const defaultQty = (m) => (['Tablet', 'Capsule'].includes(m.form) ? 10 : 1)

// Alias-aware medicine picker (name, generic or brand; tolerant to spelling)
export function QuickAdd({ medicines, onPick, placeholder = 'Add a medicine by name or brand (e.g. Dolo, Pan D)…', autoFocus }) {
  const [q, setQ] = useState('')
  const hits = useMemo(() => {
    if (q.trim().length < 2) return []
    const t = q.toLowerCase()
    const direct = medicines.filter((m) => [m.name, m.generic, ...(m.brands || [])].some((k) => k.toLowerCase().includes(t)))
    const fuzzy = matchMedicine(q, medicines, 0.6)
    return [...new Set([...(fuzzy ? [fuzzy.m] : []), ...direct])].slice(0, 6)
  }, [q, medicines])
  return (
    <div className="relative">
      <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
      <input autoFocus={autoFocus} className="input pl-9" placeholder={placeholder} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) { onPick(hits[0]); setQ('') } }} />
      {hits.length > 0 && (
        <div className="card absolute inset-x-0 top-11 z-20 !bg-white p-1 shadow-xl dark:!bg-slate-900">
          {hits.map((m) => (
            <button key={m.id} onClick={() => { onPick(m); setQ('') }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-brand-500/10">
              <span className="font-medium">{m.name} <span className="muted">{m.strength}</span></span>
              <span className="truncate text-xs muted">{m.generic}{m.brands?.length ? ' · ' + m.brands.slice(0, 3).join(', ') : ''}</span>
              <Badge tone={SCHEDULE_TONE[m.schedule]} className="ml-auto">{m.schedule}</Badge>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function KeyModal({ open, onClose, onSaved }) {
  const [k, setK] = useState(getApiKey())
  return (
    <Modal open={open} onClose={onClose} title="Optional: Claude AI for higher accuracy">
      <div className="space-y-3 text-sm">
        <p className="muted">MediVault already reads handwriting for free with an on-device AI model. For the hardest handwriting you can also use Claude's vision model: paste an Anthropic API key from <b>console.anthropic.com</b> → API Keys.</p>
        <input className="input font-mono" type="password" placeholder="sk-ant-…" value={k} onChange={(e) => setK(e.target.value)} />
        <div className="rounded-xl bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">The key is saved only in this browser and sent only to Anthropic. Fine for a local demo; in a real deployment the key lives on the server (<code>supabase/functions/read-prescription</code>). Each prescription read costs a few rupees of API usage.</div>
        <div className="flex justify-end gap-2">
          {getApiKey() && <button className="btn-danger mr-auto" onClick={() => { setApiKey(''); setK(''); onClose() }}>Remove key</button>}
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={!k.trim().startsWith('sk-')} onClick={() => { setApiKey(k); onSaved?.(); onClose() }}>Save & read</button>
        </div>
      </div>
    </Modal>
  )
}

export default function Scan() {
  const s = useStore()
  const toast = useToast()
  const [tab, setTab] = useState('barcode')
  const [mode, setMode] = useState(can(s.session, 'inventory.issue') ? 'dispatch' : 'receive')
  const [cart, setCart] = useState([])
  const [rxRef, setRxRef] = useState('')
  const [patient, setPatient] = useState('')
  const [manual, setManual] = useState('')
  const [cam, setCam] = useState(false)
  const [last, setLast] = useState(null)
  const [result, setResult] = useState(null)
  const [labels, setLabels] = useState(false)
  const [bigLabel, setBigLabel] = useState(null)   // one test label shown full screen (easy to scan from a phone)
  const [recv, setRecv] = useState(null)
  const [rx, setRx] = useState({ img: null, busy: false, stage: '', progress: 0, text: '', source: null, unmatched: [], rows: [], error: '', notRx: false })
  const [keyOpen, setKeyOpen] = useState(false)
  const [zoom, setZoom] = useState(false)
  const [showRaw, setShowRaw] = useState(false)
  const [, force] = useState(0)
  const [freeCached, setFreeCached] = useState(null)
  useEffect(() => { isFreeModelCached().then(setFreeCached) }, [])
  useEffect(() => { if (tab === 'rx' && freeCached && !aiAvailable()) preloadFreeModel().catch(() => {}) }, [tab, freeCached])
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => { if (!rx.busy) { setElapsed(0); return } const t0 = Date.now(), i = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000); return () => clearInterval(i) }, [rx.busy])
  const loc = useLocation()

  const add = (medicineId, qty = 1, extra = {}) => setCart((c) => c.some((x) => x.medicineId === medicineId) ? c.map((x) => (x.medicineId === medicineId ? { ...x, qty: x.qty + qty } : x)) : [...c, { medicineId, qty, ...extra }])
  const onCode = (code) => {
    const m = s.medicines.find((x) => x.barcode === code.trim())
    if (!m) { toast({ tone: 'error', title: 'Unknown barcode', desc: code }); return }
    setLast({ m, at: Date.now() })
    if (mode === 'receive') { setRecv(m.id); return }
    add(m.id); toast({ tone: 'info', title: `Scanned ${m.name}`, desc: 'Added to dispatch cart' })
  }

  // Camera barcode scanning. Uses the browser's native BarcodeDetector when it supports EAN-13
  // (Android, macOS, ChromeOS); otherwise ZXing-C++ compiled to WebAssembly, bundled with the app.
  useEffect(() => {
    if (!cam) return
    let alive = true, stream = null, timer = 0, lastCode = '', lastT = 0
    const el = document.getElementById('reader')
    ;(async () => {
      try {
        const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code']
        let Detector = window.BarcodeDetector
        if (Detector) { try { if (!(await Detector.getSupportedFormats()).includes('ean_13')) Detector = null } catch { Detector = null } }
        if (!Detector) {
          const [m, { default: wasmUrl }] = await Promise.all([import('barcode-detector/ponyfill'), import('zxing-wasm/reader/zxing_reader.wasm?url')])
          m.prepareZXingModule({ overrides: { locateFile: (path, prefix) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) } })
          Detector = m.BarcodeDetector
        }
        const detector = new Detector({ formats })
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } })
        if (!alive) { stream.getTracks().forEach((t) => t.stop()); return }
        const v = document.createElement('video')
        v.muted = true; v.playsInline = true; v.autoplay = true; v.srcObject = stream
        el.replaceChildren(v); await v.play()
        const tick = async () => {
          if (!alive) return
          try {
            if (v.readyState >= 2) {
              const code = (await detector.detect(v))[0]?.rawValue
              if (code && !(code === lastCode && Date.now() - lastT < 2500)) { lastCode = code; lastT = Date.now(); onCode(code) }
            }
          } catch {}
          timer = setTimeout(tick, 120)
        }
        tick()
      } catch (e) {
        if (alive) { toast({ tone: 'error', title: 'Camera unavailable', desc: String(e?.message || e).slice(0, 120) }); setCam(false) }
      }
    })()
    return () => { alive = false; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); el?.replaceChildren() }
  }, [cam, mode])

  // ---------------- prescription reading ----------------
  const fillCart = (items) => {
    const merged = {}
    items.forEach((i) => { merged[i.medicineId] = merged[i.medicineId] ? { ...merged[i.medicineId], qty: merged[i.medicineId].qty + i.qty } : i })
    setCart(Object.values(merged))
  }

  const runAI = async (img = rx.img) => {
    if (!img) return
    if (!aiAvailable()) { setKeyOpen(true); return }
    setRx((r) => ({ ...r, img, busy: true, stage: 'ai', error: '', notRx: false, unmatched: [] }))
    try {
      const out = await readWithAI(img, s.medicines)
      if (!out.is_prescription) { setRx((r) => ({ ...r, busy: false, notRx: true, source: 'ai' })); return }
      const ids = new Set(s.medicines.map((m) => m.id))
      const found = out.medicines.filter((x) => ids.has(x.catalog_id)).map((x) => ({ medicineId: x.catalog_id, qty: Math.max(1, x.quantity || defaultQty(med(x.catalog_id))), confidence: CONF[x.confidence] || 60, writtenAs: x.written_as, dosage: x.dosage_pattern, days: x.duration_days }))
      const unmatched = out.medicines.filter((x) => !ids.has(x.catalog_id)).map((x) => ({ writtenAs: x.written_as, name: x.interpreted_name, qty: x.quantity }))
      fillCart(found)
      if (out.patient_name) setPatient(out.patient_name)
      setRx((r) => ({ ...r, busy: false, source: 'ai', unmatched, text: out.medicines.map((x) => `${x.written_as}  →  ${x.interpreted_name}  ${x.dosage_pattern} ${x.duration_days ? 'x' + x.duration_days + 'd' : ''}`).join('\n') }))
      toast({ title: `AI read ${out.medicines.length} medicine${out.medicines.length === 1 ? '' : 's'}`, desc: `${found.length} added to cart${unmatched.length ? ` · ${unmatched.length} not in catalog` : ''}. Please verify before dispatch.` })
    } catch (e) {
      const msg = e.message === 'NO_KEY' ? 'Add an API key first.' : e.status === 401 ? 'The API key was rejected — check it and try again.' : e.status === 429 ? 'Rate limited — wait a few seconds and retry.' : e.message
      if (e.message === 'NO_KEY' || e.status === 401) setKeyOpen(true)
      setRx((r) => ({ ...r, busy: false, error: msg }))
    }
  }

  // free, keyless, on-device handwriting reader (Florence-2 in a Web Worker)
  const runFree = async (img = rx.img) => {
    if (!img) return
    setRx((r) => ({ ...r, img, busy: true, stage: 'free', progress: 0, dl: null, error: '', notRx: false, unmatched: [], rows: [] }))
    try {
      const out = await readHandwritingFree(img, s.medicines, (ev) => {
        if (ev.type === 'progress') setRx((r) => ({ ...r, dl: { loaded: ev.loaded, total: ev.total } }))
        if (ev.type === 'ready' || ev.type === 'status') setRx((r) => ({ ...r, dl: null, stage: 'free-read' }))
      })
      setFreeCached(true)
      fillCart(out.items)
      if (out.patient) setPatient(out.patient)
      setRx((r) => ({ ...r, busy: false, source: 'free', unmatched: out.unmatched, rows: out.rows, segments: out.segments, bodyCrop: out.bodyCrop, text: out.text }))
      if (out.items.length || out.unmatched.length) toast({ title: `Found ${out.items.length + out.unmatched.length} medicine line${out.items.length + out.unmatched.length > 1 ? 's' : ''} in the handwriting`, desc: `${out.items.length} added to the cart${out.unmatched.length ? ` · ${out.unmatched.length} need your pick` : ''}. Please verify before dispatch.` })
    } catch (e) {
      setRx((r) => ({ ...r, busy: false, dl: null, error: 'The free AI reader could not run: ' + e.message + '. Check your internet connection for the first download.' }))
    }
  }

  const runOCR = async (img = rx.img, fallbackText) => {
    setRx((r) => ({ ...r, img, busy: true, stage: 'ocr', progress: 0, error: '', notRx: false, unmatched: [] }))
    let text = ''
    try {
      const { default: Tesseract } = await import('tesseract.js')
      const { data } = await Tesseract.recognize(await enhanceForOCR(img), 'eng', { logger: (m) => m.status === 'recognizing text' && setRx((r) => ({ ...r, progress: m.progress })) })
      text = data.text
    } catch {
      if (!fallbackText) { setRx((r) => ({ ...r, busy: false, error: 'The offline OCR engine could not load (check your internet connection).' })); return }
      text = fallbackText
    }
    if (fallbackText && !parsePrescription(text, s.medicines).items.length) text = fallbackText
    const p = parsePrescription(text, s.medicines)
    if (p.rx) setRxRef(p.rx)
    if (p.patient) setPatient(p.patient)
    fillCart(p.items)
    setRx((r) => ({ ...r, busy: false, source: 'ocr', text }))
    if (p.items.length) toast({ title: `Detected ${p.items.length} medicines`, desc: 'Check the quantities, then dispatch.' })
  }

  // opened from the pharmacist queue with a doctor's prescription
  useEffect(() => {
    const r = loc.state?.rxId && s.prescriptions.find((x) => x.id === loc.state.rxId)
    if (!r) return
    setTab('rx'); setRxRef(r.id); setPatient(r.patient)
    if (r.items.length) setCart(r.items.map((i) => ({ medicineId: i.medicineId, qty: i.qty, confidence: 100, writtenAs: 'e-prescription', dosage: i.dose, days: i.days })))
    if (r.image) { setRx((x) => ({ ...x, img: r.image })); aiAvailable() ? runAI(r.image) : runFree(r.image) }
    window.history.replaceState({}, '')
  }, [])

  const onFile = (dataUrl) => { setCart([]); setRx({ img: dataUrl, busy: false, stage: '', progress: 0, text: '', source: null, unmatched: [], rows: [], error: '', notRx: false }); aiAvailable() ? runAI(dataUrl) : runFree(dataUrl) }

  const plan = useMemo(() => cart.map((c) => ({ ...c, m: med(c.medicineId), a: allocateFEFO(s.batches, c.medicineId, c.qty) })), [cart, s.batches])
  const total = plan.reduce((a, p) => a + p.qty * p.m.price, 0)
  const needsRx = plan.some((p) => p.m.schedule !== 'OTC')
  const interactions = useMemo(() => checkInteractions(plan.map((p) => p.m)), [plan])
  const severe = hasSevere(interactions)
  const [ack, setAck] = useState(false)
  useEffect(() => setAck(false), [cart.length])
  const nothingFound = rx.img && !rx.busy && rx.source && !cart.length && !rx.unmatched.length

  const dispatch = async () => {
    if (severe && !ack) return
    if (severe) logAllowed('inventory.interaction.override', `${rxRef || 'no Rx'} · ${interactions.filter((w) => w.severity === 'severe').map((w) => `${w.a.name} + ${w.b.name}`).join(', ')}`)
    const r = await issueMedicine({ items: cart.map(({ medicineId, qty }) => ({ medicineId, qty })), rxRef: rxRef.trim() || null, patient })
    setResult(r)
    if (r.ok) { setCart([]); setRxRef(''); setPatient(''); setRx({ img: null, busy: false, stage: '', progress: 0, text: '', source: null, unmatched: [], rows: [], error: '', notRx: false }) }
  }

  const fileInput = (cls) => <input type="file" accept="image/*" capture="environment" className={cls} onChange={(e) => { const f = e.target.files?.[0]; if (f) { const r = new FileReader(); r.onload = () => onFile(r.result); r.readAsDataURL(f) } e.target.value = '' }} />

  return (
    <div>
      <PageHeader title="Scan & Dispatch" sub="Scan a barcode or a prescription — stock is allocated FEFO and deducted in real time.">
        <button className="btn-outline" onClick={() => setLabels(true)}><Printer size={16} /> Test barcode labels</button>
        <Tabs value={mode} onChange={(v) => { setMode(v); setCam(false) }} tabs={[{ value: 'dispatch', label: 'Dispatch', icon: Truck }, { value: 'receive', label: 'Receive', icon: PackagePlus }]} />
      </PageHeader>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs value={tab} onChange={setTab} tabs={[{ value: 'barcode', label: 'Barcode', icon: ScanLine }, { value: 'rx', label: 'Prescription', icon: FileText }]} />
            {tab === 'rx' && <button onClick={() => setKeyOpen(true)} title="AI reader settings" className="flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400"><Wand2 size={13} />{aiAvailable() ? 'AI reader: Claude' : 'AI reader: free · on-device'}</button>}
          </div>

          {tab === 'barcode' ? (
            <div className="mt-5">
              <div className="relative grid aspect-video place-items-center overflow-hidden rounded-2xl bg-slate-900">
                {/* the scanner measures this box when it starts, so it must fill the frame (a grid parent would otherwise shrink it to 0x0) */}
                <div id="reader" className={cx('absolute inset-0 h-full w-full place-self-stretch [&_video]:!h-full [&_video]:!w-full [&_video]:object-cover [&_#qr-shaded-region]:hidden', !cam && 'hidden')} />
                {!cam && <div className="text-center text-slate-400"><Camera className="mx-auto" size={36} /><div className="mt-2 text-sm">Camera is off</div></div>}
                <div className="pointer-events-none absolute inset-x-[5%] inset-y-[20%] rounded-xl border-2 border-brand-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,.35)]"><div className="absolute inset-x-2 h-0.5 animate-scan bg-brand-400 shadow-[0_0_12px_2px_rgba(16,185,140,.8)]" /></div>
                {last && Date.now() - last.at < 3000 && <div className="absolute bottom-3 left-3 rounded-lg bg-black/70 px-3 py-1.5 text-sm text-white">✓ {last.m.name}</div>}
              </div>
              <div className="mt-2 text-xs muted">Tip: hold the barcode <b>straight</b> so it fills the green box, about 15–25 cm from the webcam so it stays sharp.</div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className={cam ? 'btn-danger' : 'btn-primary'} onClick={() => setCam((v) => !v)}>{cam ? <><CameraOff size={16} /> Stop camera</> : <><Camera size={16} /> Start camera</>}</button>
                <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); manual && onCode(manual); setManual('') }}>
                  <input className="input" placeholder="Type / USB-scan barcode and press Enter" value={manual} onChange={(e) => setManual(e.target.value)} />
                </form>
              </div>
              <div className="mt-4"><div className="label">Quick demo scans</div><div className="flex flex-wrap gap-2">{s.medicines.slice(0, 8).concat(s.medicines.filter((m) => ['H1', 'X'].includes(m.schedule))).map((m) => <button key={m.id} onClick={() => onCode(m.barcode)} className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs hover:border-brand-500 hover:text-brand-600 dark:border-white/10">{m.name}</button>)}</div></div>
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              {!rx.img ? (
                <>
                  <label className="grid cursor-pointer place-items-center rounded-2xl border-2 border-dashed border-slate-300 p-8 text-center transition hover:border-brand-500 hover:bg-brand-500/5 dark:border-white/15">
                    {fileInput('hidden')}
                    <Upload className="text-brand-500" /><div className="mt-2 font-semibold">Upload or photograph a prescription</div>
                    <div className="text-xs muted">Handwriting is read by a free on-device AI — no API key needed · PNG / JPG</div>
                    {freeCached === false && !aiAvailable() && <div className="mt-2 rounded-lg bg-sky-500/10 px-2.5 py-1 text-[11px] text-sky-700 dark:text-sky-300">First read downloads the AI model once (~{FREE_MODEL_MB} MB), then it works offline</div>}
                  </label>
                  <button className="btn-outline w-full" onClick={() => { setCart([]); const img = renderSample(); setRx((r) => ({ ...r, img })); runOCR(img, SAMPLE_RX) }}><Sparkles size={16} /> Try with a sample prescription</button>
                </>
              ) : (
                <>
                  <div className="grid gap-3 md:grid-cols-[220px_1fr]">
                    <button onClick={() => setZoom(true)} className="group relative overflow-hidden rounded-xl border border-slate-200 bg-black/5 dark:border-white/10">
                      <img src={rx.img} className="max-h-72 w-full object-contain" />
                      <span className="absolute right-2 top-2 rounded-lg bg-black/60 p-1.5 text-white opacity-0 transition group-hover:opacity-100"><ZoomIn size={14} /></span>
                      {rx.busy && <div className="absolute inset-0 grid place-items-center bg-white/75 dark:bg-black/65"><div className="w-3/4 text-center"><Loader2 className="mx-auto animate-spin text-brand-500" /><div className="mt-2 text-xs font-semibold">{rx.dl ? (rx.dl.total > 5e6 ? `Downloading AI model (one-time) · ${Math.round(rx.dl.loaded / 1e6)} / ${Math.round(rx.dl.total / 1e6)} MB` : 'Downloading AI model (one-time)…') : rx.stage === 'ai' ? 'Claude is reading the handwriting…' : rx.stage === 'free' ? 'Starting the on-device AI…' : rx.stage === 'free-read' ? `AI is reading the handwriting… ${elapsed}s` : `Reading text… ${Math.round(rx.progress * 100)}%`}</div>{(rx.stage === 'ocr' || rx.dl) && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10"><div className="h-full bg-brand-500 transition-all" style={{ width: (rx.dl ? (rx.dl.loaded / rx.dl.total) * 100 : rx.progress * 100) + '%' }} /></div>}{rx.stage === 'free-read' && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10"><div className="h-full w-1/3 animate-[shimmer_1.2s_infinite] rounded-full bg-brand-500" style={{ transform: 'translateX(-100%)' }} /></div>}</div></div>}
                    </button>
                    <div className="space-y-3">
                      {rx.source && !rx.busy && cart.length > 0 && <div className="flex items-start gap-2 rounded-xl bg-emerald-500/10 p-3 text-sm"><CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-500" /><div><b>{cart.length} medicine{cart.length > 1 ? 's' : ''} added to the cart</b> by {rx.source === 'ai' ? 'Claude AI' : rx.source === 'free' ? 'the on-device AI' : 'OCR'}. Check each line on the right — low-confidence lines are marked in red.</div></div>}
                      {nothingFound && <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm"><div className="flex items-center gap-2 font-semibold text-amber-700 dark:text-amber-400"><AlertTriangle size={16} />No medicines found{rx.source === 'ocr' ? ' — this looks handwritten' : ''}</div><div className="mt-1 text-xs muted">{rx.source === 'ocr' ? 'Offline OCR only reads printed text. Use the AI reader for doctor\'s handwriting, or add the medicines below.' : 'Try a clearer, closer photo, or add the medicines below.'}</div></div>}
                      {rx.notRx && <div className="rounded-xl bg-rose-500/10 p-3 text-sm text-rose-600 dark:text-rose-400">This image doesn't look like a prescription.</div>}
                      {rx.error && <div className="flex items-start gap-2 rounded-xl bg-rose-500/10 p-3 text-sm text-rose-600 dark:text-rose-400"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{rx.error}</div>}
                      {rx.unmatched.length > 0 && (
                        <div className="rounded-xl border border-slate-200 p-3 dark:border-white/10">
                          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider muted"><HelpCircle size={13} />Read but not in our catalog</div>
                          <div className="mt-2 space-y-2">{rx.unmatched.map((u, i) => (
                            <div key={i} className="rounded-lg bg-slate-100 p-2 text-xs dark:bg-white/5">
                              <div className="flex flex-wrap items-center gap-2">{u.crop && <img src={u.crop} alt="handwritten line" className="h-8 max-w-[180px] rounded bg-white object-contain" />}<span className="font-mono">“{u.writtenAs}”</span>{u.name ? <span>→ {u.name}</span> : null}</div>
                              {u.suggestions?.length > 0 && <div className="mt-1.5 flex flex-wrap items-center gap-1.5"><span className="muted">Did you mean:</span>{u.suggestions.map((sg) => (
                                <button key={sg.medicineId} onClick={() => { add(sg.medicineId, sg.qty, { confidence: 100, writtenAs: u.writtenAs }); setRx((r) => ({ ...r, unmatched: r.unmatched.filter((x) => x !== u) })); toast({ tone: 'info', title: `${med(sg.medicineId).name} added`, desc: `Qty ${sg.qty} from “${u.writtenAs}”` }) }} className="rounded-full border border-brand-500/40 bg-brand-500/10 px-2.5 py-0.5 font-semibold text-brand-700 transition hover:bg-brand-500/20 dark:text-brand-300">+ {med(sg.medicineId).name}</button>))}</div>}
                            </div>))}</div>
                          <div className="mt-1 text-[11px] muted">Pick a substitute with the search below, or refer the patient to a nearby pharmacy.</div>
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button disabled={rx.busy} className="btn-primary" onClick={() => runFree()}><Wand2 size={15} />{rx.source === 'free' ? 'Read again (free AI)' : 'Read with free AI'}</button>
                        <button disabled={rx.busy} className="btn-outline" onClick={() => runAI()} title="Needs an Anthropic API key"><Sparkles size={15} />Claude AI</button>
                        <button disabled={rx.busy} className="btn-ghost" onClick={() => runOCR()} title="Best for printed prescriptions"><ScanText size={15} />Printed OCR</button>
                        <label className="btn-ghost cursor-pointer"><Upload size={15} />New photo{fileInput('hidden')}</label>
                      </div>
                    </div>
                  </div>
                  {rx.source === 'free' && rx.segments?.length > 0 && (
                    <div className="rounded-xl border border-slate-200 p-3 dark:border-white/10">
                      <div className="mb-2 text-xs font-semibold uppercase tracking-wider muted">Medicine section · what the AI read</div>
                      <div className="grid gap-3 md:grid-cols-[170px_1fr]">
                        {rx.bodyCrop && <img src={rx.bodyCrop} alt="zoomed medicine section" className="w-full rounded-lg bg-white object-contain ring-1 ring-slate-200 dark:ring-white/10" />}
                        <div className="space-y-1.5">{rx.segments.map((sg, i) => { const it = cart.find((c) => c.writtenAs === sg); return (
                          <div key={i} className={cx('rounded-lg p-2 text-xs', it ? (it.confidence >= 90 ? 'bg-emerald-500/10' : 'bg-amber-500/10') : 'bg-slate-100 dark:bg-white/5')}>
                            <div className="font-mono">{sg}</div>
                            <div className={cx('mt-0.5 font-semibold', it ? (it.confidence >= 90 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400') : 'muted')}>{it ? `→ ${med(it.medicineId).name} · qty ${it.qty}${it.confidence < 90 ? ' · please check' : ''}` : '→ needs your pick (see suggestions)'}</div>
                          </div>) })}</div>
                      </div>
                    </div>
                  )}
                  {rx.source === 'free' && !rx.segments?.length && rx.rows.length > 0 && (
                    <div className="rounded-xl border border-slate-200 dark:border-white/10">
                      <div className="flex items-center justify-between px-3 pt-3 text-xs font-semibold uppercase tracking-wider muted"><span>What the AI read · line by line</span><span className="normal-case tracking-normal">{rx.rows.filter((r) => r.medicineId).length} matched</span></div>
                      <div className="max-h-64 space-y-1.5 overflow-auto p-3">
                        {rx.rows.map((r, i) => (
                          <div key={i} className={cx('flex items-center gap-3 rounded-lg p-1.5', r.medicineId ? 'bg-emerald-500/5' : '')}>
                            <img src={r.crop} alt={`line ${i + 1}`} className="h-9 w-40 shrink-0 rounded bg-white object-contain ring-1 ring-slate-200 dark:ring-white/10" />
                            <div className="min-w-0 flex-1"><div className="truncate font-mono text-xs">{r.text}</div>{r.medicineId && <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">→ {med(r.medicineId).name} {med(r.medicineId).strength}</div>}</div>
                            {r.medicineId ? <CheckCircle2 size={16} className="shrink-0 text-emerald-500" /> : <span className="shrink-0 text-[10px] muted">not a medicine</span>}
                          </div>))}
                      </div>
                    </div>
                  )}
                  <div><div className="label">Add or correct medicines</div><QuickAdd medicines={s.medicines} onPick={(m) => { add(m.id, defaultQty(m), { confidence: 100, writtenAs: 'added manually' }); toast({ tone: 'info', title: `${m.name} added` }) }} /></div>
                  {rx.text && <div><button className="text-xs font-medium text-brand-600 dark:text-brand-400" onClick={() => setShowRaw((v) => !v)}>{showRaw ? 'Hide' : 'Show'} {rx.source === 'ocr' ? 'raw OCR text' : 'full text the AI read'}</button>{showRaw && <pre className="mt-2 max-h-48 overflow-auto rounded-xl bg-slate-100 p-3 text-xs dark:bg-white/5">{rx.text}</pre>}</div>}
                </>
              )}
            </div>
          )}
        </Card>

        <Card className="flex flex-col">
          <CardHeader title={mode === 'dispatch' ? 'Dispatch cart' : 'Receive mode'} sub={mode === 'dispatch' ? 'FEFO allocation preview per line' : 'Each scan opens a goods-received form'} icon={mode === 'dispatch' ? Truck : PackagePlus} right={cart.length > 0 && <button className="btn-ghost text-xs" onClick={() => setCart([])}>Clear</button>} />
          {mode === 'receive' ? <div className="p-5"><Empty icon={PackagePlus} title="Scan a product to receive stock" sub={can(s.session, 'inventory.receive') ? 'You can receive stock.' : 'Your role cannot receive stock — attempts will be denied & audited.'} /></div> : (
            <>
              <div className="flex-1 space-y-2 p-5">
                {plan.map((p) => (
                  <div key={p.medicineId} className={cx('rounded-xl border p-3', p.confidence && p.confidence < 70 ? 'border-rose-500/40 bg-rose-500/5' : 'border-slate-200 dark:border-white/10')}>
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 font-semibold">{p.m.name} <span className="text-xs font-normal muted">{p.m.strength}</span><Badge tone={SCHEDULE_TONE[p.m.schedule]}>{p.m.schedule}</Badge>{p.confidence != null && p.writtenAs !== 'added manually' && <Badge tone={confTone(p.confidence)}>{p.confidence >= 90 ? 'clear' : p.confidence >= 70 ? 'likely' : 'check'}</Badge>}</div>
                        {p.writtenAs && p.writtenAs !== 'added manually' && <div className="mt-0.5 truncate text-xs muted">Rx: “{p.writtenAs}”{p.dosage ? ` · ${p.dosage}` : ''}{p.days ? ` × ${p.days}d` : ''}</div>}
                      </div>
                      <div className="flex items-center rounded-lg border border-slate-200 dark:border-white/10">
                        <button className="p-1.5" onClick={() => setCart((c) => c.map((x) => x.medicineId === p.medicineId ? { ...x, qty: Math.max(1, x.qty - 1) } : x))}><Minus size={14} /></button>
                        <input className="w-12 bg-transparent text-center text-sm font-semibold outline-none" value={p.qty} onChange={(e) => setCart((c) => c.map((x) => x.medicineId === p.medicineId ? { ...x, qty: Math.max(1, parseInt(e.target.value) || 1) } : x))} />
                        <button className="p-1.5" onClick={() => add(p.medicineId)}><Plus size={14} /></button>
                      </div>
                      <button className="btn-ghost !p-1.5 text-rose-500" onClick={() => setCart((c) => c.filter((x) => x.medicineId !== p.medicineId))}><Trash2 size={15} /></button>
                    </div>
                    {p.alts?.length > 0 && p.confidence < 90 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]"><span className="muted">Not right? Swap to:</span>{p.alts.filter((id) => !cart.some((c) => c.medicineId === id)).map((id) => (
                        <button key={id} onClick={() => setCart((c) => c.map((x) => (x.medicineId === p.medicineId ? { ...x, medicineId: id, confidence: 100, alts: [] } : x)))} className="rounded-full border border-slate-300 px-2 py-0.5 font-semibold hover:border-brand-500 hover:text-brand-600 dark:border-white/15">{med(id).name}</button>))}
                        <button onClick={() => setCart((c) => c.map((x) => (x.medicineId === p.medicineId ? { ...x, confidence: 100, alts: [] } : x)))} className="rounded-full bg-emerald-500/10 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">✓ Correct</button>
                      </div>
                    )}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {p.a.allocations.map((a) => { const e = expiryStatus(a.expiry); return <span key={a.batchId} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] dark:bg-white/5">{a.batchNo} <b>×{a.take}</b> · <span className={e.d <= 30 ? 'text-orange-500' : 'muted'}>{e.label}</span></span> })}
                      {p.a.shortfall > 0 && <Badge tone="rose">short {p.a.shortfall}</Badge>}
                      {p.a.blockedExpired.length > 0 && <Badge tone="slate">{p.a.blockedExpired.length} expired batch skipped</Badge>}
                    </div>
                  </div>
                ))}
                {!cart.length && <Empty icon={ScanLine} title="Cart is empty" sub="Scan a barcode or prescription to begin" />}
              </div>
              <div className="space-y-3 border-t border-slate-100 p-5 dark:border-white/5">
                <InteractionAlerts warnings={interactions} />
                {severe && <label className="flex items-start gap-2 rounded-xl bg-rose-500/5 p-3 text-sm"><input type="checkbox" className="mt-0.5" checked={ack} onChange={(e) => setAck(e.target.checked)} /><span>I have confirmed this combination with the prescriber. <span className="muted">(Recorded in the audit trail.)</span></span></label>}
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="label">Prescription ref {needsRx && <span className="text-rose-500">* required</span>}</label><input className={cx('input', needsRx && !rxRef && 'border-rose-400')} placeholder="RX-…" value={rxRef} onChange={(e) => setRxRef(e.target.value)} /></div>
                  <div><label className="label">Patient</label><input className="input" placeholder="Name" value={patient} onChange={(e) => setPatient(e.target.value)} /></div>
                </div>
                {needsRx && !rxRef && rx.img && <button className="text-xs font-medium text-brand-600 dark:text-brand-400" onClick={() => setRxRef('RX-SCAN-' + Date.now().toString().slice(-5))}>Use the scanned prescription as reference</button>}
                <div className="flex items-center justify-between"><span className="muted">Total</span><span className="font-display text-2xl font-bold">{inr(total)}</span></div>
                <button disabled={!cart.length || (severe && !ack)} className="btn-primary w-full !py-3" onClick={dispatch}><Zap size={16} /> Run issue algorithm & dispatch</button>
              </div>
            </>
          )}
        </Card>
      </div>

      <Modal open={labels} wide onClose={() => setLabels(false)} title="Printable test labels (EAN-13)">
        <p className="mb-4 text-sm muted">Print this sheet or open it on a phone, then point the webcam scanner at a label. <b>Tap a label to show it full screen</b> — the easiest way to scan from a phone.</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{s.medicines.slice(0, 12).map((m) => <div key={m.id} role="button" tabIndex={0} title="Show full screen" onClick={() => setBigLabel(m)} onKeyDown={(e) => e.key === 'Enter' && setBigLabel(m)} className="cursor-pointer transition hover:ring-2 hover:ring-brand-400 rounded-xl border border-slate-200 bg-white p-2 text-center text-slate-900 dark:border-white/10"><div className="mb-1 truncate text-xs font-semibold">{m.name} {m.strength}</div><Barcode code={m.barcode} className="w-full" /></div>)}</div>
        <div className="mt-4 flex justify-end"><button className="btn-primary" onClick={() => window.print()}><Printer size={16} /> Print</button></div>
      </Modal>
      {bigLabel && createPortal(
        <div className="fixed inset-0 z-[80] flex cursor-pointer flex-col items-center justify-center bg-white p-6 text-slate-900" onClick={() => setBigLabel(null)} role="dialog" aria-label={`Barcode for ${bigLabel.name}`}>
          <div className="mb-4 text-center text-2xl font-bold">{bigLabel.name} {bigLabel.strength}</div>
          <Barcode code={bigLabel.barcode} height={70} className="w-full max-w-3xl" />
          <div className="mt-6 text-sm text-slate-500">Hold this screen straight in front of the webcam, about 20 cm away · tap anywhere to close</div>
        </div>, document.body)}
      <Modal open={zoom} wide onClose={() => setZoom(false)} title="Prescription">{rx.img && <img src={rx.img} className="w-full rounded-xl" />}</Modal>
      <KeyModal open={keyOpen} onClose={() => { setKeyOpen(false); force((x) => x + 1) }} onSaved={() => { force((x) => x + 1); if (rx.img) setTimeout(() => runAI(), 50) }} />
      {recv && <ReceiveModal open preset={recv} onClose={() => setRecv(null)} />}
      <IssueResult result={result} onClose={() => setResult(null)} />
    </div>
  )
}
