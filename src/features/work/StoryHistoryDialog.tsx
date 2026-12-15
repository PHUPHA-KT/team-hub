import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { supabase } from '@/lib/supabase'
import { fmtBangkok, pair, summarizeAudit, type AuditRow, type Names } from '@/lib/audit/summary'
import type { Story } from './types'
import { storyLabel } from './components/useFinishEp'

async function fetchHistory(storyId: string): Promise<{ rows: AuditRow[]; actors: Names; names: Names }> {
  const { data, error } = await supabase
    .from('audit_log')
    .select('id, at, user_id, table_name, row_id, action, diff')
    .eq('story_id', storyId)
    .order('at', { ascending: false })
    .limit(200)
  if (error) throw error
  const rows = (data ?? []) as unknown as AuditRow[]
  const ids = [...new Set(rows.map((r) => r.user_id).filter((x): x is string => !!x))]
  const actors: Record<string, string> = {}
  if (ids.length > 0) {
    // Not every viewer may read every person row; unresolved actors render as —.
    const { data: people } = await supabase.from('people').select('user_id, name').in('user_id', ids)
    for (const p of (people ?? []) as { user_id: string | null; name: string }[]) if (p.user_id) actors[p.user_id] = p.name
  }
  // person_id / team_id changes: resolve ids to names (unreadable ids render as —).
  const refs = (k: string) => [...new Set(rows.flatMap((r) => (r.table_name === 'stories' && r.diff && k in r.diff ? pair(r.diff[k]) : [])).filter((x): x is string => typeof x === 'string'))]
  const [pIds, tIds] = [refs('person_id'), refs('team_id')]
  const names: Names = {}
  if (pIds.length > 0) {
    const { data: ps } = await supabase.from('people').select('id, name').in('id', pIds)
    for (const p of (ps ?? []) as { id: string; name: string }[]) names[p.id] = p.name
  }
  if (tIds.length > 0) {
    const { data: ts } = await supabase.from('teams').select('id, name').in('id', tIds)
    for (const t of (ts ?? []) as { id: string; name: string }[]) names[t.id] = t.name
  }
  return { rows, actors, names }
}

export function StoryHistoryDialog({ story, onClose }: { story: Story; onClose: () => void }) {
  const { data, isLoading, isError } = useQuery({ queryKey: ['story_history', story.id], queryFn: () => fetchHistory(story.id), staleTime: 0 })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{`🕘 ประวัติ — ${storyLabel(story)}`}</DialogTitle>
        </DialogHeader>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">กำลังโหลด...</p>
        ) : isError ? (
          <p className="text-sm text-destructive">โหลดประวัติไม่สำเร็จ</p>
        ) : data && data.rows.length > 0 ? (
          <ul className="grid gap-2 text-sm">
            {data.rows.map((r) => (
              <li key={r.id} className="grid gap-0.5 border-b border-border pb-2 last:border-b-0">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>{fmtBangkok(r.at)}</span>
                  <span>{(r.user_id && data.actors[r.user_id]) || '—'}</span>
                </div>
                <div>{summarizeAudit(r, data.names)}</div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">ยังไม่มีประวัติ</p>
        )}
        <DialogFooter>
          <Button type="button" onClick={onClose}>ปิด</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
