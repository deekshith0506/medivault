// Kept in sync with src/lib/rxreader.js
// deno-lint-ignore-file no-explicit-any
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

export function buildPrompt(medicines: any[]) {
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

