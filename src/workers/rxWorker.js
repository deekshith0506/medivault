// Web Worker: runs the free, open-source Florence-2 vision model on-device
// (no server, no API key). The model (~210 MB) downloads once and is cached
// by the browser, so later reads work offline.
import { Florence2ForConditionalGeneration, AutoProcessor, AutoTokenizer, RawImage, env } from '@huggingface/transformers'

const MODEL = 'onnx-community/Florence-2-base-ft'
const DTYPE = { embed_tokens: 'int8', vision_encoder: 'q4', encoder_model: 'q4', decoder_model_merged: 'q4' }
env.allowLocalModels = false

let loading = null
async function load(report) {
  if (loading) return loading
  loading = (async () => {
    const files = {}
    const progress_callback = (p) => {
      if (p.status === 'progress' && p.total) { files[p.file] = { loaded: p.loaded, total: p.total } }
      else if (p.status === 'done' && files[p.file]) files[p.file].loaded = files[p.file].total
      const v = Object.values(files), total = v.reduce((a, f) => a + f.total, 0), loaded = v.reduce((a, f) => a + f.loaded, 0)
      if (total) report({ type: 'progress', loaded, total })
    }
    let device = 'wasm'
    try { if (self.navigator?.gpu && (await self.navigator.gpu.requestAdapter())) device = 'webgpu' } catch {}
    let model
    try { model = await Florence2ForConditionalGeneration.from_pretrained(MODEL, { dtype: DTYPE, device, progress_callback }) }
    catch (e) { if (device === 'wasm') throw e; device = 'wasm'; model = await Florence2ForConditionalGeneration.from_pretrained(MODEL, { dtype: DTYPE, device, progress_callback }) }
    const processor = await AutoProcessor.from_pretrained(MODEL)
    const tokenizer = await AutoTokenizer.from_pretrained(MODEL)
    report({ type: 'ready', device })
    return { model, processor, tokenizer }
  })()
  try { return await loading } catch (e) { loading = null; throw e }
}

async function run(m, image, task, max = 512) {
  const inputs = { ...m.tokenizer(m.processor.construct_prompts(task)), ...(await m.processor(image)) }
  const ids = await m.model.generate({ ...inputs, max_new_tokens: max })
  return m.processor.post_process_generation(m.tokenizer.batch_decode(ids, { skip_special_tokens: false })[0], task, image.size)[task]
}
// lines that look like medicine entries: Tab/Cap words or dose patterns like 1-0-1 / x3d
const HINT = /\b(tab|cap|c\w?p|t\w?b|1ab|syp|syr|inj)|\d\s*[-.]\s*\d|\d\s*d\b/i
const SKIP = /\b(am|pm|date|timing|mob|road|cross|available|clinic)\b/i

async function ocr(dataUrl, report) {
  const m = await load(report)
  report({ type: 'status', text: 'Reading the page…' })
  const image = await RawImage.fromURL(dataUrl)
  // pass 1: whole page, text with positions
  const res = await run(m, image, '<OCR_WITH_REGION>')
  const lines = res.labels.map((text, i) => { const q = res.quad_boxes[i]; const xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]]; return { text: text.replace(/<\/?s>/g, '').trim(), box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] } }).filter((l) => l.text)
  // pass 2: zoom into the handwritten medicine section so letters get more pixels
  let body = null, bodyText = ''
  const med = lines.filter((l) => HINT.test(l.text) && !SKIP.test(l.text))
  if (med.length) {
    let [x0, y0, x1, y1] = med.reduce((a, l) => [Math.min(a[0], l.box[0]), Math.min(a[1], l.box[1]), Math.max(a[2], l.box[2]), Math.max(a[3], l.box[3])], [1e9, 1e9, 0, 0])
    const side = Math.max((x1 - x0) * 1.25, (y1 - y0) + 80), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
    body = [Math.max(0, cx - side / 2), Math.max(0, cy - side / 2), Math.min(image.width, cx + side / 2), Math.min(image.height, cy + side / 2)].map(Math.round)
    if ((body[2] - body[0]) * (body[3] - body[1]) < image.width * image.height * 0.7) {
      report({ type: 'status', text: 'Zooming into the medicines…' })
      bodyText = String(await run(m, await image.crop(body), '<OCR>', 384)).replace(/<\/?s>/g, '').trim()
    } else body = null
  }
  return { lines, body, bodyText, width: image.width, height: image.height }
}

self.onmessage = async (e) => {
  const { id, type, image } = e.data
  const report = (msg) => self.postMessage({ id, ...msg })
  try {
    if (type === 'load') { await load(report); return }
    if (type === 'read') { const out = await ocr(image, report); report({ type: 'result', ...out }) }
  } catch (err) { report({ type: 'error', message: String(err?.message || err) }) }
}
