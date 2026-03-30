import { Outlet, NavLink } from 'react-router-dom'
import { Upload, LayoutDashboard, Users, FileCheck, Zap, LogOut, TrendingUp } from 'lucide-react'
import { useApp } from '../lib/store.jsx'
import { logout } from '../lib/api.js'

const navItems = [
  { to: '/upload',        icon: Upload,          label: 'Novo Extrato' },
  { to: '/review',        icon: FileCheck,       label: 'Revisão' },
  { to: '/dashboard',     icon: LayoutDashboard, label: 'Painel' },
  { to: '/rentabilidade', icon: TrendingUp,      label: 'Rentabilidade' },
  { to: '/clients',       icon: Users,           label: 'Clientes' },
]

export default function Layout() {
  const { user, signOut } = useApp()

  async function handleLogout() {
    try { await logout() } catch {}
    signOut()
  }

  return (
    <div className="flex min-h-screen">
      <aside className="w-60 flex-shrink-0 flex flex-col border-r" style={{ background: '#0C0C12', borderColor: '#2A2A35' }}>
        <div className="px-5 py-6 border-b" style={{ borderColor: '#2A2A35' }}>
          <div className="flex items-center gap-3">
            <div className="relative w-8 h-8 flex items-center justify-center rounded-lg"
              style={{ background: 'rgba(192,57,43,0.15)', border: '1px solid rgba(192,57,43,0.3)' }}>
              <Zap size={16} style={{ color: '#C0392B' }} />
            </div>
            <div>
              <span className="font-display font-bold text-lg leading-none" style={{ color: '#E8E8F0' }}>PatriScan</span>
              <p className="text-xs mt-0.5" style={{ color: '#8888A0', fontFamily: 'JetBrains Mono' }}>v1.0</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 flex flex-col gap-1">
          <p className="px-3 mb-2 text-xs font-medium uppercase tracking-widest" style={{ color: '#555570', fontFamily: 'JetBrains Mono' }}>Menu</p>
          {navItems.map(({ to, icon: Icon, label }) => (
            <NavLink key={to} to={to} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <Icon size={16} />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="px-4 py-4 border-t" style={{ borderColor: '#2A2A35' }}>
          {user && (
            <div className="mb-3">
              <p className="text-xs font-medium truncate" style={{ color: '#E8E8F0' }}>{user.full_name || 'Consultor'}</p>
              <p className="text-xs truncate" style={{ color: '#555570' }}>{user.email}</p>
            </div>
          )}
          <button
            onClick={handleLogout}
            className="nav-item w-full text-left"
            style={{ color: '#8888A0' }}
          >
            <LogOut size={16} />
            Sair
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 overflow-auto">
        <Outlet />
      </main>
    </div>
  )
}
