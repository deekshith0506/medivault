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

async function ocr(dataUrl, report) {
  const { model, processor, tokenizer } = await load(report)
  report({ type: 'status', text: 'Reading handwriting…' })
  const image = await RawImage.fromURL(dataUrl)
  const task = '<OCR_WITH_REGION>'
  const inputs = { ...tokenizer(processor.construct_prompts(task)), ...(await processor(image)) }
  const ids = await model.generate({ ...inputs, max_new_tokens: 512 })
  const raw = tokenizer.batch_decode(ids, { skip_special_tokens: false })[0]
  const res = processor.post_process_generation(raw, task, image.size)[task]
  const lines = res.labels.map((text, i) => { const q = res.quad_boxes[i]; const xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]]; return { text: text.replace(/<\/?s>/g, '').trim(), box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] } }).filter((l) => l.text)
  return { lines, width: image.width, height: image.height }
}

self.onmessage = async (e) => {
  const { id, type, image } = e.data
  const report = (msg) => self.postMessage({ id, ...msg })
  try {
    if (type === 'load') { await load(report); return }
    if (type === 'read') { const out = await ocr(image, report); report({ type: 'result', ...out }) }
  } catch (err) { report({ type: 'error', message: String(err?.message || err) }) }
}
