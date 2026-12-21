import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { queryClient } from '@/lib/queryClient'

export interface SessionState {
  session: Session | null
  loading: boolean
}

// Exported so tests can provide a value directly.
export const SessionContext = createContext<SessionState>({ session: null, loading: true })

export function AuthProvider({ children, initial }: { children: ReactNode; initial?: SessionState }) {
  const [state, setState] = useState<SessionState>(initial ?? { session: null, loading: true })

  useEffect(() => {
    if (initial) return
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (active) setState({ session: data.session, loading: false })
    })
    // Most query keys are not per-user, so drop every cached query when the user changes.
    // Otherwise the next person to sign in on a shared PC briefly sees the previous user's data.
    let lastUser: string | null | undefined
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const user = session?.user.id ?? null
      if (event === 'SIGNED_OUT' || (lastUser !== undefined && user !== lastUser)) queryClient.clear()
      lastUser = user
      setState({ session, loading: false })
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [initial])

  return <SessionContext.Provider value={state}>{children}</SessionContext.Provider>
}

export function useSession(): SessionState {
  return useContext(SessionContext)
}
