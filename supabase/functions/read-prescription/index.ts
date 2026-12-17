// Supabase Edge Function: reads a (handwritten) prescription image with Claude vision.
// The Anthropic key stays on the server:  supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
import Anthropic from 'npm:@anthropic-ai/sdk@1.6.0'
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'
import { RX_SCHEMA, buildPrompt } from './prompt.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const anthropic = new Anthropic() // reads ANTHROPIC_API_KEY

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  // only signed-in pharmacy staff may use the reader
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
  const { data: role } = await db.rpc('my_role')
  if (!['admin', 'pharmacist', 'manager'].includes(role)) return Response.json({ error: 'ACCESS_DENIED' }, { status: 403, headers: cors })

  const { image, mediaType = 'image/jpeg' } = await req.json()
  const { data: medicines } = await db.from('medicines').select('id,name,generic,strength,form')
  const response = await anthropic.beta.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: RX_SCHEMA } },
    messages: [{ role: 'user', content: [
      { type: 'image', source: { type: 'base64', media_type: mediaType, data: image } },
      { type: 'text', text: buildPrompt(medicines ?? []) },
    ] }],
  })
  if (response.stop_reason === 'refusal') return Response.json({ error: 'The AI declined to read this image.' }, { status: 422, headers: cors })
  const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('')
  return new Response(text, { headers: { ...cors, 'Content-Type': 'application/json' } })
})
