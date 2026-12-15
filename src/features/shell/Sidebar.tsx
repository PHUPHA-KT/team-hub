import { NavLink } from 'react-router-dom'
import { navItems, type NavItem } from '@/lib/permissions'
import type { Me } from '@/features/auth/useMe'
import { cn } from '@/lib/utils'

const GROUPS: { group: NavItem['group']; title: string }[] = [
  { group: 'work', title: 'งาน' },
  { group: 'money', title: 'การเงิน' },
  { group: 'admin', title: 'ระบบ' },
]

export function Sidebar({ me }: { me: Me }) {
  const items = navItems(me)
  return (
    <nav aria-label="เมนูหลัก" className="sticky top-0 flex h-screen w-60 shrink-0 flex-col gap-4 overflow-y-auto border-r border-sidebar-border bg-sidebar p-3 text-sidebar-foreground">
      <div className="px-2 text-base font-semibold text-sidebar-primary">Team Hub</div>
      {GROUPS.map(({ group, title }) => {
        const list = items.filter((i) => i.group === group)
        if (list.length === 0) return null
        return (
          <div key={group} className="flex flex-col gap-0.5">
            <div className="px-2 pb-1 text-xs text-muted-foreground">{title}</div>
            {list.map((i) => (
              <NavLink
                key={i.key}
                to={i.path}
                end={i.path === '/'}
                className={({ isActive }) =>
                  cn('rounded-sm px-2 py-1.5 text-sm hover:bg-sidebar-accent/60', isActive && 'bg-sidebar-accent text-sidebar-accent-foreground')
                }
              >
                {i.label}
              </NavLink>
            ))}
          </div>
        )
      })}
    </nav>
  )
}
