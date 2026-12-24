import { CalendarDays, Dumbbell, History, Settings } from 'lucide-react'
import { NavLink } from 'react-router'

const links = [
  { to: '/', label: 'Today', Icon: CalendarDays },
  { to: '/history', label: 'History', Icon: History },
  { to: '/exercises', label: 'Exercises', Icon: Dumbbell },
  { to: '/settings', label: 'Settings', Icon: Settings },
]

export function NavBar() {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t bg-card pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
      <div className="mx-auto flex max-w-2xl">
        {links.map(({ to, label, Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className="flex h-(--nav-height) flex-1 touch-manipulation flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground -outline-offset-2 aria-[current=page]:font-bold aria-[current=page]:text-primary"
          >
            <Icon aria-hidden className="size-6" />
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
