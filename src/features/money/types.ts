export interface CoinPack {
  coins: number
  baht: number | null
  note: string
}

export interface CoinPlatform {
  key: string
  label: string
  host: string
  perEp: number
  unit: string
  packs: CoinPack[]
  sort: number
  /** Real balance an admin recorded at openingAt; usage and top-ups before it no longer count. */
  openingCoins?: number | null
  openingAt?: string | null
}

export interface Expense {
  id: string
  platform: string
  amount: number
  /** YYYY-MM-DD, or null when no month is given. */
  date: string | null
  note: string
  coins: number | null
  reimbursed: boolean
  createdBy: string | null
  /** ISO timestamp; compared with a platform's openingAt. */
  createdAt?: string | null
  deletedAt: string | null
}

export type ExpenseInput = Pick<Expense, 'platform' | 'amount' | 'date' | 'note' | 'coins'>

export interface CoinUse {
  id: string
  teamId: string
  platform: string
  coins: number
  eps: string[]
  storyId: string | null
  backlogEpId: string | null
  date: string
  note: string
  createdBy: string | null
  byName: string | null
  createdAt: string
  deletedAt: string | null
}

export interface Income {
  id: string
  teamId: string
  storyId: string
  month: string
  amount: number
}
