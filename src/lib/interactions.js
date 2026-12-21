// Drug–drug interaction checker.
// Each medicine is tagged by its active ingredients (from the generic name), so combination
// products are caught too, e.g. Saridon and Dolo Cold both contain paracetamol.
// Rules cover well-established interactions between products in this pharmacy's catalogue.
// This is decision support for the doctor and pharmacist; it does not replace clinical judgement.

const TAGS = {
  paracetamol: /paracetamol/,
  opioid: /morphine|tramadol/,
  benzo: /alprazolam/,
  sedatingAntihistamine: /pheniramine|diphenhydramine/,
  cetirizine: /cetirizine/,          // cetirizine and levocetirizine
  nsaid: /ibuprofen|aspirin/,
  aspirin: /aspirin/,
  ibuprofen: /ibuprofen/,
  arb: /losartan/,
  mgAlAntacid: /magaldrate/,
  azithromycin: /azithromycin/,
  ppi: /pantoprazole/,
}

export const SEVERITY = {
  severe: { label: 'Severe', rank: 3, tone: 'rose' },
  major: { label: 'Major', rank: 2, tone: 'amber' },
  moderate: { label: 'Moderate', rank: 1, tone: 'sky' },
  minor: { label: 'Minor', rank: 0, tone: 'slate' },
}

// a === b means "two different products that both contain this" (duplicate therapy)
export const RULES = [
  { a: 'opioid', b: 'benzo', severity: 'severe', risk: 'Opioid + benzodiazepine: can cause dangerously slow breathing, extreme drowsiness, coma or death.', advice: 'Avoid this combination. If it is essential, the prescriber must confirm, using the lowest doses with close monitoring.' },
  { a: 'opioid', b: 'opioid', severity: 'severe', risk: 'Two opioids together: high risk of overdose and slowed breathing.', advice: 'Use only one opioid painkiller.' },
  { a: 'opioid', b: 'sedatingAntihistamine', severity: 'major', risk: 'Opioid + sedating antihistamine: extra sedation and slowed breathing.', advice: 'Avoid, or monitor closely; no driving or alcohol.' },
  { a: 'paracetamol', b: 'paracetamol', severity: 'major', risk: 'The same ingredient (paracetamol) twice: an accidental overdose can damage the liver.', advice: 'Take only one paracetamol-containing product.' },
  { a: 'ibuprofen', b: 'aspirin', severity: 'major', risk: 'Two NSAIDs (ibuprofen + aspirin): higher risk of stomach bleeding, and ibuprofen can weaken aspirin\'s heart protection.', advice: 'Avoid taking them together; ask the doctor which one to use.' },
  { a: 'nsaid', b: 'arb', severity: 'moderate', risk: 'NSAID + losartan: can reduce blood-pressure control and strain the kidneys.', advice: 'Use the lowest NSAID dose for the shortest time and monitor blood pressure.' },
  { a: 'benzo', b: 'sedatingAntihistamine', severity: 'moderate', risk: 'Alprazolam + sedating antihistamine: extra drowsiness and slower reactions.', advice: 'Avoid driving and alcohol; monitor drowsiness.' },
  { a: 'sedatingAntihistamine', b: 'sedatingAntihistamine', severity: 'moderate', risk: 'Two sedating antihistamines: duplicate therapy and heavy drowsiness.', advice: 'Use only one antihistamine.' },
  { a: 'cetirizine', b: 'cetirizine', severity: 'moderate', risk: 'Cetirizine and levocetirizine together: duplicate antihistamine therapy.', advice: 'Use only one of them.' },
  { a: 'ppi', b: 'ppi', severity: 'moderate', risk: 'Pantoprazole twice (e.g. Pantoprazole + Pan-D): duplicate acid-reducing therapy.', advice: 'Use only one pantoprazole product.' },
  { a: 'mgAlAntacid', b: 'azithromycin', severity: 'moderate', risk: 'Magnesium/aluminium antacid + azithromycin: the antacid reduces how much antibiotic is absorbed.', advice: 'Do not take them at the same time; space them a few hours apart.' },
  { a: 'benzo', b: 'cetirizine', severity: 'minor', risk: 'Alprazolam + cetirizine: cetirizine can add mild drowsiness.', advice: 'Be careful when driving.' },
]

export const tagsOf = (m) => {
  const g = `${m?.generic || ''} ${m?.name || ''}`.toLowerCase()
  return Object.keys(TAGS).filter((k) => TAGS[k].test(g))
}

/**
 * Check a list of medicines (objects with name + generic) against each other.
 * Returns one warning per pair (the most severe rule), most severe first.
 */
export function checkInteractions(meds) {
  const list = meds.filter(Boolean).filter((m, i, a) => a.findIndex((x) => x.id === m.id) === i)
  const out = []
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const A = list[i], B = list[j], ta = tagsOf(A), tb = tagsOf(B)
      const hits = RULES.filter((r) => (ta.includes(r.a) && tb.includes(r.b)) || (ta.includes(r.b) && tb.includes(r.a)))
      if (!hits.length) continue
      const r = hits.sort((x, y) => SEVERITY[y.severity].rank - SEVERITY[x.severity].rank)[0]
      out.push({ ...r, rule: r.a + '+' + r.b, a: A, b: B })
    }
  }
  return out.sort((x, y) => SEVERITY[y.severity].rank - SEVERITY[x.severity].rank)
}

export const hasSevere = (warnings) => warnings.some((w) => w.severity === 'severe')
