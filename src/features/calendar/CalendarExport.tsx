import { useEffect, useRef, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { saveNodeAsPng } from './exportImage'
import type { ExportKind } from './exportNames'

export function ExportMenu({ canMine, onPick }: { canMine: boolean; onPick: (k: ExportKind) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>📷 บันทึกเป็นรูป</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto min-w-40">
        <DropdownMenuItem onClick={() => onPick('team')}>ทั้งทีม</DropdownMenuItem>
        {canMine && <DropdownMenuItem onClick={() => onPick('mine')}>เฉพาะของฉัน</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * Off-screen, fixed-width copy of the requested view. It mounts, is captured once, then asks to be removed.
 * Children come from the page's own renderers, so chips look exactly like the live ones.
 */
export function ExportSurface({
  header,
  filename,
  width,
  onDone,
  children,
}: {
  header: string
  filename: string
  width: number
  onDone: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    const id = toast.loading('กำลังสร้างรูป…')
    void (async () => {
      try {
        // Let the browser lay the node out before capturing.
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
        await saveNodeAsPng(ref.current!, filename)
        toast.success('บันทึกรูปแล้ว', { id })
      } catch {
        toast.error('สร้างรูปไม่สำเร็จ ลองใหม่อีกครั้ง', { id })
      } finally {
        onDone()
      }
    })()
  }, [filename, onDone])

  return (
    <div aria-hidden="true" style={{ position: 'fixed', left: -100000, top: 0, pointerEvents: 'none' }}>
      <div ref={ref} data-testid="export-surface" className="bg-background p-5 font-sans text-foreground" style={{ width }}>
        <h2 className="mb-3 text-base font-semibold">{header}</h2>
        {children}
      </div>
    </div>
  )
}
