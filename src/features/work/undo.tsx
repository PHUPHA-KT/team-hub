import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'

interface Offer { id: number; label: string; undo: () => Promise<unknown> }
interface UndoApi { offer(label: string, undo: () => Promise<unknown>): void }

const UndoContext = createContext<UndoApi | null>(null)
const UNDO_MS = 5000

export function UndoProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<Offer | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const seq = useRef(0)

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    setCurrent(null)
  }, [])

  const offer = useCallback((label: string, undo: () => Promise<unknown>) => {
    if (timer.current) clearTimeout(timer.current)
    const id = ++seq.current
    setCurrent({ id, label, undo }) // replaces any earlier offer
    timer.current = setTimeout(() => {
      timer.current = null
      setCurrent((c) => (c && c.id === id ? null : c))
    }, UNDO_MS)
  }, [])

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const api = useMemo<UndoApi>(() => ({ offer }), [offer])

  async function run(o: Offer) {
    clear()
    try {
      if ((await o.undo()) !== false) toast.success('เลิกทำแล้ว')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'เลิกทำไม่สำเร็จ')
    }
  }

  return (
    <UndoContext.Provider value={api}>
      {children}
      {current && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-3 rounded-md border bg-card px-4 py-2 text-sm text-card-foreground shadow-lg"
        >
          <span>{current.label}</span>
          <button type="button" className="font-medium text-primary hover:underline" onClick={() => void run(current)}>
            เลิกทำ
          </button>
        </div>
      )}
    </UndoContext.Provider>
  )
}

export function useUndo(): UndoApi {
  const ctx = useContext(UndoContext)
  if (!ctx) throw new Error('useUndo must be used inside <UndoProvider>')
  return ctx
}
