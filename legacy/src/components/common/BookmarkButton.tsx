import { Bookmark, BookmarkCheck } from 'lucide-react'
import type { BookmarkKind, ID } from '../../types/models'
import { useSlice } from '../../store/store'
import { isBookmarked, toggleBookmark } from '../../store/actions'
import { IconButton } from '../ui/Button'
import { useToast } from '../ui/Toast'

export function BookmarkButton({ kind, id, size = 'md' }: { kind: BookmarkKind; id: ID; size?: 'sm' | 'md' }) {
  const bookmarks = useSlice('bookmarks')
  const toast = useToast()
  const on = isBookmarked(bookmarks, kind, id)
  return (
    <IconButton
      label={on ? 'Remove bookmark' : 'Bookmark'}
      aria-pressed={on}
      active={on}
      size={size}
      onClick={() => toast(toggleBookmark(kind, id) ? 'Bookmarked' : 'Bookmark removed', 'info')}
    >
      {on ? <BookmarkCheck size={size === 'sm' ? 15 : 17} /> : <Bookmark size={size === 'sm' ? 15 : 17} />}
    </IconButton>
  )
}
