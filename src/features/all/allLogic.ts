import type { Story } from '@/features/work/types'
import { displayName } from '@/lib/work/stories'
import { lcDaysAgo } from '@/lib/work/time'

export const compareStories = (a: Story, b: Story): number =>
  a.code.localeCompare(b.code, 'th', { numeric: true }) || displayName(a).localeCompare(displayName(b), 'th')

/** Never-checked first (Infinity), then longest-ago first. */
export const lcSortKey = (s: Story, now: Date): number => lcDaysAgo(s.lcCheckedAt, now) ?? Infinity

export function compareLc(a: Story, b: Story, now: Date): number {
  const ka = lcSortKey(a, now)
  const kb = lcSortKey(b, now)
  if (ka !== kb) return ka === Infinity ? -1 : kb === Infinity ? 1 : kb - ka
  return compareStories(a, b)
}

/** Exact-phrase Google search for a story: original name, else translated name, else code. */
export function googleUrl(s: Pick<Story, 'origName' | 'name' | 'code'>): string {
  const term = (s.origName.trim() || s.name.trim() || s.code).replace(/"/g, '')
  return `https://www.google.com/search?q=${encodeURIComponent(`"${term}"`)}`
}
