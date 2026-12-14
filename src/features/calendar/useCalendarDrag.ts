import { useEffect, useRef, type RefObject } from 'react'
import type { DayName } from '@/features/work/types'

export interface ChipRef {
  id: string
  day: DayName
}

export interface CalendarDragOptions {
  rootRef: RefObject<HTMLElement | null>
  /** Click-selected chip, if any. */
  selected: ChipRef | null
  onSelect: (chip: ChipRef | null) => void
  onDrop: (chip: ChipRef, personId: string, day: DayName) => void
}

const MOUSE_START_PX = 5
const TOUCH_CANCEL_PX = 10
const HOLD_MS = 300
const EDGE_PX = 70
const SCROLL_STEP = 16

const chipOf = (el: Element | null): HTMLElement | null => el?.closest<HTMLElement>('[data-chip-id][data-draggable="true"]') ?? null
const cellOf = (el: Element | null): HTMLElement | null => el?.closest<HTMLElement>('[data-cell-person]') ?? null
const refOf = (el: HTMLElement): ChipRef => ({ id: el.dataset.chipId!, day: el.dataset.chipDay as DayName })

/**
 * Ref §11 interaction with Pointer Events: mouse drags after 5 px, touch after a 300 ms hold,
 * a plain click selects a chip and the next cell click moves it. Esc clears.
 * Works through data attributes: chips `data-chip-id/-day` (+ `data-draggable`), cells `data-cell-person/-day`.
 */
export function useCalendarDrag(opts: CalendarDragOptions): void {
  const optsRef = useRef(opts)
  useEffect(() => {
    optsRef.current = opts
  })

  useEffect(() => {
    const root = opts.rootRef.current
    if (!root) return
    const host: HTMLElement = root

    let press: { chip: HTMLElement; x: number; y: number; touch: boolean; timer: ReturnType<typeof setTimeout> | null } | null = null
    let dragging: { chip: HTMLElement; ghost: HTMLElement; target: HTMLElement | null } | null = null
    let pointer = { x: 0, y: 0 }
    let scroller: ReturnType<typeof setInterval> | null = null
    let justDragged = false

    function clearHighlight() {
      if (dragging?.target) dragging.target.classList.remove('ring-2', 'ring-primary', 'bg-primary/15')
      if (dragging) dragging.target = null
    }

    function startDrag(chip: HTMLElement) {
      const ghost = chip.cloneNode(true) as HTMLElement
      ghost.removeAttribute('data-testid')
      ghost.removeAttribute('data-chip-id')
      ghost.style.cssText = `position:fixed;z-index:80;pointer-events:none;opacity:.85;width:${chip.offsetWidth}px;left:0;top:0;transform:translate(${pointer.x + 8}px,${pointer.y + 8}px)`
      document.body.appendChild(ghost)
      chip.classList.add('opacity-40')
      dragging = { chip, ghost, target: null }
      scroller = setInterval(() => {
        if (pointer.y < EDGE_PX) window.scrollBy?.(0, -SCROLL_STEP)
        else if (pointer.y > window.innerHeight - EDGE_PX) window.scrollBy?.(0, SCROLL_STEP)
      }, 16)
    }

    function endDrag() {
      if (!dragging) return
      clearHighlight()
      dragging.ghost.remove()
      dragging.chip.classList.remove('opacity-40')
      dragging = null
      if (scroller) clearInterval(scroller)
      scroller = null
    }

    function cancelPress() {
      if (press?.timer) clearTimeout(press.timer)
      press = null
    }

    function onPointerDown(e: PointerEvent) {
      if (e.button !== 0 || dragging) return
      const chip = chipOf(e.target as Element)
      if (!chip) return
      pointer = { x: e.clientX, y: e.clientY }
      const touch = e.pointerType === 'touch'
      press = { chip, x: e.clientX, y: e.clientY, touch, timer: null }
      if (touch) {
        press.timer = setTimeout(() => {
          if (!press) return
          navigator.vibrate?.(20)
          startDrag(press.chip)
          press = null
        }, HOLD_MS)
      }
    }

    function onPointerMove(e: PointerEvent) {
      pointer = { x: e.clientX, y: e.clientY }
      if (press) {
        const dist = Math.hypot(e.clientX - press.x, e.clientY - press.y)
        if (press.touch) {
          if (dist > TOUCH_CANCEL_PX) cancelPress() // the user is scrolling
        } else if (dist > MOUSE_START_PX) {
          startDrag(press.chip)
          press = null
        }
      }
      if (!dragging) return
      dragging.ghost.style.transform = `translate(${e.clientX + 8}px,${e.clientY + 8}px)`
      const cell = cellOf(document.elementFromPoint?.(e.clientX, e.clientY) ?? null)
      if (cell !== dragging.target) {
        clearHighlight()
        dragging.target = cell
        cell?.classList.add('ring-2', 'ring-primary', 'bg-primary/15')
      }
    }

    function onPointerUp(e: PointerEvent) {
      cancelPress()
      if (!dragging) return
      const chip = dragging.chip
      const cell = cellOf(document.elementFromPoint?.(e.clientX, e.clientY) ?? null)
      endDrag()
      justDragged = true
      setTimeout(() => (justDragged = false), 0) // swallow the click that follows a drag
      if (cell) optsRef.current.onDrop(refOf(chip), cell.dataset.cellPerson!, cell.dataset.cellDay as DayName)
    }

    function onPointerCancel() {
      cancelPress()
      endDrag()
    }

    function onClick(e: MouseEvent) {
      if (justDragged) return
      const { selected, onSelect, onDrop } = optsRef.current
      const chip = chipOf(e.target as Element)
      if (chip) {
        const ref = refOf(chip)
        const cell = cellOf(chip)
        if (selected && cell && !(selected.id === ref.id && selected.day === ref.day)) {
          // A different chip while one is selected: the click means "move into this cell".
          onSelect(null)
          onDrop(selected, cell.dataset.cellPerson!, cell.dataset.cellDay as DayName)
          return
        }
        onSelect(selected && selected.id === ref.id && selected.day === ref.day ? null : ref)
        return
      }
      const cell = cellOf(e.target as Element)
      if (cell && selected) {
        onSelect(null)
        onDrop(selected, cell.dataset.cellPerson!, cell.dataset.cellDay as DayName)
      }
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      cancelPress()
      if (dragging) {
        justDragged = true // the button is still down: swallow the click that follows its release
        setTimeout(() => (justDragged = false), 400)
      }
      endDrag()
      optsRef.current.onSelect(null)
    }

    // Stop the page scrolling under a touch drag, and the long-press context menu.
    function onTouchMove(e: TouchEvent) {
      if (dragging) e.preventDefault()
    }
    function onContextMenu(e: Event) {
      if (press?.touch || dragging) e.preventDefault()
    }

    host.addEventListener('pointerdown', onPointerDown)
    host.addEventListener('click', onClick)
    host.addEventListener('contextmenu', onContextMenu)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    return () => {
      host.removeEventListener('pointerdown', onPointerDown)
      host.removeEventListener('click', onClick)
      host.removeEventListener('contextmenu', onContextMenu)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('touchmove', onTouchMove)
      cancelPress()
      endDrag()
    }
    // Handlers read the latest options through optsRef; only the root element matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.rootRef])
}
