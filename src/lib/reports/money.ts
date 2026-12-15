import type { CoinStats } from '@/lib/money/coins'
import { monthOfYmd } from './period'

export interface MoneyUsage { teamId: string; platform: string; coins: number; date: string; deletedAt?: string | null }
export interface MoneyIncome { teamId: string; month: string; amount: number }
export interface MoneyExpense { amount: number; date: string | null; deletedAt?: string | null }

export interface MoneyRow {
  month: string
  /** Coins used x the platform's average baht per coin (same valuation as the income page). */
  coinCost: number
  income: number
  profit: number
  /** Coin-purchase expenses, every team. */
  expenses: number
}

/** One row per month of the period plus a totals row. Usage and income honour `teamOk`; expenses have no team. */
export function moneyByMonth(a: {
  months: string[]
  usage: MoneyUsage[]
  income: MoneyIncome[]
  expenses: MoneyExpense[]
  stats: CoinStats
  teamOk: (teamId: string) => boolean
}): { rows: MoneyRow[]; total: MoneyRow } {
  const rows = new Map(a.months.map((m): [string, MoneyRow] => [m, { month: m, coinCost: 0, income: 0, profit: 0, expenses: 0 }]))
  for (const u of a.usage) {
    const r = rows.get(monthOfYmd(u.date))
    if (!r || u.deletedAt || !a.teamOk(u.teamId)) continue
    r.coinCost += u.coins * (a.stats[u.platform]?.rate ?? 0)
  }
  for (const i of a.income) {
    const r = rows.get(i.month)
    if (r && a.teamOk(i.teamId)) r.income += i.amount
  }
  for (const e of a.expenses) {
    const r = e.date ? rows.get(monthOfYmd(e.date)) : undefined
    if (r && !e.deletedAt) r.expenses += e.amount
  }
  const list = a.months.map((m) => rows.get(m)!)
  for (const r of list) r.profit = r.income - r.coinCost
  const total: MoneyRow = { month: 'รวม', coinCost: 0, income: 0, profit: 0, expenses: 0 }
  for (const r of list) {
    total.coinCost += r.coinCost
    total.income += r.income
    total.profit += r.profit
    total.expenses += r.expenses
  }
  return { rows: list, total }
}
