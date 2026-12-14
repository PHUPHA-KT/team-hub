import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

export interface PromptOptions {
  title: string
  placeholder?: string
  defaultValue?: string
}

type PromptFn = (opts: PromptOptions) => Promise<string | null>

const PromptContext = createContext<PromptFn | null>(null)

interface Pending extends PromptOptions {
  resolve: (v: string | null) => void
}

export function PromptProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null)
  const [value, setValue] = useState('')
  const settle = useRef<((v: string | null) => void) | null>(null)

  const prompt = useCallback<PromptFn>((opts) => {
    settle.current?.(null) // a newer prompt cancels an unanswered one
    return new Promise<string | null>((resolve) => {
      settle.current = resolve
      setValue(opts.defaultValue ?? '')
      setPending({ ...opts, resolve })
    })
  }, [])

  function close(result: string | null) {
    settle.current = null
    pending?.resolve(result)
    setPending(null)
  }

  return (
    <PromptContext.Provider value={prompt}>
      {children}
      {pending && (
        <Dialog open onOpenChange={(o) => !o && close(null)}>
          <DialogContent>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                close(value)
              }}
              className="grid gap-4"
            >
              <DialogHeader>
                <DialogTitle>{pending.title}</DialogTitle>
              </DialogHeader>
              <Input autoFocus value={value} placeholder={pending.placeholder} onChange={(e) => setValue(e.target.value)} />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => close(null)}>ยกเลิก</Button>
                <Button type="submit">ตกลง</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </PromptContext.Provider>
  )
}

/** Resolves with the typed text on ตกลง, or null on ยกเลิก / dismiss. */
export function usePrompt(): PromptFn {
  const ctx = useContext(PromptContext)
  if (!ctx) throw new Error('usePrompt must be used inside <PromptProvider>')
  return ctx
}
