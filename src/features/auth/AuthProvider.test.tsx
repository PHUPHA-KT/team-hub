import { afterEach, describe, expect, test, vi } from 'vitest'
import { render } from '@testing-library/react'

type Listener = (event: string, session: { user: { id: string } } | null) => void
const auth = vi.hoisted(() => ({ listener: null as Listener | null }))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: () => Promise.resolve({ data: { session: null } }),
      onAuthStateChange: (cb: Listener) => {
        auth.listener = cb
        return { data: { subscription: { unsubscribe: () => {} } } }
      },
    },
  },
}))

import { queryClient } from '@/lib/queryClient'
import { AuthProvider } from './AuthProvider'

const session = (id: string) => ({ user: { id } })

afterEach(() => queryClient.clear())

describe('AuthProvider', () => {
  test('keeps the cache across token refreshes of the same user', () => {
    render(<AuthProvider><div /></AuthProvider>)
    auth.listener!('INITIAL_SESSION', session('u1'))
    queryClient.setQueryData(['people'], ['a'])
    auth.listener!('TOKEN_REFRESHED', session('u1'))
    expect(queryClient.getQueryData(['people'])).toEqual(['a'])
  })

  test('drops cached data on sign-out', () => {
    render(<AuthProvider><div /></AuthProvider>)
    auth.listener!('INITIAL_SESSION', session('u1'))
    queryClient.setQueryData(['people'], ['a'])
    auth.listener!('SIGNED_OUT', null)
    expect(queryClient.getQueryData(['people'])).toBeUndefined()
  })

  test('drops cached data when a different user signs in', () => {
    render(<AuthProvider><div /></AuthProvider>)
    auth.listener!('INITIAL_SESSION', session('u1'))
    queryClient.setQueryData(['accounts'], ['secret'])
    auth.listener!('SIGNED_IN', session('u2'))
    expect(queryClient.getQueryData(['accounts'])).toBeUndefined()
  })
})
