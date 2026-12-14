import { weekStart } from './time'

const KEY = 'copied_week'
type Field = 'link' | 'name'
interface Stored {
  d: string
  k: string[]
}

const slot = (storyId: string, field: Field, rowDay: string) => `${storyId}:${field}:${rowDay}`

function read(now: Date): Stored {
  const d = weekStart(now)
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Stored> | null
    if (v && v.d === d && Array.isArray(v.k)) return { d, k: v.k.filter((x) => typeof x === 'string') }
  } catch {
    // corrupt or unavailable storage: start fresh
  }
  return { d, k: [] }
}

export function isCopied(storyId: string, field: Field, rowDay: string, now: Date = new Date()): boolean {
  return read(now).k.includes(slot(storyId, field, rowDay))
}

export function markCopied(storyId: string, field: Field, rowDay: string, now: Date = new Date()): void {
  const s = read(now)
  const k = slot(storyId, field, rowDay)
  if (!s.k.includes(k)) s.k.push(k)
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // storage full/blocked: the green mark is cosmetic
  }
}
