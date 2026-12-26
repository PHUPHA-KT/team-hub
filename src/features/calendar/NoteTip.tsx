import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import { Tooltip } from '@base-ui/react/tooltip'

const HOVER_MS = 200

export interface NoteAnchor {
  id: string
  el: HTMLElement
}

/** Which story's note is showing. Mouse: rest on the chip. Touch: tap it. Any press or Esc hides it. */
export function useNoteTip() {
  const [tip, setTip] = useState<NoteAnchor | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const hide = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    setTip(null)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && hide()
    // Capture: runs before the drag hook, so a drag never carries an open note along.
    window.addEventListener('pointerdown', hide, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', hide, true)
      window.removeEventListener('keydown', onKey)
      if (timer.current) clearTimeout(timer.current)
    }
  }, [hide])

  const handlers = (id: string) => ({
    onPointerEnter: (e: PointerEvent<HTMLElement>) => {
      if (e.pointerType === 'touch' || e.buttons !== 0) return
      const el = e.currentTarget
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setTip({ id, el }), HOVER_MS)
    },
    onPointerLeave: (e: PointerEvent<HTMLElement>) => {
      if (e.pointerType !== 'touch') hide()
    },
    onClick: (e: MouseEvent<HTMLElement>) => {
      if ((e.nativeEvent as globalThis.PointerEvent).pointerType === 'touch') setTip({ id, el: e.currentTarget })
    },
  })

  return { tip, handlers }
}

export function NoteTip({ anchor, title, note }: { anchor: HTMLElement; title: string; note: string }) {
  return (
    <Tooltip.Root open>
      <Tooltip.Portal>
        <Tooltip.Positioner anchor={anchor} side="bottom" align="start" sideOffset={6} collisionPadding={8} className="pointer-events-none z-50">
          <Tooltip.Popup
            role="tooltip"
            className="max-w-72 rounded-lg border border-amber-500 bg-popover px-3 py-2 text-sm text-popover-foreground shadow-lg"
          >
            <div className="text-xs font-semibold text-muted-foreground">📝 {title}</div>
            <div className="mt-1 break-words whitespace-pre-wrap">{note}</div>
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
