import { useCallback, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { CODE_SERIES, serialOf } from '@/lib/newstory/codes'
import { codeConflicts } from './api'
import type { CodeConflict } from './types'

const KIND_LABEL: Record<CodeConflict['kind'], string> = { story: 'งานประจำ', new: 'เรื่องเปิดใหม่', schedule: 'กำหนดการ' }
const MAX_LINES = 5

/** Ref §6.3 body, with the save-anyway question replaced: there is no override (the DB rejects a duplicate anyway). */
export function conflictMessage(code: string, hits: CodeConflict[]): string {
  const series = CODE_SERIES.find((s) => serialOf(code, s) !== null)
  const what = series ? `เลข ${series}-${serialOf(code, series)}` : `รหัส "${code.trim()}"`
  const lines = hits.slice(0, MAX_LINES).map((h) => `• ${h.code} · ${KIND_LABEL[h.kind]}${h.teamName ? ` (${h.teamName})` : ''}`)
  if (hits.length > MAX_LINES) lines.push(`• …อีก ${hits.length - MAX_LINES}`)
  return `${what} มีอยู่แล้วใน:\n${lines.join('\n')}\n\nใช้รหัสอื่น หรือแก้รายการเดิมก่อน`
}

/**
 * `check(code, chainId?)` resolves true when saving may go ahead, false after showing the conflict dialog.
 * Render `dialog` inside the form; hide the form while `open` so two modals never stack.
 * A failed lookup returns no conflicts: the DB guard still raises `รหัสนี้มีอยู่แล้ว` on save.
 */
export function useCodeCheck(): { check: (code: string, chainId?: string) => Promise<boolean>; dialog: ReactNode; open: boolean } {
  const [info, setInfo] = useState<{ code: string; hits: CodeConflict[] } | null>(null)
  const settle = useRef<((ok: boolean) => void) | null>(null)

  const check = useCallback(async (code: string, chainId?: string) => {
    const hits = await codeConflicts(code, chainId)
    if (hits.length === 0) return true
    return new Promise<boolean>((resolve) => {
      settle.current = resolve
      setInfo({ code, hits })
    })
  }, [])

  function close() {
    settle.current?.(false)
    settle.current = null
    setInfo(null)
  }

  const dialog = info && (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>รหัสซ้ำ</DialogTitle>
        </DialogHeader>
        <p className="whitespace-pre-line text-sm">{conflictMessage(info.code, info.hits)}</p>
        <DialogFooter>
          <Button type="button" autoFocus onClick={close}>ปิด</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
  return { check, dialog, open: info !== null }
}
