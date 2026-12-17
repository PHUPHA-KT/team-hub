import { NavLink } from 'react-router-dom'
import { navItems, type NavItem } from '@/lib/permissions'
import type { Me } from '@/features/auth/useMe'
import { cn } from '@/lib/utils'

const GROUPS: { group: NavItem['group']; title: string }[] = [
  { group: 'work', title: 'งาน' },
  { group: 'money', title: 'การเงิน' },
  { group: 'admin', title: 'ระบบ' },
]

/**
 * Desktop (md+): a sticky column. Phones: hidden until `open`, then a drawer over the page with a backdrop;
 * picking a page or tapping the backdrop calls `onClose`.
 */
export function Sidebar({ me, open = false, onClose }: { me: Me; open?: boolean; onClose?: () => void }) {
  const items = navItems(me)
  return (
    <>
      {open && <div aria-hidden className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={onClose} />}
    <nav
      aria-label="เมนูหลัก"
      className={cn(
        'flex h-screen w-60 shrink-0 flex-col gap-4 overflow-y-auto border-r border-sidebar-border bg-sidebar p-3 text-sidebar-foreground',
        'fixed inset-y-0 left-0 z-50 md:sticky md:top-0 md:flex',
        open ? 'flex' : 'hidden',
      )}
    >
      <div className="flex items-center justify-between px-2">
        <span className="text-base font-semibold text-sidebar-primary">Team Hub</span>
        {open && (
          <button type="button" aria-label="ปิดเมนู" className="rounded-sm px-2 text-lg md:hidden" onClick={onClose}>✕</button>
        )}
      </div>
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
                onClick={onClose}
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
    </>
  )
}
