import { BookMarked, FileText, Library, ListVideo, NotebookText, Puzzle, Repeat, Video, type LucideIcon } from 'lucide-react'
import type { ItemStatus, ResourceType } from '../../types/models'

export const RESOURCE_TYPE_LABEL: Record<ResourceType, string> = {
  video: 'Video lecture',
  playlist: 'YouTube playlist',
  book: 'Book or chapter',
  reading: 'Reading material',
  pdf: 'PDF or notes',
  questions: 'Question set',
  revision: 'Revision activity',
  custom: 'Custom',
}

export const RESOURCE_TYPE_ICON: Record<ResourceType, LucideIcon> = {
  video: Video,
  playlist: ListVideo,
  book: BookMarked,
  reading: Library,
  pdf: FileText,
  questions: NotebookText,
  revision: Repeat,
  custom: Puzzle,
}

export const RESOURCE_TYPES = Object.keys(RESOURCE_TYPE_LABEL) as ResourceType[]

export const ITEM_STATUS_LABEL: Record<ItemStatus, string> = { 'not-started': 'Not started', 'in-progress': 'In progress', completed: 'Completed' }

/** Which optional fields a type uses. */
export const TYPE_FIELDS: Record<ResourceType, { url: boolean; file: boolean; pages: boolean; chapter: boolean; questions: boolean; durationLabel: string }> = {
  video: { url: true, file: false, pages: false, chapter: false, questions: false, durationLabel: 'Length' },
  playlist: { url: true, file: false, pages: false, chapter: false, questions: false, durationLabel: '' },
  book: { url: true, file: true, pages: true, chapter: true, questions: false, durationLabel: 'Estimated reading time' },
  reading: { url: true, file: true, pages: true, chapter: false, questions: false, durationLabel: 'Estimated reading time' },
  pdf: { url: true, file: true, pages: true, chapter: false, questions: false, durationLabel: 'Estimated study time' },
  questions: { url: true, file: true, pages: false, chapter: false, questions: true, durationLabel: 'Estimated practice time' },
  revision: { url: false, file: false, pages: false, chapter: false, questions: false, durationLabel: 'Revision time' },
  custom: { url: true, file: true, pages: false, chapter: false, questions: false, durationLabel: 'Estimated time' },
}
