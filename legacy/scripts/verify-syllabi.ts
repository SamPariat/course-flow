// Checks that every unit, topic, group and subtopic in src/data/receivedSyllabi.ts is copied word for word
// from the document's raw text. Run: node --experimental-strip-types scripts/verify-syllabi.ts
import { RECEIVED_SYLLABI } from '../src/data/receivedSyllabi.ts'

const norm = (s: string) => s.replace(/\s+/g, ' ').trim()
let errors = 0
for (const d of RECEIVED_SYLLABI) {
  const raw = norm(d.rawText)
  let topics = 0, subs = 0
  for (const u of d.units) {
    if (!raw.includes(norm(u.source!.text))) { console.log(`[${d.id}] unit source not in raw: ${u.label}`); errors++ }
    if (u.title && !norm(u.source!.text).includes(u.title) && !raw.includes(u.title)) { console.log(`[${d.id}] unit title missing: ${u.title}`); errors++ }
    if (!raw.includes(u.label)) { console.log(`[${d.id}] unit label missing: ${u.label}`); errors++ }
    for (const t of u.topics) {
      topics++
      const src = norm(t.source!.text)
      if (!norm(u.source!.text).includes(src) && !raw.includes(src)) { console.log(`[${d.id}] topic source not in unit: ${t.title}`); errors++ }
      if (!src.includes(t.title)) { console.log(`[${d.id}] topic title not in its source: ${t.title}`); errors++ }
      if (t.group && !src.includes(t.group) && !norm(u.source!.text).includes(t.group)) { console.log(`[${d.id}] group not in source: ${t.group}`); errors++ }
      if (t.number && !src.includes(t.number)) { console.log(`[${d.id}] number not in source: ${t.number}`); errors++ }
      for (const s of t.subtopics) { subs++; if (!src.includes(s.title)) { console.log(`[${d.id}] subtopic not in source: ${s.title}`); errors++ } }
    }
  }
  const ids = new Set<string>()
  for (const u of d.units) for (const t of u.topics) { if (ids.has(t.id)) { console.log('dup id', t.id); errors++ } ids.add(t.id) }
  console.log(`${d.id}: ${d.units.length} units, ${topics} topics, ${subs} subtopics, ${d.readings.length} readings`)
}
console.log(errors ? `${errors} problem(s)` : 'All items are verbatim from their source text.')
process.exit(errors ? 1 : 0)
