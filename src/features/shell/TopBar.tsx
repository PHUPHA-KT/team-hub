import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { byTeamOrder } from '@/lib/teamOrder'
import type { Me } from '@/features/auth/useMe'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { usePrefs } from './usePrefs'
import { BackupChip } from './BackupChip'

export function TopBar({ me, onMenu }: { me: Me; onMenu?: () => void }) {
  const { prefs, setPrefs } = usePrefs()
  const navigate = useNavigate()

  const { data: allTeams } = useQuery({
    queryKey: ['teams', 'live'],
    enabled: me.isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.from('teams').select('id, name, sort').is('deleted_at', null).order('sort')
      if (error) throw error
      return data.sort(byTeamOrder)
    },
  })

  const teams = me.isAdmin
    ? (allTeams ?? []).map((t) => ({ id: t.id, name: t.name }))
    : me.teams.map((t) => ({ id: t.teamId, name: t.role === 'helper' ? `${t.teamName} (ผู้ช่วย)` : t.teamName }))
  // Anyone in more than one team (e.g. a member who also helps another team) sees the combined view too;
  // without the option the select would show the first team while the pages show every team.
  const showAll = me.isAdmin || teams.length > 1
  const light = prefs.theme === 'light'

  return (
    <header className="flex flex-wrap items-center gap-2 border-b border-border bg-background px-2 py-2 sm:gap-3 sm:px-4">
      <button type="button" aria-label="เปิดเมนู" className="rounded-sm px-2 text-xl leading-none md:hidden" onClick={onMenu}>☰</button>
      <select
        aria-label="ทีม"
        className="h-8 rounded-sm border border-input bg-card px-2 text-sm"
        value={prefs.viewTeamId ?? ''}
        onChange={(e) => void setPrefs({ viewTeamId: e.target.value || null })}
      >
        {showAll && <option value="">ทุกทีม</option>}
        {teams.map((t) => (
          <option key={t.id} value={t.id}>{t.name}</option>
        ))}
      </select>
      <Input
        className="order-last w-full sm:order-none sm:w-auto sm:max-w-sm"
        placeholder="ค้นหารหัส / ชื่อเรื่อง…"
        aria-label="ค้นหา"
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          const q = e.currentTarget.value.trim()
          if (!q) return
          navigate(`/all?q=${encodeURIComponent(q)}`)
          e.currentTarget.value = ''
        }}
      />
      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <BackupChip />
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>
            {me.person?.name ?? me.email}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => void setPrefs({ theme: light ? 'dark' : 'light' })}>
              {light ? 'โหมดมืด' : 'โหมดสว่าง'}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => supabase.auth.signOut()}>ออกจากระบบ</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
