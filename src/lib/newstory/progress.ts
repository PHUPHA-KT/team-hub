export interface Progress {
  done: number
  total: number
  missing: string[]
}

/** Only ticks by current members count. A 0-member team is never done (ruling PR2). */
export function progress(memberIds: string[], ticked: Set<string>): Progress {
  const missing = memberIds.filter((id) => !ticked.has(id))
  return { done: memberIds.length - missing.length, total: memberIds.length, missing }
}

export function group(p: Progress): 'done' | 'progress' | 'none' {
  if (p.total > 0 && p.done === p.total) return 'done'
  return p.done > 0 ? 'progress' : 'none'
}

const DAY_MS = 86400e3

/**
 * Real elapsed time (not the 19:00 work-day rollover, not the Bangkok calendar), Ref §2:
 * "เพิ่มวันนี้" flips after 24h. Empty for missing, invalid or future timestamps.
 */
export function agoLabel(createdAt: string, now: Date): string {
  const t = new Date(createdAt).getTime()
  if (!createdAt || Number.isNaN(t)) return ''
  const ms = now.getTime() - t
  if (ms < 0) return ''
  const d = Math.floor(ms / DAY_MS)
  if (d === 0) return 'เพิ่มวันนี้'
  if (d === 1) return 'เพิ่มเมื่อวาน'
  if (d < 30) return `เพิ่มเมื่อ ${d} วันก่อน`
  return `เพิ่มเมื่อ ${Math.floor(d / 30)} เดือนก่อน`
}

export function historyStatus(card: {
  doneAt: string | null
  deletedAt: string | null
  promotedStoryId: string | null
}): 'done' | 'removed' | 'active' {
  if (card.doneAt) return 'done'
  if (card.deletedAt) return 'removed'
  return 'active'
}

/**
 * A promoted card is finished once every current member has ticked, even if the server's done_at has not
 * been recomputed yet (it only moves on a tick, so a member leaving would otherwise strand the card).
 * Unpromoted cards stay in their normal group. A 0-member team is never finished.
 */
export function isFinished(
  card: { doneAt: string | null; promotedStoryId: string | null; ticks: Record<string, string> },
  memberIds: string[],
): boolean {
  if (card.promotedStoryId === null) return false
  return !!card.doneAt || group(progress(memberIds, new Set(Object.keys(card.ticks)))) === 'done'
}
