import { NavLink } from 'react-router'

const links = [
  { to: '/', label: 'Today' },
  { to: '/history', label: 'History' },
  { to: '/exercises', label: 'Exercises' },
  { to: '/settings', label: 'Settings' },
]

export function NavBar() {
  return (
    <nav className="nav-bar">
      {links.map(({ to, label }) => (
        <NavLink key={to} to={to} end={to === '/'}>
          {label}
        </NavLink>
      ))}
    </nav>
  )
}
