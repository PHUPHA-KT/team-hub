import { NavLink, Navigate, Outlet } from 'react-router-dom'
import { useMe } from '@/features/auth/useMe'
import { canSeeBackOffice } from '@/lib/permissions'
import { cn } from '@/lib/utils'

export function AdminLayout() {
  const { data: me } = useMe()
  if (!me) return null
  if (!canSeeBackOffice(me)) return <Navigate to="/" replace />

  const tabs = [
    { to: '/admin/teams', label: 'ทีม' },
    { to: '/admin/people', label: 'คน' },
    ...(me.isAdmin ? [{ to: '/admin/accounts', label: 'บัญชี' }, { to: '/admin/coins', label: 'เหรียญ' }, { to: '/admin/data', label: 'ข้อมูล' }] : []),
  ]
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="หลังบ้าน" className="flex gap-1 border-b border-border">
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            className={({ isActive }) =>
              cn('-mb-px border-b-2 border-transparent px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground', isActive && 'border-primary text-foreground')
            }
          >
            {t.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  )
}
