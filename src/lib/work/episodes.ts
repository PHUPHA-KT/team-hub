// Ref §5. epKey must stay identical to the DB trigger backlog_set_ep_key().
const NUM = /^-?\d+(\.\d+)?$/

const isNum = (s: string) => NUM.test(s.trim())

/** Canonical number text, like Postgres trim_scale: "12.0" -> "12", "9.50" -> "9.5", "012" -> "12". */
function normNum(raw: string): string {
  const t = raw.trim()
  const neg = t.startsWith('-')
  const body = neg ? t.slice(1) : t
  const [i = '0', f = ''] = body.split('.')
  const int = i.replace(/^0+(?=\d)/, '')
  const frac = f.replace(/0+$/, '')
  const out = frac ? `${int}.${frac}` : int
  return neg && out !== '0' ? `-${out}` : out
}

export function epKey(ep: string): string {
  const v = ep.trim()
  return isNum(v) ? `n:${normNum(v)}` : `s:${v.toLowerCase()}`
}

export function epLabel(ep: string): string {
  const v = ep.trim()
  return isNum(v) ? `ตอน ${normNum(v)}` : v
}

/** Split on , or newline; digit-only chunks split further on whitespace. Drops <= 0 and text over 30 chars. */
export function parseEpisodeInput(raw: string): string[] {
  const out: string[] = []
  for (const chunk of raw.split(/[,\n]/)) {
    const c = chunk.trim()
    if (!c) continue
    const tokens = /^[\d.\s]+$/.test(c) ? c.split(/\s+/) : [c]
    for (const tok of tokens) {
      if (!tok) continue
      if (isNum(tok)) {
        if (Number(tok) > 0) out.push(normNum(tok))
      } else if (tok.length <= 30) {
        out.push(tok)
      }
    }
  }
  return out
}

/** Numbers ascending first, then text by Thai locale. Returns a new array. */
export function sortEpisodes(eps: readonly string[]): string[] {
  return [...eps].sort((a, b) => {
    const an = isNum(a)
    const bn = isNum(b)
    if (an && bn) return Number(a) - Number(b)
    if (an) return -1
    if (bn) return 1
    return a.localeCompare(b, 'th')
  })
}

/** Mirrors the DB is_later_ep: empty current => later; either non-numeric => not later; else numeric >. */
export function isLaterEp(a: string, current: string | null | undefined): boolean {
  if (!current || !current.trim()) return true
  if (isNum(a) && isNum(current)) return Number(a) > Number(current)
  return false
}

/** floor(max(lastEp, numeric pending eps)) + 1; '' when there is nothing numeric. */
export function guessNextEp(lastEp: string | null | undefined, eps: readonly string[]): string {
  const nums = [lastEp ?? '', ...eps].filter((e) => e && isNum(e)).map(Number)
  return nums.length ? String(Math.floor(Math.max(...nums)) + 1) : ''
}
