import { Button } from '@/components/ui/button'
import { money, monthLabel } from '@/lib/money/format'
import { isCleared, type MonthTotals } from '@/lib/money/expenses'

interface Props {
  month: string
  totals: MonthTotals
  /** The month button is offered only when the user may edit every row of the month. */
  canTick: boolean
  onTick: (val: boolean) => void
}

export function MonthBanner({ month, totals, canTick, onTick }: Props) {
  const cleared = isCleared(totals)
  return (
    <div
      className="flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-sm"
      style={{ background: cleared ? 'rgba(26,156,107,.12)' : 'rgba(185,121,27,.12)' }}
    >
      <span>
        <b>{monthLabel(month)}</b> — {cleared ? '✅ บริษัทเคลียร์คืนครบแล้ว' : `⏳ ค้างเบิก ${money(totals.total - totals.reimbursed)} (จาก ${money(totals.total)})`}
      </span>
      {canTick && (
        cleared
          ? <Button type="button" size="sm" variant="ghost" onClick={() => onTick(false)}>↩ ยกเลิกเคลียร์ทั้งเดือน</Button>
          : <Button type="button" size="sm" onClick={() => onTick(true)}>✅ ติ๊กเคลียร์ทั้งเดือน</Button>
      )}
    </div>
  )
}
