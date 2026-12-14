import { toast } from 'sonner'
import type { Me } from '@/features/auth/useMe'
import type { Story } from '@/features/work/types'
import { restoreStory, useDeletedStories } from '@/features/work/api'
import { canRestoreTeamRow } from '@/lib/permissions'
import { displayName } from '@/lib/work/stories'

/** Stories deleted in the last 30 days, newest deletion first (the hook orders them). */
export function TrashList({ me }: { me: Me }) {
  const { data } = useDeletedStories()
  const rows: Story[] = data ?? []
  return (
    <section aria-label="ลบแล้ว" className="rounded-md border border-border bg-card p-3">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">ไม่มีเรื่องที่ลบใน 30 วันนี้</p>
      ) : (
        <ul className="grid gap-1.5">
          {rows.map((s) => (
            <li key={s.id} className="flex items-center gap-3 text-sm">
              <span className="w-20 shrink-0 font-mono">{s.code || '—'}</span>
              <span className="flex-1">{displayName(s) || '—'}</span>
              {canRestoreTeamRow(me, s.teamId) && (
                <button type="button" className="rounded-md border border-border px-2 py-1 text-xs hover:bg-muted" onClick={() => void restoreStory(s.id).then((ok) => ok && toast.success('กู้คืนแล้ว'))}>
                  ↩ กู้คืน
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
