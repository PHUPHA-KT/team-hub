/** The summary a team's Google Sheet sends (built by buildSummary_ in tools/ledger-template/Code.gs). */
export interface LedgerRound {
  name: string
  /** Same order as LedgerSummary.sites. */
  sites: number[]
  income: number
  facebook: number
  tiktok: number
  clips: number
  other: number
  fixed: number
  episodes: number
  expense: number
  net: number
  each: number
  warning: string
  stories: { name: string; total: number }[]
}
export interface LedgerPerson { name: string; carried: number; share: number; refund: number; paid: number; left: number }
export interface LedgerSummary {
  team: string
  sharers: number
  current: string
  sites: string[]
  rounds: LedgerRound[]
  people: LedgerPerson[]
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/** Anyone who can edit the sheet decides what arrives here, so every field is checked. null = unknown format. */
export function parseSummary(raw: unknown): LedgerSummary | null {
  const o = obj(raw)
  if (o.v !== 1 || !Array.isArray(o.rounds)) return null
  return {
    team: str(o.team),
    sharers: num(o.sharers),
    current: str(o.current),
    sites: list(o.sites).map(str),
    rounds: o.rounds.map((x): LedgerRound => {
      const r = obj(x)
      return {
        name: str(r.name), sites: list(r.sites).map(num), income: num(r.income),
        facebook: num(r.facebook), tiktok: num(r.tiktok), clips: num(r.clips), other: num(r.other),
        fixed: num(r.fixed), episodes: num(r.episodes), expense: num(r.expense), net: num(r.net), each: num(r.each),
        warning: str(r.warning),
        stories: list(r.stories).map((s) => ({ name: str(obj(s).name), total: num(obj(s).total) })),
      }
    }),
    people: list(o.people).map((x): LedgerPerson => {
      const p = obj(x)
      return { name: str(p.name), carried: num(p.carried), share: num(p.share), refund: num(p.refund), paid: num(p.paid), left: num(p.left) }
    }),
  }
}

/** The current round if the sheet has it, else the latest one sent. */
export function defaultRound(s: LedgerSummary): string {
  return s.rounds.some((r) => r.name === s.current) ? s.current : (s.rounds.at(-1)?.name ?? '')
}

export const baht = (n: number): string =>
  (n < 0 ? '\u2212฿' : '฿') + Math.abs(n).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
