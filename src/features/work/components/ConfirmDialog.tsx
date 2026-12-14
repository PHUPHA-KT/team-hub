import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

export interface ConfirmOptions {
  message: string
  title?: string
}

type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>

const ConfirmContext = createContext<ConfirmFn | null>(null)

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<ConfirmOptions | null>(null)
  const settle = useRef<((v: boolean) => void) | null>(null)

  const confirm = useCallback<ConfirmFn>((opts) => {
    settle.current?.(false) // a newer confirm cancels an unanswered one
    return new Promise<boolean>((resolve) => {
      settle.current = resolve
      setPending(opts)
    })
  }, [])

  function close(result: boolean) {
    settle.current?.(result)
    settle.current = null
    setPending(null)
  }

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending && (
        <Dialog open onOpenChange={(o) => !o && close(false)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{pending.title ?? 'ยืนยัน'}</DialogTitle>
            </DialogHeader>
            <p className="whitespace-pre-line text-sm">{pending.message}</p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => close(false)}>ยกเลิก</Button>
              <Button type="button" autoFocus onClick={() => close(true)}>ตกลง</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </ConfirmContext.Provider>
  )
}

/** Resolves true on ตกลง, false on ยกเลิก / dismiss. */
export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext)
  if (!ctx) throw new Error('useConfirm must be used inside <ConfirmProvider>')
  return ctx
}
