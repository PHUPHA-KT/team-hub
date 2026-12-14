// Mirrors public.code_keys in supabase/migrations/20261216000100_newstory_schema.sql. Keep in sync.
export const CODE_SERIES = ['18', '11'] as const

// Space-only trim, like SQL btrim (JS trim() would also strip newlines and tabs).
const norm = (code: string) => code.replace(/^ +| +$/g, '').toLowerCase()
// ASCII digits only, like the SQL [0-9]; JS \d is already ASCII-only without the u flag's Unicode classes.
const seriesRe = (series: string) => new RegExp(`(?:^|-)${series}-([0-9]+)(?![0-9])`, 'g')
const stripZeros = (n: string) => n.replace(/^0+/, '') || '0'

export function codeKeys(code: string): string[] {
  const c = norm(code)
  if (c === '') return []
  const keys = new Set<string>()
  for (const series of CODE_SERIES) {
    for (const m of c.matchAll(seriesRe(series))) keys.add(`s:${series}-${stripZeros(m[1]!)}`)
  }
  if (keys.size === 0) return [`c:${c}`]
  return [...keys].sort() // code-unit order == collate "C" for these ASCII keys
}

/** First serial of the series in the code, or null. */
export function serialOf(code: string, series: string): number | null {
  const m = seriesRe(series).exec(norm(code))
  return m ? Number(stripZeros(m[1]!)) : null
}

/** Ref §5.2: numeric dash prefix is the code, the remainder a candidate original name. */
export function splitCodeName(code: string): { code: string; name: string } {
  const m = /^((?:\d+-)*\d+)-(.*[^\d-].*)$/.exec(code)
  return m ? { code: m[1]!, name: m[2]! } : { code, name: '' }
}

/** Ref §5.4: at least two dash parts and the first two are all digits. */
export function hasCode(code: string): boolean {
  const p = code.split('-')
  return p.length >= 2 && /^\d+$/.test(p[0]!) && /^\d+$/.test(p[1]!)
}
