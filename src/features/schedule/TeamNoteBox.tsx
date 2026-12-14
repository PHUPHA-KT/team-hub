import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { saveTeamNote, useTeamNote } from '@/features/newstory/api'

const EMPTY = '(ว่าง)'

/** The team's shared scratchpad (Ref §7.8). Only the lead/admin gets the edit controls; the DB enforces it too. */
export function TeamNoteBox({ teamId, canEdit }: { teamId: string; canEdit: boolean }) {
  const { data: note = '' } = useTeamNote(teamId)
  const [draft, setDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function save() {
    if (draft === null) return
    setBusy(true)
    try {
      // A failed save has already toasted its reason (e.g. ไม่มีสิทธิ์); keep the draft.
      if (await saveTeamNote(teamId, draft.replace(/\s+$/, ''))) {
        toast.success('บันทึกโน้ตแล้ว')
        setDraft(null)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-1.5 rounded-lg border bg-muted/40 p-2.5 text-sm">
      <div className="flex items-center justify-between">
        <span className="font-medium">📝 โน้ต</span>
        {canEdit && draft === null && (
          <button type="button" aria-label="แก้ไขโน้ต" title="แก้ไขโน้ต" className="text-muted-foreground hover:text-foreground" onClick={() => setDraft(note)}>✎</button>
        )}
      </div>
      {draft === null ? (
        <p className="whitespace-pre-wrap">{note || <span className="text-muted-foreground">{canEdit ? `${EMPTY} — กด ✎ เพื่อเขียน` : EMPTY}</span>}</p>
      ) : (
        <>
          <textarea aria-label="โน้ต" rows={8} className="w-full rounded-lg border border-input bg-transparent p-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setDraft(null)}>ยกเลิก</Button>
            <Button type="button" size="sm" disabled={busy || draft.replace(/\s+$/, '') === note} aria-label="บันทึกโน้ต" onClick={() => void save()}>บันทึก</Button>
          </div>
        </>
      )}
    </div>
  )
}
