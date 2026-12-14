import { useEffect } from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { useSession } from '@/features/auth/AuthProvider'
import { useMe } from '@/features/auth/useMe'
import { needsLink } from '@/lib/permissions'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { UnlinkedPage } from './UnlinkedPage'
import { usePrefs } from './usePrefs'
import { useWorkRealtime } from '@/features/work/realtime'

/** Mounted only in the signed-in layout, so the realtime channel exists once per session. */
function WorkRealtime() {
  useWorkRealtime()
  return null
}

function Centered({ children }: { children: string }) {
  return <div className="flex min-h-screen items-center justify-center text-muted-foreground">{children}</div>
}

export function AppShell() {
  const { session, loading } = useSession()
  const { data: me, isLoading, error } = useMe()
  const { prefs } = usePrefs()

  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme
  }, [prefs.theme])

  if (loading) return <Centered>กำลังโหลด…</Centered>
  if (!session) return <Navigate to="/login" replace />
  if (isLoading) return <Centered>กำลังโหลด…</Centered>
  if (error || !me) return <Centered>โหลดข้อมูลไม่สำเร็จ ลองรีเฟรชหน้านี้</Centered>
  if (needsLink(me)) return <UnlinkedPage email={me.email} />

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <WorkRealtime />
      <Sidebar me={me} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar me={me} />
        <main className="flex-1 p-4">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
