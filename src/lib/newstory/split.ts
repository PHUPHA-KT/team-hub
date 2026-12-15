// Split / rotation rules (Ref §4). Pure: persistence of the rotation pointer lives elsewhere.

export function splitConf(team: {
  members: { personId: string }[]
  splitRotate: string[]
  splitLast: string | null
}): { rotate: string[]; last: string } {
  const ids = team.members.map((m) => m.personId)
  const isMember = new Set(ids)
  const last = team.splitLast && isMember.has(team.splitLast) ? team.splitLast : ''
  const base = team.splitRotate.filter((id) => isMember.has(id) && id !== last)
  const inBase = new Set(base)
  const rest = ids.filter((id) => id !== last && !inBase.has(id))
  return { rotate: [...base, ...rest], last }
}

export function splitOrderFrom(first: number, rotate: string[], last: string): string[] {
  const n = rotate.length || 1
  const i = ((first % n) + n) % n
  const order = [...rotate.slice(i), ...rotate.slice(0, i)]
  if (last) order.push(last)
  return order
}

export type SplitMode = 'zigzag' | 'block'

/** Stored mode: anything missing or unknown (older and imported splits) is zigzag. */
export function parseSplitMode(v: unknown): SplitMode {
  return v === 'block' ? 'block' : 'zigzag'
}

export function computeSplit(from: number, to: number, order: string[], mode: SplitMode = 'zigzag'): Record<string, number[]> {
  const out: Record<string, number[]> = {}
  for (const p of order) out[p] = []
  if (!(to >= from) || order.length === 0) return out
  if (mode === 'block') {
    // Contiguous ranges in order; the earlier people take the extra episodes.
    const total = to - from + 1
    const base = Math.floor(total / order.length)
    const extra = total % order.length
    let ep = from
    order.forEach((p, i) => {
      const n = base + (i < extra ? 1 : 0)
      for (let k = 0; k < n; k++) out[p]!.push(ep++)
    })
    return out
  }
  for (let ep = from, i = 0; ep <= to; ep++, i++) out[order[i % order.length]!]!.push(ep)
  return out
}

/** Episode numbers for display: zigzag lists them, block shows a compact range such as 1–4. */
export function formatEps(list: number[], mode: SplitMode = 'zigzag'): string {
  if (list.length === 0) return '—'
  if (mode === 'block') return list.length === 1 ? String(list[0]) : `${list[0]}–${list[list.length - 1]}`
  return list.join(', ')
}

/** Move the first non-last person to the end; the fixed last person stays last. */
export function rotateOrder(order: string[], last: string): string[] {
  const rest = order.filter((id) => id !== last)
  const first = rest.shift()
  if (first !== undefined) rest.push(first)
  return order.includes(last) && last ? [...rest, last] : rest
}

export function validRange(from: number, to: number): boolean {
  return Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to >= from && to - from < 2000
}

export function splitText(
  code: string,
  from: number,
  to: number,
  order: string[],
  nameOf: (id: string) => string,
  mode: SplitMode = 'zigzag',
): string {
  const eps = computeSplit(from, to, order, mode)
  const lines = order.map((id) => {
    const list = eps[id]!
    return `${nameOf(id)}: ตอนที่ ${formatEps(list, mode)} (${list.length} ตอน)`
  })
  return [`${code} (ตอน ${from}–${to})`, ...lines].join('\n')
}
