import type { SubjectDef } from '../types/models'

/** The subjects the app started with. They keep their ids so existing syllabi, notes and progress stay attached. */
export const BUILTIN_SUBJECTS: SubjectDef[] = [
  { id: 'daa', name: 'Design and Analysis of Algorithms', short: 'DAA', slot: 0, order: 0, createdAt: '2026-12-01T00:00:00.000Z', builtin: true },
  { id: 'os', name: 'Operating Systems', short: 'OS', slot: 1, order: 1, createdAt: '2026-12-01T00:00:00.000Z', builtin: true },
  { id: 'adc', name: 'Analog and Digital Communication', short: 'ADC', slot: 2, order: 2, createdAt: '2026-12-01T00:00:00.000Z', builtin: true },
  { id: 'se', name: 'Software Engineering', short: 'SE', slot: 3, order: 3, createdAt: '2026-12-01T00:00:00.000Z', builtin: true },
  { id: 'cn', name: 'Computer Networks', short: 'CN', slot: 4, order: 4, createdAt: '2026-12-01T00:00:00.000Z', builtin: true },
]

export const SLOT_COUNT = 8
