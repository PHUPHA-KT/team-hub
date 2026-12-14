import { useMutation, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { queryClient } from '@/lib/queryClient'

/** The generated RPC type marks these as non-null, but they can be null at runtime. */
export interface AccountRow {
  user_id: string
  email: string
  display_name: string | null
  is_admin: boolean
  is_backup: boolean
  person_id: string | null
  person_name: string | null
  last_sign_in_at: string | null
}

export function useAccounts(enabled = true): UseQueryResult<AccountRow[]> {
  return useQuery({
    queryKey: ['accounts'],
    enabled,
    queryFn: async (): Promise<AccountRow[]> => {
      const { data, error } = await supabase.rpc('admin_list_accounts')
      if (error) throw error
      return (data ?? []) as unknown as AccountRow[]
    },
  })
}

function fail(message: string): false {
  toast.error(message)
  return false
}

async function done(): Promise<true> {
  await Promise.all(['accounts', 'people', 'me'].map((k) => queryClient.invalidateQueries({ queryKey: [k] })))
  return true
}

/** Link an account to a person, or unlink with null. Resolves true on success; toasts and resolves false on error. */
export async function linkAccount(userId: string, personId: string | null): Promise<boolean> {
  // null is valid at runtime (unlinks); the generated type wrongly says string.
  const { error } = await supabase.rpc('admin_link_account', { p_user: userId, p_person: personId as string })
  return error ? fail(error.message) : done()
}

export async function setAccountFlags(userId: string, flags: { is_admin?: boolean }): Promise<boolean> {
  const { data, error } = await supabase.from('profiles').update(flags).eq('user_id', userId).select('user_id')
  if (error) return fail(error.message)
  // RLS filters rows it won't let us touch without raising, so an empty result means nothing changed.
  if (!data || data.length === 0) return fail('แก้ได้เฉพาะแอดมิน')
  return done()
}

/** Turns the backup role on/off for a non-admin account (admin only; server refuses admin accounts). */
export function useSetBackup() {
  return useMutation({
    mutationFn: async ({ userId, on }: { userId: string; on: boolean }) => {
      const { error } = await supabase.rpc('admin_set_backup', { p_user: userId, p_on: on })
      if (error) throw error
    },
    onError: (e: Error) => { toast.error(e.message) },
    onSettled: () => done(),
  })
}
