import { Button } from '@/components/ui/button'
import { useSerials } from '@/features/newstory/api'

/** Ref §8.3: one row per series with data. The next number is a suggestion only; nothing is reserved until an entry is saved. */
export function SerialBar({ canAdd, onPick }: { canAdd: boolean; onPick: (code: string) => void }) {
  const { data: serials = [] } = useSerials()
  if (serials.length === 0) return null
  return (
    <div className="grid gap-1 text-sm">
      {serials.map((s) => {
        const next = `${s.series}-${s.maxSerial + 1}`
        return (
          <div key={s.series} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>รหัสล่าสุด {s.series}-{s.maxSerial}</span>
            <span className="flex items-center gap-1.5">
              เลขถัดไป
              {canAdd ? (
                <Button type="button" size="sm" variant="outline" title="เพิ่มกำหนดการด้วยรหัสนี้" onClick={() => onPick(`${next}-`)}>{next} ＋</Button>
              ) : (
                <b>{next}</b>
              )}
            </span>
            {s.reserved.length > 0 && (
              <span className="text-muted-foreground">จองไว้ยังไม่เปิด: {s.reserved.map((n) => `${s.series}-${n}`).join(', ')}</span>
            )}
          </div>
        )
      })}
    </div>
  )
}
